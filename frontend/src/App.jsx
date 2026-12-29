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
import TeachersPage from './pages/teachers/TeachersPage';
import AttendancePage from './pages/attendance/AttendancePage';
import FeesPage from './pages/fees/FeesPage';
import ExamsPage from './pages/exams/ExamsPage';
import ParentPortalPage from './pages/portals/ParentPortalPage';
import StudentPortalPage from './pages/portals/StudentPortalPage';
import TimetablePage from './pages/operations/TimetablePage';
import CommunicationPage from './pages/operations/CommunicationPage';
import LibraryPage from './pages/operations/LibraryPage';
import TransportPage from './pages/operations/TransportPage';
import HRPage from './pages/operations/HRPage';
import InventoryPage from './pages/operations/InventoryPage';
import NotificationsPage from './pages/operations/NotificationsPage';
import ReportsPage from './pages/reports/ReportsPage';
import SchoolSettingsPage from './pages/settings/SchoolSettingsPage';
import UserManagementPage from './pages/users/UserManagementPage';

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <LoadingSpinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === 'platform_super_admin') return <Navigate to="/platform" replace />;
  if (user.role === 'parent') return <Navigate to="/parent-portal" replace />;
  if (user.role === 'student') return <Navigate to="/student-portal" replace />;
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
                <Route path="/academics" element={<AcademicsPage />} />
                <Route path="/teachers" element={<TeachersPage />} />
                <Route path="/attendance" element={<AttendancePage />} />
                <Route path="/fees" element={<FeesPage />} />
                <Route path="/exams" element={<ExamsPage />} />
                <Route path="/timetable" element={<TimetablePage />} />
                <Route path="/communication" element={<CommunicationPage />} />
                <Route path="/library" element={<LibraryPage />} />
                <Route path="/transport" element={<TransportPage />} />
                <Route path="/hr" element={<HRPage />} />
                <Route path="/inventory" element={<InventoryPage />} />
                <Route path="/reports" element={<ReportsPage />} />
                <Route path="/users" element={<UserManagementPage />} />
                <Route path="/settings" element={<SchoolSettingsPage />} />
                <Route path="/parent-portal" element={<ParentPortalPage />} />
                <Route path="/student-portal" element={<StudentPortalPage />} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
