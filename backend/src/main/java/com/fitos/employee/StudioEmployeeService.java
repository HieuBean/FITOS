package com.fitos.employee;

import com.fitos.employee.StudioEmployeeDtos.*;
import com.fitos.exception.BadRequestException;
import com.fitos.exception.ResourceNotFoundException;
import com.fitos.security.StudioContext;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.text.Normalizer;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Objects;

@Service
@RequiredArgsConstructor
public class StudioEmployeeService {

    private final StudioEmployeeRepository repository;

    /** Chuẩn hóa tiếng Việt không dấu, chữ thường, gom khoảng trắng để tra cứu tên nhân viên chính xác. */
    public static String normalizeName(String input) {
        if (input == null) {
            return "";
        }
        String replaced = input
                .replace('đ', 'd')
                .replace('Đ', 'D');
        String decomposed = Normalizer.normalize(replaced, Normalizer.Form.NFD);
        String withoutMarks = decomposed.replaceAll("\\p{M}+", "");
        return withoutMarks
                .toLowerCase(Locale.ROOT)
                .trim()
                .replaceAll("\\s+", " ");
    }

    @Transactional(readOnly = true)
    public List<EmployeeResponse> list(boolean includeInactive) {
        Long studioId = StudioContext.currentStudioId();
        List<StudioEmployee> rows = includeInactive
                ? repository.findByStudioIdOrderByEmployeeCodeAsc(studioId)
                : repository.findByStudioIdAndIsActiveTrueOrderByEmployeeCodeAsc(studioId);
        return rows.stream().map(EmployeeResponse::from).toList();
    }

    /**
     * Tra cứu tên nhân viên trực tuyến khi nhân viên gõ tên vào ô xác nhận đơn:
     * - Khớp chính xác họ tên (không phân biệt hoa thường / dấu tiếng Việt) -> tự điền Mã NV ngay.
     * - Hoặc khớp duy nhất cụm tên cuối (ví dụ gõ "Minh Anh" và chỉ có 1 nhân viên tên "Nguyễn Thị Minh Anh") -> tự điền Mã NV.
     * - Nếu có nhiều nhân viên trùng tên ngắn -> trả về danh sách gợi ý để nhân viên gõ/chọn đúng họ tên đầy đủ.
     */
    @Transactional(readOnly = true)
    public EmployeeLookupResponse lookupByName(String rawName) {
        Long studioId = StudioContext.currentStudioId();
        return lookupByNameInStudio(studioId, rawName);
    }

