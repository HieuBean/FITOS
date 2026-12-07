'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import api from '@/lib/api';
import RoleGuard from '@/components/RoleGuard';
import {
  StudioEmployeeDto,
  createStudioEmployee,
  listStudioEmployees,
  toggleStudioEmployee,
  updateStudioEmployee,
} from '@/lib/retailApi';

interface Receptionist {
  id: number;
  fullName: string;
  email: string;
  phone: string | null;
  isActive: boolean;
}
interface Lead {
  id: number;
  fullName: string;
  assignedToUserId: number | null;
}
interface Trainer {
  id: number;
  fullName: string;
  phone: string;
  email: string | null;
  specialization: string | null;
  experienceYears: number;
  isActive: boolean;
}
interface TrainerForm {
  fullName: string;
  phone: string;
  email: string;
  specialization: string;
  experienceYears: string;
  isActive: boolean;
}
const emptyForm: TrainerForm = {
  fullName: '',
  phone: '',
  email: '',
  specialization: '',
  experienceYears: '1',
  isActive: true,
};

interface EmployeeForm {
  fullName: string;
  employeeCode: string;
  position: string;
  phone: string;
  isActive: boolean;
}
const emptyEmployeeForm: EmployeeForm = {
  fullName: '',
  employeeCode: '',
  position: 'Lễ tân & Xác nhận đơn',
  phone: '',
  isActive: true,
};

