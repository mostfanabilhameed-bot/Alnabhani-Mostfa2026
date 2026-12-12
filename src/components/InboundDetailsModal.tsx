import React, { useState } from 'react';
import {
  X,
  Printer,
  Scale,
  Calendar,
  Building,
  Hash,
  Paperclip,
  FileText,
  Send,
  History,
  Eye,
  Download,
  Tag,
  AlertCircle,
  MessageSquare,
  ShieldCheck,
} from 'lucide-react';
import { InboundTransaction, UserRole } from '../types';
import {
  getUrgencyInfo,
  getConfidentialityInfo,
  getStatusInfo,
  hasPermission,
  getDisplaySequenceNumber,
  getDisplayInboundYear,
} from '../utils/inboundLogic';
import { api } from '../api/client';
import { JudicialEmblem } from './JudicialEmblem';

interface InboundDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  transaction: InboundTransaction | null;
  onOpenDirective: () => void;
  onOpenPdfViewer?: () => void;
  role: UserRole;
  onUpdateStatus?: (status: InboundTransaction['status']) => void;
}

export const InboundDetailsModal: React.FC<InboundDetailsModalProps> = ({
  isOpen,
  onClose,
  transaction,
  onOpenDirective,
  onOpenPdfViewer,
  role,
}) => {
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState<boolean>(false);

  if (!isOpen || !transaction) return null;

  const urgency = getUrgencyInfo(transaction.urgency);
  const confidentiality = getConfidentialityInfo(transaction.confidentiality);
  const status = getStatusInfo(transaction.status);
  const canDirect = hasPermission(role, 'canAddDirective');
  const displaySeq = getDisplaySequenceNumber(transaction);
  const displayYear = getDisplayInboundYear(transaction);

  const handlePrintCoverSheet = () => {
    window.print();
  };

  const handleDownloadOriginalPdf = async (attId?: string, attName?: string) => {
    setDownloadError(null);
    setIsDownloading(true);
    try {
      const targetId = attId || transaction.attachmentsList?.[0]?.id || `att-${transaction.id}`;
      const targetName = attName || transaction.attachmentsList?.[0]?.name || `${transaction.inboundNumber}.pdf`;
      await api.downloadAttachmentFile(transaction.id, targetId, targetName);
    } catch (err: any) {
      setDownloadError(err.message || 'تعذر تنزيل المستند الأصلي PDF.');
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      dir="rtl"
    >
      <div className="bg-white w-full max-w-4xl rounded-2xl shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[92vh] animate-in fade-in zoom-in-95 duration-150">
        {/* Modal Top Bar */}
        <div className="bg-gradient-to-r from-[#4A0E17] via-[#58141E] to-[#380B12] text-white p-4 sm:p-5 flex items-center justify-between border-b border-[#8B2635] no-print">
          <div className="flex items-center gap-3">
            <JudicialEmblem variant="gold" size="sm" subtitle="مكتب النائب العام" />
            <div className="pr-2 border-r border-white/20">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-amber-200">ملف الوارد رقم:</span>
                <span className="font-mono tabular-nums text-sm font-extrabold bg-[#C5A059] text-[#4A0E17] px-2.5 py-0.5 rounded">
                  {displaySeq}
                </span>
                <span className="font-mono tabular-nums text-xs text-amber-100/80">
                  ({transaction.inboundNumber})
                </span>
              </div>
              <span className="text-[11px] text-stone-300 font-mono tabular-nums">
                السنة: {displayYear} • تاريخ الوصول: {transaction.inboundDate}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handlePrintCoverSheet}
              type="button"
              className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-amber-100 text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <Printer className="w-3.5 h-3.5 text-[#C5A059]" />
              <span>طباعة الغلاف</span>
            </button>
            <button
              onClick={onClose}
              type="button"
              className="p-1.5 rounded-lg text-amber-100/70 hover:text-white hover:bg-white/10 transition-colors"
              aria-label="إغلاق النافذة"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Dossier Content */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1 text-xs">
          {downloadError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{downloadError}</span>
            </div>
          )}

          {/* Status & Importance Header Strip */}
          <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`text-xs font-semibold px-2.5 py-1 rounded border ${status.badgeClass}`}>
                  الحالة: {status.label}
                </span>
                <span className={`text-xs font-bold px-2.5 py-1 rounded border ${urgency.badgeClass}`}>
                  الأهمية: {urgency.fullLabel}
                </span>
                {transaction.confidentiality && transaction.confidentiality !== 'normal' && (
                  <span className={`text-xs font-medium px-2.5 py-1 rounded ${confidentiality.badgeClass}`}>
                    {confidentiality.label}
                  </span>
                )}
              </div>
              <p className="text-stone-500 text-[11px]">
                الموظف المسجّل: <strong className="text-stone-800">{transaction.receivedBy}</strong> ({transaction.receiverDept})
              </p>
            </div>

            <div className="text-center bg-white px-4 py-2 rounded-lg border border-stone-300/80 shadow-2xs shrink-0">
              <div className="font-mono text-xs tracking-widest text-stone-800 font-bold">
                ||| | |||| | ||| |||| | |||
              </div>
              <span className="font-mono tabular-nums text-[10px] text-stone-500 font-bold block mt-0.5">
                {transaction.inboundNumber}
              </span>
            </div>
          </div>

          {/* All Core Inbound Fields Grid (Items 1-7) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="p-3 rounded-xl bg-stone-50 border border-stone-200/80">
              <span className="text-stone-500 text-[10px] font-semibold flex items-center gap-1 mb-1">
                <Hash className="w-3 h-3 text-[#58141E]" />
                رقم الوارد
              </span>
              <span className="font-mono tabular-nums font-extrabold text-[#58141E] text-sm block">
                {displaySeq}
              </span>
              <span className="font-mono tabular-nums text-[10px] text-stone-400 block">
                {transaction.inboundNumber}
              </span>
            </div>

            <div className="p-3 rounded-xl bg-stone-50 border border-stone-200/80">
              <span className="text-stone-500 text-[10px] font-semibold flex items-center gap-1 mb-1">
                <Calendar className="w-3 h-3 text-[#58141E]" />
                السنة
              </span>
              <span className="font-mono tabular-nums font-bold text-stone-900 text-sm block">
                {displayYear}
              </span>
            </div>

            <div className="p-3 rounded-xl bg-stone-50 border border-stone-200/80 col-span-2 sm:col-span-1 lg:col-span-2">
              <span className="text-stone-500 text-[10px] font-semibold flex items-center gap-1 mb-1">
                <Calendar className="w-3 h-3 text-[#58141E]" />
                تاريخ الوصول
              </span>
              <span className="font-mono tabular-nums font-bold text-stone-900 text-xs sm:text-sm block">
                {transaction.inboundDate}
              </span>
            </div>

            <div className="p-3 rounded-xl bg-stone-50 border border-stone-200/80">
              <span className="text-stone-500 text-[10px] font-semibold flex items-center gap-1 mb-1">
                <Tag className="w-3 h-3 text-[#58141E]" />
                نوع الوارد
              </span>
              <span className="font-bold text-[#58141E] text-xs block">
                {transaction.category}
              </span>
            </div>

            <div className="p-3 rounded-xl bg-stone-50 border border-stone-200/80">
              <span className="text-stone-500 text-[10px] font-semibold block mb-1">مستوى الأهمية</span>
              <span className="font-bold text-stone-900 text-xs block">{urgency.label}</span>
              <span className="text-[10px] text-stone-500 block">{urgency.description}</span>
            </div>
          </div>

          {/* Sender Entity & Subject & Clerk Initial Notes (Items 4, 5, 9) */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-4 p-4 rounded-xl bg-white border border-stone-200 shadow-2xs space-y-1">
              <span className="text-stone-400 font-semibold block text-[11px]">جهة الورود:</span>
              <div className="font-bold text-stone-900 text-xs sm:text-sm flex items-center gap-1.5">
                <Building className="w-4 h-4 text-[#C5A059] shrink-0" />
                <span>{transaction.senderEntity}</span>
              </div>
              {transaction.senderDepartment && (
                <span className="text-[11px] text-stone-500 block">{transaction.senderDepartment}</span>
              )}
            </div>

            <div className="md:col-span-8 p-4 rounded-xl bg-white border border-stone-200 shadow-2xs space-y-1.5">
              <span className="text-stone-400 font-semibold block text-[11px]">موضوع الوارد (العنوان):</span>
              <h3 className="text-sm sm:text-base font-bold text-stone-900 leading-relaxed">
                {transaction.subject}
              </h3>
            </div>
          </div>

          {/* Item 9: الملاحظات الأولية للموظف */}
          <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200/90 space-y-1">
            <span className="text-stone-600 font-bold text-[11px] flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-[#58141E]" />
              الملاحظات الأولية للموظف:
            </span>
            <p className="text-stone-800 text-xs leading-relaxed">
              {transaction.notes && transaction.notes.trim() !== ''
                ? transaction.notes
                : 'لا توجد ملاحظات أولية مسجلة من الموظف.'}
            </p>
          </div>

          {/* Item 8: المستند الأصلي PDF مع إمكانية المعاينة والتنزيل */}
          <div className="space-y-2.5">
            <h4 className="font-bold text-stone-900 text-xs sm:text-sm flex items-center gap-1.5">
              <Paperclip className="w-4 h-4 text-[#58141E]" />
              <span>المستند الأصلي المرفق (PDF) ({transaction.attachmentsList?.length || 0})</span>
            </h4>

            {(!transaction.attachmentsList || transaction.attachmentsList.length === 0) ? (
              <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 text-stone-500 text-center">
                لا يوجد مرفق مسجل لهذه المعاملة.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5">
                {transaction.attachmentsList.map((att, idx) => (
                  <div
                    key={att.id || idx}
                    className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-[#58141E]/10 text-[#58141E] flex items-center justify-center shrink-0">
                        <FileText className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-stone-900 text-xs sm:text-sm truncate">
                            {att.name}
                          </span>
                          <span className="font-mono tabular-nums text-[10px] text-stone-500 bg-white px-1.5 py-0.5 rounded border border-stone-200 shrink-0">
                            {att.size}
                          </span>
                        </div>
                        {att.sha256 && (
                          <span className="font-mono text-[10px] text-stone-400 flex items-center gap-1 mt-0.5 truncate">
                            <ShieldCheck className="w-3 h-3 text-emerald-600 shrink-0" />
                            SHA-256: {att.sha256.slice(0, 20)}...
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {onOpenPdfViewer && (
                        <button
                          type="button"
                          onClick={onOpenPdfViewer}
                          className="px-3.5 py-2 rounded-xl bg-[#58141E] hover:bg-[#4A0E17] text-white text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#C5A059]" />
                          <span>{role === 'attorney_general' || role === 'admin' ? 'معاينة وتأشير المستند' : 'معاينة المستند PDF'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isDownloading}
                        onClick={() => handleDownloadOriginalPdf(att.id, att.name)}
                        className="px-3.5 py-2 rounded-xl bg-white hover:bg-stone-100 text-stone-800 border border-stone-300 text-xs font-bold flex items-center gap-1.5 transition-colors disabled:opacity-50"
                      >
                        <Download className="w-3.5 h-3.5 text-[#58141E]" />
                        <span>{isDownloading ? 'جاري التنزيل...' : 'تنزيل الأصل PDF'}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Official Directive Section (التأشير والتوجيه القضائي) */}
          <div className="p-4 sm:p-5 rounded-2xl bg-amber-50/60 border border-amber-200/80 shadow-2xs space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-amber-200/60">
              <div className="flex items-center gap-2">
                <Scale className="w-4 h-4 text-[#58141E]" />
                <h4 className="font-bold text-stone-900 text-xs sm:text-sm">
                  التأشير والتوجيه القضائي
                </h4>
              </div>

              {canDirect && !transaction.isLocked && (
                <button
                  onClick={onOpenDirective}
                  type="button"
                  className="px-3 py-1.5 rounded-lg bg-[#58141E] hover:bg-[#4A0E17] text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors"
                >
                  <Send className="w-3.5 h-3.5 text-[#C5A059]" />
                  <span>{transaction.directive ? 'تحديث التأشيرة' : 'إصدار تأشيرة وتوجيه'}</span>
                </button>
              )}
            </div>

            {transaction.directive ? (
              <div className="space-y-2">
                <p className="font-judicial-traditional text-sm sm:text-base text-stone-900 leading-relaxed bg-white/80 p-3.5 rounded-xl border border-amber-200/70">
                  {transaction.directive.directiveText}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-600 pt-1">
                  <div>
                    <span>الإحالة إلى: </span>
                    <strong className="text-stone-900">{transaction.directive.directedAt}</strong>
                    <span className="mx-2">•</span>
                    <span>الإجراء: </span>
                    <strong className="text-[#58141E]">{transaction.directive.actionRequired}</strong>
                  </div>
                  <div className="font-medium text-stone-500">
                    بواسطة: <strong className="text-[#58141E]">{transaction.directive.directedBy}</strong> ({transaction.directive.date})
                  </div>
                </div>
              </div>
            ) : (
              <div className="py-4 text-center text-xs text-stone-500">
                بانتظار مراجعة وتوجيه معالي النائب العام.
                {canDirect && (
                  <span className="block text-[11px] text-[#58141E] font-semibold mt-1">
                    يمكنكم معاينة المستند الأصلي والتوقيع بالقلم الإلكتروني أو إصدار توجيه نصي مباشر.
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Timeline of Actions */}
          <div className="space-y-3 pt-2 border-t border-stone-100">
            <h4 className="font-bold text-stone-900 text-xs flex items-center gap-1.5">
              <History className="w-4 h-4 text-[#C5A059]" />
              <span>سجل التتبع والمحطات الإجرائية</span>
            </h4>
            <div className="relative pl-2 pr-4 space-y-4 before:absolute before:right-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-stone-200">
              {transaction.timeline?.map((step, idx) => (
                <div key={idx} className="relative pr-6">
                  <span className="absolute right-0 top-1 w-4 h-4 rounded-full bg-[#58141E] border-2 border-white text-white flex items-center justify-center text-[8px]" />
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-stone-900 text-xs">{step.action}</span>
                      <span className="font-mono tabular-nums text-[10px] text-stone-400">{step.timestamp}</span>
                    </div>
                    <p className="text-[11px] text-stone-600">
                      القائم بالإجراء: <strong className="text-stone-800">{step.actor}</strong>
                    </p>
                    {step.notes && (
                      <p className="text-[11px] text-stone-500 bg-stone-50 p-1.5 rounded border border-stone-100 mt-1">
                        {step.notes}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-4 bg-stone-50 border-t border-stone-200 flex items-center justify-between no-print">
          <div className="text-[11px] text-stone-500">
            النظام الإداري للنيابة العامة – مكتب معالي النائب العام
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-stone-200 hover:bg-stone-300 text-stone-800 font-bold text-xs"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
};
