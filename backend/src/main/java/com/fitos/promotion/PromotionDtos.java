package com.fitos.promotion;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

public final class PromotionDtos {
    private PromotionDtos() {}

    public record SavePromotionRequest(
            @NotBlank(message = "Mã khuyến mãi không được để trống")
            @Size(min = 2, max = 50)
            String code,
            @NotBlank(message = "Tên chương trình không được để trống")
            @Size(max = 150)
            String name,
            @Size(max = 500)
            String description,
            @NotBlank
            @Pattern(regexp = "PERCENT|FIXED|STEP_AMOUNT|FLAT_PRICE|TIERED",
                    message = "Loại KM phải là PERCENT, FIXED, STEP_AMOUNT, FLAT_PRICE hoặc TIERED")
            String promoType,
            @Pattern(regexp = "PRODUCT|ORDER_TOTAL|VOUCHER",
                    message = "Loại hình phải là PRODUCT, ORDER_TOTAL hoặc VOUCHER")
            String campaignKind,
            @NotNull @DecimalMin(value = "0.01", message = "Giá trị giảm phải lớn hơn 0")
            BigDecimal discountValue,
            @DecimalMin(value = "1", message = "Mốc tiền lũy tiến phải lớn hơn 0")
            BigDecimal stepAmount,
            @DecimalMin(value = "0")
            BigDecimal minOrderAmount,
            @Min(1)
            Integer minQuantity,
            @DecimalMin(value = "1")
            BigDecimal maxDiscountAmount,
            Boolean vipOnly,
            Boolean autoApply,
            @Min(1)
            Integer usageLimit,
            LocalDate validFrom,
            LocalDate validUntil,
            Boolean isActive,
            JsonNode config
    ) {
        public SavePromotionRequest(
                String code, String name, String description, String promoType,
                BigDecimal discountValue, BigDecimal stepAmount, BigDecimal minOrderAmount,
                Integer minQuantity, BigDecimal maxDiscountAmount, Boolean vipOnly,
                Boolean autoApply, Integer usageLimit, LocalDate validFrom,
                LocalDate validUntil, Boolean isActive
        ) {
            this(code, name, description, promoType, null, discountValue, stepAmount,
                    minOrderAmount, minQuantity, maxDiscountAmount, vipOnly, autoApply,
                    usageLimit, validFrom, validUntil, isActive, null);
        }
    }

    public record PromotionResponse(
            Long id,
            String code,
            String name,
            String description,
            String promoType,
            BigDecimal discountValue,
            BigDecimal stepAmount,
            BigDecimal minOrderAmount,
            int minQuantity,
            BigDecimal maxDiscountAmount,
            boolean vipOnly,
            boolean autoApply,
            Integer usageLimit,
            int usedCount,
            LocalDate validFrom,
            LocalDate validUntil,
            boolean isActive,
            String ruleSummary,
            Instant createdAt,
            String campaignKind,
            JsonNode config
    ) {
        public PromotionResponse(
                Long id, String code, String name, String description, String promoType,
                BigDecimal discountValue, BigDecimal stepAmount, BigDecimal minOrderAmount,
                int minQuantity, BigDecimal maxDiscountAmount, boolean vipOnly,
                boolean autoApply, Integer usageLimit, int usedCount, LocalDate validFrom,
                LocalDate validUntil, boolean isActive, String ruleSummary, Instant createdAt
        ) {
            this(id, code, name, description, promoType, discountValue, stepAmount, minOrderAmount,
                    minQuantity, maxDiscountAmount, vipOnly, autoApply, usageLimit, usedCount,
                    validFrom, validUntil, isActive, ruleSummary, createdAt,
                    "STEP_AMOUNT".equals(promoType) || "TIERED".equals(promoType) ? "ORDER_TOTAL" : "VOUCHER",
                    null);
        }
    }

    public record CartItemInput(
            Long productId,
            Long categoryId,
            Long planId,
            Integer quantity,
            BigDecimal unitPrice
    ) {}

    public record PreviewPricingRequest(
            Long customerId,
            @NotNull @DecimalMin("0") BigDecimal subtotal,
            @Min(0) Integer totalQuantity,
            String discountCode,
            @DecimalMin("0") BigDecimal manualDiscountAmount,
            List<CartItemInput> items
    ) {
        public PreviewPricingRequest(
                Long customerId,
                BigDecimal subtotal,
                Integer totalQuantity,
                String discountCode,
                BigDecimal manualDiscountAmount
        ) {
            this(customerId, subtotal, totalQuantity, discountCode, manualDiscountAmount, null);
        }
    }

    public record DiscountLine(
            String code,
            String label,
            BigDecimal amount
    ) {}

    public record AvailableVoucher(
            Long id,
            String code,
            String name,
            String description,
            String promoType,
            BigDecimal discountValue,
            BigDecimal stepAmount,
            BigDecimal minOrderAmount,
            int minQuantity,
            BigDecimal maxDiscountAmount,
            boolean vipOnly,
            boolean autoApply,
            String ruleSummary,
            boolean eligible,
            String ineligibleReason,
            BigDecimal estimatedDiscount,
            String campaignKind
    ) {}

    public record VipStatus(
            boolean isVip,
            String vipTier,
            String vipLabel,
            int vipDiscountPercent,
            BigDecimal netSpent,
            long paidOrders,
            BigDecimal vipThreshold,
            BigDecimal amountToVip
    ) {}

    public record PricingPreviewResponse(
            BigDecimal originalAmount,
            BigDecimal autoPromoDiscount,
            BigDecimal vipDiscount,
            BigDecimal voucherDiscount,
            BigDecimal manualDiscount,
            BigDecimal totalDiscount,
            BigDecimal finalAmount,
            Long appliedPromotionId,
            String appliedCode,
            String discountReason,
            VipStatus customerVip,
            List<DiscountLine> breakdown,
            List<AvailableVoucher> availableVouchers
    ) {}

    public record PromotionAppliedOrder(
            Long orderId,
            String orderReference,
            String customerName,
            String customerPhone,
            String employeeCode,
            String employeeName,
            BigDecimal subtotalAmount,
            BigDecimal discountAmount,
            BigDecimal totalAmount,
            Instant paidAt
    ) {}
}
