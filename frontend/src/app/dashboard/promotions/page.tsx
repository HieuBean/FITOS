'use client';

import { useCallback, useEffect, useState } from 'react';
import RoleGuard from '@/components/RoleGuard';
import PromotionFormView from '@/components/promotions/PromotionFormView';
import PromotionListView from '@/components/promotions/PromotionListView';
import {
  INITIAL_PROMOTIONS,
  type PromotionCampaign,
  type PromotionFormState,
  campaignToFormState,
  campaignToSavePayload,
  createDefaultFormState,
  dtoToCampaign,
} from '@/components/promotions/promotionTypes';
import {
  type CategoryDto,
  type ProductDto,
  createPromotion,
  deletePromotion,
  listCategories,
  listPromotions,
  searchProducts,
  togglePromotion,
  updatePromotion,
} from '@/lib/retailApi';

export default function PromotionsPage() {
  return (
    <RoleGuard allowedRoles={['MANAGER']}>
      <PromotionsWorkspace />
    </RoleGuard>
  );
}

function PromotionsWorkspace() {
  const [viewMode, setViewMode] = useState<'list' | 'form'>('list');
  const [promotions, setPromotions] = useState<PromotionCampaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [submittingForm, setSubmittingForm] = useState(false);
  const [formState, setFormState] = useState<PromotionFormState>(createDefaultFormState);
  const [formSessionKey, setFormSessionKey] = useState(0);
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [products, setProducts] = useState<ProductDto[]>([]);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const flashNotice = useCallback((text: string, kind: 'success' | 'error' = 'success') => {
    setNotice({ kind, text });
    setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [promoRes, catRes, prodRes] = await Promise.allSettled([
      listPromotions(true),
      listCategories(true),
      searchProducts({ activeOnly: true, size: 100 }),
    ]);
    if (promoRes.status === 'fulfilled') {
      setPromotions(promoRes.value.map(dtoToCampaign));
    } else {
      setPromotions(INITIAL_PROMOTIONS);
      flashNotice('Không kết nối được backend khuyến mãi, đang hiển thị dữ liệu mẫu.', 'error');
    }
    if (catRes.status === 'fulfilled' && catRes.value.length > 0) {
      setCategories(catRes.value);
    }
    if (prodRes.status === 'fulfilled' && prodRes.value.content.length > 0) {
      setProducts(prodRes.value.content);
    }
    setLoading(false);
  }, [flashNotice]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreateNew = () => {
    setFormState(createDefaultFormState());
    setFormSessionKey((k) => k + 1);
    setViewMode('form');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleEdit = (promo: PromotionCampaign) => {
    setFormState(campaignToFormState(promo));
    setFormSessionKey((k) => k + 1);
    setViewMode('form');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDuplicate = (promo: PromotionCampaign) => {
    const base = campaignToFormState(promo);
    setFormState({
      ...base,
      editingId: null,
      name: `${promo.name} (Bản sao)`,
      voucherCode: promo.voucherCode ? `${promo.voucherCode}_COPY` : '',
    });
    setFormSessionKey((k) => k + 1);
    setViewMode('form');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = async (id: string) => {
    const target = promotions.find((p) => p.id === id);
    if (!target) return;
    if (target.backendId) {
      try {
        await deletePromotion(target.backendId);
      } catch (err: any) {
        flashNotice(err?.response?.data?.message || 'Không xóa được khuyến mãi trên máy chủ.', 'error');
        return;
      }
    }
    setPromotions((prev) => prev.filter((p) => p.id !== id));
    flashNotice(`Đã xóa chương trình "${target.name}".`);
  };

  const handleToggleEnable = async (id: string) => {
    const target = promotions.find((p) => p.id === id);
    if (!target) return;
    if (target.backendId) {
      try {
        const updatedDto = await togglePromotion(target.backendId);
        const mapped = dtoToCampaign(updatedDto);
        setPromotions((prev) => prev.map((p) => (p.id === id ? mapped : p)));
        flashNotice(`${mapped.isEnabled ? 'Đã kích hoạt' : 'Đã tạm dừng'} "${mapped.name}".`);
        return;
      } catch (err: any) {
        flashNotice(err?.response?.data?.message || 'Không đổi được trạng thái khuyến mãi.', 'error');
        return;
      }
    }
    setPromotions((prev) =>
      prev.map((p) => (p.id === id ? { ...p, isEnabled: !p.isEnabled, isDraft: false } : p)),
    );
  };

  const handleFormSubmit = async (submitted: PromotionFormState, mode: 'draft' | 'activate') => {
    if (submittingForm) return;
    setSubmittingForm(true);
    const categoryNameMap = new Map(categories.map((c) => [c.id, c.name]));
    const productNameMap = new Map(products.map((p) => [p.id, p.name]));

    const parsedTiers = submitted.orderTiers
      .map((t) => ({
        minAmount: Number(t.minAmount) || 0,
        discountAmount: Number(t.discountAmount) || 0,
      }))
      .filter((t) => t.minAmount > 0 && t.discountAmount > 0)
      .sort((a, b) => a.minAmount - b.minAmount);

    const existing = submitted.editingId
      ? promotions.find((p) => p.id === submitted.editingId)
      : undefined;

    const isActivate = mode === 'activate';

    const campaign: PromotionCampaign = {
      id: existing ? existing.id : `promo-${Date.now()}`,
      backendId: existing?.backendId ?? null,
      code:
        submitted.kind === 'VOUCHER'
          ? submitted.voucherCode
          : existing?.code ||
            `${submitted.kind === 'PRODUCT' ? 'PROD' : 'ORD'}-${Date.now().toString(36).toUpperCase()}`,
      kind: submitted.kind,
      name: submitted.name,
      voucherCode: submitted.kind === 'VOUCHER' ? submitted.voucherCode : undefined,
      backendPromoType: existing?.backendPromoType,
      stepAmount: existing?.stepAmount ?? null,
      stepDiscountValue: existing?.stepDiscountValue ?? null,

      productScope: submitted.productScope,
      categoryIds: submitted.productScope === 'CATEGORIES' ? submitted.categoryIds : [],
      categoryNames:
        submitted.productScope === 'CATEGORIES'
          ? submitted.categoryIds.map((id) => categoryNameMap.get(id) || `Danh mục #${id}`)
          : [],
      productIds: submitted.productScope === 'PRODUCTS' ? submitted.productIds : [],
      productNames:
        submitted.productScope === 'PRODUCTS'
          ? submitted.productIds.map((id) => productNameMap.get(id) || `Sản phẩm #${id}`)
          : [],
      productDiscountMode: submitted.productDiscountMode,
      productDiscountValue: Number(submitted.productDiscountValue) || 0,
      productMaxDiscount:
        submitted.productDiscountMode === 'PERCENT' && submitted.productMaxDiscount.trim()
          ? Number(submitted.productMaxDiscount)
          : null,

      orderTiers: submitted.kind === 'ORDER_TOTAL' ? parsedTiers : [],

      voucherDiscountMode: submitted.voucherDiscountMode,
      voucherDiscountValue: Number(submitted.voucherDiscountValue) || 0,
      voucherMaxDiscount:
        submitted.voucherDiscountMode === 'PERCENT' && submitted.voucherMaxDiscount.trim()
          ? Number(submitted.voucherMaxDiscount)
          : null,
      voucherMinOrderAmount: Number(submitted.voucherMinOrderAmount) || 0,

      startAt: submitted.startAt,
      endAt: submitted.endAt,
      usageLimit: submitted.usageLimit.trim() ? Number(submitted.usageLimit) : null,
      usedCount: existing ? existing.usedCount : 0,
      perCustomerLimit: submitted.perCustomerLimit.trim()
        ? Number(submitted.perCustomerLimit)
        : null,
      targetAudience: submitted.targetAudience,

      stacking: { ...submitted.stacking },

      isEnabled: isActivate,
      isDraft: !isActivate,
      createdAt: existing ? existing.createdAt : new Date().toISOString(),
    };

    try {
      const payload = campaignToSavePayload(campaign);
      const savedDto = existing?.backendId
        ? await updatePromotion(existing.backendId, payload)
        : await createPromotion(payload);
      const savedCampaign = dtoToCampaign(savedDto);

      setPromotions((prev) => {
        if (existing) {
          return prev.map((p) => (p.id === existing.id ? savedCampaign : p));
        }
        return [savedCampaign, ...prev];
      });
      setViewMode('list');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      flashNotice(
        existing
          ? `Đã cập nhật chương trình "${savedCampaign.name}".`
          : isActivate
            ? `Đã kích hoạt chương trình "${savedCampaign.name}" và đồng bộ lên Shop.`
            : `Đã lưu bản nháp "${savedCampaign.name}".`,
      );
    } catch (err: any) {
      flashNotice(
        err?.response?.data?.message || 'Không lưu được chương trình khuyến mãi. Vui lòng kiểm tra lại.',
        'error',
      );
    } finally {
      setSubmittingForm(false);
    }
  };

  return (
    <div className="relative">
      {notice && (
        <div
          role={notice.kind === 'error' ? 'alert' : 'status'}
          className={`fixed bottom-5 right-5 z-50 rounded-xl border px-4 py-3 text-sm font-medium text-white shadow-lg ${
            notice.kind === 'error' ? 'border-red-300 bg-red-700' : 'border-emerald-200 bg-[#14532D]'
          }`}
        >
          {notice.text}
        </div>
      )}

      {viewMode === 'list' ? (
        <PromotionListView
          promotions={promotions}
          products={products}
          categories={categories}
          loading={loading}
          onCreateNew={handleCreateNew}
          onEdit={handleEdit}
          onDuplicate={handleDuplicate}
          onDelete={handleDelete}
          onToggleEnable={handleToggleEnable}
        />
      ) : (
        <PromotionFormView
          key={formSessionKey}
          initialForm={formState}
          categories={categories}
          products={products}
          submitting={submittingForm}
          onBack={() => setViewMode('list')}
          onSubmit={handleFormSubmit}
        />
      )}
    </div>
  );
}
