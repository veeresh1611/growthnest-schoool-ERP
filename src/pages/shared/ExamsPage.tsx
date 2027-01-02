import React, { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Eye, EyeOff, Plus, Printer, Save } from "lucide-react";
import { BrandLogo, EmptyState, ErrorState, LoadingState } from "@/components/shared/States";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { NativeSelect } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/utils";

interface ClassRow {
  id: string;
  name: string;
}
interface SubjectRow {
  id: string;
  class_id: string;
  name: string;
}
interface ExamRow {
  id: string;
  name: string;
  class_id: string;
  academic_year: string;
  start_date: string | null;
  end_date: string | null;
  is_published: boolean;
}
interface StudentRow {
  id: string;
  admission_no: string;
  full_name: string;
  class_id: string | null;
}
interface MarkRow {
  id: string;
  exam_id: string;
  student_id: string;
  subject_id: string;
  max_marks: number;
  marks_obtained: number;
  remarks: string | null;
}

export function letterGrade(pct: number) {
  if (pct >= 90) return "A+";
  if (pct >= 80) return "A";
  if (pct >= 70) return "B";
  if (pct >= 60) return "C";
  if (pct >= 50) return "D";
  return "F";
}

export function ExamsPage({ teacherMode = false }: { teacherMode?: boolean }) {
  const { userContext, isReadOnly } = useAuth();
  const school = userContext?.school;
  const isAdmin = !teacherMode && userContext?.profile.role === "school_admin";

  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [exams, setExams] = useState<ExamRow[]>([]);
  const [selectedExamId, setSelectedExamId] = useState("");
  const [selectedSubjectId, setSelectedSubjectId] = useState("");
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [marks, setMarks] = useState<MarkRow[]>([]);

  const [draftMarks, setDraftMarks] = useState<
    Record<string, { marks_obtained: string; max_marks: string; remarks: string }>
  >({});

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [examForm, setExamForm] = useState({
    name: "",
    class_id: "",
    academic_year: school?.academic_year ?? "2026-2027",
    start_date: "",
    end_date: "",
  });

  const [reportStudent, setReportStudent] = useState<StudentRow | null>(null);

  async function loadMeta() {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<{ classes: ClassRow[]; subjects: SubjectRow[]; exams: ExamRow[] }>(
        "/api/school/exams"
      );
      setClasses(res.classes);
      setSubjects(res.subjects);
      setExams(res.exams);
      if (res.classes[0]) setExamForm((prev) => ({ ...prev, class_id: prev.class_id || res.classes[0].id }));
      if (res.exams[0]) setSelectedExamId((prev) => prev || res.exams[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load exams");
    }
    setLoading(false);
  }

  useEffect(() => {
    void loadMeta();
  }, []);

  const activeExam = useMemo(
    () => exams.find((e) => e.id === selectedExamId) ?? null,
    [exams, selectedExamId]
  );

  const examSubjects = useMemo(
    () => (activeExam ? subjects.filter((s) => s.class_id === activeExam.class_id) : []),
    [subjects, activeExam]
  );

  useEffect(() => {
    if (examSubjects.length > 0 && !examSubjects.some((s) => s.id === selectedSubjectId)) {
      setSelectedSubjectId(examSubjects[0].id);
    } else if (examSubjects.length === 0) {
      setSelectedSubjectId("");
    }
  }, [examSubjects, selectedSubjectId]);

  useEffect(() => {
    if (!activeExam) {
      setStudents([]);
      setMarks([]);
      return;
    }
    async function loadExamData() {
      setSavedMsg(false);
      try {
        const res = await api.get<{ students: StudentRow[]; marks: MarkRow[] }>(
          `/api/school/exam-marks/${activeExam!.id}`
        );
        setStudents(res.students);
        setMarks(res.marks);
      } catch {
        setStudents([]);
        setMarks([]);
      }
    }
    void loadExamData();
  }, [activeExam]);

  useEffect(() => {
    const next: Record<string, { marks_obtained: string; max_marks: string; remarks: string }> = {};
    for (const st of students) {
      const existing = marks.find(
        (m) => m.student_id === st.id && m.subject_id === selectedSubjectId
      );
      next[st.id] = {
        marks_obtained: existing ? String(existing.marks_obtained) : "",
        max_marks: existing ? String(existing.max_marks) : "100",
        remarks: existing?.remarks ?? "",
      };
    }
    setDraftMarks(next);
  }, [students, marks, selectedSubjectId]);

  async function handleCreateExam(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const created = await api.post<{ id: string }>("/api/school/exams", examForm);
      setCreateOpen(false);
      setExamForm((prev) => ({ ...prev, name: "", start_date: "", end_date: "" }));
      await loadMeta();
      if (created?.id) setSelectedExamId(created.id);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to create exam");
    }
    setSaving(false);
  }

  async function togglePublish(exam: ExamRow) {
    try {
      await api.patch(`/api/school/exams/${exam.id}`, { is_published: !exam.is_published });
      await loadMeta();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update exam");
    }
  }

  async function handleSaveMarks() {
    if (!activeExam || !selectedSubjectId) return;
    const entries = students
      .filter((st) => draftMarks[st.id]?.marks_obtained !== "")
      .map((st) => ({
        student_id: st.id,
        max_marks: Number(draftMarks[st.id]?.max_marks || 100),
        marks_obtained: Number(draftMarks[st.id]?.marks_obtained || 0),
        remarks: draftMarks[st.id]?.remarks?.trim() || null,
      }));
    if (entries.length === 0) return;

    setSaving(true);
    setError(null);
    setSavedMsg(false);
    try {
      await api.post("/api/school/exam-marks", {
        exam_id: activeExam.id,
        subject_id: selectedSubjectId,
        entries,
      });
      setSavedMsg(true);
      const refreshed = await api.get<{ students: StudentRow[]; marks: MarkRow[] }>(
        `/api/school/exam-marks/${activeExam.id}`
      );
      setMarks(refreshed.marks);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save marks");
    }
    setSaving(false);
  }

  if (loading) return <LoadingState label="Loading exams..." />;
  if (error) return <ErrorState message={error} onRetry={() => void loadMeta()} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#05190F]">
            {teacherMode ? "Enter Marks" : "Exams & Report Cards"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {teacherMode
              ? "Record exam marks for your assigned classes and subjects."
              : "Create exams, enter marks, publish results to parents, and print report cards."}
          </p>
        </div>
        {isAdmin && !isReadOnly && (
          <Button
            onClick={() => {
              setFormError(null);
              setCreateOpen(true);
            }}
            disabled={classes.length === 0}
          >
            <Plus className="h-4 w-4" />
            New Exam
          </Button>
        )}
      </div>

      {exams.length === 0 ? (
        <EmptyState
          title="No exams found"
          description={
            isAdmin
              ? "Create your first exam to start entering subject marks and generating report cards."
              : "No exams have been created for your assigned classes yet."
          }
          action={
            isAdmin && !isReadOnly && classes.length > 0 ? (
              <Button onClick={() => setCreateOpen(true)}>Create First Exam</Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <Card className="no-print">
            <CardContent className="p-4 flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="grid sm:grid-cols-2 gap-4 flex-1">
                <div className="space-y-1.5">
                  <Label htmlFor="ex-select">Exam</Label>
                  <NativeSelect
                    id="ex-select"
                    value={selectedExamId}
                    onChange={(e) => setSelectedExamId(e.target.value)}
                  >
                    {exams.map((ex) => {
                      const cls = classes.find((c) => c.id === ex.class_id)?.name ?? "";
                      return (
                        <option key={ex.id} value={ex.id}>
                          {ex.name} ({cls}) {ex.is_published ? "— Published" : "— Draft"}
                        </option>
                      );
                    })}
                  </NativeSelect>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="sub-select">Subject (for marks entry)</Label>
                  <NativeSelect
                    id="sub-select"
                    value={selectedSubjectId}
                    onChange={(e) => setSelectedSubjectId(e.target.value)}
                  >
                    {examSubjects.length === 0 && <option value="">No subjects for this class</option>}
                    {examSubjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
              </div>

              {activeExam && (
                <div className="flex flex-wrap gap-2">
                  {isAdmin && !isReadOnly && (
                    <Button
                      variant={activeExam.is_published ? "outline" : "accent"}
                      onClick={() => void togglePublish(activeExam)}
                    >
                      {activeExam.is_published ? (
                        <>
                          <EyeOff className="h-4 w-4" />
                          Unpublish
                        </>
                      ) : (
                        <>
                          <Eye className="h-4 w-4" />
                          Publish Results
                        </>
                      )}
                    </Button>
                  )}
                  {!isReadOnly && selectedSubjectId && students.length > 0 && (
                    <Button onClick={() => void handleSaveMarks()} disabled={saving}>
                      <Save className="h-4 w-4" />
                      {saving ? "Saving..." : "Save Marks"}
                    </Button>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {savedMsg && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center gap-2 no-print">
              <CheckCircle2 className="h-4 w-4" />
              Marks saved successfully.
            </div>
          )}

          {students.length === 0 ? (
            <EmptyState
              title="No active students in this exam's class"
              description="Admit students into this class before entering marks."
            />
          ) : (
            <Card className="no-print">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">{activeExam?.name}</CardTitle>
                    <CardDescription>
                      {examSubjects.find((s) => s.id === selectedSubjectId)?.name ?? "Select a subject"}
                    </CardDescription>
                  </div>
                  <Badge variant={activeExam?.is_published ? "success" : "secondary"}>
                    {activeExam?.is_published ? "Published to Parents" : "Draft"}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Student</TableHead>
                      <TableHead className="w-32">Marks Obtained</TableHead>
                      <TableHead className="w-28">Max Marks</TableHead>
                      <TableHead>Remarks</TableHead>
                      {isAdmin && <TableHead className="text-right">Report Card</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {students.map((st) => {
                      const d = draftMarks[st.id] ?? {
                        marks_obtained: "",
                        max_marks: "100",
                        remarks: "",
                      };
                      return (
                        <TableRow key={st.id}>
                          <TableCell>
                            <p className="font-semibold text-[#05190F]">{st.full_name}</p>
                            <p className="text-xs font-mono text-muted-foreground">
                              {st.admission_no}
                            </p>
                          </TableCell>
                          <TableCell>
                            <Input
                              type="number"
                              min="0"
                              step="0.5"
                              value={d.marks_obtained}
                              disabled={isReadOnly || !selectedSubjectId}
                              onChange={(e) => {
                                setSavedMsg(false);
                                setDraftMarks((prev) => ({
                                  ...prev,
                                  [st.id]: { ...d, marks_obtained: e.target.value },
                                }));
                              }}
                              className="h-9"
                              placeholder="0"
                            />
                          </TableCell>
                          <TableCell>
                            <Input
                              type="number"
                              min="1"
                              value={d.max_marks}
                              disabled={isReadOnly || !selectedSubjectId}
                              onChange={(e) => {
                                setSavedMsg(false);
                                setDraftMarks((prev) => ({
                                  ...prev,
                                  [st.id]: { ...d, max_marks: e.target.value },
                                }));
                              }}
                              className="h-9"
                            />
                          </TableCell>
                          <TableCell>
                            <Input
                              value={d.remarks}
                              disabled={isReadOnly || !selectedSubjectId}
                              onChange={(e) => {
                                setSavedMsg(false);
                                setDraftMarks((prev) => ({
                                  ...prev,
                                  [st.id]: { ...d, remarks: e.target.value },
                                }));
                              }}
                              className="h-9 text-xs"
                              placeholder="Optional remark"
                            />
                          </TableCell>
                          {isAdmin && (
                            <TableCell className="text-right">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setReportStudent(st)}
                              >
                                <Printer className="h-3.5 w-3.5" />
                                Report Card
                              </Button>
                            </TableCell>
                          )}
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}
        </>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Exam</DialogTitle>
            <DialogDescription>Schedule an exam for a class.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateExam} className="space-y-4">
            {formError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {formError}
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="ex-name">Exam Name *</Label>
              <Input
                id="ex-name"
                value={examForm.name}
                onChange={(e) => setExamForm({ ...examForm, name: e.target.value })}
                placeholder="e.g. Midterm Exam 2027"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="ex-cls">Class *</Label>
                <NativeSelect
                  id="ex-cls"
                  value={examForm.class_id}
                  onChange={(e) => setExamForm({ ...examForm, class_id: e.target.value })}
                  required
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-2">
                <Label htmlFor="ex-ay">Academic Year</Label>
                <Input
                  id="ex-ay"
                  value={examForm.academic_year}
                  onChange={(e) => setExamForm({ ...examForm, academic_year: e.target.value })}
                  required
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="ex-start">Start Date</Label>
                <Input
                  id="ex-start"
                  type="date"
                  value={examForm.start_date}
                  onChange={(e) => setExamForm({ ...examForm, start_date: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="ex-end">End Date</Label>
                <Input
                  id="ex-end"
                  type="date"
                  value={examForm.end_date}
                  onChange={(e) => setExamForm({ ...examForm, end_date: e.target.value })}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Creating..." : "Create Exam"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(reportStudent)} onOpenChange={(o) => !o && setReportStudent(null)}>
        <DialogContent className="max-w-xl">
          {reportStudent && activeExam && school && (() => {
            const stuMarks = marks.filter((m) => m.student_id === reportStudent.id);
            const totalObt = stuMarks.reduce((a, m) => a + Number(m.marks_obtained), 0);
            const totalMax = stuMarks.reduce((a, m) => a + Number(m.max_marks), 0);
            const pct = totalMax > 0 ? (totalObt / totalMax) * 100 : 0;
            const clsName = classes.find((c) => c.id === activeExam.class_id)?.name ?? "";

            return (
              <div className="space-y-5">
                <div className="flex items-start justify-between border-b pb-4">
                  <div className="flex items-center gap-3">
                    {school.logo_url ? (
                      <img
                        src={school.logo_url}
                        alt={school.name}
                        className="h-11 w-11 object-contain rounded-lg border p-1"
                      />
                    ) : (
                      <BrandLogo size="md" />
                    )}
                    <div>
                      <h2 className="text-lg font-bold text-[#05190F]">{school.name}</h2>
                      <p className="text-xs text-muted-foreground">
                        Student Report Card • {activeExam.name}
                      </p>
                    </div>
                  </div>
                  <div className="text-right text-xs text-muted-foreground">
                    <p className="font-semibold text-[#0B3D2A]">AY {activeExam.academic_year}</p>
                    {activeExam.end_date && <p>{formatDate(activeExam.end_date)}</p>}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#FAFAF7] p-3.5 border text-sm">
                  <div>
                    <p className="text-xs text-muted-foreground">Student Name</p>
                    <p className="font-semibold text-[#05190F]">{reportStudent.full_name}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Admission # / Class</p>
                    <p className="font-semibold">
                      {reportStudent.admission_no} • {clsName}
                    </p>
                  </div>
                </div>

                {stuMarks.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-6 text-center">
                    No marks recorded for this student yet.
                  </p>
                ) : (
                  <div className="rounded-xl border overflow-hidden">
                    <table className="w-full text-sm">
                      <thead className="bg-[#FAFAF7] border-b">
                        <tr>
                          <th className="text-left p-3 text-xs font-semibold uppercase text-muted-foreground">
                            Subject
                          </th>
                          <th className="text-right p-3 text-xs font-semibold uppercase text-muted-foreground">
                            Obtained
                          </th>
                          <th className="text-right p-3 text-xs font-semibold uppercase text-muted-foreground">
                            Max
                          </th>
                          <th className="text-right p-3 text-xs font-semibold uppercase text-muted-foreground">
                            Grade
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {stuMarks.map((m) => {
                          const subName =
                            subjects.find((s) => s.id === m.subject_id)?.name ?? "Subject";
                          const subPct =
                            Number(m.max_marks) > 0
                              ? (Number(m.marks_obtained) / Number(m.max_marks)) * 100
                              : 0;
                          return (
                            <tr key={m.id}>
                              <td className="p-3 font-medium">{subName}</td>
                              <td className="p-3 text-right">{m.marks_obtained}</td>
                              <td className="p-3 text-right text-muted-foreground">
                                {m.max_marks}
                              </td>
                              <td className="p-3 text-right font-semibold text-[#0B3D2A]">
                                {letterGrade(subPct)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot className="bg-[#FAFAF7] border-t font-semibold">
                        <tr>
                          <td className="p-3">Total / Overall</td>
                          <td className="p-3 text-right">{totalObt}</td>
                          <td className="p-3 text-right">{totalMax}</td>
                          <td className="p-3 text-right text-[#0B3D2A]">
                            {pct.toFixed(1)}% ({letterGrade(pct)})
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}

                <div className="flex items-center justify-between border-t pt-4">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <BrandLogo size="sm" className="h-5 w-5" />
                    <span>School ERP by GrowthNest</span>
                  </div>
                  <div className="flex gap-2 no-print">
                    <Button variant="outline" onClick={() => setReportStudent(null)}>
                      Close
                    </Button>
                    <Button onClick={() => window.print()}>
                      <Printer className="h-4 w-4" />
                      Print Report Card
                    </Button>
                  </div>
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}
