import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Trash2, BookOpen, UserCheck, ClipboardList, CalendarDays, Layers, GraduationCap, Edit3 } from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatDateIN, todayISO } from '../../utils/format';
import TimetablePage from '../operations/TimetablePage';
import {
  Badge,
  Card,
  CardHeader,
  DataTable,
  EmptyState,
  LoadingSpinner,
  Modal,
  PageHeader,
  StatusBadge,
  Tabs,
  btnDanger,
  btnPrimary,
  btnSecondary,
  inputCls,
} from '../../components/ui/Primitives';

export default function AcademicsPage() {
  const { selectedYearId, hasPermission, user } = useAuth();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const canWrite = hasPermission('academics.write');
  const canAllocate = hasPermission('academics.allocate');
  const canSyllabus = hasPermission('academics.syllabus.write') || canWrite;
  const canHomework = hasPermission('academics.homework.write') || canWrite;
  const isTeacher = user?.role === 'teacher';

  const initialTab = searchParams.get('tab') || (canAllocate ? 'allocation' : isTeacher ? 'timetable' : 'classes');
  const [tab, setTab] = useState(initialTab);

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t && t !== tab) setTab(t);
  }, [searchParams]);

  const switchTab = (next) => {
    setTab(next);
    setSearchParams({ tab: next });
  };

  const [loading, setLoading] = useState(true);
  const [classes, setClasses] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [allocations, setAllocations] = useState([]);
  const [classTeachers, setClassTeachers] = useState([]);
  const [syllabi, setSyllabi] = useState([]);
  const [lessonPlans, setLessonPlans] = useState([]);
  const [homework, setHomework] = useState([]);
  const [calendar, setCalendar] = useState([]);
  const [boardConfigs, setBoardConfigs] = useState([]);

  // Filters
  const [allocFilterClass, setAllocFilterClass] = useState('');
  const [allocFilterTeacher, setAllocFilterTeacher] = useState('');

  // Dedicated Teacher Allocation Forms
  const [allocForm, setAllocForm] = useState({ class_id: '', section_id: '', subject_id: '', teacher_id: '', periods_per_week: 5 });
  const [ctForm, setCtForm] = useState({ class_id: '', section_id: '', teacher_id: '' });

  // Modals for setup & teacher work
  const [clsOpen, setClsOpen] = useState(false);
  const [clsForm, setClsForm] = useState({ name: '', code: '', display_order: 1, level: 'Primary' });
  const [secOpen, setSecOpen] = useState(false);
  const [secForm, setSecForm] = useState({ class_id: '', name: 'A', capacity: 40, room_number: '' });
  const [subOpen, setSubOpen] = useState(false);
  const [subForm, setSubForm] = useState({ name: '', code: '', subject_type: 'Core', default_max_marks: 100, default_pass_marks: 33 });

  const [syllOpen, setSyllOpen] = useState(false);
  const [syllForm, setSyllForm] = useState({ class_id: '', subject_id: '', chapter_name: '', topic_name: '', target_date: todayISO(), completion_percent: 0 });
  const [lpOpen, setLpOpen] = useState(false);
  const [lpForm, setLpForm] = useState({ class_id: '', section_id: '', subject_id: '', lesson_date: todayISO(), title: '', objectives: '', teaching_method: 'Interactive Lecture', status: 'planned' });
  const [hwOpen, setHwOpen] = useState(false);
  const [hwForm, setHwForm] = useState({ class_id: '', section_id: '', subject_id: '', title: '', description: '', assigned_date: todayISO(), due_date: todayISO() });
  const [evOpen, setEvOpen] = useState(false);
  const [evForm, setEvForm] = useState({ title: '', event_type: 'event', start_date: todayISO(), end_date: todayISO(), is_holiday: false, description: '' });

  const loadAll = async () => {
    setLoading(true);
    try {
      const ayQs = selectedYearId ? `?academic_year_id=${selectedYearId}` : '';
      const [cls, subs, tchs, allocs, cts, sy, lps, hws, cal, bc] = await Promise.all([
        api.get('/academics/classes').catch(() => []),
        api.get('/academics/subjects').catch(() => []),
        api.get('/teachers').catch(() => []),
        api.get(`/academics/subject-allocations${ayQs}`).catch(() => []),
        api.get(`/academics/class-teachers${ayQs}`).catch(() => []),
        api.get('/academics/syllabi').catch(() => []),
        api.get('/academics/lesson-plans').catch(() => []),
        api.get('/academics/homework').catch(() => []),
        api.get(`/academics/calendar${ayQs}`).catch(() => []),
        api.get('/academics/board-configs').catch(() => []),
      ]);
      setClasses(cls || []);
      setSubjects(subs || []);
      setTeachers(tchs || []);
      setAllocations(allocs || []);
      setClassTeachers(cts || []);
      setSyllabi(sy || []);
      setLessonPlans(lps || []);
      setHomework(hws || []);
      setCalendar(cal || []);
      setBoardConfigs(bc || []);

      if (cls?.length) {
        const c0 = cls[0];
        const s0 = c0.sections?.[0]?.id || '';
        setAllocForm((f) => ({ ...f, class_id: f.class_id || c0.id, section_id: f.section_id || s0, subject_id: f.subject_id || subs?.[0]?.id || '', teacher_id: f.teacher_id || tchs?.[0]?.id || '' }));
        setCtForm((f) => ({ ...f, class_id: f.class_id || c0.id, section_id: f.section_id || s0, teacher_id: f.teacher_id || tchs?.[0]?.id || '' }));
        setSecForm((f) => ({ ...f, class_id: f.class_id || c0.id }));
        setSyllForm((f) => ({ ...f, class_id: f.class_id || c0.id, subject_id: f.subject_id || subs?.[0]?.id || '' }));
        setLpForm((f) => ({ ...f, class_id: f.class_id || c0.id, section_id: f.section_id || s0, subject_id: f.subject_id || subs?.[0]?.id || '' }));
        setHwForm((f) => ({ ...f, class_id: f.class_id || c0.id, section_id: f.section_id || s0, subject_id: f.subject_id || subs?.[0]?.id || '' }));
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [selectedYearId]);

  const filteredAllocations = useMemo(
    () =>
      allocations.filter((a) => {
        if (allocFilterClass && a.class_id !== allocFilterClass) return false;
        if (allocFilterTeacher && a.teacher_id !== allocFilterTeacher) return false;
        return true;
      }),
    [allocations, allocFilterClass, allocFilterTeacher]
  );

  // Teacher workload aggregation
  const teacherWorkload = useMemo(() => {
    const map = new Map();
    teachers.forEach((t) => map.set(t.id, { id: t.id, name: t.full_name, code: t.employee_code, subjects: [], periods: 0, classTeacherOf: [] }));
    allocations.forEach((a) => {
      if (!a.teacher_id) return;
      const b = map.get(a.teacher_id) || { id: a.teacher_id, name: a.teacher_name, code: a.teacher_code, subjects: [], periods: 0, classTeacherOf: [] };
      b.subjects.push(`${a.class_name}-${a.section_name} (${a.subject_name})`);
      b.periods += Number(a.periods_per_week || 0);
      map.set(a.teacher_id, b);
    });
    classTeachers.forEach((ct) => {
      const b = map.get(ct.teacher_id);
      if (b) b.classTeacherOf.push(`${ct.class_name}-${ct.section_name}`);
    });
    return Array.from(map.values()).filter((x) => x.subjects.length > 0 || x.classTeacherOf.length > 0);
  }, [teachers, allocations, classTeachers]);

  const handleAssignAllocation = async (e) => {
    e.preventDefault();
    try {
      await api.post('/academics/subject-allocations', {
        academic_year_id: selectedYearId,
        class_id: allocForm.class_id,
        section_id: allocForm.section_id || null,
        subject_id: allocForm.subject_id,
        teacher_id: allocForm.teacher_id,
        periods_per_week: Number(allocForm.periods_per_week || 5),
      });
      toast.success('Teacher allocated to class & subject');
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDeleteAllocation = async (id) => {
    try {
      await api.del(`/academics/subject-allocations/${id}`);
      toast.success('Allocation removed');
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleAssignClassTeacher = async (e) => {
    e.preventDefault();
    try {
      await api.post('/academics/class-teachers', {
        academic_year_id: selectedYearId,
        ...ctForm,
      });
      toast.success('Class teacher assigned');
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleUpdateSyllabusProgress = async (topicId, pct) => {
    try {
      await api.put(`/academics/syllabi/${topicId}`, { completion_percent: Number(pct) });
      toast.success('Syllabus progress updated');
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreateSyllabus = async (e) => {
    e.preventDefault();
    try {
      await api.post('/academics/syllabi', {
        academic_year_id: selectedYearId,
        ...syllForm,
        completion_percent: Number(syllForm.completion_percent || 0),
      });
      toast.success('Syllabus topic added');
      setSyllOpen(false);
      setSyllForm((f) => ({ ...f, chapter_name: '', topic_name: '', completion_percent: 0 }));
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreateLessonPlan = async (e) => {
    e.preventDefault();
    try {
      await api.post('/academics/lesson-plans', {
        academic_year_id: selectedYearId,
        ...lpForm,
        section_id: lpForm.section_id || null,
      });
      toast.success('Lesson plan created');
      setLpOpen(false);
      setLpForm((f) => ({ ...f, title: '', objectives: '' }));
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleToggleLessonStatus = async (lp) => {
    const next = lp.status === 'planned' ? 'in_progress' : lp.status === 'in_progress' ? 'completed' : 'planned';
    try {
      await api.put(`/academics/lesson-plans/${lp.id}`, { status: next });
      toast.success(`Lesson plan marked ${next}`);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreateHomework = async (e) => {
    e.preventDefault();
    try {
      await api.post('/academics/homework', {
        academic_year_id: selectedYearId,
        ...hwForm,
        section_id: hwForm.section_id || null,
      });
      toast.success('Homework assignment posted');
      setHwOpen(false);
      setHwForm((f) => ({ ...f, title: '', description: '' }));
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreateClass = async (e) => {
    e.preventDefault();
    try {
      await api.post('/academics/classes', { ...clsForm, display_order: Number(clsForm.display_order || 1) });
      toast.success('Class created');
      setClsOpen(false);
      setClsForm({ name: '', code: '', display_order: classes.length + 1, level: 'Primary' });
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreateSection = async (e) => {
    e.preventDefault();
    try {
      await api.post('/academics/sections', { ...secForm, capacity: Number(secForm.capacity || 40) });
      toast.success('Section added');
      setSecOpen(false);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreateSubject = async (e) => {
    e.preventDefault();
    try {
      await api.post('/academics/subjects', {
        ...subForm,
        default_max_marks: Number(subForm.default_max_marks || 100),
        default_pass_marks: Number(subForm.default_pass_marks || 33),
      });
      toast.success('Subject created');
      setSubOpen(false);
      setSubForm({ name: '', code: '', subject_type: 'Core', default_max_marks: 100, default_pass_marks: 33 });
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreateEvent = async (e) => {
    e.preventDefault();
    try {
      await api.post('/academics/calendar', { academic_year_id: selectedYearId, ...evForm });
      toast.success('Academic calendar event added');
      setEvOpen(false);
      setEvForm({ title: '', event_type: 'event', start_date: todayISO(), end_date: todayISO(), is_holiday: false, description: '' });
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const tabs = [
    { id: 'allocation', label: isTeacher ? `My Allocations (${allocations.length})` : `Teacher Allocation (${allocations.length})` },
    { id: 'timetable', label: 'Timetable & Rooms' },
    { id: 'syllabus', label: `Syllabus & Lesson Plans (${syllabi.length})` },
    { id: 'homework', label: `Homework (${homework.length})` },
    ...(!isTeacher ? [{ id: 'classes', label: `Classes & Sections (${classes.length})` }] : []),
    ...(!isTeacher ? [{ id: 'subjects', label: `Subjects (${subjects.length})` }] : []),
    { id: 'calendar', label: `Academic Calendar (${calendar.length})` },
  ];

  const selectedAllocCls = classes.find((c) => c.id === allocForm.class_id);
  const selectedCtCls = classes.find((c) => c.id === ctForm.class_id);
  const selectedLpCls = classes.find((c) => c.id === lpForm.class_id);
  const selectedHwCls = classes.find((c) => c.id === hwForm.class_id);

  if (loading && tab !== 'timetable') return <LoadingSpinner label="Loading Academic Management..." />;

  return (
    <div>
      <PageHeader
        title="Academic Management"
        subtitle={
          isTeacher
            ? 'Your assigned classes, weekly timetable, lesson plans, syllabus progress & homework'
            : 'Teacher-to-class/subject allocation, timetable approval, syllabus tracking, classes, subjects & calendar'
        }
        actions={
          <div className="flex flex-wrap gap-2">
            {canWrite && (
              <>
                <button onClick={() => setClsOpen(true)} className={btnSecondary}><Plus className="h-3.5 w-3.5" /> Class</button>
                <button onClick={() => setSecOpen(true)} className={btnSecondary}><Plus className="h-3.5 w-3.5" /> Section</button>
                <button onClick={() => setSubOpen(true)} className={btnSecondary}><Plus className="h-3.5 w-3.5" /> Subject</button>
              </>
            )}
            {canSyllabus && tab === 'syllabus' && (
              <>
                <button onClick={() => setSyllOpen(true)} className={btnSecondary}><Plus className="h-3.5 w-3.5" /> Syllabus Topic</button>
                <button onClick={() => setLpOpen(true)} className={btnPrimary}><Plus className="h-3.5 w-3.5" /> Lesson Plan</button>
              </>
            )}
            {canHomework && tab === 'homework' && (
              <button onClick={() => setHwOpen(true)} className={btnPrimary}><Plus className="h-3.5 w-3.5" /> Assign Homework</button>
            )}
            {canWrite && tab === 'calendar' && (
              <button onClick={() => setEvOpen(true)} className={btnPrimary}><Plus className="h-3.5 w-3.5" /> Calendar Event</button>
            )}
          </div>
        }
      />

      <Tabs active={tab} onChange={switchTab} tabs={tabs} />

      {/* 1. DEDICATED TEACHER ALLOCATION TAB */}
      {tab === 'allocation' && (
        <div className="space-y-5">
          {canAllocate && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* Subject Allocation Form */}
              <Card className="lg:col-span-2">
                <CardHeader
                  title="Assign Teacher to Class, Section & Subject"
                  subtitle="Assign multiple classes/subjects per teacher. Invalid duplicate assignments are blocked automatically."
                />
                <form onSubmit={handleAssignAllocation} className="p-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs font-medium block mb-1">Class *</label>
                    <select
                      required
                      value={allocForm.class_id}
                      onChange={(e) => {
                        const c = classes.find((x) => x.id === e.target.value);
                        setAllocForm({ ...allocForm, class_id: e.target.value, section_id: c?.sections?.[0]?.id || '' });
                      }}
                      className={inputCls}
                    >
                      {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-medium block mb-1">Section *</label>
                    <select required value={allocForm.section_id} onChange={(e) => setAllocForm({ ...allocForm, section_id: e.target.value })} className={inputCls}>
                      {(selectedAllocCls?.sections || []).map((s) => <option key={s.id} value={s.id}>Section {s.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-medium block mb-1">Subject *</label>
                    <select required value={allocForm.subject_id} onChange={(e) => setAllocForm({ ...allocForm, subject_id: e.target.value })} className={inputCls}>
                      {subjects.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.code})</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-medium block mb-1">Teacher *</label>
                    <select required value={allocForm.teacher_id} onChange={(e) => setAllocForm({ ...allocForm, teacher_id: e.target.value })} className={inputCls}>
                      {teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name} ({t.employee_code})</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-medium block mb-1">Periods / Week</label>
                    <input type="number" min="1" max="20" value={allocForm.periods_per_week} onChange={(e) => setAllocForm({ ...allocForm, periods_per_week: e.target.value })} className={inputCls} />
                  </div>
                  <div className="flex items-end">
                    <button type="submit" className={`${btnPrimary} w-full`}><UserCheck className="h-4 w-4" /> Allocate Teacher</button>
                  </div>
                </form>
              </Card>

              {/* Class Teacher Assignment Form */}
              <Card>
                <CardHeader title="Assign Class Teacher" subtitle="One designated Class Teacher per section" />
                <form onSubmit={handleAssignClassTeacher} className="p-4 space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-xs font-medium block mb-1">Class</label>
                      <select
                        value={ctForm.class_id}
                        onChange={(e) => {
                          const c = classes.find((x) => x.id === e.target.value);
                          setCtForm({ ...ctForm, class_id: e.target.value, section_id: c?.sections?.[0]?.id || '' });
                        }}
                        className={inputCls}
                      >
                        {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-medium block mb-1">Section</label>
                      <select value={ctForm.section_id} onChange={(e) => setCtForm({ ...ctForm, section_id: e.target.value })} className={inputCls}>
                        {(selectedCtCls?.sections || []).map((s) => <option key={s.id} value={s.id}>Section {s.name}</option>)}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-medium block mb-1">Class Teacher</label>
                    <select value={ctForm.teacher_id} onChange={(e) => setCtForm({ ...ctForm, teacher_id: e.target.value })} className={inputCls}>
                      {teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
                    </select>
                  </div>
                  <button type="submit" className={`${btnPrimary} w-full`}>Save Class Teacher</button>
                </form>
              </Card>
            </div>
          )}

          {/* Active Subject Allocations Table */}
          <Card>
            <CardHeader
              title={isTeacher ? 'My Assigned Classes & Subjects (Read-Only)' : 'Active Teacher-Subject Allocations'}
              subtitle={isTeacher ? 'Managed by the Principal — teachers cannot alter their own allocation' : 'Filter by class or teacher'}
              action={
                !isTeacher && (
                  <div className="flex gap-2">
                    <select value={allocFilterClass} onChange={(e) => setAllocFilterClass(e.target.value)} className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs">
                      <option value="">All Classes</option>
                      {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                    <select value={allocFilterTeacher} onChange={(e) => setAllocFilterTeacher(e.target.value)} className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs">
                      <option value="">All Teachers</option>
                      {teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
                    </select>
                  </div>
                )
              }
            />
            <DataTable
              data={filteredAllocations}
              columns={[
                { header: 'Class', accessor: 'class_name', sortable: true },
                { header: 'Section', accessor: 'section_name' },
                { header: 'Subject', accessor: 'subject_name', render: (r) => <Badge color="blue">{r.subject_name}</Badge> },
                { header: 'Assigned Teacher', accessor: 'teacher_name', render: (r) => <strong>{r.teacher_name}</strong> },
                { header: 'Periods / Week', accessor: 'periods_per_week', align: 'right' },
                ...(canAllocate
                  ? [
                      {
                        header: 'Action',
                        align: 'right',
                        render: (r) => (
                          <button onClick={() => handleDeleteAllocation(r.id)} className="text-red-600 hover:text-red-700 p-1" title="Remove Allocation">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        ),
                      },
                    ]
                  : []),
              ]}
            />
          </Card>

          {/* Class Teachers & Teacher Workload Summary */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card>
              <CardHeader title="Designated Class Teachers" subtitle="Class-section homeroom ownership" />
              <DataTable
                data={classTeachers}
                columns={[
                  { header: 'Class', accessor: 'class_name' },
                  { header: 'Section', accessor: 'section_name' },
                  { header: 'Class Teacher', accessor: 'teacher_name', render: (r) => <strong>{r.teacher_name}</strong> },
                ]}
              />
            </Card>

            {!isTeacher && (
              <Card>
                <CardHeader title="Teacher Workload Summary" subtitle="Classes, subjects & weekly periods per teacher" />
                <DataTable
                  data={teacherWorkload}
                  columns={[
                    { header: 'Teacher', accessor: 'name', render: (r) => <span><strong>{r.name}</strong> <span className="text-[11px] text-slate-400">({r.code})</span></span> },
                    { header: 'Assigned Subjects', render: (r) => <span className="text-xs">{r.subjects.join(', ') || '-'}</span> },
                    { header: 'Weekly Periods', accessor: 'periods', align: 'right' },
                  ]}
                />
              </Card>
            )}
          </div>
        </div>
      )}

      {/* 2. TIMETABLE & ROOMS TAB */}
      {tab === 'timetable' && <TimetablePage embedded />}

      {/* 3. SYLLABUS & LESSON PLANS TAB */}
      {tab === 'syllabus' && (
        <div className="space-y-5">
          <Card>
            <CardHeader title="Syllabus Progress Tracker" subtitle="Update completion % per chapter — monitored live on Principal Dashboard" />
            <DataTable
              data={syllabi}
              columns={[
                { header: 'Class', accessor: 'class_name', sortable: true },
                { header: 'Subject', accessor: 'subject_name', render: (r) => <Badge color="blue">{r.subject_name}</Badge> },
                { header: 'Chapter & Topic', render: (r) => <div><p className="font-medium">{r.chapter_name}</p><p className="text-[11px] text-slate-500">{r.topic_name}</p></div> },
                { header: 'Target Date', render: (r) => formatDateIN(r.target_date) },
                {
                  header: 'Progress',
                  render: (r) => (
                    <div className="flex items-center gap-2 min-w-[140px]">
                      <div className="flex-1 h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                        <div className="h-full bg-brand-700" style={{ width: `${r.completion_percent}%` }} />
                      </div>
                      <span className="font-mono text-xs w-9 text-right">{r.completion_percent}%</span>
                    </div>
                  ),
                },
                { header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
                ...(canSyllabus
                  ? [
                      {
                        header: 'Quick Update',
                        align: 'right',
                        render: (r) => (
                          <div className="flex justify-end gap-1">
                            {[50, 100].map((v) => (
                              <button
                                key={v}
                                onClick={() => handleUpdateSyllabusProgress(r.id, v)}
                                className="rounded border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-[11px] hover:bg-slate-50 dark:hover:bg-slate-800"
                              >
                                {v}%
                              </button>
                            ))}
                          </div>
                        ),
                      },
                    ]
                  : []),
              ]}
            />
          </Card>

          <Card>
            <CardHeader title="Lesson Plans" subtitle="Daily teaching plans linked to assigned classes & subjects" />
            <DataTable
              data={lessonPlans}
              columns={[
                { header: 'Date', render: (r) => formatDateIN(r.lesson_date) },
                { header: 'Class', render: (r) => `${r.class_name} - ${r.section_name}` },
                { header: 'Subject', render: (r) => <Badge color="green">{r.subject_name}</Badge> },
                { header: 'Lesson Title & Objectives', render: (r) => <div><p className="font-medium">{r.title}</p><p className="text-[11px] text-slate-500">{r.objectives || r.teaching_method}</p></div> },
                { header: 'Teacher', accessor: 'teacher_name' },
                { header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
                ...(canSyllabus
                  ? [
                      {
                        header: 'Action',
                        align: 'right',
                        render: (r) => (
                          <button onClick={() => handleToggleLessonStatus(r)} className="rounded border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] hover:bg-slate-50">
                            Cycle Status
                          </button>
                        ),
                      },
                    ]
                  : []),
              ]}
            />
          </Card>
        </div>
      )}

      {/* 4. HOMEWORK & ASSIGNMENTS TAB */}
      {tab === 'homework' && (
        <Card>
          <CardHeader title="Homework & Assignments" subtitle={isTeacher ? 'Showing homework for your assigned classes & subjects' : 'School-wide homework register'} />
          <DataTable
            data={homework}
            columns={[
              { header: 'Class', render: (r) => `${r.class_name} - ${r.section_name}` },
              { header: 'Subject', render: (r) => <Badge color="blue">{r.subject_name}</Badge> },
              { header: 'Title & Instructions', render: (r) => <div><p className="font-medium">{r.title}</p><p className="text-[11px] text-slate-500">{r.description || '-'}</p></div> },
              { header: 'Assigned', render: (r) => formatDateIN(r.assigned_date) },
              { header: 'Due Date', render: (r) => <strong>{formatDateIN(r.due_date)}</strong> },
              { header: 'Teacher', accessor: 'teacher_name' },
            ]}
          />
        </Card>
      )}

      {/* 5. CLASSES & SECTIONS TAB */}
      {tab === 'classes' && !isTeacher && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {classes.map((c) => (
              <Card key={c.id} className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-semibold text-slate-900 dark:text-white">{c.name}</h3>
                    <p className="text-xs text-slate-500">{c.code} · {c.level}</p>
                  </div>
                  <Badge color="blue">{c.sections?.length || 0} sections</Badge>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {(c.sections || []).map((s) => (
                    <span key={s.id} className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs">
                      Sec {s.name} ({s.capacity})
                    </span>
                  ))}
                </div>
              </Card>
            ))}
          </div>

          {boardConfigs.length > 0 && (
            <Card>
              <CardHeader title="Board & Academic Structure Configuration" />
              <DataTable
                data={boardConfigs}
                columns={[
                  { header: 'Board', accessor: 'board_name' },
                  { header: 'Affiliation Code', accessor: 'affiliation_code' },
                  { header: 'Term Structure', accessor: 'term_structure' },
                  { header: 'Pass %', render: (r) => `${r.pass_percentage}%` },
                ]}
              />
            </Card>
          )}
        </div>
      )}

      {/* 6. SUBJECTS TAB */}
      {tab === 'subjects' && !isTeacher && (
        <Card>
          <CardHeader title="School Subjects Catalogue" subtitle="Configured subjects with default max & passing marks" />
          <DataTable
            data={subjects}
            columns={[
              { header: 'Code', accessor: 'code', render: (r) => <span className="font-mono text-xs">{r.code}</span> },
              { header: 'Subject Name', accessor: 'name', sortable: true },
              { header: 'Type', render: (r) => <Badge color="slate">{r.subject_type}</Badge> },
              { header: 'Max Marks', accessor: 'default_max_marks', align: 'right' },
              { header: 'Pass Marks', accessor: 'default_pass_marks', align: 'right' },
            ]}
          />
        </Card>
      )}

      {/* 7. ACADEMIC CALENDAR TAB */}
      {tab === 'calendar' && (
        <Card>
          <CardHeader title="Academic Calendar, Holidays & School Events" />
          <DataTable
            data={calendar}
            columns={[
              { header: 'Event Title', accessor: 'title', sortable: true },
              { header: 'Type', render: (r) => <Badge color={r.is_holiday ? 'red' : 'blue'}>{r.is_holiday ? 'Holiday' : r.event_type}</Badge> },
              { header: 'Start Date', render: (r) => formatDateIN(r.start_date) },
              { header: 'End Date', render: (r) => formatDateIN(r.end_date) },
              { header: 'Details', render: (r) => r.description || '-' },
            ]}
          />
        </Card>
      )}

      {/* MODALS */}
      <Modal open={clsOpen} onClose={() => setClsOpen(false)} title="Create New Class">
        <form onSubmit={handleCreateClass} className="space-y-3">
          <input required placeholder="Class Name (e.g. Class 8)" value={clsForm.name} onChange={(e) => setClsForm({ ...clsForm, name: e.target.value })} className={inputCls} />
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder="Code (e.g. C8)" value={clsForm.code} onChange={(e) => setClsForm({ ...clsForm, code: e.target.value })} className={inputCls} />
            <input type="number" placeholder="Order" value={clsForm.display_order} onChange={(e) => setClsForm({ ...clsForm, display_order: e.target.value })} className={inputCls} />
          </div>
          <select value={clsForm.level} onChange={(e) => setClsForm({ ...clsForm, level: e.target.value })} className={inputCls}>
            <option>Pre-Primary</option><option>Primary</option><option>Middle</option><option>Secondary</option><option>Senior Secondary</option>
          </select>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setClsOpen(false)} className={btnSecondary}>Cancel</button><button type="submit" className={btnPrimary}>Create</button></div>
        </form>
      </Modal>

      <Modal open={secOpen} onClose={() => setSecOpen(false)} title="Add Section to Class">
        <form onSubmit={handleCreateSection} className="space-y-3">
          <select required value={secForm.class_id} onChange={(e) => setSecForm({ ...secForm, class_id: e.target.value })} className={inputCls}>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder="Section Name (A, B, C)" value={secForm.name} onChange={(e) => setSecForm({ ...secForm, name: e.target.value })} className={inputCls} />
            <input type="number" placeholder="Capacity" value={secForm.capacity} onChange={(e) => setSecForm({ ...secForm, capacity: e.target.value })} className={inputCls} />
          </div>
          <input placeholder="Default Room Number (optional)" value={secForm.room_number} onChange={(e) => setSecForm({ ...secForm, room_number: e.target.value })} className={inputCls} />
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setSecOpen(false)} className={btnSecondary}>Cancel</button><button type="submit" className={btnPrimary}>Add Section</button></div>
        </form>
      </Modal>

      <Modal open={subOpen} onClose={() => setSubOpen(false)} title="Create Subject">
        <form onSubmit={handleCreateSubject} className="space-y-3">
          <input required placeholder="Subject Name (e.g. Mathematics)" value={subForm.name} onChange={(e) => setSubForm({ ...subForm, name: e.target.value })} className={inputCls} />
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder="Code (e.g. MATH)" value={subForm.code} onChange={(e) => setSubForm({ ...subForm, code: e.target.value })} className={inputCls} />
            <select value={subForm.subject_type} onChange={(e) => setSubForm({ ...subForm, subject_type: e.target.value })} className={inputCls}>
              <option>Core</option><option>Language</option><option>Elective</option><option>Co-Scholastic</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input type="number" placeholder="Max Marks" value={subForm.default_max_marks} onChange={(e) => setSubForm({ ...subForm, default_max_marks: e.target.value })} className={inputCls} />
            <input type="number" placeholder="Pass Marks" value={subForm.default_pass_marks} onChange={(e) => setSubForm({ ...subForm, default_pass_marks: e.target.value })} className={inputCls} />
          </div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setSubOpen(false)} className={btnSecondary}>Cancel</button><button type="submit" className={btnPrimary}>Save Subject</button></div>
        </form>
      </Modal>

      <Modal open={syllOpen} onClose={() => setSyllOpen(false)} title="Add Syllabus Chapter / Topic">
        <form onSubmit={handleCreateSyllabus} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <select required value={syllForm.class_id} onChange={(e) => setSyllForm({ ...syllForm, class_id: e.target.value })} className={inputCls}>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select required value={syllForm.subject_id} onChange={(e) => setSyllForm({ ...syllForm, subject_id: e.target.value })} className={inputCls}>
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <input required placeholder="Chapter Name" value={syllForm.chapter_name} onChange={(e) => setSyllForm({ ...syllForm, chapter_name: e.target.value })} className={inputCls} />
          <input required placeholder="Topic Name" value={syllForm.topic_name} onChange={(e) => setSyllForm({ ...syllForm, topic_name: e.target.value })} className={inputCls} />
          <div className="grid grid-cols-2 gap-3">
            <input type="date" value={syllForm.target_date} onChange={(e) => setSyllForm({ ...syllForm, target_date: e.target.value })} className={inputCls} />
            <input type="number" min="0" max="100" placeholder="Completion %" value={syllForm.completion_percent} onChange={(e) => setSyllForm({ ...syllForm, completion_percent: e.target.value })} className={inputCls} />
          </div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setSyllOpen(false)} className={btnSecondary}>Cancel</button><button type="submit" className={btnPrimary}>Save Topic</button></div>
        </form>
      </Modal>

      <Modal open={lpOpen} onClose={() => setLpOpen(false)} title="Create Lesson Plan">
        <form onSubmit={handleCreateLessonPlan} className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <select required value={lpForm.class_id} onChange={(e) => { const c = classes.find((x) => x.id === e.target.value); setLpForm({ ...lpForm, class_id: e.target.value, section_id: c?.sections?.[0]?.id || '' }); }} className={inputCls}>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select value={lpForm.section_id} onChange={(e) => setLpForm({ ...lpForm, section_id: e.target.value })} className={inputCls}>
              {(selectedLpCls?.sections || []).map((s) => <option key={s.id} value={s.id}>Sec {s.name}</option>)}
            </select>
            <select required value={lpForm.subject_id} onChange={(e) => setLpForm({ ...lpForm, subject_id: e.target.value })} className={inputCls}>
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <input required placeholder="Lesson Title" value={lpForm.title} onChange={(e) => setLpForm({ ...lpForm, title: e.target.value })} className={inputCls} />
          <div className="grid grid-cols-2 gap-3">
            <input type="date" required value={lpForm.lesson_date} onChange={(e) => setLpForm({ ...lpForm, lesson_date: e.target.value })} className={inputCls} />
            <input placeholder="Teaching Method" value={lpForm.teaching_method} onChange={(e) => setLpForm({ ...lpForm, teaching_method: e.target.value })} className={inputCls} />
          </div>
          <textarea rows={3} placeholder="Learning Objectives" value={lpForm.objectives} onChange={(e) => setLpForm({ ...lpForm, objectives: e.target.value })} className={inputCls} />
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setLpOpen(false)} className={btnSecondary}>Cancel</button><button type="submit" className={btnPrimary}>Save Lesson Plan</button></div>
        </form>
      </Modal>

      <Modal open={hwOpen} onClose={() => setHwOpen(false)} title="Assign Homework">
        <form onSubmit={handleCreateHomework} className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <select required value={hwForm.class_id} onChange={(e) => { const c = classes.find((x) => x.id === e.target.value); setHwForm({ ...hwForm, class_id: e.target.value, section_id: c?.sections?.[0]?.id || '' }); }} className={inputCls}>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select value={hwForm.section_id} onChange={(e) => setHwForm({ ...hwForm, section_id: e.target.value })} className={inputCls}>
              {(selectedHwCls?.sections || []).map((s) => <option key={s.id} value={s.id}>Sec {s.name}</option>)}
            </select>
            <select required value={hwForm.subject_id} onChange={(e) => setHwForm({ ...hwForm, subject_id: e.target.value })} className={inputCls}>
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <input required placeholder="Homework Title" value={hwForm.title} onChange={(e) => setHwForm({ ...hwForm, title: e.target.value })} className={inputCls} />
          <textarea rows={3} placeholder="Instructions / Questions" value={hwForm.description} onChange={(e) => setHwForm({ ...hwForm, description: e.target.value })} className={inputCls} />
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs block mb-1">Assigned Date</label><input type="date" required value={hwForm.assigned_date} onChange={(e) => setHwForm({ ...hwForm, assigned_date: e.target.value })} className={inputCls} /></div>
            <div><label className="text-xs block mb-1">Due Date</label><input type="date" required value={hwForm.due_date} onChange={(e) => setHwForm({ ...hwForm, due_date: e.target.value })} className={inputCls} /></div>
          </div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setHwOpen(false)} className={btnSecondary}>Cancel</button><button type="submit" className={btnPrimary}>Post Homework</button></div>
        </form>
      </Modal>

      <Modal open={evOpen} onClose={() => setEvOpen(false)} title="Add Academic Calendar Event">
        <form onSubmit={handleCreateEvent} className="space-y-3">
          <input required placeholder="Event Title" value={evForm.title} onChange={(e) => setEvForm({ ...evForm, title: e.target.value })} className={inputCls} />
          <div className="grid grid-cols-2 gap-3">
            <select value={evForm.event_type} onChange={(e) => setEvForm({ ...evForm, event_type: e.target.value, is_holiday: e.target.value === 'holiday' })} className={inputCls}>
              <option value="event">School Event</option><option value="holiday">Holiday</option><option value="exam">Examination</option><option value="sports">Sports</option>
            </select>
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={evForm.is_holiday} onChange={(e) => setEvForm({ ...evForm, is_holiday: e.target.checked })} /> Public / School Holiday</label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input type="date" required value={evForm.start_date} onChange={(e) => setEvForm({ ...evForm, start_date: e.target.value })} className={inputCls} />
            <input type="date" required value={evForm.end_date} onChange={(e) => setEvForm({ ...evForm, end_date: e.target.value })} className={inputCls} />
          </div>
          <textarea rows={2} placeholder="Description" value={evForm.description} onChange={(e) => setEvForm({ ...evForm, description: e.target.value })} className={inputCls} />
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setEvOpen(false)} className={btnSecondary}>Cancel</button><button type="submit" className={btnPrimary}>Save Event</button></div>
        </form>
      </Modal>
    </div>
  );
}
