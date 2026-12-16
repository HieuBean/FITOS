'use client';

import { useMemo, useState } from 'react';
import type { CategoryDto, ProductDto } from '@/lib/retailApi';
import {
  AUDIENCE_LABELS,
  type CampaignKind,
  type ProductDiscountMode,
  type ProductScope,
  type PromotionFormState,
  type TargetAudience,
  type VoucherDiscountMode,
  buildAutoConditionSummary,
  formatDateTimeDisplay,
  formatShortVnd,
  formatVnd,
  generateRandomVoucherCode,
} from './promotionTypes';

interface PromotionFormViewProps {
  initialForm: PromotionFormState;
  categories: CategoryDto[];
  products: ProductDto[];
  submitting?: boolean;
  onBack: () => void;
  onSubmit: (form: PromotionFormState, mode: 'draft' | 'activate') => void;
}

const FALLBACK_CATEGORIES: CategoryDto[] = [
  { id: 1, name: 'Thực phẩm bổ sung', sortOrder: 1, isActive: true, productCount: 5 },
  { id: 2, name: 'Đồ uống & Điện giải', sortOrder: 2, isActive: true, productCount: 4 },
  { id: 3, name: 'Phụ kiện tập Gym', sortOrder: 3, isActive: true, productCount: 6 },
];

const FALLBACK_PRODUCTS: ProductDto[] = [
  {
    id: 1,
    sku: 'ACC-SHAKER-750',
    name: 'Bình lắc Shaker FITOS 750ml',
    unit: 'CAI',
    unitLabel: 'cái',
    costPrice: 45000,
    sellPrice: 89000,
    vatRate: 8,
    stockQuantity: 35,
    lowStockThreshold: 5,
    trackInventory: true,
    isActive: true,
    lowStock: false,
    outOfStock: false,
  },
  {
    id: 2,
    sku: 'ACC-GLOVE-M',
    name: 'Găng tay tập tạ ProGear',
    unit: 'DOI',
    unitLabel: 'đôi',
    costPrice: 95000,
    sellPrice: 185000,
    vatRate: 8,
    stockQuantity: 22,
    lowStockThreshold: 5,
    trackInventory: true,
    isActive: true,
    lowStock: false,
    outOfStock: false,
  },
  {
    id: 3,
    sku: 'ACC-BAND-SET',
    name: 'Dây kháng lực Mini Band',
    unit: 'BO',
    unitLabel: 'bộ',
    costPrice: 70000,
    sellPrice: 149000,
    vatRate: 8,
    stockQuantity: 18,
    lowStockThreshold: 5,
    trackInventory: true,
    isActive: true,
    lowStock: false,
    outOfStock: false,
  },
];

