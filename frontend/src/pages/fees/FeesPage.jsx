import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  IndianRupee,
  Wallet,
  AlertTriangle,
  TrendingUp,
  Receipt,
  Download,
  Plus,
  RotateCcw,
  Percent,
  Bell,
  TrendingDown,
  Trash2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  LineChart,
  Line,
} from 'recharts';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatDateIN, formatINR, todayISO } from '../../utils/format';
import {
  Card,
  DataTable,
  LoadingSpinner,
  Modal,
  PageHeader,
  StatCard,
  StatusBadge,
  Tabs,
  btnDanger,
  btnPrimary,
  btnSecondary,
  inputCls,
} from '../../components/ui/Primitives';
import FeeReceiptModal from '../../components/print/FeeReceiptModal';

const PIE_COLORS = ['#0E6B47', '#D97706'];
const MODE_COLORS = ['#0F2942', '#0E6B47', '#C88B18', '#2563EB', '#64748B'];

export default function FeesPage() {
  const { selectedYearId, hasPermission } = useAuth();
  const toast = useToast();
  const [searchParams] = useSearchParams();

  const [tab, setTab] = useState(searchParams.get('tab') || 'analytics');
  const [periodMode, setPeriodMode] = useState('academic_year');
  const [loading, setLoading] = useState(true);

  const [analytics, setAnalytics] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [payments, setPayments] = useState([]);
  const [defaulters, setDefaulters] = useState([]);
  const [structures, setStructures] = useState([]);
  const [categories, setCategories] = useState([]);
  const [refunds, setRefunds] = useState([]);
  const [classes, setClasses] = useState([]);
  const [expensesData, setExpensesData] = useState({ total_amount: 0, this_month_amount: 0, by_category: [], items: [] });

  const canReadDetailed = hasPermission('fees.read');
  const canManageExpenses = hasPermission('fees.expenses');
  const isSummaryOnly = !canReadDetailed && hasPermission('fees.summary');

  const [activeReceipt, setActiveReceipt] = useState(null);
  const [collectAcc, setCollectAcc] = useState(null);
  const [collectForm, setCollectForm] = useState({ amount: '', payment_mode: 'upi', transaction_ref: '', payment_date: todayISO(), late_fee_component: 0, remarks: '' });
  const [concessionAcc, setConcessionAcc] = useState(null);
  const [concessionForm, setConcessionForm] = useState({ concession_type: 'Scholarship', amount: '', reason: '' });
  const [refundPay, setRefundPay] = useState(null);
  const [refundForm, setRefundForm] = useState({ amount: '', refund_mode: 'bank_transfer', transaction_ref: '', reason: '' });
  const [structOpen, setStructOpen] = useState(false);
  const [structForm, setStructForm] = useState({ class_id: '', name: '', frequency: 'quarterly', due_date: todayISO(), amount: '35000', fee_category_id: '' });
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [expenseForm, setExpenseForm] = useState({ expense_date: todayISO(), category: 'Utilities', title: '', vendor_name: '', amount: '', payment_mode: 'bank_transfer', reference_no: '', remarks: '' });

  const loadAll = async () => {
    setLoading(true);
    try {
      const ayQs = selectedYearId ? `academic_year_id=${selectedYearId}` : '';
      const an = await api.get(`/fees/analytics?period_mode=${periodMode}${ayQs ? '&' + ayQs : ''}`);
      setAnalytics(an);
      if (canReadDetailed) {
        const [accs, pays, defs, str, cats, refs, cls, exp] = await Promise.all([
          api.get(`/fees/accounts${ayQs ? '?' + ayQs : ''}`),
          api.get('/fees/payments'),
          api.get(`/fees/defaulters${ayQs ? '?' + ayQs : ''}`),
          api.get(`/fees/structures${ayQs ? '?' + ayQs : ''}`),
          api.get('/fees/categories'),
          api.get('/fees/refunds'),
          api.get('/academics/classes'),
          canManageExpenses ? api.get(`/fees/expenses${ayQs ? '?' + ayQs : ''}`) : Promise.resolve({ total_amount: 0, this_month_amount: 0, by_category: [], items: [] }),
        ]);
        setAccounts(accs);
        setPayments(pays);
        setDefaulters(defs);
        setStructures(str);
        setCategories(cats);
        setRefunds(refs);
        setClasses(cls);
        setExpensesData(exp);
        if (cls.length && !structForm.class_id) setStructForm((s) => ({ ...s, class_id: cls[0].id, fee_category_id: cats[0]?.id || '' }));

        const receiptParam = searchParams.get('receipt');
        if (receiptParam) {
          const r = await api.get(`/fees/receipts/${receiptParam}`);
          setActiveReceipt(r);
        }
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRecordExpense = async (e) => {
    e.preventDefault();
    try {
      await api.post('/fees/expenses', {
        academic_year_id: selectedYearId || null,
        ...expenseForm,
        amount: Number(expenseForm.amount),
      });
      toast.success('School expense recorded');
      setExpenseOpen(false);
      setExpenseForm({ expense_date: todayISO(), category: 'Utilities', title: '', vendor_name: '', amount: '', payment_mode: 'bank_transfer', reference_no: '', remarks: '' });
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCancelExpense = async (id) => {
    try {
      await api.del(`/fees/expenses/${id}`);
      toast.success('Expense cancelled & logged in audit trail');
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  useEffect(() => {
    loadAll();
  }, [selectedYearId, periodMode]);

  const handleCollectSubmit = async (e) => {
    e.preventDefault();
    try {
      const idemKey = `ui-${collectAcc.id}-${Date.now()}`;
      const res = await api.post('/fees/payments', {
        student_fee_account_id: collectAcc.id,
        amount: Number(collectForm.amount),
        late_fee_component: Number(collectForm.late_fee_component || 0),
        payment_date: collectForm.payment_date,
        payment_mode: collectForm.payment_mode,
        transaction_ref: collectForm.transaction_ref || undefined,
        remarks: collectForm.remarks || undefined,
        idempotency_key: idemKey,
      });
      toast.success(`Payment collected! Receipt ${res.receipt.receipt_number} generated.`);
      setCollectAcc(null);
      setActiveReceipt(res.receipt);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleConcessionSubmit = async (e) => {
    e.preventDefault();
    try {
      await api.post('/fees/concessions', {
        student_fee_account_id: concessionAcc.id,
        concession_type: concessionForm.concession_type,
        amount: Number(concessionForm.amount),
        reason: concessionForm.reason,
      });
      toast.success('Concession applied & balance recalculated');
      setConcessionAcc(null);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleRefundSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/fees/refunds', {
        fee_payment_id: refundPay.id,
        amount: Number(refundForm.amount),
        refund_mode: refundForm.refund_mode,
        transaction_ref: refundForm.transaction_ref || undefined,
        reason: refundForm.reason,
      });
      toast.success(`Refund ${res.refund_number} recorded in immutable ledger`);
      setRefundPay(null);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreateStructure = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/fees/structures', {
        academic_year_id: selectedYearId,
        class_id: structForm.class_id,
        name: structForm.name,
        frequency: structForm.frequency,
        due_date: structForm.due_date,
        items: [{ fee_category_id: structForm.fee_category_id, amount: Number(structForm.amount), installment_label: 'Annual Tuition' }],
      });
      await api.post(`/fees/structures/${res.id}/assign-class`);
      toast.success('Fee structure created & assigned to class');
      setStructOpen(false);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const sendReminder = async (accIds) => {
    try {
      const res = await api.post('/fees/reminders', { student_fee_account_ids: accIds, channel: 'in_app' });
      toast.success(`${res.reminders_logged} fee reminder(s) delivered to parent portal inbox`);
    } catch (err) {
      toast.error(err.message);
    }
  };

  if (loading || !analytics) return <LoadingSpinner label="Calculating live financial ledger..." />;
  const s = analytics.summary;

  return (
    <div>
      <PageHeader
        title={isSummaryOnly ? 'Financial Summary Overview (Read-Only)' : 'Fees & Accounts Management'}
        subtitle={
          isSummaryOnly
            ? 'Principal financial summary — fee collection, concessions, refunds & expenses are managed by the Accountant'
            : 'Indian Rupee (₹) fee structures, transaction-safe collection, printable receipts, refunds & school expenses'
        }
        actions={
          !isSummaryOnly && (
            <>
              <button onClick={() => api.downloadFile('/fees/defaulters?export=excel', 'fee_defaulters.xlsx')} className={btnSecondary}>
                <Download className="h-4 w-4" /> Export Defaulters Excel
              </button>
              {canManageExpenses && (
                <button onClick={() => setExpenseOpen(true)} className={btnSecondary}>
                  <TrendingDown className="h-4 w-4" /> Record Expense
                </button>
              )}
              {hasPermission('fees.write') && (
                <button onClick={() => setStructOpen(true)} className={btnPrimary}>
                  <Plus className="h-4 w-4" /> New Fee Structure
                </button>
              )}
            </>
          )
        }
      />

      {/* 6 Collection Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3.5 mb-6">
        <StatCard label="Total Expected" value={formatINR(s.total_expected)} icon={IndianRupee} accent="navy" />
        <StatCard label="Total Collected" value={formatINR(s.total_collected)} icon={Wallet} accent="emerald" />
        <StatCard label="Total Outstanding" value={formatINR(s.total_outstanding)} icon={AlertTriangle} accent="amber" />
        <StatCard label="Collection Rate" value={`${s.collection_percentage}%`} icon={TrendingUp} accent="brand" />
        <StatCard label="Today's Collection" value={formatINR(s.today_collection)} icon={IndianRupee} accent="blue" />
        <StatCard label={canManageExpenses ? 'Total Expenses' : 'This Month'} value={formatINR(canManageExpenses ? expensesData.total_amount : s.this_month_collection)} icon={canManageExpenses ? TrendingDown : Wallet} accent={canManageExpenses ? 'gold' : 'emerald'} />
      </div>

      {!isSummaryOnly && (
        <Tabs
          active={tab}
          onChange={setTab}
          tabs={[
            { id: 'analytics', label: 'Analytics' },
            { id: 'collect', label: `Fee Ledger (${accounts.length})` },
            { id: 'payments', label: `Receipts (${payments.length})` },
            { id: 'defaulters', label: `Defaulters (${defaulters.length})` },
            { id: 'structures', label: `Structures (${structures.length})` },
            { id: 'refunds', label: `Refunds (${refunds.length})` },
            ...(canManageExpenses ? [{ id: 'expenses', label: `Expenses (${expensesData.items.length})` }] : []),
          ]}
        />
      )}

      {/* TAB 1: COMPLETE FEE ANALYTICS */}
      {tab === 'analytics' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <Card className="lg:col-span-5" title="Fee Collection vs Outstanding" subtitle={`Expected: ${formatINR(s.total_expected)}`}>
              <div className="relative h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={analytics.collection_vs_outstanding} dataKey="value" nameKey="name" cx="50%" cy="48%" innerRadius={68} outerRadius={96} paddingAngle={3}>
                      {analytics.collection_vs_outstanding.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % 2]} />)}
                    </Pie>
                    <Tooltip formatter={(v) => formatINR(v)} />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-7">
                  <span className="text-2xl font-bold tabular-nums">{s.collection_percentage}%</span>
                  <span className="text-[11px] text-slate-500">Collected</span>
                </div>
              </div>
            </Card>

            <Card
              className="lg:col-span-7"
              title="Monthly Fee Collection"
              action={
                <select value={periodMode} onChange={(e) => setPeriodMode(e.target.value)} className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs">
                  <option value="academic_year">Academic Year (Apr–Mar)</option>
                  <option value="calendar_year">Financial / Calendar (Jan–Dec)</option>
                </select>
              }
            >
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.monthly_collection}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} />
                    <Tooltip formatter={(v) => formatINR(v)} />
                    <Legend />
                    <Bar dataKey="collected" name="Collected (₹)" fill="#0E6B47" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="due" name="Monthly Due Target (₹)" fill="#CBD5E1" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <Card className="lg:col-span-5" title="Class-wise Fee Collection">
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.class_wise_collection}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="class_name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} />
                    <Tooltip formatter={(v) => formatINR(v)} />
                    <Legend />
                    <Bar dataKey="collected" name="Collected" fill="#0F2942" />
                    <Bar dataKey="outstanding" name="Outstanding" fill="#D97706" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="lg:col-span-4" title="Monthly Collection vs Outstanding Trend">
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={analytics.monthly_collection}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} />
                    <Tooltip formatter={(v) => formatINR(v)} />
                    <Legend />
                    <Line type="monotone" dataKey="collected" name="Collected" stroke="#0E6B47" strokeWidth={2} />
                    <Line type="monotone" dataKey="outstanding_trend" name="Cumulative Due" stroke="#DC2626" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="lg:col-span-3" title="Payment Modes">
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={analytics.payment_mode_distribution} dataKey="value" nameKey="name" cx="50%" cy="46%" outerRadius={74}>
                      {analytics.payment_mode_distribution.map((_, i) => <Cell key={i} fill={MODE_COLORS[i % MODE_COLORS.length]} />)}
                    </Pie>
                    <Tooltip formatter={(v) => formatINR(v)} />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* TAB 2: COLLECT FEES & STUDENT ACCOUNTS */}
      {tab === 'collect' && (
        <Card title="Student-wise Fee Ledger" subtitle="Collect full or partial fees, apply concessions & immediately print school-branded receipts">
          <DataTable
            data={accounts}
            searchPlaceholder="Search student, admission no..."
            columns={[
              { header: 'Adm No', accessor: 'admission_number', sortable: true, render: (r) => <span className="font-mono text-xs">{r.admission_number}</span> },
              { header: 'Student', accessor: 'student_name', sortable: true, render: (r) => <div><p className="font-medium">{r.student_name}</p><p className="text-[11px] text-slate-500">{r.class_name}-{r.section_name}</p></div> },
              { header: 'Total Fee', accessor: 'total_fee', align: 'right', render: (r) => formatINR(r.total_fee) },
              { header: 'Concession', accessor: 'concession_amount', align: 'right', render: (r) => formatINR(r.concession_amount) },
              { header: 'Paid', accessor: 'paid_amount', align: 'right', render: (r) => <span className="text-emerald-700 font-medium">{formatINR(r.paid_amount)}</span> },
              { header: 'Balance', accessor: 'balance_amount', align: 'right', sortable: true, render: (r) => <span className="font-semibold text-red-600">{formatINR(r.balance_amount)}</span> },
              { header: 'Status', accessor: 'status', render: (r) => <StatusBadge status={r.status} /> },
              {
                header: 'Actions',
                render: (r) => (
                  <div className="flex items-center gap-1.5">
                    {r.balance_amount > 0 && hasPermission('fees.collect') && (
                      <button
                        onClick={() => {
                          setCollectAcc(r);
                          setCollectForm({ amount: String(r.balance_amount), payment_mode: 'upi', transaction_ref: '', payment_date: todayISO(), late_fee_component: 0, remarks: '' });
                        }}
                        className="rounded bg-brand-700 hover:bg-brand-800 px-2.5 py-1 text-xs font-medium text-white"
                      >
                        Collect Fee
                      </button>
                    )}
                    {r.balance_amount > 0 && hasPermission('fees.concession') && (
                      <button
                        onClick={() => {
                          setConcessionAcc(r);
                          setConcessionForm({ concession_type: 'Scholarship', amount: '', reason: '' });
                        }}
                        className="rounded border border-slate-200 dark:border-slate-700 p-1 text-slate-600 hover:text-brand-700"
                        title="Apply Concession"
                      >
                        <Percent className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ),
              },
            ]}
          />
        </Card>
      )}

      {/* TAB 3: PAYMENT HISTORY & RECEIPTS */}
      {tab === 'payments' && (
        <Card title="Immutable Payment History & Branded Fee Receipts" subtitle="Completed transactions are never silently deleted — use audited Refund if reversal is required">
          <DataTable
            data={payments}
            searchPlaceholder="Search receipt no, student, transaction ref..."
            columns={[
              { header: 'Receipt No', accessor: 'receipt_number', sortable: true, render: (r) => <span className="font-mono text-xs font-semibold">{r.receipt_number}</span> },
              { header: 'Date', accessor: 'payment_date_display', sortable: true },
              { header: 'Student', accessor: 'student_name', sortable: true, render: (r) => <div><p className="font-medium">{r.student_name}</p><p className="text-[11px] text-slate-500">{r.admission_number}</p></div> },
              { header: 'Amount', accessor: 'amount', align: 'right', sortable: true, render: (r) => <span className="font-semibold text-emerald-700">{formatINR(r.amount)}</span> },
              { header: 'Mode', accessor: 'payment_mode', render: (r) => <span className="uppercase text-xs font-medium">{r.payment_mode}</span> },
              { header: 'Txn Ref', accessor: 'transaction_ref' },
              { header: 'Status', accessor: 'status', render: (r) => <StatusBadge status={r.status} /> },
              {
                header: 'Receipt / Refund',
                render: (r) => (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={async () => setActiveReceipt(await api.get(`/fees/receipts/${r.id}`))}
                      className="inline-flex items-center gap-1 rounded border border-brand-200 bg-brand-50 px-2 py-1 text-xs font-medium text-brand-800 hover:bg-brand-100"
                    >
                      <Receipt className="h-3.5 w-3.5" /> Print Receipt
                    </button>
                    {r.status !== 'refunded' && hasPermission('fees.refund') && (
                      <button
                        onClick={() => {
                          setRefundPay(r);
                          setRefundForm({ amount: String(r.amount), refund_mode: 'bank_transfer', transaction_ref: '', reason: '' });
                        }}
                        className="text-slate-400 hover:text-red-600"
                        title="Issue Refund"
                      >
                        <RotateCcw className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ),
              },
            ]}
          />
        </Card>
      )}

      {/* TAB 4: DEFAULTERS */}
      {tab === 'defaulters' && (
        <Card
          title="Fee Defaulters & Overdue Accounts"
          action={
            defaulters.length > 0 && hasPermission('fees.write') && (
              <button onClick={() => sendReminder(defaulters.map((d) => d.id))} className={btnSecondary}>
                <Bell className="h-4 w-4" /> Send In-App Reminders ({defaulters.length})
              </button>
            )
          }
        >
          <DataTable
            data={defaulters}
            columns={[
              { header: 'Adm No', accessor: 'admission_number' },
              { header: 'Student', accessor: 'student_name', sortable: true },
              { header: 'Class', accessor: 'class_name', render: (r) => `${r.class_name}-${r.section_name}` },
              { header: 'Parent Contact', accessor: 'parent_phone' },
              { header: 'Total', accessor: 'total_fee', align: 'right', render: (r) => formatINR(r.total_fee) },
              { header: 'Paid', accessor: 'paid_amount', align: 'right', render: (r) => formatINR(r.paid_amount) },
              { header: 'Outstanding', accessor: 'balance_amount', align: 'right', sortable: true, render: (r) => <span className="font-bold text-red-600">{formatINR(r.balance_amount)}</span> },
              { header: 'Due Date', accessor: 'due_date_display' },
              { header: 'Overdue', accessor: 'days_overdue', align: 'right', render: (r) => (r.days_overdue > 0 ? <span className="text-red-600 font-semibold">{r.days_overdue}d</span> : '-') },
            ]}
          />
        </Card>
      )}

      {/* TAB 5: STRUCTURES */}
      {tab === 'structures' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {structures.map((fs) => (
            <Card key={fs.id} title={fs.name} subtitle={`${fs.class_name} · ${fs.frequency}`}>
              <p className="text-xl font-bold text-brand-800 dark:text-brand-300 tabular-nums mb-3">{formatINR(fs.total_amount)}</p>
              <div className="space-y-1.5 text-xs border-t border-slate-100 dark:border-slate-800 pt-2.5">
                {fs.items.map((it) => (
                  <div key={it.id} className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-300">{it.category_name}</span>
                    <span className="font-medium tabular-nums">{formatINR(it.amount)}</span>
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* TAB 6: REFUNDS */}
      {tab === 'refunds' && (
        <Card title="Refund & Reversal Register">
          <DataTable
            data={refunds}
            columns={[
              { header: 'Refund No', accessor: 'refund_number' },
              { header: 'Receipt No', accessor: 'receipt_number' },
              { header: 'Student', accessor: 'student_name' },
              { header: 'Date', accessor: 'refund_date', render: (r) => formatDateIN(r.refund_date) },
              { header: 'Amount', accessor: 'amount', align: 'right', render: (r) => formatINR(r.amount) },
              { header: 'Mode', accessor: 'refund_mode' },
              { header: 'Reason', accessor: 'reason' },
            ]}
          />
        </Card>
      )}

      {/* TAB 7: SCHOOL EXPENSE MANAGEMENT */}
      {tab === 'expenses' && canManageExpenses && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <StatCard label="Total Recorded Expenses" value={formatINR(expensesData.total_amount)} icon={TrendingDown} accent="gold" />
            <StatCard label="This Month Expenses" value={formatINR(expensesData.this_month_amount)} icon={IndianRupee} accent="amber" />
            <StatCard label="Net Cashflow (Collected - Expenses)" value={formatINR((s.total_collected || 0) - (expensesData.total_amount || 0))} icon={Wallet} accent="brand" />
          </div>
          <Card
            title="School Operational Expense Ledger"
            subtitle="All expenses are logged with immutable audit trail"
            action={
              <button onClick={() => setExpenseOpen(true)} className={btnPrimary}>
                <Plus className="h-4 w-4" /> Record Expense
              </button>
            }
          >
            <DataTable
              data={expensesData.items}
              columns={[
                { header: 'Date', accessor: 'expense_date_display' },
                { header: 'Category', accessor: 'category' },
                { header: 'Description / Title', accessor: 'title', sortable: true },
                { header: 'Vendor', accessor: 'vendor_name' },
                { header: 'Mode', accessor: 'payment_mode' },
                { header: 'Ref No', accessor: 'reference_no' },
                { header: 'Amount', align: 'right', render: (r) => <strong className="text-red-700 dark:text-red-400">{formatINR(r.amount)}</strong> },
                {
                  header: 'Action',
                  align: 'right',
                  render: (r) => (
                    <button onClick={() => handleCancelExpense(r.id)} className="text-red-600 hover:text-red-700 p-1" title="Cancel Expense">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  ),
                },
              ]}
            />
          </Card>
        </div>
      )}

      {/* COLLECT FEE MODAL */}
      <Modal open={!!collectAcc} onClose={() => setCollectAcc(null)} title="Collect Fee Payment" subtitle={collectAcc ? `${collectAcc.student_name} (${collectAcc.admission_number}) — Balance: ${formatINR(collectAcc.balance_amount)}` : ''}>
        <form onSubmit={handleCollectSubmit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium block mb-1">Amount to Collect (₹) *</label>
              <input type="number" step="0.01" min="1" max={collectAcc?.balance_amount} required value={collectForm.amount} onChange={(e) => setCollectForm({ ...collectForm, amount: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Payment Mode *</label>
              <select value={collectForm.payment_mode} onChange={(e) => setCollectForm({ ...collectForm, payment_mode: e.target.value })} className={inputCls}>
                <option value="upi">UPI</option>
                <option value="cash">Cash</option>
                <option value="bank_transfer">Bank Transfer (NEFT/IMPS)</option>
                <option value="online">Online Gateway</option>
                <option value="cheque">Cheque</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Payment Date *</label>
              <input type="date" required value={collectForm.payment_date} onChange={(e) => setCollectForm({ ...collectForm, payment_date: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Transaction / UTR Ref</label>
              <input value={collectForm.transaction_ref} onChange={(e) => setCollectForm({ ...collectForm, transaction_ref: e.target.value })} className={inputCls} placeholder="UPI / Bank Ref No" />
            </div>
          </div>
          <div>
            <label className="text-xs font-medium block mb-1">Remarks</label>
            <input value={collectForm.remarks} onChange={(e) => setCollectForm({ ...collectForm, remarks: e.target.value })} className={inputCls} placeholder="e.g. Term 2 tuition installment" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCollectAcc(null)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}><Receipt className="h-4 w-4" /> Record Payment & Print Receipt</button>
          </div>
        </form>
      </Modal>

      {/* CONCESSION MODAL */}
      <Modal open={!!concessionAcc} onClose={() => setConcessionAcc(null)} title="Apply Approved Concession / Scholarship">
        <form onSubmit={handleConcessionSubmit} className="space-y-3">
          <select value={concessionForm.concession_type} onChange={(e) => setConcessionForm({ ...concessionForm, concession_type: e.target.value })} className={inputCls}>
            <option>Scholarship</option><option>Merit Discount</option><option>Sibling Concession</option><option>Staff Ward</option><option>Financial Aid</option>
          </select>
          <input type="number" required min="1" placeholder="Concession Amount (₹)" value={concessionForm.amount} onChange={(e) => setConcessionForm({ ...concessionForm, amount: e.target.value })} className={inputCls} />
          <textarea required rows={2} placeholder="Approval reason / note" value={concessionForm.reason} onChange={(e) => setConcessionForm({ ...concessionForm, reason: e.target.value })} className={inputCls} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setConcessionAcc(null)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>Apply Concession</button>
          </div>
        </form>
      </Modal>

      {/* REFUND MODAL */}
      <Modal open={!!refundPay} onClose={() => setRefundPay(null)} title="Record Fee Refund / Reversal" subtitle={refundPay ? `Receipt: ${refundPay.receipt_number} (${formatINR(refundPay.amount)})` : ''}>
        <form onSubmit={handleRefundSubmit} className="space-y-3">
          <input type="number" required min="1" max={refundPay?.amount} placeholder="Refund Amount (₹)" value={refundForm.amount} onChange={(e) => setRefundForm({ ...refundForm, amount: e.target.value })} className={inputCls} />
          <select value={refundForm.refund_mode} onChange={(e) => setRefundForm({ ...refundForm, refund_mode: e.target.value })} className={inputCls}><option value="bank_transfer">Bank Transfer</option><option value="upi">UPI</option><option value="cheque">Cheque</option><option value="cash">Cash</option></select>
          <input placeholder="Refund Transaction Ref" value={refundForm.transaction_ref} onChange={(e) => setRefundForm({ ...refundForm, transaction_ref: e.target.value })} className={inputCls} />
          <textarea required rows={2} placeholder="Audit reason for refund *" value={refundForm.reason} onChange={(e) => setRefundForm({ ...refundForm, reason: e.target.value })} className={inputCls} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRefundPay(null)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnDanger}>Confirm Refund</button>
          </div>
        </form>
      </Modal>

      {/* NEW FEE STRUCTURE MODAL */}
      <Modal open={structOpen} onClose={() => setStructOpen(false)} title="Create & Assign Class Fee Structure">
        <form onSubmit={handleCreateStructure} className="space-y-3">
          <select required value={structForm.class_id} onChange={(e) => setStructForm({ ...structForm, class_id: e.target.value })} className={inputCls}>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input required placeholder="Structure Name (e.g. Class 10 Tuition Plan)" value={structForm.name} onChange={(e) => setStructForm({ ...structForm, name: e.target.value })} className={inputCls} />
          <select required value={structForm.fee_category_id} onChange={(e) => setStructForm({ ...structForm, fee_category_id: e.target.value })} className={inputCls}>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input type="number" required placeholder="Annual Fee Amount (₹)" value={structForm.amount} onChange={(e) => setStructForm({ ...structForm, amount: e.target.value })} className={inputCls} />
          <input type="date" value={structForm.due_date} onChange={(e) => setStructForm({ ...structForm, due_date: e.target.value })} className={inputCls} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setStructOpen(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>Create & Assign</button>
          </div>
        </form>
      </Modal>

      {/* RECORD EXPENSE MODAL */}
      <Modal open={expenseOpen} onClose={() => setExpenseOpen(false)} title="Record School Expense">
        <form onSubmit={handleRecordExpense} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium block mb-1">Expense Date *</label>
              <input type="date" required value={expenseForm.expense_date} onChange={(e) => setExpenseForm({ ...expenseForm, expense_date: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Category *</label>
              <select value={expenseForm.category} onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value })} className={inputCls}>
                <option>Utilities</option>
                <option>Maintenance</option>
                <option>Stationery</option>
                <option>Salaries</option>
                <option>Events</option>
                <option>Infrastructure</option>
                <option>Other</option>
              </select>
            </div>
          </div>
          <input required placeholder="Expense Title (e.g. Electricity Bill — April)" value={expenseForm.title} onChange={(e) => setExpenseForm({ ...expenseForm, title: e.target.value })} className={inputCls} />
          <div className="grid grid-cols-2 gap-3">
            <input placeholder="Vendor / Payee Name" value={expenseForm.vendor_name} onChange={(e) => setExpenseForm({ ...expenseForm, vendor_name: e.target.value })} className={inputCls} />
            <input type="number" step="0.01" min="1" required placeholder="Amount (₹) *" value={expenseForm.amount} onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })} className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <select value={expenseForm.payment_mode} onChange={(e) => setExpenseForm({ ...expenseForm, payment_mode: e.target.value })} className={inputCls}>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="upi">UPI</option>
              <option value="cash">Cash</option>
              <option value="cheque">Cheque</option>
            </select>
            <input placeholder="Voucher / Ref No" value={expenseForm.reference_no} onChange={(e) => setExpenseForm({ ...expenseForm, reference_no: e.target.value })} className={inputCls} />
          </div>
          <textarea rows={2} placeholder="Remarks (optional)" value={expenseForm.remarks} onChange={(e) => setExpenseForm({ ...expenseForm, remarks: e.target.value })} className={inputCls} />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setExpenseOpen(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>Save Expense</button>
          </div>
        </form>
      </Modal>

      <FeeReceiptModal receipt={activeReceipt} onClose={() => setActiveReceipt(null)} />
    </div>
  );
}
