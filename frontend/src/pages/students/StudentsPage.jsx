import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Upload, Download, UserPlus, ArrowUpRight, FileText, IdCard, Eye } from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatDateIN, todayISO } from '../../utils/format';
import {
  Card,
  DataTable,
  LoadingSpinner,
  Modal,
  PageHeader,
  StatusBadge,
  Tabs,
  btnPrimary,
  btnSecondary,
  inputCls,
} from '../../components/ui/Primitives';

export default function StudentsPage() {
  const { selectedYearId, academicYears, hasPermission } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [tab, setTab] = useState('directory');
  const [statusFilter, setStatusFilter] = useState('active');
  const [classFilter, setClassFilter] = useState('');
  const [classes, setClasses] = useState([]);
  const [students, setStudents] = useState([]);
  const [enquiries, setEnquiries] = useState([]);
  const [tcs, setTcs] = useState([]);
  const [loading, setLoading] = useState(true);

  const [addOpen, setAddOpen] = useState(searchParams.get('action') === 'new');
  const [enqOpen, setEnqOpen] = useState(false);
  const [tcOpen, setTcOpen] = useState(false);
  const [importResult, setImportResult] = useState(null);
  const [existingParents, setExistingParents] = useState([]);
  const [admittedCreds, setAdmittedCreds] = useState(null);

  const [stuForm, setStuForm] = useState({
    admission_number: '',
    first_name: '',
    last_name: '',
    date_of_birth: '2015-05-10',
    gender: 'Male',
    blood_group: 'O+',
    father_name: '',
    father_phone: '',
    mother_name: '',
    parent_email: '',
    address: '',
    city: '',
    state: '',
    admission_date: todayISO(),
    class_id: '',
    section_id: '',
    roll_number: '',
    create_student_account: true,
    create_parent_account: true,
    existing_parent_user_id: '',
  });
  const [enqForm, setEnqForm] = useState({ student_name: '', parent_name: '', phone: '', email: '', target_class_id: '', source: 'Walk-in', notes: '' });
  const [promoForm, setPromoForm] = useState({ from_academic_year_id: '', to_academic_year_id: '', to_class_id: '', to_section_id: '', selectedIds: [] });
  const [tcForm, setTcForm] = useState({ student_id: '', tc_number: '', issue_date: todayISO(), leaving_reason: 'Parent Transfer', conduct: 'Good', dues_cleared: true });

  const loadData = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ status_filter: statusFilter, page_size: '200' });
      if (selectedYearId) qs.set('academic_year_id', selectedYearId);
      if (classFilter) qs.set('class_id', classFilter);
      const [cls, st, enq, tcList, parList] = await Promise.all([
        api.get('/academics/classes'),
        api.get(`/students?${qs.toString()}`),
        api.get('/students/enquiries'),
        api.get('/students/transfer-certificates'),
        api.get('/students/parents/lookup'),
      ]);
      setClasses(cls);
      setStudents(st.items || []);
      setEnquiries(enq);
      setTcs(tcList);
      setExistingParents(parList || []);
      if (cls.length && !stuForm.class_id) {
        setStuForm((f) => ({ ...f, class_id: cls[0].id, section_id: cls[0].sections?.[0]?.id || '' }));
      }
      if (selectedYearId && !promoForm.from_academic_year_id) {
        setPromoForm((p) => ({ ...p, from_academic_year_id: selectedYearId }));
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [selectedYearId, statusFilter, classFilter]);

  const selectedClassObj = classes.find((c) => c.id === stuForm.class_id);
  const promoClassObj = classes.find((c) => c.id === promoForm.to_class_id);

  const handleCreateStudent = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/students', {
        ...stuForm,
        academic_year_id: selectedYearId,
        existing_parent_user_id: stuForm.existing_parent_user_id || null,
      });
      toast.success('Student admitted and portal accounts linked!');
      setAddOpen(false);
      if (res.student_account || res.parent_accounts?.length) {
        setAdmittedCreds(res);
      }
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreateEnquiry = async (e) => {
    e.preventDefault();
    try {
      await api.post('/students/enquiries', enqForm);
      toast.success('Admission enquiry recorded');
      setEnqOpen(false);
      setEnqForm({ student_name: '', parent_name: '', phone: '', email: '', target_class_id: '', source: 'Walk-in', notes: '' });
      loadData();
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
      const res = await api.upload(`/students/bulk-import?academic_year_id=${selectedYearId}`, fd);
      setImportResult(res);
      toast.success(`Imported ${res.imported_count} student(s)`);
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handlePromote = async (e) => {
    e.preventDefault();
    if (!promoForm.selectedIds.length) return toast.error('Select at least one student to promote');
    try {
      const res = await api.post('/students/promote', {
        student_ids: promoForm.selectedIds,
        from_academic_year_id: promoForm.from_academic_year_id,
        to_academic_year_id: promoForm.to_academic_year_id,
        to_class_id: promoForm.to_class_id,
        to_section_id: promoForm.to_section_id,
      });
      toast.success(`Promoted ${res.promoted_count} student(s). Historical enrollments preserved.`);
      setPromoForm((p) => ({ ...p, selectedIds: [] }));
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleIssueTC = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/students/${tcForm.student_id}/tc`, {
        tc_number: tcForm.tc_number,
        issue_date: tcForm.issue_date,
        leaving_reason: tcForm.leaving_reason,
        conduct: tcForm.conduct,
        dues_cleared: tcForm.dues_cleared,
      });
      toast.success('Transfer Certificate issued');
      setTcOpen(false);
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div>
      <PageHeader
        title="Admissions & Student Management"
        subtitle="Enquiries, admissions, directory, 360° student profiles, bulk CSV import, promotions & Transfer Certificates"
        actions={
          hasPermission('students.write') && (
            <>
              <button onClick={() => setEnqOpen(true)} className={btnSecondary}>
                <UserPlus className="h-4 w-4" /> New Enquiry
              </button>
              <button onClick={() => setAddOpen(true)} className={btnPrimary}>
                <Plus className="h-4 w-4" /> Admit Student
              </button>
            </>
          )
        }
      />

      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'directory', label: `Student Directory (${students.length})` },
          { id: 'enquiries', label: `Admission Enquiries (${enquiries.length})` },
          { id: 'import', label: 'Bulk CSV / Excel Import' },
          { id: 'promote', label: 'Student Promotion' },
          { id: 'tc', label: `Transfer Certificates (${tcs.length})` },
        ]}
      />

      {loading ? (
        <LoadingSpinner />
      ) : (
        <>
          {tab === 'directory' && (
            <Card>
              <DataTable
                data={students}
                searchPlaceholder="Search by name, admission no, father..."
                extraFilters={
                  <>
                    <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs">
                      <option value="">All Classes</option>
                      {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                    <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs">
                      <option value="active">Active Students</option>
                      <option value="alumni">Alumni</option>
                      <option value="withdrawn">Withdrawn</option>
                      <option value="transferred">Transferred (TC)</option>
                      <option value="all">All Statuses</option>
                    </select>
                  </>
                }
                columns={[
                  { header: 'Adm. No', accessor: 'admission_number', sortable: true, render: (r) => <span className="font-mono text-xs font-semibold">{r.admission_number}</span> },
                  {
                    header: 'Student Name',
                    accessor: 'full_name',
                    sortable: true,
                    render: (r) => (
                      <button onClick={() => navigate(`/students/${r.id}`)} className="text-left font-medium text-brand-700 hover:underline dark:text-brand-400">
                        {r.full_name}
                      </button>
                    ),
                  },
                  { header: 'Class / Sec', accessor: 'class_name', render: (r) => `${r.class_name} - ${r.section_name}` },
                  { header: 'Roll', accessor: 'roll_number' },
                  { header: 'Father / Guardian', accessor: 'father_name', render: (r) => <div><p className="text-xs font-medium">{r.father_name || '-'}</p><p className="text-[11px] text-slate-500">{r.father_phone || ''}</p></div> },
                  { header: 'DOB', accessor: 'dob_display' },
                  { header: 'Status', accessor: 'status', render: (r) => <StatusBadge status={r.status} /> },
                  {
                    header: 'Actions',
                    render: (r) => (
                      <div className="flex items-center gap-2">
                        <button onClick={() => navigate(`/students/${r.id}`)} className="text-slate-500 hover:text-brand-700" title="360° Profile"><Eye className="h-4 w-4" /></button>
                        <button onClick={() => api.downloadFile(`/students/${r.id}/id-card/pdf`, `ID_${r.admission_number}.pdf`, true)} className="text-slate-500 hover:text-brand-700" title="Print ID Card PDF"><IdCard className="h-4 w-4" /></button>
                      </div>
                    ),
                  },
                ]}
              />
            </Card>
          )}

          {tab === 'enquiries' && (
            <Card title="Admission Enquiries Pipeline">
              <DataTable
                data={enquiries}
                columns={[
                  { header: 'Enquiry No', accessor: 'enquiry_no' },
                  { header: 'Student', accessor: 'student_name', sortable: true },
                  { header: 'Parent', accessor: 'parent_name' },
                  { header: 'Phone', accessor: 'phone' },
                  { header: 'Target Class', accessor: 'target_class_name' },
                  { header: 'Source', accessor: 'source' },
                  { header: 'Status', accessor: 'status', render: (r) => <StatusBadge status={r.status} /> },
                  {
                    header: 'Update',
                    render: (r) => (
                      <select
                        value={r.status}
                        onChange={async (e) => {
                          await api.patch(`/students/enquiries/${r.id}/status?status=${e.target.value}`);
                          toast.success('Enquiry status updated');
                          loadData();
                        }}
                        className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs"
                      >
                        {['new', 'contacted', 'visited', 'admitted', 'closed'].map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    ),
                  },
                ]}
              />
            </Card>
          )}

          {tab === 'import' && (
            <Card title="Bulk Student Import (CSV Template)" subtitle="Upload multiple students into the selected academic year in one step">
              <div className="flex flex-wrap items-center gap-3 mb-4">
                <button
                  type="button"
                  onClick={() => api.downloadFile('/students/bulk-template', 'student_bulk_import_template.csv')}
                  className={btnSecondary}
                >
                  <Download className="h-4 w-4" /> Download CSV Template
                </button>
                <label className={`${btnPrimary} cursor-pointer`}>
                  <Upload className="h-4 w-4" /> Upload Completed CSV
                  <input type="file" accept=".csv" onChange={handleBulkUpload} className="hidden" />
                </label>
              </div>
              {importResult && (
                <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 text-xs space-y-2">
                  <p className="font-semibold text-emerald-700">Imported: {importResult.imported_count} student(s)</p>
                  {importResult.errors?.length > 0 && (
                    <ul className="list-disc pl-4 text-red-600 space-y-0.5">
                      {importResult.errors.map((err, i) => <li key={i}>{err}</li>)}
                    </ul>
                  )}
                </div>
              )}
            </Card>
          )}

          {tab === 'promote' && (
            <Card title="Student Academic Promotion" subtitle="Creates new academic year enrollments while preserving all historical records intact">
              <form onSubmit={handlePromote} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="text-xs font-medium block mb-1">From Academic Year</label>
                    <select value={promoForm.from_academic_year_id} onChange={(e) => setPromoForm({ ...promoForm, from_academic_year_id: e.target.value })} className={inputCls} required>
                      <option value="">Select</option>
                      {academicYears.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-medium block mb-1">To Academic Year</label>
                    <select value={promoForm.to_academic_year_id} onChange={(e) => setPromoForm({ ...promoForm, to_academic_year_id: e.target.value })} className={inputCls} required>
                      <option value="">Select Target Year</option>
                      {academicYears.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-medium block mb-1">Target Class</label>
                    <select value={promoForm.to_class_id} onChange={(e) => { const c = classes.find((x) => x.id === e.target.value); setPromoForm({ ...promoForm, to_class_id: e.target.value, to_section_id: c?.sections?.[0]?.id || '' }); }} className={inputCls} required>
                      <option value="">Select Class</option>
                      {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-medium block mb-1">Target Section</label>
                    <select value={promoForm.to_section_id} onChange={(e) => setPromoForm({ ...promoForm, to_section_id: e.target.value })} className={inputCls} required>
                      <option value="">Select Section</option>
                      {(promoClassObj?.sections || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>
                </div>
                <div className="max-h-60 overflow-y-auto rounded border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                  {students.map((st) => (
                    <label key={st.id} className="flex items-center gap-3 px-4 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={promoForm.selectedIds.includes(st.id)}
                        onChange={(e) => {
                          setPromoForm((p) => ({
                            ...p,
                            selectedIds: e.target.checked ? [...p.selectedIds, st.id] : p.selectedIds.filter((id) => id !== st.id),
                          }));
                        }}
                      />
                      <span className="font-mono font-semibold">{st.admission_number}</span>
                      <span className="font-medium">{st.full_name}</span>
                      <span className="text-slate-500">({st.class_name} - {st.section_name})</span>
                    </label>
                  ))}
                </div>
                <button type="submit" className={btnPrimary}>
                  <ArrowUpRight className="h-4 w-4" /> Promote {promoForm.selectedIds.length} Selected Student(s)
                </button>
              </form>
            </Card>
          )}

          {tab === 'tc' && (
            <Card
              title="Transfer Certificates (TC)"
              action={hasPermission('students.write') && <button onClick={() => setTcOpen(true)} className={btnPrimary}><Plus className="h-4 w-4" /> Issue TC</button>}
            >
              <DataTable
                data={tcs}
                columns={[
                  { header: 'TC No', accessor: 'tc_number' },
                  { header: 'Student', accessor: 'student_name' },
                  { header: 'Adm No', accessor: 'admission_number' },
                  { header: 'Issue Date', accessor: 'issue_date', render: (r) => formatDateIN(r.issue_date) },
                  { header: 'Reason', accessor: 'leaving_reason' },
                  { header: 'Conduct', accessor: 'conduct' },
                  {
                    header: 'PDF',
                    render: (r) => (
                      <button onClick={() => api.downloadFile(`/students/tc/${r.id}/pdf`, `TC_${r.tc_number}.pdf`, true)} className="text-brand-700 hover:underline text-xs inline-flex items-center gap-1">
                        <FileText className="h-3.5 w-3.5" /> Print PDF
                      </button>
                    ),
                  },
                ]}
              />
            </Card>
          )}
        </>
      )}

      {/* Admit New Student Modal */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="New Student Admission & Registration" maxWidth="max-w-2xl">
        <form onSubmit={handleCreateStudent} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div><label className="text-xs font-medium block mb-1">Admission No *</label><input required value={stuForm.admission_number} onChange={(e) => setStuForm({ ...stuForm, admission_number: e.target.value })} className={inputCls} placeholder="SPS-2026-101" /></div>
            <div><label className="text-xs font-medium block mb-1">First Name *</label><input required value={stuForm.first_name} onChange={(e) => setStuForm({ ...stuForm, first_name: e.target.value })} className={inputCls} /></div>
            <div><label className="text-xs font-medium block mb-1">Last Name</label><input value={stuForm.last_name} onChange={(e) => setStuForm({ ...stuForm, last_name: e.target.value })} className={inputCls} /></div>
            <div><label className="text-xs font-medium block mb-1">Date of Birth *</label><input type="date" required value={stuForm.date_of_birth} onChange={(e) => setStuForm({ ...stuForm, date_of_birth: e.target.value })} className={inputCls} /></div>
            <div>
              <label className="text-xs font-medium block mb-1">Gender *</label>
              <select value={stuForm.gender} onChange={(e) => setStuForm({ ...stuForm, gender: e.target.value })} className={inputCls}><option>Male</option><option>Female</option><option>Other</option></select>
            </div>
            <div><label className="text-xs font-medium block mb-1">Blood Group</label><input value={stuForm.blood_group} onChange={(e) => setStuForm({ ...stuForm, blood_group: e.target.value })} className={inputCls} /></div>
            <div>
              <label className="text-xs font-medium block mb-1">Class *</label>
              <select required value={stuForm.class_id} onChange={(e) => { const c = classes.find((x) => x.id === e.target.value); setStuForm({ ...stuForm, class_id: e.target.value, section_id: c?.sections?.[0]?.id || '' }); }} className={inputCls}>
                {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Section *</label>
              <select required value={stuForm.section_id} onChange={(e) => setStuForm({ ...stuForm, section_id: e.target.value })} className={inputCls}>
                {(selectedClassObj?.sections || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div><label className="text-xs font-medium block mb-1">Roll No</label><input value={stuForm.roll_number} onChange={(e) => setStuForm({ ...stuForm, roll_number: e.target.value })} className={inputCls} /></div>
            <div><label className="text-xs font-medium block mb-1">Father / Guardian Name</label><input value={stuForm.father_name} onChange={(e) => setStuForm({ ...stuForm, father_name: e.target.value })} className={inputCls} /></div>
            <div><label className="text-xs font-medium block mb-1">Parent Phone</label><input value={stuForm.father_phone} onChange={(e) => setStuForm({ ...stuForm, father_phone: e.target.value })} className={inputCls} placeholder="+91-..." /></div>
            <div><label className="text-xs font-medium block mb-1">Admission Date *</label><input type="date" required value={stuForm.admission_date} onChange={(e) => setStuForm({ ...stuForm, admission_date: e.target.value })} className={inputCls} /></div>
          </div>
          <div><label className="text-xs font-medium block mb-1">Residential Address</label><input value={stuForm.address} onChange={(e) => setStuForm({ ...stuForm, address: e.target.value })} className={inputCls} /></div>

          {/* Automatic Student & Parent Portal Account Linking */}
          <div className="rounded-md border border-brand-200 bg-brand-50/50 dark:border-brand-900 dark:bg-brand-950/30 p-3.5 space-y-2.5 text-xs">
            <p className="font-semibold text-brand-900 dark:text-brand-200">Automatic Portal Login ID Generation &amp; Parent Linking</p>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={stuForm.create_student_account} onChange={(e) => setStuForm({ ...stuForm, create_student_account: e.target.checked })} />
              Auto-generate Student ERP Login ID (<span className="font-mono">STUxxx</span>) &amp; temporary password
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={stuForm.create_parent_account} onChange={(e) => setStuForm({ ...stuForm, create_parent_account: e.target.checked })} />
              Link Parent Account (reuses existing parent if sibling/phone matches, else creates <span className="font-mono">PARxxx</span>)
            </label>
            {stuForm.create_parent_account && existingParents.length > 0 && (
              <div>
                <label className="block text-[11px] font-medium mb-1">Reuse Existing Parent Account (for Siblings — optional)</label>
                <select value={stuForm.existing_parent_user_id} onChange={(e) => setStuForm({ ...stuForm, existing_parent_user_id: e.target.value })} className={inputCls}>
                  <option value="">Auto-match by phone/email or create new PAR account</option>
                  {existingParents.map((p) => (
                    <option key={p.user_id} value={p.user_id}>
                      {p.login_id} — {p.full_name} ({p.phone || 'no phone'}) {p.linked_children?.length ? `[Children: ${p.linked_children.join(', ')}]` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAddOpen(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>Complete Admission &amp; Link Accounts</button>
          </div>
        </form>
      </Modal>

      {/* Generated Student & Parent Credentials Modal */}
      <Modal open={!!admittedCreds} onClose={() => setAdmittedCreds(null)} title="Admission Complete — Generated ERP Credentials">
        {admittedCreds && (
          <div className="space-y-3 text-sm">
            {admittedCreds.student_account && (
              <div className="rounded border border-brand-200 bg-brand-50/70 dark:border-brand-800 dark:bg-brand-950/30 p-3.5 space-y-1">
                <p className="text-xs font-semibold text-brand-800 dark:text-brand-300 uppercase">Student Portal Account</p>
                <div className="flex justify-between"><span>Login ID</span><strong className="font-mono">{admittedCreds.student_account.login_id}</strong></div>
                <div className="flex justify-between"><span>School Code</span><strong className="font-mono">{admittedCreds.student_account.school_code}</strong></div>
                <div className="flex justify-between"><span>Temporary Password</span><strong className="font-mono text-amber-700">{admittedCreds.student_account.temporary_password}</strong></div>
              </div>
            )}
            {(admittedCreds.parent_accounts || []).map((p, idx) => (
              <div key={idx} className="rounded border border-blue-200 bg-blue-50/60 dark:border-blue-900 dark:bg-blue-950/30 p-3.5 space-y-1">
                <p className="text-xs font-semibold text-blue-800 dark:text-blue-300 uppercase">
                  Parent Portal Account {p.reused_existing_account ? '(Existing Sibling Account Linked!)' : '(Newly Generated)'}
                </p>
                <div className="flex justify-between"><span>Parent Name</span><strong>{p.full_name}</strong></div>
                <div className="flex justify-between"><span>Login ID</span><strong className="font-mono">{p.login_id}</strong></div>
                {p.temporary_password ? (
                  <div className="flex justify-between"><span>Temporary Password</span><strong className="font-mono text-amber-700">{p.temporary_password}</strong></div>
                ) : (
                  <p className="text-xs text-slate-500">Linked to existing parent account — parent can immediately see this new child in their multi-child switcher using their existing password.</p>
                )}
              </div>
            ))}
            <div className="flex justify-end"><button onClick={() => setAdmittedCreds(null)} className={btnPrimary}>Done</button></div>
          </div>
        )}
      </Modal>

      {/* New Enquiry Modal */}
      <Modal open={enqOpen} onClose={() => setEnqOpen(false)} title="Record Admission Enquiry">
        <form onSubmit={handleCreateEnquiry} className="space-y-3">
          <input required placeholder="Student Name *" value={enqForm.student_name} onChange={(e) => setEnqForm({ ...enqForm, student_name: e.target.value })} className={inputCls} />
          <input required placeholder="Parent Name *" value={enqForm.parent_name} onChange={(e) => setEnqForm({ ...enqForm, parent_name: e.target.value })} className={inputCls} />
          <input required placeholder="Phone *" value={enqForm.phone} onChange={(e) => setEnqForm({ ...enqForm, phone: e.target.value })} className={inputCls} />
          <select value={enqForm.target_class_id} onChange={(e) => setEnqForm({ ...enqForm, target_class_id: e.target.value })} className={inputCls}>
            <option value="">Target Class</option>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <textarea rows={2} placeholder="Notes" value={enqForm.notes} onChange={(e) => setEnqForm({ ...enqForm, notes: e.target.value })} className={inputCls} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEnqOpen(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>Save Enquiry</button>
          </div>
        </form>
      </Modal>

      {/* Issue TC Modal */}
      <Modal open={tcOpen} onClose={() => setTcOpen(false)} title="Issue Transfer Certificate">
        <form onSubmit={handleIssueTC} className="space-y-3">
          <select required value={tcForm.student_id} onChange={(e) => setTcForm({ ...tcForm, student_id: e.target.value })} className={inputCls}>
            <option value="">Select Student *</option>
            {students.map((s) => <option key={s.id} value={s.id}>{s.full_name} ({s.admission_number})</option>)}
          </select>
          <input required placeholder="TC Number (e.g. TC-2026-01)" value={tcForm.tc_number} onChange={(e) => setTcForm({ ...tcForm, tc_number: e.target.value })} className={inputCls} />
          <input type="date" required value={tcForm.issue_date} onChange={(e) => setTcForm({ ...tcForm, issue_date: e.target.value })} className={inputCls} />
          <input required placeholder="Reason for Leaving" value={tcForm.leaving_reason} onChange={(e) => setTcForm({ ...tcForm, leaving_reason: e.target.value })} className={inputCls} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setTcOpen(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>Issue Transfer Certificate</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
