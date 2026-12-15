import type { PromotionDto } from '@/lib/retailApi';

export type CampaignKind = 'PRODUCT' | 'ORDER_TOTAL' | 'VOUCHER';

export type PromoStatus = 'ACTIVE' | 'PAUSED' | 'UPCOMING' | 'ENDED';

export type ProductScope = 'ALL' | 'CATEGORIES' | 'PRODUCTS';
export type ProductDiscountMode = 'PERCENT' | 'FIXED' | 'FLAT_PRICE';
export type VoucherDiscountMode = 'PERCENT' | 'FIXED';
export type TargetAudience = 'ALL' | 'NEW' | 'VIP';

export interface OrderTier {
  id: string;
  minAmount: string;
  discountAmount: string;
}

export interface StackingRules {
  withProductPromo: boolean;
  withOrderPromo: boolean;
  withOtherVoucher: boolean;
}

export interface PromotionCampaign {
  id: string;
  backendId?: number | null;
  code?: string;
  kind: CampaignKind;
  name: string;
  voucherCode?: string;
  backendPromoType?: PromotionDto['promoType'];
  stepAmount?: number | null;
  stepDiscountValue?: number | null;
  ruleSummaryOverride?: string;

  // Cơ chế Theo sản phẩm
  productScope: ProductScope;
  categoryIds: number[];
  categoryNames: string[];
  productIds: number[];
  productNames: string[];
  productDiscountMode: ProductDiscountMode;
  productDiscountValue: number;
  productMaxDiscount?: number | null;

  // Cơ chế Theo tổng đơn
  orderTiers: { minAmount: number; discountAmount: number }[];

  // Cơ chế Voucher riêng
  voucherDiscountMode: VoucherDiscountMode;
  voucherDiscountValue: number;
  voucherMaxDiscount?: number | null;
  voucherMinOrderAmount: number;

  // Thời gian & Giới hạn
  startAt: string; // yyyy-MM-ddTHH:mm
  endAt: string;   // yyyy-MM-ddTHH:mm
  usageLimit?: number | null;
  usedCount: number;
  perCustomerLimit?: number | null;
  targetAudience: TargetAudience;

  // Cộng dồn
  stacking: StackingRules;

  // Điều khiển trạng thái thủ công (true = bật/đang chạy hoặc chờ chạy; false = tạm dừng/nháp)
  isEnabled: boolean;
  isDraft?: boolean;
  createdAt: string;
}

export interface PromotionFormState {
  editingId: string | null;
  kind: CampaignKind;
  name: string;
  voucherCode: string;

  productScope: ProductScope;
  categoryIds: number[];
  productIds: number[];
  productDiscountMode: ProductDiscountMode;
  productDiscountValue: string;
  productMaxDiscount: string;

  orderTiers: OrderTier[];

  voucherDiscountMode: VoucherDiscountMode;
  voucherDiscountValue: string;
  voucherMaxDiscount: string;
  voucherMinOrderAmount: string;

  startAt: string;
  endAt: string;
  usageLimit: string;
  perCustomerLimit: string;
  targetAudience: TargetAudience;

  stacking: StackingRules;
}

export const KIND_META: Record<
  CampaignKind,
  {
    label: string;
    shortLabel: string;
    description: string;
    badgeClass: string;
  }
> = {
  PRODUCT: {
    label: 'Theo sản phẩm',
    shortLabel: 'Sản phẩm',
    description: 'Tự động giảm giá trên từng món/danh mục',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  ORDER_TOTAL: {
    label: 'Theo tổng đơn',
    shortLabel: 'Tổng đơn',
    description: 'Tự động giảm khi đạt ngưỡng giỏ hàng',
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
  },
  VOUCHER: {
    label: 'Voucher riêng',
    shortLabel: 'Voucher',
    description: 'Khách nhập mã hoặc lưu mã để áp dụng',
    badgeClass: 'bg-orange-50 text-orange-700 border-orange-200',
  },
};

export const STATUS_META: Record<
  PromoStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  ACTIVE: {
    label: 'Đang chạy',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotClass: 'bg-emerald-500',
  },
  PAUSED: {
    label: 'Tạm dừng',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    dotClass: 'bg-slate-400',
  },
  UPCOMING: {
    label: 'Sắp diễn ra',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    dotClass: 'bg-sky-500',
  },
  ENDED: {
    label: 'Đã kết thúc',
    badgeClass: 'bg-stone-100 text-stone-500 border-stone-200',
    dotClass: 'bg-stone-400',
  },
};

