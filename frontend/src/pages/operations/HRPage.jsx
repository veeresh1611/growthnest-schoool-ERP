import React, { useEffect, useState } from 'react';
import { Play, FileText, Plus } from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatDateIN, formatINR, todayISO } from '../../utils/format';
import { Card, DataTable, LoadingSpinner, Modal, PageHeader, StatusBadge, Tabs, btnPrimary, btnSecondary, inputCls } from '../../components/ui/Primitives';

export default function HRPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState('staff');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [payrollOpen, setPayrollOpen] = useState(false);
  const [payForm, setPayForm] = useState({ month: new Date().getMonth() + 1, year: new Date().getFullYear() });
  const [staffOpen, setStaffOpen] = useState(false);
  const [staffForm, setStaffForm] = useState({ employee_code: '', full_name: '', email: '', phone: '', joining_date: todayISO(), is_teaching: false });

  const load = async () => {
    setLoading(true);
    try {
      setData(await api.get('/hr/overview'));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const runPayroll = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/hr/payroll/run', { month: Number(payForm.month), year: Number(payForm.year) });
      toast.success(`Payroll generated for ${res.payslips_generated} staff · Net Payout: ${formatINR(res.total_net_payout)}`);
      setPayrollOpen(false);
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const addStaff = async (e) => {
    e.preventDefault();
    try {
      await api.post('/hr/staff', staffForm);
      toast.success('Staff member added');
      setStaffOpen(false);
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  if (loading || !data) return <LoadingSpinner />;

  return (
    <div>
      <PageHeader
        title="Staff & HR Payroll Management"
        subtitle="Departments, staff directory, salary structures, monthly payroll runs & branded PDF payslips"
        actions={
          <>
            {hasPermission('hr.write') && <button onClick={() => setStaffOpen(true)} className={btnSecondary}><Plus className="h-4 w-4" /> Add Staff</button>}
            {hasPermission('hr.payroll') && <button onClick={() => setPayrollOpen(true)} className={btnPrimary}><Play className="h-4 w-4" /> Run Monthly Payroll</button>}
          </>
        }
      />

      <Tabs active={tab} onChange={setTab} tabs={[{ id: 'staff', label: `Staff Directory (${data.staff.length})` }, { id: 'payslips', label: `Payslips (${data.payslips.length})` }]} />

      {tab === 'staff' ? (
        <Card>
          <DataTable
            data={data.staff}
            columns={[
              { header: 'Emp Code', accessor: 'employee_code' },
              { header: 'Name', accessor: 'full_name', sortable: true },
              { header: 'Department', accessor: 'department' },
              { header: 'Designation', accessor: 'designation' },
              { header: 'Joined', render: (r) => formatDateIN(r.joining_date) },
              { header: 'Net Salary / Mo', align: 'right', render: (r) => formatINR(r.net_monthly_salary) },
              { header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
            ]}
          />
        </Card>
      ) : (
        <Card title="Generated Payslips">
          <DataTable
            data={data.payslips}
            columns={[
              { header: 'Employee', accessor: 'staff_name' },
              { header: 'Period', render: (r) => `${String(r.month).padStart(2, '0')}-${r.year}` },
              { header: 'Gross', align: 'right', render: (r) => formatINR(r.gross_salary) },
              { header: 'Deductions', align: 'right', render: (r) => formatINR(r.total_deductions) },
              { header: 'Net Paid', align: 'right', render: (r) => <strong className="text-emerald-700">{formatINR(r.net_salary)}</strong> },
              { header: 'Status', render: (r) => <StatusBadge status={r.payment_status} /> },
              {
                header: 'PDF',
                render: (r) => (
                  <button onClick={() => api.downloadFile(`/hr/payslips/${r.id}/pdf`, `Payslip_${r.month}_${r.year}.pdf`, true)} className="inline-flex items-center gap-1 text-xs text-brand-700 hover:underline">
                    <FileText className="h-3.5 w-3.5" /> Payslip PDF
                  </button>
                ),
              },
            ]}
          />
        </Card>
      )}

      <Modal open={payrollOpen} onClose={() => setPayrollOpen(false)} title="Run Monthly Payroll">
        <form onSubmit={runPayroll} className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <input type="number" min="1" max="12" required value={payForm.month} onChange={(e) => setPayForm({ ...payForm, month: e.target.value })} className={inputCls} placeholder="Month (1-12)" />
            <input type="number" min="2020" max="2035" required value={payForm.year} onChange={(e) => setPayForm({ ...payForm, year: e.target.value })} className={inputCls} placeholder="Year" />
          </div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setPayrollOpen(false)} className={btnSecondary}>Cancel</button><button type="submit" className={btnPrimary}>Generate Payslips</button></div>
        </form>
      </Modal>

      <Modal open={staffOpen} onClose={() => setStaffOpen(false)} title="Register Staff Member">
        <form onSubmit={addStaff} className="space-y-3">
          <input required placeholder="Employee Code" value={staffForm.employee_code} onChange={(e) => setStaffForm({ ...staffForm, employee_code: e.target.value })} className={inputCls} />
          <input required placeholder="Full Name" value={staffForm.full_name} onChange={(e) => setStaffForm({ ...staffForm, full_name: e.target.value })} className={inputCls} />
          <input required type="email" placeholder="Email" value={staffForm.email} onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })} className={inputCls} />
          <input required placeholder="Phone" value={staffForm.phone} onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })} className={inputCls} />
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setStaffOpen(false)} className={btnSecondary}>Cancel</button><button type="submit" className={btnPrimary}>Save Staff</button></div>
        </form>
      </Modal>
    </div>
  );
}
