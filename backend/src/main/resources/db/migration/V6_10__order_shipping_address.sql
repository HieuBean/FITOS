-- Lưu địa chỉ giao hàng trực tiếp trên từng đơn hàng / hóa đơn
ALTER TABLE orders
    ADD COLUMN IF NOT EXISTS shipping_address VARCHAR(255);
