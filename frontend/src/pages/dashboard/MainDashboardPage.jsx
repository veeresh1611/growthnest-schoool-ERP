import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  GraduationCap,
  BookOpen,
  UserCheck,
  UserX,
  IndianRupee,
  Wallet,
  AlertTriangle,
  Plus,
  CalendarCheck,
  Award,
  Megaphone,
  Receipt,
  CalendarDays,
  Clock,
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  LineChart,
  Line,
} from 'recharts';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatINR } from '../../utils/format';
import { Card, EmptyState, LoadingSpinner, StatCard, StatusBadge } from '../../components/ui/Primitives';
import FeeReceiptModal from '../../components/print/FeeReceiptModal';

const FEE_COLORS = ['#0E6B47', '#D97706'];
const ATT_COLORS = ['#0E6B47', '#DC2626', '#D97706', '#2563EB'];
const MODE_COLORS = ['#0F2942', '#0E6B47', '#C88B18', '#2563EB', '#64748B'];
const SUBJECT_COLORS = ['#0F2942', '#0E6B47', '#C88B18', '#2563EB', '#7C3AED'];

export default function MainDashboardPage() {
  const { user, selectedYearId, hasPermission } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [periodMode, setPeriodMode] = useState('academic_year');
  const [loading, setLoading] = useState(true);
  const [activeReceipt, setActiveReceipt] = useState(null);

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ period_mode: periodMode });
      if (selectedYearId) qs.set('academic_year_id', selectedYearId);
      const res = await api.get(`/dashboard/overview?${qs.toString()}`);
      setData(res);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, [selectedYearId, periodMode]);

  const openReceipt = async (paymentId) => {
    try {
      const r = await api.get(`/fees/receipts/${paymentId}`);
      setActiveReceipt(r);
    } catch (err) {
      toast.error(err.message);
    }
  };

  if (loading || !data) return <LoadingSpinner label="Computing real-time school analytics..." />;

  const { meta, kpis, charts, widgets, can_view_fees } = data;

  const quickActions = [
    { label: 'Add Student', icon: Plus, path: '/students?action=new', perm: 'students.write' },
    { label: 'Collect Fee', icon: IndianRupee, path: '/fees?tab=collect', perm: 'fees.collect' },
    { label: 'Mark Attendance', icon: CalendarCheck, path: '/attendance', perm: 'attendance.mark' },
    { label: 'Add Teacher', icon: GraduationCap, path: '/teachers?action=new', perm: 'teachers.write' },
    { label: 'Exams & Results', icon: Award, path: '/exams', perm: 'exams.read' },
    { label: 'Announcement', icon: Megaphone, path: '/communication', perm: 'communication.write' },
  ].filter((a) => !a.perm || hasPermission(a.perm));

  return (
    <div className="space-y-6">
      {/* Top Executive Welcome Header */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-brand-700 dark:text-brand-400">
              Welcome back, {user?.full_name}
            </p>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white mt-0.5">
              {meta.school_name}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Board: <strong className="text-slate-700 dark:text-slate-200">{meta.board_type}</strong> · Academic Year:{' '}
              <strong className="text-slate-700 dark:text-slate-200">{meta.academic_year}</strong> · Date:{' '}
              <strong className="text-slate-700 dark:text-slate-200 tabular-nums">{meta.current_date}</strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {quickActions.map((qa) => {
              const Icon = qa.icon;
              return (
                <button
                  key={qa.label}
                  onClick={() => navigate(qa.path)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-brand-600 hover:bg-brand-50 dark:hover:bg-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors"
                >
                  <Icon className="h-3.5 w-3.5 text-brand-700 dark:text-brand-400" />
                  {qa.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* KPI Stat Cards (Fee cards strictly restricted to Super Admin, School Admin & Accountant) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Total Active Students"
          value={kpis.total_students.toLocaleString('en-IN')}
          subtext={`Across ${kpis.total_classes} classes`}
          icon={Users}
          accent="brand"
          onClick={() => navigate('/students')}
        />
        <StatCard
          label="Total Teachers"
          value={kpis.total_teachers.toLocaleString('en-IN')}
          subtext="Active teaching faculty"
          icon={GraduationCap}
          accent="navy"
          onClick={() => navigate('/teachers')}
        />
        <StatCard
          label="Total Classes"
          value={kpis.total_classes}
          subtext={`AY ${meta.academic_year} structure`}
          icon={BookOpen}
          accent="blue"
          onClick={() => navigate('/academics')}
        />
        <StatCard
          label="Present Students"
          value={kpis.present_today}
          subtext={`${kpis.attendance_rate_today}% on ${meta.attendance_date}`}
          icon={UserCheck}
          accent="emerald"
          onClick={() => navigate('/attendance')}
        />
        <StatCard
          label="Absent Students"
          value={kpis.absent_today}
          subtext={`${kpis.late_today} late · ${kpis.on_leave_today} on leave`}
          icon={UserX}
          accent="red"
          onClick={() => navigate('/attendance')}
        />
        {can_view_fees && (
          <>
            <StatCard
              label="Total Fees Expected"
              value={formatINR(kpis.total_fees_expected)}
              subtext="Net billed after concessions"
              icon={IndianRupee}
              accent="navy"
              onClick={() => navigate('/fees')}
            />
            <StatCard
              label="Fees Collected"
              value={formatINR(kpis.fees_collected)}
              subtext={`${kpis.fee_collection_percent}% collected · Today ${formatINR(kpis.today_collection)}`}
              icon={Wallet}
              accent="emerald"
              onClick={() => navigate('/fees?tab=payments')}
            />
            <StatCard
              label="Fees Outstanding"
              value={formatINR(kpis.fees_outstanding)}
              subtext={`This month: ${formatINR(kpis.this_month_collection)}`}
              icon={AlertTriangle}
              accent="amber"
              onClick={() => navigate('/fees?tab=defaulters')}
            />
          </>
        )}
      </div>

      {/* ROW 1 OF CHARTS: Fee Analytics (Only visible to Super Admin, School Admin & Accountant) */}
      {can_view_fees && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Card
            className="lg:col-span-5"
            title="Fee Collection vs Outstanding"
            subtitle={`Expected: ${formatINR(kpis.total_fees_expected)}`}
          >
            {kpis.total_fees_expected > 0 ? (
              <div className="relative h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={charts.fee_collection_vs_outstanding}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="48%"
                      innerRadius={70}
                      outerRadius={98}
                      paddingAngle={3}
                    >
                      {charts.fee_collection_vs_outstanding.map((_, idx) => (
                        <Cell key={idx} fill={FEE_COLORS[idx % FEE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val) => formatINR(val)} />
                    <Legend verticalAlign="bottom" height={30} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-7">
                  <span className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                    {kpis.fee_collection_percent}%
                  </span>
                  <span className="text-[11px] text-slate-500">Collected</span>
                </div>
              </div>
            ) : (
              <EmptyState title="No fee data yet" description="Assign fee structures to students to track collection." />
            )}
          </Card>

          <Card
            className="lg:col-span-7"
            title="Monthly Fee Collection vs Due"
            subtitle={periodMode === 'academic_year' ? 'Indian Academic Year (Apr – Mar)' : 'Calendar Year (Jan – Dec)'}
            action={
              <select
                value={periodMode}
                onChange={(e) => setPeriodMode(e.target.value)}
                className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs"
              >
                <option value="academic_year">Academic Year (Apr–Mar)</option>
                <option value="calendar_year">Calendar Year (Jan–Dec)</option>
              </select>
            }
          >
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.monthly_fee_collection}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} />
                  <Tooltip formatter={(val) => formatINR(val)} />
                  <Legend />
                  <Bar dataKey="collected" name="Collected (₹)" fill="#0E6B47" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="due" name="Avg Monthly Target (₹)" fill="#CBD5E1" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>
      )}

      {/* ROW 2 OF CHARTS: Attendance + Student Strength (+ Payment Mode for Fee-Authorized Roles) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className={can_view_fees ? 'lg:col-span-4' : 'lg:col-span-6'} title="Attendance Analytics (30 Days)" subtitle="Present, Absent, Late & Leave distribution">
          {charts.attendance_analytics.length > 0 ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={charts.attendance_analytics} dataKey="value" nameKey="name" cx="50%" cy="46%" innerRadius={52} outerRadius={80} paddingAngle={2}>
                    {charts.attendance_analytics.map((_, idx) => (
                      <Cell key={idx} fill={ATT_COLORS[idx % ATT_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend verticalAlign="bottom" height={28} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No attendance recorded" />
          )}
        </Card>

        <Card className={can_view_fees ? 'lg:col-span-4' : 'lg:col-span-6'} title="Student Strength by Class" subtitle="Active enrolled students per class">
          {charts.student_strength.length > 0 ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.student_strength}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="class_name" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="students" name="Students" fill="#0F2942" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No enrollments yet" />
          )}
        </Card>

        {can_view_fees && (
          <Card className="lg:col-span-4" title="Payment Mode Distribution" subtitle="Cash, UPI, Bank Transfer & Online">
            {charts.payment_mode_distribution.length > 0 ? (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={charts.payment_mode_distribution} dataKey="value" nameKey="name" cx="50%" cy="46%" outerRadius={80}>
                      {charts.payment_mode_distribution.map((_, idx) => (
                        <Cell key={idx} fill={MODE_COLORS[idx % MODE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val) => formatINR(val)} />
                    <Legend verticalAlign="bottom" height={28} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <EmptyState title="No fee payments yet" />
            )}
          </Card>
        )}
      </div>

      {/* ROW 3 OF CHARTS: Chart 5 (Exam Performance Grouped Bar) + Chart 6 (Admission Trends Line) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-7" title="Examination Performance" subtitle="Average percentage across classes & subjects">
          {charts.exam_performance.length > 0 ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.exam_performance}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="class_name" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                  <Tooltip formatter={(v) => `${v}%`} />
                  <Legend />
                  {(charts.exam_subjects || []).slice(0, 4).map((sub, idx) => (
                    <Bar key={sub} dataKey={sub} fill={SUBJECT_COLORS[idx % SUBJECT_COLORS.length]} radius={[2, 2, 0, 0]} />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No examination marks published yet" />
          )}
        </Card>

        <Card className="lg:col-span-5" title="Admission Trends" subtitle="Monthly student admissions">
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={charts.admission_trends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Line type="monotone" dataKey="admissions" name="Admissions" stroke="#C88B18" strokeWidth={2.5} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* OPERATIONAL TABLES & ALERTS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Recent Fee Transactions & Defaulters (Fee-Authorized Roles Only) */}
        {can_view_fees && (
          <>
            <Card
              className="lg:col-span-6"
              title="Recent Fee Transactions"
              subtitle="Click receipt to view/print branded copy"
              action={<button onClick={() => navigate('/fees?tab=payments')} className="text-xs font-medium text-brand-700 hover:underline">View All</button>}
              noPadding
            >
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {widgets.recent_transactions.length === 0 ? (
                  <EmptyState title="No recent transactions" />
                ) : (
                  widgets.recent_transactions.map((t) => (
                    <div key={t.id} className="flex items-center justify-between px-5 py-3 text-sm hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <div>
                        <p className="font-medium text-slate-900 dark:text-white">{t.student_name}</p>
                        <p className="text-xs text-slate-500 tabular-nums">{t.receipt_number} · {t.date} · {t.payment_mode.toUpperCase()}</p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">{formatINR(t.amount)}</span>
                        {hasPermission('fees.read') && (
                          <button onClick={() => openReceipt(t.id)} className="text-slate-400 hover:text-brand-700" title="Print / View Receipt">
                            <Receipt className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>

            <Card
              className="lg:col-span-6"
              title="Outstanding Fee Defaulters"
              subtitle="Highest unpaid balances"
              action={<button onClick={() => navigate('/fees?tab=defaulters')} className="text-xs font-medium text-brand-700 hover:underline">Manage</button>}
              noPadding
            >
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {widgets.fee_defaulters.length === 0 ? (
                  <EmptyState title="No fee defaulters" description="All student accounts are settled." />
                ) : (
                  widgets.fee_defaulters.slice(0, 6).map((d) => (
                    <div key={d.account_id} className="flex items-center justify-between px-5 py-3 text-sm">
                      <div>
                        <p className="font-medium text-slate-900 dark:text-white">{d.student_name} <span className="text-xs text-slate-400">({d.class_section})</span></p>
                        <p className="text-xs text-slate-500">{d.admission_number} · {d.parent_phone}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-semibold text-red-600 dark:text-red-400 tabular-nums">{formatINR(d.balance_amount)}</p>
                        <p className="text-[11px] text-slate-500">{d.days_overdue > 0 ? `${d.days_overdue} days overdue` : `Due ${d.due_date}`}</p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>
          </>
        )}

        {/* Low Attendance + Recent Admissions */}
        <Card className="lg:col-span-4" title="Low Attendance Alerts" subtitle="Below minimum school threshold">
          {widgets.low_attendance_students.length === 0 ? (
            <EmptyState title="All students above threshold" />
          ) : (
            <div className="space-y-2.5">
              {widgets.low_attendance_students.map((s) => (
                <div key={s.student_id} onClick={() => navigate(`/students/${s.student_id}`)} className="flex items-center justify-between rounded-md border border-slate-100 dark:border-slate-800 p-2.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                  <div>
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">{s.student_name}</p>
                    <p className="text-[11px] text-slate-500">{s.class_section}</p>
                  </div>
                  <span className="text-xs font-bold text-red-600 tabular-nums">{s.attendance_percent}%</span>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Upcoming Exams & Events */}
        <Card className="lg:col-span-4" title="Upcoming Exams & Events">
          <div className="space-y-2.5">
            {widgets.upcoming_examinations.slice(0, 2).map((ex) => (
              <div key={ex.id} className="flex items-start gap-2.5 rounded-md bg-brand-50/60 dark:bg-brand-950/30 p-2.5 text-xs">
                <Award className="h-4 w-4 text-brand-700 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p className="font-semibold text-slate-900 dark:text-white">{ex.name}</p>
                  <p className="text-slate-500 tabular-nums">{ex.start_date} to {ex.end_date}</p>
                </div>
                <StatusBadge status={ex.status} />
              </div>
            ))}
            {widgets.upcoming_events.slice(0, 4).map((ev) => (
              <div key={ev.id} className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0">
                <span className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                  <CalendarDays className="h-3.5 w-3.5 text-slate-400" />
                  {ev.title}
                </span>
                <span className="text-slate-500 tabular-nums">{ev.start_date}</span>
              </div>
            ))}
          </div>
        </Card>

        {/* Pending Leaves & Announcements */}
        <Card className="lg:col-span-4" title="Announcements & Pending Leaves">
          <div className="space-y-3">
            {widgets.pending_leaves.length > 0 && (
              <div className="rounded-md border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/30 p-3">
                <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5" /> {widgets.pending_leaves.length} Pending Leave Request(s)
                </p>
                <button onClick={() => navigate('/attendance?tab=leaves')} className="text-xs font-medium text-brand-700 hover:underline mt-1">
                  Review & Approve →
                </button>
              </div>
            )}
            {widgets.announcements.slice(0, 3).map((a) => (
              <div key={a.id} className="border-b border-slate-100 dark:border-slate-800 pb-2.5 last:border-0">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">{a.title}</p>
                  <StatusBadge status={a.priority} />
                </div>
                <p className="text-xs text-slate-500 mt-1 line-clamp-2">{a.content}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <FeeReceiptModal receipt={activeReceipt} onClose={() => setActiveReceipt(null)} />
    </div>
  );
}
