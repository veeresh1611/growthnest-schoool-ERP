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
  AlertCircle,
  CalendarDays,
  Award,
  Megaphone,
  Clock,
  CheckCircle2,
  XCircle,
  Settings,
  UserCog,
  FileText,
  ClipboardList,
  Receipt,
  TrendingDown,
  ShieldCheck,
  Layers,
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  LoadingSpinner,
  StatCard,
  btnOutline,
  btnPrimary,
} from '../../components/ui/Primitives';
import { formatINR, formatINRCompact, roleLabel } from '../../utils/format';

const FEE_COLORS = ['#0E4D2E', '#D97706'];
const ATT_COLORS = ['#0E4D2E', '#DC2626', '#D97706', '#2563EB'];
const MODE_COLORS = ['#0F2942', '#0E4D2E', '#C88B18', '#2563EB', '#64748B'];
const EXAM_BAR_COLORS = ['#0F2942', '#0E4D2E', '#C88B18', '#2563EB', '#7C3AED'];

export default function MainDashboardPage() {
  const { user, selectedYearId } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [periodMode, setPeriodMode] = useState('academic_year');

  const load = () => {
    setLoading(true);
    const qs = new URLSearchParams();
    if (selectedYearId) qs.set('academic_year_id', selectedYearId);
    qs.set('period_mode', periodMode);
    api
      .get(`/dashboard/overview?${qs.toString()}`)
      .then(setData)
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [selectedYearId, periodMode]);

  if (loading) return <LoadingSpinner label="Loading your role workspace..." />;
  if (!data) return <EmptyState title="Unable to load dashboard" description="Please refresh or verify your school session." />;

  const role = data.role || user?.role;

  if (role === 'teacher') {
    return <TeacherDashboard data={data} user={user} navigate={navigate} />;
  }
  if (role === 'accountant') {
    return (
      <AccountantDashboard
        data={data}
        user={user}
        navigate={navigate}
        periodMode={periodMode}
        setPeriodMode={setPeriodMode}
      />
    );
  }
  if (role === 'principal') {
    return (
      <PrincipalDashboard
        data={data}
        user={user}
        navigate={navigate}
        onReload={load}
        toast={toast}
      />
    );
  }
  return <SchoolAdminDashboard data={data} user={user} navigate={navigate} />;
}

