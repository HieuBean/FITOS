package com.fitos.invoice;

import com.fitos.exception.BadRequestException;
import com.fitos.exception.ResourceNotFoundException;
import com.fitos.invoice.InvoiceDtos.*;
import com.fitos.promotion.PromotionDtos.VipStatus;
import com.fitos.promotion.PromotionService;
import com.fitos.security.StudioContext;
import lombok.RequiredArgsConstructor;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType0Font;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.text.NumberFormat;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class InvoiceService {
    private static final ZoneId ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final DateTimeFormatter DT_FMT = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm").withZone(ZONE);
    private final JdbcTemplate jdbc;
    private final PromotionService promotionService;

    private static final String BASE = """
            FROM orders o
            JOIN customers c ON c.id=o.customer_id AND c.studio_id=o.studio_id
            LEFT JOIN studio_employees se ON se.id=o.confirmed_employee_id AND se.studio_id=o.studio_id
            LEFT JOIN users u ON u.id=COALESCE(o.confirmed_by, o.created_by) AND u.studio_id=o.studio_id
            WHERE o.studio_id=? AND o.status='PAID' AND o.order_type <> 'RETAIL_RETURN'
            """;

    private static final String FIELDS = """
            SELECT o.id, o.order_reference, o.order_type,
                   c.id AS customer_id, c.full_name, c.phone,
                   COALESCE(NULLIF(o.shipping_address, ''), c.address) AS shipping_address,
                   COALESCE(o.confirmed_by_code, se.employee_code, CASE WHEN u.id IS NOT NULL THEN COALESCE(u.employee_code, 'NV-' || LPAD(u.id::text, 4, '0')) ELSE NULL END) AS employee_code,
                   COALESCE(o.confirmed_by_name, se.full_name, u.full_name, 'Chưa xác định') employee_name,
                   o.subtotal_amount, o.discount_amount, o.discount_code, o.discount_reason,
                   o.total_amount,
                   COALESCE((SELECT SUM(r.total_amount) FROM orders r
                             WHERE r.studio_id=o.studio_id AND r.parent_order_id=o.id
                               AND r.order_type='RETAIL_RETURN' AND r.status='REFUNDED'),0) returned_amount,
                   o.notes,
                   COALESCE(o.paid_at,o.created_at) event_at
            """;

    private record RawSummary(Long id, String reference, String type, Long customerId, String customerName,
                              String customerPhone, String shippingAddress, String employeeCode, String employeeName,
                              BigDecimal subtotal, BigDecimal discount,
                              String discountCode, String discountReason, BigDecimal total, BigDecimal returned,
                              String notes, Timestamp at) {}

    @Transactional(readOnly = true)
    public Page search(SearchRequest request) {
        int page = request == null || request.page() == null ? 0 : Math.max(0, request.page());
        int size = request == null || request.size() == null ? 20 : Math.min(100, Math.max(1, request.size()));
        Long studioId = StudioContext.currentStudioId();
        List<Object> params = new ArrayList<>();
        params.add(studioId);
        StringBuilder condition = new StringBuilder();

        // 1) Tìm kiếm nhanh (Mã HĐ, Tên/SĐT KH, Mã NV/Tên NV, Mã KM)
        if (request != null && request.keyword() != null && !request.keyword().isBlank()) {
            String keyword = request.keyword().trim();
            if (keyword.length() > 100) throw new BadRequestException("Từ khóa tìm kiếm quá dài");
            condition.append(" AND (POSITION(LOWER(?) IN LOWER(o.order_reference)) > 0")
                    .append(" OR POSITION(LOWER(?) IN LOWER(c.full_name)) > 0")
                    .append(" OR POSITION(LOWER(?) IN LOWER(COALESCE(c.phone,''))) > 0")
                    .append(" OR POSITION(LOWER(?) IN LOWER(COALESCE(o.confirmed_by_code, se.employee_code, u.employee_code, ''))) > 0")
                    .append(" OR POSITION(LOWER(?) IN LOWER(COALESCE(o.confirmed_by_name, se.full_name, u.full_name, ''))) > 0")
                    .append(" OR POSITION(LOWER(?) IN LOWER(COALESCE(o.discount_code,''))) > 0)");
            for (int i = 0; i < 6; i++) params.add(keyword);
        }

        // 2) Bộ lọc phạm vi ngày & loại đơn
        if (request != null && request.orderType() != null && !request.orderType().isBlank()) {
            condition.append(" AND o.order_type = ?");
            params.add(request.orderType().trim().toUpperCase(Locale.ROOT));
        }
        if (request != null && request.from() != null) {
            condition.append(" AND COALESCE(o.paid_at, o.created_at) >= ?");
            params.add(Timestamp.from(request.from().atStartOfDay(ZONE).toInstant()));
        }
        if (request != null && request.to() != null) {
            condition.append(" AND COALESCE(o.paid_at, o.created_at) < ?");
            params.add(Timestamp.from(request.to().plusDays(1).atStartOfDay(ZONE).toInstant()));
        }

        // 3) Tìm kiếm nâng cao kết hợp toán tử AND hoặc OR (Khách hàng, Mã/Tên Nhân viên, Mã KM, Khoảng tổng tiền)
        if (request != null) {
            boolean useOr = "OR".equalsIgnoreCase(request.matchMode());
            List<String> advClauses = new ArrayList<>();
            List<Object> advParams = new ArrayList<>();

            if (request.customerKeyword() != null && !request.customerKeyword().isBlank()) {
                String ck = request.customerKeyword().trim();
                advClauses.add("(POSITION(LOWER(?) IN LOWER(c.full_name)) > 0 OR POSITION(LOWER(?) IN LOWER(COALESCE(c.phone,''))) > 0)");
                advParams.add(ck);
                advParams.add(ck);
            }
            if (request.employeeKeyword() != null && !request.employeeKeyword().isBlank()) {
                String ek = request.employeeKeyword().trim();
                advClauses.add("(POSITION(LOWER(?) IN LOWER(COALESCE(o.confirmed_by_code, se.employee_code, u.employee_code, ''))) > 0 OR POSITION(LOWER(?) IN LOWER(COALESCE(o.confirmed_by_name, se.full_name, u.full_name, ''))) > 0)");
                advParams.add(ek);
                advParams.add(ek);
            }
            if (request.discountKeyword() != null && !request.discountKeyword().isBlank()) {
                String dk = request.discountKeyword().trim();
                advClauses.add("(POSITION(LOWER(?) IN LOWER(COALESCE(o.discount_code,''))) > 0 OR POSITION(LOWER(?) IN LOWER(COALESCE(o.discount_reason,''))) > 0)");
                advParams.add(dk);
                advParams.add(dk);
            }
            if (request.minAmount() != null || request.maxAmount() != null) {
                if (request.minAmount() != null && request.maxAmount() != null) {
                    if (request.minAmount().compareTo(request.maxAmount()) > 0) {
                        throw new BadRequestException("Tổng tiền tối thiểu không được lớn hơn tổng tiền tối đa");
                    }
                    advClauses.add("(o.total_amount >= ? AND o.total_amount <= ?)");
                    advParams.add(request.minAmount());
                    advParams.add(request.maxAmount());
                } else if (request.minAmount() != null) {
                    advClauses.add("(o.total_amount >= ?)");
                    advParams.add(request.minAmount());
                } else {
                    advClauses.add("(o.total_amount <= ?)");
                    advParams.add(request.maxAmount());
                }
            }

            if (!advClauses.isEmpty()) {
                String joiner = useOr ? " OR " : " AND ";
                condition.append(" AND (").append(String.join(joiner, advClauses)).append(")");
                params.addAll(advParams);
            }
        }

        Long total = jdbc.queryForObject("SELECT count(*) " + BASE + condition,
                Long.class, params.toArray());
        List<Object> pageParams = new ArrayList<>(params);
        pageParams.add(size);
        pageParams.add(page * size);

        List<RawSummary> rawRows = jdbc.query(FIELDS + BASE + condition
                        + " ORDER BY COALESCE(o.paid_at,o.created_at) DESC, o.id DESC LIMIT ? OFFSET ?",
                (rs, index) -> mapRaw(rs), pageParams.toArray());

        Map<Long, VipStatus> vipMap = promotionService.getVipStatusMap(
                studioId, rawRows.stream().map(RawSummary::customerId).distinct().toList());

        List<Summary> rows = rawRows.stream()
                .map(r -> toSummary(r, vipMap.get(r.customerId())))
                .toList();
        return new Page(rows, total == null ? 0 : total, page, size);
    }

    @Transactional(readOnly = true)
    public Detail get(Long id) {
        Long studioId = StudioContext.currentStudioId();
        List<RawSummary> rawRows = jdbc.query(FIELDS + BASE + " AND o.id=?",
                (rs, index) -> mapRaw(rs), studioId, id);
        if (rawRows.isEmpty()) throw new ResourceNotFoundException("Không tìm thấy hóa đơn: " + id);
        RawSummary raw = rawRows.get(0);
        VipStatus vip = promotionService.getCustomerVipStatus(studioId, raw.customerId());
        Summary invoiceSummary = toSummary(raw, vip);

        List<Item> items = jdbc.query("""
                SELECT oi.id, oi.item_type, oi.product_id, COALESCE(oi.item_name,p.name,'Mặt hàng'),
                       oi.quantity, oi.unit_price, oi.total_price
                FROM order_items oi LEFT JOIN products p
                  ON p.id=oi.product_id AND p.studio_id=oi.studio_id
                WHERE oi.order_id=? AND oi.studio_id=? ORDER BY oi.id
                """, (rs, index) -> new Item(rs.getLong(1), rs.getString(2),
                (Long) rs.getObject(3), rs.getString(4), rs.getInt(5),
                rs.getBigDecimal(6), rs.getBigDecimal(7)), id, studioId);

        List<Summary> returns = jdbc.query("""
                SELECT r.id, r.order_reference, r.order_type,
                       c.id AS customer_id, c.full_name, c.phone,
                       COALESCE(NULLIF(r.shipping_address, ''), c.address) AS shipping_address,
                       CASE WHEN u.id IS NOT NULL THEN COALESCE(u.employee_code, 'NV-' || LPAD(u.id::text, 4, '0')) ELSE NULL END AS employee_code,
                       COALESCE(u.full_name,'Chưa xác định') employee_name,
                       r.subtotal_amount, r.discount_amount, r.discount_code, r.discount_reason,
                       r.total_amount, 0::numeric returned_amount, r.notes, r.created_at event_at
                FROM orders r JOIN customers c ON c.id=r.customer_id AND c.studio_id=r.studio_id
                LEFT JOIN users u ON u.id=COALESCE(r.confirmed_by, r.created_by) AND u.studio_id=r.studio_id
                WHERE r.studio_id=? AND r.parent_order_id=? AND r.order_type='RETAIL_RETURN'
                  AND r.status='REFUNDED' ORDER BY r.created_at
                """, (rs, index) -> toSummary(mapRaw(rs), vip), studioId, id);
        return new Detail(invoiceSummary, items, returns);
    }

    @Transactional(readOnly = true)
    public byte[] exportPdf(Long id) {
        Detail detail = get(id);
        Summary inv = detail.invoice();
        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PDType0Font font = PDType0Font.load(doc, locateFont());
            PDPage page = new PDPage(PDRectangle.A4);
            doc.addPage(page);
            try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                float y = 790f;
                y = writePdfLine(cs, font, 14, 36, y, "FITOS STUDIO - HÓA ĐƠN BÁN HÀNG (IN ẤN)");
                y = writePdfLine(cs, font, 10, 36, y - 4, "Mã hóa đơn: " + inv.reference() + "  |  Ngày lập: " + DT_FMT.format(inv.paidAt()));
                y = writePdfLine(cs, font, 10, 36, y, "Khách hàng: " + inv.customerName()
                        + (inv.customerPhone() != null ? " (" + inv.customerPhone() + ")" : "")
                        + (inv.customerIsVip() ? " - [" + inv.customerVipLabel() + "]" : ""));
                if (inv.shippingAddress() != null && !inv.shippingAddress().isBlank()) {
                    y = writePdfLine(cs, font, 10, 36, y, "Địa chỉ nhận hàng: " + inv.shippingAddress());
                }
                String empDisplay = (inv.employeeCode() != null ? "[" + inv.employeeCode() + "] " : "") + inv.employeeName();
                y = writePdfLine(cs, font, 10, 36, y, "Nhân viên xác nhận: " + empDisplay);
                y = writePdfLine(cs, font, 10, 36, y - 6, "-----------------------------------------------------------------------------------------");
                y = writePdfLine(cs, font, 10, 36, y, "CHI TIẾT MẶT HÀNG (CTHD):");
                int idx = 1;
                for (Item item : detail.items()) {
                    if (y < 100) break;
                    String rowText = String.format("%d. %s  |  SL: %d  |  Đơn giá: %s  |  Thành tiền: %s",
                            idx++, item.name(), item.quantity(), fmtMoney(item.unitPrice()), fmtMoney(item.totalPrice()));
                    y = writePdfLine(cs, font, 9, 42, y, rowText);
                }
                y = writePdfLine(cs, font, 10, 36, y - 4, "-----------------------------------------------------------------------------------------");
                y = writePdfLine(cs, font, 10, 36, y, "Giá trước giảm (Tạm tính): " + fmtMoney(inv.subtotalAmount()));
                y = writePdfLine(cs, font, 10, 36, y, "Giảm giá / Khuyến mãi"
                        + (inv.discountCode() != null ? " (" + inv.discountCode() + ")" : "")
                        + ": -" + fmtMoney(inv.discountAmount()));
                if (inv.discountReason() != null && !inv.discountReason().isBlank()) {
                    y = writePdfLine(cs, font, 9, 36, y, "Chi tiết KM: " + inv.discountReason());
                }
                y = writePdfLine(cs, font, 12, 36, y - 4, "TỔNG THANH TOÁN (SAU GIẢM): " + fmtMoney(inv.totalAmount()));
                if (inv.notes() != null && !inv.notes().isBlank()) {
                    y = writePdfLine(cs, font, 9, 36, y - 4, "Ghi chú: " + inv.notes());
                }
                writePdfLine(cs, font, 9, 36, y - 16, "Cảm ơn Quý khách đã mua sắm và tập luyện tại hệ thống FITOS!");
            }
            doc.save(out);
            return out.toByteArray();
        } catch (IOException ex) {
            throw new IllegalStateException("Không xuất được PDF hóa đơn", ex);
        }
    }

    private float writePdfLine(PDPageContentStream cs, PDType0Font font, int size, float x, float y, String text) throws IOException {
        String safe = text == null ? "" : text.replace('\n', ' ').replace('\r', ' ');
        if (safe.length() > 105) {
            safe = safe.substring(0, 102) + "...";
        }
        cs.beginText();
        cs.setFont(font, size);
        cs.newLineAtOffset(x, y);
        cs.showText(safe);
        cs.endText();
        return y - (size + 6);
    }

    private String fmtMoney(BigDecimal value) {
        return NumberFormat.getNumberInstance(Locale.forLanguageTag("vi-VN"))
                .format(value == null ? BigDecimal.ZERO : value) + " đ";
    }

    private File locateFont() {
        for (String path : List.of(
                "C:/Windows/Fonts/arial.ttf",
                "/usr/share/fonts/dejavu/DejaVuSans.ttf",
                "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
                "/usr/share/fonts/truetype/liberation2/LiberationSans-Regular.ttf",
                "/System/Library/Fonts/Supplemental/Arial.ttf",
                "/System/Library/Fonts/Supplemental/Arial Unicode.ttf")) {
            File file = new File(path);
            if (file.isFile()) return file;
        }
        throw new IllegalStateException("Máy chủ thiếu font Unicode để xuất PDF");
    }

    @Transactional
    public Detail updateNote(Long id, UpdateNoteRequest req) {
        Long studioId = StudioContext.currentStudioId();
        int updated = jdbc.update("""
                UPDATE orders SET notes = ?, updated_at = now()
                WHERE id = ? AND studio_id = ? AND status = 'PAID' AND order_type <> 'RETAIL_RETURN'
                """, req == null || req.notes() == null || req.notes().isBlank() ? null : req.notes().trim(), id, studioId);
        if (updated == 0) {
            throw new ResourceNotFoundException("Không tìm thấy hóa đơn: " + id);
        }
        return get(id);
    }

    private RawSummary mapRaw(ResultSet rs) throws SQLException {
        return new RawSummary(
                rs.getLong("id"),
                rs.getString("order_reference"),
                rs.getString("order_type"),
                rs.getLong("customer_id"),
                rs.getString("full_name"),
                rs.getString("phone"),
                rs.getString("shipping_address"),
                rs.getString("employee_code"),
                rs.getString("employee_name"),
                rs.getBigDecimal("subtotal_amount"),
                rs.getBigDecimal("discount_amount"),
                rs.getString("discount_code"),
                rs.getString("discount_reason"),
                rs.getBigDecimal("total_amount"),
                rs.getBigDecimal("returned_amount"),
                rs.getString("notes"),
                rs.getTimestamp("event_at")
        );
    }

    private Summary toSummary(RawSummary r, VipStatus vip) {
        BigDecimal subtotal = r.subtotal() == null ? r.total() : r.subtotal();
        BigDecimal discount = r.discount() == null ? BigDecimal.ZERO : r.discount();
        BigDecimal returned = r.returned() == null ? BigDecimal.ZERO : r.returned();
        return new Summary(
                r.id(),
                r.reference(),
                r.type(),
                r.customerId(),
                r.customerName(),
                r.customerPhone(),
                r.shippingAddress(),
                vip != null && vip.isVip(),
                vip != null ? vip.vipLabel() : "Thành viên",
                r.employeeCode(),
                r.employeeName(),
                subtotal,
                discount,
                r.discountCode(),
                r.discountReason(),
                r.total(),
                returned,
                r.total().subtract(returned),
                r.notes(),
                r.at().toInstant()
        );
    }
}
