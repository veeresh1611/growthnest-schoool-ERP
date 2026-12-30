import React, { useEffect, useState } from 'react';
import { Users, Send, Phone, Mail, FileText } from 'lucide-react';
import { api } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { todayISO } from '../../utils/format';
import { Card, LoadingSpinner, Modal, PageHeader, StatCard, StatusBadge, Tabs, btnPrimary, btnSecondary, inputCls } from '../../components/ui/Primitives';

const DAYS = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function ParentPortalPage() {
  const toast = useToast();
  const [children, setChildren] = useState([]);
  const [selectedChildId, setSelectedChildId] = useState('');
  const [bundle, setBundle] = useState(null);
  const [tab, setTab] = useState('results');
  const [loading, setLoading] = useState(true);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveForm, setLeaveForm] = useState({ leave_type: 'Sick Leave', start_date: todayISO(), end_date: todayISO(), reason: '' });

  useEffect(() => {
    api
      .get('/portal/parent/children')
      .then((list) => {
        setChildren(list);
        if (list.length) setSelectedChildId(list[0].student_id);
        else setLoading(false);
      })
      .catch((err) => {
        toast.error(err.message);
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    if (!selectedChildId) return;
    setLoading(true);
    api
      .get(`/portal/parent/children/${selectedChildId}/overview`)
      .then(setBundle)
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, [selectedChildId]);

  const submitLeave = async (e) => {
    e.preventDefault();
    try {
      await api.post('/portal/parent/leave-requests', { student_id: selectedChildId, ...leaveForm });
      toast.success('Leave request submitted to class teacher');
      setLeaveOpen(false);
      setLeaveForm({ leave_type: 'Sick Leave', start_date: todayISO(), end_date: todayISO(), reason: '' });
    } catch (err) {
      toast.error(err.message);
    }
  };

  if (loading && !bundle) return <LoadingSpinner label="Loading Parent Portal..." />;
  if (!bundle) return <Card title="Parent Portal">No linked children found for your account.</Card>;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Parent Portal"
        subtitle="Verified family view — strictly scoped to your linked children"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {children.length > 0 && (
              <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1">
                {children.map((c) => (
                  <button
                    key={c.student_id}
                    onClick={() => setSelectedChildId(c.student_id)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      selectedChildId === c.student_id ? 'bg-brand-700 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {c.full_name}
                  </button>
                ))}
              </div>
            )}
            <button onClick={() => setLeaveOpen(true)} className={btnPrimary}><Send className="h-4 w-4" /> Submit Leave Request</button>
          </div>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard label="Student" value={bundle.student.full_name} subtext={`${bundle.student.class_section} · ${bundle.student.admission_number}`} icon={Users} accent="brand" />
        <StatCard label="Attendance Rate" value={`${bundle.attendance.percentage}%`} subtext={`${bundle.attendance.present_days} / ${bundle.attendance.total_days} recorded days`} accent="emerald" />
        <StatCard label="Latest Exam Result" value={bundle.exam_results[0] ? `${bundle.exam_results[0].percentage}% (${bundle.exam_results[0].grade})` : 'N/A'} subtext={bundle.exam_results[0]?.examination_name || 'No published results'} accent="blue" />
      </div>

      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'results', label: 'Report Cards & Exams' },
          { id: 'attendance', label: 'Attendance History' },
          { id: 'timetable', label: 'Class Timetable' },
          { id: 'school', label: 'Announcements, Calendar & Contact' },
        ]}
      />

      {tab === 'results' && (
        <Card title="Published Examination Results">
          <div className="space-y-2.5">
            {bundle.exam_results.map((r) => (
              <div key={r.examination_id} className="flex items-center justify-between rounded border border-slate-200 dark:border-slate-800 p-3.5 text-sm">
                <div>
                  <p className="font-semibold">{r.examination_name}</p>
                  <p className="text-xs text-slate-500 tabular-nums">Marks: {r.total_obtained}/{r.total_max} · Percentage: {r.percentage}% · Grade: {r.grade} · Rank #{r.rank_in_class || '-'}</p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={r.result_status} />
                  <button
                    onClick={() => api.downloadFile(`/portal/parent/children/${selectedChildId}/report-card/${r.examination_id}/pdf`, `ReportCard.pdf`, true)}
                    className={btnPrimary}
                  >
                    <FileText className="h-3.5 w-3.5" /> Report Card PDF
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === 'attendance' && (
        <Card title="Recent Attendance Records">
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2">
            {bundle.attendance.records.map((r, i) => (
              <div key={i} className="rounded border border-slate-200 dark:border-slate-800 p-2.5 text-xs flex justify-between items-center">
                <span className="tabular-nums">{r.date}</span>
                <StatusBadge status={r.status} />
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === 'timetable' && (
        <Card title="Class Timetable">
          <div className="space-y-1.5 text-xs">
            {bundle.timetable.map((t, i) => (
              <div key={i} className="flex justify-between border-b border-slate-100 dark:border-slate-800 py-1.5">
                <span className="font-medium">{DAYS[t.day_of_week]} · {t.period} ({t.time})</span>
                <span className="text-brand-700 font-semibold">{t.subject}</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === 'school' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <Card title="School Announcements">
            <div className="space-y-3">
              {bundle.announcements.map((a) => (
                <div key={a.id} className="border-b border-slate-100 dark:border-slate-800 pb-2 text-xs">
                  <p className="font-semibold">{a.title}</p>
                  <p className="text-slate-500 mt-0.5">{a.content}</p>
                </div>
              ))}
            </div>
          </Card>
          <Card title="Academic Calendar">
            <div className="space-y-2 text-xs">
              {bundle.calendar.map((c) => (
                <div key={c.id} className="flex justify-between border-b border-slate-100 dark:border-slate-800 py-1.5">
                  <span>{c.title}</span>
                  <span className="tabular-nums text-slate-500">{c.start_date}</span>
                </div>
              ))}
            </div>
          </Card>
          <Card title="Contact School Office">
            <div className="space-y-2.5 text-xs">
              <p className="font-semibold text-sm">{bundle.school_contact.name}</p>
              <p className="text-slate-500">{bundle.school_contact.address}</p>
              <p className="flex items-center gap-2"><Phone className="h-3.5 w-3.5 text-brand-700" /> {bundle.school_contact.phone}</p>
              <p className="flex items-center gap-2"><Mail className="h-3.5 w-3.5 text-brand-700" /> {bundle.school_contact.email}</p>
            </div>
          </Card>
        </div>
      )}

      <Modal open={leaveOpen} onClose={() => setLeaveOpen(false)} title={`Submit Leave Request for ${bundle.student.full_name}`}>
        <form onSubmit={submitLeave} className="space-y-3">
          <select value={leaveForm.leave_type} onChange={(e) => setLeaveForm({ ...leaveForm, leave_type: e.target.value })} className={inputCls}>
            <option>Sick Leave</option><option>Family Function</option><option>Emergency</option>
          </select>
          <div className="grid grid-cols-2 gap-2">
            <input type="date" required value={leaveForm.start_date} onChange={(e) => setLeaveForm({ ...leaveForm, start_date: e.target.value })} className={inputCls} />
            <input type="date" required value={leaveForm.end_date} onChange={(e) => setLeaveForm({ ...leaveForm, end_date: e.target.value })} className={inputCls} />
          </div>
          <textarea required rows={3} placeholder="Reason for leave *" value={leaveForm.reason} onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })} className={inputCls} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setLeaveOpen(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>Submit Request</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
