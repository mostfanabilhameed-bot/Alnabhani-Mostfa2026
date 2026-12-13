import React, { useState } from 'react';
import {
  Menu,
  Bell,
  User as UserIcon,
  LogOut,
  ShieldCheck,
  Calendar,
  Building2,
} from 'lucide-react';
import { User, UserRole } from '../types';
import { ROLE_PERMISSIONS } from '../utils/inboundLogic';
import { getPrimarySection, SECTION_DEFINITIONS } from '../utils/permissionGuard';

interface NavbarProps {
  currentUser: User;
  onSelectRole: (role: UserRole) => void;
  onLogout: () => void;
  onToggleSidebar: () => void;
  urgentCount: number;
  urgentAlerts?: Array<{ id: string; number: string; subject: string; senderEntity: string; date: string }>;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentUser,
  onLogout,
  onToggleSidebar,
  urgentCount,
  urgentAlerts = [],
}) => {
  const [showNotificationMenu, setShowNotificationMenu] = useState(false);

  const primarySection = getPrimarySection(currentUser);
  const isSupervisor = currentUser.role === 'admin' || currentUser.role === 'attorney_general';
  const sectionLabel = isSupervisor
    ? 'الإشراف العام – الأقسام الثلاثة'
    : SECTION_DEFINITIONS[primarySection].label;

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-stone-200/80 shadow-xs">
      <div className="px-4 sm:px-6 py-2.5 flex items-center justify-between gap-4">
        {/* Right side in RTL: Menu toggle & Title / Breadcrumbs */}
        <div className="flex items-center gap-3">
          <button
            onClick={onToggleSidebar}
            type="button"
            className="p-2 rounded-lg text-stone-600 hover:text-[#58141E] hover:bg-stone-100 transition-colors focus:outline-none focus:ring-2 focus:ring-[#58141E]/30"
            aria-label="تبديل القائمة الجانبية"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="hidden sm:flex flex-col">
            <span className="text-xs text-stone-400 font-medium">الجمهورية – السلطة القضائية</span>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold text-stone-900 tracking-tight">
                النيابة العامة – مكتب النائب العام
              </h1>
              <span className="hidden md:inline-block w-1.5 h-1.5 rounded-full bg-[#C5A059]" />
              <span className="hidden md:inline-block text-xs font-semibold text-[#58141E]">
                {sectionLabel}
              </span>
            </div>
          </div>
        </div>

        {/* Center: Official Date Notation */}
        <div className="hidden lg:flex items-center gap-2 px-3 py-1 rounded-full bg-stone-100/80 border border-stone-200/60 text-xs text-stone-600">
          <Calendar className="w-3.5 h-3.5 text-[#C5A059]" />
          <span>{new Date().toLocaleDateString('ar-SA', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</span>
        </div>

        {/* Left side in RTL: Active Section + Role Badge / Notifications / User Menu */}
        <div className="flex items-center gap-2 sm:gap-3">
          <div
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-50/80 text-amber-900 border border-amber-200/80 shadow-2xs"
            title="القسم والدور المعتمد في قاعدة البيانات"
          >
            <Building2 className="w-3.5 h-3.5 text-[#C5A059]" />
            <span className="hidden md:inline text-stone-600">{sectionLabel}</span>
            <span className="hidden md:inline text-stone-300">|</span>
            <ShieldCheck className="w-4 h-4 text-[#58141E]" />
            <span className="font-bold text-[#58141E]">{ROLE_PERMISSIONS[currentUser.role]?.label || currentUser.role}</span>
          </div>

          {/* Urgent Notifications Bell */}
          <div className="relative">
            <button
              onClick={() => setShowNotificationMenu(!showNotificationMenu)}
              type="button"
              className="relative p-2 rounded-lg text-stone-600 hover:text-[#58141E] hover:bg-stone-100 transition-colors focus:outline-none"
              aria-label="التنبيهات العاجلة"
            >
              <Bell className="w-5 h-5" />
              {urgentCount > 0 && (
                <span className="absolute top-1 left-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold text-white ring-2 ring-white animate-pulse">
                  {urgentCount}
                </span>
              )}
            </button>

            {showNotificationMenu && (
              <div
                className="absolute left-0 mt-2 w-80 rounded-xl bg-white shadow-xl border border-stone-200 py-2 z-50 text-right animate-in fade-in slide-in-from-top-2 duration-150"
                onClick={() => setShowNotificationMenu(false)}
              >
                <div className="px-3.5 py-2 border-b border-stone-100 flex items-center justify-between">
                  <span className="text-xs font-bold text-stone-800">تنبيهات {sectionLabel}</span>
                  <span className="text-[11px] font-semibold text-red-700 bg-red-50 px-2 py-0.5 rounded-full">
                    {urgentCount} عاجل
                  </span>
                </div>
                <div className="divide-y divide-stone-100 max-h-64 overflow-y-auto">
                  {urgentAlerts.length === 0 ? (
                    <div className="p-4 text-center text-xs text-stone-400">
                      لا توجد تنبيهات عاجلة ضمن نطاق قسمك حالياً.
                    </div>
                  ) : (
                    urgentAlerts.slice(0, 5).map((alert) => (
                      <div key={alert.id} className="p-3 hover:bg-stone-50 text-xs">
                        <p className="font-bold text-stone-800">
                          <span className="font-mono text-[#58141E] ml-1">{alert.number}</span>
                          — {alert.senderEntity}
                        </p>
                        <p className="text-stone-500 text-[11px] mt-0.5 line-clamp-2">{alert.subject}</p>
                        <span className="text-[10px] text-stone-400 mt-1 block font-mono">{alert.date}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* User Profile Pill */}
          <div className="flex items-center gap-2.5 pl-1 pr-2 py-1 rounded-lg bg-stone-50 border border-stone-200/80">
            <div className="w-8 h-8 rounded-md bg-[#58141E] text-amber-200 flex items-center justify-center font-bold text-xs shadow-2xs">
              <UserIcon className="w-4 h-4" />
            </div>
            <div className="hidden sm:flex flex-col text-right">
              <span className="text-xs font-bold text-stone-900 leading-tight">
                {currentUser.name.split('/')[1]?.trim() || currentUser.name}
              </span>
              <span className="text-[10px] text-stone-500 leading-tight">
                {currentUser.badgeNumber}
              </span>
            </div>
            <button
              onClick={onLogout}
              type="button"
              className="p-1.5 rounded-md text-stone-400 hover:text-red-700 hover:bg-red-50 transition-colors"
              title="تسجيل الخروج"
              aria-label="تسجيل الخروج"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};
