import React, { useState } from "react";
import { CheckCircle2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";

export function SchoolSettingsPage() {
  const { userContext, isReadOnly, refreshContext } = useAuth();
  const school = userContext?.school;

  const [form, setForm] = useState({
    name: school?.name ?? "",
    email: school?.email ?? "",
    phone: school?.phone ?? "",
    address: school?.address ?? "",
    academic_year: school?.academic_year ?? "2026-2027",
    currency: school?.currency ?? "USD",
    timezone: school?.timezone ?? "UTC",
    logo_url: school?.logo_url ?? "",
  });

  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!school) return null;

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("logo", file);
      const res = await api.post<{ logo_url: string }>("/api/school/logo", fd);
      setForm((prev) => ({ ...prev, logo_url: res.logo_url }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload logo");
    }
    setUploading(false);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    setSaving(true);
    try {
      await api.patch("/api/school/settings", {
        ...form,
        name: form.name.trim(),
        email: form.email.trim() || null,
        phone: form.phone.trim() || null,
        address: form.address.trim() || null,
        academic_year: form.academic_year.trim(),
        currency: form.currency.trim().toUpperCase(),
        timezone: form.timezone.trim(),
        logo_url: form.logo_url || null,
      });
      setSaved(true);
      await refreshContext();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save settings");
    }
    setSaving(false);
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#05190F]">School Settings</h1>
        <p className="text-sm text-muted-foreground">
          Configure your school's profile, logo, academic year, currency, and time zone.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">General Profile</CardTitle>
          <CardDescription>
            Shown in your sidebar header, fee receipts, and student report cards.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="space-y-5">
            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </div>
            )}
            {saved && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4" />
                School settings saved.
              </div>
            )}

            <div className="flex items-center gap-4">
              <div className="h-16 w-16 rounded-2xl border bg-[#FAFAF7] flex items-center justify-center overflow-hidden shrink-0">
                {form.logo_url ? (
                  <img
                    src={form.logo_url}
                    alt={form.name}
                    className="h-full w-full object-contain p-1"
                  />
                ) : (
                  <span className="text-xs text-muted-foreground">No logo</span>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="logo-upload">School Logo</Label>
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-2 rounded-lg border border-input bg-white px-3 py-2 text-xs font-medium cursor-pointer hover:bg-muted">
                    <Upload className="h-3.5 w-3.5" />
                    {uploading ? "Uploading..." : "Upload Logo"}
                    <input
                      id="logo-upload"
                      type="file"
                      accept="image/*"
                      onChange={handleLogoUpload}
                      disabled={isReadOnly || uploading}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="set-name">School Name *</Label>
              <Input
                id="set-name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                disabled={isReadOnly}
                required
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="set-email">Email</Label>
                <Input
                  id="set-email"
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  disabled={isReadOnly}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="set-phone">Phone</Label>
                <Input
                  id="set-phone"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  disabled={isReadOnly}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="set-addr">Address</Label>
              <Textarea
                id="set-addr"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                disabled={isReadOnly}
              />
            </div>

            <div className="grid sm:grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label htmlFor="set-ay">Academic Year *</Label>
                <Input
                  id="set-ay"
                  value={form.academic_year}
                  onChange={(e) => setForm({ ...form, academic_year: e.target.value })}
                  disabled={isReadOnly}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="set-curr">Currency *</Label>
                <Input
                  id="set-curr"
                  value={form.currency}
                  onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })}
                  disabled={isReadOnly}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="set-tz">Time Zone *</Label>
                <Input
                  id="set-tz"
                  value={form.timezone}
                  onChange={(e) => setForm({ ...form, timezone: e.target.value })}
                  disabled={isReadOnly}
                  required
                />
              </div>
            </div>

            {!isReadOnly && (
              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : "Save Settings"}
              </Button>
            )}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
