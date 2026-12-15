'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import RoleGuard from '@/components/RoleGuard';
import api from '@/lib/api';
import { formatCurrency } from '@/lib/contracts';

type Tab = 'day' | 'period' | 'people' | 'products' | 'extended';
type PeriodMode = 'quarters' | 'months' | 'years';
type PeoplePeriodMode = 'years' | 'quarters' | 'months';
type Period = { label: string; income: number; expense: number; balance: number };
type MatrixRow = { id: number | null; name: string; values: number[]; total: number };
type Matrix = { columns: string[]; rows: MatrixRow[]; totals: number[]; grandTotal: number };
type Overview = {
  from: string;
  to: string;
  year: number;
  rangeIncome: number;
  rangeExpense: number;
  rangeBalance: number;
  months: Period[];
  quarters: Period[];
  years: Period[];
  employees: Matrix;
  customers: Matrix;
  products: Matrix;
  employeesByMonth?: Matrix;
  employeesByQuarter?: Matrix;
  customersByMonth?: Matrix;
  customersByQuarter?: Matrix;
  top10Products?: Matrix;
};
type ExtendedSummary = {
  grossBeforeDiscount: number;
  totalDiscountGiven: number;
  netSalesAfterDiscount: number;
  discountedOrderCount: number;
  suppliers: { supplierId: number | null; supplierCode?: string | null; supplierName: string; receiptCount: number; totalAmount: number }[];
  purchaseStaff: { staffId: number | null; staffName: string; receiptCount: number; totalAmount: number }[];
  promotions: { code: string; orderCount: number; totalDiscount: number; netRevenue: number }[];
  vipCustomers: { customerId: number; fullName: string; phone: string; vipLabel: string; orderCount: number; netSpent: number }[];
};
type Range = { posSales: number; packageSales: number; salesTotal: number; purchaseTotal: number; invoiceTotal: number };
type Transaction = { id: number; detailId: number | null; type: 'POS' | 'PACKAGE' | 'POS_RETURN' | 'PURCHASE';
  reference: string; partyName: string; employeeName: string; at: string; amount: number };
type TransactionPage = { content: Transaction[]; totalElements: number; page: number; size: number };
type Drill = { label: string; from: string; to: string; kind?: 'SALE' | 'PURCHASE';
  employeeId?: number; customerId?: number; productId?: number };
type Detail = { invoice?: { reference: string; customerName: string; totalAmount: number; netAmount: number };
  items?: { id: number; name?: string; productName?: string; quantity: number; totalPrice?: number; lineTotal?: number }[];
  receiptNo?: string; supplierName?: string; totalAmount?: number };

const tabs: { id: Tab; label: string }[] = [
  { id: 'day', label: 'Theo ngày' }, { id: 'period', label: 'Thu–Chi–LN' },
  { id: 'people', label: 'Theo NV / KH' }, { id: 'products', label: 'Theo Sản phẩm' },
  { id: 'extended', label: 'NCC · KM · KH VIP' },
];
const QUARTER_COLORS = ['#8BBE43', '#2E8B57', '#E09F1F', '#3A5B61'];
const inputClass = 'h-10 rounded-lg border border-[#D2D7CA] bg-white px-3 text-sm text-[#171B16] focus:border-[#657F00] focus:outline-none focus:ring-2 focus:ring-[#D7FF3F]';
const buttonClass = 'h-10 rounded-lg px-4 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#526B00] disabled:opacity-50';
const money = (value: number | null | undefined) => formatCurrency(Number(value ?? 0));
const moneyPlain = (value: number | null | undefined) =>
  Math.round(Number(value ?? 0)).toLocaleString('vi-VN');
const moneyCompact = (value: number | null | undefined) => {
  const n = Number(value ?? 0);
  if (Math.abs(n) >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2).replace('.', ',')} tỷ`;
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace('.', ',')} tr`;
  if (Math.abs(n) >= 1_000) return `${Math.round(n / 1_000)}k`;
  return `${Math.round(n)}`;
};
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
const dayEnd = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();
const dateOnly = (value: string) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(value));

function SummaryCard({
  label,
  value,
  sublabel,
  tone = 'plain',
}: {
  label: string;
  value: string;
  sublabel?: string;
  tone?: 'plain' | 'positive' | 'negative';
}) {
  return <div className="rounded-xl border border-[#DEE2D5] bg-[#F9FAF6] p-4">
    <p className="text-sm text-[#5A6254]">{label}</p>
    <p className={`mt-2 text-xl font-bold tabular-nums ${tone === 'positive' ? 'text-[#246D44]' : tone === 'negative' ? 'text-[#B23732]' : 'text-[#171B16]'}`}>{value}</p>
    {sublabel && <p className="mt-1 text-xs font-medium text-[#5E625A]">{sublabel}</p>}
  </div>;
}

