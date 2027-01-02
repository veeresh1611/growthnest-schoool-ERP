import React, { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import {
  AlertTriangle,
  Bell,
  BookOpen,
  Building2,
  CalendarCheck,
  CreditCard,
  FileSpreadsheet,
  GraduationCap,
  Layers,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  PlusCircle,
  Receipt,
  Settings,
  Users,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/shared/States";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { cn, formatDate } from "@/lib/utils";
import type { ModuleKey, UserRole } from "@/types/database";

interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  module?: ModuleKey;
  end?: boolean;
}

const ROLE_LABELS: Record<UserRole, string> = {
  platform_owner: "Platform Owner",
  school_admin: "School Admin",
  teacher: "Teacher",
  parent: "Parent",
  student: "Student",
};

function getNavItems(role: UserRole): NavItem[] {
  switch (role) {
    case "platform_owner":
      return [
        { label: "Dashboard", to: "/platform", icon: LayoutDashboard, end: true },
        { label: "Schools", to: "/platform/schools", icon: Building2 },
        { label: "Onboard School", to: "/platform/onboard", icon: PlusCircle },
        { label: "Plans", to: "/platform/plans", icon: Layers },
        { label: "Payments & Invoices", to: "/platform/payments", icon: Receipt },
      ];
    case "school_admin":
      return [
        { label: "Overview", to: "/admin", icon: LayoutDashboard, end: true },
        { label: "Students", to: "/admin/students", icon: GraduationCap, module: "students" },
        { label: "Staff", to: "/admin/staff", icon: Users, module: "staff" },
        { label: "Classes & Subjects", to: "/admin/academics", icon: BookOpen, module: "academics" },
        { label: "Attendance", to: "/admin/attendance", icon: CalendarCheck, module: "attendance" },
        { label: "Fees & Receipts", to: "/admin/fees", icon: CreditCard, module: "fees" },
        { label: "Exams & Reports", to: "/admin/exams", icon: FileSpreadsheet, module: "exams" },
        { label: "Notices", to: "/admin/notices", icon: Bell, module: "notices" },
        { label: "School Settings", to: "/admin/settings", icon: Settings },
      ];
    case "teacher":
      return [
        { label: "My Classes", to: "/teacher", icon: BookOpen, end: true },
        { label: "Attendance", to: "/teacher/attendance", icon: CalendarCheck, module: "attendance" },
        { label: "Enter Marks", to: "/teacher/marks", icon: FileSpreadsheet, module: "exams" },
        { label: "Notices", to: "/teacher/notices", icon: Bell, module: "notices" },
      ];
    case "parent":
    case "student":
      return [
        { label: "Overview", to: "/portal", icon: LayoutDashboard, end: true },
        { label: "Attendance", to: "/portal/attendance", icon: CalendarCheck, module: "attendance" },
        { label: "Fees", to: "/portal/fees", icon: CreditCard, module: "fees" },
        { label: "Results", to: "/portal/results", icon: FileSpreadsheet, module: "exams" },
        { label: "Notices", to: "/portal/notices", icon: Bell, module: "notices" },
      ];
  }
}

export function AppLayout() {
  const { userContext, signOut, hasModule, isReadOnly } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  if (!userContext) return null;

  const { profile, school, subscription, plan, access_state } = userContext;
  const navItems = getNavItems(profile.role).filter(
    (item) => !item.module || hasModule(item.module)
  );

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#05190F] text-white">
      {/* Brand header — logo placed on a white tile on dark background */}
      <div className="flex items-center justify-between px-5 py-5 border-b border-white/10">
        <div className="flex items-center gap-3 min-w-0">
          <BrandLogo onDark size="sm" />
          <div className="min-w-0">
            <p className="text-sm font-bold tracking-tight text-white truncate">School ERP</p>
            <p className="text-[11px] font-medium text-[#E9B23C] truncate">by GrowthNest</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden rounded-lg p-1.5 text-white/70 hover:bg-white/10 hover:text-white"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* School context pill for tenant users */}
      {school && (
        <div className="mx-4 mt-4 rounded-xl bg-white/5 border border-white/10 px-3.5 py-2.5">
          <div className="flex items-center gap-2.5">
            {school.logo_url ? (
              <div className="h-7 w-7 rounded-lg bg-white p-0.5 shrink-0 overflow-hidden flex items-center justify-center">
                <img src={school.logo_url} alt={school.name} className="h-full w-full object-contain" />
              </div>
            ) : null}
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white truncate">{school.name}</p>
              <p className="text-[11px] text-white/60 truncate">
                {school.academic_year} {plan ? `• ${plan.name}` : ""}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Navigation links */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-[#0B3D2A] text-white shadow-sm ring-1 ring-[#E9B23C]/40"
                    : "text-white/75 hover:bg-white/8 hover:text-white"
                )
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className={cn(
                      "h-4 w-4 shrink-0",
                      isActive ? "text-[#E9B23C]" : "text-white/60"
                    )}
                  />
                  <span className="truncate">{item.label}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* User footer */}
      <div className="border-t border-white/10 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">{profile.full_name}</p>
            <p className="text-[11px] text-white/60 truncate">{ROLE_LABELS[profile.role]}</p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => void signOut()}
            className="text-white/70 hover:bg-white/10 hover:text-white shrink-0"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#FAFAF7] flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:flex lg:w-64 lg:flex-col no-print">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden no-print">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <div className="fixed inset-y-0 left-0 w-72 max-w-[85vw] shadow-xl">
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-border/70 bg-white/90 backdrop-blur px-4 sm:px-6 lg:px-8 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden rounded-lg p-2 text-foreground hover:bg-muted"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#05190F] truncate">
                {school ? school.name : "GrowthNest Platform"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {access_state === "trial" && subscription?.trial_ends_at && (
              <Badge variant="accent" className="hidden sm:inline-flex">
                Trial ends {formatDate(subscription.trial_ends_at)}
              </Badge>
            )}
            {access_state === "grace" && (
              <Badge variant="warning">Grace period</Badge>
            )}
            {isReadOnly && (
              <Badge variant="destructive">Read-only</Badge>
            )}
            {(profile.role === "parent" || profile.role === "student") && (
              <Badge variant="secondary">Read-only portal</Badge>
            )}
            <Badge variant="outline" className="hidden md:inline-flex">
              {ROLE_LABELS[profile.role]}
            </Badge>
          </div>
        </header>

        {/* Subscription lifecycle banners */}
        {access_state === "grace" && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 lg:px-8 py-2.5 text-sm text-amber-900 flex items-center gap-2.5 no-print">
            <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" />
            <span>
              Your subscription period ended on{" "}
              <strong>{formatDate(subscription?.current_period_end)}</strong>. You are in your
              7-day grace period before the workspace becomes read-only. Please renew with
              GrowthNest.
            </span>
          </div>
        )}

        {isReadOnly && (
          <div className="bg-red-50 border-b border-red-200 px-4 sm:px-6 lg:px-8 py-2.5 text-sm text-red-900 flex items-center gap-2.5 no-print">
            <Lock className="h-4 w-4 text-red-700 shrink-0" />
            <span>
              <strong>Read-only mode:</strong> Your subscription grace period has ended. You can
              view and print existing records, but adding or editing records is disabled until
              renewed.
            </span>
          </div>
        )}

        {/* Page content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
