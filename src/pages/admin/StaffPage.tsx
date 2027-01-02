import React, { useEffect, useState } from "react";
import { BookOpen, KeyRound, Plus, Trash2 } from "lucide-react";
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
import { formatDate } from "@/lib/utils";

interface StaffRow {
  id: string;
  profile_id: string | null;
  employee_code: string | null;
  full_name: string;
  email: string | null;
  phone: string | null;
  designation: string;
  joining_date: string | null;
  status: "active" | "inactive";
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
interface SubjectRow {
  id: string;
  class_id: string;
  name: string;
}
interface AssignmentRow {
  id: string;
  teacher_profile_id: string;
  class_id: string;
  section_id: string | null;
  subject_id: string | null;
}

export function StaffPage() {
  const { isReadOnly } = useAuth();

  const [staffList, setStaffList] = useState<StaffRow[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [sections, setSections] = useState<SectionRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    full_name: "",
    employee_code: "",
    email: "",
    phone: "",
    designation: "Teacher",
    joining_date: new Date().toISOString().slice(0, 10),
  });

  const [loginTarget, setLoginTarget] = useState<StaffRow | null>(null);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  const [assignTarget, setAssignTarget] = useState<StaffRow | null>(null);
  const [assignClassId, setAssignClassId] = useState("");
  const [assignSectionId, setAssignSectionId] = useState("");
  const [assignSubjectId, setAssignSubjectId] = useState("");

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<{
        staff: StaffRow[];
        classes: ClassRow[];
        sections: SectionRow[];
        subjects: SubjectRow[];
        assignments: AssignmentRow[];
      }>("/api/school/staff");
      setStaffList(res.staff);
      setClasses(res.classes);
      setSections(res.sections);
      setSubjects(res.subjects);
      setAssignments(res.assignments);
      if (res.classes[0]) setAssignClassId((prev) => prev || res.classes[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load staff");
    }
    setLoading(false);
  }

  useEffect(() => {
    void loadAll();
  }, []);

