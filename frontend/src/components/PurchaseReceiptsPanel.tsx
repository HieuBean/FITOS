'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import api from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { formatCurrency } from '@/lib/contracts';
import {
  type ProductDto,
  type SupplierDto,
  createSupplier,
  listSuppliers,
} from '@/lib/retailApi';

interface ReceiptLine {
  id?: number;
  productId: number;
  productName?: string;
  quantity: number;
  unitCost: number;
  lineTotal?: number;
}

interface StaffOption {
  id: number;
  fullName: string;
  email: string;
  role: string;
}

interface Receipt {
  id: number;
  receiptNo: string;
  supplierId?: number | null;
  supplierCode?: string | null;
  supplierName: string;
  supplierPhone?: string | null;
  note?: string | null;
  status: 'DRAFT' | 'CONFIRMED';
  totalAmount: number;
  createdBy?: number | null;
  createdByName?: string | null;
  responsibleUserId?: number | null;
  responsibleStaffName?: string | null;
  confirmedBy?: number | null;
  confirmedByName?: string | null;
  confirmedAt?: string | null;
  createdAt?: string | null;
  items: ReceiptLine[];
}

interface ReceiptPage {
  content: Receipt[];
  totalElements: number;
}

interface EditLine {
  productId: string;
  quantity: string;
  unitCost: string;
}

const blankLine = (): EditLine => ({ productId: '', quantity: '1', unitCost: '' });

