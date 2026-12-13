import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FileText,
  LockKeyhole,
  Paperclip,
  PlusCircle,
  RefreshCw,
  Search,
  ShieldAlert,
  Save,
  Archive,
  X,
  Download,
  Eye,
  Clock,
  CheckCircle2,
  AlertCircle,
  Inbox,
  FileSpreadsheet,
  Filter,
  PenTool,
} from 'lucide-react';
import { SectionCode, SectionInboundRecord, User } from '../types';
import { SECTION_DEFINITIONS, canAccessSection, hasUserPermission } from '../utils/permissionGuard';
import { api } from '../api/client';
import { PdfViewerModal } from './pdf/PdfViewerModal';

interface SectionWorkspaceViewProps {
  section: Exclude<SectionCode, 'PRIMARY_INBOUND'>;
  currentUser: User;
  onOpenNewInboundModal: (confidential?: boolean) => void;
  onNavigateReports?: () => void;
}

const STATUS_LABELS: Record<SectionInboundRecord['status'], { label: string; badgeClass: string }> = {
  new: { label: 'جديد', badgeClass: 'bg-sky-50 text-sky-800 border-sky-200' },
  in_progress: { label: 'قيد الإجراء', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' },
  completed: { label: 'مكتمل', badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  archived: { label: 'مؤرشف', badgeClass: 'bg-stone-100 text-stone-600 border-stone-200' },
};

const URGENCY_LABELS: Record<string, { label: string; badgeClass: string }> = {
  top_urgent: { label: 'عاجل جداً', badgeClass: 'bg-rose-50 text-rose-800 border-rose-200' },
  immediate: { label: 'فوري', badgeClass: 'bg-red-50 text-red-800 border-red-200' },
  urgent: { label: 'عاجل', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' },
  routine: { label: 'عادي', badgeClass: 'bg-stone-50 text-stone-600 border-stone-200' },
};

export const SectionWorkspaceView: React.FC<SectionWorkspaceViewProps> = ({
  section,
  currentUser,
  onOpenNewInboundModal,
  onNavigateReports,
}) => {
  const definition = SECTION_DEFINITIONS[section];
  const isSupervisor = currentUser.role === 'admin' || currentUser.role === 'attorney_general';
  const canEditMetadata = hasUserPermission(currentUser, 'canEditInbound');
  const canProcessWorkflow =
    canEditMetadata || (currentUser.role === 'clerk' && canAccessSection(currentUser, section));
  const canArchive = hasUserPermission(currentUser, 'canArchive');
  const canViewReports = hasUserPermission(currentUser, 'canViewReports');
  const canCreateSecret =
    (section === 'FINANCE' &&
      (currentUser.role === 'admin' || currentUser.role === 'finance_general_manager')) ||
    (section === 'PROSECUTION_ADMINISTRATION' &&
      (currentUser.role === 'admin' || currentUser.role === 'prosecution_general_manager'));
  const canPenSign = currentUser.role === 'attorney_general' || currentUser.role === 'admin';

  const [records, setRecords] = useState<SectionInboundRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'all' | SectionInboundRecord['status']>('all');
  const [urgency, setUrgency] = useState<'all' | string>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [selected, setSelected] = useState<SectionInboundRecord | null>(null);
  const [signingRecord, setSigningRecord] = useState<SectionInboundRecord | null>(null);
  const [draft, setDraft] = useState<Partial<SectionInboundRecord>>({});
  const [saving, setSaving] = useState(false);
  const [actions, setActions] = useState<any[]>([]);
  const [signedFile, setSignedFile] = useState<File | null>(null);
  const [directiveText, setDirectiveText] = useState('');

  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const revokePreview = useCallback(() => {
    setPreviewBlobUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, []);

  useEffect(() => () => revokePreview(), [revokePreview]);

  const loadRecords = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.getSectionRecords(section, {
        search,
        status,
        urgency,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
      });
      setRecords(result.records);
    } catch (err: any) {
      setError(err.message || 'تعذر تحميل قيود القسم.');
    } finally {
      setLoading(false);
    }
  }, [section, search, status, urgency, dateFrom, dateTo]);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  const kpis = useMemo(() => {
    return {
      total: records.length,
      newCount: records.filter((r) => r.status === 'new').length,
      inProgressCount: records.filter((r) => r.status === 'in_progress').length,
      completedCount: records.filter((r) => r.status === 'completed').length,
      urgentCount: records.filter((r) => r.urgency === 'top_urgent' || r.urgency === 'immediate' || r.urgency === 'urgent').length,
    };
  }, [records]);

  const saveSelected = async () => {
    if (!selected || !canProcessWorkflow) return;
    setSaving(true);
    setError(null);
    try {
      const payload = canEditMetadata
        ? {
            senderEntity: draft.senderEntity,
            subject: draft.subject,
            category: draft.category,
            urgency: draft.urgency,
            notes: draft.notes,
            status: draft.status,
          }
        : {
            notes: draft.notes,
            status: draft.status,
          };
      const result = await api.updateSectionRecord(section, selected.id, payload);
      setRecords((items) => items.map((item) => (item.id === result.record.id ? result.record : item)));
      setSelected(result.record);
      setDraft(result.record);
    } catch (err: any) {
      setError(err.message || 'تعذر حفظ التعديل.');
    } finally {
      setSaving(false);
    }
  };

  const archiveSelected = async () => {
    if (
      !selected ||
      !canArchive ||
      !window.confirm('سيتم أرشفة القيد دون حذف بياناته أو مرفقه. هل تتابع؟')
    )
      return;
    setSaving(true);
    setError(null);
    try {
      const result = await api.archiveSectionRecord(section, selected.id);
      setRecords((items) => items.map((item) => (item.id === result.record.id ? result.record : item)));
      setSelected(result.record);
      setDraft(result.record);
    } catch (err: any) {
      setError(err.message || 'تعذر أرشفة القيد.');
    } finally {
      setSaving(false);
    }
  };

  const openDetails = async (record: SectionInboundRecord) => {
    revokePreview();
    setSelected(record);
    setDraft(record);
    setActions([]);
    setDirectiveText('');
    setSignedFile(null);
    try {
      const result = await api.getSectionActions(section, record.id);
      setActions(result.actions);
    } catch (err: any) {
      setError(err.message || 'تعذر تحميل سجل الإجراءات.');
    }
  };

  const closeDetails = () => {
    revokePreview();
    setSelected(null);
  };

  const handlePreviewAttachment = async (record: SectionInboundRecord) => {
    if (selected?.id !== record.id) {
      await openDetails(record);
    }
    revokePreview();
    setPreviewLoading(true);
    setError(null);
    try {
      const url = await api.getSectionAttachmentBlobUrl(section, record.id);
      setPreviewBlobUrl(url);
    } catch (err: any) {
      setError(err.message || 'تعذر فتح معاينة المرفق.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleDownloadAttachment = async (record: SectionInboundRecord) => {
    setError(null);
    try {
      await api.downloadSectionAttachment(
        section,
        record.id,
        record.attachmentName || `${record.inboundNumber}.pdf`
      );
    } catch (err: any) {
      setError(err.message || 'تعذر تنزيل المرفق.');
    }
  };

  const handleDownloadSignedPdf = async (record: SectionInboundRecord, action: any) => {
    setError(null);
    try {
      await api.downloadSectionSignedPdf(
        section,
        record.id,
        action.id,
        action.signed_file_name || action.signed_pdf_name || `signed_${record.inboundNumber}.pdf`
      );
    } catch (err: any) {
      setError(err.message || 'تعذر تنزيل المستند الموقع.');
    }
  };

  const signSelected = async () => {
    if (!selected || !signedFile) return;
    setSaving(true);
    setError(null);
    try {
      const result = await api.signSectionRecord(section, selected.id, signedFile);
      setActions((items) => [...items, result.action]);
      setSignedFile(null);
    } catch (err: any) {
      setError(err.message || 'تعذر حفظ المرفق الموقع.');
    } finally {
      setSaving(false);
    }
  };

  const directiveSelected = async () => {
    if (!selected || !directiveText.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const result = await api.addSectionDirective(section, selected.id, { directiveText });
      setActions((items) => [...items, result.action]);
      setDirectiveText('');
    } catch (err: any) {
      setError(err.message || 'تعذر اعتماد التوجيه.');
    } finally {
      setSaving(false);
    }
  };

  const resetFilters = () => {
    setSearch('');
    setStatus('all');
    setUrgency('all');
    setDateFrom('');
    setDateTo('');
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200" dir="rtl">
      {/* Section Header */}
      <div className="bg-white rounded-2xl p-6 sm:p-7 border border-stone-200/80 shadow-xs">
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#C5A059]" />
              <span className="text-xs font-bold text-[#58141E]">
                مساحة القسم المستقلة: {definition.shortLabel}
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-stone-900">
              {definition.label}
            </h2>
            <p className="text-xs text-stone-500 mt-2 max-w-3xl leading-relaxed">
              بيئة عمل مستقلة تماماً لقسم {definition.label}؛ تحتوي على سجل معاملات خاص وترقيم سنوي منفصل ومجلد مرفقات معزول وتقارير مخصصة للقسم فقط.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
              <LockKeyhole className="w-4 h-4" />
              <span>{isSupervisor ? 'إشراف عام (داخل القسم المحدد)' : `نطاق معزول: ${definition.shortLabel}`}</span>
            </div>
            {hasUserPermission(currentUser, 'canCreateInbound') && (
              <button
                type="button"
                onClick={() => onOpenNewInboundModal(false)}
                className="px-4 py-2.5 rounded-xl bg-[#58141E] hover:bg-[#4A0E17] text-white text-xs font-bold flex items-center gap-2 transition-colors"
              >
                <PlusCircle className="w-4 h-4 text-[#C5A059]" />
                <span>تسجيل معاملة جديدة</span>
              </button>
            )}
            {canCreateSecret && (
              <button
                type="button"
                onClick={() => onOpenNewInboundModal(true)}
                className="px-4 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold flex items-center gap-2 transition-colors"
              >
                <ShieldAlert className="w-4 h-4" />
                <span>معاملة سرية</span>
              </button>
            )}
            {canViewReports && onNavigateReports && (
              <button
                type="button"
                onClick={onNavigateReports}
                className="px-3.5 py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-stone-800 text-xs font-bold flex items-center gap-2 transition-colors"
              >
                <FileSpreadsheet className="w-4 h-4 text-[#C5A059]" />
                <span>تقارير القسم</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Section KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="bg-white p-4 rounded-2xl border border-stone-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-stone-500">
            <span>إجمالي معاملات القسم</span>
            <Inbox className="w-4 h-4 text-[#58141E]" />
          </div>
          <div className="mt-2 text-2xl font-extrabold font-mono text-stone-900">{kpis.total}</div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-stone-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-sky-700">
            <span>معاملات جديدة</span>
            <FileText className="w-4 h-4 text-sky-600" />
          </div>
          <div className="mt-2 text-2xl font-extrabold font-mono text-sky-900">{kpis.newCount}</div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-stone-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-amber-700">
            <span>قيد الإجراء</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl font-extrabold font-mono text-amber-900">{kpis.inProgressCount}</div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-stone-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-emerald-700">
            <span>مكتملة الإجراء</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-extrabold font-mono text-emerald-900">{kpis.completedCount}</div>
        </div>
        <div className="bg-rose-50/60 p-4 rounded-2xl border border-rose-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-rose-800">
            <span>عاجل وفوري</span>
            <AlertCircle className="w-4 h-4 text-rose-600" />
          </div>
          <div className="mt-2 text-2xl font-extrabold font-mono text-rose-900">{kpis.urgentCount}</div>
        </div>
      </div>

      {/* Filters + Records Table */}
      <div className="bg-white rounded-2xl border border-stone-200/80 shadow-xs overflow-hidden">
        <div className="p-4 bg-stone-50/80 border-b border-stone-200 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-[#58141E]" />
              <h3 className="font-bold text-sm text-stone-900">سجل معاملات {definition.label}</h3>
            </div>
            <div className="flex items-center gap-2">
              {(search || status !== 'all' || urgency !== 'all' || dateFrom || dateTo) && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-3 py-1.5 rounded-lg bg-white border border-stone-200 text-xs font-semibold text-stone-600 hover:bg-stone-100"
                >
                  إعادة ضبط الفلاتر
                </button>
              )}
              <button
                type="button"
                onClick={() => void loadRecords()}
                disabled={loading}
                className="px-3 py-1.5 rounded-lg bg-white border border-stone-200 text-xs font-semibold text-stone-700 flex items-center gap-1.5 hover:bg-stone-100"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>تحديث</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
            <label className="relative lg:col-span-2">
              <Search className="absolute right-2.5 top-2.5 w-4 h-4 text-stone-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث برقم المعاملة أو الجهة أو الموضوع داخل القسم..."
                className="w-full rounded-xl border border-stone-200 bg-white pr-8 pl-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#58141E]/25"
              />
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as 'all' | SectionInboundRecord['status'])}
              className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs"
            >
              <option value="all">كل الحالات</option>
              <option value="new">جديد</option>
              <option value="in_progress">قيد الإجراء</option>
              <option value="completed">مكتمل</option>
              <option value="archived">مؤرشف</option>
            </select>
            <select
              value={urgency}
              onChange={(e) => setUrgency(e.target.value)}
              className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs"
            >
              <option value="all">كل درجات الأسبقية</option>
              <option value="top_urgent">عاجل جداً</option>
              <option value="immediate">فوري</option>
              <option value="urgent">عاجل</option>
              <option value="routine">عادي</option>
            </select>
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                title="من تاريخ"
                className="w-1/2 rounded-xl border border-stone-200 bg-white px-2 py-2 text-[11px]"
              />
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                title="إلى تاريخ"
                className="w-1/2 rounded-xl border border-stone-200 bg-white px-2 py-2 text-[11px]"
              />
            </div>
          </div>
        </div>

        {error && (
          <div className="m-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
            {error}
          </div>
        )}

        {successNotice && (
          <div className="m-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center justify-between gap-2">
            <span className="font-semibold">{successNotice}</span>
            <button
              type="button"
              onClick={() => setSuccessNotice(null)}
              className="text-emerald-700 hover:text-emerald-900"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {loading ? (
          <div className="p-8 text-center text-xs text-stone-500">جارٍ تحميل قيود القسم...</div>
        ) : records.length === 0 ? (
          <div className="p-8 text-center text-xs text-stone-500">
            لا توجد قيود مطابقة داخل قسم {definition.label}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-stone-50 text-stone-600 border-b border-stone-200">
                <tr>
                  <th className="p-3">رقم المعاملة</th>
                  <th className="p-3">الجهة</th>
                  <th className="p-3">الموضوع</th>
                  <th className="p-3">الأسبقية</th>
                  <th className="p-3">الحالة</th>
                  <th className="p-3">السرية</th>
                  <th className="p-3">تاريخ القيد</th>
                  <th className="p-3">المرفقات والإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {records.map((record) => {
                  const statusMeta = STATUS_LABELS[record.status] || STATUS_LABELS.new;
                  const urgencyMeta = URGENCY_LABELS[record.urgency] || URGENCY_LABELS.routine;
                  return (
                    <tr key={record.id} className="hover:bg-stone-50/70">
                      <td className="p-3 font-mono font-bold text-[#58141E] whitespace-nowrap">
                        {record.inboundNumber}
                      </td>
                      <td className="p-3 text-stone-700">{record.senderEntity}</td>
                      <td className="p-3 font-semibold text-stone-900 max-w-xs truncate">
                        {record.subject}
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${urgencyMeta.badgeClass}`}>
                          {urgencyMeta.label}
                        </span>
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${statusMeta.badgeClass}`}>
                          {statusMeta.label}
                        </span>
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        {record.isConfidential ? (
                          <span className="text-amber-700 font-semibold inline-flex items-center gap-1">
                            <ShieldAlert className="w-3.5 h-3.5" />
                            سرية
                          </span>
                        ) : (
                          <span className="text-stone-500">عادية</span>
                        )}
                      </td>
                      <td className="p-3 font-mono text-[11px] text-stone-500 whitespace-nowrap">
                        {record.createdAt ? record.createdAt.slice(0, 10) : '-'}
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          {canPenSign && record.status !== 'archived' && (
                            <button
                              type="button"
                              onClick={() => setSigningRecord(record)}
                              className="px-2.5 py-1 rounded-lg bg-[#58141E] hover:bg-[#4A0E17] text-white text-[11px] font-bold inline-flex items-center gap-1 shadow-xs"
                              title="فتح المرفق والتوقيع بالقلم مباشرة"
                            >
                              <PenTool className="w-3.5 h-3.5 text-[#C5A059]" />
                              <span>توقيع بالقلم</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handlePreviewAttachment(record)}
                            className="px-2 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 text-[11px] font-semibold inline-flex items-center gap-1"
                            title="معاينة المرفق"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>معاينة</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDownloadAttachment(record)}
                            className="px-2 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 text-[11px] font-semibold inline-flex items-center gap-1"
                            title="تنزيل المرفق"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>تنزيل</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void openDetails(record)}
                            className="px-2.5 py-1 rounded-lg bg-[#58141E]/10 hover:bg-[#58141E]/20 text-[#58141E] text-[11px] font-bold"
                          >
                            تفاصيل / معالجة
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Record Details / Processing / PDF Preview Modal */}
      {selected && (
        <div className="fixed inset-0 z-40 bg-stone-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl p-5 space-y-4 my-6" dir="rtl">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <div>
                <h3 className="font-bold text-base text-stone-900">
                  معاملة القسم {selected.inboundNumber}
                </h3>
                <p className="text-xs text-stone-500 mt-1">
                  {definition.label} — {selected.isConfidential ? 'معاملة سرية مقيدة' : 'معاملة عادية'} — مسجل بواسطة: {selected.registeredByName}
                </p>
              </div>
              <button
                type="button"
                onClick={closeDetails}
                className="p-1.5 rounded-lg hover:bg-stone-100 text-stone-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label className="text-xs font-semibold text-stone-600">
                الجهة الوارد منها
                <input
                  value={String(draft.senderEntity || '')}
                  disabled={!canEditMetadata || saving}
                  onChange={(e) => setDraft((v) => ({ ...v, senderEntity: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-xs font-normal disabled:bg-stone-50"
                />
              </label>

              <label className="text-xs font-semibold text-stone-600">
                الموضوع
                <input
                  value={String(draft.subject || '')}
                  disabled={!canEditMetadata || saving}
                  onChange={(e) => setDraft((v) => ({ ...v, subject: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-xs font-normal disabled:bg-stone-50"
                />
              </label>

              <label className="text-xs font-semibold text-stone-600">
                التصنيف
                <input
                  value={String(draft.category || '')}
                  disabled={!canEditMetadata || saving}
                  onChange={(e) => setDraft((v) => ({ ...v, category: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-xs font-normal disabled:bg-stone-50"
                />
              </label>

              <label className="text-xs font-semibold text-stone-600">
                الأسبقية
                <select
                  value={draft.urgency || 'routine'}
                  disabled={!canEditMetadata || saving}
                  onChange={(e) =>
                    setDraft((v) => ({
                      ...v,
                      urgency: e.target.value as SectionInboundRecord['urgency'],
                    }))
                  }
                  className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-xs font-normal disabled:bg-stone-50"
                >
                  <option value="routine">عادي</option>
                  <option value="urgent">عاجل</option>
                  <option value="immediate">فوري</option>
                  <option value="top_urgent">عاجل جداً</option>
                </select>
              </label>

              <label className="text-xs font-semibold text-stone-600">
                حالة المعالجة داخل القسم
                <select
                  value={draft.status || 'new'}
                  disabled={!canProcessWorkflow || saving}
                  onChange={(e) =>
                    setDraft((v) => ({ ...v, status: e.target.value as SectionInboundRecord['status'] }))
                  }
                  className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-xs font-normal disabled:bg-stone-50"
                >
                  <option value="new">جديد</option>
                  <option value="in_progress">قيد الإجراء</option>
                  <option value="completed">مكتمل</option>
                  {canArchive && <option value="archived">مؤرشف</option>}
                </select>
              </label>

              <label className="text-xs font-semibold text-stone-600">
                ملاحظات المتابعة والإجراء
                <input
                  value={String(draft.notes || '')}
                  disabled={!canProcessWorkflow || saving}
                  onChange={(e) => setDraft((v) => ({ ...v, notes: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-xs font-normal disabled:bg-stone-50"
                />
              </label>
            </div>

            {/* Attachment toolbar & inline preview */}
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-stone-700">
                  <Paperclip className="w-4 h-4 text-[#58141E]" />
                  <span className="font-semibold">{selected.attachmentName}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {canPenSign && selected.status !== 'archived' && (
                    <button
                      type="button"
                      onClick={() => setSigningRecord(selected)}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <PenTool className="w-3.5 h-3.5" />
                      <span>توقيع بالقلم مباشرة</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handlePreviewAttachment(selected)}
                    disabled={previewLoading}
                    className="px-3 py-1.5 rounded-lg bg-white border border-stone-200 text-xs font-semibold text-stone-700 inline-flex items-center gap-1.5 hover:bg-stone-100"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>{previewLoading ? 'جارٍ التحميل...' : 'معاينة المرفق'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadAttachment(selected)}
                    className="px-3 py-1.5 rounded-lg bg-[#58141E] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#4A0E17]"
                  >
                    <Download className="w-3.5 h-3.5 text-[#C5A059]" />
                    <span>تنزيل PDF</span>
                  </button>
                </div>
              </div>

              {previewBlobUrl && (
                <div className="rounded-xl overflow-hidden border border-stone-300 bg-white">
                  <iframe
                    src={previewBlobUrl}
                    title={`معاينة مرفق ${selected.inboundNumber}`}
                    className="w-full h-80"
                  />
                </div>
              )}
            </div>

            {/* AG / Admin Signature & Directive Box */}
            {canPenSign && (
              <div className="border-t border-stone-200 pt-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-[#58141E]">
                    توقيع النائب العام والتوجيه بالقلم
                  </div>
                  {selected.status !== 'archived' && (
                    <button
                      type="button"
                      onClick={() => setSigningRecord(selected)}
                      className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#58141E] to-[#4A0E17] hover:brightness-110 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs"
                    >
                      <PenTool className="w-3.5 h-3.5 text-[#C5A059]" />
                      <span>فتح المرفق للتوقيع بالقلم داخل النظام</span>
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 items-center">
                  <input
                    type="file"
                    accept="application/pdf"
                    onChange={(e) => setSignedFile(e.target.files?.[0] || null)}
                    className="text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => void signSelected()}
                    disabled={saving || !signedFile}
                    className="px-3 py-2 rounded-lg bg-[#58141E] disabled:opacity-50 text-white text-xs font-bold"
                  >
                    رفع المرفق الموقع
                  </button>
                </div>
                <textarea
                  value={directiveText}
                  onChange={(e) => setDirectiveText(e.target.value)}
                  placeholder="منطوق التوجيه أو التأشيرة"
                  className="w-full rounded-lg border border-stone-200 px-3 py-2 text-xs"
                  rows={2}
                />
                <button
                  type="button"
                  onClick={() => void directiveSelected()}
                  disabled={
                    saving ||
                    !directiveText.trim() ||
                    !actions.some((action) => action.action_type === 'signature')
                  }
                  className="px-3 py-2 rounded-lg bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold"
                >
                  اعتماد التوجيه وقفل المعاملة
                </button>
              </div>
            )}

            {/* Recorded Section Actions / Signed PDFs */}
            {actions.length > 0 && (
              <div className="space-y-1.5 border-t border-stone-200 pt-3">
                <div className="text-xs font-bold text-stone-700">سجل التوقيعات والتوجيهات</div>
                {actions.map((action) => {
                  const hasSignedFile = Boolean(
                    action.signedDownloadUrl || action.signed_pdf_path || action.signed_file_name
                  );
                  return (
                    <div
                      key={action.id}
                      className="text-[11px] text-stone-700 bg-stone-50 rounded-lg p-2.5 flex items-center justify-between gap-2"
                    >
                      <div>
                        <span>
                          {action.action_type === 'signature'
                            ? `تم توقيع المرفق بالقلم بواسطة ${action.signed_by_name}`
                            : action.action_type === 'directive'
                            ? `تم اعتماد التوجيه بواسطة ${action.signed_by_name}${action.directive_text ? `: ${action.directive_text}` : ''}`
                            : action.action_type === 'created'
                            ? `تم تسجيل المعاملة بواسطة ${action.signed_by_name}${action.details ? ` — ${action.details}` : ''}`
                            : action.action_type === 'updated'
                            ? `تم تحديث المعاملة بواسطة ${action.signed_by_name}${action.details ? ` — ${action.details}` : ''}`
                            : `${action.signed_by_name}${action.directive_text || action.details ? `: ${action.directive_text || action.details}` : ''}`}
                        </span>
                        {(action.signed_at || action.directed_at || action.created_at) && (
                          <span className="block text-[10px] text-stone-400 font-mono mt-0.5">
                            {String(action.signed_at || action.directed_at || action.created_at).slice(0, 19).replace('T', ' ')}
                          </span>
                        )}
                      </div>
                      {action.action_type === 'signature' && hasSignedFile && (
                        <button
                          type="button"
                          onClick={() => void handleDownloadSignedPdf(selected, action)}
                          className="px-2.5 py-1 rounded bg-white border border-stone-200 text-[#58141E] font-bold inline-flex items-center gap-1 shrink-0"
                        >
                          <Download className="w-3 h-3" />
                          تنزيل الموقع
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Modal Footer */}
            <div className="flex justify-between items-center border-t border-stone-200 pt-3">
              <span className="text-[11px] text-stone-500">
                {canEditMetadata
                  ? 'صلاحية تعديل كاملة لبيانات المعاملة'
                  : canProcessWorkflow
                  ? 'صلاحية مأمور القسم: تحديث حالة المعالجة والملاحظات فقط'
                  : 'وضع عرض مقيد'}
              </span>
              <div className="flex gap-2">
                {canArchive && selected.status !== 'archived' && (
                  <button
                    type="button"
                    onClick={() => void archiveSelected()}
                    disabled={saving}
                    className="px-3 py-2 rounded-xl border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center gap-1 hover:bg-rose-50"
                  >
                    <Archive className="w-4 h-4" />
                    <span>أرشفة</span>
                  </button>
                )}
                {canProcessWorkflow && (
                  <button
                    type="button"
                    onClick={() => void saveSelected()}
                    disabled={saving}
                    className="px-4 py-2 rounded-xl bg-[#58141E] text-white text-xs font-bold inline-flex items-center gap-1 hover:bg-[#4A0E17]"
                  >
                    <Save className="w-4 h-4 text-[#C5A059]" />
                    <span>{saving ? 'جارٍ الحفظ...' : 'حفظ التحديث'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <PdfViewerModal
        isOpen={Boolean(signingRecord)}
        onClose={() => setSigningRecord(null)}
        currentUser={currentUser}
        sectionContext={
          signingRecord
            ? {
                section,
                record: signingRecord,
                onSigned: (res) => {
                  setRecords((items) =>
                    items.map((item) => (item.id === res.record.id ? res.record : item))
                  );
                  if (selected?.id === res.record.id) {
                    setSelected(res.record);
                    setDraft(res.record);
                    void api
                      .getSectionActions(section, res.record.id)
                      .then((actionRes) => setActions(actionRes.actions))
                      .catch(() => {
                        if (res.action) setActions((prev) => [...prev, res.action]);
                      });
                  }
                  setSuccessNotice(
                    `تم توقيع المرفق بالقلم بنجاح وحفظه داخل مجلد ${definition.label} للمعاملة ${res.record.inboundNumber}.`
                  );
                  setSigningRecord(null);
                },
              }
            : null
        }
      />
    </div>
  );
};
