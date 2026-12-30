import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Play, FileText, GraduationCap, Briefcase, Search, Copy, CheckCircle2 } from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatDateIN, formatINR, todayISO } from '../../utils/format';
import {
  Badge,
  Card,
  DataTable,
  LoadingSpinner,
  Modal,
  PageHeader,
  StatusBadge,
  Tabs,
  btnPrimary,
  btnSecondary,
  inputCls,
} from '../../components/ui/Primitives';

export default function StaffHRPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();

  const [tab, setTab] = useState('directory');
  const [filterType, setFilterType] = useState('all'); // all | teaching | non_teaching
  const [search, setSearch] = useState('');
  const [teachers, setTeachers] = useState([]);
  const [hrData, setHrData] = useState({ staff: [], payslips: [], payroll_runs: [] });
  const [loading, setLoading] = useState(true);

  const [regTeacherOpen, setRegTeacherOpen] = useState(false);
  const [teacherForm, setTeacherForm] = useState({
    employee_code: '',
    full_name: '',
    email: '',
    phone: '',
    gender: 'Female',
    joining_date: todayISO(),
    qualification: 'M.Sc., B.Ed.',
    specialization: '',
    experience_years: 3,
    create_login: true,
    login_password: '',
  });
  const [createdAccount, setCreatedAccount] = useState(null);

  const [regStaffOpen, setRegStaffOpen] = useState(false);
  const [staffForm, setStaffForm] = useState({
    employee_code: '',
    full_name: '',
    email: '',
    phone: '',
    joining_date: todayISO(),
    is_teaching: false,
  });

  const [payrollOpen, setPayrollOpen] = useState(false);
  const [payForm, setPayForm] = useState({ month: new Date().getMonth() + 1, year: new Date().getFullYear() });

  const canWriteTeachers = hasPermission('teachers.write');
  const canWriteHR = hasPermission('hr.write');
  const canRunPayroll = hasPermission('hr.payroll');

  const load = async () => {
    setLoading(true);
    try {
      const [tchList, hrRes] = await Promise.all([
        api.get('/teachers').catch(() => []),
        api.get('/hr/overview').catch(() => ({ staff: [], payslips: [], payroll_runs: [] })),
      ]);
      setTeachers(tchList || []);
      setHrData(hrRes || { staff: [], payslips: [], payroll_runs: [] });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  // Merge teachers + hrData.staff into a single unified employee directory without duplicates
  const unifiedStaff = useMemo(() => {
    const byId = new Map();
    (hrData.staff || []).forEach((s) => {
      byId.set(s.id, {
        ...s,
        is_teaching: Boolean(s.is_teaching),
      });
    });
    (teachers || []).forEach((t) => {
      const existing = byId.get(t.id) || {};
      byId.set(t.id, {
        ...existing,
        ...t,
        is_teaching: true,
      });
    });
    return Array.from(byId.values()).filter((row) => {
      if (filterType === 'teaching' && !row.is_teaching) return false;
      if (filterType === 'non_teaching' && row.is_teaching) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          (row.full_name || '').toLowerCase().includes(q) ||
          (row.employee_code || '').toLowerCase().includes(q) ||
          (row.specialization || '').toLowerCase().includes(q) ||
          (row.department || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [hrData.staff, teachers, filterType, search]);

  const handleRegisterTeacher = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        ...teacherForm,
        experience_years: Number(teacherForm.experience_years || 0),
        login_password: teacherForm.login_password.trim() || undefined,
      };
      const res = await api.post('/teachers', payload);
      toast.success(`Teacher ${res.full_name} registered`);
      setRegTeacherOpen(false);
      setTeacherForm({
        employee_code: '',
        full_name: '',
        email: '',
        phone: '',
        gender: 'Female',
        joining_date: todayISO(),
        qualification: 'M.Sc., B.Ed.',
        specialization: '',
        experience_years: 3,
        create_login: true,
        login_password: '',
      });
      if (res.account) setCreatedAccount({ name: res.full_name, ...res.account });
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleRegisterStaff = async (e) => {
    e.preventDefault();
    try {
      await api.post('/hr/staff', staffForm);
      toast.success('Non-teaching staff member added');
      setRegStaffOpen(false);
      setStaffForm({ employee_code: '', full_name: '', email: '', phone: '', joining_date: todayISO(), is_teaching: false });
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleRunPayroll = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/hr/payroll/run', { month: Number(payForm.month), year: Number(payForm.year) });
      toast.success(`Payroll processed for ${res.payslips_generated} staff · Net Payout: ${formatINR(res.total_net_payout)}`);
      setPayrollOpen(false);
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const tabs = [
    { id: 'directory', label: `Staff & Faculty Directory (${unifiedStaff.length})` },
    ...(canRunPayroll ? [{ id: 'payroll', label: `Payroll & Payslips (${(hrData.payslips || []).length})` }] : []),
  ];

  if (loading) return <LoadingSpinner label="Loading Staff & HR directory..." />;

  return (
    <div>
      <PageHeader
        title="Staff & HR Management"
        subtitle="Unified directory of teaching faculty, non-teaching employees, login provisioning & payroll"
        actions={
          <>
            {canWriteTeachers && (
              <button onClick={() => setRegTeacherOpen(true)} className={btnPrimary}>
                <GraduationCap className="h-4 w-4" /> Register Teacher
              </button>
            )}
            {canWriteHR && (
              <button onClick={() => setRegStaffOpen(true)} className={btnSecondary}>
                <Briefcase className="h-4 w-4" /> Add Non-Teaching Staff
              </button>
            )}
            {canRunPayroll && (
              <button onClick={() => setPayrollOpen(true)} className={btnSecondary}>
                <Play className="h-4 w-4" /> Run Payroll
              </button>
            )}
          </>
        }
      />

      <Tabs active={tab} onChange={setTab} tabs={tabs} />

      {tab === 'directory' && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2">
              {[
                { id: 'all', label: 'All Staff' },
                { id: 'teaching', label: 'Teaching Faculty' },
                { id: 'non_teaching', label: 'Non-Teaching' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => setFilterType(opt.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium border transition-colors ${
                    filterType === opt.id
                      ? 'bg-brand-700 text-white border-brand-700'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, code, subject..."
                className={`${inputCls} pl-8`}
              />
            </div>
          </div>

          <DataTable
            data={unifiedStaff}
            columns={[
              { header: 'Emp Code', accessor: 'employee_code', render: (r) => <span className="font-mono text-xs">{r.employee_code}</span> },
              {
                header: 'Name & Contact',
                accessor: 'full_name',
                sortable: true,
                render: (r) => (
                  <div>
                    <p className="font-medium text-slate-900 dark:text-white">{r.full_name}</p>
                    <p className="text-[11px] text-slate-500">{r.email} · {r.phone}</p>
                  </div>
                ),
              },
              {
                header: 'Category',
                render: (r) => (
                  <Badge color={r.is_teaching ? 'green' : 'slate'}>
                    {r.is_teaching ? 'Teaching' : 'Non-Teaching'}
                  </Badge>
                ),
              },
              { header: 'Department / Role', render: (r) => `${r.department || 'Academics'} · ${r.designation || (r.is_teaching ? 'Teacher' : 'Staff')}` },
              { header: 'Qualification / Subject', render: (r) => r.specialization || r.qualification || '-' },
              { header: 'Joined', render: (r) => formatDateIN(r.joining_date) },
              ...(canRunPayroll
                ? [{ header: 'Net Salary / Mo', align: 'right', render: (r) => (r.net_monthly_salary ? formatINR(r.net_monthly_salary) : '-') }]
                : []),
              { header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
            ]}
          />
        </Card>
      )}

      {tab === 'payroll' && canRunPayroll && (
        <Card title="Generated Monthly Payslips">
          <DataTable
            data={hrData.payslips || []}
            columns={[
              { header: 'Employee', accessor: 'staff_name', sortable: true },
              { header: 'Period', render: (r) => `${String(r.month).padStart(2, '0')}-${r.year}` },
              { header: 'Gross Salary', align: 'right', render: (r) => formatINR(r.gross_salary) },
              { header: 'Deductions', align: 'right', render: (r) => formatINR(r.total_deductions) },
              { header: 'Net Paid', align: 'right', render: (r) => <strong className="text-emerald-700 dark:text-emerald-400">{formatINR(r.net_salary)}</strong> },
              { header: 'Status', render: (r) => <StatusBadge status={r.payment_status} /> },
              {
                header: 'Payslip PDF',
                align: 'right',
                render: (r) => (
                  <button
                    onClick={() => api.download(`/hr/payslips/${r.id}/pdf`, `Payslip_${r.staff_name}_${r.month}_${r.year}.pdf`)}
                    className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 px-2 py-1 text-xs hover:bg-slate-50"
                  >
                    <FileText className="h-3.5 w-3.5" /> PDF
                  </button>
                ),
              },
            ]}
          />
        </Card>
      )}

      {/* Register Teacher Modal */}
      <Modal open={regTeacherOpen} onClose={() => setRegTeacherOpen(false)} title="Register New Teacher & Provision ERP Login" maxWidth="max-w-lg">
        <form onSubmit={handleRegisterTeacher} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium block mb-1">Employee Code *</label>
              <input required value={teacherForm.employee_code} onChange={(e) => setTeacherForm({ ...teacherForm, employee_code: e.target.value })} placeholder="EMP-T05" className={inputCls} />
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Full Name *</label>
              <input required value={teacherForm.full_name} onChange={(e) => setTeacherForm({ ...teacherForm, full_name: e.target.value })} placeholder="Mr. Rajesh Kumar" className={inputCls} />
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Email *</label>
              <input type="email" required value={teacherForm.email} onChange={(e) => setTeacherForm({ ...teacherForm, email: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Phone *</label>
              <input required value={teacherForm.phone} onChange={(e) => setTeacherForm({ ...teacherForm, phone: e.target.value })} placeholder="+91-9876543210" className={inputCls} />
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Qualification</label>
              <input value={teacherForm.qualification} onChange={(e) => setTeacherForm({ ...teacherForm, qualification: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Subject Specialization</label>
              <input value={teacherForm.specialization} onChange={(e) => setTeacherForm({ ...teacherForm, specialization: e.target.value })} placeholder="Mathematics" className={inputCls} />
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Joining Date *</label>
              <input type="date" required value={teacherForm.joining_date} onChange={(e) => setTeacherForm({ ...teacherForm, joining_date: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Experience (Years)</label>
              <input type="number" min="0" value={teacherForm.experience_years} onChange={(e) => setTeacherForm({ ...teacherForm, experience_years: e.target.value })} className={inputCls} />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs pt-1">
            <input type="checkbox" checked={teacherForm.create_login} onChange={(e) => setTeacherForm({ ...teacherForm, create_login: e.target.checked })} />
            Auto-generate internal Teacher ERP Login ID (e.g., <code className="font-mono">TCH005</code>) &amp; temporary password
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRegTeacherOpen(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>Register Teacher</button>
          </div>
        </form>
      </Modal>

      {/* Register Non-Teaching Staff Modal */}
      <Modal open={regStaffOpen} onClose={() => setRegStaffOpen(false)} title="Add Non-Teaching Employee">
        <form onSubmit={handleRegisterStaff} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium block mb-1">Employee Code *</label>
              <input required value={staffForm.employee_code} onChange={(e) => setStaffForm({ ...staffForm, employee_code: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Full Name *</label>
              <input required value={staffForm.full_name} onChange={(e) => setStaffForm({ ...staffForm, full_name: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Email *</label>
              <input type="email" required value={staffForm.email} onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Phone *</label>
              <input required value={staffForm.phone} onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Joining Date *</label>
              <input type="date" required value={staffForm.joining_date} onChange={(e) => setStaffForm({ ...staffForm, joining_date: e.target.value })} className={inputCls} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRegStaffOpen(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>Add Employee</button>
          </div>
        </form>
      </Modal>

      {/* Run Payroll Modal */}
      <Modal open={payrollOpen} onClose={() => setPayrollOpen(false)} title="Run Monthly Staff Payroll">
        <form onSubmit={handleRunPayroll} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium block mb-1">Month (1–12)</label>
              <input type="number" min="1" max="12" value={payForm.month} onChange={(e) => setPayForm({ ...payForm, month: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Year</label>
              <input type="number" min="2024" max="2035" value={payForm.year} onChange={(e) => setPayForm({ ...payForm, year: e.target.value })} className={inputCls} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPayrollOpen(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>Generate Payslips</button>
          </div>
        </form>
      </Modal>

      {/* Generated Teacher Credentials Modal */}
      <Modal open={!!createdAccount} onClose={() => setCreatedAccount(null)} title="Teacher Account Credentials Generated">
        {createdAccount && (
          <div className="space-y-3 text-xs">
            <div className="flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">{createdAccount.name} is ready for Teacher Allocation &amp; ERP sign-in.</p>
                <p className="mt-0.5">Share these temporary credentials securely. They will be prompted to set a permanent password on first login.</p>
              </div>
            </div>
            <div className="rounded-md bg-slate-50 dark:bg-slate-800 p-3 font-mono space-y-1.5">
              <p>School Code: <strong>{createdAccount.school_code}</strong></p>
              <p>Login ID: <strong>{createdAccount.login_id}</strong></p>
              <p>Temporary Password: <strong>{createdAccount.temporary_password}</strong></p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => {
                  navigator.clipboard?.writeText(`School Code: ${createdAccount.school_code}\nLogin ID: ${createdAccount.login_id}\nTemp Password: ${createdAccount.temporary_password}`);
                  toast.success('Credentials copied');
                }}
                className={btnSecondary}
              >
                <Copy className="h-3.5 w-3.5" /> Copy
              </button>
              <button onClick={() => setCreatedAccount(null)} className={btnPrimary}>Done</button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
