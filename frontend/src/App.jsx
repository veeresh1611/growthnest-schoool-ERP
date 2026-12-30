import React, { useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { api } from './api/client';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider, useToast } from './context/ToastContext';
import { LoadingSpinner, btnPrimary, inputCls } from './components/ui/Primitives';
import AppShell from './components/layout/AppShell';
import LoginPage from './pages/auth/LoginPage';
import PlatformAdminPage from './pages/platform/PlatformAdminPage';
import MainDashboardPage from './pages/dashboard/MainDashboardPage';
import StudentsPage from './pages/students/StudentsPage';
import StudentProfilePage from './pages/students/StudentProfilePage';
import AcademicsPage from './pages/academics/AcademicsPage';
import StaffHRPage from './pages/staff/StaffHRPage';
import AttendancePage from './pages/attendance/AttendancePage';
import FeesPage from './pages/fees/FeesPage';
import ExamsPage from './pages/exams/ExamsPage';
import NotificationsPage from './pages/operations/NotificationsPage';
import ReportsPage from './pages/reports/ReportsPage';
import SchoolSettingsPage from './pages/settings/SchoolSettingsPage';

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <LoadingSpinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === 'platform_super_admin') return <Navigate to="/platform" replace />;
  return <Navigate to="/dashboard" replace />;
}

function FirstLoginPasswordGate() {
  const { user, refreshMe, logout } = useAuth();
  const toast = useToast();
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [conf, setConf] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (next !== conf) return toast.error('New passwords do not match');
    setSaving(true);
    try {
      await api.post('/auth/change-password', { current_password: cur, new_password: next });
      toast.success('Password updated! Welcome to School ERP by GrowthNest.');
      await refreshMe();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4">
      <div className="w-full max-w-md rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-md space-y-4">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Change Temporary Password</h2>
        <p className="text-xs text-slate-500">
          Signed in as <strong>{user?.full_name}</strong> ({user?.login_id}). For security, you must set a permanent password before accessing your workspace.
        </p>
        <form onSubmit={submit} className="space-y-3">
          <input type="password" required placeholder="Temporary Password" value={cur} onChange={(e) => setCur(e.target.value)} className={inputCls} />
          <input type="password" required minLength={8} placeholder="New Password (min 8 chars)" value={next} onChange={(e) => setNext(e.target.value)} className={inputCls} />
          <input type="password" required minLength={8} placeholder="Confirm New Password" value={conf} onChange={(e) => setConf(e.target.value)} className={inputCls} />
          <div className="flex gap-2">
            <button type="button" onClick={logout} className="rounded-md border border-slate-200 px-3 py-2 text-xs">Sign Out</button>
            <button type="submit" disabled={saving} className={`${btnPrimary} flex-1`}>{saving ? 'Saving...' : 'Update Password'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ProtectedShell() {
  const { user, loading } = useAuth();
  if (loading) return <div className="min-h-screen flex items-center justify-center"><LoadingSpinner label="Restoring secure session..." /></div>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.must_change_password) return <FirstLoginPasswordGate />;
  return <AppShell />;
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/" element={<HomeRedirect />} />
              <Route element={<ProtectedShell />}>
                <Route path="/platform" element={<PlatformAdminPage />} />
                <Route path="/dashboard" element={<MainDashboardPage />} />
                <Route path="/notifications" element={<NotificationsPage />} />
                <Route path="/students" element={<StudentsPage />} />
                <Route path="/students/:studentId" element={<StudentProfilePage />} />
                <Route path="/staff" element={<StaffHRPage />} />
                <Route path="/teachers" element={<Navigate to="/staff" replace />} />
                <Route path="/hr" element={<Navigate to="/staff" replace />} />
                <Route path="/academics" element={<AcademicsPage />} />
                <Route path="/timetable" element={<Navigate to="/academics?tab=timetable" replace />} />
                <Route path="/attendance" element={<AttendancePage />} />
                <Route path="/fees" element={<FeesPage />} />
                <Route path="/exams" element={<ExamsPage />} />
                <Route path="/reports" element={<ReportsPage />} />
                <Route path="/settings" element={<SchoolSettingsPage />} />
                <Route path="/users" element={<Navigate to="/settings?tab=users" replace />} />
                <Route path="/communication" element={<Navigate to="/settings?tab=communication" replace />} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
