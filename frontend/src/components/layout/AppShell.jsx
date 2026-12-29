import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  BookOpen,
  CalendarCheck,
  IndianRupee,
  Award,
  GraduationCap,
  MessageSquare,
  CalendarDays,
  Library,
  Bus,
  Briefcase,
  Package,
  BarChart3,
  Settings,
  Bell,
  Search,
  Sun,
  Moon,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  Building2,
  ChevronDown,
  Menu,
  X,
  UserCog,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { api } from '../../api/client';
import { formatDateIN, roleLabel } from '../../utils/format';

const SCHOOL_NAV_GROUPS = [
  {
    title: 'Main',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, perm: 'dashboard.read' },
      { to: '/notifications', label: 'Notifications', icon: Bell, perm: null },
    ],
  },
  {
    title: 'Core Academics & People',
    items: [
      { to: '/students', label: 'Admissions & Students', icon: Users, perm: 'students.read' },
      { to: '/academics', label: 'Academic Management', icon: BookOpen, perm: 'academics.read' },
      { to: '/teachers', label: 'Teacher Management', icon: GraduationCap, perm: 'teachers.read' },
      { to: '/attendance', label: 'Attendance & Leaves', icon: CalendarCheck, perm: 'attendance.read' },
      { to: '/timetable', label: 'Timetable & Calendar', icon: CalendarDays, perm: 'timetable.read' },
      { to: '/exams', label: 'Exams & Results', icon: Award, perm: 'exams.read' },
    ],
  },
  {
    title: 'Finance & Operations',
    items: [
      { to: '/fees', label: 'Fees & Finance', icon: IndianRupee, perm: 'fees.read' },
      { to: '/communication', label: 'Communication', icon: MessageSquare, perm: 'communication.read' },
      { to: '/library', label: 'Library', icon: Library, perm: 'library.read' },
      { to: '/transport', label: 'Transport', icon: Bus, perm: 'transport.read' },
      { to: '/hr', label: 'Staff & HR Payroll', icon: Briefcase, perm: 'hr.read' },
      { to: '/inventory', label: 'Inventory & Assets', icon: Package, perm: 'inventory.read' },
    ],
  },
  {
    title: 'Insights & Config',
    items: [
      { to: '/reports', label: 'Reports & Analytics', icon: BarChart3, perm: 'reports.read' },
      { to: '/users', label: 'User Management', icon: UserCog, perm: 'users.manage' },
      { to: '/settings', label: 'School Settings', icon: Settings, perm: 'settings.read' },
    ],
  },
];