function MatrixTable({
  matrix,
  firstLabel,
  filter = '',
  compact = false,
  showRank = false,
  plainCurrency = false,
  unitNote,
  onCellDoubleClick,
}: {
  matrix: Matrix;
  firstLabel: string;
  filter?: string;
  compact?: boolean;
  showRank?: boolean;
  plainCurrency?: boolean;
  unitNote?: string;
  onCellDoubleClick?: (row: MatrixRow, column: number) => void;
}) {
  const [sort, setSort] = useState<{ index: number; ascending: boolean }>({ index: -1, ascending: false });
  const rows = useMemo(() => {
    const matching = matrix.rows.filter((row) => row.name.toLocaleLowerCase('vi').includes(filter.toLocaleLowerCase('vi')));
    return [...matching].sort((a, b) => {
      const left = sort.index < 0 ? a.total : a.values[sort.index];
      const right = sort.index < 0 ? b.total : b.values[sort.index];
      return (Number(left) - Number(right)) * (sort.ascending ? 1 : -1) || a.name.localeCompare(b.name, 'vi');
    });
  }, [matrix.rows, filter, sort]);
  const totals = filter ? matrix.columns.map((_, index) => rows.reduce((sum, row) => sum + Number(row.values[index] ?? 0), 0)) : matrix.totals;
  const grandTotal = filter ? rows.reduce((sum, row) => sum + Number(row.total), 0) : matrix.grandTotal;
  const changeSort = (index: number) => setSort((current) => ({ index, ascending: current.index === index ? !current.ascending : false }));
  const fmt = plainCurrency ? moneyPlain : money;
  return <div className={`overflow-x-auto rounded-xl border border-[#E0E4DA] bg-white ${compact ? 'flex h-full flex-col' : ''}`}>
    {unitNote && (
      <div className="flex items-center justify-between border-b border-[#E7EAE2] bg-[#FAFBF8] px-3 py-2 text-[11px] text-[#5E625A]">
        <span>Bấm đúp vào ô số liệu để xem danh sách hóa đơn chi tiết</span>
        <span className="font-semibold text-[#37422C]">{unitNote}</span>
      </div>
    )}
    <table className={compact ? 'w-full min-w-[520px] lg:min-w-0 text-sm' : 'w-full min-w-[620px] text-sm'}>
      <thead className="bg-[#F2F5EA] text-[#37422C]"><tr>
        <th scope="col" className={`sticky left-0 bg-[#F2F5EA] py-3 text-left font-bold ${compact ? 'px-3' : 'px-4'}`}>{firstLabel}</th>
        {matrix.columns.map((column, index) => <th key={column} scope="col" className={`whitespace-nowrap py-3 text-right ${compact ? 'px-2' : 'px-3'}`}>
          <button type="button" onClick={() => changeSort(index)} className="font-bold underline-offset-2 hover:underline" aria-label={`Sắp xếp theo ${column}`}>{column}</button>
        </th>)}
        <th scope="col" className={`whitespace-nowrap border-l border-[#DEE2D5] bg-[#E9EFE0] py-3 text-right ${compact ? 'px-3' : 'px-4'}`}><button type="button" onClick={() => changeSort(-1)} className="font-bold">TC</button></th>
      </tr></thead>
      <tbody>
        {rows.map((row, rowIdx) => <tr key={row.id ?? row.name} className="border-t border-[#E7EAE2] even:bg-[#FAFBF8]">
          <th scope="row" className={`sticky left-0 bg-inherit py-3 text-left font-medium ${compact ? 'max-w-[205px] px-3 text-xs xl:text-sm' : 'px-4'}`}>
            <div className="flex items-center gap-2">
              {showRank && (
                <span
                  className={`inline-flex h-5 min-w-[24px] shrink-0 items-center justify-center rounded-full px-1.5 text-[10px] font-bold tabular-nums ${
                    rowIdx < 3 ? 'bg-[#171B16] text-[#D7FF3F]' : 'bg-[#EEF1E8] text-[#495244]'
                  }`}
                >
                  #{rowIdx + 1}
                </span>
              )}
              <span className="leading-snug">{row.name}</span>
            </div>
          </th>
          {row.values.map((value, index) => {
            const isZero = Number(value ?? 0) === 0;
            return (
              <td
                key={index}
                onDoubleClick={() => onCellDoubleClick?.(row, index)}
                title={`${row.name} · ${matrix.columns[index]}: ${money(value)} (Bấm đúp để xem hóa đơn)`}
                className={`cursor-pointer whitespace-nowrap py-3 text-right font-mono tabular-nums hover:bg-[#EEF5DD] ${compact ? 'px-2 text-[11px] xl:text-xs' : 'px-3 text-xs'} ${isZero ? 'text-[#A4AB9E]' : 'text-[#171B16]'}`}
              >
                {fmt(value)}
              </td>
            );
          })}
          <td
            title={`${row.name} · Tổng cộng: ${money(row.total)}`}
            className={`whitespace-nowrap border-l border-[#E7EAE2] bg-[#F7F9F2] py-3 text-right font-mono font-bold tabular-nums text-[#171B16] ${compact ? 'px-3 text-[11px] xl:text-xs' : 'px-4 text-xs'}`}
          >
            {fmt(row.total)}
          </td>
        </tr>)}
        <tr className="sticky bottom-0 border-t-2 border-[#B8C4A2] bg-[#F1F9DC] font-bold">
          <th scope="row" className={`sticky left-0 bg-[#F1F9DC] py-3 text-left ${compact ? 'px-3 text-xs xl:text-sm' : 'px-4'}`}>TC</th>
          {totals.map((value, index) => <td key={index} className={`whitespace-nowrap py-3 text-right font-mono tabular-nums ${compact ? 'px-2 text-[11px] xl:text-xs' : 'px-3 text-xs'}`}>{fmt(value)}</td>)}
          <td className={`whitespace-nowrap border-l border-[#C9D6B0] bg-[#E8F4C8] py-3 text-right font-mono tabular-nums ${compact ? 'px-3 text-[11px] xl:text-xs' : 'px-4 text-xs'}`}>{fmt(grandTotal)}</td>
        </tr>
      </tbody>
    </table>
    {rows.length === 0 && <p className="p-4 text-sm text-[#697165]">Không có dữ liệu trong khoảng đã chọn.</p>}
  </div>;
}

