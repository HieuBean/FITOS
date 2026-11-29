-- ============================================================================
-- V6.6: Mã nhân viên (employee_code) và quy trình Nhân viên xác nhận đơn hàng
--       (confirmed_by, confirmed_at, preferred_payment_method trên bảng orders).
-- ============================================================================

-- 1) Bổ sung mã nhân viên chuẩn hóa trên bảng users
ALTER TABLE users ADD COLUMN IF NOT EXISTS employee_code VARCHAR(30);

UPDATE users u
SET employee_code = 'NV-' || LPAD(u.id::text, 4, '0')
WHERE u.employee_code IS NULL
  AND EXISTS (
      SELECT 1
      FROM user_roles ur
      JOIN roles r ON r.id = ur.role_id
      WHERE ur.user_id = u.id
        AND r.name IN ('ROLE_ADMIN', 'ROLE_MANAGER', 'ROLE_RECEPTIONIST', 'ROLE_TRAINER')
  );

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_studio_employee_code
    ON users (studio_id, employee_code)
    WHERE employee_code IS NOT NULL;

-- 2) Bổ sung thông tin Nhân viên xác nhận đơn hàng trên bảng orders
ALTER TABLE orders ADD COLUMN IF NOT EXISTS confirmed_by BIGINT REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS preferred_payment_method VARCHAR(30);

CREATE INDEX IF NOT EXISTS idx_orders_studio_status_confirmed
    ON orders (studio_id, status, confirmed_by);

-- Backfill các đơn đã thanh toán trước đó tại quầy POS: nhân viên tạo đơn đồng thời là người xác nhận
UPDATE orders
SET confirmed_by = created_by,
    confirmed_at = COALESCE(paid_at, created_at)
WHERE status = 'PAID'
  AND confirmed_by IS NULL
  AND created_by IS NOT NULL;
