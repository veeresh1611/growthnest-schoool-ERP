import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, Loader2 } from "lucide-react";
import { ErrorState, LoadingState } from "@/components/shared/States";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { cn, formatCurrency } from "@/lib/utils";
import type { Plan } from "@/types/database";

const STEPS = ["School Details", "Admin Account", "Plan & Start Date"];

function slugify(input: string) {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export function OnboardSchoolPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loadingPlans, setLoadingPlans] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [form, setForm] = useState({
    school_name: "",
    slug: "",
    school_email: "",
    school_phone: "",
    address: "",
    academic_year: "2026-2027",
    currency: "USD",
    timezone: "UTC",
    admin_name: "",
    admin_email: "",
    admin_password: "",
    plan_id: "",
    start_mode: "trial" as "trial" | "active",
    start_date: new Date().toISOString().slice(0, 10),
  });

  useEffect(() => {
    async function fetchPlans() {
      setLoadingPlans(true);
      try {
        const list = await api.get<Plan[]>("/api/platform/plans?active=true");
        setPlans(list);
        if (list[0]) setForm((prev) => ({ ...prev, plan_id: list[0].id }));
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : "Failed to load plans");
      }
      setLoadingPlans(false);
    }
    void fetchPlans();
  }, []);

  function nextStep() {
    setSubmitError(null);
    if (step === 0 && (!form.school_name.trim() || !form.slug.trim())) {
      setSubmitError("School name and URL slug are required.");
      return;
    }
    if (step === 1) {
      if (!form.admin_name.trim() || !form.admin_email.trim() || form.admin_password.length < 8) {
        setSubmitError("Provide admin name, email, and a password of at least 8 characters.");
        return;
      }
    }
    setStep((s) => Math.min(2, s + 1));
  }

  async function handleFinish(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError(null);
    if (!form.plan_id) {
      setSubmitError("Select a subscription plan.");
      return;
    }
    setSubmitting(true);
    try {
      await api.post("/api/platform/onboard-school", form);
      navigate("/platform/schools");
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Failed to onboard school.");
    }
    setSubmitting(false);
  }

  if (loadingPlans) return <LoadingState label="Preparing onboarding wizard..." />;
  if (loadError) return <ErrorState message={loadError} />;

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#05190F]">Onboard a New School</h1>
        <p className="text-sm text-muted-foreground">
          Create the school tenant, its primary School Admin login, and initial subscription.
        </p>
      </div>

      <div className="flex items-center justify-between gap-2">
        {STEPS.map((label, idx) => (
          <div key={label} className="flex-1 flex items-center gap-2">
            <div
              className={cn(
                "flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold shrink-0",
                idx < step
                  ? "bg-[#0B3D2A] text-white"
                  : idx === step
                    ? "bg-[#E9B23C] text-[#05190F]"
                    : "bg-muted text-muted-foreground"
              )}
            >
              {idx < step ? <CheckCircle2 className="h-4 w-4" /> : idx + 1}
            </div>
            <span
              className={cn(
                "text-xs sm:text-sm font-medium truncate",
                idx === step ? "text-[#05190F]" : "text-muted-foreground"
              )}
            >
              {label}
            </span>
          </div>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{STEPS[step]}</CardTitle>
          <CardDescription>
            {step === 0 && "Basic details and academic settings for the school."}
            {step === 1 && "Provisioned securely on the server with bcrypt password hashing."}
            {step === 2 && "Choose a GrowthNest plan, 14-day free trial or active billing, and start date."}
          </CardDescription>
        </CardHeader>

        <CardContent>
          {submitError && (
            <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
              <span>{submitError}</span>
            </div>
          )}

          <form onSubmit={handleFinish} className="space-y-4">
            {step === 0 && (
              <>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="sch-name">School Name *</Label>
                    <Input
                      id="sch-name"
                      value={form.school_name}
                      onChange={(e) => {
                        const val = e.target.value;
                        setForm((prev) => ({
                          ...prev,
                          school_name: val,
                          slug: prev.slug ? prev.slug : slugify(val),
                        }));
                      }}
                      placeholder="Greenfield Academy"
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sch-slug">Slug *</Label>
                    <Input
                      id="sch-slug"
                      value={form.slug}
                      onChange={(e) => setForm({ ...form, slug: slugify(e.target.value) })}
                      placeholder="greenfield-academy"
                      required
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="sch-email">School Email</Label>
                    <Input
                      id="sch-email"
                      type="email"
                      value={form.school_email}
                      onChange={(e) => setForm({ ...form, school_email: e.target.value })}
                      placeholder="info@greenfield.edu"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sch-phone">Phone</Label>
                    <Input
                      id="sch-phone"
                      value={form.school_phone}
                      onChange={(e) => setForm({ ...form, school_phone: e.target.value })}
                      placeholder="+1 555-0140"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="sch-ay">Academic Year</Label>
                    <Input
                      id="sch-ay"
                      value={form.academic_year}
                      onChange={(e) => setForm({ ...form, academic_year: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sch-curr">Currency</Label>
                    <Input
                      id="sch-curr"
                      value={form.currency}
                      onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sch-tz">Time Zone</Label>
                    <Input
                      id="sch-tz"
                      value={form.timezone}
                      onChange={(e) => setForm({ ...form, timezone: e.target.value })}
                    />
                  </div>
                </div>
              </>
            )}

            {step === 1 && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="adm-name">School Admin Full Name *</Label>
                  <Input
                    id="adm-name"
                    value={form.admin_name}
                    onChange={(e) => setForm({ ...form, admin_name: e.target.value })}
                    placeholder="Dr. Sarah Lin"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="adm-email">School Admin Email *</Label>
                  <Input
                    id="adm-email"
                    type="email"
                    value={form.admin_email}
                    onChange={(e) => setForm({ ...form, admin_email: e.target.value })}
                    placeholder="principal@greenfield.edu"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="adm-pass">Temporary Password (min 8 chars) *</Label>
                  <Input
                    id="adm-pass"
                    type="password"
                    minLength={8}
                    value={form.admin_password}
                    onChange={(e) => setForm({ ...form, admin_password: e.target.value })}
                    placeholder="Create a secure password"
                    required
                  />
                </div>
              </>
            )}

            {step === 2 && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="wiz-plan">Select Plan *</Label>
                  <NativeSelect
                    id="wiz-plan"
                    value={form.plan_id}
                    onChange={(e) => setForm({ ...form, plan_id: e.target.value })}
                    required
                  >
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — {formatCurrency(Number(p.price))}/{p.billing_cycle} (max{" "}
                        {p.student_limit} students)
                      </option>
                    ))}
                  </NativeSelect>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="wiz-mode">Initial Status</Label>
                    <NativeSelect
                      id="wiz-mode"
                      value={form.start_mode}
                      onChange={(e) =>
                        setForm({ ...form, start_mode: e.target.value as "trial" | "active" })
                      }
                    >
                      <option value="trial">14-Day Free Trial</option>
                      <option value="active">Active Subscription</option>
                    </NativeSelect>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="wiz-start">Start Date *</Label>
                    <Input
                      id="wiz-start"
                      type="date"
                      value={form.start_date}
                      onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                      required
                    />
                  </div>
                </div>
              </>
            )}

            <div className="flex items-center justify-between pt-4 border-t">
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep((s) => Math.max(0, s - 1))}
                disabled={step === 0 || submitting}
              >
                <ArrowLeft className="h-4 w-4" />
                Back
              </Button>

              {step < 2 ? (
                <Button type="button" onClick={nextStep}>
                  Next
                  <ArrowRight className="h-4 w-4" />
                </Button>
              ) : (
                <Button type="submit" variant="accent" disabled={submitting || plans.length === 0}>
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Creating School...
                    </>
                  ) : (
                    "Create School & Admin"
                  )}
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
