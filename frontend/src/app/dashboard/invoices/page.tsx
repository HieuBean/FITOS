'use client';

import { useCallback, useEffect, useState } from 'react';
import api from '@/lib/api';
import RoleGuard from '@/components/RoleGuard';
import { formatCurrency } from '@/lib/contracts';

interface Invoice {
  id: number;
  reference: string;
  orderType: string;
  customerId?: number;
  customerName: string;
  customerPhone?: string | null;
  customerIsVip?: boolean;
  customerVipLabel?: string | null;
  employeeCode?: string | null;
  employeeName: string;
  subtotalAmount: number;
  discountAmount: number;
  discountCode?: string | null;
  discountReason?: string | null;
  totalAmount: number;
  returnedAmount: number;
  netAmount: number;
  notes?: string | null;
  paidAt: string;
}

interface InvoiceItem {
  id: number;
  itemType: string;
  productId?: number | null;
  name: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

interface InvoiceDetail {
  invoice: Invoice;
  items: InvoiceItem[];
  returns: Invoice[];
}

interface InvoicePage {
  content: Invoice[];
  totalElements: number;
}

export default function InvoicesPage() {
  return (
    <RoleGuard allowedRoles={['MANAGER', 'RECEPTIONIST']}>
      <InvoiceExplorer />
    </RoleGuard>
  );
}

function InvoiceExplorer() {
  const [rows, setRows] = useState<Invoice[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<InvoiceDetail | null>(null);

  const [keyword, setKeyword] = useState('');
  const [orderType, setOrderType] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [appliedFilters, setAppliedFilters] = useState({
    keyword: '',
    orderType: '',
    from: '',
    to: '',
  });

  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Chỉnh sửa ghi chú hóa đơn
  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await api.post<InvoicePage>('/invoices/search', {
        page,
        size: 20,
        keyword: appliedFilters.keyword || undefined,
        orderType: appliedFilters.orderType || undefined,
        from: appliedFilters.from || undefined,
        to: appliedFilters.to || undefined,
      });
      setRows(response.data.content ?? []);
      setTotal(response.data.totalElements ?? 0);
      setSelectedId((current) =>
        response.data.content.some((item) => item.id === current)
          ? current
          : response.data.content[0]?.id ?? null,
      );
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Không tải được danh sách hóa đơn');
      setRows([]);
      setTotal(0);
      setSelectedId(null);
    } finally {
      setLoading(false);
    }
  }, [page, appliedFilters]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    setEditingNote(false);
    api
      .get<InvoiceDetail>(`/invoices/${selectedId}`)
      .then((response) => {
        if (!cancelled) {
          setDetail(response.data);
          setNoteDraft(response.data.invoice.notes ?? '');
        }
      })
      .catch(() => {
        if (!cancelled) setError('Không tải được chi tiết hóa đơn');
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const searchInvoices = () => {
    setPage(0);
    setAppliedFilters({
      keyword: keyword.trim(),
      orderType,
      from: fromDate,
      to: toDate,
    });
  };

  const resetSearch = () => {
    setKeyword('');
    setOrderType('');
    setFromDate('');
    setToDate('');
    setPage(0);
    setAppliedFilters({ keyword: '', orderType: '', from: '', to: '' });
  };

  const saveInvoiceNote = async () => {
    if (!detail) return;
    setSavingNote(true);
    try {
      const res = await api.patch<InvoiceDetail>(`/invoices/${detail.invoice.id}/note`, {
        notes: noteDraft.trim() || null,
      });
      setDetail(res.data);
      setEditingNote(false);
      setNotice('Đã cập nhật ghi chú hóa đơn.');
      setTimeout(() => setNotice(''), 3000);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Không lưu được ghi chú hóa đơn');
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F5F0] overflow-x-hidden">
      <header className="border-b border-[#DADCD3] bg-white px-4 py-5 sm:px-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#526B00]">HÓA ĐƠN &amp; CHỨNG TỪ THU</p>
        <h1 className="mt-1 text-2xl font-black text-[#111310]">Danh sách &amp; chi tiết hóa đơn</h1>
        <p className="mt-1 text-sm text-[#5E625A]">
          Tra cứu hóa đơn bán gói và bán lẻ POS, đối chiếu rõ giá trước giảm, mã khuyến mãi, giá sau giảm và trạng thái Khách hàng VIP.
        </p>

        <div className="mt-4 flex flex-wrap items-end gap-2.5">
          <div className="w-full sm:w-auto sm:min-w-[220px] sm:flex-[2]">
            <label htmlFor="inv-search" className="text-[11px] font-bold uppercase text-[#5E625A]">Từ khóa</label>
            <input
              id="inv-search"
              type="search"
              aria-label="Tìm hóa đơn"
              placeholder="Mã hóa đơn, tên KH, SĐT hoặc mã voucher..."
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') searchInvoices();
              }}
              className="mt-1 h-11 w-full rounded-xl border border-[#DADCD3] bg-white px-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="inv-type" className="text-[11px] font-bold uppercase text-[#5E625A]">Loại đơn</label>
            <select
              id="inv-type"
              value={orderType}
              onChange={(e) => setOrderType(e.target.value)}
              className="mt-1 block h-11 rounded-xl border border-[#DADCD3] bg-white px-3 text-sm"
            >
              <option value="">Tất cả loại</option>
              <option value="RETAIL">Bán lẻ POS</option>
              <option value="PLAN_SALE">Gói dịch vụ</option>
            </select>
          </div>
          <div>
            <label htmlFor="inv-from" className="text-[11px] font-bold uppercase text-[#5E625A]">Từ ngày</label>
            <input
              id="inv-from"
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="mt-1 block h-11 rounded-xl border border-[#DADCD3] bg-white px-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="inv-to" className="text-[11px] font-bold uppercase text-[#5E625A]">Đến ngày</label>
            <input
              id="inv-to"
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="mt-1 block h-11 rounded-xl border border-[#DADCD3] bg-white px-3 text-sm"
            />
          </div>
          <button
            type="button"
            onClick={searchInvoices}
            className="h-11 rounded-xl bg-[#D7FF3F] px-5 text-sm font-black text-[#111310] hover:brightness-95"
          >
            Tìm
          </button>
          <button
            type="button"
            onClick={resetSearch}
            className="h-11 rounded-xl border border-[#DADCD3] bg-white px-4 text-sm font-semibold text-[#111310] hover:bg-[#F5F5F0]"
          >
            Xóa tìm kiếm
          </button>
        </div>
      </header>

      <main className="grid gap-5 p-4 lg:grid-cols-[minmax(320px,1fr)_minmax(380px,1.35fr)] sm:p-6">
        <section aria-label="Danh sách hóa đơn" className="min-w-0 rounded-2xl border border-[#DADCD3] bg-white p-4">
          <h2 className="text-lg font-black text-[#111310]">Hóa đơn ({total})</h2>
          {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-xs font-medium text-red-700">{error}</p>}
          {notice && <p role="status" className="mt-3 rounded-xl bg-lime-50 p-3 text-xs font-medium text-lime-800">{notice}</p>}

          {loading ? (
            <p className="mt-4 text-sm text-[#5E625A]">Đang tải…</p>
          ) : rows.length === 0 ? (
            <p className="mt-4 text-sm text-[#5E625A]">Không có hóa đơn phù hợp.</p>
          ) : (
            <div className="mt-3 max-h-[680px] space-y-2 overflow-auto pr-1">
              {rows.map((invoice) => {
                const hasDiscount = Number(invoice.discountAmount || 0) > 0;
                return (
                  <button
                    key={invoice.id}
                    type="button"
                    onClick={() => setSelectedId(invoice.id)}
                    aria-pressed={selectedId === invoice.id}
                    className={`w-full rounded-xl border p-3.5 text-left text-sm transition-colors ${
                      selectedId === invoice.id
                        ? 'border-[#526B00] bg-[#F3F9E1]'
                        : 'border-[#DADCD3] hover:bg-[#F9FAF6]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="font-black text-[#111310]">{invoice.reference}</span>
                        <span className="ml-2 rounded bg-[#F0F0EB] px-1.5 py-0.5 text-[10px] font-bold text-[#5E625A]">
                          {invoice.orderType === 'RETAIL' ? 'Bán lẻ' : 'Gói tập'}
                        </span>
                      </div>
                      <div className="text-right">
                        {hasDiscount && (
                          <span className="block text-[11px] text-[#5E625A] line-through tabular-nums">
                            {formatCurrency(Number(invoice.subtotalAmount))}
                          </span>
                        )}
                        <span className="font-black text-[#111310] tabular-nums">
                          {formatCurrency(Number(invoice.netAmount))}
                        </span>
                      </div>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-[#5E625A]">
                      <span className="truncate">
                        {invoice.customerName}
                        {invoice.customerIsVip && (
                          <span className="ml-1.5 rounded bg-[#171A16] px-1.5 py-0.5 text-[10px] font-bold text-[#D7FF3F]">
                            👑 VIP
                          </span>
                        )}
                      </span>
                      <span>{new Date(invoice.paidAt).toLocaleDateString('vi-VN')}</span>
                    </div>
                    {hasDiscount && (
                      <p className="mt-1 text-[11px] font-semibold text-emerald-700">
                        Đã giảm: -{formatCurrency(Number(invoice.discountAmount))}
                        {invoice.discountCode ? ` (${invoice.discountCode})` : ''}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#DADCD3] pt-3 text-sm">
            <button
              type="button"
              disabled={page === 0 || loading}
              onClick={() => setPage((value) => value - 1)}
              className="rounded-lg border border-[#DADCD3] px-3 py-2 text-xs font-semibold disabled:opacity-40"
            >
              Trước
            </button>
            <span className="text-xs font-semibold text-[#5E625A]">
              Trang {page + 1} / {Math.max(1, Math.ceil(total / 20))}
            </span>
            <button
              type="button"
              disabled={(page + 1) * 20 >= total || loading}
              onClick={() => setPage((value) => value + 1)}
              className="rounded-lg border border-[#DADCD3] px-3 py-2 text-xs font-semibold disabled:opacity-40"
            >
              Sau
            </button>
          </div>
        </section>

        <section
          aria-label="Chi tiết hóa đơn"
          className="min-w-0 rounded-2xl border border-[#DADCD3] bg-white p-5"
          aria-live="polite"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#EDEEE8] pb-3">
            <h2 className="text-lg font-black text-[#111310]">Chi tiết hóa đơn</h2>
            {detail && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditingNote((v) => !v)}
                  className="h-9 rounded-lg border border-[#DADCD3] px-3 text-xs font-semibold text-[#111310] hover:bg-[#F5F5F0]"
                >
                  {editingNote ? 'Đóng sửa' : 'Sửa ghi chú'}
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="h-9 rounded-lg bg-[#171A16] px-3 text-xs font-bold text-[#D7FF3F]"
                >
                  In hóa đơn
                </button>
              </div>
            )}
          </div>

          {detailLoading ? (
            <p className="mt-4 text-sm text-[#5E625A]">Đang tải chi tiết…</p>
          ) : !detail ? (
            <p className="mt-4 text-sm text-[#5E625A]">Chọn hóa đơn ở danh sách bên trái để xem chi tiết.</p>
          ) : (
            <div className="mt-4 space-y-4 text-sm">
              <div className="grid gap-2.5 rounded-xl bg-[#F5F5F0] p-4 sm:grid-cols-2">
                <p>
                  <span className="text-xs text-[#5E625A] block">Mã chứng từ</span>
                  <strong className="text-[#111310]">{detail.invoice.reference}</strong>
                </p>
                <p>
                  <span className="text-xs text-[#5E625A] block">Phân loại</span>
                  <strong className="text-[#111310]">
                    {detail.invoice.orderType === 'RETAIL' ? 'Bán lẻ tại quầy / Online' : 'Bán gói dịch vụ'}
                  </strong>
                </p>
                <p>
                  <span className="text-xs text-[#5E625A] block">Khách hàng</span>
                  <strong className="text-[#111310]">{detail.invoice.customerName}</strong>
                  {detail.invoice.customerPhone && <span className="text-xs text-[#5E625A]"> · {detail.invoice.customerPhone}</span>}
                  {detail.invoice.customerIsVip && (
                    <span className="ml-2 inline-block rounded bg-[#171A16] px-2 py-0.5 text-[10px] font-bold text-[#D7FF3F]">
                      👑 {detail.invoice.customerVipLabel || 'KH VIP'}
                    </span>
                  )}
                </p>
                <p>
                  <span className="text-xs text-[#5E625A] block">Nhân viên xác nhận / Thời điểm thu</span>
                  <strong className="text-[#111310]">
                    {detail.invoice.employeeCode ? `[${detail.invoice.employeeCode}] ` : ''}
                    {detail.invoice.employeeName}
                  </strong>
                  <span className="text-xs text-[#5E625A]"> · {new Date(detail.invoice.paidAt).toLocaleString('vi-VN')}</span>
                </p>
              </div>

              {editingNote ? (
                <div className="rounded-xl border border-[#DADCD3] p-3 space-y-2">
                  <label className="block text-xs font-bold text-[#111310]">
                    Ghi chú hóa đơn
                    <textarea
                      rows={2}
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder="Nhập ghi chú bổ sung cho hóa đơn..."
                      className="mt-1 w-full rounded-lg border border-[#DADCD3] p-2 text-sm font-normal"
                    />
                  </label>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingNote(false)}
                      className="h-9 rounded-lg border border-[#DADCD3] px-3 text-xs font-semibold"
                    >
                      Hủy
                    </button>
                    <button
                      type="button"
                      disabled={savingNote}
                      onClick={saveInvoiceNote}
                      className="h-9 rounded-lg bg-[#D7FF3F] px-4 text-xs font-bold text-[#111310]"
                    >
                      {savingNote ? 'Đang lưu...' : 'Lưu ghi chú'}
                    </button>
                  </div>
                </div>
              ) : (
                detail.invoice.notes && (
                  <p className="rounded-xl border border-[#EDEEE8] bg-[#FAFBF8] px-3.5 py-2.5 text-xs text-[#5E625A]">
                    <strong className="text-[#111310]">Ghi chú:</strong> {detail.invoice.notes}
                  </p>
                )
              )}

              <div className="overflow-x-auto rounded-xl border border-[#EDEEE8]">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#F9FAF6] border-b border-[#DADCD3]">
                    <tr>
                      <th className="px-3 py-2.5 text-xs font-bold uppercase text-[#5E625A]">Mặt hàng</th>
                      <th className="px-3 py-2.5 text-right text-xs font-bold uppercase text-[#5E625A]">SL</th>
                      <th className="px-3 py-2.5 text-right text-xs font-bold uppercase text-[#5E625A]">Đơn giá</th>
                      <th className="px-3 py-2.5 text-right text-xs font-bold uppercase text-[#5E625A]">Thành tiền</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDEEE8]">
                    {detail.items.map((item) => (
                      <tr key={item.id}>
                        <td className="px-3 py-2.5 font-medium text-[#111310]">{item.name}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{item.quantity}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{formatCurrency(Number(item.unitPrice))}</td>
                        <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{formatCurrency(Number(item.totalPrice))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Khối đối chiếu Giá trước giảm -> Khuyến mãi -> Giá sau giảm */}
              <div className="rounded-xl border border-[#DADCD3] bg-[#F9FAF6] p-4 space-y-1.5 text-right">
                <div className="flex justify-between text-sm">
                  <span className="text-[#5E625A]">Giá trước giảm (Tạm tính):</span>
                  <span className={Number(detail.invoice.discountAmount) > 0 ? 'line-through text-[#5E625A] tabular-nums' : 'font-semibold tabular-nums'}>
                    {formatCurrency(Number(detail.invoice.subtotalAmount ?? detail.invoice.totalAmount))}
                  </span>
                </div>
                <div className="flex justify-between text-sm text-emerald-700">
                  <span>
                    Giảm giá / Khuyến mãi
                    {detail.invoice.discountCode ? ` (Mã: ${detail.invoice.discountCode})` : ''}:
                  </span>
                  <strong className="tabular-nums">-{formatCurrency(Number(detail.invoice.discountAmount || 0))}</strong>
                </div>
                {detail.invoice.discountReason && (
                  <p className="text-left text-xs text-[#526B00] bg-[#F3F9E1] rounded-lg px-3 py-1.5">
                    Chi tiết ưu đãi: {detail.invoice.discountReason}
                  </p>
                )}
                <div className="flex justify-between border-t border-[#DADCD3] pt-2 text-base">
                  <span className="font-bold text-[#111310]">Giá sau giảm (Tổng hóa đơn):</span>
                  <strong className="font-black text-[#111310] tabular-nums">
                    {formatCurrency(Number(detail.invoice.totalAmount))}
                  </strong>
                </div>
                {Number(detail.invoice.returnedAmount) > 0 && (
                  <>
                    <div className="flex justify-between text-xs text-red-700">
                      <span>Đã hoàn trả hàng:</span>
                      <strong className="tabular-nums">-{formatCurrency(Number(detail.invoice.returnedAmount))}</strong>
                    </div>
                    <div className="flex justify-between text-sm font-black text-[#111310]">
                      <span>Doanh thu thuần còn lại:</span>
                      <span className="tabular-nums">{formatCurrency(Number(detail.invoice.netAmount))}</span>
                    </div>
                  </>
                )}
              </div>

              {detail.returns.length > 0 && (
                <div className="rounded-xl border border-red-200 bg-red-50/50 p-3.5 space-y-1">
                  <h3 className="text-xs font-bold uppercase text-red-800">Phiếu trả hàng liên quan</h3>
                  {detail.returns.map((ret) => (
                    <p key={ret.id} className="text-xs text-red-900">
                      • {ret.reference}: hoàn {formatCurrency(Number(ret.totalAmount))} ({new Date(ret.paidAt).toLocaleString('vi-VN')})
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
