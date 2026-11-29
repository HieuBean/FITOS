-- ============================================================================
-- V6.4: Nhà cung cấp, Nhân viên nhập hàng chịu trách nhiệm, Khuyến mãi & Voucher
--       (bao gồm quy tắc mua nhiều lũy tiến), Khách hàng VIP và Ảnh sản phẩm.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1) DANH SÁCH NHÀ CUNG CẤP (SUPPLIERS)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS suppliers (
    id              BIGSERIAL PRIMARY KEY,
    studio_id       BIGINT       NOT NULL REFERENCES studios(id) ON DELETE CASCADE,
    code            VARCHAR(40)  NOT NULL,
    name            VARCHAR(150) NOT NULL,
    contact_person  VARCHAR(100),
    phone           VARCHAR(25),
    email           VARCHAR(120),
    address         VARCHAR(255),
    tax_code        VARCHAR(40),
    note            VARCHAR(500),
    is_active       BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_suppliers_code CHECK (BTRIM(code) <> ''),
    CONSTRAINT chk_suppliers_name CHECK (BTRIM(name) <> ''),
    CONSTRAINT uq_suppliers_studio_code UNIQUE (studio_id, code),
    CONSTRAINT uq_suppliers_id_studio   UNIQUE (id, studio_id)
);

CREATE INDEX IF NOT EXISTS idx_suppliers_studio_active
    ON suppliers (studio_id, is_active, name);

-- Seed danh sách nhà cung cấp mẫu cho studio đầu tiên
INSERT INTO suppliers (studio_id, code, name, contact_person, phone, email, address, tax_code, note)
SELECT s.id, v.code, v.name, v.contact_person, v.phone, v.email, v.address, v.tax_code, v.note
FROM (SELECT id FROM studios ORDER BY id LIMIT 1) s
CROSS JOIN (VALUES
    ('NCC-NUTRI-01', 'Công ty TNHH Dinh Dưỡng Thể Thao Việt Nam', 'Nguyễn Hoàng Nam', '0903112233', 'sales@vn-sportnutri.vn', '128 Nguyễn Thị Minh Khai, Q.3, TP.HCM', '0314567891', 'Phân phối chính hãng Whey, Creatine, BCAA, Pre-Workout'),
    ('NCC-BEV-02',   'Công ty CP Nước Giải Khát Suntory PepsiCo VN', 'Trần Thu Hà', '0908223344', 'b2b@suntorypepsico.vn', '88 Đồng Khởi, Q.1, TP.HCM', '0301234567', 'Cung cấp Aquafina, Revive, Sting cho hệ thống phòng tập'),
    ('NCC-BEV-03',   'Nhà Phân Phối Đồ Uống URC Miền Nam', 'Lê Quốc Bảo', '0912334455', 'order@urc-dist.vn', 'KCN VSIP 1, Thuận An, Bình Dương', '3700891234', 'Cung cấp Trà xanh C2 và đồ uống đóng chai'),
    ('NCC-GEAR-04',  'Công ty Thiết Bị & Phụ Kiện Gym ProGear', 'Phạm Minh Tuấn', '0938445566', 'kinhdoanh@progear.vn', '452 Cách Mạng Tháng 8, Q.10, TP.HCM', '0316789123', 'Găng tay tập gym, đai lưng tập tạ, dây kháng lực, bình lắc'),
    ('NCC-ACC-05',   'Xưởng Dệt Khăn & Phụ Kiện Thể Thao Minh Phát', 'Võ Thị Ngọc Lan', '0977556677', 'lienhe@detminhphat.vn', '215 Lũy Bán Bích, Q.Tân Phú, TP.HCM', '0315544332', 'Khăn microfiber thêu logo và dây đeo thẻ hội viên')
) AS v(code, name, contact_person, phone, email, address, tax_code, note)
ON CONFLICT (studio_id, code) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 2) MỞ RỘNG PHIẾU NHẬP HÀNG: NHÀ CUNG CẤP + NHÂN VIÊN CHỊU TRÁCH NHIỆM
-- ---------------------------------------------------------------------------
ALTER TABLE purchase_receipts ADD COLUMN IF NOT EXISTS supplier_id BIGINT;
ALTER TABLE purchase_receipts ADD COLUMN IF NOT EXISTS responsible_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE purchase_receipts ADD COLUMN IF NOT EXISTS confirmed_by BIGINT REFERENCES users(id) ON DELETE SET NULL;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_purchase_receipts_supplier') THEN
        ALTER TABLE purchase_receipts
            ADD CONSTRAINT fk_purchase_receipts_supplier
            FOREIGN KEY (supplier_id, studio_id)
            REFERENCES suppliers (id, studio_id) ON DELETE SET NULL (supplier_id);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_purchase_receipts_supplier
    ON purchase_receipts (studio_id, supplier_id) WHERE supplier_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_purchase_receipts_responsible
    ON purchase_receipts (studio_id, responsible_user_id) WHERE responsible_user_id IS NOT NULL;

