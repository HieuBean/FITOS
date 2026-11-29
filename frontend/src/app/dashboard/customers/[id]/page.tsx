'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import apiClient from '@/lib/api';
import NoShowBadge from '@/components/NoShowBadge';
import { useAuth } from '@/context/AuthContext';
import { formatCurrency } from '@/lib/contracts';

type Tab = 'overview' | 'membership' | 'payments' | 'bookings' | 'workouts' | 'activity';

interface CustomerDetail {
  profile: {
    id: number;
    fullName: string;
    email?: string | null;
    phone: string;
    dateOfBirth?: string | null;
    gender?: string | null;
    fitnessGoal?: string | null;
    address?: string | null;
    notes?: string | null;
    isVipManual: boolean;
    isVip: boolean;
    vipTier: string;
    vipLabel: string;
    vipDiscountPercent: number;
    amountToVip: number;
    createdAt?: string | null;
  };
  currentMembership: {
    planName: string;
    status: string;
    startDate: string;
    endDate: string;
    daysRemaining: number;
  } | null;
  memberships: Array<{
    id: number;
    planName: string;
    status: string;
    startDate: string;
    endDate: string;
    daysRemaining: number;
  }>;
  ptPackages: Array<{
    id: number;
    planName: string;
    totalSessions: number;
    remainingSessions: number;
    status: string;
    expiryDate: string;
  }>;
  orders: Array<{
    id: number;
    orderReference: string;
    orderType?: string;
    subtotalAmount?: number;
    discountAmount?: number;
    discountCode?: string | null;
    discountReason?: string | null;
    totalAmount: number;
    status: string;
    createdAt: string;
  }>;
  bookings: Array<{
    id: number;
    className: string;
    sessionStart: string;
    status: string;
    noShowProbability?: number;
  }>;
  workouts: Array<{
    id: number;
    title: string;
    startedAt: string;
    status: string;
  }>;
  attendance: Array<{
    id: number;
    checkedInAt: string;
    source: string;
  }>;
  stats: {
    totalSpent: number;
    paidOrders: number;
    totalBookings: number;
    visitsLast30Days: number;
    workoutsLast30Days: number;
    lastVisitAt: string | null;
  };
}

const GOAL_LABEL: Record<string, string> = {
  WEIGHT_LOSS: 'Giảm cân / Đốt mỡ',
  MUSCLE_GAIN: 'Tăng cơ',
  GENERAL_FITNESS: 'Tăng cường sức khỏe',
  STRENGTH: 'Tăng sức mạnh',
  MOBILITY: 'Dẻo dai & Phục hồi',
  OTHER: 'Mục tiêu khác',
};

const ORDER_STATUS_LABEL: Record<string, string> = {
  PAID: 'Đã thanh toán',
  PENDING: 'Chờ thanh toán',
  CANCELLED: 'Đã hủy',
  REFUNDED: 'Đã hoàn tiền',
};

