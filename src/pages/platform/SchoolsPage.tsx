import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Ban, PlusCircle, RefreshCw, RotateCcw } from "lucide-react";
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
import { NativeSelect, Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import {
  computeEffectiveStatus,
  formatStatusLabel,
  statusBadgeVariant,
} from "@/lib/subscription";
import { formatDate } from "@/lib/utils";
import type { Plan, School, Subscription } from "@/types/database";

interface SchoolRow extends School {
  subscriptions: (Subscription & { plans: Plan | null }) | null;
}

export function SchoolsPage() {
  const [schools, setSchools] = useState<SchoolRow[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [manageTarget, setManageTarget] = useState<SchoolRow | null>(null);
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [newEndDate, setNewEndDate] = useState("");
  const [newStatus, setNewStatus] = useState<"trial" | "active">("active");
  const [saving, setSaving] = useState(false);

  const [suspendTarget, setSuspendTarget] = useState<SchoolRow | null>(null);
  const [suspendReason, setSuspendReason] = useState("");

  async function loadData() {
    setLoading(true);
    setError(null);
    try {
      const [sRes, pRes] = await Promise.all([
        api.get<SchoolRow[]>("/api/platform/schools"),
        api.get<Plan[]>("/api/platform/plans"),
      ]);
      setSchools(sRes);
      setPlans(pRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load schools");
    }
    setLoading(false);
  }

  useEffect(() => {
    void loadData();
  }, []);

  function openManage(school: SchoolRow) {
    const sub = school.subscriptions;
    setManageTarget(school);
    const planId = sub?.plan_id ?? plans[0]?.id ?? "";
    setSelectedPlanId(planId);
    setNewStatus(sub?.status === "trial" ? "trial" : "active");

    const plan = plans.find((p) => p.id === planId);
    const dt = new Date();
    if (plan?.billing_cycle === "yearly") dt.setFullYear(dt.getFullYear() + 1);
    else dt.setMonth(dt.getMonth() + 1);
    setNewEndDate(dt.toISOString().slice(0, 10));
  }

  async function handleSaveSubscription(e: React.FormEvent) {
    e.preventDefault();
    if (!manageTarget?.subscriptions) return;
    setSaving(true);
    try {
      const endIso = new Date(`${newEndDate}T23:59:59.000Z`).toISOString();
      await api.patch(`/api/platform/subscriptions/${manageTarget.subscriptions.id}`, {
        plan_id: selectedPlanId,
        status: newStatus,
        current_period_end: endIso,
        trial_ends_at: newStatus === "trial" ? endIso : null,
        suspended_reason: null,
      });
      setManageTarget(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update subscription");
    }
    setSaving(false);
  }

  async function handleSuspendToggle(school: SchoolRow, suspend: boolean) {
    const sub = school.subscriptions;
    if (!sub) return;
    setSaving(true);
    try {
      await api.patch(`/api/platform/subscriptions/${sub.id}`, {
        status: suspend ? "suspended" : "active",
        suspended_reason: suspend ? suspendReason.trim() || "Account suspended by GrowthNest" : null,
      });
      setSuspendTarget(null);
      setSuspendReason("");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update school status");
    }
    setSaving(false);
  }

  if (loading) return <LoadingState label="Loading schools..." />;
  if (error) return <ErrorState message={error} onRetry={() => void loadData()} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#05190F]">Schools & Subscriptions</h1>
          <p className="text-sm text-muted-foreground">
            Assign plans, renew periods, upgrade tiers, or suspend school workspaces.
          </p>
        </div>
        <Button asChild>
          <Link to="/platform/onboard">
            <PlusCircle className="h-4 w-4" />
            Onboard School
          </Link>
        </Button>
      </div>

      {schools.length === 0 ? (
        <EmptyState
          title="No schools onboarded yet"
          description="Use the onboarding wizard to create your first school tenant and admin account."
          action={
            <Button asChild>
              <Link to="/platform/onboard">Onboard First School</Link>
            </Button>
          }
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>School</TableHead>
                  <TableHead>Plan</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Period End</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {schools.map((school) => {
                  const sub = school.subscriptions;
                  const state = computeEffectiveStatus(sub);
                  const periodEnd =
                    sub?.status === "trial" ? sub.trial_ends_at || sub.current_period_end : sub?.current_period_end;

                  return (
                    <TableRow key={school.id}>
                      <TableCell>
                        <p className="font-semibold text-[#05190F]">{school.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {school.email || school.slug} • AY {school.academic_year}
                        </p>
                      </TableCell>
                      <TableCell>
                        <p className="font-medium">{sub?.plans?.name ?? "Unassigned"}</p>
                        {sub?.plans && (
                          <p className="text-xs text-muted-foreground">
                            Limit: {sub.plans.student_limit} students
                          </p>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant={statusBadgeVariant(state)}>{formatStatusLabel(state)}</Badge>
                      </TableCell>
                      <TableCell className="text-sm">{formatDate(periodEnd)}</TableCell>
                      <TableCell className="text-right space-x-2">
                        <Button size="sm" variant="outline" onClick={() => openManage(school)}>
                          <RefreshCw className="h-3.5 w-3.5" />
                          Renew / Plan
                        </Button>
                        {state === "suspended" ? (
                          <Button
                            size="sm"
                            variant="accent"
                            disabled={saving}
                            onClick={() => void handleSuspendToggle(school, false)}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Reactivate
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-red-700 hover:bg-red-50 hover:text-red-800"
                            onClick={() => {
                              setSuspendTarget(school);
                              setSuspendReason("");
                            }}
                          >
                            <Ban className="h-3.5 w-3.5" />
                            Suspend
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

      <Dialog open={Boolean(manageTarget)} onOpenChange={(o) => !o && setManageTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Manage Subscription — {manageTarget?.name}</DialogTitle>
            <DialogDescription>
              Assign or upgrade a plan and update the active billing period end date.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveSubscription} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="sub-plan">Plan</Label>
              <NativeSelect
                id="sub-plan"
                value={selectedPlanId}
                onChange={(e) => setSelectedPlanId(e.target.value)}
                required
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — ${p.price}/{p.billing_cycle} (up to {p.student_limit} students)
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="sub-status">Status</Label>
                <NativeSelect
                  id="sub-status"
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value as "trial" | "active")}
                >
                  <option value="active">Active (Paid)</option>
                  <option value="trial">Trial (14-day)</option>
                </NativeSelect>
              </div>
              <div className="space-y-2">
                <Label htmlFor="sub-end">Period / Trial End Date</Label>
                <Input
                  id="sub-end"
                  type="date"
                  value={newEndDate}
                  onChange={(e) => setNewEndDate(e.target.value)}
                  required
                />
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setManageTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Updating..." : "Save Subscription"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(suspendTarget)} onOpenChange={(o) => !o && setSuspendTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Suspend {suspendTarget?.name}?</DialogTitle>
            <DialogDescription>
              Users at this school will only see the "Contact GrowthNest" screen and all data access
              will be blocked until reactivated.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="suspend-reason">Reason (optional, shown on suspended screen)</Label>
            <Textarea
              id="suspend-reason"
              value={suspendReason}
              onChange={(e) => setSuspendReason(e.target.value)}
              placeholder="e.g. Subscription renewal overdue"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSuspendTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={saving}
              onClick={() => suspendTarget && void handleSuspendToggle(suspendTarget, true)}
            >
              {saving ? "Suspending..." : "Confirm Suspend"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
