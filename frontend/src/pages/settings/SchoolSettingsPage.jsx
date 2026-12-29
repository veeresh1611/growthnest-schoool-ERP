import React, { useEffect, useState } from 'react';
import { Upload, Save, ShieldCheck, Plus, Building2 } from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatDateIN, roleLabel } from '../../utils/format';
import { Card, DataTable, LoadingSpinner, Modal, PageHeader, StatusBadge, Tabs, btnDanger, btnPrimary, btnSecondary, inputCls } from '../../components/ui/Primitives';

export default function SchoolSettingsPage() {
  const { user, refreshMe, hasPermission } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState('branding');
  const [profile, setProfile] = useState(null);
  const [cfg, setCfg] = useState(null);
  const [users, setUsers] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [loading, setLoading] = useState(true);

  const [logoTick, setLogoTick] = useState(Date.now());
  const [userOpen, setUserOpen] = useState(false);
  const [userForm, setUserForm] = useState({ full_name: '', email: '', phone: '', password: '', role: 'accountant' });
  const [mfaSetup, setMfaSetup] = useState(null);
  const [mfaCode, setMfaCode] = useState('');

  const loadAll = async () => {
    setLoading(true);
    try {
      const res = await api.get('/settings/school-profile');
      setProfile(res.profile);
      setCfg(res.settings);
      if (hasPermission('users.manage')) setUsers(await api.get('/auth/school-users'));
      if (hasPermission('audit.read')) setAuditLogs(await api.get('/settings/audit-logs?limit=80'));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const saveProfile = async (e) => {
    e.preventDefault();
    try {
      await api.put('/settings/school-profile', profile);
      toast.success('School profile & letterhead details updated!');
      await refreshMe();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const saveConfig = async (e) => {
    e.preventDefault();
    try {
      await api.put('/settings/configuration', cfg);
      toast.success('Receipt, report card & policy settings saved');
      await refreshMe();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleUploadBrandImage = async (endpoint, file, label) => {
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      await api.upload(endpoint, fd);
      toast.success(`${label} uploaded! It will immediately appear on Fee Receipts, Report Cards & ID Cards.`);
      setLogoTick(Date.now());
      await refreshMe();
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    try {
      await api.post('/auth/school-users', userForm);
      toast.success('School user account created');
      setUserOpen(false);
      setUserForm({ full_name: '', email: '', phone: '', password: '', role: 'accountant' });
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const startMfa = async () => {
    try {
      const res = await api.post('/auth/mfa/setup');
      setMfaSetup(res);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const confirmMfa = async (e) => {
    e.preventDefault();
    try {
      await api.post('/auth/mfa/enable', { code: mfaCode });
      toast.success('Two-Factor Authentication enabled on your account');
      setMfaSetup(null);
      setMfaCode('');
      refreshMe();
    } catch (err) {
      toast.error(err.message);
    }
  };

  if (loading || !profile || !cfg) return <LoadingSpinner />;

  return (
    <div>
      <PageHeader
        title="School Profile, Branding & System Settings"
        subtitle="Customize your school's logo, letterhead, fee receipt layout, policies, user roles & security"
      />

      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'branding', label: 'School Profile & Logo' },
          { id: 'receipts', label: 'Fee Receipt, Report Card & Rules' },
          ...(hasPermission('users.manage') ? [{ id: 'users', label: `Users & Roles (${users.length})` }] : []),
          { id: 'security', label: 'MFA & Security' },
          ...(hasPermission('audit.read') ? [{ id: 'audit', label: 'Audit Trail' }] : []),
        ]}
      />

      {tab === 'branding' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Logo & Signature Upload Card */}
          <Card className="lg:col-span-4" title="White-Label School Logo & Signature" subtitle="Printed automatically on every Fee Receipt, Report Card, ID Card & TC">
            <div className="space-y-5">
              <div className="flex flex-col items-center rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-5 text-center bg-slate-50/50 dark:bg-slate-800/30">
                {profile.logo_url ? (
                  <img src={`${profile.logo_url}?t=${logoTick}`} alt="School Logo" className="h-24 w-24 object-contain rounded bg-white p-1.5 border border-slate-200 mb-3" />
                ) : (
                  <div className="h-24 w-24 rounded-lg bg-brand-50 flex items-center justify-center text-brand-700 mb-3">
                    <Building2 className="h-10 w-10" />
                  </div>
                )}
                <p className="text-xs font-medium text-slate-700 dark:text-slate-200 mb-2">School Official Logo (PNG / JPG, max 2 MB)</p>
                {hasPermission('settings.write') && (
                  <label className={`${btnPrimary} cursor-pointer`}>
                    <Upload className="h-4 w-4" /> Upload School Logo
                    <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => handleUploadBrandImage('/settings/school-logo', e.target.files?.[0], 'School Logo')} className="hidden" />
                  </label>
                )}
              </div>

              <div className="flex flex-col items-center rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-4 text-center">
                {profile.signature_url && (
                  <img src={`${profile.signature_url}?t=${logoTick}`} alt="Signature" className="h-12 object-contain mb-2 bg-white px-2 rounded" />
                )}
                <p className="text-xs font-medium text-slate-700 dark:text-slate-200 mb-2">Principal / Accounts Signatory Image</p>
                {hasPermission('settings.write') && (
                  <label className={`${btnSecondary} cursor-pointer`}>
                    <Upload className="h-4 w-4" /> Upload Signature
                    <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => handleUploadBrandImage('/settings/principal-signature', e.target.files?.[0], 'Authorized Signature')} className="hidden" />
                  </label>
                )}
              </div>
            </div>
          </Card>

          {/* School Profile Form */}
          <Card className="lg:col-span-8" title="School Information & Affiliation">
            <form onSubmit={saveProfile} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div><label className="text-xs font-medium block mb-1">School Name *</label><input required value={profile.name || ''} onChange={(e) => setProfile({ ...profile, name: e.target.value })} className={inputCls} /></div>
                <div><label className="text-xs font-medium block mb-1">Tagline / Motto</label><input value={profile.tagline || ''} onChange={(e) => setProfile({ ...profile, tagline: e.target.value })} className={inputCls} /></div>
                <div>
                  <label className="text-xs font-medium block mb-1">Board Affiliation</label>
                  <select value={profile.board_type || 'CBSE'} onChange={(e) => setProfile({ ...profile, board_type: e.target.value })} className={inputCls}>
                    <option>CBSE</option><option>ICSE</option><option>State Board</option><option>IB / Other</option>
                  </select>
                </div>
                <div><label className="text-xs font-medium block mb-1">Affiliation Number</label><input value={profile.affiliation_no || ''} onChange={(e) => setProfile({ ...profile, affiliation_no: e.target.value })} className={inputCls} /></div>
                <div><label className="text-xs font-medium block mb-1">UDISE Code</label><input value={profile.udise_code || ''} onChange={(e) => setProfile({ ...profile, udise_code: e.target.value })} className={inputCls} /></div>
                <div><label className="text-xs font-medium block mb-1">Principal Name</label><input value={profile.principal_name || ''} onChange={(e) => setProfile({ ...profile, principal_name: e.target.value })} className={inputCls} /></div>
                <div><label className="text-xs font-medium block mb-1">Official Phone</label><input value={profile.phone || ''} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} className={inputCls} /></div>
                <div><label className="text-xs font-medium block mb-1">Official Email</label><input value={profile.email || ''} onChange={(e) => setProfile({ ...profile, email: e.target.value })} className={inputCls} /></div>
                <div className="sm:col-span-2"><label className="text-xs font-medium block mb-1">Street Address</label><input value={profile.address || ''} onChange={(e) => setProfile({ ...profile, address: e.target.value })} className={inputCls} /></div>
                <div><label className="text-xs font-medium block mb-1">City</label><input value={profile.city || ''} onChange={(e) => setProfile({ ...profile, city: e.target.value })} className={inputCls} /></div>
                <div className="grid grid-cols-2 gap-2">
                  <div><label className="text-xs font-medium block mb-1">State</label><input value={profile.state || ''} onChange={(e) => setProfile({ ...profile, state: e.target.value })} className={inputCls} /></div>
                  <div><label className="text-xs font-medium block mb-1">Pincode</label><input value={profile.pincode || ''} onChange={(e) => setProfile({ ...profile, pincode: e.target.value })} className={inputCls} /></div>
                </div>
              </div>
              {hasPermission('settings.write') && (
                <div className="flex justify-end pt-2">
                  <button type="submit" className={btnPrimary}><Save className="h-4 w-4" /> Save School Profile</button>
                </div>
              )}
            </form>
          </Card>
        </div>
      )}

      {tab === 'receipts' && (
        <Card title="Fee Receipt, Report Card & Operational Rules">
          <form onSubmit={saveConfig} className="space-y-4 max-w-3xl">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div><label className="text-xs font-medium block mb-1">Receipt Number Prefix</label><input value={cfg.receipt_prefix || ''} onChange={(e) => setCfg({ ...cfg, receipt_prefix: e.target.value })} className={inputCls} /></div>
              <div><label className="text-xs font-medium block mb-1">Next Receipt Sequence</label><input type="number" value={cfg.receipt_next_seq || 1001} onChange={(e) => setCfg({ ...cfg, receipt_next_seq: Number(e.target.value) })} className={inputCls} /></div>
              <div><label className="text-xs font-medium block mb-1">Minimum Attendance (%)</label><input type="number" value={cfg.min_attendance_percent || 75} onChange={(e) => setCfg({ ...cfg, min_attendance_percent: Number(e.target.value) })} className={inputCls} /></div>
            </div>
            <div><label className="text-xs font-medium block mb-1">Fee Receipt Footer Terms</label><textarea rows={2} value={cfg.receipt_footer || ''} onChange={(e) => setCfg({ ...cfg, receipt_footer: e.target.value })} className={inputCls} /></div>
            <div><label className="text-xs font-medium block mb-1">Report Card Footer Note</label><textarea rows={2} value={cfg.report_card_footer || ''} onChange={(e) => setCfg({ ...cfg, report_card_footer: e.target.value })} className={inputCls} /></div>
            <div className="space-y-2 text-xs">
              <label className="flex items-center gap-2"><input type="checkbox" checked={cfg.student_portal_show_fees} onChange={(e) => setCfg({ ...cfg, student_portal_show_fees: e.target.checked })} /> Allow students to view fee balance status in Student Portal</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={cfg.notify_parent_on_absence} onChange={(e) => setCfg({ ...cfg, notify_parent_on_absence: e.target.checked })} /> Automatically notify parents in-app when student is marked absent</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={cfg.receipt_show_powered_by} onChange={(e) => setCfg({ ...cfg, receipt_show_powered_by: e.target.checked })} /> Show "Powered by School ERP by GrowthNest" watermark on printed receipts</label>
            </div>
            {hasPermission('settings.write') && (
              <button type="submit" className={btnPrimary}><Save className="h-4 w-4" /> Save Configuration</button>
            )}
          </form>
        </Card>
      )}

      {tab === 'users' && (
        <Card title="School Users & Role Assignments" action={<button onClick={() => setUserOpen(true)} className={btnPrimary}><Plus className="h-4 w-4" /> Add User</button>}>
          <DataTable
            data={users}
            columns={[
              { header: 'Name', accessor: 'full_name', sortable: true },
              { header: 'Email', accessor: 'email' },
              { header: 'Role', accessor: 'role', render: (r) => roleLabel(r.role) },
              { header: 'MFA', render: (r) => <StatusBadge status={r.mfa_enabled ? 'active' : 'pending'} /> },
              { header: 'Status', render: (r) => <StatusBadge status={r.is_active ? 'active' : 'suspended'} /> },
            ]}
          />
        </Card>
      )}

      {tab === 'security' && (
        <Card title="Two-Factor Authentication (TOTP MFA)" subtitle="Recommended for School Admins, Principals & Accountants">
          <div className="max-w-lg space-y-4 text-sm">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Current Status: <StatusBadge status={user?.mfa_enabled ? 'active' : 'pending'} />
            </p>
            {!user?.mfa_enabled ? (
              !mfaSetup ? (
                <button onClick={startMfa} className={btnPrimary}><ShieldCheck className="h-4 w-4" /> Set Up Authenticator App (TOTP)</button>
              ) : (
                <form onSubmit={confirmMfa} className="space-y-3 rounded border border-slate-200 dark:border-slate-700 p-4">
                  <p className="text-xs font-medium">Add this secret key in Google Authenticator / Authy:</p>
                  <code className="block rounded bg-slate-100 dark:bg-slate-800 p-2 text-xs font-mono break-all">{mfaSetup.secret}</code>
                  <input required maxLength={6} placeholder="Enter 6-digit verification code" value={mfaCode} onChange={(e) => setMfaCode(e.target.value)} className={inputCls} />
                  <button type="submit" className={btnPrimary}>Verify & Enable MFA</button>
                </form>
              )
            ) : (
              <button
                onClick={async () => { await api.post('/auth/mfa/disable'); toast.info('MFA disabled'); refreshMe(); }}
                className={btnDanger}
              >
                Disable Two-Factor Authentication
              </button>
            )}
          </div>
        </Card>
      )}

      {tab === 'audit' && (
        <Card title="School Security & Transaction Audit Log">
          <DataTable
            data={auditLogs}
            columns={[
              { header: 'Date', render: (r) => formatDateIN(r.created_at) },
              { header: 'Action', accessor: 'action', render: (r) => <span className="font-mono text-xs">{r.action}</span> },
              { header: 'Entity', accessor: 'entity_type' },
              { header: 'Details', render: (r) => <span className="text-xs text-slate-500 max-w-md truncate block">{r.details || '-'}</span> },
              { header: 'IP', accessor: 'ip_address' },
            ]}
          />
        </Card>
      )}

      <Modal open={userOpen} onClose={() => setUserOpen(false)} title="Create School Staff / Admin User">
        <form onSubmit={handleCreateUser} className="space-y-3">
          <input required placeholder="Full Name *" value={userForm.full_name} onChange={(e) => setUserForm({ ...userForm, full_name: e.target.value })} className={inputCls} />
          <input required type="email" placeholder="Email Address *" value={userForm.email} onChange={(e) => setUserForm({ ...userForm, email: e.target.value })} className={inputCls} />
          <input placeholder="Phone" value={userForm.phone} onChange={(e) => setUserForm({ ...userForm, phone: e.target.value })} className={inputCls} />
          <input required type="password" minLength={8} placeholder="Password (min 8 chars) *" value={userForm.password} onChange={(e) => setUserForm({ ...userForm, password: e.target.value })} className={inputCls} />
          <select value={userForm.role} onChange={(e) => setUserForm({ ...userForm, role: e.target.value })} className={inputCls}>
            {['school_admin', 'principal', 'accountant', 'teacher', 'librarian', 'transport_manager', 'hr_manager'].map((r) => (
              <option key={r} value={r}>{roleLabel(r)}</option>
            ))}
          </select>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setUserOpen(false)} className={btnSecondary}>Cancel</button><button type="submit" className={btnPrimary}>Create User</button></div>
        </form>
      </Modal>
    </div>
  );
}