  async function handleAddStaff(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      await api.post("/api/school/staff", form);
      setAddOpen(false);
      setForm({
        full_name: "",
        employee_code: "",
        email: "",
        phone: "",
        designation: "Teacher",
        joining_date: new Date().toISOString().slice(0, 10),
      });
      await loadAll();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to save staff");
    }
    setSaving(false);
  }

  async function handleCreateTeacherLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!loginTarget) return;
    setFormError(null);
    setSaving(true);
    try {
      await api.post("/api/school/users", {
        role: "teacher",
        full_name: loginTarget.full_name,
        email: loginEmail.trim(),
        password: loginPassword,
        phone: loginTarget.phone,
        staff_id: loginTarget.id,
      });
      setLoginTarget(null);
      setLoginPassword("");
      await loadAll();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to create login");
    }
    setSaving(false);
  }

  async function handleAddAssignment(e: React.FormEvent) {
    e.preventDefault();
    if (!assignTarget?.profile_id || !assignClassId) return;
    setFormError(null);
    setSaving(true);
    try {
      await api.post("/api/school/teacher-assignments", {
        teacher_profile_id: assignTarget.profile_id,
        class_id: assignClassId,
        section_id: assignSectionId || null,
        subject_id: assignSubjectId || null,
      });
      setAssignSectionId("");
      setAssignSubjectId("");
      await loadAll();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to assign class");
    }
    setSaving(false);
  }

  async function removeAssignment(id: string) {
    await api.delete(`/api/school/teacher-assignments/${id}`);
    await loadAll();
  }

  if (loading) return <LoadingState label="Loading staff directory..." />;
  if (error) return <ErrorState message={error} onRetry={() => void loadAll()} />;

  const classSections = sections.filter((s) => s.class_id === assignClassId);
  const classSubjects = subjects.filter((s) => s.class_id === assignClassId);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#05190F]">Staff & Teachers</h1>
          <p className="text-sm text-muted-foreground">
            Manage staff records, provision teacher logins, and assign classes.
          </p>
        </div>
        {!isReadOnly && (
          <Button
            onClick={() => {
              setFormError(null);
              setAddOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Add Staff
          </Button>
        )}
      </div>

      {staffList.length === 0 ? (
        <EmptyState
          title="No staff members yet"
          description="Add teachers and administrative staff, then create teacher login accounts."
          action={
            !isReadOnly ? <Button onClick={() => setAddOpen(true)}>Add First Staff Member</Button> : undefined
          }
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Designation</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead>Assigned Classes</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {staffList.map((st) => {
                  const teacherAssigns = st.profile_id
                    ? assignments.filter((a) => a.teacher_profile_id === st.profile_id)
                    : [];
                  return (
                    <TableRow key={st.id}>
                      <TableCell>
                        <p className="font-semibold text-[#05190F]">{st.full_name}</p>
                        <p className="text-xs text-muted-foreground">
                          {st.employee_code ? `#${st.employee_code} • ` : ""}
                          Joined {formatDate(st.joining_date)}
                        </p>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{st.designation}</Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        <p>{st.email || "—"}</p>
                        <p>{st.phone || ""}</p>
                      </TableCell>
                      <TableCell>
                        {!st.profile_id ? (
                          <span className="text-xs text-muted-foreground">No login account</span>
                        ) : teacherAssigns.length === 0 ? (
                          <span className="text-xs text-muted-foreground">None assigned</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {teacherAssigns.map((a) => {
                              const cls = classes.find((c) => c.id === a.class_id)?.name ?? "Class";
                              const sec = sections.find((s) => s.id === a.section_id)?.name;
                              const sub = subjects.find((s) => s.id === a.subject_id)?.name;
                              return (
                                <Badge key={a.id} variant="accent" className="text-[11px]">
                                  {cls}
                                  {sec ? `-${sec}` : ""}
                                  {sub ? ` (${sub})` : ""}
                                </Badge>
                              );
                            })}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-right space-x-2">
                        {!isReadOnly && !st.profile_id && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setFormError(null);
                              setLoginTarget(st);
                              setLoginEmail(st.email || "");
                              setLoginPassword("");
                            }}
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            Create Login
                          </Button>
                        )}
                        {!isReadOnly && st.profile_id && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setFormError(null);
                              setAssignTarget(st);
                            }}
                          >
                            <BookOpen className="h-3.5 w-3.5" />
                            Assign Classes
                          </Button>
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
            <DialogTitle>Add Staff Member</DialogTitle>
            <DialogDescription>Add a teacher or staff member to your school directory.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddStaff} className="space-y-4">
            {formError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {formError}
              </div>
            )}
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="st-name">Full Name *</Label>
                <Input
                  id="st-name"
                  value={form.full_name}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="st-des">Designation *</Label>
                <Input
                  id="st-des"
                  value={form.designation}
                  onChange={(e) => setForm({ ...form, designation: e.target.value })}
                  required
                />
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="st-email">Email</Label>
                <Input
                  id="st-email"
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="st-phone">Phone</Label>
                <Input
                  id="st-phone"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="st-code">Employee Code</Label>
                <Input
                  id="st-code"
                  value={form.employee_code}
                  onChange={(e) => setForm({ ...form, employee_code: e.target.value })}
                  placeholder="EMP-01"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="st-join">Joining Date</Label>
                <Input
                  id="st-join"
                  type="date"
                  value={form.joining_date}
                  onChange={(e) => setForm({ ...form, joining_date: e.target.value })}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : "Save Staff"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(loginTarget)} onOpenChange={(o) => !o && setLoginTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Teacher Login — {loginTarget?.full_name}</DialogTitle>
            <DialogDescription>
              Creates a scoped teacher account so they can mark attendance and enter marks for
              assigned classes only.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateTeacherLogin} className="space-y-4">
            {formError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {formError}
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="tl-email">Login Email *</Label>
              <Input
                id="tl-email"
                type="email"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="tl-pass">Password (min 8 chars) *</Label>
              <Input
                id="tl-pass"
                type="password"
                minLength={8}
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                required
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setLoginTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Creating..." : "Create Teacher Account"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(assignTarget)} onOpenChange={(o) => !o && setAssignTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Assigned Classes — {assignTarget?.full_name}</DialogTitle>
            <DialogDescription>
              Teachers can only view students, mark attendance, and enter marks for assigned classes.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {formError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {formError}
              </div>
            )}

            <form onSubmit={handleAddAssignment} className="space-y-3 rounded-xl bg-[#FAFAF7] p-3.5 border">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <NativeSelect
                  value={assignClassId}
                  onChange={(e) => {
                    setAssignClassId(e.target.value);
                    setAssignSectionId("");
                    setAssignSubjectId("");
                  }}
                  required
                >
                  <option value="">Select class</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </NativeSelect>
                <NativeSelect
                  value={assignSectionId}
                  onChange={(e) => setAssignSectionId(e.target.value)}
                >
                  <option value="">All sections</option>
                  {classSections.map((s) => (
                    <option key={s.id} value={s.id}>
                      Section {s.name}
                    </option>
                  ))}
                </NativeSelect>
                <NativeSelect
                  value={assignSubjectId}
                  onChange={(e) => setAssignSubjectId(e.target.value)}
                >
                  <option value="">All subjects</option>
                  {classSubjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <Button type="submit" size="sm" disabled={saving || !assignClassId}>
                <Plus className="h-3.5 w-3.5" />
                Add Assignment
              </Button>
            </form>

            <div className="space-y-2">
              {assignments
                .filter((a) => a.teacher_profile_id === assignTarget?.profile_id)
                .map((a) => {
                  const cls = classes.find((c) => c.id === a.class_id)?.name ?? "Class";
                  const sec = sections.find((s) => s.id === a.section_id)?.name;
                  const sub = subjects.find((s) => s.id === a.subject_id)?.name;
                  return (
                    <div
                      key={a.id}
                      className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm"
                    >
                      <span>
                        <strong>{cls}</strong>
                        {sec ? ` • Section ${sec}` : " • All Sections"}
                        {sub ? ` • ${sub}` : " • All Subjects"}
                      </span>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-muted-foreground hover:text-red-700"
                        onClick={() => void removeAssignment(a.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  );
                })}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
