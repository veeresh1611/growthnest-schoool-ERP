import React, { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatDateIN, todayISO } from '../../utils/format';
import { Card, DataTable, LoadingSpinner, Modal, PageHeader, StatusBadge, Tabs, btnPrimary, btnSecondary, inputCls } from '../../components/ui/Primitives';

const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function TeachersPage() {
  const { user, hasPermission } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState(user?.role === 'teacher' ? 'workspace' : 'directory');
  const [teachers, setTeachers] = useState([]);
  const [workspace, setWorkspace] = useState(null);
  const [loading, setLoading] = useState(true);
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState({
    employee_code: '', full_name: '', email: '', phone: '', joining_date: todayISO(),
    qualification: '', specialization: '', experience_years: 2, create_login: true, login_password: 'Teacher@123',
  });

  const load = async () => {
    setLoading(true);
    try {
      const [tList, ws] = await Promise.all([api.get('/teachers'), api.get('/teachers/me/workspace')]);
      setTeachers(tList);
      setWorkspace(ws);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await api.post('/teachers', form);
      toast.success('Teacher registered successfully');
      setAddOpen(false);
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div>
      <PageHeader
        title="Teacher Management"
        subtitle="Faculty directory, subject/class assignments, teacher timetable & self-service workspace"
        actions={hasPermission('teachers.write') && <button onClick={() => setAddOpen(true)} className={btnPrimary}><Plus className="h-4 w-4" /> Register Teacher</button>}
      />

      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'directory', label: `Teacher Directory (${teachers.length})` },
          { id: 'workspace', label: 'My Teacher Workspace' },
        ]}
      />

      {loading ? (
        <LoadingSpinner />
      ) : tab === 'directory' ? (
        <Card>
          <DataTable
            data={teachers}
            searchPlaceholder="Search teachers by name, code, specialization..."
            columns={[
              { header: 'Emp Code', accessor: 'employee_code', sortable: true },
              { header: 'Full Name', accessor: 'full_name', sortable: true, render: (r) => <span className="font-medium text-slate-900 dark:text-white">{r.full_name}</span> },
              { header: 'Email / Phone', accessor: 'email', render: (r) => <div><p className="text-xs">{r.email}</p><p className="text-[11px] text-slate-500">{r.phone}</p></div> },
              { header: 'Qualification', accessor: 'qualification' },
              { header: 'Specialization', accessor: 'specialization' },
              { header: 'Exp (Yrs)', accessor: 'experience_years', align: 'right' },
              { header: 'Joined', accessor: 'joining_date', render: (r) => formatDateIN(r.joining_date) },
              { header: 'Status', accessor: 'status', render: (r) => <StatusBadge status={r.status} /> },
            ]}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card title="Assigned Classes & Subjects" subtitle={workspace?.profile ? `${workspace.profile.full_name} (${workspace.profile.employee_code})` : 'Sign in as a teacher to view personal assignments'}>
            <DataTable
              data={workspace?.assigned_subjects || []}
              columns={[
                { header: 'Class', accessor: 'class_name' },
                { header: 'Section', accessor: 'section_name' },
                { header: 'Subject', accessor: 'subject_name' },
                { header: 'Periods/Wk', accessor: 'periods_per_week', align: 'right' },
              ]}
            />
          </Card>
          <Card title="My Teaching Timetable">
            <DataTable
              data={workspace?.timetable || []}
              columns={[
                { header: 'Day', accessor: 'day_of_week', render: (r) => DAYS[r.day_of_week] || r.day_of_week },
                { header: 'Period', accessor: 'period_name' },
                { header: 'Time', accessor: 'start_time' },
                { header: 'Class', accessor: 'class_name', render: (r) => `${r.class_name}-${r.section_name}` },
                { header: 'Subject', accessor: 'subject_name' },
              ]}
            />
          </Card>
        </div>
      )}

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Register New Teacher">
        <form onSubmit={handleCreate} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder="Employee Code (e.g. SPS-T09)" value={form.employee_code} onChange={(e) => setForm({ ...form, employee_code: e.target.value })} className={inputCls} />
            <input required placeholder="Full Name *" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className={inputCls} />
            <input required type="email" placeholder="Email *" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls} />
            <input required placeholder="Phone *" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputCls} />
            <input placeholder="Qualification (e.g. M.Sc., B.Ed.)" value={form.qualification} onChange={(e) => setForm({ ...form, qualification: e.target.value })} className={inputCls} />
            <input placeholder="Specialization" value={form.specialization} onChange={(e) => setForm({ ...form, specialization: e.target.value })} className={inputCls} />
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={form.create_login} onChange={(e) => setForm({ ...form, create_login: e.target.checked })} />
            Create ERP teacher portal login (Default password: Teacher@123)
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAddOpen(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>Register Teacher</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
