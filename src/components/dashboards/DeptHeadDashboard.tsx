import React from 'react';
import {
  Building2,
  FileEdit,
  CheckCircle2,
  XCircle,
  Eye,
  Send,
  AlertCircle,
  Clock,
  Inbox,
  Sparkles,
} from 'lucide-react';
import { InboundTransaction, InboundStats, User, ModificationRequest } from '../../types';
import { getUrgencyInfo, getConfidentialityInfo, getStatusInfo } from '../../utils/inboundLogic';

interface DeptHeadDashboardProps {
  currentUser: User;
  transactions: InboundTransaction[];
  stats: InboundStats;
  onSelectTransaction: (item: InboundTransaction) => void;
  onOpenDirective: (item: InboundTransaction) => void;
  onReviewModification: (item: InboundTransaction, mod: ModificationRequest) => void;
  onNavigateTab: (tab: string) => void;
}

export const DeptHeadDashboard: React.FC<DeptHeadDashboardProps> = ({
  currentUser,
  transactions,
  stats,
  onSelectTransaction,
  onOpenDirective,
  onReviewModification,
  onNavigateTab,
}) => {
  // Items with pending modification requests submitted by clerks
  const pendingModifications = transactions.filter(
    (t) => t.modificationRequest && t.modificationRequest.status === 'pending'
  );

  const underReviewList = transactions.filter((t) => t.status === 'under_review');
  const signedByAgList = underReviewList.filter((t) => t.signedDocument);

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Dept Head Executive Banner */}
      <div className="bg-white rounded-2xl p-6 sm:p-7 border border-stone-200/80 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#58141E]" />
            <span className="text-xs font-bold text-[#58141E]">
              الإدارة العامة للاتصالات الإدارية والمتابعة – ديوان القسم
            </span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-stone-900">
            لوحة إشراف مدير القسم
          </h2>
          <p className="text-xs text-stone-500 mt-1 max-w-2xl leading-relaxed">
            الإشراف على حركة وتدقيق القيود، مراجعة واعتماد طلبات تعديل البيانات المرفوعة من مأموري القيد، والتوجيه الداخلي.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {pendingModifications.length > 0 && (
            <div className="px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold flex items-center gap-2 animate-bounce">
              <FileEdit className="w-4 h-4 text-[#C5A059]" />
              <span>{pendingModifications.length} طلبات تعديل بانتظار موافقتكم</span>
            </div>
          )}
        </div>
      </div>

      {/* Dept Head KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-stone-200/80 shadow-xs">
          <span className="text-xs font-semibold text-stone-500 block">إجمالي وارد القسم</span>
          <span className="text-2xl sm:text-3xl font-extrabold text-stone-900 font-mono block mt-1">
            {transactions.length}
          </span>
          <span className="text-[11px] text-stone-400 mt-1 block">معاملة ضمن نطاق القسم</span>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-amber-200/80 shadow-xs bg-amber-50/20">
          <span className="text-xs font-semibold text-amber-900 block">طلبات تعديل معلقة</span>
          <span className="text-2xl sm:text-3xl font-extrabold text-amber-800 font-mono block mt-1">
            {pendingModifications.length}
          </span>
          <span className="text-[11px] text-amber-700/80 mt-1 block">تتطلب المراجعة والاعتماد</span>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-stone-200/80 shadow-xs">
          <span className="text-xs font-semibold text-stone-500 block">قيد المراجعة والإجراء</span>
          <span className="text-2xl sm:text-3xl font-extrabold text-[#58141E] font-mono block mt-1">
            {signedByAgList.length}
          </span>
          <span className="text-[11px] text-stone-400 mt-1 block">تتطلب التدقيق أو الإحالة</span>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-stone-200/80 shadow-xs">
          <span className="text-xs font-semibold text-stone-500 block">معدل الإنجاز والتوجيه</span>
          <span className="text-2xl sm:text-3xl font-extrabold text-emerald-700 font-mono block mt-1">
            {stats.total > 0 ? Math.round((stats.dispatchedCount / stats.total) * 100) : 0}%
          </span>
          <span className="text-[11px] text-emerald-600 mt-1 block">تم توجيهه وترحيله</span>
        </div>
      </div>

      {/* Pending Modification Requests Section (Core requirement: مراجعة طلبات تعديل البيانات) */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 border border-stone-200/80 shadow-xs space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-stone-100">
          <div className="flex items-center gap-2">
            <FileEdit className="w-5 h-5 text-[#C5A059]" />
            <h3 className="font-bold text-stone-900 text-sm sm:text-base">
              طلبات تعديل بيانات المعاملات المرفوعة من الموظفين ({pendingModifications.length})
            </h3>
          </div>
          <span className="text-xs text-stone-400">
            مراجعة رسمية تضمن سلامة السجلات القضائية ومنع التعديل العشوائي
          </span>
        </div>

        {pendingModifications.length === 0 ? (
          <div className="py-8 text-center text-xs text-stone-400">
            <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2 opacity-75" />
            <span>لا توجد طلبات تعديل بيانات معلقة حالياً. كافة القيود معتمدة.</span>
          </div>
        ) : (
          <div className="space-y-3">
            {pendingModifications.map((item) => {
              const req = item.modificationRequest!;
              return (
                <div
                  key={item.id}
                  className="p-4 rounded-xl border border-amber-200 bg-amber-50/40 space-y-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-[#58141E] bg-white px-2 py-0.5 rounded border border-amber-200">
                        {item.inboundNumber}
                      </span>
                      <span className="text-stone-700 font-semibold">{item.subject}</span>
                    </div>
                    <span className="text-[11px] text-amber-800 bg-amber-100 px-2 py-0.5 rounded font-bold">
                      بانتظار موافقة مدير القسم
                    </span>
                  </div>

                  <div className="p-3 bg-white rounded-lg border border-stone-200 space-y-2">
                    <div className="flex items-center justify-between text-stone-500 text-[11px]">
                      <span>طالب التعديل: <strong className="text-stone-800">{req.requestedBy}</strong></span>
                      <span className="font-mono">{req.requestedAt}</span>
                    </div>
                    <div>
                      <span className="text-stone-400 font-semibold block text-[10px]">سبب طلب التعديل:</span>
                      <p className="text-stone-800 font-medium">{req.reason}</p>
                    </div>
                    {req.proposedSubject && (
                      <div className="pt-1 text-[11px]">
                        <span className="text-stone-500">الموضوع المقترح: </span>
                        <strong className="text-[#58141E]">{req.proposedSubject}</strong>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      onClick={() => onSelectTransaction(item)}
                      type="button"
                      className="px-3 py-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 font-semibold"
                    >
                      معاينة المعاملة
                    </button>
                    <button
                      onClick={() => onReviewModification(item, req)}
                      type="button"
                      className="px-4 py-1.5 rounded-lg bg-[#58141E] hover:bg-[#4A0E17] text-white font-bold flex items-center gap-1.5 shadow-xs"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#C5A059]" />
                      <span>البت في طلب التعديل</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Routine Under Review Inbound Table */}
      <div className="bg-white rounded-2xl p-5 border border-stone-200/80 shadow-xs space-y-4">
        <div className="flex items-center justify-between pb-2 border-b border-stone-100">
          <h3 className="font-bold text-stone-900 text-xs sm:text-sm">
            المعاملات الموقعة من النائب العام بانتظار استكمال البيانات ({signedByAgList.length})
          </h3>
          <button
            onClick={() => onNavigateTab('inbound')}
            className="text-xs text-[#58141E] font-bold hover:underline"
          >
            عرض كافة المعاملات
          </button>
        </div>

        <div className="divide-y divide-stone-100 text-xs">
          {signedByAgList.map((item) => (
            <div
              key={item.id}
              className="py-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 hover:bg-stone-50 p-2 rounded-xl transition-colors"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-[#58141E]">{item.inboundNumber}</span>
                  <span className="text-[11px] text-stone-500 font-mono">ورود: {item.inboundDate}</span>
                </div>
                <h4
                  onClick={() => onSelectTransaction(item)}
                  className="font-bold text-stone-900 hover:text-[#58141E] cursor-pointer truncate"
                >
                  {item.subject}
                </h4>
                <div className="text-[11px] text-stone-500 flex items-center gap-2">
                  <span>الجهة: {item.senderEntity}</span>
                  <span>•</span>
                  <span>المستلم: {item.receivedBy}</span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => onSelectTransaction(item)}
                  className="p-1.5 rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-100"
                  title="استعراض"
                >
                  <Eye className="w-4 h-4" />
                </button>
                <button
                  onClick={() => onOpenDirective(item)}
                  className="px-3 py-1.5 rounded-lg bg-[#58141E] hover:bg-[#4A0E17] text-white font-bold flex items-center gap-1.5 shadow-xs"
                >
                  <Send className="w-3.5 h-3.5 text-[#C5A059]" />
                  <span>استكمال التوجيه والترحيل</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