export const AUDIENCE_LABELS: Record<TargetAudience, string> = {
  ALL: 'Tất cả khách hàng',
  NEW: 'Khách hàng mới',
  VIP: 'Khách hàng VIP',
};

export function formatVnd(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return new Intl.NumberFormat('vi-VN').format(safe) + 'đ';
}

export function formatShortVnd(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  if (safe >= 1_000_000 && safe % 100_000 === 0) {
    const m = safe / 1_000_000;
    return `${Number.isInteger(m) ? m : m.toFixed(1)}tr`;
  }
  if (safe >= 1_000 && safe % 1_000 === 0) {
    return `${safe / 1_000}k`;
  }
  return formatVnd(safe);
}

export function formatDateTimeDisplay(isoLocal: string): string {
  if (!isoLocal) return '--';
  const d = new Date(isoLocal);
  if (Number.isNaN(d.getTime())) return isoLocal;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

export function derivePromoStatus(
  promo: Pick<PromotionCampaign, 'isEnabled' | 'startAt' | 'endAt' | 'usageLimit' | 'usedCount'>,
  now: Date = new Date(),
): PromoStatus {
  const end = promo.endAt ? new Date(promo.endAt) : null;
  if (end && !Number.isNaN(end.getTime()) && now > end) {
    return 'ENDED';
  }
  if (!promo.isEnabled) {
    return 'PAUSED';
  }
  const start = promo.startAt ? new Date(promo.startAt) : null;
  if (start && !Number.isNaN(start.getTime()) && now < start) {
    return 'UPCOMING';
  }
  if (promo.usageLimit != null && promo.usageLimit > 0 && promo.usedCount >= promo.usageLimit) {
    return 'ENDED';
  }
  return 'ACTIVE';
}

export function buildDiscountSummary(
  promo: Pick<
    PromotionCampaign,
    | 'kind'
    | 'backendPromoType'
    | 'stepAmount'
    | 'stepDiscountValue'
    | 'productScope'
    | 'categoryNames'
    | 'productNames'
    | 'productDiscountMode'
    | 'productDiscountValue'
    | 'productMaxDiscount'
    | 'orderTiers'
    | 'voucherDiscountMode'
    | 'voucherDiscountValue'
    | 'voucherMaxDiscount'
    | 'voucherMinOrderAmount'
  >,
): string {
  if (promo.kind === 'PRODUCT') {
    let headline = '';
    if (promo.productDiscountMode === 'PERCENT') {
      headline = `Giảm ${promo.productDiscountValue}%`;
      if (promo.productMaxDiscount && promo.productMaxDiscount > 0) {
        headline += ` tối đa ${formatShortVnd(promo.productMaxDiscount)}`;
      }
    } else if (promo.productDiscountMode === 'FIXED') {
      headline = `Giảm ${formatShortVnd(promo.productDiscountValue)} / sản phẩm`;
    } else {
      headline = `Đồng giá ${formatVnd(promo.productDiscountValue)}`;
    }
    if (promo.productScope === 'CATEGORIES' && promo.categoryNames.length > 0) {
      return `${headline} (${promo.categoryNames.join(', ')})`;
    }
    if (promo.productScope === 'PRODUCTS' && promo.productNames.length > 0) {
      return `${headline} (${promo.productNames.length} SP chọn lọc)`;
    }
    return `${headline} (Toàn sản phẩm)`;
  }

  if (promo.kind === 'ORDER_TOTAL') {
    if (promo.backendPromoType === 'STEP_AMOUNT' && promo.stepAmount && promo.stepDiscountValue) {
      return `Cứ mỗi ${formatShortVnd(promo.stepAmount)} giảm ${formatShortVnd(promo.stepDiscountValue)}`;
    }
    const validTiers = [...promo.orderTiers]
      .filter((t) => t.minAmount > 0 && t.discountAmount > 0)
      .sort((a, b) => a.minAmount - b.minAmount);
    if (validTiers.length === 0) return 'Chưa thiết lập mốc giảm';
    return validTiers
      .slice(0, 2)
      .map((t) => `Đơn từ ${formatShortVnd(t.minAmount)} giảm ${formatShortVnd(t.discountAmount)}`)
      .join(' · ') + (validTiers.length > 2 ? ` (+${validTiers.length - 2} bậc)` : '');
  }

  // VOUCHER
  let base =
    promo.voucherDiscountMode === 'PERCENT'
      ? `Giảm ${promo.voucherDiscountValue}%`
      : `Giảm ${formatShortVnd(promo.voucherDiscountValue)}`;
  if (promo.voucherDiscountMode === 'PERCENT' && promo.voucherMaxDiscount && promo.voucherMaxDiscount > 0) {
    base += ` tối đa ${formatShortVnd(promo.voucherMaxDiscount)}`;
  }
  if (promo.voucherMinOrderAmount > 0) {
    base += `, đơn từ ${formatShortVnd(promo.voucherMinOrderAmount)}`;
  }
  return base;
}

export function buildAutoConditionSummary(
  form: PromotionFormState,
  categoryMap: Map<number, string>,
  productMap: Map<number, string>,
): string {
  const parts: string[] = [];

  if (form.kind === 'PRODUCT') {
    const val = Number(form.productDiscountValue) || 0;
    const maxD = Number(form.productMaxDiscount) || 0;
    const scopeText =
      form.productScope === 'ALL'
        ? 'tất cả sản phẩm'
        : form.productScope === 'CATEGORIES'
          ? form.categoryIds.length > 0
            ? `danh mục ${form.categoryIds.map((id) => categoryMap.get(id) || `#${id}`).join(', ')}`
            : 'danh mục đã chọn (chưa chọn danh mục)'
          : form.productIds.length > 0
            ? `${form.productIds.length} sản phẩm chọn lọc (${form.productIds
                .slice(0, 2)
                .map((id) => productMap.get(id) || `#${id}`)
                .join(', ')}${form.productIds.length > 2 ? ', ...' : ''})`
            : 'sản phẩm chọn lọc (chưa chọn sản phẩm)';

    if (form.productDiscountMode === 'PERCENT') {
      parts.push(
        `Tự động giảm ${val}%${maxD > 0 ? ` (tối đa ${formatVnd(maxD)})` : ''} trực tiếp trên ${scopeText}.`,
      );
    } else if (form.productDiscountMode === 'FIXED') {
      parts.push(`Tự động giảm ${formatVnd(val)} cho mỗi món thuộc ${scopeText}.`);
    } else {
      parts.push(`Áp dụng bán đồng giá ${formatVnd(val)} cho ${scopeText}.`);
    }
  } else if (form.kind === 'ORDER_TOTAL') {
    const validTiers = form.orderTiers
      .map((t) => ({ minAmount: Number(t.minAmount) || 0, discountAmount: Number(t.discountAmount) || 0 }))
      .filter((t) => t.minAmount > 0 && t.discountAmount > 0)
      .sort((a, b) => a.minAmount - b.minAmount);
    if (validTiers.length === 0) {
      parts.push('Chưa có mốc giảm bậc thang hợp lệ theo tổng giá trị đơn hàng.');
    } else {
      const tiersStr = validTiers
        .map((t) => `đơn từ ${formatVnd(t.minAmount)} giảm ${formatVnd(t.discountAmount)}`)
        .join('; ');
      parts.push(`Tự động giảm theo tổng tiền giỏ hàng với các mốc: ${tiersStr}.`);
    }
  } else {
    const code = form.voucherCode.trim().toUpperCase() || '[CHƯA CÓ MÃ]';
    const val = Number(form.voucherDiscountValue) || 0;
    const maxD = Number(form.voucherMaxDiscount) || 0;
    const minOrd = Number(form.voucherMinOrderAmount) || 0;
    const discountDesc =
      form.voucherDiscountMode === 'PERCENT'
        ? `giảm ${val}%${maxD > 0 ? ` (tối đa ${formatVnd(maxD)})` : ''}`
        : `giảm thẳng ${formatVnd(val)}`;
    parts.push(
      `Khách nhập hoặc lưu mã ${code} để được ${discountDesc}${
        minOrd > 0 ? ` cho đơn hàng tối thiểu ${formatVnd(minOrd)}` : ' (không yêu cầu đơn tối thiểu)'
      }.`,
    );
  }

  if (form.startAt && form.endAt) {
    parts.push(`Hiệu lực từ ${formatDateTimeDisplay(form.startAt)} đến ${formatDateTimeDisplay(form.endAt)}.`);
  }

  const totalLimit = Number(form.usageLimit) || 0;
  const perLimit = Number(form.perCustomerLimit) || 0;
  const limitPieces: string[] = [];
  limitPieces.push(totalLimit > 0 ? `tối đa ${totalLimit} lượt toàn hệ thống` : 'không giới hạn tổng lượt');
  if (perLimit > 0) {
    limitPieces.push(`mỗi khách dùng tối đa ${perLimit} lần`);
  }
  parts.push(`Áp dụng cho ${AUDIENCE_LABELS[form.targetAudience].toLowerCase()}, ${limitPieces.join(', ')}.`);

  const stackList: string[] = [];
  if (form.stacking.withProductPromo) stackList.push('KM sản phẩm khác');
  if (form.stacking.withOrderPromo) stackList.push('KM tổng đơn');
  if (form.stacking.withOtherVoucher) stackList.push('mã voucher khác');
  if (stackList.length === 0) {
    parts.push('Không cho phép cộng dồn với các chương trình khuyến mãi khác.');
  } else {
    parts.push(`Cho phép cộng dồn cùng: ${stackList.join(', ')}.`);
  }

  return parts.join(' ');
}

export function generateRandomVoucherCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `FIT${suffix}`;
}

export function createDefaultFormState(): PromotionFormState {
  return {
    editingId: null,
    kind: 'VOUCHER',
    name: '',
    voucherCode: '',

    productScope: 'ALL',
    categoryIds: [],
    productIds: [],
    productDiscountMode: 'PERCENT',
    productDiscountValue: '20',
    productMaxDiscount: '50000',

    orderTiers: [
      { id: 'tier-1', minAmount: '500000', discountAmount: '80000' },
      { id: 'tier-2', minAmount: '1000000', discountAmount: '180000' },
    ],

    voucherDiscountMode: 'PERCENT',
    voucherDiscountValue: '15',
    voucherMaxDiscount: '100000',
    voucherMinOrderAmount: '300000',

    startAt: '2026-12-13T08:00',
    endAt: '2026-12-31T23:59',
    usageLimit: '200',
    perCustomerLimit: '1',
    targetAudience: 'ALL',

    stacking: {
      withProductPromo: true,
      withOrderPromo: false,
      withOtherVoucher: false,
    },
  };
}

export function campaignToFormState(promo: PromotionCampaign): PromotionFormState {
  return {
    editingId: promo.id,
    kind: promo.kind,
    name: promo.name,
    voucherCode: promo.voucherCode || '',

    productScope: promo.productScope,
    categoryIds: [...promo.categoryIds],
    productIds: [...promo.productIds],
    productDiscountMode: promo.productDiscountMode,
    productDiscountValue: String(promo.productDiscountValue),
    productMaxDiscount: promo.productMaxDiscount != null ? String(promo.productMaxDiscount) : '',

    orderTiers:
      promo.orderTiers.length > 0
        ? promo.orderTiers.map((t, idx) => ({
            id: `tier-${idx + 1}`,
            minAmount: String(t.minAmount),
            discountAmount: String(t.discountAmount),
          }))
        : [{ id: 'tier-1', minAmount: '500000', discountAmount: '80000' }],

    voucherDiscountMode: promo.voucherDiscountMode,
    voucherDiscountValue: String(promo.voucherDiscountValue),
    voucherMaxDiscount: promo.voucherMaxDiscount != null ? String(promo.voucherMaxDiscount) : '',
    voucherMinOrderAmount: String(promo.voucherMinOrderAmount ?? 0),

    startAt: promo.startAt,
    endAt: promo.endAt,
    usageLimit: promo.usageLimit != null ? String(promo.usageLimit) : '',
    perCustomerLimit: promo.perCustomerLimit != null ? String(promo.perCustomerLimit) : '',
    targetAudience: promo.targetAudience,

    stacking: { ...promo.stacking },
  };
}

export const INITIAL_PROMOTIONS: PromotionCampaign[] = [
  {
    id: 'promo-1',
    kind: 'PRODUCT',
    name: 'Flash Sale Whey & Thực phẩm bổ sung cuối tuần',
    productScope: 'CATEGORIES',
    categoryIds: [1],
    categoryNames: ['Thực phẩm bổ sung'],
    productIds: [],
    productNames: [],
    productDiscountMode: 'PERCENT',
    productDiscountValue: 20,
    productMaxDiscount: 50000,
    orderTiers: [],
    voucherDiscountMode: 'PERCENT',
    voucherDiscountValue: 0,
    voucherMaxDiscount: null,
    voucherMinOrderAmount: 0,
    startAt: '2026-12-10T08:00',
    endAt: '2026-12-22T23:59',
    usageLimit: 200,
    usedCount: 142,
    perCustomerLimit: 2,
    targetAudience: 'ALL',
    stacking: { withProductPromo: false, withOrderPromo: true, withOtherVoucher: true },
    isEnabled: true,
    createdAt: '2026-12-09T09:00:00Z',
  },
  {
    id: 'promo-2',
    kind: 'ORDER_TOTAL',
    name: 'Mua đơn lớn giảm bậc thang Cuối năm',
    productScope: 'ALL',
    categoryIds: [],
    categoryNames: [],
    productIds: [],
    productNames: [],
    productDiscountMode: 'PERCENT',
    productDiscountValue: 0,
    productMaxDiscount: null,
    orderTiers: [
      { minAmount: 500000, discountAmount: 80000 },
      { minAmount: 1000000, discountAmount: 180000 },
      { minAmount: 2000000, discountAmount: 400000 },
    ],
    voucherDiscountMode: 'FIXED',
    voucherDiscountValue: 0,
    voucherMaxDiscount: null,
    voucherMinOrderAmount: 0,
    startAt: '2026-12-01T00:00',
    endAt: '2026-12-31T23:59',
    usageLimit: 500,
    usedCount: 318,
    perCustomerLimit: 5,
    targetAudience: 'ALL',
    stacking: { withProductPromo: true, withOrderPromo: false, withOtherVoucher: false },
    isEnabled: true,
    createdAt: '2026-12-01T08:00:00Z',
  },
  {
    id: 'promo-3',
    kind: 'VOUCHER',
    name: 'Voucher Tri ân Hội viên VIP Tháng 12',
    voucherCode: 'VIPGYM20',
    productScope: 'ALL',
    categoryIds: [],
    categoryNames: [],
    productIds: [],
    productNames: [],
    productDiscountMode: 'PERCENT',
    productDiscountValue: 0,
    productMaxDiscount: null,
    orderTiers: [],
    voucherDiscountMode: 'PERCENT',
    voucherDiscountValue: 20,
    voucherMaxDiscount: 150000,
    voucherMinOrderAmount: 500000,
    startAt: '2026-12-05T00:00',
    endAt: '2026-12-28T23:59',
    usageLimit: 100,
    usedCount: 89,
    perCustomerLimit: 1,
    targetAudience: 'VIP',
    stacking: { withProductPromo: true, withOrderPromo: false, withOtherVoucher: false },
    isEnabled: true,
    createdAt: '2026-12-05T08:00:00Z',
  },
  {
    id: 'promo-4',
    kind: 'VOUCHER',
    name: 'Ưu đãi Chào Hội viên Mới - Giảm 50K',
    voucherCode: 'TANBINH50K',
    productScope: 'ALL',
    categoryIds: [],
    categoryNames: [],
    productIds: [],
    productNames: [],
    productDiscountMode: 'PERCENT',
    productDiscountValue: 0,
    productMaxDiscount: null,
    orderTiers: [],
    voucherDiscountMode: 'FIXED',
    voucherDiscountValue: 50000,
    voucherMaxDiscount: null,
    voucherMinOrderAmount: 300000,
    startAt: '2026-12-20T09:00',
    endAt: '2027-01-15T23:59',
    usageLimit: 300,
    usedCount: 0,
    perCustomerLimit: 1,
    targetAudience: 'NEW',
    stacking: { withProductPromo: true, withOrderPromo: true, withOtherVoucher: false },
    isEnabled: true,
    createdAt: '2026-12-12T10:00:00Z',
  },
  {
    id: 'promo-5',
    kind: 'PRODUCT',
    name: 'Đồng giá Bình lắc & Phụ kiện tập Gym',
    productScope: 'PRODUCTS',
    categoryIds: [],
    categoryNames: [],
    productIds: [1, 2, 3],
    productNames: ['Bình lắc Shaker FITOS 750ml', 'Găng tay tập tạ ProGear', 'Dây kháng lực Mini Band'],
    productDiscountMode: 'FLAT_PRICE',
    productDiscountValue: 49000,
    productMaxDiscount: null,
    orderTiers: [],
    voucherDiscountMode: 'FIXED',
    voucherDiscountValue: 0,
    voucherMaxDiscount: null,
    voucherMinOrderAmount: 0,
    startAt: '2026-12-01T00:00',
    endAt: '2026-12-30T23:59',
    usageLimit: 150,
    usedCount: 64,
    perCustomerLimit: 3,
    targetAudience: 'ALL',
    stacking: { withProductPromo: false, withOrderPromo: false, withOtherVoucher: true },
    isEnabled: false,
    createdAt: '2026-12-01T07:00:00Z',
  },
  {
    id: 'promo-6',
    kind: 'ORDER_TOTAL',
    name: 'Tuần lễ Siêu Sale Black Friday FITOS',
    productScope: 'ALL',
    categoryIds: [],
    categoryNames: [],
    productIds: [],
    productNames: [],
    productDiscountMode: 'PERCENT',
    productDiscountValue: 0,
    productMaxDiscount: null,
    orderTiers: [
      { minAmount: 500000, discountAmount: 80000 },
      { minAmount: 1000000, discountAmount: 200000 },
    ],
    voucherDiscountMode: 'FIXED',
    voucherDiscountValue: 0,
    voucherMaxDiscount: null,
    voucherMinOrderAmount: 0,
    startAt: '2026-11-20T00:00',
    endAt: '2026-11-30T23:59',
    usageLimit: 500,
    usedCount: 500,
    perCustomerLimit: 2,
    targetAudience: 'ALL',
    stacking: { withProductPromo: true, withOrderPromo: false, withOtherVoucher: false },
    isEnabled: true,
    createdAt: '2026-11-18T08:00:00Z',
  },
];


export function dtoToCampaign(dto: PromotionDto): PromotionCampaign {
  const cfg = (dto.config || {}) as Record<string, unknown>;
  const kind: CampaignKind =
    dto.campaignKind ||
    (dto.promoType === 'STEP_AMOUNT' || dto.promoType === 'TIERED' ? 'ORDER_TOTAL' : 'VOUCHER');

  const startAt =
    typeof cfg.startAt === 'string' && cfg.startAt
      ? cfg.startAt
      : dto.validFrom
        ? `${dto.validFrom}T00:00`
        : '';
  const endAt =
    typeof cfg.endAt === 'string' && cfg.endAt
      ? cfg.endAt
      : dto.validUntil
        ? `${dto.validUntil}T23:59`
        : '';

  const stackingRaw = (cfg.stacking || {}) as Record<string, unknown>;
  const stacking: StackingRules = {
    withProductPromo:
      typeof stackingRaw.withProductPromo === 'boolean' ? stackingRaw.withProductPromo : true,
    withOrderPromo:
      typeof stackingRaw.withOrderPromo === 'boolean' ? stackingRaw.withOrderPromo : true,
    withOtherVoucher:
      typeof stackingRaw.withOtherVoucher === 'boolean' ? stackingRaw.withOtherVoucher : false,
  };

  const targetAudience: TargetAudience =
    cfg.targetAudience === 'NEW' || cfg.targetAudience === 'VIP' || cfg.targetAudience === 'ALL'
      ? cfg.targetAudience
      : dto.vipOnly
        ? 'VIP'
        : 'ALL';

  const rawTiers = Array.isArray(cfg.orderTiers)
    ? (cfg.orderTiers as { minAmount: number; discountAmount: number }[])
    : dto.promoType === 'STEP_AMOUNT' && dto.stepAmount
      ? [1, 2, 3].map((m) => ({
          minAmount: Number(dto.stepAmount) * m,
          discountAmount: Number(dto.discountValue) * m,
        }))
      : [];

  return {
    id: `db-${dto.id}`,
    backendId: dto.id,
    code: dto.code,
    kind,
    name: dto.name,
    voucherCode: kind === 'VOUCHER' ? dto.code : undefined,
    backendPromoType: dto.promoType,
    stepAmount: dto.stepAmount ?? null,
    stepDiscountValue: dto.promoType === 'STEP_AMOUNT' ? Number(dto.discountValue) : null,

    productScope:
      cfg.productScope === 'CATEGORIES' || cfg.productScope === 'PRODUCTS' || cfg.productScope === 'ALL'
        ? cfg.productScope
        : 'ALL',
    categoryIds: Array.isArray(cfg.categoryIds) ? cfg.categoryIds.map(Number) : [],
    categoryNames: Array.isArray(cfg.categoryNames) ? cfg.categoryNames.map(String) : [],
    productIds: Array.isArray(cfg.productIds) ? cfg.productIds.map(Number) : [],
    productNames: Array.isArray(cfg.productNames) ? cfg.productNames.map(String) : [],
    productDiscountMode:
      dto.promoType === 'FLAT_PRICE'
        ? 'FLAT_PRICE'
        : dto.promoType === 'FIXED'
          ? 'FIXED'
          : 'PERCENT',
    productDiscountValue: kind === 'PRODUCT' ? Number(dto.discountValue) : 0,
    productMaxDiscount:
      kind === 'PRODUCT' && dto.maxDiscountAmount != null ? Number(dto.maxDiscountAmount) : null,

    orderTiers: rawTiers,

    voucherDiscountMode: dto.promoType === 'FIXED' ? 'FIXED' : 'PERCENT',
    voucherDiscountValue: kind === 'VOUCHER' ? Number(dto.discountValue) : 0,
    voucherMaxDiscount:
      kind === 'VOUCHER' && dto.maxDiscountAmount != null ? Number(dto.maxDiscountAmount) : null,
    voucherMinOrderAmount: Number(dto.minOrderAmount ?? 0),

    startAt,
    endAt,
    usageLimit: dto.usageLimit ?? null,
    usedCount: Number(dto.usedCount ?? 0),
    perCustomerLimit:
      cfg.perCustomerLimit != null && Number(cfg.perCustomerLimit) > 0
        ? Number(cfg.perCustomerLimit)
        : null,
    targetAudience,

    stacking,
    isEnabled: Boolean(dto.isActive),
    isDraft: Boolean(cfg.isDraft),
    createdAt: dto.createdAt || new Date().toISOString(),
  };
}

export function campaignToSavePayload(campaign: PromotionCampaign): Record<string, unknown> {
  const code =
    campaign.kind === 'VOUCHER'
      ? (campaign.voucherCode || campaign.code || generateRandomVoucherCode()).toUpperCase()
      : (
          campaign.code ||
          `${campaign.kind === 'PRODUCT' ? 'PROD' : 'ORD'}-${Date.now().toString(36).toUpperCase()}`
        ).toUpperCase();

  let promoType: PromotionDto['promoType'] = 'PERCENT';
  let discountValue = 10;
  let stepAmount: number | null = null;
  let minOrderAmount = 0;
  let maxDiscountAmount: number | null = null;
  let autoApply = false;

  if (campaign.kind === 'PRODUCT') {
    promoType =
      campaign.productDiscountMode === 'FLAT_PRICE'
        ? 'FLAT_PRICE'
        : campaign.productDiscountMode === 'FIXED'
          ? 'FIXED'
          : 'PERCENT';
    discountValue = Math.max(0.01, campaign.productDiscountValue);
    maxDiscountAmount = campaign.productMaxDiscount ?? null;
    autoApply = true;
  } else if (campaign.kind === 'ORDER_TOTAL') {
    if (campaign.backendPromoType === 'STEP_AMOUNT' && campaign.stepAmount && campaign.stepDiscountValue) {
      promoType = 'STEP_AMOUNT';
      stepAmount = campaign.stepAmount;
      discountValue = Math.max(0.01, campaign.stepDiscountValue);
      minOrderAmount = campaign.stepAmount;
      maxDiscountAmount = campaign.voucherMaxDiscount ?? campaign.productMaxDiscount ?? 500000;
    } else {
      const firstTier = campaign.orderTiers[0];
      promoType = 'TIERED';
      discountValue = Math.max(0.01, firstTier?.discountAmount ?? 50000);
      minOrderAmount = Math.max(0, firstTier?.minAmount ?? 0);
    }
    autoApply = true;
  } else {
    promoType = campaign.voucherDiscountMode === 'FIXED' ? 'FIXED' : 'PERCENT';
    discountValue = Math.max(0.01, campaign.voucherDiscountValue);
    minOrderAmount = Math.max(0, campaign.voucherMinOrderAmount);
    maxDiscountAmount = campaign.voucherMaxDiscount ?? null;
    autoApply = false;
  }

  return {
    code,
    name: campaign.name,
    description: null,
    promoType,
    campaignKind: campaign.kind,
    discountValue,
    stepAmount,
    minOrderAmount,
    minQuantity: 1,
    maxDiscountAmount,
    vipOnly: campaign.targetAudience === 'VIP',
    autoApply,
    usageLimit: campaign.usageLimit ?? null,
    validFrom: campaign.startAt ? campaign.startAt.slice(0, 10) : null,
    validUntil: campaign.endAt ? campaign.endAt.slice(0, 10) : null,
    isActive: campaign.isEnabled,
    config: {
      productScope: campaign.productScope,
      categoryIds: campaign.categoryIds,
      categoryNames: campaign.categoryNames,
      productIds: campaign.productIds,
      productNames: campaign.productNames,
      productDiscountMode: campaign.productDiscountMode,
      orderTiers: campaign.orderTiers,
      startAt: campaign.startAt || null,
      endAt: campaign.endAt || null,
      perCustomerLimit: campaign.perCustomerLimit ?? null,
      targetAudience: campaign.targetAudience,
      stacking: campaign.stacking,
      isDraft: Boolean(campaign.isDraft),
    },
  };
}
