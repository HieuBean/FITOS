'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import api from '@/lib/api';
import RoleGuard from '@/components/RoleGuard';
import PurchaseReceiptsPanel from '@/components/PurchaseReceiptsPanel';
import { formatCurrency } from '@/lib/contracts';
import { calculateStoredSellPrice, preVatPriceFromGross, type OriginalRetailPrice } from '@/lib/retailPrice';
import {
  CategoryDto,
  InventoryMovementDto,
  LowStockDto,
  ProductDto,
  ProductUnit,
  SupplierDto,
  UNIT_LABELS,
  UNIT_OPTIONS,
  adjustStock,
  createCategory,
  createProduct,
  createSupplier,
  inventoryMovements,
  listCategories,
  listSuppliers,
  lowStock,
  resolveImageUrl,
  searchProducts,
  stockIn,
  toggleProduct,
  toggleSupplier,
  updateProduct,
  updateSupplier,
  uploadProductImage,
} from '@/lib/retailApi';

type Tab = 'products' | 'suppliers' | 'categories' | 'stock-in' | 'purchase' | 'movements' | 'low-stock';

const TABS: { id: Tab; label: string }[] = [
  { id: 'products', label: 'Sản phẩm' },
  { id: 'suppliers', label: 'Nhà cung cấp' },
  { id: 'categories', label: 'Danh mục' },
  { id: 'purchase', label: 'Phiếu nhập' },
  { id: 'movements', label: 'Lịch sử kho' },
  { id: 'low-stock', label: 'Tồn thấp' },
];

const retailCurrency = new Intl.NumberFormat('vi-VN', {
  style: 'currency',
  currency: 'VND',
  maximumFractionDigits: 2,
});

function normalizeProductSearch(value: string): string {
  return value.toLocaleLowerCase('vi-VN').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
}

interface ProductForm {
  id?: number;
  sku: string;
  barcode: string;
  name: string;
  description: string;
  categoryId: string;
  unit: ProductUnit;
  costPrice: string;
  netSellPrice: string;
  vatRate: string;
  imageUrl: string;
  originalPrice?: OriginalRetailPrice;
  lowStockThreshold: string;
  trackInventory: boolean;
  isActive: boolean;
}

const emptyForm: ProductForm = {
  sku: '',
  barcode: '',
  name: '',
  description: '',
  categoryId: '',
  unit: 'CAI',
  costPrice: '',
  netSellPrice: '',
  vatRate: '0',
  imageUrl: '',
  lowStockThreshold: '5',
  trackInventory: true,
  isActive: true,
};

interface SupplierForm {
  id?: number;
  code: string;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  taxCode: string;
  note: string;
  isActive: boolean;
}

const emptySupplierForm: SupplierForm = {
  code: '',
  name: '',
  contactPerson: '',
  phone: '',
  email: '',
  address: '',
  taxCode: '',
  note: '',
  isActive: true,
};

export default function RetailPage() {
  return (
    <RoleGuard allowedRoles={['MANAGER']}>
      <RetailAdmin />
    </RoleGuard>
  );
}