export default function StaffPage() {
  const [employees, setEmployees] = useState<StudioEmployeeDto[]>([]);
  const [receptionists, setReceptionists] = useState<Receptionist[]>([]);
  const [trainers, setTrainers] = useState<Trainer[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [leadId, setLeadId] = useState('');
  const [receptionistId, setReceptionistId] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Modal HLV
  const [editing, setEditing] = useState<number | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<TrainerForm>(emptyForm);
  const [saving, setSaving] = useState(false);

  // Modal Cấp / Sửa Mã nhân viên & Tìm kiếm Mã NV (hỗ trợ Tìm kiếm nhanh + nâng cao OR / AND)
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<StudioEmployeeDto | null>(null);
  const [empForm, setEmpForm] = useState<EmployeeForm>(emptyEmployeeForm);
  const [savingEmp, setSavingEmp] = useState(false);
  const [empSearch, setEmpSearch] = useState('');
  const [empAdvOpen, setEmpAdvOpen] = useState(false);
  const [empMatchMode, setEmpMatchMode] = useState<'OR' | 'AND'>('OR');
  const [empCodeFilter, setEmpCodeFilter] = useState('');
  const [empNameFilter, setEmpNameFilter] = useState('');
  const [empPosFilter, setEmpPosFilter] = useState('');

  const normText = (s?: string | null) =>
    (s || '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();

  const filteredEmployees = useMemo(() => {
    const q = normText(empSearch);
    const cf = normText(empCodeFilter);
    const nf = normText(empNameFilter);
    const pf = normText(empPosFilter);
    const hasAdv = Boolean(cf || nf || pf);

    return employees.filter((emp) => {
      if (q) {
        const hay = `${normText(emp.employeeCode)} ${normText(emp.fullName)} ${normText(emp.position)} ${normText(emp.phone)}`;
        if (!hay.includes(q)) return false;
      }
      if (!hasAdv) return true;
      const checks: boolean[] = [];
      if (cf) checks.push(normText(emp.employeeCode).includes(cf));
      if (nf) checks.push(normText(emp.fullName).includes(nf));
      if (pf) checks.push(normText(emp.position).includes(pf));
      return empMatchMode === 'OR' ? checks.some(Boolean) : checks.every(Boolean);
    });
  }, [employees, empSearch, empCodeFilter, empNameFilter, empPosFilter, empMatchMode]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [empList, staff, coaches, leadPage] = await Promise.all([
        listStudioEmployees(true).catch(() => []),
        api.get<Receptionist[]>('/staff/receptionists'),
        api.get<Trainer[]>('/trainers', { params: { activeOnly: false } }),
        api.get<{ content: Lead[] }>('/leads', { params: { size: 100, sort: 'createdAt,desc' } }),
      ]);
      setEmployees(empList);
      setReceptionists(staff.data);
      setTrainers(coaches.data);
      setLeads(leadPage.data.content ?? []);
    } catch {
      setError('Không tải được danh sách nhân sự.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openNewEmployee = () => {
    setEditingEmployee(null);
    setEmpForm(emptyEmployeeForm);
    setEmpModalOpen(true);
    setError(null);
  };

  const openEditEmployee = (emp: StudioEmployeeDto) => {
    setEditingEmployee(emp);
    setEmpForm({
      fullName: emp.fullName,
      employeeCode: emp.employeeCode,
      position: emp.position || 'Lễ tân',
      phone: emp.phone ?? '',
      isActive: emp.isActive,
    });
    setEmpModalOpen(true);
    setError(null);
  };

  const saveEmployee = async (event: React.FormEvent) => {
    event.preventDefault();
    setSavingEmp(true);
    setError(null);
    try {
      if (editingEmployee) {
        const updated = await updateStudioEmployee(editingEmployee.id, {
          fullName: empForm.fullName.trim(),
          employeeCode: empForm.employeeCode.trim() || undefined,
          position: empForm.position.trim() || 'Lễ tân',
          phone: empForm.phone.trim() || undefined,
          isActive: empForm.isActive,
        });
        setNotice(`Đã cập nhật nhân viên [${updated.employeeCode}] ${updated.fullName}`);
      } else {
        const created = await createStudioEmployee({
          fullName: empForm.fullName.trim(),
          employeeCode: empForm.employeeCode.trim() || undefined,
          position: empForm.position.trim() || 'Lễ tân',
          phone: empForm.phone.trim() || undefined,
          isActive: empForm.isActive,
        });
        setNotice(`✓ Đã cấp Mã nhân viên mới [${created.employeeCode}] cho ${created.fullName}`);
      }
      setEmpModalOpen(false);
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Không lưu được hồ sơ mã nhân viên.');
    } finally {
      setSavingEmp(false);
    }
  };

  const handleToggleEmployee = async (emp: StudioEmployeeDto) => {
    try {
      await toggleStudioEmployee(emp.id);
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Không đổi được trạng thái mã nhân viên.');
    }
  };

  const openNew = () => {
    setEditing(null);
    setForm(emptyForm);
    setFormOpen(true);
    setError(null);
  };
  const openEdit = (trainer: Trainer) => {
    setEditing(trainer.id);
    setForm({
      fullName: trainer.fullName,
      phone: trainer.phone,
      email: trainer.email ?? '',
      specialization: trainer.specialization ?? '',
      experienceYears: String(trainer.experienceYears ?? 1),
      isActive: trainer.isActive,
    });
    setFormOpen(true);
    setError(null);
  };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    const payload = {
      ...form,
      email: form.email || null,
      specialization: form.specialization || null,
      experienceYears: Number(form.experienceYears) || 1,
    };
    try {
      if (editing) await api.put(`/trainers/${editing}`, payload);
      else await api.post('/trainers', payload);
      setFormOpen(false);
      await load();
    } catch {
      setError('Không lưu được hồ sơ huấn luyện viên.');
    } finally {
      setSaving(false);
    }
  };

  const assignLead = async (event: React.FormEvent) => {
    event.preventDefault();
    setAssigning(true);
    setError(null);
    try {
      await api.patch(`/leads/${leadId}/assign`, { assignedToUserId: Number(receptionistId) });
      await load();
      setLeadId('');
      setReceptionistId('');
    } catch {
      setError('Không phân công được khách tiềm năng.');
    } finally {
      setAssigning(false);
    }
  };

  return (
    <RoleGuard allowedRoles={['MANAGER']}>
      <div className="min-h-screen bg-[#F5F5F0]">
        <header className="border-b border-[#DADCD3] bg-white px-6 py-6 md:px-8">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#526B00]">Quản lý studio</p>
          <h1 className="mt-1 text-2xl font-bold">Lễ tân &amp; Huấn luyện viên</h1>
          <p className="mt-1 text-sm text-[#5E625A]">
            Cấp Mã nhân viên riêng trong Database (dùng tra cứu xác nhận đơn hàng trên tài khoản quầy dùng chung) và quản lý hồ sơ HLV.
          </p>
        </header>

        <main className="space-y-6 p-6 md:p-8">
          {loading && <p role="status">Đang tải nhân sự…</p>}
          {error && (
            <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm font-medium text-red-700">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="rounded-lg border border-[#C6D89A] bg-[#F3F9E1] p-3 text-sm font-bold text-[#3F4A12]">
              {notice}
            </p>
          )}

          {!loading && (
            <>
              {/* DANH BẠ MÃ NHÂN VIÊN RIÊNG TRONG DATABASE */}
              <section
                data-testid="studio-employees-section"
                className="rounded-xl border border-[#DADCD3] bg-white p-5"
                aria-labelledby="employee-directory-title"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 id="employee-directory-title" className="text-lg font-bold text-[#111310]">
                      Danh bạ Nhân viên &amp; Mã NV xác nhận đơn ({employees.length})
                    </h2>
                    <p className="mt-0.5 text-xs text-[#5E625A]">
                      Mỗi nhân viên làm việc tại FITOS được cấp 1 Mã NV riêng lưu trong Database. Khi dùng chung tài khoản nhân viên để xác nhận đơn, hệ thống tự tra tên và điền đúng Mã NV này.
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="open-create-employee-btn"
                    onClick={openNewEmployee}
                    className="min-h-11 rounded-lg bg-[#D7FF3F] hover:bg-[#C4E82E] px-4 text-sm font-extrabold text-[#111310]"
                  >
                    + Cấp mã nhân viên mới
                  </button>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <input
                    type="search"
                    data-testid="employee-search-input"
                    aria-label="Tìm kiếm mã nhân viên hoặc tên nhân viên"
                    value={empSearch}
                    onChange={(e) => setEmpSearch(e.target.value)}
                    placeholder="Tìm nhanh theo Mã NV (VD: NV-0101), Họ tên, Chức vụ, SĐT..."
                    className="h-11 min-w-[240px] flex-1 rounded-lg border border-[#DADCD3] bg-white px-3 text-sm"
                  />
                  <button
                    type="button"
                    data-testid="toggle-emp-adv-search"
                    onClick={() => setEmpAdvOpen((v) => !v)}
                    className={`h-11 rounded-lg border px-3.5 text-xs font-bold ${
                      empAdvOpen ? 'border-[#171A16] bg-[#171A16] text-[#D7FF3F]' : 'border-[#DADCD3] bg-white text-[#111310]'
                    }`}
                  >
                    Tìm nâng cao (OR/AND)
                  </button>
                  {(empSearch || empCodeFilter || empNameFilter || empPosFilter) && (
                    <button
                      type="button"
                      onClick={() => {
                        setEmpSearch('');
                        setEmpCodeFilter('');
                        setEmpNameFilter('');
                        setEmpPosFilter('');
                      }}
                      className="h-11 rounded-lg border border-[#DADCD3] px-3 text-xs font-semibold text-[#5E625A]"
                    >
                      Xóa lọc
                    </button>
                  )}
                </div>

                {empAdvOpen && (
                  <div className="mt-3 rounded-xl border border-[#DADCD3] bg-[#F9FAF6] p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                      <span className="text-[#526B00]">Tìm kiếm nâng cao Nhân sự:</span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEmpMatchMode('OR')}
                          className={`rounded px-2.5 py-1 ${empMatchMode === 'OR' ? 'bg-[#171A16] text-[#D7FF3F]' : 'border border-[#DADCD3] bg-white'}`}
                        >
                          OR (Thỏa 1 điều kiện)
                        </button>
                        <button
                          type="button"
                          onClick={() => setEmpMatchMode('AND')}
                          className={`rounded px-2.5 py-1 ${empMatchMode === 'AND' ? 'bg-[#171A16] text-[#D7FF3F]' : 'border border-[#DADCD3] bg-white'}`}
                        >
                          AND (Thỏa tất cả)
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        value={empCodeFilter}
                        onChange={(e) => setEmpCodeFilter(e.target.value)}
                        placeholder="Mã nhân viên (VD: NV-0101)"
                        className="h-10 rounded-lg border border-[#DADCD3] bg-white px-3 text-xs"
                      />
                      <input
                        value={empNameFilter}
                        onChange={(e) => setEmpNameFilter(e.target.value)}
                        placeholder="Họ tên nhân viên (VD: Nam)"
                        className="h-10 rounded-lg border border-[#DADCD3] bg-white px-3 text-xs"
                      />
                      <input
                        value={empPosFilter}
                        onChange={(e) => setEmpPosFilter(e.target.value)}
                        placeholder="Chức vụ / Ca trực (VD: Thu ngân)"
                        className="h-10 rounded-lg border border-[#DADCD3] bg-white px-3 text-xs"
                      />
                    </div>
                  </div>
                )}

                {filteredEmployees.length === 0 ? (
                  <p className="mt-3 text-sm text-[#5E625A]">Không tìm thấy nhân viên nào khớp điều kiện.</p>
                ) : (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-[680px] text-sm">
                      <thead>
                        <tr className="border-b border-[#DADCD3] text-left text-[11px] font-bold uppercase text-[#5E625A]">
                          <th className="py-2.5 pr-3">Mã NV</th>
                          <th className="py-2.5 px-3">Họ và tên nhân viên</th>
                          <th className="py-2.5 px-3">Chức vụ / Ca trực</th>
                          <th className="py-2.5 px-3">Số điện thoại</th>
                          <th className="py-2.5 px-3">Trạng thái</th>
                          <th className="py-2.5 pl-3 text-right">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EDEEE8]">
                        {filteredEmployees.map((emp) => (
                          <tr key={emp.id} data-testid={`employee-row-${emp.employeeCode}`}>
                            <td className="py-3 pr-3">
                              <span className="inline-block rounded bg-[#171A16] px-2.5 py-1 font-mono text-xs font-extrabold text-[#D7FF3F]">
                                {emp.employeeCode}
                              </span>
                            </td>
                            <td className="py-3 px-3 font-bold text-[#111310]">{emp.fullName}</td>
                            <td className="py-3 px-3 text-[#5E625A]">{emp.position}</td>
                            <td className="py-3 px-3 text-[#5E625A]">{emp.phone || '—'}</td>
                            <td className="py-3 px-3">
                              <span
                                className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${
                                  emp.isActive
                                    ? 'bg-[#F3F9E1] text-[#3F4A12]'
                                    : 'bg-[#FDECEC] text-[#8C1D1D]'
                                }`}
                              >
                                {emp.isActive ? 'Đang làm việc' : 'Tạm ngưng'}
                              </span>
                            </td>
                            <td className="py-3 pl-3 text-right">
                              <div className="inline-flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditEmployee(emp)}
                                  className="h-9 rounded-lg border border-[#DADCD3] px-3 text-xs font-semibold text-[#111310] hover:bg-[#F5F5F0]"
                                >
                                  Sửa
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleEmployee(emp)}
                                  className="h-9 rounded-lg border border-[#DADCD3] px-3 text-xs font-semibold text-[#5E625A] hover:bg-[#F5F5F0]"
                                >
                                  {emp.isActive ? 'Ngưng mã' : 'Mở lại'}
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

              <section className="rounded-xl border border-[#DADCD3] bg-white p-5" aria-labelledby="reception-title">
                <h2 id="reception-title" className="text-lg font-bold">
                  Lễ tân ({receptionists.length})
                </h2>
                {receptionists.length === 0 ? (
                  <p className="mt-3 text-sm text-[#5E625A]">Chưa có nhân viên lễ tân trong studio.</p>
                ) : (
                  <ul className="mt-3 divide-y divide-[#DADCD3]">
                    {receptionists.map((person) => (
                      <li key={person.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                        <div>
                          <p className="font-semibold">{person.fullName}</p>
                          <p className="text-[#5E625A]">
                            {person.email} · {person.phone || 'Chưa có số điện thoại'}
                          </p>
                        </div>
                        <span className={person.isActive ? 'text-emerald-700' : 'text-red-700'}>
                          {person.isActive ? 'Tài khoản hoạt động' : 'Đã khóa tài khoản'}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {leads.length > 0 && receptionists.some((person) => person.isActive) && (
                  <form onSubmit={assignLead} className="mt-5 flex flex-wrap items-end gap-3 border-t border-[#DADCD3] pt-4">
                    <label className="text-sm">
                      Phân công khách tiềm năng (100 khách mới nhất)
                      <select
                        required
                        value={leadId}
                        onChange={(event) => setLeadId(event.target.value)}
                        className="mt-1 block min-h-11 rounded-lg border border-[#DADCD3] bg-white px-3"
                      >
                        <option value="">Chọn khách</option>
                        {leads.map((lead) => (
                          <option key={lead.id} value={lead.id}>
                            {lead.fullName}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-sm">
                      Lễ tân phụ trách
                      <select
                        required
                        value={receptionistId}
                        onChange={(event) => setReceptionistId(event.target.value)}
                        className="mt-1 block min-h-11 rounded-lg border border-[#DADCD3] bg-white px-3"
                      >
                        <option value="">Chọn lễ tân</option>
                        {receptionists
                          .filter((person) => person.isActive)
                          .map((person) => (
                            <option key={person.id} value={person.id}>
                              {person.fullName}
                            </option>
                          ))}
                      </select>
                    </label>
                    <button
                      type="submit"
                      disabled={assigning}
                      className="min-h-11 rounded-lg bg-[#D7FF3F] px-4 font-semibold disabled:opacity-50"
                    >
                      {assigning ? 'Đang phân công…' : 'Phân công'}
                    </button>
                  </form>
                )}
              </section>

              <section className="rounded-xl border border-[#DADCD3] bg-white p-5" aria-labelledby="trainer-title">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 id="trainer-title" className="text-lg font-bold">
                    Huấn luyện viên ({trainers.length})
                  </h2>
                  <button type="button" onClick={openNew} className="min-h-11 rounded-lg bg-[#D7FF3F] px-4 font-semibold">
                    Thêm hồ sơ HLV
                  </button>
                </div>
                {trainers.length === 0 ? (
                  <p className="mt-3 text-sm text-[#5E625A]">Chưa có hồ sơ HLV.</p>
                ) : (
                  <ul className="mt-3 divide-y divide-[#DADCD3]">
                    {trainers.map((trainer) => (
                      <li key={trainer.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                        <div>
                          <p className="font-semibold">{trainer.fullName}</p>
                          <p className="text-[#5E625A]">
                            {trainer.specialization || 'Chưa ghi chuyên môn'} · {trainer.phone}
                          </p>
                          <p className="text-xs text-[#6B6F66]">
                            {trainer.isActive ? 'Đang hoạt động' : 'Ngừng hoạt động'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => openEdit(trainer)}
                          className="min-h-11 rounded-lg border border-[#DADCD3] px-4 font-semibold"
                        >
                          Sửa hồ sơ
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}
        </main>

        {/* MODAL CẤP MỚI / CẬP NHẬT MÃ NHÂN VIÊN */}
        {empModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <form
              onSubmit={saveEmployee}
              role="dialog"
              aria-modal="true"
              aria-labelledby="employee-form-title"
              className="max-h-[90vh] w-full max-w-md space-y-3 overflow-y-auto rounded-2xl bg-white p-6"
            >
              <h2 id="employee-form-title" className="text-lg font-bold text-[#111310]">
                {editingEmployee ? `Cập nhật nhân viên ${editingEmployee.employeeCode}` : 'Cấp Mã nhân viên mới'}
              </h2>
              {error && (
                <p role="alert" className="text-sm text-red-700">
                  {error}
                </p>
              )}
              <label className="block text-sm font-semibold text-[#111310]">
                Họ và tên nhân viên *
                <input
                  required
                  data-testid="employee-fullname-input"
                  value={empForm.fullName}
                  onChange={(e) => setEmpForm({ ...empForm, fullName: e.target.value })}
                  placeholder="VD: Đặng Quốc Huy"
                  className="mt-1 w-full rounded-lg border border-[#DADCD3] p-3 text-sm font-normal"
                />
              </label>
              <label className="block text-sm font-semibold text-[#111310]">
                Mã nhân viên (để trống để hệ thống tự sinh NV-XXXX)
                <input
                  data-testid="employee-code-input"
                  value={empForm.employeeCode}
                  onChange={(e) => setEmpForm({ ...empForm, employeeCode: e.target.value })}
                  placeholder="Tự động cấp (VD: NV-0106)"
                  className="mt-1 w-full rounded-lg border border-[#DADCD3] p-3 font-mono text-sm font-normal"
                />
              </label>
              <label className="block text-sm font-semibold text-[#111310]">
                Chức vụ / Ca làm việc
                <input
                  data-testid="employee-position-input"
                  value={empForm.position}
                  onChange={(e) => setEmpForm({ ...empForm, position: e.target.value })}
                  placeholder="VD: Lễ tân ca tối"
                  className="mt-1 w-full rounded-lg border border-[#DADCD3] p-3 text-sm font-normal"
                />
              </label>
              <label className="block text-sm font-semibold text-[#111310]">
                Số điện thoại
                <input
                  data-testid="employee-phone-input"
                  value={empForm.phone}
                  onChange={(e) => setEmpForm({ ...empForm, phone: e.target.value })}
                  placeholder="VD: 0909888777"
                  className="mt-1 w-full rounded-lg border border-[#DADCD3] p-3 text-sm font-normal"
                />
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={empForm.isActive}
                  onChange={(e) => setEmpForm({ ...empForm, isActive: e.target.checked })}
                />
                Đang làm việc (cho phép xác nhận đơn hàng)
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEmpModalOpen(false)} className="min-h-11 px-4 text-sm font-semibold">
                  Hủy
                </button>
                <button
                  type="submit"
                  data-testid="save-employee-btn"
                  disabled={savingEmp}
                  className="min-h-11 rounded-lg bg-[#D7FF3F] px-4 text-sm font-extrabold text-[#111310] disabled:opacity-50"
                >
                  {savingEmp ? 'Đang lưu…' : 'Lưu & Cấp mã'}
                </button>
              </div>
            </form>
          </div>
        )}

        {formOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <form
              onSubmit={save}
              role="dialog"
              aria-modal="true"
              aria-labelledby="trainer-form-title"
              className="max-h-[90vh] w-full max-w-md space-y-3 overflow-y-auto rounded-2xl bg-white p-6"
            >
              <h2 id="trainer-form-title" className="text-lg font-bold">
                {editing ? 'Sửa hồ sơ HLV' : 'Thêm hồ sơ HLV'}
              </h2>
              {error && (
                <p role="alert" className="text-sm text-red-700">
                  {error}
                </p>
              )}
              <label className="block text-sm">
                Họ tên
                <input
                  required
                  value={form.fullName}
                  onChange={(event) => setForm({ ...form, fullName: event.target.value })}
                  className="mt-1 w-full rounded-lg border p-3"
                />
              </label>
              <label className="block text-sm">
                Số điện thoại
                <input
                  required
                  value={form.phone}
                  onChange={(event) => setForm({ ...form, phone: event.target.value })}
                  className="mt-1 w-full rounded-lg border p-3"
                />
              </label>
              <label className="block text-sm">
                Email
                <input
                  type="email"
                  value={form.email}
                  onChange={(event) => setForm({ ...form, email: event.target.value })}
                  className="mt-1 w-full rounded-lg border p-3"
                />
              </label>
              <label className="block text-sm">
                Chuyên môn
                <input
                  value={form.specialization}
                  onChange={(event) => setForm({ ...form, specialization: event.target.value })}
                  className="mt-1 w-full rounded-lg border p-3"
                />
              </label>
              <label className="block text-sm">
                Số năm kinh nghiệm
                <input
                  type="number"
                  min="0"
                  max="80"
                  value={form.experienceYears}
                  onChange={(event) => setForm({ ...form, experienceYears: event.target.value })}
                  className="mt-1 w-full rounded-lg border p-3"
                />
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(event) => setForm({ ...form, isActive: event.target.checked })}
                />{' '}
                Đang hoạt động
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setFormOpen(false)} className="min-h-11 px-4">
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-11 rounded-lg bg-[#D7FF3F] px-4 font-semibold disabled:opacity-50"
                >
                  {saving ? 'Đang lưu…' : 'Lưu hồ sơ'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </RoleGuard>
  );
}
