import React from 'react';
import {
  LayoutDashboard,
  Inbox,
  Users,
  FileSpreadsheet,
  Settings,
  Scale,
  X,
  Shield,
  Layers,
  ShieldAlert,
  WalletCards,
  Landmark,
} from 'lucide-react';
import { JudicialEmblem } from './JudicialEmblem';
import { User, PermissionKey, SectionCode } from '../types';
import { canAccessSection, getPrimarySection, hasUserPermission, SECTION_DEFINITIONS } from '../utils/permissionGuard';

export type NavTab = 'dashboard' | 'inbound' | 'finance' | 'prosecution_admin' | 'ag_queue' | 'users' | 'reports' | 'settings' | 'audit';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  isOpen: boolean;
  onCloseMobile: () => void;
  currentUser: User;
  urgentCount: number;
  agPendingCount: number;
  totalInboundCount: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  isOpen,
  onCloseMobile,
  currentUser,
  urgentCount,
  agPendingCount,
  totalInboundCount,
}) => {
  const userPrimarySection = getPrimarySection(currentUser);
  const isSupervisor = currentUser.role === 'admin' || currentUser.role === 'attorney_general';

  // Define all candidate navigation items with their required permission or role
  const allNavItems: {
    id: NavTab;
    label: string;
    sublabel?: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
    badgeColor?: string;
    requiredPermission?: PermissionKey;
    roleOnly?: string[];
    sectionCode?: SectionCode;
  }[] = [
    {
      id: 'dashboard',
      label: isSupervisor
        ? currentUser.role === 'attorney_general'
          ? 'ديوان النائب العام'
          : 'لوحة التحكم المركزية'
        : `لوحة ${SECTION_DEFINITIONS[userPrimarySection].label}`,
      sublabel: isSupervisor
        ? 'الإشراف على الأقسام الثلاثة'
        : `نطاق ${SECTION_DEFINITIONS[userPrimarySection].label} المعزول`,
      icon: LayoutDashboard,
    },
    {
      id: 'inbound',
      label: currentUser.role === 'clerk' ? 'سجل وارد الأوليات' : 'إدارة وارد الأوليات',
      sublabel: 'معاملات قسم وارد الأوليات فقط',
      icon: Inbox,
      badge: totalInboundCount,
      badgeColor: 'bg-stone-200 text-stone-700',
      sectionCode: 'PRIMARY_INBOUND',
    },
    {
      id: 'ag_queue',
      label: 'وارد مكتب النائب العام',
      sublabel: 'المعاملات المحالة للتوجيه',
      icon: Scale,
      badge: agPendingCount,
      badgeColor: 'bg-[#58141E] text-amber-200',
      roleOnly: ['attorney_general', 'admin'],
    },
    {
      id: 'finance',
      label: 'الشئون المالية',
      sublabel: 'وارد القسم ونطاقه المعزول',
      icon: WalletCards,
      sectionCode: 'FINANCE',
    },
    {
      id: 'prosecution_admin',
      label: 'إدارة النيابات',
      sublabel: 'وارد القسم ونطاقه المعزول',
      icon: Landmark,
      sectionCode: 'PROSECUTION_ADMINISTRATION',
    },
    {
      id: 'reports',
      label: 'مركز التقارير والكشوفات',
      sublabel: 'كشوفات وطباعة رسمية',
      icon: FileSpreadsheet,
      requiredPermission: 'canViewReports',
    },
    {
      id: 'users',
      label: 'المستخدمين والصلاحيات',
      sublabel: 'مصفوفة الأدوار والتخصيص الفردي',
      icon: Users,
      requiredPermission: 'canManageUsers',
    },
    {
      id: 'settings',
      label: 'إعدادات النظام والهوية',
      sublabel: 'جهات الورود والتصنيفات',
      icon: Settings,
      requiredPermission: 'canManageSettings',
    },
    {
      id: 'audit',
      label: 'سجلات التدقيق الأمني',
      sublabel: 'العمليات والتحقق الرقمي',
      icon: ShieldAlert,
      requiredPermission: 'canViewAuditLogs',
    },
  ];

  // Strictly filter items: Do not render items the user is not permitted to see!
  const permittedNavItems = allNavItems.filter((item) => {
    if (item.roleOnly && !item.roleOnly.includes(currentUser.role)) {
      return false;
    }
    if (item.requiredPermission && !hasUserPermission(currentUser, item.requiredPermission)) {
      return false;
    }
    if (item.sectionCode && !canAccessSection(currentUser, item.sectionCode)) {
      return false;
    }
    return true;
  });

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 z-40 bg-stone-900/40 backdrop-blur-xs md:hidden transition-opacity"
          aria-hidden="true"
        />
      )}

      {/* Sidebar Container */}
      <aside
        className={`fixed md:sticky top-0 right-0 z-40 h-screen w-72 bg-gradient-to-b from-[#380B12] via-[#4A0E17] to-[#2B070D] text-white flex flex-col justify-between border-l border-[#8B2635]/30 shadow-2xl transition-transform duration-300 ease-in-out md:translate-x-0 ${
          isOpen ? 'translate-x-0' : 'translate-x-full md:translate-x-0'
        }`}
      >
        {/* Top Header & Emblem */}
        <div className="p-4 border-b border-white/10">
          <div className="flex items-center justify-between">
            <JudicialEmblem variant="gold" size="md" subtitle="مكتب النائب العام" />
            <button
              onClick={onCloseMobile}
              type="button"
              className="p-1 rounded-md text-amber-200/70 hover:text-white md:hidden"
              aria-label="إغلاق القائمة"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="mt-3 pt-3 border-t border-white/10 flex items-center justify-between text-[11px] text-amber-100/70">
            <span className="flex items-center gap-1">
              <Shield className="w-3.5 h-3.5 text-[#C5A059]" />
              الصلاحيات النشطة
            </span>
            <span className="font-bold text-amber-300 bg-black/25 px-2 py-0.5 rounded text-[10px]">
              {currentUser.role === 'admin'
                ? 'مدير النظام'
                : currentUser.role === 'attorney_general'
                ? 'النائب العام'
                : currentUser.role === 'finance_general_manager'
                ? 'مدير عام الشؤون المالية'
                : currentUser.role === 'prosecution_general_manager'
                ? 'مدير عام إدارة النيابات'
                : currentUser.role === 'dept_head'
                ? 'مدير القسم'
                : 'مأمور قيد'}
            </span>
          </div>
        </div>

        {/* Navigation Links (Strictly Filtered) */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1.5" aria-label="أقسام النظام المصرح بها">
          <div className="px-3 pb-1 text-[11px] font-semibold text-amber-200/60 uppercase tracking-wider">
            الأقسام المصرح بها
          </div>

          {permittedNavItems.map((item) => {
            const isActive = activeTab === item.id;
            const Icon = item.icon;

            return (
              <button
                key={item.id}
                onClick={() => {
                  onSelectTab(item.id);
                  if (window.innerWidth < 768) {
                    onCloseMobile();
                  }
                }}
                className={`w-full text-right flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs transition-all duration-200 group relative ${
                  isActive
                    ? 'bg-gradient-to-r from-white/15 to-white/5 text-amber-100 font-bold shadow-inner ring-1 ring-[#C5A059]/40'
                    : 'text-stone-300 hover:text-white hover:bg-white/5'
                }`}
              >
                {isActive && (
                  <span className="absolute right-0 top-2 bottom-2 w-1.5 rounded-l-md bg-[#C5A059]" />
                )}

                <div className="flex items-center gap-3">
                  <div
                    className={`p-1.5 rounded-lg transition-colors ${
                      isActive
                        ? 'bg-[#C5A059] text-[#4A0E17]'
                        : 'bg-white/5 text-amber-200/80 group-hover:bg-white/10 group-hover:text-amber-200'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="block leading-tight">{item.label}</span>
                    {item.sublabel && (
                      <span className="block text-[10px] text-white/50 font-normal leading-tight mt-0.5">
                        {item.sublabel}
                      </span>
                    )}
                  </div>
                </div>

                {item.badge !== undefined && (
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      item.badgeColor || 'bg-white/10 text-white'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Security Isolation Footer Card */}
        <div className="p-3.5 m-3 rounded-xl bg-black/25 border border-white/10 text-xs">
          <div className="flex items-center gap-1.5 text-amber-300 text-[11px] font-bold">
            <Layers className="w-3.5 h-3.5" />
            <span>عزل الصلاحيات الرقمي</span>
          </div>
          <p className="text-[11px] text-stone-300/80 leading-relaxed mt-1">
            يتم فحص وتدقيق كل عملية عبر حارس الصلاحيات في الخادم (Default-Deny)؛ إخفاء الواجهات يرافقه حظر أمني فوري.
          </p>
        </div>
      </aside>
    </>
  );
};