    @Transactional(readOnly = true)
    public EmployeeLookupResponse lookupByNameInStudio(Long studioId, String rawName) {
        String query = rawName == null ? "" : rawName.trim();
        String norm = normalizeName(query);
        if (norm.isEmpty()) {
            return new EmployeeLookupResponse(
                    query,
                    false,
                    false,
                    "Vui lòng nhập họ tên nhân viên xác nhận đơn để hệ thống tự tra Mã NV.",
                    null,
                    List.of()
            );
        }

        List<StudioEmployee> active = repository.findByStudioIdAndIsActiveTrueOrderByEmployeeCodeAsc(studioId);

        // 1) Ưu tiên khớp chính xác toàn bộ họ tên
        List<StudioEmployee> exactMatches = active.stream()
                .filter(e -> normalizeName(e.getFullName()).equals(norm))
                .toList();
        if (exactMatches.size() == 1) {
            EmployeeResponse resolved = EmployeeResponse.from(exactMatches.get(0));
            return new EmployeeLookupResponse(
                    query,
                    true,
                    false,
                    "Đã tìm thấy Mã NV " + resolved.employeeCode() + " của " + resolved.fullName(),
                    resolved,
                    List.of(resolved)
            );
        }
        if (exactMatches.size() > 1) {
            List<EmployeeResponse> cands = exactMatches.stream().map(EmployeeResponse::from).toList();
            return new EmployeeLookupResponse(
                    query,
                    false,
                    true,
                    "Có " + cands.size() + " nhân viên trùng họ tên — vui lòng chọn đúng Mã NV của bạn bên dưới.",
                    null,
                    cands
            );
        }

        // 2) Khớp theo từ/cụm tên (ví dụ "Minh Anh" hoặc "Hoàng Nam")
        List<StudioEmployee> partialMatches = active.stream()
                .filter(e -> {
                    String empNorm = normalizeName(e.getFullName());
                    return empNorm.contains(norm);
                })
                .sorted(Comparator.comparing(StudioEmployee::getEmployeeCode))
                .toList();

        // Nếu người dùng nhập cụm tên có từ >= 2 chữ (hoặc khớp từ cuối họ tên) và chỉ có ĐÚNG 1 nhân viên khớp -> tự điền luôn
        List<StudioEmployee> suffixWordMatches = partialMatches.stream()
                .filter(e -> {
                    String empNorm = normalizeName(e.getFullName());
                    return empNorm.endsWith(" " + norm) || empNorm.equals(norm);
                })
                .toList();

        if (suffixWordMatches.size() == 1 && norm.length() >= 3) {
            EmployeeResponse resolved = EmployeeResponse.from(suffixWordMatches.get(0));
            return new EmployeeLookupResponse(
                    query,
                    true,
                    false,
                    "Đã tìm thấy Mã NV " + resolved.employeeCode() + " của " + resolved.fullName(),
                    resolved,
                    List.of(resolved)
            );
        }

        if (partialMatches.isEmpty()) {
            return new EmployeeLookupResponse(
                    query,
                    false,
                    false,
                    "Không tìm thấy nhân viên \"" + query + "\" trong hệ thống. Vui lòng nhập đúng họ tên đã cấp Mã NV.",
                    null,
                    List.of()
            );
        }

        List<EmployeeResponse> cands = partialMatches.stream().limit(8).map(EmployeeResponse::from).toList();
        return new EmployeeLookupResponse(
                query,
                false,
                cands.size() > 1,
                cands.size() == 1
                        ? "Gợi ý nhân viên gần khớp — vui lòng nhập đầy đủ họ tên hoặc bấm chọn hồ sơ bên dưới."
                        : "Có " + cands.size() + " nhân viên khớp tên \"" + query + "\" — vui lòng nhập đầy đủ họ tên hoặc chọn đúng hồ sơ.",
                null,
                cands
        );
    }

    /**
     * Bắt buộc xác thực nhân viên từ họ tên nhập vào khi bấm Xác nhận đơn hàng ở phía server.
     */
    @Transactional(readOnly = true)
    public StudioEmployee resolveRequiredForOrderConfirmation(Long studioId, String rawEmployeeName, Long employeeId) {
        String cleanName = rawEmployeeName == null ? "" : rawEmployeeName.trim();
        String norm = normalizeName(cleanName);
        if (norm.isEmpty()) {
            throw new BadRequestException("Bắt buộc nhập họ và tên nhân viên xác nhận đơn hàng để hệ thống tra cứu Mã NV.");
        }

        if (employeeId != null) {
            StudioEmployee byId = repository.findByIdAndStudioId(employeeId, studioId)
                    .orElseThrow(() -> new BadRequestException("Hồ sơ nhân viên xác nhận không tồn tại trong hệ thống."));
            if (!Boolean.TRUE.equals(byId.getIsActive())) {
                throw new BadRequestException("Mã nhân viên " + byId.getEmployeeCode() + " hiện đang tạm ngưng hoạt động.");
            }
            String empNorm = normalizeName(byId.getFullName());
            if (!empNorm.contains(norm) && !norm.contains(empNorm)) {
                throw new BadRequestException("Tên nhân viên nhập vào không khớp với Mã NV " + byId.getEmployeeCode() + ".");
            }
            return byId;
        }

        EmployeeLookupResponse lookup = lookupByNameInStudio(studioId, cleanName);
        if (lookup.matched() && lookup.resolvedEmployee() != null) {
            return repository.findByIdAndStudioId(lookup.resolvedEmployee().id(), studioId)
                    .orElseThrow(() -> new BadRequestException("Không tìm thấy hồ sơ nhân viên trong database."));
        }
        if (lookup.ambiguous() || !lookup.candidates().isEmpty()) {
            throw new BadRequestException(
                    "Tên \"" + cleanName + "\" khớp với nhiều hoặc chưa đủ họ tên nhân viên. Vui lòng nhập đầy đủ họ tên hoặc bấm chọn đúng nhân viên gợi ý."
            );
        }
        throw new BadRequestException(
                "Không tìm thấy nhân viên \"" + cleanName + "\" trong database hệ thống. Vui lòng kiểm tra lại họ tên hoặc liên hệ Quản lý cấp Mã NV."
        );
    }

