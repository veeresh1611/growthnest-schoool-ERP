import React, { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/States";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { NativeSelect } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";

interface ClassRow {
  id: string;
  name: string;
  sort_order: number;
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
  code: string | null;
}

export function AcademicsPage() {
  const { isReadOnly } = useAuth();

  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [sections, setSections] = useState<SectionRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [newClassName, setNewClassName] = useState("");
  const [secClassId, setSecClassId] = useState("");
  const [secName, setSecName] = useState("");
  const [subClassId, setSubClassId] = useState("");
  const [subName, setSubName] = useState("");
  const [subCode, setSubCode] = useState("");

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<{ classes: ClassRow[]; sections: SectionRow[]; subjects: SubjectRow[] }>(
        "/api/school/academics"
      );
      setClasses(res.classes);
      setSections(res.sections);
      setSubjects(res.subjects);
      if (res.classes[0]) {
        setSecClassId((prev) => prev || res.classes[0].id);
        setSubClassId((prev) => prev || res.classes[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load academics");
    }
    setLoading(false);
  }

  useEffect(() => {
    void loadAll();
  }, []);

  async function addClass(e: React.FormEvent) {
    e.preventDefault();
    if (!newClassName.trim()) return;
    setActionError(null);
    try {
      await api.post("/api/school/classes", {
        name: newClassName.trim(),
        sort_order: classes.length + 1,
      });
      setNewClassName("");
      await loadAll();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to add class");
    }
  }

  async function deleteClass(id: string) {
    setActionError(null);
    try {
      await api.delete(`/api/school/classes/${id}`);
      await loadAll();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to delete class");
    }
  }

  async function addSection(e: React.FormEvent) {
    e.preventDefault();
    if (!secClassId || !secName.trim()) return;
    setActionError(null);
    try {
      await api.post("/api/school/sections", { class_id: secClassId, name: secName.trim() });
      setSecName("");
      await loadAll();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to add section");
    }
  }

  async function deleteSection(id: string) {
    setActionError(null);
    try {
      await api.delete(`/api/school/sections/${id}`);
      await loadAll();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to delete section");
    }
  }

  async function addSubject(e: React.FormEvent) {
    e.preventDefault();
    if (!subClassId || !subName.trim()) return;
    setActionError(null);
    try {
      await api.post("/api/school/subjects", {
        class_id: subClassId,
        name: subName.trim(),
        code: subCode.trim() || null,
      });
      setSubName("");
      setSubCode("");
      await loadAll();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to add subject");
    }
  }

  async function deleteSubject(id: string) {
    setActionError(null);
    try {
      await api.delete(`/api/school/subjects/${id}`);
      await loadAll();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to delete subject");
    }
  }

  if (loading) return <LoadingState label="Loading classes, sections, and subjects..." />;
  if (error) return <ErrorState message={error} onRetry={() => void loadAll()} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#05190F]">
          Classes, Sections & Subjects
        </h1>
        <p className="text-sm text-muted-foreground">
          Structure your school's grades, classroom sections, and curriculum subjects.
        </p>
      </div>

      {actionError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {actionError}
        </div>
      )}

      <Tabs defaultValue="classes">
        <TabsList>
          <TabsTrigger value="classes">Classes ({classes.length})</TabsTrigger>
          <TabsTrigger value="sections">Sections ({sections.length})</TabsTrigger>
          <TabsTrigger value="subjects">Subjects ({subjects.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="classes" className="space-y-5">
          {!isReadOnly && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Add Class</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={addClass} className="flex flex-col sm:flex-row gap-3">
                  <Input
                    value={newClassName}
                    onChange={(e) => setNewClassName(e.target.value)}
                    placeholder="e.g. Grade 1, Grade 10, Kindergarten"
                    required
                  />
                  <Button type="submit" className="shrink-0">
                    <Plus className="h-4 w-4" />
                    Add Class
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          {classes.length === 0 ? (
            <EmptyState
              title="No classes yet"
              description="Add your first class (e.g. Grade 1) before adding sections, subjects, or students."
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {classes.map((c) => {
                const cSecs = sections.filter((s) => s.class_id === c.id);
                const cSubs = subjects.filter((s) => s.class_id === c.id);
                return (
                  <Card key={c.id}>
                    <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-3">
                      <div>
                        <CardTitle className="text-base">{c.name}</CardTitle>
                        <CardDescription>
                          {cSecs.length} section{cSecs.length === 1 ? "" : "s"} • {cSubs.length}{" "}
                          subject{cSubs.length === 1 ? "" : "s"}
                        </CardDescription>
                      </div>
                      {!isReadOnly && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-muted-foreground hover:text-red-700"
                          onClick={() => void deleteClass(c.id)}
                          aria-label={`Delete ${c.name}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </CardHeader>
                    <CardContent className="flex flex-wrap gap-1.5">
                      {cSecs.map((s) => (
                        <Badge key={s.id} variant="secondary">
                          Sec {s.name}
                        </Badge>
                      ))}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="sections" className="space-y-5">
          {!isReadOnly && classes.length > 0 && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Add Section</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={addSection} className="grid sm:grid-cols-3 gap-3 items-end">
                  <div className="space-y-1.5">
                    <Label htmlFor="sec-class">Class</Label>
                    <NativeSelect
                      id="sec-class"
                      value={secClassId}
                      onChange={(e) => setSecClassId(e.target.value)}
                    >
                      {classes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="sec-name">Section Name</Label>
                    <Input
                      id="sec-name"
                      value={secName}
                      onChange={(e) => setSecName(e.target.value)}
                      placeholder="e.g. A, B, Rose"
                      required
                    />
                  </div>
                  <Button type="submit">
                    <Plus className="h-4 w-4" />
                    Add Section
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          {sections.length === 0 ? (
            <EmptyState
              title="No sections yet"
              description="Group classes into sections such as A, B, or C."
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {sections.map((s) => {
                const cls = classes.find((c) => c.id === s.class_id);
                return (
                  <Card key={s.id}>
                    <CardContent className="p-4 flex items-center justify-between">
                      <p className="font-semibold text-[#05190F]">
                        {cls?.name ?? "Class"} — Section {s.name}
                      </p>
                      {!isReadOnly && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-muted-foreground hover:text-red-700"
                          onClick={() => void deleteSection(s.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="subjects" className="space-y-5">
          {!isReadOnly && classes.length > 0 && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Add Subject</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={addSubject} className="grid sm:grid-cols-4 gap-3 items-end">
                  <div className="space-y-1.5">
                    <Label htmlFor="sub-class">Class</Label>
                    <NativeSelect
                      id="sub-class"
                      value={subClassId}
                      onChange={(e) => setSubClassId(e.target.value)}
                    >
                      {classes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="sub-name">Subject Name</Label>
                    <Input
                      id="sub-name"
                      value={subName}
                      onChange={(e) => setSubName(e.target.value)}
                      placeholder="e.g. Mathematics"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="sub-code">Code (optional)</Label>
                    <Input
                      id="sub-code"
                      value={subCode}
                      onChange={(e) => setSubCode(e.target.value)}
                      placeholder="MATH-101"
                    />
                  </div>
                  <Button type="submit">
                    <Plus className="h-4 w-4" />
                    Add Subject
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          {subjects.length === 0 ? (
            <EmptyState
              title="No subjects yet"
              description="Add subjects for each class to assign teachers and record exam marks."
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {subjects.map((sub) => {
                const cls = classes.find((c) => c.id === sub.class_id);
                return (
                  <Card key={sub.id}>
                    <CardContent className="p-4 flex items-center justify-between">
                      <div>
                        <p className="font-semibold text-[#05190F]">{sub.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {cls?.name ?? "Class"} {sub.code ? `• ${sub.code}` : ""}
                        </p>
                      </div>
                      {!isReadOnly && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-muted-foreground hover:text-red-700"
                          onClick={() => void deleteSubject(sub.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
