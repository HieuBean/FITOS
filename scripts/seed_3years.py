"""Deterministic 3-year (2024-2026) comprehensive sample data seeder for FITOS.

Populates all business domains across 36 months (2024-01 through 2026-12) while
strictly preserving all 10 accounting, inventory, VIP, promotion, and scheduling invariants.

Usage:
    python scripts/seed_3years.py --db fitos_khoa --reset
"""

from __future__ import annotations

import argparse
import calendar
import json
import random
import subprocess
import sys
from datetime import date, datetime, time, timedelta
from decimal import Decimal, ROUND_HALF_UP
from typing import Any

STUDIO_ID = 1
TODAY = date(2026, 12, 13)
NOW_CUTOFF = datetime(2026, 12, 13, 18, 0, 0)
CENT = Decimal("0.01")
ZERO = Decimal("0.00")


def money(val: Any) -> Decimal:
    return Decimal(str(val)).quantize(CENT, rounding=ROUND_HALF_UP)


def vat_portion(line_total: Decimal, vat_rate: Decimal) -> Decimal:
    if vat_rate <= 0:
        return ZERO
    return (line_total * vat_rate / (Decimal("100") + vat_rate)).quantize(CENT, rounding=ROUND_HALF_UP)


def sql_str(val: str | None) -> str:
    if val is None:
        return "NULL"
    return "'" + val.replace("'", "''") + "'"


def sql_num(val: Decimal | int | float | None) -> str:
    if val is None:
        return "NULL"
    return str(val)


def sql_bool(val: bool) -> str:
    return "TRUE" if val else "FALSE"


def sql_ts(dt: datetime | None) -> str:
    if dt is None:
        return "NULL"
    return f"TIMESTAMPTZ '{dt.strftime('%Y-%m-%d %H:%M:%S')}+07'"


def sql_ts_naive(dt: datetime | None) -> str:
    if dt is None:
        return "NULL"
    return f"TIMESTAMP '{dt.strftime('%Y-%m-%d %H:%M:%S')}'"


def sql_date(d: date | None) -> str:
    if d is None:
        return "NULL"
    return f"DATE '{d.isoformat()}'"


def sql_time(t: time) -> str:
    return f"TIME '{t.strftime('%H:%M:%S')}'"


def sql_jsonb(obj: Any) -> str:
    if obj is None:
        return "NULL"
    raw = json.dumps(obj, ensure_ascii=False).replace("'", "''")
    return f"'{raw}'::jsonb"


def run_psql(container: str, user: str, db: str, sql: str, fetch: bool = False) -> str:
    cmd = ["docker", "exec", "-i", container, "psql", "-v", "ON_ERROR_STOP=1", "-U", user, "-d", db]
    if fetch:
        cmd.extend(["-t", "-A", "-F", "|"])
    proc = subprocess.run(cmd, input=sql, text=True, encoding="utf-8", capture_output=True)
    if proc.returncode != 0:
        raise RuntimeError(f"psql failed (rc={proc.returncode}):\nSTDOUT:\n{proc.stdout}\nSTDERR:\n{proc.stderr}")
    return proc.stdout


def fetch_rows(container: str, user: str, db: str, query: str) -> list[list[str]]:
    out = run_psql(container, user, db, query, fetch=True)
    rows: list[list[str]] = []
    for line in out.splitlines():
        if line.strip():
            rows.append(line.split("|"))
    return rows


EXTRA_CUSTOMERS = [
    ("Nguyễn Minh Khôi", "0901000201", "khoi.nguyen@fitos.vn", "MALE", "MUSCLE_GAIN", "12 Nguyễn Huệ, Q.1, TP.HCM"),
    ("Trần Thảo Vy", "0901000202", "vy.tran@fitos.vn", "FEMALE", "WEIGHT_LOSS", "45 Lê Lợi, Q.1, TP.HCM"),
    ("Lê Hoàng Phúc", "0901000203", "phuc.le@fitos.vn", "MALE", "STRENGTH", "88 Võ Văn Tần, Q.3, TP.HCM"),
    ("Phạm Ngọc Anh", "0901000204", "anh.pham@fitos.vn", "FEMALE", "GENERAL_FITNESS", "210 Điện Biên Phủ, Bình Thạnh"),
    ("Võ Quốc Huy", "0901000205", "huy.vo@fitos.vn", "MALE", "MUSCLE_GAIN", "19 Phan Xích Long, Phú Nhuận"),
    ("Đặng Thanh Trúc", "0901000206", "truc.dang@fitos.vn", "FEMALE", "MOBILITY", "74 Nguyễn Thị Minh Khai, Q.3"),
    ("Bùi Gia Bảo", "0901000207", "bao.bui@fitos.vn", "MALE", "STRENGTH", "312 Cách Mạng Tháng 8, Q.10"),
    ("Hoàng Mỹ Linh", "0901000208", "linh.hoang@fitos.vn", "FEMALE", "WEIGHT_LOSS", "55 Hai Bà Trưng, Q.1, TP.HCM"),
    ("Đỗ Tuấn Kiệt", "0901000209", "kiet.do@fitos.vn", "MALE", "MUSCLE_GAIN", "101 Nam Kỳ Khởi Nghĩa, Q.3"),
    ("Ngô Khánh Ngân", "0901000210", "ngan.ngo@fitos.vn", "FEMALE", "GENERAL_FITNESS", "28 Tôn Đức Thắng, Q.1, TP.HCM"),
    ("Dương Quang Minh", "0901000211", "minh.duong@fitos.vn", "MALE", "STRENGTH", "145 Cộng Hòa, Tân Bình"),
    ("Lý Bảo Trâm", "0901000212", "tram.ly@fitos.vn", "FEMALE", "MOBILITY", "66 Pasteur, Q.1, TP.HCM"),
    ("Trịnh Đức Thắng", "0901000213", "thang.trinh@fitos.vn", "MALE", "MUSCLE_GAIN", "402 Nguyễn Văn Linh, Q.7"),
    ("Phan Thu Hà", "0901000214", "ha.phan@fitos.vn", "FEMALE", "WEIGHT_LOSS", "15 Thảo Điền, TP. Thủ Đức"),
    ("Mai Xuân Trường", "0901000215", "truong.mai@fitos.vn", "MALE", "GENERAL_FITNESS", "89 Hoàng Văn Thụ, Phú Nhuận"),
    ("Hồ Kim Chi", "0901000216", "chi.ho@fitos.vn", "FEMALE", "STRENGTH", "233 Lý Thường Kiệt, Q.11"),
]

PAYMENT_METHODS = ["CASH", "BANK_TRANSFER", "CARD", "VNPAY", "MOMO"]
LEAD_SOURCES = ["WALK_IN", "WEBSITE", "FACEBOOK", "INSTAGRAM", "REFERRAL", "ADVERTISEMENT"]
LEAD_GOALS = ["WEIGHT_LOSS", "MUSCLE_GAIN", "GENERAL_FITNESS", "STRENGTH", "MOBILITY"]
ROOMS = ["Studio A", "Studio B", "Functional Zone", "Cycling Room"]


