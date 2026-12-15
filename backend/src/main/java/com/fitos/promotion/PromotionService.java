package com.fitos.promotion;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fitos.exception.BadRequestException;
import com.fitos.exception.ResourceNotFoundException;
import com.fitos.promotion.PromotionDtos.*;
import com.fitos.security.StudioContext;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Date;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.text.NumberFormat;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.*;

@Service
@RequiredArgsConstructor
public class PromotionService {

    private static final ZoneId ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    public static final BigDecimal SILVER_THRESHOLD = new BigDecimal("2000000.00");
    public static final BigDecimal VIP_THRESHOLD = new BigDecimal("5000000.00");
    public static final BigDecimal VVIP_THRESHOLD = new BigDecimal("15000000.00");
    private static final BigDecimal MAX_AUTO_VIP_DISCOUNT = new BigDecimal("300000.00");

    private final JdbcTemplate jdbc;
    private final ObjectMapper objectMapper;

    // =============================================================== VIP Policy

    @Transactional(readOnly = true)
    public Map<Long, VipStatus> getVipStatusMap(Long studioId, Collection<Long> customerIds) {
        if (customerIds == null || customerIds.isEmpty()) {
            return Map.of();
        }
        String placeholders = String.join(",", Collections.nCopies(customerIds.size(), "?"));
        List<Object> params = new ArrayList<>();
        params.add(studioId);
        params.addAll(customerIds);

        String sql = """
                SELECT c.id,
                       c.is_vip_manual,
                       COALESCE((SELECT SUM(o.total_amount) FROM orders o
                                 WHERE o.studio_id = c.studio_id AND o.customer_id = c.id
                                   AND o.status = 'PAID' AND o.order_type <> 'RETAIL_RETURN'), 0)
                       - COALESCE((SELECT SUM(r.total_amount) FROM orders r
                                   WHERE r.studio_id = c.studio_id AND r.customer_id = c.id
                                     AND r.status = 'REFUNDED' AND r.order_type = 'RETAIL_RETURN'), 0) AS net_spent,
                       COALESCE((SELECT COUNT(*) FROM orders o
                                 WHERE o.studio_id = c.studio_id AND o.customer_id = c.id
                                   AND o.status = 'PAID' AND o.order_type <> 'RETAIL_RETURN'), 0) AS paid_orders
                FROM customers c
                WHERE c.studio_id = ? AND c.id IN (%s)
                """.formatted(placeholders);

        Map<Long, VipStatus> map = new HashMap<>();
        jdbc.query(sql, rs -> {
            long id = rs.getLong("id");
            boolean manualVip = rs.getBoolean("is_vip_manual");
            BigDecimal netSpent = money(rs.getBigDecimal("net_spent"));
            if (netSpent.signum() < 0) netSpent = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
            long paidOrders = rs.getLong("paid_orders");
            map.put(id, buildVipStatus(netSpent, paidOrders, manualVip));
        }, params.toArray());

        for (Long cid : customerIds) {
            map.computeIfAbsent(cid, k -> buildVipStatus(BigDecimal.ZERO, 0L, false));
        }
        return map;
    }

    @Transactional
    public void releaseUsedCount(Long studioId, Long promotionId) {
        if (studioId == null || promotionId == null) return;
        jdbc.update(
                "UPDATE promotions SET used_count = GREATEST(used_count - 1, 0), updated_at = now() " +
                        "WHERE id = ? AND studio_id = ?",
                promotionId, studioId);
    }

    @Transactional(readOnly = true)
    public VipStatus getCustomerVipStatus(Long studioId, Long customerId) {
        if (customerId == null) {
            return buildVipStatus(BigDecimal.ZERO, 0L, false);
        }
        return getVipStatusMap(studioId, List.of(customerId))
                .getOrDefault(customerId, buildVipStatus(BigDecimal.ZERO, 0L, false));
    }

    public static VipStatus buildVipStatus(BigDecimal rawSpent, long paidOrders, boolean manualVip) {
        BigDecimal netSpent = money(rawSpent);
        if (netSpent.signum() < 0) netSpent = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);

        String tier;
        String label;
        int vipPercent;
        boolean isVip;

        if (netSpent.compareTo(VVIP_THRESHOLD) >= 0) {
            tier = "VVIP";
            label = "Kim Cương VVIP";
            vipPercent = 8;
            isVip = true;
        } else if (netSpent.compareTo(VIP_THRESHOLD) >= 0 || manualVip) {
            tier = "VIP";
            label = manualVip && netSpent.compareTo(VIP_THRESHOLD) < 0 ? "KH VIP (Đặc cách)" : "Vàng VIP";
            vipPercent = 5;
            isVip = true;
        } else if (netSpent.compareTo(SILVER_THRESHOLD) >= 0) {
            tier = "SILVER";
            label = "Thành viên Bạc";
            vipPercent = 0;
            isVip = false;
        } else {
            tier = "STANDARD";
            label = "Thành viên";
            vipPercent = 0;
            isVip = false;
        }