export default function PromotionFormView({
  initialForm,
  categories,
  products,
  submitting = false,
  onBack,
  onSubmit,
}: PromotionFormViewProps) {
  const [form, setForm] = useState<PromotionFormState>(initialForm);
  const [productQuery, setProductQuery] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const availableCategories = categories.length > 0 ? categories : FALLBACK_CATEGORIES;
  const availableProducts = products.length > 0 ? products : FALLBACK_PRODUCTS;

  const categoryMap = useMemo(() => {
    const map = new Map<number, string>();
    availableCategories.forEach((c) => map.set(c.id, c.name));
    return map;
  }, [availableCategories]);

  const productMap = useMemo(() => {
    const map = new Map<number, string>();
    availableProducts.forEach((p) => map.set(p.id, p.name));
    return map;
  }, [availableProducts]);

  const filteredProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    if (!q) return availableProducts;
    return availableProducts.filter(
      (p) => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q),
    );
  }, [availableProducts, productQuery]);

  const autoSummary = useMemo(
    () => buildAutoConditionSummary(form, categoryMap, productMap),
    [form, categoryMap, productMap],
  );

  const toggleArrayId = (key: 'categoryIds' | 'productIds', id: number) => {
    setForm((prev) => {
      const current = prev[key];
      const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
      return { ...prev, [key]: next };
    });
  };

  const addOrderTier = () => {
    setForm((prev) => {
      const last = prev.orderTiers[prev.orderTiers.length - 1];
      const nextMin = last ? (Number(last.minAmount) || 500000) + 500000 : 500000;
      const nextDisc = last ? (Number(last.discountAmount) || 50000) + 50000 : 50000;
      return {
        ...prev,
        orderTiers: [
          ...prev.orderTiers,
          {
            id: `tier-${Date.now()}-${prev.orderTiers.length + 1}`,
            minAmount: String(nextMin),
            discountAmount: String(nextDisc),
          },
        ],
      };
    });
  };

  const updateOrderTier = (tierId: string, field: 'minAmount' | 'discountAmount', value: string) => {
    setForm((prev) => ({
      ...prev,
      orderTiers: prev.orderTiers.map((t) => (t.id === tierId ? { ...t, [field]: value } : t)),
    }));
  };

  const removeOrderTier = (tierId: string) => {
    setForm((prev) => ({
      ...prev,
      orderTiers: prev.orderTiers.filter((t) => t.id !== tierId),
    }));
  };

  const validateAndSubmit = (mode: 'draft' | 'activate') => {
    setValidationError(null);

    if (!form.name.trim()) {
      setValidationError('Vui lòng nhập tên chương trình khuyến mãi.');
      return;
    }

    if (form.kind === 'VOUCHER') {
      const code = form.voucherCode.trim().toUpperCase();
      if (!code || !/^[A-Z0-9_-]{3,30}$/.test(code)) {
        setValidationError('Mã voucher phải từ 3–30 ký tự (chữ in hoa, số, dấu gạch ngang hoặc gạch dưới).');
        return;
      }
      const val = Number(form.voucherDiscountValue);
      if (!Number.isFinite(val) || val <= 0) {
        setValidationError('Giá trị giảm của voucher phải lớn hơn 0.');
        return;
      }
      if (form.voucherDiscountMode === 'PERCENT' && val > 100) {
        setValidationError('Phần trăm giảm giá của voucher không được vượt quá 100%.');
        return;
      }
    }

    if (form.kind === 'PRODUCT') {
      const val = Number(form.productDiscountValue);
      if (!Number.isFinite(val) || val <= 0) {
        setValidationError('Giá trị giảm cho sản phẩm phải lớn hơn 0.');
        return;
      }
      if (form.productDiscountMode === 'PERCENT' && val > 100) {
        setValidationError('Phần trăm giảm giá sản phẩm không được vượt quá 100%.');
        return;
      }
      if (form.productScope === 'CATEGORIES' && form.categoryIds.length === 0) {
        setValidationError('Vui lòng chọn ít nhất 1 danh mục áp dụng.');
        return;
      }
      if (form.productScope === 'PRODUCTS' && form.productIds.length === 0) {
        setValidationError('Vui lòng chọn ít nhất 1 sản phẩm áp dụng.');
        return;
      }
    }

    if (form.kind === 'ORDER_TOTAL') {
      const validTiers = form.orderTiers.filter(
        (t) => Number(t.minAmount) > 0 && Number(t.discountAmount) > 0,
      );
      if (validTiers.length === 0) {
        setValidationError('Vui lòng thiết lập ít nhất 1 bậc giảm hợp lệ (Đơn từ > 0 và Giảm > 0).');
        return;
      }
    }

    if (form.startAt && form.endAt && new Date(form.startAt) >= new Date(form.endAt)) {
      setValidationError('Thời gian kết thúc phải sau thời gian bắt đầu.');
      return;
    }

    onSubmit(
      {
        ...form,
        name: form.name.trim(),
        voucherCode: form.voucherCode.trim().toUpperCase(),
      },
      mode,
    );
  };

  const kindCards: {
    value: CampaignKind;
    title: string;
    subtitle: string;
    accentRing: string;
    icon: JSX.Element;
  }[] = [
    {
      value: 'PRODUCT',
      title: 'Theo sản phẩm',
      subtitle: 'Tự động giảm giá trên từng món/danh mục',
      accentRing: 'border-blue-600 bg-blue-50/60',
      icon: (
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z" />
          <line x1="7" y1="7" x2="7.01" y2="7" />
        </svg>
      ),
    },
    {
      value: 'ORDER_TOTAL',
      title: 'Theo tổng tiền đơn',
      subtitle: 'Tự động giảm khi đạt ngưỡng giỏ hàng',
      accentRing: 'border-purple-600 bg-purple-50/60',
      icon: (
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="9" cy="21" r="1" />
          <circle cx="20" cy="21" r="1" />
          <path d="M1 1h4l2.68 13.39a2 2 0 002 1.61h9.72a2 2 0 002-1.61L23 6H6" />
        </svg>
      ),
    },
    {
      value: 'VOUCHER',
      title: 'Voucher riêng',
      subtitle: 'Khách nhập mã hoặc lưu mã để áp dụng',
      accentRing: 'border-orange-500 bg-orange-50/70',
      icon: (
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M2 9a3 3 0 010 6v2a2 2 0 002 2h16a2 2 0 002-2v-2a3 3 0 010-6V7a2 2 0 00-2-2H4a2 2 0 00-2 2v2z" />
          <path d="M13 5v2M13 17v2M13 11v2" strokeLinecap="round" />
        </svg>
      ),
    },
  ];

  // Giá mẫu để hiển thị trực quan trên Preview Sản phẩm
  const sampleOriginalPrice = 490_000;
  const sampleDiscountedPrice = useMemo(() => {
    const val = Number(form.productDiscountValue) || 0;
    const maxD = Number(form.productMaxDiscount) || 0;
    if (form.productDiscountMode === 'PERCENT') {
      let disc = Math.round((sampleOriginalPrice * val) / 100);
      if (maxD > 0) disc = Math.min(disc, maxD);
      return Math.max(0, sampleOriginalPrice - disc);
    }
    if (form.productDiscountMode === 'FIXED') {
      return Math.max(0, sampleOriginalPrice - val);
    }
    return Math.max(0, val);
  }, [form.productDiscountMode, form.productDiscountValue, form.productMaxDiscount]);

  const sortedTiersForPreview = useMemo(() => {
    return form.orderTiers
      .map((t) => ({ minAmount: Number(t.minAmount) || 0, discountAmount: Number(t.discountAmount) || 0 }))
      .filter((t) => t.minAmount > 0 && t.discountAmount > 0)
      .sort((a, b) => a.minAmount - b.minAmount);
  }, [form.orderTiers]);

  return (
    <div className="min-h-screen bg-[#F5F5F0]">
      {/* Header với nút Quay lại */}
      <header className="bg-white border-b border-[#DADCD3] px-4 sm:px-8 py-4">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl border border-[#DADCD3] bg-white hover:bg-[#F5F5F0] text-sm font-semibold text-[#111310] transition-colors"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M19 12H5M12 19l-7-7 7-7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Quay lại
            </button>
            <div>
              <h1 className="text-xl font-bold text-[#111310]">
                {form.editingId ? 'Chỉnh sửa chương trình khuyến mãi' : 'Tạo khuyến mãi mới'}
              </h1>
              <p className="text-xs text-[#5E625A]">
                Cấu hình quy tắc ở cột trái và kiểm tra thẻ xem trước theo thời gian thực ở cột phải.
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-[1440px] mx-auto p-4 sm:p-8">
        {validationError && (
          <div
            role="alert"
            className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
          >
            {validationError}
          </div>
        )}

        {/* Bố cục 2 cột: Trái 65% - Phải 35% */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,65fr)_minmax(0,35fr)] gap-6 items-start">
          {/* CỘT TRÁI: 4 CARD CẤU HÌNH */}
          <div className="space-y-6">
            {/* CARD 1: Loại khuyến mãi & Thông tin chung */}
            <section className="rounded-2xl border border-[#E2E4DC] bg-white p-6 space-y-5">
              <div>
                <h2 className="text-base font-bold text-[#111310]">
                  1. Loại khuyến mãi &amp; Thông tin chung
                </h2>
                <p className="text-xs text-[#5E625A] mt-0.5">
                  Chọn đúng cơ chế khuyến mãi để hệ thống hiển thị bộ cấu hình tương ứng.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3" role="radiogroup" aria-label="Chọn loại khuyến mãi">
                {kindCards.map((card) => {
                  const selected = form.kind === card.value;
                  return (
                    <label
                      key={card.value}
                      className={`relative flex flex-col gap-2 rounded-xl border-2 p-4 cursor-pointer transition-all ${
                        selected
                          ? `${card.accentRing} shadow-sm`
                          : 'border-[#E2E4DC] bg-white hover:border-[#C5C8BD]'
                      }`}
                    >
                      <input
                        type="radio"
                        name="campaignKind"
                        value={card.value}
                        checked={selected}
                        onChange={() => setForm((prev) => ({ ...prev, kind: card.value }))}
                        className="sr-only"
                      />
                      <div className="flex items-center justify-between">
                        <span
                          className={`inline-flex h-9 w-9 items-center justify-center rounded-lg ${
                            selected ? 'bg-white text-[#111310] shadow-xs' : 'bg-[#F5F5F0] text-[#5E625A]'
                          }`}
                        >
                          {card.icon}
                        </span>
                        <span
                          className={`h-4 w-4 rounded-full border-2 flex items-center justify-center ${
                            selected ? 'border-[#14532D] bg-[#14532D]' : 'border-[#C5C8BD]'
                          }`}
                        >
                          {selected && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                        </span>
                      </div>
                      <div>
                        <p className="text-sm font-bold text-[#111310]">{card.title}</p>
                        <p className="text-xs text-[#5E625A] mt-0.5 leading-relaxed">{card.subtitle}</p>
                      </div>
                    </label>
                  );
                })}
              </div>

              <div className="space-y-4 pt-1">
                <div>
                  <label htmlFor="promo-name" className="block text-xs font-semibold text-[#111310] mb-1.5">
                    Tên chương trình <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="promo-name"
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                    placeholder={
                      form.kind === 'PRODUCT'
                        ? 'VD: Flash Sale Whey Protein cuối tuần'
                        : form.kind === 'ORDER_TOTAL'
                          ? 'VD: Mua đơn lớn giảm sâu cuối năm'
                          : 'VD: Voucher Tri ân Hội viên VIP'
                    }
                    className="h-11 w-full rounded-xl border border-[#DADCD3] bg-white px-3.5 text-sm text-[#111310] focus:outline-none focus:border-[#14532D] focus:ring-2 focus:ring-[#14532D]/15"
                  />
                </div>

                {/* CHỈ HIỂN THỊ KHI CHỌN VOUCHER RIÊNG */}
                {form.kind === 'VOUCHER' && (
                  <div>
                    <label htmlFor="voucher-code" className="block text-xs font-semibold text-[#111310] mb-1.5">
                      Mã Voucher <span className="text-red-500">*</span>
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        id="voucher-code"
                        type="text"
                        value={form.voucherCode}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, voucherCode: e.target.value.toUpperCase() }))
                        }
                        placeholder="VD: FITOS20K, VIPGYM20"
                        className="h-11 flex-1 rounded-xl border border-[#DADCD3] bg-white px-3.5 text-sm font-bold uppercase tracking-wider text-[#111310] focus:outline-none focus:border-[#14532D] focus:ring-2 focus:ring-[#14532D]/15"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({ ...prev, voucherCode: generateRandomVoucherCode() }))
                        }
                        className="h-11 px-4 rounded-xl border border-[#DADCD3] bg-[#F5F5F0] hover:bg-[#EAECE4] text-xs font-semibold text-[#111310] whitespace-nowrap transition-colors"
                      >
                        Tạo mã ngẫu nhiên
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* CARD 2: Cơ chế giảm giá (Động theo Card 1) */}
            <section className="rounded-2xl border border-[#E2E4DC] bg-white p-6 space-y-5">
              <div>
                <h2 className="text-base font-bold text-[#111310]">2. Cơ chế giảm giá</h2>
                <p className="text-xs text-[#5E625A] mt-0.5">
                  {form.kind === 'PRODUCT'
                    ? 'Cấu hình phạm vi sản phẩm và hình thức chiết khấu trực tiếp.'
                    : form.kind === 'ORDER_TOTAL'
                      ? 'Thiết lập các mốc giá trị giỏ hàng để hệ thống tự động trừ tiền bậc thang.'
                      : 'Thiết lập mức giảm giá và điều kiện tối thiểu khi khách áp dụng mã.'}
                </p>
              </div>

              {/* A. THEO SẢN PHẨM */}
              {form.kind === 'PRODUCT' && (
                <div className="space-y-5">
                  <div>
                    <span className="block text-xs font-semibold text-[#111310] mb-2">
                      Phạm vi áp dụng
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {(
                        [
                          { value: 'ALL', label: 'Tất cả sản phẩm' },
                          { value: 'CATEGORIES', label: 'Danh mục cụ thể' },
                          { value: 'PRODUCTS', label: 'Sản phẩm chọn lọc' },
                        ] as { value: ProductScope; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setForm((prev) => ({ ...prev, productScope: opt.value }))}
                          className={`h-10 rounded-xl border text-xs font-semibold transition-colors ${
                            form.productScope === opt.value
                              ? 'border-[#14532D] bg-[#14532D]/5 text-[#14532D]'
                              : 'border-[#DADCD3] bg-white text-[#5E625A] hover:text-[#111310]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {form.productScope === 'CATEGORIES' && (
                    <div className="rounded-xl border border-[#E2E4DC] bg-[#FAFBF8] p-4">
                      <p className="text-xs font-semibold text-[#111310] mb-2.5">
                        Chọn danh mục áp dụng ({form.categoryIds.length} đã chọn)
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {availableCategories.map((cat) => {
                          const checked = form.categoryIds.includes(cat.id);
                          return (
                            <label
                              key={cat.id}
                              className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                                checked
                                  ? 'border-blue-600 bg-blue-50 text-blue-800'
                                  : 'border-[#DADCD3] bg-white text-[#111310]'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleArrayId('categoryIds', cat.id)}
                                className="rounded accent-blue-600"
                              />
                              <span>{cat.name}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {form.productScope === 'PRODUCTS' && (
                    <div className="rounded-xl border border-[#E2E4DC] bg-[#FAFBF8] p-4 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-[#111310]">
                          Chọn sản phẩm áp dụng ({form.productIds.length} đã chọn)
                        </p>
                        <input
                          type="text"
                          value={productQuery}
                          onChange={(e) => setProductQuery(e.target.value)}
                          placeholder="Tìm theo tên hoặc SKU..."
                          className="h-8 sm:w-56 rounded-lg border border-[#DADCD3] bg-white px-2.5 text-xs focus:outline-none focus:border-[#14532D]"
                        />
                      </div>
                      <div className="max-h-44 overflow-y-auto divide-y divide-[#EDEEE8] rounded-lg border border-[#E2E4DC] bg-white">
                        {filteredProducts.map((prod) => {
                          const checked = form.productIds.includes(prod.id);
                          return (
                            <label
                              key={prod.id}
                              className="flex items-center justify-between gap-3 px-3 py-2 text-xs cursor-pointer hover:bg-[#F8F9F5]"
                            >
                              <span className="flex items-center gap-2.5 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleArrayId('productIds', prod.id)}
                                  className="rounded accent-[#14532D]"
                                />
                                <span className="font-medium text-[#111310] truncate">{prod.name}</span>
                              </span>
                              <span className="text-[#5E625A] tabular-nums shrink-0">
                                {formatVnd(prod.sellPrice)}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#111310] mb-1.5">
                        Hình thức giảm
                      </label>
                      <select
                        value={form.productDiscountMode}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            productDiscountMode: e.target.value as ProductDiscountMode,
                          }))
                        }
                        className="h-11 w-full rounded-xl border border-[#DADCD3] bg-white px-3 text-sm text-[#111310] focus:outline-none focus:border-[#14532D]"
                      >
                        <option value="PERCENT">Phần trăm (%)</option>
                        <option value="FIXED">Số tiền cố định (đ)</option>
                        <option value="FLAT_PRICE">Đồng giá (đ)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#111310] mb-1.5">
                        {form.productDiscountMode === 'PERCENT'
                          ? 'Giá trị giảm (%)'
                          : form.productDiscountMode === 'FIXED'
                            ? 'Số tiền giảm (đ)'
                            : 'Mức đồng giá (đ)'}
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={form.productDiscountMode === 'PERCENT' ? 100 : undefined}
                        value={form.productDiscountValue}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, productDiscountValue: e.target.value }))
                        }
                        className="h-11 w-full rounded-xl border border-[#DADCD3] bg-white px-3.5 text-sm font-semibold tabular-nums focus:outline-none focus:border-[#14532D]"
                      />
                    </div>

                    {form.productDiscountMode === 'PERCENT' && (
                      <div>
                        <label className="block text-xs font-semibold text-[#111310] mb-1.5">
                          Giảm tối đa (đ)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step={5000}
                          value={form.productMaxDiscount}
                          onChange={(e) =>
                            setForm((prev) => ({ ...prev, productMaxDiscount: e.target.value }))
                          }
                          placeholder="Không giới hạn"
                          className="h-11 w-full rounded-xl border border-[#DADCD3] bg-white px-3.5 text-sm tabular-nums focus:outline-none focus:border-[#14532D]"
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* B. THEO TỔNG TIỀN ĐƠN (BẬC THANG) */}
              {form.kind === 'ORDER_TOTAL' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#111310]">
                      Các bậc giảm theo giá trị đơn hàng
                    </span>
                    <button
                      type="button"
                      onClick={addOrderTier}
                      className="inline-flex items-center gap-1 h-8 px-3 rounded-lg border border-[#14532D] text-xs font-semibold text-[#14532D] hover:bg-[#14532D]/5 transition-colors"
                    >
                      + Thêm bậc
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {form.orderTiers.map((tier, index) => (
                      <div
                        key={tier.id}
                        className="grid grid-cols-1 sm:grid-cols-[auto_1fr_1fr_auto] items-center gap-3 rounded-xl border border-[#E2E4DC] bg-[#FAFBF8] p-3"
                      >
                        <span className="inline-flex h-7 px-2.5 items-center justify-center rounded-lg bg-purple-100 text-purple-800 text-xs font-bold">
                          Bậc {index + 1}
                        </span>
                        <label className="text-xs font-medium text-[#5E625A]">
                          Đơn từ (đ)
                          <input
                            type="number"
                            min={0}
                            step={50000}
                            value={tier.minAmount}
                            onChange={(e) => updateOrderTier(tier.id, 'minAmount', e.target.value)}
                            className="mt-1 h-10 w-full rounded-lg border border-[#DADCD3] bg-white px-3 text-sm font-semibold text-[#111310] tabular-nums focus:outline-none focus:border-[#14532D]"
                          />
                        </label>
                        <label className="text-xs font-medium text-[#5E625A]">
                          Giảm (đ)
                          <input
                            type="number"
                            min={0}
                            step={10000}
                            value={tier.discountAmount}
                            onChange={(e) => updateOrderTier(tier.id, 'discountAmount', e.target.value)}
                            className="mt-1 h-10 w-full rounded-lg border border-[#DADCD3] bg-white px-3 text-sm font-semibold text-[#14532D] tabular-nums focus:outline-none focus:border-[#14532D]"
                          />
                        </label>
                        <button
                          type="button"
                          disabled={form.orderTiers.length <= 1}
                          onClick={() => removeOrderTier(tier.id)}
                          aria-label={`Xóa bậc ${index + 1}`}
                          className="h-9 px-2.5 rounded-lg text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-30 disabled:cursor-not-allowed sm:mt-5"
                        >
                          Xóa
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* C. VOUCHER RIÊNG */}
              {form.kind === 'VOUCHER' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#111310] mb-1.5">
                      Kiểu giảm
                    </label>
                    <select
                      value={form.voucherDiscountMode}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          voucherDiscountMode: e.target.value as VoucherDiscountMode,
                        }))
                      }
                      className="h-11 w-full rounded-xl border border-[#DADCD3] bg-white px-3 text-sm text-[#111310] focus:outline-none focus:border-[#14532D]"
                    >
                      <option value="PERCENT">Theo phần trăm (%)</option>
                      <option value="FIXED">Tiền mặt cố định (đ)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#111310] mb-1.5">
                      {form.voucherDiscountMode === 'PERCENT' ? 'Giá trị giảm (%)' : 'Số tiền giảm (đ)'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={form.voucherDiscountMode === 'PERCENT' ? 100 : undefined}
                      value={form.voucherDiscountValue}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, voucherDiscountValue: e.target.value }))
                      }
                      className="h-11 w-full rounded-xl border border-[#DADCD3] bg-white px-3.5 text-sm font-semibold tabular-nums focus:outline-none focus:border-[#14532D]"
                    />
                  </div>

                  {form.voucherDiscountMode === 'PERCENT' && (
                    <div>
                      <label className="block text-xs font-semibold text-[#111310] mb-1.5">
                        Giảm tối đa (đ)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={10000}
                        value={form.voucherMaxDiscount}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, voucherMaxDiscount: e.target.value }))
                        }
                        placeholder="Để trống nếu không giới hạn"
                        className="h-11 w-full rounded-xl border border-[#DADCD3] bg-white px-3.5 text-sm tabular-nums focus:outline-none focus:border-[#14532D]"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-[#111310] mb-1.5">
                      Giá trị đơn hàng tối thiểu (đ)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={50000}
                      value={form.voucherMinOrderAmount}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, voucherMinOrderAmount: e.target.value }))
                      }
                      className="h-11 w-full rounded-xl border border-[#DADCD3] bg-white px-3.5 text-sm tabular-nums focus:outline-none focus:border-[#14532D]"
                    />
                  </div>
                </div>
              )}
            </section>

            {/* CARD 3: Thời gian & Giới hạn sử dụng */}
            <section className="rounded-2xl border border-[#E2E4DC] bg-white p-6 space-y-5">
              <div>
                <h2 className="text-base font-bold text-[#111310]">3. Thời gian &amp; Giới hạn sử dụng</h2>
                <p className="text-xs text-[#5E625A] mt-0.5">
                  Kiểm soát khung giờ chạy chương trình, ngân sách lượt dùng và nhóm hội viên đủ điều kiện.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="promo-start" className="block text-xs font-semibold text-[#111310] mb-1.5">
                    Ngày giờ bắt đầu
                  </label>
                  <input
                    id="promo-start"
                    type="datetime-local"
                    value={form.startAt}
                    onChange={(e) => setForm((prev) => ({ ...prev, startAt: e.target.value }))}
                    className="h-11 w-full rounded-xl border border-[#DADCD3] bg-white px-3.5 text-sm tabular-nums focus:outline-none focus:border-[#14532D]"
                  />
                </div>
                <div>
                  <label htmlFor="promo-end" className="block text-xs font-semibold text-[#111310] mb-1.5">
                    Ngày giờ kết thúc
                  </label>
                  <input
                    id="promo-end"
                    type="datetime-local"
                    value={form.endAt}
                    onChange={(e) => setForm((prev) => ({ ...prev, endAt: e.target.value }))}
                    className="h-11 w-full rounded-xl border border-[#DADCD3] bg-white px-3.5 text-sm tabular-nums focus:outline-none focus:border-[#14532D]"
                  />
                </div>

                <div>
                  <label htmlFor="usage-limit" className="block text-xs font-semibold text-[#111310] mb-1.5">
                    Tổng số lượt sử dụng tối đa
                  </label>
                  <input
                    id="usage-limit"
                    type="number"
                    min={1}
                    value={form.usageLimit}
                    onChange={(e) => setForm((prev) => ({ ...prev, usageLimit: e.target.value }))}
                    placeholder="Không giới hạn"
                    className="h-11 w-full rounded-xl border border-[#DADCD3] bg-white px-3.5 text-sm tabular-nums focus:outline-none focus:border-[#14532D]"
                  />
                </div>
                <div>
                  <label htmlFor="per-customer-limit" className="block text-xs font-semibold text-[#111310] mb-1.5">
                    Giới hạn lượt dùng / khách hàng
                  </label>
                  <input
                    id="per-customer-limit"
                    type="number"
                    min={1}
                    value={form.perCustomerLimit}
                    onChange={(e) => setForm((prev) => ({ ...prev, perCustomerLimit: e.target.value }))}
                    placeholder="Không giới hạn"
                    className="h-11 w-full rounded-xl border border-[#DADCD3] bg-white px-3.5 text-sm tabular-nums focus:outline-none focus:border-[#14532D]"
                  />
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-[#111310] mb-2">Đối tượng áp dụng</span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {(['ALL', 'NEW', 'VIP'] as TargetAudience[]).map((aud) => (
                    <button
                      key={aud}
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, targetAudience: aud }))}
                      className={`h-10 rounded-xl border text-xs font-semibold transition-colors ${
                        form.targetAudience === aud
                          ? 'border-[#14532D] bg-[#14532D]/5 text-[#14532D]'
                          : 'border-[#DADCD3] bg-white text-[#5E625A] hover:text-[#111310]'
                      }`}
                    >
                      {AUDIENCE_LABELS[aud]}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {/* CARD 4: Quy tắc cộng dồn (Stacking Rules) */}
            <section className="rounded-2xl border border-[#E2E4DC] bg-white p-6 space-y-4">
              <div>
                <h2 className="text-base font-bold text-[#111310]">4. Quy tắc cộng dồn (Stacking Rules)</h2>
                <p className="text-xs text-[#5E625A] mt-0.5">
                  Cho phép chương trình này được tính chung với các ưu đãi khác trong cùng một hóa đơn.
                </p>
              </div>

              <div className="space-y-2.5">
                {[
                  {
                    key: 'withProductPromo' as const,
                    title: 'Khuyến mãi sản phẩm khác',
                    desc: 'Vẫn được áp dụng khi giỏ hàng đã có sản phẩm đang giảm giá trực tiếp.',
                  },
                  {
                    key: 'withOrderPromo' as const,
                    title: 'Khuyến mãi tổng đơn',
                    desc: 'Cho phép cộng dồn cùng chương trình giảm bậc thang theo tổng giá trị giỏ hàng.',
                  },
                  {
                    key: 'withOtherVoucher' as const,
                    title: 'Mã voucher khác',
                    desc: 'Khách hàng có thể nhập thêm mã voucher khác trong cùng một lần thanh toán.',
                  },
                ].map((rule) => (
                  <label
                    key={rule.key}
                    className="flex items-start gap-3 rounded-xl border border-[#E2E4DC] bg-[#FAFBF8] p-3.5 cursor-pointer hover:border-[#C5C8BD] transition-colors"
                  >
                    <input
                      type="checkbox"
                      checked={form.stacking[rule.key]}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          stacking: { ...prev.stacking, [rule.key]: e.target.checked },
                        }))
                      }
                      className="mt-0.5 h-4 w-4 rounded accent-[#14532D]"
                    />
                    <span className="text-xs">
                      <span className="block font-semibold text-[#111310]">{rule.title}</span>
                      <span className="block text-[#5E625A] mt-0.5">{rule.desc}</span>
                    </span>
                  </label>
                ))}
              </div>
            </section>
          </div>

          {/* CỘT PHẢI (35%): STICKY PREVIEW & ACTION */}
          <aside className="lg:sticky lg:top-6 space-y-5">
            <div className="rounded-2xl border border-[#E2E4DC] bg-white p-5 space-y-5 shadow-xs">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#111310]">Xem trước trực quan</h2>
                <span className="rounded-full bg-[#F5F5F0] px-2.5 py-0.5 text-[11px] font-medium text-[#5E625A]">
                  Cập nhật tức thì
                </span>
              </div>

              {/* LIVE PREVIEW THEO LOẠI HÌNH */}
              {form.kind === 'VOUCHER' && (
                <div className="relative rounded-2xl border-2 border-dashed border-orange-300 bg-gradient-to-br from-orange-50 via-white to-amber-50 p-4 overflow-hidden">
                  {/* Khuyết vé voucher hai bên */}
                  <span className="absolute -left-2.5 top-1/2 -translate-y-1/2 h-5 w-5 rounded-full bg-white border border-orange-300" />
                  <span className="absolute -right-2.5 top-1/2 -translate-y-1/2 h-5 w-5 rounded-full bg-white border border-orange-300" />

                  <div className="flex items-start justify-between gap-3 pl-2 pr-2">
                    <div>
                      <span className="inline-block rounded-md bg-orange-600 px-2 py-0.5 text-[11px] font-bold text-white">
                        VOUCHER FITOS
                      </span>
                      <p className="mt-2 text-xl font-extrabold text-[#111310] tabular-nums">
                        {form.voucherDiscountMode === 'PERCENT'
                          ? `GIẢM ${Number(form.voucherDiscountValue) || 0}%`
                          : `GIẢM ${formatShortVnd(Number(form.voucherDiscountValue) || 0)}`}
                      </p>
                      <p className="text-xs font-medium text-[#5E625A] mt-0.5">
                        {form.name.trim() || 'Tên chương trình khuyến mãi'}
                      </p>
                    </div>
                    <div className="rounded-lg border border-orange-200 bg-white px-2.5 py-1.5 text-center shrink-0">
                      <span className="block text-[10px] text-[#5E625A]">Mã áp dụng</span>
                      <span className="block text-xs font-extrabold tracking-wider text-orange-700">
                        {form.voucherCode.trim().toUpperCase() || 'FITOS...'}
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-dashed border-orange-200 pl-2 pr-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5E625A]">
                    <span>
                      {Number(form.voucherMinOrderAmount) > 0
                        ? `Đơn tối thiểu ${formatShortVnd(Number(form.voucherMinOrderAmount))}`
                        : 'Không giới hạn đơn tối thiểu'}
                      {form.voucherDiscountMode === 'PERCENT' && Number(form.voucherMaxDiscount) > 0
                        ? ` · Tối đa ${formatShortVnd(Number(form.voucherMaxDiscount))}`
                        : ''}
                    </span>
                    <span className="font-semibold text-orange-700">
                      {AUDIENCE_LABELS[form.targetAudience]}
                    </span>
                  </div>
                </div>
              )}

              {form.kind === 'PRODUCT' && (
                <div className="rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50/70 to-white p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="h-14 w-14 rounded-xl bg-[#171A16] flex items-center justify-center text-[#D7FF3F] text-xs font-bold shrink-0">
                        FITOS
                      </div>
                      <div>
                        <span className="inline-block rounded-md bg-blue-600 px-2 py-0.5 text-[11px] font-bold text-white">
                          {form.productDiscountMode === 'PERCENT'
                            ? `-${Number(form.productDiscountValue) || 0}%`
                            : form.productDiscountMode === 'FIXED'
                              ? `-${formatShortVnd(Number(form.productDiscountValue) || 0)}`
                              : `ĐỒNG GIÁ ${formatShortVnd(Number(form.productDiscountValue) || 0)}`}
                        </span>
                        <p className="mt-1 text-sm font-bold text-[#111310] line-clamp-1">
                          {form.name.trim() || 'Sản phẩm áp dụng khuyến mãi'}
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-baseline justify-between rounded-xl bg-white border border-blue-100 px-3.5 py-2.5">
                    <span className="text-xs text-[#5E625A]">Giá minh họa (490k):</span>
                    <div className="flex items-baseline gap-2 tabular-nums">
                      <span className="text-xs text-[#8A8E85] line-through">
                        {formatVnd(sampleOriginalPrice)}
                      </span>
                      <span className="text-base font-extrabold text-blue-700">
                        {formatVnd(sampleDiscountedPrice)}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {form.kind === 'ORDER_TOTAL' && (
                <div className="rounded-2xl border border-purple-200 bg-gradient-to-br from-purple-50/70 to-white p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="inline-block rounded-md bg-purple-700 px-2 py-0.5 text-[11px] font-bold text-white">
                      ƯU ĐÃI BẬC THANG TỔNG ĐƠN
                    </span>
                    <span className="text-[11px] font-semibold text-purple-700">Tự động giảm</span>
                  </div>
                  <p className="text-sm font-bold text-[#111310]">
                    {form.name.trim() || 'Chương trình giảm theo ngưỡng giỏ hàng'}
                  </p>
                  <div className="space-y-1.5">
                    {sortedTiersForPreview.length === 0 ? (
                      <p className="text-xs text-[#5E625A]">Chưa có bậc giảm giá nào được nhập.</p>
                    ) : (
                      sortedTiersForPreview.map((t, i) => (
                        <div
                          key={i}
                          className="flex items-center justify-between rounded-lg bg-white border border-purple-100 px-3 py-1.5 text-xs tabular-nums"
                        >
                          <span className="text-[#5E625A]">Đơn từ {formatVnd(t.minAmount)}</span>
                          <span className="font-bold text-purple-700">-{formatVnd(t.discountAmount)}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* Tóm tắt điều kiện tự động */}
              <div className="rounded-xl border border-[#E2E4DC] bg-[#F8F9F5] p-4 space-y-2">
                <p className="text-xs font-bold text-[#111310]">Tóm tắt điều kiện tự động</p>
                <p className="text-xs text-[#5E625A] leading-relaxed">{autoSummary}</p>
                <div className="pt-2 border-t border-[#E2E4DC] flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#5E625A]">
                  <span>Bắt đầu: {formatDateTimeDisplay(form.startAt)}</span>
                  <span>Kết thúc: {formatDateTimeDisplay(form.endAt)}</span>
                </div>
              </div>

              {/* Action buttons */}
              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => validateAndSubmit('draft')}
                  className="flex-1 h-11 rounded-xl border border-[#C9CCC3] bg-white hover:bg-[#F5F5F0] text-sm font-semibold text-[#5E625A] hover:text-[#111310] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {submitting ? 'Đang lưu...' : 'Lưu nháp'}
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => validateAndSubmit('activate')}
                  className="flex-1 h-11 rounded-xl bg-[#14532D] hover:bg-[#166534] active:bg-[#052E16] text-sm font-semibold text-white shadow-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {submitting ? 'Đang xử lý...' : 'Kích hoạt chương trình'}
                </button>
              </div>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
