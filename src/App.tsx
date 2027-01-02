import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { ErrorState, LoadingState } from "@/components/shared/States";
import { Button } from "@/components/ui/button";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { AcademicsPage } from "@/pages/admin/AcademicsPage";
import { AdminOverviewPage } from "@/pages/admin/AdminOverviewPage";
import { FeesPage } from "@/pages/admin/FeesPage";
import { SchoolSettingsPage } from "@/pages/admin/SchoolSettingsPage";
import { StaffPage } from "@/pages/admin/StaffPage";
import { StudentsPage } from "@/pages/admin/StudentsPage";
import { LoginPage } from "@/pages/auth/LoginPage";
import { SuspendedPage } from "@/pages/auth/SuspendedPage";
import { OnboardSchoolPage } from "@/pages/platform/OnboardSchoolPage";
import { PaymentsPage } from "@/pages/platform/PaymentsPage";
import { PlansPage } from "@/pages/platform/PlansPage";
import { PlatformDashboardPage } from "@/pages/platform/PlatformDashboardPage";
import { SchoolsPage } from "@/pages/platform/SchoolsPage";
import {
  PortalAttendancePage,
  PortalFeesPage,
  PortalOverviewPage,
  PortalResultsPage,
} from "@/pages/portal/PortalPages";
import { AttendancePage } from "@/pages/shared/AttendancePage";
import { ExamsPage } from "@/pages/shared/ExamsPage";
import { NoticesPage } from "@/pages/shared/NoticesPage";
import { TeacherClassesPage } from "@/pages/teacher/TeacherClassesPage";
import type { ModuleKey, UserRole } from "@/types/database";

function getHomePath(role: UserRole): string {
  switch (role) {
    case "platform_owner":
      return "/platform";
    case "school_admin":
      return "/admin";
    case "teacher":
      return "/teacher";
    case "parent":
    case "student":
      return "/portal";
  }
}

function RequireRole({
  roles,
  module,
  children,
}: {
  roles: UserRole[];
  module?: ModuleKey;
  children: React.ReactNode;
}) {
  const { userContext, hasModule } = useAuth();
  if (!userContext) return <Navigate to="/login" replace />;

  if (!roles.includes(userContext.profile.role)) {
    return <Navigate to={getHomePath(userContext.profile.role)} replace />;
  }

  if (module && !hasModule(module)) {
    return (
      <ErrorState
        title="Module not enabled on your plan"
        message={`The "${module}" module is not included in your current GrowthNest subscription plan.`}
      />
    );
  }

  return <>{children}</>;
}

function AppRoutes() {
  const { session, userContext, loading, error, isSuspended, signOut, refreshContext } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAFAF7] flex items-center justify-center">
        <LoadingState label="Loading School ERP by GrowthNest..." />
      </div>
    );
  }

  if (!session) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  if (error || !userContext) {
    return (
      <div className="min-h-screen bg-[#FAFAF7] flex items-center justify-center p-4">
        <div className="max-w-md w-full space-y-4">
          <ErrorState
            title="Unable to load workspace"
            message={error ?? "No profile found for this account."}
            onRetry={() => void refreshContext()}
          />
          <div className="text-center">
            <Button variant="outline" onClick={() => void signOut()}>
              Sign out
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (isSuspended) {
    return <SuspendedPage />;
  }

  const homePath = getHomePath(userContext.profile.role);

  return (
    <Routes>
      <Route path="/login" element={<Navigate to={homePath} replace />} />
      <Route element={<AppLayout />}>
        {/* Platform Owner */}
        <Route
          path="/platform"
          element={
            <RequireRole roles={["platform_owner"]}>
              <PlatformDashboardPage />
            </RequireRole>
          }
        />
        <Route
          path="/platform/schools"
          element={
            <RequireRole roles={["platform_owner"]}>
              <SchoolsPage />
            </RequireRole>
          }
        />
        <Route
          path="/platform/onboard"
          element={
            <RequireRole roles={["platform_owner"]}>
              <OnboardSchoolPage />
            </RequireRole>
          }
        />
        <Route
          path="/platform/plans"
          element={
            <RequireRole roles={["platform_owner"]}>
              <PlansPage />
            </RequireRole>
          }
        />
        <Route
          path="/platform/payments"
          element={
            <RequireRole roles={["platform_owner"]}>
              <PaymentsPage />
            </RequireRole>
          }
        />

        {/* School Admin */}
        <Route
          path="/admin"
          element={
            <RequireRole roles={["school_admin"]}>
              <AdminOverviewPage />
            </RequireRole>
          }
        />
        <Route
          path="/admin/students"
          element={
            <RequireRole roles={["school_admin"]} module="students">
              <StudentsPage />
            </RequireRole>
          }
        />
        <Route
          path="/admin/staff"
          element={
            <RequireRole roles={["school_admin"]} module="staff">
              <StaffPage />
            </RequireRole>
          }
        />
        <Route
          path="/admin/academics"
          element={
            <RequireRole roles={["school_admin"]} module="academics">
              <AcademicsPage />
            </RequireRole>
          }
        />
        <Route
          path="/admin/attendance"
          element={
            <RequireRole roles={["school_admin"]} module="attendance">
              <AttendancePage />
            </RequireRole>
          }
        />
        <Route
          path="/admin/fees"
          element={
            <RequireRole roles={["school_admin"]} module="fees">
              <FeesPage />
            </RequireRole>
          }
        />
        <Route
          path="/admin/exams"
          element={
            <RequireRole roles={["school_admin"]} module="exams">
              <ExamsPage />
            </RequireRole>
          }
        />
        <Route
          path="/admin/notices"
          element={
            <RequireRole roles={["school_admin"]} module="notices">
              <NoticesPage />
            </RequireRole>
          }
        />
        <Route
          path="/admin/settings"
          element={
            <RequireRole roles={["school_admin"]}>
              <SchoolSettingsPage />
            </RequireRole>
          }
        />

        {/* Teacher */}
        <Route
          path="/teacher"
          element={
            <RequireRole roles={["teacher"]}>
              <TeacherClassesPage />
            </RequireRole>
          }
        />
        <Route
          path="/teacher/attendance"
          element={
            <RequireRole roles={["teacher"]} module="attendance">
              <AttendancePage />
            </RequireRole>
          }
        />
        <Route
          path="/teacher/marks"
          element={
            <RequireRole roles={["teacher"]} module="exams">
              <ExamsPage teacherMode />
            </RequireRole>
          }
        />
        <Route
          path="/teacher/notices"
          element={
            <RequireRole roles={["teacher"]} module="notices">
              <NoticesPage />
            </RequireRole>
          }
        />

        {/* Parent / Student (Read-Only) */}
        <Route
          path="/portal"
          element={
            <RequireRole roles={["parent", "student"]}>
              <PortalOverviewPage />
            </RequireRole>
          }
        />
        <Route
          path="/portal/attendance"
          element={
            <RequireRole roles={["parent", "student"]} module="attendance">
              <PortalAttendancePage />
            </RequireRole>
          }
        />
        <Route
          path="/portal/fees"
          element={
            <RequireRole roles={["parent", "student"]} module="fees">
              <PortalFeesPage />
            </RequireRole>
          }
        />
        <Route
          path="/portal/results"
          element={
            <RequireRole roles={["parent", "student"]} module="exams">
              <PortalResultsPage />
            </RequireRole>
          }
        />
        <Route
          path="/portal/notices"
          element={
            <RequireRole roles={["parent", "student"]} module="notices">
              <NoticesPage />
            </RequireRole>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to={homePath} replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}
