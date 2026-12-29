import React, { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Card, LoadingSpinner, Modal, PageHeader, btnPrimary, btnSecondary, inputCls } from '../../components/ui/Primitives';

const DAYS = [
  { id: 1, name: 'Monday' },
  { id: 2, name: 'Tuesday' },
  { id: 3, name: 'Wednesday' },
  { id: 4, name: 'Thursday' },
  { id: 5, name: 'Friday' },
  { id: 6, name: 'Saturday' },
];

export default function TimetablePage() {
  const { selectedYearId, hasPermission } = useAuth();
  const toast = useToast();
  const [classes, setClasses] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [periods, setPeriods] = useState([]);
  const [entries, setEntries] = useState([]);
  const [classId, setClassId] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [loading, setLoading] = useState(true);
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState({ day_of_week: 1, period_id: '', subject_id: '', teacher_id: '', classroom_id: '' });

  const loadMeta = async () => {
    const [cls, subs, tchs, rms, pers] = await Promise.all([
      api.get('/academics/classes'),
      api.get('/academics/subjects'),
      api.get('/teachers'),
      api.get('/academics/classrooms'),
      api.get('/timetable/periods'),
    ]);
    setClasses(cls); setSubjects(subs); setTeachers(tchs); setRooms(rms); setPeriods(pers);
    if (cls.length && !classId) {
      setClassId(cls[0].id);
      setSectionId(cls[0].sections?.[0]?.id || '');
    }
    const teachingPer = pers.find((p) => !p.is_break);
    setForm((f) => ({
      ...f,
      period_id: teachingPer?.id || '',
      subject_id: subs[0]?.id || '',
      teacher_id: tchs[0]?.id || '',
      classroom_id: rms[0]?.id || '',
    }));
  };

  useEffect(() => {
    loadMeta().catch((e) => toast.error(e.message));
  }, []);

  const loadEntries = async () => {
    if (!classId || !sectionId) return;
    setLoading(true);
    try {
      const list = await api.get(`/timetable/entries?class_id=${classId}&section_id=${sectionId}&academic_year_id=${selectedYearId}`);
      setEntries(list);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEntries();
  }, [classId, sectionId, selectedYearId]);

  const handleAdd = async (e) => {
    e.preventDefault();
    try {
      await api.post('/timetable/entries', {
        academic_year_id: selectedYearId,
        class_id: classId,
        section_id: sectionId,
        day_of_week: Number(form.day_of_week),
        period_id: form.period_id,
        subject_id: form.subject_id,
        teacher_id: form.teacher_id,
        classroom_id: form.classroom_id || null,
      });
      toast.success('Timetable period scheduled (zero conflicts verified)');
      setAddOpen(false);
      loadEntries();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const activeCls = classes.find((c) => c.id === classId);
  const entryMap = {};
  entries.forEach((e) => {
    entryMap[`${e.day_of_week}-${e.period_id}`] = e;
  });

  return (
    <div>
      <PageHeader
        title="Timetable & Period Scheduling"
        subtitle="Class-wise and teacher-wise schedules with automatic teacher & classroom overlap conflict prevention"
        actions={
          <div className="flex flex-wrap gap-2">
            <select value={classId} onChange={(e) => { const c = classes.find((x) => x.id === e.target.value); setClassId(e.target.value); setSectionId(c?.sections?.[0]?.id || ''); }} className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs">
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select value={sectionId} onChange={(e) => setSectionId(e.target.value)} className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs">
              {(activeCls?.sections || []).map((s) => <option key={s.id} value={s.id}>Section {s.name}</option>)}
            </select>
            {hasPermission('timetable.write') && (
              <button onClick={() => setAddOpen(true)} className={btnPrimary}><Plus className="h-4 w-4" /> Assign Slot</button>
            )}
          </div>
        }
      />

      {loading ? (
        <LoadingSpinner />
      ) : (
        <Card noPadding>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                  <th className="p-3 font-semibold w-28">Day</th>
                  {periods.map((p) => (
                    <th key={p.id} className="p-3 font-semibold border-l border-slate-200 dark:border-slate-700">
                      <div>{p.name}</div>
                      <div className="text-[10px] font-normal text-slate-500 tabular-nums">{p.start_time}–{p.end_time}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {DAYS.map((d) => (
                  <tr key={d.id}>
                    <td className="p-3 font-semibold text-slate-800 dark:text-slate-200 bg-slate-50/50 dark:bg-slate-900">{d.name}</td>
                    {periods.map((p) => {
                      if (p.is_break) {
                        return <td key={p.id} className="p-2 text-center bg-amber-50/50 dark:bg-amber-950/20 text-amber-700 dark:text-amber-400 font-medium border-l border-slate-200 dark:border-slate-800">Break</td>;
                      }
                      const slot = entryMap[`${d.id}-${p.id}`];
                      return (
                        <td key={p.id} className="p-2.5 border-l border-slate-200 dark:border-slate-800 align-top min-w-[140px]">
                          {slot ? (
                            <div className="rounded bg-brand-50/80 dark:bg-brand-950/40 border border-brand-200 dark:border-brand-900 p-2 relative group">
                              <p className="font-semibold text-brand-900 dark:text-brand-200">{slot.subject_name}</p>
                              <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">{slot.teacher_name}</p>
                              <p className="text-[10px] text-slate-400">{slot.classroom_name}</p>
                              {hasPermission('timetable.write') && (
                                <button
                                  onClick={async () => { await api.del(`/timetable/entries/${slot.id}`); loadEntries(); }}
                                  className="absolute top-1.5 right-1.5 opacity-0 group-hover:opacity-100 text-red-500 hover:text-red-700"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-300 dark:text-slate-700">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Assign Timetable Slot" subtitle="Backend validates teacher & classroom conflicts automatically">
        <form onSubmit={handleAdd} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <select value={form.day_of_week} onChange={(e) => setForm({ ...form, day_of_week: e.target.value })} className={inputCls}>
              {DAYS.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
            <select value={form.period_id} onChange={(e) => setForm({ ...form, period_id: e.target.value })} className={inputCls}>
              {periods.filter((p) => !p.is_break).map((p) => <option key={p.id} value={p.id}>{p.name} ({p.start_time})</option>)}
            </select>
            <select value={form.subject_id} onChange={(e) => setForm({ ...form, subject_id: e.target.value })} className={inputCls}>
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select value={form.teacher_id} onChange={(e) => setForm({ ...form, teacher_id: e.target.value })} className={inputCls}>
              {teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
            </select>
          </div>
          <select value={form.classroom_id} onChange={(e) => setForm({ ...form, classroom_id: e.target.value })} className={inputCls}>
            <option value="">Optional Classroom</option>
            {rooms.map((r) => <option key={r.id} value={r.id}>{r.name} ({r.building})</option>)}
          </select>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAddOpen(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>Save Slot</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
