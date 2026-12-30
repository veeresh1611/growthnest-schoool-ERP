import React, { useEffect, useState } from 'react';
import { Plus, Trash2, Edit3, Clock, DoorOpen, ShieldCheck } from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  Card,
  DataTable,
  LoadingSpinner,
  Modal,
  PageHeader,
  StatusBadge,
  Tabs,
  btnPrimary,
  btnSecondary,
  inputCls,
} from '../../components/ui/Primitives';

const ALL_DAYS = [
  { id: 1, name: 'Monday' },
  { id: 2, name: 'Tuesday' },
  { id: 3, name: 'Wednesday' },
  { id: 4, name: 'Thursday' },
  { id: 5, name: 'Friday' },
  { id: 6, name: 'Saturday' },
  { id: 7, name: 'Sunday' },
];

export default function TimetablePage({ embedded = false }) {
  const { selectedYearId, hasPermission, user } = useAuth();
  const toast = useToast();

  const [tab, setTab] = useState('grid');
  const [classes, setClasses] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [periods, setPeriods] = useState([]);
  const [entries, setEntries] = useState([]);
  const [approvals, setApprovals] = useState([]);
  const [classId, setClassId] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [includeSunday, setIncludeSunday] = useState(false);
  const [loading, setLoading] = useState(true);

  // Assign Slot Modal
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState({ day_of_week: 1, period_id: '', subject_id: '', teacher_id: '', classroom_id: '' });

  // Period Add/Edit Modal
  const [periodModal, setPeriodModal] = useState(null);

  // Room Add/Edit Modal
  const [roomModal, setRoomModal] = useState(null);

  const canWriteTT = hasPermission('timetable.write');
  const canApproveTT = hasPermission('timetable.approve');
  const canWriteRooms = hasPermission('academics.write');
  const isTeacher = user?.role === 'teacher';

  const loadMeta = async () => {
    const [cls, subs, tchs, rms, pers] = await Promise.all([
      api.get('/academics/classes'),
      api.get('/academics/subjects'),
      api.get('/teachers'),
      api.get('/academics/classrooms'),
      api.get('/timetable/periods'),
    ]);
    setClasses(cls);
    setSubjects(subs);
    setTeachers(tchs);
    setRooms(rms);
    setPeriods(pers);
    if (cls.length && !classId) {
      setClassId(cls[0].id);
      setSectionId(cls[0].sections?.[0]?.id || '');
    }
    const teachingPer = pers.find((p) => !p.is_break);
    setForm((f) => ({
      ...f,
      period_id: f.period_id || teachingPer?.id || '',
      subject_id: f.subject_id || subs[0]?.id || '',
      teacher_id: f.teacher_id || tchs[0]?.id || '',
      classroom_id: f.classroom_id || rms[0]?.id || '',
    }));
  };

  useEffect(() => {
    loadMeta().catch((e) => toast.error(e.message));
  }, []);

  const loadEntries = async () => {
    if (!isTeacher && (!classId || !sectionId)) return;
    setLoading(true);
    try {
      const qs = isTeacher
        ? `academic_year_id=${selectedYearId}`
        : `class_id=${classId}&section_id=${sectionId}&academic_year_id=${selectedYearId}`;
      const [list, appr] = await Promise.all([
        api.get(`/timetable/entries?${qs}`),
        api.get(`/timetable/approvals?academic_year_id=${selectedYearId}`).catch(() => []),
      ]);
      setEntries(list);
      setApprovals(appr || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  const toggleApproval = async (nextStatus) => {
    if (!classId || !sectionId) return;
    try {
      await api.post('/timetable/approvals', {
        academic_year_id: selectedYearId,
        class_id: classId,
        section_id: sectionId,
        status: nextStatus,
      });
      toast.success(nextStatus === 'approved' ? 'Timetable approved by Principal' : 'Timetable reverted to Draft');
      loadEntries();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const currentApproval = approvals.find((a) => a.class_id === classId && a.section_id === sectionId);

  useEffect(() => {
    loadEntries();
  }, [classId, sectionId, selectedYearId]);

  const handleAddSlot = async (e) => {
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

  const handleSavePeriod = async (e) => {
    e.preventDefault();
    try {
      const body = {
        period_number: Number(periodModal.period_number),
        name: periodModal.name,
        start_time: periodModal.start_time,
        end_time: periodModal.end_time,
        is_break: Boolean(periodModal.is_break),
      };
      if (periodModal.mode === 'edit') {
        await api.put(`/timetable/periods/${periodModal.id}`, body);
        toast.success('Period timing updated');
      } else {
        await api.post('/timetable/periods', body);
        toast.success('New period timing added');
      }
      setPeriodModal(null);
      await loadMeta();
      await loadEntries();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDeletePeriod = async (p) => {
    try {
      await api.del(`/timetable/periods/${p.id}`);
      toast.success(`Removed "${p.name}"`);
      await loadMeta();
      await loadEntries();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSaveRoom = async (e) => {
    e.preventDefault();
    try {
      const body = {
        name: roomModal.name,
        building: roomModal.building || null,
        floor: roomModal.floor || null,
        capacity: Number(roomModal.capacity || 40),
        room_type: roomModal.room_type || 'Classroom',
      };
      if (roomModal.mode === 'edit') {
        await api.put(`/academics/classrooms/${roomModal.id}`, body);
        toast.success('Room updated');
      } else {
        await api.post('/academics/classrooms', body);
        toast.success('Room number added');
      }
      setRoomModal(null);
      await loadMeta();
      await loadEntries();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDeleteRoom = async (rm) => {
    try {
      await api.del(`/academics/classrooms/${rm.id}`);
      toast.success(`Removed room "${rm.name}"`);
      await loadMeta();
      await loadEntries();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const activeCls = classes.find((c) => c.id === classId);
  const visibleDays = includeSunday ? ALL_DAYS : ALL_DAYS.slice(0, 6);
  const entryMap = {};
  entries.forEach((e) => {
    entryMap[`${e.day_of_week}-${e.period_id}`] = e;
  });

  const openQuickAssign = (dayId, periodId) => {
    if (!canWriteTT) return;
    setForm((f) => ({ ...f, day_of_week: dayId, period_id: periodId }));
    setAddOpen(true);
  };

  return (
    <div>
      {!embedded && (
        <PageHeader
          title="Timetable, Timings & Rooms"
          subtitle="Configure custom school timings, days (Mon–Sat / Sun), room numbers, and conflict-checked weekly schedules"
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex flex-wrap items-center gap-2">
          {tab === 'grid' && !isTeacher && (
            <>
              <select
                value={classId}
                onChange={(e) => {
                  const c = classes.find((x) => x.id === e.target.value);
                  setClassId(e.target.value);
                  setSectionId(c?.sections?.[0]?.id || '');
                }}
                className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                value={sectionId}
                onChange={(e) => setSectionId(e.target.value)}
                className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs"
              >
                {(activeCls?.sections || []).map((s) => (
                  <option key={s.id} value={s.id}>
                    Section {s.name}
                  </option>
                ))}
              </select>
              <StatusBadge status={currentApproval?.status === 'approved' ? 'approved' : 'draft'} />
              {canApproveTT && (
                <button
                  onClick={() => toggleApproval(currentApproval?.status === 'approved' ? 'draft' : 'approved')}
                  className={currentApproval?.status === 'approved' ? btnSecondary : btnPrimary}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {currentApproval?.status === 'approved' ? 'Revert Draft' : 'Approve Timetable'}
                </button>
              )}
            </>
          )}
          {tab === 'grid' && (
            <label className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs cursor-pointer">
              <input type="checkbox" checked={includeSunday} onChange={(e) => setIncludeSunday(e.target.checked)} />
              Include Sunday
            </label>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {tab === 'grid' && canWriteTT && (
            <button onClick={() => setAddOpen(true)} className={btnPrimary}>
              <Plus className="h-4 w-4" /> Assign Slot
            </button>
          )}
          {tab === 'periods' && canWriteTT && (
            <button
              onClick={() => {
                const nextNo = (periods[periods.length - 1]?.period_number || 0) + 1;
                const lastEnd = periods[periods.length - 1]?.end_time || '08:30';
                setPeriodModal({
                  mode: 'create',
                  period_number: nextNo,
                  name: `Period ${nextNo}`,
                  start_time: lastEnd,
                  end_time: '15:30',
                  is_break: false,
                });
              }}
              className={btnPrimary}
            >
              <Clock className="h-4 w-4" /> Add Period / Break
            </button>
          )}
          {tab === 'rooms' && canWriteRooms && (
            <button
              onClick={() =>
                setRoomModal({ mode: 'create', name: '', building: 'Main Block', floor: '1st Floor', capacity: 40, room_type: 'Classroom' })
              }
              className={btnPrimary}
            >
              <DoorOpen className="h-4 w-4" /> Add Room Number
            </button>
          )}
        </div>
      </div>

      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'grid', label: 'Weekly Timetable Grid' },
          { id: 'periods', label: `Periods & Timings (${periods.length})` },
          { id: 'rooms', label: `Room Numbers (${rooms.length})` },
        ]}
      />

      {/* TAB 1: WEEKLY TIMETABLE GRID */}
      {tab === 'grid' &&
        (loading ? (
          <LoadingSpinner />
        ) : (
          <Card noPadding>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                    <th className="p-3 font-semibold w-28">Day</th>
                    {periods.map((p) => (
                      <th key={p.id} className="p-3 font-semibold border-l border-slate-200 dark:border-slate-700 whitespace-nowrap">
                        <div>{p.name}</div>
                        <div className="text-[10px] font-normal text-slate-500 tabular-nums">
                          {p.start_time} – {p.end_time}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {visibleDays.map((d) => (
                    <tr key={d.id}>
                      <td className="p-3 font-semibold text-slate-800 dark:text-slate-200 bg-slate-50/50 dark:bg-slate-900">
                        {d.name}
                      </td>
                      {periods.map((p) => {
                        if (p.is_break) {
                          return (
                            <td
                              key={p.id}
                              className="p-2 text-center bg-amber-50/60 dark:bg-amber-950/20 text-amber-700 dark:text-amber-400 font-medium border-l border-slate-200 dark:border-slate-800"
                            >
                              {p.name}
                            </td>
                          );
                        }
                        const slot = entryMap[`${d.id}-${p.id}`];
                        return (
                          <td key={p.id} className="p-2 border-l border-slate-200 dark:border-slate-800 align-top min-w-[132px]">
                            {slot ? (
                              <div className="rounded bg-brand-50/80 dark:bg-brand-950/40 border border-brand-200 dark:border-brand-900 p-2 relative group">
                                <p className="font-semibold text-brand-900 dark:text-brand-200">{slot.subject_name}</p>
                                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">{slot.teacher_name}</p>
                                <p className="text-[10px] text-slate-500 font-medium mt-0.5">{slot.classroom_name}</p>
                                {canWriteTT && (
                                  <button
                                    onClick={async () => {
                                      await api.del(`/timetable/entries/${slot.id}`);
                                      loadEntries();
                                    }}
                                    className="absolute top-1.5 right-1.5 opacity-0 group-hover:opacity-100 text-red-500 hover:text-red-700"
                                    title="Remove slot"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            ) : canWriteTT ? (
                              <button
                                type="button"
                                onClick={() => openQuickAssign(d.id, p.id)}
                                className="w-full h-12 rounded border border-dashed border-slate-200 dark:border-slate-800 text-slate-300 hover:border-brand-500 hover:text-brand-700 hover:bg-brand-50/30 transition-colors flex items-center justify-center"
                                title={`Assign ${d.name} ${p.name}`}
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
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
        ))}

      {/* TAB 2: PERIODS & TIMINGS */}
      {tab === 'periods' && (
        <Card title="School Periods & Break Timings" subtitle="Add or edit periods for any start/end time (e.g. 08:00 to 16:00)">
          <DataTable
            data={periods}
            columns={[
              { header: 'Order #', accessor: 'period_number', sortable: true },
              { header: 'Period / Break Name', accessor: 'name', render: (r) => <span className="font-medium">{r.name}</span> },
              { header: 'Start Time', accessor: 'start_time', render: (r) => <span className="font-mono text-xs">{r.start_time}</span> },
              { header: 'End Time', accessor: 'end_time', render: (r) => <span className="font-mono text-xs">{r.end_time}</span> },
              { header: 'Type', render: (r) => <StatusBadge status={r.is_break ? 'pending' : 'active'} /> },
              {
                header: 'Actions',
                render: (r) =>
                  canWriteTT ? (
                    <div className="flex gap-1.5">
                      <button
                        onClick={() => setPeriodModal({ mode: 'edit', ...r })}
                        className="rounded border border-slate-200 dark:border-slate-700 p-1 text-slate-600 hover:text-brand-700"
                        title="Edit Period Timing"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => handleDeletePeriod(r)}
                        className="rounded border border-red-200 dark:border-red-900 p-1 text-red-600 hover:bg-red-50"
                        title="Delete Period"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    '-'
                  ),
              },
            ]}
          />
        </Card>
      )}

      {/* TAB 3: ROOM NUMBERS */}
      {tab === 'rooms' && (
        <Card title="School Room Numbers & Classrooms" subtitle="Add or edit room numbers (e.g. Room 101, Lab 2) to allocate in timetables">
          <DataTable
            data={rooms}
            columns={[
              { header: 'Room Number / Name', accessor: 'name', sortable: true, render: (r) => <span className="font-semibold">{r.name}</span> },
              { header: 'Building / Block', accessor: 'building' },
              { header: 'Floor', accessor: 'floor' },
              { header: 'Room Type', accessor: 'room_type' },
              { header: 'Capacity', accessor: 'capacity', align: 'right' },
              {
                header: 'Actions',
                render: (r) =>
                  canWriteRooms ? (
                    <div className="flex gap-1.5">
                      <button
                        onClick={() => setRoomModal({ mode: 'edit', ...r })}
                        className="rounded border border-slate-200 dark:border-slate-700 p-1 text-slate-600 hover:text-brand-700"
                        title="Edit Room Number"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => handleDeleteRoom(r)}
                        className="rounded border border-red-200 dark:border-red-900 p-1 text-red-600 hover:bg-red-50"
                        title="Delete Room"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    '-'
                  ),
              },
            ]}
          />
        </Card>
      )}

      {/* ASSIGN TIMETABLE SLOT MODAL */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Assign Timetable Slot" subtitle="Prevents overlapping teacher or room conflicts automatically">
        <form onSubmit={handleAddSlot} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium block mb-1">Day</label>
              <select value={form.day_of_week} onChange={(e) => setForm({ ...form, day_of_week: e.target.value })} className={inputCls}>
                {ALL_DAYS.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Period &amp; Timing</label>
              <select value={form.period_id} onChange={(e) => setForm({ ...form, period_id: e.target.value })} className={inputCls}>
                {periods.filter((p) => !p.is_break).map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({p.start_time}–{p.end_time})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Subject</label>
              <select value={form.subject_id} onChange={(e) => setForm({ ...form, subject_id: e.target.value })} className={inputCls}>
                {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Teacher</label>
              <select value={form.teacher_id} onChange={(e) => setForm({ ...form, teacher_id: e.target.value })} className={inputCls}>
                {teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="text-xs font-medium block mb-1">Room Number</label>
            <select value={form.classroom_id} onChange={(e) => setForm({ ...form, classroom_id: e.target.value })} className={inputCls}>
              <option value="">No room assigned</option>
              {rooms.map((r) => <option key={r.id} value={r.id}>{r.name} {r.building ? `(${r.building})` : ''}</option>)}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAddOpen(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>Save Slot</button>
          </div>
        </form>
      </Modal>

      {/* ADD / EDIT PERIOD TIMING MODAL */}
      <Modal open={!!periodModal} onClose={() => setPeriodModal(null)} title={periodModal?.mode === 'edit' ? 'Edit Period Timing' : 'Add New Period / Break'}>
        {periodModal && (
          <form onSubmit={handleSavePeriod} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div><label className="text-xs font-medium block mb-1">Order Number *</label><input type="number" min="1" required value={periodModal.period_number} onChange={(e) => setPeriodModal({ ...periodModal, period_number: e.target.value })} className={inputCls} /></div>
              <div><label className="text-xs font-medium block mb-1">Period / Break Label *</label><input required value={periodModal.name} onChange={(e) => setPeriodModal({ ...periodModal, name: e.target.value })} className={inputCls} placeholder="e.g. Period 8 or Lunch Break" /></div>
              <div><label className="text-xs font-medium block mb-1">Start Time (24h) *</label><input type="time" required value={periodModal.start_time} onChange={(e) => setPeriodModal({ ...periodModal, start_time: e.target.value })} className={inputCls} /></div>
              <div><label className="text-xs font-medium block mb-1">End Time (24h) *</label><input type="time" required value={periodModal.end_time} onChange={(e) => setPeriodModal({ ...periodModal, end_time: e.target.value })} className={inputCls} /></div>
            </div>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input type="checkbox" checked={periodModal.is_break} onChange={(e) => setPeriodModal({ ...periodModal, is_break: e.target.checked })} />
              Mark this slot as a Break / Lunch period
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setPeriodModal(null)} className={btnSecondary}>Cancel</button>
              <button type="submit" className={btnPrimary}>Save Timing</button>
            </div>
          </form>
        )}
      </Modal>

      {/* ADD / EDIT ROOM NUMBER MODAL */}
      <Modal open={!!roomModal} onClose={() => setRoomModal(null)} title={roomModal?.mode === 'edit' ? 'Edit Room Number' : 'Add Room Number'}>
        {roomModal && (
          <form onSubmit={handleSaveRoom} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div><label className="text-xs font-medium block mb-1">Room Number / Name *</label><input required value={roomModal.name} onChange={(e) => setRoomModal({ ...roomModal, name: e.target.value })} className={inputCls} placeholder="e.g. Room 205 or Chemistry Lab" /></div>
              <div>
                <label className="text-xs font-medium block mb-1">Room Type</label>
                <select value={roomModal.room_type || 'Classroom'} onChange={(e) => setRoomModal({ ...roomModal, room_type: e.target.value })} className={inputCls}>
                  <option>Classroom</option><option>Science Lab</option><option>Computer Lab</option><option>Auditorium</option><option>Activity Room</option>
                </select>
              </div>
              <div><label className="text-xs font-medium block mb-1">Building / Block</label><input value={roomModal.building || ''} onChange={(e) => setRoomModal({ ...roomModal, building: e.target.value })} className={inputCls} placeholder="Main Block" /></div>
              <div><label className="text-xs font-medium block mb-1">Floor</label><input value={roomModal.floor || ''} onChange={(e) => setRoomModal({ ...roomModal, floor: e.target.value })} className={inputCls} placeholder="2nd Floor" /></div>
            </div>
            <div><label className="text-xs font-medium block mb-1">Seating Capacity</label><input type="number" min="1" value={roomModal.capacity || 40} onChange={(e) => setRoomModal({ ...roomModal, capacity: e.target.value })} className={inputCls} /></div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setRoomModal(null)} className={btnSecondary}>Cancel</button>
              <button type="submit" className={btnPrimary}>Save Room</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
