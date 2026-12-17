'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import RoleGuard from '@/components/RoleGuard';
import OrderDiscountSummary from '@/components/customer/OrderDiscountSummary';
import { useAuth } from '@/context/AuthContext';
import { formatCurrency } from '@/lib/contracts';
import {
  DailySalesSummaryDto,
  PAYMENT_METHODS,
  ReceiptDto,
  RetailOrderDto,
  StudioEmployeeDto,
  cancelRetailOrder,
  confirmRetailOrder,
  dailySalesSummary,
  getReceipt,
  getRetailOrder,
  listRetailOrders,
  listStudioEmployees,
  returnRetailOrder,
} from '@/lib/retailApi';

type StatusFilter = '' | 'PENDING' | 'PAID' | 'CANCELLED' | 'REFUNDED';
type ChannelFilter = 'ALL' | 'ONLINE' | 'POS';

const STATUS_LABEL: Record<string, string> = {
  PAID: 'Đã xác nhận & Thanh toán',
  PENDING: 'Chờ xác nhận',
  CANCELLED: 'Đã huỷ',
  REFUNDED: 'Đã trả hàng',
  FAILED: 'Thất bại',
  EXPIRED: 'Hết hạn',
};

const STATUS_PILL: Record<string, string> = {
  PAID: 'bg-[#F3F9E1] text-[#3F4A12]',
  PENDING: 'bg-[#FDF6E7] text-[#8A5B00] border border-[#E6C77B]',
  CANCELLED: 'bg-[#FDECEC] text-[#8C1D1D]',
  REFUNDED: 'bg-[#E8EEF9] text-[#1E3A6B]',
  FAILED: 'bg-[#FDECEC] text-[#8C1D1D]',
  EXPIRED: 'bg-[#F0F0EC] text-[#4A4E46]',
};

