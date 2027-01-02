import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  DollarSign,
  PlusCircle,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/States";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api";
import {
  computeEffectiveStatus,
  daysUntil,
  formatStatusLabel,
  statusBadgeVariant,
} from "@/lib/subscription";
import { formatCurrency, formatDate } from "@/lib/utils";
import type { Plan, School, Subscription } from "@/types/database";

interface SchoolWithSub extends School {
  subscriptions: (Subscription & { plans: Plan | null }) | null;
}

interface PaymentRow {
  id: string;
  amount: number;
  currency: string;
  payment_date: string;
}

export function PlatformDashboardPage() {
  const [schools, setSchools] = useState<SchoolWithSub[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadData() {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<{ schools: SchoolWithSub[]; payments: PaymentRow[] }>(
        "/api/platform/dashboard"
      );
      setSchools(res.schools);
      setPayments(res.payments);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard");
    }
    setLoading(false);
  }

  useEffect(() => {
    void loadData();
  }, []);

  const stats = useMemo(() => {
    let active = 0;
    let trial = 0;
    let expired = 0;
    let suspended = 0;
    const dueSoon: {
      school: SchoolWithSub;
      planName: string;
      endDate: string;
      days: number;
      state: ReturnType<typeof computeEffectiveStatus>;
    }[] = [];

    for (const sch of schools) {
      const sub = sch.subscriptions;
      const state = computeEffectiveStatus(sub);
      if (state === "active") active++;
      else if (state === "trial") trial++;
      else if (state === "suspended") suspended++;
      else expired++;

      if (sub && state !== "suspended") {
        const endDate =
          sub.status === "trial" ? sub.trial_ends_at || sub.current_period_end : sub.current_period_end;
        const d = daysUntil(endDate);
        if (d !== null && d <= 14) {
          dueSoon.push({
            school: sch,
            planName: sub.plans?.name ?? "—",
            endDate,
            days: d,
            state,
          });
        }
      }
    }

    dueSoon.sort((a, b) => a.days - b.days);
    const totalRevenue = payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);

    const monthMap = new Map<string, number>();
    for (const p of payments) {
      const label = p.payment_date.slice(0, 7);
      monthMap.set(label, (monthMap.get(label) ?? 0) + Number(p.amount || 0));
    }
    const revenueSeries = Array.from(monthMap.entries())
      .slice(-6)
      .map(([month, revenue]) => ({ month, revenue }));

    return { total: schools.length, active, trial, expired, suspended, totalRevenue, dueSoon, revenueSeries };
  }, [schools, payments]);

  if (loading) return <LoadingState label="Loading platform overview..." />;
  if (error) return <ErrorState message={error} onRetry={() => void loadData()} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#05190F]">Platform Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Monitor onboarded schools, subscriptions, revenue, and upcoming renewals.
          </p>
        </div>
        <Button asChild>
          <Link to="/platform/onboard">
            <PlusCircle className="h-4 w-4" />
            Onboard School
          </Link>
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardDescription>Total Schools</CardDescription>
            <Building2 className="h-4 w-4 text-[#0B3D2A]" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-[#05190F]">{stats.total}</p>
            <p className="text-xs text-muted-foreground mt-1">{stats.suspended} suspended</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardDescription>Active Schools</CardDescription>
            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-emerald-800">{stats.active}</p>
            <p className="text-xs text-muted-foreground mt-1">Paid & current</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardDescription>Trial Schools</CardDescription>
            <Clock className="h-4 w-4 text-[#A8761F]" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-[#A8761F]">{stats.trial}</p>
            <p className="text-xs text-muted-foreground mt-1">14-day free trial</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardDescription>Expired / Grace</CardDescription>
            <AlertTriangle className="h-4 w-4 text-amber-600" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-amber-700">{stats.expired}</p>
            <p className="text-xs text-muted-foreground mt-1">Needs renewal</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardDescription>Recorded Revenue</CardDescription>
            <DollarSign className="h-4 w-4 text-[#0B3D2A]" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-[#0B3D2A]">
              {formatCurrency(stats.totalRevenue)}
            </p>
            <p className="text-xs text-muted-foreground mt-1">{payments.length} invoices</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle className="text-base">Monthly Revenue</CardTitle>
            <CardDescription>Manually recorded GrowthNest subscription payments</CardDescription>
          </CardHeader>
          <CardContent>
            {stats.revenueSeries.length === 0 ? (
              <div className="h-60 flex items-center justify-center text-sm text-muted-foreground">
                Record your first subscription payment to see monthly revenue trends.
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stats.revenueSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                    <XAxis dataKey="month" fontSize={12} tickLine={false} axisLine={false} />
                    <YAxis fontSize={12} tickLine={false} axisLine={false} />
                    <Tooltip
                      formatter={(val: number) => [formatCurrency(val), "Revenue"]}
                      contentStyle={{ borderRadius: 12, borderColor: "#E5E7EB" }}
                    />
                    <Bar dataKey="revenue" fill="#0B3D2A" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Renewals Due Soon</CardTitle>
            <CardDescription>Schools expiring within 14 days or overdue</CardDescription>
          </CardHeader>
          <CardContent>
            {stats.dueSoon.length === 0 ? (
              <EmptyState
                title="No urgent renewals"
                description="All active and trial schools are more than 14 days from renewal."
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>School</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Due</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {stats.dueSoon.slice(0, 6).map((item) => (
                    <TableRow key={item.school.id}>
                      <TableCell>
                        <p className="font-medium text-foreground">{item.school.name}</p>
                        <p className="text-xs text-muted-foreground">{item.planName}</p>
                      </TableCell>
                      <TableCell>
                        <Badge variant={statusBadgeVariant(item.state)}>
                          {formatStatusLabel(item.state)}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right text-xs">
                        <p className="font-medium">{formatDate(item.endDate)}</p>
                        <p className="text-muted-foreground">
                          {item.days < 0 ? `${Math.abs(item.days)}d ago` : `in ${item.days}d`}
                        </p>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
