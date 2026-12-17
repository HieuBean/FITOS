import api from '@/lib/api';
import { extractPageContent } from '@/lib/contracts';

// ==========================================
// TYPES — MODULE BÁN LẺ / POS / NCC / KHUYẾN MÃI
// ==========================================

export type ProductUnit = 'VIEN' | 'CHAI' | 'HOP' | 'CAI' | 'DOI' | 'BO' | 'GOI' | 'KG';

export const UNIT_LABELS: Record<string, string> = {
  VIEN: 'viên',
  CHAI: 'chai',
  HOP: 'hộp',
  CAI: 'cái',
  DOI: 'đôi',
  BO: 'bộ',
  GOI: 'gói',
  KG: 'kg',
};

export const UNIT_OPTIONS: { value: ProductUnit; label: string }[] = [
  { value: 'HOP', label: 'Hộp' },
  { value: 'CHAI', label: 'Chai' },
  { value: 'CAI', label: 'Cái' },
  { value: 'DOI', label: 'Đôi' },
  { value: 'BO', label: 'Bộ' },
  { value: 'GOI', label: 'Gói' },
  { value: 'VIEN', label: 'Viên' },
  { value: 'KG', label: 'Kg' },
];

export const PAYMENT_METHODS: { value: string; label: string; short: string }[] = [
  { value: 'CASH', label: 'Tiền mặt', short: 'TM' },
  { value: 'CARD', label: 'Thẻ ngân hàng', short: 'Thẻ' },
  { value: 'BANK_TRANSFER', label: 'Chuyển khoản', short: 'CK' },
  { value: 'VNPAY', label: 'VNPay', short: 'VNPay' },
  { value: 'MOMO', label: 'MoMo', short: 'MoMo' },
  { value: 'OTHER', label: 'Khác', short: 'Khác' },
];

