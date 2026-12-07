package com.fitos.promotion;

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
            @Pattern(regexp = "PERCENT|FIXED|STEP_AMOUNT", message = "Loại KM phải là PERCENT, FIXED hoặc STEP_AMOUNT")
            String promoType,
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
            Boolean isActive
    ) {}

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
            Instant createdAt
    ) {}

    public record PreviewPricingRequest(
            Long customerId,
            @NotNull @DecimalMin("0") BigDecimal subtotal,
            @Min(0) Integer totalQuantity,
            String discountCode,
            @DecimalMin("0") BigDecimal manualDiscountAmount
    ) {}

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
            BigDecimal estimatedDiscount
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
