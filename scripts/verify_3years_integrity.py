#!/usr/bin/env python3
"""
Automated SQL + REST API integrity verifier for the FITOS 3-year sample dataset (2024-2026).
Pure Python 3 stdlib (subprocess -> docker exec psql, urllib -> Spring Boot REST API).

Usage:
    python scripts/verify_3years_integrity.py --db fitos_khoa --api http://127.0.0.1:8080/api
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from decimal import Decimal
from typing import Any, List, Tuple


DEFAULT_CONTAINER = "fitos-postgres"
DEFAULT_DB = "fitos_khoa"
DEFAULT_USER = "fitos_user"
DEFAULT_API = "http://127.0.0.1:8080/api"
DEFAULT_EMAIL = "manager.demo@example.com"
DEFAULT_PASSWORD = "Demo!2y8v0n7vw2gRrNE9"


def dec(v: Any) -> Decimal:
    if v is None or v == "":
        return Decimal("0")
    return Decimal(str(v)).quantize(Decimal("0.01"))


def psql_query(container: str, db: str, user: str, sql: str) -> List[List[str]]:
    cmd = [
        "docker", "exec", container,
        "psql", "-U", user, "-d", db,
        "-t", "-A", "-F", "\t", "-v", "ON_ERROR_STOP=1",
        "-c", sql,
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8")
    if res.returncode != 0:
        raise RuntimeError(f"psql error:\n{res.stderr}\nSQL: {sql}")
    rows: List[List[str]] = []
    for line in res.stdout.splitlines():
        if line.strip() == "":
            continue
        rows.append(line.split("\t"))
    return rows


def psql_scalar(container: str, db: str, user: str, sql: str) -> str:
    rows = psql_query(container, db, user, sql)
    if not rows or not rows[0]:
        return ""
    return rows[0][0]


def make_opener(base_url: str) -> urllib.request.OpenerDirector:
    parsed = urllib.parse.urlparse(base_url)
    if parsed.hostname in ("127.0.0.1", "localhost", "::1"):
        return urllib.request.build_opener(urllib.request.ProxyHandler({}))
    return urllib.request.build_opener()


def api_json(opener: urllib.request.OpenerDirector, method: str, url: str,
             token: str | None = None, body: dict | None = None) -> Any:
    headers = {"Accept": "application/json"}
    data = None
    if body is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(body).encode("utf-8")
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with opener.open(req, timeout=20) as resp:
            raw = resp.read().decode("utf-8")
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {e.code} {method} {url}: {err_body}") from e


def run_sql_checks(container: str, db: str, user: str) -> Tuple[List[Tuple[str, bool, str]], dict]:
    checks: List[Tuple[str, bool, str]] = []

    def check_zero(name: str, sql: str) -> None:
        val = int(psql_scalar(container, db, user, sql) or "0")
        checks.append((name, val == 0, f"violations={val}"))

    # 1. orders.subtotal_amount == SUM(order_items.total_price)
    check_zero(
        "SQL-01 orders.subtotal == SUM(order_items.total_price)",
        """
        SELECT COUNT(*) FROM (
            SELECT o.id, o.subtotal_amount, COALESCE(SUM(oi.total_price), 0) AS s
            FROM orders o
            LEFT JOIN order_items oi ON oi.order_id = o.id
            GROUP BY o.id, o.subtotal_amount
            HAVING o.subtotal_amount <> COALESCE(SUM(oi.total_price), 0)
        ) t;
        """,
    )

    # 2. orders.total_amount == subtotal_amount - discount_amount
    check_zero(
        "SQL-02 orders.total == subtotal - discount",
        """
        SELECT COUNT(*) FROM orders
        WHERE total_amount <> (subtotal_amount - discount_amount)
           OR total_amount < 0;
        """,
    )

    # 3. order_items.vat_amount == ROUND(total_price * vat_rate / (100 + vat_rate), 2)
    check_zero(
        "SQL-03 order_items.vat_amount formula (VAT-inclusive)",
        """
        SELECT COUNT(*) FROM order_items
        WHERE vat_amount <> ROUND(total_price * vat_rate / (100.0 + vat_rate), 2);
        """,
    )

    # 4. orders.tax_amount == SUM(order_items.vat_amount)
    check_zero(
        "SQL-04 orders.tax_amount == SUM(order_items.vat_amount)",
        """
        SELECT COUNT(*) FROM (
            SELECT o.id, o.tax_amount, COALESCE(SUM(oi.vat_amount), 0) AS s
            FROM orders o
            LEFT JOIN order_items oi ON oi.order_id = o.id
            GROUP BY o.id, o.tax_amount
            HAVING o.tax_amount <> COALESCE(SUM(oi.vat_amount), 0)
        ) t;
        """,
    )

    # 5. PAID orders have matching SUCCESS payment with exact amount
    check_zero(
        "SQL-05 PAID orders <-> SUCCESS payments 1:1 amount match",
        """
        SELECT COUNT(*) FROM orders o
        LEFT JOIN (
            SELECT order_id, COUNT(*) AS cnt, COALESCE(SUM(amount), 0) AS paid_sum
            FROM payments
            WHERE status = 'SUCCESS'
            GROUP BY order_id
        ) p ON p.order_id = o.id
        WHERE o.status = 'PAID'
          AND (COALESCE(p.cnt, 0) <> 1 OR COALESCE(p.paid_sum, 0) <> o.total_amount);
        """,
    )

    # 6. purchase_receipts.total_amount == SUM(purchase_receipt_items.line_total)
    check_zero(
        "SQL-06 purchase_receipts.total == SUM(items.line_total)",
        """
        SELECT COUNT(*) FROM (
            SELECT pr.id, pr.total_amount, COALESCE(SUM(pri.line_total), 0) AS s
            FROM purchase_receipts pr
            LEFT JOIN purchase_receipt_items pri ON pri.receipt_id = pr.id
            GROUP BY pr.id, pr.total_amount
            HAVING pr.total_amount <> COALESCE(SUM(pri.line_total), 0)
        ) t;
        """,
    )

    # 7. inventory_transactions ledger integrity (stock_after >= 0, stock_before + delta == stock_after)
    check_zero(
        "SQL-07 inventory_transactions ledger arithmetic & non-negative",
        """
        SELECT COUNT(*) FROM inventory_transactions
        WHERE stock_after < 0
           OR (stock_before + quantity_delta) <> stock_after;
        """,
    )

    # 8. products.stock_quantity == latest inventory_transactions.stock_after
    check_zero(
        "SQL-08 products.stock_quantity == latest ledger stock_after",
        """
        WITH latest AS (
            SELECT DISTINCT ON (product_id) product_id, stock_after
            FROM inventory_transactions
            ORDER BY product_id, created_at DESC, id DESC
        )
        SELECT COUNT(*) FROM products p
        JOIN latest l ON l.product_id = p.id
        WHERE p.stock_quantity <> l.stock_after;
        """,
    )

    # 9. promotions.used_count == COUNT(PAID non-return orders referencing promotion)
    check_zero(
        "SQL-09 promotions.used_count == COUNT(PAID orders)",
        """
        SELECT COUNT(*) FROM promotions pr
        LEFT JOIN (
            SELECT promotion_id, COUNT(*) AS cnt
            FROM orders
            WHERE status = 'PAID'
              AND order_type <> 'RETAIL_RETURN'
              AND promotion_id IS NOT NULL
            GROUP BY promotion_id
        ) o ON o.promotion_id = pr.id
        WHERE pr.used_count <> COALESCE(o.cnt, 0);
        """,
    )

    # 10. class_sessions.booked_count == COUNT(bookings WHERE status <> 'CANCELLED')
    check_zero(
        "SQL-10 class_sessions.booked_count == active bookings",
        """
        SELECT COUNT(*) FROM class_sessions cs
        LEFT JOIN (
            SELECT session_id, COUNT(*) AS cnt
            FROM bookings
            WHERE status <> 'CANCELLED'
            GROUP BY session_id
        ) b ON b.session_id = cs.id
        WHERE cs.booked_count <> COALESCE(b.cnt, 0);
        """,
    )

    # 11. pt_packages.remaining_sessions == total_sessions - COUNT(COMPLETED pt_sessions)
    check_zero(
        "SQL-11 pt_packages.remaining_sessions == total - completed",
        """
        SELECT COUNT(*) FROM pt_packages pkg
        LEFT JOIN (
            SELECT pt_package_id, COUNT(*) AS cnt
            FROM pt_sessions
            WHERE status = 'COMPLETED'
            GROUP BY pt_package_id
        ) ps ON ps.pt_package_id = pkg.id
        WHERE pkg.remaining_sessions <> (pkg.total_sessions - COALESCE(ps.cnt, 0));
        """,
    )

    # 12. 3-year coverage, positive quarterly/yearly profit, VIP tiers, top 10 products across 4 quarters
    years_rows = psql_query(
        container, db, user,
        """
        SELECT EXTRACT(YEAR FROM COALESCE(paid_at, created_at) AT TIME ZONE 'Asia/Ho_Chi_Minh')::int AS yr,
               COUNT(DISTINCT EXTRACT(MONTH FROM COALESCE(paid_at, created_at) AT TIME ZONE 'Asia/Ho_Chi_Minh')::int) AS months,
               COUNT(*) AS order_cnt,
               COALESCE(SUM(total_amount), 0) AS rev
        FROM orders
        WHERE status = 'PAID' AND order_type <> 'RETAIL_RETURN'
        GROUP BY 1 ORDER BY 1;
        """,
    )
    purchase_rows = psql_query(
        container, db, user,
        """
        SELECT EXTRACT(YEAR FROM COALESCE(confirmed_at, created_at) AT TIME ZONE 'Asia/Ho_Chi_Minh')::int AS yr,
               COALESCE(SUM(total_amount), 0) AS exp
        FROM purchase_receipts
        WHERE status = 'CONFIRMED'
        GROUP BY 1 ORDER BY 1;
        """,
    )
    exp_by_year = {int(r[0]): dec(r[1]) for r in purchase_rows}
    year_summary = {}
    years_ok = len(years_rows) == 3 and [int(r[0]) for r in years_rows] == [2024, 2025, 2026]
    all_12_months = all(int(r[1]) == 12 for r in years_rows)
    all_yearly_profit_pos = True
    for r in years_rows:
        yr = int(r[0])
        rev = dec(r[3])
        exp = exp_by_year.get(yr, Decimal("0.00"))
        profit = rev - exp
        if profit <= 0:
            all_yearly_profit_pos = False
        year_summary[yr] = {
            "months": int(r[1]),
            "orders": int(r[2]),
            "income": str(rev),
            "expense": str(exp),
            "profit": str(profit),
        }

    # Check quarterly profit > 0 across all 12 quarters (2024 Q1 .. 2026 Q4)
    q_neg = int(psql_scalar(
        container, db, user,
        """
        WITH inc AS (
            SELECT EXTRACT(YEAR FROM COALESCE(paid_at, created_at) AT TIME ZONE 'Asia/Ho_Chi_Minh')::int AS yr,
                   EXTRACT(QUARTER FROM COALESCE(paid_at, created_at) AT TIME ZONE 'Asia/Ho_Chi_Minh')::int AS q,
                   SUM(total_amount) AS income
            FROM orders WHERE status = 'PAID' AND order_type <> 'RETAIL_RETURN'
            GROUP BY 1, 2
        ),
        exp AS (
            SELECT EXTRACT(YEAR FROM COALESCE(confirmed_at, created_at) AT TIME ZONE 'Asia/Ho_Chi_Minh')::int AS yr,
                   EXTRACT(QUARTER FROM COALESCE(confirmed_at, created_at) AT TIME ZONE 'Asia/Ho_Chi_Minh')::int AS q,
                   SUM(total_amount) AS expense
            FROM purchase_receipts WHERE status = 'CONFIRMED'
            GROUP BY 1, 2
        )
        SELECT COUNT(*) FROM inc
        FULL OUTER JOIN exp ON inc.yr = exp.yr AND inc.q = exp.q
        WHERE COALESCE(inc.income, 0) - COALESCE(exp.expense, 0) <= 0;
        """,
    ) or "0")

    # Products with sales in all 4 quarters of 2026
    prod_4q_2026 = int(psql_scalar(
        container, db, user,
        """
        SELECT COUNT(*) FROM (
            SELECT oi.product_id,
                   COUNT(DISTINCT EXTRACT(QUARTER FROM COALESCE(o.paid_at, o.created_at) AT TIME ZONE 'Asia/Ho_Chi_Minh')::int) AS qcnt
            FROM order_items oi
            JOIN orders o ON o.id = oi.order_id
            WHERE o.status = 'PAID' AND o.order_type = 'RETAIL'
              AND oi.product_id IS NOT NULL
              AND EXTRACT(YEAR FROM COALESCE(o.paid_at, o.created_at) AT TIME ZONE 'Asia/Ho_Chi_Minh')::int = 2026
            GROUP BY oi.product_id
            HAVING COUNT(DISTINCT EXTRACT(QUARTER FROM COALESCE(o.paid_at, o.created_at) AT TIME ZONE 'Asia/Ho_Chi_Minh')::int) = 4
        ) t;
        """,
    ) or "0")

    # VIP tiers coverage
    vip_tiers = psql_query(
        container, db, user,
        """
        WITH spent AS (
            SELECT c.id, c.is_vip_manual,
                   COALESCE(SUM(CASE WHEN o.status='PAID' AND o.order_type<>'RETAIL_RETURN' THEN o.total_amount ELSE 0 END), 0)
                   - COALESCE(SUM(CASE WHEN o.status='REFUNDED' AND o.order_type='RETAIL_RETURN' THEN o.total_amount ELSE 0 END), 0) AS net_spent
            FROM customers c
            LEFT JOIN orders o ON o.customer_id = c.id
            GROUP BY c.id, c.is_vip_manual
        )
        SELECT CASE
                 WHEN net_spent >= 15000000 THEN 'VVIP'
                 WHEN net_spent >= 5000000 OR is_vip_manual THEN 'VIP'
                 WHEN net_spent >= 2000000 THEN 'SILVER'
                 ELSE 'STANDARD'
               END AS tier,
               COUNT(*)
        FROM spent
        GROUP BY 1 ORDER BY 1;
        """,
    )
    tier_map = {r[0]: int(r[1]) for r in vip_tiers}
    tiers_ok = all(tier_map.get(t, 0) >= 1 for t in ("VVIP", "VIP", "SILVER", "STANDARD"))

    cov_ok = years_ok and all_12_months and all_yearly_profit_pos and q_neg == 0 and prod_4q_2026 >= 10 and tiers_ok
    checks.append((
        "SQL-12 3-year coverage, positive Q/Y profit, >=10 products 4Q/2026, 4 VIP tiers",
        cov_ok,
        f"years={[int(r[0]) for r in years_rows]}, neg_quarters={q_neg}, prod_4q_2026={prod_4q_2026}, tiers={tier_map}",
    ))

    # Row counts snapshot
    count_tables = [
        "users", "customers", "leads", "suppliers", "products", "promotions",
        "orders", "order_items", "payments", "purchase_receipts", "purchase_receipt_items",
        "inventory_transactions", "service_plans", "memberships",
        "class_sessions", "bookings", "attendance",
        "pt_packages", "pt_sessions", "body_metrics",
        "workout_plans", "workout_sessions", "workout_logs",
        "ai_conversations", "ai_messages", "lead_activities",
    ]
    counts_sql = " UNION ALL ".join(
        f"SELECT '{t}' AS tbl, COUNT(*)::bigint AS cnt FROM {t}" for t in count_tables
    )
    row_counts = {r[0]: int(r[1]) for r in psql_query(container, db, user, counts_sql)}

    return checks, {"years": year_summary, "vip_tiers": tier_map, "row_counts": row_counts}


def run_api_checks(base_url: str, email: str, password: str) -> Tuple[List[Tuple[str, bool, str]], dict]:
    checks: List[Tuple[str, bool, str]] = []
    opener = make_opener(base_url)

    login = api_json(opener, "POST", f"{base_url}/auth/login", body={"email": email, "password": password})
    token = login.get("accessToken") or login.get("token")
    if not token:
        raise RuntimeError(f"Login failed: {login}")

    # API-01 available-years
    ay = api_json(opener, "GET", f"{base_url}/analytics/available-years", token=token)
    years = sorted(ay.get("years", []))
    checks.append((
        "API-01 /analytics/available-years == [2024, 2025, 2026]",
        years == [2024, 2025, 2026],
        f"years={years}",
    ))

    # API-02 overview 2026 (fromYear=2024&toYear=2026)
    ov = api_json(
        opener, "GET",
        f"{base_url}/analytics/overview?year=2026&fromYear=2024&toYear=2026&from=2026-01-01&to=2026-12-31",
        token=token,
    )
    m_inc = sum((dec(p["income"]) for p in ov["months"]), Decimal("0.00"))
    m_exp = sum((dec(p["expense"]) for p in ov["months"]), Decimal("0.00"))
    m_bal = sum((dec(p["balance"]) for p in ov["months"]), Decimal("0.00"))

    q_inc = sum((dec(p["income"]) for p in ov["quarters"]), Decimal("0.00"))
    q_exp = sum((dec(p["expense"]) for p in ov["quarters"]), Decimal("0.00"))
    q_bal = sum((dec(p["balance"]) for p in ov["quarters"]), Decimal("0.00"))

    y2026 = next((p for p in ov["years"] if str(p["label"]) == "2026"), None)
    y26_inc = dec(y2026["income"]) if y2026 else Decimal("-1")
    y26_exp = dec(y2026["expense"]) if y2026 else Decimal("-1")
    y26_bal = dec(y2026["balance"]) if y2026 else Decimal("-1")

    ok_mqy = (
        m_inc == q_inc == y26_inc
        and m_exp == q_exp == y26_exp
        and m_bal == q_bal == y26_bal
        and (y26_inc - y26_exp) == y26_bal
    )
    checks.append((
        "API-02 overview SUM(months)==SUM(quarters)==years[2026]",
        ok_mqy,
        f"2026 inc={y26_inc}, exp={y26_exp}, bal={y26_bal}",
    ))

    # API-03 range balance & employee/customer matrix grandTotal == SUM(years.income)
    r_inc = dec(ov["rangeIncome"])
    r_exp = dec(ov["rangeExpense"])
    r_bal = dec(ov["rangeBalance"])
    y_total_inc = sum((dec(p["income"]) for p in ov["years"]), Decimal("0.00"))
    emp_gt = dec(ov["employees"]["grandTotal"])
    cust_gt = dec(ov["customers"]["grandTotal"])
    ok_range = (r_inc - r_exp == r_bal) and (emp_gt == y_total_inc) and (cust_gt == y_total_inc)
    checks.append((
        "API-03 rangeBalance & emp/cust grandTotal == 3-year income",
        ok_range,
        f"3yr_inc={y_total_inc}, emp={emp_gt}, cust={cust_gt}, rangeBal={r_bal}",
    ))

    # API-04 top10Products has 10 rows and 4 quarters non-zero
    top10 = ov.get("top10Products", {})
    top_rows = top10.get("rows", [])
    top10_ok = len(top_rows) >= 10 and all(len(r.get("values", [])) == 4 for r in top_rows)
    checks.append((
        "API-04 top10Products has 10 products x 4 quarters",
        top10_ok,
        f"rows={len(top_rows)}, grandTotal={top10.get('grandTotal')}",
    ))

    # API-05 invoice-range 2026 matches overview 2026
    inv = api_json(
        opener, "GET",
        f"{base_url}/analytics/invoice-range?from=2026-01-01&to=2026-12-31",
        token=token,
    )
    inv_sales = dec(inv["salesTotal"])
    inv_purch = dec(inv["purchaseTotal"])
    inv_ok = (inv_sales == y26_inc) and (inv_purch == y26_exp)
    checks.append((
        "API-05 /analytics/invoice-range(2026) == overview(2026)",
        inv_ok,
        f"sales={inv_sales}, purch={inv_purch}, pos={inv['posSales']}, pkg={inv['packageSales']}",
    ))

    # API-06 extended-summary (3 years)
    ext = api_json(
        opener, "GET",
        f"{base_url}/analytics/extended-summary?from=2024-01-01&to=2026-12-31",
        token=token,
    )
    gross = dec(ext["grossBeforeDiscount"])
    disc = dec(ext["totalDiscountGiven"])
    net = dec(ext["netSalesAfterDiscount"])
    ext_ok = (
        (gross - disc == net)
        and len(ext.get("suppliers", [])) >= 4
        and len(ext.get("promotions", [])) >= 5
        and len(ext.get("vipCustomers", [])) >= 5
    )
    checks.append((
        "API-06 /analytics/extended-summary gross - disc == net & entities",
        ext_ok,
        f"gross={gross}, disc={disc}, net={net}, suppliers={len(ext.get('suppliers', []))}, promos={len(ext.get('promotions', []))}, vips={len(ext.get('vipCustomers', []))}",
    ))

    # API-07 dashboard/stats
    ds = api_json(opener, "GET", f"{base_url}/dashboard/stats", token=token)
    ds_ok = (
        dec(ds["revenueThisMonth"]) > 0
        and int(ds["activeMembers"]) > 0
        and int(ds["classesToday"]) > 0
        and int(ds["newLeadsThisMonth"]) > 0
    )
    checks.append((
        "API-07 /dashboard/stats all key KPIs > 0",
        ds_ok,
        f"revMonth={ds['revenueThisMonth']}, activeMembers={ds['activeMembers']}, classesToday={ds['classesToday']}, newLeads={ds['newLeadsThisMonth']}",
    ))

    api_summary = {
        "years": ov["years"],
        "invoice_2026": inv,
        "dashboard_stats": ds,
    }
    return checks, api_summary


def main() -> int:
    parser = argparse.ArgumentParser(description="Verify FITOS 3-year dataset SQL & API integrity.")
    parser.add_argument("--container", default=DEFAULT_CONTAINER)
    parser.add_argument("--db", default=DEFAULT_DB)
    parser.add_argument("--user", default=DEFAULT_USER)
    parser.add_argument("--api", default=DEFAULT_API)
    parser.add_argument("--email", default=DEFAULT_EMAIL)
    parser.add_argument("--password", default=DEFAULT_PASSWORD)
    parser.add_argument("--skip-api", action="store_true")
    parser.add_argument("--json-out", default="")
    args = parser.parse_args()

    sql_checks, sql_meta = run_sql_checks(args.container, args.db, args.user)
    api_checks: List[Tuple[str, bool, str]] = []
    api_meta: dict = {}
    if not args.skip_api:
        api_checks, api_meta = run_api_checks(args.api.rstrip("/"), args.email, args.password)

    all_checks = sql_checks + api_checks
    failed = [c for c in all_checks if not c[1]]

    print("=" * 88)
    print(f"FITOS 3-YEAR DATASET INTEGRITY REPORT (DB={args.db})")
    print("=" * 88)
    for name, ok, detail in all_checks:
        status = "PASS" if ok else "FAIL"
        print(f"[{status}] {name}")
        print(f"       {detail}")

    print("-" * 88)
    print("YEARLY SUMMARY (SQL):")
    for yr, info in sorted(sql_meta["years"].items()):
        print(
            f"  {yr}: months={info['months']}, orders={info['orders']}, "
            f"income={info['income']}, expense={info['expense']}, profit={info['profit']}"
        )
    print("VIP TIERS:", sql_meta["vip_tiers"])
    print("ROW COUNTS:", json.dumps(sql_meta["row_counts"], ensure_ascii=False))
    print("=" * 88)
    print(f"TOTAL: {len(all_checks) - len(failed)}/{len(all_checks)} PASSED, {len(failed)} FAILED")

    if args.json_out:
        import os
        parent = os.path.dirname(os.path.abspath(args.json_out))
        if parent:
            os.makedirs(parent, exist_ok=True)
        with open(args.json_out, "w", encoding="utf-8") as f:
            json.dump({"sql": sql_meta, "api": api_meta, "failed": len(failed)}, f, indent=2, ensure_ascii=False)

    return 0 if not failed else 1


if __name__ == "__main__":
    sys.exit(main())