export function resolveImageUrl(url?: string | null): string | null {
  if (!url) return null;
  if (
    url.startsWith('data:') ||
    url.startsWith('http://') ||
    url.startsWith('https://') ||
    url.startsWith('/assets/')
  ) {
    return url;
  }
  const backendBase = (process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:8080/api').replace(/\/api\/?$/, '');
  return url.startsWith('/') ? `${backendBase}${url}` : `${backendBase}/${url}`;
}

export interface CategoryDto {
  id: number;
  name: string;
  description?: string | null;
  sortOrder: number;
  isActive: boolean;
  productCount: number;
}

export interface ProductDto {
  id: number;
  sku: string;
  barcode?: string | null;
  name: string;
  description?: string | null;
  categoryId?: number | null;
  categoryName?: string | null;
  unit: ProductUnit;
  unitLabel: string;
  costPrice: number;
  sellPrice: number;
  vatRate: number;
  stockQuantity: number;
  lowStockThreshold: number;
  trackInventory: boolean;
  imageUrl?: string | null;
  isActive: boolean;
  lowStock: boolean;
  outOfStock: boolean;
}

export interface SupplierDto {
  id: number;
  code: string;
  name: string;
  contactPerson?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  taxCode?: string | null;
  note?: string | null;
  isActive: boolean;
  receiptCount: number;
  totalPurchased: number;
  createdAt?: string | null;
}

export type PromoType = 'PERCENT' | 'FIXED' | 'STEP_AMOUNT' | 'FLAT_PRICE' | 'TIERED';

export type PromoCampaignKind = 'PRODUCT' | 'ORDER_TOTAL' | 'VOUCHER';

export interface PromotionDto {
  id: number;
  code: string;
  name: string;
  description?: string | null;
  promoType: PromoType;
  campaignKind?: PromoCampaignKind;
  config?: Record<string, unknown> | null;
  discountValue: number;
  stepAmount?: number | null;
  minOrderAmount: number;
  minQuantity: number;
  maxDiscountAmount?: number | null;
  vipOnly: boolean;
  autoApply: boolean;
  usageLimit?: number | null;
  usedCount: number;
  validFrom?: string | null;
  validUntil?: string | null;
  isActive: boolean;
  ruleSummary: string;
  createdAt?: string | null;
}

export interface VipStatusDto {
  isVip: boolean;
  vipTier: 'STANDARD' | 'SILVER' | 'VIP' | 'VVIP' | string;
  vipLabel: string;
  vipDiscountPercent: number;
  netSpent: number;
  paidOrders: number;
  vipThreshold: number;
  amountToVip: number;
}

export interface AvailableVoucherDto {
  id: number;
  code: string;
  name: string;
  description?: string | null;
  promoType: PromoType;
  discountValue: number;
  stepAmount?: number | null;
  minOrderAmount: number;
  minQuantity: number;
  maxDiscountAmount?: number | null;
  vipOnly: boolean;
  autoApply: boolean;
  ruleSummary: string;
  eligible: boolean;
  ineligibleReason?: string | null;
  estimatedDiscount: number;
  campaignKind?: PromoCampaignKind;
}

export interface PricingPreviewDto {
  originalAmount: number;
  autoPromoDiscount: number;
  vipDiscount: number;
  voucherDiscount: number;
  manualDiscount: number;
  totalDiscount: number;
  finalAmount: number;
  appliedPromotionId?: number | null;
  appliedCode?: string | null;
  discountReason?: string | null;
  customerVip: VipStatusDto;
  breakdown: { code: string; label: string; amount: number }[];
  availableVouchers: AvailableVoucherDto[];
}

export interface InventoryMovementDto {
  id: number;
  transactionType: string;
  productId: number;
  productName?: string | null;
  unit?: string | null;
  quantityDelta: number;
  stockBefore: number;
  stockAfter: number;
  unitCost?: number | null;
  orderId?: number | null;
  orderReference?: string | null;
  note?: string | null;
  createdByName?: string | null;
  createdAt: string;
}

export interface LowStockDto {
  id: number;
  sku: string;
  name: string;
  categoryName?: string | null;
  unit: string;
  stockQuantity: number;
  lowStockThreshold: number;
  shortage: number;
  severity: 'LOW' | 'OUT_OF_STOCK';
}

export interface RetailOrderItemDto {
  id: number;
  itemType: 'PRODUCT' | 'PLAN' | 'BOOKING';
  productId?: number | null;
  planId?: number | null;
  sessionId?: number | null;
  itemName: string;
  unit?: string | null;
  unitLabel?: string | null;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  vatRate: number;
  vatAmount: number;
}

export interface RetailOrderDto {
  id: number;
  orderReference: string;
  orderType: string;
  salesChannel?: 'ONLINE' | 'POS' | string;
  status: string;
  customerId: number;
  customerName?: string | null;
  customerPhone?: string | null;
  shippingAddress?: string | null;
  customerIsVip?: boolean;
  customerVipLabel?: string | null;
  subtotalAmount: number;
  discountAmount: number;
  discountCode?: string | null;
  discountReason?: string | null;
  taxAmount: number;
  totalAmount: number;
  itemCount: number;
  items: RetailOrderItemDto[];
  paymentMethod?: string | null;
  paymentStatus?: string | null;
  cashReceived?: number | null;
  changeDue?: number | null;
  notes?: string | null;
  parentOrderId?: number | null;
  confirmedByUserId?: number | null;
  confirmedByCode?: string | null;
  confirmedByName?: string | null;
  confirmedAt?: string | null;
  paidAt?: string | null;
  createdAt: string;
  idempotentReplay?: boolean;
}

export interface StaffConfirmOptionDto {
  id: number;
  employeeCode: string;
  fullName: string;
  roleLabel: string;
}

export interface StudioEmployeeDto {
  id: number;
  employeeCode: string;
  fullName: string;
  position: string;
  phone?: string | null;
  isActive: boolean;
  createdAt?: string | null;
}

export interface EmployeeLookupDto {
  query: string;
  matched: boolean;
  ambiguous: boolean;
  message: string;
  resolvedEmployee?: StudioEmployeeDto | null;
  candidates: StudioEmployeeDto[];
}

export interface ReceiptDto {
  studioName: string;
  studioAddress?: string | null;
  studioPhone?: string | null;
  orderReference: string;
  issuedAt: string;
  cashierCode?: string | null;
  cashierName?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  shippingAddress?: string | null;
  customerIsVip?: boolean;
  customerVipLabel?: string | null;
  items: RetailOrderItemDto[];
  subtotal: number;
  discount: number;
  discountCode?: string | null;
  discountReason?: string | null;
  vat: number;
  total: number;
  paymentMethod?: string | null;
  cashReceived?: number | null;
  changeDue?: number | null;
  note?: string | null;
}

export interface DailySalesSummaryDto {
  date: string;
  grossRevenue: number;
  returnAmount: number;
  netRevenue: number;
  vatTotal: number;
  cogs: number;
  grossProfit: number;
  orderCount: number;
  itemCount: number;
  byPaymentMethod: { method: string; amount: number; count: number }[];
  byCategory: { categoryName: string; quantity: number; amount: number }[];
  topProducts: { productId: number; name: string; quantity: number; amount: number }[];
}

export interface CartLine {
  key: string;
  productId: number;
  name: string;
  unit: string;
  unitLabel: string;
  unitPrice: number;
  quantity: number;
  stockQuantity: number;
  vatRate: number;
  imageUrl?: string | null;
}

// ==========================================
// API — CATALOG & PRODUCT IMAGES
// ==========================================

export async function listCategories(includeInactive = false): Promise<CategoryDto[]> {
  const res = await api.get('/retail/categories', { params: { includeInactive } });
  return Array.isArray(res.data) ? res.data : [];
}

export async function createCategory(payload: {
  name: string;
  description?: string;
  sortOrder?: number;
  isActive?: boolean;
}): Promise<CategoryDto> {
  const res = await api.post('/retail/categories', payload);
  return res.data;
}

export async function updateCategory(
  id: number,
  payload: { name: string; description?: string; sortOrder?: number; isActive?: boolean },
): Promise<CategoryDto> {
  const res = await api.put(`/retail/categories/${id}`, payload);
  return res.data;
}

export async function toggleCategory(id: number): Promise<CategoryDto> {
  const res = await api.patch(`/retail/categories/${id}/toggle`);
  return res.data;
}

export async function searchProducts(params: {
  search?: string;
  categoryId?: number | null;
  activeOnly?: boolean;
  page?: number;
  size?: number;
}): Promise<{ content: ProductDto[]; totalElements: number; totalPages: number }> {
  const res = await api.get('/retail/products', {
    params: {
      search: params.search || undefined,
      categoryId: params.categoryId ?? undefined,
      activeOnly: params.activeOnly ?? true,
      page: params.page ?? 0,
      size: params.size ?? 50,
    },
  });
  const content = extractPageContent<ProductDto>(res.data);
  return {
    content,
    totalElements: res.data?.totalElements ?? content.length,
    totalPages: res.data?.totalPages ?? 1,
  };
}

export async function getProductByBarcode(barcode: string): Promise<ProductDto | null> {
  try {
    const res = await api.get(`/retail/products/barcode/${encodeURIComponent(barcode)}`);
    return res.data;
  } catch (err: any) {
    if (err?.response?.status === 404) return null;
    throw err;
  }
}

export async function getProduct(id: number): Promise<ProductDto> {
  const res = await api.get(`/retail/products/${id}`);
  return res.data;
}

export async function createProduct(payload: Record<string, unknown>): Promise<ProductDto> {
  const res = await api.post('/retail/products', payload);
  return res.data;
}

export async function updateProduct(id: number, payload: Record<string, unknown>): Promise<ProductDto> {
  const res = await api.put(`/retail/products/${id}`, payload);
  return res.data;
}

export async function toggleProduct(id: number): Promise<ProductDto> {
  const res = await api.patch(`/retail/products/${id}/toggle`);
  return res.data;
}

export async function uploadProductImage(file: File): Promise<{ id: number; imageUrl: string }> {
  const form = new FormData();
  form.append('file', file);
  const res = await api.post('/retail/products/upload-image', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data;
}

// ==========================================
// API — SUPPLIERS
// ==========================================

export async function listSuppliers(params?: { search?: string; includeInactive?: boolean }): Promise<SupplierDto[]> {
  const res = await api.get('/suppliers', { params });
  return Array.isArray(res.data) ? res.data : [];
}

export async function createSupplier(payload: Record<string, unknown>): Promise<SupplierDto> {
  const res = await api.post('/suppliers', payload);
  return res.data;
}

export async function updateSupplier(id: number, payload: Record<string, unknown>): Promise<SupplierDto> {
  const res = await api.put(`/suppliers/${id}`, payload);
  return res.data;
}

export async function toggleSupplier(id: number): Promise<SupplierDto> {
  const res = await api.patch(`/suppliers/${id}/toggle`);
  return res.data;
}

// ==========================================
// API — PROMOTIONS & PRICING PREVIEW
// ==========================================

export interface PromotionAppliedOrderDto {
  orderId: number;
  orderReference: string;
  customerName: string;
  customerPhone?: string | null;
  employeeCode?: string | null;
  employeeName: string;
  subtotalAmount: number;
  discountAmount: number;
  totalAmount: number;
  paidAt: string;
}

export async function listPromotionAppliedOrders(id: number): Promise<PromotionAppliedOrderDto[]> {
  const res = await api.get(`/promotions/${id}/orders`);
  return Array.isArray(res.data) ? res.data : [];
}

export async function listPromotions(includeInactive = false): Promise<PromotionDto[]> {
  const res = await api.get('/promotions', { params: { includeInactive } });
  return Array.isArray(res.data) ? res.data : [];
}

export async function createPromotion(payload: Record<string, unknown>): Promise<PromotionDto> {
  const res = await api.post('/promotions', payload);
  return res.data;
}

export async function updatePromotion(id: number, payload: Record<string, unknown>): Promise<PromotionDto> {
  const res = await api.put(`/promotions/${id}`, payload);
  return res.data;
}

export async function togglePromotion(id: number): Promise<PromotionDto> {
  const res = await api.patch(`/promotions/${id}/toggle`);
  return res.data;
}

export async function deletePromotion(id: number): Promise<void> {
  await api.delete(`/promotions/${id}`);
}

export async function previewPricing(payload: {
  customerId?: number | null;
  subtotal: number;
  totalQuantity?: number;
  discountCode?: string | null;
  manualDiscountAmount?: number | null;
  items?: {
    productId?: number | null;
    categoryId?: number | null;
    planId?: number | null;
    quantity: number;
    unitPrice: number;
  }[];
}): Promise<PricingPreviewDto> {
  const res = await api.post('/promotions/preview', payload);
  return res.data;
}

// ==========================================
// API — INVENTORY
// ==========================================

export async function stockIn(payload: {
  productId: number;
  quantity: number;
  unitCost: number;
  note?: string;
}): Promise<InventoryMovementDto> {
  const res = await api.post('/retail/inventory/stock-in', payload);
  return res.data;
}

export async function adjustStock(payload: {
  productId: number;
  newQuantity: number;
  reason: string;
}): Promise<InventoryMovementDto> {
  const res = await api.post('/retail/inventory/adjust', payload);
  return res.data;
}

export async function lowStock(): Promise<LowStockDto[]> {
  const res = await api.get('/retail/inventory/low-stock');
  return Array.isArray(res.data) ? res.data : [];
}

export async function inventoryMovements(params: {
  productId?: number | null;
  page?: number;
  size?: number;
}): Promise<{ content: InventoryMovementDto[]; totalElements: number }> {
  const res = await api.get('/retail/inventory/movements', {
    params: { productId: params.productId ?? undefined, page: params.page ?? 0, size: params.size ?? 30 },
  });
  const content = extractPageContent<InventoryMovementDto>(res.data);
  return { content, totalElements: res.data?.totalElements ?? content.length };
}

// ==========================================
// API — ORDERS (POS)
// ==========================================

export async function createRetailOrder(payload: {
  customerId: number;
  items: { productId?: number; planId?: number; sessionId?: number; quantity: number }[];
  discountAmount?: number;
  discountCode?: string;
  paymentMethod?: string;
  cashReceived?: number;
  notes?: string;
  clientRequestId?: string;
}): Promise<RetailOrderDto> {
  const res = await api.post('/retail/orders', payload);
  return res.data;
}

export async function payRetailOrder(
  orderId: number,
  payload: { paymentMethod: string; transactionRef?: string; cashReceived?: number },
): Promise<RetailOrderDto> {
  const res = await api.post(`/retail/orders/${orderId}/pay`, payload);
  return res.data;
}

export async function confirmRetailOrder(
  orderId: number,
  payload: {
    employeeName?: string;
    employeeId?: number;
    paymentMethod?: string;
    cashReceived?: number;
    note?: string;
  },
): Promise<RetailOrderDto> {
  const res = await api.post(`/retail/orders/${orderId}/confirm`, payload);
  return res.data;
}

export async function listConfirmingStaff(): Promise<StaffConfirmOptionDto[]> {
  const res = await api.get('/retail/orders/staff');
  return Array.isArray(res.data) ? res.data : [];
}

export async function listStudioEmployees(includeInactive = false): Promise<StudioEmployeeDto[]> {
  const res = await api.get('/employees', { params: { includeInactive } });
  return Array.isArray(res.data) ? res.data : [];
}

export async function lookupStudioEmployeeByName(name: string): Promise<EmployeeLookupDto> {
  const res = await api.get('/employees/lookup', { params: { name } });
  return res.data;
}

export async function createStudioEmployee(payload: {
  fullName: string;
  employeeCode?: string;
  position?: string;
  phone?: string;
  isActive?: boolean;
}): Promise<StudioEmployeeDto> {
  const res = await api.post('/employees', payload);
  return res.data;
}

export async function updateStudioEmployee(
  id: number,
  payload: {
    fullName: string;
    employeeCode?: string;
    position?: string;
    phone?: string;
    isActive?: boolean;
  },
): Promise<StudioEmployeeDto> {
  const res = await api.put(`/employees/${id}`, payload);
  return res.data;
}

export async function toggleStudioEmployee(id: number): Promise<StudioEmployeeDto> {
  const res = await api.patch(`/employees/${id}/toggle`);
  return res.data;
}

export async function fetchPublicCustomerOrders(params: {
  phone?: string;
  refs?: string[];
}): Promise<RetailOrderDto[]> {
  const query = new URLSearchParams();
  if (params.phone && params.phone.trim()) {
    query.set('phone', params.phone.trim());
  }
  if (params.refs && params.refs.length > 0) {
    params.refs.forEach((r) => {
      if (r && r.trim()) query.append('refs', r.trim());
    });
  }
  const qs = query.toString();
  const res = await api.get(`/public/storefront/orders${qs ? `?${qs}` : ''}`);
  return Array.isArray(res.data) ? res.data : [];
}

export async function listRetailOrders(params: {
  status?: string;
  page?: number;
  size?: number;
}): Promise<{ content: RetailOrderDto[]; totalElements: number }> {
  const res = await api.get('/retail/orders', {
    params: { status: params.status || undefined, page: params.page ?? 0, size: params.size ?? 20 },
  });
  const content = extractPageContent<RetailOrderDto>(res.data);
  return { content, totalElements: res.data?.totalElements ?? content.length };
}

export async function getRetailOrder(id: number): Promise<RetailOrderDto> {
  const res = await api.get(`/retail/orders/${id}`);
  return res.data;
}

export async function getReceipt(id: number): Promise<ReceiptDto> {
  const res = await api.get(`/retail/orders/${id}/receipt`);
  return res.data;
}

export async function cancelRetailOrder(id: number): Promise<RetailOrderDto> {
  const res = await api.patch(`/retail/orders/${id}/cancel`);
  return res.data;
}

export async function returnRetailOrder(
  id: number,
  payload: { items: { orderItemId: number; quantity: number }[]; reason: string },
): Promise<RetailOrderDto> {
  const res = await api.post(`/retail/orders/${id}/return`, payload);
  return res.data;
}

export async function quickCustomer(payload: {
  fullName: string;
  phone: string;
}): Promise<{ id: number; fullName: string; phone: string; created: boolean }> {
  const res = await api.post('/retail/orders/quick-customer', payload);
  return res.data;
}

export async function dailySalesSummary(date?: string): Promise<DailySalesSummaryDto> {
  const res = await api.get('/retail/reports/daily', { params: { date } });
  return res.data;
}