def ensure_master_enrichment(container: str, user: str, db: str) -> None:
    stmts: list[str] = ["BEGIN;"]

    # 1) Add 16 realistic Vietnamese customers (idempotent by phone)
    for idx, (name, phone, email, gender, goal, addr) in enumerate(EXTRA_CUSTOMERS, start=1):
        created = datetime(2024, 1, 2 + (idx % 10), 9, 0, 0)
        stmts.append(f"""
INSERT INTO customers (studio_id, full_name, phone, email, gender, fitness_goal, status, address, is_vip_manual, created_at, updated_at)
SELECT {STUDIO_ID}, {sql_str(name)}, {sql_str(phone)}, {sql_str(email)}, {sql_str(gender)}, {sql_str(goal)}, 'ACTIVE', {sql_str(addr)}, FALSE, {sql_ts(created)}, {sql_ts(created)}
WHERE NOT EXISTS (SELECT 1 FROM customers WHERE studio_id = {STUDIO_ID} AND phone = {sql_str(phone)});
""")

    # 2) Ensure rich promotions covering all 3 campaign_kind + all 4 statuses
    cat_rows = fetch_rows(container, user, db, f"SELECT id, name FROM product_categories WHERE studio_id = {STUDIO_ID} ORDER BY id;")
    first_cat_id = int(cat_rows[0][0]) if cat_rows else 1
    first_cat_name = cat_rows[0][1] if cat_rows else "Thực phẩm bổ sung"

    prod_rows = fetch_rows(container, user, db, f"SELECT id, name FROM products WHERE studio_id = {STUDIO_ID} AND is_active = TRUE ORDER BY id LIMIT 3;")
    sample_prod_ids = [int(r[0]) for r in prod_rows]
    sample_prod_names = [r[1] for r in prod_rows]

    rich_promos = [
        (
            "PROD_SUPP15",
            "Flash Sale Thực phẩm bổ sung giảm 15%",
            "Giảm trực tiếp 15% tối đa 120.000đ cho nhóm thực phẩm bổ sung.",
            "PERCENT",
            "PRODUCT",
            Decimal("15.00"),
            None,
            Decimal("0.00"),
            1,
            Decimal("120000.00"),
            False,
            True,
            400,
            date(2024, 1, 1),
            date(2026, 12, 31),
            True,
            {
                "productScope": "CATEGORIES",
                "categoryIds": [first_cat_id],
                "categoryNames": [first_cat_name],
                "productIds": [],
                "productNames": [],
                "productDiscountMode": "PERCENT",
                "orderTiers": [],
                "startAt": "2024-01-01T00:00",
                "endAt": "2026-12-31T23:59",
                "perCustomerLimit": 5,
                "targetAudience": "ALL",
                "stacking": {"withProductPromo": False, "withOrderPromo": True, "withOtherVoucher": True},
                "isDraft": False,
            },
        ),
        (
            "ORD_TIER2026",
            "Ưu đãi Bậc thang Giỏ hàng Cuối năm",
            "Đơn từ 800k giảm 80k · Đơn từ 1.5tr giảm 180k · Đơn từ 3tr giảm 400k.",
            "TIERED",
            "ORDER_TOTAL",
            Decimal("80000.00"),
            None,
            Decimal("800000.00"),
            1,
            None,
            False,
            True,
            500,
            date(2026, 12, 20),
            date(2027, 1, 31),
            True,
            {
                "productScope": "ALL",
                "categoryIds": [],
                "categoryNames": [],
                "productIds": [],
                "productNames": [],
                "productDiscountMode": "PERCENT",
                "orderTiers": [
                    {"minAmount": 800000, "discountAmount": 80000},
                    {"minAmount": 1500000, "discountAmount": 180000},
                    {"minAmount": 3000000, "discountAmount": 400000},
                ],
                "startAt": "2026-12-20T00:00",
                "endAt": "2027-01-31T23:59",
                "perCustomerLimit": 3,
                "targetAudience": "ALL",
                "stacking": {"withProductPromo": True, "withOrderPromo": False, "withOtherVoucher": False},
                "isDraft": False,
            },
        ),
        (
            "PROD_FLAT49K",
            "Đồng giá Phụ kiện Gym 49.000đ (Tạm dừng)",
            "Chương trình đồng giá 49.000đ cho các phụ kiện chọn lọc.",
            "FLAT_PRICE",
            "PRODUCT",
            Decimal("49000.00"),
            None,
            Decimal("0.00"),
            1,
            None,
            False,
            True,
            150,
            date(2026, 11, 1),
            date(2026, 12, 31),
            False,
            {
                "productScope": "PRODUCTS",
                "categoryIds": [],
                "categoryNames": [],
                "productIds": sample_prod_ids,
                "productNames": sample_prod_names,
                "productDiscountMode": "FLAT_PRICE",
                "orderTiers": [],
                "startAt": "2026-11-01T00:00",
                "endAt": "2026-12-31T23:59",
                "perCustomerLimit": 2,
                "targetAudience": "ALL",
                "stacking": {"withProductPromo": False, "withOrderPromo": False, "withOtherVoucher": True},
                "isDraft": False,
            },
        ),
        (
            "BF2026_END",
            "Tuần lễ Black Friday FITOS 2026",
            "Voucher Black Friday giảm 25% tối đa 250.000đ (đã kết thúc).",
            "PERCENT",
            "VOUCHER",
            Decimal("25.00"),
            None,
            Decimal("500000.00"),
            1,
            Decimal("250000.00"),
            False,
            False,
            200,
            date(2026, 11, 20),
            date(2026, 11, 30),
            True,
            {
                "productScope": "ALL",
                "categoryIds": [],
                "categoryNames": [],
                "productIds": [],
                "productNames": [],
                "productDiscountMode": "PERCENT",
                "orderTiers": [],
                "startAt": "2026-11-20T00:00",
                "endAt": "2026-11-30T23:59",
                "perCustomerLimit": 1,
                "targetAudience": "ALL",
                "stacking": {"withProductPromo": True, "withOrderPromo": False, "withOtherVoucher": False},
                "isDraft": False,
            },
        ),
    ]

    for (code, name, desc, ptype, kind, dval, step, min_ord, min_qty, max_d, vip_only, auto_app,
         ulimit, vfrom, vuntil, active, cfg) in rich_promos:
        stmts.append(f"""
INSERT INTO promotions (
    studio_id, code, name, description, promo_type, campaign_kind, discount_value, step_amount,
    min_order_amount, min_quantity, max_discount_amount, vip_only, auto_apply,
    usage_limit, valid_from, valid_until, is_active, config_json
)
VALUES (
    {STUDIO_ID}, {sql_str(code)}, {sql_str(name)}, {sql_str(desc)}, {sql_str(ptype)}, {sql_str(kind)},
    {sql_num(dval)}, {sql_num(step)}, {sql_num(min_ord)}, {min_qty}, {sql_num(max_d)},
    {sql_bool(vip_only)}, {sql_bool(auto_app)}, {sql_num(ulimit)}, {sql_date(vfrom)}, {sql_date(vuntil)},
    {sql_bool(active)}, {sql_jsonb(cfg)}
)
ON CONFLICT (studio_id, code) DO UPDATE SET
    name = EXCLUDED.name,
    description = EXCLUDED.description,
    promo_type = EXCLUDED.promo_type,
    campaign_kind = EXCLUDED.campaign_kind,
    discount_value = EXCLUDED.discount_value,
    min_order_amount = EXCLUDED.min_order_amount,
    max_discount_amount = EXCLUDED.max_discount_amount,
    auto_apply = EXCLUDED.auto_apply,
    usage_limit = EXCLUDED.usage_limit,
    valid_from = EXCLUDED.valid_from,
    valid_until = EXCLUDED.valid_until,
    is_active = EXCLUDED.is_active,
    config_json = EXCLUDED.config_json;
""")

    stmts.append("COMMIT;")
    run_psql(container, user, db, "\n".join(stmts))


def load_master_data(container: str, user: str, db: str) -> dict[str, Any]:
    users = fetch_rows(container, user, db, f"SELECT id, email, full_name FROM users WHERE studio_id = {STUDIO_ID} AND is_active = TRUE ORDER BY id;")
    customers = fetch_rows(container, user, db, f"SELECT id, full_name, phone, COALESCE(email,''), COALESCE(user_id::text,'') FROM customers WHERE studio_id = {STUDIO_ID} ORDER BY id;")
    products = fetch_rows(container, user, db, f"SELECT id, sku, name, COALESCE(category_id::text,'0'), cost_price, sell_price, vat_rate FROM products WHERE studio_id = {STUDIO_ID} AND is_active = TRUE ORDER BY id;")
    suppliers = fetch_rows(container, user, db, f"SELECT id, code, name FROM suppliers WHERE studio_id = {STUDIO_ID} AND is_active = TRUE ORDER BY id;")
    employees = fetch_rows(container, user, db, f"SELECT id, employee_code, full_name, COALESCE(user_id::text,'') FROM studio_employees WHERE studio_id = {STUDIO_ID} AND is_active = TRUE ORDER BY employee_code;")
    plans = fetch_rows(container, user, db, f"SELECT id, name, plan_type, price, duration_days, COALESCE(session_count::text,'0') FROM service_plans WHERE studio_id = {STUDIO_ID} AND is_active = TRUE ORDER BY id;")
    promotions = fetch_rows(container, user, db, f"SELECT id, code, name, promo_type, campaign_kind, discount_value, COALESCE(step_amount::text,''), min_order_amount, min_quantity, COALESCE(max_discount_amount::text,''), vip_only, auto_apply, is_active FROM promotions WHERE studio_id = {STUDIO_ID} ORDER BY id;")
    trainers = fetch_rows(container, user, db, f"SELECT id, full_name FROM trainers WHERE studio_id = {STUDIO_ID} AND is_active = TRUE ORDER BY id;")
    classes = fetch_rows(container, user, db, f"SELECT id, name, default_capacity FROM classes WHERE studio_id = {STUDIO_ID} AND is_active = TRUE ORDER BY id;")
    exercises = fetch_rows(container, user, db, "SELECT id, name FROM exercises WHERE is_active = TRUE ORDER BY id;")

    if not customers or not products or not suppliers or not employees or not plans:
        raise RuntimeError("Thiếu master data nền (customers/products/suppliers/employees/plans). Hãy chạy seed_demo.py trước.")

    return {
        "users": [{"id": int(r[0]), "email": r[1], "full_name": r[2]} for r in users],
        "customers": [{"id": int(r[0]), "name": r[1], "phone": r[2], "email": r[3], "user_id": int(r[4]) if r[4] else None} for r in customers],
        "products": [
            {
                "id": int(r[0]),
                "sku": r[1],
                "name": r[2],
                "category_id": int(r[3]),
                "cost": money(r[4]),
                "sell": money(r[5]),
                "vat": money(r[6]),
            }
            for r in products
        ],
        "suppliers": [{"id": int(r[0]), "code": r[1], "name": r[2]} for r in suppliers],
        "employees": [{"id": int(r[0]), "code": r[1], "name": r[2], "user_id": int(r[3]) if r[3] else None} for r in employees],
        "plans": [
            {
                "id": int(r[0]),
                "name": r[1],
                "type": r[2],
                "price": money(r[3]),
                "days": int(r[4]),
                "sessions": int(r[5]),
            }
            for r in plans
        ],
        "promotions": {
            r[1].upper(): {
                "id": int(r[0]),
                "code": r[1],
                "name": r[2],
                "promo_type": r[3],
                "campaign_kind": r[4],
                "discount_value": money(r[5]),
                "step_amount": money(r[6]) if r[6] else None,
                "min_order": money(r[7]),
                "min_qty": int(r[8]),
                "max_disc": money(r[9]) if r[9] else None,
                "vip_only": r[10] == "t",
                "auto_apply": r[11] == "t",
                "is_active": r[12] == "t",
            }
            for r in promotions
        },
        "trainers": [{"id": int(r[0]), "name": r[1]} for r in trainers],
        "classes": [{"id": int(r[0]), "name": r[1], "capacity": int(r[2])} for r in classes],
        "exercises": [{"id": int(r[0]), "name": r[1]} for r in exercises],
    }


