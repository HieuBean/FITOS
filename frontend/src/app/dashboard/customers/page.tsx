'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import apiClient from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { formatCurrency } from '@/lib/contracts';

interface CustomerItem {
  id: number;
  fullName: string;
  email?: string | null;
  phone: string;
  fitnessGoal?: string | null;
  gender?: string | null;
  dateOfBirth?: string | null;
  address?: string | null;
  notes?: string | null;
  isVipManual: boolean;
  isVip: boolean;
  vipTier: string;
  vipLabel: string;
  vipDiscountPercent: number;
  totalSpent: number;
  paidOrders: number;
  amountToVip: number;
  createdAt?: string | null;
  membership?: {
    id: number;
    planName: string;
    status: string;
    endDate: string;
    daysRemaining: number;
  } | null;
}

interface SummaryKpi {
  totalCustomers: number;
  activeMembers: number;
  vipCustomers: number;
  totalRevenue: number;
}

interface CustomerForm {
  id?: number;
  fullName: string;
  phone: string;
  email: string;
  dateOfBirth: string;
  gender: string;
  fitnessGoal: string;
  address: string;
  notes: string;
  isVipManual: boolean;
}

const emptyForm: CustomerForm = {
  fullName: '',
  phone: '',
  email: '',
  dateOfBirth: '',
  gender: '',
  fitnessGoal: 'GENERAL_FITNESS',
  address: '',
  notes: '',
  isVipManual: false,
};

const GOAL_OPTIONS: { value: string; label: string }[] = [
  { value: 'GENERAL_FITNESS', label: 'Tăng cường sức khỏe' },
  { value: 'WEIGHT_LOSS', label: 'Giảm cân / Đốt mỡ' },
  { value: 'MUSCLE_GAIN', label: 'Tăng cơ (Hypertrophy)' },
  { value: 'STRENGTH', label: 'Sức mạnh (Strength)' },
  { value: 'MOBILITY', label: 'Dẻo dai & Phục hồi' },
  { value: 'OTHER', label: 'Mục tiêu khác' },
];

const STATUS_LABELS: Record<string, string> = {
  ACTIVE: 'Đang hoạt động',
  PAUSED: 'Tạm dừng',
  EXPIRED: 'Hết hạn',
  CANCELLED: 'Đã hủy',
  NONE: 'Chưa có gói',
};

const statusPill: Record<string, string> = {
  ACTIVE: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  PAUSED: 'bg-amber-50 text-amber-700 border border-amber-200',
  EXPIRED: 'bg-rose-50 text-rose-700 border border-rose-200',
  CANCELLED: 'bg-gray-100 text-gray-700 border border-gray-200',
  NONE: 'bg-gray-50 text-gray-600 border border-gray-200',
};

