import React, { useEffect, useState } from "react";
import { Check, Edit2, Plus } from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/States";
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
import { NativeSelect } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { formatCurrency } from "@/lib/utils";
import { ALL_MODULES, type ModuleKey, type Plan } from "@/types/database";

const EMPTY_FORM = {
  name: "",
  price: "99",
  billing_cycle: "monthly" as "monthly" | "yearly",
  student_limit: "200",
  enabled_modules: ALL_MODULES.map((m) => m.key) as ModuleKey[],
  is_active: true,
};

export function PlansPage() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Plan | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  async function loadPlans() {
    setLoading(true);
    setError(null);
    try {
      setPlans(await api.get<Plan[]>("/api/platform/plans"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load plans");
    }
    setLoading(false);
  }

  useEffect(() => {
    void loadPlans();
  }, []);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setOpen(true);
  }

  function openEdit(plan: Plan) {
    setEditing(plan);
    setForm({
      name: plan.name,
      price: String(plan.price),
      billing_cycle: plan.billing_cycle,
      student_limit: String(plan.student_limit),
      enabled_modules: [...plan.enabled_modules],
      is_active: plan.is_active,
    });
    setFormError(null);
    setOpen(true);
  }

  function toggleModule(key: ModuleKey) {
    setForm((prev) => ({
      ...prev,
      enabled_modules: prev.enabled_modules.includes(key)
        ? prev.enabled_modules.filter((m) => m !== key)
        : [...prev.enabled_modules, key],
    }));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (form.enabled_modules.length === 0) {
      setFormError("Select at least one enabled module.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        price: Number(form.price),
        billing_cycle: form.billing_cycle,
        student_limit: Number(form.student_limit),
        enabled_modules: form.enabled_modules,
        is_active: form.is_active,
      };
      if (editing) await api.patch(`/api/platform/plans/${editing.id}`, payload);
      else await api.post("/api/platform/plans", payload);
      setOpen(false);
      await loadPlans();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to save plan");
    }
    setSaving(false);
  }

  if (loading) return <LoadingState label="Loading subscription plans..." />;
  if (error) return <ErrorState message={error} onRetry={() => void loadPlans()} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#05190F]">Subscription Plans</h1>
          <p className="text-sm text-muted-foreground">
            Define pricing, billing cycles, student limits, and enabled ERP modules.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" />
          New Plan
        </Button>
      </div>

      {plans.length === 0 ? (
        <EmptyState
          title="No plans configured"
          description="Create your first GrowthNest subscription plan before onboarding schools."
          action={<Button onClick={openCreate}>Create First Plan</Button>}
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {plans.map((plan) => (
            <Card key={plan.id} className="flex flex-col justify-between">
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle>{plan.name}</CardTitle>
                    <CardDescription className="mt-1">
                      Up to <strong>{plan.student_limit}</strong> active students
                    </CardDescription>
                  </div>
                  <Badge variant={plan.is_active ? "success" : "secondary"}>
                    {plan.is_active ? "Active" : "Archived"}
                  </Badge>
                </div>
                <div className="pt-3">
                  <span className="text-3xl font-bold text-[#0B3D2A]">
                    {formatCurrency(Number(plan.price))}
                  </span>
                  <span className="text-sm text-muted-foreground"> / {plan.billing_cycle}</span>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                    Included Modules
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {ALL_MODULES.map((m) => {
                      const included = plan.enabled_modules.includes(m.key);
                      return (
                        <Badge
                          key={m.key}
                          variant={included ? "accent" : "outline"}
                          className={included ? "gap-1" : "opacity-40 line-through"}
                        >
                          {included && <Check className="h-3 w-3" />}
                          {m.key}
                        </Badge>
                      );
                    })}
                  </div>
                </div>

                <Button variant="outline" size="sm" className="w-full" onClick={() => openEdit(plan)}>
                  <Edit2 className="h-3.5 w-3.5" />
                  Edit Plan
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Plan" : "Create Plan"}</DialogTitle>
            <DialogDescription>
              Student limits and enabled modules are enforced automatically on the server.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4">
            {formError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {formError}
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="plan-name">Plan Name</Label>
              <Input
                id="plan-name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Growth"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="plan-price">Price (USD)</Label>
                <Input
                  id="plan-price"
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="plan-cycle">Billing Cycle</Label>
                <NativeSelect
                  id="plan-cycle"
                  value={form.billing_cycle}
                  onChange={(e) =>
                    setForm({ ...form, billing_cycle: e.target.value as "monthly" | "yearly" })
                  }
                >
                  <option value="monthly">Monthly</option>
                  <option value="yearly">Yearly</option>
                </NativeSelect>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="plan-limit">Student Limit</Label>
              <Input
                id="plan-limit"
                type="number"
                min="1"
                value={form.student_limit}
                onChange={(e) => setForm({ ...form, student_limit: e.target.value })}
                required
              />
            </div>

            <div className="space-y-2">
              <Label>Enabled Modules</Label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-xl border p-3 bg-[#FAFAF7]">
                {ALL_MODULES.map((m) => (
                  <label key={m.key} className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.enabled_modules.includes(m.key)}
                      onChange={() => toggleModule(m.key)}
                      className="h-4 w-4 rounded accent-[#0B3D2A]"
                    />
                    <span>{m.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                className="h-4 w-4 rounded accent-[#0B3D2A]"
              />
              <span>Plan is available for new subscriptions</span>
            </label>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : editing ? "Save Changes" : "Create Plan"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
