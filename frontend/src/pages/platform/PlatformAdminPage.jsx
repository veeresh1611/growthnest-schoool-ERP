import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Users,
  GraduationCap,
  HardDrive,
  IndianRupee,
  Plus,
  ShieldCheck,
  Megaphone,
  Activity,
  KeyRound,
  Eye,
  Copy,
  Check,
  Shield,
  Save,
  ArrowRight,
  ArrowLeft,
  Trash2,
  Edit3,
  Tag,
} from 'lucide-react';
import { api } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { formatINR, formatDateIN, roleLabel } from '../../utils/format';
import {
  Card,
  DataTable,
  LoadingSpinner,
  Modal,
  PageHeader,
  StatCard,
  StatusBadge,
  Tabs,
  btnPrimary,
  btnSecondary,
  btnDanger,
  inputCls,
} from '../../components/ui/Primitives';

export default function PlatformAdminPage() {
  const toast = useToast();
  const [tab, setTab] = useState('schools');
  const [overview, setOverview] = useState(null);
  const [plans, setPlans] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [rbacData, setRbacData] = useState(null);
  const [selectedRbacRole, setSelectedRbacRole] = useState('school_admin');
  const [rolePermsDraft, setRolePermsDraft] = useState([]);
  const [loading, setLoading] = useState(true);

  // Onboarding Wizard state
  const [onboardOpen, setOnboardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState(1);
  const [wizardCreds, setWizardCreds] = useState(null);
  const [copied, setCopied] = useState(false);
  const [form, setForm] = useState({
    name: '',
    code: '',
    board_type: 'CBSE',
    affiliation_no: '',
    udise_code: '',
    address: '',
    city: '',
    state: '',
    pincode: '',
    phone: '',
    email: '',
    principal_name: '',
    academic_year_name: '2026-27',
    academic_year_start: '2026-04-01',
    academic_year_end: '2027-03-31',
    plan_id: '',
    billing_cycle: 'annual',
    custom_price_inr: '',
    subscription_status: 'active',
    admin_full_name: '',
    admin_email: '',
    admin_phone: '',
    admin_password: '',
  });

  // Pricing Plan Create/Edit & School Custom Pricing & Permanent Delete Modals
  const [planModal, setPlanModal] = useState(null); // null | { mode: 'create'|'edit', ... }
  const [schoolPricingModal, setSchoolPricingModal] = useState(null);
  const [deleteSchoolTarget, setDeleteSchoolTarget] = useState(null);

  // Activity & Reset Credentials modals
  const [activityModal, setActivityModal] = useState(null);
  const [resetCredModal, setResetCredModal] = useState(null);
  const [annOpen, setAnnOpen] = useState(false);
  const [annForm, setAnnForm] = useState({ title: '', body: '', severity: 'info' });

  const loadAll = async () => {
    setLoading(true);
    try {
      const [ov, pl, an, au, rbac] = await Promise.all([
        api.get('/platform/overview'),
        api.get('/platform/plans'),
        api.get('/platform/announcements'),
        api.get('/platform/audit-logs?limit=80'),
        api.get('/platform/roles-permissions'),
      ]);
      setOverview(ov);
      setPlans(pl);
      setAnnouncements(an);
      setAuditLogs(au);
      setRbacData(rbac);
      const found = rbac.roles.find((r) => r.role === selectedRbacRole) || rbac.roles[0];
      if (found) {
        setSelectedRbacRole(found.role);
        setRolePermsDraft(found.permissions);
      }
      if (pl.length && !form.plan_id) setForm((f) => ({ ...f, plan_id: pl[0].id }));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleOnboard = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        ...form,
        email: form.email.trim() || null,
        admin_email: form.admin_email.trim() || null,
        admin_password: form.admin_password.trim() || null,
        custom_price_inr: form.custom_price_inr !== '' ? Number(form.custom_price_inr) : null,
      };
      const res = await api.post('/platform/schools', payload);
      toast.success(`School "${res.name}" onboarded! Admin ID: ${res.admin_credentials.login_id}`);
      setWizardCreds({ school_name: res.name, ...res.admin_credentials });
      setWizardStep(4);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const resetWizard = () => {
    setOnboardOpen(false);
    setWizardStep(1);
    setWizardCreds(null);
    setForm({
      name: '', code: '', board_type: 'CBSE', affiliation_no: '', udise_code: '', address: '',
      city: '', state: '', pincode: '', phone: '', email: '', principal_name: '',
      academic_year_name: '2026-27', academic_year_start: '2026-04-01', academic_year_end: '2027-03-31',
      plan_id: plans[0]?.id || '', billing_cycle: 'annual', custom_price_inr: '', subscription_status: 'active',
      admin_full_name: '', admin_email: '', admin_phone: '', admin_password: '',
    });
  };

  const handleSavePlan = async (e) => {
    e.preventDefault();
    try {
      const body = {
        name: planModal.name,
        code: planModal.code,
        price_monthly_inr: Number(planModal.price_monthly_inr || 0),
        price_annual_inr: Number(planModal.price_annual_inr || 0),
        max_students: Number(planModal.max_students || 500),
        max_staff: Number(planModal.max_staff || 100),
        max_storage_gb: Number(planModal.max_storage_gb || 10),
      };
      if (planModal.mode === 'create') {
        await api.post('/platform/plans', body);
        toast.success('New service pricing plan created');
      } else {
        await api.put(`/platform/plans/${planModal.id}`, body);
        toast.success('Service pricing plan updated');
      }
      setPlanModal(null);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSaveSchoolPricing = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/platform/schools/${schoolPricingModal.school_id}/subscription`, {
        plan_id: schoolPricingModal.plan_id,
        billing_cycle: schoolPricingModal.billing_cycle,
        amount_inr: Number(schoolPricingModal.amount_inr || 0),
        start_date: schoolPricingModal.start_date,
        end_date: schoolPricingModal.end_date,
        status: schoolPricingModal.status,
      });
      toast.success(`Pricing updated for ${schoolPricingModal.school_name}`);
      setSchoolPricingModal(null);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handlePermanentDeleteSchool = async () => {
    if (!deleteSchoolTarget) return;
    try {
      const res = await api.del(`/platform/schools/${deleteSchoolTarget.id}`);
      toast.success(`School "${deleteSchoolTarget.name}" and ${res.deleted_users} user account(s) permanently deleted.`);
      setDeleteSchoolTarget(null);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleStatusChange = async (school, nextStatus) => {
    try {
      await api.patch(`/platform/schools/${school.id}/status`, { status: nextStatus, reason: 'Platform Super Admin action' });
      toast.success(`${school.name} status changed to ${nextStatus.toUpperCase()}`);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleResetAdmin = async (school) => {
    try {
      const res = await api.post(`/platform/schools/${school.id}/reset-admin-credentials`);
      toast.success(`Admin credentials reset for ${school.name}`);
      setResetCredModal(res);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const openActivity = async (school) => {
    try {
      const res = await api.get(`/platform/schools/${school.id}/activity`);
      setActivityModal(res);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreateAnnouncement = async (e) => {
    e.preventDefault();
    try {
      await api.post('/platform/announcements', annForm);
      toast.success('System-wide announcement published');
      setAnnOpen(false);
      setAnnForm({ title: '', body: '', severity: 'info' });
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSavePlatformRole = async () => {
    try {
      await api.put(`/platform/roles-permissions/${selectedRbacRole}`, { permissions: rolePermsDraft });
      toast.success(`Platform default permissions updated for ${roleLabel(selectedRbacRole)}`);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const copyCredText = (obj) => {
    const txt = `School ERP by GrowthNest — School Admin Login\nSchool: ${obj.school_name} (Code: ${obj.school_code})\nLogin ID: ${obj.login_id}\nTemporary Password: ${obj.temporary_password}\n(You will be required to change this password on first login.)`;
    navigator.clipboard.writeText(txt);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const groupedCatalog = useMemo(() => {
    const g = {};
    (rbacData?.catalog || []).forEach((item) => {
      if (['Library', 'Transport', 'Inventory'].includes(item.module)) return;
      g[item.module] = g[item.module] || [];
      g[item.module].push(item);
    });
    return g;
  }, [rbacData]);

  if (loading || !overview) return <LoadingSpinner label="Loading Platform Super Admin console..." />;

  const k = overview.kpis;

  return (
    <div>
      <PageHeader
        title="Platform Super Admin Console"
        subtitle="School ERP by GrowthNest — Multi-Tenant Onboarding, Subscription Control & Platform RBAC"
        actions={
          <>
            <button onClick={() => setAnnOpen(true)} className={btnSecondary}>
              <Megaphone className="h-4 w-4" /> System Announcement
            </button>
            <button onClick={() => { setWizardStep(1); setWizardCreds(null); setOnboardOpen(true); }} className={btnPrimary}>
              <Plus className="h-4 w-4" /> Onboard New School
            </button>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3.5 mb-6">
        <StatCard label="Registered Schools" value={k.total_schools} subtext={`${k.active_schools} active · ${k.inactive_schools} inactive`} icon={Building2} accent="brand" />
        <StatCard label="Total Platform Users" value={k.total_users || 0} subtext="Across all roles" icon={Users} accent="navy" />
        <StatCard label="Platform Students" value={k.total_students} subtext="Enrolled across tenants" icon={Users} accent="blue" />
        <StatCard label="Platform Teachers" value={k.total_teachers} subtext="Teaching faculty" icon={GraduationCap} accent="navy" />
        <StatCard label="Annual SaaS Revenue" value={formatINR(k.annual_subscription_value_inr)} subtext="Active plans" icon={IndianRupee} accent="emerald" />
        <StatCard label="Storage Used" value={`${k.total_storage_mb} MB`} subtext={overview.health.storage_backend} icon={HardDrive} accent="amber" />
      </div>

      {/* Platform Health Strip */}
      <div className="mb-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-medium">
          <Activity className="h-4 w-4" /> Platform Health: Operational
        </div>
        <div className="flex flex-wrap gap-4 text-slate-500">
          <span>DB Engine: <strong className="text-slate-800 dark:text-slate-200">{overview.health.database_engine}</strong></span>
          <span>Environment: <strong className="text-slate-800 dark:text-slate-200 uppercase">{overview.health.environment}</strong></span>
          <span>Tenant Isolation: <strong className="text-emerald-700 dark:text-emerald-400">Active (ORM + PG RLS)</strong></span>
        </div>
      </div>

      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'schools', label: `Schools (${overview.schools.length})` },
          { id: 'plans', label: `Subscription Plans (${plans.length})` },
          { id: 'rbac', label: 'Platform Roles & Permissions' },
          { id: 'announcements', label: `System Announcements (${announcements.length})` },
          { id: 'audit', label: 'Platform Audit Logs' },
        ]}
      />

      {tab === 'schools' && (
        <Card title="Registered Schools, User Counts & Admin Control">
          <DataTable
            data={overview.schools}
            searchPlaceholder="Search schools by name, code, city..."
            columns={[
              { header: 'Code', accessor: 'code', sortable: true, render: (r) => <span className="font-mono text-xs font-bold">{r.code}</span> },
              {
                header: 'School & Admin ID',
                accessor: 'name',
                sortable: true,
                render: (r) => (
                  <div>
                    <p className="font-medium text-slate-900 dark:text-white">{r.name}</p>
                    <p className="text-xs text-slate-500">
                      {r.board_type} · {r.city || '-'} · Admin ID: <span className="font-mono text-brand-700 dark:text-brand-300">{r.admin_login_id || r.admin_email || '-'}</span>
                    </p>
                  </div>
                ),
              },
              { header: 'Users', accessor: 'users_count', align: 'right', sortable: true },
              { header: 'Students', accessor: 'students_count', align: 'right', sortable: true },
              {
                header: 'Subscription & Price',
                render: (r) => (
                  <div className="text-xs">
                    <p className="font-medium">{r.plan_name} · <span className="tabular-nums text-emerald-700 dark:text-emerald-400">{formatINR(r.subscription_amount_inr || 0)}</span></p>
                    <StatusBadge status={r.subscription_status || 'none'} />
                  </div>
                ),
              },
              {
                header: 'School Status',
                render: (r) => (
                  <select
                    value={r.status}
                    onChange={(e) => handleStatusChange(r, e.target.value)}
                    className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs font-medium"
                  >
                    <option value="active">Active</option>
                    <option value="trial">Trial</option>
                    <option value="suspended">Suspended</option>
                    <option value="deactivated">Deactivated</option>
                  </select>
                ),
              },
              {
                header: 'Actions',
                render: (r) => (
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => {
                        const todayStr = new Date().toISOString().slice(0, 10);
                        const nextYr = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
                        setSchoolPricingModal({
                          school_id: r.id,
                          school_name: r.name,
                          plan_id: r.plan_id || plans[0]?.id || '',
                          billing_cycle: r.billing_cycle || 'annual',
                          amount_inr: String(r.subscription_amount_inr || plans[0]?.price_annual_inr || 49999),
                          start_date: todayStr,
                          end_date: r.subscription_end || nextYr,
                          status: r.subscription_status === 'none' ? 'active' : r.subscription_status,
                        });
                      }}
                      className="rounded border border-slate-200 dark:border-slate-700 p-1 text-slate-600 hover:text-emerald-700"
                      title="Set Custom Pricing / Plan"
                    >
                      <Tag className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => openActivity(r)} className="rounded border border-slate-200 dark:border-slate-700 p-1 text-slate-600 hover:text-brand-700" title="View School Usage & Activity">
                      <Eye className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => handleResetAdmin(r)} className="rounded border border-slate-200 dark:border-slate-700 p-1 text-slate-600 hover:text-amber-600" title="Reset School Admin Credentials">
                      <KeyRound className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => setDeleteSchoolTarget(r)} className="rounded border border-red-200 dark:border-red-900 p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40" title="Permanently Delete School & Accounts">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ),
              },
            ]}
          />
        </Card>
      )}

      {tab === 'plans' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <p className="text-xs text-slate-500">Set your SaaS pricing tiers (₹ monthly / annual) or create custom plans for Indian schools.</p>
            <button
              onClick={() => setPlanModal({ mode: 'create', name: '', code: '', price_monthly_inr: 4999, price_annual_inr: 49999, max_students: 500, max_staff: 80, max_storage_gb: 10 })}
              className={btnPrimary}
            >
              <Plus className="h-4 w-4" /> Create Pricing Plan
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {plans.map((p) => (
              <Card
                key={p.id}
                title={p.name}
                subtitle={`Code: ${p.code}`}
                action={
                  <button
                    onClick={() => setPlanModal({ mode: 'edit', ...p })}
                    className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline dark:text-brand-400"
                  >
                    <Edit3 className="h-3.5 w-3.5" /> Edit Price
                  </button>
                }
              >
                <p className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                  {formatINR(p.price_annual_inr)} <span className="text-xs font-normal text-slate-500">/ year</span>
                </p>
                <p className="text-xs text-slate-500 mt-1">Monthly: {formatINR(p.price_monthly_inr)}</p>
                <ul className="mt-4 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                  <li>• Up to {p.max_students.toLocaleString('en-IN')} Students</li>
                  <li>• Up to {p.max_staff} Staff Accounts</li>
                  <li>• {p.max_storage_gb} GB Private S3 Document Storage</li>
                  <li>• White-label Logo &amp; Printable Fee Receipts</li>
                </ul>
              </Card>
            ))}
          </div>
        </div>
      )}

      {tab === 'rbac' && rbacData && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Card className="lg:col-span-3" title="Platform-Level Roles">
            <div className="space-y-1">
              {rbacData.roles.map((r) => (
                <button
                  key={r.role}
                  onClick={() => {
                    setSelectedRbacRole(r.role);
                    setRolePermsDraft(r.permissions);
                  }}
                  className={`w-full text-left rounded-md px-3 py-2 text-xs font-medium flex justify-between ${
                    selectedRbacRole === r.role ? 'bg-brand-700 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{roleLabel(r.role)}</span>
                  <span className="opacity-70">{r.permissions.length}</span>
                </button>
              ))}
            </div>
          </Card>
          <Card
            className="lg:col-span-9"
            title={`Platform Default Permissions — ${roleLabel(selectedRbacRole)}`}
            subtitle="Applies across all schools unless customized per-school"
            action={<button onClick={handleSavePlatformRole} className={btnPrimary}><Save className="h-4 w-4" /> Save Defaults</button>}
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {Object.entries(groupedCatalog).map(([mod, perms]) => (
                <div key={mod} className="rounded border border-slate-200 dark:border-slate-800 p-3">
                  <p className="text-xs font-semibold text-navy-900 dark:text-gold-300 mb-2 flex items-center gap-1"><Shield className="h-3.5 w-3.5" /> {mod}</p>
                  <div className="space-y-1">
                    {perms.map((p) => (
                      <label key={p.key} className="flex items-center gap-2 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={rolePermsDraft.includes(p.key)}
                          onChange={(e) => {
                            if (e.target.checked) setRolePermsDraft((prev) => [...new Set([...prev, p.key])]);
                            else setRolePermsDraft((prev) => prev.filter((x) => x !== p.key));
                          }}
                        />
                        <span>{p.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {tab === 'announcements' && (
        <Card title="System-Wide Announcements">
          <div className="space-y-3">
            {announcements.map((a) => (
              <div key={a.id} className="rounded-md border border-slate-200 dark:border-slate-800 p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-sm text-slate-900 dark:text-white">{a.title}</p>
                  <StatusBadge status={a.severity} />
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{a.body}</p>
                <p className="text-[11px] text-slate-400 mt-2">{formatDateIN(a.created_at)}</p>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === 'audit' && (
        <Card title="Platform Audit Logs">
          <DataTable
            data={auditLogs}
            searchPlaceholder="Filter actions..."
            columns={[
              { header: 'Timestamp', accessor: 'created_at', render: (r) => <span className="text-xs tabular-nums">{formatDateIN(r.created_at)}</span> },
              { header: 'Action', accessor: 'action', render: (r) => <span className="font-mono text-xs">{r.action}</span> },
              { header: 'Entity', accessor: 'entity_type' },
              { header: 'Details', accessor: 'details', render: (r) => <span className="text-xs text-slate-500 max-w-md truncate block">{r.details || '-'}</span> },
              { header: 'IP', accessor: 'ip_address' },
            ]}
          />
        </Card>
      )}

      {/* 3-STEP SCHOOL ONBOARDING WIZARD MODAL */}
      <Modal
        open={onboardOpen}
        onClose={resetWizard}
        title="School Onboarding Wizard"
        subtitle={wizardStep < 4 ? `Step ${wizardStep} of 3 — Create an isolated school workspace & auto-generate School Admin credentials` : 'Onboarding Complete — Save Admin Login Credentials'}
        maxWidth="max-w-2xl"
      >
        {wizardStep < 4 && (
          <div className="flex items-center gap-2 mb-5 text-xs">
            {[
              [1, '1. School Details'],
              [2, '2. Year & Subscription'],
              [3, '3. Initial Admin Login'],
            ].map(([num, lbl]) => (
              <div
                key={num}
                className={`flex-1 rounded px-2.5 py-1.5 text-center font-medium border ${
                  wizardStep === num
                    ? 'bg-brand-700 text-white border-brand-700'
                    : wizardStep > num
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700'
                }`}
              >
                {lbl}
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleOnboard} className="space-y-4">
          {wizardStep === 1 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div><label className="text-xs font-medium block mb-1">School Name *</label><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} placeholder="Green Valley Public School" /></div>
              <div><label className="text-xs font-medium block mb-1">Unique School Code *</label><input required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} className={inputCls} placeholder="GVS (Admin ID becomes admin@gvs)" /></div>
              <div>
                <label className="text-xs font-medium block mb-1">Affiliation Board *</label>
                <select value={form.board_type} onChange={(e) => setForm({ ...form, board_type: e.target.value })} className={inputCls}>
                  <option>CBSE</option><option>ICSE</option><option>State Board</option><option>Other</option>
                </select>
              </div>
              <div><label className="text-xs font-medium block mb-1">Affiliation Number</label><input value={form.affiliation_no} onChange={(e) => setForm({ ...form, affiliation_no: e.target.value })} className={inputCls} placeholder="CBSE/..." /></div>
              <div className="sm:col-span-2"><label className="text-xs font-medium block mb-1">Address</label><input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={inputCls} /></div>
              <div><label className="text-xs font-medium block mb-1">City</label><input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className={inputCls} /></div>
              <div><label className="text-xs font-medium block mb-1">State</label><input value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} className={inputCls} /></div>
              <div><label className="text-xs font-medium block mb-1">School Contact Phone</label><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputCls} placeholder="+91-..." /></div>
              <div><label className="text-xs font-medium block mb-1">School Official Email</label><input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls} /></div>
            </div>
          )}

          {wizardStep === 2 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div><label className="text-xs font-medium block mb-1">Initial Academic Year *</label><input required value={form.academic_year_name} onChange={(e) => setForm({ ...form, academic_year_name: e.target.value })} className={inputCls} placeholder="2026-27" /></div>
              <div>
                <label className="text-xs font-medium block mb-1">Subscription Plan</label>
                <select value={form.plan_id} onChange={(e) => setForm({ ...form, plan_id: e.target.value })} className={inputCls}>
                  {plans.map((p) => <option key={p.id} value={p.id}>{p.name} ({formatINR(p.price_annual_inr)}/yr)</option>)}
                </select>
              </div>
              <div><label className="text-xs font-medium block mb-1">Academic Year Start</label><input type="date" value={form.academic_year_start} onChange={(e) => setForm({ ...form, academic_year_start: e.target.value })} className={inputCls} /></div>
              <div><label className="text-xs font-medium block mb-1">Academic Year End</label><input type="date" value={form.academic_year_end} onChange={(e) => setForm({ ...form, academic_year_end: e.target.value })} className={inputCls} /></div>
              <div>
                <label className="text-xs font-medium block mb-1">Billing Cycle</label>
                <select value={form.billing_cycle} onChange={(e) => setForm({ ...form, billing_cycle: e.target.value })} className={inputCls}>
                  <option value="annual">Annual</option><option value="monthly">Monthly</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium block mb-1">Subscription Status</label>
                <select value={form.subscription_status} onChange={(e) => setForm({ ...form, subscription_status: e.target.value })} className={inputCls}>
                  <option value="active">Active</option><option value="trial">Trial</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="text-xs font-medium block mb-1">Custom Negotiated Price (₹) <span className="text-slate-400">(optional — leave blank to use selected plan price)</span></label>
                <input type="number" min="0" value={form.custom_price_inr} onChange={(e) => setForm({ ...form, custom_price_inr: e.target.value })} className={inputCls} placeholder="e.g. 75000" />
              </div>
            </div>
          )}

          {wizardStep === 3 && (
            <div className="space-y-3">
              <div className="rounded-md border border-brand-200 bg-brand-50/70 dark:border-brand-800 dark:bg-brand-950/40 p-3 text-xs">
                Automatic ERP Admin Login ID will be generated as:{' '}
                <strong className="font-mono text-brand-800 dark:text-brand-300">
                  admin@{(form.code || 'school').toLowerCase().replace(/[^a-z0-9]/g, '')}
                </strong>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div><label className="text-xs font-medium block mb-1">Administrator Full Name *</label><input required value={form.admin_full_name} onChange={(e) => setForm({ ...form, admin_full_name: e.target.value })} className={inputCls} placeholder="e.g. Rajeshwar Rao" /></div>
                <div><label className="text-xs font-medium block mb-1">Admin Mobile <span className="text-slate-400">(optional)</span></label><input value={form.admin_phone} onChange={(e) => setForm({ ...form, admin_phone: e.target.value })} className={inputCls} /></div>
                <div><label className="text-xs font-medium block mb-1">Admin Email <span className="text-slate-400">(optional — not required)</span></label><input type="email" value={form.admin_email} onChange={(e) => setForm({ ...form, admin_email: e.target.value })} className={inputCls} /></div>
                <div><label className="text-xs font-medium block mb-1">Initial Password <span className="text-slate-400">(blank = auto-generate)</span></label><input type="password" minLength={8} value={form.admin_password} onChange={(e) => setForm({ ...form, admin_password: e.target.value })} className={inputCls} placeholder="Auto-generated strong temp pwd" /></div>
              </div>
            </div>
          )}

          {wizardStep === 4 && wizardCreds && (
            <div className="space-y-4">
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/30 p-4 space-y-2 text-sm">
                <p className="font-semibold text-emerald-800 dark:text-emerald-300">School Workspace Created &amp; Isolated!</p>
                <div className="flex justify-between"><span className="text-slate-500">School</span><strong>{wizardCreds.school_name} ({wizardCreds.school_code})</strong></div>
                <div className="flex justify-between"><span className="text-slate-500">Admin Name</span><strong>{wizardCreds.full_name}</strong></div>
                <div className="flex justify-between"><span className="text-slate-500">Auto-Generated Login ID</span><strong className="font-mono text-brand-800 text-base">{wizardCreds.login_id}</strong></div>
                <div className="flex justify-between border-t pt-2"><span className="text-slate-500">Temporary Password</span><strong className="font-mono text-amber-700 text-base">{wizardCreds.temporary_password}</strong></div>
              </div>
              <p className="text-xs text-slate-500">The School Administrator will be required to change this temporary password on first login, after which they can create accounts for Principal, Accountants, Teachers, Parents &amp; Students.</p>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => copyCredText(wizardCreds)} className={btnSecondary}>
                  {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                  {copied ? 'Copied!' : 'Copy Admin Credentials'}
                </button>
                <button type="button" onClick={resetWizard} className={btnPrimary}>Finish</button>
              </div>
            </div>
          )}

          {wizardStep < 4 && (
            <div className="flex justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
              {wizardStep > 1 ? (
                <button type="button" onClick={() => setWizardStep((s) => s - 1)} className={btnSecondary}><ArrowLeft className="h-4 w-4" /> Back</button>
              ) : (
                <button type="button" onClick={resetWizard} className={btnSecondary}>Cancel</button>
              )}
              {wizardStep < 3 ? (
                <button type="button" onClick={() => { if (wizardStep === 1 && (!form.name || !form.code)) return toast.error('Enter School Name and School Code'); setWizardStep((s) => s + 1); }} className={btnPrimary}>
                  Next Step <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <button type="submit" className={btnPrimary}><ShieldCheck className="h-4 w-4" /> Create School &amp; Generate Admin</button>
              )}
            </div>
          )}
        </form>
      </Modal>

      {/* RESET ADMIN CREDENTIALS MODAL */}
      <Modal open={!!resetCredModal} onClose={() => setResetCredModal(null)} title="School Admin Credentials Reset">
        {resetCredModal && (
          <div className="space-y-4">
            <div className="rounded-lg border border-amber-200 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/30 p-4 space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-slate-500">School</span><strong>{resetCredModal.school_name} ({resetCredModal.school_code})</strong></div>
              <div className="flex justify-between"><span className="text-slate-500">Admin Login ID</span><strong className="font-mono text-brand-800">{resetCredModal.login_id}</strong></div>
              <div className="flex justify-between border-t pt-2"><span className="text-slate-500">New Temporary Password</span><strong className="font-mono text-amber-800 text-base">{resetCredModal.temporary_password}</strong></div>
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => copyCredText(resetCredModal)} className={btnSecondary}><Copy className="h-4 w-4" /> Copy</button>
              <button onClick={() => setResetCredModal(null)} className={btnPrimary}>Done</button>
            </div>
          </div>
        )}
      </Modal>

      {/* SCHOOL USAGE & ACTIVITY MODAL */}
      <Modal open={!!activityModal} onClose={() => setActivityModal(null)} title={activityModal ? `${activityModal.school.name} — Usage & Activity` : ''} maxWidth="max-w-2xl">
        {activityModal && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded border p-3"><span className="text-slate-500 block">Total Users</span><strong className="text-lg">{activityModal.usage.total_users}</strong></div>
              <div className="rounded border p-3"><span className="text-slate-500 block">Students</span><strong className="text-lg">{activityModal.usage.students_count}</strong></div>
              <div className="rounded border p-3"><span className="text-slate-500 block">Fees Collected</span><strong className="text-base text-emerald-700">{formatINR(activityModal.usage.total_fees_collected_inr)}</strong></div>
              <div className="rounded border p-3"><span className="text-slate-500 block">Storage</span><strong className="text-lg">{activityModal.school.storage_used_mb} MB</strong></div>
            </div>
            <div>
              <p className="text-xs font-semibold mb-2">Users by Role</p>
              <div className="flex flex-wrap gap-2">
                {Object.entries(activityModal.usage.users_by_role || {}).map(([r, cnt]) => (
                  <span key={r} className="rounded bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs">{roleLabel(r)}: <strong>{cnt}</strong></span>
                ))}
              </div>
            </div>
            <div>
              <p className="text-xs font-semibold mb-2">Recent School Activity</p>
              <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {activityModal.recent_activity.map((l) => (
                  <div key={l.id} className="py-2 flex justify-between gap-2">
                    <span className="font-mono text-brand-700">{l.action}</span>
                    <span className="text-slate-500 truncate flex-1">{l.details}</span>
                    <span className="text-slate-400 shrink-0">{formatDateIN(l.created_at)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={annOpen} onClose={() => setAnnOpen(false)} title="Broadcast System Announcement">
        <form onSubmit={handleCreateAnnouncement} className="space-y-3">
          <input required placeholder="Announcement Title" value={annForm.title} onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })} className={inputCls} />
          <textarea required rows={3} placeholder="Message for all onboarded schools..." value={annForm.body} onChange={(e) => setAnnForm({ ...annForm, body: e.target.value })} className={inputCls} />
          <select value={annForm.severity} onChange={(e) => setAnnForm({ ...annForm, severity: e.target.value })} className={inputCls}>
            <option value="info">Info</option><option value="warning">Warning</option><option value="critical">Critical</option>
          </select>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAnnOpen(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>Publish</button>
          </div>
        </form>
      </Modal>

      {/* CREATE / EDIT SERVICE PRICING PLAN MODAL */}
      <Modal open={!!planModal} onClose={() => setPlanModal(null)} title={planModal?.mode === 'edit' ? `Edit Pricing — ${planModal.name}` : 'Create Service Pricing Plan'}>
        {planModal && (
          <form onSubmit={handleSavePlan} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div><label className="text-xs font-medium block mb-1">Plan Name *</label><input required value={planModal.name} onChange={(e) => setPlanModal({ ...planModal, name: e.target.value })} className={inputCls} /></div>
              <div><label className="text-xs font-medium block mb-1">Plan Code *</label><input required disabled={planModal.mode === 'edit'} value={planModal.code} onChange={(e) => setPlanModal({ ...planModal, code: e.target.value.toUpperCase() })} className={inputCls} placeholder="STANDARD" /></div>
              <div><label className="text-xs font-medium block mb-1">Monthly Price (₹) *</label><input type="number" min="0" required value={planModal.price_monthly_inr} onChange={(e) => setPlanModal({ ...planModal, price_monthly_inr: e.target.value })} className={inputCls} /></div>
              <div><label className="text-xs font-medium block mb-1">Annual Price (₹) *</label><input type="number" min="0" required value={planModal.price_annual_inr} onChange={(e) => setPlanModal({ ...planModal, price_annual_inr: e.target.value })} className={inputCls} /></div>
              <div><label className="text-xs font-medium block mb-1">Max Students</label><input type="number" min="1" value={planModal.max_students} onChange={(e) => setPlanModal({ ...planModal, max_students: e.target.value })} className={inputCls} /></div>
              <div><label className="text-xs font-medium block mb-1">Max Staff</label><input type="number" min="1" value={planModal.max_staff} onChange={(e) => setPlanModal({ ...planModal, max_staff: e.target.value })} className={inputCls} /></div>
            </div>
            <div><label className="text-xs font-medium block mb-1">Storage Quota (GB)</label><input type="number" min="1" value={planModal.max_storage_gb} onChange={(e) => setPlanModal({ ...planModal, max_storage_gb: e.target.value })} className={inputCls} /></div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setPlanModal(null)} className={btnSecondary}>Cancel</button>
              <button type="submit" className={btnPrimary}>Save Pricing</button>
            </div>
          </form>
        )}
      </Modal>

      {/* SET CUSTOM SCHOOL PRICING / PLAN MODAL */}
      <Modal open={!!schoolPricingModal} onClose={() => setSchoolPricingModal(null)} title={`Set Service Pricing — ${schoolPricingModal?.school_name || ''}`}>
        {schoolPricingModal && (
          <form onSubmit={handleSaveSchoolPricing} className="space-y-3">
            <div>
              <label className="text-xs font-medium block mb-1">Subscription Plan</label>
              <select
                value={schoolPricingModal.plan_id}
                onChange={(e) => {
                  const p = plans.find((x) => x.id === e.target.value);
                  setSchoolPricingModal((s) => ({
                    ...s,
                    plan_id: e.target.value,
                    amount_inr: p ? String(s.billing_cycle === 'monthly' ? p.price_monthly_inr : p.price_annual_inr) : s.amount_inr,
                  }));
                }}
                className={inputCls}
              >
                {plans.map((p) => <option key={p.id} value={p.id}>{p.name} ({formatINR(p.price_annual_inr)}/yr)</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium block mb-1">Billing Cycle</label>
                <select value={schoolPricingModal.billing_cycle} onChange={(e) => setSchoolPricingModal({ ...schoolPricingModal, billing_cycle: e.target.value })} className={inputCls}>
                  <option value="annual">Annual</option><option value="monthly">Monthly</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium block mb-1">Price Charged to School (₹) *</label>
                <input type="number" min="0" required value={schoolPricingModal.amount_inr} onChange={(e) => setSchoolPricingModal({ ...schoolPricingModal, amount_inr: e.target.value })} className={inputCls} />
              </div>
              <div><label className="text-xs font-medium block mb-1">Start Date</label><input type="date" required value={schoolPricingModal.start_date} onChange={(e) => setSchoolPricingModal({ ...schoolPricingModal, start_date: e.target.value })} className={inputCls} /></div>
              <div><label className="text-xs font-medium block mb-1">Renewal / End Date</label><input type="date" required value={schoolPricingModal.end_date} onChange={(e) => setSchoolPricingModal({ ...schoolPricingModal, end_date: e.target.value })} className={inputCls} /></div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setSchoolPricingModal(null)} className={btnSecondary}>Cancel</button>
              <button type="submit" className={btnPrimary}>Save School Pricing</button>
            </div>
          </form>
        )}
      </Modal>

      {/* PERMANENT DELETE SCHOOL CONFIRMATION */}
      <Modal open={!!deleteSchoolTarget} onClose={() => setDeleteSchoolTarget(null)} title="Permanently Delete School?">
        {deleteSchoolTarget && (
          <div className="space-y-4">
            <p className="text-sm text-slate-700 dark:text-slate-300">
              Are you sure you want to <strong>permanently delete</strong>{' '}
              <span className="font-semibold text-red-600">{deleteSchoolTarget.name} ({deleteSchoolTarget.code})</span>?
            </p>
            <p className="text-xs text-slate-500">
              This removes all students, fees, attendance, timetables, and school-exclusive user accounts from the database and cannot be undone. (To temporarily pause access without losing data, use the Status dropdown to Suspend instead.)
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteSchoolTarget(null)} className={btnSecondary}>Cancel</button>
              <button type="button" onClick={handlePermanentDeleteSchool} className={btnDanger}><Trash2 className="h-4 w-4" /> Permanently Delete</button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
