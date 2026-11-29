'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import RoleGuard from '@/components/RoleGuard';
import { useAuth } from '@/context/AuthContext';
import { formatCurrency } from '@/lib/contracts';
import {
  DailySalesSummaryDto,
  EmployeeLookupDto,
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
  lookupStudioEmployeeByName,
  returnRetailOrder,
} from '@/lib/retailApi';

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

function localMatchEmployee(
  employees: StudioEmployeeDto[],
  rawName: string,
): { resolved: StudioEmployeeDto | null; candidates: StudioEmployeeDto[] } {
  const norm = normalizeVn(rawName);
  if (!norm) return { resolved: null, candidates: [] };

  const exact = employees.filter((e) => normalizeVn(e.fullName) === norm);
  if (exact.length === 1) {
    return { resolved: exact[0], candidates: exact };
  }
  if (exact.length > 1) {
    return { resolved: null, candidates: exact };
  }

  const partial = employees.filter((e) => normalizeVn(e.fullName).includes(norm));
  const suffixWord = partial.filter((e) => {
    const en = normalizeVn(e.fullName);
    return en.endsWith(` ${norm}`) || en === norm;
  });
  if (suffixWord.length === 1 && norm.length >= 3) {
    return { resolved: suffixWord[0], candidates: suffixWord };
  }
  return { resolved: null, candidates: partial.slice(0, 6) };
}

type StatusFilter = '' | 'PENDING' | 'PAID' | 'CANCELLED' | 'REFUNDED';

