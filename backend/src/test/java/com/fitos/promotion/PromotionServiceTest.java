package com.fitos.promotion;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fitos.promotion.PromotionDtos.PromotionResponse;
import com.fitos.promotion.PromotionDtos.VipStatus;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;

import static org.junit.jupiter.api.Assertions.*;

class PromotionServiceTest {

    private static final ObjectMapper MAPPER = new ObjectMapper();

    @Test
    @DisplayName("STEP_AMOUNT: Cứ mỗi 1.000.000đ giảm 100.000đ tính đúng bậc thang lũy tiến")
    void stepAmount_calculatesProgressiveDiscount() {
        PromotionResponse promo = new PromotionResponse(
                1L, "MUA1TR", "Mua nhiều giảm sâu", null,
                "STEP_AMOUNT",
                new BigDecimal("100000.00"),
                new BigDecimal("1000000.00"),
                new BigDecimal("1000000.00"),
                1, null, false, true, null, 0, null, null, true,
                "Cứ mỗi 1.000.000₫ giảm 100.000₫", Instant.now()
        );

        // Dưới 1M -> giảm 0
        assertEquals(new BigDecimal("0.00"), PromotionService.computePromoAmount(promo, new BigDecimal("950000.00")));
        // Đúng 1M -> giảm 100K
        assertEquals(new BigDecimal("100000.00"), PromotionService.computePromoAmount(promo, new BigDecimal("1000000.00")));
        // 2.65M -> 2 mốc -> giảm 200K
        assertEquals(new BigDecimal("200000.00"), PromotionService.computePromoAmount(promo, new BigDecimal("2650000.00")));
    }

    @Test
    @DisplayName("PERCENT với trần maxDiscountAmount không vượt quá mức tối đa")
    void percent_respectsMaxDiscountCap() {
        PromotionResponse promo = new PromotionResponse(
                2L, "FITOS20", "Giảm 20%", null,
                "PERCENT",
                new BigDecimal("20.00"),
                null,
                new BigDecimal("1000000.00"),
                1, new BigDecimal("500000.00"), false, false, null, 0, null, null, true,
                "Giảm 20%", Instant.now()
        );

        assertEquals(new BigDecimal("300000.00"), PromotionService.computePromoAmount(promo, new BigDecimal("1500000.00")));
        assertEquals(new BigDecimal("500000.00"), PromotionService.computePromoAmount(promo, new BigDecimal("4000000.00")));
    }

    @Test
    @DisplayName("VIP Tier tự động nâng hạng khi đạt 5.000.000đ và hỗ trợ đặc cách VIP")
    void vipStatus_evaluatesThresholdsAndManualOverride() {
        VipStatus standard = PromotionService.buildVipStatus(new BigDecimal("1200000.00"), 2, false);
        assertFalse(standard.isVip());
        assertEquals("STANDARD", standard.vipTier());
        assertEquals(new BigDecimal("3800000.00"), standard.amountToVip());

        VipStatus manualVip = PromotionService.buildVipStatus(new BigDecimal("500000.00"), 1, true);
        assertTrue(manualVip.isVip());
        assertEquals(5, manualVip.vipDiscountPercent());

        VipStatus spentVip = PromotionService.buildVipStatus(new BigDecimal("5200000.00"), 4, false);
        assertTrue(spentVip.isVip());
        assertEquals("VIP", spentVip.vipTier());

        VipStatus vvip = PromotionService.buildVipStatus(new BigDecimal("16000000.00"), 10, false);
        assertTrue(vvip.isVip());
        assertEquals("VVIP", vvip.vipTier());
        assertEquals(8, vvip.vipDiscountPercent());
    }

    @Test
    @DisplayName("TIERED: Chọn đúng bậc giảm cao nhất đạt ngưỡng đơn")
    void tiered_picksHighestMatchingThreshold() throws Exception {
        var config = MAPPER.readTree("""
                {"orderTiers":[{"minAmount":500000,"discountAmount":80000},{"minAmount":1000000,"discountAmount":180000}]}
                """);
        PromotionResponse promo = new PromotionResponse(
                3L, "ORD_TEST", "Giảm bậc thang", null,
                "TIERED", new BigDecimal("80000.00"), null, new BigDecimal("500000.00"),
                1, null, false, true, null, 0, null, null, true,
                "Giảm bậc thang", Instant.now(), "ORDER_TOTAL", config
        );

        assertEquals(new BigDecimal("0.00"), PromotionService.computePromoAmount(promo, new BigDecimal("450000.00")));
        assertEquals(new BigDecimal("80000.00"), PromotionService.computePromoAmount(promo, new BigDecimal("700000.00")));
        assertEquals(new BigDecimal("180000.00"), PromotionService.computePromoAmount(promo, new BigDecimal("1200000.00")));
    }

    @Test
    @DisplayName("FLAT_PRICE: Tính đúng mức giảm khi đồng giá sản phẩm")
    void flatPrice_computesReductionToTargetPrice() {
        PromotionResponse promo = new PromotionResponse(
                4L, "PROD_FLAT", "Đồng giá 49K", null,
                "FLAT_PRICE", new BigDecimal("49000.00"), null, BigDecimal.ZERO,
                1, null, false, true, null, 0, null, null, true,
                "Đồng giá 49.000₫", Instant.now(), "PRODUCT", null
        );

        assertEquals(new BigDecimal("40000.00"), PromotionService.computePromoAmount(promo, new BigDecimal("89000.00")));
        assertEquals(new BigDecimal("0.00"), PromotionService.computePromoAmount(promo, new BigDecimal("30000.00")));
    }
}
