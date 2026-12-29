import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, UserCheck, ShieldCheck, Building2, KeyRound, ArrowRight, AlertTriangle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { api } from '../../api/client';
import { btnPrimary, inputCls, Modal } from '../../components/ui/Primitives';

const DEMO_PRESETS = [
  { label: 'Platform Super Admin', id: 'superadmin@growthnest.in', code: '', tag: 'SaaS Owner' },
  { label: 'Sunrise Admin (admin@sps)', id: 'admin@sps', code: 'SPS', tag: 'CBSE · School 1' },
  { label: 'Sunrise Accountant (ACC001)', id: 'ACC001', code: 'SPS', tag: 'Fees & Receipts' },
  { label: 'Sunrise Teacher (TCH001)', id: 'TCH001', code: 'SPS', tag: 'Academics' },
  { label: 'Sunrise Parent (PAR001)', id: 'PAR001', code: 'SPS', tag: '2 Children Portal' },
  { label: 'Sunrise Student (STU001)', id: 'STU001', code: 'SPS', tag: 'Student Portal' },
  { label: 'Oxford Admin (admin@ois)', id: 'admin@ois', code: 'OIS', tag: 'ICSE · School 2' },
];

export default function LoginPage() {
  const { login, verifyMfa, refreshMe } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [identifier, setIdentifier] = useState('admin@sps');
  const [password, setPassword] = useState('Admin@123');
  const [schoolCode, setSchoolCode] = useState('SPS');
  const [loading, setLoading] = useState(false);

  const [mfaChallenge, setMfaChallenge] = useState(null);
  const [mfaCode, setMfaCode] = useState('');

  // First-login mandatory temporary password change
  const [forceChangeMode, setForceChangeMode] = useState(false);
  const [pendingMe, setPendingMe] = useState(null);
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');

  const [resetOpen, setResetOpen] = useState(false);
  const [resetIdent, setResetIdent] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newResetPassword, setNewResetPassword] = useState('');

  const redirectAfterLogin = (me) => {
    const role = me?.user?.role;
    if (role === 'platform_super_admin') navigate('/platform');
    else if (role === 'parent') navigate('/parent-portal');
    else if (role === 'student') navigate('/student-portal');
    else navigate('/dashboard');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await login(identifier, password, schoolCode);
      if (res.mfa_required) {
        setMfaChallenge(res.challenge_token);
        toast.info('Enter the 6-digit authenticator code to complete sign in.');
      } else if (res.must_change_password) {
        setPendingMe(res.me);
        setForceChangeMode(true);
        toast.info('Temporary password detected. Please set your permanent password to continue.');
      } else {
        toast.success('Signed in securely');
        redirectAfterLogin(res.me);
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleForceChangeSubmit = async (e) => {
    e.preventDefault();
    if (newPwd !== confirmPwd) {
      toast.error('Passwords do not match');
      return;
    }
    setLoading(true);
    try {
      await api.post('/auth/change-password', {
        current_password: password,
        new_password: newPwd,
      });
      const updatedMe = await refreshMe();
      toast.success('Password updated! Redirecting to your dashboard...');
      redirectAfterLogin(updatedMe || pendingMe);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleMfaSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await verifyMfa(mfaChallenge, mfaCode);
      if (res.me?.user?.must_change_password) {
        setMfaChallenge(null);
        setPendingMe(res.me);
        setForceChangeMode(true);
      } else {
        toast.success('MFA verified');
        redirectAfterLogin(res.me);
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRequestReset = async () => {
    try {
      const res = await api.post('/auth/password-reset/request', { identifier: resetIdent });
      toast.info(res.message);
      if (res.dev_reset_token) setResetToken(res.dev_reset_token);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleConfirmReset = async (e) => {
    e.preventDefault();
    try {
      await api.post('/auth/password-reset/confirm', { token: resetToken, new_password: newResetPassword });
      toast.success('Password updated! You can now sign in.');
      setResetOpen(false);
      setResetToken('');
      setNewResetPassword('');
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50 dark:bg-slate-950">
      {/* Left Brand Panel */}
      <div className="lg:w-5/12 bg-navy-900 text-white p-8 lg:p-12 flex flex-col justify-between border-r border-slate-800">
        <div>
          <div className="flex items-center gap-3.5">
            <img
              src="/growthnest-logo.jpg"
              alt="GrowthNest Logo"
              className="h-12 w-12 rounded-lg bg-white p-1 object-contain shadow"
            />
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white">School ERP by GrowthNest</h1>
              <p className="text-xs text-gold-300 font-medium">Multi-School Enterprise SaaS for Indian Institutions</p>
            </div>
          </div>

          <div className="mt-12 space-y-5">
            <h2 className="text-2xl font-semibold leading-snug text-white">
              One centralized login for Super Admins, Schools, Teachers, Accountants, Parents &amp; Students.
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Sign in with your auto-generated ERP Login ID (like <code className="text-gold-300">admin@sps</code>,{' '}
              <code className="text-gold-300">TCH001</code>, <code className="text-gold-300">ACC001</code>,{' '}
              <code className="text-gold-300">PAR001</code>, <code className="text-gold-300">STU001</code>) or registered email — no Gmail account required.
            </p>
            <div className="grid grid-cols-2 gap-3 pt-4">
              {[
                ['Multi-School Isolation', 'Tenant-scoped DB & RLS'],
                ['Auto ERP Login IDs', 'ACC001 · TCH001 · PAR001'],
                ['Granular RBAC', 'Backend & UI enforced'],
                ['White-Label Receipts', 'Your school logo & letterhead'],
              ].map(([t, d]) => (
                <div key={t} className="rounded-md border border-slate-800 bg-slate-900/60 p-3">
                  <p className="text-xs font-semibold text-gold-300">{t}</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">{d}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-500 mt-8">
          © {new Date().getFullYear()} GrowthNest Technologies. Commercial Multi-Tenant School ERP Platform.
        </p>
      </div>

      {/* Right Sign-In Panel */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 shadow-sm">
            {forceChangeMode ? (
              <form onSubmit={handleForceChangeSubmit} className="space-y-4">
                <div className="flex items-start gap-2.5 rounded-md border border-amber-200 bg-amber-50 dark:border-amber-900/50 dark:bg-amber-950/40 p-3 text-xs text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">First-Login Security Check</p>
                    <p className="mt-0.5">You signed in using a temporary password. Set a new permanent password (minimum 8 characters) to unlock your workspace.</p>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">New Permanent Password *</label>
                  <input type="password" required minLength={8} value={newPwd} onChange={(e) => setNewPwd(e.target.value)} className={inputCls} placeholder="Minimum 8 characters" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Confirm New Password *</label>
                  <input type="password" required minLength={8} value={confirmPwd} onChange={(e) => setConfirmPwd(e.target.value)} className={inputCls} placeholder="Re-enter password" />
                </div>
                <button type="submit" disabled={loading} className={`${btnPrimary} w-full py-2.5`}>
                  {loading ? 'Updating Password...' : 'Save Password & Enter Dashboard'}
                </button>
              </form>
            ) : !mfaChallenge ? (
              <>
                <div className="mb-6">
                  <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Sign in to your workspace</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Enter your internal ERP Login ID (e.g. TCH001, ACC001, PAR001, STU001, admin@sps) or Email.
                  </p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Login ID or Email
                    </label>
                    <div className="relative">
                      <UserCheck className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        className={`${inputCls} pl-9`}
                        placeholder="TCH001, admin@sps, or email"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Password</label>
                      <button
                        type="button"
                        onClick={() => setResetOpen(true)}
                        className="text-xs font-medium text-brand-700 hover:underline dark:text-brand-400"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className={`${inputCls} pl-9`}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      School Code <span className="text-slate-400 font-normal">(required for short IDs like TCH001 across schools)</span>
                    </label>
                    <div className="relative">
                      <Building2 className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={schoolCode}
                        onChange={(e) => setSchoolCode(e.target.value.toUpperCase())}
                        className={`${inputCls} pl-9 uppercase`}
                        placeholder="e.g. SPS or OIS (leave blank for Super Admin)"
                      />
                    </div>
                  </div>

                  <button type="submit" disabled={loading} className={`${btnPrimary} w-full py-2.5`}>
                    {loading ? 'Authenticating...' : 'Sign In'}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>

                {/* Quick Demo Account Selector */}
                <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between mb-2.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Demo Environment Quick Fill
                    </span>
                    <span className="text-[11px] text-slate-400">Password: Admin@123</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {DEMO_PRESETS.map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => {
                          setIdentifier(p.id);
                          setPassword('Admin@123');
                          setSchoolCode(p.code);
                        }}
                        className="flex flex-col text-left rounded border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 hover:border-brand-600 hover:bg-brand-50/50 dark:hover:bg-slate-800 transition-colors"
                      >
                        <span className="text-xs font-medium text-slate-800 dark:text-slate-200">{p.label}</span>
                        <span className="text-[10px] text-slate-500">{p.tag}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <form onSubmit={handleMfaSubmit} className="space-y-4">
                <div className="flex items-center gap-2 text-brand-700">
                  <ShieldCheck className="h-5 w-5" />
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">Two-Factor Verification</h2>
                </div>
                <p className="text-xs text-slate-500">Enter the 6-digit code from your authenticator app.</p>
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  className={`${inputCls} text-center tracking-[0.4em] text-lg font-semibold`}
                  placeholder="000000"
                />
                <div className="flex gap-2">
                  <button type="button" onClick={() => setMfaChallenge(null)} className="flex-1 rounded-md border border-slate-200 py-2 text-sm">
                    Back
                  </button>
                  <button type="submit" disabled={loading} className={`${btnPrimary} flex-1`}>
                    Verify &amp; Sign In
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>

      {/* Password Reset Modal */}
      <Modal open={resetOpen} onClose={() => setResetOpen(false)} title="Reset Password">
        <div className="space-y-4">
          <div className="flex gap-2">
            <input
              type="text"
              value={resetIdent}
              onChange={(e) => setResetIdent(e.target.value)}
              placeholder="Enter Login ID or registered email"
              className={inputCls}
            />
            <button type="button" onClick={handleRequestReset} className={`${btnPrimary} shrink-0`}>
              <KeyRound className="h-4 w-4" /> Generate Token
            </button>
          </div>
          {resetToken && (
            <form onSubmit={handleConfirmReset} className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <p className="text-xs text-slate-500">Development Reset Token generated (configure SMTP in Production for email dispatch):</p>
              <input type="text" value={resetToken} onChange={(e) => setResetToken(e.target.value)} className={inputCls} required />
              <input
                type="password"
                value={newResetPassword}
                onChange={(e) => setNewResetPassword(e.target.value)}
                placeholder="New password (min 8 chars)"
                className={inputCls}
                minLength={8}
                required
              />
              <button type="submit" className={`${btnPrimary} w-full`}>
                Confirm Password Reset
              </button>
            </form>
          )}
        </div>
      </Modal>
    </div>
  );
}