function RetailAdmin() {
  const [tab, setTab] = useState<Tab>('products');
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [products, setProducts] = useState<ProductDto[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierDto[]>([]);
  const [movements, setMovements] = useState<InventoryMovementDto[]>([]);
  const [low, setLow] = useState<LowStockDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState<string>('');
  const [minSellPrice, setMinSellPrice] = useState('');
  const [maxSellPrice, setMaxSellPrice] = useState('');
  const minPrice = minSellPrice.trim() === '' ? null : Number(minSellPrice);
  const maxPrice = maxSellPrice.trim() === '' ? null : Number(maxSellPrice);
  const priceError =
    (minPrice !== null && (!Number.isFinite(minPrice) || minPrice < 0)) ||
    (maxPrice !== null && (!Number.isFinite(maxPrice) || maxPrice < 0)) ||
    (minPrice !== null && maxPrice !== null && minPrice > maxPrice);

  const visibleProducts = useMemo(() => {
    const keyword = normalizeProductSearch(search.trim());
    return products.filter(
      (product) =>
        (!filterCategory || product.categoryId === Number(filterCategory)) &&
        (!keyword ||
          [product.name, product.sku, product.barcode ?? ''].some((value) =>
            normalizeProductSearch(value).includes(keyword),
          )) &&
        (priceError || minPrice === null || Number(product.sellPrice) >= minPrice) &&
        (priceError || maxPrice === null || Number(product.sellPrice) <= maxPrice),
    );
  }, [products, search, filterCategory, minPrice, maxPrice, priceError]);

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<ProductForm>(emptyForm);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [saving, setSaving] = useState(false);
  const customerPrice = calculateStoredSellPrice(form.netSellPrice, form.vatRate, form.originalPrice);

  // Nhà cung cấp
  const [supplierSearch, setSupplierSearch] = useState('');
  const [showSupplierModal, setShowSupplierModal] = useState(false);
  const [supplierForm, setSupplierForm] = useState<SupplierForm>(emptySupplierForm);

  const visibleSuppliers = useMemo(() => {
    const kw = normalizeProductSearch(supplierSearch.trim());
    if (!kw) return suppliers;
    return suppliers.filter((s) =>
      [s.code, s.name, s.contactPerson ?? '', s.phone ?? '', s.taxCode ?? ''].some((v) =>
        normalizeProductSearch(v).includes(kw),
      ),
    );
  }, [suppliers, supplierSearch]);

  const [stockProduct, setStockProduct] = useState<ProductDto | null>(null);
  const [stockQty, setStockQty] = useState('');
  const [stockCost, setStockCost] = useState('');
  const [showAdjust, setShowAdjust] = useState(false);
  const [adjustQty, setAdjustQty] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [newCategory, setNewCategory] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cats, firstPage, sups, moves, lowItems] = await Promise.all([
        listCategories(true),
        searchProducts({ activeOnly: false, size: 100, page: 0 }),
        listSuppliers({ includeInactive: true }).catch(() => []),
        inventoryMovements({ size: 50 }),
        lowStock(),
      ]);
      const allProducts = [...firstPage.content];
      for (let page = 1; page < firstPage.totalPages; page += 1) {
        const next = await searchProducts({ activeOnly: false, size: 100, page });
        allProducts.push(...next.content);
      }
      setCategories(cats);
      setProducts(allProducts);
      setSuppliers(sups);
      setMovements(moves.content);
      setLow(lowItems);
    } catch (err) {
      console.error('Không tải được dữ liệu bán lẻ:', err);
      setError('Không tải được dữ liệu hàng hoá. Kiểm tra kết nối rồi thử lại.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(loadAll, 250);
    return () => clearTimeout(timer);
  }, [loadAll]);

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  };

  // ---- sản phẩm & ảnh ------------------------------------------------------
  const openCreate = () => {
    setForm(emptyForm);
    setShowForm(true);
  };

  const openEdit = (p: ProductDto) => {
    const netSellPrice = preVatPriceFromGross(Number(p.sellPrice), Number(p.vatRate) || 0);
    const vatRate = String(p.vatRate ?? 0);
    setForm({
      id: p.id,
      sku: p.sku,
      barcode: p.barcode || '',
      name: p.name,
      description: p.description || '',
      categoryId: p.categoryId ? String(p.categoryId) : '',
      unit: p.unit,
      costPrice: String(p.costPrice ?? ''),
      netSellPrice,
      vatRate,
      imageUrl: p.imageUrl || '',
      originalPrice: { gross: Number(p.sellPrice), net: netSellPrice, vat: vatRate },
      lowStockThreshold: String(p.lowStockThreshold ?? 5),
      trackInventory: p.trackInventory,
      isActive: p.isActive,
    });
    setShowForm(true);
  };

  const handleImageFileSelect = async (file: File) => {
    setUploadingImg(true);
    setError(null);
    try {
      const uploaded = await uploadProductImage(file);
      setForm((s) => ({ ...s, imageUrl: uploaded.imageUrl }));
      flash('Đã tải ảnh sản phẩm lên thành công');
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Không tải được ảnh sản phẩm lên');
    } finally {
      setUploadingImg(false);
    }
  };

  const submitProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.sku.trim() || !form.name.trim()) {
      setError('Nhập SKU và tên sản phẩm');
      return;
    }
    if (customerPrice === null || (form.isActive && customerPrice <= 0)) {
      setError('Nhập giá bán chưa VAT hợp lệ và thuế suất VAT từ 0 đến 100%');
      return;
    }
    const vatRate = Number(form.vatRate);
    if (!Number.isFinite(vatRate) || vatRate < 0 || vatRate > 100) {
      setError('VAT phải nằm trong khoảng từ 0 đến 100%');
      return;
    }
    setSaving(true);
    setError(null);
    const payload = {
      sku: form.sku.trim().toUpperCase(),
      barcode: form.barcode.trim() || null,
      name: form.name.trim(),
      description: form.description.trim() || null,
      categoryId: form.categoryId ? Number(form.categoryId) : null,
      unit: form.unit,
      costPrice: form.id ? Number(form.costPrice) || 0 : 0,
      sellPrice: customerPrice,
      vatRate,
      imageUrl: form.imageUrl.trim() || null,
      lowStockThreshold: Number(form.lowStockThreshold) || 0,
      trackInventory: form.trackInventory,
      isActive: form.isActive,
    };
    try {
      if (form.id) {
        await updateProduct(form.id, payload);
        flash(`Đã cập nhật "${payload.name}"`);
      } else {
        await createProduct(payload);
        flash(`Đã tạo "${payload.name}"`);
      }
      setShowForm(false);
      setForm(emptyForm);
      await loadAll();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Không lưu được sản phẩm');
    } finally {
      setSaving(false);
    }
  };

  const doToggle = async (p: ProductDto) => {
    try {
      await toggleProduct(p.id);
      await loadAll();
      flash(`${p.isActive ? 'Đã ngừng bán' : 'Đã mở bán lại'} "${p.name}"`);
    } catch {
      setError('Không đổi được trạng thái sản phẩm');
    }
  };

  // ---- nhà cung cấp --------------------------------------------------------
  const openCreateSupplier = () => {
    setSupplierForm(emptySupplierForm);
    setShowSupplierModal(true);
  };

  const openEditSupplier = (s: SupplierDto) => {
    setSupplierForm({
      id: s.id,
      code: s.code || '',
      name: s.name || '',
      contactPerson: s.contactPerson || '',
      phone: s.phone || '',
      email: s.email || '',
      address: s.address || '',
      taxCode: s.taxCode || '',
      note: s.note || '',
      isActive: s.isActive,
    });
    setShowSupplierModal(true);
  };

  const submitSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierForm.name.trim()) {
      setError('Nhập tên nhà cung cấp');
      return;
    }
    setSaving(true);
    setError(null);
    const payload = {
      code: supplierForm.code.trim() || null,
      name: supplierForm.name.trim(),
      contactPerson: supplierForm.contactPerson.trim() || null,
      phone: supplierForm.phone.trim() || null,
      email: supplierForm.email.trim() || null,
      address: supplierForm.address.trim() || null,
      taxCode: supplierForm.taxCode.trim() || null,
      note: supplierForm.note.trim() || null,
      isActive: supplierForm.isActive,
    };
    try {
      if (supplierForm.id) {
        await updateSupplier(supplierForm.id, payload);
        flash(`Đã cập nhật nhà cung cấp "${payload.name}"`);
      } else {
        await createSupplier(payload);
        flash(`Đã thêm nhà cung cấp "${payload.name}"`);
      }
      setShowSupplierModal(false);
      await loadAll();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Không lưu được nhà cung cấp');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleSupplier = async (s: SupplierDto) => {
    try {
      await toggleSupplier(s.id);
      await loadAll();
      flash(`${s.isActive ? 'Đã tạm ngưng' : 'Đã kích hoạt lại'} NCC "${s.name}"`);
    } catch {
      setError('Không đổi được trạng thái nhà cung cấp');
    }
  };

  // ---- nhập kho ------------------------------------------------------------
  const openStockIn = (p: ProductDto) => {
    setStockProduct(p);
    setStockQty('');
    setStockCost(String(p.costPrice ?? ''));
    setTab('purchase');
  };

  const exportProducts = async () => {
    try {
      const response = await api.get('/retail/products/workbook', { responseType: 'blob' });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'fitos-products.xlsx';
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('Không xuất được Excel sản phẩm');
    }
  };

  const importProducts = async (file: File) => {
    setSaving(true);
    setError(null);
    try {
      const body = new FormData();
      body.append('file', file);
      const response = await api.post<{ created: number; updated: number }>('/retail/products/workbook', body, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      flash(`Excel: thêm ${response.data.created}, cập nhật ${response.data.updated} sản phẩm`);
      await loadAll();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Không nhập được Excel sản phẩm');
    } finally {
      setSaving(false);
    }
  };

  const submitStockIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockProduct) return;
    const qty = Number(stockQty);
    if (!qty || qty <= 0) {
      setError('Số lượng nhập phải lớn hơn 0');
      return;
    }
    setSaving(true);
    try {
      await stockIn({
        productId: stockProduct.id,
        quantity: qty,
        unitCost: Number(stockCost) || 0,
        note: `Nhập kho ${stockProduct.name}`,
      });
      flash(`Đã nhập ${qty} ${UNIT_LABELS[stockProduct.unit] || ''} "${stockProduct.name}"`);
      setStockProduct(null);
      await loadAll();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Nhập kho thất bại');
    } finally {
      setSaving(false);
    }
  };

  const submitAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockProduct) return;
    if (adjustReason.trim().length < 5) {
      setError('Lý do điều chỉnh phải có ít nhất 5 ký tự');
      return;
    }
    setSaving(true);
    try {
      await adjustStock({
        productId: stockProduct.id,
        newQuantity: Number(adjustQty) || 0,
        reason: adjustReason.trim(),
      });
      flash(`Đã điều chỉnh tồn "${stockProduct.name}"`);
      setShowAdjust(false);
      setStockProduct(null);
      setAdjustReason('');
      await loadAll();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Điều chỉnh thất bại');
    } finally {
      setSaving(false);
    }
  };

  const submitCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategory.trim()) return;
    setSaving(true);
    try {
      await createCategory({ name: newCategory.trim() });
      setNewCategory('');
      await loadAll();
      flash('Đã thêm danh mục');
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Không thêm được danh mục');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F5F0]">
      <header className="bg-white border-b border-[#DADCD3] px-4 sm:px-6 lg:px-8 py-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#526B00] mb-1">
              DANH MỤC, NHÀ CUNG CẤP &amp; KHO
            </p>
            <h1 className="text-xl sm:text-2xl font-black text-[#111310] tracking-tight">
              Hàng hoá &amp; tồn kho
            </h1>
            <p className="text-xs text-[#5E625A] mt-0.5">Quản lý sản phẩm, hình ảnh, danh sách nhà cung cấp và phiếu nhập kho</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/dashboard/promotions"
              className="h-11 px-4 inline-flex items-center rounded-lg border border-[#DADCD3] bg-white text-sm font-bold text-[#111310] hover:bg-[#F5F5F0]"
            >
              Khuyến mãi &amp; Voucher
            </Link>
            <button
              type="button"
              onClick={() => {
                setStockProduct(null);
                setTab('purchase');
              }}
              className="h-11 px-4 rounded-lg bg-[#D7FF3F] text-sm font-bold text-[#111310] hover:brightness-95"
            >
              Phiếu nhập hàng
            </button>
          </div>
        </div>

        <div className="mt-4 flex gap-1 overflow-x-auto border-b border-[#DADCD3] -mb-px" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => {
                if (t.id === 'purchase') setStockProduct(null);
                setTab(t.id);
              }}
              className={`shrink-0 h-11 px-4 text-sm font-semibold border-b-2 transition-colors ${
                tab === t.id
                  ? 'border-[#111310] text-[#111310]'
                  : 'border-transparent text-[#5E625A] hover:text-[#111310]'
              }`}
            >
              {t.label}
              {t.id === 'suppliers' && (
                <span className="ml-1.5 rounded-full bg-[#F0F0EB] px-1.5 py-0.5 text-[10px] font-bold text-[#5E625A]">
                  {suppliers.length}
                </span>
              )}
              {t.id === 'low-stock' && low.length > 0 && (
                <span className="ml-1.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-[#8C1D1D] text-white text-[10px] font-bold">
                  {low.length}
                </span>
              )}
            </button>
          ))}
        </div>
      </header>

      <div className="px-4 sm:px-6 lg:px-8 py-5 space-y-4">
        {error && (
          <div role="alert" className="rounded-lg border border-[#E7B4B4] bg-[#FDECEC] px-3 py-2 text-xs font-medium text-[#8C1D1D]">
            {error}
            <button type="button" onClick={() => setError(null)} className="ml-3 underline font-semibold">
              Đóng
            </button>
          </div>
        )}
        {notice && (
          <div role="status" className="rounded-lg border border-[#C6D89A] bg-[#F3F9E1] px-3 py-2 text-xs font-medium text-[#3F4A12]">
            {notice}
          </div>
        )}

        {/* ================================ SẢN PHẨM ================================ */}
        {tab === 'products' && (
          <section aria-label="Danh sách sản phẩm">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm theo tên, SKU, mã vạch"
                aria-label="Tìm sản phẩm"
                className="h-11 min-w-[220px] flex-[2] rounded-lg border border-[#DADCD3] bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#526B00]"
              />
              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                aria-label="Lọc theo danh mục"
                className="h-11 px-3 rounded-lg border border-[#DADCD3] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#526B00]"
              >
                <option value="">Tất cả danh mục</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Khoảng giá bán đã gồm VAT">
                <input
                  type="number"
                  min="0"
                  step="1000"
                  inputMode="numeric"
                  value={minSellPrice}
                  onChange={(event) => setMinSellPrice(event.target.value)}
                  aria-label="Giá bán từ"
                  placeholder="Giá từ"
                  aria-invalid={priceError}
                  className="h-11 w-28 rounded-lg border border-[#DADCD3] bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#526B00]"
                />
                <span aria-hidden="true" className="text-sm text-[#5E625A]">–</span>
                <input
                  type="number"
                  min="0"
                  step="1000"
                  inputMode="numeric"
                  value={maxSellPrice}
                  onChange={(event) => setMaxSellPrice(event.target.value)}
                  aria-label="Giá bán đến"
                  placeholder="Giá đến"
                  aria-invalid={priceError}
                  className="h-11 w-28 rounded-lg border border-[#DADCD3] bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#526B00]"
                />
              </div>
              <button
                type="button"
                onClick={exportProducts}
                className="h-11 rounded-lg border border-[#DADCD3] bg-white px-4 text-sm font-semibold"
              >
                Xuất Excel
              </button>
              <label className="inline-flex h-11 cursor-pointer items-center rounded-lg border border-[#DADCD3] bg-white px-4 text-sm font-semibold">
                Nhập Excel
                <input
                  type="file"
                  accept=".xlsx"
                  className="sr-only"
                  disabled={saving}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void importProducts(file);
                    event.target.value = '';
                  }}
                />
              </label>
              <button
                type="button"
                onClick={openCreate}
                className="h-11 rounded-lg bg-[#D7FF3F] px-4 text-sm font-bold text-[#111310] hover:brightness-95"
              >
                + Thêm sản phẩm
              </button>
            </div>

            {priceError && (
              <p role="alert" className="mb-3 text-sm text-red-700">
                Khoảng giá bán không hợp lệ. Nhập số từ 0 trở lên và đảm bảo Giá từ không lớn hơn Giá đến.
              </p>
            )}

            {loading ? (
              <div className="h-40 rounded-xl bg-white border border-[#DADCD3] animate-pulse" />
            ) : visibleProducts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#DADCD3] bg-white px-6 py-12 text-center">
                <p className="text-sm font-semibold text-[#111310]">
                  {products.length ? 'Không tìm thấy sản phẩm phù hợp' : 'Chưa có sản phẩm nào'}
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-[#DADCD3] bg-white overflow-x-auto">
                <table className="w-full min-w-[860px] text-sm">
                  <thead>
                    <tr className="border-b border-[#DADCD3] bg-[#F9FAF6] text-left">
                      <th scope="col" className="px-4 py-3 text-[11px] font-bold uppercase tracking-wide text-[#5E625A]">Ảnh &amp; Sản phẩm</th>
                      <th scope="col" className="px-4 py-3 text-[11px] font-bold uppercase tracking-wide text-[#5E625A]">Danh mục</th>
                      <th scope="col" className="px-4 py-3 text-right text-[11px] font-bold uppercase tracking-wide text-[#5E625A]">Giá vốn</th>
                      <th scope="col" className="px-4 py-3 text-right text-[11px] font-bold uppercase tracking-wide text-[#5E625A]">Giá bán (gồm VAT)</th>
                      <th scope="col" className="px-4 py-3 text-center text-[11px] font-bold uppercase tracking-wide text-[#5E625A]">Tồn</th>
                      <th scope="col" className="px-4 py-3 text-right text-[11px] font-bold uppercase tracking-wide text-[#5E625A]">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleProducts.map((p) => {
                      const imgSrc = resolveImageUrl(p.imageUrl);
                      return (
                        <tr key={p.id} className="border-b border-[#EDEEE8] last:border-0 hover:bg-[#F9FAF6]">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => openEdit(p)}
                                title="Bấm để sửa sản phẩm & hình ảnh"
                                className="h-12 w-14 rounded-lg border border-[#DADCD3] bg-[#F5F5F0] overflow-hidden shrink-0 flex items-center justify-center hover:ring-2 hover:ring-[#526B00]"
                              >
                                {imgSrc ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img src={imgSrc} alt={p.name} className="h-full w-full object-cover" />
                                ) : (
                                  <span className="text-[10px] font-bold text-[#5E625A]">Ảnh SP</span>
                                )}
                              </button>
                              <div>
                                <p className="font-semibold text-[#111310]">{p.name}</p>
                                <p className="text-xs text-[#5E625A]">
                                  {p.sku}
                                  {p.barcode && ` · ${p.barcode}`}
                                </p>
                                {!p.isActive && (
                                  <span className="inline-block mt-1 text-[10px] font-bold uppercase tracking-wide text-[#8C1D1D] bg-[#FDECEC] px-1.5 py-0.5 rounded">
                                    Ngừng bán
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-[#5E625A]">{p.categoryName || '—'}</td>
                          <td className="px-4 py-3 text-right text-[#5E625A]">{formatCurrency(Number(p.costPrice))}</td>
                          <td className="px-4 py-3 text-right font-semibold text-[#111310]">
                            {formatCurrency(Number(p.sellPrice))}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span
                              className={`inline-block min-w-[52px] px-2 py-1 rounded-full text-xs font-bold ${
                                p.outOfStock
                                  ? 'bg-[#FDECEC] text-[#8C1D1D]'
                                  : p.lowStock
                                    ? 'bg-[#FDF6E7] text-[#8A5B00]'
                                    : 'bg-[#F3F9E1] text-[#3F4A12]'
                              }`}
                            >
                              {p.trackInventory ? `${p.stockQuantity} ${UNIT_LABELS[p.unit] || ''}` : '—'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => openStockIn(p)}
                                className="h-10 px-3 rounded-md border border-[#DADCD3] text-xs font-semibold text-[#111310] hover:bg-[#F5F5F0]"
                              >
                                Nhập kho
                              </button>
                              <button
                                type="button"
                                onClick={() => openEdit(p)}
                                className="h-10 px-3 rounded-md border border-[#DADCD3] text-xs font-semibold text-[#111310] hover:bg-[#F5F5F0]"
                              >
                                Sửa
                              </button>
                              <button
                                type="button"
                                onClick={() => doToggle(p)}
                                className="h-10 px-3 rounded-md text-xs font-semibold text-[#5E625A] hover:bg-[#F5F5F0]"
                              >
                                {p.isActive ? 'Ngừng' : 'Mở'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* ================================ NHÀ CUNG CẤP ================================ */}
        {tab === 'suppliers' && (
          <section aria-label="Danh sách nhà cung cấp" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <input
                type="search"
                value={supplierSearch}
                onChange={(e) => setSupplierSearch(e.target.value)}
                placeholder="Tìm theo mã NCC, tên công ty, người liên hệ, SĐT hoặc MST..."
                aria-label="Tìm nhà cung cấp"
                className="h-11 min-w-[260px] flex-1 max-w-lg rounded-lg border border-[#DADCD3] bg-white px-3 text-sm"
              />
              <button
                type="button"
                onClick={openCreateSupplier}
                className="h-11 rounded-lg bg-[#D7FF3F] px-4 text-sm font-bold text-[#111310] hover:brightness-95"
              >
                + Thêm nhà cung cấp
              </button>
            </div>

            {visibleSuppliers.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#DADCD3] bg-white p-12 text-center">
                <p className="text-sm font-bold text-[#111310]">Chưa có nhà cung cấp phù hợp</p>
                <p className="mt-1 text-xs text-[#5E625A]">Thêm nhà cung cấp để gắn vào phiếu nhập hàng và đối soát công nợ.</p>
              </div>
            ) : (
              <div className="rounded-xl border border-[#DADCD3] bg-white overflow-x-auto">
                <table className="w-full min-w-[880px] text-sm text-left">
                  <thead className="border-b border-[#DADCD3] bg-[#F9FAF6]">
                    <tr>
                      <th className="px-4 py-3 text-[11px] font-bold uppercase text-[#5E625A]">Mã &amp; Tên nhà cung cấp</th>
                      <th className="px-4 py-3 text-[11px] font-bold uppercase text-[#5E625A]">Người liên hệ / SĐT</th>
                      <th className="px-4 py-3 text-[11px] font-bold uppercase text-[#5E625A]">MST &amp; Địa chỉ</th>
                      <th className="px-4 py-3 text-right text-[11px] font-bold uppercase text-[#5E625A]">Số phiếu nhập</th>
                      <th className="px-4 py-3 text-right text-[11px] font-bold uppercase text-[#5E625A]">Tổng tiền đã nhập</th>
                      <th className="px-4 py-3 text-right text-[11px] font-bold uppercase text-[#5E625A]">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDEEE8]">
                    {visibleSuppliers.map((sup) => (
                      <tr key={sup.id} className="hover:bg-[#F9FAF6]">
                        <td className="px-4 py-3.5">
                          <span className="inline-block rounded bg-[#171A16] px-2 py-0.5 text-[10px] font-bold text-[#D7FF3F]">
                            {sup.code}
                          </span>
                          <p className="mt-1 font-bold text-[#111310]">{sup.name}</p>
                          {sup.note && <p className="text-xs text-[#5E625A] line-clamp-1">{sup.note}</p>}
                          {!sup.isActive && (
                            <span className="mt-1 inline-block rounded bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">
                              Tạm ngưng
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-[#111310]">{sup.contactPerson || '—'}</p>
                          <p className="text-xs text-[#5E625A]">{sup.phone || '—'} {sup.email ? `· ${sup.email}` : ''}</p>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-[#5E625A]">
                          {sup.taxCode && <p className="font-semibold text-[#111310]">MST: {sup.taxCode}</p>}
                          <p className="max-w-[240px] truncate" title={sup.address || ''}>{sup.address || '—'}</p>
                        </td>
                        <td className="px-4 py-3.5 text-right font-semibold text-[#111310] tabular-nums">
                          {sup.receiptCount} phiếu
                        </td>
                        <td className="px-4 py-3.5 text-right font-black text-[#111310] tabular-nums">
                          {formatCurrency(Number(sup.totalPurchased || 0))}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="inline-flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditSupplier(sup)}
                              className="h-9 px-3 rounded-lg border border-[#DADCD3] text-xs font-semibold text-[#111310] hover:bg-[#F5F5F0]"
                            >
                              Sửa
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleSupplier(sup)}
                              className="h-9 px-3 rounded-lg text-xs font-semibold text-[#5E625A] hover:bg-[#F5F5F0]"
                            >
                              {sup.isActive ? 'Ngưng' : 'Mở'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* ================================ DANH MỤC ================================ */}
        {tab === 'categories' && (
          <section aria-label="Danh mục sản phẩm" className="space-y-4">
            <form onSubmit={submitCategory} className="flex gap-2">
              <label htmlFor="new-cat" className="sr-only">Tên danh mục mới</label>
              <input
                id="new-cat"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder="Tên danh mục mới (vd. Thực phẩm bổ sung)"
                className="flex-1 h-11 px-3 rounded-lg border border-[#DADCD3] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#526B00]"
              />
              <button
                type="submit"
                disabled={saving || !newCategory.trim()}
                className="h-11 px-4 rounded-lg bg-[#111310] text-sm font-bold text-white disabled:opacity-40"
              >
                Thêm
              </button>
            </form>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {categories.map((c) => (
                <div key={c.id} className="rounded-xl border border-[#DADCD3] bg-white p-4">
                  <p className="font-bold text-[#111310]">{c.name}</p>
                  {c.description && <p className="mt-1 text-xs text-[#5E625A]">{c.description}</p>}
                  <p className="mt-2 text-xs text-[#5E625A]">{c.productCount} sản phẩm</p>
                  {!c.isActive && (
                    <span className="mt-2 inline-block text-[10px] font-bold uppercase text-[#8C1D1D] bg-[#FDECEC] px-1.5 py-0.5 rounded">
                      Đang ẩn
                    </span>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* ================================ PHIẾU NHẬP ================================ */}
        {tab === 'purchase' && (
          <PurchaseReceiptsPanel
            products={products}
            initialProductId={stockProduct?.id}
            onConfirmed={async () => {
              setStockProduct(null);
              await loadAll();
            }}
          />
        )}

        {/* ================================ LỊCH SỬ KHO ================================ */}
        {tab === 'movements' && (
          <section aria-label="Lịch sử biến động kho">
            {movements.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#DADCD3] bg-white px-6 py-12 text-center">
                <p className="text-sm font-semibold text-[#111310]">Chưa có biến động kho</p>
              </div>
            ) : (
              <div className="rounded-xl border border-[#DADCD3] bg-white overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm">
                  <thead>
                    <tr className="border-b border-[#DADCD3] bg-[#F9FAF6] text-left">
                      <th scope="col" className="px-4 py-3 text-[11px] font-bold uppercase tracking-wide text-[#5E625A]">Thời gian</th>
                      <th scope="col" className="px-4 py-3 text-[11px] font-bold uppercase tracking-wide text-[#5E625A]">Loại</th>
                      <th scope="col" className="px-4 py-3 text-[11px] font-bold uppercase tracking-wide text-[#5E625A]">Sản phẩm</th>
                      <th scope="col" className="px-4 py-3 text-center text-[11px] font-bold uppercase tracking-wide text-[#5E625A]">Δ</th>
                      <th scope="col" className="px-4 py-3 text-center text-[11px] font-bold uppercase tracking-wide text-[#5E625A]">Trước → Sau</th>
                      <th scope="col" className="px-4 py-3 text-[11px] font-bold uppercase tracking-wide text-[#5E625A]">Người thực hiện / Ghi chú</th>
                    </tr>
                  </thead>
                  <tbody>
                    {movements.map((m) => (
                      <tr key={m.id} className="border-b border-[#EDEEE8] last:border-0">
                        <td className="px-4 py-3 text-xs text-[#5E625A] whitespace-nowrap">
                          {new Date(m.createdAt).toLocaleString('vi-VN')}
                        </td>
                        <td className="px-4 py-3">
                          <MovementBadge type={m.transactionType} />
                        </td>
                        <td className="px-4 py-3 font-semibold text-[#111310]">{m.productName || '—'}</td>
                        <td className={`px-4 py-3 text-center font-bold ${m.quantityDelta > 0 ? 'text-[#3F4A12]' : 'text-[#8C1D1D]'}`}>
                          {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                        </td>
                        <td className="px-4 py-3 text-center text-xs text-[#5E625A]">
                          {m.stockBefore} → {m.stockAfter}
                        </td>
                        <td className="px-4 py-3 text-xs text-[#5E625A] max-w-[300px] truncate" title={m.note || ''}>
                          {m.createdByName && <strong className="text-[#111310] mr-1">{m.createdByName}:</strong>}
                          {m.note || '—'}
                          {m.orderReference && <span className="ml-1 font-semibold">({m.orderReference})</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* ================================ TỒN THẤP ================================ */}
        {tab === 'low-stock' && (
          <section aria-label="Mặt hàng tồn thấp">
            {low.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#DADCD3] bg-white px-6 py-12 text-center">
                <p className="text-sm font-semibold text-[#111310]">Tất cả mặt hàng đều đủ tồn</p>
                <p className="mt-1 text-xs text-[#5E625A]">Không có sản phẩm nào dưới ngưỡng cảnh báo.</p>
              </div>
            ) : (
              <div className="rounded-xl border border-[#DADCD3] bg-white overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead>
                    <tr className="border-b border-[#DADCD3] bg-[#F9FAF6] text-left">
                      <th scope="col" className="px-4 py-3 text-[11px] font-bold uppercase tracking-wide text-[#5E625A]">Sản phẩm</th>
                      <th scope="col" className="px-4 py-3 text-center text-[11px] font-bold uppercase tracking-wide text-[#5E625A]">Tồn</th>
                      <th scope="col" className="px-4 py-3 text-center text-[11px] font-bold uppercase tracking-wide text-[#5E625A]">Ngưỡng</th>
                      <th scope="col" className="px-4 py-3 text-center text-[11px] font-bold uppercase tracking-wide text-[#5E625A]">Mức độ</th>
                      <th scope="col" className="px-4 py-3 text-right text-[11px] font-bold uppercase tracking-wide text-[#5E625A]">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {low.map((i) => (
                      <tr key={i.id} className="border-b border-[#EDEEE8] last:border-0">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#111310]">{i.name}</p>
                          <p className="text-xs text-[#5E625A]">{i.sku}{i.categoryName && ` · ${i.categoryName}`}</p>
                        </td>
                        <td className="px-4 py-3 text-center font-bold text-[#111310]">
                          {i.stockQuantity} {UNIT_LABELS[i.unit] || ''}
                        </td>
                        <td className="px-4 py-3 text-center text-[#5E625A]">{i.lowStockThreshold}</td>
                        <td className="px-4 py-3 text-center">
                          <span
                            className={`inline-block px-2 py-1 rounded-full text-[11px] font-bold ${
                              i.severity === 'OUT_OF_STOCK'
                                ? 'bg-[#FDECEC] text-[#8C1D1D]'
                                : 'bg-[#FDF6E7] text-[#8A5B00]'
                            }`}
                          >
                            {i.severity === 'OUT_OF_STOCK' ? 'Đã hết' : 'Sắp hết'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              const p = products.find((x) => x.id === i.id);
                              if (p) openStockIn(p);
                            }}
                            className="h-10 px-3 rounded-md border border-[#DADCD3] text-xs font-semibold text-[#111310] hover:bg-[#F5F5F0]"
                          >
                            Lập phiếu nhập
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </div>

      {/* Modal Thêm / Sửa Sản phẩm & Sửa Ảnh SP */}
      {showForm && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center p-4 bg-black/40 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="product-form-title"
        >
          <form onSubmit={submitProduct} className="w-full max-w-xl my-8 rounded-2xl bg-white p-6 shadow-xl">
            <h2 id="product-form-title" className="text-base font-black text-[#111310]">
              {form.id ? 'Sửa sản phẩm' : 'Thêm sản phẩm'}
            </h2>

            {/* Khu vực Sửa / Tải ảnh sản phẩm */}
            <div className="mt-4 rounded-xl border border-[#DADCD3] bg-[#F9FAF6] p-4 flex flex-col sm:flex-row items-center gap-4">
              <div className="h-24 w-28 rounded-xl border border-[#DADCD3] bg-white overflow-hidden shrink-0 flex items-center justify-center">
                {resolveImageUrl(form.imageUrl) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={resolveImageUrl(form.imageUrl)!}
                    alt="Xem trước ảnh sản phẩm"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className="text-xs font-semibold text-[#5E625A]">Chưa có ảnh</span>
                )}
              </div>
              <div className="flex-1 w-full space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex h-9 cursor-pointer items-center rounded-lg bg-[#171A16] px-3 text-xs font-bold text-[#D7FF3F] hover:opacity-90">
                    {uploadingImg ? 'Đang tải lên...' : 'Tải ảnh từ máy'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                      className="sr-only"
                      disabled={uploadingImg}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleImageFileSelect(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {form.imageUrl && (
                    <button
                      type="button"
                      onClick={() => setForm((s) => ({ ...s, imageUrl: '' }))}
                      className="h-9 rounded-lg border border-[#DADCD3] bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50"
                    >
                      Xóa ảnh
                    </button>
                  )}
                </div>
                <input
                  id="pf-image"
                  value={form.imageUrl}
                  onChange={(e) => setForm((s) => ({ ...s, imageUrl: e.target.value }))}
                  placeholder="Hoặc dán đường dẫn URL hình ảnh (https://...)"
                  aria-label="URL ảnh sản phẩm"
                  className="w-full h-9 px-3 rounded-lg border border-[#DADCD3] bg-white text-xs"
                />
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="SKU" htmlFor="pf-sku" required>
                <input
                  id="pf-sku"
                  value={form.sku}
                  onChange={(e) => setForm((s) => ({ ...s, sku: e.target.value }))}
                  placeholder="WHEY-CONC-2K"
                  className="mt-1 w-full h-11 px-3 rounded-lg border border-[#DADCD3] text-sm focus:outline-none focus:ring-2 focus:ring-[#526B00]"
                />
              </Field>
              <Field label="Mã vạch" htmlFor="pf-barcode">
                <input
                  id="pf-barcode"
                  value={form.barcode}
                  onChange={(e) => setForm((s) => ({ ...s, barcode: e.target.value }))}
                  placeholder="8935001100011"
                  className="mt-1 w-full h-11 px-3 rounded-lg border border-[#DADCD3] text-sm focus:outline-none focus:ring-2 focus:ring-[#526B00]"
                />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Tên sản phẩm" htmlFor="pf-name" required>
                  <input
                    id="pf-name"
                    value={form.name}
                    onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))}
                    className="mt-1 w-full h-11 px-3 rounded-lg border border-[#DADCD3] text-sm focus:outline-none focus:ring-2 focus:ring-[#526B00]"
                  />
                </Field>
              </div>
              <Field label="Danh mục" htmlFor="pf-category">
                <select
                  id="pf-category"
                  value={form.categoryId}
                  onChange={(e) => setForm((s) => ({ ...s, categoryId: e.target.value }))}
                  className="mt-1 w-full h-11 px-3 rounded-lg border border-[#DADCD3] text-sm focus:outline-none focus:ring-2 focus:ring-[#526B00]"
                >
                  <option value="">— Không chọn —</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </Field>
              <Field label="Đơn vị" htmlFor="pf-unit">
                <select
                  id="pf-unit"
                  value={form.unit}
                  onChange={(e) => setForm((s) => ({ ...s, unit: e.target.value as ProductUnit }))}
                  className="mt-1 w-full h-11 px-3 rounded-lg border border-[#DADCD3] text-sm focus:outline-none focus:ring-2 focus:ring-[#526B00]"
                >
                  {UNIT_OPTIONS.map((u) => (
                    <option key={u.value} value={u.value}>{u.label}</option>
                  ))}
                </select>
              </Field>
              {form.id && (
                <Field label="Giá vốn" htmlFor="pf-cost">
                  <input
                    id="pf-cost"
                    type="number"
                    min={0}
                    value={form.costPrice}
                    onChange={(e) => setForm((s) => ({ ...s, costPrice: e.target.value }))}
                    className="mt-1 w-full h-11 px-3 rounded-lg border border-[#DADCD3] text-sm focus:outline-none focus:ring-2 focus:ring-[#526B00]"
                  />
                </Field>
              )}
              <Field label="Giá bán (chưa VAT)" htmlFor="pf-sell" required>
                <input
                  id="pf-sell"
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.netSellPrice}
                  onChange={(e) => setForm((s) => ({ ...s, netSellPrice: e.target.value }))}
                  className="mt-1 w-full h-11 px-3 rounded-lg border border-[#DADCD3] text-sm focus:outline-none focus:ring-2 focus:ring-[#526B00]"
                />
              </Field>
              <Field label="VAT (%)" htmlFor="pf-vat">
                <input
                  id="pf-vat"
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  value={form.vatRate}
                  onChange={(e) => setForm((s) => ({ ...s, vatRate: e.target.value }))}
                  className="mt-1 w-full h-11 px-3 rounded-lg border border-[#DADCD3] text-sm focus:outline-none focus:ring-2 focus:ring-[#526B00]"
                />
              </Field>
              <div className="sm:col-span-2 rounded-lg border border-[#DADCD3] bg-[#F5F5F0] px-4 py-3" role="status" aria-live="polite">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold text-[#5E625A]">Giá bán đã gồm VAT</span>
                  <strong className="text-base text-[#111310]">
                    {customerPrice === null ? '—' : retailCurrency.format(customerPrice)}
                  </strong>
                </div>
              </div>
              <Field label="Ngưỡng cảnh báo tồn" htmlFor="pf-threshold">
                <input
                  id="pf-threshold"
                  type="number"
                  min={0}
                  value={form.lowStockThreshold}
                  onChange={(e) => setForm((s) => ({ ...s, lowStockThreshold: e.target.value }))}
                  className="mt-1 w-full h-11 px-3 rounded-lg border border-[#DADCD3] text-sm focus:outline-none focus:ring-2 focus:ring-[#526B00]"
                />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Mô tả ngắn sản phẩm" htmlFor="pf-desc">
                  <textarea
                    id="pf-desc"
                    rows={2}
                    value={form.description}
                    onChange={(e) => setForm((s) => ({ ...s, description: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-[#DADCD3] p-2.5 text-sm"
                  />
                </Field>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-4">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#111310]">
                <input
                  type="checkbox"
                  checked={form.trackInventory}
                  onChange={(e) => setForm((s) => ({ ...s, trackInventory: e.target.checked }))}
                  className="h-4 w-4"
                />
                Quản lý tồn kho
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#111310]">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm((s) => ({ ...s, isActive: e.target.checked }))}
                  className="h-4 w-4"
                />
                Đang bán
              </label>
            </div>

            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="flex-1 h-11 rounded-lg border border-[#DADCD3] text-sm font-semibold text-[#111310] hover:bg-[#F5F5F0]"
              >
                Huỷ
              </button>
              <button
                type="submit"
                disabled={saving || uploadingImg}
                className="flex-1 h-11 rounded-lg bg-[#111310] text-sm font-bold text-white disabled:opacity-40"
              >
                {saving ? 'Đang lưu…' : 'Lưu'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Thêm / Sửa Nhà cung cấp */}
      {showSupplierModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 overflow-y-auto" role="dialog" aria-modal="true">
          <form onSubmit={submitSupplier} className="w-full max-w-lg my-8 rounded-2xl bg-white p-6 space-y-4">
            <h2 className="text-base font-black text-[#111310]">
              {supplierForm.id ? 'Cập nhật Nhà cung cấp' : 'Thêm Nhà cung cấp mới'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Mã NCC (tự sinh nếu trống)" htmlFor="sup-code">
                <input
                  id="sup-code"
                  value={supplierForm.code}
                  onChange={(e) => setSupplierForm((s) => ({ ...s, code: e.target.value }))}
                  placeholder="NCC-NUTRI-01"
                  className="mt-1 w-full h-11 px-3 rounded-lg border border-[#DADCD3] text-sm"
                />
              </Field>
              <Field label="Mã số thuế" htmlFor="sup-tax">
                <input
                  id="sup-tax"
                  value={supplierForm.taxCode}
                  onChange={(e) => setSupplierForm((s) => ({ ...s, taxCode: e.target.value }))}
                  placeholder="0314567891"
                  className="mt-1 w-full h-11 px-3 rounded-lg border border-[#DADCD3] text-sm"
                />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Tên công ty / Nhà cung cấp" htmlFor="sup-name" required>
                  <input
                    id="sup-name"
                    required
                    value={supplierForm.name}
                    onChange={(e) => setSupplierForm((s) => ({ ...s, name: e.target.value }))}
                    placeholder="Công ty TNHH Dinh Dưỡng Thể Thao VN"
                    className="mt-1 w-full h-11 px-3 rounded-lg border border-[#DADCD3] text-sm"
                  />
                </Field>
              </div>
              <Field label="Người liên hệ" htmlFor="sup-contact">
                <input
                  id="sup-contact"
                  value={supplierForm.contactPerson}
                  onChange={(e) => setSupplierForm((s) => ({ ...s, contactPerson: e.target.value }))}
                  className="mt-1 w-full h-11 px-3 rounded-lg border border-[#DADCD3] text-sm"
                />
              </Field>
              <Field label="Số điện thoại" htmlFor="sup-phone">
                <input
                  id="sup-phone"
                  value={supplierForm.phone}
                  onChange={(e) => setSupplierForm((s) => ({ ...s, phone: e.target.value }))}
                  className="mt-1 w-full h-11 px-3 rounded-lg border border-[#DADCD3] text-sm"
                />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Email" htmlFor="sup-email">
                  <input
                    id="sup-email"
                    type="email"
                    value={supplierForm.email}
                    onChange={(e) => setSupplierForm((s) => ({ ...s, email: e.target.value }))}
                    className="mt-1 w-full h-11 px-3 rounded-lg border border-[#DADCD3] text-sm"
                  />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field label="Địa chỉ kho / văn phòng" htmlFor="sup-addr">
                  <input
                    id="sup-addr"
                    value={supplierForm.address}
                    onChange={(e) => setSupplierForm((s) => ({ ...s, address: e.target.value }))}
                    className="mt-1 w-full h-11 px-3 rounded-lg border border-[#DADCD3] text-sm"
                  />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field label="Ghi chú mặt hàng cung ứng" htmlFor="sup-note">
                  <input
                    id="sup-note"
                    value={supplierForm.note}
                    onChange={(e) => setSupplierForm((s) => ({ ...s, note: e.target.value }))}
                    className="mt-1 w-full h-11 px-3 rounded-lg border border-[#DADCD3] text-sm"
                  />
                </Field>
              </div>
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowSupplierModal(false)}
                className="flex-1 h-11 rounded-lg border border-[#DADCD3] text-sm font-semibold"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 h-11 rounded-lg bg-[#111310] text-sm font-bold text-[#D7FF3F] disabled:opacity-40"
              >
                {saving ? 'Đang lưu...' : 'Lưu nhà cung cấp'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal điều chỉnh tồn */}
      {showAdjust && stockProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" role="dialog" aria-modal="true" aria-labelledby="adjust-title">
          <form onSubmit={submitAdjust} className="w-full max-w-sm rounded-2xl bg-white p-5">
            <h2 id="adjust-title" className="text-base font-black text-[#111310]">Điều chỉnh tồn kho</h2>
            <p className="mt-1 text-xs text-[#5E625A]">{stockProduct.name}</p>
            <div className="mt-4 space-y-3">
              <Field label={`Tồn thực tế (hiện tại ${stockProduct.stockQuantity})`} htmlFor="adj-qty" required>
                <input
                  id="adj-qty"
                  type="number"
                  min={0}
                  value={adjustQty}
                  onChange={(e) => setAdjustQty(e.target.value)}
                  className="mt-1 w-full h-11 px-3 rounded-lg border border-[#DADCD3] text-sm focus:outline-none focus:ring-2 focus:ring-[#526B00]"
                />
              </Field>
              <Field label="Lý do điều chỉnh" htmlFor="adj-reason" required>
                <input
                  id="adj-reason"
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder="vd. Kiểm kê phát hiện hư hỏng"
                  className="mt-1 w-full h-11 px-3 rounded-lg border border-[#DADCD3] text-sm focus:outline-none focus:ring-2 focus:ring-[#526B00]"
                />
              </Field>
            </div>
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowAdjust(false);
                  setStockProduct(null);
                }}
                className="flex-1 h-11 rounded-lg border border-[#DADCD3] text-sm font-semibold text-[#111310]"
              >
                Huỷ
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 h-11 rounded-lg bg-[#111310] text-sm font-bold text-white disabled:opacity-40"
              >
                Xác nhận
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function Field({
  label,
  htmlFor,
  required,
  children,
}: {
  label: string;
  htmlFor: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="text-xs font-semibold text-[#111310]">
        {label}
        {required && <span className="text-[#8C1D1D]"> *</span>}
      </label>
      {children}
    </div>
  );
}

function MovementBadge({ type }: { type: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    STOCK_IN: { label: 'Nhập kho', cls: 'bg-[#F3F9E1] text-[#3F4A12]' },
    SALE_OUT: { label: 'Bán ra', cls: 'bg-[#E8EEF9] text-[#1E3A6B]' },
    RETURN_IN: { label: 'Trả hàng', cls: 'bg-[#FDF6E7] text-[#8A5B00]' },
    ADJUSTMENT: { label: 'Điều chỉnh', cls: 'bg-[#F0F0EC] text-[#4A4E46]' },
    CANCEL_RETURN: { label: 'Huỷ đơn', cls: 'bg-[#FDECEC] text-[#8C1D1D]' },
  };
  const m = map[type] || { label: type, cls: 'bg-[#F0F0EC] text-[#4A4E46]' };
  return (
    <span className={`inline-block px-2 py-1 rounded text-[11px] font-bold ${m.cls}`}>{m.label}</span>
  );
}
