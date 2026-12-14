'use client';

import { useEffect, useMemo, useState } from 'react';
import type { CategoryDto, ProductDto } from '@/lib/retailApi';
import PromotionSubFormPanel from './PromotionSubFormPanel';
import {
  AUDIENCE_LABELS,
  type CampaignKind,
  KIND_META,
  type PromoStatus,
  type PromotionCampaign,
  STATUS_META,
  buildDiscountSummary,
  derivePromoStatus,
  formatVnd,
} from './promotionTypes';

interface PromotionListViewProps {
  promotions: PromotionCampaign[];
  products: ProductDto[];
  categories: CategoryDto[];
  loading?: boolean;
  onCreateNew: () => void;
  onEdit: (promo: PromotionCampaign) => void;
  onDuplicate: (promo: PromotionCampaign) => void;
  onDelete: (id: string) => void;
  onToggleEnable: (id: string) => void;
}

type KindTab = 'ALL' | CampaignKind;
type StatusFilter = 'ALL' | PromoStatus;

export default function PromotionListView({
  promotions,
  products,
  categories,
  loading = false,
  onCreateNew,
  onEdit,
  onDuplicate,
  onDelete,
  onToggleEnable,
}: PromotionListViewProps) {
  const [kindTab, setKindTab] = useState<KindTab>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeletePromo, setConfirmDeletePromo] = useState<PromotionCampaign | null>(null);
  const [selectedPromoId, setSelectedPromoId] = useState<string | null>(null);

  const enriched = useMemo(() => {
    const now = new Date();
    return promotions.map((p) => ({
      promo: p,
      status: derivePromoStatus(p, now),
      summary: buildDiscountSummary(p),
    }));
  }, [promotions]);

  const kpis = useMemo(() => {
    const activeCount = enriched.filter((e) => e.status === 'ACTIVE').length;
    const upcomingCount = enriched.filter((e) => e.status === 'UPCOMING').length;
    const totalUsedInList = enriched.reduce((sum, e) => sum + e.promo.usedCount, 0);
    const estimatedBudget = enriched.reduce((sum, e) => {
      if (e.promo.usedCount <= 0) return sum;
      const avgPerUse =
        e.promo.kind === 'VOUCHER' && e.promo.voucherDiscountMode === 'FIXED'
          ? e.promo.voucherDiscountValue
          : e.promo.kind === 'PRODUCT' && e.promo.productDiscountMode === 'FIXED'
            ? e.promo.productDiscountValue
            : 50_000;
      return sum + e.promo.usedCount * avgPerUse;
    }, 0);

    return {
      displayActive: activeCount,
      displayUpcoming: upcomingCount,
      displayMonthUses: totalUsedInList,
      displayBudget: estimatedBudget,
    };
  }, [enriched]);

  const countsByKind = useMemo(() => {
    return {
      ALL: promotions.length,
      PRODUCT: promotions.filter((p) => p.kind === 'PRODUCT').length,
      ORDER_TOTAL: promotions.filter((p) => p.kind === 'ORDER_TOTAL').length,
      VOUCHER: promotions.filter((p) => p.kind === 'VOUCHER').length,
    };
  }, [promotions]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enriched.filter(({ promo, status }) => {
      if (kindTab !== 'ALL' && promo.kind !== kindTab) return false;
      if (statusFilter !== 'ALL' && status !== statusFilter) return false;
      if (q) {
        const matchName = promo.name.toLowerCase().includes(q);
        const matchCode = (promo.voucherCode || promo.code || '').toLowerCase().includes(q);
        if (!matchName && !matchCode) return false;
      }
      return true;
    });
  }, [enriched, kindTab, statusFilter, searchQuery]);

  useEffect(() => {
    if (filteredRows.length === 0) {
      setSelectedPromoId(null);
      return;
    }
    const exists = filteredRows.some((r) => r.promo.id === selectedPromoId);
    if (!exists) {
      setSelectedPromoId(filteredRows[0].promo.id);
    }
  }, [filteredRows, selectedPromoId]);

  const selectedPromo = useMemo(
    () => filteredRows.find((r) => r.promo.id === selectedPromoId)?.promo ?? null,
    [filteredRows, selectedPromoId],
  );

  const handleCopyCode = async (id: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      // Fallback im lặng nếu trình duyệt chặn clipboard API
    }
    setCopiedId(id);
    setTimeout(() => {
      setCopiedId((prev) => (prev === id ? null : prev));
    }, 1800);
  };

  const tabs: { key: KindTab; label: string }[] = [
    { key: 'ALL', label: 'Tất cả' },
    { key: 'PRODUCT', label: 'Theo sản phẩm' },
    { key: 'ORDER_TOTAL', label: 'Theo tổng đơn' },
    { key: 'VOUCHER', label: 'Voucher riêng' },
  ];

  return (
    <div className="min-h-screen bg-[#F5F5F0]">
      {/* Header */}
      <header className="bg-white border-b border-[#DADCD3] px-4 sm:px-8 py-5">
        <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#111310]">
              Quản lý Khuyến mãi
            </h1>
            <p className="text-sm text-[#5E625A] mt-1">
              Thiết lập và theo dõi chương trình giảm giá theo sản phẩm, bậc thang tổng đơn và mã voucher riêng.
            </p>
          </div>
          <button
            type="button"
            onClick={onCreateNew}
            className="inline-flex items-center justify-center h-11 px-5 rounded-xl bg-[#14532D] hover:bg-[#166534] active:bg-[#052E16] text-white text-sm font-semibold shadow-sm transition-colors shrink-0"
          >
            + Tạo khuyến mãi
          </button>
        </div>
      </header>

      <main className="max-w-[1440px] mx-auto p-4 sm:p-8 space-y-6">
        {/* 4 KPI Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4" aria-label="Thống kê khuyến mãi">
          <div className="rounded-2xl border border-[#E2E4DC] bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#5E625A]">Đang hoạt động</span>
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
            </div>
            <p className="mt-3 text-3xl font-bold text-[#111310] tabular-nums">
              {kpis.displayActive}
            </p>
            <p className="mt-1 text-xs text-emerald-700 font-medium">Chương trình đang áp dụng</p>
          </div>

          <div className="rounded-2xl border border-[#E2E4DC] bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#5E625A]">Sắp diễn ra</span>
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="4" width="18" height="18" rx="2" />
                  <path d="M16 2v4M8 2v4M3 10h18" />
                </svg>
              </span>
            </div>
            <p className="mt-3 text-3xl font-bold text-[#111310] tabular-nums">
              {kpis.displayUpcoming}
            </p>
            <p className="mt-1 text-xs text-sky-700 font-medium">Đã lên lịch mở bán</p>
          </div>

          <div className="rounded-2xl border border-[#E2E4DC] bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#5E625A]">Lượt dùng tháng này</span>
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-purple-50 text-purple-700">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />
                </svg>
              </span>
            </div>
            <p className="mt-3 text-3xl font-bold text-[#111310] tabular-nums">
              {new Intl.NumberFormat('vi-VN').format(kpis.displayMonthUses)}
            </p>
            <p className="mt-1 text-xs text-[#5E625A]">Lượt áp dụng tại POS &amp; Online</p>
          </div>

          <div className="rounded-2xl border border-[#E2E4DC] bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#5E625A]">Ngân sách đã giảm</span>
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-orange-50 text-orange-700">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M12 1v22M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
            </div>
            <p className="mt-3 text-3xl font-bold text-[#111310] tabular-nums">
              {formatVnd(kpis.displayBudget)}
            </p>
            <p className="mt-1 text-xs text-[#5E625A]">Tổng chiết khấu đã kích hoạt</p>
          </div>
        </section>

        {/* Main-Sub Form 2-Column Layout (55% Main / 45% Sub on Desktop) */}
        <div
          data-testid="promotions-main-sub-layout"
          className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,55fr)_minmax(0,45fr)] lg:items-start"
        >
          {/* MAIN FORM (Left 55%) */}
          <section
            data-testid="promotion-mainform-panel"
            aria-label="Danh sách khuyến mãi (Main Form)"
            className="rounded-2xl border border-[#E2E4DC] bg-white overflow-hidden"
          >
            <div className="px-4 sm:px-5 pt-4 pb-3.5 border-b border-[#EDEEE8] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded-md bg-[#14532D] px-2 py-0.5 text-[10px] font-bold tracking-wider text-white">
                    MAIN FORM
                  </span>
                  <h2 className="text-sm font-bold text-[#111310]">
                    Danh sách chương trình ({filteredRows.length})
                  </h2>
                </div>
                <span className="text-[11px] text-[#5E625A]">Chọn 1 dòng để xem chi tiết bên phải</span>
              </div>

              {/* Tabs */}
              <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Phân loại khuyến mãi">
                {tabs.map((tab) => {
                  const active = kindTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setKindTab(tab.key)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-[#14532D] text-white shadow-sm'
                          : 'bg-[#F5F5F0] text-[#5E625A] hover:text-[#111310] hover:bg-[#EAECE4]'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[11px] tabular-nums ${
                          active ? 'bg-white/20 text-white' : 'bg-white text-[#5E625A]'
                        }`}
                      >
                        {countsByKind[tab.key]}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Search & Status Dropdown */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <div className="relative flex-1">
                  <svg
                    className="w-4 h-4 text-[#8A8E85] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <circle cx="11" cy="11" r="8" />
                    <path d="M21 21l-4.35-4.35" strokeLinecap="round" />
                  </svg>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm theo tên hoặc mã voucher..."
                    aria-label="Tìm theo tên hoặc mã voucher"
                    className="h-9 w-full rounded-xl border border-[#DADCD3] bg-white pl-9 pr-8 text-xs text-[#111310] placeholder:text-[#8A8E85] focus:outline-none focus:border-[#14532D] focus:ring-2 focus:ring-[#14532D]/15"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Xóa từ khóa"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-[#8A8E85] hover:text-[#111310]"
                    >
                      ✕
                    </button>
                  )}
                </div>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                  aria-label="Lọc theo trạng thái"
                  className="h-9 rounded-xl border border-[#DADCD3] bg-white px-3 text-xs font-medium text-[#111310] focus:outline-none focus:border-[#14532D] focus:ring-2 focus:ring-[#14532D]/15"
                >
                  <option value="ALL">Tất cả trạng thái</option>
                  <option value="ACTIVE">Đang chạy</option>
                  <option value="PAUSED">Tạm dừng</option>
                  <option value="UPCOMING">Sắp diễn ra</option>
                  <option value="ENDED">Đã kết thúc</option>
                </select>
              </div>
            </div>

            {/* Compact Master Data Table */}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] lg:min-w-0 text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8F9F5] border-b border-[#E2E4DC] text-[11px] font-semibold text-[#5E625A]">
                    <th className="py-3 pl-4 pr-2">Chương trình &amp; Loại</th>
                    <th className="py-3 px-2">Ưu đãi &amp; Tiến độ</th>
                    <th className="py-3 px-2">Trạng thái</th>
                    <th className="py-3 pl-2 pr-4 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDEEE8] text-xs">
                  {loading && promotions.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-12 px-5 text-center text-sm text-[#5E625A]">
                        Đang tải danh sách khuyến mãi...
                      </td>
                    </tr>
                  ) : filteredRows.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-12 px-5 text-center">
                        <p className="text-sm font-semibold text-[#111310]">
                          Không tìm thấy chương trình khuyến mãi phù hợp
                        </p>
                        <p className="text-xs text-[#5E625A] mt-1">
                          Thử thay đổi bộ lọc trạng thái, tab loại hình hoặc bấm &quot;+ Tạo khuyến mãi&quot; để thêm mới.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    filteredRows.map(({ promo, status, summary }) => {
                      const kindMeta = KIND_META[promo.kind];
                      const statusMeta = STATUS_META[status];
                      const hasLimit = promo.usageLimit != null && promo.usageLimit > 0;
                      const usagePct = hasLimit
                        ? Math.min(100, Math.round((promo.usedCount / promo.usageLimit!) * 100))
                        : 0;
                      const isEnded = status === 'ENDED';
                      const isSelected = promo.id === selectedPromo?.id;

                      return (
                        <tr
                          key={promo.id}
                          onClick={() => setSelectedPromoId(promo.id)}
                          aria-selected={isSelected}
                          className={`cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-[#F1F9DC]/70 shadow-[inset_4px_0_0_0_#14532D]'
                              : 'hover:bg-[#FAFBF8]'
                          }`}
                        >
                          {/* Tên & Loại & Mã */}
                          <td className="py-3.5 pl-4 pr-2 max-w-[235px]">
                            <p className="font-semibold text-[#111310] leading-snug">{promo.name}</p>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${kindMeta.badgeClass}`}
                              >
                                {kindMeta.shortLabel}
                              </span>
                              {promo.kind === 'VOUCHER' && promo.voucherCode && (
                                <span className="inline-flex items-center gap-1 rounded-md border border-orange-200 bg-orange-50 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-orange-800">
                                  <span>{promo.voucherCode}</span>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleCopyCode(promo.id, promo.voucherCode!);
                                    }}
                                    title="Sao chép mã voucher"
                                    className="rounded px-0.5 text-[10px] font-medium text-orange-700 hover:bg-orange-100"
                                  >
                                    {copiedId === promo.id ? '✓' : '⧉'}
                                  </button>
                                </span>
                              )}
                              <span className="text-[11px] text-[#5E625A]">
                                {AUDIENCE_LABELS[promo.targetAudience]}
                              </span>
                            </div>
                          </td>

                          {/* Ưu đãi & Tiến độ */}
                          <td className="py-3.5 px-2 max-w-[185px]">
                            <p className="font-medium text-[#111310] leading-snug line-clamp-2">{summary}</p>
                            <div className="mt-1.5">
                              <div className="flex items-center justify-between text-[10px] tabular-nums mb-1 text-[#5E625A]">
                                <span>
                                  <strong className="text-[#111310]">{promo.usedCount.toLocaleString('vi-VN')}</strong>
                                  {hasLimit ? ` / ${promo.usageLimit!.toLocaleString('vi-VN')}` : ' lượt'}
                                </span>
                                {hasLimit && <span>{usagePct}%</span>}
                              </div>
                              <div className="h-1.5 w-full rounded-full bg-[#EAECE4] overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all ${
                                    usagePct >= 90
                                      ? 'bg-rose-500'
                                      : usagePct >= 70
                                        ? 'bg-amber-500'
                                        : 'bg-[#14532D]'
                                  }`}
                                  style={{ width: `${hasLimit ? usagePct : promo.usedCount > 0 ? 35 : 0}%` }}
                                />
                              </div>
                            </div>
                          </td>

                          {/* Trạng thái + Toggle */}
                          <td className="py-3.5 px-2 whitespace-nowrap">
                            <div className="flex flex-col items-start gap-1.5">
                              <button
                                type="button"
                                role="switch"
                                aria-checked={promo.isEnabled && !isEnded}
                                aria-label={`Bật hoặc tắt ${promo.name}`}
                                disabled={isEnded}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleEnable(promo.id);
                                }}
                                title={
                                  isEnded
                                    ? 'Chương trình đã kết thúc, hãy Sửa thời gian để mở lại'
                                    : promo.isEnabled
                                      ? 'Nhấn để tạm dừng'
                                      : 'Nhấn để kích hoạt'
                                }
                                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-[#14532D]/30 disabled:opacity-40 disabled:cursor-not-allowed ${
                                  promo.isEnabled && !isEnded ? 'bg-[#14532D]' : 'bg-[#D0D3C8]'
                                }`}
                              >
                                <span
                                  className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-200 ${
                                    promo.isEnabled && !isEnded ? 'translate-x-4' : 'translate-x-0'
                                  }`}
                                />
                              </button>
                              <span
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusMeta.badgeClass}`}
                              >
                                <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
                                {statusMeta.label}
                              </span>
                            </div>
                          </td>

                          {/* Thao tác */}
                          <td className="py-3.5 pl-2 pr-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onEdit(promo);
                                }}
                                className="h-7 px-2 rounded-lg border border-[#DADCD3] bg-white text-[11px] font-medium text-[#111310] hover:bg-[#F5F5F0]"
                              >
                                Sửa
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setConfirmDeletePromo(promo);
                                }}
                                className="h-7 px-2 rounded-lg border border-red-200 bg-white text-[11px] font-medium text-red-600 hover:bg-red-50"
                              >
                                Xóa
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* SUB FORM (Right 45%, Sticky on Desktop) */}
          <div className="lg:sticky lg:top-6 min-w-0">
            <PromotionSubFormPanel
              promo={selectedPromo}
              products={products}
              categories={categories}
              onEdit={onEdit}
              onDuplicate={onDuplicate}
            />
          </div>
        </div>
      </main>

      {/* Modal xác nhận xóa */}
      {confirmDeletePromo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-promo-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl border border-[#E2E4DC]">
            <h2 id="delete-promo-title" className="text-lg font-bold text-[#111310]">
              Xác nhận xóa khuyến mãi
            </h2>
            <p className="mt-2 text-sm text-[#5E625A]">
              Bạn có chắc muốn xóa chương trình <strong className="text-[#111310]">{confirmDeletePromo.name}</strong>? Hành động này không thể hoàn tác.
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeletePromo(null)}
                className="h-10 px-4 rounded-xl border border-[#DADCD3] text-sm font-medium text-[#111310] hover:bg-[#F5F5F0]"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  onDelete(confirmDeletePromo.id);
                  setConfirmDeletePromo(null);
                }}
                className="h-10 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-sm font-semibold text-white"
              >
                Xóa chương trình
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