export default function AppShell() {
  const {
    user,
    activeSchool,
    academicYears,
    selectedYearId,
    setSelectedYearId,
    memberships,
    switchSchool,
    logout,
    hasPermission,
    demoMode,
  } = useAuth();
  const { dark, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQ, setSearchQ] = useState('');
  const [searchResults, setSearchResults] = useState(null);
  const [unreadCount, setUnreadCount] = useState(0);

  const isPlatform = user?.role === 'platform_super_admin';
  const isParent = user?.role === 'parent';
  const isStudent = user?.role === 'student';

  useEffect(() => {
    if (!isPlatform && activeSchool) {
      api
        .get('/notifications/me')
        .then((list) => setUnreadCount(list.filter((n) => !n.is_read).length))
        .catch(() => {});
    }
  }, [isPlatform, activeSchool]);

  useEffect(() => {
    if (isPlatform || isParent || isStudent || searchQ.trim().length < 2) {
      setSearchResults(null);
      return;
    }
    const timer = setTimeout(() => {
      api
        .get(`/dashboard/global-search?q=${encodeURIComponent(searchQ.trim())}`)
        .then(setSearchResults)
        .catch(() => setSearchResults(null));
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQ, isPlatform, isParent, isStudent]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const renderNavGroups = () => {
    if (isPlatform) {
      return [
        {
          title: 'SaaS Platform Owner',
          items: [{ to: '/platform', label: 'Platform Console', icon: ShieldCheck, perm: null }],
        },
      ];
    }
    if (isParent) {
      return [
        {
          title: 'Parent Portal',
          items: [
            { to: '/parent-portal', label: 'My Children Overview', icon: Users, perm: null },
            { to: '/notifications', label: 'Notifications', icon: Bell, perm: null },
          ],
        },
      ];
    }
    if (isStudent) {
      return [
        {
          title: 'Student Portal',
          items: [
            { to: '/student-portal', label: 'My Academics & Info', icon: GraduationCap, perm: null },
            { to: '/notifications', label: 'Notifications', icon: Bell, perm: null },
          ],
        },
      ];
    }
    return SCHOOL_NAV_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter((it) => !it.perm || hasPermission(it.perm)),
    })).filter((g) => g.items.length > 0);
  };

  const navGroups = renderNavGroups();

  const SidebarContent = (
    <div className="flex h-full flex-col bg-navy-900 text-slate-200 select-none">
      {/* Brand Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-3.5 py-3.5">
        <div className="flex items-center gap-2.5 min-w-0">
          {activeSchool?.logo_url ? (
            <img
              src={activeSchool.logo_url}
              alt={activeSchool.name}
              className="h-9 w-9 rounded-md object-contain bg-white p-0.5 shrink-0"
            />
          ) : (
            <img
              src="/growthnest-logo.jpg"
              alt="GrowthNest"
              className="h-9 w-9 rounded-md object-contain bg-white p-0.5 shrink-0"
            />
          )}
          {!collapsed && (
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate leading-tight">
                {activeSchool ? activeSchool.name : 'School ERP'}
              </p>
              <p className="text-[11px] text-gold-300 truncate">by GrowthNest</p>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="hidden lg:inline-flex rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden rounded p-1 text-slate-400 hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Navigation Links */}
      <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5">
        {navGroups.map((group) => (
          <div key={group.title}>
            {!collapsed && (
              <p className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                {group.title}
              </p>
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileOpen(false)}
                    title={collapsed ? item.label : undefined}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors ${
                        isActive
                          ? 'bg-brand-700 text-white shadow-sm'
                          : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Platform Branding Footer */}
      <div className="border-t border-slate-800 px-3 py-3">
        <div className="flex items-center gap-2.5">
          <img src="/growthnest-logo.jpg" alt="GrowthNest" className="h-6 w-6 rounded object-contain bg-white p-0.5 shrink-0" />
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-slate-200 truncate">{user?.full_name}</p>
              <p className="text-[11px] text-slate-400 truncate">{roleLabel(user?.role)}</p>
            </div>
          )}
          <button
            type="button"
            onClick={handleLogout}
            title="Sign Out"
            className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-red-400"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50 dark:bg-slate-950">
      {/* Desktop Sidebar */}
      <aside className={`hidden lg:block shrink-0 transition-all duration-200 ${collapsed ? 'w-[68px]' : 'w-64'}`}>
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 shrink-0">{SidebarContent}</div>
          <div className="flex-1 bg-slate-950/60" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex flex-1 flex-col min-w-0 overflow-hidden">
        {/* Top Bar */}
        <header className="no-print flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden rounded p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* School Selector if user belongs to multiple schools or Super Admin */}
            {memberships.length > 1 && (
              <div className="relative hidden sm:flex items-center">
                <Building2 className="h-4 w-4 text-slate-400 absolute left-2.5 pointer-events-none" />
                <select
                  value={activeSchool?.id || 'platform'}
                  onChange={(e) => switchSchool(e.target.value)}
                  className="appearance-none rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-8 pr-7 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none"
                >
                  {user?.is_platform_super_admin && <option value="platform">Platform Super Admin</option>}
                  {memberships.map((m) => (
                    <option key={m.school_id} value={m.school_id}>
                      {m.name} ({m.code})
                    </option>
                  ))}
                </select>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400 absolute right-2 pointer-events-none" />
              </div>
            )}

            {/* Academic Year Selector */}
            {!isPlatform && academicYears.length > 0 && (
              <select
                value={selectedYearId}
                onChange={(e) => setSelectedYearId(e.target.value)}
                aria-label="Academic Year"
                className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 focus:border-brand-600 focus:outline-none"
              >
                {academicYears.map((y) => (
                  <option key={y.id} value={y.id}>
                    AY {y.name} {y.is_current ? '(Active)' : ''}
                  </option>
                ))}
              </select>
            )}

            {/* Global Search */}
            {!isPlatform && !isParent && !isStudent && (
              <div className="relative hidden md:block w-64 lg:w-80">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  onBlur={() => setTimeout(() => setSearchResults(null), 200)}
                  placeholder="Search students, receipts, teachers, books..."
                  className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 pl-9 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-white dark:focus:bg-slate-900 focus:border-brand-600 focus:outline-none"
                />
                {searchResults && (
                  <div className="absolute left-0 right-0 top-full mt-1 z-40 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-2 text-xs max-h-80 overflow-y-auto">
                    {['students', 'receipts', 'teachers', 'books'].map((sec) =>
                      searchResults[sec]?.length ? (
                        <div key={sec} className="mb-2 last:mb-0">
                          <p className="px-2 py-1 text-[10px] font-semibold uppercase text-slate-400">{sec}</p>
                          {searchResults[sec].map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              onMouseDown={() => {
                                setSearchQ('');
                                setSearchResults(null);
                                navigate(item.path);
                              }}
                              className="w-full text-left px-2 py-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                            >
                              {item.label}
                            </button>
                          ))}
                        </div>
                      ) : null
                    )}
                    {!['students', 'receipts', 'teachers', 'books'].some((k) => searchResults[k]?.length) && (
                      <p className="p-2 text-slate-400 text-center">No results found</p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {demoMode && (
              <span className="hidden sm:inline-flex items-center rounded border border-gold-300 bg-gold-50 dark:bg-gold-900/30 dark:border-gold-700 px-2 py-0.5 text-[11px] font-semibold text-gold-800 dark:text-gold-300">
                DEMO ENVIRONMENT
              </span>
            )}
            <span className="hidden xl:inline text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {formatDateIN(new Date())}
            </span>
            {!isPlatform && (
              <button
                type="button"
                onClick={() => navigate('/notifications')}
                className="relative rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                title="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-0.5 right-0.5 h-2 w-2 rounded-full bg-red-500" />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              title="Toggle Light / Dark Theme"
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* Scrollable Workspace */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="mx-auto max-w-[1440px]">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
