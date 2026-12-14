'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  type CategoryDto,
  type PricingPreviewDto,
  type ProductDto,
  type PromotionAppliedOrderDto,
  listPromotionAppliedOrders,
  previewPricing,
} from '@/lib/retailApi';
import {
  AUDIENCE_LABELS,
  KIND_META,
  type PromotionCampaign,
  STATUS_META,
  buildDiscountSummary,
  derivePromoStatus,
  formatDateTimeDisplay,
  formatVnd,
} from './promotionTypes';

type SubTab = 'orders' | 'rules' | 'simulator';

interface PromotionSubFormPanelProps {
  promo: PromotionCampaign | null;
  products: ProductDto[];
  categories: CategoryDto[];
  onEdit: (promo: PromotionCampaign) => void;
  onDuplicate: (promo: PromotionCampaign) => void;
}

function formatIsoDate(iso?: string | null): string {
  if (!iso) return '--';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function calcDiscountedProductPrice(promo: PromotionCampaign, basePrice: number): number {
  if (basePrice <= 0) return 0;
  if (promo.productDiscountMode === 'FLAT_PRICE') {
    return Math.min(basePrice, Math.max(0, promo.productDiscountValue));
  }
  if (promo.productDiscountMode === 'FIXED') {
    return Math.max(0, basePrice - promo.productDiscountValue);
  }
  let disc = Math.round((basePrice * promo.productDiscountValue) / 100);
  if (promo.productMaxDiscount && promo.productMaxDiscount > 0) {
    disc = Math.min(disc, promo.productMaxDiscount);
  }
  return Math.max(0, basePrice - disc);
}

export default function PromotionSubFormPanel({
  promo,
  products,
  categories,
  onEdit,
  onDuplicate,
}: PromotionSubFormPanelProps) {
  const [subTab, setSubTab] = useState<SubTab>('orders');
  const [orders, setOrders] = useState<PromotionAppliedOrderDto[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState('');
  const [orderSearch, setOrderSearch] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  // Simulator state
  const [simSubtotal, setSimSubtotal] = useState('800000');
  const [simQty, setSimQty] = useState('2');
  const [simLoading, setSimLoading] = useState(false);
  const [simError, setSimError] = useState('');
  const [simResult, setSimResult] = useState<PricingPreviewDto | null>(null);

  useEffect(() => {
    setOrderSearch('');
    setSimResult(null);
    setSimError('');
    setCopiedCode(false);

    if (!promo?.backendId) {
      setOrders([]);
      setOrdersLoading(false);
      setOrdersError('');
      return;
    }

    let cancelled = false;
    setOrdersLoading(true);
    setOrdersError('');
    listPromotionAppliedOrders(promo.backendId)
      .then((rows) => {
        if (!cancelled) setOrders(rows);
      })
      .catch(() => {
        if (!cancelled) {
          setOrders([]);
          setOrdersError('Không tải được danh sách hóa đơn đã áp dụng.');
        }
      })
      .finally(() => {
        if (!cancelled) setOrdersLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [promo?.id, promo?.backendId]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter(
      (o) =>
        o.orderReference.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        (o.employeeName || '').toLowerCase().includes(q),
    );
  }, [orders, orderSearch]);

  const orderStats = useMemo(() => {
    const totalDiscount = orders.reduce((s, o) => s + Number(o.discountAmount || 0), 0);
    const totalRevenue = orders.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
    return {
      count: orders.length,
      totalDiscount,
      totalRevenue,
    };
  }, [orders]);

  const matchingProducts = useMemo(() => {
    if (!promo || promo.kind !== 'PRODUCT') return [];
    if (promo.productScope === 'ALL') return products.slice(0, 12);
    if (promo.productScope === 'CATEGORIES') {
      const catSet = new Set(promo.categoryIds);
      return products.filter((p) => p.categoryId != null && catSet.has(p.categoryId)).slice(0, 12);
    }
    const prodSet = new Set(promo.productIds);
    return products.filter((p) => prodSet.has(p.id)).slice(0, 12);
  }, [promo, products]);

  const categoryNameMap = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);

  const handleCopy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      // ignore
    }
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const runSimulation = async () => {
    if (!promo) return;
    const subtotalNum = Number(simSubtotal);
    const qtyNum = Math.max(1, Number(simQty) || 1);
    if (!Number.isFinite(subtotalNum) || subtotalNum <= 0) {
      setSimError('Nhập giá trị tạm tính lớn hơn 0.');
      return;
    }
    setSimLoading(true);
    setSimError('');
    try {
      const res = await previewPricing({
        subtotal: subtotalNum,
        totalQuantity: qtyNum,
        discountCode: promo.voucherCode || promo.code || undefined,
      });
      setSimResult(res);
    } catch (err: any) {
      setSimResult(null);
      setSimError(err?.response?.data?.message || 'Không thể chạy mô phỏng ưu đãi.');
    } finally {
      setSimLoading(false);
    }
  };

  if (!promo) {
    return (
      <section
        data-testid="promotion-subform-panel"
        aria-label="Chi tiết khuyến mãi (Sub Form)"
        className="rounded-2xl border border-[#E2E4DC] bg-white p-8 text-center"
      >
        <p className="text-sm font-semibold text-[#111310]">Chưa chọn chương trình khuyến mãi</p>
        <p className="mt-1 text-xs text-[#5E625A]">
          Nhấn vào một dòng ở danh sách bên trái (Main Form) để xem hóa đơn đã áp dụng, quy tắc phạm vi và thử tính ưu đãi.
        </p>
      </section>
    );
  }

  const status = derivePromoStatus(promo);
  const statusMeta = STATUS_META[status];
  const kindMeta = KIND_META[promo.kind];
  const hasLimit = promo.usageLimit != null && promo.usageLimit > 0;
  const usageRatio = hasLimit ? `${promo.usedCount}/${promo.usageLimit}` : `${promo.usedCount} / ∞`;
  const displayCode = promo.voucherCode || promo.code;

  return (
    <section
      data-testid="promotion-subform-panel"
      aria-label="Chi tiết khuyến mãi (Sub Form)"
      className="rounded-2xl border border-[#E2E4DC] bg-white overflow-hidden"
    >
      {/* Header */}
      <div className="border-b border-[#EDEEE8] bg-[#FAFBF8] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-[#171B16] px-2 py-0.5 text-[10px] font-bold tracking-wider text-[#D7FF3F]">
              SUB FORM
            </span>
            <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${kindMeta.badgeClass}`}>
              {kindMeta.shortLabel}
            </span>
            <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusMeta.badgeClass}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
              {statusMeta.label}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onEdit(promo)}
              className="h-8 rounded-lg border border-[#DADCD3] bg-white px-2.5 text-xs font-semibold text-[#111310] hover:bg-[#F5F5F0]"
            >
              Chỉnh sửa
            </button>
            <button
              type="button"
              onClick={() => onDuplicate(promo)}
              className="h-8 rounded-lg border border-[#DADCD3] bg-white px-2.5 text-xs font-medium text-[#5E625A] hover:bg-[#F5F5F0]"
            >
              Nhân bản
            </button>
          </div>
        </div>

        <h2 className="mt-2.5 text-base font-bold text-[#111310] leading-snug">{promo.name}</h2>
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[#5E625A]">
          {displayCode && (
            <span className="inline-flex items-center gap-1 rounded-md border border-orange-200 bg-orange-50 px-2 py-0.5 font-mono text-[11px] font-bold text-orange-800">
              {displayCode}
              <button
                type="button"
                onClick={() => handleCopy(displayCode)}
                className="ml-0.5 rounded px-1 text-[10px] font-semibold text-orange-700 hover:bg-orange-100"
              >
                {copiedCode ? 'Đã chép' : 'Copy'}
              </button>
            </span>
          )}
          <span>{buildDiscountSummary(promo)}</span>
        </div>

        {/* 4 Mini KPIs */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border border-[#E5E7DF] bg-white p-2.5">
            <p className="text-[11px] text-[#5E625A]">Đơn áp dụng</p>
            <p className="mt-1 text-base font-bold text-[#111310] tabular-nums">{orderStats.count}</p>
          </div>
          <div className="rounded-xl border border-[#E5E7DF] bg-white p-2.5">
            <p className="text-[11px] text-[#5E625A]">Tổng đã giảm</p>
            <p className="mt-1 text-sm font-bold text-[#B23732] tabular-nums">{formatVnd(orderStats.totalDiscount)}</p>
          </div>
          <div className="rounded-xl border border-[#E5E7DF] bg-white p-2.5">
            <p className="text-[11px] text-[#5E625A]">Doanh thu mang lại</p>
            <p className="mt-1 text-sm font-bold text-[#14532D] tabular-nums">{formatVnd(orderStats.totalRevenue)}</p>
          </div>
          <div className="rounded-xl border border-[#E5E7DF] bg-white p-2.5">
            <p className="text-[11px] text-[#5E625A]">Lượt sử dụng</p>
            <p className="mt-1 text-sm font-bold text-[#111310] tabular-nums">{usageRatio}</p>
          </div>
        </div>
      </div>

      {/* 3 Sub-Tabs */}
      <div role="tablist" aria-label="Chi tiết chương trình khuyến mãi" className="flex border-b border-[#EDEEE8] bg-white px-4">
        {(
          [
            { key: 'orders', label: `Hóa đơn đã áp dụng (${orders.length})` },
            { key: 'rules', label: 'Quy tắc & Phạm vi' },
            { key: 'simulator', label: 'Thử tính ưu đãi' },
          ] as const
        ).map((t) => {
          const active = subTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubTab(t.key)}
              className={`whitespace-nowrap border-b-2 px-3 py-3 text-xs font-semibold transition-colors ${
                active
                  ? 'border-[#14532D] text-[#14532D]'
                  : 'border-transparent text-[#5E625A] hover:text-[#111310]'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="p-4 sm:p-5">
        {/* TAB 1: HÓA ĐƠN ĐÃ ÁP DỤNG */}
        {subTab === 'orders' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <input
                type="search"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Tìm mã HĐ, khách hàng, thu ngân..."
                className="h-9 w-full rounded-xl border border-[#DADCD3] bg-white px-3 text-xs text-[#111310] placeholder:text-[#8A8E85] focus:border-[#14532D] focus:outline-none"
              />
            </div>

            {ordersLoading ? (
              <p className="py-8 text-center text-xs text-[#5E625A]">Đang tải danh sách hóa đơn...</p>
            ) : ordersError ? (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {ordersError}
              </p>
            ) : filteredOrders.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#DADCD3] bg-[#FAFBF8] py-8 px-4 text-center">
                <p className="text-xs font-semibold text-[#111310]">Chưa có hóa đơn nào áp dụng chương trình này</p>
                <p className="mt-1 text-[11px] text-[#5E625A]">
                  Khi khách hàng mua tại POS hoặc Shop Online có áp dụng mã/chương trình này, hóa đơn sẽ hiện tại đây.
                </p>
              </div>
            ) : (
              <div className="max-h-[420px] overflow-auto rounded-xl border border-[#E5E7DF]">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="sticky top-0 bg-[#F2F5EA] text-[#37422C]">
                    <tr>
                      <th className="py-2.5 px-3 font-bold">Mã HĐ &amp; Ngày</th>
                      <th className="py-2.5 px-2 font-bold">Khách hàng</th>
                      <th className="py-2.5 px-2 text-right font-bold">Đã giảm</th>
                      <th className="py-2.5 px-3 text-right font-bold">Thực thu</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDEEE8]">
                    {filteredOrders.map((o) => (
                      <tr key={o.orderId} className="hover:bg-[#FAFBF8]">
                        <td className="py-2.5 px-3">
                          <p className="font-mono font-bold text-[#111310]">{o.orderReference}</p>
                          <p className="mt-0.5 text-[11px] text-[#5E625A]">{formatIsoDate(o.paidAt)}</p>
                        </td>
                        <td className="py-2.5 px-2">
                          <p className="font-medium text-[#111310]">{o.customerName}</p>
                          <p className="mt-0.5 text-[11px] text-[#5E625A]">{o.employeeName}</p>
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono font-semibold text-[#B23732] tabular-nums whitespace-nowrap">
                          -{formatVnd(o.discountAmount)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-[#14532D] tabular-nums whitespace-nowrap">
                          {formatVnd(o.totalAmount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="sticky bottom-0 border-t-2 border-[#C9D6B0] bg-[#F1F9DC] font-bold">
                    <tr>
                      <td colSpan={2} className="py-2.5 px-3 text-[#111310]">
                        Tổng ({filteredOrders.length} HĐ)
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono text-[#B23732] tabular-nums whitespace-nowrap">
                        -{formatVnd(filteredOrders.reduce((s, o) => s + Number(o.discountAmount || 0), 0))}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-[#14532D] tabular-nums whitespace-nowrap">
                        {formatVnd(filteredOrders.reduce((s, o) => s + Number(o.totalAmount || 0), 0))}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: QUY TẮC & PHẠM VI ÁP DỤNG */}
        {subTab === 'rules' && (
          <div className="space-y-4 text-xs">
            {/* Thông tin thời gian & đối tượng */}
            <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#E5E7DF] bg-[#FAFBF8] p-3.5 sm:grid-cols-2">
              <div>
                <p className="text-[11px] text-[#5E625A]">Thời gian hiệu lực</p>
                <p className="mt-0.5 font-semibold text-[#111310] tabular-nums">
                  {formatDateTimeDisplay(promo.startAt)} → {formatDateTimeDisplay(promo.endAt)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#5E625A]">Đối tượng &amp; Giới hạn/khách</p>
                <p className="mt-0.5 font-semibold text-[#111310]">
                  {AUDIENCE_LABELS[promo.targetAudience]} ·{' '}
                  {promo.perCustomerLimit ? `Tối đa ${promo.perCustomerLimit} lần/khách` : 'Không giới hạn/khách'}
                </p>
              </div>
            </div>

            {/* Chi tiết động theo loại hình */}
            {promo.kind === 'PRODUCT' && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-bold text-[#111310]">
                    Phạm vi áp dụng:{' '}
                    <span className="text-blue-700">
                      {promo.productScope === 'ALL'
                        ? 'Tất cả sản phẩm'
                        : promo.productScope === 'CATEGORIES'
                          ? `Danh mục (${promo.categoryIds.map((id) => categoryNameMap.get(id) || `#${id}`).join(', ') || 'Chưa chọn'})`
                          : `${promo.productIds.length} sản phẩm chọn lọc`}
                    </span>
                  </h3>
                </div>
                {matchingProducts.length > 0 ? (
                  <div className="max-h-[240px] overflow-auto rounded-xl border border-[#E5E7DF]">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="sticky top-0 bg-[#F2F5EA] text-[#37422C]">
                        <tr>
                          <th className="py-2 px-3 font-bold">Sản phẩm áp dụng</th>
                          <th className="py-2 px-2 text-right font-bold">Giá gốc</th>
                          <th className="py-2 px-3 text-right font-bold">Giá sau giảm</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EDEEE8]">
                        {matchingProducts.map((p) => {
                          const after = calcDiscountedProductPrice(promo, Number(p.sellPrice));
                          return (
                            <tr key={p.id}>
                              <td className="py-2 px-3 font-medium text-[#111310]">{p.name}</td>
                              <td className="py-2 px-2 text-right font-mono text-[#8A8E85] line-through tabular-nums whitespace-nowrap">
                                {formatVnd(Number(p.sellPrice))}
                              </td>
                              <td className="py-2 px-3 text-right font-mono font-bold text-[#14532D] tabular-nums whitespace-nowrap">
                                {formatVnd(after)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-[#5E625A]">Không có sản phẩm khớp với phạm vi cấu hình.</p>
                )}
              </div>
            )}

            {promo.kind === 'ORDER_TOTAL' && (
              <div className="space-y-2">
                <h3 className="font-bold text-[#111310]">Các bậc giảm giá theo tổng đơn</h3>
                {promo.orderTiers.length > 0 ? (
                  <div className="overflow-hidden rounded-xl border border-[#E5E7DF]">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-[#F2F5EA] text-[#37422C]">
                        <tr>
                          <th className="py-2 px-3 font-bold">Bậc</th>
                          <th className="py-2 px-3 text-right font-bold">Đơn hàng tối thiểu</th>
                          <th className="py-2 px-3 text-right font-bold">Mức giảm</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EDEEE8]">
                        {promo.orderTiers.map((t, i) => (
                          <tr key={i}>
                            <td className="py-2 px-3 font-semibold text-purple-700">Bậc {i + 1}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">{formatVnd(t.minAmount)}</td>
                            <td className="py-2 px-3 text-right font-mono font-bold text-[#14532D] tabular-nums">
                              -{formatVnd(t.discountAmount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-[#5E625A]">{buildDiscountSummary(promo)}</p>
                )}
              </div>
            )}

            {promo.kind === 'VOUCHER' && (
              <div className="rounded-xl border border-orange-200 bg-orange-50/50 p-3.5 space-y-1.5">
                <h3 className="font-bold text-orange-900">Điều kiện sử dụng Voucher</h3>
                <p className="text-[#111310]">
                  • Giá trị ưu đãi:{' '}
                  <strong>
                    {promo.voucherDiscountMode === 'PERCENT'
                      ? `Giảm ${promo.voucherDiscountValue}%`
                      : `Giảm thẳng ${formatVnd(promo.voucherDiscountValue)}`}
                  </strong>
                  {promo.voucherMaxDiscount ? ` (tối đa ${formatVnd(promo.voucherMaxDiscount)})` : ''}
                </p>
                <p className="text-[#111310]">
                  • Đơn hàng tối thiểu:{' '}
                  <strong>{promo.voucherMinOrderAmount > 0 ? formatVnd(promo.voucherMinOrderAmount) : 'Không yêu cầu'}</strong>
                </p>
              </div>
            )}

            {/* Quy tắc cộng dồn */}
            <div className="space-y-2">
              <h3 className="font-bold text-[#111310]">Quy tắc cộng dồn (Stacking Rules)</h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {(
                  [
                    ['KM sản phẩm khác', promo.stacking.withProductPromo],
                    ['KM tổng đơn', promo.stacking.withOrderPromo],
                    ['Mã voucher khác', promo.stacking.withOtherVoucher],
                  ] as const
                ).map(([label, allowed]) => (
                  <div
                    key={label}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 font-medium ${
                      allowed
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-stone-200 bg-stone-50 text-stone-500'
                    }`}
                  >
                    <span className="font-bold">{allowed ? '✓' : '✕'}</span>
                    <span>{label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: THỬ TÍNH ƯU ĐÃI NHANH */}
        {subTab === 'simulator' && (
          <div className="space-y-4 text-xs">
            <p className="text-[#5E625A]">
              Mô phỏng trực tiếp bằng bộ máy tính giá backend (<code className="rounded bg-[#F2F5EA] px-1 py-0.5 text-[11px]">POST /api/promotions/preview</code>) để kiểm tra mức giảm trước khi tư vấn khách.
            </p>

            <div className="flex flex-wrap gap-1.5">
              {[300000, 800000, 1500000, 3000000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setSimSubtotal(String(preset))}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    Number(simSubtotal) === preset
                      ? 'border-[#14532D] bg-[#14532D] text-white'
                      : 'border-[#DADCD3] bg-white text-[#111310] hover:bg-[#F5F5F0]'
                  }`}
                >
                  {formatVnd(preset)}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 font-medium text-[#111310]">
                Tạm tính giỏ hàng (VNĐ)
                <input
                  type="number"
                  min={0}
                  step={50000}
                  value={simSubtotal}
                  onChange={(e) => setSimSubtotal(e.target.value)}
                  className="h-9 rounded-xl border border-[#DADCD3] bg-white px-3 font-mono text-xs focus:border-[#14532D] focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1 font-medium text-[#111310]">
                Tổng số lượng SP
                <input
                  type="number"
                  min={1}
                  value={simQty}
                  onChange={(e) => setSimQty(e.target.value)}
                  className="h-9 rounded-xl border border-[#DADCD3] bg-white px-3 font-mono text-xs focus:border-[#14532D] focus:outline-none"
                />
              </label>
            </div>

            <button
              type="button"
              disabled={simLoading}
              onClick={runSimulation}
              className="h-9 w-full rounded-xl bg-[#14532D] px-4 text-xs font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
            >
              {simLoading ? 'Đang tính thử...' : 'Tính thử ưu đãi ngay'}
            </button>

            {simError && (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-700">
                {simError}
              </p>
            )}

            {simResult && (
              <div
                data-testid="promotion-sim-result"
                className="rounded-xl border border-[#C9D6B0] bg-[#F6FAEC] p-4 space-y-2.5"
              >
                <div className="flex justify-between">
                  <span className="text-[#5E625A]">Giá gốc giỏ hàng</span>
                  <span className="font-mono font-semibold text-[#111310]">{formatVnd(simResult.originalAmount)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#5E625A]">Tổng tiền được giảm</span>
                  <span className="font-mono font-bold text-[#B23732]">-{formatVnd(simResult.totalDiscount)}</span>
                </div>
                <div className="flex justify-between border-t border-[#D7E3BE] pt-2 text-sm">
                  <span className="font-bold text-[#111310]">Khách cần thanh toán</span>
                  <span className="font-mono font-bold text-[#14532D]">{formatVnd(simResult.finalAmount)}</span>
                </div>
                {simResult.breakdown?.length > 0 ? (
                  <div className="pt-1 space-y-1 border-t border-[#E3ECCF]">
                    <p className="text-[11px] font-semibold text-[#37422C]">Chi tiết các lớp giảm áp dụng:</p>
                    {simResult.breakdown.map((b, i) => (
                      <div key={i} className="flex justify-between text-[11px]">
                        <span className="text-[#5E625A]">
                          • {b.label} ({b.code})
                        </span>
                        <span className="font-mono font-semibold text-[#B23732]">-{formatVnd(b.amount)}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-[#5E625A]">
                    Không có ưu đãi nào kích hoạt với mức tạm tính này (có thể chưa đạt giá trị tối thiểu hoặc chương trình đang tạm dừng).
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
