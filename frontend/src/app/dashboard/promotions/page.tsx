'use client';

import { useCallback, useEffect, useState } from 'react';
import RoleGuard from '@/components/RoleGuard';
import { formatCurrency } from '@/lib/contracts';
import {
  type PricingPreviewDto,
  type PromoType,
  type PromotionAppliedOrderDto,
  type PromotionDto,
  createPromotion,
  listPromotionAppliedOrders,
  listPromotions,
  previewPricing,
  togglePromotion,
  updatePromotion,
} from '@/lib/retailApi';

interface PromoForm {
  id?: number;
  code: string;
  name: string;
  description: string;
  promoType: PromoType;
  discountValue: string;
  stepAmount: string;
  minOrderAmount: string;
  minQuantity: string;
  maxDiscountAmount: string;
  vipOnly: boolean;
  autoApply: boolean;
  usageLimit: string;
  validFrom: string;
  validUntil: string;
  isActive: boolean;
}

const emptyForm: PromoForm = {
  code: '',
  name: '',
  description: '',
  promoType: 'PERCENT',
  discountValue: '10',
  stepAmount: '1000000',
  minOrderAmount: '0',
  minQuantity: '1',
  maxDiscountAmount: '',
  vipOnly: false,
  autoApply: false,
  usageLimit: '',
  validFrom: '',
  validUntil: '',
  isActive: true,
};

const TYPE_LABELS: Record<PromoType, string> = {
  PERCENT: 'Giảm theo phần trăm (%)',
  FIXED: 'Giảm số tiền cố định (VND)',
  STEP_AMOUNT: 'Mua nhiều lũy tiến theo mốc (VD: cứ 1M giảm 100K)',
};

export default function PromotionsPage() {
  return (
    <RoleGuard allowedRoles={['MANAGER']}>
      <PromotionsManager />
    </RoleGuard>
  );
}

