import React, { useEffect, useState } from 'react';
import {
  Scale,
  AlertCircle,
  CheckCircle2,
  FileText,
  Building,
  Eye,
  PenTool,
  Download,
  Calendar,
  Tag,
  MessageSquare,
  ArrowLeft,
  Wallet,
  Building2,
} from 'lucide-react';
import { InboundTransaction, InboundStats, User } from '../../types';
import {
  getUrgencyInfo,
  getStatusInfo,
  getDisplaySequenceNumber,
  getDisplayInboundYear,
} from '../../utils/inboundLogic';
import { api } from '../../api/client';

interface AttorneyGeneralDashboardProps {
  currentUser: User;
  transactions: InboundTransaction[];
  stats: InboundStats;
  onSelectTransaction: (item: InboundTransaction) => void;
  onOpenPdfViewer: (item: InboundTransaction) => void;
  onNavigateTab: (tab: string) => void;
}

export const AttorneyGeneralDashboard: React.FC<AttorneyGeneralDashboardProps> = ({
  currentUser,
  transactions,
  stats,
  onSelectTransaction,
  onOpenPdfViewer,
  onNavigateTab,
}) => {
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [sectionCounts, setSectionCounts] = useState<{
    financeTotal: number;
    financePending: number;
    prosecutionTotal: number;
    prosecutionPending: number;
  }>({
    financeTotal: 0,
    financePending: 0,
    prosecutionTotal: 0,
    prosecutionPending: 0,
  });

  useEffect(() => {
    if (currentUser.role !== 'attorney_general' && currentUser.role !== 'admin') return;
    let active = true;
    const loadSectionCounts = async () => {
      try {
        const [financeRes, prosecutionRes] = await Promise.all([
          api.getSectionRecords('FINANCE'),
          api.getSectionRecords('PROSECUTION_ADMINISTRATION'),
        ]);
        if (!active) return;
        const fin = financeRes.records || [];
        const pros = prosecutionRes.records || [];
        setSectionCounts({
          financeTotal: fin.length,
          financePending: fin.filter((r) => r.status === 'new').length,
          prosecutionTotal: pros.length,
          prosecutionPending: pros.filter((r) => r.status === 'new').length,
        });
      } catch {
        // Ignore gracefully if section endpoints are unavailable
      }
    };
    void loadSectionCounts();
    return () => {
      active = false;
    };
  }, [currentUser.role]);

  // Pending AG Queue: Items awaiting Attorney General review & directive
  const agPendingList = transactions.filter(
    (t) => t.status === 'referred_to_ag' || (t.urgency === 'immediate' && !t.directive)
  );

  const decidedList = transactions.filter(
    (t) => !t.signedDocument && (t.status === 'approved' || t.status === 'rejected' || t.status === 'dispatched' || t.status === 'under_review')
  );

  const handleDownloadPdf = async (item: InboundTransaction) => {
    const att = item.attachmentsList?.[0];
    const attId = att?.id || `att-${item.id}`;
    const attName = att?.name || `${item.inboundNumber}.pdf`;
    setDownloadingId(item.id);
    try {
      await api.downloadAttachmentFile(item.id, attId, attName);
    } catch (err) {
      console.error('[AG PDF Download Error]', err);
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* AG Executive Banner */}
      <div className="bg-gradient-to-r from-[#380B12] via-[#4A0E17] to-[#58141E] text-white rounded-2xl p-6 sm:p-7 shadow-md border border-[#8B2635] flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#C5A059] animate-pulse" />
            <span className="text-xs font-bold text-amber-200">الديوان القضائي الأعلى – مكتب معالي النائب العام</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white font-judicial-traditional">
            واجهة معالي النائب العام لمراجعة الوارد والتوقيع بالقلم
          </h2>
          <p className="text-xs text-amber-100/80 max-w-2xl leading-relaxed">
            استعراض المعاملات الواردة المرحّلة من قلم الوارد، معاينة المستند الأصلي PDF، والتوقيع بالقلم ثم ترحيلها إلى مدير القسم لاستكمال الإجراءات.
          </p>
        </div>

        <div className="px-4 py-2.5 rounded-xl bg-black/25 border border-[#C5A059]/40 text-center shrink-0">
          <span className="text-[11px] text-amber-200/80 block">بانتظار مراجعة معاليكم</span>
          <span className="text-2xl font-extrabold text-[#C5A059] font-mono tabular-nums block mt-0.5">
            {agPendingList.length}
          </span>
        </div>
      </div>

      {/* AG Quick Executive KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-stone-200/80 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-stone-500 block">بانتظار مراجعة النائب العام</span>
            <span className="text-2xl font-extrabold text-[#58141E] font-mono tabular-nums block mt-1">
              {agPendingList.length}
            </span>
            <span className="text-[11px] text-stone-400 mt-1 block">وارد مرحّل جاهز للمعاينة والتأشير</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-[#C5A059] border border-amber-200/60 flex items-center justify-center">
            <Scale className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-stone-200/80 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-stone-500 block">معاملات عاجلة</span>
            <span className="text-2xl font-extrabold text-rose-700 font-mono tabular-nums block mt-1">
              {stats.urgentCount}
            </span>
            <span className="text-[11px] text-rose-600/80 mt-1 block">يتطلب إجراءً سريعاً وأولوية نظر</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-700 border border-rose-200/60 flex items-center justify-center">
            <AlertCircle className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-stone-200/80 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-stone-500 block">تمت المراجعة والتوجيه</span>
            <span className="text-2xl font-extrabold text-emerald-700 font-mono tabular-nums block mt-1">
              {decidedList.length}
            </span>
            <span className="text-[11px] text-stone-400 mt-1 block">صدرت بشأنها تأشيرات وقرارات معتمدة</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200/60 flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Independent Sections Pen-Signing Quick Access */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <button
          type="button"
          onClick={() => onNavigateTab('finance')}
          className="text-right bg-white hover:bg-amber-50/40 p-5 rounded-2xl border border-stone-200 hover:border-[#58141E]/50 shadow-xs transition-all flex items-center justify-between gap-4 group"
        >
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-[#58141E]/10 text-[#58141E] border border-[#58141E]/20 flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-stone-900 group-hover:text-[#58141E]">
                قسم الشئون المالية — التوقيع بالقلم على مرفقات الوارد
              </div>
              <div className="text-xs text-stone-500 mt-1">
                إجمالي القيود: <strong className="font-mono text-stone-800">{sectionCounts.financeTotal}</strong>
                {' • '}
                جديد بانتظار الإجراء: <strong className="font-mono text-[#58141E]">{sectionCounts.financePending}</strong>
              </div>
            </div>
          </div>
          <span className="px-3 py-1.5 rounded-xl bg-[#58141E] text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0">
            <PenTool className="w-3.5 h-3.5 text-[#C5A059]" />
            <span>دخول</span>
            <ArrowLeft className="w-3.5 h-3.5" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('prosecution_admin')}
          className="text-right bg-white hover:bg-amber-50/40 p-5 rounded-2xl border border-stone-200 hover:border-[#58141E]/50 shadow-xs transition-all flex items-center justify-between gap-4 group"
        >
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-[#58141E]/10 text-[#58141E] border border-[#58141E]/20 flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-stone-900 group-hover:text-[#58141E]">
                قسم إدارة النيابات — التوقيع بالقلم على مرفقات الوارد
              </div>
              <div className="text-xs text-stone-500 mt-1">
                إجمالي القيود: <strong className="font-mono text-stone-800">{sectionCounts.prosecutionTotal}</strong>
                {' • '}
                جديد بانتظار الإجراء: <strong className="font-mono text-[#58141E]">{sectionCounts.prosecutionPending}</strong>
              </div>
            </div>
          </div>
          <span className="px-3 py-1.5 rounded-xl bg-[#58141E] text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0">
            <PenTool className="w-3.5 h-3.5 text-[#C5A059]" />
            <span>دخول</span>
            <ArrowLeft className="w-3.5 h-3.5" />
          </span>
        </button>
      </div>

      {/* Main Judicial Inbound Action Queue */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 border border-stone-200/80 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-stone-100">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#58141E]" />
            <h3 className="font-bold text-stone-900 text-sm sm:text-base">
              الوارد المرحّل بانتظار المراجعة والتوجيه ({agPendingList.length})
            </h3>
          </div>
          <span className="text-xs text-stone-500">
            الإجراءات المتاحة: معاينة وتوقيع PDF بالقلم ثم الترحيل إلى مدير القسم
          </span>
        </div>

        <div className="space-y-3.5">
          {agPendingList.length === 0 ? (
            <div className="py-12 text-center text-xs text-stone-400">
              <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2 opacity-80" />
              <span>لا توجد معاملات معلقة بانتظار المراجعة حالياً في ديوان معاليكم.</span>
            </div>
          ) : (
            agPendingList.map((item) => {
              const urgency = getUrgencyInfo(item.urgency);
              const status = getStatusInfo(item.status);
              const seqNum = getDisplaySequenceNumber(item);
              const inbYear = getDisplayInboundYear(item);
              const primaryAttachment = item.attachmentsList?.[0];

              return (
                <div
                  key={item.id}
                  className="p-4 sm:p-5 rounded-xl border border-stone-200 hover:border-[#58141E]/40 hover:bg-stone-50/40 transition-all space-y-3.5 group"
                >
                  {/* Top Metadata Bar: 1. رقم الوارد + 2. السنة + 3. تاريخ الوصول + 6. نوع الوارد + 7. مستوى الأهمية */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono tabular-nums text-xs font-extrabold text-[#58141E] bg-[#58141E]/10 px-2.5 py-1 rounded border border-[#58141E]/20">
                        رقم الوارد: {seqNum}
                      </span>
                      <span className="font-mono tabular-nums text-[11px] font-bold text-stone-700 bg-stone-100 px-2 py-1 rounded border border-stone-200">
                        السنة: {inbYear}
                      </span>
                      <span className="font-mono tabular-nums text-[11px] text-stone-600 bg-stone-50 px-2 py-1 rounded border border-stone-200 flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-[#C5A059]" />
                        تاريخ الوصول: {item.inboundDate}
                      </span>
                      <span className="text-[11px] font-bold text-amber-900 bg-amber-50 px-2.5 py-1 rounded border border-amber-200 flex items-center gap-1">
                        <Tag className="w-3 h-3 text-[#C5A059]" />
                        {item.category}
                      </span>
                      <span className={`text-[11px] font-bold px-2.5 py-1 rounded border ${urgency.badgeClass}`}>
                        الأهمية: {urgency.label}
                      </span>
                    </div>

                    <span className={`text-[11px] font-semibold px-2.5 py-1 rounded border ${status.badgeClass}`}>
                      {status.label}
                    </span>
                  </div>

                  {/* Middle: 4. جهة الورود + 5. موضوع الوارد + 9. الملاحظات الأولية للموظف */}
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-stone-700">
                      <Building className="w-3.5 h-3.5 text-[#C5A059] shrink-0" />
                      <span className="text-stone-500 font-medium">جهة الورود:</span>
                      <span className="text-stone-900">{item.senderEntity}</span>
                    </div>

                    <h4
                      onClick={() => onSelectTransaction(item)}
                      className="text-sm sm:text-base font-bold text-stone-900 group-hover:text-[#58141E] cursor-pointer transition-colors leading-relaxed"
                    >
                      {item.subject}
                    </h4>

                    {item.notes && item.notes.trim() !== '' && (
                      <div className="p-2.5 rounded-lg bg-stone-50 border border-stone-200/80 text-xs text-stone-700 flex items-start gap-2">
                        <MessageSquare className="w-3.5 h-3.5 text-[#58141E] shrink-0 mt-0.5" />
                        <div>
                          <span className="font-bold text-stone-800">الملاحظات الأولية للموظف: </span>
                          <span>{item.notes}</span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Bottom Bar: 8. المستند الأصلي PDF (معاينة + تنزيل) + أزرار القرار القضائي */}
                  <div className="pt-2.5 border-t border-stone-100 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-stone-100 text-stone-800 border border-stone-200">
                        <FileText className="w-3.5 h-3.5 text-[#58141E]" />
                        <span className="font-semibold truncate max-w-[220px]">
                          {primaryAttachment ? primaryAttachment.name : 'المستند الأصلي PDF'}
                        </span>
                        {primaryAttachment?.size && (
                          <span className="font-mono tabular-nums text-[10px] text-stone-500">
                            ({primaryAttachment.size})
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDownloadPdf(item)}
                        disabled={downloadingId === item.id}
                        className="px-3 py-1.5 rounded-lg bg-white hover:bg-stone-100 text-stone-700 border border-stone-300 font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50"
                        title="تنزيل المستند الأصلي PDF"
                      >
                        <Download className="w-3.5 h-3.5 text-[#58141E]" />
                        <span>{downloadingId === item.id ? 'جاري التنزيل...' : 'تنزيل PDF الأصلي'}</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        onClick={() => onOpenPdfViewer(item)}
                        type="button"
                        className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#58141E] to-[#4A0E17] hover:brightness-110 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all border border-[#8B2635]"
                        title="معاينة المستند الأصلي والتوجيه والتوقيع بالقلم الإلكتروني"
                      >
                        <PenTool className="w-4 h-4 text-[#C5A059]" />
                        <span>معاينة وتأشير بالقلم</span>
                      </button>

                      <button
                        onClick={() => onSelectTransaction(item)}
                        type="button"
                        className="px-3 py-2 rounded-xl border border-stone-200 hover:bg-stone-100 text-stone-700 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                      >
                        <Eye className="w-4 h-4 text-stone-500" />
                        <span>كامل البيانات</span>
                      </button>

                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Previously Decided by AG */}
      <div className="bg-white rounded-2xl p-5 border border-stone-200/80 shadow-xs space-y-3">
        <h3 className="font-bold text-stone-900 text-xs sm:text-sm flex items-center justify-between">
          <span>المعاملات المنجزة والصادر بشأنها توجيهات ({decidedList.length})</span>
          <span className="text-[11px] text-stone-400 font-normal">موثقة في السجل القضائي</span>
        </h3>

        <div className="divide-y divide-stone-100 text-xs">
          {decidedList.slice(0, 5).map((item) => {
            const status = getStatusInfo(item.status);
            return (
              <div key={item.id} className="py-3 flex items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono tabular-nums font-bold text-[#58141E]">
                      #{getDisplaySequenceNumber(item)} ({item.inboundNumber})
                    </span>
                    <span className={`text-[10px] border px-2 py-0.5 rounded font-semibold ${status.badgeClass}`}>
                      {status.label}
                    </span>
                  </div>
                  <p className="text-stone-800 truncate font-semibold">{item.subject}</p>
                  {item.directive && (
                    <p className="text-[11px] text-stone-500 font-judicial-traditional">
                      التوجيه: {item.directive.directiveText}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenPdfViewer(item)}
                    className="px-2.5 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 font-semibold flex items-center gap-1"
                    title="معاينة المستند"
                  >
                    <FileText className="w-3.5 h-3.5 text-[#58141E]" />
                    <span>PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectTransaction(item)}
                    className="p-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-600"
                    title="عرض التفاصيل"
                  >
                    <Eye className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
