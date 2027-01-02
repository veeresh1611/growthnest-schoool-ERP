import { useEffect, useMemo, useState } from "react";
import { CalendarCheck, CreditCard, FileSpreadsheet, Printer } from "lucide-react";
import { BrandLogo, EmptyState, ErrorState, LoadingState } from "@/components/shared/States";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { NativeSelect } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { formatCurrency, formatDate } from "@/lib/utils";
import { letterGrade } from "@/pages/shared/ExamsPage";

interface OwnStudent {
  id: string;
  admission_no: string;
  full_name: string;
  class_id: string | null;
  classes: { name: string } | null;
  sections: { name: string } | null;
}

function useOwnStudents() {
  const [students, setStudents] = useState<OwnStudent[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const list = await api.get<OwnStudent[]>("/api/portal/students");
        setStudents(list);
        if (list[0]) setSelectedId(list[0].id);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load student profile");
      }
      setLoading(false);
    }
    void load();
  }, []);

  const current = students.find((s) => s.id === selectedId) ?? students[0] ?? null;
  return { students, current, selectedId, setSelectedId, loading, error };
}

function StudentPicker({
  students,
  selectedId,
  onChange,
}: {
  students: OwnStudent[];
  selectedId: string;
  onChange: (id: string) => void;
}) {
  if (students.length <= 1) return null;
  return (
    <NativeSelect
      value={selectedId}
      onChange={(e) => onChange(e.target.value)}
      className="w-60 no-print"
    >
      {students.map((s) => (
        <option key={s.id} value={s.id}>
          {s.full_name} ({s.admission_no})
        </option>
      ))}
    </NativeSelect>
  );
}