export default function PurchaseReceiptsPanel({
  products,
  initialProductId,
  onConfirmed,
}: {
  products: ProductDto[];
  initialProductId?: number;
  onConfirmed: () => Promise<void>;
}) {
  const { user } = useAuth();
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierDto[]>([]);
  const [staffList, setStaffList] = useState<StaffOption[]>([]);
  const [selected, setSelected] = useState<Receipt | null>(null);

  const [filterKeyword, setFilterKeyword] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterStaffId, setFilterStaffId] = useState('');

  const [supplierId, setSupplierId] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [responsibleUserId, setResponsibleUserId] = useState('');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<EditLine[]>([blankLine()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Modal thêm nhanh Nhà cung cấp
  const [showQuickSupplier, setShowQuickSupplier] = useState(false);
  const [quickSupplier, setQuickSupplier] = useState({ name: '', phone: '', contactPerson: '' });

  const loadMeta = useCallback(async () => {
    try {
      const [supList, staffRes] = await Promise.all([
        listSuppliers({ includeInactive: false }).catch(() => []),
        api.get<StaffOption[]>('/purchase-receipts/staff').then((r) => r.data ?? []).catch(() => []),
      ]);
      setSuppliers(supList);
      setStaffList(staffRes);
      if (!responsibleUserId && user?.id) {
        setResponsibleUserId(String(user.id));
      } else if (!responsibleUserId && staffRes.length > 0) {
        setResponsibleUserId(String(staffRes[0].id));
      }
    } catch {
      /* ignore */
    }
  }, [user?.id, responsibleUserId]);

  const load = useCallback(async () => {
    try {
      const response = await api.get<ReceiptPage>('/purchase-receipts', {
        params: {
          size: 50,
          keyword: filterKeyword.trim() || undefined,
          status: filterStatus || undefined,
          responsibleUserId: filterStaffId ? Number(filterStaffId) : undefined,
        },
      });
      setReceipts(response.data.content ?? []);
    } catch {
      setError('Không tải được danh sách phiếu nhập hàng');
    }
  }, [filterKeyword, filterStatus, filterStaffId]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 200);
    return () => clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (initialProductId && !selected) {
      const product = products.find((item) => item.id === initialProductId);
      setLines([
        {
          productId: String(initialProductId),
          quantity: '1',
          unitCost: String(product?.costPrice ?? 0),
        },
      ]);
    }
  }, [initialProductId, products, selected]);

  const total = useMemo(
    () =>
      lines.reduce(
        (sum, line) => sum + (Number(line.quantity) || 0) * (Number(line.unitCost) || 0),
        0,
      ),
    [lines],
  );

  const startNew = () => {
    setSelected(null);
    setSupplierId('');
    setSupplierName('');
    setResponsibleUserId(user?.id ? String(user.id) : staffList[0] ? String(staffList[0].id) : '');
    setNote('');
    setLines([blankLine()]);
    setError('');
    setNotice('');
  };

  const open = (receipt: Receipt) => {
    setSelected(receipt);
    setSupplierId(receipt.supplierId ? String(receipt.supplierId) : '');
    setSupplierName(receipt.supplierName || '');
    setResponsibleUserId(
      receipt.responsibleUserId
        ? String(receipt.responsibleUserId)
        : receipt.createdBy
          ? String(receipt.createdBy)
          : '',
    );
    setNote(receipt.note ?? '');
    setLines(
      receipt.items.map((line) => ({
        productId: String(line.productId),
        quantity: String(line.quantity),
        unitCost: String(line.unitCost),
      })),
    );
    setError('');
    setNotice('');
  };

  const setLine = (index: number, patch: Partial<EditLine>) => {
    setLines((current) =>
      current.map((line, position) => {
        if (position !== index) return line;
        const updated = { ...line, ...patch };
        if (patch.productId && (!line.unitCost || line.unitCost === '0')) {
          const p = products.find((item) => String(item.id) === patch.productId);
          if (p) updated.unitCost = String(p.costPrice ?? 0);
        }
        return updated;
      }),
    );
  };

  const handleQuickCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickSupplier.name.trim()) return;
    setBusy(true);
    try {
      const created = await createSupplier({
        name: quickSupplier.name.trim(),
        phone: quickSupplier.phone.trim() || null,
        contactPerson: quickSupplier.contactPerson.trim() || null,
      });
      const refreshed = await listSuppliers({ includeInactive: false });
      setSuppliers(refreshed);
      setSupplierId(String(created.id));
      setSupplierName(created.name);
      setShowQuickSupplier(false);
      setQuickSupplier({ name: '', phone: '', contactPerson: '' });
      setNotice(`Đã thêm nhà cung cấp "${created.name}"`);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Không tạo được nhà cung cấp');
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!supplierId && !supplierName.trim()) {
      setError('Vui lòng chọn nhà cung cấp từ danh sách hoặc nhập tên nhà cung cấp');
      return;
    }
    const items = lines.map((line) => ({
      productId: Number(line.productId),
      quantity: Number(line.quantity),
      unitCost: Number(line.unitCost),
    }));
    if (
      items.length === 0 ||
      lines.some((line) => line.unitCost.trim() === '') ||
      items.some(
        (item) =>
          !item.productId ||
          !Number.isInteger(item.quantity) ||
          item.quantity <= 0 ||
          !Number.isFinite(item.unitCost) ||
          item.unitCost < 0,
      ) ||
      new Set(items.map((item) => item.productId)).size !== items.length
    ) {
      setError('Chọn sản phẩm không trùng, số lượng nguyên dương và đơn giá nhập hợp lệ');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const chosenSup = suppliers.find((s) => String(s.id) === supplierId);
      const payload = {
        supplierId: supplierId ? Number(supplierId) : null,
        supplierName: chosenSup ? chosenSup.name : supplierName.trim(),
        responsibleUserId: responsibleUserId ? Number(responsibleUserId) : null,
        note: note.trim() || null,
        items,
      };
      const response = selected
        ? await api.put<Receipt>(`/purchase-receipts/${selected.id}`, payload)
        : await api.post<Receipt>('/purchase-receipts', payload);
      setSelected(response.data);
      setNotice('Đã lưu phiếu nhập nháp và ghi nhận nhân viên chịu trách nhiệm. Bấm "Xác nhận nhập kho" để cộng tồn.');
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Không lưu được phiếu nhập');
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    if (!selected || selected.status !== 'DRAFT') return;
    setBusy(true);
    setError('');
    try {
      const response = await api.post<Receipt>(`/purchase-receipts/${selected.id}/confirm`);
      setSelected(response.data);
      setNotice('Đã xác nhận phiếu nhập, cập nhật tồn kho và ghi nhận chi phí nhập hàng.');
      await Promise.all([load(), loadMeta(), onConfirmed()]);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Không xác nhận được phiếu nhập');
    } finally {
      setBusy(false);
    }
  };

  const removeDraft = async () => {
    if (!selected || selected.status !== 'DRAFT') return;
    if (!window.confirm(`Xóa phiếu nhập nháp ${selected.receiptNo}?`)) return;
    setBusy(true);
    setError('');
    try {
      await api.delete(`/purchase-receipts/${selected.id}`);
      startNew();
      setNotice('Đã xóa phiếu nhập nháp.');
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Không xóa được phiếu nháp');
    } finally {
      setBusy(false);
    }
  };

  const readonly = selected?.status === 'CONFIRMED';

  return (
    <section aria-label="Phiếu nhập hàng" className="grid gap-5 xl:grid-cols-[minmax(340px,1fr)_minmax(0,1.65fr)]">
      {/* Cột trái: Danh sách & Bộ lọc phiếu nhập */}
      <div className="rounded-2xl border border-[#DADCD3] bg-white p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-black text-[#111310]">Phiếu nhập hàng ({receipts.length})</h2>
            <p className="text-xs text-[#5E625A]">Theo dõi chứng từ nhập &amp; nhân viên phụ trách</p>
          </div>
          <button
            type="button"
            onClick={startNew}
            className="h-10 rounded-xl bg-[#D7FF3F] px-3.5 text-xs font-bold text-[#111310] hover:brightness-95"
          >
            + Lập phiếu mới
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            type="search"
            value={filterKeyword}
            onChange={(e) => setFilterKeyword(e.target.value)}
            placeholder="Tìm mã phiếu hoặc nhà cung cấp..."
            aria-label="Tìm phiếu nhập"
            className="sm:col-span-2 h-10 rounded-lg border border-[#DADCD3] px-3 text-xs"
          />
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            aria-label="Lọc trạng thái phiếu"
            className="h-10 rounded-lg border border-[#DADCD3] bg-white px-2.5 text-xs"
          >
            <option value="">Tất cả trạng thái</option>
            <option value="DRAFT">Phiếu nháp</option>
            <option value="CONFIRMED">Đã xác nhận nhập kho</option>
          </select>
          <select
            value={filterStaffId}
            onChange={(e) => setFilterStaffId(e.target.value)}
            aria-label="Lọc nhân viên nhập hàng"
            className="h-10 rounded-lg border border-[#DADCD3] bg-white px-2.5 text-xs"
          >
            <option value="">Tất cả NV phụ trách</option>
            {staffList.map((st) => (
              <option key={st.id} value={st.id}>{st.fullName}</option>
            ))}
          </select>
        </div>

        <div className="max-h-[560px] space-y-2 overflow-auto pr-1">
          {receipts.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#5E625A]">Không có phiếu nhập nào khớp bộ lọc.</p>
          ) : (
            receipts.map((receipt) => (
              <button
                key={receipt.id}
                type="button"
                onClick={() => open(receipt)}
                className={`w-full rounded-xl border p-3.5 text-left text-sm transition-colors ${
                  selected?.id === receipt.id
                    ? 'border-[#526B00] bg-[#F3F9E1]'
                    : 'border-[#DADCD3] hover:bg-[#F9FAF6]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-black text-[#111310]">{receipt.receiptNo}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      receipt.status === 'DRAFT'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {receipt.status === 'DRAFT' ? 'Nháp (Sửa được)' : 'Đã nhập kho'}
                  </span>
                </div>
                <p className="mt-1 text-xs font-semibold text-[#111310] truncate">{receipt.supplierName}</p>
                <div className="mt-1 flex items-center justify-between text-xs text-[#5E625A]">
                  <span>NV: {receipt.responsibleStaffName || receipt.createdByName || 'Chưa gán'}</span>
                  <strong className="text-[#111310] tabular-nums">{formatCurrency(Number(receipt.totalAmount))}</strong>
                </div>
              </button>
            ))
          )}
        </div>
      </div>

      {/* Cột phải: Chi tiết / Chỉnh sửa phiếu nhập */}
      <div className="rounded-2xl border border-[#DADCD3] bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EDEEE8] pb-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-black text-[#111310]">
                {selected ? `Phiếu nhập ${selected.receiptNo}` : 'Lập phiếu nhập hàng mới'}
              </h2>
              {selected && (
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                    selected.status === 'DRAFT'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-100 text-emerald-800'
                  }`}
                >
                  {selected.status === 'DRAFT' ? 'Bản nháp' : 'Đã xác nhận'}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-[#5E625A]">
              {readonly
                ? `Xác nhận lúc ${selected?.confirmedAt ? new Date(selected.confirmedAt).toLocaleString('vi-VN') : '—'} · Người xác nhận: ${selected?.confirmedByName || selected?.responsibleStaffName || 'Hệ thống'}`
                : 'Chọn nhà cung cấp, nhân viên chịu trách nhiệm nhập hàng và kiểm tra kỹ đơn giá trước khi xác nhận.'}
            </p>
          </div>
          {selected && (
            <button
              type="button"
              onClick={() => window.print()}
              className="h-9 rounded-lg border border-[#DADCD3] px-3 text-xs font-semibold text-[#111310] hover:bg-[#F5F5F0]"
            >
              In phiếu nhập
            </button>
          )}
        </div>

        {error && <p role="alert" className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs font-medium text-red-700">{error}</p>}
        {notice && <p role="status" className="rounded-xl bg-lime-50 border border-lime-200 p-3 text-xs font-medium text-lime-800">{notice}</p>}

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="pr-supplier" className="text-xs font-bold text-[#111310]">
                Nhà cung cấp <span className="text-red-600">*</span>
              </label>
              {!readonly && (
                <button
                  type="button"
                  onClick={() => setShowQuickSupplier(true)}
                  className="text-[11px] font-bold text-[#526B00] hover:underline"
                >
                  + Thêm NCC mới
                </button>
              )}
            </div>
            <select
              id="pr-supplier"
              value={supplierId}
              disabled={readonly}
              onChange={(e) => {
                const val = e.target.value;
                setSupplierId(val);
                const found = suppliers.find((s) => String(s.id) === val);
                if (found) setSupplierName(found.name);
              }}
              className="mt-1 block h-11 w-full rounded-xl border border-[#DADCD3] bg-white px-3 text-sm"
            >
              <option value="">— Chọn từ danh sách nhà cung cấp —</option>
              {suppliers.map((sup) => (
                <option key={sup.id} value={sup.id}>
                  [{sup.code}] {sup.name} {sup.phone ? `(${sup.phone})` : ''}
                </option>
              ))}
            </select>
            {!supplierId && (
              <input
                value={supplierName}
                onChange={(event) => setSupplierName(event.target.value)}
                disabled={readonly}
                placeholder="Hoặc nhập tên nhà cung cấp..."
                aria-label="Nhà cung cấp"
                className="mt-2 block h-10 w-full rounded-lg border border-[#DADCD3] px-3 text-xs"
              />
            )}
          </div>

          <div>
            <label htmlFor="pr-staff" className="text-xs font-bold text-[#111310]">
              Nhân viên nhập hàng chịu trách nhiệm <span className="text-red-600">*</span>
            </label>
            <select
              id="pr-staff"
              value={responsibleUserId}
              disabled={readonly}
              onChange={(e) => setResponsibleUserId(e.target.value)}
              className="mt-1 block h-11 w-full rounded-xl border border-[#DADCD3] bg-white px-3 text-sm"
            >
              <option value="">— Mặc định người đang đăng nhập —</option>
              {staffList.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.fullName} ({st.role === 'MANAGER' ? 'Quản lý' : st.role === 'RECEPTIONIST' ? 'NV Nhập hàng / Lễ tân' : st.role})
                </option>
              ))}
            </select>
            {selected?.responsibleStaffName && (
              <p className="mt-1 text-[11px] text-[#5E625A]">
                Đang lưu người chịu trách nhiệm: <strong className="text-[#111310]">{selected.responsibleStaffName}</strong>
              </p>
            )}
          </div>

          <label className="sm:col-span-2 text-xs font-bold text-[#111310]">
            Ghi chú chứng từ / Số hóa đơn gốc từ NCC
            <input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              disabled={readonly}
              placeholder="VD: Theo HĐ GTGT số 0012584, kiểm đủ nguyên đai kiện..."
              className="mt-1 block h-11 w-full rounded-xl border border-[#DADCD3] px-3 text-sm font-normal"
            />
          </label>
        </div>

        {/* Bảng dòng hàng */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#5E625A]">
              Chi tiết mặt hàng nhập ({lines.length} dòng)
            </h3>
            {!readonly && (
              <button
                type="button"
                onClick={() => setLines((current) => [...current, blankLine()])}
                className="h-9 rounded-lg border border-[#DADCD3] bg-[#F9FAF6] px-3 text-xs font-bold text-[#111310] hover:bg-[#F0F2EA]"
              >
                + Thêm dòng hàng
              </button>
            )}
          </div>

          {lines.map((line, index) => {
            const lineSubtotal = (Number(line.quantity) || 0) * (Number(line.unitCost) || 0);
            return (
              <div
                key={index}
                className="grid gap-2.5 rounded-xl border border-[#DADCD3] bg-[#FAFBF8] p-3 sm:grid-cols-[2.2fr_0.9fr_1.1fr_1fr_auto] items-end"
              >
                <label className="text-xs font-semibold text-[#111310]">
                  Sản phẩm
                  <select
                    value={line.productId}
                    disabled={readonly}
                    onChange={(event) => setLine(index, { productId: event.target.value })}
                    className="mt-1 h-10 w-full rounded-lg border border-[#DADCD3] bg-white px-2 text-sm"
                  >
                    <option value="">Chọn sản phẩm</option>
                    {products
                      .filter((product) => product.trackInventory)
                      .map((product) => (
                        <option key={product.id} value={product.id}>
                          {product.name} (Tồn: {product.stockQuantity})
                        </option>
                      ))}
                  </select>
                </label>
                <label className="text-xs font-semibold text-[#111310]">
                  Số lượng
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={line.quantity}
                    disabled={readonly}
                    onChange={(event) => setLine(index, { quantity: event.target.value })}
                    className="mt-1 h-10 w-full rounded-lg border border-[#DADCD3] bg-white px-2 text-sm"
                  />
                </label>
                <label className="text-xs font-semibold text-[#111310]">
                  Đơn giá nhập (VND)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={line.unitCost}
                    disabled={readonly}
                    onChange={(event) => setLine(index, { unitCost: event.target.value })}
                    className="mt-1 h-10 w-full rounded-lg border border-[#DADCD3] bg-white px-2 text-sm"
                  />
                </label>
                <div className="text-right pb-2">
                  <span className="block text-[10px] uppercase text-[#5E625A]">Thành tiền</span>
                  <strong className="text-sm text-[#111310] tabular-nums">{formatCurrency(lineSubtotal)}</strong>
                </div>
                {!readonly && lines.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setLines((current) => current.filter((_, i) => i !== index))}
                    aria-label={`Xóa dòng ${index + 1}`}
                    className="h-10 rounded-lg border border-red-200 px-3 text-xs font-semibold text-red-700 hover:bg-red-50"
                  >
                    Xóa
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#DADCD3] pt-4">
          <div>
            <span className="text-xs uppercase text-[#5E625A] block">Tổng giá trị phiếu nhập</span>
            <strong className="text-xl font-black text-[#111310] tabular-nums">{formatCurrency(total)}</strong>
          </div>
          <div className="flex flex-wrap gap-2">
            {selected?.status === 'DRAFT' && (
              <button
                type="button"
                disabled={busy}
                onClick={removeDraft}
                className="h-11 rounded-xl border border-red-200 px-4 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
              >
                Xóa nháp
              </button>
            )}
            {!readonly && (
              <button
                type="button"
                disabled={busy}
                onClick={save}
                className="h-11 rounded-xl border border-[#171A16] bg-white px-4 text-sm font-bold text-[#111310] hover:bg-[#F5F5F0] disabled:opacity-50"
              >
                {selected ? 'Cập nhật phiếu nháp' : 'Lưu phiếu nháp'}
              </button>
            )}
            {selected?.status === 'DRAFT' && (
              <button
                type="button"
                disabled={busy}
                onClick={confirm}
                className="h-11 rounded-xl bg-[#D7FF3F] px-5 text-sm font-black text-[#111310] hover:brightness-95 disabled:opacity-50"
              >
                ✓ Xác nhận nhập kho
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Modal thêm nhanh NCC */}
      {showQuickSupplier && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleQuickCreateSupplier} className="w-full max-w-md rounded-2xl bg-white p-6 space-y-4">
            <h3 className="text-base font-black text-[#111310]">Thêm nhanh Nhà cung cấp</h3>
            <label className="block text-xs font-semibold">
              Tên nhà cung cấp *
              <input
                required
                value={quickSupplier.name}
                onChange={(e) => setQuickSupplier((s) => ({ ...s, name: e.target.value }))}
                placeholder="Công ty TNHH..."
                className="mt-1 h-11 w-full rounded-lg border border-[#DADCD3] px-3 text-sm"
              />
            </label>
            <label className="block text-xs font-semibold">
              Người liên hệ
              <input
                value={quickSupplier.contactPerson}
                onChange={(e) => setQuickSupplier((s) => ({ ...s, contactPerson: e.target.value }))}
                className="mt-1 h-11 w-full rounded-lg border border-[#DADCD3] px-3 text-sm"
              />
            </label>
            <label className="block text-xs font-semibold">
              Số điện thoại
              <input
                value={quickSupplier.phone}
                onChange={(e) => setQuickSupplier((s) => ({ ...s, phone: e.target.value }))}
                className="mt-1 h-11 w-full rounded-lg border border-[#DADCD3] px-3 text-sm"
              />
            </label>
            <div className="flex gap-2">
              <button type="button" onClick={() => setShowQuickSupplier(false)} className="flex-1 h-11 rounded-xl border border-[#DADCD3] text-sm font-semibold">
                Hủy
              </button>
              <button type="submit" disabled={busy} className="flex-1 h-11 rounded-xl bg-[#171A16] text-sm font-bold text-[#D7FF3F]">
                Lưu &amp; Chọn
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