const STATUS_LABEL: Record<string, string> = {
  PAID: 'Đã xác nhận & Thanh toán',
  PENDING: 'Chờ nhân viên xác nhận',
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [summary, setSummary] = useState<DailySalesSummaryDto | null>(null);
  const [employees, setEmployees] = useState<StudioEmployeeDto[]>([]);

  const [detail, setDetail] = useState<RetailOrderDto | null>(null);
  const [receipt, setReceipt] = useState<ReceiptDto | null>(null);
  const [busy, setBusy] = useState(false);

  // Trả hàng
  const [showReturn, setShowReturn] = useState(false);
  const [returnQty, setReturnQty] = useState<Record<number, string>>({});
  const [returnReason, setReturnReason] = useState('');

  // Xác nhận đơn hàng của khách: nhân viên bắt buộc nhập tên để tra cứu & tự điền Mã NV
  const [confirmTarget, setConfirmTarget] = useState<RetailOrderDto | null>(null);
  const [employeeNameInput, setEmployeeNameInput] = useState('');
  const [pickedEmployee, setPickedEmployee] = useState<StudioEmployeeDto | null>(null);
  const [remoteLookup, setRemoteLookup] = useState<EmployeeLookupDto | null>(null);
  const [confirmModalError, setConfirmModalError] = useState<string | null>(null);
  const [confirmPayMethod, setConfirmPayMethod] = useState('BANK_TRANSFER');
  const [confirmCash, setConfirmCash] = useState('');
  const [confirmNote, setConfirmNote] = useState('');

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 5000);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [list, sum, emps] = await Promise.all([
        listRetailOrders({ status: status || undefined, size: 50 }),
        dailySalesSummary().catch(() => null),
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
  }, [status]);

  useEffect(() => {
    load();
  }, [load]);

  // Tra cứu trực tiếp từ Database mỗi khi nhân viên nhập họ tên vào ô xác nhận đơn
  useEffect(() => {
    if (!confirmTarget) return;
    const trimmed = employeeNameInput.trim();
    if (!trimmed) {
      setRemoteLookup(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      lookupStudioEmployeeByName(trimmed)
        .then((res) => {
          if (!cancelled) setRemoteLookup(res);
        })
        .catch(() => {
          if (!cancelled) setRemoteLookup(null);
        });
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [confirmTarget, employeeNameInput]);

  const localLookup = useMemo(
    () => localMatchEmployee(employees, employeeNameInput),
    [employees, employeeNameInput],
  );

  const resolvedConfirmEmployee: StudioEmployeeDto | null = useMemo(() => {
    if (
      pickedEmployee &&
      normalizeVn(pickedEmployee.fullName) === normalizeVn(employeeNameInput)
    ) {
      return pickedEmployee;
    }
    if (localLookup.resolved) return localLookup.resolved;
    if (remoteLookup?.matched && remoteLookup.resolvedEmployee) {
      return remoteLookup.resolvedEmployee;
    }
    return null;
  }, [pickedEmployee, employeeNameInput, localLookup, remoteLookup]);

  const confirmCandidates: StudioEmployeeDto[] = useMemo(() => {
    if (resolvedConfirmEmployee) return [];
    if (localLookup.candidates.length > 0) return localLookup.candidates;
    return remoteLookup?.candidates ?? [];
  }, [resolvedConfirmEmployee, localLookup, remoteLookup]);

  const openConfirmModal = (order: RetailOrderDto) => {
    setConfirmTarget(order);
    // Bắt buộc để trống họ tên & mã NV vì tất cả nhân viên dùng chung 1 tài khoản đăng nhập
    setEmployeeNameInput('');
    setPickedEmployee(null);
    setRemoteLookup(null);
    setConfirmModalError(null);
    setConfirmPayMethod(order.paymentMethod || 'BANK_TRANSFER');
    setConfirmCash(String(order.totalAmount || ''));
    setConfirmNote('');
    setError(null);
  };

  const doConfirmOrder = async () => {
    if (!confirmTarget) return;
    const cleanName = employeeNameInput.trim();
    if (!cleanName) {
      setConfirmModalError(
        'Bắt buộc nhập họ và tên của bạn để hệ thống tra cứu và tự điền Mã nhân viên.',
      );
      return;
    }
    if (!resolvedConfirmEmployee) {
      setConfirmModalError(
        confirmCandidates.length > 0
          ? 'Tên bạn nhập khớp nhiều hoặc chưa đầy đủ họ tên — vui lòng nhập đầy đủ họ tên hoặc bấm chọn đúng hồ sơ gợi ý bên dưới.'
          : `Không tìm thấy nhân viên "${cleanName}" trong database hệ thống. Vui lòng nhập đúng họ tên đã cấp Mã NV.`,
      );
      return;
    }
    setBusy(true);
    setConfirmModalError(null);
    setError(null);
    try {
      const confirmed = await confirmRetailOrder(confirmTarget.id, {
        employeeName: cleanName,
        employeeId: resolvedConfirmEmployee.id,
        paymentMethod: confirmPayMethod,
        cashReceived: confirmPayMethod === 'CASH' ? Number(confirmCash) || undefined : undefined,
        note: confirmNote.trim() || undefined,
      });
      flash(
        `✓ Đã xác nhận đơn ${confirmed.orderReference} — Nhân viên xác nhận: [${confirmed.confirmedByCode}] ${confirmed.confirmedByName}`,
      );
      setConfirmTarget(null);
      if (detail?.id === confirmed.id) {
        setDetail(confirmed);
      }
      await load();
    } catch (err: any) {
      setConfirmModalError(err?.response?.data?.message || 'Xác nhận đơn hàng thất bại');
    } finally {
      setBusy(false);
    }
  };

  const openDetail = async (id: number) => {
    try {
      const full = await getRetailOrder(id);
      setDetail(full);
    } catch {
      setError('Không tải được chi tiết đơn');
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
      setDetail(null);
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Không huỷ được đơn');
    } finally {
      setBusy(false);
    }
  };

  const doReturn = async () => {
    if (!detail) return;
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
      const ret = await returnRetailOrder(detail.id, { items, reason: returnReason.trim() });
      flash(`Đã tạo đơn trả ${ret.orderReference} — ${formatCurrency(Number(ret.totalAmount))}`);
      setShowReturn(false);
      setReturnQty({});
      setReturnReason('');
      setDetail(null);
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Trả hàng thất bại');
    } finally {
      setBusy(false);
    }
  };

  const returnTotal = useMemo(() => {
    if (!detail) return 0;
    return detail.items.reduce((sum, i) => {
      const qty = Number(returnQty[i.id]) || 0;
      return sum + (Number(i.unitPrice) || 0) * qty;
    }, 0);
  }, [detail, returnQty]);

  const pendingCount = useMemo(() => orders.filter((o) => o.status === 'PENDING').length, [orders]);
  const productItems = detail?.items.filter((i) => i.itemType === 'PRODUCT') ?? [];

  return (
    <div className="min-h-screen bg-[#F5F5F0]">
      <header className="bg-white border-b border-[#DADCD3] px-4 sm:px-6 lg:px-8 py-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#526B00] mb-1">
              QUẢN LÝ ĐƠN HÀNG &amp; XÁC NHẬN ĐƠN ONLINE
            </p>
            <h1 className="text-xl sm:text-2xl font-black text-[#111310] tracking-tight">
              Đơn đặt hàng &amp; Xác nhận nhân viên
            </h1>
            <p className="text-xs text-[#5E625A] mt-1">
              Tiếp nhận đơn khách hàng đặt trên Trang Khách Hàng, ghi nhận Mã NV &amp; Tên NV xác nhận đơn
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {user?.role === 'RECEPTIONIST' && (
              <Link
                href="/dashboard/pos"
                className="h-11 px-4 inline-flex items-center rounded-lg bg-[#111310] text-sm font-bold text-white hover:brightness-110"
              >
                Mở POS tại quầy
              </Link>
            )}
            {user?.role === 'MANAGER' && (
              <Link
                href="/dashboard/retail"
                className="h-11 px-4 inline-flex items-center rounded-lg border border-[#DADCD3] bg-white text-sm font-semibold text-[#111310] hover:bg-[#F5F5F0]"
              >
                Hàng hoá &amp; kho
              </Link>
            )}
          </div>
        </div>
      </header>

      <div className="px-4 sm:px-6 lg:px-8 py-5 space-y-4">
        {/* KPI hôm nay */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <KpiCard
            label="Đơn chờ nhân viên xác nhận"
            value={`${pendingCount} đơn`}
            tone={pendingCount > 0 ? 'accent' : undefined}
          />
          <KpiCard
            label="Doanh thu hôm nay"
            value={summary ? formatCurrency(Number(summary.grossRevenue)) : '—'}
            tone="dark"
          />
          <KpiCard
            label="Lãi gộp hôm nay"
            value={summary ? formatCurrency(Number(summary.grossProfit)) : '—'}
          />
          <KpiCard
            label="Tổng đơn hiển thị"
            value={`${total} đơn`}
          />
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-[#E7B4B4] bg-[#FDECEC] px-3 py-2 text-xs font-medium text-[#8C1D1D]"
          >
            {error}
            <button
              type="button"
              onClick={() => {
                setError(null);
                load();
              }}
              className="ml-3 underline font-semibold"
            >
              Thử lại
            </button>
          </div>
        )}
        {notice && (
          <div
            role="status"
            className="rounded-lg border border-[#C6D89A] bg-[#F3F9E1] px-3 py-2.5 text-xs font-semibold text-[#3F4A12]"
          >
            {notice}
          </div>
        )}

        {/* Lọc trạng thái */}
        <div className="flex gap-2 overflow-x-auto pb-1">
          {(
            [
              ['', 'Tất cả đơn'],
              ['PENDING', `⏳ Chờ xác nhận${pendingCount > 0 ? ` (${pendingCount})` : ''}`],
              ['PAID', '✓ Đã xác nhận'],
              ['CANCELLED', 'Đã huỷ'],
              ['REFUNDED', 'Đã trả hàng'],
            ] as [StatusFilter, string][]
          ).map(([value, label]) => (
            <button
              key={value || 'all'}
              type="button"
              onClick={() => setStatus(value)}
              aria-pressed={status === value}
              className={`shrink-0 h-11 px-4 rounded-full border text-xs font-semibold transition-colors ${
                status === value
                  ? 'bg-[#111310] border-[#111310] text-white'
                  : 'bg-white border-[#DADCD3] text-[#111310] hover:bg-[#F5F5F0]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Bảng đơn */}
        {loading ? (
          <div className="h-48 rounded-xl bg-white border border-[#DADCD3] animate-pulse" />
        ) : orders.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#DADCD3] bg-white px-6 py-14 text-center">
            <p className="text-sm font-semibold text-[#111310]">Không có đơn đặt hàng nào ở bộ lọc này</p>
            <p className="mt-1 text-xs text-[#5E625A]">
              Đơn khách hàng đặt trên Trang Khách Hàng sẽ tự động xuất hiện tại đây để nhân viên xác nhận.
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-[#DADCD3] bg-white overflow-x-auto">
            <table className="w-full min-w-[960px] text-sm">
              <thead>
                <tr className="border-b border-[#DADCD3] bg-[#F9FAF6] text-left">
                  <th scope="col" className="px-4 py-3 text-[11px] font-bold uppercase tracking-wide text-[#5E625A]">
                    Mã đơn
                  </th>
                  <th scope="col" className="px-4 py-3 text-[11px] font-bold uppercase tracking-wide text-[#5E625A]">
                    Khách hàng
                  </th>
                  <th scope="col" className="px-4 py-3 text-[11px] font-bold uppercase tracking-wide text-[#5E625A]">
                    Hàng hoá
                  </th>
                  <th scope="col" className="px-4 py-3 text-right text-[11px] font-bold uppercase tracking-wide text-[#5E625A]">
                    Tổng tiền
                  </th>
                  <th scope="col" className="px-4 py-3 text-center text-[11px] font-bold uppercase tracking-wide text-[#5E625A]">
                    Trạng thái
                  </th>
                  <th scope="col" className="px-4 py-3 text-[11px] font-bold uppercase tracking-wide text-[#5E625A]">
                    Nhân viên xác nhận (Mã &amp; Tên)
                  </th>
                  <th scope="col" className="px-4 py-3 text-right text-[11px] font-bold uppercase tracking-wide text-[#5E625A]">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr
                    key={o.id}
                    data-testid={`staff-order-row-${o.orderReference}`}
                    className="border-b border-[#EDEEE8] last:border-0 hover:bg-[#F9FAF6]"
                  >
                    <td className="px-4 py-3">
                      <p className="font-mono text-xs font-bold text-[#111310]">{o.orderReference}</p>
                      <p className="text-[11px] text-[#5E625A]">
                        {new Date(o.createdAt).toLocaleString('vi-VN')}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#111310] truncate">{o.customerName || '—'}</p>
                      {o.customerPhone && <p className="text-[11px] text-[#5E625A]">{o.customerPhone}</p>}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#5E625A] max-w-[200px]">
                      <span className="line-clamp-2">
                        {o.items?.map((i) => `${i.itemName} ×${i.quantity}`).join(', ') || '—'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-[#111310]">
                      {formatCurrency(Number(o.totalAmount))}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`inline-block px-2.5 py-1 rounded-full text-[11px] font-bold ${
                          STATUS_PILL[o.status] || 'bg-[#F0F0EC] text-[#4A4E46]'
                        }`}
                      >
                        {STATUS_LABEL[o.status] || o.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {o.confirmedByName ? (
                        <div>
                          <span className="inline-block bg-[#171A16] text-[#D7FF3F] font-mono text-[10px] font-extrabold px-2 py-0.5 rounded mr-1.5">
                            {o.confirmedByCode || 'NV'}
                          </span>
                          <span className="font-bold text-[#111310]">{o.confirmedByName}</span>
                          {o.confirmedAt && (
                            <p className="text-[10px] text-[#5E625A] mt-0.5">
                              {new Date(o.confirmedAt).toLocaleString('vi-VN')}
                            </p>
                          )}
                        </div>
                      ) : o.status === 'PENDING' ? (
                        <span className="text-[11px] font-semibold text-[#8A5B00]">
                          ⏳ Đang chờ nhân viên xác nhận
                        </span>
                      ) : (
                        <span className="text-[#5E625A]">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        {o.status === 'PENDING' && (
                          <button
                            type="button"
                            data-testid={`confirm-order-btn-${o.orderReference}`}
                            onClick={() => openConfirmModal(o)}
                            className="h-9 px-3 rounded-lg bg-[#D7FF3F] hover:bg-[#C4E82E] text-xs font-extrabold text-[#111310] shadow-xs"
                          >
                            ✓ Xác nhận đơn
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openDetail(o.id)}
                          className="h-9 px-3 rounded-lg border border-[#DADCD3] text-xs font-semibold text-[#111310] hover:bg-[#F5F5F0]"
                        >
                          Chi tiết
                        </button>
                        <button
                          type="button"
                          onClick={() => openReceipt(o.id)}
                          className="h-9 px-3 rounded-lg border border-[#DADCD3] text-xs font-semibold text-[#111310] hover:bg-[#F5F5F0]"
                        >
                          Hoá đơn
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ======================= MODAL NHÂN VIÊN XÁC NHẬN ĐƠN HÀNG ======================= */}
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
                  data-testid="confirm-employee-lookup-error"
                  className="rounded-xl border border-[#E7B4B4] bg-[#FDECEC] px-3 py-2 text-xs font-semibold text-[#8C1D1D]"
                >
                  {confirmModalError}
                </div>
              )}

              <div>
                <label htmlFor="confirm-employee-name" className="block text-xs font-bold text-[#111310] mb-1">
                  Họ và tên nhân viên xác nhận đơn *
                </label>
                <input
                  id="confirm-employee-name"
                  data-testid="confirm-employee-name-input"
                  type="text"
                  autoComplete="off"
                  value={employeeNameInput}
                  onChange={(e) => {
                    setEmployeeNameInput(e.target.value);
                    setPickedEmployee(null);
                    setConfirmModalError(null);
                  }}
                  placeholder="Nhập họ tên nhân viên của bạn (VD: Nguyễn Thị Minh Anh)..."
                  className="w-full h-11 px-3 rounded-xl border border-[#DADCD3] bg-white text-sm font-semibold text-[#111310] focus:outline-none focus:border-[#111310]"
                />
                <p className="mt-1 text-[11px] text-[#5E625A]">
                  Quầy dùng chung tài khoản nhân viên — vui lòng nhập đúng họ tên để hệ thống tra Database &amp; tự điền Mã NV.
                </p>
              </div>

              <div>
                <label htmlFor="confirm-employee-code" className="block text-xs font-bold text-[#111310] mb-1">
                  Mã nhân viên (hệ thống tự tra cứu &amp; điền tự động)
                </label>
                <input
                  id="confirm-employee-code"
                  data-testid="confirm-employee-code-display"
                  type="text"
                  readOnly
                  value={resolvedConfirmEmployee ? resolvedConfirmEmployee.employeeCode : ''}
                  placeholder="Tự động điền khi khớp họ tên nhân viên trong Database..."
                  className={`w-full h-11 px-3 rounded-xl border font-mono text-sm font-extrabold ${
                    resolvedConfirmEmployee
                      ? 'border-[#526B00] bg-[#F3F9E1] text-[#171A16]'
                      : 'border-[#DADCD3] bg-[#F5F5F0] text-[#5E625A]'
                  }`}
                />

                {resolvedConfirmEmployee && (
                  <p
                    data-testid="confirm-employee-matched-badge"
                    className="mt-1.5 rounded-lg bg-[#F3F9E1] border border-[#C6D89A] px-2.5 py-1.5 text-xs font-bold text-[#3F4A12]"
                  >
                    ✓ Đã khớp nhân viên: [{resolvedConfirmEmployee.employeeCode}] {resolvedConfirmEmployee.fullName} —{' '}
                    {resolvedConfirmEmployee.position}
                  </p>
                )}

                {!resolvedConfirmEmployee && employeeNameInput.trim().length >= 2 && confirmCandidates.length > 0 && (
                  <div className="mt-2 rounded-xl border border-[#E6C77B] bg-[#FDF6E7] p-2.5">
                    <p className="text-[11px] font-bold text-[#8A5B00] mb-1.5">
                      Gợi ý nhân sự khớp tên — bấm chọn đúng họ tên của bạn:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {confirmCandidates.map((cand) => (
                        <button
                          key={cand.id}
                          type="button"
                          data-testid={`employee-suggestion-${cand.employeeCode}`}
                          onClick={() => {
                            setEmployeeNameInput(cand.fullName);
                            setPickedEmployee(cand);
                            setConfirmModalError(null);
                          }}
                          className="rounded-lg border border-[#DADCD3] bg-white px-2.5 py-1 text-xs font-bold text-[#111310] hover:bg-[#D7FF3F]"
                        >
                          <span className="font-mono text-[#526B00] mr-1">{cand.employeeCode}</span>
                          {cand.fullName}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {!resolvedConfirmEmployee &&
                  employeeNameInput.trim().length >= 2 &&
                  confirmCandidates.length === 0 && (
                    <p
                      data-testid="confirm-employee-not-found-hint"
                      className="mt-1.5 text-xs font-semibold text-[#8C1D1D]"
                    >
                      ✕ Không tìm thấy nhân viên &ldquo;{employeeNameInput.trim()}&rdquo; trong Database hệ thống.
                    </p>
                  )}
              </div>

              <div>
                <label htmlFor="confirm-pay-method" className="block text-xs font-bold text-[#111310] mb-1">
                  Phương thức thanh toán xác nhận
                </label>
                <select
                  id="confirm-pay-method"
                  value={confirmPayMethod}
                  onChange={(e) => setConfirmPayMethod(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-[#DADCD3] bg-white text-sm"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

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
                disabled={busy}
                className="flex-1 h-11 rounded-xl bg-[#D7FF3F] hover:bg-[#C4E82E] text-sm font-extrabold text-[#111310] disabled:opacity-40"
              >
                {busy ? 'Đang xác nhận...' : '✓ Xác nhận đơn hàng'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================= MODAL CHI TIẾT ĐƠN ======================= */}
      {detail && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center p-4 bg-black/40 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="order-detail-title"
        >
          <div className="w-full max-w-xl my-8 rounded-2xl bg-white p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="order-detail-title" className="text-base font-black text-[#111310]">
                  {detail.orderReference}
                </h2>
                <p className="mt-0.5 text-xs text-[#5E625A]">
                  {new Date(detail.createdAt).toLocaleString('vi-VN')} · {detail.customerName || 'Khách lẻ'}
                  {detail.customerPhone && ` · ${detail.customerPhone}`}
                </p>
              </div>
              <span
                className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                  STATUS_PILL[detail.status] || 'bg-[#F0F0EC]'
                }`}
              >
                {STATUS_LABEL[detail.status] || detail.status}
              </span>
            </div>

            {/* Khung thông tin Nhân viên xác nhận */}
            <div className="mt-3 rounded-xl bg-[#F5F5F0] border border-[#DADCD3] p-3 text-xs flex items-center justify-between">
              <span className="text-[#5E625A] font-semibold">Nhân viên xác nhận đơn:</span>
              {detail.confirmedByName ? (
                <span className="font-bold text-[#111310]">
                  <span className="bg-[#171A16] text-[#D7FF3F] font-mono px-1.5 py-0.5 rounded mr-1.5">
                    {detail.confirmedByCode}
                  </span>
                  {detail.confirmedByName}
                </span>
              ) : (
                <span className="font-bold text-[#8A5B00]">⏳ Chờ nhân viên xác nhận</span>
              )}
            </div>

            <table className="mt-4 w-full text-xs">
              <thead>
                <tr className="border-b border-[#DADCD3] text-[#5E625A]">
                  <th scope="col" className="text-left py-1.5 font-semibold">Mặt hàng</th>
                  <th scope="col" className="text-center py-1.5 font-semibold w-12">SL</th>
                  <th scope="col" className="text-right py-1.5 font-semibold">Đơn giá</th>
                  <th scope="col" className="text-right py-1.5 font-semibold">T.Tiền</th>
                </tr>
              </thead>
              <tbody>
                {detail.items.map((i) => (
                  <tr key={i.id} className="border-b border-[#EDEEE8]">
                    <td className="py-2 text-[#111310]">
                      {i.itemName}
                      <span className="ml-1 text-[10px] uppercase text-[#5E625A]">{i.itemType}</span>
                    </td>
                    <td className="py-2 text-center text-[#111310]">{i.quantity}</td>
                    <td className="py-2 text-right text-[#5E625A]">{formatCurrency(Number(i.unitPrice))}</td>
                    <td className="py-2 text-right font-semibold text-[#111310]">{formatCurrency(Number(i.totalPrice))}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="mt-3 space-y-1 text-xs">
              <Row label="Giá trước giảm (Tạm tính)" value={formatCurrency(Number(detail.subtotalAmount))} />
              {Number(detail.discountAmount) > 0 && (
                <Row label="Giảm giá" value={`−${formatCurrency(Number(detail.discountAmount))}`} />
              )}
              <Row label="VAT (đã gồm)" value={formatCurrency(Number(detail.taxAmount))} />
              <div className="flex justify-between text-sm font-black pt-1 border-t border-[#DADCD3]">
                <span className="text-[#111310]">Giá sau giảm (Tổng cộng)</span>
                <span className="text-[#111310]">{formatCurrency(Number(detail.totalAmount))}</span>
              </div>
              {detail.paymentMethod && (
                <Row
                  label="Phương thức thanh toán"
                  value={PAYMENT_METHODS.find((m) => m.value === detail.paymentMethod)?.label || detail.paymentMethod}
                />
              )}
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setDetail(null);
                  openReceipt(detail.id);
                }}
                className="h-11 px-4 rounded-lg border border-[#DADCD3] text-sm font-semibold text-[#111310] hover:bg-[#F5F5F0]"
              >
                In hoá đơn
              </button>

              {detail.status === 'PENDING' && (
                <button
                  type="button"
                  onClick={() => openConfirmModal(detail)}
                  className="h-11 px-4 rounded-lg bg-[#D7FF3F] text-sm font-extrabold text-[#111310]"
                >
                  ✓ Nhân viên xác nhận đơn
                </button>
              )}

              {detail.status === 'PENDING' && (
                <button
                  type="button"
                  onClick={() => doCancel(detail.id)}
                  disabled={busy}
                  className="h-11 px-4 rounded-lg border border-[#E7B4B4] text-sm font-semibold text-[#8C1D1D] hover:bg-[#FDECEC] disabled:opacity-40"
                >
                  Huỷ đơn
                </button>
              )}

              {detail.status === 'PAID' && productItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setReturnQty({});
                    setReturnReason('');
                    setShowReturn(true);
                  }}
                  className="h-11 px-4 rounded-lg border border-[#DADCD3] text-sm font-semibold text-[#111310] hover:bg-[#F5F5F0]"
                >
                  Trả hàng
                </button>
              )}

              <button
                type="button"
                onClick={() => setDetail(null)}
                className="ml-auto h-11 px-4 rounded-lg text-sm font-semibold text-[#5E625A] hover:bg-[#F5F5F0]"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================= MODAL TRẢ HÀNG ======================= */}
      {showReturn && detail && (
        <div
          className="fixed inset-0 z-[60] flex items-start justify-center p-4 bg-black/40 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="return-title"
        >
          <div className="w-full max-w-lg my-8 rounded-2xl bg-white p-5">
            <h2 id="return-title" className="text-base font-black text-[#111310]">
              Trả hàng — {detail.orderReference}
            </h2>
            <p className="mt-1 text-xs text-[#5E625A]">
              Chỉ trả được hàng hoá (không trả gói tập/suất lớp). Hàng trả sẽ được nhập lại kho.
            </p>

            <div className="mt-4 space-y-2">
              {productItems.map((i) => (
                <div key={i.id} className="flex items-center gap-3 rounded-lg border border-[#DADCD3] p-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#111310] truncate">{i.itemName}</p>
                    <p className="text-[11px] text-[#5E625A]">
                      Đã mua {i.quantity} · {formatCurrency(Number(i.unitPrice))}
                    </p>
                  </div>
                  <label htmlFor={`rq-${i.id}`} className="sr-only">
                    Số lượng trả {i.itemName}
                  </label>
                  <input
                    id={`rq-${i.id}`}
                    type="number"
                    min={0}
                    max={i.quantity}
                    value={returnQty[i.id] ?? ''}
                    onChange={(e) =>
                      setReturnQty((s) => ({
                        ...s,
                        [i.id]: String(Math.min(Math.max(Number(e.target.value) || 0, 0), i.quantity)),
                      }))
                    }
                    placeholder="0"
                    className="w-20 h-11 px-2 rounded-lg border border-[#DADCD3] text-sm text-center"
                  />
                </div>
              ))}
            </div>

            <div className="mt-3">
              <label htmlFor="return-reason" className="text-xs font-semibold text-[#111310]">
                Lý do trả hàng
              </label>
              <input
                id="return-reason"
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
                placeholder="vd. Khách đổi ý / sản phẩm lỗi"
                className="mt-1 w-full h-11 px-3 rounded-lg border border-[#DADCD3] text-sm"
              />
            </div>

            <p className="mt-3 text-sm font-bold text-[#111310]">
              Tiền hoàn dự kiến: {formatCurrency(returnTotal)}
            </p>

            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setShowReturn(false)}
                className="flex-1 h-11 rounded-lg border border-[#DADCD3] text-sm font-semibold text-[#111310]"
              >
                Huỷ
              </button>
              <button
                type="button"
                onClick={doReturn}
                disabled={busy}
                className="flex-1 h-11 rounded-lg bg-[#111310] text-sm font-bold text-white disabled:opacity-40"
              >
                {busy ? 'Đang xử lý…' : 'Xác nhận trả'}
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

function KpiCard({ label, value, tone }: { label: string; value: string; tone?: 'dark' | 'accent' }) {
  const base = 'rounded-xl border p-4';
  const style =
    tone === 'dark'
      ? 'bg-[#111310] border-[#111310] text-white'
      : tone === 'accent'
      ? 'bg-[#D7FF3F] border-[#C6EC33] text-[#111310]'
      : 'bg-white border-[#DADCD3] text-[#111310]';
  return (
    <div className={`${base} ${style}`}>
      <p
        className={`text-[11px] font-semibold uppercase tracking-[0.08em] ${
          tone === 'dark' ? 'text-[#A8ADA2]' : 'text-[#5E625A]'
        }`}
      >
        {label}
      </p>
      <p className="mt-1.5 text-lg font-black truncate">{value}</p>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <span className="text-[#5E625A]">{label}</span>
      <span className="text-[#111310]">{value}</span>
    </div>
  );
}
