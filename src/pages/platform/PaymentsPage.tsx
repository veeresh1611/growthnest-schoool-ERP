import React, { useEffect, useState } from "react";
import { Plus, Printer } from "lucide-react";
import { BrandLogo, EmptyState, ErrorState, LoadingState } from "@/components/shared/States";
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
import { formatCurrency, formatDate } from "@/lib/utils";
import type { Plan, School, Subscription } from "@/types/database";

interface PaymentWithSchool {
  id: string;
  school_id: string;
  subscription_id: string;
  invoice_number: string;
  amount: number;
  currency: string;
  payment_date: string;
  payment_method: string;
  period_start: string;
  period_end: string;
  notes: string | null;
  schools: { name: string; email: string | null; address: string | null } | null;
}

interface SchoolSubOption extends School {
  subscriptions: (Subscription & { plans: Plan | null }) | null;
}

export function PaymentsPage() {
  const [payments, setPayments] = useState<PaymentWithSchool[]>([]);
  const [schools, setSchools] = useState<SchoolSubOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [invoicePreview, setInvoicePreview] = useState<PaymentWithSchool | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const nextMonth = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);

  const [form, setForm] = useState({
    school_id: "",
    amount: "",
    currency: "USD",
    payment_date: today,
    payment_method: "bank_transfer",
    period_start: today,
    period_end: nextMonth,
    notes: "",
    activate_subscription: true,
  });

  async function loadData() {
    setLoading(true);
    setError(null);
    try {
      const [pRes, sRes] = await Promise.all([
        api.get<PaymentWithSchool[]>("/api/platform/payments"),
        api.get<SchoolSubOption[]>("/api/platform/schools"),
      ]);
      setPayments(pRes);
      setSchools(sRes);
      if (sRes[0] && !form.school_id) {
        const sub = sRes[0].subscriptions;
        setForm((prev) => ({
          ...prev,
          school_id: sRes[0].id,
          amount: sub?.plans ? String(sub.plans.price) : "",
        }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load payments");
    }
    setLoading(false);
  }

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onSelectSchool(schoolId: string) {
    const sch = schools.find((s) => s.id === schoolId);
    const sub = sch?.subscriptions;
    setForm((prev) => ({
      ...prev,
      school_id: schoolId,
      amount: sub?.plans ? String(sub.plans.price) : prev.amount,
    }));
  }

  async function handleRecord(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      await api.post("/api/platform/payments", {
        ...form,
        amount: Number(form.amount),
      });
      setOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to record payment");
    }
    setSaving(false);
  }

  if (loading) return <LoadingState label="Loading payments and invoices..." />;
  if (error) return <ErrorState message={error} onRetry={() => void loadData()} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#05190F]">Payments & Invoices</h1>
          <p className="text-sm text-muted-foreground">
            Record manual subscription payments and print branded GrowthNest invoices.
          </p>
        </div>
        <Button onClick={() => setOpen(true)} disabled={schools.length === 0}>
          <Plus className="h-4 w-4" />
          Record Payment
        </Button>
      </div>

      {payments.length === 0 ? (
        <EmptyState
          title="No payments recorded"
          description="Record manual bank transfers, cash, or check payments to generate invoices."
          action={
            schools.length > 0 ? <Button onClick={() => setOpen(true)}>Record First Payment</Button> : undefined
          }
        />
      ) : (
        <Card className="no-print">
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Invoice #</TableHead>
                  <TableHead>School</TableHead>
                  <TableHead>Period</TableHead>
                  <TableHead>Method</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="text-right">Invoice</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payments.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-mono text-xs font-semibold text-[#0B3D2A]">
                      {p.invoice_number}
                    </TableCell>
                    <TableCell>
                      <p className="font-medium">{p.schools?.name ?? "—"}</p>
                      <p className="text-xs text-muted-foreground">Paid {formatDate(p.payment_date)}</p>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDate(p.period_start)} – {formatDate(p.period_end)}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="capitalize">
                        {p.payment_method.replace("_", " ")}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-semibold">
                      {formatCurrency(Number(p.amount), p.currency)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant="outline" onClick={() => setInvoicePreview(p)}>
                        <Printer className="h-3.5 w-3.5" />
                        Print
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record Manual Payment</DialogTitle>
            <DialogDescription>
              Generates an invoice number and can automatically renew the school's subscription.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRecord} className="space-y-4">
            {formError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {formError}
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="pay-school">School</Label>
              <NativeSelect
                id="pay-school"
                value={form.school_id}
                onChange={(e) => onSelectSchool(e.target.value)}
                required
              >
                {schools.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="pay-amt">Amount</Label>
                <Input
                  id="pay-amt"
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="pay-method">Method</Label>
                <NativeSelect
                  id="pay-method"
                  value={form.payment_method}
                  onChange={(e) => setForm({ ...form, payment_method: e.target.value })}
                >
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="cash">Cash</option>
                  <option value="check">Check</option>
                  <option value="card">Card</option>
                  <option value="other">Other</option>
                </NativeSelect>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-2">
                <Label htmlFor="pay-date">Payment Date</Label>
                <Input
                  id="pay-date"
                  type="date"
                  value={form.payment_date}
                  onChange={(e) => setForm({ ...form, payment_date: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="pay-start">Period Start</Label>
                <Input
                  id="pay-start"
                  type="date"
                  value={form.period_start}
                  onChange={(e) => setForm({ ...form, period_start: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="pay-end">Period End</Label>
                <Input
                  id="pay-end"
                  type="date"
                  value={form.period_end}
                  onChange={(e) => setForm({ ...form, period_end: e.target.value })}
                  required
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="pay-notes">Notes (optional)</Label>
              <Textarea
                id="pay-notes"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Reference number or billing notes"
              />
            </div>

            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={form.activate_subscription}
                onChange={(e) => setForm({ ...form, activate_subscription: e.target.checked })}
                className="h-4 w-4 accent-[#0B3D2A]"
              />
              <span>Mark subscription active & extend period end date</span>
            </label>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Recording..." : "Save & Generate Invoice"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(invoicePreview)} onOpenChange={(o) => !o && setInvoicePreview(null)}>
        <DialogContent className="max-w-xl">
          {invoicePreview && (
            <div className="space-y-6">
              <div className="flex items-start justify-between border-b pb-4">
                <div className="flex items-center gap-3">
                  <BrandLogo size="md" />
                  <div>
                    <h2 className="text-lg font-bold text-[#05190F]">School ERP by GrowthNest</h2>
                    <p className="text-xs text-muted-foreground">Official Subscription Invoice</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-mono text-sm font-bold text-[#0B3D2A]">
                    {invoicePreview.invoice_number}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Date: {formatDate(invoicePreview.payment_date)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-xs font-semibold uppercase text-muted-foreground">Billed To</p>
                  <p className="font-semibold text-[#05190F] mt-1">
                    {invoicePreview.schools?.name}
                  </p>
                  {invoicePreview.schools?.email && (
                    <p className="text-xs text-muted-foreground">{invoicePreview.schools.email}</p>
                  )}
                  {invoicePreview.schools?.address && (
                    <p className="text-xs text-muted-foreground">{invoicePreview.schools.address}</p>
                  )}
                </div>
                <div className="text-right">
                  <p className="text-xs font-semibold uppercase text-muted-foreground">Status</p>
                  <Badge variant="success" className="mt-1">
                    PAID
                  </Badge>
                  <p className="text-xs text-muted-foreground mt-1 capitalize">
                    Method: {invoicePreview.payment_method.replace("_", " ")}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-[#FAFAF7] border-b">
                    <tr>
                      <th className="text-left p-3 font-semibold text-xs uppercase text-muted-foreground">
                        Description
                      </th>
                      <th className="text-right p-3 font-semibold text-xs uppercase text-muted-foreground">
                        Amount
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="p-3">
                        <p className="font-medium">GrowthNest School ERP Subscription</p>
                        <p className="text-xs text-muted-foreground">
                          Coverage: {formatDate(invoicePreview.period_start)} to{" "}
                          {formatDate(invoicePreview.period_end)}
                        </p>
                        {invoicePreview.notes && (
                          <p className="text-xs text-muted-foreground mt-1">
                            Note: {invoicePreview.notes}
                          </p>
                        )}
                      </td>
                      <td className="p-3 text-right font-semibold">
                        {formatCurrency(Number(invoicePreview.amount), invoicePreview.currency)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between border-t pt-4">
                <p className="text-xs text-muted-foreground">Thank you for choosing GrowthNest.</p>
                <div className="flex gap-2 no-print">
                  <Button variant="outline" onClick={() => setInvoicePreview(null)}>
                    Close
                  </Button>
                  <Button onClick={() => window.print()}>
                    <Printer className="h-4 w-4" />
                    Print Invoice
                  </Button>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