function VipBadge({ tier, label, isVip }: { tier: string; label: string; isVip: boolean }) {
  if (tier === 'VVIP') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#171A16] px-2.5 py-0.5 text-[11px] font-bold text-[#D7FF3F] border border-[#D7FF3F]/40">
        👑 {label}
      </span>
    );
  }
  if (isVip) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900 border border-amber-300">
        ★ {label}
      </span>
    );
  }
  if (tier === 'SILVER') {
    return (
      <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 border border-slate-200">
        {label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-[#F5F5F0] px-2.5 py-0.5 text-[11px] font-medium text-[#5E625A] border border-[#DADCD3]">
      {label || 'Thành viên'}
    </span>
  );
}

export default function CustomersPage() {
  const { user } = useAuth();
  const canEdit = ['ADMIN', 'MANAGER', 'RECEPTIONIST'].includes((user?.role || '').toUpperCase());
  const isReceptionist = (user?.role || '').toUpperCase() === 'RECEPTIONIST';

  const [customers, setCustomers] = useState<CustomerItem[]>([]);
  const [totalElements, setTotalElements] = useState(0);
  const [page, setPage] = useState(0);
  const [summary, setSummary] = useState<SummaryKpi | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [vipOnly, setVipOnly] = useState(false);

  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState<CustomerForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fetchCustomers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [listRes, sumRes] = await Promise.all([
        apiClient.get('/customers', {
          params: {
            search: search.trim() || undefined,
            membershipStatus: statusFilter || undefined,
            vipOnly: vipOnly ? true : undefined,
            page,
            size: 20,
          },
        }),
        apiClient.get<SummaryKpi>('/customers/summary').catch(() => null),
      ]);
      setCustomers(listRes.data?.content || []);
      setTotalElements(listRes.data?.totalElements ?? 0);
      if (sumRes?.data) setSummary(sumRes.data);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Không tải được danh sách khách hàng. Vui lòng thử lại.');
      setCustomers([]);
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, vipOnly, page]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchCustomers();
    }, 220);
    return () => clearTimeout(timer);
  }, [fetchCustomers]);

  const openCreate = () => {
    setForm(emptyForm);
    setFormError(null);
    setShowModal(true);
  };

  const openEdit = (c: CustomerItem) => {
    setForm({
      id: c.id,
      fullName: c.fullName,
      phone: c.phone || '',
      email: c.email || '',
      dateOfBirth: c.dateOfBirth || '',
      gender: c.gender || '',
      fitnessGoal: c.fitnessGoal || 'GENERAL_FITNESS',
      address: c.address || '',
      notes: c.notes || '',
      isVipManual: Boolean(c.isVipManual),
    });
    setFormError(null);
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.fullName.trim() || !form.phone.trim()) {
      setFormError('Vui lòng nhập đầy đủ Họ tên và Số điện thoại');
      return;
    }
    setSaving(true);
    setFormError(null);
    const payload = {
      fullName: form.fullName.trim(),
      phone: form.phone.trim(),
      email: form.email.trim() || null,
      dateOfBirth: form.dateOfBirth || null,
      gender: form.gender || null,
      fitnessGoal: form.fitnessGoal || null,
      address: form.address.trim() || null,
      notes: form.notes.trim() || null,
      isVipManual: form.isVipManual,
    };
    try {
      if (form.id) {
        await apiClient.put(`/customers/${form.id}`, payload);
        setNotice(`Đã cập nhật hồ sơ khách hàng "${payload.fullName}"`);
      } else {
        await apiClient.post('/customers', payload);
        setNotice(`Đã thêm khách hàng mới "${payload.fullName}"`);
      }
      setShowModal(false);
      await fetchCustomers();
      setTimeout(() => setNotice(null), 4000);
    } catch (err: any) {
      setFormError(err?.response?.data?.message || 'Không lưu được thông tin khách hàng');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F5F0]">
      {/* Header */}
      <header className="bg-white border-b border-[#DADCD3] px-4 sm:px-8 py-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#526B00] mb-1">
              KHÁCH HÀNG &amp; CHĂM SÓC VIP
            </p>
            <h1 className="text-2xl font-black text-[#111310]">Quản lý Khách hàng &amp; Hội viên VIP</h1>
            <p className="text-sm text-[#5E625A] mt-1">
              Tra cứu hồ sơ 360°, theo dõi chi tiêu tích lũy và chính sách ưu đãi Khách hàng VIP (tự động đạt VIP từ 5.000.000₫)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isReceptionist && (
              <Link
                href="/dashboard/pos"
                className="h-11 inline-flex items-center rounded-lg border border-[#DADCD3] bg-white px-4 text-sm font-semibold text-[#111310] hover:bg-[#F5F5F0]"
              >
                Bán hàng POS
              </Link>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={openCreate}
                className="h-11 rounded-lg bg-[#D7FF3F] px-4 text-sm font-bold text-[#111310] hover:brightness-95"
              >
                + Thêm khách hàng
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="p-4 sm:p-8 space-y-6">
        {notice && (
          <div role="status" className="rounded-xl border border-[#C6D89A] bg-[#F3F9E1] px-4 py-3 text-sm font-medium text-[#3F4A12]">
            {notice}
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-center justify-between gap-3">
            <span>{error}</span>
            <button type="button" onClick={() => void fetchCustomers()} className="font-bold underline">
              Thử lại
            </button>
          </div>
        )}

        {/* Thẻ thống kê nhanh */}
        <section aria-label="Chỉ số khách hàng" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="rounded-2xl border border-[#DADCD3] bg-white p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#5E625A]">Tổng khách hàng</p>
            <p className="mt-2 text-2xl font-black text-[#111310] tabular-nums">{summary?.totalCustomers ?? totalElements}</p>
            <p className="mt-1 text-xs text-[#5E625A]">Hồ sơ lưu tại chi nhánh</p>
          </div>
          <div className="rounded-2xl border border-[#DADCD3] bg-white p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#5E625A]">Hội viên đang tập</p>
            <p className="mt-2 text-2xl font-black text-emerald-700 tabular-nums">{summary?.activeMembers ?? 0}</p>
            <p className="mt-1 text-xs text-[#5E625A]">Có thẻ hội viên còn hạn</p>
          </div>
          <div className="rounded-2xl border border-[#171A16] bg-[#171A16] p-5 text-white">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#D7FF3F]">👑 Khách hàng VIP</p>
            <p className="mt-2 text-2xl font-black text-white tabular-nums">{summary?.vipCustomers ?? 0}</p>
            <p className="mt-1 text-xs text-[#A8ADA2]">Ưu đãi tự động 5% – 8% + Voucher VIP</p>
          </div>
          <div className="rounded-2xl border border-[#DADCD3] bg-white p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#5E625A]">Tổng chi tiêu đã thu</p>
            <p className="mt-2 text-2xl font-black text-[#111310] tabular-nums">{formatCurrency(Number(summary?.totalRevenue ?? 0))}</p>
            <p className="mt-1 text-xs text-[#5E625A]">Bao gồm gói tập &amp; bán lẻ POS</p>
          </div>
        </section>

        {/* Thanh tìm kiếm & Bộ lọc */}
        <div className="flex flex-col lg:flex-row gap-3 justify-between items-stretch lg:items-center">
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
            aria-label="Tìm khách hàng theo tên, email hoặc số điện thoại"
            placeholder="Tìm theo họ tên, số điện thoại hoặc email..."
            className="w-full lg:max-w-md h-11 bg-white border border-[#DADCD3] rounded-xl px-4 text-sm text-[#111310] placeholder-[#6B6F66] focus:outline-none focus:ring-2 focus:ring-[#526B00]"
          />

          <div className="flex flex-wrap gap-2 items-center">
            <button
              type="button"
              onClick={() => {
                setVipOnly((v) => !v);
                setPage(0);
              }}
              aria-pressed={vipOnly}
              className={`h-10 px-4 rounded-xl text-xs font-bold transition-all border ${
                vipOnly
                  ? 'bg-[#171A16] text-[#D7FF3F] border-[#171A16] shadow-sm'
                  : 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
              }`}
            >
              👑 Chỉ hiện KH VIP
            </button>

            {[
              { id: '', label: 'Tất cả' },
              { id: 'ACTIVE', label: 'Đang hoạt động' },
              { id: 'PAUSED', label: 'Tạm dừng' },
              { id: 'EXPIRED', label: 'Hết hạn' },
              { id: 'NONE', label: 'Khách mua lẻ / Chưa có gói' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setStatusFilter(tab.id);
                  setPage(0);
                }}
                className={`h-10 px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                  statusFilter === tab.id
                    ? 'bg-[#171A16] text-[#ECEDE6]'
                    : 'bg-white border border-[#DADCD3] text-[#5E625A] hover:bg-black/5'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Bảng danh sách */}
        <div className="bg-white border border-[#DADCD3] rounded-2xl overflow-x-auto shadow-sm">
          <table className="w-full min-w-[920px] text-sm text-left">
            <thead className="bg-[#F5F5F0] border-b border-[#DADCD3]">
              <tr>
                <th className="px-5 py-3.5 text-[11px] font-bold uppercase tracking-wider text-[#5E625A]">Khách hàng</th>
                <th className="px-4 py-3.5 text-[11px] font-bold uppercase tracking-wider text-[#5E625A]">Liên hệ</th>
                <th className="px-4 py-3.5 text-[11px] font-bold uppercase tracking-wider text-[#5E625A]">Hạng &amp; Ưu đãi VIP</th>
                <th className="px-4 py-3.5 text-right text-[11px] font-bold uppercase tracking-wider text-[#5E625A]">Tổng chi tiêu</th>
                <th className="px-4 py-3.5 text-[11px] font-bold uppercase tracking-wider text-[#5E625A]">Gói tập hiện tại</th>
                <th className="px-5 py-3.5 text-right text-[11px] font-bold uppercase tracking-wider text-[#5E625A]">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDEEE8]">
              {loading ? (
                <tr>
                  <td colSpan={6} className="p-10 text-center text-sm text-[#5E625A]">
                    Đang tải danh sách khách hàng...
                  </td>
                </tr>
              ) : customers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-12 text-center">
                    <p className="text-sm font-bold text-[#111310]">Không tìm thấy khách hàng phù hợp</p>
                    <p className="mt-1 text-xs text-[#5E625A]">Thử thay đổi bộ lọc hoặc bấm &ldquo;+ Thêm khách hàng&rdquo; để tạo hồ sơ mới.</p>
                  </td>
                </tr>
              ) : (
                customers.map((c) => {
                  const status = c.membership?.status || 'NONE';
                  return (
                    <tr key={c.id} className="hover:bg-[#F9FAF6] transition-colors">
                      <td className="px-5 py-4">
                        <Link href={`/dashboard/customers/${c.id}`} className="flex items-center gap-3 group">
                          <div className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-black shrink-0 ${
                            c.isVip ? 'bg-[#171A16] text-[#D7FF3F] ring-2 ring-amber-400' : 'bg-[#E9ECE2] text-[#171A16]'
                          }`}>
                            {c.fullName.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <span className="font-bold text-[#111310] group-hover:text-[#526B00] block">
                              {c.fullName}
                            </span>
                            {c.notes && (
                              <span className="text-xs text-[#5E625A] line-clamp-1 max-w-[220px]">{c.notes}</span>
                            )}
                          </div>
                        </Link>
                      </td>
                      <td className="px-4 py-4">
                        <p className="font-medium text-[#111310]">{c.phone}</p>
                        <p className="text-xs text-[#5E625A]">{c.email || 'Chưa cập nhật email'}</p>
                      </td>
                      <td className="px-4 py-4">
                        <VipBadge tier={c.vipTier} label={c.vipLabel} isVip={c.isVip} />
                        {c.isVip ? (
                          <p className="mt-1 text-[11px] font-semibold text-emerald-700">
                            Giảm tự động {c.vipDiscountPercent}% + Kho Voucher VIP
                          </p>
                        ) : (
                          <p className="mt-1 text-[11px] text-[#5E625A]">
                            Còn {formatCurrency(Number(c.amountToVip || 0))} lên VIP
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-4 text-right">
                        <p className="font-bold text-[#111310] tabular-nums">{formatCurrency(Number(c.totalSpent || 0))}</p>
                        <p className="text-xs text-[#5E625A]">{c.paidOrders || 0} đơn đã thanh toán</p>
                      </td>
                      <td className="px-4 py-4">
                        <div className="flex flex-col items-start gap-1">
                          <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${statusPill[status] || statusPill.NONE}`}>
                            {STATUS_LABELS[status] || status}
                          </span>
                          {c.membership && (
                            <span className="text-xs text-[#5E625A]">
                              {c.membership.planName} · HSD {c.membership.endDate}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEdit(c)}
                              className="h-9 px-3 rounded-lg border border-[#DADCD3] text-xs font-semibold text-[#111310] hover:bg-[#F5F5F0]"
                            >
                              Sửa
                            </button>
                          )}
                          <Link
                            href={`/dashboard/customers/${c.id}`}
                            className="h-9 px-3 inline-flex items-center rounded-lg bg-[#171A16] text-xs font-semibold text-[#D7FF3F] hover:opacity-90"
                          >
                            Chi tiết 360°
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>

          {/* Phân trang */}
          {totalElements > 20 && (
            <div className="flex items-center justify-between px-5 py-3 border-t border-[#DADCD3] bg-[#FAFBF8] text-sm">
              <button
                type="button"
                disabled={page === 0 || loading}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="h-9 px-3 rounded-lg border border-[#DADCD3] bg-white disabled:opacity-40"
              >
                Trang trước
              </button>
              <span className="text-xs font-semibold text-[#5E625A]">
                Trang {page + 1} / {Math.max(1, Math.ceil(totalElements / 20))} ({totalElements} khách hàng)
              </span>
              <button
                type="button"
                disabled={(page + 1) * 20 >= totalElements || loading}
                onClick={() => setPage((p) => p + 1)}
                className="h-9 px-3 rounded-lg border border-[#DADCD3] bg-white disabled:opacity-40"
              >
                Trang sau
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Modal Thêm / Sửa khách hàng */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="customer-modal-title"
        >
          <form onSubmit={handleSave} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl my-8 space-y-4">
            <div className="flex items-center justify-between border-b border-[#EDEEE8] pb-3">
              <h2 id="customer-modal-title" className="text-lg font-black text-[#111310]">
                {form.id ? 'Chỉnh sửa hồ sơ khách hàng' : 'Thêm khách hàng mới'}
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="h-9 w-9 rounded-lg text-[#5E625A] hover:bg-[#F5F5F0]"
                aria-label="Đóng"
              >
                ✕
              </button>
            </div>

            {formError && (
              <p role="alert" className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs font-medium text-red-700">
                {formError}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="text-xs font-semibold text-[#111310]">
                Họ và tên <span className="text-red-600">*</span>
                <input
                  required
                  value={form.fullName}
                  onChange={(e) => setForm((s) => ({ ...s, fullName: e.target.value }))}
                  placeholder="Nguyễn Văn An"
                  className="mt-1 h-11 w-full rounded-lg border border-[#DADCD3] px-3 text-sm"
                />
              </label>
              <label className="text-xs font-semibold text-[#111310]">
                Số điện thoại <span className="text-red-600">*</span>
                <input
                  required
                  value={form.phone}
                  onChange={(e) => setForm((s) => ({ ...s, phone: e.target.value }))}
                  placeholder="0901234567"
                  className="mt-1 h-11 w-full rounded-lg border border-[#DADCD3] px-3 text-sm"
                />
              </label>
              <label className="text-xs font-semibold text-[#111310]">
                Email
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((s) => ({ ...s, email: e.target.value }))}
                  placeholder="khachhang@example.com"
                  className="mt-1 h-11 w-full rounded-lg border border-[#DADCD3] px-3 text-sm"
                />
              </label>
              <label className="text-xs font-semibold text-[#111310]">
                Ngày sinh
                <input
                  type="date"
                  value={form.dateOfBirth}
                  onChange={(e) => setForm((s) => ({ ...s, dateOfBirth: e.target.value }))}
                  className="mt-1 h-11 w-full rounded-lg border border-[#DADCD3] px-3 text-sm"
                />
              </label>
              <label className="text-xs font-semibold text-[#111310]">
                Giới tính
                <select
                  value={form.gender}
                  onChange={(e) => setForm((s) => ({ ...s, gender: e.target.value }))}
                  className="mt-1 h-11 w-full rounded-lg border border-[#DADCD3] bg-white px-3 text-sm"
                >
                  <option value="">— Chọn —</option>
                  <option value="MALE">Nam</option>
                  <option value="FEMALE">Nữ</option>
                  <option value="OTHER">Khác</option>
                </select>
              </label>
              <label className="text-xs font-semibold text-[#111310]">
                Mục tiêu tập luyện
                <select
                  value={form.fitnessGoal}
                  onChange={(e) => setForm((s) => ({ ...s, fitnessGoal: e.target.value }))}
                  className="mt-1 h-11 w-full rounded-lg border border-[#DADCD3] bg-white px-3 text-sm"
                >
                  {GOAL_OPTIONS.map((g) => (
                    <option key={g.value} value={g.value}>{g.label}</option>
                  ))}
                </select>
              </label>
              <label className="sm:col-span-2 text-xs font-semibold text-[#111310]">
                Địa chỉ
                <input
                  value={form.address}
                  onChange={(e) => setForm((s) => ({ ...s, address: e.target.value }))}
                  placeholder="Số nhà, đường, quận/huyện..."
                  className="mt-1 h-11 w-full rounded-lg border border-[#DADCD3] px-3 text-sm"
                />
              </label>
              <label className="sm:col-span-2 text-xs font-semibold text-[#111310]">
                Ghi chú chăm sóc khách hàng
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm((s) => ({ ...s, notes: e.target.value }))}
                  placeholder="Khung giờ tập ưa thích, lưu ý sức khỏe hoặc nhu cầu sản phẩm..."
                  className="mt-1 w-full rounded-lg border border-[#DADCD3] p-3 text-sm"
                />
              </label>
            </div>

            <label className="flex items-center gap-3 rounded-xl border border-amber-300 bg-amber-50/70 px-4 py-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isVipManual}
                onChange={(e) => setForm((s) => ({ ...s, isVipManual: e.target.checked }))}
                className="h-4 w-4"
              />
              <span className="text-xs text-[#111310]">
                <strong className="font-bold">👑 Đặc cách nâng hạng Khách hàng VIP</strong>
                <span className="block text-[#5E625A]">
                  Hưởng ngay ưu đãi giảm tự động 5% và quyền dùng các mã Voucher VIP kể cả khi chưa đủ mốc 5.000.000₫
                </span>
              </span>
            </label>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="flex-1 h-11 rounded-xl border border-[#DADCD3] text-sm font-semibold text-[#111310] hover:bg-[#F5F5F0]"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 h-11 rounded-xl bg-[#171A16] text-sm font-bold text-[#D7FF3F] disabled:opacity-50"
              >
                {saving ? 'Đang lưu...' : 'Lưu thông tin'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
