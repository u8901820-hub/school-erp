import React, { useState } from 'react';
import {
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  Bus,
  CalendarClock,
  CheckSquare,
  DollarSign,
  FileText,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Sparkles,
  Sun,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useErp } from '../context/ErpContext.tsx';
import { ALL_ROLES, type ModuleKey, type UserRole } from '../types/erp.ts';

interface NavItem {
  key: ModuleKey;
  label: string;
  group: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const NAV_ITEMS: NavItem[] = [
  { key: 'overview', label: 'Executive Overview', group: 'Workspace', icon: LayoutDashboard },
  { key: 'super-admin', label: 'Multi-School & RBAC', group: 'Administration', icon: Building2 },
  { key: 'admissions', label: 'Admissions', group: 'Academics', icon: UserPlus },
  { key: 'students', label: 'Students & ID Cards', group: 'Academics', icon: Users },
  { key: 'timetable', label: 'Timetable Engine', group: 'Academics', icon: CalendarClock },
  { key: 'attendance', label: 'Attendance', group: 'Academics', icon: CheckSquare },
  { key: 'examinations', label: 'Examinations', group: 'Academics', icon: Award },
  { key: 'homework-lms', label: 'Homework & LMS', group: 'Academics', icon: FileText },
  { key: 'staff-payroll', label: 'Staff & Payroll', group: 'Operations', icon: UserCheck },
  { key: 'fees-finance', label: 'Fees & Finance', group: 'Operations', icon: DollarSign },
  { key: 'transport', label: 'Transport & GPS', group: 'Operations', icon: Bus },
  { key: 'library', label: 'Library', group: 'Operations', icon: BookOpen },
  { key: 'parent-portal', label: 'Parent Portal', group: 'Portals', icon: GraduationCap },
  { key: 'student-portal', label: 'Student Portal', group: 'Portals', icon: GraduationCap },
  { key: 'ai-intelligence', label: 'AI Intelligence', group: 'Intelligence', icon: Sparkles },
  { key: 'notifications', label: 'Notifications', group: 'Intelligence', icon: Bell },
  { key: 'reports', label: 'Reports & Exports', group: 'Intelligence', icon: BarChart3 },
];

export const ErpLayout: React.FC<{
  activeModule: ModuleKey;
  onSelectModule: (key: ModuleKey) => void;
  children: React.ReactNode;
}> = ({ activeModule, onSelectModule, children }) => {
  const {
    user,
    signOutUser,
    theme,
    toggleTheme,
    activeRole,
    setActiveRole,
    schools,
    activeSchool,
    activeSchoolId,
    setActiveSchoolId,
    allowedModules,
    notifications,
  } = useErp();

  const [mobileOpen, setMobileOpen] = useState(false);

  const visibleItems = NAV_ITEMS.filter((item) => allowedModules.includes(item.key));
  const groups = Array.from(new Set(visibleItems.map((i) => i.group)));
  const unreadCount = notifications.filter((n) => !n.read).length;
  const activeNav = NAV_ITEMS.find((n) => n.key === activeModule) ?? visibleItems[0];

  const handleRoleChange = (nextRole: UserRole) => {
    setActiveRole(nextRole);
    if (nextRole === 'Parent') onSelectModule('parent-portal');
    else if (nextRole === 'Student') onSelectModule('student-portal');
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3">
        <img
          src="/src/assets/images/erp_campus_crest_1796296288485.jpg"
          alt="Academia Nova Crest"
          referrerPolicy="no-referrer"
          className="w-9 h-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
        />
        <div className="min-w-0">
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">Academia Nova</div>
          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
            {activeSchool?.code || 'Multi-School ERP'}
          </div>
        </div>
      </div>

      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
        <div>
          <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
            Active Campus
          </label>
          <select
            value={activeSchoolId}
            onChange={(e) => setActiveSchoolId(e.target.value)}
            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            {schools.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
            Role Perspective
          </label>
          <select
            value={activeRole}
            onChange={(e) => handleRoleChange(e.target.value as UserRole)}
            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            {ALL_ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {groups.map((grp) => (
          <div key={grp}>
            <div className="px-2.5 mb-1.5 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
              {grp}
            </div>
            <div className="space-y-0.5">
              {visibleItems
                .filter((i) => i.group === grp)
                .map((item) => {
                  const Icon = item.icon;
                  const active = activeModule === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        onSelectModule(item.key);
                        setMobileOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-blue-700 text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.key === 'notifications' && unreadCount > 0 && (
                        <span
                          className={`text-[11px] font-mono tabular-nums ${
                            active ? 'text-blue-100' : 'text-blue-700 dark:text-blue-400'
                          }`}
                        >
                          {unreadCount}
                        </span>
                      )}
                    </button>
                  );
                })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/src/assets/images/avatar_principal_portrait_1796296288329.jpg"
            alt={user?.displayName || 'Administrator'}
            referrerPolicy="no-referrer"
            className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
          />
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
              {user?.displayName || 'Campus Admin'}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{activeRole}</div>
          </div>
        </div>
        <button
          type="button"
          onClick={signOutUser}
          title="Sign out"
          aria-label="Sign out"
          className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen no-print">{sidebarContent}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 h-full">{sidebarContent}</div>
          <div className="flex-1 bg-slate-950/50" onClick={() => setMobileOpen(false)} />
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
            className="fixed top-4 right-4 p-2 rounded-lg bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-14 px-4 lg:px-8 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 truncate">
              <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
                {activeSchool?.name || 'Academia Nova'}
              </span>
              <span aria-hidden="true">/</span>
              <span className="truncate">{activeNav?.label || 'Workspace'}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {allowedModules.includes('notifications') && (
              <button
                type="button"
                onClick={() => onSelectModule('notifications')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Bell className="w-3.5 h-3.5" />
                <span className="tabular-nums">{unreadCount} Alerts</span>
              </button>
            )}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
};
