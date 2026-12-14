-- ============================================================================
-- V6_9: Mở rộng bảng promotions hỗ trợ đầy đủ 3 loại khuyến mãi:
--       PRODUCT (Theo sản phẩm), ORDER_TOTAL (Theo tổng đơn), VOUCHER (Voucher riêng)
--       kèm config_json lưu phạm vi, bậc thang, giới hạn/khách và stacking rules.
-- ============================================================================

ALTER TABLE promotions ADD COLUMN IF NOT EXISTS campaign_kind VARCHAR(20) NOT NULL DEFAULT 'VOUCHER';
ALTER TABLE promotions ADD COLUMN IF NOT EXISTS config_json JSONB;

DO $$
DECLARE
    c_name TEXT;
BEGIN
    SELECT conname INTO c_name
    FROM pg_constraint
    WHERE conrelid = 'promotions'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%promo_type%';
    IF c_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE promotions DROP CONSTRAINT %I', c_name);
    END IF;
END $$;

ALTER TABLE promotions
    ADD CONSTRAINT chk_promotions_promo_type
    CHECK (promo_type IN ('PERCENT', 'FIXED', 'STEP_AMOUNT', 'FLAT_PRICE', 'TIERED'));

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'promotions'::regclass AND conname = 'chk_promotions_campaign_kind'
    ) THEN
        ALTER TABLE promotions
            ADD CONSTRAINT chk_promotions_campaign_kind
            CHECK (campaign_kind IN ('PRODUCT', 'ORDER_TOTAL', 'VOUCHER'));
    END IF;
END $$;

UPDATE promotions
SET campaign_kind = 'ORDER_TOTAL'
WHERE promo_type = 'STEP_AMOUNT' AND campaign_kind = 'VOUCHER';