function ReportsContent() {
  const current = today();
  const currentYear = Number(current.slice(0, 4));
  const [tab, setTab] = useState<Tab>('day');
  const [from, setFrom] = useState(`${currentYear}-01-01`);
  const [to, setTo] = useState(current);
  const [year, setYear] = useState(currentYear);
  const [fromYear, setFromYear] = useState(currentYear - 2);
  const [toYear, setToYear] = useState(currentYear);
  const [availableYears, setAvailableYears] = useState<number[]>([currentYear - 2, currentYear - 1, currentYear]);
  const [mode, setMode] = useState<PeriodMode>('quarters');
  const [peopleType, setPeopleType] = useState<'employees' | 'customers'>('employees');
  const [peoplePeriod, setPeoplePeriod] = useState<PeoplePeriodMode>('years');
  const [peopleSearch, setPeopleSearch] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [top10Only, setTop10Only] = useState(true);
  const [applied, setApplied] = useState({ from, to, year, fromYear, toYear, version: 0 });
  const [overview, setOverview] = useState<Overview | null>(null);
  const [extended, setExtended] = useState<ExtendedSummary | null>(null);
  const [range, setRange] = useState<Range | null>(null);
  const [transactions, setTransactions] = useState<TransactionPage | null>(null);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Transaction | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [drill, setDrill] = useState<Drill | null>(null);
  const [drillPage, setDrillPage] = useState(0);
  const [drillRows, setDrillRows] = useState<TransactionPage | null>(null);
  const [drillError, setDrillError] = useState(false);
  const periodChartRef = useRef<HTMLDivElement | null>(null);
  const [periodChartSize, setPeriodChartSize] = useState({ width: 0, height: 192 });
  const invalidDates = !from || !to || from > to;
  const invalidYears = fromYear > toYear;

  useEffect(() => {
    let active = true;
    api.get<{ years: number[] }>('/analytics/available-years').then(({ data }) => {
      if (!active || !data.years?.length) return;
      setAvailableYears(data.years);
      const startY = Math.max(data.years[0], data.years[data.years.length - 1] - 2);
      const endY = data.years[data.years.length - 1];
      setFromYear(startY);
      setToYear(endY);
      setApplied((value) => ({ ...value, fromYear: startY, toYear: endY }));
    }).catch(() => { if (active) setError('Không tải được danh sách năm có dữ liệu.'); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    Promise.all([
      api.get<Overview>('/analytics/overview', { params: { from: applied.from, to: applied.to,
        year: applied.year, fromYear: applied.fromYear, toYear: applied.toYear } }),
      api.get<Range>('/analytics/invoice-range', { params: { from: applied.from, to: applied.to } }),
      api.get<ExtendedSummary>('/analytics/extended-summary', { params: { from: applied.from, to: applied.to } }).catch(() => null),
    ]).then(([overviewResult, rangeResult, extResult]) => {
      if (active) { setOverview(overviewResult.data); setRange(rangeResult.data); if (extResult) setExtended(extResult.data); setLoading(false); }
    }).catch(() => { if (active) { setError('Không tải được thống kê. Vui lòng thử lại.'); setLoading(false); } });
    return () => { active = false; };
  }, [applied]);

  useEffect(() => {
    let active = true;
    api.get<TransactionPage>('/analytics/transactions', { params: { from: applied.from, to: applied.to, page, size: 20 } })
      .then(({ data }) => {
        if (!active) return;
        setTransactions(data);
        setSelected((currentSelection) => data.content.find((row) => row.id === currentSelection?.id && row.type === currentSelection.type) ?? data.content[0] ?? null);
      }).catch(() => { if (active) { setTransactions(null); setSelected(null); setError('Không tải được danh sách chứng từ.'); } });
    return () => { active = false; };
  }, [applied.from, applied.to, applied.version, page]);

  useEffect(() => {
    if (!selected) { setDetail(null); setDetailLoading(false); return; }
    let active = true;
    setDetail(null);
    setDetailError(false);
    setDetailLoading(true);
    const url = selected.type === 'PURCHASE' ? `/purchase-receipts/${selected.detailId}` : `/invoices/${selected.detailId}`;
    api.get<Detail>(url).then(({ data }) => { if (active) setDetail(data); })
      .catch(() => { if (active) setDetailError(true); })
      .finally(() => { if (active) setDetailLoading(false); });
    return () => { active = false; };
  }, [selected]);

  useEffect(() => {
    if (!drill) { setDrillRows(null); return; }
    let active = true;
    setDrillError(false);
    api.get<TransactionPage>('/analytics/transactions', { params: { ...drill, label: undefined, page: drillPage, size: 20 } })
      .then(({ data }) => { if (active) setDrillRows(data); })
      .catch(() => { if (active) { setDrillRows(null); setDrillError(true); } });
    return () => { active = false; };
  }, [drill, drillPage]);

  function openDrill(value: Drill) { setDrillRows(null); setDrillPage(0); setDrill(value); }

  function periodDates(period: Period): Pick<Drill, 'from' | 'to'> {
    if (mode === 'years') return { from: `${period.label}-01-01`, to: `${period.label}-12-31` };
    const month = mode === 'months' ? Number(period.label.slice(0, 2)) : (Number(period.label.slice(1)) - 1) * 3 + 1;
    const lastMonth = mode === 'quarters' ? month + 2 : month;
    return { from: `${applied.year}-${String(month).padStart(2, '0')}-01`,
      to: `${applied.year}-${String(lastMonth).padStart(2, '0')}-${dayEnd(applied.year, lastMonth)}` };
  }

  function peopleCellDates(colIndex: number, colLabel: string): Pick<Drill, 'from' | 'to'> {
    if (peoplePeriod === 'years') {
      return { from: `${colLabel}-01-01`, to: `${colLabel}-12-31` };
    }
    if (peoplePeriod === 'quarters') {
      const startMonth = colIndex * 3 + 1;
      const endMonth = startMonth + 2;
      return {
        from: `${applied.year}-${String(startMonth).padStart(2, '0')}-01`,
        to: `${applied.year}-${String(endMonth).padStart(2, '0')}-${dayEnd(applied.year, endMonth)}`,
      };
    }
    const m = colIndex + 1;
    return {
      from: `${applied.year}-${String(m).padStart(2, '0')}-01`,
      to: `${applied.year}-${String(m).padStart(2, '0')}-${dayEnd(applied.year, m)}`,
    };
  }

  function applyFilters() {
    if (((tab === 'day' || tab === 'extended') && invalidDates) || (tab === 'people' && peoplePeriod === 'years' && invalidYears)) return;
    setPage(0);
    setApplied({ from, to, year, fromYear, toYear, version: applied.version + 1 });
  }

  async function exportReport(extension: 'xlsx' | 'pdf') {
    if (exporting) return;
    setExporting(true);
    try {
      const exportFrom = (tab === 'day' || tab === 'extended') ? applied.from : (tab === 'people' && peoplePeriod === 'years') ? `${applied.fromYear}-01-01` : `${applied.year}-01-01`;
      const exportTo = (tab === 'day' || tab === 'extended') ? applied.to : (tab === 'people' && peoplePeriod === 'years') ? `${applied.toYear}-12-31` : `${applied.year}-12-31`;
      const response = await api.get(`/analytics/export.${extension}`, {
        params: { from: exportFrom, to: exportTo, year: applied.year,
          fromYear: applied.fromYear, toYear: applied.toYear }, responseType: 'blob',
      });
      const url = URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.download = `fitos-thong-ke-${applied.year}.${extension}`;
      link.click();
      URL.revokeObjectURL(url);
    } catch { setError(`Không xuất được tệp ${extension.toUpperCase()}. Vui lòng thử lại.`); }
    finally { setExporting(false); }
  }

  const periods = overview?.[mode] ?? [];
  const peopleMatrix: Matrix | undefined = useMemo(() => {
    if (!overview) return undefined;
    if (peopleType === 'employees') {
      if (peoplePeriod === 'months') return overview.employeesByMonth ?? overview.employees;
      if (peoplePeriod === 'quarters') return overview.employeesByQuarter ?? overview.employees;
      return overview.employees;
    }
    if (peoplePeriod === 'months') return overview.customersByMonth ?? overview.customers;
    if (peoplePeriod === 'quarters') return overview.customersByQuarter ?? overview.customers;
    return overview.customers;
  }, [overview, peopleType, peoplePeriod]);

  const top10ProductsRows = useMemo(() => {
    if (!overview) return [];
    return (overview.top10Products?.rows ?? overview.products.rows.slice(0, 10));
  }, [overview]);

  const activeProductsMatrix: Matrix | undefined = useMemo(() => {
    if (!overview) return undefined;
    if (top10Only && overview.top10Products) return overview.top10Products;
    return overview.products;
  }, [overview, top10Only]);

  const maxProductTotal = useMemo(() => {
    return Math.max(1, ...top10ProductsRows.map((r) => Number(r.total || 0)));
  }, [top10ProductsRows]);

  const maxChart = Math.max(1, ...periods.flatMap((item) => [Number(item.income), Number(item.expense)]));
  const isSideBySidePeriod = mode === 'quarters' || mode === 'years';

  useEffect(() => {
    if (tab !== 'period') return;
    const el = periodChartRef.current;
    if (!el) return;
    const updateSize = () => {
      setPeriodChartSize({ width: el.clientWidth, height: el.clientHeight });
    };
    updateSize();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry) return;
        setPeriodChartSize({
          width: Math.round(entry.contentRect.width),
          height: Math.round(entry.contentRect.height),
        });
      });
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, [tab, mode, periods.length]);

  const periodBarMaxPx = isSideBySidePeriod
    ? Math.max(120, Math.min(220, (periodChartSize.height || 192) - 34))
    : 150;
  const periodBarWidthClass =
    isSideBySidePeriod && periodChartSize.width > 0 && periodChartSize.width < 340 ? 'w-3' : 'w-4';
  const yearOptions = availableYears.includes(year) ? availableYears : [...availableYears, year].sort((a, b) => a - b);

  return <main aria-label="Trang báo cáo thống kê" className="min-h-screen bg-[#F5F5F0] text-[#171B16]">
    <div className="border-b border-[#DADDD3] bg-white px-4 py-6 md:px-8">
      <div className="mx-auto max-w-7xl">
        <h1 className="text-2xl font-bold">Thống kê</h1>
        <p className="mt-1 text-sm text-[#5E625A]">Theo dõi hóa đơn, tổng thu - tổng chi theo Tháng/Quý/Năm (3 năm gần nhất), Top 10 sản phẩm 4 quý và doanh thu Nhân viên / Khách hàng.</p>
        <div role="tablist" aria-label="Các mục thống kê" className="mt-6 flex gap-1 overflow-x-auto border-b border-[#DEE2D5]">
          {tabs.map((item) => <button key={item.id} type="button" role="tab" id={`tab-${item.id}`}
            aria-controls={`panel-${item.id}`} aria-selected={tab === item.id}
            onClick={() => setTab(item.id)} className={`whitespace-nowrap border-b-2 px-4 py-3 text-sm font-semibold ${tab === item.id ? 'border-[#171B16] text-[#171B16]' : 'border-transparent text-[#596154] hover:text-[#171B16]'}`}>{item.label}</button>)}
        </div>
      </div>
    </div>

    <div className="mx-auto max-w-7xl space-y-5 px-4 py-6 md:px-8">
      <section aria-label="Bộ lọc thống kê" className="rounded-xl border border-[#DADDD3] bg-white p-4 md:p-5">
        <div className="flex flex-wrap items-end gap-3">
          {(tab === 'day' || tab === 'extended') && <div className="flex flex-col gap-1"><div className="flex flex-wrap gap-3">
            <label className="flex flex-col gap-1 text-sm font-medium">Từ ngày<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} aria-invalid={invalidDates} className={inputClass} /></label>
            <label className="flex flex-col gap-1 text-sm font-medium">Đến ngày<input type="date" value={to} onChange={(event) => setTo(event.target.value)} aria-invalid={invalidDates} className={inputClass} /></label>
          </div>{invalidDates && <p role="alert" className="text-xs text-red-700">Chọn đủ ngày; Từ ngày không được sau Đến ngày.</p>}</div>}

          {(tab === 'period' || tab === 'products' || (tab === 'people' && peoplePeriod !== 'years')) && (
            <label className="flex flex-col gap-1 text-sm font-medium">Năm<select value={year} onChange={(event) => setYear(Number(event.target.value))} className={inputClass}>
              {yearOptions.map((item) => <option key={item} value={item}>{item}</option>)}
            </select></label>
          )}

          {tab === 'period' && <fieldset className="flex items-center gap-3 pb-2 text-sm"><legend className="sr-only">Thống kê theo kỳ</legend>
            {([['quarters', 'Quý'], ['months', 'Tháng'], ['years', 'Năm']] as const).map(([value, label]) => <label key={value} className="flex items-center gap-1.5"><input type="radio" name="period-mode" checked={mode === value} onChange={() => setMode(value)} />{label}</label>)}
          </fieldset>}

          {tab === 'people' && <>
            <label className="flex flex-col gap-1 text-sm font-medium">Thống kê theo<select value={peopleType} onChange={(event) => setPeopleType(event.target.value as 'employees' | 'customers')} className={inputClass}>
              <option value="employees">Nhân viên bán hàng</option><option value="customers">Khách hàng mua hàng</option>
            </select></label>
            <fieldset className="flex items-center gap-3 pb-2 text-sm">
              <legend className="sr-only">Kỳ thống kê NV/KH</legend>
              {([['months', 'Theo Tháng'], ['quarters', 'Theo Quý'], ['years', 'Theo Năm']] as const).map(([val, lbl]) => (
                <label key={val} className="flex items-center gap-1.5 cursor-pointer">
                  <input type="radio" name="people-period-mode" checked={peoplePeriod === val} onChange={() => setPeoplePeriod(val)} />
                  {lbl}
                </label>
              ))}
            </fieldset>
            {peoplePeriod === 'years' && <>
              <label className="flex flex-col gap-1 text-sm font-medium">Từ năm<select value={fromYear} onChange={(event) => setFromYear(Number(event.target.value))} className={inputClass}>{availableYears.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
              <label className="flex flex-col gap-1 text-sm font-medium">Đến năm<select value={toYear} onChange={(event) => setToYear(Number(event.target.value))} className={inputClass}>{availableYears.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
            </>}
            <label className="flex min-w-[200px] flex-1 flex-col gap-1 text-sm font-medium">
              Tìm {peopleType === 'employees' ? 'Mã NV / Tên NV' : 'Tên KH'}
              <input type="search" value={peopleSearch} onChange={(e) => setPeopleSearch(e.target.value)} placeholder={peopleType === 'employees' ? 'VD: NV-0101, Minh Anh...' : 'Nhập tên khách hàng...'} className={inputClass} />
            </label>
          </>}

          {tab === 'products' && <>
            <label className="flex min-w-[220px] flex-1 flex-col gap-1 text-sm font-medium">Tìm sản phẩm<input type="search" value={productSearch} onChange={(event) => setProductSearch(event.target.value)} placeholder="Tên sản phẩm" className={inputClass} /></label>
            <div role="group" aria-label="Chế độ lọc sản phẩm" className="inline-flex h-10 items-center rounded-lg border border-[#D2D7CA] bg-[#F5F7F1] p-1">
              <button
                type="button"
                aria-pressed={top10Only}
                onClick={() => setTop10Only(true)}
                className={`h-8 rounded-md px-3 text-xs font-semibold transition-colors ${
                  top10Only ? 'bg-[#171B16] text-[#D7FF3F] shadow-xs' : 'text-[#495244] hover:text-[#171B16]'
                }`}
              >
                Top 10 SP
              </button>
              <button
                type="button"
                aria-pressed={!top10Only}
                onClick={() => setTop10Only(false)}
                className={`h-8 rounded-md px-3 text-xs font-semibold transition-colors ${
                  !top10Only ? 'bg-[#171B16] text-[#D7FF3F] shadow-xs' : 'text-[#495244] hover:text-[#171B16]'
                }`}
              >
                Tất cả SP
              </button>
            </div>
          </>}

          <button type="button" onClick={applyFilters} disabled={loading || (tab === 'day' && invalidDates) || (tab === 'people' && peoplePeriod === 'years' && invalidYears)} className={`${buttonClass} bg-[#D7FF3F] text-[#171B16]`}>Thống kê</button>
          <button type="button" onClick={() => setApplied((value) => ({ ...value, version: value.version + 1 }))} disabled={loading} className={`${buttonClass} border border-[#D2D7CA] bg-white`}>Làm mới</button>
        </div>
        {tab === 'people' && peoplePeriod === 'years' && invalidYears && <p role="alert" className="mt-2 text-sm text-red-700">Từ năm không được sau Đến năm.</p>}
      </section>

      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {loading && <p role="status" className="text-sm text-[#5E625A]">Đang tải thống kê...</p>}

      {tab === 'day' && <section role="tabpanel" id="panel-day" aria-labelledby="tab-day" className="space-y-5">
        <h2 className="text-xl font-bold">Tổng tiền hóa đơn theo khoảng ngày</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <SummaryCard label="Bán POS" value={money(range?.posSales)} />
          <SummaryCard label="Bán gói" value={money(range?.packageSales)} />
          <SummaryCard label="Nhập hàng" value={money(range?.purchaseTotal)} />
          <SummaryCard label="Tổng giá trị hóa đơn" value={money(range?.invoiceTotal)} />
          <SummaryCard label="Số chứng từ" value={String(transactions?.totalElements ?? 0)} />
        </div>
        <p className="text-sm text-[#5E625A]">{transactions?.totalElements ?? 0} chứng từ trong khoảng ngày. Bán hàng đã trừ hoàn tiền POS; tổng bán và nhập không phải lợi nhuận.</p>
        <div className="overflow-x-auto rounded-xl border border-[#DADDD3] bg-white">
          <table className="w-full min-w-[620px] text-sm"><thead className="bg-[#F2F5EA]"><tr>
            <th scope="col" className="px-4 py-3 text-left">Loại hóa đơn</th><th scope="col" className="px-4 py-3 text-right">POS</th><th scope="col" className="px-4 py-3 text-right">Gói</th><th scope="col" className="px-4 py-3 text-right">Tổng tiền</th>
          </tr></thead><tbody>
            <tr className="border-t border-[#E7EAE2]"><th scope="row" className="px-4 py-3 text-left">Bán hàng</th><td className="px-4 py-3 text-right font-mono text-xs">{money(range?.posSales)}</td><td className="px-4 py-3 text-right font-mono text-xs">{money(range?.packageSales)}</td><td className="px-4 py-3 text-right font-mono text-xs font-bold">{money(range?.salesTotal)}</td></tr>
            <tr className="border-t border-[#E7EAE2] bg-[#FAFBF8]"><th scope="row" className="px-4 py-3 text-left">Nhập hàng</th><td className="px-4 py-3 text-right">—</td><td className="px-4 py-3 text-right">—</td><td className="px-4 py-3 text-right font-mono text-xs font-bold">{money(range?.purchaseTotal)}</td></tr>
          </tbody></table>
        </div>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.8fr)]">
          <section aria-label="Danh sách chứng từ" className="rounded-xl border border-[#DADDD3] bg-white p-4">
            <h3 className="font-bold">Danh sách hóa đơn và phiếu nhập (Main Form)</h3>
            {!transactions?.content.length ? <p className="mt-4 text-sm text-[#697165]">Không có dữ liệu trong khoảng đã chọn.</p> : <div className="mt-3 max-h-[470px] space-y-2 overflow-y-auto">
              {transactions.content.map((row) => <button key={`${row.type}-${row.id}`} type="button" onClick={() => setSelected(row)} aria-pressed={selected?.id === row.id && selected.type === row.type}
                className={`flex w-full items-center justify-between gap-3 rounded-lg border p-3 text-left text-sm ${selected?.id === row.id && selected.type === row.type ? 'border-[#657F00] bg-[#F1F9DC]' : 'border-[#E0E4DA] hover:bg-[#F9FAF6]'}`}>
                <span><strong className="block">{row.reference}</strong><span className="mt-1 block text-xs text-[#626A5E]">{row.type === 'PURCHASE' ? 'Nhập hàng' : row.type === 'PACKAGE' ? 'Bán gói' : row.type === 'POS_RETURN' ? 'Hoàn tiền POS' : 'Bán POS'} · {row.partyName} · {dateOnly(row.at)}</span></span>
                <span className="whitespace-nowrap font-mono text-xs font-bold">{money(row.amount)}</span>
              </button>)}
            </div>}
            <div className="mt-4 flex items-center justify-between border-t border-[#E0E4DA] pt-3 text-sm">
              <button type="button" disabled={page === 0} onClick={() => setPage((value) => value - 1)} className="disabled:opacity-40">Trước</button>
              <span>Trang {page + 1} / {Math.max(1, Math.ceil((transactions?.totalElements ?? 0) / 20))}</span>
              <button type="button" disabled={(page + 1) * 20 >= (transactions?.totalElements ?? 0)} onClick={() => setPage((value) => value + 1)} className="disabled:opacity-40">Sau</button>
            </div>
          </section>
          <section aria-label="Chi tiết chứng từ" className="rounded-xl border border-[#DADDD3] bg-white p-4">
            <h3 className="font-bold">Chi tiết chứng từ (Sub Form)</h3>
            {!selected ? <p className="mt-4 text-sm text-[#697165]">Chọn một chứng từ ở danh sách bên trái.</p> : <>
              <div className="mt-3 rounded-lg bg-[#F5F7F1] p-4 text-sm">
                <p className="font-bold">{selected.reference}</p><p className="mt-1">{selected.partyName}</p>
                <p className="mt-1 text-[#5E625A]">{dateOnly(selected.at)} · {selected.employeeName}</p>
                <p className="mt-3 font-bold">{money(selected.amount)}</p>
              </div>
              {detailLoading ? <p className="mt-4 text-sm text-[#697165]">Đang tải chi tiết...</p> : detailError ? <p role="alert" className="mt-4 text-sm text-red-700">Không tải được chi tiết chứng từ.</p> : detail?.items?.length ? <table className="mt-4 w-full text-sm"><thead><tr><th className="py-2 text-left">Mặt hàng</th><th className="py-2 text-right">SL</th><th className="py-2 text-right">Thành tiền</th></tr></thead><tbody>{detail.items.map((item) => <tr key={item.id} className="border-t border-[#E7EAE2]"><td className="py-2">{item.name ?? item.productName ?? '—'}</td><td className="py-2 text-right">{item.quantity}</td><td className="py-2 text-right font-mono text-xs">{money(item.totalPrice ?? item.lineTotal)}</td></tr>)}</tbody></table> : <p className="mt-4 text-sm text-[#697165]">Không có dòng chi tiết.</p>}
            </>}
          </section>
        </div>
      </section>}

      {tab === 'period' && <section role="tabpanel" id="panel-period" aria-labelledby="tab-period" className="space-y-5">
        {periods.every((row) => Number(row.income) === 0 && Number(row.expense) === 0) && <p className="rounded-lg border border-[#DEE2D5] bg-white p-4 text-sm text-[#697165]">Không có dữ liệu trong khoảng đã chọn.</p>}
        <div className="grid gap-3 sm:grid-cols-3"><SummaryCard label="Tổng thu" value={money(periods.reduce((sum, row) => sum + Number(row.income), 0))} /><SummaryCard label="Tổng chi" value={money(periods.reduce((sum, row) => sum + Number(row.expense), 0))} /><SummaryCard label="Lợi nhuận (thu − chi)" value={money(periods.reduce((sum, row) => sum + Number(row.balance), 0))} tone={periods.reduce((sum, row) => sum + Number(row.balance), 0) < 0 ? 'negative' : 'positive'} /></div>
        <div
          data-testid="period-table-chart-layout"
          className={
            isSideBySidePeriod
              ? 'grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,55fr)_minmax(0,45fr)] lg:items-stretch'
              : 'space-y-5'
          }
        >
          <div className={`overflow-x-auto rounded-xl border border-[#DADDD3] bg-white ${isSideBySidePeriod ? 'flex h-full flex-col' : ''}`}>
            <table className={isSideBySidePeriod ? 'w-full text-sm' : 'w-full min-w-[700px] text-sm'}>
              <thead className="bg-[#F2F5EA]">
                <tr>
                  <th scope="col" className={`whitespace-nowrap py-3 text-left ${isSideBySidePeriod ? 'px-2.5' : 'px-4'}`}>{mode === 'years' ? 'Năm' : applied.year}</th>
                  {periods.map((row) => (
                    <th scope="col" key={row.label} className={`whitespace-nowrap py-3 text-right ${isSideBySidePeriod ? 'px-1.5' : 'px-3'}`}>
                      {mode === 'months' ? `T${row.label.slice(0, 2)}` : row.label}
                    </th>
                  ))}
                  <th scope="col" className={`whitespace-nowrap py-3 text-right ${isSideBySidePeriod ? 'px-2.5' : 'px-4'}`}>TC</th>
                </tr>
              </thead>
              <tbody>
                {([['Tổng thu (HD)', 'income'], ['Tổng chi (PNH)', 'expense'], ['Lợi nhuận', 'balance']] as const).map(([label, key]) => {
                  const total = periods.reduce((sum, row) => sum + Number(row[key]), 0);
                  return (
                    <tr key={key} className="border-t border-[#E7EAE2] even:bg-[#FAFBF8]">
                      <th scope="row" className={`whitespace-nowrap py-3 text-left font-semibold ${isSideBySidePeriod ? 'px-2.5 text-xs xl:text-sm' : 'px-4'}`}>{label}</th>
                      {periods.map((row) => (
                        <td
                          key={row.label}
                          onDoubleClick={() => openDrill({ label: `${label} · ${row.label}`, ...periodDates(row), kind: key === 'income' ? 'SALE' : key === 'expense' ? 'PURCHASE' : undefined })}
                          title="Bấm đúp để xem hóa đơn"
                          className={`cursor-pointer whitespace-nowrap py-3 text-right font-mono tabular-nums hover:bg-[#EEF5DD] ${isSideBySidePeriod ? 'px-1.5 text-[11px] xl:text-xs' : 'px-3 text-xs'} ${key === 'balance' ? Number(row.balance) < 0 ? 'text-[#B23732]' : 'text-[#246D44]' : ''}`}
                        >
                          {money(row[key])}
                        </td>
                      ))}
                      <td className={`whitespace-nowrap py-3 text-right font-mono font-bold tabular-nums ${isSideBySidePeriod ? 'px-2.5 text-[11px] xl:text-xs' : 'px-4 text-xs'} ${key === 'balance' ? total < 0 ? 'text-[#B23732]' : 'text-[#246D44]' : ''}`}>
                        {money(total)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <section
            aria-label="Biểu đồ thu chi"
            className={`rounded-xl border border-[#DADDD3] bg-white p-5 ${isSideBySidePeriod ? 'flex h-full min-w-0 flex-col justify-between' : ''}`}
          >
            <h3 className="font-bold">Thu và chi theo kỳ ({mode === 'months' ? '12 Tháng' : mode === 'quarters' ? '4 Quý' : 'Các năm gần nhất'})</h3>
            <div
              ref={periodChartRef}
              className={`mt-5 flex min-w-0 items-end border-b border-[#DADDD3] pb-1 ${
                isSideBySidePeriod
                  ? 'min-h-[12rem] flex-1 gap-1.5 overflow-hidden'
                  : 'h-48 gap-2 overflow-x-auto'
              }`}
            >
              {periods.map((row) => (
                <div key={row.label} className={`flex h-full flex-1 flex-col justify-end ${isSideBySidePeriod ? 'min-w-0' : 'min-w-[58px]'}`}>
                  <div className="flex items-end justify-center gap-1" style={{ height: `${periodBarMaxPx + 10}px` }}>
                    <div
                      title={`${row.label} thu ${money(row.income)}`}
                      className={`${periodBarWidthClass} rounded-t bg-[#8BBE43] transition-[height] duration-200`}
                      style={{ height: `${Math.max(2, (Number(row.income) / maxChart) * periodBarMaxPx)}px` }}
                    />
                    <div
                      title={`${row.label} chi ${money(row.expense)}`}
                      className={`${periodBarWidthClass} rounded-t bg-[#3A5B61] transition-[height] duration-200`}
                      style={{ height: `${Math.max(2, (Number(row.expense) / maxChart) * periodBarMaxPx)}px` }}
                    />
                  </div>
                  <span className="mt-1 truncate text-center text-xs">{mode === 'months' ? `T${row.label.slice(0, 2)}` : row.label}</span>
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs text-[#5E625A]"><span className="mr-4 text-[#598326]">■ Tổng Thu (Hóa đơn bán hàng)</span><span className="text-[#3A5B61]">■ Tổng Chi (Phiếu nhập hàng)</span></p>
          </section>
        </div>
        <p className="text-xs text-[#697165]">Lợi nhuận ở đây là thu trừ tiền nhập hàng, chưa tính lương, mặt bằng và các chi phí khác.</p>
      </section>}

      {tab === 'people' && peopleMatrix && <section role="tabpanel" id="panel-people" aria-labelledby="tab-people" className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <SummaryCard
            label={peopleType === 'employees' ? 'Tổng tiền bán hàng của Nhân viên' : 'Tổng tiền mua hàng của Khách hàng'}
            value={money(peopleMatrix.grandTotal)}
          />
          <SummaryCard
            label={peopleType === 'employees' ? 'Nhân viên có doanh thu' : 'Khách hàng có hóa đơn'}
            value={String(peopleMatrix.rows.length)}
          />
        </div>
        <MatrixTable
          matrix={peopleMatrix}
          firstLabel={peopleType === 'employees' ? 'Mã & Tên Nhân viên' : 'Khách hàng'}
          filter={peopleSearch}
          onCellDoubleClick={(row, column) => {
            const rangeDates = peopleCellDates(column, peopleMatrix.columns[column]);
            openDrill({
              label: `${row.name} · ${peopleMatrix.columns[column]}`,
              ...rangeDates,
              kind: 'SALE',
              [peopleType === 'employees' ? 'employeeId' : 'customerId']: row.id ?? -1,
            });
          }}
        />
        <section className="rounded-xl border border-[#DADDD3] bg-white p-5">
          <h3 className="font-bold">
            Biểu đồ {peopleType === 'employees' ? 'tổng tiền bán hàng theo Nhân viên' : 'tổng tiền mua hàng theo Khách hàng'} (
            {peoplePeriod === 'months' ? `12 Tháng năm ${applied.year}` : peoplePeriod === 'quarters' ? `4 Quý năm ${applied.year}` : `${applied.fromYear}–${applied.toYear}`})
          </h3>
          <div className="mt-4 space-y-2.5">
            {peopleMatrix.rows.slice(0, 10).map((row) => (
              <div key={row.id ?? row.name} className="text-sm">
                <div className="mb-1 flex justify-between gap-4">
                  <span className="font-medium">{row.name}</span>
                  <strong className="font-mono text-xs">{money(row.total)}</strong>
                </div>
                <div className="h-2.5 rounded-full bg-[#EEF1E8]">
                  <div
                    className="h-2.5 rounded-full bg-[#8BBE43]"
                    style={{ width: `${Math.max(2, (Number(row.total) / Math.max(1, Number(peopleMatrix.rows[0]?.total))) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
            {peopleMatrix.rows.length === 0 && <p className="text-sm text-[#697165]">Không có dữ liệu trong kỳ đã chọn.</p>}
          </div>
        </section>
      </section>}

      {tab === 'products' && overview && activeProductsMatrix && (() => {
        const totalAllProductsRev = Number(overview.products.grandTotal || 0);
        const activeProductsRev = Number(activeProductsMatrix.grandTotal || 0);
        const sharePct = totalAllProductsRev > 0 ? (activeProductsRev / totalAllProductsRev) * 100 : 0;
        return (
        <section role="tabpanel" id="panel-products" aria-labelledby="tab-products" className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <SummaryCard
            label={`Doanh thu ${top10Only ? 'Top 10 SP' : 'tất cả SP'} (${applied.year})`}
            value={money(activeProductsRev)}
            sublabel={
              totalAllProductsRev > 0
                ? top10Only
                  ? `Chiếm ${sharePct.toFixed(1).replace('.', ',')}% tổng doanh thu SP`
                  : '100% doanh thu sản phẩm trong năm'
                : undefined
            }
          />
          <SummaryCard
            label="Số sản phẩm hiển thị"
            value={`${activeProductsMatrix.rows.length} / ${overview.products.rows.length} SP`}
            sublabel={top10Only ? 'Đang xem Top 10 mặt hàng chủ lực' : 'Hiển thị toàn bộ sản phẩm có doanh thu'}
          />
          <SummaryCard
            label="Doanh thu toàn bộ sản phẩm"
            value={money(totalAllProductsRev)}
            sublabel={`Tổng ${overview.products.rows.length} sản phẩm phát sinh bán năm ${applied.year}`}
          />
        </div>

        <div
          data-testid="products-table-chart-layout"
          className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,55fr)_minmax(0,45fr)] lg:items-stretch"
        >
          <MatrixTable
            matrix={activeProductsMatrix}
            firstLabel={top10Only ? 'Top 10 Sản phẩm (4 Quý)' : 'Sản phẩm'}
            filter={productSearch}
            compact
            showRank
            plainCurrency
            unitNote="Đơn vị: VNĐ"
            onCellDoubleClick={(row, column) => {
              const startMonth = column * 3 + 1;
              const endMonth = startMonth + 2;
              openDrill({
                label: `${row.name} · Q${column + 1}/${applied.year}`,
                from: `${applied.year}-${String(startMonth).padStart(2, '0')}-01`,
                to: `${applied.year}-${String(endMonth).padStart(2, '0')}-${dayEnd(applied.year, endMonth)}`,
                kind: 'SALE',
                productId: row.id ?? undefined,
              });
            }}
          />

          {/* BIỂU ĐỒ THANH NGANG XẾP CHỒNG TOP 10 SẢN PHẨM THEO 4 QUÝ */}
          <section
            data-testid="top10-products-quarterly-chart"
            aria-label="Biểu đồ Top 10 sản phẩm theo 4 quý"
            className="flex h-full min-w-0 flex-col justify-between rounded-xl border border-[#DADDD3] bg-white p-5"
          >
            <div className="space-y-3">
              <div>
                <h3 className="font-bold text-base">
                  Top 10 sản phẩm bán chạy theo 4 Quý — Năm {applied.year}
                </h3>
                <p className="mt-0.5 text-xs text-[#5E625A]">
                  Biểu đồ thanh ngang xếp chồng tỷ trọng Q1–Q4 của 10 mặt hàng chủ lực
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3.5 text-xs font-semibold">
                {['Q1', 'Q2', 'Q3', 'Q4'].map((qLabel, qi) => (
                  <span key={qLabel} className="inline-flex items-center gap-1.5">
                    <span className="inline-block h-2.5 w-2.5 rounded-xs" style={{ backgroundColor: QUARTER_COLORS[qi] }} />
                    {qLabel}
                  </span>
                ))}
              </div>
            </div>

            {top10ProductsRows.length === 0 ? (
              <p className="mt-4 text-sm text-[#697165]">Không có dữ liệu sản phẩm trong năm {applied.year}.</p>
            ) : (
              <div className="mt-4 flex flex-1 flex-col justify-between gap-3">
                {top10ProductsRows.map((row, idx) => {
                  const rowTotal = Number(row.total ?? 0);
                  const barPct = rowTotal > 0 ? Math.max(4, (rowTotal / maxProductTotal) * 100) : 0;
                  const rowShare = totalAllProductsRev > 0 ? (rowTotal / totalAllProductsRev) * 100 : 0;
                  return (
                    <div key={row.id ?? row.name} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span
                            className={`inline-flex h-4.5 min-w-[22px] shrink-0 items-center justify-center rounded-full px-1 text-[10px] font-bold tabular-nums ${
                              idx < 3 ? 'bg-[#171B16] text-[#D7FF3F]' : 'bg-[#EEF1E8] text-[#495244]'
                            }`}
                          >
                            #{idx + 1}
                          </span>
                          <span className="truncate font-semibold text-[#171B16]" title={row.name}>
                            {row.name}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-baseline gap-1.5 tabular-nums">
                          <span className="font-mono font-bold text-[#171B16]" title={money(rowTotal)}>
                            {moneyCompact(rowTotal)}
                          </span>
                          <span className="text-[10px] text-[#697165]">
                            ({rowShare.toFixed(1).replace('.', ',')}%)
                          </span>
                        </div>
                      </div>
                      <div className="h-3.5 w-full overflow-hidden rounded-full bg-[#EEF1E8]">
                        <div
                          className="flex h-full overflow-hidden rounded-full transition-all duration-300"
                          style={{ width: `${barPct}%` }}
                        >
                          {[0, 1, 2, 3].map((qi) => {
                            const val = Number(row.values[qi] ?? 0);
                            if (val <= 0 || rowTotal <= 0) return null;
                            const segPct = (val / rowTotal) * 100;
                            const startMonth = qi * 3 + 1;
                            const endMonth = startMonth + 2;
                            return (
                              <button
                                key={qi}
                                type="button"
                                onClick={() =>
                                  openDrill({
                                    label: `${row.name} · Q${qi + 1}/${applied.year}`,
                                    from: `${applied.year}-${String(startMonth).padStart(2, '0')}-01`,
                                    to: `${applied.year}-${String(endMonth).padStart(2, '0')}-${dayEnd(applied.year, endMonth)}`,
                                    kind: 'SALE',
                                    productId: row.id ?? undefined,
                                  })
                                }
                                title={`#${idx + 1} ${row.name} — Q${qi + 1}/${applied.year}: ${money(val)} (${segPct.toFixed(1).replace('.', ',')}%)`}
                                aria-label={`${row.name} Q${qi + 1} ${money(val)}`}
                                className="h-full cursor-pointer border-r border-white/40 last:border-r-0 transition-opacity hover:opacity-80"
                                style={{ width: `${segPct}%`, backgroundColor: QUARTER_COLORS[qi] }}
                              />
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <p className="mt-4 border-t border-[#EEF1E8] pt-2.5 text-[11px] text-[#697165]">
              Rê chuột vào từng đoạn màu để xem doanh thu chi tiết Q1–Q4; bấm vào đoạn màu để mở danh sách hóa đơn.
            </p>
          </section>
        </div>
      </section>
        );
      })()}

      {tab === 'extended' && <section role="tabpanel" id="panel-extended" aria-labelledby="tab-extended" className="space-y-6">
        <div>
          <h2 className="text-xl font-bold mb-3">Thống kê Khuyến mãi, Nhà cung cấp, Nhân viên Nhập hàng &amp; Khách hàng VIP</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <SummaryCard label="Tổng tiền trước giảm" value={money(extended?.grossBeforeDiscount)} />
            <SummaryCard label="Tổng khuyến mãi / giảm giá" value={money(extended?.totalDiscountGiven)} tone="negative" />
            <SummaryCard label="Doanh thu sau giảm" value={money(extended?.netSalesAfterDiscount)} tone="positive" />
            <SummaryCard label="Số hóa đơn áp KM" value={String(extended?.discountedOrderCount ?? 0)} />
          </div>
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-xl border border-[#DADDD3] bg-white p-5">
            <h3 className="font-bold text-base">Nhập hàng theo Nhà cung cấp</h3>
            <p className="text-xs text-[#5E625A] mt-0.5">Tổng hợp phiếu nhập đã xác nhận trong kỳ</p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#F2F5EA] text-left">
                  <tr>
                    <th className="px-3 py-2.5">Nhà cung cấp</th>
                    <th className="px-3 py-2.5 text-right">Số phiếu</th>
                    <th className="px-3 py-2.5 text-right">Tổng tiền nhập</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7EAE2]">
                  {!extended?.suppliers?.length ? (
                    <tr><td colSpan={3} className="py-6 text-center text-[#697165]">Chưa có phiếu nhập trong khoảng ngày.</td></tr>
                  ) : extended.suppliers.map((sup, idx) => (
                    <tr key={`${sup.supplierId ?? idx}`}>
                      <td className="px-3 py-2.5 font-medium">
                        {sup.supplierCode && <span className="mr-1.5 rounded bg-[#171B16] px-1.5 py-0.5 text-[10px] font-bold text-[#D7FF3F]">{sup.supplierCode}</span>}
                        {sup.supplierName}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{sup.receiptCount}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs font-bold tabular-nums">{money(sup.totalAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl border border-[#DADDD3] bg-white p-5">
            <h3 className="font-bold text-base">Nhân viên nhập hàng chịu trách nhiệm</h3>
            <p className="text-xs text-[#5E625A] mt-0.5">Đối soát trách nhiệm theo từng nhân viên phụ trách phiếu nhập</p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#F2F5EA] text-left">
                  <tr>
                    <th className="px-3 py-2.5">Nhân viên phụ trách</th>
                    <th className="px-3 py-2.5 text-right">Số phiếu</th>
                    <th className="px-3 py-2.5 text-right">Tổng giá trị nhập</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7EAE2]">
                  {!extended?.purchaseStaff?.length ? (
                    <tr><td colSpan={3} className="py-6 text-center text-[#697165]">Chưa có dữ liệu nhân viên nhập hàng.</td></tr>
                  ) : extended.purchaseStaff.map((st, idx) => (
                    <tr key={`${st.staffId ?? idx}`}>
                      <td className="px-3 py-2.5 font-medium">{st.staffName}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{st.receiptCount}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs font-bold tabular-nums">{money(st.totalAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl border border-[#DADDD3] bg-white p-5">
            <h3 className="font-bold text-base">Hiệu quả Mã giảm giá &amp; Khuyến mãi</h3>
            <p className="text-xs text-[#5E625A] mt-0.5">Số lượt áp dụng, tổng chiết khấu và doanh thu sau giảm</p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#F2F5EA] text-left">
                  <tr>
                    <th className="px-3 py-2.5">Mã KM</th>
                    <th className="px-3 py-2.5 text-right">Số đơn</th>
                    <th className="px-3 py-2.5 text-right">Đã giảm</th>
                    <th className="px-3 py-2.5 text-right">Doanh thu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7EAE2]">
                  {!extended?.promotions?.length ? (
                    <tr><td colSpan={4} className="py-6 text-center text-[#697165]">Chưa có đơn áp dụng khuyến mãi trong kỳ.</td></tr>
                  ) : extended.promotions.map((pm) => (
                    <tr key={pm.code}>
                      <td className="px-3 py-2.5 font-bold">{pm.code}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{pm.orderCount}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs text-[#B23732] tabular-nums">-{money(pm.totalDiscount)}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs font-bold tabular-nums">{money(pm.netRevenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl border border-[#DADDD3] bg-white p-5">
            <h3 className="font-bold text-base">Bảng xếp hạng Khách hàng VIP &amp; Tích lũy</h3>
            <p className="text-xs text-[#5E625A] mt-0.5">Top khách hàng theo tổng chi tiêu thuần toàn thời gian</p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#F2F5EA] text-left">
                  <tr>
                    <th className="px-3 py-2.5">Khách hàng</th>
                    <th className="px-3 py-2.5">Hạng</th>
                    <th className="px-3 py-2.5 text-right">Đơn</th>
                    <th className="px-3 py-2.5 text-right">Chi tiêu thuần</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7EAE2]">
                  {!extended?.vipCustomers?.length ? (
                    <tr><td colSpan={4} className="py-6 text-center text-[#697165]">Chưa có dữ liệu chi tiêu khách hàng.</td></tr>
                  ) : extended.vipCustomers.map((vip) => (
                    <tr key={vip.customerId}>
                      <td className="px-3 py-2.5">
                        <strong className="block">{vip.fullName}</strong>
                        <span className="text-xs text-[#5E625A]">{vip.phone}</span>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${vip.vipLabel.includes('VIP') ? 'bg-[#171B16] text-[#D7FF3F]' : 'bg-[#EEF1E8] text-[#37422C]'}`}>
                          {vip.vipLabel.includes('VIP') ? `👑 ${vip.vipLabel}` : vip.vipLabel}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{vip.orderCount}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs font-bold tabular-nums">{money(vip.netSpent)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>}

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#DADDD3] pt-5"><p className="text-xs text-[#697165]">Tệp xuất chứa đầy đủ các mục thống kê với bộ lọc đã áp dụng.</p><div className="flex gap-2"><button type="button" disabled={exporting || loading} onClick={() => void exportReport('xlsx')} className={`${buttonClass} border border-[#D2D7CA] bg-white`}>Xuất Excel</button><button type="button" disabled={exporting || loading} onClick={() => void exportReport('pdf')} className={`${buttonClass} border border-[#D2D7CA] bg-white`}>Xuất PDF</button></div></footer>
    </div>
    {drill && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"><section role="dialog" aria-modal="true" aria-label="Hóa đơn tạo nên số liệu" className="max-h-[80vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
      <div className="flex items-start justify-between gap-4"><div><h2 className="text-lg font-bold">Hóa đơn tạo nên số liệu</h2><p className="mt-1 text-sm text-[#5E625A]">{drill.label} · {drill.from} đến {drill.to}</p></div><button type="button" onClick={() => setDrill(null)} className="rounded-lg border border-[#D2D7CA] px-3 py-2 text-sm">Đóng</button></div>
      {drillError ? <p role="alert" className="mt-4 text-sm text-red-700">Không tải được chứng từ tạo nên số liệu.</p> : !drillRows ? <p className="mt-4 text-sm">Đang tải chứng từ...</p> : drillRows.content.length === 0 ? <p className="mt-4 text-sm text-[#697165]">Không có dữ liệu trong khoảng đã chọn.</p> : <div className="mt-4 divide-y divide-[#E7EAE2]">{drillRows.content.map((row) => <div key={`${row.type}-${row.id}`} className="flex justify-between gap-4 py-3 text-sm"><div><strong>{row.reference}</strong><p className="mt-1 text-xs text-[#697165]">{row.partyName} · {row.employeeName} · {dateOnly(row.at)}</p></div><strong className="whitespace-nowrap font-mono text-xs">{money(row.amount)}</strong></div>)}</div>}
      <div className="mt-4 flex justify-between border-t border-[#E7EAE2] pt-3 text-sm"><button type="button" disabled={drillPage === 0} onClick={() => setDrillPage((value) => value - 1)} className="disabled:opacity-40">Trước</button><span>{drillRows?.totalElements ?? 0} chứng từ · Trang {drillPage + 1}</span><button type="button" disabled={(drillPage + 1) * 20 >= (drillRows?.totalElements ?? 0)} onClick={() => setDrillPage((value) => value + 1)} className="disabled:opacity-40">Sau</button></div>
    </section></div>}
  </main>;
}

export default function ReportsPage() {
  return <RoleGuard allowedRoles={['MANAGER']}><ReportsContent /></RoleGuard>;
}