-- Backfill nhân viên chịu trách nhiệm và nhà cung cấp mặc định cho phiếu lịch sử
UPDATE purchase_receipts
SET responsible_user_id = created_by
WHERE responsible_user_id IS NULL AND created_by IS NOT NULL;

UPDATE purchase_receipts
SET confirmed_by = COALESCE(confirmed_by, responsible_user_id, created_by)
WHERE status = 'CONFIRMED' AND confirmed_by IS NULL;

UPDATE purchase_receipts pr
SET supplier_id = sup.id,
    supplier_name = sup.name
FROM suppliers sup
WHERE pr.studio_id = sup.studio_id
  AND sup.code = 'NCC-NUTRI-01'
  AND pr.supplier_id IS NULL
  AND pr.supplier_name LIKE 'Không xác định%';

-- ---------------------------------------------------------------------------
-- 3) BẢNG KHUYẾN MÃI & MÃ GIẢM GIÁ (PROMOTIONS / VOUCHERS)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS promotions (
    id                  BIGSERIAL PRIMARY KEY,
    studio_id           BIGINT        NOT NULL REFERENCES studios(id) ON DELETE CASCADE,
    code                VARCHAR(50)   NOT NULL,
    name                VARCHAR(150)  NOT NULL,
    description         VARCHAR(500),
    -- PERCENT: giảm %, FIXED: giảm tiền cố định, STEP_AMOUNT: mua nhiều lũy tiến (cứ step_amount giảm discount_value)
    promo_type          VARCHAR(20)   NOT NULL
                          CHECK (promo_type IN ('PERCENT', 'FIXED', 'STEP_AMOUNT')),
    discount_value      NUMERIC(12,2) NOT NULL CHECK (discount_value > 0),
    step_amount         NUMERIC(12,2) CHECK (step_amount IS NULL OR step_amount > 0),
    min_order_amount    NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (min_order_amount >= 0),
    min_quantity        INT           NOT NULL DEFAULT 1 CHECK (min_quantity >= 1),
    max_discount_amount NUMERIC(12,2) CHECK (max_discount_amount IS NULL OR max_discount_amount > 0),
    vip_only            BOOLEAN       NOT NULL DEFAULT FALSE,
    auto_apply          BOOLEAN       NOT NULL DEFAULT FALSE,
    usage_limit         INT           CHECK (usage_limit IS NULL OR usage_limit > 0),
    used_count          INT           NOT NULL DEFAULT 0 CHECK (used_count >= 0),
    valid_from          DATE,
    valid_until         DATE,
    is_active           BOOLEAN       NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMPTZ   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_promotions_code CHECK (BTRIM(code) <> ''),
    CONSTRAINT chk_promotions_name CHECK (BTRIM(name) <> ''),
    CONSTRAINT chk_promotions_percent CHECK (promo_type <> 'PERCENT' OR discount_value <= 100),
    CONSTRAINT chk_promotions_step CHECK (promo_type <> 'STEP_AMOUNT' OR step_amount IS NOT NULL),
    CONSTRAINT uq_promotions_studio_code UNIQUE (studio_id, code),
    CONSTRAINT uq_promotions_id_studio   UNIQUE (id, studio_id)
);

CREATE INDEX IF NOT EXISTS idx_promotions_studio_active
    ON promotions (studio_id, is_active, auto_apply);

-- Seed chương trình khuyến mãi & voucher thực tế
INSERT INTO promotions (studio_id, code, name, description, promo_type, discount_value, step_amount,
                        min_order_amount, min_quantity, max_discount_amount, vip_only, auto_apply)