        BigDecimal toVip = isVip
                ? BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP)
                : VIP_THRESHOLD.subtract(netSpent).max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);

        return new VipStatus(isVip, tier, label, vipPercent, netSpent, paidOrders, VIP_THRESHOLD, toVip);
    }

    // =============================================================== CRUD

    @Transactional(readOnly = true)
    public List<PromotionResponse> list(boolean includeInactive) {
        Long studioId = StudioContext.currentStudioId();
        String sql = """
                SELECT * FROM promotions
                WHERE studio_id = ? %s
                ORDER BY is_active DESC, auto_apply DESC, created_at DESC, id DESC
                """.formatted(includeInactive ? "" : "AND is_active = TRUE");
        return jdbc.query(sql, (rs, row) -> mapPromotion(rs), studioId);
    }

    @Transactional(readOnly = true)
    public PromotionResponse get(Long id) {
        Long studioId = StudioContext.currentStudioId();
        List<PromotionResponse> rows = jdbc.query(
                "SELECT * FROM promotions WHERE id = ? AND studio_id = ?",
                (rs, row) -> mapPromotion(rs), id, studioId);
        if (rows.isEmpty()) {
            throw new ResourceNotFoundException("Không tìm thấy chương trình khuyến mãi: " + id);
        }
        return rows.get(0);
    }

    @Transactional(readOnly = true)
    public List<PromotionAppliedOrder> listAppliedOrders(Long id) {
        Long studioId = StudioContext.currentStudioId();
        PromotionResponse promo = get(id);
        return jdbc.query("""
                SELECT o.id, o.order_reference,
                       COALESCE(c.full_name, 'Khách lẻ') AS customer_name,
                       c.phone AS customer_phone,
                       COALESCE(o.confirmed_by_code, se.employee_code, u.employee_code) AS employee_code,
                       COALESCE(o.confirmed_by_name, se.full_name, u.full_name, 'Chưa xác định') AS employee_name,
                       o.subtotal_amount, o.discount_amount, o.total_amount,
                       COALESCE(o.paid_at, o.created_at) AS paid_at
                FROM orders o
                LEFT JOIN customers c ON c.id = o.customer_id AND c.studio_id = o.studio_id
                LEFT JOIN studio_employees se ON se.id = o.confirmed_employee_id AND se.studio_id = o.studio_id
                LEFT JOIN users u ON u.id = COALESCE(o.confirmed_by, o.created_by) AND u.studio_id = o.studio_id
                WHERE o.studio_id = ?
                  AND o.status = 'PAID'
                  AND o.order_type <> 'RETAIL_RETURN'
                  AND (o.promotion_id = ?
                       OR UPPER(COALESCE(o.discount_code, '')) = UPPER(?)
                       OR (o.discount_amount > 0 AND ? = TRUE AND POSITION(UPPER(?) IN UPPER(COALESCE(o.discount_reason, ''))) > 0))
                ORDER BY COALESCE(o.paid_at, o.created_at) DESC, o.id DESC
                LIMIT 50
                """,
                (rs, row) -> new PromotionAppliedOrder(
                        rs.getLong("id"),
                        rs.getString("order_reference"),
                        rs.getString("customer_name"),
                        rs.getString("customer_phone"),
                        rs.getString("employee_code"),
                        rs.getString("employee_name"),
                        rs.getBigDecimal("subtotal_amount"),
                        rs.getBigDecimal("discount_amount"),
                        rs.getBigDecimal("total_amount"),
                        rs.getTimestamp("paid_at").toInstant()
                ),
                studioId, promo.id(), promo.code(), promo.autoApply(), promo.code()
        );
    }

    @Transactional
    public PromotionResponse create(SavePromotionRequest req) {
        Long studioId = StudioContext.currentStudioId();
        validateRequest(req);
        String code = req.code().trim().toUpperCase(Locale.ROOT);
        Integer dup = jdbc.queryForObject(
                "SELECT COUNT(*) FROM promotions WHERE studio_id = ? AND UPPER(code) = ?",
                Integer.class, studioId, code);
        if (dup != null && dup > 0) {
            throw new BadRequestException("Mã khuyến mãi đã tồn tại: " + code);
        }

        String campaignKind = resolveCampaignKind(req);
        String configJson = serializeConfig(req.config());

        Long id = jdbc.queryForObject("""
                INSERT INTO promotions
                (studio_id, code, name, description, promo_type, campaign_kind, discount_value, step_amount,
                 min_order_amount, min_quantity, max_discount_amount, vip_only, auto_apply,
                 usage_limit, valid_from, valid_until, is_active, config_json)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb)
                RETURNING id
                """, Long.class,
                studioId,
                code,
                req.name().trim(),
                trimOrNull(req.description()),
                req.promoType(),
                campaignKind,
                money(req.discountValue()),
                "STEP_AMOUNT".equals(req.promoType()) ? money(req.stepAmount()) : null,
                money(req.minOrderAmount()),
                req.minQuantity() == null ? 1 : req.minQuantity(),
                req.maxDiscountAmount() == null ? null : money(req.maxDiscountAmount()),
                Boolean.TRUE.equals(req.vipOnly()),
                Boolean.TRUE.equals(req.autoApply()),
                req.usageLimit(),
                req.validFrom() == null ? null : Date.valueOf(req.validFrom()),
                req.validUntil() == null ? null : Date.valueOf(req.validUntil()),
                req.isActive() == null || req.isActive(),
                configJson
        );
        return get(id);
    }

    @Transactional
    public PromotionResponse update(Long id, SavePromotionRequest req) {
        Long studioId = StudioContext.currentStudioId();
        PromotionResponse existing = get(id);
        validateRequest(req);
        String code = req.code().trim().toUpperCase(Locale.ROOT);
        Integer dup = jdbc.queryForObject(
                "SELECT COUNT(*) FROM promotions WHERE studio_id = ? AND UPPER(code) = ? AND id <> ?",
                Integer.class, studioId, code, id);
        if (dup != null && dup > 0) {
            throw new BadRequestException("Mã khuyến mãi đã tồn tại: " + code);
        }

        String campaignKind = resolveCampaignKind(req);
        String configJson = serializeConfig(req.config());

        jdbc.update("""
                UPDATE promotions
                SET code = ?, name = ?, description = ?, promo_type = ?, campaign_kind = ?, discount_value = ?,
                    step_amount = ?, min_order_amount = ?, min_quantity = ?, max_discount_amount = ?,
                    vip_only = ?, auto_apply = ?, usage_limit = ?, valid_from = ?, valid_until = ?,
                    is_active = ?, config_json = ?::jsonb, updated_at = now()
                WHERE id = ? AND studio_id = ?
                """,
                code,
                req.name().trim(),
                trimOrNull(req.description()),
                req.promoType(),
                campaignKind,
                money(req.discountValue()),
                "STEP_AMOUNT".equals(req.promoType()) ? money(req.stepAmount()) : null,
                money(req.minOrderAmount()),
                req.minQuantity() == null ? 1 : req.minQuantity(),
                req.maxDiscountAmount() == null ? null : money(req.maxDiscountAmount()),
                Boolean.TRUE.equals(req.vipOnly()),
                Boolean.TRUE.equals(req.autoApply()),
                req.usageLimit(),
                req.validFrom() == null ? null : Date.valueOf(req.validFrom()),
                req.validUntil() == null ? null : Date.valueOf(req.validUntil()),
                req.isActive() == null ? existing.isActive() : req.isActive(),
                configJson,
                id,
                studioId
        );
        return get(id);
    }

    @Transactional
    public PromotionResponse toggle(Long id) {
        Long studioId = StudioContext.currentStudioId();
        PromotionResponse existing = get(id);
        jdbc.update("UPDATE promotions SET is_active = ?, updated_at = now() WHERE id = ? AND studio_id = ?",
                !existing.isActive(), id, studioId);
        return get(id);
    }

    @Transactional
    public void delete(Long id) {
        Long studioId = StudioContext.currentStudioId();
        int deleted = jdbc.update("DELETE FROM promotions WHERE id = ? AND studio_id = ?", id, studioId);
        if (deleted == 0) {
            throw new ResourceNotFoundException("Không tìm thấy chương trình khuyến mãi: " + id);
        }
    }

    // =============================================================== Pricing Engine

    @Transactional(readOnly = true)
    public PricingPreviewResponse preview(Long studioId, PreviewPricingRequest req) {
        return evaluateInternal(studioId, req.customerId(), money(req.subtotal()),
                req.totalQuantity() == null ? 1 : req.totalQuantity(),
                req.items(), req.discountCode(), req.manualDiscountAmount(), false);
    }

    @Transactional
    public PricingPreviewResponse applyAndConsume(Long studioId, Long customerId, BigDecimal subtotal,
                                                  int totalQuantity, String discountCode,
                                                  BigDecimal manualDiscountAmount) {
        return evaluateInternal(studioId, customerId, money(subtotal), Math.max(1, totalQuantity),
                null, discountCode, manualDiscountAmount, true);
    }

    @Transactional
    public PricingPreviewResponse applyAndConsume(Long studioId, Long customerId, BigDecimal subtotal,
                                                  int totalQuantity, List<CartItemInput> items,
                                                  String discountCode, BigDecimal manualDiscountAmount) {
        return evaluateInternal(studioId, customerId, money(subtotal), Math.max(1, totalQuantity),
                items, discountCode, manualDiscountAmount, true);
    }

    private PricingPreviewResponse evaluateInternal(Long studioId, Long customerId, BigDecimal subtotal,
                                                    int totalQuantity, List<CartItemInput> items,
                                                    String rawCode, BigDecimal manualDiscountAmount,
                                                    boolean consume) {
        LocalDateTime nowDt = LocalDateTime.now(ZONE);
        LocalDate today = nowDt.toLocalDate();
        VipStatus vip = getCustomerVipStatus(studioId, customerId);

        List<PromotionResponse> activePromos = jdbc.query(
                "SELECT * FROM promotions WHERE studio_id = ? AND is_active = TRUE ORDER BY id ASC",
                (rs, row) -> mapPromotion(rs), studioId);

        String requestedCode = (rawCode == null || rawCode.isBlank())
                ? null : rawCode.trim().toUpperCase(Locale.ROOT);

        List<AvailableVoucher> voucherList = new ArrayList<>();
        PromotionResponse bestProductAuto = null;
        BigDecimal bestProductAutoAmount = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        PromotionResponse bestOrderAuto = null;
        BigDecimal bestOrderAutoAmount = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);

        for (PromotionResponse p : activePromos) {
            String reason = ineligibilityReason(p, subtotal, totalQuantity, vip, today, nowDt);
            BigDecimal est;
            if (reason != null) {
                est = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
            } else if ("PRODUCT".equals(p.campaignKind())) {
                est = computeProductPromoAmount(p, items);
            } else {
                est = computePromoAmount(p, subtotal);
            }

            voucherList.add(new AvailableVoucher(
                    p.id(), p.code(), p.name(), p.description(), p.promoType(),
                    p.discountValue(), p.stepAmount(), p.minOrderAmount(), p.minQuantity(),
                    p.maxDiscountAmount(), p.vipOnly(), p.autoApply(), p.ruleSummary(),
                    reason == null && est.signum() > 0, reason, est, p.campaignKind()
            ));

            if (p.autoApply() && reason == null && est.signum() > 0
                    && (requestedCode == null || !requestedCode.equalsIgnoreCase(p.code()))) {
                if ("PRODUCT".equals(p.campaignKind())) {
                    if (est.compareTo(bestProductAutoAmount) > 0) {
                        bestProductAuto = p;
                        bestProductAutoAmount = est;
                    }
                } else {
                    if (est.compareTo(bestOrderAutoAmount) > 0) {
                        bestOrderAuto = p;
                        bestOrderAutoAmount = est;
                    }
                }
            }
        }

        List<DiscountLine> breakdown = new ArrayList<>();
        List<Long> appliedPromoIds = new ArrayList<>();
        BigDecimal remaining = subtotal;

        // 1) Khuyến mãi Theo sản phẩm tự động
        BigDecimal productDiscount = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        if (bestProductAuto != null && bestProductAutoAmount.signum() > 0 && remaining.signum() > 0) {
            productDiscount = bestProductAutoAmount.min(remaining);
            remaining = remaining.subtract(productDiscount);
            appliedPromoIds.add(bestProductAuto.id());
            breakdown.add(new DiscountLine(bestProductAuto.code(), "KM sản phẩm: " + bestProductAuto.name(), productDiscount));
        }

        // 2) Khuyến mãi Theo tổng đơn tự động (STEP_AMOUNT hoặc TIERED)
        BigDecimal orderAutoDiscount = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        if (bestOrderAuto != null && remaining.signum() > 0) {
            boolean allowWithProduct = allowsStacking(bestOrderAuto, "withProductPromo", true)
                    && (bestProductAuto == null || allowsStacking(bestProductAuto, "withOrderPromo", true));
            if (productDiscount.signum() == 0 || allowWithProduct) {
                BigDecimal orderAmt = computePromoAmount(bestOrderAuto, remaining);
                if (orderAmt.signum() > 0) {
                    orderAutoDiscount = orderAmt.min(remaining);
                    remaining = remaining.subtract(orderAutoDiscount);
                    appliedPromoIds.add(bestOrderAuto.id());
                    breakdown.add(new DiscountLine(bestOrderAuto.code(), "KM tự động: " + bestOrderAuto.name(), orderAutoDiscount));
                }
            }
        }

        BigDecimal autoDiscount = productDiscount.add(orderAutoDiscount).setScale(2, RoundingMode.HALF_UP);

        // 3) Mã giảm giá / Voucher riêng khách chọn hoặc nhập
        PromotionResponse chosenVoucher = null;
        BigDecimal voucherDiscount = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        if (requestedCode != null) {
            if (consume) {
                List<PromotionResponse> locked = jdbc.query(
                        "SELECT * FROM promotions WHERE studio_id = ? AND UPPER(code) = ? FOR UPDATE",
                        (rs, row) -> mapPromotion(rs), studioId, requestedCode);
                if (locked.isEmpty()) {
                    throw new BadRequestException("Mã giảm giá không tồn tại: " + requestedCode);
                }
                chosenVoucher = locked.get(0);
            } else {
                chosenVoucher = activePromos.stream()
                        .filter(p -> p.code().equalsIgnoreCase(requestedCode))
                        .findFirst()
                        .orElseThrow(() -> new BadRequestException("Mã giảm giá không tồn tại hoặc đã ngừng áp dụng: " + requestedCode));
            }
            String err = ineligibilityReason(chosenVoucher, subtotal, totalQuantity, vip, today, nowDt);
            if (err != null) {
                throw new BadRequestException("Không áp dụng được mã " + requestedCode + ": " + err);
            }
            if (bestProductAuto != null && !allowsStacking(chosenVoucher, "withProductPromo", true)) {
                throw new BadRequestException("Mã " + requestedCode + " không hỗ trợ cộng dồn với khuyến mãi sản phẩm đang áp dụng");
            }
            if (bestOrderAuto != null && !allowsStacking(chosenVoucher, "withOrderPromo", true)) {
                throw new BadRequestException("Mã " + requestedCode + " không hỗ trợ cộng dồn với khuyến mãi tổng đơn");
            }
            if (bestProductAuto != null && !allowsStacking(bestProductAuto, "withOtherVoucher", true)) {
                throw new BadRequestException("Khuyến mãi sản phẩm " + bestProductAuto.code() + " không cho phép dùng kèm mã voucher");
            }
            if (bestOrderAuto != null && !allowsStacking(bestOrderAuto, "withOtherVoucher", true)) {
                throw new BadRequestException("Khuyến mãi tổng đơn " + bestOrderAuto.code() + " không cho phép dùng kèm mã voucher");
            }
            if (chosenVoucher.autoApply()
                    && (("ORDER_TOTAL".equals(chosenVoucher.campaignKind()) && bestOrderAuto != null)
                        || ("PRODUCT".equals(chosenVoucher.campaignKind()) && bestProductAuto != null))) {
                throw new BadRequestException("Mã " + requestedCode + " là khuyến mãi tự động và không thể áp trùng loại với ưu đãi tự động hiện tại");
            }

            BigDecimal rawVoucher = "PRODUCT".equals(chosenVoucher.campaignKind())
                    ? computeProductPromoAmount(chosenVoucher, items)
                    : computePromoAmount(chosenVoucher, remaining);
            voucherDiscount = rawVoucher.min(remaining);
            if (voucherDiscount.signum() > 0) {
                remaining = remaining.subtract(voucherDiscount);
                appliedPromoIds.add(chosenVoucher.id());
                breakdown.add(new DiscountLine(chosenVoucher.code(), "Voucher " + chosenVoucher.code() + " (" + chosenVoucher.name() + ")", voucherDiscount));
            }
        }

        // 4) Ưu đãi tự động dành cho Khách hàng VIP (5% VIP / 8% VVIP, tối đa 300K)
        BigDecimal vipDiscount = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        boolean usedDedicatedVipVoucher = chosenVoucher != null && chosenVoucher.vipOnly();
        if (vip.isVip() && vip.vipDiscountPercent() > 0 && !usedDedicatedVipVoucher && remaining.signum() > 0) {
            BigDecimal rawVip = remaining.multiply(BigDecimal.valueOf(vip.vipDiscountPercent()))
                    .divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
            vipDiscount = rawVip.min(MAX_AUTO_VIP_DISCOUNT).min(remaining);
            if (vipDiscount.signum() > 0) {
                remaining = remaining.subtract(vipDiscount);
                breakdown.add(new DiscountLine("VIP-" + vip.vipTier(),
                        "Đặc quyền " + vip.vipLabel() + " (-" + vip.vipDiscountPercent() + "%)", vipDiscount));
            }
        }

        // 5) Giảm trực tiếp tại quầy
        BigDecimal manualDiscount = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        if (manualDiscountAmount != null && manualDiscountAmount.signum() > 0) {
            BigDecimal requestedManual = money(manualDiscountAmount);
            if (requestedManual.compareTo(subtotal) > 0) {
                throw new BadRequestException("Số tiền giảm giá vượt quá giá trị đơn hàng");
            }
            manualDiscount = requestedManual.min(remaining);
            if (manualDiscount.signum() > 0) {
                remaining = remaining.subtract(manualDiscount);
                breakdown.add(new DiscountLine("MANUAL", "Giảm giá trực tiếp tại quầy", manualDiscount));
            }
        }

        BigDecimal totalDiscount = subtotal.subtract(remaining).setScale(2, RoundingMode.HALF_UP);
        BigDecimal finalAmount = remaining.max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);

        PromotionResponse primaryPromo = chosenVoucher != null ? chosenVoucher
                : (bestOrderAuto != null ? bestOrderAuto : bestProductAuto);
        Long appliedPromoId = primaryPromo != null ? primaryPromo.id() : null;
        String appliedCode = primaryPromo != null ? primaryPromo.code() : null;

        if (consume) {
            for (Long pid : new LinkedHashSet<>(appliedPromoIds)) {
                int updated = jdbc.update(
                        "UPDATE promotions SET used_count = used_count + 1, updated_at = now() " +
                                "WHERE id = ? AND studio_id = ? AND (usage_limit IS NULL OR used_count < usage_limit)",
                        pid, studioId);
                if (updated == 0) {
                    throw new BadRequestException("Khuyến mãi đã hết lượt sử dụng, vui lòng tải lại giỏ hàng.");
                }
            }
        }

        String reasonSummary = breakdown.isEmpty() ? null
                : String.join(" + ", breakdown.stream()
                .map(d -> d.label() + " (-" + formatVnd(d.amount()) + ")")
                .toList());
        if (reasonSummary != null && reasonSummary.length() > 250) {
            reasonSummary = reasonSummary.substring(0, 247) + "...";
        }

        return new PricingPreviewResponse(
                subtotal,
                autoDiscount,
                vipDiscount,
                voucherDiscount,
                manualDiscount,
                totalDiscount,
                finalAmount,
                appliedPromoId,
                appliedCode,
                reasonSummary,
                vip,
                breakdown,
                voucherList
        );
    }

    public static BigDecimal computePromoAmount(PromotionResponse p, BigDecimal baseAmount) {
        if (baseAmount == null || baseAmount.signum() <= 0) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        BigDecimal raw;
        switch (p.promoType()) {
            case "PERCENT" -> raw = baseAmount.multiply(p.discountValue())
                    .divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
            case "FIXED" -> raw = p.discountValue().setScale(2, RoundingMode.HALF_UP);
            case "STEP_AMOUNT" -> {
                if (p.stepAmount() == null || p.stepAmount().signum() <= 0) {
                    raw = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
                } else {
                    BigDecimal steps = baseAmount.divideToIntegralValue(p.stepAmount());
                    raw = steps.multiply(p.discountValue()).setScale(2, RoundingMode.HALF_UP);
                }
            }
            case "TIERED" -> {
                raw = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
                if (p.config() != null && p.config().has("orderTiers") && p.config().get("orderTiers").isArray()) {
                    BigDecimal bestTierMin = BigDecimal.valueOf(-1);
                    for (JsonNode t : p.config().get("orderTiers")) {
                        BigDecimal minAmt = BigDecimal.valueOf(t.path("minAmount").asDouble(0));
                        BigDecimal discAmt = BigDecimal.valueOf(t.path("discountAmount").asDouble(0));
                        if (minAmt.signum() > 0 && discAmt.signum() > 0
                                && baseAmount.compareTo(minAmt) >= 0
                                && minAmt.compareTo(bestTierMin) > 0) {
                            bestTierMin = minAmt;
                            raw = discAmt.setScale(2, RoundingMode.HALF_UP);
                        }
                    }
                } else if (baseAmount.compareTo(p.minOrderAmount()) >= 0) {
                    raw = p.discountValue().setScale(2, RoundingMode.HALF_UP);
                }
            }
            case "FLAT_PRICE" -> raw = baseAmount.subtract(p.discountValue()).max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);
            default -> raw = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        if (p.maxDiscountAmount() != null && p.maxDiscountAmount().signum() > 0 && raw.compareTo(p.maxDiscountAmount()) > 0) {
            raw = p.maxDiscountAmount().setScale(2, RoundingMode.HALF_UP);
        }
        return raw.min(baseAmount).max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);
    }

    private static BigDecimal computeProductPromoAmount(PromotionResponse p, List<CartItemInput> items) {
        if (items == null || items.isEmpty()) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        JsonNode cfg = p.config();
        String scope = cfg != null ? cfg.path("productScope").asText("ALL") : "ALL";
        Set<Long> catIds = readIdSet(cfg, "categoryIds");
        Set<Long> prodIds = readIdSet(cfg, "productIds");

        BigDecimal totalOff = BigDecimal.ZERO;
        BigDecimal matchedSubtotal = BigDecimal.ZERO;
        for (CartItemInput item : items) {
            if (item.productId() == null || item.unitPrice() == null) continue;
            int qty = item.quantity() == null ? 1 : Math.max(1, item.quantity());
            boolean matches = switch (scope) {
                case "CATEGORIES" -> item.categoryId() != null && catIds.contains(item.categoryId());
                case "PRODUCTS" -> prodIds.contains(item.productId());
                default -> true;
            };
            if (!matches) continue;

            BigDecimal unit = item.unitPrice();
            BigDecimal lineSub = unit.multiply(BigDecimal.valueOf(qty));
            matchedSubtotal = matchedSubtotal.add(lineSub);

            BigDecimal lineOff = switch (p.promoType()) {
                case "PERCENT" -> lineSub.multiply(p.discountValue()).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
                case "FIXED" -> unit.min(p.discountValue()).multiply(BigDecimal.valueOf(qty));
                case "FLAT_PRICE" -> unit.subtract(p.discountValue()).max(BigDecimal.ZERO).multiply(BigDecimal.valueOf(qty));
                default -> BigDecimal.ZERO;
            };
            totalOff = totalOff.add(lineOff);
        }
        if (p.maxDiscountAmount() != null && p.maxDiscountAmount().signum() > 0 && totalOff.compareTo(p.maxDiscountAmount()) > 0) {
            totalOff = p.maxDiscountAmount();
        }
        return totalOff.min(matchedSubtotal).max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);
    }

    private static Set<Long> readIdSet(JsonNode cfg, String field) {
        if (cfg == null || !cfg.has(field) || !cfg.get(field).isArray()) {
            return Set.of();
        }
        Set<Long> set = new HashSet<>();
        for (JsonNode n : cfg.get(field)) {
            if (n.canConvertToLong()) set.add(n.asLong());
        }
        return set;
    }

    private static boolean allowsStacking(PromotionResponse p, String ruleKey, boolean defaultVal) {
        if (p.config() == null || !p.config().has("stacking")) return defaultVal;
        JsonNode stacking = p.config().get("stacking");
        return stacking.has(ruleKey) ? stacking.get(ruleKey).asBoolean(defaultVal) : defaultVal;
    }

    private String ineligibilityReason(PromotionResponse p, BigDecimal subtotal, int totalQuantity,
                                       VipStatus vip, LocalDate today, LocalDateTime nowDt) {
        if (!p.isActive()) return "Chương trình đã tạm dừng";
        if (p.config() != null) {
            String startAt = p.config().path("startAt").asText("");
            String endAt = p.config().path("endAt").asText("");
            if (!startAt.isBlank()) {
                try {
                    if (nowDt.isBefore(LocalDateTime.parse(startAt))) {
                        return "Chưa đến giờ áp dụng (" + startAt.replace('T', ' ') + ")";
                    }
                } catch (Exception ignored) {}
            } else if (p.validFrom() != null && today.isBefore(p.validFrom())) {
                return "Chưa đến ngày áp dụng (" + p.validFrom() + ")";
            }
            if (!endAt.isBlank()) {
                try {
                    if (nowDt.isAfter(LocalDateTime.parse(endAt))) {
                        return "Đã hết hạn (" + endAt.replace('T', ' ') + ")";
                    }
                } catch (Exception ignored) {}
            } else if (p.validUntil() != null && today.isAfter(p.validUntil())) {
                return "Đã hết hạn (" + p.validUntil() + ")";
            }
            String audience = p.config().path("targetAudience").asText("ALL");
            if ("NEW".equals(audience) && vip.paidOrders() > 0) {
                return "Chỉ dành riêng cho Khách hàng mới";
            }
        } else {
            if (p.validFrom() != null && today.isBefore(p.validFrom())) {
                return "Chưa đến ngày áp dụng (" + p.validFrom() + ")";
            }
            if (p.validUntil() != null && today.isAfter(p.validUntil())) {
                return "Đã hết hạn (" + p.validUntil() + ")";
            }
        }
        if (p.usageLimit() != null && p.usedCount() >= p.usageLimit()) {
            return "Đã hết lượt sử dụng";
        }
        if (p.vipOnly() && !vip.isVip()) {
            return "Chỉ dành riêng cho Khách hàng VIP";
        }
        if (p.minQuantity() > 1 && totalQuantity < p.minQuantity()) {
            return "Cần mua tối thiểu " + p.minQuantity() + " sản phẩm (hiện có " + totalQuantity + ")";
        }
        if (p.minOrderAmount() != null && subtotal.compareTo(p.minOrderAmount()) < 0) {
            return "Đơn tối thiểu " + formatVnd(p.minOrderAmount());
        }
        if ("STEP_AMOUNT".equals(p.promoType()) && p.stepAmount() != null && subtotal.compareTo(p.stepAmount()) < 0) {
            return "Đạt mốc " + formatVnd(p.stepAmount()) + " để được giảm " + formatVnd(p.discountValue());
        }
        return null;
    }

    private void validateRequest(SavePromotionRequest req) {
        String code = req.code() == null ? "" : req.code().trim().toUpperCase(Locale.ROOT);
        if (!code.matches("[A-Z0-9_-]{2,50}")) {
            throw new BadRequestException("Mã giảm giá chỉ gồm chữ, số, dấu gạch ngang/dưới (2-50 ký tự)");
        }
        if ("PERCENT".equals(req.promoType()) && req.discountValue().compareTo(BigDecimal.valueOf(100)) > 0) {
            throw new BadRequestException("Phần trăm giảm giá không được vượt quá 100%");
        }
        if ("STEP_AMOUNT".equals(req.promoType()) && (req.stepAmount() == null || req.stepAmount().signum() <= 0)) {
            throw new BadRequestException("Khuyến mãi lũy tiến theo mốc phải nhập mốc tiền (VD: 1.000.000)");
        }
        if (req.validFrom() != null && req.validUntil() != null && req.validFrom().isAfter(req.validUntil())) {
            throw new BadRequestException("Ngày bắt đầu không được sau ngày kết thúc");
        }
    }

    private String resolveCampaignKind(SavePromotionRequest req) {
        if (req.campaignKind() != null && !req.campaignKind().isBlank()) {
            return req.campaignKind().trim().toUpperCase(Locale.ROOT);
        }
        if ("STEP_AMOUNT".equals(req.promoType()) || "TIERED".equals(req.promoType())) {
            return "ORDER_TOTAL";
        }
        return "VOUCHER";
    }

    private String serializeConfig(JsonNode config) {
        if (config == null || config.isNull()) return null;
        try {
            return objectMapper.writeValueAsString(config);
        } catch (Exception e) {
            return null;
        }
    }

    private PromotionResponse mapPromotion(ResultSet rs) throws SQLException {
        String type = rs.getString("promo_type");
        String kind = rs.getString("campaign_kind");
        if (kind == null || kind.isBlank()) {
            kind = "STEP_AMOUNT".equals(type) || "TIERED".equals(type) ? "ORDER_TOTAL" : "VOUCHER";
        }
        JsonNode config = null;
        String rawConfig = rs.getString("config_json");
        if (rawConfig != null && !rawConfig.isBlank()) {
            try {
                config = objectMapper.readTree(rawConfig);
            } catch (Exception ignored) {}
        }

        BigDecimal dval = rs.getBigDecimal("discount_value");
        BigDecimal step = rs.getBigDecimal("step_amount");
        BigDecimal minOrd = rs.getBigDecimal("min_order_amount");
        int minQty = rs.getInt("min_quantity");
        BigDecimal maxDisc = rs.getBigDecimal("max_discount_amount");
        boolean vipOnly = rs.getBoolean("vip_only");
        boolean autoApply = rs.getBoolean("auto_apply");
        Date vf = rs.getDate("valid_from");
        Date vu = rs.getDate("valid_until");

        return new PromotionResponse(
                rs.getLong("id"),
                rs.getString("code"),
                rs.getString("name"),
                rs.getString("description"),
                type,
                dval,
                step,
                minOrd,
                minQty,
                maxDisc,
                vipOnly,
                autoApply,
                (Integer) rs.getObject("usage_limit"),
                rs.getInt("used_count"),
                vf == null ? null : vf.toLocalDate(),
                vu == null ? null : vu.toLocalDate(),
                rs.getBoolean("is_active"),
                buildRuleSummary(type, kind, dval, step, minOrd, minQty, maxDisc, vipOnly, autoApply, config),
                toInstant(rs.getTimestamp("created_at")),
                kind,
                config
        );
    }

    public static String buildRuleSummary(String type, BigDecimal dval, BigDecimal step, BigDecimal minOrd,
                                          int minQty, BigDecimal maxDisc, boolean vipOnly, boolean autoApply) {
        return buildRuleSummary(type, "VOUCHER", dval, step, minOrd, minQty, maxDisc, vipOnly, autoApply, null);
    }

    public static String buildRuleSummary(String type, String kind, BigDecimal dval, BigDecimal step, BigDecimal minOrd,
                                          int minQty, BigDecimal maxDisc, boolean vipOnly, boolean autoApply, JsonNode config) {
        List<String> parts = new ArrayList<>();
        if ("STEP_AMOUNT".equals(type) && step != null) {
            parts.add("Cứ mỗi " + formatVnd(step) + " giảm " + formatVnd(dval));
        } else if ("TIERED".equals(type) && config != null && config.has("orderTiers") && config.get("orderTiers").isArray()) {
            List<String> tierParts = new ArrayList<>();
            for (JsonNode t : config.get("orderTiers")) {
                BigDecimal minAmt = BigDecimal.valueOf(t.path("minAmount").asDouble(0));
                BigDecimal discAmt = BigDecimal.valueOf(t.path("discountAmount").asDouble(0));
                if (minAmt.signum() > 0 && discAmt.signum() > 0) {
                    tierParts.add("Đơn từ " + formatVnd(minAmt) + " giảm " + formatVnd(discAmt));
                }
            }
            parts.add(tierParts.isEmpty() ? "Giảm bậc thang theo đơn" : String.join(" · ", tierParts));
        } else if ("FLAT_PRICE".equals(type)) {
            parts.add("Đồng giá " + formatVnd(dval));
        } else if ("PERCENT".equals(type)) {
            String s = "Giảm " + dval.stripTrailingZeros().toPlainString() + "%";
            if (maxDisc != null && maxDisc.signum() > 0) s += " (tối đa " + formatVnd(maxDisc) + ")";
            parts.add(s);
        } else {
            parts.add("Giảm trực tiếp " + formatVnd(dval));
        }
        if (minOrd != null && minOrd.signum() > 0 && !"STEP_AMOUNT".equals(type) && !"TIERED".equals(type)) {
            parts.add("Đơn từ " + formatVnd(minOrd));
        }
        if (minQty > 1) {
            parts.add("Mua từ " + minQty + " món");
        }
        if (vipOnly) {
            parts.add("Chỉ KH VIP");
        }
        if (autoApply) {
            parts.add("Tự động áp dụng");
        }
        return String.join(" · ", parts);
    }

    private static BigDecimal money(BigDecimal val) {
        return (val == null ? BigDecimal.ZERO : val).setScale(2, RoundingMode.HALF_UP);
    }

    private static String formatVnd(BigDecimal val) {
        NumberFormat nf = NumberFormat.getInstance(new Locale("vi", "VN"));
        nf.setMaximumFractionDigits(0);
        return nf.format(val == null ? BigDecimal.ZERO : val) + "₫";
    }

    private static String trimOrNull(String val) {
        return (val == null || val.isBlank()) ? null : val.trim();
    }

    private static Instant toInstant(Timestamp ts) {
        return ts == null ? null : ts.toInstant();
    }
}
