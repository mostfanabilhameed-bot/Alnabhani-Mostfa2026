import React, { useEffect, useState } from 'react';
import {
  Inbox,
  AlertCircle,
  Scale,
  CheckCircle2,
  Lock,
  PlusCircle,
  FileSpreadsheet,
  ArrowUpRight,
  TrendingUp,
  Building2,
  ChevronLeft,
  Sparkles,
  Users,
  Landmark,
  Briefcase,
  FolderOpen,
} from 'lucide-react';
import { InboundTransaction, InboundStats, UserRole, SectionSummaryStats, SectionCode } from '../types';
import { getUrgencyInfo, getConfidentialityInfo, getStatusInfo } from '../utils/inboundLogic';
import { api } from '../api/client';

interface DashboardViewProps {
  stats: InboundStats;
  urgentItems: InboundTransaction[];
  recentItems: InboundTransaction[];
  role: UserRole;
  onOpenNewInboundModal: () => void;
  onSelectTransaction: (item: InboundTransaction) => void;
  onNavigateTab: (
    tab: 'inbound' | 'finance' | 'prosecution_admin' | 'ag_queue' | 'reports' | 'users'
  ) => void;
  onOpenSectionReport?: (section: SectionCode) => void;
  onFilterUrgent: () => void;
}

const SECTION_CARD_STYLE: Record<
  SectionCode,
  { accent: string; badge: string; icon: React.ComponentType<{ className?: string }>; tab: 'inbound' | 'finance' | 'prosecution_admin' }