def pick_promo_discount(
    subtotal: Decimal,
    total_qty: int,
    promos: dict[str, dict[str, Any]],
    is_vip_customer: bool,
    rng: random.Random,
    ts: datetime,
) -> tuple[int | None, str | None, str | None, Decimal]:
    """Compute exact promotion discount strictly following PromotionService rules."""
    if rng.random() > 0.58:
        return None, None, None, ZERO

    candidates: list[tuple[int, str, str, Decimal]] = []

    def add_if_valid(code: str) -> None:
        p = promos.get(code)
        if not p or not p["is_active"]:
            return
        if code == "BF2026_END" and not (datetime(2026, 11, 20) <= ts <= datetime(2026, 11, 30, 23, 59)):
            return
        if p["vip_only"] and not is_vip_customer:
            return
        if subtotal < p["min_order"] or total_qty < p["min_qty"]:
            return
        raw = ZERO
        if p["promo_type"] == "PERCENT":
            raw = (subtotal * p["discount_value"] / Decimal("100")).quantize(CENT, rounding=ROUND_HALF_UP)
        elif p["promo_type"] == "FIXED":
            raw = p["discount_value"]
        elif p["promo_type"] == "STEP_AMOUNT" and p["step_amount"] and subtotal >= p["step_amount"]:
            steps = int(subtotal // p["step_amount"])
            raw = money(steps * p["discount_value"])
        if p["max_disc"] is not None and raw > p["max_disc"]:
            raw = p["max_disc"]
        raw = min(raw, subtotal)
        if raw > ZERO:
            reason = f"Áp dụng {p['code']} ({p['name']}) (-{int(raw):,}đ)".replace(",", ".")
            candidates.append((p["id"], p["code"], reason, raw))

    for code in ["MUA1TR", "FITOS10", "FITOS20", "COMBO5", "VIP15", "TANBINH50K", "BF2026_END"]:
        add_if_valid(code)

    if not candidates:
        return None, None, None, ZERO
    return rng.choice(candidates)


def build_seed_sql(master: dict[str, Any], do_reset: bool) -> tuple[str, dict[str, int]]:
    rng = random.Random(20261213)
    sql: list[str] = ["BEGIN;"]

    users = master["users"]
    customers = master["customers"]
    products = master["products"]
    suppliers = master["suppliers"]
    employees = master["employees"]
    plans = master["plans"]
    promos = master["promotions"]
    trainers = master["trainers"]
    classes = master["classes"]
    exercises = master["exercises"]

    mgr_user_id = next((u["id"] for u in users if "manager" in u["email"]), users[0]["id"])
    staff_user_ids = [u["id"] for u in users if any(k in u["email"] for k in ("admin", "manager", "reception"))] or [mgr_user_id]

    if do_reset:
        # Delete only transactional data; preserve users, roles, studios, customers, products, suppliers, employees, plans, trainers, classes, exercises, promotions
        sql.append(f"""
DELETE FROM ai_recommendations WHERE studio_id = {STUDIO_ID};
DELETE FROM ai_messages WHERE studio_id = {STUDIO_ID};
DELETE FROM ai_conversations WHERE studio_id = {STUDIO_ID};
DELETE FROM workout_logs WHERE studio_id = {STUDIO_ID};
DELETE FROM workout_sessions WHERE studio_id = {STUDIO_ID};
DELETE FROM workout_plan_exercises WHERE studio_id = {STUDIO_ID};
DELETE FROM workout_plans WHERE studio_id = {STUDIO_ID};
DELETE FROM body_metrics WHERE studio_id = {STUDIO_ID};
DELETE FROM attendance WHERE studio_id = {STUDIO_ID};
DELETE FROM bookings WHERE studio_id = {STUDIO_ID};
DELETE FROM pt_sessions WHERE studio_id = {STUDIO_ID};
DELETE FROM class_sessions WHERE studio_id = {STUDIO_ID};
DELETE FROM trainer_assignments WHERE studio_id = {STUDIO_ID};
DELETE FROM pt_packages WHERE studio_id = {STUDIO_ID};
DELETE FROM memberships WHERE studio_id = {STUDIO_ID};
DELETE FROM payment_events WHERE studio_id = {STUDIO_ID};
DELETE FROM payments WHERE studio_id = {STUDIO_ID};
DELETE FROM inventory_transactions WHERE studio_id = {STUDIO_ID};
DELETE FROM purchase_receipt_items WHERE studio_id = {STUDIO_ID};
DELETE FROM purchase_receipts WHERE studio_id = {STUDIO_ID};
DELETE FROM order_items WHERE studio_id = {STUDIO_ID};
DELETE FROM orders WHERE studio_id = {STUDIO_ID};
DELETE FROM lead_activities WHERE studio_id = {STUDIO_ID};
DELETE FROM leads WHERE studio_id = {STUDIO_ID};
UPDATE customers SET is_vip_manual = FALSE, lead_id = NULL WHERE studio_id = {STUDIO_ID};
UPDATE products SET stock_quantity = 0 WHERE studio_id = {STUDIO_ID};
UPDATE promotions SET used_count = 0 WHERE studio_id = {STUDIO_ID};
""")

    # Assign explicit customer VIP spending segments with soft caps so all 4 tiers exist:
    # 0..3 -> VVIP (>= 15M), 4..8 -> VIP (5M-14.5M), 9 -> Manual VIP (< 5M, is_vip_manual=TRUE),
    # 10..15 -> Silver (2M-4.8M), 16..end -> Standard (< 2M)
    n_cust = len(customers)
    vvip_custs = customers[: min(4, n_cust)]
    vip_custs = customers[4 : min(9, n_cust)] or vvip_custs
    manual_vip_cust = customers[9] if n_cust > 9 else customers[0]
    silver_custs = customers[10 : min(16, n_cust)] or customers[: min(4, n_cust)]
    standard_custs = customers[16:] or customers[-4:]
    cust_spent: dict[int, Decimal] = {c["id"]: ZERO for c in customers}

    def pick_customer_for_order(high_value: bool, est_amount: Decimal = Decimal("500000")) -> tuple[dict[str, Any], bool]:
        if high_value:
            # High-value orders (plans / large retail) go to VVIP or VIP (capped below 14M for VIP)
            vip_avail = [c for c in vip_custs if cust_spent[c["id"]] + est_amount < Decimal("14200000")]
            if vip_avail and rng.random() < 0.45:
                return rng.choice(vip_avail), True
            return rng.choice(vvip_custs), True

        r = rng.random()
        if r < 0.14:
            std_avail = [c for c in standard_custs if cust_spent[c["id"]] + est_amount < Decimal("1800000")]
            if std_avail:
                return rng.choice(std_avail), False
        if r < 0.30:
            sil_avail = [c for c in silver_custs if cust_spent[c["id"]] + est_amount < Decimal("4600000")]
            if sil_avail:
                return rng.choice(sil_avail), False
        if r < 0.34 and cust_spent[manual_vip_cust["id"]] + est_amount < Decimal("3500000"):
            return manual_vip_cust, True
        vip_avail = [c for c in vip_custs if cust_spent[c["id"]] + est_amount < Decimal("14200000")]
        if vip_avail and r < 0.68:
            return rng.choice(vip_avail), True
        return rng.choice(vvip_custs), True

    stock: dict[int, int] = {p["id"]: 0 for p in products}
    prod_by_id = {p["id"]: p for p in products}
    membership_plans = [p for p in plans if p["type"] == "MEMBERSHIP"] or plans
    pt_plans = [p for p in plans if p["type"] == "PT_PACKAGE"] or plans

    # Counters for IDs we allocate explicitly via sequences or local variables using DO blocks?
    # Better: allocate deterministic synthetic IDs? No, sequences stay aligned if we use explicit
    # nextval / currval OR setval at the end! Using explicit IDs starting from MAX(id)+1 is clean,
    # fast, zero round-trips, AND we sync every sequence with setval(...) at the end of the transaction!
    next_pr_id = 1000
    next_ord_id = 10000
    next_pay_id = 10000
    next_mem_id = 5000
    next_ptpkg_id = 5000
    next_lead_id = 5000
    next_cs_id = 5000
    next_bk_id = 10000
    next_wp_id = 2000
    next_ws_id = 5000
    next_conv_id = 2000

    stats = {
        "purchase_receipts": 0,
        "retail_orders": 0,
        "return_orders": 0,
        "plan_orders": 0,
        "payments": 0,
        "inventory_tx": 0,
        "memberships": 0,
        "pt_packages": 0,
        "leads": 0,
        "lead_activities": 0,
        "class_sessions": 0,
        "bookings": 0,
        "attendance": 0,
        "pt_sessions": 0,
        "workout_plans": 0,
        "workout_sessions": 0,
        "workout_logs": 0,
        "body_metrics": 0,
        "ai_conversations": 0,
    }

    pt_package_records: list[dict[str, Any]] = []
    prod_cursor = 0
    emp_cursor = 0
    sup_cursor = 0

    # =========================================================================
    # 36-MONTH CHRONOLOGICAL SIMULATION: 2024-01 -> 2026-12
    # =========================================================================
    for year in (2024, 2025, 2026):
        # Growth factor across 3 years so yearly charts show healthy progression (2024 < 2025 < 2026)
        year_orders_base = {2024: 10, 2025: 11, 2026: 12}[year]
        for month in range(1, 13):
            max_day = 12 if (year == 2026 and month == 12) else calendar.monthrange(year, month)[1]
            season_bonus = 2 if month in (1, 5, 6, 11, 12) else 0
            n_retail = year_orders_base + season_bonus + (1 if month % 3 == 0 else 0)
            if year == 2026 and month == 12:
                n_retail = 8  # Half-month up to Dec 13

            # -----------------------------------------------------------------
            # A) PURCHASE RECEIPTS (1-2 per month, early in month so stock > 0)
            # -----------------------------------------------------------------
            # Month 1 of 2024: lean initial restock for ALL products (2 receipts)
            if year == 2024 and month == 1:
                chunks = [products[: len(products) // 2], products[len(products) // 2 :]]
            else:
                low_prods = [p for p in products if stock[p["id"]] < 4]
                if not low_prods:
                    # Pick 2 products in rotation for steady monthly procurement
                    low_prods = [products[(prod_cursor + k) % len(products)] for k in range(2)]
                chunks = [low_prods[:5]]
                if len(low_prods) > 5:
                    chunks.append(low_prods[5:9])

            for c_idx, chunk in enumerate(chunks):
                if not chunk:
                    continue
                next_pr_id += 1
                pr_id = next_pr_id
                sup = suppliers[sup_cursor % len(suppliers)]
                sup_cursor += 1
                resp_uid = staff_user_ids[(year + month + c_idx) % len(staff_user_ids)]
                pr_day = min(max_day, 2 + c_idx * 2)
                pr_ts = datetime(year, month, pr_day, 9, 15 + c_idx * 10, 0)
                rno = f"PNH-{year}{month:02d}{pr_day:02d}-{pr_id}"

                pr_lines: list[tuple[dict[str, Any], int, Decimal, Decimal]] = []
                pr_total = ZERO
                for p in chunk:
                    # Lean restock quantity so revenue > purchase expense every single quarter
                    qty = rng.randint(4, 6) if (year == 2024 and month == 1) else rng.randint(4, 6)
                    unit_cost = p["cost"] if p["cost"] > ZERO else money(p["sell"] * Decimal("0.60"))
                    line_tot = money(unit_cost * qty)
                    pr_total = money(pr_total + line_tot)
                    pr_lines.append((p, qty, unit_cost, line_tot))

                sql.append(f"""
INSERT INTO purchase_receipts (
    id, studio_id, receipt_no, supplier_id, supplier_name, note, status, total_amount,
    created_by, responsible_user_id, confirmed_by, confirmed_at, created_at, updated_at
) VALUES (
    {pr_id}, {STUDIO_ID}, {sql_str(rno)}, {sup['id']}, {sql_str(sup['name'])},
    {sql_str(f'Nhập hàng định kỳ T{month:02d}/{year}')}, 'CONFIRMED', {sql_num(pr_total)},
    {resp_uid}, {resp_uid}, {mgr_user_id}, {sql_ts(pr_ts)}, {sql_ts(pr_ts)}, {sql_ts(pr_ts)}
);
""")
                stats["purchase_receipts"] += 1

                for p, qty, unit_cost, line_tot in pr_lines:
                    before = stock[p["id"]]
                    after = before + qty
                    stock[p["id"]] = after
                    sql.append(f"""
INSERT INTO purchase_receipt_items (studio_id, receipt_id, product_id, quantity, unit_cost, line_total)
VALUES ({STUDIO_ID}, {pr_id}, {p['id']}, {qty}, {sql_num(unit_cost)}, {sql_num(line_tot)});
INSERT INTO inventory_transactions (
    studio_id, product_id, transaction_type, quantity_delta, stock_before, stock_after,
    unit_cost, purchase_receipt_id, note, created_by, created_at
) VALUES (
    {STUDIO_ID}, {p['id']}, 'STOCK_IN', {qty}, {before}, {after},
    {sql_num(unit_cost)}, {pr_id}, {sql_str(f'Nhập theo phiếu {rno}')}, {resp_uid}, {sql_ts(pr_ts)}
);
""")
                    stats["inventory_tx"] += 1

            # -----------------------------------------------------------------
            # B) RETAIL POS ORDERS (7-13 per month, all products covered across Q1-Q4)
            # -----------------------------------------------------------------
            month_retail_orders: list[dict[str, Any]] = []
            for o_idx in range(n_retail):
                # Pick 1 to 3 distinct in-stock products
                in_stock = [p for p in products if stock[p["id"]] >= 2]
                if not in_stock:
                    break
                num_lines = min(len(in_stock), rng.choice([1, 2, 2, 3]))
                chosen_prods: list[dict[str, Any]] = []
                for _ in range(num_lines):
                    cand = in_stock[prod_cursor % len(in_stock)]
                    prod_cursor += 1
                    if cand not in chosen_prods:
                        chosen_prods.append(cand)
                if not chosen_prods:
                    continue

                o_day = min(max_day, 5 + int((o_idx / max(1, n_retail)) * max(1, max_day - 5)))
                o_ts = datetime(year, month, o_day, rng.randint(8, 20), rng.randint(0, 55), 0)
                if o_ts > NOW_CUTOFF:
                    o_ts = NOW_CUTOFF - timedelta(minutes=rng.randint(10, 120))

                line_specs: list[tuple[dict[str, Any], int, Decimal, Decimal]] = []
                subtotal = ZERO
                tax_total = ZERO
                total_qty = 0
                for p in chosen_prods:
                    max_q = min(3, stock[p["id"]] - 1) if stock[p["id"]] > 1 else 1
                    qty = rng.randint(1, max(1, max_q))
                    lt = money(p["sell"] * qty)
                    vt = vat_portion(lt, p["vat"])
                    subtotal = money(subtotal + lt)
                    tax_total = money(tax_total + vt)
                    total_qty += qty
                    line_specs.append((p, qty, lt, vt))

                cust, cust_is_vip = pick_customer_for_order(high_value=(o_idx % 4 == 0), est_amount=subtotal)
                emp = employees[emp_cursor % len(employees)]
                emp_cursor += 1
                creator_uid = emp["user_id"] or mgr_user_id

                promo_id, promo_code, promo_reason, disc_amt = pick_promo_discount(
                    subtotal, total_qty, promos, cust_is_vip, rng, o_ts
                )
                total_amt = money(subtotal - disc_amt)
                cust_spent[cust["id"]] = money(cust_spent[cust["id"]] + total_amt)
                pay_method = PAYMENT_METHODS[(year + month + o_idx) % len(PAYMENT_METHODS)]

                next_ord_id += 1
                ord_id = next_ord_id
                ord_ref = f"POS-{year}{month:02d}{o_day:02d}-{ord_id}"

                sql.append(f"""
INSERT INTO orders (
    id, studio_id, customer_id, order_reference, status,
    subtotal_amount, discount_amount, tax_amount, total_amount,
    discount_code, promotion_id, discount_reason, order_type,
    preferred_payment_method, created_by, confirmed_by,
    confirmed_employee_id, confirmed_by_code, confirmed_by_name,
    confirmed_at, paid_at, created_at, updated_at
) VALUES (
    {ord_id}, {STUDIO_ID}, {cust['id']}, {sql_str(ord_ref)}, 'PAID',
    {sql_num(subtotal)}, {sql_num(disc_amt)}, {sql_num(tax_total)}, {sql_num(total_amt)},
    {sql_str(promo_code)}, {sql_num(promo_id)}, {sql_str(promo_reason)}, 'RETAIL',
    {sql_str(pay_method)}, {creator_uid}, {creator_uid},
    {emp['id']}, {sql_str(emp['code'])}, {sql_str(emp['name'])},
    {sql_ts(o_ts)}, {sql_ts(o_ts)}, {sql_ts(o_ts)}, {sql_ts(o_ts)}
);
""")
                stats["retail_orders"] += 1

                for p, qty, lt, vt in line_specs:
                    before = stock[p["id"]]
                    after = before - qty
                    stock[p["id"]] = after
                    sql.append(f"""
INSERT INTO order_items (
    studio_id, order_id, item_type, product_id, item_name,
    quantity, unit_price, total_price, line_total, unit_cost, vat_rate, vat_amount
) VALUES (
    {STUDIO_ID}, {ord_id}, 'PRODUCT', {p['id']}, {sql_str(p['name'])},
    {qty}, {sql_num(p['sell'])}, {sql_num(lt)}, {sql_num(lt)}, {sql_num(p['cost'])}, {sql_num(p['vat'])}, {sql_num(vt)}
);
INSERT INTO inventory_transactions (
    studio_id, product_id, transaction_type, quantity_delta, stock_before, stock_after,
    unit_cost, order_id, note, created_by, created_at
) VALUES (
    {STUDIO_ID}, {p['id']}, 'SALE_OUT', {-qty}, {before}, {after},
    {sql_num(p['cost'])}, {ord_id}, {sql_str(f'Xuất bán đơn {ord_ref}')}, {creator_uid}, {sql_ts(o_ts)}
);
""")
                    stats["inventory_tx"] += 1

                next_pay_id += 1
                pay_id = next_pay_id
                tx_ref = f"TX-{ord_ref}"
                sql.append(f"""
INSERT INTO payments (
    id, studio_id, order_id, customer_id, transaction_ref, payment_method,
    amount, status, paid_at, created_at, updated_at
) VALUES (
    {pay_id}, {STUDIO_ID}, {ord_id}, {cust['id']}, {sql_str(tx_ref)}, {sql_str(pay_method)},
    {sql_num(total_amt)}, 'SUCCESS', {sql_ts(o_ts)}, {sql_ts(o_ts)}, {sql_ts(o_ts)}
);
""")
                stats["payments"] += 1

                month_retail_orders.append({
                    "id": ord_id,
                    "ref": ord_ref,
                    "ts": o_ts,
                    "cust": cust,
                    "emp": emp,
                    "creator_uid": creator_uid,
                    "total_amt": total_amt,
                    "first_line": line_specs[0],
                })

            # -----------------------------------------------------------------
            # C) PARTIAL RETAIL RETURNS (every even month -> 18 returns / 3 years)
            # -----------------------------------------------------------------
            if month % 2 == 0 and month_retail_orders:
                # Pick an order whose first item unit_price <= total_amt
                eligible_for_ret = [o for o in month_retail_orders if o["first_line"][0]["sell"] <= o["total_amt"]]
                if eligible_for_ret:
                    orig = eligible_for_ret[0]
                    ret_prod = orig["first_line"][0]
                    last_month_ts = max(o["ts"] for o in month_retail_orders)
                    ret_ts = max(orig["ts"] + timedelta(hours=2), last_month_ts + timedelta(minutes=30))
                    if ret_ts > NOW_CUTOFF:
                        ret_ts = NOW_CUTOFF
                    ret_lt = money(ret_prod["sell"])
                    ret_vt = vat_portion(ret_lt, ret_prod["vat"])
                    cust_spent[orig["cust"]["id"]] = money(cust_spent[orig["cust"]["id"]] - ret_lt)

                    next_ord_id += 1
                    ret_id = next_ord_id
                    ret_ref = f"RET-{year}{month:02d}-{ret_id}"
                    before = stock[ret_prod["id"]]
                    after = before + 1
                    stock[ret_prod["id"]] = after

                    sql.append(f"""
INSERT INTO orders (
    id, studio_id, customer_id, order_reference, status,
    subtotal_amount, discount_amount, tax_amount, total_amount,
    order_type, parent_order_id, notes, created_by,
    confirmed_employee_id, confirmed_by_code, confirmed_by_name,
    confirmed_at, paid_at, created_at, updated_at
) VALUES (
    {ret_id}, {STUDIO_ID}, {orig['cust']['id']}, {sql_str(ret_ref)}, 'REFUNDED',
    {sql_num(ret_lt)}, 0.00, {sql_num(ret_vt)}, {sql_num(ret_lt)},
    'RETAIL_RETURN', {orig['id']}, 'Khách đổi trả sản phẩm còn nguyên tem', {orig['creator_uid']},
    {orig['emp']['id']}, {sql_str(orig['emp']['code'])}, {sql_str(orig['emp']['name'])},
    {sql_ts(ret_ts)}, {sql_ts(ret_ts)}, {sql_ts(ret_ts)}, {sql_ts(ret_ts)}
);
INSERT INTO order_items (
    studio_id, order_id, item_type, product_id, item_name,
    quantity, unit_price, total_price, line_total, unit_cost, vat_rate, vat_amount
) VALUES (
    {STUDIO_ID}, {ret_id}, 'PRODUCT', {ret_prod['id']}, {sql_str(ret_prod['name'])},
    1, {sql_num(ret_prod['sell'])}, {sql_num(ret_lt)}, {sql_num(ret_lt)}, {sql_num(ret_prod['cost'])}, {sql_num(ret_prod['vat'])}, {sql_num(ret_vt)}
);
INSERT INTO inventory_transactions (
    studio_id, product_id, transaction_type, quantity_delta, stock_before, stock_after,
    unit_cost, order_id, note, created_by, created_at
) VALUES (
    {STUDIO_ID}, {ret_prod['id']}, 'RETURN_IN', 1, {before}, {after},
    {sql_num(ret_prod['cost'])}, {ret_id}, {sql_str(f'Nhập hoàn trả {ret_ref}')}, {orig['creator_uid']}, {sql_ts(ret_ts)}
);
""")
                    stats["return_orders"] += 1
                    stats["inventory_tx"] += 1

            # -----------------------------------------------------------------
            # D) PLAN SALE ORDERS + MEMBERSHIPS + PT PACKAGES (2-3 per month)
            # -----------------------------------------------------------------
            n_plans = 3 if year == 2026 else 2
            for p_idx in range(n_plans):
                is_pt = (p_idx == n_plans - 1) and ((month + year) % 2 == 0)
                plan = rng.choice(pt_plans if is_pt else membership_plans)
                cust, cust_is_vip = pick_customer_for_order(high_value=True, est_amount=plan["price"])
                cust_spent[cust["id"]] = money(cust_spent[cust["id"]] + plan["price"])
                emp = employees[emp_cursor % len(employees)]
                emp_cursor += 1
                creator_uid = emp["user_id"] or mgr_user_id

                p_day = min(max_day, 6 + p_idx * 7)
                if year == 2026 and month == 12:
                    p_day = min(12, 2 + p_idx * 4)
                p_ts = datetime(year, month, p_day, 10 + p_idx * 2, 30, 0)
                if p_ts > NOW_CUTOFF:
                    p_ts = NOW_CUTOFF - timedelta(hours=2)

                subtotal = plan["price"]
                promo_id, promo_code, promo_reason, disc_amt = pick_promo_discount(
                    subtotal, 1, promos, cust_is_vip, rng, p_ts
                )
                total_amt = money(subtotal - disc_amt)
                pay_method = PAYMENT_METHODS[(month + p_idx + 1) % len(PAYMENT_METHODS)]

                next_ord_id += 1
                ord_id = next_ord_id
                ord_ref = f"PKG-{year}{month:02d}{p_day:02d}-{ord_id}"

                sql.append(f"""
INSERT INTO orders (
    id, studio_id, customer_id, order_reference, status,
    subtotal_amount, discount_amount, tax_amount, total_amount,
    discount_code, promotion_id, discount_reason, order_type,
    preferred_payment_method, created_by, confirmed_by,
    confirmed_employee_id, confirmed_by_code, confirmed_by_name,
    confirmed_at, paid_at, created_at, updated_at
) VALUES (
    {ord_id}, {STUDIO_ID}, {cust['id']}, {sql_str(ord_ref)}, 'PAID',
    {sql_num(subtotal)}, {sql_num(disc_amt)}, 0.00, {sql_num(total_amt)},
    {sql_str(promo_code)}, {sql_num(promo_id)}, {sql_str(promo_reason)}, 'PLAN_SALE',
    {sql_str(pay_method)}, {creator_uid}, {creator_uid},
    {emp['id']}, {sql_str(emp['code'])}, {sql_str(emp['name'])},
    {sql_ts(p_ts)}, {sql_ts(p_ts)}, {sql_ts(p_ts)}, {sql_ts(p_ts)}
);
INSERT INTO order_items (
    studio_id, order_id, item_type, plan_id, plan_name, item_name,
    quantity, unit_price, total_price, line_total, unit_cost, vat_rate, vat_amount
) VALUES (
    {STUDIO_ID}, {ord_id}, 'PLAN', {plan['id']}, {sql_str(plan['name'])}, {sql_str(plan['name'])},
    1, {sql_num(subtotal)}, {sql_num(subtotal)}, {sql_num(subtotal)}, 0.00, 0.00, 0.00
);
""")
                next_pay_id += 1
                sql.append(f"""
INSERT INTO payments (
    id, studio_id, order_id, customer_id, transaction_ref, payment_method,
    amount, status, paid_at, created_at, updated_at
) VALUES (
    {next_pay_id}, {STUDIO_ID}, {ord_id}, {cust['id']}, {sql_str(f'TX-{ord_ref}')}, {sql_str(pay_method)},
    {sql_num(total_amt)}, 'SUCCESS', {sql_ts(p_ts)}, {sql_ts(p_ts)}, {sql_ts(p_ts)}
);
""")
                stats["plan_orders"] += 1
                stats["payments"] += 1

                start_d = p_ts.date()
                end_d = start_d + timedelta(days=max(1, plan["days"]))
                if plan["type"] == "MEMBERSHIP":
                    next_mem_id += 1
                    mem_status = "ACTIVE" if end_d >= TODAY else "EXPIRED"
                    sql.append(f"""
INSERT INTO memberships (
    id, studio_id, customer_id, plan_id, order_id, start_date, end_date,
    status, pause_days_used, total_paused_days, auto_renew, version, created_at, updated_at
) VALUES (
    {next_mem_id}, {STUDIO_ID}, {cust['id']}, {plan['id']}, {ord_id},
    {sql_date(start_d)}, {sql_date(end_d)}, {sql_str(mem_status)},
    0, 0, {sql_bool(mem_status == 'ACTIVE')}, 0, {sql_ts(p_ts)}, {sql_ts(p_ts)}
);
""")
                    stats["memberships"] += 1
                else:
                    next_ptpkg_id += 1
                    total_sess = max(1, plan["sessions"] or 5)
                    pt_package_records.append({
                        "id": next_ptpkg_id,
                        "customer_id": cust["id"],
                        "plan_id": plan["id"],
                        "order_id": ord_id,
                        "total_sessions": total_sess,
                        "start_date": start_d,
                        "end_date": end_d,
                        "ts": p_ts,
                    })

            # -----------------------------------------------------------------
            # E) CRM LEADS & ACTIVITIES (2-3/month in 2024-2025, 14 in Dec 2026)
            # -----------------------------------------------------------------
            n_leads = 14 if (year == 2026 and month == 12) else 2
            lead_statuses = ["NEW", "CONTACTED", "INTERESTED", "TRIAL", "NEGOTIATING", "CONVERTED", "LOST"]
            for l_idx in range(n_leads):
                next_lead_id += 1
                l_id = next_lead_id
                l_day = min(max_day, 1 + (l_idx % max(1, max_day)))
                l_ts = datetime(year, month, l_day, 9 + (l_idx % 9), 15, 0)
                if l_ts > NOW_CUTOFF:
                    l_ts = NOW_CUTOFF - timedelta(hours=1)
                l_status = lead_statuses[(year + month + l_idx) % len(lead_statuses)]
                conv_cust_id = customers[l_idx % len(customers)]["id"] if l_status == "CONVERTED" else None
                lost_reason = "Chưa sắp xếp được lịch tập" if l_status == "LOST" else None
                assignee = staff_user_ids[l_idx % len(staff_user_ids)]
                l_phone = f"098{year % 100:02d}{month:02d}{l_id % 1000:03d}"

                sql.append(f"""
INSERT INTO leads (
    id, studio_id, full_name, phone, email, goal, source, status,
    assigned_to, notes, lost_reason, converted_customer_id, created_at, updated_at
) VALUES (
    {l_id}, {STUDIO_ID}, {sql_str(f'Khách tiềm năng {year}-{month:02d} #{l_idx + 1}')},
    {sql_str(l_phone)}, {sql_str(f'lead.{l_id}@fitos.demo')},
    {sql_str(LEAD_GOALS[l_idx % len(LEAD_GOALS)])},
    {sql_str(LEAD_SOURCES[l_idx % len(LEAD_SOURCES)])},
    {sql_str(l_status)}, {assignee},
    'Quan tâm gói tập & dinh dưỡng tại FITOS', {sql_str(lost_reason)},
    {sql_num(conv_cust_id)}, {sql_ts(l_ts)}, {sql_ts(l_ts)}
);
""")
                stats["leads"] += 1
                for act_idx, act_type in enumerate(("CALL", "CONSULTATION")):
                    act_ts = l_ts + timedelta(hours=2 + act_idx * 24)
                    if act_ts > NOW_CUTOFF:
                        act_ts = NOW_CUTOFF
                    sql.append(f"""
INSERT INTO lead_activities (studio_id, lead_id, user_id, activity_type, notes, activity_time, created_at)
VALUES ({STUDIO_ID}, {l_id}, {assignee}, {sql_str(act_type)}, 'Trao đổi nhu cầu tập luyện & gửi bảng giá', {sql_ts(act_ts)}, {sql_ts(act_ts)});
""")
                    stats["lead_activities"] += 1

            # -----------------------------------------------------------------
            # F) HISTORICAL CLASS SESSIONS, BOOKINGS & ATTENDANCE (4 per month)
            # -----------------------------------------------------------------
            for s_idx in range(4):
                s_day = min(max_day, 4 + s_idx * 6)
                if year == 2026 and month == 12:
                    s_day = min(12, 2 + s_idx * 3)
                s_date = date(year, month, s_day)
                cls = classes[(month + s_idx) % len(classes)]
                tr = trainers[(year + month + s_idx) % len(trainers)]
                st_hour = 7 + (s_idx % 3) * 5
                st_time = time(st_hour, 0)
                en_time = time(st_hour + 1, 0)
                cap = max(8, cls["capacity"])

                # Pick 3 distinct customers for this session
                chosen_b_custs = rng.sample(customers, k=min(3, len(customers)))
                booked_count = len(chosen_b_custs)
                next_cs_id += 1
                cs_id = next_cs_id
                s_ts = datetime.combine(s_date, st_time)

                sql.append(f"""
INSERT INTO class_sessions (
    id, studio_id, class_id, trainer_id, session_date, start_time, end_time,
    room, capacity, booked_count, status, created_at, updated_at
) VALUES (
    {cs_id}, {STUDIO_ID}, {cls['id']}, {tr['id']}, {sql_date(s_date)},
    {sql_time(st_time)}, {sql_time(en_time)}, {sql_str(ROOMS[s_idx % len(ROOMS)])},
    {cap}, {booked_count}, 'COMPLETED', {sql_ts(s_ts)}, {sql_ts(s_ts)}
);
""")
                stats["class_sessions"] += 1

                for b_i, bc in enumerate(chosen_b_custs):
                    next_bk_id += 1
                    bk_id = next_bk_id
                    bk_status = "NO_SHOW" if (b_i == 2 and (month + s_idx) % 3 == 0) else "COMPLETED"
                    booked_at = s_ts - timedelta(days=1)
                    sql.append(f"""
INSERT INTO bookings (id, studio_id, customer_id, session_id, status, booked_at)
VALUES ({bk_id}, {STUDIO_ID}, {bc['id']}, {cs_id}, {sql_str(bk_status)}, {sql_ts_naive(booked_at)});
""")
                    stats["bookings"] += 1
                    if bk_status == "COMPLETED":
                        sql.append(f"""
INSERT INTO attendance (studio_id, customer_id, booking_id, class_session_id, checkin_time, method, checked_in_by, notes)
VALUES ({STUDIO_ID}, {bc['id']}, {bk_id}, {cs_id}, {sql_ts_naive(s_ts - timedelta(minutes=5))}, 'QR', {mgr_user_id}, 'Check-in lớp học');
""")
                        stats["attendance"] += 1

    # =========================================================================
    # ACTIVE MEMBERSHIPS ENSURED FOR DEMO MEMBERS (incl. 1 expiring in 4 days for RenewalRiskWidget)
    # =========================================================================
    demo_members = [c for c in customers if c["email"].endswith("@example.com")][:6]
    for dm_idx, dm in enumerate(demo_members):
        plan = membership_plans[dm_idx % len(membership_plans)]
        start_d = TODAY - timedelta(days=26 if dm_idx == 0 else 10)
        end_d = TODAY + timedelta(days=4 if dm_idx == 0 else 25 + dm_idx * 5)
        next_mem_id += 1
        sql.append(f"""
INSERT INTO memberships (
    id, studio_id, customer_id, plan_id, order_id, start_date, end_date,
    status, pause_days_used, total_paused_days, auto_renew, version, created_at, updated_at
) VALUES (
    {next_mem_id}, {STUDIO_ID}, {dm['id']}, {plan['id']}, NULL,
    {sql_date(start_d)}, {sql_date(end_d)}, 'ACTIVE',
    0, 0, TRUE, 0, {sql_ts(datetime.combine(start_d, time(9, 0)))}, {sql_ts(NOW_CUTOFF)}
);
""")
        stats["memberships"] += 1

    # =========================================================================
    # PT PACKAGES + PT SESSIONS (strict remaining_sessions = total - completed)
    # =========================================================================
    for pkg in pt_package_records:
        is_past = pkg["end_date"] < TODAY
        completed_target = min(pkg["total_sessions"], 3 if is_past else min(2, pkg["total_sessions"] - 1))
        remaining = pkg["total_sessions"] - completed_target
        pkg_status = "COMPLETED" if remaining == 0 else ("EXPIRED" if is_past else "ACTIVE")

        sql.append(f"""
INSERT INTO pt_packages (
    id, studio_id, customer_id, plan_id, order_id, total_sessions, remaining_sessions,
    start_date, expires_at, expiry_date, version, status, created_at, updated_at
) VALUES (
    {pkg['id']}, {STUDIO_ID}, {pkg['customer_id']}, {pkg['plan_id']}, {pkg['order_id']},
    {pkg['total_sessions']}, {remaining}, {sql_date(pkg['start_date'])},
    {sql_date(pkg['end_date'])}, {sql_date(pkg['end_date'])}, 0, {sql_str(pkg_status)},
    {sql_ts_naive(pkg['ts'])}, {sql_ts_naive(pkg['ts'])}
);
""")
        stats["pt_packages"] += 1

        tr = trainers[pkg["id"] % len(trainers)]
        for k in range(completed_target):
            pt_d = min(TODAY - timedelta(days=1), pkg["start_date"] + timedelta(days=2 + k * 4))
            comp_ref = f"COMP-3Y-{pkg['id']}-{k + 1}"
            sql.append(f"""
INSERT INTO pt_sessions (
    studio_id, trainer_id, customer_id, pt_package_id, session_date,
    start_time, end_time, status, completion_ref, training_notes, customer_rating, created_at, updated_at
) VALUES (
    {STUDIO_ID}, {tr['id']}, {pkg['customer_id']}, {pkg['id']}, {sql_date(pt_d)},
    TIME '15:00:00', TIME '16:00:00', 'COMPLETED', {sql_str(comp_ref)},
    'Hoàn thành giáo án cá nhân hóa đúng kỹ thuật', 5,
    {sql_ts_naive(datetime.combine(pt_d, time(15, 0)))}, {sql_ts_naive(datetime.combine(pt_d, time(16, 0)))}
);
""")
            stats["pt_sessions"] += 1

    # =========================================================================
    # TODAY'S SESSIONS (2026-12-13) + NEXT 14 DAYS UPCOMING SESSIONS
    # =========================================================================
    for t_idx in range(4):
        cls = classes[t_idx % len(classes)]
        tr = trainers[t_idx % len(trainers)]
        st_h = 8 + t_idx * 3
        next_cs_id += 1
        cs_id = next_cs_id
        chosen_b = rng.sample(customers[:12], k=min(5, len(customers)))
        sql.append(f"""
INSERT INTO class_sessions (
    id, studio_id, class_id, trainer_id, session_date, start_time, end_time,
    room, capacity, booked_count, status, created_at, updated_at
) VALUES (
    {cs_id}, {STUDIO_ID}, {cls['id']}, {tr['id']}, {sql_date(TODAY)},
    {sql_time(time(st_h, 0))}, {sql_time(time(st_h + 1, 0))}, {sql_str(ROOMS[t_idx % len(ROOMS)])},
    {max(10, cls['capacity'])}, {len(chosen_b)}, 'SCHEDULED', {sql_ts(NOW_CUTOFF)}, {sql_ts(NOW_CUTOFF)}
);
""")
        stats["class_sessions"] += 1
        for bc in chosen_b:
            next_bk_id += 1
            sql.append(f"""
INSERT INTO bookings (id, studio_id, customer_id, session_id, status, booked_at)
VALUES ({next_bk_id}, {STUDIO_ID}, {bc['id']}, {cs_id}, 'CONFIRMED', {sql_ts_naive(NOW_CUTOFF - timedelta(hours=3))});
""")
            stats["bookings"] += 1

    for d_off in range(1, 15):
        f_date = TODAY + timedelta(days=d_off)
        cls = classes[d_off % len(classes)]
        tr = trainers[d_off % len(trainers)]
        next_cs_id += 1
        cs_id = next_cs_id
        chosen_b = rng.sample(customers[:10], k=min(3, len(customers)))
        sql.append(f"""
INSERT INTO class_sessions (
    id, studio_id, class_id, trainer_id, session_date, start_time, end_time,
    room, capacity, booked_count, status, created_at, updated_at
) VALUES (
    {cs_id}, {STUDIO_ID}, {cls['id']}, {tr['id']}, {sql_date(f_date)},
    TIME '17:30:00', TIME '18:30:00', {sql_str(ROOMS[d_off % len(ROOMS)])},
    {max(12, cls['capacity'])}, {len(chosen_b)}, 'SCHEDULED', {sql_ts(NOW_CUTOFF)}, {sql_ts(NOW_CUTOFF)}
);
""")
        stats["class_sessions"] += 1
        for bc in chosen_b:
            next_bk_id += 1
            sql.append(f"""
INSERT INTO bookings (id, studio_id, customer_id, session_id, status, booked_at)
VALUES ({next_bk_id}, {STUDIO_ID}, {bc['id']}, {cs_id}, 'CONFIRMED', {sql_ts_naive(NOW_CUTOFF)});
""")
            stats["bookings"] += 1

    # =========================================================================
    # TRAINER ASSIGNMENTS, WORKOUT PLANS/SESSIONS/LOGS, BODY METRICS & AI DATA
    # =========================================================================
    for idx, c in enumerate(customers[:8]):
        tr = trainers[idx % len(trainers)]
        sql.append(f"""
INSERT INTO trainer_assignments (studio_id, trainer_id, customer_id, status, assigned_date, notes, created_at)
VALUES ({STUDIO_ID}, {tr['id']}, {c['id']}, 'ACTIVE', DATE '2025-01-10', 'Phụ trách theo dõi tiến độ tập luyện', TIMESTAMP '2025-01-10 09:00:00');
""")

        next_wp_id += 1
        wp_id = next_wp_id
        sql.append(f"""
INSERT INTO workout_plans (
    id, studio_id, customer_id, trainer_id, name, goal, description,
    start_date, end_date, status, created_at, updated_at
) VALUES (
    {wp_id}, {STUDIO_ID}, {c['id']}, {tr['id']},
    {sql_str(f'Lộ trình Tăng cơ & Sức mạnh #{idx + 1}')}, 'MUSCLE_GAIN',
    'Giáo án 3 buổi/tuần kết hợp Compound & Core',
    DATE '2026-09-01', DATE '2026-12-31', 'ACTIVE',
    TIMESTAMP '2026-09-01 08:00:00', TIMESTAMP '2026-09-01 08:00:00'
);
""")
        stats["workout_plans"] += 1

        chosen_ex = exercises[: min(3, len(exercises))]
        for ex_i, ex in enumerate(chosen_ex):
            sql.append(f"""
INSERT INTO workout_plan_exercises (
    studio_id, workout_plan_id, exercise_id, day_of_week, sort_order,
    sets, reps, target_reps_max, weight_suggest, rest_secs, notes
) VALUES (
    {STUDIO_ID}, {wp_id}, {ex['id']}, {1 + ex_i * 2}, {ex_i},
    3, 10, 12, {sql_num(money(35 + ex_i * 15))}, 90, 'Giữ chuẩn form'
);
""")

        # 6 workout sessions per active member over last 6 months
        for m_off in range(6):
            ws_date = TODAY - timedelta(days=5 + m_off * 24)
            next_ws_id += 1
            ws_id = next_ws_id
            st_dt = datetime.combine(ws_date, time(17, 30))
            en_dt = st_dt + timedelta(minutes=55)
            sql.append(f"""
INSERT INTO workout_sessions (
    id, studio_id, customer_id, workout_plan_id, session_date,
    started_at, completed_at, duration_minutes, rating, notes,
    status, total_duration_secs, calories_burned, created_at
) VALUES (
    {ws_id}, {STUDIO_ID}, {c['id']}, {wp_id}, {sql_date(ws_date)},
    {sql_ts_naive(st_dt)}, {sql_ts_naive(en_dt)}, 55, 5, 'Hoàn thành tốt buổi tập',
    'COMPLETED', 3300, {380 + idx * 15}, {sql_ts_naive(st_dt)}
);
""")
            stats["workout_sessions"] += 1
            for ex_i, ex in enumerate(chosen_ex):
                for s_no in (1, 2):
                    wt = money(35 + ex_i * 15 + (6 - m_off) * 2.5)
                    sql.append(f"""
INSERT INTO workout_logs (
    studio_id, workout_session_id, exercise_id, set_number,
    weight_kg, reps_actual, rpe, notes, logged_at
) VALUES (
    {STUDIO_ID}, {ws_id}, {ex['id']}, {s_no},
    {sql_num(wt)}, 10, 8, 'Tốt', {sql_ts_naive(st_dt + timedelta(minutes=10 + ex_i * 12 + s_no * 3))}
);
""")
                    stats["workout_logs"] += 1

        # 9 body metrics checkpoints across 2024-2026 (every ~4 months)
        base_w = Decimal("74.0") - Decimal(idx) * Decimal("1.5")
        base_bf = Decimal("22.0") - Decimal(idx % 3)
        for cp in range(9):
            bm_date = date(2024, 3, 15) + timedelta(days=cp * 120)
            if bm_date > TODAY:
                bm_date = TODAY
            w = money(base_w - Decimal(cp) * Decimal("0.6"))
            bf = money(max(Decimal("11.0"), base_bf - Decimal(cp) * Decimal("0.5")))
            mm = money(Decimal("32.0") + Decimal(cp) * Decimal("0.4"))
            sql.append(f"""
INSERT INTO body_metrics (
    studio_id, customer_id, recorded_date, weight_kg, height_cm,
    body_fat_percent, muscle_mass_kg, notes, created_at
) VALUES (
    {STUDIO_ID}, {c['id']}, {sql_date(bm_date)}, {sql_num(w)}, 170.00,
    {sql_num(bf)}, {sql_num(mm)}, 'Đo InBody định kỳ', {sql_ts(datetime.combine(bm_date, time(10, 0)))}
) ON CONFLICT (customer_id, recorded_date) DO NOTHING;
""")
            stats["body_metrics"] += 1

        # Sample AI conversation + messages + recommendation
        next_conv_id += 1
        conv_id = next_conv_id
        sql.append(f"""
INSERT INTO ai_conversations (
    id, studio_id, customer_id, title, service, started_at, metadata, created_at, updated_at
) VALUES (
    {conv_id}, {STUDIO_ID}, {c['id']}, 'Tư vấn lịch tập & dinh dưỡng tháng 12',
    'ai-workout', TIMESTAMP '2026-12-05 18:00:00', '{{"source":"seed_3years"}}'::jsonb,
    TIMESTAMP '2026-12-05 18:00:00', TIMESTAMP '2026-12-05 18:05:00'
);
INSERT INTO ai_messages (studio_id, conversation_id, role, content, token_count, tokens_used, model_used, created_at)
VALUES
    ({STUDIO_ID}, {conv_id}, 'user', 'Tôi muốn tăng mức tạ Squat an toàn tuần này?', 24, 24, 'deterministic', TIMESTAMP '2026-12-05 18:00:00'),
    ({STUDIO_ID}, {conv_id}, 'assistant', 'Bạn nên tăng 2.5kg mỗi tuần, giữ 3 hiệp x 10 lần và nghỉ 90 giây giữa hiệp.', 42, 42, 'deterministic', TIMESTAMP '2026-12-05 18:00:05');
INSERT INTO ai_recommendations (
    studio_id, customer_id, conversation_id, type, title, explanation,
    suggested_changes, status, created_at
) VALUES (
    {STUDIO_ID}, {c['id']}, {conv_id}, 'PROGRESSION',
    'Tăng tải tạ tuần tới (+2.5kg)',
    'Chỉ số RPE duy trì ở mức 8/10 trong 3 buổi liên tiếp, sẵn sàng tăng mức tạ nhẹ.',
    '[{{"exercise":"Squat","delta_kg":2.5}}]'::jsonb, 'PENDING', TIMESTAMPTZ '2026-12-05 18:05:00+07'
);
""")
        stats["ai_conversations"] += 1

    # =========================================================================
    # FINAL RECONCILIATION: STOCK, PROMOTION USED_COUNT, MANUAL VIP, SEQUENCES
    # =========================================================================
    for pid, final_qty in stock.items():
        sql.append(f"UPDATE products SET stock_quantity = {final_qty}, updated_at = now() WHERE id = {pid} AND studio_id = {STUDIO_ID};")

    sql.append(f"UPDATE customers SET is_vip_manual = TRUE WHERE id = {manual_vip_cust['id']} AND studio_id = {STUDIO_ID};")

    sql.append(f"""
UPDATE promotions p
SET used_count = (
    SELECT COUNT(*)
    FROM orders o
    WHERE o.studio_id = p.studio_id
      AND o.status = 'PAID'
      AND o.order_type <> 'RETAIL_RETURN'
      AND (o.promotion_id = p.id OR UPPER(COALESCE(o.discount_code, '')) = UPPER(p.code))
)
WHERE p.studio_id = {STUDIO_ID};
""")

    # Resync sequences so subsequent UI/API inserts never collide with seeded IDs
    for tbl in (
        "purchase_receipts", "orders", "payments", "memberships", "pt_packages",
        "leads", "class_sessions", "bookings", "workout_plans", "workout_sessions", "ai_conversations",
    ):
        sql.append(f"SELECT setval(pg_get_serial_sequence('{tbl}', 'id'), COALESCE((SELECT MAX(id) FROM {tbl}), 1), true);")

    sql.append("COMMIT;")
    return "\n".join(sql), stats


def main() -> int:
    parser = argparse.ArgumentParser(description="Seed comprehensive 3-year FITOS dataset (2024-2026).")
    parser.add_argument("--container", default="fitos-postgres", help="PostgreSQL Docker container name")
    parser.add_argument("--user", default="fitos_user", help="PostgreSQL user")
    parser.add_argument("--db", default="fitos_khoa", help="PostgreSQL database name")
    parser.add_argument("--reset", action="store_true", help="Reset transactional data before seeding (keeps login users & master data)")
    args = parser.parse_args()

    print(f"[1/4] Ensuring enriched master data (customers + 3-kind promotions) in {args.db}...")
    ensure_master_enrichment(args.container, args.user, args.db)

    print("[2/4] Loading master data IDs from PostgreSQL...")
    master = load_master_data(args.container, args.user, args.db)
    print(
        f"      Loaded: {len(master['customers'])} customers, {len(master['products'])} products, "
        f"{len(master['suppliers'])} suppliers, {len(master['employees'])} employees, "
        f"{len(master['plans'])} plans, {len(master['promotions'])} promotions."
    )

    print("[3/4] Generating deterministic 3-year chronological transaction SQL (2024-01 -> 2026-12)...")
    sql_script, stats = build_seed_sql(master, do_reset=args.reset)

    print(f"[4/4] Applying atomic SQL transaction ({len(sql_script):,} bytes)...")
    run_psql(args.container, args.user, args.db, sql_script)

    print("Seed 3-year dataset completed successfully:")
    for k, v in stats.items():
        print(f"  - {k}: {v}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