function normalizeVn(input: string): string {
  return (input || '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

function resolveOrderChannel(order: RetailOrderDto): 'ONLINE' | 'POS' {
  if (order.salesChannel === 'ONLINE' || order.salesChannel === 'POS') {
    return order.salesChannel;
  }
  const ref = (order.orderReference || '').toUpperCase();
  if (ref.startsWith('ONL-')) return 'ONLINE';
  const notes = (order.notes || '').toLowerCase();
  if (
    notes.includes('online') ||
    notes.includes('storefront') ||
    notes.includes('trang khách') ||
    notes.includes('khách tự đặt')
  ) {
    return 'ONLINE';
  }
  if (order.status === 'PENDING' && !order.confirmedAt) return 'ONLINE';
  return 'POS';
}

export default function RetailOrdersPage() {
  return (
    <RoleGuard allowedRoles={['MANAGER', 'RECEPTIONIST']}>
      <RetailOrders />
    </RoleGuard>
  );
}

function RetailOrders() {
  const { user } = useAuth();
  const [orders, setOrders] = useState<RetailOrderDto[]>([]);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState<StatusFilter>('');
  const [channel, setChannel] = useState<ChannelFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [summary, setSummary] = useState<DailySalesSummaryDto | null>(null);
  const [employees, setEmployees] = useState<StudioEmployeeDto[]>([]);

  // Main-Sub selected order
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<RetailOrderDto | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Modal in hoá đơn
  const [receipt, setReceipt] = useState<ReceiptDto | null>(null);
  const [busy, setBusy] = useState(false);

  // Trả hàng (inline trong Sub Form)
  const [showReturn, setShowReturn] = useState(false);
  const [returnQty, setReturnQty] = useState<Record<number, string>>({});
  const [returnReason, setReturnReason] = useState('');

  // Modal xác nhận đơn hàng (tự động điền hoàn toàn theo tài khoản đang đăng nhập)
  const [confirmTarget, setConfirmTarget] = useState<RetailOrderDto | null>(null);
  const [confirmModalError, setConfirmModalError] = useState<string | null>(null);
  const [confirmPayMethod, setConfirmPayMethod] = useState('BANK_TRANSFER');
  const [confirmCash, setConfirmCash] = useState('');
  const [confirmNote, setConfirmNote] = useState('');

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 5000);
  };

  // Tự động xác định Mã NV + Họ tên + Chức vụ từ tài khoản đang đăng nhập
  const currentStaffProfile = useMemo(() => {
    if (!user) return null;
    const normUser = normalizeVn(user.fullName || '');
    const matched = employees.find((e) => normUser && normalizeVn(e.fullName) === normUser);
    if (matched) {
      return {
        employeeId: matched.id,
        employeeCode: matched.employeeCode,
        fullName: matched.fullName,
        position: matched.position,
      };
    }
    const roleLabel =
      user.role === 'MANAGER'
        ? 'Quản lý Studio'
        : user.role === 'RECEPTIONIST'
          ? 'Lễ tân'
          : user.role === 'ADMIN'
            ? 'Quản trị hệ thống'
            : 'Nhân viên';
    return {
      employeeId: undefined,
      employeeCode: `NV-${String(user.id).padStart(4, '0')}`,
      fullName: user.fullName || user.email,
      position: roleLabel,
    };
  }, [user, employees]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const canSeeDailyReport = user?.role === 'MANAGER' || user?.role === 'ADMIN';
      const [list, sum, emps] = await Promise.all([
        listRetailOrders({ status: status || undefined, size: 80 }),
        canSeeDailyReport ? dailySalesSummary().catch(() => null) : Promise.resolve(null),
        listStudioEmployees(false).catch(() => []),
      ]);
      setOrders(list.content);
      setTotal(list.totalElements);
      setSummary(sum);
      setEmployees(emps);
    } catch (err) {
      console.error('Không tải được đơn hàng:', err);
      setError('Không tải được danh sách đơn đặt hàng. Kiểm tra kết nối rồi thử lại.');
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, [status, user?.role]);

  useEffect(() => {
    load();
  }, [load]);

  const channelCounts = useMemo(() => {
    let online = 0;
    let pos = 0;
    for (const o of orders) {
      if (resolveOrderChannel(o) === 'ONLINE') online++;
      else pos++;
    }
    return { all: orders.length, online, pos };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((o) => {
      const ch = resolveOrderChannel(o);
      if (channel !== 'ALL' && ch !== channel) return false;
      if (q) {
        const matchRef = (o.orderReference || '').toLowerCase().includes(q);
        const matchCust = (o.customerName || '').toLowerCase().includes(q);
        const matchPhone = (o.customerPhone || '').toLowerCase().includes(q);
        const matchStaff = (o.confirmedByName || '').toLowerCase().includes(q);
        if (!matchRef && !matchCust && !matchPhone && !matchStaff) return false;
      }
      return true;
    });
  }, [orders, channel, searchQuery]);

  // Tự động chọn dòng đầu tiên khi danh sách thay đổi
  useEffect(() => {
    if (filteredOrders.length === 0) {
      setSelectedOrderId(null);
      setSelectedDetail(null);
      return;
    }
    const stillExists = filteredOrders.some((o) => o.id === selectedOrderId);
    if (!stillExists) {
      setSelectedOrderId(filteredOrders[0].id);
    }
  }, [filteredOrders, selectedOrderId]);

  // Tải chi tiết đầy đủ cho Sub Form khi chọn dòng
  useEffect(() => {
    setShowReturn(false);
    setReturnQty({});
    setReturnReason('');
    if (!selectedOrderId) {
      setSelectedDetail(null);
      return;
    }
    const fromList = orders.find((o) => o.id === selectedOrderId) || null;
    if (fromList) setSelectedDetail(fromList);

    let cancelled = false;
    setDetailLoading(true);
    getRetailOrder(selectedOrderId)
      .then((full) => {
        if (!cancelled) setSelectedDetail(full);
      })
      .catch(() => {
        // Giữ dữ liệu từ list nếu gọi chi tiết lỗi tạm thời
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedOrderId, orders]);

  const openConfirmModal = (order: RetailOrderDto) => {
    setConfirmTarget(order);
    setConfirmModalError(null);
    setConfirmPayMethod(order.paymentMethod || 'BANK_TRANSFER');
    setConfirmCash(String(order.totalAmount || ''));
    setConfirmNote('');
    setError(null);
  };

  const doConfirmOrder = async () => {
    if (!confirmTarget || !currentStaffProfile) return;
    setBusy(true);
    setConfirmModalError(null);
    setError(null);
    try {
      const confirmed = await confirmRetailOrder(confirmTarget.id, {
        employeeName: currentStaffProfile.fullName,
        employeeId: currentStaffProfile.employeeId,
        paymentMethod: confirmPayMethod,
        cashReceived: confirmPayMethod === 'CASH' ? Number(confirmCash) || undefined : undefined,
        note: confirmNote.trim() || undefined,
      });
      flash(
        `✓ Đã xác nhận đơn ${confirmed.orderReference} — NV xác nhận: [${confirmed.confirmedByCode}] ${confirmed.confirmedByName}`,
      );
      setConfirmTarget(null);
      setSelectedDetail(confirmed);
      await load();
    } catch (err: any) {
      setConfirmModalError(err?.response?.data?.message || 'Xác nhận đơn hàng thất bại');
    } finally {
      setBusy(false);
    }
  };

  const openReceipt = async (id: number) => {
    try {
      const rc = await getReceipt(id);
      setReceipt(rc);
    } catch {
      setError('Không tải được hoá đơn');
    }
  };

  const doCancel = async (id: number) => {
    if (!window.confirm('Huỷ đơn này? Hàng sẽ được nhập lại kho.')) return;
    setBusy(true);
    try {
      await cancelRetailOrder(id);
      flash('Đã huỷ đơn và hoàn lại kho');
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Không huỷ được đơn');
    } finally {
      setBusy(false);
    }
  };

  const doReturn = async () => {
    if (!selectedDetail) return;
    const items = Object.entries(returnQty)
      .map(([id, qty]) => ({ orderItemId: Number(id), quantity: Number(qty) || 0 }))
      .filter((i) => i.quantity > 0);
    if (items.length === 0) {
      setError('Chọn số lượng trả cho ít nhất một mặt hàng');
      return;
    }
    if (returnReason.trim().length < 3) {
      setError('Nhập lý do trả hàng');
      return;
    }
    setBusy(true);
    try {
      const ret = await returnRetailOrder(selectedDetail.id, { items, reason: returnReason.trim() });
      flash(`Đã tạo đơn trả ${ret.orderReference} — ${formatCurrency(Number(ret.totalAmount))}`);
      setShowReturn(false);
      setReturnQty({});
      setReturnReason('');
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Không trả hàng được');
    } finally {
      setBusy(false);
    }
  };

  const pendingCount = orders.filter((o) => o.status === 'PENDING').length;
  const todayRevenueFallback = useMemo(() => {
    const todayIso = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
    return orders.reduce((sum, o) => {
      if (o.status !== 'PAID') return sum;
      const ts = o.paidAt || o.confirmedAt || o.createdAt;
      if (!ts) return sum;
      const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(ts));
      return day === todayIso ? sum + Number(o.totalAmount || 0) : sum;
    }, 0);
  }, [orders]);
  const displayedTodayRevenue = summary ? Number(summary.netRevenue) : todayRevenueFallback;
  const productItems = selectedDetail?.items.filter((i) => i.itemType === 'PRODUCT') || [];

  return (
    <div className="min-h-screen bg-[#F5F5F0] text-[#111310] pb-12">
      {/* Header */}
      <div className="border-b border-[#DADCD3] bg-white px-4 md:px-6 py-4">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#526B00]">
              Quản lý đơn hàng &amp; Xác nhận đơn Online / POS
            </p>
            <h1 className="text-xl font-black text-[#111310]">Đơn đặt hàng &amp; Xác nhận nhân viên</h1>
            <p className="text-xs text-[#5E625A] mt-0.5">
              Phân tách rõ đơn đặt Online và đơn bán tại quầy POS — tự động ghi nhận Mã NV &amp; Tên NV đang đăng nhập khi xác nhận.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {currentStaffProfile && (
              <div className="hidden sm:flex items-center gap-2 rounded-xl border border-[#DADCD3] bg-[#F9FAF6] px-3 py-2 text-xs">
                <span className="rounded bg-[#171A16] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#D7FF3F]">
                  {currentStaffProfile.employeeCode}
                </span>
                <span className="font-semibold text-[#111310]">{currentStaffProfile.fullName}</span>
              </div>
            )}
            {user?.role === 'RECEPTIONIST' && (
              <Link
                href="/dashboard/pos"
                className="h-10 px-4 inline-flex items-center rounded-xl bg-[#111310] text-sm font-bold text-white hover:brightness-110"
              >
                Mở POS tại quầy
              </Link>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-[1440px] mx-auto px-4 md:px-6 pt-5 space-y-5">
        {notice && (
          <div
            role="status"
            data-testid="staff-orders-notice"
            className="rounded-xl border border-[#C6D89A] bg-[#F3F9E1] px-4 py-3 text-sm font-semibold text-[#3F4A12]"
          >
            {notice}
          </div>
        )}
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-[#E7B4B4] bg-[#FDECEC] px-4 py-3 text-sm font-medium text-[#8C1D1D]"
          >
            {error}
          </div>
        )}

        {/* 4 KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl bg-[#D7FF3F] p-4 border border-[#C5EC32]">
            <p className="text-[11px] font-bold uppercase tracking-wide text-[#3F4A12]">
              Đơn chờ nhân viên xác nhận
            </p>
            <p className="mt-1 text-2xl font-black text-[#111310] tabular-nums">{pendingCount} đơn</p>
          </div>
          <div className="rounded-2xl bg-[#111310] text-white p-4">
            <p className="text-[11px] font-bold uppercase tracking-wide text-[#B7BCAC]">Doanh thu hôm nay</p>
            <p className="mt-1 text-xl font-black tabular-nums">
              {formatCurrency(displayedTodayRevenue)}
            </p>
          </div>
          <div className="rounded-2xl bg-white border border-[#DADCD3] p-4">
            <p className="text-[11px] font-bold uppercase tracking-wide text-[#5E625A]">Kênh bán (trong danh sách)</p>
            <p className="mt-1 text-base font-black text-[#111310] tabular-nums">
              <span className="text-sky-700">{channelCounts.online} Online</span>
              <span className="mx-1.5 text-[#C5C8BD]">·</span>
              <span>{channelCounts.pos} Tại POS</span>
            </p>
          </div>
          <div className="rounded-2xl bg-white border border-[#DADCD3] p-4">
            <p className="text-[11px] font-bold uppercase tracking-wide text-[#5E625A]">Tổng đơn hệ thống</p>
            <p className="mt-1 text-xl font-black text-[#111310] tabular-nums">{total} đơn</p>
          </div>
        </div>

        {/* Bộ lọc Kênh + Trạng thái + Tìm kiếm */}
        <div className="rounded-2xl bg-white border border-[#DADCD3] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Bộ lọc Kênh: Tất cả / Online / Tại POS */}
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc theo kênh bán">
              {(
                [
                  ['ALL', `Tất cả kênh (${channelCounts.all})`],
                  ['ONLINE', `🌐 Online (${channelCounts.online})`],
                  ['POS', `🏪 Tại POS (${channelCounts.pos})`],
                ] as [ChannelFilter, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  data-testid={`channel-filter-${key}`}
                  aria-pressed={channel === key}
                  onClick={() => setChannel(key)}
                  className={`h-9 px-3.5 rounded-full text-xs font-bold transition-colors ${
                    channel === key
                      ? key === 'ONLINE'
                        ? 'bg-sky-700 text-white'
                        : 'bg-[#171A16] text-[#D7FF3F]'
                      : 'bg-[#F5F5F0] border border-[#DADCD3] text-[#111310] hover:bg-[#EAECE4]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Ô tìm kiếm nhanh */}
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm mã đơn, tên/SĐT khách, nhân viên..."
              className="h-9 w-full sm:w-72 rounded-xl border border-[#DADCD3] bg-white px-3 text-xs text-[#111310] placeholder:text-[#8A8E85] focus:border-[#111310] focus:outline-none"
            />
          </div>

          {/* Bộ lọc Trạng thái */}
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#EDEEE8]">
            {(
              [
                ['', 'Tất cả trạng thái'],
                ['PENDING', `⏳ Chờ xác nhận (${pendingCount})`],
                ['PAID', '✓ Đã xác nhận'],
                ['CANCELLED', 'Đã huỷ'],
                ['REFUNDED', 'Đã trả hàng'],
              ] as [StatusFilter, string][]
            ).map(([k, label]) => (
              <button
                key={k || 'all'}
                type="button"
                onClick={() => setStatus(k)}
                className={`h-8 px-3 rounded-full text-xs font-semibold transition-colors ${
                  status === k
                    ? 'bg-[#111310] text-white'
                    : 'bg-white border border-[#DADCD3] text-[#5E625A] hover:text-[#111310]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* ======================= BỐ CỤC MAIN - SUB FORM (2 CỘT) ======================= */}
        <div
          data-testid="retail-orders-main-sub-layout"
          className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,55fr)_minmax(0,45fr)] lg:items-start"
        >
          {/* MAIN FORM (TRÁI 55% — KHÔNG CÒN CỘT HÀNG HOÁ) */}
          <section
            data-testid="retail-orders-mainform"
            aria-label="Danh sách đơn hàng (Main Form)"
            className="rounded-2xl bg-white border border-[#DADCD3] overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-[#EDEEE8] bg-[#FAFBF8] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="rounded-md bg-[#111310] px-2 py-0.5 text-[10px] font-bold tracking-wider text-[#D7FF3F]">
                  MAIN FORM
                </span>
                <h2 className="text-sm font-bold text-[#111310]">
                  Danh sách đơn hàng ({filteredOrders.length})
                </h2>
              </div>
              <span className="text-[11px] text-[#5E625A]">Chọn 1 dòng để xem hàng hoá ở Sub Form</span>
            </div>

            {loading ? (
              <div className="p-10 text-center text-sm text-[#5E625A]">Đang tải danh sách đơn...</div>
            ) : filteredOrders.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#5E625A]">
                Chưa có đơn hàng nào khớp bộ lọc hiện tại.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[680px] overflow-y-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="sticky top-0 z-10 bg-[#F2F5EA] border-b border-[#DADCD3] text-[11px] font-bold uppercase tracking-wide text-[#37422C]">
                    <tr>
                      <th scope="col" className="px-3.5 py-3">Mã đơn &amp; Kênh</th>
                      <th scope="col" className="px-2.5 py-3">Khách hàng</th>
                      <th scope="col" className="px-2.5 py-3 text-right">Tổng tiền</th>
                      <th scope="col" className="px-3.5 py-3">Trạng thái &amp; NV</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDEEE8]">
                    {filteredOrders.map((o) => {
                      const ch = resolveOrderChannel(o);
                      const isSelected = o.id === selectedOrderId;
                      return (
                        <tr
                          key={o.id}
                          data-testid={`staff-order-row-${o.orderReference}`}
                          aria-selected={isSelected}
                          onClick={() => setSelectedOrderId(o.id)}
                          className={`cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-[#F1F9DC]/80 shadow-[inset_4px_0_0_0_#526B00]'
                              : 'hover:bg-[#FAFBF8]'
                          }`}
                        >
                          {/* Mã đơn + Kênh Online / POS */}
                          <td className="px-3.5 py-3 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-bold text-[#111310]">{o.orderReference}</span>
                            </div>
                            <div className="mt-1 flex items-center gap-1.5">
                              <span
                                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  ch === 'ONLINE'
                                    ? 'bg-sky-50 text-sky-700 border border-sky-200'
                                    : 'bg-[#171A16] text-[#D7FF3F]'
                                }`}
                              >
                                {ch === 'ONLINE' ? '🌐 Online' : '🏪 Tại POS'}
                              </span>
                              <span className="text-[10px] text-[#5E625A] tabular-nums">
                                {new Date(o.createdAt).toLocaleString('vi-VN', {
                                  day: '2-digit',
                                  month: '2-digit',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            </div>
                          </td>

                          {/* Khách hàng */}
                          <td className="px-2.5 py-3 max-w-[140px]">
                            <p className="font-semibold text-[#111310] truncate">{o.customerName || 'Khách lẻ'}</p>
                            {o.customerPhone && (
                              <p className="text-[11px] text-[#5E625A] tabular-nums">{o.customerPhone}</p>
                            )}
                          </td>

                          {/* Tổng tiền */}
                          <td className="px-2.5 py-3 text-right font-mono font-bold text-[#111310] tabular-nums whitespace-nowrap">
                            {formatCurrency(Number(o.totalAmount))}
                            <p className="text-[10px] font-sans font-normal text-[#5E625A]">
                              {o.itemCount} sản phẩm
                            </p>
                          </td>

                          {/* Trạng thái & NV */}
                          <td className="px-3.5 py-3">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${
                                STATUS_PILL[o.status] || 'bg-[#F0F0EC] text-[#4A4E46]'
                              }`}
                            >
                              {STATUS_LABEL[o.status] || o.status}
                            </span>
                            <div className="mt-1">
                              {o.confirmedByName ? (
                                <p className="text-[10px] text-[#111310] font-semibold truncate max-w-[165px]">
                                  <span className="bg-[#171A16] text-[#D7FF3F] font-mono px-1 py-0.5 rounded mr-1">
                                    {o.confirmedByCode || 'NV'}
                                  </span>
                                  {o.confirmedByName}
                                </p>
                              ) : o.status === 'PENDING' ? (
                                <p className="text-[10px] font-semibold text-[#8A5B00]">⏳ Chờ xác nhận</p>
                              ) : (
                                <p className="text-[10px] text-[#5E625A]">—</p>
                              )}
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

          {/* SUB FORM (PHẢI 45% STICKY — CHỨA TOÀN BỘ CHI TIẾT HÀNG HOÁ & THAO TÁC) */}
          <section
            data-testid="retail-orders-subform"
            aria-label="Chi tiết đơn hàng (Sub Form)"
            className="lg:sticky lg:top-6 rounded-2xl bg-white border border-[#DADCD3] overflow-hidden"
          >
            {!selectedDetail ? (
              <div className="p-10 text-center">
                <p className="text-sm font-bold text-[#111310]">Chưa chọn đơn hàng</p>
                <p className="mt-1 text-xs text-[#5E625A]">
                  Nhấn vào một dòng đơn hàng ở danh sách bên trái (Main Form) để xem chi tiết hàng hoá, khuyến mãi và xác nhận đơn.
                </p>
              </div>
            ) : (
              <div>
                {/* Header Sub Form */}
                <div className="p-5 border-b border-[#EDEEE8] bg-[#FAFBF8]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-[#526B00] px-2 py-0.5 text-[10px] font-bold tracking-wider text-white">
                        SUB FORM · HÀNG HOÁ &amp; CHI TIẾT
                      </span>
                      <span
                        data-testid="subform-channel-badge"
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          resolveOrderChannel(selectedDetail) === 'ONLINE'
                            ? 'bg-sky-50 text-sky-700 border border-sky-200'
                            : 'bg-[#171A16] text-[#D7FF3F]'
                        }`}
                      >
                        {resolveOrderChannel(selectedDetail) === 'ONLINE' ? '🌐 Mua Online' : '🏪 Bán tại POS'}
                      </span>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                        STATUS_PILL[selectedDetail.status] || 'bg-[#F0F0EC]'
                      }`}
                    >
                      {STATUS_LABEL[selectedDetail.status] || selectedDetail.status}
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="text-lg font-black font-mono text-[#111310]">
                      {selectedDetail.orderReference}
                    </h2>
                    <span className="text-xs text-[#5E625A] tabular-nums">
                      {new Date(selectedDetail.createdAt).toLocaleString('vi-VN')}
                    </span>
                  </div>

                  {/* Thông tin khách + NV xác nhận */}
                  <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-xl border border-[#E5E7DF] bg-white p-3">
                      <p className="text-[10px] font-bold uppercase text-[#5E625A]">Khách hàng</p>
                      <p className="mt-0.5 font-bold text-[#111310]">
                        {selectedDetail.customerName || 'Khách lẻ'}
                      </p>
                      {selectedDetail.customerPhone && (
                        <p className="text-[11px] text-[#5E625A] tabular-nums">{selectedDetail.customerPhone}</p>
                      )}
                      {selectedDetail.shippingAddress && (
                        <p className="mt-1 text-[11px] text-[#5E625A] leading-snug">
                          📍 {selectedDetail.shippingAddress}
                        </p>
                      )}
                    </div>
                    <div className="rounded-xl border border-[#E5E7DF] bg-white p-3">
                      <p className="text-[10px] font-bold uppercase text-[#5E625A]">Nhân viên xác nhận</p>
                      {selectedDetail.confirmedByName ? (
                        <div className="mt-0.5">
                          <span className="inline-block bg-[#171A16] text-[#D7FF3F] font-mono text-[10px] font-bold px-1.5 py-0.5 rounded mr-1">
                            {selectedDetail.confirmedByCode || 'NV'}
                          </span>
                          <span className="font-bold text-[#111310]">{selectedDetail.confirmedByName}</span>
                          {selectedDetail.confirmedAt && (
                            <p className="text-[10px] text-[#5E625A] mt-0.5">
                              {new Date(selectedDetail.confirmedAt).toLocaleString('vi-VN')}
                            </p>
                          )}
                        </div>
                      ) : (
                        <p className="mt-0.5 font-bold text-[#8A5B00]">⏳ Chờ nhân viên xác nhận</p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Body Sub Form: Bảng Hàng hoá + Tổng kết tiền + Nút thao tác */}
                <div className="p-5 space-y-4">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <h3 className="text-xs font-bold uppercase tracking-wide text-[#37422C]">
                        Danh sách hàng hoá ({selectedDetail.items?.length ?? 0} dòng)
                      </h3>
                      {detailLoading && <span className="text-[11px] text-[#5E625A]">Đang đồng bộ...</span>}
                    </div>
                    <div className="rounded-xl border border-[#E5E7DF] overflow-hidden">
                      <table className="w-full text-xs border-collapse">
                        <thead className="bg-[#F2F5EA] text-[#37422C]">
                          <tr>
                            <th scope="col" className="text-left px-3 py-2 font-bold">Mặt hàng</th>
                            <th scope="col" className="text-center px-2 py-2 font-bold w-10">SL</th>
                            <th scope="col" className="text-right px-2 py-2 font-bold">Đơn giá</th>
                            <th scope="col" className="text-right px-3 py-2 font-bold">T.Tiền</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EDEEE8]">
                          {(selectedDetail.items || []).map((i) => (
                            <tr key={i.id}>
                              <td className="px-3 py-2 text-[#111310] font-medium">
                                {i.itemName}
                                <span className="ml-1.5 rounded bg-[#F5F5F0] px-1 py-0.5 text-[9px] font-bold uppercase text-[#5E625A]">
                                  {i.itemType}
                                </span>
                              </td>
                              <td className="px-2 py-2 text-center font-semibold tabular-nums">{i.quantity}</td>
                              <td className="px-2 py-2 text-right font-mono text-[#5E625A] tabular-nums whitespace-nowrap">
                                {formatCurrency(Number(i.unitPrice))}
                              </td>
                              <td className="px-3 py-2 text-right font-mono font-bold text-[#111310] tabular-nums whitespace-nowrap">
                                {formatCurrency(Number(i.totalPrice))}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Tổng kết tiền & chi tiết khuyến mãi từng dòng */}
                  <OrderDiscountSummary
                    subtotalAmount={Number(selectedDetail.subtotalAmount)}
                    discountAmount={Number(selectedDetail.discountAmount)}
                    totalAmount={Number(selectedDetail.totalAmount)}
                    discountReason={selectedDetail.discountReason}
                    discountCode={selectedDetail.discountCode}
                    subtotalLabel="Giá trước giảm (Tạm tính):"
                    totalLabel="Giá sau giảm (Tổng cộng):"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5E625A] px-1">
                    <span>VAT (đã gồm): <strong className="text-[#111310]">{formatCurrency(Number(selectedDetail.taxAmount))}</strong></span>
                    {selectedDetail.paymentMethod && (
                      <span>
                        Thanh toán:{' '}
                        <strong className="text-[#111310]">
                          {PAYMENT_METHODS.find((m) => m.value === selectedDetail.paymentMethod)?.label ||
                            selectedDetail.paymentMethod}
                        </strong>
                      </span>
                    )}
                  </div>

                  {selectedDetail.notes && (
                    <div className="rounded-xl bg-[#FAFBF8] border border-[#E5E7DF] px-3 py-2 text-xs text-[#5E625A]">
                      <strong className="text-[#111310]">Ghi chú:</strong> {selectedDetail.notes}
                    </div>
                  )}

                  {/* Form trả hàng inline */}
                  {showReturn && (
                    <div className="rounded-xl border border-[#DADCD3] bg-[#F9FAF6] p-3.5 space-y-2.5 text-xs">
                      <p className="font-bold text-[#111310]">Chọn số lượng trả hàng &amp; lý do:</p>
                      {productItems.map((i) => (
                        <div key={i.id} className="flex items-center justify-between gap-2">
                          <span className="text-[#111310] truncate">{i.itemName} (tối đa {i.quantity})</span>
                          <input
                            type="number"
                            min={0}
                            max={i.quantity}
                            value={returnQty[i.id] || ''}
                            onChange={(e) => setReturnQty({ ...returnQty, [i.id]: e.target.value })}
                            className="w-16 h-8 px-2 rounded-lg border border-[#DADCD3] bg-white text-right font-mono"
                          />
                        </div>
                      ))}
                      <input
                        type="text"
                        value={returnReason}
                        onChange={(e) => setReturnReason(e.target.value)}
                        placeholder="Lý do trả hàng (bắt buộc)..."
                        className="w-full h-9 px-3 rounded-lg border border-[#DADCD3] bg-white"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={doReturn}
                          disabled={busy}
                          className="h-9 px-3 rounded-lg bg-[#111310] text-white font-bold disabled:opacity-40"
                        >
                          Xác nhận trả hàng
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowReturn(false)}
                          className="h-9 px-3 rounded-lg border border-[#DADCD3] bg-white font-semibold"
                        >
                          Đóng
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Thanh thao tác Sub Form */}
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-[#EDEEE8]">
                    {selectedDetail.status === 'PENDING' && (
                      <button
                        type="button"
                        data-testid="subform-confirm-order-btn"
                        onClick={() => openConfirmModal(selectedDetail)}
                        className="flex-1 h-10 px-4 rounded-xl bg-[#D7FF3F] hover:bg-[#C4E82E] text-xs font-extrabold text-[#111310]"
                      >
                        ✓ Xác nhận đơn ngay
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => openReceipt(selectedDetail.id)}
                      className="h-10 px-4 rounded-xl border border-[#DADCD3] bg-white text-xs font-semibold text-[#111310] hover:bg-[#F5F5F0]"
                    >
                      In hoá đơn
                    </button>

                    {selectedDetail.status === 'PENDING' && (
                      <button
                        type="button"
                        onClick={() => doCancel(selectedDetail.id)}
                        disabled={busy}
                        className="h-10 px-4 rounded-xl border border-[#E7B4B4] text-xs font-semibold text-[#8C1D1D] hover:bg-[#FDECEC] disabled:opacity-40"
                      >
                        Huỷ đơn
                      </button>
                    )}

                    {selectedDetail.status === 'PAID' &&
                      productItems.length > 0 &&
                      !showReturn &&
                      (user?.role === 'MANAGER' || user?.role === 'ADMIN') && (
                      <button
                        type="button"
                        onClick={() => {
                          setReturnQty({});
                          setReturnReason('');
                          setShowReturn(true);
                        }}
                        className="h-10 px-4 rounded-xl border border-[#DADCD3] bg-white text-xs font-semibold text-[#111310] hover:bg-[#F5F5F0]"
                      >
                        Trả hàng / Hoàn tiền
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* ======================= MODAL XÁC NHẬN ĐƠN (TỰ ĐỘNG ĐIỀN THÔNG TIN NV/QL) ======================= */}
      {confirmTarget && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-order-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-[#DADCD3] p-6 shadow-2xl">
            <h2 id="confirm-order-title" className="text-lg font-black text-[#111310]">
              Xác nhận đơn đặt hàng {confirmTarget.orderReference}
            </h2>
            <p className="mt-1 text-xs text-[#5E625A]">
              Khách hàng: <strong className="text-[#111310]">{confirmTarget.customerName}</strong>
              {confirmTarget.customerPhone && ` (${confirmTarget.customerPhone})`} · Tổng thanh toán:{' '}
              <strong className="text-[#526B00]">{formatCurrency(Number(confirmTarget.totalAmount))}</strong>
            </p>

            <div className="mt-4 space-y-3.5">
              {confirmModalError && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#E7B4B4] bg-[#FDECEC] px-3 py-2 text-xs font-semibold text-[#8C1D1D]"
                >
                  {confirmModalError}
                </div>
              )}

              {/* Tự động điền hoàn toàn & khóa cứng theo tài khoản nhân viên / quản lý đang đăng nhập */}
              <div className="rounded-xl border border-[#C6D89A] bg-[#F3F9E1] p-3.5 space-y-2.5">
                <p className="text-[11px] font-bold text-[#3F4A12]">
                  ✓ Thông tin nhân viên xác nhận (tự động điền &amp; khóa theo tài khoản đang đăng nhập)
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-[#5E625A] mb-1">
                      Họ và tên
                    </label>
                    <input
                      data-testid="confirm-employee-name-input"
                      type="text"
                      disabled
                      readOnly
                      value={currentStaffProfile?.fullName || ''}
                      className="w-full h-10 px-3 rounded-lg border border-[#DADCD3] bg-[#F3F4F0] text-xs font-bold text-[#3A3E36] cursor-not-allowed"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-[#5E625A] mb-1">
                      Mã nhân viên
                    </label>
                    <input
                      data-testid="confirm-employee-code-display"
                      type="text"
                      disabled
                      readOnly
                      value={currentStaffProfile?.employeeCode || ''}
                      className="w-full h-10 px-3 rounded-lg border border-[#DADCD3] bg-[#F3F4F0] font-mono text-xs font-extrabold text-[#3A3E36] cursor-not-allowed"
                    />
                  </div>
                </div>
                {currentStaffProfile && (
                  <p className="text-[11px] text-[#3F4A12]">
                    Chức vụ: <strong>{currentStaffProfile.position}</strong>
                  </p>
                )}
              </div>

              {(() => {
                const isOnlineOrder = resolveOrderChannel(confirmTarget) === 'ONLINE';
                return (
                  <div>
                    <label htmlFor="confirm-pay-method" className="block text-xs font-bold text-[#111310] mb-1">
                      Phương thức thanh toán {isOnlineOrder ? '(đã chọn từ Trang Khách Hàng)' : 'xác nhận'}
                    </label>
                    <select
                      id="confirm-pay-method"
                      data-testid="confirm-pay-method-select"
                      disabled={isOnlineOrder}
                      value={confirmPayMethod}
                      onChange={(e) => {
                        if (isOnlineOrder) return;
                        setConfirmPayMethod(e.target.value);
                      }}
                      className={`w-full h-11 px-3 rounded-xl border text-sm font-semibold ${
                        isOnlineOrder
                          ? 'border-[#DADCD3] bg-[#F3F4F0] text-[#3A3E36] cursor-not-allowed'
                          : 'border-[#DADCD3] bg-white text-[#111310]'
                      }`}
                    >
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                    {isOnlineOrder && (
                      <p className="mt-1 text-[11px] text-[#5E625A]">
                        Phương thức thanh toán đã được khách xác nhận khi đặt đơn Online, không thể thay đổi.
                      </p>
                    )}
                  </div>
                );
              })()}

              {confirmPayMethod === 'CASH' && (
                <div>
                  <label htmlFor="confirm-cash" className="block text-xs font-bold text-[#111310] mb-1">
                    Tiền mặt thực thu
                  </label>
                  <input
                    id="confirm-cash"
                    type="number"
                    min={0}
                    value={confirmCash}
                    onChange={(e) => setConfirmCash(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-[#DADCD3] text-sm"
                  />
                </div>
              )}

              <div>
                <label htmlFor="confirm-note" className="block text-xs font-bold text-[#111310] mb-1">
                  Ghi chú xác nhận (tuỳ chọn)
                </label>
                <input
                  id="confirm-note"
                  type="text"
                  value={confirmNote}
                  onChange={(e) => setConfirmNote(e.target.value)}
                  placeholder="VD: Đã kiểm tra chuyển khoản, chuẩn bị giao hàng..."
                  className="w-full h-11 px-3 rounded-xl border border-[#DADCD3] text-xs"
                />
              </div>
            </div>

            <div className="mt-6 flex gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmTarget(null)}
                className="flex-1 h-11 rounded-xl border border-[#DADCD3] text-sm font-semibold text-[#111310]"
              >
                Đóng
              </button>
              <button
                type="button"
                data-testid="submit-confirm-order"
                onClick={doConfirmOrder}
                disabled={busy || !currentStaffProfile}
                className="flex-1 h-11 rounded-xl bg-[#D7FF3F] hover:bg-[#C4E82E] text-sm font-extrabold text-[#111310] disabled:opacity-40"
              >
                {busy ? 'Đang xác nhận...' : '✓ Xác nhận đơn hàng'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================= MODAL HOÁ ĐƠN ======================= */}
      {receipt && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/40"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rct-title"
        >
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl bg-white">
            <div id="receipt" className="p-6">
              <div className="text-center border-b border-dashed border-[#DADCD3] pb-3">
                <h2 id="rct-title" className="text-base font-black uppercase tracking-wide text-[#111310]">
                  {receipt.studioName}
                </h2>
                {receipt.studioAddress && <p className="text-xs text-[#5E625A] mt-0.5">{receipt.studioAddress}</p>}
                {receipt.studioPhone && <p className="text-xs text-[#5E625A]">ĐT: {receipt.studioPhone}</p>}
                <p className="mt-2 text-xs font-bold text-[#111310]">HOÁ ĐƠN BÁN HÀNG</p>
                <p className="text-xs text-[#5E625A]">Số: {receipt.orderReference}</p>
              </div>
              <div className="py-2 text-xs text-[#5E625A] space-y-0.5">
                <p>Khách: {receipt.customerName || '—'}</p>
                {receipt.customerPhone && <p>ĐT: {receipt.customerPhone}</p>}
                {receipt.shippingAddress && <p>Địa chỉ: {receipt.shippingAddress}</p>}
                <p>
                  NV xác nhận:{' '}
                  <strong className="text-[#111310]">
                    {receipt.cashierCode ? `[${receipt.cashierCode}] ` : ''}
                    {receipt.cashierName || 'Chờ xác nhận'}
                  </strong>
                </p>
                <p>{new Date(receipt.issuedAt).toLocaleString('vi-VN')}</p>
              </div>
              <table className="w-full text-xs border-t border-dashed border-[#DADCD3]">
                <thead>
                  <tr className="text-[#5E625A]">
                    <th scope="col" className="text-left py-1.5 font-semibold">Mặt hàng</th>
                    <th scope="col" className="text-center py-1.5 font-semibold w-10">SL</th>
                    <th scope="col" className="text-right py-1.5 font-semibold">T.Tiền</th>
                  </tr>
                </thead>
                <tbody>
                  {receipt.items.map((i) => (
                    <tr key={i.id} className="border-t border-[#EDEEE8]">
                      <td className="py-1.5 text-[#111310]">{i.itemName}</td>
                      <td className="py-1.5 text-center text-[#111310]">{i.quantity}</td>
                      <td className="py-1.5 text-right text-[#111310]">{formatCurrency(Number(i.totalPrice))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-3 pt-2 border-t border-dashed border-[#DADCD3] space-y-1 text-xs">
                <Row label="Tạm tính" value={formatCurrency(Number(receipt.subtotal))} />
                {Number(receipt.discount) > 0 && (
                  <Row label="Giảm giá" value={`−${formatCurrency(Number(receipt.discount))}`} />
                )}
                <Row label="VAT (đã gồm)" value={formatCurrency(Number(receipt.vat))} />
                <div className="flex justify-between text-sm font-black pt-1 border-t border-[#DADCD3]">
                  <span className="text-[#111310]">TỔNG CỘNG</span>
                  <span className="text-[#111310]">{formatCurrency(Number(receipt.total))}</span>
                </div>
              </div>
              <p className="mt-4 text-center text-[10px] text-[#5E625A]">Cảm ơn quý khách và hẹn gặp lại!</p>
            </div>
            <div className="flex gap-2 p-4 border-t border-[#DADCD3] bg-[#F9FAF6]">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 h-11 rounded-lg border border-[#DADCD3] bg-white text-sm font-semibold text-[#111310] hover:bg-[#F5F5F0]"
              >
                In hoá đơn
              </button>
              <button
                type="button"
                onClick={() => setReceipt(null)}
                className="flex-1 h-11 rounded-lg bg-[#111310] text-sm font-bold text-white hover:brightness-110"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <span className="text-[#5E625A]">{label}</span>
      <span className="font-semibold text-[#111310]">{value}</span>
    </div>
  );
}
