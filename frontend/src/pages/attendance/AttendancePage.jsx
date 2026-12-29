import React, { useEffect, useState } from 'react';
import { CheckCheck, Save, Check, X } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatDateIN, todayISO } from '../../utils/format';
import { Card, DataTable, LoadingSpinner, PageHeader, StatusBadge, Tabs, btnPrimary, btnSecondary, inputCls } from '../../components/ui/Primitives';

export default function AttendancePage() {
  const { selectedYearId, hasPermission } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState('students');
  const [classes, setClasses] = useState([]);
  const [classId, setClassId] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [attDate, setAttDate] = useState(todayISO());
  const [roster, setRoster] = useState([]);
  const [staffRoster, setStaffRoster] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [corrections, setCorrections] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/academics/classes').then((cls) => {
      setClasses(cls);
      if (cls.length) {
        setClassId(cls[0].id);
        setSectionId(cls[0].sections?.[0]?.id || '');
      }
    });
  }, []);

  const loadTabData = async () => {
    setLoading(true);
    try {
      if (tab === 'students' && classId && sectionId) {
        const list = await api.get(`/attendance/students?class_id=${classId}&section_id=${sectionId}&attendance_date=${attDate}&academic_year_id=${selectedYearId}`);
        setRoster(list.map((r) => ({ ...r, status: r.status === 'unmarked' ? 'present' : r.status })));
      }
      if (tab === 'staff') {
        const list = await api.get(`/attendance/staff?attendance_date=${attDate}`);
        setStaffRoster(list.map((r) => ({ ...r, status: r.status === 'unmarked' ? 'present' : r.status })));
      }
      if (tab === 'leaves') setLeaves(await api.get('/attendance/leaves'));
      if (tab === 'corrections') setCorrections(await api.get('/attendance/corrections'));
      if (tab === 'analytics') setAnalytics(await api.get('/attendance/analytics?days=30'));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTabData();
  }, [tab, classId, sectionId, attDate, selectedYearId]);

  const saveStudentAttendance = async () => {
    try {
      const res = await api.post('/attendance/students/mark', {
        academic_year_id: selectedYearId,
        class_id: classId,
        section_id: sectionId,
        attendance_date: attDate,
        entries: roster.map((r) => ({ student_id: r.student_id, status: r.status, remarks: r.remarks || '' })),
      });
      toast.success(`Saved attendance for ${res.marked_count} student(s). ${res.absent_alerts_queued} absence alert(s) notified.`);
      loadTabData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const saveStaffAttendance = async () => {
    try {
      await api.post('/attendance/staff/mark', {
        attendance_date: attDate,
        entries: staffRoster.map((s) => ({ staff_id: s.staff_id, status: s.status, check_in_time: s.check_in_time, check_out_time: s.check_out_time })),
      });
      toast.success('Staff attendance saved');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const decideLeave = async (id, status) => {
    try {
      await api.post(`/attendance/leaves/${id}/decision`, { status });
      toast.success(`Leave ${status}`);
      loadTabData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const activeCls = classes.find((c) => c.id === classId);

  return (
    <div>
      <PageHeader
        title="Attendance & Leave Management"
        subtitle="Class-wise daily attendance marking, audited corrections, staff attendance, leaves & graphical reports"
      />

      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'students', label: 'Student Daily Attendance' },
          { id: 'staff', label: 'Teacher & Staff Attendance' },
          { id: 'leaves', label: 'Leave Requests & Approvals' },
          { id: 'corrections', label: 'Attendance Corrections Audit' },
          { id: 'analytics', label: 'Graphical Attendance Reports' },
        ]}
      />

      {tab === 'students' && (
        <Card>
          <div className="flex flex-wrap items-end gap-3 mb-4 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <label className="text-xs font-medium block mb-1">Class</label>
              <select value={classId} onChange={(e) => { const c = classes.find((x) => x.id === e.target.value); setClassId(e.target.value); setSectionId(c?.sections?.[0]?.id || ''); }} className={inputCls}>
                {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Section</label>
              <select value={sectionId} onChange={(e) => setSectionId(e.target.value)} className={inputCls}>
                {(activeCls?.sections || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Date</label>
              <input type="date" value={attDate} onChange={(e) => setAttDate(e.target.value)} className={inputCls} />
            </div>
            {hasPermission('attendance.mark') && (
              <div className="flex gap-2 ml-auto">
                <button type="button" onClick={() => setRoster((r) => r.map((x) => ({ ...x, status: 'present' })))} className={btnSecondary}>
                  <CheckCheck className="h-4 w-4" /> Mark All Present
                </button>
                <button type="button" onClick={saveStudentAttendance} className={btnPrimary}>
                  <Save className="h-4 w-4" /> Save Attendance
                </button>
              </div>
            )}
          </div>

          {loading ? (
            <LoadingSpinner />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 dark:bg-slate-800 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Roll</th>
                    <th className="px-4 py-2.5">Adm No</th>
                    <th className="px-4 py-2.5">Student Name</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {roster.map((r, idx) => (
                    <tr key={r.student_id}>
                      <td className="px-4 py-2 tabular-nums">{r.roll_number || '-'}</td>
                      <td className="px-4 py-2 font-mono text-xs">{r.admission_number}</td>
                      <td className="px-4 py-2 font-medium">{r.student_name}</td>
                      <td className="px-4 py-2">
                        <div className="flex flex-wrap gap-1.5">
                          {['present', 'absent', 'late', 'half_day', 'on_leave'].map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => setRoster((prev) => prev.map((x, i) => (i === idx ? { ...x, status: st } : x)))}
                              className={`rounded px-2.5 py-1 text-xs font-medium capitalize border transition-colors ${
                                r.status === st
                                  ? st === 'present'
                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                    : st === 'absent'
                                    ? 'bg-red-600 text-white border-red-600'
                                    : 'bg-amber-500 text-white border-amber-500'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {st.replace('_', ' ')}
                            </button>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-2">
                        <input
                          value={r.remarks || ''}
                          onChange={(e) => setRoster((prev) => prev.map((x, i) => (i === idx ? { ...x, remarks: e.target.value } : x)))}
                          placeholder="Optional note"
                          className="w-full rounded border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1 text-xs"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === 'staff' && (
        <Card
          title="Teacher & Staff Attendance"
          action={
            <div className="flex items-center gap-2">
              <input type="date" value={attDate} onChange={(e) => setAttDate(e.target.value)} className="rounded border border-slate-200 dark:border-slate-700 px-2 py-1 text-xs" />
              {hasPermission('attendance.mark') && <button onClick={saveStaffAttendance} className={btnPrimary}><Save className="h-4 w-4" /> Save</button>}
            </div>
          }
        >
          <DataTable
            data={staffRoster}
            columns={[
              { header: 'Emp Code', accessor: 'employee_code' },
              { header: 'Name', accessor: 'full_name' },
              { header: 'Role', accessor: 'is_teaching', render: (r) => (r.is_teaching ? 'Teaching' : 'Non-Teaching') },
              {
                header: 'Status',
                render: (r) => (
                  <select
                    value={r.status}
                    onChange={(e) => setStaffRoster((prev) => prev.map((x) => (x.staff_id === r.staff_id ? { ...x, status: e.target.value } : x)))}
                    className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs"
                  >
                    {['present', 'absent', 'late', 'half_day', 'on_leave'].map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                ),
              },
            ]}
          />
        </Card>
      )}

      {tab === 'leaves' && (
        <Card title="Leave Requests & Approvals">
          <DataTable
            data={leaves}
            columns={[
              { header: 'Applicant', accessor: 'applicant_name' },
              { header: 'Category', accessor: 'requester_type' },
              { header: 'Type', accessor: 'leave_type' },
              { header: 'Period', render: (r) => `${formatDateIN(r.start_date)} → ${formatDateIN(r.end_date)}` },
              { header: 'Reason', accessor: 'reason' },
              { header: 'Status', accessor: 'status', render: (r) => <StatusBadge status={r.status} /> },
              {
                header: 'Action',
                render: (r) =>
                  r.status === 'pending' && hasPermission('attendance.leaves.approve') ? (
                    <div className="flex gap-1.5">
                      <button onClick={() => decideLeave(r.id, 'approved')} className="rounded bg-emerald-600 p-1 text-white hover:bg-emerald-700" title="Approve"><Check className="h-3.5 w-3.5" /></button>
                      <button onClick={() => decideLeave(r.id, 'rejected')} className="rounded bg-red-600 p-1 text-white hover:bg-red-700" title="Reject"><X className="h-3.5 w-3.5" /></button>
                    </div>
                  ) : (
                    '-'
                  ),
              },
            ]}
          />
        </Card>
      )}

      {tab === 'corrections' && (
        <Card title="Audited Attendance Correction History">
          <DataTable
            data={corrections}
            columns={[
              { header: 'Student', accessor: 'student_name' },
              { header: 'Date', accessor: 'attendance_date', render: (r) => formatDateIN(r.attendance_date) },
              { header: 'Previous', accessor: 'old_status', render: (r) => <StatusBadge status={r.old_status} /> },
              { header: 'Corrected To', accessor: 'new_status', render: (r) => <StatusBadge status={r.new_status} /> },
              { header: 'Reason', accessor: 'reason' },
            ]}
          />
        </Card>
      )}

      {tab === 'analytics' && analytics && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card title="Daily Attendance Trend (Last 14 Days)">
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.daily_trend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="present" name="Present" fill="#0E6B47" stackId="a" />
                  <Bar dataKey="late" name="Late" fill="#D97706" stackId="a" />
                  <Bar dataKey="absent" name="Absent" fill="#DC2626" stackId="a" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <Card title="Class-wise Attendance % (30 Days)">
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.class_wise}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="class_name" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v) => `${v}%`} />
                  <Bar dataKey="attendance_percent" name="Attendance %" fill="#0F2942" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
