package com.fitos.supplier;

import com.fitos.exception.BadRequestException;
import com.fitos.exception.ResourceNotFoundException;
import com.fitos.security.StudioContext;
import com.fitos.supplier.SupplierDtos.SaveSupplierRequest;
import com.fitos.supplier.SupplierDtos.SupplierResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class SupplierService {

    private final JdbcTemplate jdbc;

    @Transactional(readOnly = true)
    public List<SupplierResponse> list(String search, boolean includeInactive) {
        Long studioId = StudioContext.currentStudioId();
        List<Object> params = new ArrayList<>();
        params.add(studioId);

        StringBuilder sql = new StringBuilder("""
                SELECT s.id, s.code, s.name, s.contact_person, s.phone, s.email,
                       s.address, s.tax_code, s.note, s.is_active, s.created_at,
                       COALESCE((SELECT COUNT(*) FROM purchase_receipts pr
                                 WHERE pr.studio_id = s.studio_id AND pr.supplier_id = s.id AND pr.status = 'CONFIRMED'), 0) AS receipt_count,
                       COALESCE((SELECT SUM(pr.total_amount) FROM purchase_receipts pr
                                 WHERE pr.studio_id = s.studio_id AND pr.supplier_id = s.id AND pr.status = 'CONFIRMED'), 0) AS total_purchased
                FROM suppliers s
                WHERE s.studio_id = ?
                """);

        if (!includeInactive) {
            sql.append(" AND s.is_active = TRUE");
        }
        if (search != null && !search.isBlank()) {
            String kw = "%" + search.trim().toLowerCase(Locale.ROOT) + "%";
            sql.append(" AND (LOWER(s.name) LIKE ? OR LOWER(s.code) LIKE ? OR LOWER(COALESCE(s.phone,'')) LIKE ? OR LOWER(COALESCE(s.contact_person,'')) LIKE ?)");
            params.add(kw);
            params.add(kw);
            params.add(kw);
            params.add(kw);
        }
        sql.append(" ORDER BY s.is_active DESC, s.name ASC");

        return jdbc.query(sql.toString(), (rs, row) -> new SupplierResponse(
                rs.getLong("id"),
                rs.getString("code"),
                rs.getString("name"),
                rs.getString("contact_person"),
                rs.getString("phone"),
                rs.getString("email"),
                rs.getString("address"),
                rs.getString("tax_code"),
                rs.getString("note"),
                rs.getBoolean("is_active"),
                rs.getLong("receipt_count"),
                rs.getBigDecimal("total_purchased") == null ? BigDecimal.ZERO : rs.getBigDecimal("total_purchased"),
                toInstant(rs.getTimestamp("created_at"))
        ), params.toArray());
    }

    @Transactional(readOnly = true)
    public SupplierResponse get(Long id) {
        Long studioId = StudioContext.currentStudioId();
        List<SupplierResponse> rows = jdbc.query("""
                SELECT s.id, s.code, s.name, s.contact_person, s.phone, s.email,
                       s.address, s.tax_code, s.note, s.is_active, s.created_at,
                       COALESCE((SELECT COUNT(*) FROM purchase_receipts pr
                                 WHERE pr.studio_id = s.studio_id AND pr.supplier_id = s.id AND pr.status = 'CONFIRMED'), 0) AS receipt_count,
                       COALESCE((SELECT SUM(pr.total_amount) FROM purchase_receipts pr
                                 WHERE pr.studio_id = s.studio_id AND pr.supplier_id = s.id AND pr.status = 'CONFIRMED'), 0) AS total_purchased
                FROM suppliers s
                WHERE s.id = ? AND s.studio_id = ?
                """, (rs, row) -> new SupplierResponse(
                rs.getLong("id"),
                rs.getString("code"),
                rs.getString("name"),
                rs.getString("contact_person"),
                rs.getString("phone"),
                rs.getString("email"),
                rs.getString("address"),
                rs.getString("tax_code"),
                rs.getString("note"),
                rs.getBoolean("is_active"),
                rs.getLong("receipt_count"),
                rs.getBigDecimal("total_purchased") == null ? BigDecimal.ZERO : rs.getBigDecimal("total_purchased"),
                toInstant(rs.getTimestamp("created_at"))
        ), id, studioId);
        if (rows.isEmpty()) {
            throw new ResourceNotFoundException("Không tìm thấy nhà cung cấp: " + id);
        }
        return rows.get(0);
    }

    @Transactional
    public SupplierResponse create(SaveSupplierRequest req) {
        Long studioId = StudioContext.currentStudioId();
        String code = normalizeCode(req.code(), studioId);
        Integer dup = jdbc.queryForObject(
                "SELECT COUNT(*) FROM suppliers WHERE studio_id = ? AND LOWER(code) = LOWER(?)",
                Integer.class, studioId, code);
        if (dup != null && dup > 0) {
            throw new BadRequestException("Mã nhà cung cấp đã tồn tại: " + code);
        }

        Long id = jdbc.queryForObject("""
                INSERT INTO suppliers (studio_id, code, name, contact_person, phone, email, address, tax_code, note, is_active)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                RETURNING id
                """, Long.class,
                studioId,
                code,
                req.name().trim(),
                trimOrNull(req.contactPerson()),
                trimOrNull(req.phone()),
                trimOrNull(req.email()),
                trimOrNull(req.address()),
                trimOrNull(req.taxCode()),
                trimOrNull(req.note()),
                req.isActive() == null || req.isActive()
        );
        return get(id);
    }

    @Transactional
    public SupplierResponse update(Long id, SaveSupplierRequest req) {
        Long studioId = StudioContext.currentStudioId();
        SupplierResponse existing = get(id);
        String code = (req.code() == null || req.code().isBlank())
                ? existing.code()
                : req.code().trim().toUpperCase(Locale.ROOT);

        Integer dup = jdbc.queryForObject(
                "SELECT COUNT(*) FROM suppliers WHERE studio_id = ? AND LOWER(code) = LOWER(?) AND id <> ?",
                Integer.class, studioId, code, id);
        if (dup != null && dup > 0) {
            throw new BadRequestException("Mã nhà cung cấp đã tồn tại: " + code);
        }

        jdbc.update("""
                UPDATE suppliers
                SET code = ?, name = ?, contact_person = ?, phone = ?, email = ?,
                    address = ?, tax_code = ?, note = ?, is_active = ?, updated_at = now()
                WHERE id = ? AND studio_id = ?
                """,
                code,
                req.name().trim(),
                trimOrNull(req.contactPerson()),
                trimOrNull(req.phone()),
                trimOrNull(req.email()),
                trimOrNull(req.address()),
                trimOrNull(req.taxCode()),
                trimOrNull(req.note()),
                req.isActive() == null ? existing.isActive() : req.isActive(),
                id,
                studioId
        );
        return get(id);
    }

    @Transactional
    public SupplierResponse toggle(Long id) {
        Long studioId = StudioContext.currentStudioId();
        SupplierResponse existing = get(id);
        jdbc.update("UPDATE suppliers SET is_active = ?, updated_at = now() WHERE id = ? AND studio_id = ?",
                !existing.isActive(), id, studioId);
        return get(id);
    }

    private String normalizeCode(String raw, Long studioId) {
        if (raw != null && !raw.isBlank()) {
            String cleaned = raw.trim().toUpperCase(Locale.ROOT);
            if (!cleaned.matches("[A-Z0-9._-]{2,40}")) {
                throw new BadRequestException("Mã NCC chỉ gồm chữ, số và ký tự . _ - (2-40 ký tự)");
            }
            return cleaned;
        }
        Long count = jdbc.queryForObject("SELECT COUNT(*) FROM suppliers WHERE studio_id = ?", Long.class, studioId);
        long next = (count == null ? 0 : count) + 1;
        String candidate = String.format("NCC-%03d", next);
        Integer dup = jdbc.queryForObject(
                "SELECT COUNT(*) FROM suppliers WHERE studio_id = ? AND LOWER(code) = LOWER(?)",
                Integer.class, studioId, candidate);
        if (dup != null && dup > 0) {
            return "NCC-" + UUID.randomUUID().toString().substring(0, 6).toUpperCase(Locale.ROOT);
        }
        return candidate;
    }

    private String trimOrNull(String value) {
        if (value == null || value.isBlank()) return null;
        return value.trim();
    }

    private Instant toInstant(Timestamp ts) {
        return ts == null ? null : ts.toInstant();
    }
}