> = {
  PRIMARY_INBOUND: {
    accent: 'border-[#58141E]/30 hover:border-[#58141E]',
    badge: 'bg-[#58141E] text-white',
    icon: Inbox,
    tab: 'inbound',
  },
  FINANCE: {
    accent: 'border-amber-300/80 hover:border-amber-500',
    badge: 'bg-amber-700 text-white',
    icon: Landmark,
    tab: 'finance',
  },
  PROSECUTION_ADMINISTRATION: {
    accent: 'border-emerald-300/80 hover:border-emerald-500',
    badge: 'bg-emerald-800 text-white',
    icon: Briefcase,
    tab: 'prosecution_admin',
  },
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  stats,
  urgentItems,
  recentItems: _recentItems,
  role,
  onOpenNewInboundModal,
  onSelectTransaction,
  onNavigateTab,
  onOpenSectionReport,
  onFilterUrgent,
}) => {
  const [sectionSummaries, setSectionSummaries] = useState<SectionSummaryStats[]>([]);

  useEffect(() => {
    if (role !== 'admin' && role !== 'attorney_general') return;
    api
      .getAdminSectionsSummary()
      .then((res) => {
        if (res && Array.isArray(res.summaries)) {
          setSectionSummaries(res.summaries);
        }
      })
      .catch(() => {
        // Ignore transient fetch errors; summary will stay empty if unavailable.
      });
  }, [role]);

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Welcome & Role Context Header */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 border border-stone-200/80 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#58141E]" />
            <span className="text-xs font-semibold text-[#58141E]">لوحة المشرف العام – الإدارة المركزية</span>
            <span className="text-xs text-stone-300">/</span>
            <span className="text-xs font-medium text-stone-500">الأقسام الثلاثة المستقلة</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-stone-900 tracking-tight">
            الإشراف المركزي على الأقسام وسير المعاملات
          </h2>
          <p className="text-xs text-stone-500 mt-1 max-w-2xl leading-relaxed">
            متابعة شاملة لجميع الأقسام المستقلة الثلاثة (وارد الأوليات، الشئون المالية، إدارة النيابات) وإحصائياتها ومستخدميها وتقاريرها.
          </p>
        </div>

        {/* Quick Executive Actions */}
        <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
          {role === 'admin' && (
            <button
              onClick={() => onNavigateTab('users')}
              type="button"
              className="flex-1 sm:flex-none px-3.5 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 border border-stone-200 text-xs font-bold transition-all flex items-center justify-center gap-2"
            >
              <Users className="w-4 h-4 text-[#58141E]" />
              <span>إدارة الموظفين والأقسام</span>
            </button>
          )}

          {role !== 'attorney_general' && (
            <button
              onClick={onOpenNewInboundModal}
              type="button"
              className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-[#58141E] hover:bg-[#4A0E17] text-white text-xs font-bold shadow-sm shadow-[#58141E]/20 hover:shadow-md transition-all flex items-center justify-center gap-2"
            >
              <PlusCircle className="w-4 h-4 text-[#C5A059]" />
              <span>قيد وارد الأوليات</span>
            </button>
          )}

          <button
            onClick={() => onNavigateTab('reports')}
            type="button"
            className="flex-1 sm:flex-none px-3.5 py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-stone-800 border border-amber-200/80 text-xs font-bold transition-all flex items-center justify-center gap-2"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#C5A059]" />
            <span>مركز التقارير</span>
          </button>
        </div>
      </div>

      {/* Central 3-Section Supervisor Panel */}
      {sectionSummaries.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-stone-800 flex items-center gap-2">
              <FolderOpen className="w-4 h-4 text-[#58141E]" />
              <span>إحصائيات الأقسام المستقلة الثلاثة</span>
            </h3>
            <span className="text-[11px] text-stone-500">كل قسم معزول بجداوله وترقيمه ومرفقاته</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {sectionSummaries.map((summary) => {
              const cfg = SECTION_CARD_STYLE[summary.section];
              const Icon = cfg.icon;
              return (
                <div
                  key={summary.section}
                  className={`bg-white rounded-2xl p-5 border shadow-xs transition-all flex flex-col justify-between space-y-4 ${cfg.accent}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold ${cfg.badge}`}>
                        <Icon className="w-3.5 h-3.5" />
                        <span>{summary.label}</span>
                      </span>
                      <div className="mt-3 flex items-baseline gap-2">
                        <span className="text-3xl font-extrabold font-mono text-stone-900">
                          {summary.total}
                        </span>
                        <span className="text-xs text-stone-500">معاملة مسجلة</span>
                      </div>
                    </div>
                    <div className="text-left bg-stone-50 px-2.5 py-1.5 rounded-xl border border-stone-200">
                      <span className="block text-[10px] text-stone-500">موظفو القسم</span>
                      <span className="font-mono font-bold text-sm text-stone-800">
                        {summary.usersCount}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5 text-center text-[11px] bg-stone-50/80 p-2 rounded-xl border border-stone-100">
                    <div>
                      <span className="block text-stone-400">جديد</span>
                      <strong className="font-mono text-sky-800">{summary.newCount}</strong>
                    </div>
                    <div>
                      <span className="block text-stone-400">إجراء</span>
                      <strong className="font-mono text-amber-800">{summary.inProgressCount}</strong>
                    </div>
                    <div>
                      <span className="block text-stone-400">مكتمل</span>
                      <strong className="font-mono text-emerald-800">{summary.completedCount}</strong>
                    </div>
                    <div>
                      <span className="block text-stone-400">عاجل</span>
                      <strong className="font-mono text-rose-700">{summary.urgentCount}</strong>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onNavigateTab(cfg.tab)}
                      className="flex-1 py-2 px-3 rounded-xl bg-[#58141E] hover:bg-[#4A0E17] text-white text-xs font-bold transition-colors"
                    >
                      دخول {summary.label}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (onOpenSectionReport) {
                          onOpenSectionReport(summary.section);
                        } else {
                          onNavigateTab('reports');
                        }
                      }}
                      className="py-2 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-stone-800 text-xs font-bold transition-colors"
                    >
                      التقارير
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* KPI Cards Grid (Primary Inbound Executive Snapshot) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div
          onClick={() => onNavigateTab('inbound')}
          className="bg-white p-4 sm:p-5 rounded-2xl border border-stone-200/80 shadow-xs hover:border-[#58141E]/30 transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-stone-500">إجمالي وارد الأوليات</span>
            <div className="w-8 h-8 rounded-lg bg-stone-100 text-stone-700 flex items-center justify-center group-hover:bg-[#58141E] group-hover:text-white transition-colors">
              <Inbox className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-extrabold text-stone-900 font-mono">
              {stats.total}
            </span>
            <span className="text-[11px] text-stone-400">معاملة مقيدة</span>
          </div>
          <div className="mt-2 pt-2 border-t border-stone-100 flex items-center justify-between text-[11px] text-stone-500">
            <span>وارد اليوم:</span>
            <span className="font-bold text-[#58141E]">{stats.todayCount} جديد</span>
          </div>
        </div>

        <div
          onClick={onFilterUrgent}
          className="bg-gradient-to-br from-red-50/80 to-rose-50/40 p-4 sm:p-5 rounded-2xl border border-red-200/70 shadow-xs hover:border-red-400 transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-red-800">عاجل وفوري</span>
            <div className="w-8 h-8 rounded-lg bg-red-100 text-red-700 flex items-center justify-center animate-pulse">
              <AlertCircle className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-extrabold text-red-900 font-mono">
              {stats.urgentCount}
            </span>
            <span className="text-[11px] text-red-700/80">تتطلب إجراءً سريعاً</span>
          </div>
          <div className="mt-2 pt-2 border-t border-red-200/50 flex items-center justify-between text-[11px] text-red-800">
            <span>أسبقية قصوى</span>
            <span className="font-semibold text-red-700 flex items-center gap-0.5">
              عرض الآن <ChevronLeft className="w-3 h-3" />
            </span>
          </div>
        </div>

        <div
          onClick={() => onNavigateTab('ag_queue')}
          className="bg-white p-4 sm:p-5 rounded-2xl border border-stone-200/80 shadow-xs hover:border-[#C5A059] transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-stone-500">محال لمكتب النائب العام</span>
            <div className="w-8 h-8 rounded-lg bg-amber-50 text-[#C5A059] border border-amber-200/60 flex items-center justify-center group-hover:bg-[#C5A059] group-hover:text-white transition-colors">
              <Scale className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-extrabold text-stone-900 font-mono">
              {stats.referredToAGCount}
            </span>
            <span className="text-[11px] text-stone-400">بانتظار التأشير</span>
          </div>
          <div className="mt-2 pt-2 border-t border-stone-100 flex items-center justify-between text-[11px] text-stone-500">
            <span>قيد العرض القضائي</span>
            <span className="font-bold text-[#58141E]">الملف الفني</span>
          </div>
        </div>

        <div
          onClick={() => onNavigateTab('inbound')}
          className="bg-white p-4 sm:p-5 rounded-2xl border border-stone-200/80 shadow-xs hover:border-emerald-300 transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-stone-500">مؤشر وموجه</span>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-extrabold text-stone-900 font-mono">
              {stats.dispatchedCount}
            </span>
            <span className="text-[11px] text-emerald-700">تم التوجيه والإحالة</span>
          </div>
          <div className="mt-2 pt-2 border-t border-stone-100 flex items-center justify-between text-[11px] text-stone-500">
            <span>معدل الإنجاز</span>
            <span className="font-bold text-emerald-700">
              {stats.total > 0 ? Math.round((stats.dispatchedCount / stats.total) * 100) : 0}%
            </span>
          </div>
        </div>
      </div>

      {/* Main Content Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white rounded-2xl p-5 border border-stone-200/80 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-stone-100">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-red-600 animate-ping" />
              <h3 className="text-sm font-bold text-stone-900">
                المعاملات العاجلة والفورية التي تتطلب اتخاذ قرار (وارد الأوليات)
              </h3>
            </div>
            <button
              onClick={onFilterUrgent}
              className="text-xs text-[#58141E] hover:underline font-bold flex items-center gap-1"
            >
              <span>عرض الكل</span>
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-stone-100">
            {urgentItems.length === 0 ? (
              <div className="py-8 text-center text-xs text-stone-400">
                لا توجد معاملات عاجلة متأخرة حالياً.
              </div>
            ) : (
              urgentItems.map((item) => {
                const urgency = getUrgencyInfo(item.urgency);
                const conf = getConfidentialityInfo(item.confidentiality);
                const status = getStatusInfo(item.status);

                return (
                  <div
                    key={item.id}
                    onClick={() => onSelectTransaction(item)}
                    className="py-3.5 px-2 hover:bg-stone-50/80 rounded-xl transition-all cursor-pointer flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 group"
                  >
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#58141E] bg-stone-100 px-2 py-0.5 rounded">
                          {item.inboundNumber}
                        </span>
                        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${urgency.badgeClass}`}>
                          {urgency.label}
                        </span>
                        <span className={`text-[11px] font-medium px-2 py-0.5 rounded ${conf.badgeClass}`}>
                          {conf.label}
                        </span>
                      </div>

                      <h4 className="text-xs sm:text-sm font-bold text-stone-900 group-hover:text-[#58141E] transition-colors leading-snug line-clamp-1">
                        {item.subject}
                      </h4>

                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-stone-500">
                        <span className="flex items-center gap-1 text-stone-700">
                          <Building2 className="w-3.5 h-3.5 text-[#C5A059]" />
                          {item.senderEntity}
                        </span>
                        <span>•</span>
                        <span>كتاب رقم: <strong className="font-mono text-stone-700">{item.externalLetterNumber}</strong></span>
                        <span>•</span>
                        <span>تاريخ: <strong className="font-mono">{item.inboundDate}</strong></span>
                      </div>
                    </div>

                    <div className="shrink-0 flex items-center gap-2 self-end sm:self-center">
                      <span className={`text-[11px] font-medium px-2.5 py-1 rounded-md border ${status.badgeClass}`}>
                        {status.label}
                      </span>
                      <span className="p-1.5 rounded-lg bg-stone-100 text-stone-500 group-hover:bg-[#58141E] group-hover:text-white transition-colors">
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="lg:col-span-4 space-y-6">
          <div className="bg-white rounded-2xl p-5 border border-stone-200/80 shadow-xs space-y-4">
            <h3 className="text-xs font-bold text-stone-900 uppercase tracking-wider flex items-center justify-between">
              <span>توزيع وارد الأوليات حسب الحالة</span>
              <TrendingUp className="w-4 h-4 text-[#C5A059]" />
            </h3>

            <div className="space-y-3">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-stone-600 font-medium">محال لمكتب النائب العام</span>
                  <span className="font-bold text-[#58141E] font-mono">{stats.referredToAGCount}</span>
                </div>
                <div className="w-full h-2 rounded-full bg-stone-100 overflow-hidden">
                  <div
                    className="h-full bg-[#58141E] rounded-full transition-all"
                    style={{
                      width: `${stats.total > 0 ? (stats.referredToAGCount / stats.total) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-stone-600 font-medium">قيد المراجعة والإجراء</span>
                  <span className="font-bold text-amber-700 font-mono">{stats.underReviewCount}</span>
                </div>
                <div className="w-full h-2 rounded-full bg-stone-100 overflow-hidden">
                  <div
                    className="h-full bg-[#C5A059] rounded-full transition-all"
                    style={{
                      width: `${stats.total > 0 ? (stats.underReviewCount / stats.total) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-stone-600 font-medium">مؤشر وموجه</span>
                  <span className="font-bold text-emerald-700 font-mono">{stats.dispatchedCount}</span>
                </div>
                <div className="w-full h-2 rounded-full bg-stone-100 overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 rounded-full transition-all"
                    style={{
                      width: `${stats.total > 0 ? (stats.dispatchedCount / stats.total) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-stone-100 flex items-center justify-between text-xs text-stone-500">
              <span className="flex items-center gap-1">
                <Lock className="w-3.5 h-3.5 text-stone-400" />
                معاملات سرية ومحظورة:
              </span>
              <span className="font-bold text-stone-900 font-mono">{stats.confidentialCount}</span>
            </div>
          </div>

          <div className="bg-gradient-to-br from-[#4A0E17] to-[#380B12] text-white rounded-2xl p-5 border border-[#8B2635]/40 shadow-sm relative overflow-hidden">
            <div className="relative z-10 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
                <Sparkles className="w-4 h-4 text-[#C5A059]" />
                <span>ضوابط العزل بين الأقسام</span>
              </div>
              <p className="text-xs text-amber-100/80 leading-relaxed">
                كل قسم من الأقسام الثلاثة يعمل كوحدة مستقلة بمستخدميه ومعاملاته ومجلدات مرفقاته وتقاريره، وتقتصر رؤية جميع الأقسام على المشرف العام ومكتب النائب العام.
              </p>
              <div className="pt-2 text-[10px] text-amber-200/60 font-mono">
                النظام الإداري الموحد – مكتب النائب العام
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
