import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, BookOpen, CreditCard, GraduationCap, Users } from "lucide-react";
import { ErrorState, LoadingState } from "@/components/shared/States";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { formatCurrency, formatDate } from "@/lib/utils";

interface OverviewData {
  studentCount: number;
  staffCount: number;
  classCount: number;
  unpaidTotal: number;
  notices: { id: string; title: string; published_at: string; target_audience: string }[];
}

export function AdminOverviewPage() {
  const { userContext, hasModule } = useAuth();
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const school = userContext?.school;
  const plan = userContext?.plan;

  async function loadOverview() {
    if (!school) return;
    setLoading(true);
    setError(null);
    try {
      setData(await api.get<OverviewData>("/api/school/overview"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load overview");
    }
    setLoading(false);
  }

  useEffect(() => {
    void loadOverview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [school?.id]);

  if (loading) return <LoadingState label="Loading school overview..." />;
  if (error || !data || !school) {
    return <ErrorState message={error ?? "School context unavailable"} onRetry={() => void loadOverview()} />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#05190F]">{school.name}</h1>
          <p className="text-sm text-muted-foreground">
            Academic Year {school.academic_year} • {plan?.name ?? "Standard"} Plan
          </p>
        </div>
        {hasModule("students") && (
          <Button asChild>
            <Link to="/admin/students">Manage Students</Link>
          </Button>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardDescription>Active Students</CardDescription>
            <GraduationCap className="h-4 w-4 text-[#0B3D2A]" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-[#05190F]">{data.studentCount}</p>
            <p className="text-xs text-muted-foreground mt-1">
              Limit: {plan?.student_limit ?? "—"} students
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardDescription>Active Staff</CardDescription>
            <Users className="h-4 w-4 text-[#0B3D2A]" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-[#05190F]">{data.staffCount}</p>
            <p className="text-xs text-muted-foreground mt-1">Teachers & admin staff</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardDescription>Classes</CardDescription>
            <BookOpen className="h-4 w-4 text-[#A8761F]" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-[#05190F]">{data.classCount}</p>
            <p className="text-xs text-muted-foreground mt-1">Configured grades</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardDescription>Open Fee Invoices</CardDescription>
            <CreditCard className="h-4 w-4 text-[#A8761F]" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-[#0B3D2A]">
              {formatCurrency(data.unpaidTotal, school.currency)}
            </p>
            <p className="text-xs text-muted-foreground mt-1">Unpaid & partial dues</p>
          </CardContent>
        </Card>
      </div>

      {hasModule("notices") && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <Bell className="h-4 w-4 text-[#E9B23C]" />
                Recent Notices
              </CardTitle>
              <CardDescription>Latest announcements published to your school</CardDescription>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link to="/admin/notices">View all</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {data.notices.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4">No notices published yet.</p>
            ) : (
              <div className="divide-y">
                {data.notices.map((n) => (
                  <div key={n.id} className="py-3 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium text-[#05190F]">{n.title}</p>
                      <p className="text-xs text-muted-foreground">{formatDate(n.published_at)}</p>
                    </div>
                    <Badge variant="outline" className="capitalize">
                      {n.target_audience.replace("_", " & ")}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
