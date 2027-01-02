import React, { useEffect, useMemo, useState } from "react";
import { Download, KeyRound, Plus, Search, Upload } from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/States";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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

interface StudentRow {
  id: string;
  admission_no: string;
  full_name: string;
  date_of_birth: string | null;
  gender: string | null;
  class_id: string | null;
  section_id: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  guardian_email: string | null;
  parent_profile_id: string | null;
  student_profile_id: string | null;
  status: "active" | "inactive" | "graduated";
}

interface ClassRow {
  id: string;
  name: string;
}
interface SectionRow {
  id: string;
  class_id: string;
  name: string;
}

function parseSimpleCsv(text: string): Record<string, string>[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
  return lines.slice(1).map((line) => {
    const cols = line.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
    const row: Record<string, string> = {};
    headers.forEach((h, i) => {
      row[h] = cols[i] ?? "";
    });
    return row;
  });
}

export function StudentsPage() {
  const { userContext, isReadOnly } = useAuth();
  const studentLimit = userContext?.plan?.student_limit ?? 0;

  const [students, setStudents] = useState<StudentRow[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [sections, setSections] = useState<SectionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [filterClass, setFilterClass] = useState("");

  const [addOpen, setAddOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState({
    admission_no: "",
    full_name: "",
    gender: "female",
    date_of_birth: "",
    class_id: "",
    section_id: "",
    guardian_name: "",
    guardian_phone: "",
    guardian_email: "",
  });

  const [csvOpen, setCsvOpen] = useState(false);
  const [csvRows, setCsvRows] = useState<Record<string, string>[]>([]);
  const [csvResult, setCsvResult] = useState<string | null>(null);

  const [portalTarget, setPortalTarget] = useState<StudentRow | null>(null);
  const [portalRole, setPortalRole] = useState<"parent" | "student">("parent");
  const [portalEmail, setPortalEmail] = useState("");
  const [portalName, setPortalName] = useState("");
  const [portalPassword, setPortalPassword] = useState("");

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<{
        students: StudentRow[];
        classes: ClassRow[];
        sections: SectionRow[];
      }>("/api/school/students");
      setStudents(res.students);
      setClasses(res.classes ?? []);
      setSections(res.sections ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load students");
    }
    setLoading(false);
  }

  useEffect(() => {
    void loadAll();
  }, []);

  const activeCount = useMemo(
    () => students.filter((s) => s.status === "active").length,
    [students]
  );

  const filtered = useMemo(() => {
    return students.filter((s) => {
      if (filterClass && s.class_id !== filterClass) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        s.full_name.toLowerCase().includes(q) ||
        s.admission_no.toLowerCase().includes(q) ||
        (s.guardian_name ?? "").toLowerCase().includes(q)
      );
    });
  }, [students, filterClass, search]);

  async function handleAddStudent(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      await api.post("/api/school/students", {
        ...form,
        class_id: form.class_id || null,
        section_id: form.section_id || null,
        date_of_birth: form.date_of_birth || null,
      });
      setAddOpen(false);
      setForm({
        admission_no: "",
        full_name: "",
        gender: "female",
        date_of_birth: "",
        class_id: "",
        section_id: "",
        guardian_name: "",
        guardian_phone: "",
        guardian_email: "",
      });
      await loadAll();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to admit student");
    }
    setSaving(false);
  }

  function downloadCsvTemplate() {
    const csv =
      "admission_no,full_name,gender,date_of_birth,class_name,section_name,guardian_name,guardian_phone,guardian_email\n" +
      "ADM-101,Maya Patel,female,2014-05-12,Grade 5,A,Raj Patel,+1 555-0101,raj@example.com\n";
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "students-import-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleCsvFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setCsvResult(null);
    setFormError(null);
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCsvRows(parseSimpleCsv(String(reader.result ?? "")));
    };
    reader.readAsText(file);
  }

  async function handleCsvImport() {
    if (csvRows.length === 0) return;
    setSaving(true);
    setFormError(null);
    setCsvResult(null);

    const payload = csvRows
      .filter((r) => r.admission_no && r.full_name)
      .map((r) => {
        const cls = classes.find(
          (c) => c.name.toLowerCase() === (r.class_name || "").toLowerCase()
        );
        const sec = cls
          ? sections.find(
              (s) =>
                s.class_id === cls.id &&
                s.name.toLowerCase() === (r.section_name || "").toLowerCase()
            )
          : undefined;
        return {
          admission_no: r.admission_no,
          full_name: r.full_name,
          gender: ["male", "female", "other"].includes((r.gender || "").toLowerCase())
            ? r.gender.toLowerCase()
            : null,
          date_of_birth: r.date_of_birth || null,
          class_id: cls?.id ?? null,
          section_id: sec?.id ?? null,
          guardian_name: r.guardian_name || null,
          guardian_phone: r.guardian_phone || null,
          guardian_email: r.guardian_email || null,
        };
      });

    if (payload.length === 0) {
      setSaving(false);
      setFormError("No valid rows found. Ensure admission_no and full_name columns are filled.");
      return;
    }

    try {
      await api.post("/api/school/students/import", { students: payload });
      setCsvResult(`Successfully imported ${payload.length} student(s).`);
      setCsvRows([]);
      await loadAll();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to import CSV");
    }
    setSaving(false);
  }

  async function handleCreatePortalLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!portalTarget) return;
    setFormError(null);
    setSaving(true);
    try {
      await api.post("/api/school/users", {
        role: portalRole,
        full_name: portalName.trim(),
        email: portalEmail.trim(),
        password: portalPassword,
        student_id: portalTarget.id,
      });
      setPortalTarget(null);
      setPortalPassword("");
      await loadAll();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to create portal login");
    }
    setSaving(false);
  }

  if (loading) return <LoadingState label="Loading students..." />;
  if (error) return <ErrorState message={error} onRetry={() => void loadAll()} />;

  const formSections = sections.filter((s) => s.class_id === form.class_id);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#05190F]">
            Students & Admissions
          </h1>
          <p className="text-sm text-muted-foreground">
            Active students: <strong>{activeCount}</strong> / {studentLimit || "∞"} plan limit
          </p>
        </div>

        {!isReadOnly && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setFormError(null);
                setCsvResult(null);
                setCsvRows([]);
                setCsvOpen(true);
              }}
            >
              <Upload className="h-4 w-4" />
              Import CSV
            </Button>
            <Button
              onClick={() => {
                setFormError(null);
                setAddOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              Admit Student
            </Button>
          </div>
        )}
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by student name, admission no, or guardian..."
            className="pl-9"
          />
        </div>
        <NativeSelect
          value={filterClass}
          onChange={(e) => setFilterClass(e.target.value)}
          className="sm:w-52"
        >
          <option value="">All classes</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </NativeSelect>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No students found"
          description="Admit a student individually or bulk import a class list via CSV."
          action={
            !isReadOnly ? <Button onClick={() => setAddOpen(true)}>Admit First Student</Button> : undefined
          }
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Admission #</TableHead>
                  <TableHead>Student</TableHead>
                  <TableHead>Class</TableHead>
                  <TableHead>Guardian</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Portal Access</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((st) => {
                  const cls = classes.find((c) => c.id === st.class_id)?.name;
                  const sec = sections.find((s) => s.id === st.section_id)?.name;
                  return (
                    <TableRow key={st.id}>
                      <TableCell className="font-mono text-xs font-semibold text-[#0B3D2A]">
                        {st.admission_no}
                      </TableCell>
                      <TableCell>
                        <p className="font-semibold text-[#05190F]">{st.full_name}</p>
                        <p className="text-xs text-muted-foreground capitalize">
                          {st.gender ?? ""} {st.date_of_birth ? `• DOB ${st.date_of_birth}` : ""}
                        </p>
                      </TableCell>
                      <TableCell className="text-sm">
                        {cls ? `${cls}${sec ? ` - ${sec}` : ""}` : "Unassigned"}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        <p className="text-foreground font-medium">{st.guardian_name || "—"}</p>
                        <p>{st.guardian_phone || st.guardian_email || ""}</p>
                      </TableCell>
                      <TableCell>
                        <Badge variant={st.status === "active" ? "success" : "secondary"}>
                          {st.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {st.parent_profile_id || st.student_profile_id ? (
                          <Badge variant="accent">Portal Linked</Badge>
                        ) : !isReadOnly ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setFormError(null);
                              setPortalTarget(st);
                              setPortalRole("parent");
                              setPortalName(st.guardian_name || `${st.full_name}'s Parent`);
                              setPortalEmail(st.guardian_email || "");
                              setPortalPassword("");
                            }}
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            Portal Login
                          </Button>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Admit Student</DialogTitle>
            <DialogDescription>
              Server enforces your plan's {studentLimit}-student active limit automatically.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddStudent} className="space-y-4">
            {formError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {formError}
              </div>
            )}
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="adm-no">Admission No *</Label>
                <Input
                  id="adm-no"
                  value={form.admission_no}
                  onChange={(e) => setForm({ ...form, admission_no: e.target.value })}
                  placeholder="ADM-2027-001"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="stu-name">Full Name *</Label>
                <Input
                  id="stu-name"
                  value={form.full_name}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                  required
                />
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="stu-cls">Class</Label>
                <NativeSelect
                  id="stu-cls"
                  value={form.class_id}
                  onChange={(e) => setForm({ ...form, class_id: e.target.value, section_id: "" })}
                >
                  <option value="">Select class</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-2">
                <Label htmlFor="stu-sec">Section</Label>
                <NativeSelect
                  id="stu-sec"
                  value={form.section_id}
                  onChange={(e) => setForm({ ...form, section_id: e.target.value })}
                  disabled={!form.class_id}
                >
                  <option value="">Select section</option>
                  {formSections.map((s) => (
                    <option key={s.id} value={s.id}>
                      Section {s.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="stu-gender">Gender</Label>
                <NativeSelect
                  id="stu-gender"
                  value={form.gender}
                  onChange={(e) => setForm({ ...form, gender: e.target.value })}
                >
                  <option value="female">Female</option>
                  <option value="male">Male</option>
                  <option value="other">Other</option>
                </NativeSelect>
              </div>
              <div className="space-y-2">
                <Label htmlFor="stu-dob">Date of Birth</Label>
                <Input
                  id="stu-dob"
                  type="date"
                  value={form.date_of_birth}
                  onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })}
                />
              </div>
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              <div className="space-y-2">
                <Label htmlFor="g-name">Guardian Name</Label>
                <Input
                  id="g-name"
                  value={form.guardian_name}
                  onChange={(e) => setForm({ ...form, guardian_name: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="g-phone">Guardian Phone</Label>
                <Input
                  id="g-phone"
                  value={form.guardian_phone}
                  onChange={(e) => setForm({ ...form, guardian_phone: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="g-email">Guardian Email</Label>
                <Input
                  id="g-email"
                  type="email"
                  value={form.guardian_email}
                  onChange={(e) => setForm({ ...form, guardian_email: e.target.value })}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Admitting..." : "Admit Student"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={csvOpen} onOpenChange={setCsvOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Import Students via CSV</DialogTitle>
            <DialogDescription>
              Upload a CSV file with columns: admission_no, full_name, gender, date_of_birth,
              class_name, section_name, guardian_name, guardian_phone, guardian_email.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Button type="button" variant="outline" size="sm" onClick={downloadCsvTemplate}>
              <Download className="h-3.5 w-3.5" />
              Download CSV Template
            </Button>

            <Input type="file" accept=".csv,text/csv" onChange={handleCsvFile} />

            {formError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {formError}
              </div>
            )}
            {csvResult && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                {csvResult}
              </div>
            )}

            {csvRows.length > 0 && (
              <div className="rounded-xl border bg-[#FAFAF7] p-3 text-xs space-y-1">
                <p className="font-semibold text-[#05190F]">
                  Ready to import {csvRows.length} row(s):
                </p>
                {csvRows.slice(0, 5).map((r, i) => (
                  <p key={i} className="text-muted-foreground truncate">
                    {r.admission_no} — {r.full_name} ({r.class_name || "No class"})
                  </p>
                ))}
                {csvRows.length > 5 && (
                  <p className="text-muted-foreground">...and {csvRows.length - 5} more</p>
                )}
              </div>
            )}

            <DialogFooter>
              <Button variant="outline" onClick={() => setCsvOpen(false)}>
                Close
              </Button>
              <Button disabled={saving || csvRows.length === 0} onClick={() => void handleCsvImport()}>
                {saving ? "Importing..." : `Import ${csvRows.length} Students`}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(portalTarget)} onOpenChange={(o) => !o && setPortalTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Portal Login — {portalTarget?.full_name}</DialogTitle>
            <DialogDescription>
              Creates a read-only Parent or Student login linked to this student.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreatePortalLogin} className="space-y-4">
            {formError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {formError}
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="pr-role">Account Role</Label>
              <NativeSelect
                id="pr-role"
                value={portalRole}
                onChange={(e) => setPortalRole(e.target.value as "parent" | "student")}
              >
                <option value="parent">Parent (Read-Only)</option>
                <option value="student">Student (Read-Only)</option>
              </NativeSelect>
            </div>
            <div className="space-y-2">
              <Label htmlFor="pr-name">Account Holder Name *</Label>
              <Input
                id="pr-name"
                value={portalName}
                onChange={(e) => setPortalName(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pr-email">Email *</Label>
              <Input
                id="pr-email"
                type="email"
                value={portalEmail}
                onChange={(e) => setPortalEmail(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pr-pass">Password (min 8 chars) *</Label>
              <Input
                id="pr-pass"
                type="password"
                minLength={8}
                value={portalPassword}
                onChange={(e) => setPortalPassword(e.target.value)}
                required
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPortalTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Creating..." : "Create Portal Login"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
