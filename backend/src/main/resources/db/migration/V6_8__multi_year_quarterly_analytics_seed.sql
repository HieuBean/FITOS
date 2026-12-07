-- ============================================================================
-- V6.8: Bổ sung dữ liệu mẫu lịch sử 3 năm gần nhất (2024, 2025, 2026) và đủ 4 Quý
--       (Q1, Q2, Q3, Q4) cho >10 sản phẩm, nhiều nhân viên (Mã NV riêng) và khách hàng,
--       cùng đầy đủ 3 loại khuyến mãi (PERCENT, FIXED, STEP_AMOUNT) phục vụ Thống kê & Demo.
-- ============================================================================

DO $$
DECLARE
    v_studio_id BIGINT := 1;
    v_cust_ids BIGINT[];
    v_prod_ids BIGINT[];
    v_prod_names TEXT[];
    v_prod_prices NUMERIC[];
    v_prod_costs NUMERIC[];
    v_emp_ids BIGINT[];
    v_emp_codes TEXT[];
    v_emp_names TEXT[];
    v_sup_id BIGINT;
    v_mgr_id BIGINT;
    v_order_id BIGINT;
    v_receipt_id BIGINT;
    v_idx INT;
    v_p1 INT;
    v_p2 INT;
    v_q1 INT;
    v_q2 INT;
    v_sub NUMERIC(12,2);
    v_disc NUMERIC(12,2);
    v_tot NUMERIC(12,2);
    v_code VARCHAR(50);
    v_reason VARCHAR(255);
    v_ref VARCHAR(50);
    v_ts TIMESTAMPTZ;
    rec RECORD;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM studios WHERE id = v_studio_id) THEN
        RETURN;
    END IF;

    SELECT ARRAY_AGG(id ORDER BY id) INTO v_cust_ids
    FROM (SELECT id FROM customers WHERE studio_id = v_studio_id ORDER BY id LIMIT 10) c;

    SELECT ARRAY_AGG(id ORDER BY id),
           ARRAY_AGG(name ORDER BY id),
           ARRAY_AGG(sell_price ORDER BY id),
           ARRAY_AGG(COALESCE(cost_price, ROUND(sell_price * 0.65, 2)) ORDER BY id)
    INTO v_prod_ids, v_prod_names, v_prod_prices, v_prod_costs
    FROM (SELECT id, name, sell_price, cost_price FROM products WHERE studio_id = v_studio_id AND is_active = TRUE ORDER BY id LIMIT 14) p;

    SELECT ARRAY_AGG(id ORDER BY employee_code),
           ARRAY_AGG(employee_code ORDER BY employee_code),
           ARRAY_AGG(full_name ORDER BY employee_code)
    INTO v_emp_ids, v_emp_codes, v_emp_names
    FROM (
        SELECT id, employee_code, full_name
        FROM studio_employees
        WHERE studio_id = v_studio_id AND is_active = TRUE
        ORDER BY CASE WHEN employee_code >= 'NV-0101' THEN 0 ELSE 1 END, employee_code
        LIMIT 6
    ) e;

    SELECT id INTO v_sup_id FROM suppliers WHERE studio_id = v_studio_id ORDER BY id LIMIT 1;
    SELECT id INTO v_mgr_id FROM users WHERE studio_id = v_studio_id ORDER BY id LIMIT 1;

    IF v_cust_ids IS NULL OR ARRAY_LENGTH(v_cust_ids, 1) < 1
       OR v_prod_ids IS NULL OR ARRAY_LENGTH(v_prod_ids, 1) < 4
       OR v_emp_ids IS NULL OR ARRAY_LENGTH(v_emp_ids, 1) < 1 THEN
        RETURN;
    END IF;

    -- 1) Tạo 24 Hóa đơn mẫu trải đều 2024 (Q1-Q4), 2025 (Q1-Q4) và 2026 (Q1, Q2, Q3)
    FOR rec IN
        SELECT * FROM (VALUES
            (1,  'POS-20240215-HIST01', TIMESTAMPTZ '2024-02-15 10:15:00+07', 1, 2, 1, 1, 'FITOS10'),
            (2,  'POS-20240518-HIST02', TIMESTAMPTZ '2024-05-18 14:20:00+07', 2, 3, 2, 1, 'MUA1TR'),
            (3,  'POS-20240822-HIST03', TIMESTAMPTZ '2024-08-22 16:40:00+07', 3, 4, 1, 2, 'TANBINH50K'),
            (4,  'POS-20241110-HIST04', TIMESTAMPTZ '2024-11-10 18:05:00+07', 4, 5, 2, 2, 'MUA1TR'),
            (5,  'POS-20250120-HIST05', TIMESTAMPTZ '2025-01-20 09:30:00+07', 5, 6, 1, 2, 'FITOS10'),
            (6,  'POS-20250312-HIST06', TIMESTAMPTZ '2025-03-12 15:10:00+07', 6, 7, 2, 1, NULL),
            (7,  'POS-20250425-HIST07', TIMESTAMPTZ '2025-04-25 11:45:00+07', 7, 8, 1, 3, 'COMBO5'),
            (8,  'POS-20250614-HIST08', TIMESTAMPTZ '2025-06-14 17:20:00+07', 8, 9, 3, 2, 'COMBO5'),
            (9,  'POS-20250719-HIST09', TIMESTAMPTZ '2025-07-19 10:50:00+07', 9, 10, 2, 2, 'FITOS20'),
            (10, 'POS-20250908-HIST10', TIMESTAMPTZ '2025-09-08 19:00:00+07', 10, 11, 1, 2, 'TANBINH50K'),
            (11, 'POS-20251027-HIST11', TIMESTAMPTZ '2025-10-27 13:25:00+07', 11, 12, 2, 3, 'MUA1TR'),
            (12, 'POS-20251215-HIST12', TIMESTAMPTZ '2025-12-15 16:15:00+07', 1, 3, 2, 1, 'VIP15'),
            -- Năm 2026: phủ đủ Q1, Q2, Q3 cho >= 12 sản phẩm để biểu đồ Top 10 SP theo 4 Quý luôn rực rỡ
            (13, 'POS-20260118-Q1SP01', TIMESTAMPTZ '2026-01-18 09:40:00+07', 1, 2, 2, 1, 'MUA1TR'),
            (14, 'POS-20260214-Q1SP02', TIMESTAMPTZ '2026-02-14 14:15:00+07', 3, 4, 2, 2, 'FITOS10'),
            (15, 'POS-20260309-Q1SP03', TIMESTAMPTZ '2026-03-09 17:30:00+07', 5, 6, 3, 2, 'COMBO5'),
            (16, 'POS-20260324-Q1SP04', TIMESTAMPTZ '2026-03-24 18:45:00+07', 7, 8, 2, 3, 'TANBINH50K'),
            (17, 'POS-20260412-Q2SP01', TIMESTAMPTZ '2026-04-12 10:10:00+07', 9, 10, 3, 2, 'COMBO5'),
            (18, 'POS-20260506-Q2SP02', TIMESTAMPTZ '2026-05-06 15:35:00+07', 11, 12, 2, 2, 'FITOS10'),
            (19, 'POS-20260619-Q2SP03', TIMESTAMPTZ '2026-06-19 11:20:00+07', 1, 5, 1, 2, 'MUA1TR'),
            (20, 'POS-20260628-Q2SP04', TIMESTAMPTZ '2026-06-28 19:05:00+07', 2, 7, 2, 2, 'VIP15'),
            (21, 'POS-20260715-Q3SP01', TIMESTAMPTZ '2026-07-15 09:55:00+07', 3, 9, 2, 3, 'COMBO5'),
            (22, 'POS-20260811-Q3SP02', TIMESTAMPTZ '2026-08-11 16:40:00+07', 4, 10, 2, 2, 'FITOS10'),
            (23, 'POS-20260905-Q3SP03', TIMESTAMPTZ '2026-09-05 14:50:00+07', 6, 11, 3, 2, 'TANBINH50K'),
            (24, 'POS-20260923-Q3SP04', TIMESTAMPTZ '2026-09-23 18:15:00+07', 8, 12, 2, 3, 'FITOS20')
        ) AS t(seq, ref, ts, p1_raw, p2_raw, q1, q2, promo_code)
    LOOP
        v_ref := rec.ref;
        IF NOT EXISTS (SELECT 1 FROM orders WHERE order_reference = v_ref) THEN
            v_ts := rec.ts;
            v_p1 := ((rec.p1_raw - 1) % ARRAY_LENGTH(v_prod_ids, 1)) + 1;
            v_p2 := ((rec.p2_raw - 1) % ARRAY_LENGTH(v_prod_ids, 1)) + 1;
            IF v_p2 = v_p1 THEN
                v_p2 := (v_p1 % ARRAY_LENGTH(v_prod_ids, 1)) + 1;
            END IF;
            v_q1 := rec.q1;
            v_q2 := rec.q2;
            v_sub := ROUND(v_prod_prices[v_p1] * v_q1 + v_prod_prices[v_p2] * v_q2, 2);
            v_code := rec.promo_code;

            IF v_code = 'FITOS10' THEN
                v_disc := ROUND(v_sub * 0.10, 2);
                v_reason := 'Loại 1 (Giảm %): Voucher FITOS10 giảm 10%';
            ELSIF v_code = 'FITOS20' THEN
                v_disc := LEAST(300000.00, ROUND(v_sub * 0.20, 2));
                v_reason := 'Loại 1 (Giảm %): Voucher FITOS20 giảm 20%';
            ELSIF v_code = 'VIP15' THEN
                v_disc := LEAST(400000.00, ROUND(v_sub * 0.15, 2));
                v_reason := 'Loại 1 (Giảm % KH VIP): Voucher VIP15 giảm 15%';
            ELSIF v_code = 'COMBO5' THEN
                v_disc := LEAST(v_sub, 50000.00);
                v_reason := 'Loại 2 (Giảm tiền theo SL): COMBO5 mua từ 5 món giảm 50.000đ';
            ELSIF v_code = 'TANBINH50K' THEN
                v_disc := LEAST(v_sub, 50000.00);
                v_reason := 'Loại 2 (Giảm tiền cố định): TANBINH50K giảm 50.000đ';
            ELSIF v_code = 'MUA1TR' AND v_sub >= 1000000 THEN
                v_disc := LEAST(500000.00, FLOOR(v_sub / 1000000.00) * 100000.00);
                v_reason := 'Loại 3 (Mua nhiều lũy tiến): Cứ mỗi 1.000.000đ giảm 100.000đ';
            ELSE
                v_disc := 0;
                v_code := NULL;
                v_reason := NULL;
            END IF;

            v_tot := GREATEST(0, v_sub - v_disc);
            v_idx := ((rec.seq - 1) % ARRAY_LENGTH(v_emp_ids, 1)) + 1;

            INSERT INTO orders (
                studio_id, customer_id, order_reference, status,
                subtotal_amount, discount_amount, tax_amount, total_amount,
                discount_code, discount_reason, order_type,
                confirmed_employee_id, confirmed_by_code, confirmed_by_name,
                confirmed_at, paid_at, created_at, updated_at
            )
            VALUES (
                v_studio_id,
                v_cust_ids[((rec.seq - 1) % ARRAY_LENGTH(v_cust_ids, 1)) + 1],
                v_ref,
                'PAID',
                v_sub, v_disc, 0, v_tot,
                v_code, v_reason, 'RETAIL',
                v_emp_ids[v_idx], v_emp_codes[v_idx], v_emp_names[v_idx],
                v_ts, v_ts, v_ts, v_ts
            )
            RETURNING id INTO v_order_id;

            INSERT INTO order_items (
                studio_id, order_id, item_type, product_id, item_name,
                quantity, unit_price, total_price, unit_cost, vat_rate, vat_amount
            )
            VALUES
                (v_studio_id, v_order_id, 'PRODUCT', v_prod_ids[v_p1], v_prod_names[v_p1],
                 v_q1, v_prod_prices[v_p1], ROUND(v_prod_prices[v_p1] * v_q1, 2), v_prod_costs[v_p1], 0, 0),
                (v_studio_id, v_order_id, 'PRODUCT', v_prod_ids[v_p2], v_prod_names[v_p2],
                 v_q2, v_prod_prices[v_p2], ROUND(v_prod_prices[v_p2] * v_q2, 2), v_prod_costs[v_p2], 0, 0);
        END IF;
    END LOOP;

    -- 2) Tạo Phiếu nhập hàng (Chi) mẫu cho 2024, 2025 và Q1-Q3/2026 để biểu đồ Thu - Chi 3 năm & 4 quý cân đối
    FOR rec IN
        SELECT * FROM (VALUES
            (1, 'PNH-20240310-H01', TIMESTAMPTZ '2024-03-10 09:00:00+07', 1, 5),
            (2, 'PNH-20240915-H02', TIMESTAMPTZ '2024-09-15 09:00:00+07', 2, 6),
            (3, 'PNH-20250218-H03', TIMESTAMPTZ '2025-02-18 09:00:00+07', 3, 5),
            (4, 'PNH-20250820-H04', TIMESTAMPTZ '2025-08-20 09:00:00+07', 4, 6),
            (5, 'PNH-20260205-Q1',  TIMESTAMPTZ '2026-02-05 09:00:00+07', 1, 4),
            (6, 'PNH-20260512-Q2',  TIMESTAMPTZ '2026-05-12 09:00:00+07', 2, 5),
            (7, 'PNH-20260808-Q3',  TIMESTAMPTZ '2026-08-08 09:00:00+07', 3, 4)
        ) AS pr(seq, rno, ts, p_raw, qty)
    LOOP
        IF NOT EXISTS (SELECT 1 FROM purchase_receipts WHERE receipt_no = rec.rno) THEN
            v_p1 := ((rec.p_raw - 1) % ARRAY_LENGTH(v_prod_ids, 1)) + 1;
            v_tot := ROUND(v_prod_costs[v_p1] * rec.qty, 2);
            INSERT INTO purchase_receipts (
                studio_id, receipt_no, supplier_id, supplier_name, status,
                total_amount, note, created_by, responsible_user_id, confirmed_by,
                confirmed_at, created_at
            )
            VALUES (
                v_studio_id, rec.rno, v_sup_id, 'NutriSport Việt Nam', 'CONFIRMED',
                v_tot, 'Nhập hàng định kỳ theo quý', v_mgr_id, v_mgr_id, v_mgr_id,
                rec.ts, rec.ts
            )
            RETURNING id INTO v_receipt_id;

            INSERT INTO purchase_receipt_items (
                studio_id, receipt_id, product_id, quantity, unit_cost, line_total
            )
            VALUES (
                v_studio_id, v_receipt_id, v_prod_ids[v_p1], rec.qty, v_prod_costs[v_p1], v_tot
            );
        END IF;
    END LOOP;

    -- 3) Đồng bộ lại promotion_id & used_count trên bảng promotions để Main-Sub Form Khuyến mãi có số liệu thật
    UPDATE orders o
    SET promotion_id = p.id
    FROM promotions p
    WHERE o.studio_id = p.studio_id
      AND o.promotion_id IS NULL
      AND o.discount_code IS NOT NULL
      AND UPPER(o.discount_code) = UPPER(p.code);

    UPDATE promotions p
    SET used_count = (
        SELECT COUNT(*)
        FROM orders o
        WHERE o.studio_id = p.studio_id
          AND o.status = 'PAID'
          AND (o.promotion_id = p.id OR UPPER(COALESCE(o.discount_code, '')) = UPPER(p.code))
    )
    WHERE p.studio_id = v_studio_id;
END $$;
