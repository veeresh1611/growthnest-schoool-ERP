import React, { useEffect, useMemo, useState } from 'react';
import {
  Users,
  UserPlus,
  KeyRound,
  Upload,
  Download,
  Copy,
  Check,
  Shield,
  Edit3,
  Power,
  Save,
  Trash2,
} from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { roleLabel } from '../../utils/format';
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

const ASSIGNABLE_ROLES = [
  'principal',
  'teacher',
  'accountant',
  'school_admin',
];

export default function UserManagementPage({ embedded = false, initialTab = 'users' }) {
  const { activeSchool, user: currentUser } = useAuth();
  const toast = useToast();

  const [tab, setTab] = useState(initialTab);
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);
  const [loading, setLoading] = useState(true);
  const [userData, setUserData] = useState({ total: 0, active_count: 0, role_counts: {}, items: [] });
  const [classes, setClasses] = useState([]);
  const [students, setStudents] = useState([]);

  // Filters
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  // Modals
  const [addOpen, setAddOpen] = useState(false);
  const [editUser, setEditUser] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [credModal, setCredModal] = useState(null);
  const [copied, setCopied] = useState(false);

  // Add / Edit form
  const [form, setForm] = useState({
    full_name: '',
    role: 'teacher',
    email: '',
    phone: '',
    password: '',
    class_assignments: [],
    linked_student_ids: [],
  });
  const [pickClassId, setPickClassId] = useState('');
  const [pickSectionId, setPickSectionId] = useState('');

  // Bulk import results
  const [importRes, setImportRes] = useState(null);

  // RBAC permissions matrix
  const [rbacData, setRbacData] = useState(null);
  const [selectedRbacRole, setSelectedRbacRole] = useState('teacher');
  const [rolePermsDraft, setRolePermsDraft] = useState([]);

  const loadAll = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (roleFilter !== 'all') qs.set('role', roleFilter);
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      const [uRes, clsList, stuRes, rbac] = await Promise.all([
        api.get(`/users${qs.toString() ? '?' + qs.toString() : ''}`),
        api.get('/academics/classes'),
        api.get('/students?page_size=200'),
        api.get('/users/roles-permissions'),
      ]);
      setUserData(uRes);
      setClasses(clsList);
      setStudents(stuRes.items || []);
      setRbacData(rbac);
      const foundRole = rbac.roles.find((r) => r.role === selectedRbacRole) || rbac.roles[0];
      if (foundRole) {
        setSelectedRbacRole(foundRole.role);
        setRolePermsDraft(foundRole.permissions);
      }
      if (clsList.length && !pickClassId) {
        setPickClassId(clsList[0].id);
        setPickSectionId(clsList[0].sections?.[0]?.id || '');
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [roleFilter, statusFilter]);

  const handleSelectRbacRole = (rName) => {
    setSelectedRbacRole(rName);
    const found = rbacData?.roles?.find((r) => r.role === rName);
    setRolePermsDraft(found ? found.permissions : []);
  };

  const addClassPairToForm = () => {
    if (!pickClassId) return;
    setForm((prev) => {
      const exists = prev.class_assignments.some(
        (a) => a.class_id === pickClassId && (a.section_id || '') === (pickSectionId || '')
      );
      if (exists) return prev;
      return {
        ...prev,
        class_assignments: [...prev.class_assignments, { class_id: pickClassId, section_id: pickSectionId || null }],
      };
    });
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/users', {
        full_name: form.full_name,
        role: form.role,
        email: form.email.trim() || null,
        phone: form.phone.trim() || null,
        password: form.password.trim() || null,
        class_assignments: form.class_assignments,
        linked_student_ids: form.role === 'parent' ? form.linked_student_ids : [],
      });
      toast.success(`Account created! Auto-generated Login ID: ${res.login_id}`);
      setAddOpen(false);
      setCredModal({
        title: 'New School ERP Account Created',
        full_name: res.full_name,
        role: res.role,
        school_code: res.school_code,
        login_id: res.login_id,
        temporary_password: res.temporary_password,
        email: res.email,
      });
      setForm({ full_name: '', role: 'teacher', email: '', phone: '', password: '', class_assignments: [], linked_student_ids: [] });
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const openEditModal = (u) => {
    setEditUser(u);
    setForm({
      full_name: u.full_name,
      role: u.role,
      email: u.email || '',
      phone: u.phone || '',
      password: '',
      class_assignments: (u.assigned_classes || []).map((a) => ({ class_id: a.class_id, section_id: a.section_id })),
      linked_student_ids: (u.linked_children || []).map((c) => c.student_id),
    });
  };

  const handleUpdateUser = async (e) => {
    e.preventDefault();
    try {
      await api.put(`/users/${editUser.membership_id}`, {
        full_name: form.full_name,
        role: form.role,
        email: form.email.trim() || null,
        phone: form.phone.trim() || null,
        class_assignments: form.class_assignments,
        linked_student_ids: form.role === 'parent' ? form.linked_student_ids : undefined,
      });
      toast.success('User profile, role & assignments updated');
      setEditUser(null);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleToggleStatus = async (u) => {
    try {
      await api.patch(`/users/${u.membership_id}/status`, { is_active: !u.is_active });
      toast.success(`${u.full_name} is now ${!u.is_active ? 'Active' : 'Deactivated'}`);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handlePermanentDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.del(`/users/${deleteTarget.membership_id}`);
      toast.success(`Account ${deleteTarget.login_id} (${deleteTarget.full_name}) permanently deleted`);
      setDeleteTarget(null);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleResetPassword = async (u) => {
    try {
      const res = await api.post(`/users/${u.membership_id}/reset-password`);
      toast.success(`Temporary password generated for ${res.login_id}`);
      setCredModal({
        title: 'Password Reset — Temporary Credentials',
        full_name: res.full_name,
        role: res.role,
        school_code: res.school_code,
        login_id: res.login_id,
        temporary_password: res.temporary_password,
      });
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleBulkUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await api.upload('/users/bulk-import', fd);
      setImportRes(res);
      toast.success(`Imported ${res.imported_count} user account(s) with auto-generated Login IDs!`);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSaveRolePermissions = async () => {
    try {
      await api.put(`/users/roles-permissions/${selectedRbacRole}`, { permissions: rolePermsDraft });
      toast.success(`Saved permissions for ${roleLabel(selectedRbacRole)}`);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const copyCredentials = () => {
    if (!credModal) return;
    const txt = `School ERP by GrowthNest Login\nSchool: ${activeSchool?.name || ''} (Code: ${credModal.school_code})\nName: ${credModal.full_name}\nRole: ${roleLabel(credModal.role)}\nLogin ID: ${credModal.login_id}\nTemporary Password: ${credModal.temporary_password}\n(You will be prompted to change this password on first login.)`;
    navigator.clipboard.writeText(txt);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const groupedCatalog = useMemo(() => {
    const groups = {};
    (rbacData?.catalog || []).forEach((item) => {
      if (['users.manage', 'settings.write', 'academics.homework.write', 'academics.materials.write'].includes(item.key)) return;
      if (['Library', 'Transport', 'Inventory'].includes(item.module)) return;
      if (item.module === 'Fees & Finance' && !['school_admin', 'accountant'].includes(selectedRbacRole)) return;
      groups[item.module] = groups[item.module] || [];
      groups[item.module].push(item);
    });
    return groups;
  }, [rbacData, selectedRbacRole]);

  const clsNameMap = useMemo(() => Object.fromEntries(classes.map((c) => [c.id, c.name])), [classes]);
  const activePickCls = classes.find((c) => c.id === pickClassId);
  const currentRbacRoleObj = rbacData?.roles?.find((r) => r.role === selectedRbacRole);

  return (
    <div>
      <PageHeader
        title="User Management & Access Control"
        subtitle={`Create & manage accounts for ${activeSchool?.name || 'your school'} with automatic internal Login IDs (no Gmail required)`}
        actions={
          <>
            <button onClick={() => api.downloadFile('/users/export?format=excel', 'school_users.xlsx')} className={btnSecondary}>
              <Download className="h-4 w-4" /> Export Excel
            </button>
            <button
              onClick={() => {
                setForm({ full_name: '', role: 'teacher', email: '', phone: '', password: '', class_assignments: [], linked_student_ids: [] });
                setAddOpen(true);
              }}
              className={btnPrimary}
            >
              <UserPlus className="h-4 w-4" /> Add User
            </button>
          </>
        }
      />

      {/* Summary Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
        <StatCard label="Total Accounts" value={userData.total} icon={Users} accent="brand" />
        <StatCard label="Active Users" value={userData.active_count} accent="emerald" />
        <StatCard label="Teachers" value={userData.role_counts?.teacher || 0} accent="blue" />
        <StatCard label="Accountants" value={userData.role_counts?.accountant || 0} accent="navy" />
        <StatCard label="Parents" value={userData.role_counts?.parent || 0} accent="amber" />
        <StatCard label="Students" value={userData.role_counts?.student || 0} accent="brand" />
      </div>

      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'users', label: `All School Users (${userData.total})` },
          { id: 'bulk', label: 'Bulk Import (Excel / CSV) & Export' },
          { id: 'rbac', label: 'Roles & Permissions Matrix' },
        ]}
      />

      {loading ? (
        <LoadingSpinner label="Loading user directory..." />
      ) : (
        <>
          {tab === 'users' && (
            <Card>
              <DataTable
                data={userData.items}
                searchPlaceholder="Search by name, Login ID (TCH001/ACC001), phone or email..."
                extraFilters={
                  <>
                    <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs">
                      <option value="all">All Roles</option>
                      {ASSIGNABLE_ROLES.map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
                    </select>
                    <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs">
                      <option value="all">All Statuses</option>
                      <option value="active">Active Only</option>
                      <option value="inactive">Deactivated Only</option>
                    </select>
                  </>
                }
                columns={[
                  {
                    header: 'Login ID',
                    accessor: 'login_id',
                    sortable: true,
                    render: (r) => (
                      <div>
                        <span className="inline-block rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 font-mono text-xs font-semibold text-navy-900 dark:text-gold-300">
                          {r.login_id}
                        </span>
                        {r.must_change_password && (
                          <span className="block text-[10px] text-amber-600 mt-0.5">Temp pwd pending</span>
                        )}
                      </div>
                    ),
                  },
                  {
                    header: 'User Profile',
                    accessor: 'full_name',
                    sortable: true,
                    render: (r) => (
                      <div>
                        <p className="font-medium text-slate-900 dark:text-white">{r.full_name}</p>
                        <p className="text-[11px] text-slate-500">
                          {[r.phone, r.email].filter(Boolean).join(' · ') || 'No optional email/phone'}
                        </p>
                      </div>
                    ),
                  },
                  {
                    header: 'Role',
                    accessor: 'role',
                    sortable: true,
                    render: (r) => (
                      <span className="inline-flex items-center rounded-md border border-brand-200 bg-brand-50 dark:border-brand-800 dark:bg-brand-950/60 px-2 py-0.5 text-xs font-medium text-brand-800 dark:text-brand-300">
                        {roleLabel(r.role)}
                      </span>
                    ),
                  },
                  {
                    header: 'Class / Children Scope',
                    render: (r) => {
                      if (r.role === 'parent' && r.linked_children?.length) {
                        return (
                          <div className="flex flex-wrap gap-1">
                            {r.linked_children.map((c) => (
                              <span key={c.student_id} className="rounded bg-blue-50 dark:bg-blue-950/50 px-1.5 py-0.5 text-[11px] text-blue-700 dark:text-blue-300">
                                {c.full_name}
                              </span>
                            ))}
                          </div>
                        );
                      }
                      if (r.assigned_classes?.length) {
                        return (
                          <div className="flex flex-wrap gap-1">
                            {r.assigned_classes.map((a, idx) => (
                              <span key={idx} className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[11px]">
                                {a.class_name}-{a.section_name}
                              </span>
                            ))}
                          </div>
                        );
                      }
                      return <span className="text-xs text-slate-400">School-scoped</span>;
                    },
                  },
                  { header: 'Status', render: (r) => <StatusBadge status={r.is_active ? 'active' : 'suspended'} /> },
                  { header: 'Last Login', accessor: 'last_login_display', render: (r) => <span className="text-xs tabular-nums text-slate-500">{r.last_login_display}</span> },
                  {
                    header: 'Actions',
                    render: (r) => (
                      <div className="flex items-center gap-1.5">
                        <button onClick={() => openEditModal(r)} className="rounded border border-slate-200 dark:border-slate-700 p-1 text-slate-600 hover:text-brand-700" title="Edit User, Role & Classes">
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button onClick={() => handleResetPassword(r)} className="rounded border border-slate-200 dark:border-slate-700 p-1 text-slate-600 hover:text-amber-600" title="Reset Password (Generate Temporary Password)">
                          <KeyRound className="h-3.5 w-3.5" />
                        </button>
                        {r.user_id !== currentUser?.id && (
                          <>
                            <button
                              onClick={() => handleToggleStatus(r)}
                              className={`rounded border p-1 ${r.is_active ? 'border-amber-200 text-amber-600 hover:bg-amber-50' : 'border-emerald-200 text-emerald-600 hover:bg-emerald-50'}`}
                              title={r.is_active ? 'Deactivate Account' : 'Reactivate Account'}
                            >
                              <Power className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => setDeleteTarget(r)}
                              className="rounded border border-red-200 dark:border-red-900 p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                              title="Permanently Delete Account"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    ),
                  },
                ]}
              />
            </Card>
          )}

          {tab === 'bulk' && (
            <div className="space-y-5">
              <Card
                title="Bulk Import School Users (CSV or Excel .xlsx)"
                subtitle="Automatically generates unique Login IDs (ACC001, TCH001, PAR001, STU001...) and secure temporary passwords without needing email addresses"
              >
                <div className="flex flex-wrap items-center gap-3">
                  <button onClick={() => api.downloadFile('/users/bulk-template', 'school_users_import_template.csv')} className={btnSecondary}>
                    <Download className="h-4 w-4" /> Download Template CSV
                  </button>
                  <label className={`${btnPrimary} cursor-pointer`}>
                    <Upload className="h-4 w-4" /> Upload CSV / Excel (.xlsx)
                    <input type="file" accept=".csv,.xlsx" onChange={handleBulkUpload} className="hidden" />
                  </label>
                  <button onClick={() => api.downloadFile('/users/export?format=csv', 'school_users.csv')} className={btnSecondary}>
                    <Download className="h-4 w-4" /> Export Users CSV
                  </button>
                  <button onClick={() => api.downloadFile('/users/export?format=excel', 'school_users.xlsx')} className={btnSecondary}>
                    <Download className="h-4 w-4" /> Export Users Excel
                  </button>
                </div>
              </Card>

              {importRes && (
                <Card title={`Imported Accounts (${importRes.imported_count})`} subtitle="Save or print these one-time temporary passwords to distribute to staff/families">
                  {importRes.errors?.length > 0 && (
                    <div className="mb-3 rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                      {importRes.errors.map((e, i) => <div key={i}>{e}</div>)}
                    </div>
                  )}
                  <DataTable
                    data={importRes.created_accounts || []}
                    columns={[
                      { header: 'Name', accessor: 'full_name' },
                      { header: 'Role', render: (r) => roleLabel(r.role) },
                      { header: 'School Code', accessor: 'school_code' },
                      { header: 'Generated Login ID', accessor: 'login_id', render: (r) => <span className="font-mono font-bold text-brand-800">{r.login_id}</span> },
                      { header: 'Temporary Password', accessor: 'temporary_password', render: (r) => <span className="font-mono font-semibold text-amber-700">{r.temporary_password}</span> },
                    ]}
                  />
                </Card>
              )}
            </div>
          )}

          {tab === 'rbac' && rbacData && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <Card className="lg:col-span-3" title="School Roles">
                <div className="space-y-1">
                  {rbacData.roles.filter((r) => ASSIGNABLE_ROLES.includes(r.role)).map((r) => (
                    <button
                      key={r.role}
                      onClick={() => handleSelectRbacRole(r.role)}
                      className={`w-full text-left rounded-md px-3 py-2 text-xs font-medium flex items-center justify-between ${
                        selectedRbacRole === r.role ? 'bg-brand-700 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <span>{roleLabel(r.role)}</span>
                      <span className={`text-[10px] ${selectedRbacRole === r.role ? 'text-brand-100' : 'text-slate-400'}`}>
                        {r.permissions.length} perms
                      </span>
                    </button>
                  ))}
                </div>
              </Card>

              <Card
                className="lg:col-span-9"
                title={`Permissions for ${roleLabel(selectedRbacRole)}`}
                subtitle={currentRbacRoleObj?.editable ? 'Toggle permitted modules & actions for this school role (enforced at backend API level)' : 'School Admin permissions are platform-managed to protect administrative continuity'}
                action={
                  currentRbacRoleObj?.editable && (
                    <button onClick={handleSaveRolePermissions} className={btnPrimary}>
                      <Save className="h-4 w-4" /> Save Role Permissions
                    </button>
                  )
                }
              >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {Object.entries(groupedCatalog).map(([moduleName, perms]) => (
                    <div key={moduleName} className="rounded-md border border-slate-200 dark:border-slate-800 p-3.5">
                      <p className="text-xs font-semibold text-navy-900 dark:text-gold-300 mb-2 flex items-center gap-1.5">
                        <Shield className="h-3.5 w-3.5" /> {moduleName}
                      </p>
                      <div className="space-y-1.5">
                        {perms.map((p) => {
                          const checked = rolePermsDraft.includes(p.key);
                          return (
                            <label key={p.key} className="flex items-center gap-2 text-xs cursor-pointer">
                              <input
                                type="checkbox"
                                disabled={!currentRbacRoleObj?.editable}
                                checked={checked}
                                onChange={(e) => {
                                  if (e.target.checked) setRolePermsDraft((prev) => [...new Set([...prev, p.key])]);
                                  else setRolePermsDraft((prev) => prev.filter((k) => k !== p.key));
                                }}
                              />
                              <span className="text-slate-700 dark:text-slate-200">{p.label}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          )}
        </>
      )}

      {/* ADD / EDIT USER MODAL */}
      <Modal
        open={addOpen || !!editUser}
        onClose={() => { setAddOpen(false); setEditUser(null); }}
        title={editUser ? `Edit User — ${editUser.login_id}` : 'Add School User (Auto-Generated Login ID)'}
        subtitle={editUser ? 'Update profile, role, class assignments or linked children' : 'No Gmail required — ERP generates unique ID (ACC001, TCH001, PAR001, STU001...) + temporary password'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={editUser ? handleUpdateUser : handleCreateUser} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium block mb-1">Full Name *</label>
              <input required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className={inputCls} placeholder="e.g. Anita Deshpande" />
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Assigned Role *</label>
              <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className={inputCls}>
                {ASSIGNABLE_ROLES.map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Mobile Number <span className="text-slate-400">(optional)</span></label>
              <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputCls} placeholder="+91-9876543210" />
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Email Address <span className="text-slate-400">(optional)</span></label>
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls} placeholder="Optional for recovery/alerts" />
            </div>
          </div>

          {!editUser && (
            <div>
              <label className="text-xs font-medium block mb-1">Custom Initial Password <span className="text-slate-400">(leave blank to auto-generate secure temporary password)</span></label>
              <input type="password" minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className={inputCls} placeholder="Auto-generated if left blank" />
            </div>
          )}

          {/* Class & Section Assignments */}
          {['teacher', 'principal', 'other_staff'].includes(form.role) && (
            <div className="rounded-md border border-slate-200 dark:border-slate-800 p-3 space-y-2">
              <p className="text-xs font-semibold">Assign Classes &amp; Sections</p>
              <div className="flex flex-wrap gap-2">
                <select value={pickClassId} onChange={(e) => { const c = classes.find((x) => x.id === e.target.value); setPickClassId(e.target.value); setPickSectionId(c?.sections?.[0]?.id || ''); }} className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs">
                  {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <select value={pickSectionId} onChange={(e) => setPickSectionId(e.target.value)} className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs">
                  <option value="">All Sections</option>
                  {(activePickCls?.sections || []).map((s) => <option key={s.id} value={s.id}>Section {s.name}</option>)}
                </select>
                <button type="button" onClick={addClassPairToForm} className={btnSecondary}>+ Assign</button>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {form.class_assignments.map((a, idx) => (
                  <span key={idx} className="inline-flex items-center gap-1 rounded bg-brand-50 dark:bg-brand-950/50 border border-brand-200 px-2 py-0.5 text-xs">
                    {clsNameMap[a.class_id] || 'Class'}
                    <button type="button" onClick={() => setForm((p) => ({ ...p, class_assignments: p.class_assignments.filter((_, i) => i !== idx) }))} className="text-red-500 ml-1">×</button>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Parent -> Children Linking */}
          {form.role === 'parent' && (
            <div className="rounded-md border border-slate-200 dark:border-slate-800 p-3 space-y-2">
              <p className="text-xs font-semibold">Link Children (Supports Multiple Siblings)</p>
              <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {students.map((st) => (
                  <label key={st.id} className="flex items-center gap-2 py-1.5 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.linked_student_ids.includes(st.id)}
                      onChange={(e) => {
                        setForm((prev) => ({
                          ...prev,
                          linked_student_ids: e.target.checked
                            ? [...prev.linked_student_ids, st.id]
                            : prev.linked_student_ids.filter((id) => id !== st.id),
                        }));
                      }}
                    />
                    <span className="font-mono">{st.admission_number}</span>
                    <span className="font-medium">{st.full_name}</span>
                    <span className="text-slate-400">({st.class_name}-{st.section_name})</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => { setAddOpen(false); setEditUser(null); }} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>{editUser ? 'Save Changes' : 'Generate Account & Login ID'}</button>
          </div>
        </form>
      </Modal>

      {/* PERMANENT DELETE USER CONFIRMATION */}
      <Modal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="Permanently Delete Account?">
        {deleteTarget && (
          <div className="space-y-4">
            <p className="text-sm text-slate-700 dark:text-slate-300">
              Permanently delete <strong>{deleteTarget.full_name}</strong> (<span className="font-mono">{deleteTarget.login_id}</span>)?
            </p>
            <p className="text-xs text-slate-500">
              This removes the account permanently and revokes all access. If you only want to pause access temporarily, use Deactivate instead.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteTarget(null)} className={btnSecondary}>Cancel</button>
              <button type="button" onClick={handlePermanentDelete} className={btnDanger}><Trash2 className="h-4 w-4" /> Permanently Delete</button>
            </div>
          </div>
        )}
      </Modal>

      {/* GENERATED CREDENTIALS SLIP MODAL */}
      <Modal open={!!credModal} onClose={() => setCredModal(null)} title={credModal?.title || 'Credentials'}>
        {credModal && (
          <div className="space-y-4">
            <div className="rounded-lg border border-brand-200 bg-brand-50/70 dark:border-brand-800 dark:bg-brand-950/40 p-4 space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-slate-500">Full Name</span><strong>{credModal.full_name}</strong></div>
              <div className="flex justify-between"><span className="text-slate-500">Role</span><strong>{roleLabel(credModal.role)}</strong></div>
              <div className="flex justify-between"><span className="text-slate-500">School Code</span><strong className="font-mono">{credModal.school_code}</strong></div>
              <div className="flex justify-between"><span className="text-slate-500">ERP Login ID</span><strong className="font-mono text-brand-800 dark:text-brand-300 text-base">{credModal.login_id}</strong></div>
              <div className="flex justify-between border-t border-brand-200 pt-2"><span className="text-slate-500">Temporary Password</span><strong className="font-mono text-amber-700 dark:text-amber-300 text-base">{credModal.temporary_password}</strong></div>
            </div>
            <p className="text-xs text-slate-500">
              Share these credentials securely with the user. Passwords are stored hashed only — this temporary password will not be displayed again, and the user will be forced to set a new password on first login.
            </p>
            <div className="flex justify-end gap-2">
              <button onClick={copyCredentials} className={btnSecondary}>
                {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                {copied ? 'Copied!' : 'Copy Credentials'}
              </button>
              <button onClick={() => setCredModal(null)} className={btnPrimary}>Done</button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