SELECT s.id, v.code, v.name, v.descr, v.ptype, v.dval, v.step_amt, v.min_ord, v.min_qty, v.max_disc, v.vip, v.auto_app
FROM (SELECT id FROM studios ORDER BY id LIMIT 1) s
CROSS JOIN (VALUES
    ('MUA1TR',     'Mua nhiều giảm lũy tiến (1M giảm 100K)', 'Quy định mua nhiều: Cứ mỗi 1.000.000đ giá trị đơn hàng được giảm ngay 100.000đ (lũy tiến không giới hạn).', 'STEP_AMOUNT', 100000.00, 1000000.00, 1000000.00, 1, NULL::numeric, FALSE, TRUE),
    ('FITOS10',    'Voucher giảm 10% toàn cửa hàng',          'Giảm 10% tối đa 300.000đ cho đơn từ 100.000đ.', 'PERCENT', 10.00, NULL::numeric, 100000.00, 1, 300000.00, FALSE, FALSE),
    ('FITOS20',    'Voucher ưu đãi 20% đơn lớn',              'Giảm 20% tối đa 500.000đ cho đơn từ 1.000.000đ.', 'PERCENT', 20.00, NULL::numeric, 1000000.00, 1, 500000.00, FALSE, FALSE),
    ('COMBO5',     'Mua sỉ từ 5 món giảm thêm 50K',           'Áp dụng khi giỏ hàng có từ 5 sản phẩm trở lên và tạm tính từ 200.000đ.', 'FIXED', 50000.00, NULL::numeric, 200000.00, 5, NULL::numeric, FALSE, FALSE),
    ('VIP15',      'Đặc quyền Khách hàng VIP giảm 15%',       'Voucher dành riêng cho Khách hàng VIP: giảm thêm 15% tối đa 600.000đ.', 'PERCENT', 15.00, NULL::numeric, 200000.00, 1, 600000.00, TRUE, FALSE),
    ('TANBINH50K', 'Chào hội viên mới giảm 50.000đ',          'Giảm trực tiếp 50.000đ cho đơn hàng từ 300.000đ.', 'FIXED', 50000.00, NULL::numeric, 300000.00, 1, NULL::numeric, FALSE, FALSE)
) AS v(code, name, descr, ptype, dval, step_amt, min_ord, min_qty, max_disc, vip, auto_app)
ON CONFLICT (studio_id, code) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 4) MỞ RỘNG CUSTOMERS (GHI CHÚ, ĐỊA CHỈ, CỜ KH VIP) & ORDERS (KHUYẾN MÃI)
-- ---------------------------------------------------------------------------
ALTER TABLE customers ADD COLUMN IF NOT EXISTS notes VARCHAR(2000);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS address VARCHAR(255);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS is_vip_manual BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_customers_studio_vip
    ON customers (studio_id, is_vip_manual);

ALTER TABLE orders ADD COLUMN IF NOT EXISTS promotion_id BIGINT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS discount_reason VARCHAR(255);

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_orders_promotion') THEN
        ALTER TABLE orders
            ADD CONSTRAINT fk_orders_promotion
            FOREIGN KEY (promotion_id, studio_id)
            REFERENCES promotions (id, studio_id) ON DELETE SET NULL (promotion_id);
    END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 5) LƯU TRỮ & HIỂN THỊ ẢNH SẢN PHẨM
-- ---------------------------------------------------------------------------
ALTER TABLE products ALTER COLUMN image_url TYPE VARCHAR(2000);

CREATE TABLE IF NOT EXISTS product_images (
    id           BIGSERIAL PRIMARY KEY,
    studio_id    BIGINT       NOT NULL REFERENCES studios(id) ON DELETE CASCADE,
    file_name    VARCHAR(255),
    content_type VARCHAR(100) NOT NULL,
    data         BYTEA        NOT NULL,
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_product_images_studio ON product_images (studio_id);

-- Gắn ảnh minh họa SVG sắc nét mặc định cho các sản phẩm chưa có ảnh
UPDATE products p
SET image_url = 'data:image/svg+xml;utf8,' ||
    REPLACE(REPLACE(REPLACE(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 180">' ||
        '<rect width="240" height="180" rx="18" fill="' ||
        CASE
            WHEN p.sku LIKE 'WHEY%' OR p.sku LIKE 'CREA%' OR p.sku LIKE 'BCAA%' OR p.sku LIKE 'PREWO%' THEN '#171A16'
            WHEN p.sku LIKE 'WAT%' OR p.sku LIKE 'DRK%' THEN '#0F2942'
            WHEN p.sku LIKE 'ACC-GLOVE%' OR p.sku LIKE 'ACC-BELT%' OR p.sku LIKE 'ACC-BAND%' OR p.sku LIKE 'ACC-SHAKER%' THEN '#2A3810'
            ELSE '#3B2F2F'
        END || '"/>' ||
        '<circle cx="195" cy="36" r="46" fill="#D7FF3F" fill-opacity="0.16"/>' ||
        '<rect x="20" y="20" width="68" height="24" rx="12" fill="#D7FF3F"/>' ||
        '<text x="54" y="36" font-family="Arial,sans-serif" font-size="11" font-weight="bold" text-anchor="middle" fill="#111310">FITOS</text>' ||
        '<text x="20" y="96" font-family="Arial,sans-serif" font-size="16" font-weight="bold" fill="#FFFFFF">' || LEFT(p.sku, 16) || '</text>' ||
        '<text x="20" y="124" font-family="Arial,sans-serif" font-size="12" fill="#D7FF3F">' || p.unit || '</text>' ||
        '<rect x="20" y="144" width="200" height="4" rx="2" fill="#D7FF3F" fill-opacity="0.5"/>' ||
        '</svg>',
    '#', '%23'), '"', ''''), ' ', '%20')
WHERE p.image_url IS NULL OR BTRIM(p.image_url) = '';