/* ============================================================================
   1. SCHOOL ADMIN DASHBOARD — Configuration, Admissions, Staff & User Accounts
============================================================================ */
function SchoolAdminDashboard({ data, user, navigate }) {
  const { meta, kpis, charts, widgets, school_admin_summary: admin } = data;
  const usersByRole = Object.entries(admin?.users_by_role || {});

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4 shadow-card">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-brand-700 dark:text-brand-400">
            School Administration · {meta.board_type} · Academic Year {meta.academic_year} ({admin?.academic_year_start} – {admin?.academic_year_end})
          </p>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white mt-0.5">
            Welcome, {user?.full_name} — {meta.school_name}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Date: {meta.current_date} · Manage school configuration, admissions, staff accounts &amp; permissions
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => navigate('/students')} className={btnPrimary}><Users className="h-3.5 w-3.5" /> Admit Student</button>
          <button onClick={() => navigate('/staff')} className={btnOutline}><GraduationCap className="h-3.5 w-3.5" /> Staff &amp; HR</button>
          <button onClick={() => navigate('/settings?tab=users')} className={btnOutline}><UserCog className="h-3.5 w-3.5" /> User Accounts</button>
          <button onClick={() => navigate('/settings')} className={btnOutline}><Settings className="h-3.5 w-3.5" /> School Settings</button>
          <button onClick={() => navigate('/reports')} className={btnOutline}><FileText className="h-3.5 w-3.5" /> Reports</button>
        </div>
      </div>

      {/* Core KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Total Active Students"
          value={kpis.total_students}
          sub={`Enrolled in ${meta.academic_year}`}
          icon={Users}
          accent="brand"
          onClick={() => navigate('/students')}
        />
        <StatCard
          label="Total Staff & Faculty"
          value={admin?.total_staff ?? kpis.total_staff}
          sub={`${admin?.teaching_staff ?? kpis.total_teachers} teaching · ${admin?.non_teaching_staff ?? 0} non-teaching`}
          icon={GraduationCap}
          accent="navy"
          onClick={() => navigate('/staff')}
        />
        <StatCard
          label="Classes & Sections"
          value={`${kpis.total_classes} / ${admin?.total_sections ?? kpis.total_sections}`}
          sub="Configured classes & sections"
          icon={Layers}
          accent="slate"
          onClick={() => navigate('/academics')}
        />
        <StatCard
          label="Internal User Accounts"
          value={admin?.active_users ?? 0}
          sub={`${admin?.inactive_users ?? 0} inactive · ${admin?.pending_password_reset ?? 0} pending pwd change`}
          icon={ShieldCheck}
          accent="gold"
          onClick={() => navigate('/settings?tab=users')}
        />
      </div>

      {/* Charts: Admission Trends & Class Strength */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card>
          <CardHeader title="Monthly Admission Trends" subtitle={`Admissions recorded across ${meta.academic_year}`} />
          <div className="p-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={charts.admission_trends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Line type="monotone" dataKey="admissions" name="Admissions" stroke="#0E4D2E" strokeWidth={2.5} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader title="Student Strength by Class" subtitle="Active enrollments per grade level" />
          <div className="p-4 h-64">
            {charts.student_strength.length === 0 ? (
              <EmptyState title="No class enrollments yet" description="Admit students to view strength distribution." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.student_strength}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="class_name" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="students" name="Students" fill="#0F2942" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>
      </div>

      {/* Tables: User Account Status, Recent Admissions, System Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Card>
          <CardHeader
            title="User Account Status by Role"
            subtitle="Internal staff accounts only"
            action={<button onClick={() => navigate('/settings?tab=users')} className="text-xs text-brand-700 font-medium hover:underline">Manage</button>}
          />
          <div className="p-4 space-y-2.5">
            {usersByRole.length === 0 ? (
              <EmptyState title="No user accounts found" />
            ) : (
              usersByRole.map(([roleKey, count]) => (
                <div key={roleKey} className="flex items-center justify-between rounded-md border border-slate-100 dark:border-slate-800 px-3 py-2 text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-200">{roleLabel(roleKey)}</span>
                  <Badge color="blue">{count} account{count === 1 ? '' : 's'}</Badge>
                </div>
              ))
            )}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
              <span>Role Permissions Matrix</span>
              <button onClick={() => navigate('/settings?tab=roles')} className="text-brand-700 font-medium hover:underline">Configure RBAC →</button>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Recently Admitted Students"
            action={<button onClick={() => navigate('/students')} className="text-xs text-brand-700 font-medium hover:underline">Directory</button>}
          />
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {widgets.recent_admissions.length === 0 ? (
              <EmptyState title="No admissions recorded" />
            ) : (
              widgets.recent_admissions.map((s) => (
                <button
                  key={s.id}
                  onClick={() => navigate(`/students/${s.id}`)}
                  className="w-full text-left flex items-center justify-between px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-xs"
                >
                  <div>
                    <p className="font-medium text-slate-800 dark:text-slate-200">{s.full_name}</p>
                    <p className="text-[11px] text-slate-500">{s.admission_number} · {s.class_name}</p>
                  </div>
                  <span className="text-[11px] text-slate-500">{s.admission_date}</span>
                </button>
              ))
            )}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Recent System Activity"
            subtitle="Live audit trail"
            action={<button onClick={() => navigate('/settings?tab=audit')} className="text-xs text-brand-700 font-medium hover:underline">Full Log</button>}
          />
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
            {widgets.recent_activities.length === 0 ? (
              <EmptyState title="No activity logged yet" />
            ) : (
              widgets.recent_activities.map((a) => (
                <div key={a.id} className="px-4 py-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-navy-900 dark:text-slate-200">{a.action}</span>
                    <Badge color="slate">{a.entity_type}</Badge>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">{new Date(a.created_at).toLocaleString('en-IN')}</p>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

/* ============================================================================
   2. PRINCIPAL DASHBOARD — Academic Oversight, Approvals & Financial Summary
============================================================================ */
function PrincipalDashboard({ data, user, navigate, onReload, toast }) {
  const { meta, kpis, charts, widgets, principal_summary: prin } = data;
  const [decidingId, setDecidingId] = useState(null);

  const decideLeave = async (leaveId, status) => {
    setDecidingId(leaveId);
    try {
      await api.post(`/attendance/leaves/${leaveId}/decision`, {
        status,
        review_remarks: `Actioned by Principal from dashboard`,
      });
      toast.success(`Leave request ${status}`);
      onReload();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDecidingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4 shadow-card">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-brand-700 dark:text-brand-400">
            Principal Office · Academic Oversight · {meta.academic_year}
          </p>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white mt-0.5">
            Welcome, {user?.full_name} — {meta.school_name}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Date: {meta.current_date} · Attendance Snapshot: {meta.attendance_date}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => navigate('/academics?tab=allocation')} className={btnPrimary}><BookOpen className="h-3.5 w-3.5" /> Teacher Allocation</button>
          <button onClick={() => navigate('/academics?tab=timetable')} className={btnOutline}><CalendarDays className="h-3.5 w-3.5" /> Timetables ({prin?.timetables_approved ?? 0}/{prin?.timetables_total_sections ?? 0})</button>
          <button onClick={() => navigate('/exams')} className={btnOutline}><Award className="h-3.5 w-3.5" /> Examinations</button>
          <button onClick={() => navigate('/attendance')} className={btnOutline}><Clock className="h-3.5 w-3.5" /> Leave Approvals</button>
        </div>
      </div>

      {/* 6 Focused Principal KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatCard label="Total Students" value={kpis.total_students} sub={`${kpis.total_classes} classes`} icon={Users} accent="brand" onClick={() => navigate('/students')} />
        <StatCard label="Total Teachers" value={kpis.total_teachers} sub="Teaching faculty" icon={GraduationCap} accent="navy" onClick={() => navigate('/staff')} />
        <StatCard label="Student Attendance" value={`${kpis.attendance_rate_today}%`} sub={`${kpis.present_today} present · ${kpis.absent_today} absent`} icon={UserCheck} accent="brand" onClick={() => navigate('/attendance')} />
        <StatCard label="Teacher Attendance" value={`${prin?.teacher_attendance_present ?? 0}/${prin?.teacher_total ?? kpis.total_teachers}`} sub="Present today" icon={UserX} accent="navy" onClick={() => navigate('/attendance')} />
        <StatCard label="Syllabus Progress" value={`${prin?.syllabus_overall_percent ?? 0}%`} sub={`${prin?.syllabus_topics_total ?? 0} topics tracked`} icon={ClipboardList} accent="gold" onClick={() => navigate('/academics?tab=syllabus')} />
        <StatCard label="Pending Leaves" value={prin?.pending_leaves_count ?? widgets.pending_leaves.length} sub="Awaiting approval" icon={Clock} accent="red" onClick={() => navigate('/attendance')} />
      </div>

      {/* Read-Only Financial Summary Strip */}
      {data.can_view_fee_summary && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <StatCard label="Fees Expected (Read-Only)" value={formatINRCompact(kpis.total_fees_expected)} sub={formatINR(kpis.total_fees_expected)} icon={IndianRupee} accent="navy" onClick={() => navigate('/fees')} />
          <StatCard label="Fees Collected" value={formatINRCompact(kpis.fees_collected)} sub={`${kpis.fee_collection_percent}% collected`} icon={Wallet} accent="brand" onClick={() => navigate('/fees')} />
          <StatCard label="Fees Outstanding" value={formatINRCompact(kpis.fees_outstanding)} sub={formatINR(kpis.fees_outstanding)} icon={AlertCircle} accent="gold" onClick={() => navigate('/fees')} />
        </div>
      )}

      {/* 4 Meaningful Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card>
          <CardHeader title="Attendance Analytics (30 Days)" subtitle="Present, Absent, Late and Leave breakdown" />
          <div className="p-4 h-64">
            {charts.attendance_analytics.length === 0 ? (
              <EmptyState title="No attendance records yet" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={charts.attendance_analytics} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={55} outerRadius={85} paddingAngle={2}>
                    {charts.attendance_analytics.map((_, idx) => <Cell key={idx} fill={ATT_COLORS[idx % ATT_COLORS.length]} />)}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Syllabus Completion by Subject" subtitle="Average completion % across tracked topics" />
          <div className="p-4 h-64">
            {!prin?.syllabus_by_subject?.length ? (
              <EmptyState title="No syllabus topics tracked yet" description="Add topics in Academics → Syllabus & Lesson Plans." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={prin.syllabus_by_subject}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="subject" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v) => `${v}%`} />
                  <Bar dataKey="completion" name="Completion %" fill="#0E4D2E" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Academic Performance by Class & Subject" subtitle="Average examination marks across classes" />
          <div className="p-4 h-64">
            {charts.exam_performance.length === 0 ? (
              <EmptyState title="No exam marks recorded yet" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.exam_performance}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="class_name" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  {(charts.exam_subjects || []).slice(0, 5).map((subj, idx) => (
                    <Bar key={subj} dataKey={subj} fill={EXAM_BAR_COLORS[idx % EXAM_BAR_COLORS.length]} radius={[3, 3, 0, 0]} />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>

        {data.can_view_fee_summary && (
          <Card>
            <CardHeader title="Financial Overview (Read-Only Summary)" subtitle={`Collection vs Outstanding (${kpis.fee_collection_percent}%)`} />
            <div className="p-4 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.monthly_fee_collection}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v) => formatINR(v)} />
                  <Legend />
                  <Bar dataKey="collected" name="Collected" fill="#0E4D2E" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="due" name="Monthly Target" fill="#CBD5E1" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        )}
      </div>

      {/* Action Widgets: Pending Leaves (Approve/Reject), Upcoming Exams, Announcements */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Card>
          <CardHeader title="Pending Leave Approvals" subtitle="Approve or reject directly" />
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {widgets.pending_leaves.length === 0 ? (
              <EmptyState title="No pending leave requests" />
            ) : (
              widgets.pending_leaves.map((lv) => (
                <div key={lv.id} className="px-4 py-3 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-800 dark:text-slate-200 capitalize">{lv.requester_type} · {lv.leave_type}</span>
                    <span className="text-[11px] text-slate-500">{lv.start_date} → {lv.end_date}</span>
                  </div>
                  <p className="text-slate-500 line-clamp-2">{lv.reason}</p>
                  <div className="flex gap-2 pt-1">
                    <button
                      disabled={decidingId === lv.id}
                      onClick={() => decideLeave(lv.id, 'approved')}
                      className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="h-3 w-3" /> Approve
                    </button>
                    <button
                      disabled={decidingId === lv.id}
                      onClick={() => decideLeave(lv.id, 'rejected')}
                      className="inline-flex items-center gap-1 rounded border border-red-300 px-2.5 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50"
                    >
                      <XCircle className="h-3 w-3" /> Reject
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Upcoming Examinations"
            action={<button onClick={() => navigate('/exams')} className="text-xs text-brand-700 font-medium hover:underline">Manage</button>}
          />
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {widgets.upcoming_examinations.length === 0 ? (
              <EmptyState title="No examinations scheduled" />
            ) : (
              widgets.upcoming_examinations.map((ex) => (
                <div key={ex.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-medium text-slate-800 dark:text-slate-200">{ex.name}</p>
                    <p className="text-[11px] text-slate-500">{ex.start_date} – {ex.end_date}</p>
                  </div>
                  <Badge color={ex.status === 'published' ? 'green' : 'blue'}>{ex.status}</Badge>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="School Announcements"
            action={<button onClick={() => navigate('/settings?tab=communication')} className="text-xs text-brand-700 font-medium hover:underline">Publish</button>}
          />
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {widgets.announcements.length === 0 ? (
              <EmptyState title="No announcements" />
            ) : (
              widgets.announcements.map((an) => (
                <div key={an.id} className="px-4 py-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-slate-800 dark:text-slate-200">{an.title}</p>
                    <Badge color={an.priority === 'urgent' ? 'red' : an.priority === 'important' ? 'amber' : 'slate'}>{an.priority}</Badge>
                  </div>
                  <p className="text-slate-500 mt-1 line-clamp-2">{an.content}</p>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

/* ============================================================================
   3. TEACHER DASHBOARD — Today's Timetable, Assigned Classes, Attendance, Marks
============================================================================ */
function TeacherDashboard({ data, user, navigate }) {
  const { meta, widgets, teacher_summary: tch } = data;
  const [showFullWeek, setShowFullWeek] = useState(false);

  const allocs = tch?.assigned_allocations || [];
  const ctOf = tch?.class_teacher_of || [];
  const todayTT = tch?.today_timetable || [];
  const weeklyTT = tch?.weekly_timetable || [];
  const displayedTT = showFullWeek ? weeklyTT : todayTT;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4 shadow-card">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-brand-700 dark:text-brand-400">
            Teacher Workspace · {meta.school_name} · {meta.academic_year}
          </p>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white mt-0.5">
            Welcome, {tch?.profile?.full_name || user?.full_name}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Employee Code: <span className="font-mono">{tch?.profile?.employee_code || '-'}</span>
            {ctOf.length > 0 && ` · Class Teacher of ${ctOf.map((c) => `${c.class_name} - ${c.section_name}`).join(', ')}`}
            {' · '}{meta.current_date}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => navigate('/attendance')} className={btnPrimary}><UserCheck className="h-3.5 w-3.5" /> Mark Attendance</button>
          <button onClick={() => navigate('/academics?tab=syllabus')} className={btnOutline}><ClipboardList className="h-3.5 w-3.5" /> Lesson Plans &amp; Syllabus</button>
          <button onClick={() => navigate('/academics?tab=homework')} className={btnOutline}><BookOpen className="h-3.5 w-3.5" /> Homework</button>
          <button onClick={() => navigate('/exams')} className={btnOutline}><Award className="h-3.5 w-3.5" /> Enter Marks</button>
          <button onClick={() => navigate('/students')} className={btnOutline}><Users className="h-3.5 w-3.5" /> My Students</button>
        </div>
      </div>

      {/* 4 Teacher KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Today's Periods" value={todayTT.length} sub={`${tch?.today_day_name || 'Today'} · ${weeklyTT.length} periods/week`} icon={CalendarDays} accent="brand" onClick={() => navigate('/academics?tab=timetable')} />
        <StatCard label="Assigned Subjects" value={allocs.length} sub="Allocated by Principal" icon={BookOpen} accent="navy" onClick={() => navigate('/academics')} />
        <StatCard label="Assigned Students" value={tch?.assigned_students_count ?? 0} sub="Across your assigned classes" icon={Users} accent="gold" onClick={() => navigate('/students')} />
        <StatCard label="My Leave Requests" value={(tch?.my_leave_requests || []).length} sub="Recent leave applications" icon={Clock} accent="slate" onClick={() => navigate('/attendance')} />
      </div>

      {/* Today's Timetable & Assigned Classes/Subjects */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card>
          <CardHeader
            title={showFullWeek ? 'My Full Weekly Timetable' : `Today's Timetable (${tch?.today_day_name || 'Today'})`}
            subtitle="Periods assigned to you"
            action={
              <button onClick={() => setShowFullWeek((s) => !s)} className="text-xs font-medium text-brand-700 hover:underline">
                {showFullWeek ? 'Show Today Only' : 'View Full Week'}
              </button>
            }
          />
          <div className="overflow-x-auto">
            {displayedTT.length === 0 ? (
              <EmptyState title={showFullWeek ? 'No timetable periods assigned yet' : 'No classes scheduled today'} description="Check your weekly schedule or contact the Principal." />
            ) : (
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
                  <tr>
                    {showFullWeek && <th className="px-4 py-2 text-left">Day</th>}
                    <th className="px-4 py-2 text-left">Period</th>
                    <th className="px-4 py-2 text-left">Time</th>
                    <th className="px-4 py-2 text-left">Class</th>
                    <th className="px-4 py-2 text-left">Subject</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {displayedTT.map((slot) => (
                    <tr key={slot.id}>
                      {showFullWeek && <td className="px-4 py-2 font-medium">{slot.day_name}</td>}
                      <td className="px-4 py-2 font-medium text-slate-800 dark:text-slate-200">{slot.period_name}</td>
                      <td className="px-4 py-2 font-mono text-[11px] text-slate-500">{slot.start_time}–{slot.end_time}</td>
                      <td className="px-4 py-2">{slot.class_name} - {slot.section_name}</td>
                      <td className="px-4 py-2"><Badge color="green">{slot.subject_name}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="My Assigned Classes & Subjects"
            subtitle="Read-only — managed by Principal via Teacher Allocation"
          />
          <div className="overflow-x-auto">
            {allocs.length === 0 ? (
              <EmptyState title="No class/subject allocations yet" description="Ask your Principal to assign classes and subjects." />
            ) : (
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
                  <tr>
                    <th className="px-4 py-2 text-left">Class</th>
                    <th className="px-4 py-2 text-left">Section</th>
                    <th className="px-4 py-2 text-left">Subject</th>
                    <th className="px-4 py-2 text-right">Periods/Wk</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {allocs.map((a) => (
                    <tr key={a.id}>
                      <td className="px-4 py-2 font-medium text-slate-800 dark:text-slate-200">{a.class_name}</td>
                      <td className="px-4 py-2">{a.section_name}</td>
                      <td className="px-4 py-2"><Badge color="blue">{a.subject_name}</Badge></td>
                      <td className="px-4 py-2 text-right font-mono">{a.periods_per_week}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Card>
      </div>

      {/* Lesson Plans, Homework & Announcements */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Card>
          <CardHeader
            title="Recent Lesson Plans"
            action={<button onClick={() => navigate('/academics?tab=syllabus')} className="text-xs text-brand-700 font-medium hover:underline">Manage</button>}
          />
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {(tch?.recent_lesson_plans || []).length === 0 ? (
              <EmptyState title="No lesson plans yet" description="Create lesson plans in Academics." />
            ) : (
              tch.recent_lesson_plans.map((lp) => (
                <div key={lp.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-medium text-slate-800 dark:text-slate-200">{lp.title}</p>
                    <p className="text-[11px] text-slate-500">{lp.class_name} · {lp.subject_name} · {lp.lesson_date}</p>
                  </div>
                  <Badge color={lp.status === 'completed' ? 'green' : 'amber'}>{lp.status}</Badge>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Recent Homework & Assignments"
            action={<button onClick={() => navigate('/academics?tab=homework')} className="text-xs text-brand-700 font-medium hover:underline">Assign</button>}
          />
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {(tch?.recent_homework || []).length === 0 ? (
              <EmptyState title="No homework posted" />
            ) : (
              tch.recent_homework.map((hw) => (
                <div key={hw.id} className="px-4 py-2.5 text-xs">
                  <p className="font-medium text-slate-800 dark:text-slate-200">{hw.title}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">{hw.class_name} · {hw.subject_name} · Due {hw.due_date}</p>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="School Announcements" />
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {widgets.announcements.length === 0 ? (
              <EmptyState title="No announcements" />
            ) : (
              widgets.announcements.map((an) => (
                <div key={an.id} className="px-4 py-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-slate-800 dark:text-slate-200">{an.title}</p>
                    <Badge color={an.priority === 'urgent' ? 'red' : 'slate'}>{an.priority}</Badge>
                  </div>
                  <p className="text-slate-500 mt-1 line-clamp-2">{an.content}</p>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

/* ============================================================================
   4. ACCOUNTANT DASHBOARD — Fees, Collections, Defaulters, Expenses & Cashflow
============================================================================ */
function AccountantDashboard({ data, user, navigate, periodMode, setPeriodMode }) {
  const { meta, kpis, charts, widgets, accountant_summary: acc } = data;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4 shadow-card">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-brand-700 dark:text-brand-400">
            Accounts &amp; Finance Desk · {meta.school_name} · {meta.academic_year}
          </p>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white mt-0.5">
            Welcome, {user?.full_name}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Date: {meta.current_date} · Live fee ledger, receipts, concessions, refunds &amp; school expenses
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => navigate('/fees')} className={btnPrimary}><IndianRupee className="h-3.5 w-3.5" /> Collect Fee</button>
          <button onClick={() => navigate('/fees?tab=expenses')} className={btnOutline}><TrendingDown className="h-3.5 w-3.5" /> Record Expense</button>
          <button onClick={() => navigate('/fees?tab=defaulters')} className={btnOutline}><AlertCircle className="h-3.5 w-3.5" /> Defaulters</button>
          <button onClick={() => navigate('/reports')} className={btnOutline}><Receipt className="h-3.5 w-3.5" /> Financial Reports</button>
        </div>
      </div>

      {/* 6 Financial KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatCard label="Expected Fees" value={formatINRCompact(kpis.total_fees_expected)} sub={formatINR(kpis.total_fees_expected)} icon={IndianRupee} accent="navy" onClick={() => navigate('/fees')} />
        <StatCard label="Total Collected" value={formatINRCompact(kpis.fees_collected)} sub={`${kpis.fee_collection_percent}% realized`} icon={Wallet} accent="brand" onClick={() => navigate('/fees')} />
        <StatCard label="Total Outstanding" value={formatINRCompact(kpis.fees_outstanding)} sub={formatINR(kpis.fees_outstanding)} icon={AlertCircle} accent="red" onClick={() => navigate('/fees?tab=defaulters')} />
        <StatCard label="Today's Collection" value={formatINRCompact(kpis.today_collection)} sub={`This month: ${formatINRCompact(kpis.this_month_collection)}`} icon={Receipt} accent="brand" onClick={() => navigate('/fees')} />
        <StatCard label="Total Expenses" value={formatINRCompact(acc?.total_expenses ?? 0)} sub={`This month: ${formatINRCompact(acc?.this_month_expenses ?? 0)}`} icon={TrendingDown} accent="gold" onClick={() => navigate('/fees?tab=expenses')} />
        <StatCard label="Net Cashflow" value={formatINRCompact(acc?.net_cashflow ?? 0)} sub="Collected minus expenses" icon={IndianRupee} accent="navy" onClick={() => navigate('/fees?tab=expenses')} />
      </div>

      {/* Financial Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card>
          <CardHeader title="Fee Collection vs Outstanding" subtitle={`${kpis.fee_collection_percent}% collected`} />
          <div className="p-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={charts.fee_collection_vs_outstanding} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={60} outerRadius={88} paddingAngle={2}>
                  {charts.fee_collection_vs_outstanding.map((_, idx) => <Cell key={idx} fill={FEE_COLORS[idx % FEE_COLORS.length]} />)}
                </Pie>
                <Tooltip formatter={(v) => formatINR(v)} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Monthly Fee Collection"
            subtitle={periodMode === 'academic_year' ? 'April to March (Academic Year)' : 'January to December (Calendar Year)'}
            action={
              <select value={periodMode} onChange={(e) => setPeriodMode(e.target.value)} className="rounded border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1 text-xs">
                <option value="academic_year">Apr–Mar</option>
                <option value="calendar_year">Jan–Dec</option>
              </select>
            }
          />
          <div className="p-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.monthly_fee_collection}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v) => formatINR(v)} />
                <Legend />
                <Bar dataKey="collected" name="Collected" fill="#0E4D2E" radius={[3, 3, 0, 0]} />
                <Bar dataKey="due" name="Monthly Avg Due" fill="#CBD5E1" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader title="Payment Mode Distribution" subtitle="Cash, UPI, Bank Transfer & Online breakdown" />
          <div className="p-4 h-64">
            {charts.payment_mode_distribution.length === 0 ? (
              <EmptyState title="No payments recorded yet" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={charts.payment_mode_distribution} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={85}>
                    {charts.payment_mode_distribution.map((_, idx) => <Cell key={idx} fill={MODE_COLORS[idx % MODE_COLORS.length]} />)}
                  </Pie>
                  <Tooltip formatter={(v) => formatINR(v)} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Expenses by Category" subtitle="Recorded operational expenditure" />
          <div className="p-4 h-64">
            {!acc?.expenses_by_category?.length ? (
              <EmptyState title="No school expenses logged yet" description="Record operational expenses in Fees & Accounts → Expenses." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={acc.expenses_by_category}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v) => formatINR(v)} />
                  <Bar dataKey="value" name="Expense (₹)" fill="#C88B18" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>
      </div>

      {/* Operational Financial Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card>
          <CardHeader
            title="Recent Fee Transactions"
            action={<button onClick={() => navigate('/fees?tab=payments')} className="text-xs text-brand-700 font-medium hover:underline">All Receipts</button>}
          />
          <div className="overflow-x-auto">
            {widgets.recent_transactions.length === 0 ? (
              <EmptyState title="No payments collected yet" />
            ) : (
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
                  <tr>
                    <th className="px-4 py-2 text-left">Receipt</th>
                    <th className="px-4 py-2 text-left">Student</th>
                    <th className="px-4 py-2 text-left">Mode</th>
                    <th className="px-4 py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {widgets.recent_transactions.map((t) => (
                    <tr key={t.id}>
                      <td className="px-4 py-2 font-mono text-[11px]">{t.receipt_number}</td>
                      <td className="px-4 py-2 font-medium">{t.student_name}</td>
                      <td className="px-4 py-2 uppercase text-[11px]"><Badge color="slate">{t.payment_mode}</Badge></td>
                      <td className="px-4 py-2 text-right font-semibold text-emerald-700 dark:text-emerald-400">{formatINR(t.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Priority Fee Defaulters"
            action={<button onClick={() => navigate('/fees?tab=defaulters')} className="text-xs text-brand-700 font-medium hover:underline">View All</button>}
          />
          <div className="overflow-x-auto">
            {widgets.fee_defaulters.length === 0 ? (
              <EmptyState title="No outstanding fee defaulters" />
            ) : (
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
                  <tr>
                    <th className="px-4 py-2 text-left">Student</th>
                    <th className="px-4 py-2 text-left">Class</th>
                    <th className="px-4 py-2 text-right">Due Balance</th>
                    <th className="px-4 py-2 text-right">Overdue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {widgets.fee_defaulters.map((d) => (
                    <tr key={d.account_id}>
                      <td className="px-4 py-2 font-medium">{d.student_name}<span className="block text-[10px] text-slate-400">{d.admission_number}</span></td>
                      <td className="px-4 py-2">{d.class_section}</td>
                      <td className="px-4 py-2 text-right font-semibold text-red-600">{formatINR(d.balance_amount)}</td>
                      <td className="px-4 py-2 text-right">{d.days_overdue > 0 ? <Badge color="red">{d.days_overdue}d</Badge> : <Badge color="amber">Due</Badge>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
