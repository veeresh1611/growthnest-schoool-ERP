import React, { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatDateIN, todayISO } from '../../utils/format';
import { Card, DataTable, LoadingSpinner, Modal, PageHeader, StatusBadge, Tabs, btnPrimary, btnSecondary, inputCls } from '../../components/ui/Primitives';

export default function AcademicsPage() {
  const { selectedYearId, hasPermission } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState('classes');
  const [loading, setLoading] = useState(true);
  const [classes, setClasses] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [boards, setBoards] = useState([]);
  const [allocations, setAllocations] = useState([]);
  const [classTeachers, setClassTeachers] = useState([]);
  const [curricula, setCurricula] = useState([]);
  const [syllabi, setSyllabi] = useState([]);
  const [homework, setHomework] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [calendar, setCalendar] = useState([]);
  const [teachers, setTeachers] = useState([]);

  const [modalType, setModalType] = useState(null);
  const [form, setForm] = useState({});

  const loadAll = async () => {
    setLoading(true);
    try {
      const [cls, subs, bds, allc, cts, cur, syl, hw, mat, cal, tch] = await Promise.all([
        api.get('/academics/classes'),
        api.get('/academics/subjects'),
        api.get(`/academics/board-configs?academic_year_id=${selectedYearId}`),
        api.get(`/academics/subject-allocations?academic_year_id=${selectedYearId}`),
        api.get(`/academics/class-teachers?academic_year_id=${selectedYearId}`),
        api.get('/academics/curricula'),
        api.get('/academics/syllabi'),
        api.get('/academics/homework'),
        api.get('/academics/study-materials'),
        api.get(`/academics/calendar?academic_year_id=${selectedYearId}`),
        api.get('/teachers'),
      ]);
      setClasses(cls); setSubjects(subs); setBoards(bds); setAllocations(allc);
      setClassTeachers(cts); setCurricula(cur); setSyllabi(syl); setHomework(hw);
      setMaterials(mat); setCalendar(cal); setTeachers(tch);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedYearId) loadAll();
  }, [selectedYearId]);

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      if (modalType === 'class') await api.post('/academics/classes', form);
      if (modalType === 'section') await api.post('/academics/sections', form);
      if (modalType === 'subject') await api.post('/academics/subjects', form);
      if (modalType === 'board') await api.post('/academics/board-configs', { ...form, academic_year_id: selectedYearId });
      if (modalType === 'homework') await api.post('/academics/homework', { ...form, academic_year_id: selectedYearId, assigned_date: todayISO() });
      if (modalType === 'material') await api.post('/academics/study-materials', { ...form, academic_year_id: selectedYearId });
      if (modalType === 'event') await api.post('/academics/calendar', { ...form, academic_year_id: selectedYearId });
      toast.success('Saved successfully');
      setModalType(null);
      setForm({});
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div>
      <PageHeader
        title="Academic Management"
        subtitle="Configurable CBSE / ICSE / State Board structures, classes, sections, subjects, homework, study materials & calendar"
        actions={
          hasPermission('academics.write') && (
            <>
              <button onClick={() => { setForm({ level: 'Primary', display_order: classes.length + 1 }); setModalType('class'); }} className={btnSecondary}><Plus className="h-4 w-4" /> Class</button>
              <button onClick={() => { setForm({ subject_type: 'Core', default_max_marks: 100, default_pass_marks: 33 }); setModalType('subject'); }} className={btnSecondary}><Plus className="h-4 w-4" /> Subject</button>
              <button onClick={() => { setForm({ class_id: classes[0]?.id, subject_id: subjects[0]?.id, due_date: todayISO() }); setModalType('homework'); }} className={btnPrimary}><Plus className="h-4 w-4" /> Assign Homework</button>
            </>
          )
        }
      />

      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'classes', label: `Classes & Sections (${classes.length})` },
          { id: 'subjects', label: `Subjects & Allocation (${subjects.length})` },
          { id: 'board', label: 'Board & Curriculum' },
          { id: 'homework', label: `Homework & Materials (${homework.length + materials.length})` },
          { id: 'calendar', label: `Calendar & Holidays (${calendar.length})` },
        ]}
      />

      {loading ? (
        <LoadingSpinner />
      ) : (
        <>
          {tab === 'classes' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {classes.map((c) => (
                <Card
                  key={c.id}
                  title={c.name}
                  subtitle={`${c.level} · Code: ${c.code}`}
                  action={
                    hasPermission('academics.write') && (
                      <button onClick={() => { setForm({ class_id: c.id, capacity: 40 }); setModalType('section'); }} className="text-xs font-medium text-brand-700 hover:underline">+ Section</button>
                    )
                  }
                >
                  <div className="flex flex-wrap gap-2">
                    {(c.sections || []).map((s) => (
                      <span key={s.id} className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-xs font-medium">
                        Sec {s.name} (Cap {s.capacity})
                      </span>
                    ))}
                  </div>
                </Card>
              ))}
            </div>
          )}

          {tab === 'subjects' && (
            <div className="space-y-5">
              <Card title="Subject Catalogue">
                <DataTable
                  data={subjects}
                  columns={[
                    { header: 'Code', accessor: 'code' },
                    { header: 'Subject Name', accessor: 'name', sortable: true },
                    { header: 'Type', accessor: 'subject_type' },
                    { header: 'Default Max', accessor: 'default_max_marks', align: 'right' },
                    { header: 'Pass Marks', accessor: 'default_pass_marks', align: 'right' },
                  ]}
                />
              </Card>
              <Card title="Class-wise Subject & Teacher Allocations">
                <DataTable
                  data={allocations}
                  columns={[
                    { header: 'Class', accessor: 'class_name' },
                    { header: 'Section', accessor: 'section_name' },
                    { header: 'Subject', accessor: 'subject_name' },
                    { header: 'Assigned Teacher', accessor: 'teacher_name' },
                    { header: 'Periods/Wk', accessor: 'periods_per_week', align: 'right' },
                  ]}
                />
              </Card>
            </div>
          )}

          {tab === 'board' && (
            <div className="space-y-5">
              <Card
                title="Configurable School Board Settings"
                action={hasPermission('academics.write') && <button onClick={() => { setForm({ board_name: 'CBSE', pass_percentage: 33 }); setModalType('board'); }} className={btnSecondary}>+ Add Board Config</button>}
              >
                <DataTable
                  data={boards}
                  columns={[
                    { header: 'Board', accessor: 'board_name' },
                    { header: 'Affiliation', accessor: 'affiliation_code' },
                    { header: 'Pass %', accessor: 'pass_percentage', render: (r) => `${r.pass_percentage}%` },
                    { header: 'Term Structure', accessor: 'term_structure' },
                  ]}
                />
              </Card>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <Card title="Curriculum Units">
                  <DataTable data={curricula} columns={[{ header: 'Class', accessor: 'class_name' }, { header: 'Subject', accessor: 'subject_name' }, { header: 'Unit', accessor: 'unit_title' }, { header: 'Term', accessor: 'term' }]} />
                </Card>
                <Card title="Syllabus Progress Tracker">
                  <DataTable data={syllabi} columns={[{ header: 'Class', accessor: 'class_name' }, { header: 'Chapter', accessor: 'chapter_name' }, { header: 'Progress', accessor: 'completion_percent', render: (r) => `${r.completion_percent}%` }, { header: 'Status', accessor: 'status', render: (r) => <StatusBadge status={r.status} /> }]} />
                </Card>
              </div>
            </div>
          )}

          {tab === 'homework' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <Card title="Homework & Assignments">
                <DataTable data={homework} columns={[{ header: 'Class', accessor: 'class_name' }, { header: 'Subject', accessor: 'subject_name' }, { header: 'Title', accessor: 'title' }, { header: 'Due Date', accessor: 'due_date', render: (r) => formatDateIN(r.due_date) }]} />
              </Card>
              <Card
                title="Study Materials"
                action={hasPermission('academics.write') && <button onClick={() => { setForm({ class_id: classes[0]?.id, subject_id: subjects[0]?.id, material_type: 'Notes' }); setModalType('material'); }} className={btnSecondary}>+ Share Material</button>}
              >
                <DataTable data={materials} columns={[{ header: 'Class', accessor: 'class_name' }, { header: 'Subject', accessor: 'subject_name' }, { header: 'Title', accessor: 'title' }, { header: 'Type', accessor: 'material_type' }]} />
              </Card>
            </div>
          )}

          {tab === 'calendar' && (
            <Card
              title="Academic Calendar, Holidays & Events"
              action={hasPermission('academics.write') && <button onClick={() => { setForm({ event_type: 'event', start_date: todayISO(), end_date: todayISO(), is_holiday: false }); setModalType('event'); }} className={btnPrimary}>+ Add Event</button>}
            >
              <DataTable
                data={calendar}
                columns={[
                  { header: 'Event Title', accessor: 'title', sortable: true },
                  { header: 'Type', accessor: 'event_type', render: (r) => <StatusBadge status={r.event_type} /> },
                  { header: 'Start Date', accessor: 'start_date', render: (r) => formatDateIN(r.start_date) },
                  { header: 'End Date', accessor: 'end_date', render: (r) => formatDateIN(r.end_date) },
                  { header: 'Holiday', accessor: 'is_holiday', render: (r) => (r.is_holiday ? 'Yes' : 'No') },
                ]}
              />
            </Card>
          )}
        </>
      )}

      <Modal open={!!modalType} onClose={() => setModalType(null)} title={`Add ${modalType || ''}`}>
        <form onSubmit={handleSave} className="space-y-3">
          {modalType === 'class' && (
            <>
              <input required placeholder="Class Name (e.g. Class 9)" value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} />
              <input required placeholder="Code (e.g. C9)" value={form.code || ''} onChange={(e) => setForm({ ...form, code: e.target.value })} className={inputCls} />
              <select value={form.level || 'Primary'} onChange={(e) => setForm({ ...form, level: e.target.value })} className={inputCls}><option>Pre-Primary</option><option>Primary</option><option>Middle</option><option>Secondary</option><option>Senior Secondary</option></select>
            </>
          )}
          {modalType === 'section' && (
            <>
              <input required placeholder="Section Name (e.g. C)" value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} />
              <input type="number" placeholder="Capacity" value={form.capacity || 40} onChange={(e) => setForm({ ...form, capacity: Number(e.target.value) })} className={inputCls} />
            </>
          )}
          {modalType === 'subject' && (
            <>
              <input required placeholder="Subject Name" value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} />
              <input required placeholder="Code (e.g. PHY)" value={form.code || ''} onChange={(e) => setForm({ ...form, code: e.target.value })} className={inputCls} />
              <select value={form.subject_type || 'Core'} onChange={(e) => setForm({ ...form, subject_type: e.target.value })} className={inputCls}><option>Core</option><option>Elective</option><option>Language</option><option>Co-Scholastic</option></select>
            </>
          )}
          {modalType === 'board' && (
            <>
              <select value={form.board_name || 'CBSE'} onChange={(e) => setForm({ ...form, board_name: e.target.value })} className={inputCls}><option>CBSE</option><option>ICSE</option><option>State Board</option><option>IB</option><option>Other</option></select>
              <input placeholder="Affiliation Code" value={form.affiliation_code || ''} onChange={(e) => setForm({ ...form, affiliation_code: e.target.value })} className={inputCls} />
              <input type="number" placeholder="Minimum Pass %" value={form.pass_percentage || 33} onChange={(e) => setForm({ ...form, pass_percentage: Number(e.target.value) })} className={inputCls} />
            </>
          )}
          {(modalType === 'homework' || modalType === 'material') && (
            <>
              <select value={form.class_id || ''} onChange={(e) => setForm({ ...form, class_id: e.target.value })} className={inputCls}>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
              <select value={form.subject_id || ''} onChange={(e) => setForm({ ...form, subject_id: e.target.value })} className={inputCls}>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
              <input required placeholder="Title" value={form.title || ''} onChange={(e) => setForm({ ...form, title: e.target.value })} className={inputCls} />
              <textarea rows={2} placeholder="Description" value={form.description || ''} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputCls} />
              {modalType === 'homework' && <input type="date" required value={form.due_date || todayISO()} onChange={(e) => setForm({ ...form, due_date: e.target.value })} className={inputCls} />}
            </>
          )}
          {modalType === 'event' && (
            <>
              <input required placeholder="Event Title" value={form.title || ''} onChange={(e) => setForm({ ...form, title: e.target.value })} className={inputCls} />
              <select value={form.event_type || 'event'} onChange={(e) => setForm({ ...form, event_type: e.target.value, is_holiday: e.target.value === 'holiday' })} className={inputCls}><option value="event">School Event</option><option value="holiday">Holiday</option><option value="exam">Examination</option><option value="ptm">PTM</option><option value="sports">Sports</option></select>
              <div className="grid grid-cols-2 gap-2">
                <input type="date" required value={form.start_date || todayISO()} onChange={(e) => setForm({ ...form, start_date: e.target.value, end_date: e.target.value })} className={inputCls} />
                <input type="date" required value={form.end_date || todayISO()} onChange={(e) => setForm({ ...form, end_date: e.target.value })} className={inputCls} />
              </div>
            </>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalType(null)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>Save</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