export function PortalOverviewPage() {
  const { userContext } = useAuth();
  const { students, current, selectedId, setSelectedId, loading, error } = useOwnStudents();
  const [stats, setStats] = useState({ attendancePct: 0, totalDays: 0, unpaidBalance: 0, publishedExams: 0 });

  useEffect(() => {
    if (!current) return;
    api
      .get<typeof stats>(`/api/portal/overview/${current.id}`)
      .then(setStats)
      .catch(() => undefined);
  }, [current]);

  if (loading) return <LoadingState label="Loading student portal..." />;
  if (error) return <ErrorState message={error} />;
  if (!current) {
    return (
      <EmptyState
        title="No student linked"
        description="Your account is not yet linked to a student record. Please contact your school admin."
      />
    );
  }

  const currency = userContext?.school?.currency ?? "USD";

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#05190F]">{current.full_name}</h1>
          <p className="text-sm text-muted-foreground">
            Admission #{current.admission_no} • {current.classes?.name ?? "Class"}{" "}
            {current.sections ? `Section ${current.sections.name}` : ""}
          </p>
        </div>
        <StudentPicker students={students} selectedId={selectedId} onChange={setSelectedId} />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardDescription>Attendance Rate</CardDescription>
            <CalendarCheck className="h-4 w-4 text-[#0B3D2A]" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-[#05190F]">{stats.attendancePct}%</p>
            <p className="text-xs text-muted-foreground mt-1">{stats.totalDays} days recorded</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardDescription>Fee Balance Due</CardDescription>
            <CreditCard className="h-4 w-4 text-[#A8761F]" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-[#0B3D2A]">
              {formatCurrency(stats.unpaidBalance, currency)}
            </p>
            <p className="text-xs text-muted-foreground mt-1">Read-only billing view</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardDescription>Published Exams</CardDescription>
            <FileSpreadsheet className="h-4 w-4 text-[#0B3D2A]" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-[#05190F]">{stats.publishedExams}</p>
            <p className="text-xs text-muted-foreground mt-1">Report cards available</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function PortalAttendancePage() {
  const { students, current, selectedId, setSelectedId, loading, error } = useOwnStudents();
  const [rows, setRows] = useState<{ id: string; date: string; status: string; remarks: string | null }[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!current) return;
    setBusy(true);
    api
      .get<typeof rows>(`/api/portal/attendance/${current.id}`)
      .then((d) => {
        setRows(d);
        setBusy(false);
      })
      .catch(() => setBusy(false));
  }, [current]);

  if (loading || busy) return <LoadingState label="Loading attendance history..." />;
  if (error) return <ErrorState message={error} />;
  if (!current) return <EmptyState title="No student linked" description="Contact your school admin." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#05190F]">Attendance History</h1>
          <p className="text-sm text-muted-foreground">{current.full_name} (read-only)</p>
        </div>
        <StudentPicker students={students} selectedId={selectedId} onChange={setSelectedId} />
      </div>

      {rows.length === 0 ? (
        <EmptyState title="No attendance recorded" description="Attendance entries will appear here." />
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Remarks</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">{formatDate(r.date)}</TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          r.status === "present"
                            ? "success"
                            : r.status === "absent"
                              ? "destructive"
                              : "warning"
                        }
                        className="capitalize"
                      >
                        {r.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">{r.remarks || "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export function PortalFeesPage() {
  const { userContext } = useAuth();
  const school = userContext?.school;
  const currency = school?.currency ?? "USD";
  const { students, current, selectedId, setSelectedId, loading, error } = useOwnStudents();

  const [dues, setDues] = useState<
    { id: string; amount_due: number; due_date: string; status: string; fee_structures: { name: string } | null }[]
  >([]);
  const [payments, setPayments] = useState<
    {
      id: string;
      receipt_number: string;
      amount_paid: number;
      payment_date: string;
      payment_method: string;
      fee_dues: { fee_structures: { name: string } | null } | null;
    }[]
  >([]);
  const [receipt, setReceipt] = useState<(typeof payments)[number] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!current) return;
    setBusy(true);
    api
      .get<{ dues: typeof dues; payments: typeof payments }>(`/api/portal/fees/${current.id}`)
      .then((res) => {
        setDues(res.dues);
        setPayments(res.payments);
        setBusy(false);
      })
      .catch(() => setBusy(false));
  }, [current]);

  if (loading || busy) return <LoadingState label="Loading fee records..." />;
  if (error) return <ErrorState message={error} />;
  if (!current) return <EmptyState title="No student linked" description="Contact your school admin." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#05190F]">Fees & Receipts</h1>
          <p className="text-sm text-muted-foreground">{current.full_name} (read-only)</p>
        </div>
        <StudentPicker students={students} selectedId={selectedId} onChange={setSelectedId} />
      </div>

      <Card className="no-print">
        <CardHeader>
          <CardTitle className="text-base">Fee Dues</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {dues.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">No fee dues assigned.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fee Item</TableHead>
                  <TableHead>Due Date</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {dues.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell className="font-medium">{d.fee_structures?.name ?? "Fee"}</TableCell>
                    <TableCell>{formatDate(d.due_date)}</TableCell>
                    <TableCell className="text-right font-semibold">
                      {formatCurrency(Number(d.amount_due), currency)}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={d.status === "paid" ? "success" : d.status === "partial" ? "warning" : "destructive"}
                        className="capitalize"
                      >
                        {d.status}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card className="no-print">
        <CardHeader>
          <CardTitle className="text-base">Payment Receipts</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {payments.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">No payments recorded yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Receipt #</TableHead>
                  <TableHead>Fee Item</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead className="text-right">Paid</TableHead>
                  <TableHead className="text-right">Print</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payments.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-mono text-xs font-semibold text-[#0B3D2A]">
                      {p.receipt_number}
                    </TableCell>
                    <TableCell>{p.fee_dues?.fee_structures?.name ?? "School Fee"}</TableCell>
                    <TableCell>{formatDate(p.payment_date)}</TableCell>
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
          )}
        </CardContent>
      </Card>

      <Dialog open={Boolean(receipt)} onOpenChange={(o) => !o && setReceipt(null)}>
        <DialogContent className="max-w-lg">
          {receipt && school && (
            <div className="space-y-5">
              <div className="flex items-start justify-between border-b pb-4">
                <div className="flex items-center gap-3">
                  <BrandLogo size="md" />
                  <div>
                    <h2 className="font-bold text-[#05190F]">{school.name}</h2>
                    <p className="text-xs text-muted-foreground">Fee Payment Receipt</p>
                  </div>
                </div>
                <div className="text-right text-xs">
                  <p className="font-mono font-bold text-[#0B3D2A]">{receipt.receipt_number}</p>
                  <p className="text-muted-foreground">{formatDate(receipt.payment_date)}</p>
                </div>
              </div>
              <div className="text-sm space-y-1">
                <p>
                  <strong>Student:</strong> {current.full_name} ({current.admission_no})
                </p>
                <p>
                  <strong>Item:</strong> {receipt.fee_dues?.fee_structures?.name ?? "School Fee"}
                </p>
                <p>
                  <strong>Amount Paid:</strong>{" "}
                  <span className="font-bold text-[#0B3D2A]">
                    {formatCurrency(Number(receipt.amount_paid), currency)}
                  </span>
                </p>
              </div>
              <div className="flex justify-end gap-2 no-print">
                <Button variant="outline" onClick={() => setReceipt(null)}>
                  Close
                </Button>
                <Button onClick={() => window.print()}>
                  <Printer className="h-4 w-4" />
                  Print
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function PortalResultsPage() {
  const { userContext } = useAuth();
  const school = userContext?.school;
  const { students, current, selectedId, setSelectedId, loading, error } = useOwnStudents();
  const [exams, setExams] = useState<{ id: string; name: string; academic_year: string }[]>([]);
  const [marks, setMarks] = useState<
    { id: string; exam_id: string; max_marks: number; marks_obtained: number; subjects: { name: string } | null }[]
  >([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!current) return;
    setBusy(true);
    api
      .get<{ exams: typeof exams; marks: typeof marks }>(`/api/portal/results/${current.id}`)
      .then((res) => {
        setExams(res.exams);
        setMarks(res.marks);
        setBusy(false);
      })
      .catch(() => setBusy(false));
  }, [current]);

  const grouped = useMemo(
    () =>
      exams.map((ex) => ({
        exam: ex,
        rows: marks.filter((m) => m.exam_id === ex.id),
      })),
    [exams, marks]
  );

  if (loading || busy) return <LoadingState label="Loading published exam results..." />;
  if (error) return <ErrorState message={error} />;
  if (!current) return <EmptyState title="No student linked" description="Contact your school admin." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#05190F]">Published Exam Results</h1>
          <p className="text-sm text-muted-foreground">{current.full_name} (read-only)</p>
        </div>
        <div className="flex gap-2">
          <StudentPicker students={students} selectedId={selectedId} onChange={setSelectedId} />
          {grouped.length > 0 && (
            <Button variant="outline" onClick={() => window.print()}>
              <Printer className="h-4 w-4" />
              Print
            </Button>
          )}
        </div>
      </div>

      {grouped.length === 0 ? (
        <EmptyState
          title="No published results yet"
          description="Exam report cards appear here once your school publishes them."
        />
      ) : (
        <div className="space-y-5">
          {grouped.map(({ exam, rows }) => {
            const obt = rows.reduce((a, r) => a + Number(r.marks_obtained), 0);
            const max = rows.reduce((a, r) => a + Number(r.max_marks), 0);
            const pct = max > 0 ? (obt / max) * 100 : 0;
            return (
              <Card key={exam.id}>
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <CardTitle className="text-base">{exam.name}</CardTitle>
                    <CardDescription>
                      {school?.name} • AY {exam.academic_year}
                    </CardDescription>
                  </div>
                  <Badge variant="success">
                    {pct.toFixed(1)}% ({letterGrade(pct)})
                  </Badge>
                </CardHeader>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Subject</TableHead>
                        <TableHead className="text-right">Marks Obtained</TableHead>
                        <TableHead className="text-right">Max Marks</TableHead>
                        <TableHead className="text-right">Grade</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rows.map((r) => {
                        const sp = Number(r.max_marks) > 0 ? (Number(r.marks_obtained) / Number(r.max_marks)) * 100 : 0;
                        return (
                          <TableRow key={r.id}>
                            <TableCell className="font-medium">{r.subjects?.name ?? "Subject"}</TableCell>
                            <TableCell className="text-right">{r.marks_obtained}</TableCell>
                            <TableCell className="text-right text-muted-foreground">{r.max_marks}</TableCell>
                            <TableCell className="text-right font-semibold text-[#0B3D2A]">
                              {letterGrade(sp)}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
