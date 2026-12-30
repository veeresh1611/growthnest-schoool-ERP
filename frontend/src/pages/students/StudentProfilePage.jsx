import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, IdCard, ShieldAlert, Receipt, Upload } from 'lucide-react';
import { api } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { formatDateIN, formatINR } from '../../utils/format';
import {
  Card,
  LoadingSpinner,
  PageHeader,
  StatusBadge,
  Tabs,
  btnPrimary,
  btnSecondary,
  inputCls,
} from '../../components/ui/Primitives';
import FeeReceiptModal from '../../components/print/FeeReceiptModal';

export default function StudentProfilePage() {
  const { studentId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [tab, setTab] = useState('overview');
  const [profile, setProfile] = useState(null);
  const [medical, setMedical] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeReceipt, setActiveReceipt] = useState(null);

  const load = async () => {
    setLoading(true);
    try {
      const p = await api.get(`/students/${studentId}/profile`);
      setProfile(p);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [studentId]);

  useEffect(() => {
    if (tab === 'medical' && profile?.can_view_medical && !medical) {
      api.get(`/students/${studentId}/medical`).then(setMedical).catch((err) => toast.error(err.message));
    }
  }, [tab, profile, studentId]);

  const saveMedical = async (e) => {
    e.preventDefault();
    try {
      await api.put(`/students/${studentId}/medical`, medical);
      toast.success('Restricted medical record saved & audited');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const uploadDoc = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      await api.upload(`/students/${studentId}/documents?document_type=Certificate&title=${encodeURIComponent(file.name)}`, fd);
      toast.success('Document uploaded to private storage');
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  if (loading || !profile) return <LoadingSpinner label="Loading 360° student profile..." />;
  const st = profile.student;

  const tabs = [
    { id: 'overview', label: 'Personal & Family' },
    { id: 'academics', label: `Academic History (${profile.academic_history.length})` },
    { id: 'attendance', label: `Attendance (${profile.attendance_summary.attendance_percent}%)` },
    ...(profile.can_view_fees ? [{ id: 'fees', label: `Fees & Receipts (${profile.fee_payments.length})` }] : []),
    { id: 'exams', label: `Exams (${profile.exam_results.length})` },
    { id: 'docs', label: `Documents (${profile.documents.length})` },
    ...(profile.can_view_medical ? [{ id: 'medical', label: 'Medical (Restricted)' }] : []),
  ];

  return (
    <div>
      <PageHeader
        title={st.full_name}
        subtitle={`Admission No: ${st.admission_number} · DOB: ${st.dob_display} · Status: ${st.status.toUpperCase()}`}
        actions={
          <>
            <button onClick={() => navigate('/students')} className={btnSecondary}><ArrowLeft className="h-4 w-4" /> Directory</button>
            <button onClick={() => api.downloadFile(`/students/${st.id}/id-card/pdf`, `ID_${st.admission_number}.pdf`, true)} className={btnPrimary}>
              <IdCard className="h-4 w-4" /> Print ID Card
            </button>
          </>
        }
      />

      <Tabs active={tab} onChange={setTab} tabs={tabs} />

      {tab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <Card title="Student Information">
            <dl className="grid grid-cols-2 gap-3 text-xs">
              {[
                ['Admission No', st.admission_number],
                ['Admission Date', formatDateIN(st.admission_date)],
                ['Gender', st.gender],
                ['Blood Group', st.blood_group || '-'],
                ['Previous School', st.previous_school_name || '-'],
                ['Address', [st.address, st.city, st.state, st.pincode].filter(Boolean).join(', ') || '-'],
              ].map(([k, v]) => (
                <div key={k}><dt className="text-slate-500">{k}</dt><dd className="font-medium text-slate-900 dark:text-white mt-0.5">{v}</dd></div>
              ))}
            </dl>
          </Card>
          <Card title="Parent / Guardian & Emergency Contact">
            <dl className="grid grid-cols-2 gap-3 text-xs">
              {[
                ['Father Name', st.father_name || '-'],
                ['Father Phone', st.father_phone || '-'],
                ['Mother Name', st.mother_name || '-'],
                ['Parent Email', st.parent_email || '-'],
                ['Emergency Contact', st.emergency_contact_name || '-'],
                ['Emergency Phone', st.emergency_contact_phone || '-'],
              ].map(([k, v]) => (
                <div key={k}><dt className="text-slate-500">{k}</dt><dd className="font-medium text-slate-900 dark:text-white mt-0.5">{v}</dd></div>
              ))}
            </dl>
          </Card>
        </div>
      )}

      {tab === 'academics' && (
        <Card title="Historical Academic Enrollments" subtitle="Preserved across promotions">
          <div className="space-y-2">
            {profile.academic_history.map((h) => (
              <div key={h.id} className="flex items-center justify-between rounded border border-slate-200 dark:border-slate-800 p-3 text-sm">
                <div>
                  <p className="font-semibold">AY {h.academic_year} — {h.class_name} (Section {h.section_name})</p>
                  <p className="text-xs text-slate-500">Roll No: {h.roll_number || '-'}</p>
                </div>
                <StatusBadge status={h.status} />
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === 'attendance' && (
        <Card title={`Attendance Summary (${profile.attendance_summary.attendance_percent}%)`} subtitle={`${profile.attendance_summary.present_days} present out of ${profile.attendance_summary.total_days} recorded days`}>
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2">
            {profile.attendance_summary.recent.map((a, idx) => (
              <div key={idx} className="rounded border border-slate-200 dark:border-slate-800 p-2.5 text-xs flex items-center justify-between">
                <span className="tabular-nums">{formatDateIN(a.date)}</span>
                <StatusBadge status={a.status} />
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === 'fees' && (
        <div className="space-y-5">
          <Card title="Fee Accounts">
            {profile.fee_accounts.map((a) => (
              <div key={a.id} className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs border-b border-slate-100 dark:border-slate-800 py-2.5 last:border-0">
                <div><span className="text-slate-500 block">Academic Year</span><strong>{a.academic_year}</strong></div>
                <div><span className="text-slate-500 block">Total Fee</span><strong className="tabular-nums">{formatINR(a.total_fee)}</strong></div>
                <div><span className="text-slate-500 block">Paid</span><strong className="text-emerald-700 tabular-nums">{formatINR(a.paid_amount)}</strong></div>
                <div><span className="text-slate-500 block">Balance</span><strong className="text-red-600 tabular-nums">{formatINR(a.balance_amount)}</strong></div>
                <div><StatusBadge status={a.status} /></div>
              </div>
            ))}
          </Card>
          <Card title="Payment Receipts">
            <div className="space-y-2">
              {profile.fee_payments.map((p) => (
                <div key={p.id} className="flex items-center justify-between rounded border border-slate-200 dark:border-slate-800 p-3 text-sm">
                  <div>
                    <p className="font-mono font-semibold text-xs">{p.receipt_number}</p>
                    <p className="text-xs text-slate-500">{formatDateIN(p.payment_date)} · {p.payment_mode.toUpperCase()}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-semibold tabular-nums">{formatINR(p.amount)}</span>
                    <button onClick={async () => setActiveReceipt(await api.get(`/fees/receipts/${p.id}`))} className={btnSecondary}>
                      <Receipt className="h-3.5 w-3.5" /> Print Receipt
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {tab === 'exams' && (
        <Card title="Examination Results">
          <div className="space-y-2">
            {profile.exam_results.map((r, i) => (
              <div key={i} className="flex items-center justify-between rounded border border-slate-200 dark:border-slate-800 p-3 text-sm">
                <div>
                  <p className="font-semibold">{r.examination_name}</p>
                  <p className="text-xs text-slate-500 tabular-nums">{r.total_obtained} / {r.total_max} ({r.percentage}%) · Grade {r.grade}</p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={r.result_status} />
                  <button onClick={() => api.downloadFile(`/exams/${r.examination_id}/report-card/${st.id}/pdf`, `ReportCard_${st.admission_number}.pdf`, true)} className={btnSecondary}>
                    Report Card PDF
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === 'docs' && (
        <Card
          title="Uploaded Student Documents"
          action={
            <label className={`${btnPrimary} cursor-pointer`}>
              <Upload className="h-4 w-4" /> Upload Document
              <input type="file" onChange={uploadDoc} className="hidden" />
            </label>
          }
        >
          <div className="space-y-2">
            {profile.documents.map((d) => (
              <div key={d.id} className="flex items-center justify-between rounded border border-slate-200 dark:border-slate-800 p-3 text-xs">
                <div><p className="font-semibold">{d.title}</p><p className="text-slate-500">{d.document_type}</p></div>
                <button onClick={() => api.downloadFile(d.file_url, d.title, true)} className="text-brand-700 hover:underline font-medium">View File</button>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === 'medical' && medical && (
        <Card title="Restricted Medical & Special Support Record" subtitle="All views and edits are recorded in the school audit trail">
          <div className="mb-4 flex items-center gap-2 rounded border border-amber-200 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-300">
            <ShieldAlert className="h-4 w-4 shrink-0" /> Confidential health information — visible only to authorized administrators.
          </div>
          <form onSubmit={saveMedical} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><label className="text-xs font-medium block mb-1">Allergies</label><input value={medical.allergies || ''} onChange={(e) => setMedical({ ...medical, allergies: e.target.value })} className={inputCls} /></div>
            <div><label className="text-xs font-medium block mb-1">Chronic Conditions</label><input value={medical.chronic_conditions || ''} onChange={(e) => setMedical({ ...medical, chronic_conditions: e.target.value })} className={inputCls} /></div>
            <div><label className="text-xs font-medium block mb-1">Medications</label><input value={medical.medications || ''} onChange={(e) => setMedical({ ...medical, medications: e.target.value })} className={inputCls} /></div>
            <div><label className="text-xs font-medium block mb-1">Special Support Needs</label><input value={medical.special_support_needs || ''} onChange={(e) => setMedical({ ...medical, special_support_needs: e.target.value })} className={inputCls} /></div>
            <div><label className="text-xs font-medium block mb-1">Doctor Name</label><input value={medical.doctor_name || ''} onChange={(e) => setMedical({ ...medical, doctor_name: e.target.value })} className={inputCls} /></div>
            <div><label className="text-xs font-medium block mb-1">Doctor Phone</label><input value={medical.doctor_phone || ''} onChange={(e) => setMedical({ ...medical, doctor_phone: e.target.value })} className={inputCls} /></div>
            <div className="sm:col-span-2 flex justify-end"><button type="submit" className={btnPrimary}>Save Confidential Record</button></div>
          </form>
        </Card>
      )}

      <FeeReceiptModal receipt={activeReceipt} onClose={() => setActiveReceipt(null)} />
    </div>
  );
}