function PromotionsManager() {
  const [promotions, setPromotions] = useState<PromotionDto[]>([]);
  const [selectedPromo, setSelectedPromo] = useState<PromotionDto | null>(null);
  const [appliedOrders, setAppliedOrders] = useState<PromotionAppliedOrderDto[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState<PromoForm>(emptyForm);
  const [saving, setSaving] = useState(false);

  // Mô phỏng tính thử giá trước giảm -> giá sau giảm
  const [simSubtotal, setSimSubtotal] = useState('2500000');
  const [simQty, setSimQty] = useState('3');
  const [simCode, setSimCode] = useState('');
  const [simResult, setSimResult] = useState<PricingPreviewDto | null>(null);
  const [simError, setSimError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listPromotions(true);
      setPromotions(data);
      setSelectedPromo((prev) => data.find((item) => item.id === prev?.id) ?? data[0] ?? null);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Không tải được danh sách khuyến mãi');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!selectedPromo) {
      setAppliedOrders([]);
      return;
    }
    let cancelled = false;
    setOrdersLoading(true);
    listPromotionAppliedOrders(selectedPromo.id)
      .then((rows) => {
        if (!cancelled) setAppliedOrders(rows);
      })
      .catch(() => {
        if (!cancelled) setAppliedOrders([]);
      })
      .finally(() => {
        if (!cancelled) setOrdersLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedPromo]);

  const runSimulation = useCallback(async () => {
    const sub = Number(simSubtotal) || 0;
    if (sub < 0) return;
    setSimError(null);
    try {
      const res = await previewPricing({
        subtotal: sub,
        totalQuantity: Math.max(1, Number(simQty) || 1),
        discountCode: simCode.trim() || null,
      });
      setSimResult(res);
    } catch (err: any) {
      setSimError(err?.response?.data?.message || 'Không tính thử được mã giảm giá');
      setSimResult(null);
    }
  }, [simSubtotal, simQty, simCode]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void runSimulation();
    }, 250);
    return () => clearTimeout(timer);
  }, [runSimulation]);

  const openCreate = (presetType?: PromoType) => {
    setForm({
      ...emptyForm,
      promoType: presetType ?? 'PERCENT',
      discountValue: presetType === 'STEP_AMOUNT' ? '100000' : presetType === 'FIXED' ? '50000' : '10',
      autoApply: presetType === 'STEP_AMOUNT',
    });
    setShowModal(true);
  };

  const openEdit = (p: PromotionDto) => {
    setForm({
      id: p.id,
      code: p.code,
      name: p.name,
      description: p.description || '',
      promoType: p.promoType,
      discountValue: String(p.discountValue ?? ''),
      stepAmount: p.stepAmount != null ? String(p.stepAmount) : '1000000',
      minOrderAmount: String(p.minOrderAmount ?? 0),
      minQuantity: String(p.minQuantity ?? 1),
      maxDiscountAmount: p.maxDiscountAmount != null ? String(p.maxDiscountAmount) : '',
      vipOnly: p.vipOnly,
      autoApply: p.autoApply,
      usageLimit: p.usageLimit != null ? String(p.usageLimit) : '',
      validFrom: p.validFrom || '',
      validUntil: p.validUntil || '',
      isActive: p.isActive,
    });
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const payload = {
      code: form.code.trim().toUpperCase(),
      name: form.name.trim(),
      description: form.description.trim() || null,
      promoType: form.promoType,
      discountValue: Number(form.discountValue),
      stepAmount: form.promoType === 'STEP_AMOUNT' ? Number(form.stepAmount) : null,
      minOrderAmount: Number(form.minOrderAmount) || 0,
      minQuantity: Math.max(1, Number(form.minQuantity) || 1),
      maxDiscountAmount: form.maxDiscountAmount.trim() ? Number(form.maxDiscountAmount) : null,
      vipOnly: form.vipOnly,
      autoApply: form.autoApply,
      usageLimit: form.usageLimit.trim() ? Number(form.usageLimit) : null,
      validFrom: form.validFrom || null,
      validUntil: form.validUntil || null,
      isActive: form.isActive,
    };
    try {
      if (form.id) {
        await updatePromotion(form.id, payload);
        setNotice(`Đã cập nhật chương trình "${payload.code}"`);
      } else {
        await createPromotion(payload);
        setNotice(`Đã tạo chương trình khuyến mãi "${payload.code}"`);
      }
      setShowModal(false);
      await Promise.all([load(), runSimulation()]);
      setTimeout(() => setNotice(null), 4000);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Không lưu được chương trình khuyến mãi');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (p: PromotionDto) => {
    try {
      await togglePromotion(p.id);
      await Promise.all([load(), runSimulation()]);
      setNotice(`${p.isActive ? 'Đã tạm dừng' : 'Đã kích hoạt'} mã ${p.code}`);
      setTimeout(() => setNotice(null), 3500);
    } catch {
      setError('Không đổi được trạng thái khuyến mãi');
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F5F0]">
      <header className="bg-white border-b border-[#DADCD3] px-4 sm:px-8 py-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#526B00] mb-1">
              CHÍNH SÁCH GIÁ &amp; ƯU ĐÃI
            </p>
            <h1 className="text-2xl font-black text-[#111310]">Quản lý Khuyến mãi, Voucher &amp; Quy định Mua nhiều</h1>
            <p className="text-sm text-[#5E625A] mt-1">
              Thiết lập mã giảm giá %, giảm tiền mặt, quy tắc mua nhiều lũy tiến (VD: cứ 1.000.000₫ giảm 100.000₫) và đặc quyền Khách hàng VIP.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => openCreate('STEP_AMOUNT')}
              className="h-11 rounded-xl border border-[#171A16] bg-white px-4 text-xs font-bold text-[#111310] hover:bg-[#F5F5F0]"
            >
              + Tạo quy tắc Mua nhiều
            </button>
            <button
              type="button"
              onClick={() => openCreate('PERCENT')}
              className="h-11 rounded-xl bg-[#D7FF3F] px-4 text-sm font-black text-[#111310] hover:brightness-95"
            >
              + Tạo Mã giảm giá / Voucher
            </button>
          </div>
        </div>
      </header>

      <main className="p-4 sm:p-8 space-y-6">
        {error && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}
        {notice && (
          <div role="status" className="rounded-xl border border-[#C6D89A] bg-[#F3F9E1] px-4 py-3 text-sm font-medium text-[#3F4A12]">
            {notice}
          </div>
        )}

        {/* Tổng quan đủ 3 loại Khuyến mãi chuẩn nghiệp vụ */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4" aria-label="Ba loại khuyến mãi chuẩn">
          <div className="rounded-2xl border border-[#DADCD3] bg-white p-4">
            <span className="inline-block rounded bg-[#171A16] px-2 py-0.5 text-[10px] font-extrabold text-[#D7FF3F]">
              LOẠI 1 · GIẢM PHẦN TRĂM (%)
            </span>
            <p className="mt-2 text-sm font-bold text-[#111310]">
              Chiết khấu % theo tổng đơn &amp; Đặc quyền VIP ({promotions.filter((p) => p.promoType === 'PERCENT').length} mã)
            </p>
            <p className="mt-1 text-xs text-[#5E625A]">
              VD: FITOS10 (-10%), FITOS20 (-20%), VIP15 (-15% riêng KH VIP), có kiểm soát đơn tối thiểu &amp; mức giảm trần.
            </p>
          </div>
          <div className="rounded-2xl border border-[#DADCD3] bg-white p-4">
            <span className="inline-block rounded bg-[#526B00] px-2 py-0.5 text-[10px] font-extrabold text-white">
              LOẠI 2 · GIẢM TIỀN THEO ĐƠN / SỐ LƯỢNG
            </span>
            <p className="mt-2 text-sm font-bold text-[#111310]">
              Giảm tiền cố định &amp; Combo số lượng món ({promotions.filter((p) => p.promoType === 'FIXED').length} mã)
            </p>
            <p className="mt-1 text-xs text-[#5E625A]">
              VD: COMBO5 (mua từ 5 món giảm ngay 50.000₫), TANBINH50K (đơn từ 300.000₫ giảm thẳng 50.000₫).
            </p>
          </div>
          <div className="rounded-2xl border border-[#DADCD3] bg-white p-4">
            <span className="inline-block rounded bg-[#D7FF3F] px-2 py-0.5 text-[10px] font-extrabold text-[#111310]">
              LOẠI 3 · MUA NHIỀU LŨY TIẾN BẬC THANG
            </span>
            <p className="mt-2 text-sm font-bold text-[#111310]">
              Tự động nhân mức giảm theo mốc tiền ({promotions.filter((p) => p.promoType === 'STEP_AMOUNT').length} mã)
            </p>
            <p className="mt-1 text-xs text-[#5E625A]">
              VD: MUA1TR — Cứ mỗi 1.000.000₫ tự động trừ 100.000₫ (mua 2M giảm 200K, mua 3M giảm 300K, trần 500K).
            </p>
          </div>
        </section>

        {/* Khung Mô phỏng Giá trước giảm -> Giá sau giảm */}
        <section className="rounded-2xl border border-[#DADCD3] bg-white p-5 grid gap-5 lg:grid-cols-[1.2fr_1fr] items-center">
          <div>
            <h2 className="text-base font-black text-[#111310]">Trình kiểm tra thử Khuyến mãi &amp; Hiển thị Giá Trước / Sau Giảm</h2>
            <p className="text-xs text-[#5E625A] mt-0.5">
              Nhập giá trị đơn hàng giả định để kiểm tra cách hệ thống tự động cộng khuyến mãi mua nhiều và mã voucher.
            </p>
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="text-xs font-semibold text-[#111310]">
                Giá trước giảm (VND)
                <input
                  type="number"
                  min={0}
                  step={50000}
                  value={simSubtotal}
                  onChange={(e) => setSimSubtotal(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-[#DADCD3] px-3 text-sm"
                />
              </label>
              <label className="text-xs font-semibold text-[#111310]">
                Tổng số lượng món
                <input
                  type="number"
                  min={1}
                  value={simQty}
                  onChange={(e) => setSimQty(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-[#DADCD3] px-3 text-sm"
                />
              </label>
              <label className="text-xs font-semibold text-[#111310]">
                Mã Voucher thử nghiệm
                <input
                  value={simCode}
                  onChange={(e) => setSimCode(e.target.value.toUpperCase())}
                  placeholder="VD: FITOS10, COMBO5..."
                  className="mt-1 h-10 w-full rounded-lg border border-[#DADCD3] px-3 text-sm uppercase"
                />
              </label>
            </div>
            {simError && <p className="mt-2 text-xs font-semibold text-red-700">{simError}</p>}
          </div>

          <div className="rounded-xl bg-[#171A16] p-5 text-white space-y-2">
            <div className="flex justify-between text-xs text-[#A8ADA2]">
              <span>Giá trước giảm (Tạm tính):</span>
              <span className={simResult && simResult.totalDiscount > 0 ? 'line-through font-semibold' : 'font-bold text-white'}>
                {formatCurrency(simResult ? simResult.originalAmount : Number(simSubtotal) || 0)}
              </span>
            </div>
            {simResult?.breakdown.map((b, idx) => (
              <div key={idx} className="flex justify-between text-xs text-[#D7FF3F]">
                <span>• {b.label}</span>
                <span className="font-bold">-{formatCurrency(b.amount)}</span>
              </div>
            ))}
            <div className="border-t border-white/15 pt-2 flex items-baseline justify-between">
              <span className="text-sm font-bold">Giá sau giảm:</span>
              <span className="text-2xl font-black text-[#D7FF3F] tabular-nums">
                {formatCurrency(simResult ? simResult.finalAmount : Number(simSubtotal) || 0)}
              </span>
            </div>
          </div>
        </section>

        {/* Bảng danh sách chương trình KM */}
        <section className="rounded-2xl border border-[#DADCD3] bg-white overflow-x-auto">
          <table className="w-full min-w-[920px] text-sm text-left">
            <thead className="bg-[#F5F5F0] border-b border-[#DADCD3]">
              <tr>
                <th className="px-5 py-3.5 text-[11px] font-bold uppercase text-[#5E625A]">Mã &amp; Tên chương trình</th>
                <th className="px-4 py-3.5 text-[11px] font-bold uppercase text-[#5E625A]">Quy định chi tiết</th>
                <th className="px-4 py-3.5 text-[11px] font-bold uppercase text-[#5E625A]">Đối tượng / Cơ chế</th>
                <th className="px-4 py-3.5 text-center text-[11px] font-bold uppercase text-[#5E625A]">Lượt dùng</th>
                <th className="px-4 py-3.5 text-center text-[11px] font-bold uppercase text-[#5E625A]">Trạng thái</th>
                <th className="px-5 py-3.5 text-right text-[11px] font-bold uppercase text-[#5E625A]">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDEEE8]">
              {loading ? (
                <tr>
                  <td colSpan={6} className="p-10 text-center text-sm text-[#5E625A]">Đang tải danh sách khuyến mãi...</td>
                </tr>
              ) : promotions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-10 text-center text-sm text-[#5E625A]">Chưa có chương trình khuyến mãi nào.</td>
                </tr>
              ) : (
                promotions.map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => setSelectedPromo(p)}
                    className={`cursor-pointer transition-colors ${
                      selectedPromo?.id === p.id ? 'bg-[#F3F9E1]' : 'hover:bg-[#F9FAF6]'
                    }`}
                  >
                    <td className="px-5 py-4">
                      <span className="inline-block rounded-lg bg-[#171A16] px-2.5 py-1 text-xs font-black text-[#D7FF3F] tracking-wider">
                        {p.code}
                      </span>
                      <p className="mt-1.5 font-bold text-[#111310]">{p.name}</p>
                      {p.description && <p className="text-xs text-[#5E625A] mt-0.5 max-w-xs">{p.description}</p>}
                    </td>
                    <td className="px-4 py-4">
                      <p className="font-semibold text-[#111310]">{p.ruleSummary}</p>
                      {(p.validFrom || p.validUntil) && (
                        <p className="text-xs text-[#5E625A] mt-1">
                          Hiệu lực: {p.validFrom || 'Từ đầu'} → {p.validUntil || 'Không thời hạn'}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-4 space-y-1">
                      {p.autoApply ? (
                        <span className="inline-block rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 mr-1">
                          ⚡ Tự động áp dụng
                        </span>
                      ) : (
                        <span className="inline-block rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-800 mr-1">
                          Nhập / Chọn Voucher
                        </span>
                      )}
                      {p.vipOnly && (
                        <span className="inline-block rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                          👑 Riêng KH VIP
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-4 text-center font-semibold tabular-nums">
                      {p.usedCount}{p.usageLimit ? ` / ${p.usageLimit}` : ''}
                    </td>
                    <td className="px-4 py-4 text-center">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          p.isActive ? 'bg-[#F3F9E1] text-[#3F4A12]' : 'bg-gray-100 text-gray-600'
                        }`}
                      >
                        {p.isActive ? 'Đang chạy' : 'Tạm dừng'}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-right">
                      <div className="inline-flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSimCode(p.code)}
                          className="h-9 px-3 rounded-lg border border-[#DADCD3] text-xs font-semibold text-[#526B00] hover:bg-[#F3F9E1]"
                        >
                          Thử mã
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          className="h-9 px-3 rounded-lg border border-[#DADCD3] text-xs font-semibold text-[#111310] hover:bg-[#F5F5F0]"
                        >
                          Sửa
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggle(p)}
                          className="h-9 px-3 rounded-lg text-xs font-semibold text-[#5E625A] hover:bg-[#F5F5F0]"
                        >
                          {p.isActive ? 'Dừng' : 'Bật'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </section>

        {/* SUB-FORM KHUYẾN MÃI: Danh sách các Hóa đơn đã áp dụng chương trình KM đang chọn (Main–Sub Form) */}
        {selectedPromo && (
          <section
            data-testid="promotion-subform-orders"
            aria-label="Chi tiết hóa đơn áp dụng khuyến mãi"
            className="rounded-2xl border border-[#DADCD3] bg-white p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EDEEE8] pb-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#526B00]">
                  CHI TIẾT KHUYẾN MÃI (SUB-FORM) · BẤM DÒNG KHUYẾN MÃI BÊN TRÊN ĐỂ XEM NHANH
                </p>
                <h2 className="text-base font-black text-[#111310] mt-0.5">
                  Các hóa đơn đã áp dụng mã [{selectedPromo.code}] — {selectedPromo.name} ({appliedOrders.length} hóa đơn)
                </h2>
              </div>
              <span className="rounded-lg bg-[#171A16] px-3 py-1.5 text-xs font-bold text-[#D7FF3F]">
                Quy tắc: {selectedPromo.ruleSummary}
              </span>
            </div>

            {ordersLoading ? (
              <p className="text-sm text-[#5E625A]">Đang tải danh sách hóa đơn áp dụng...</p>
            ) : appliedOrders.length === 0 ? (
              <p className="text-sm text-[#5E625A]">Chưa có hóa đơn thanh toán nào áp dụng chương trình này.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm text-left">
                  <thead className="bg-[#F5F5F0] text-[11px] font-bold uppercase text-[#5E625A]">
                    <tr>
                      <th className="px-4 py-2.5">Mã Hóa đơn</th>
                      <th className="px-4 py-2.5">Khách hàng</th>
                      <th className="px-4 py-2.5">Nhân viên xác nhận</th>
                      <th className="px-4 py-2.5 text-right">Giá trước giảm</th>
                      <th className="px-4 py-2.5 text-right">Tiền được giảm</th>
                      <th className="px-4 py-2.5 text-right">Giá sau giảm</th>
                      <th className="px-4 py-2.5 text-right">Ngày thanh toán</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDEEE8]">
                    {appliedOrders.map((ord) => (
                      <tr key={ord.orderId} className="hover:bg-[#F9FAF6]">
                        <td className="px-4 py-2.5 font-mono text-xs font-bold text-[#111310]">{ord.orderReference}</td>
                        <td className="px-4 py-2.5 font-medium text-[#111310]">
                          {ord.customerName}
                          {ord.customerPhone && <span className="text-xs text-[#5E625A]"> · {ord.customerPhone}</span>}
                        </td>
                        <td className="px-4 py-2.5 text-xs">
                          {ord.employeeCode && (
                            <span className="mr-1.5 rounded bg-[#171A16] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#D7FF3F]">
                              {ord.employeeCode}
                            </span>
                          )}
                          {ord.employeeName}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs text-[#5E625A] line-through tabular-nums">
                          {formatCurrency(Number(ord.subtotalAmount))}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs font-bold text-emerald-700 tabular-nums">
                          -{formatCurrency(Number(ord.discountAmount))}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs font-black text-[#111310] tabular-nums">
                          {formatCurrency(Number(ord.totalAmount))}
                        </td>
                        <td className="px-4 py-2.5 text-right text-xs text-[#5E625A]">
                          {new Date(ord.paidAt).toLocaleDateString('vi-VN')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </main>

      {/* Modal Thêm / Sửa KM */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto" role="dialog" aria-modal="true">
          <form onSubmit={handleSave} className="w-full max-w-xl my-8 rounded-2xl bg-white p-6 space-y-4 shadow-xl">
            <h2 className="text-lg font-black text-[#111310]">
              {form.id ? 'Chỉnh sửa Chương trình Khuyến mãi' : 'Tạo Chương trình Khuyến mãi / Voucher'}
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="text-xs font-bold text-[#111310]">
                Mã Khuyến mãi / Voucher *
                <input
                  required
                  value={form.code}
                  onChange={(e) => setForm((s) => ({ ...s, code: e.target.value.toUpperCase() }))}
                  placeholder="VD: MUA1TR, FITOS10, VIP15"
                  className="mt-1 h-11 w-full rounded-lg border border-[#DADCD3] px-3 text-sm uppercase font-bold"
                />
              </label>
              <label className="text-xs font-bold text-[#111310]">
                Hình thức tính giảm giá *
                <select
                  value={form.promoType}
                  onChange={(e) => setForm((s) => ({ ...s, promoType: e.target.value as PromoType }))}
                  className="mt-1 h-11 w-full rounded-lg border border-[#DADCD3] bg-white px-3 text-sm"
                >
                  {(Object.keys(TYPE_LABELS) as PromoType[]).map((k) => (
                    <option key={k} value={k}>{TYPE_LABELS[k]}</option>
                  ))}
                </select>
              </label>
              <label className="sm:col-span-2 text-xs font-bold text-[#111310]">
                Tên chương trình hiển thị *
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))}
                  placeholder="VD: Mua nhiều giảm sâu (Cứ 1.000.000₫ giảm 100.000₫)"
                  className="mt-1 h-11 w-full rounded-lg border border-[#DADCD3] px-3 text-sm"
                />
              </label>

              {form.promoType === 'STEP_AMOUNT' && (
                <label className="text-xs font-bold text-[#526B00]">
                  Mốc tiền lũy tiến (VND) *
                  <input
                    required
                    type="number"
                    min={1000}
                    step={1000}
                    value={form.stepAmount}
                    onChange={(e) => setForm((s) => ({ ...s, stepAmount: e.target.value }))}
                    placeholder="1000000"
                    className="mt-1 h-11 w-full rounded-lg border border-[#526B00] bg-[#F9FFDF] px-3 text-sm font-bold text-[#111310]"
                  />
                </label>
              )}

              <label className="text-xs font-bold text-[#111310]">
                {form.promoType === 'PERCENT'
                  ? 'Phần trăm giảm (%) *'
                  : form.promoType === 'STEP_AMOUNT'
                    ? 'Số tiền giảm cho mỗi mốc (VND) *'
                    : 'Số tiền giảm trực tiếp (VND) *'}
                <input
                  required
                  type="number"
                  min={0.01}
                  max={form.promoType === 'PERCENT' ? 100 : undefined}
                  step="any"
                  value={form.discountValue}
                  onChange={(e) => setForm((s) => ({ ...s, discountValue: e.target.value }))}
                  className="mt-1 h-11 w-full rounded-lg border border-[#DADCD3] px-3 text-sm font-bold"
                />
              </label>

              <label className="text-xs font-semibold text-[#111310]">
                Đơn hàng tối thiểu (VND)
                <input
                  type="number"
                  min={0}
                  value={form.minOrderAmount}
                  onChange={(e) => setForm((s) => ({ ...s, minOrderAmount: e.target.value }))}
                  className="mt-1 h-11 w-full rounded-lg border border-[#DADCD3] px-3 text-sm"
                />
              </label>

              <label className="text-xs font-semibold text-[#111310]">
                Số lượng món tối thiểu (Mua nhiều)
                <input
                  type="number"
                  min={1}
                  value={form.minQuantity}
                  onChange={(e) => setForm((s) => ({ ...s, minQuantity: e.target.value }))}
                  className="mt-1 h-11 w-full rounded-lg border border-[#DADCD3] px-3 text-sm"
                />
              </label>

              <label className="text-xs font-semibold text-[#111310]">
                Giảm tối đa (VND, để trống nếu không trần)
                <input
                  type="number"
                  min={0}
                  value={form.maxDiscountAmount}
                  onChange={(e) => setForm((s) => ({ ...s, maxDiscountAmount: e.target.value }))}
                  placeholder="Không giới hạn"
                  className="mt-1 h-11 w-full rounded-lg border border-[#DADCD3] px-3 text-sm"
                />
              </label>

              <label className="text-xs font-semibold text-[#111310]">
                Giới hạn tổng lượt dùng
                <input
                  type="number"
                  min={1}
                  value={form.usageLimit}
                  onChange={(e) => setForm((s) => ({ ...s, usageLimit: e.target.value }))}
                  placeholder="Không giới hạn"
                  className="mt-1 h-11 w-full rounded-lg border border-[#DADCD3] px-3 text-sm"
                />
              </label>

              <label className="text-xs font-semibold text-[#111310]">
                Từ ngày
                <input
                  type="date"
                  value={form.validFrom}
                  onChange={(e) => setForm((s) => ({ ...s, validFrom: e.target.value }))}
                  className="mt-1 h-11 w-full rounded-lg border border-[#DADCD3] px-3 text-sm"
                />
              </label>
              <label className="text-xs font-semibold text-[#111310]">
                Đến ngày
                <input
                  type="date"
                  value={form.validUntil}
                  onChange={(e) => setForm((s) => ({ ...s, validUntil: e.target.value }))}
                  className="mt-1 h-11 w-full rounded-lg border border-[#DADCD3] px-3 text-sm"
                />
              </label>

              <label className="sm:col-span-2 text-xs font-semibold text-[#111310]">
                Mô tả giải thích cho khách hàng
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm((s) => ({ ...s, description: e.target.value }))}
                  placeholder="Hiển thị trên màn hình Cửa hàng của Khách hàng và POS..."
                  className="mt-1 w-full rounded-lg border border-[#DADCD3] p-2.5 text-sm"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <label className="flex items-center gap-2.5 rounded-xl border border-emerald-300 bg-emerald-50/70 p-3 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.autoApply}
                  onChange={(e) => setForm((s) => ({ ...s, autoApply: e.target.checked }))}
                  className="h-4 w-4"
                />
                <span>
                  <strong className="font-bold text-[#111310]">⚡ Tự động áp dụng vào giỏ hàng</strong>
                  <span className="block text-[#5E625A]">Không cần nhập mã khi đủ điều kiện mua nhiều</span>
                </span>
              </label>

              <label className="flex items-center gap-2.5 rounded-xl border border-amber-300 bg-amber-50/70 p-3 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.vipOnly}
                  onChange={(e) => setForm((s) => ({ ...s, vipOnly: e.target.checked }))}
                  className="h-4 w-4"
                />
                <span>
                  <strong className="font-bold text-[#111310]">👑 Chỉ dành riêng cho KH VIP</strong>
                  <span className="block text-[#5E625A]">Yêu cầu khách đạt hạng VIP trở lên</span>
                </span>
              </label>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="flex-1 h-11 rounded-xl border border-[#DADCD3] text-sm font-semibold"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 h-11 rounded-xl bg-[#171A16] text-sm font-bold text-[#D7FF3F] disabled:opacity-50"
              >
                {saving ? 'Đang lưu...' : 'Lưu chương trình'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
