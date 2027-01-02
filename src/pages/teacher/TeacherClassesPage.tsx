import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarCheck, FileSpreadsheet } from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/States";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";

interface AssignmentDetail {
  id: string;
  classes: { id: string; name: string } | null;
  sections: { id: string; name: string } | null;
  subjects: { id: string; name: string } | null;
}

export function TeacherClassesPage() {
  const { hasModule } = useAuth();
  const [assignments, setAssignments] = useState<AssignmentDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadAssigned() {
    setLoading(true);
    setError(null);
    try {
      setAssignments(await api.get<AssignmentDetail[]>("/api/school/teacher-assignments"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load assignments");
    }
    setLoading(false);
  }

  useEffect(() => {
    void loadAssigned();
  }, []);

  if (loading) return <LoadingState label="Loading your assigned classes..." />;
  if (error) return <ErrorState message={error} onRetry={() => void loadAssigned()} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#05190F]">My Assigned Classes</h1>
        <p className="text-sm text-muted-foreground">
          You have access only to the classes and subjects assigned to you by your School Admin.
        </p>
      </div>

      {assignments.length === 0 ? (
        <EmptyState
          title="No classes assigned yet"
          description="Ask your School Admin to assign you to one or more classes under Staff & Teachers."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {assignments.map((a) => (
            <Card key={a.id}>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">{a.classes?.name ?? "Class"}</CardTitle>
                <CardDescription>
                  {a.sections ? `Section ${a.sections.name}` : "All Sections"}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <Badge variant="accent">
                    {a.subjects ? a.subjects.name : "All Subjects"}
                  </Badge>
                </div>
                <div className="flex flex-wrap gap-2">
                  {hasModule("attendance") && (
                    <Button size="sm" variant="outline" asChild>
                      <Link to="/teacher/attendance">
                        <CalendarCheck className="h-3.5 w-3.5" />
                        Attendance
                      </Link>
                    </Button>
                  )}
                  {hasModule("exams") && (
                    <Button size="sm" variant="outline" asChild>
                      <Link to="/teacher/marks">
                        <FileSpreadsheet className="h-3.5 w-3.5" />
                        Marks
                      </Link>
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