    @Transactional
    public EmployeeResponse create(EmployeeUpsertRequest req) {
        Long studioId = StudioContext.currentStudioId();
        String fullName = req.fullName().trim().replaceAll("\\s+", " ");
        String code = (req.employeeCode() == null || req.employeeCode().isBlank())
                ? generateNextEmployeeCode(studioId)
                : req.employeeCode().trim().toUpperCase(Locale.ROOT);

        if (repository.existsByStudioIdAndEmployeeCodeIgnoreCase(studioId, code)) {
            throw new BadRequestException("Mã nhân viên đã tồn tại trong Studio: " + code);
        }

        StudioEmployee emp = StudioEmployee.builder()
                .studioId(studioId)
                .employeeCode(code)
                .fullName(fullName)
                .normalizedName(normalizeName(fullName))
                .position(req.position() == null || req.position().isBlank() ? "Lễ tân" : req.position().trim())
                .phone(req.phone() == null || req.phone().isBlank() ? null : req.phone().trim())
                .isActive(req.isActive() == null || req.isActive())
                .build();

        return EmployeeResponse.from(repository.save(emp));
    }

    @Transactional
    public EmployeeResponse update(Long id, EmployeeUpsertRequest req) {
        Long studioId = StudioContext.currentStudioId();
        StudioEmployee emp = repository.findByIdAndStudioId(id, studioId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy nhân viên: " + id));

        String fullName = req.fullName().trim().replaceAll("\\s+", " ");
        if (req.employeeCode() != null && !req.employeeCode().isBlank()) {
            String newCode = req.employeeCode().trim().toUpperCase(Locale.ROOT);
            if (!newCode.equalsIgnoreCase(emp.getEmployeeCode())
                    && repository.existsByStudioIdAndEmployeeCodeIgnoreCase(studioId, newCode)) {
                throw new BadRequestException("Mã nhân viên đã tồn tại trong Studio: " + newCode);
            }
            emp.setEmployeeCode(newCode);
        }

        emp.setFullName(fullName);
        emp.setNormalizedName(normalizeName(fullName));
        if (req.position() != null && !req.position().isBlank()) {
            emp.setPosition(req.position().trim());
        }
        emp.setPhone(req.phone() == null || req.phone().isBlank() ? null : req.phone().trim());
        if (req.isActive() != null) {
            emp.setIsActive(req.isActive());
        }

        return EmployeeResponse.from(repository.save(emp));
    }

    @Transactional
    public EmployeeResponse toggleActive(Long id) {
        Long studioId = StudioContext.currentStudioId();
        StudioEmployee emp = repository.findByIdAndStudioId(id, studioId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy nhân viên: " + id));
        emp.setIsActive(!Boolean.TRUE.equals(emp.getIsActive()));
        return EmployeeResponse.from(repository.save(emp));
    }

    private String generateNextEmployeeCode(Long studioId) {
        int maxNum = repository.findByStudioIdOrderByEmployeeCodeAsc(studioId).stream()
                .map(StudioEmployee::getEmployeeCode)
                .filter(Objects::nonNull)
                .mapToInt(code -> {
                    String digits = code.replaceAll("[^0-9]", "");
                    if (digits.isEmpty()) return 100;
                    try {
                        return Integer.parseInt(digits);
                    } catch (NumberFormatException ex) {
                        return 100;
                    }
                })
                .max()
                .orElse(100);

        for (int next = Math.max(maxNum + 1, 101); next < 99999; next++) {
            String candidate = String.format("NV-%04d", next);
            if (!repository.existsByStudioIdAndEmployeeCodeIgnoreCase(studioId, candidate)) {
                return candidate;
            }
        }
        throw new IllegalStateException("Không thể sinh Mã nhân viên mới");
    }
}
