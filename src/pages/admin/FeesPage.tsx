import React, { useEffect, useMemo, useState } from "react";
import { CheckCircle2, CreditCard, Plus, Printer, Users } from "lucide-react";
import { BrandLogo, EmptyState, ErrorState, LoadingState } from "@/components/shared/States";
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { NativeSelect } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { formatCurrency, formatDate } from "@/lib/utils";

interface ClassRow {
  id: string;
  name: string;
}
interface FeeStructureRow {
  id: string;
  class_id: string;
  name: string;
  amount: number;
  due_date: string;
  academic_year: string;
}
interface FeeDueRow {
  id: string;
  student_id: string;
  fee_structure_id: string;
  amount_due: number;
  due_date: string;
  status: "unpaid" | "partial" | "paid";
  students: { full_name: string; admission_no: string } | null;
  fee_structures: { name: string } | null;
}
interface FeePaymentRow {
  id: string;
  fee_due_id: string;
  student_id: string;
  receipt_number: string;
  amount_paid: number;
  payment_date: string;
  payment_method: string;
  notes: string | null;
  students: { full_name: string; admission_no: string } | null;
  fee_dues: { fee_structures: { name: string } | null } | null;
}

export function FeesPage() {
  const { userContext, isReadOnly } = useAuth();
  const school = userContext?.school;
  const currency = school?.currency ?? "USD";

  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [structures, setStructures] = useState<FeeStructureRow[]>([]);
  const [dues, setDues] = useState<FeeDueRow[]>([]);
  const [payments, setPayments] = useState<FeePaymentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState("");

  const [structOpen, setStructOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [structForm, setStructForm] = useState({
    class_id: "",
    name: "",
    amount: "",
    due_date: new Date().toISOString().slice(0, 10),
    academic_year: school?.academic_year ?? "2026-2027",
  });

  const [payDue, setPayDue] = useState<FeeDueRow | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("cash");
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [payNotes, setPayNotes] = useState("");

  const [receipt, setReceipt] = useState<FeePaymentRow | null>(null);

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<{
        classes: ClassRow[];
        structures: FeeStructureRow[];
        dues: FeeDueRow[];
        payments: FeePaymentRow[];
      }>("/api/school/fees");
      setClasses(res.classes);
      setStructures(res.structures);
      setDues(res.dues);
      setPayments(res.payments);
      if (res.classes[0] && !structForm.class_id) {
        setStructForm((prev) => ({ ...prev, class_id: res.classes[0].id }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load fees");
    }
    setLoading(false);
  }

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const paidByDue = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of payments) {
      map.set(p.fee_due_id, (map.get(p.fee_due_id) ?? 0) + Number(p.amount_paid || 0));
    }
    return map;
  }, [payments]);

  async function handleCreateStructure(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      await api.post("/api/school/fee-structures", {
        ...structForm,
        amount: Number(structForm.amount),
      });
      setStructOpen(false);
      setStructForm((prev) => ({ ...prev, name: "", amount: "" }));
      await loadAll();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to create structure");
    }
    setSaving(false);
  }

  async function assignStructureToClass(fs: FeeStructureRow) {
    setNotice(null);
    setError(null);
    try {
      const res = await api.post<{ assigned: number }>(`/api/school/fee-structures/${fs.id}/assign`);
      setNotice(`Assigned "${fs.name}" to ${res.assigned} active student(s).`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to assign fee structure");
    }
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payDue) return;
    setFormError(null);
    setSaving(true);
    try {
      await api.post("/api/school/fee-payments", {
        fee_due_id: payDue.id,
        amount_paid: Number(payAmount),
        payment_date: payDate,
        payment_method: payMethod,
        notes: payNotes.trim() || null,
      });
      setPayDue(null);
      setPayNotes("");
      await loadAll();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to record payment");
    }
    setSaving(false);
  }

  if (loading) return <LoadingState label="Loading fees and receipts..." />;
  if (error) return <ErrorState message={error} onRetry={() => void loadAll()} />;

  const filteredDues = statusFilter ? dues.filter((d) => d.status === statusFilter) : dues;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#05190F]">Fees & Receipts</h1>
          <p className="text-sm text-muted-foreground">
            Manage class fee structures, student dues, payments, and printable receipts.
          </p>
        </div>
        {!isReadOnly && (
          <Button
            onClick={() => {
              setFormError(null);
              setStructOpen(true);
            }}
            disabled={classes.length === 0}
          >
            <Plus className="h-4 w-4" />
            New Fee Structure
          </Button>
        )}
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center gap-2 no-print">
          <CheckCircle2 className="h-4 w-4" />
          {notice}
        </div>
      )}

      <Tabs defaultValue="dues" className="no-print">
        <TabsList>
          <TabsTrigger value="dues">Student Dues ({dues.length})</TabsTrigger>
          <TabsTrigger value="structures">Fee Structures ({structures.length})</TabsTrigger>
          <TabsTrigger value="payments">Payments & Receipts ({payments.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="dues" className="space-y-4">
          <div className="flex justify-end">
            <NativeSelect
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-44"
            >
              <option value="">All statuses</option>
              <option value="unpaid">Unpaid</option>
              <option value="partial">Partial</option>
              <option value="paid">Paid</option>
            </NativeSelect>
          </div>

          {filteredDues.length === 0 ? (
            <EmptyState
              title="No fee dues found"
              description="Create a fee structure and click 'Assign to Class' to generate student dues."
            />
          ) : (
            <Card>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Student</TableHead>
                      <TableHead>Fee Item</TableHead>
                      <TableHead>Due Date</TableHead>
                      <TableHead className="text-right">Total / Paid / Balance</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredDues.map((d) => {
                      const paid = paidByDue.get(d.id) ?? 0;
                      const balance = Math.max(0, Number(d.amount_due) - paid);
                      return (
                        <TableRow key={d.id}>
                          <TableCell>
                            <p className="font-semibold text-[#05190F]">
                              {d.students?.full_name ?? "—"}
                            </p>
                            <p className="text-xs font-mono text-muted-foreground">
                              {d.students?.admission_no}
                            </p>
                          </TableCell>
                          <TableCell>{d.fee_structures?.name ?? "—"}</TableCell>
                          <TableCell className="text-sm">{formatDate(d.due_date)}</TableCell>
                          <TableCell className="text-right text-xs">
                            <p className="font-semibold text-sm text-[#05190F]">
                              {formatCurrency(balance, currency)} due
                            </p>
                            <p className="text-muted-foreground">
                              {formatCurrency(paid, currency)} /{" "}
                              {formatCurrency(Number(d.amount_due), currency)}
                            </p>
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={
                                d.status === "paid"
                                  ? "success"
                                  : d.status === "partial"
                                    ? "warning"
                                    : "destructive"
                              }
                              className="capitalize"
                            >
                              {d.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            {!isReadOnly && balance > 0 ? (
                              <Button
                                size="sm"
                                variant="accent"
                                onClick={() => {
                                  setFormError(null);
                                  setPayDue(d);
                                  setPayAmount(String(balance));
                                }}
                              >
                                <CreditCard className="h-3.5 w-3.5" />
                                Collect
                              </Button>
                            ) : (
                              <span className="text-xs text-muted-foreground">Settled</span>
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
        </TabsContent>

        <TabsContent value="structures">
          {structures.length === 0 ? (
            <EmptyState
              title="No fee structures yet"
              description="Define tuition or term fees for each class."
              action={
                !isReadOnly && classes.length > 0 ? (
                  <Button onClick={() => setStructOpen(true)}>Create First Fee Structure</Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {structures.map((fs) => {
                const cls = classes.find((c) => c.id === fs.class_id)?.name ?? "Class";
                return (
                  <Card key={fs.id}>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-base">{fs.name}</CardTitle>
                      <CardDescription>
                        {cls} • AY {fs.academic_year}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div>
                        <p className="text-2xl font-bold text-[#0B3D2A]">
                          {formatCurrency(Number(fs.amount), currency)}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Due {formatDate(fs.due_date)}
                        </p>
                      </div>
                      {!isReadOnly && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="w-full"
                          onClick={() => void assignStructureToClass(fs)}
                        >
                          <Users className="h-3.5 w-3.5" />
                          Assign to Class Students
                        </Button>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="payments">
          {payments.length === 0 ? (
            <EmptyState
              title="No fee payments yet"
              description="Collect a fee payment from the Student Dues tab to issue a receipt."
            />
          ) : (
            <Card>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Receipt #</TableHead>
                      <TableHead>Student</TableHead>
                      <TableHead>Fee Item</TableHead>
                      <TableHead>Method</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      <TableHead className="text-right">Receipt</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {payments.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="font-mono text-xs font-semibold text-[#0B3D2A]">
                          {p.receipt_number}
                        </TableCell>
                        <TableCell>
                          <p className="font-medium">{p.students?.full_name ?? "—"}</p>
                          <p className="text-xs text-muted-foreground">
                            {formatDate(p.payment_date)}
                          </p>
                        </TableCell>
                        <TableCell>{p.fee_dues?.fee_structures?.name ?? "Fee Payment"}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className="capitalize">
                            {p.payment_method.replace("_", " ")}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right font-semibold">
                          {formatCurrency(Number(p.amount_paid), currency)}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button size="sm" variant="outline" onClick={() => setReceipt(p)}>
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
        </TabsContent>
      </Tabs>

      <Dialog open={structOpen} onOpenChange={setStructOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Fee Structure</DialogTitle>
            <DialogDescription>Set up a fee item for a class.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateStructure} className="space-y-4">
            {formError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {formError}
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="fs-cls">Class</Label>
              <NativeSelect
                id="fs-cls"
                value={structForm.class_id}
                onChange={(e) => setStructForm({ ...structForm, class_id: e.target.value })}
                required
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-2">
              <Label htmlFor="fs-name">Fee Title *</Label>
              <Input
                id="fs-name"
                value={structForm.name}
                onChange={(e) => setStructForm({ ...structForm, name: e.target.value })}
                placeholder="e.g. Term 1 Tuition"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="fs-amt">Amount ({currency}) *</Label>
                <Input
                  id="fs-amt"
                  type="number"
                  min="0"
                  step="0.01"
                  value={structForm.amount}
                  onChange={(e) => setStructForm({ ...structForm, amount: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="fs-due">Due Date *</Label>
                <Input
                  id="fs-due"
                  type="date"
                  value={structForm.due_date}
                  onChange={(e) => setStructForm({ ...structForm, due_date: e.target.value })}
                  required
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setStructOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : "Create Fee Structure"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(payDue)} onOpenChange={(o) => !o && setPayDue(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record Fee Payment</DialogTitle>
            <DialogDescription>
              {payDue?.students?.full_name} — {payDue?.fee_structures?.name}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRecordPayment} className="space-y-4">
            {formError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {formError}
              </div>
            )}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="fp-amt">Amount Paid ({currency}) *</Label>
                <Input
                  id="fp-amt"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="fp-method">Method</Label>
                <NativeSelect
                  id="fp-method"
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                >
                  <option value="cash">Cash</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="card">Card</option>
                  <option value="check">Check</option>
                  <option value="other">Other</option>
                </NativeSelect>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="fp-date">Payment Date</Label>
                <Input
                  id="fp-date"
                  type="date"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="fp-notes">Notes (optional)</Label>
                <Input
                  id="fp-notes"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="Ref #"
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPayDue(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Recording..." : "Save & Issue Receipt"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(receipt)} onOpenChange={(o) => !o && setReceipt(null)}>
        <DialogContent className="max-w-xl">
          {receipt && school && (
            <div className="space-y-6">
              <div className="flex items-start justify-between border-b pb-4">
                <div className="flex items-center gap-3">
                  {school.logo_url ? (
                    <img
                      src={school.logo_url}
                      alt={school.name}
                      className="h-11 w-11 object-contain rounded-lg border p-1"
                    />
                  ) : (
                    <BrandLogo size="md" />
                  )}
                  <div>
                    <h2 className="text-lg font-bold text-[#05190F]">{school.name}</h2>
                    <p className="text-xs text-muted-foreground">Official Fee Payment Receipt</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-mono text-sm font-bold text-[#0B3D2A]">
                    {receipt.receipt_number}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Date: {formatDate(receipt.payment_date)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-xs font-semibold uppercase text-muted-foreground">Student</p>
                  <p className="font-semibold text-[#05190F] mt-0.5">
                    {receipt.students?.full_name}
                  </p>
                  <p className="text-xs font-mono text-muted-foreground">
                    Admission #{receipt.students?.admission_no}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-semibold uppercase text-muted-foreground">
                    Payment Method
                  </p>
                  <p className="font-medium capitalize mt-0.5">
                    {receipt.payment_method.replace("_", " ")}
                  </p>
                  <p className="text-xs text-muted-foreground">AY {school.academic_year}</p>
                </div>
              </div>

              <div className="rounded-xl border overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-[#FAFAF7] border-b">
                    <tr>
                      <th className="text-left p-3 text-xs font-semibold uppercase text-muted-foreground">
                        Fee Description
                      </th>
                      <th className="text-right p-3 text-xs font-semibold uppercase text-muted-foreground">
                        Amount Paid
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="p-3">
                        <p className="font-medium">
                          {receipt.fee_dues?.fee_structures?.name ?? "School Fee"}
                        </p>
                        {receipt.notes && (
                          <p className="text-xs text-muted-foreground mt-0.5">{receipt.notes}</p>
                        )}
                      </td>
                      <td className="p-3 text-right font-bold text-[#0B3D2A]">
                        {formatCurrency(Number(receipt.amount_paid), currency)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between border-t pt-4">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <BrandLogo size="sm" className="h-5 w-5" />
                  <span>Powered by School ERP by GrowthNest</span>
                </div>
                <div className="flex gap-2 no-print">
                  <Button variant="outline" onClick={() => setReceipt(null)}>
                    Close
                  </Button>
                  <Button onClick={() => window.print()}>
                    <Printer className="h-4 w-4" />
                    Print Receipt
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
