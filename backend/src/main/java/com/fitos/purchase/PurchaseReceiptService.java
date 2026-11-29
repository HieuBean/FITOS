package com.fitos.purchase;

import com.fitos.dto.retail.RetailDtos.InventoryTransactionResponse;
import com.fitos.dto.retail.RetailDtos.StockInRequest;
import com.fitos.exception.BadRequestException;
import com.fitos.exception.ResourceNotFoundException;
import com.fitos.purchase.PurchaseReceiptDtos.*;
import com.fitos.security.StudioContext;
import com.fitos.security.UserPrincipal;
import com.fitos.service.InventoryService;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class PurchaseReceiptService {
    private static final ZoneId ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private final JdbcTemplate jdbc;
    private final InventoryService inventory;

    private record ResolvedSupplier(Long id, String name) {}

    @Transactional
    public Receipt create(SaveRequest request) {
        Long studioId = StudioContext.currentStudioId();
        BigDecimal total = validateAndTotal(studioId, request);
        ResolvedSupplier supplier = resolveSupplier(studioId, request.supplierId(), request.supplierName());
        Long actorId = currentUserId();
        Long responsibleId = resolveResponsibleUser(studioId, request.responsibleUserId(), actorId);

        String reference = "PNH-" + LocalDate.now(ZONE).format(DateTimeFormatter.BASIC_ISO_DATE)
                + "-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT);
        Long id = jdbc.queryForObject("""
                INSERT INTO purchase_receipts
                (studio_id, receipt_no, supplier_id, supplier_name, note, status, total_amount, created_by, responsible_user_id)
                VALUES (?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?) RETURNING id
                """, Long.class, studioId, reference, supplier.id(), supplier.name(),
                trimOrNull(request.note()), total, actorId, responsibleId);
        insertLines(studioId, id, request.items());
        return get(id);
    }

    @Transactional
    public Receipt update(Long id, SaveRequest request) {
        Long studioId = StudioContext.currentStudioId();
        String status = lockStatus(id, studioId);
        if (!"DRAFT".equals(status)) throw new BadRequestException("Chỉ sửa được phiếu nháp");
        BigDecimal total = validateAndTotal(studioId, request);
        ResolvedSupplier supplier = resolveSupplier(studioId, request.supplierId(), request.supplierName());
        Long actorId = currentUserId();
        Long responsibleId = resolveResponsibleUser(studioId, request.responsibleUserId(), actorId);

        jdbc.update("""
                UPDATE purchase_receipts
                SET supplier_id=?, supplier_name=?, responsible_user_id=?, note=?, total_amount=?, updated_at=now()
                WHERE id=? AND studio_id=?
                """, supplier.id(), supplier.name(), responsibleId, trimOrNull(request.note()), total, id, studioId);
        jdbc.update("DELETE FROM purchase_receipt_items WHERE receipt_id=? AND studio_id=?", id, studioId);
        insertLines(studioId, id, request.items());
        return get(id);
    }

    @Transactional
    public void deleteDraft(Long id) {
        Long studioId = StudioContext.currentStudioId();
        String status = lockStatus(id, studioId);
        if (!"DRAFT".equals(status)) {
            throw new BadRequestException("Chỉ xóa được phiếu nhập ở trạng thái nháp");
        }
        jdbc.update("DELETE FROM purchase_receipt_items WHERE receipt_id=? AND studio_id=?", id, studioId);
        jdbc.update("DELETE FROM purchase_receipts WHERE id=? AND studio_id=?", id, studioId);
    }

    @Transactional
    public Receipt confirm(Long id) {
        Long studioId = StudioContext.currentStudioId();
        String status = lockStatus(id, studioId);
        if ("CONFIRMED".equals(status)) return get(id);
        List<Line> lines = lines(id, studioId);
        if (lines.isEmpty()) throw new BadRequestException("Phiếu nhập phải có sản phẩm");
        Long actorId = currentUserId();

        // A stable lock order prevents two receipts with overlapping products from deadlocking.
        for (Line line : lines.stream().sorted(java.util.Comparator.comparing(Line::productId)).toList()) {
            InventoryTransactionResponse movement = inventory.stockIn(StockInRequest.builder()
                    .productId(line.productId()).quantity(line.quantity()).unitCost(line.unitCost())
                    .note("Phiếu nhập #" + id).build());
            jdbc.update("UPDATE inventory_transactions SET purchase_receipt_id=? WHERE id=? AND studio_id=?",
                    id, movement.getId(), studioId);
        }
        jdbc.update("""
                UPDATE purchase_receipts
                SET status='CONFIRMED',
                    confirmed_at=now(),
                    confirmed_by=COALESCE(?, confirmed_by),
                    responsible_user_id=COALESCE(responsible_user_id, ?),
                    updated_at=now()
                WHERE id=? AND studio_id=?
                """, actorId, actorId, id, studioId);
        return get(id);
    }

    /** Keeps the existing one-product stock-in API and old callers consistent with purchase reports. */
    @Transactional
    public InventoryTransactionResponse legacyStockIn(StockInRequest request) {
        InventoryTransactionResponse movement = inventory.stockIn(request);
        Long studioId = StudioContext.currentStudioId();
        Long actorId = currentUserId();
        Long id = jdbc.queryForObject("""
                INSERT INTO purchase_receipts
                (studio_id, receipt_no, supplier_name, note, status, total_amount,
                 source_transaction_id, created_by, responsible_user_id, confirmed_by, confirmed_at)
                VALUES (?, ?, 'Không xác định', ?, 'CONFIRMED', ?, ?, ?, ?, ?, now()) RETURNING id
                """, Long.class, studioId, "PNH-LE-" + movement.getId(), request.getNote(),
                request.getUnitCost().multiply(BigDecimal.valueOf(request.getQuantity())),
                movement.getId(), actorId, actorId, actorId);
        jdbc.update("""
                INSERT INTO purchase_receipt_items
                (studio_id, receipt_id, product_id, quantity, unit_cost, line_total)
                VALUES (?, ?, ?, ?, ?, ?)
                """, studioId, id, request.getProductId(), request.getQuantity(), request.getUnitCost(),
                request.getUnitCost().multiply(BigDecimal.valueOf(request.getQuantity())));
        jdbc.update("UPDATE inventory_transactions SET purchase_receipt_id=? WHERE id=? AND studio_id=?",
                id, movement.getId(), studioId);
        return movement;
    }

    @Transactional(readOnly = true)
    public List<StaffOption> listStaffOptions() {
        Long studioId = StudioContext.currentStudioId();
        return jdbc.query("""
                SELECT DISTINCT u.id, u.full_name, u.email,
                       COALESCE((SELECT r.name FROM user_roles ur JOIN roles r ON r.id = ur.role_id
                                 WHERE ur.user_id = u.id
                                 ORDER BY CASE r.name
                                     WHEN 'ROLE_MANAGER' THEN 1
                                     WHEN 'ROLE_RECEPTIONIST' THEN 2
                                     WHEN 'ROLE_ADMIN' THEN 3
                                     ELSE 9 END LIMIT 1), 'ROLE_STAFF') AS primary_role
                FROM users u
                JOIN user_roles ur ON ur.user_id = u.id
                JOIN roles r ON r.id = ur.role_id
                WHERE u.studio_id = ?
                  AND u.is_active = TRUE
                  AND r.name IN ('ROLE_MANAGER', 'ROLE_RECEPTIONIST', 'ROLE_ADMIN')
                ORDER BY u.full_name ASC
                """, (rs, row) -> new StaffOption(
                rs.getLong("id"),
                rs.getString("full_name"),
                rs.getString("email"),
                rs.getString("primary_role").replace("ROLE_", "")
        ), studioId);
    }

    @Transactional(readOnly = true)
    public Receipt get(Long id) {
        Long studioId = StudioContext.currentStudioId();
        List<Receipt> receipts = jdbc.query("""
                SELECT pr.id, pr.receipt_no, pr.supplier_id, sup.code AS supplier_code,
                       pr.supplier_name, sup.phone AS supplier_phone,
                       pr.note, pr.status, pr.total_amount,
                       pr.created_by, uc.full_name AS created_by_name,
                       pr.responsible_user_id, ur.full_name AS responsible_staff_name,
                       pr.confirmed_by, ucf.full_name AS confirmed_by_name,
                       pr.confirmed_at, pr.created_at
                FROM purchase_receipts pr
                LEFT JOIN suppliers sup ON sup.id = pr.supplier_id AND sup.studio_id = pr.studio_id
                LEFT JOIN users uc ON uc.id = pr.created_by
                LEFT JOIN users ur ON ur.id = pr.responsible_user_id
                LEFT JOIN users ucf ON ucf.id = pr.confirmed_by
                WHERE pr.id = ? AND pr.studio_id = ?
                """, (rs, row) -> new Receipt(
                rs.getLong("id"),
                rs.getString("receipt_no"),
                (Long) rs.getObject("supplier_id"),
                rs.getString("supplier_code"),
                rs.getString("supplier_name"),
                rs.getString("supplier_phone"),
                rs.getString("note"),
                rs.getString("status"),
                rs.getBigDecimal("total_amount"),
                (Long) rs.getObject("created_by"),
                rs.getString("created_by_name"),
                (Long) rs.getObject("responsible_user_id"),
                rs.getString("responsible_staff_name") != null
                        ? rs.getString("responsible_staff_name")
                        : rs.getString("created_by_name"),
                (Long) rs.getObject("confirmed_by"),
                rs.getString("confirmed_by_name"),
                instant(rs.getTimestamp("confirmed_at")),
                instant(rs.getTimestamp("created_at")),
                lines(rs.getLong("id"), studioId)
        ), id, studioId);
        if (receipts.isEmpty()) throw new ResourceNotFoundException("Không tìm thấy phiếu nhập: " + id);
        return receipts.get(0);
    }

    @Transactional(readOnly = true)
    public Page list(int page, int size) {
        return list(page, size, null, null, null, null);
    }

    @Transactional(readOnly = true)
    public Page list(int page, int size, String keyword, String status, Long supplierId, Long responsibleUserId) {
        Long studioId = StudioContext.currentStudioId();
        int safePage = Math.max(0, page), safeSize = Math.min(100, Math.max(1, size));

        List<Object> params = new ArrayList<>();
        params.add(studioId);
        StringBuilder where = new StringBuilder(" WHERE pr.studio_id = ?");

        if (status != null && !status.isBlank()) {
            where.append(" AND pr.status = ?");
            params.add(status.trim().toUpperCase(Locale.ROOT));
        }
        if (supplierId != null) {
            where.append(" AND pr.supplier_id = ?");
            params.add(supplierId);
        }
        if (responsibleUserId != null) {
            where.append(" AND COALESCE(pr.responsible_user_id, pr.created_by) = ?");
            params.add(responsibleUserId);
        }
        if (keyword != null && !keyword.isBlank()) {
            String kw = "%" + keyword.trim().toLowerCase(Locale.ROOT) + "%";
            where.append(" AND (LOWER(pr.receipt_no) LIKE ? OR LOWER(pr.supplier_name) LIKE ?)");
            params.add(kw);
            params.add(kw);
        }

        Long count = jdbc.queryForObject("SELECT count(*) FROM purchase_receipts pr" + where,
                Long.class, params.toArray());
        List<Object> pageParams = new ArrayList<>(params);
        pageParams.add(safeSize);
        pageParams.add(safePage * safeSize);

        List<Long> ids = jdbc.query("SELECT pr.id FROM purchase_receipts pr" + where
                        + " ORDER BY pr.created_at DESC, pr.id DESC LIMIT ? OFFSET ?",
                (rs, row) -> rs.getLong(1), pageParams.toArray());
        return new Page(ids.stream().map(this::get).toList(), count == null ? 0 : count, safePage, safeSize);
    }

    private ResolvedSupplier resolveSupplier(Long studioId, Long supplierId, String supplierName) {
        if (supplierId != null) {
            List<String> names = jdbc.query(
                    "SELECT name FROM suppliers WHERE id = ? AND studio_id = ?",
                    (rs, row) -> rs.getString(1), supplierId, studioId);
            if (names.isEmpty()) {
                throw new BadRequestException("Nhà cung cấp không tồn tại trong studio: " + supplierId);
            }
            String finalName = (supplierName != null && !supplierName.isBlank())
                    ? supplierName.trim()
                    : names.get(0);
            return new ResolvedSupplier(supplierId, finalName);
        }
        if (supplierName == null || supplierName.isBlank()) {
            throw new BadRequestException("Vui lòng chọn nhà cung cấp hoặc nhập tên nhà cung cấp");
        }
        return new ResolvedSupplier(null, supplierName.trim());
    }

    private Long resolveResponsibleUser(Long studioId, Long requestedUserId, Long fallbackActorId) {
        if (requestedUserId == null) {
            return fallbackActorId;
        }
        Integer exists = jdbc.queryForObject("""
                SELECT COUNT(*) FROM users u
                WHERE u.id = ? AND u.studio_id = ? AND u.is_active = TRUE
                """, Integer.class, requestedUserId, studioId);
        if (exists == null || exists == 0) {
            throw new BadRequestException("Nhân viên chịu trách nhiệm không thuộc studio hiện tại hoặc đã ngưng hoạt động");
        }
        return requestedUserId;
    }

    private String lockStatus(Long id, Long studioId) {
        List<String> statuses = jdbc.query(
                "SELECT status FROM purchase_receipts WHERE id=? AND studio_id=? FOR UPDATE",
                (rs, row) -> rs.getString(1), id, studioId);
        if (statuses.isEmpty()) throw new ResourceNotFoundException("Không tìm thấy phiếu nhập: " + id);
        return statuses.get(0);
    }

    private BigDecimal validateAndTotal(Long studioId, SaveRequest request) {
        HashSet<Long> seen = new HashSet<>();
        BigDecimal total = BigDecimal.ZERO;
        for (LineInput item : request.items()) {
            if (!seen.add(item.productId())) throw new BadRequestException("Sản phẩm bị lặp trong phiếu nhập");
            Integer exists = jdbc.queryForObject(
                    "SELECT count(*) FROM products WHERE id=? AND studio_id=? AND track_inventory=true",
                    Integer.class, item.productId(), studioId);
            if (exists == null || exists == 0) throw new BadRequestException("Sản phẩm không thuộc studio hoặc không quản lý tồn kho");
            total = total.add(item.unitCost().multiply(BigDecimal.valueOf(item.quantity())));
        }
        return total.setScale(2, RoundingMode.HALF_UP);
    }

    private void insertLines(Long studioId, Long receiptId, List<LineInput> items) {
        for (LineInput item : items) {
            jdbc.update("""
                    INSERT INTO purchase_receipt_items
                    (studio_id, receipt_id, product_id, quantity, unit_cost, line_total)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """, studioId, receiptId, item.productId(), item.quantity(), item.unitCost(),
                    item.unitCost().multiply(BigDecimal.valueOf(item.quantity())).setScale(2, RoundingMode.HALF_UP));
        }
    }

    private List<Line> lines(Long id, Long studioId) {
        return jdbc.query("""
                SELECT i.id, i.product_id, p.name, i.quantity, i.unit_cost, i.line_total
                FROM purchase_receipt_items i JOIN products p ON p.id=i.product_id AND p.studio_id=i.studio_id
                WHERE i.receipt_id=? AND i.studio_id=? ORDER BY i.id
                """, (rs, row) -> new Line(rs.getLong(1), rs.getLong(2), rs.getString(3),
                rs.getInt(4), rs.getBigDecimal(5), rs.getBigDecimal(6)), id, studioId);
    }

    private String trimOrNull(String val) {
        return (val == null || val.isBlank()) ? null : val.trim();
    }

    private Long currentUserId() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        return auth != null && auth.getPrincipal() instanceof UserPrincipal principal ? principal.getId() : null;
    }

    private Instant instant(Timestamp value) { return value == null ? null : value.toInstant(); }
}
