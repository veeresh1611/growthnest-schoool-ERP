import React, { useEffect, useState } from 'react';
import { Plus, CheckCircle2, FileSpreadsheet, FileText, Save, Calculator } from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatDateIN, todayISO } from '../../utils/format';
import { Card, DataTable, LoadingSpinner, Modal, PageHeader, StatusBadge, Tabs, btnPrimary, btnSecondary, inputCls } from '../../components/ui/Primitives';

export default function ExamsPage() {
  const { selectedYearId, hasPermission } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState('results');
  const [exams, setExams] = useState([]);
  const [selectedExamId, setSelectedExamId] = useState('');
  const [schedules, setSchedules] = useState([]);
  const [selectedScheduleId, setSelectedScheduleId] = useState('');
  const [marksRoster, setMarksRoster] = useState([]);
  const [results, setResults] = useState([]);
  const [scales, setScales] = useState([]);
  const [examTypes, setExamTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [newExamOpen, setNewExamOpen] = useState(false);
  const [examForm, setExamForm] = useState({ name: '', exam_type_id: '', grading_scale_id: '', start_date: todayISO(), end_date: todayISO() });

  const loadBase = async () => {
    setLoading(true);
    try {
      const [exList, gsList, etList] = await Promise.all([
        api.get(`/exams${selectedYearId ? `?academic_year_id=${selectedYearId}` : ''}`),
        api.get('/exams/grading-scales'),
        api.get('/exams/types'),
      ]);
      setExams(exList);
      setScales(gsList);
      setExamTypes(etList);
      if (exList.length && !selectedExamId) setSelectedExamId(exList[0].id);
      if (etList.length && gsList.length && !examForm.exam_type_id) {
        setExamForm((f) => ({ ...f, exam_type_id: etList[0].id, grading_scale_id: gsList[0].id }));
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBase();
  }, [selectedYearId]);

  useEffect(() => {
    if (!selectedExamId) return;
    Promise.all([
      api.get(`/exams/${selectedExamId}/schedules`),
      api.get(`/exams/${selectedExamId}/results`),
    ]).then(([sc, rs]) => {
      setSchedules(sc);
      setResults(rs);
      if (sc.length) setSelectedScheduleId(sc[0].id);
    });
  }, [selectedExamId]);

  useEffect(() => {
    if (selectedExamId && selectedScheduleId && tab === 'marks') {
      api.get(`/exams/${selectedExamId}/marks?exam_schedule_id=${selectedScheduleId}`).then(setMarksRoster);
    }
  }, [selectedExamId, selectedScheduleId, tab]);

  const handleSaveMarks = async () => {
    try {
      const res = await api.post(`/exams/${selectedExamId}/marks/bulk`, {
        exam_schedule_id: selectedScheduleId,
        entries: marksRoster.map((m) => ({
          student_id: m.student_id,
          marks_obtained: Number(m.marks_obtained || 0),
          is_absent: Boolean(m.is_absent),
          remarks: m.remarks || '',
        })),
      });
      toast.success(`Saved marks for ${res.saved_count} student(s)`);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleVerifyAndProcess = async () => {
    try {
      await api.post(`/exams/${selectedExamId}/verify-marks`);
      const res = await api.post(`/exams/${selectedExamId}/process-results?publish=true`);
      toast.success(`Verified & processed ${res.processed_count} student result(s) using school grading rules!`);
      setResults(await api.get(`/exams/${selectedExamId}/results`));
      loadBase();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreateExam = async (e) => {
    e.preventDefault();
    try {
      await api.post('/exams', { ...examForm, academic_year_id: selectedYearId });
      toast.success('Examination scheduled');
      setNewExamOpen(false);
      loadBase();
    } catch (err) {
      toast.error(err.message);
    }
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div>
      <PageHeader
        title="Examination & Result Management"
        subtitle="Configurable board grading rules, marks entry, verification, rule-based result processing & school-branded Report Cards"
        actions={
          <div className="flex flex-wrap gap-2">
            {exams.length > 0 && (
              <select value={selectedExamId} onChange={(e) => setSelectedExamId(e.target.value)} className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium">
                {exams.map((e) => <option key={e.id} value={e.id}>{e.name} ({e.status})</option>)}
              </select>
            )}
            {selectedExamId && hasPermission('exams.publish') && (
              <button onClick={handleVerifyAndProcess} className={btnSecondary}>
                <Calculator className="h-4 w-4" /> Verify & Process Results
              </button>
            )}
            {hasPermission('exams.write') && (
              <button onClick={() => setNewExamOpen(true)} className={btnPrimary}>
                <Plus className="h-4 w-4" /> Create Exam
              </button>
            )}
          </div>
        }
      />

      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'results', label: `Results & Report Cards (${results.length})` },
          { id: 'marks', label: 'Subject-wise Marks Entry' },
          { id: 'schedules', label: `Exam Schedule (${schedules.length})` },
          { id: 'grading', label: `Grading Rules (${scales.length})` },
        ]}
      />

      {tab === 'results' && (
        <Card
          title="Class Result Sheet & Branded Report Cards"
          action={
            selectedExamId && (
              <button onClick={() => api.downloadFile(`/exams/${selectedExamId}/result-sheet/excel`, 'exam_results.xlsx')} className={btnSecondary}>
                <FileSpreadsheet className="h-4 w-4" /> Export Excel Sheet
              </button>
            )
          }
        >
          <DataTable
            data={results}
            columns={[
              { header: 'Rank', accessor: 'rank_in_class', sortable: true },
              { header: 'Adm No', accessor: 'admission_number' },
              { header: 'Student', accessor: 'student_name', sortable: true },
              { header: 'Class', render: (r) => `${r.class_name}-${r.section_name}` },
              { header: 'Marks', align: 'right', render: (r) => `${r.total_obtained_marks} / ${r.total_max_marks}` },
              { header: 'Percentage', accessor: 'percentage', align: 'right', sortable: true, render: (r) => <strong>{r.percentage}%</strong> },
              { header: 'Grade', accessor: 'grade' },
              { header: 'Result', accessor: 'result_status', render: (r) => <StatusBadge status={r.result_status} /> },
              {
                header: 'Report Card',
                render: (r) => (
                  <button
                    onClick={() => api.downloadFile(`/exams/${selectedExamId}/report-card/${r.student_id}/pdf`, `ReportCard_${r.admission_number}.pdf`, true)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline"
                  >
                    <FileText className="h-3.5 w-3.5" /> PDF Card
                  </button>
                ),
              },
            ]}
          />
        </Card>
      )}

      {tab === 'marks' && (
        <Card
          title="Subject-wise Marks Entry"
          action={
            <div className="flex items-center gap-2">
              <select value={selectedScheduleId} onChange={(e) => setSelectedScheduleId(e.target.value)} className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs">
                {schedules.map((s) => <option key={s.id} value={s.id}>{s.class_name} — {s.subject_name} (Max {s.max_marks})</option>)}
              </select>
              {hasPermission('exams.marks.entry') && (
                <button onClick={handleSaveMarks} className={btnPrimary}><Save className="h-4 w-4" /> Save Marks</button>
              )}
            </div>
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2">Adm No</th>
                  <th className="px-4 py-2">Student Name</th>
                  <th className="px-4 py-2">Max / Pass</th>
                  <th className="px-4 py-2">Marks Obtained</th>
                  <th className="px-4 py-2">Absent</th>
                  <th className="px-4 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {marksRoster.map((m, idx) => (
                  <tr key={m.student_id}>
                    <td className="px-4 py-2 font-mono text-xs">{m.admission_number}</td>
                    <td className="px-4 py-2 font-medium">{m.student_name}</td>
                    <td className="px-4 py-2 text-xs text-slate-500 tabular-nums">{m.max_marks} / {m.pass_marks}</td>
                    <td className="px-4 py-2">
                      <input
                        type="number"
                        min="0"
                        max={m.max_marks}
                        disabled={m.is_absent}
                        value={m.marks_obtained}
                        onChange={(e) => setMarksRoster((prev) => prev.map((x, i) => (i === idx ? { ...x, marks_obtained: e.target.value } : x)))}
                        className="w-24 rounded border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1 text-sm tabular-nums"
                      />
                    </td>
                    <td className="px-4 py-2">
                      <input
                        type="checkbox"
                        checked={m.is_absent}
                        onChange={(e) => setMarksRoster((prev) => prev.map((x, i) => (i === idx ? { ...x, is_absent: e.target.checked, marks_obtained: e.target.checked ? 0 : x.marks_obtained } : x)))}
                      />
                    </td>
                    <td className="px-4 py-2"><StatusBadge status={m.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'schedules' && (
        <Card title="Examination Schedule">
          <DataTable
            data={schedules}
            columns={[
              { header: 'Class', accessor: 'class_name' },
              { header: 'Subject', accessor: 'subject_name' },
              { header: 'Date', accessor: 'exam_date', render: (r) => formatDateIN(r.exam_date) },
              { header: 'Timing', render: (r) => `${r.start_time} - ${r.end_time}` },
              { header: 'Max Marks', accessor: 'max_marks', align: 'right' },
              { header: 'Pass Marks', accessor: 'pass_marks', align: 'right' },
            ]}
          />
        </Card>
      )}

      {tab === 'grading' && (
        <div className="space-y-4">
          {scales.map((sc) => (
            <Card key={sc.id} title={sc.name} subtitle={`Board: ${sc.board_name} · Min Pass: ${sc.min_pass_percentage}% · All Subjects Pass Required: ${sc.require_all_subjects_pass ? 'Yes' : 'No'}`}>
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-8 gap-2 text-xs">
                {sc.bands.map((b) => (
                  <div key={b.id} className="rounded border border-slate-200 dark:border-slate-700 p-2 text-center">
                    <p className="font-bold text-brand-700 dark:text-brand-300 text-sm">{b.grade}</p>
                    <p className="text-slate-500 tabular-nums">{b.min_percentage}–{b.max_percentage}%</p>
                    <p className="text-[10px] text-slate-400">GP {b.grade_point}</p>
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={newExamOpen} onClose={() => setNewExamOpen(false)} title="Create New Examination">
        <form onSubmit={handleCreateExam} className="space-y-3">
          <input required placeholder="Examination Name (e.g. Annual Exam 2026-27)" value={examForm.name} onChange={(e) => setExamForm({ ...examForm, name: e.target.value })} className={inputCls} />
          <select required value={examForm.exam_type_id} onChange={(e) => setExamForm({ ...examForm, exam_type_id: e.target.value })} className={inputCls}>{examTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
          <select required value={examForm.grading_scale_id} onChange={(e) => setExamForm({ ...examForm, grading_scale_id: e.target.value })} className={inputCls}>{scales.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
          <div className="grid grid-cols-2 gap-2">
            <input type="date" required value={examForm.start_date} onChange={(e) => setExamForm({ ...examForm, start_date: e.target.value })} className={inputCls} />
            <input type="date" required value={examForm.end_date} onChange={(e) => setExamForm({ ...examForm, end_date: e.target.value })} className={inputCls} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setNewExamOpen(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}><CheckCircle2 className="h-4 w-4" /> Create Exam</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
