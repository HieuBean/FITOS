-- ============================================================================
-- V6.7: Danh bạ Nhân viên Studio cấp Mã NV riêng trong Database (studio_employees)
--       Phục vụ mô hình tất cả nhân viên dùng chung 1 tài khoản đăng nhập quầy,
--       khi xác nhận đơn bắt buộc nhập Họ tên nhân viên -> tra cứu DB & tự điền Mã NV.
-- ============================================================================

CREATE OR REPLACE FUNCTION fitos_normalize_vn(input_text TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT regexp_replace(
        btrim(
            lower(
                translate(
                    COALESCE(input_text, ''),
                    'àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ',
                    'aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyydAAAAAAAAAAAAAAAAAEEEEEEEEEEEIIIIIOOOOOOOOOOOOOOOOOUUUUUUUUUUUYYYYYD'
                )
            )
        ),
        '\s+',
        ' ',
        'g'
    );
$$;

-- 1) Bảng danh bạ nhân viên làm việc tại Studio (mỗi nhân viên có Mã NV riêng lưu DB)
CREATE TABLE IF NOT EXISTS studio_employees (
    id              BIGSERIAL PRIMARY KEY,
    studio_id       BIGINT NOT NULL REFERENCES studios(id) ON DELETE CASCADE,
    employee_code   VARCHAR(30) NOT NULL,
    full_name       VARCHAR(120) NOT NULL,
    normalized_name VARCHAR(120) NOT NULL,
    position        VARCHAR(60) NOT NULL DEFAULT 'Lễ tân',
    phone           VARCHAR(30),
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    user_id         BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_studio_employees_code CHECK (employee_code ~ '^NV-[0-9A-Za-z_-]{3,24}$'),
    CONSTRAINT chk_studio_employees_name CHECK (length(btrim(full_name)) >= 2),
    CONSTRAINT uq_studio_employees_code UNIQUE (studio_id, employee_code)
);

CREATE INDEX IF NOT EXISTS idx_studio_employees_lookup
    ON studio_employees (studio_id, is_active, normalized_name);

-- 2) Đồng bộ các hồ sơ nhân sự hiện có trên bảng users sang studio_employees
INSERT INTO studio_employees (studio_id, employee_code, full_name, normalized_name, position, phone, is_active, user_id)
SELECT
    COALESCE(u.studio_id, 1),
    COALESCE(u.employee_code, 'NV-' || LPAD(u.id::text, 4, '0')),
    btrim(u.full_name),
    fitos_normalize_vn(u.full_name),
    CASE
        WHEN EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id AND r.name = 'ROLE_MANAGER') THEN 'Quản lý Studio'
        WHEN EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id AND r.name = 'ROLE_RECEPTIONIST') THEN 'Lễ tân & Thu ngân'
        WHEN EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id AND r.name = 'ROLE_TRAINER') THEN 'Huấn luyện viên'
        ELSE 'Quản trị hệ thống'
    END,
    u.phone,
    COALESCE(u.is_active, TRUE),
    u.id
FROM users u
WHERE u.full_name IS NOT NULL
  AND length(btrim(u.full_name)) >= 2
  AND EXISTS (
      SELECT 1
      FROM user_roles ur
      JOIN roles r ON r.id = ur.role_id
      WHERE ur.user_id = u.id
        AND r.name IN ('ROLE_ADMIN', 'ROLE_MANAGER', 'ROLE_RECEPTIONIST', 'ROLE_TRAINER')
  )
ON CONFLICT (studio_id, employee_code) DO NOTHING;

-- 3) Cấp sẵn danh sách nhân viên thực tế của Studio (dùng chung 1 tài khoản nhân viên nhưng mỗi người có Mã NV riêng)
INSERT INTO studio_employees (studio_id, employee_code, full_name, normalized_name, position, phone, is_active)
SELECT s.id, v.code, v.full_name, fitos_normalize_vn(v.full_name), v.pos, v.phone, TRUE
FROM studios s
CROSS JOIN (
    VALUES
        ('NV-0101', 'Nguyễn Thị Minh Anh', 'Lễ tân ca sáng', '0901234101'),
        ('NV-0102', 'Trần Hoàng Nam', 'Lễ tân ca chiều', '0901234102'),
        ('NV-0103', 'Lê Ngọc Thảo Vy', 'Thu ngân & Xác nhận đơn', '0901234103'),
        ('NV-0104', 'Phạm Quốc Bảo', 'Chuyên viên tư vấn', '0901234104'),
        ('NV-0105', 'Võ Thanh Trúc', 'Trưởng ca Lễ tân', '0901234105')
) AS v(code, full_name, pos, phone)
ON CONFLICT (studio_id, employee_code) DO NOTHING;

-- 4) Lưu trực tiếp nhân viên xác nhận đơn (ID nhân viên, Mã NV, Tên NV) trên bảng orders
ALTER TABLE orders ADD COLUMN IF NOT EXISTS confirmed_employee_id BIGINT REFERENCES studio_employees(id) ON DELETE SET NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS confirmed_by_code VARCHAR(30);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS confirmed_by_name VARCHAR(120);

CREATE INDEX IF NOT EXISTS idx_orders_studio_confirmed_emp
    ON orders (studio_id, confirmed_employee_id);

-- Backfill các đơn đã thanh toán trước đó để hóa đơn cũ vẫn giữ nguyên Mã NV & Tên NV đối soát
UPDATE orders o
SET confirmed_employee_id = se.id,
    confirmed_by_code = COALESCE(o.confirmed_by_code, se.employee_code),
    confirmed_by_name = COALESCE(o.confirmed_by_name, se.full_name)
FROM studio_employees se
WHERE o.status = 'PAID'
  AND o.confirmed_by_code IS NULL
  AND se.studio_id = o.studio_id
  AND se.user_id = COALESCE(o.confirmed_by, o.created_by);
