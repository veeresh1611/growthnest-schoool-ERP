import React, { useEffect, useState } from 'react';
import { FileText, GraduationCap } from 'lucide-react';
import { api } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { formatINR } from '../../utils/format';
import { Card, LoadingSpinner, PageHeader, StatCard, StatusBadge, Tabs, btnPrimary } from '../../components/ui/Primitives';

const DAYS = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function StudentPortalPage() {
  const toast = useToast();
  const [bundle, setBundle] = useState(null);
  const [tab, setTab] = useState('academics');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/portal/student/me/overview')
      .then(setBundle)
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading || !bundle) return <LoadingSpinner label="Loading Student Portal..." />;
  const feeAcc = bundle.fees?.accounts?.[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome, ${bundle.student.full_name}`}
        subtitle={`${bundle.student.class_section} · Admission No: ${bundle.student.admission_number} · Roll: ${bundle.student.roll_number}`}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Attendance" value={`${bundle.attendance.percentage}%`} subtext={`${bundle.attendance.present_days}/${bundle.attendance.total_days} days present`} icon={GraduationCap} accent="emerald" />
        <StatCard label="Latest Result" value={bundle.exam_results[0] ? `${bundle.exam_results[0].percentage}%` : 'N/A'} subtext={bundle.exam_results[0] ? `Grade ${bundle.exam_results[0].grade}` : 'No published exams'} accent="brand" />
        <StatCard label="Homework Due" value={bundle.homework.length} subtext="Active class assignments" accent="blue" />
        <StatCard label="Fee Status" value={bundle.fees ? formatINR(feeAcc?.balance_amount || 0) : 'Hidden by Policy'} subtext={bundle.fees ? `Status: ${feeAcc?.status || 'Paid'}` : 'Contact Accounts Office'} accent="amber" />
      </div>

      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'academics', label: 'Homework & Study Materials' },
          { id: 'results', label: 'Results & Report Cards' },
          { id: 'timetable', label: 'Timetable & Calendar' },
          { id: 'attendance', label: 'My Attendance' },
        ]}
      />

      {tab === 'academics' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card title="Homework Assignments">
            <div className="space-y-2.5">
              {bundle.homework.map((h) => (
                <div key={h.id} className="rounded border border-slate-200 dark:border-slate-800 p-3 text-xs">
                  <div className="flex justify-between font-semibold"><span>{h.title}</span><span className="text-brand-700">{h.subject}</span></div>
                  <p className="text-slate-600 dark:text-slate-300 mt-1">{h.description}</p>
                  <p className="text-slate-400 mt-1">Due: {h.due_date}</p>
                </div>
              ))}
            </div>
          </Card>
          <Card title="Study Materials">
            <div className="space-y-2">
              {bundle.study_materials.map((m) => (
                <div key={m.id} className="rounded border border-slate-200 dark:border-slate-800 p-3 text-xs flex justify-between">
                  <div><p className="font-semibold">{m.title}</p><p className="text-slate-500">{m.subject} · {m.type}</p></div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {tab === 'results' && (
        <Card title="My Examination Results">
          <div className="space-y-2.5">
            {bundle.exam_results.map((r) => (
              <div key={r.examination_id} className="flex items-center justify-between rounded border border-slate-200 dark:border-slate-800 p-3.5 text-sm">
                <div>
                  <p className="font-semibold">{r.examination_name}</p>
                  <p className="text-xs text-slate-500 tabular-nums">{r.total_obtained}/{r.total_max} ({r.percentage}%) · Grade {r.grade}</p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={r.result_status} />
                  <button onClick={() => api.downloadFile(`/portal/student/me/report-card/${r.examination_id}/pdf`, 'ReportCard.pdf', true)} className={btnPrimary}>
                    <FileText className="h-3.5 w-3.5" /> Report Card PDF
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === 'timetable' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card title="Weekly Timetable">
            <div className="space-y-1.5 text-xs">
              {bundle.timetable.map((t, i) => (
                <div key={i} className="flex justify-between border-b border-slate-100 dark:border-slate-800 py-1.5">
                  <span className="font-medium">{DAYS[t.day_of_week]} · {t.period} ({t.time})</span>
                  <span className="text-brand-700 font-semibold">{t.subject}</span>
                </div>
              ))}
            </div>
          </Card>
          <Card title="Announcements & Academic Calendar">
            <div className="space-y-2.5 text-xs">
              {bundle.announcements.map((a) => (
                <div key={a.id} className="rounded bg-slate-50 dark:bg-slate-800/50 p-2.5">
                  <p className="font-semibold">{a.title}</p>
                  <p className="text-slate-500 mt-0.5">{a.content}</p>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {tab === 'attendance' && (
        <Card title="Attendance Log">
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
    </div>
  );
}
