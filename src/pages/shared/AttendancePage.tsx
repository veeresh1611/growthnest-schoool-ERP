import { useEffect, useState } from "react";
import { CheckCheck, CheckCircle2, Save } from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/States";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { NativeSelect } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

type AttendanceStatus = "present" | "absent" | "late" | "excused";

interface ClassRow {
  id: string;
  name: string;
}
interface SectionRow {
  id: string;
  class_id: string;
  name: string;
}
interface StudentRow {
  id: string;
  admission_no: string;
  full_name: string;
  class_id: string | null;
  section_id: string | null;
}
interface MarkDraft {
  status: AttendanceStatus;
  remarks: string;
}

const STATUS_OPTIONS: { value: AttendanceStatus; label: string; activeClass: string }[] = [
  { value: "present", label: "Present", activeClass: "bg-[#0B3D2A] text-white border-[#0B3D2A]" },
  { value: "absent", label: "Absent", activeClass: "bg-red-600 text-white border-red-600" },
  { value: "late", label: "Late", activeClass: "bg-[#E9B23C] text-[#05190F] border-[#E9B23C]" },
  { value: "excused", label: "Excused", activeClass: "bg-slate-600 text-white border-slate-600" },
];

export function AttendancePage() {
  const { isReadOnly } = useAuth();

  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [sections, setSections] = useState<SectionRow[]>([]);
  const [selectedClass, setSelectedClass] = useState("");
  const [selectedSection, setSelectedSection] = useState("");
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [marks, setMarks] = useState<Record<string, MarkDraft>>({});

  const [loading, setLoading] = useState(true);
  const [loadingRoster, setLoadingRoster] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadMeta() {
      setLoading(true);
      setError(null);
      try {
        const res = await api.get<{ classes: ClassRow[]; sections: SectionRow[] }>(
          "/api/school/academics"
        );
        setClasses(res.classes);
        setSections(res.sections);
        if (res.classes[0]) setSelectedClass(res.classes[0].id);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load classes");
      }
      setLoading(false);
    }
    void loadMeta();
  }, []);

  useEffect(() => {
    if (!selectedClass) {
      setStudents([]);
      return;
    }
    async function loadRoster() {
      setLoadingRoster(true);
      setSavedMsg(false);
      setError(null);
      try {
        const params = new URLSearchParams({ class_id: selectedClass, date });
        if (selectedSection) params.set("section_id", selectedSection);
        const res = await api.get<{
          students: StudentRow[];
          records: { student_id: string; status: AttendanceStatus; remarks: string | null }[];
        }>(`/api/school/attendance?${params.toString()}`);

        setStudents(res.students);
        const existingMap = new Map(
          res.records.map((r) => [r.student_id, { status: r.status, remarks: r.remarks ?? "" }])
        );
        const nextDraft: Record<string, MarkDraft> = {};
        for (const st of res.students) {
          nextDraft[st.id] = existingMap.get(st.id) ?? { status: "present", remarks: "" };
        }
        setMarks(nextDraft);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load attendance");
      }
      setLoadingRoster(false);
    }
    void loadRoster();
  }, [selectedClass, selectedSection, date]);

  function markAllPresent() {
    const next: Record<string, MarkDraft> = {};
    for (const st of students) {
      next[st.id] = { status: "present", remarks: marks[st.id]?.remarks ?? "" };
    }
    setMarks(next);
    setSavedMsg(false);
  }

  async function handleSave() {
    if (!selectedClass || students.length === 0) return;
    setSaving(true);
    setError(null);
    setSavedMsg(false);
    try {
      await api.post("/api/school/attendance", {
        class_id: selectedClass,
        date,
        entries: students.map((st) => ({
          student_id: st.id,
          status: marks[st.id]?.status ?? "present",
          remarks: marks[st.id]?.remarks?.trim() || null,
        })),
      });
      setSavedMsg(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save attendance");
    }
    setSaving(false);
  }

  if (loading) return <LoadingState label="Loading classes..." />;

  const classSections = sections.filter((s) => s.class_id === selectedClass);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#05190F]">Daily Attendance</h1>
          <p className="text-sm text-muted-foreground">
            Select a date and class to mark student attendance.
          </p>
        </div>

        {!isReadOnly && students.length > 0 && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={markAllPresent}>
              <CheckCheck className="h-4 w-4" />
              Mark All Present
            </Button>
            <Button onClick={() => void handleSave()} disabled={saving}>
              <Save className="h-4 w-4" />
              {saving ? "Saving..." : "Save Attendance"}
            </Button>
          </div>
        )}
      </div>

      <Card>
        <CardContent className="p-4 grid sm:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="att-date">Date</Label>
            <Input
              id="att-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="att-cls">Class</Label>
            <NativeSelect
              id="att-cls"
              value={selectedClass}
              onChange={(e) => {
                setSelectedClass(e.target.value);
                setSelectedSection("");
              }}
            >
              {classes.length === 0 && <option value="">No classes available</option>}
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="att-sec">Section</Label>
            <NativeSelect
              id="att-sec"
              value={selectedSection}
              onChange={(e) => setSelectedSection(e.target.value)}
            >
              <option value="">All sections</option>
              {classSections.map((s) => (
                <option key={s.id} value={s.id}>
                  Section {s.name}
                </option>
              ))}
            </NativeSelect>
          </div>
        </CardContent>
      </Card>

      {error && <ErrorState message={error} />}

      {savedMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4" />
          Attendance saved for {date}.
        </div>
      )}

      {loadingRoster ? (
        <LoadingState label="Loading class roster..." />
      ) : classes.length === 0 ? (
        <EmptyState
          title="No classes assigned or created"
          description="Create classes (or ask your School Admin to assign you to a class) to mark attendance."
        />
      ) : students.length === 0 ? (
        <EmptyState
          title="No active students in this class"
          description="Admit students into this class before marking attendance."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Student</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Remarks</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {students.map((st) => {
                  const draft = marks[st.id] ?? { status: "present", remarks: "" };
                  return (
                    <TableRow key={st.id}>
                      <TableCell>
                        <p className="font-semibold text-[#05190F]">{st.full_name}</p>
                        <p className="text-xs font-mono text-muted-foreground">{st.admission_no}</p>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1.5">
                          {STATUS_OPTIONS.map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              disabled={isReadOnly}
                              onClick={() => {
                                setSavedMsg(false);
                                setMarks((prev) => ({
                                  ...prev,
                                  [st.id]: { ...draft, status: opt.value },
                                }));
                              }}
                              className={cn(
                                "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                                draft.status === opt.value
                                  ? opt.activeClass
                                  : "bg-white text-muted-foreground hover:bg-muted"
                              )}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Input
                          value={draft.remarks}
                          disabled={isReadOnly}
                          onChange={(e) => {
                            setSavedMsg(false);
                            setMarks((prev) => ({
                              ...prev,
                              [st.id]: { ...draft, remarks: e.target.value },
                            }));
                          }}
                          placeholder="Optional note"
                          className="h-8 text-xs"
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