export default function CustomerDetailPage() {
  const params = useParams();
  const customerId = params?.id as string;
  const { user } = useAuth();
  const canEdit = ['ADMIN', 'MANAGER', 'RECEPTIONIST'].includes((user?.role || '').toUpperCase());
  const isReceptionist = (user?.role || '').toUpperCase() === 'RECEPTIONIST';

  const [activeTab, setActiveTab] = useState<Tab>('overview');
  const [data, setData] = useState<CustomerDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showEdit, setShowEdit] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editForm, setEditForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    dateOfBirth: '',
    gender: '',
    fitnessGoal: 'GENERAL_FITNESS',
    address: '',
    notes: '',
    isVipManual: false,
  });

  const loadCustomer = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<CustomerDetail>(`/customers/${customerId}`);
      setData(res.data);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Không tải được hồ sơ khách hàng.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [customerId]);

  useEffect(() => {
    void loadCustomer();
  }, [loadCustomer]);

  const openEditModal = () => {
    if (!data) return;
    setEditForm({
      fullName: data.profile.fullName || '',
      phone: data.profile.phone || '',
      email: data.profile.email || '',
      dateOfBirth: data.profile.dateOfBirth || '',
      gender: data.profile.gender || '',
      fitnessGoal: data.profile.fitnessGoal || 'GENERAL_FITNESS',
      address: data.profile.address || '',
      notes: data.profile.notes || '',
      isVipManual: Boolean(data.profile.isVipManual),
    });
    setShowEdit(true);
  };

  const submitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiClient.put(`/customers/${customerId}`, {
        fullName: editForm.fullName.trim(),
        phone: editForm.phone.trim(),
        email: editForm.email.trim() || null,
        dateOfBirth: editForm.dateOfBirth || null,
        gender: editForm.gender || null,
        fitnessGoal: editForm.fitnessGoal || null,
        address: editForm.address.trim() || null,
        notes: editForm.notes.trim() || null,
        isVipManual: editForm.isVipManual,
      });
      setShowEdit(false);
      setNotice('Đã lưu cập nhật hồ sơ khách hàng.');
      await loadCustomer();
      setTimeout(() => setNotice(null), 3500);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Không lưu được thay đổi.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F5F5F0] p-8 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-[#171A16] border-t-[#D7FF3F] rounded-full animate-spin" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-[#F5F5F0] p-8">
        <div className="max-w-xl mx-auto rounded-2xl border border-red-200 bg-white p-6 text-center space-y-3">
          <p className="text-base font-bold text-red-700">{error || 'Không tìm thấy khách hàng'}</p>
          <Link href="/dashboard/customers" className="inline-block rounded-lg bg-[#171A16] px-4 py-2 text-sm font-bold text-[#D7FF3F]">
            ← Quay lại danh sách khách hàng
          </Link>
        </div>
      </div>
    );
  }

  const { profile, currentMembership, stats } = data;
  const vipProgressPct = profile.isVip
    ? 100
    : Math.min(100, Math.round((Number(stats.totalSpent || 0) / 5_000_000) * 100));

  const tabs: Array<{ id: Tab; label: string; count?: number }> = [
    { id: 'overview', label: 'Tổng quan 360°' },
    { id: 'payments', label: 'Đơn hàng & Hóa đơn', count: data.orders.length },
    { id: 'membership', label: 'Thẻ hội viên & PT', count: data.memberships.length + data.ptPackages.length },
    { id: 'bookings', label: 'Lịch đặt lớp', count: data.bookings.length },
    { id: 'workouts', label: 'Nhật ký tập', count: data.workouts.length },
    { id: 'activity', label: 'Điểm danh', count: data.attendance.length },
  ];

  return (
    <div className="min-h-screen bg-[#F5F5F0]">
      {/* Header */}
      <div className="bg-white border-b border-[#DADCD3] px-4 sm:px-8 py-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <Link
              href="/dashboard/customers"
              className="text-xs font-semibold uppercase tracking-[0.1em] text-[#526B00] hover:underline"
            >
              ← Danh sách khách hàng
            </Link>
            <div className="mt-2 flex items-center gap-3">
              <div className={`w-12 h-12 rounded-full font-black text-lg flex items-center justify-center ${
                profile.isVip ? 'bg-[#171A16] text-[#D7FF3F] ring-2 ring-amber-400' : 'bg-[#171A16] text-white'
              }`}>
                {profile.fullName.charAt(0).toUpperCase()}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-black text-[#111310]">{profile.fullName}</h1>
                  {profile.isVip ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#171A16] px-3 py-0.5 text-xs font-bold text-[#D7FF3F]">
                      👑 {profile.vipLabel} (-{profile.vipDiscountPercent}%)
                    </span>
                  ) : (
                    <span className="rounded-full bg-[#F5F5F0] border border-[#DADCD3] px-2.5 py-0.5 text-xs font-semibold text-[#5E625A]">
                      {profile.vipLabel}
                    </span>
                  )}
                  {currentMembership && (
                    <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                      {currentMembership.planName} ({currentMembership.daysRemaining} ngày)
                    </span>
                  )}
                </div>
                <p className="text-sm text-[#5E625A] mt-0.5">
                  {profile.phone} {profile.email ? `· ${profile.email}` : ''} {profile.address ? `· ${profile.address}` : ''}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {canEdit && (
              <button
                type="button"
                onClick={openEditModal}
                className="h-11 px-4 rounded-xl border border-[#DADCD3] bg-white text-sm font-semibold text-[#111310] hover:bg-[#F5F5F0]"
              >
                Chỉnh sửa hồ sơ
              </button>
            )}
            {isReceptionist && (
              <Link
                href="/dashboard/pos"
                className="h-11 px-4 inline-flex items-center rounded-xl bg-[#D7FF3F] text-sm font-bold text-[#111310]"
              >
                + Bán hàng cho khách
              </Link>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div className="mt-6 flex gap-1 overflow-x-auto border-b border-[#DADCD3] -mb-6">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-4 py-3 text-sm font-semibold border-b-2 whitespace-nowrap transition-colors ${
                activeTab === t.id
                  ? 'border-[#171A16] text-[#111310]'
                  : 'border-transparent text-[#5E625A] hover:text-[#111310]'
              }`}
            >
              {t.label}
              {t.count !== undefined && (
                <span className="ml-1.5 rounded-full bg-[#F0F0EB] px-2 py-0.5 text-xs">{t.count}</span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="p-4 sm:p-8 space-y-6">
        {notice && (
          <div role="status" className="rounded-xl border border-[#C6D89A] bg-[#F3F9E1] px-4 py-3 text-sm font-medium text-[#3F4A12]">
            {notice}
          </div>
        )}

        {/* Banner Hạng VIP & Chi tiêu */}
        <div className="rounded-2xl bg-[#171A16] text-white p-6 grid grid-cols-1 lg:grid-cols-3 gap-6 items-center">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#D7FF3F]">Hạng khách hàng</p>
            <p className="mt-1 text-2xl font-black">
              {profile.isVip ? `👑 ${profile.vipLabel}` : profile.vipLabel}
            </p>
            <p className="mt-1 text-xs text-[#A8ADA2]">
              {profile.isVip
                ? `Đặc quyền giảm tự động ${profile.vipDiscountPercent}% mọi đơn hàng + sử dụng mã Voucher VIP`
                : `Tích lũy thêm ${formatCurrency(Number(profile.amountToVip || 0))} để tự động lên hạng Vàng VIP (-5%)`}
            </p>
          </div>
          <div>
            <div className="flex justify-between text-xs text-[#A8ADA2] mb-1.5">
              <span>Tiến độ tích lũy VIP (mốc 5.000.000₫)</span>
              <span className="font-bold text-[#D7FF3F]">{vipProgressPct}%</span>
            </div>
            <div className="h-2.5 rounded-full bg-white/15 overflow-hidden">
              <div className="h-full bg-[#D7FF3F] transition-all" style={{ width: `${vipProgressPct}%` }} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 lg:text-right">
            <div>
              <p className="text-xs text-[#A8ADA2]">Tổng chi tiêu thuần</p>
              <p className="text-xl font-black text-[#D7FF3F] tabular-nums">{formatCurrency(Number(stats.totalSpent || 0))}</p>
            </div>
            <div>
              <p className="text-xs text-[#A8ADA2]">Đơn đã mua / Lượt tập 30N</p>
              <p className="text-xl font-black text-white tabular-nums">
                {stats.paidOrders} đơn · {stats.visitsLast30Days} buổi
              </p>
            </div>
          </div>
        </div>

        {activeTab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-2xl border border-[#DADCD3] bg-white p-6 space-y-3">
              <h2 className="text-base font-bold text-[#111310]">Thông tin cá nhân</h2>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-xs text-[#5E625A]">Số điện thoại</p>
                  <p className="font-semibold text-[#111310]">{profile.phone}</p>
                </div>
                <div>
                  <p className="text-xs text-[#5E625A]">Email</p>
                  <p className="font-semibold text-[#111310]">{profile.email || '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-[#5E625A]">Ngày sinh / Giới tính</p>
                  <p className="font-semibold text-[#111310]">
                    {profile.dateOfBirth || '—'} · {profile.gender === 'MALE' ? 'Nam' : profile.gender === 'FEMALE' ? 'Nữ' : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#5E625A]">Mục tiêu</p>
                  <p className="font-semibold text-[#111310]">{GOAL_LABEL[profile.fitnessGoal || ''] || profile.fitnessGoal || '—'}</p>
                </div>
                <div className="col-span-2">
                  <p className="text-xs text-[#5E625A]">Địa chỉ</p>
                  <p className="font-semibold text-[#111310]">{profile.address || 'Chưa cập nhật'}</p>
                </div>
                <div className="col-span-2">
                  <p className="text-xs text-[#5E625A]">Ghi chú chăm sóc</p>
                  <p className="text-sm text-[#111310] bg-[#F5F5F0] rounded-lg p-3 mt-1">
                    {profile.notes || 'Chưa có ghi chú.'}
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-[#DADCD3] bg-white p-6 space-y-3">
              <h2 className="text-base font-bold text-[#111310]">Đơn hàng gần nhất (Giá trước &amp; sau giảm)</h2>
              {data.orders.length === 0 ? (
                <p className="text-sm text-[#5E625A]">Khách hàng chưa có đơn hàng nào.</p>
              ) : (
                <div className="divide-y divide-[#EDEEE8]">
                  {data.orders.slice(0, 5).map((o) => {
                    const sub = Number(o.subtotalAmount ?? o.totalAmount);
                    const disc = Number(o.discountAmount ?? 0);
                    return (
                      <div key={o.id} className="py-3 flex items-center justify-between gap-3 text-sm">
                        <div>
                          <p className="font-bold text-[#111310]">{o.orderReference}</p>
                          <p className="text-xs text-[#5E625A]">
                            {new Date(o.createdAt).toLocaleDateString('vi-VN')} · {ORDER_STATUS_LABEL[o.status] || o.status}
                            {o.discountCode && <span className="ml-1 text-[#526B00] font-semibold">· Mã {o.discountCode}</span>}
                          </p>
                        </div>
                        <div className="text-right">
                          {disc > 0 && (
                            <span className="block text-xs text-[#5E625A] line-through">{formatCurrency(sub)}</span>
                          )}
                          <span className="font-black text-[#111310]">{formatCurrency(Number(o.totalAmount))}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'payments' && (
          <div className="rounded-2xl border border-[#DADCD3] bg-white overflow-x-auto">
            <table className="w-full min-w-[780px] text-sm text-left">
              <thead className="bg-[#F5F5F0] border-b border-[#DADCD3]">
                <tr>
                  <th className="px-5 py-3 text-xs font-bold uppercase text-[#5E625A]">Mã đơn</th>
                  <th className="px-4 py-3 text-xs font-bold uppercase text-[#5E625A]">Ngày tạo</th>
                  <th className="px-4 py-3 text-right text-xs font-bold uppercase text-[#5E625A]">Giá trước giảm</th>
                  <th className="px-4 py-3 text-right text-xs font-bold uppercase text-[#5E625A]">Giảm giá / KM</th>
                  <th className="px-4 py-3 text-right text-xs font-bold uppercase text-[#5E625A]">Giá sau giảm</th>
                  <th className="px-5 py-3 text-xs font-bold uppercase text-[#5E625A]">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDEEE8]">
                {data.orders.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-sm text-[#5E625A]">Chưa có giao dịch nào.</td>
                  </tr>
                ) : (
                  data.orders.map((o) => {
                    const sub = Number(o.subtotalAmount ?? o.totalAmount);
                    const disc = Number(o.discountAmount ?? 0);
                    return (
                      <tr key={o.id}>
                        <td className="px-5 py-3.5 font-bold text-[#111310]">
                          {o.orderReference}
                          {o.discountReason && <span className="block text-xs font-normal text-[#526B00]">{o.discountReason}</span>}
                        </td>
                        <td className="px-4 py-3.5 text-[#5E625A]">{new Date(o.createdAt).toLocaleString('vi-VN')}</td>
                        <td className="px-4 py-3.5 text-right tabular-nums text-[#5E625A]">{formatCurrency(sub)}</td>
                        <td className="px-4 py-3.5 text-right tabular-nums text-emerald-700 font-semibold">
                          {disc > 0 ? `-${formatCurrency(disc)}` : '0 ₫'}
                        </td>
                        <td className="px-4 py-3.5 text-right tabular-nums font-black text-[#111310]">
                          {formatCurrency(Number(o.totalAmount))}
                        </td>
                        <td className="px-5 py-3.5 font-semibold">{ORDER_STATUS_LABEL[o.status] || o.status}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'membership' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-2xl border border-[#DADCD3] bg-white p-6 space-y-3">
              <h2 className="text-base font-bold">Gói hội viên ({data.memberships.length})</h2>
              {data.memberships.length === 0 ? (
                <p className="text-sm text-[#5E625A]">Chưa có thẻ hội viên.</p>
              ) : (
                data.memberships.map((m) => (
                  <div key={m.id} className="rounded-xl border border-[#DADCD3] p-4 flex justify-between items-center">
                    <div>
                      <p className="font-bold text-[#111310]">{m.planName}</p>
                      <p className="text-xs text-[#5E625A]">{m.startDate} → {m.endDate}</p>
                    </div>
                    <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-[#F5F5F0]">{m.status}</span>
                  </div>
                ))
              )}
            </div>
            <div className="rounded-2xl border border-[#DADCD3] bg-white p-6 space-y-3">
              <h2 className="text-base font-bold">Gói PT cá nhân ({data.ptPackages.length})</h2>
              {data.ptPackages.length === 0 ? (
                <p className="text-sm text-[#5E625A]">Chưa đăng ký gói PT.</p>
              ) : (
                data.ptPackages.map((p) => (
                  <div key={p.id} className="rounded-xl border border-[#DADCD3] p-4 flex justify-between items-center">
                    <div>
                      <p className="font-bold text-[#111310]">{p.planName}</p>
                      <p className="text-xs text-[#5E625A]">Còn {p.remainingSessions}/{p.totalSessions} buổi · HSD {p.expiryDate}</p>
                    </div>
                    <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-[#F5F5F0]">{p.status}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {activeTab === 'bookings' && (
          <div className="rounded-2xl border border-[#DADCD3] bg-white p-6 space-y-3">
            <h2 className="text-base font-bold">Lịch đặt lớp</h2>
            {data.bookings.length === 0 ? (
              <p className="text-sm text-[#5E625A]">Chưa có lịch đặt lớp.</p>
            ) : (
              data.bookings.map((b) => (
                <div key={b.id} className="flex items-center justify-between border-b border-[#EDEEE8] py-3 last:border-0 text-sm">
                  <div>
                    <p className="font-bold text-[#111310]">{b.className}</p>
                    <p className="text-xs text-[#5E625A]">{new Date(b.sessionStart).toLocaleString('vi-VN')}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {b.noShowProbability !== undefined && <NoShowBadge probability={b.noShowProbability} />}
                    <span className="text-xs font-semibold">{b.status}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'workouts' && (
          <div className="rounded-2xl border border-[#DADCD3] bg-white p-6 space-y-3">
            <h2 className="text-base font-bold">Nhật ký tập luyện</h2>
            {data.workouts.length === 0 ? (
              <p className="text-sm text-[#5E625A]">Chưa có nhật ký buổi tập.</p>
            ) : (
              data.workouts.map((w) => (
                <div key={w.id} className="flex justify-between border-b border-[#EDEEE8] py-3 last:border-0 text-sm">
                  <span className="font-semibold text-[#111310]">{w.title}</span>
                  <span className="text-xs text-[#5E625A]">{new Date(w.startedAt).toLocaleString('vi-VN')} · {w.status}</span>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'activity' && (
          <div className="rounded-2xl border border-[#DADCD3] bg-white p-6 space-y-3">
            <h2 className="text-base font-bold">Lịch sử điểm danh</h2>
            {data.attendance.length === 0 ? (
              <p className="text-sm text-[#5E625A]">Chưa có lượt check-in nào.</p>
            ) : (
              data.attendance.map((a) => (
                <div key={a.id} className="flex justify-between border-b border-[#EDEEE8] py-3 last:border-0 text-sm">
                  <span className="font-medium text-[#111310]">Check-in phòng tập ({a.source})</span>
                  <span className="text-xs text-[#5E625A]">{new Date(a.checkedInAt).toLocaleString('vi-VN')}</span>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Modal sửa hồ sơ */}
      {showEdit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto" role="dialog" aria-modal="true">
          <form onSubmit={submitEdit} className="w-full max-w-lg rounded-2xl bg-white p-6 space-y-4 my-8">
            <h2 className="text-lg font-black text-[#111310]">Chỉnh sửa hồ sơ khách hàng</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="text-xs font-semibold">
                Họ và tên *
                <input required value={editForm.fullName} onChange={(e) => setEditForm((s) => ({ ...s, fullName: e.target.value }))}
                  className="mt-1 h-11 w-full rounded-lg border border-[#DADCD3] px-3 text-sm" />
              </label>
              <label className="text-xs font-semibold">
                Số điện thoại *
                <input required value={editForm.phone} onChange={(e) => setEditForm((s) => ({ ...s, phone: e.target.value }))}
                  className="mt-1 h-11 w-full rounded-lg border border-[#DADCD3] px-3 text-sm" />
              </label>
              <label className="text-xs font-semibold">
                Email
                <input type="email" value={editForm.email} onChange={(e) => setEditForm((s) => ({ ...s, email: e.target.value }))}
                  className="mt-1 h-11 w-full rounded-lg border border-[#DADCD3] px-3 text-sm" />
              </label>
              <label className="text-xs font-semibold">
                Ngày sinh
                <input type="date" value={editForm.dateOfBirth} onChange={(e) => setEditForm((s) => ({ ...s, dateOfBirth: e.target.value }))}
                  className="mt-1 h-11 w-full rounded-lg border border-[#DADCD3] px-3 text-sm" />
              </label>
              <label className="sm:col-span-2 text-xs font-semibold">
                Địa chỉ
                <input value={editForm.address} onChange={(e) => setEditForm((s) => ({ ...s, address: e.target.value }))}
                  className="mt-1 h-11 w-full rounded-lg border border-[#DADCD3] px-3 text-sm" />
              </label>
              <label className="sm:col-span-2 text-xs font-semibold">
                Ghi chú
                <textarea rows={2} value={editForm.notes} onChange={(e) => setEditForm((s) => ({ ...s, notes: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-[#DADCD3] p-3 text-sm" />
              </label>
            </div>
            <label className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-semibold cursor-pointer">
              <input type="checkbox" checked={editForm.isVipManual}
                onChange={(e) => setEditForm((s) => ({ ...s, isVipManual: e.target.checked }))} className="h-4 w-4" />
              <span>👑 Đặc cách Khách hàng VIP</span>
            </label>
            <div className="flex gap-2">
              <button type="button" onClick={() => setShowEdit(false)} className="flex-1 h-11 rounded-xl border border-[#DADCD3] text-sm font-semibold">Hủy</button>
              <button type="submit" disabled={saving} className="flex-1 h-11 rounded-xl bg-[#171A16] text-sm font-bold text-[#D7FF3F]">
                {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
