import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  FilePlus,
  Building,
  Calendar,
  AlertCircle,
  Paperclip,
  Send,
  Hash,
  FileText,
  Eye,
  Trash2,
  UploadCloud,
  Loader2,
  CheckCircle2,
  Clock,
  Tag,
} from 'lucide-react';
import { InboundUrgency, SectionCode, User } from '../types';
import { SECTION_DEFINITIONS } from '../utils/permissionGuard';
import {
  INBOUND_TYPES,
  IMPORTANCE_LEVELS,
} from '../utils/inboundLogic';
import { api } from '../api/client';

export interface NewInboundFormValues {
  senderEntity: string;
  subject: string;
  category: string;
  urgency: InboundUrgency;
  notes: string;
  idempotencyKey: string;
}

interface NewInboundModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (values: NewInboundFormValues, pdfFile: File) => Promise<void> | void;
  currentUser: User;
  nextSequence?: number;
  section?: SectionCode;
  confidential?: boolean;
}

function formatLocalArrivalNow(): { year: number; dateTime: string } {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  return {
    year: yyyy,
    dateTime: `${yyyy}-${mm}-${dd} ${hh}:${min}`,
  };
}

function createIdempotencyKey(): string {
  return `inb-idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export const NewInboundModal: React.FC<NewInboundModalProps> = ({
  isOpen,
  onClose,
  onSave,
  currentUser,
  nextSequence = 1,
  section = 'PRIMARY_INBOUND',
  confidential = false,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Server-authoritative read-only preview fields
  const [expectedSequence, setExpectedSequence] = useState<number>(nextSequence);
  const [expectedFormattedRef, setExpectedFormattedRef] = useState<string>('');
  const [arrivalYear, setArrivalYear] = useState<number>(() => formatLocalArrivalNow().year);
  const [arrivalDateTime, setArrivalDateTime] = useState<string>(() => formatLocalArrivalNow().dateTime);
  const [isLoadingMeta, setIsLoadingMeta] = useState<boolean>(false);

  // Section 1: Basic Inbound Fields
  const [senderEntity, setSenderEntity] = useState<string>('');
  const [subject, setSubject] = useState<string>('');
  const [availableInboundTypes, setAvailableInboundTypes] = useState<string[]>([...INBOUND_TYPES]);
  const [category, setCategory] = useState<string>(INBOUND_TYPES[0]);

  // Section 2: Importance & Original PDF Attachment & Optional Notes
  const [urgency, setUrgency] = useState<InboundUrgency>('routine');
  const [selectedPdf, setSelectedPdf] = useState<File | null>(null);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [showInlinePreview, setShowInlinePreview] = useState<boolean>(false);
  const [isDraggingOver, setIsDraggingOver] = useState<boolean>(false);
  const [notes, setNotes] = useState<string>('');

  // Submission & Idempotency States
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => createIdempotencyKey());
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Reset form cleanly and fetch authoritative next sequence & server time on open
  useEffect(() => {
    if (!isOpen) return;

    setSenderEntity('');
    setSubject('');
    setAvailableInboundTypes([...INBOUND_TYPES]);
    setCategory(INBOUND_TYPES[0]);
    setUrgency('routine');
    setSelectedPdf(null);
    setShowInlinePreview(false);
    setIsDraggingOver(false);
    setNotes('');
    setFormError(null);
    setIsSubmitting(false);
    setIdempotencyKey(createIdempotencyKey());

    const fallback = formatLocalArrivalNow();
    setArrivalYear(fallback.year);
    setArrivalDateTime(fallback.dateTime);
    setExpectedSequence(nextSequence);

    let cancelled = false;
    setIsLoadingMeta(true);
    const metadataRequest = section === 'PRIMARY_INBOUND'
      ? api.getNextInboundInfo().then((info) => ({
          nextSequence: info.nextSequence,
          nextFormattedNumber: info.nextFormattedNumber,
          inboundYear: info.inboundYear,
          serverArrivalTimestamp: info.serverArrivalTimestamp,
        }))
      : api.getSectionNextNumber(section);
    metadataRequest
      .then((info) => {
        if (cancelled) return;
        setExpectedSequence(info.nextSequence);
        setExpectedFormattedRef(info.nextFormattedNumber);
        setArrivalYear(info.inboundYear);
        setArrivalDateTime(info.serverArrivalTimestamp);
      })
      .catch(() => {
        // Fallback to local clock if offline
      })
      .finally(() => {
        if (!cancelled) setIsLoadingMeta(false);
      });

    api.getSettings()
      .then(({ settings }) => {
        if (cancelled) return;
        const configuredTypes = Array.isArray(settings?.inboundTypes)
          ? settings.inboundTypes.filter((item: unknown): item is string => typeof item === 'string' && item.trim().length > 0)
          : [];
        const nextTypes = configuredTypes.length > 0 ? configuredTypes : [...INBOUND_TYPES];
        setAvailableInboundTypes(nextTypes);
        setCategory((current) => nextTypes.includes(current) ? current : nextTypes[0]);
      })
      .catch(() => {
        // Keep the safe built-in list if settings are temporarily unavailable.
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, section]);

  // Clean up object URL on unmount or file change
  useEffect(() => {
    return () => {
      if (pdfPreviewUrl) {
        URL.revokeObjectURL(pdfPreviewUrl);
      }
    };
  }, [pdfPreviewUrl]);

  if (!isOpen) return null;

  const formatFileSize = (bytes: number) => {
    if (bytes >= 1024 * 1024) {
      return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    }
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  };

  /**
   * Validates a picked or dropped file as a genuine non-empty PDF (extension + size + %PDF- signature)
   */
  const inspectAndAcceptPdf = async (file: File) => {
    setFormError(null);

    const ext = file.name.toLowerCase().split('.').pop() || '';
    if (ext !== 'pdf') {
      setFormError(`الملف "${file.name}" غير مقبول. يُشترط إرفاق المستند الأصلي بصيغة PDF فقط (.pdf).`);
      return;
    }

    if (file.size === 0) {
      setFormError(`الملف "${file.name}" فارغ ولا يحتوي على بيانات قابلة للحفظ.`);
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      setFormError(`الملف "${file.name}" يتجاوز الحد الأقصى المسموح به (15 ميجابايت).`);
      return;
    }

    try {
      const headerBuf = new Uint8Array(await file.slice(0, 5).arrayBuffer());
      const isPdfMagic =
        headerBuf.length >= 5 &&
        headerBuf[0] === 0x25 &&
        headerBuf[1] === 0x50 &&
        headerBuf[2] === 0x44 &&
        headerBuf[3] === 0x46 &&
        headerBuf[4] === 0x2d;

      if (!isPdfMagic) {
        setFormError(`الملف "${file.name}" لا يحتوي على ترويسة PDF صالحة (%PDF-) وقد يكون تالفاً أو مزيف الامتداد.`);
        return;
      }
    } catch {
      setFormError('تعذر قراءة الملف للتحقق من سلامته. يرجى اختيار ملف PDF صالح.');
      return;
    }

    if (pdfPreviewUrl) {
      URL.revokeObjectURL(pdfPreviewUrl);
    }
    const nextUrl = URL.createObjectURL(file);
    setSelectedPdf(file);
    setPdfPreviewUrl(nextUrl);
    setShowInlinePreview(false);
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      await inspectAndAcceptPdf(files[0]);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isSubmitting) {
      setIsDraggingOver(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
    if (isSubmitting) return;

    const droppedFiles = e.dataTransfer?.files;
    if (droppedFiles && droppedFiles.length > 0) {
      await inspectAndAcceptPdf(droppedFiles[0]);
    }
  };

  const handleRemovePdf = () => {
    if (pdfPreviewUrl) {
      URL.revokeObjectURL(pdfPreviewUrl);
    }
    setSelectedPdf(null);
    setPdfPreviewUrl(null);
    setShowInlinePreview(false);
  };

  const selectedImportanceObj =
    IMPORTANCE_LEVELS.find((lvl) => lvl.value === urgency) || IMPORTANCE_LEVELS[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setFormError(null);

    if (!senderEntity.trim()) {
      setFormError('يرجى إدخال "جهة الورود" قبل الحفظ.');
      return;
    }

    if (!subject.trim()) {
      setFormError('يرجى إدخال "موضوع الوارد (العنوان)" قبل الحفظ.');
      return;
    }

    if (!category || !availableInboundTypes.includes(category)) {
      setFormError('يرجى اختيار "نوع الوارد" من القائمة المعتمدة والمحفوظة في الإعدادات.');
      return;
    }

    if (!urgency) {
      setFormError('يرجى تحديد "مستوى الأهمية".');
      return;
    }

    if (!selectedPdf) {
      setFormError('إرفاق "الملف الأصلي PDF" إلزامي قبل حفظ الوارد وترحيله للنائب العام.');
      return;
    }

    setIsSubmitting(true);
    try {
      await onSave(
        {
          senderEntity: senderEntity.trim(),
          subject: subject.trim(),
          category,
          urgency,
          notes: notes.trim(),
          idempotencyKey,
        },
        selectedPdf
      );
      handleRemovePdf();
      onClose();
    } catch (err: any) {
      setFormError(err.message || 'تعذر حفظ الوارد أو إرفاق ملف PDF. لم يتم إنشاء أي سجل ناقص.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      dir="rtl"
    >
      <div className="bg-white w-full max-w-3xl rounded-2xl shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[94vh] animate-in fade-in zoom-in-95 duration-150">
        {/* Modal Header */}
        <div className="bg-gradient-to-r from-[#4A0E17] to-[#58141E] text-white px-5 py-4 flex items-center justify-between border-b border-[#8B2635] shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#C5A059]/20 border border-[#C5A059]/40 flex items-center justify-center">
              <FilePlus className="w-5 h-5 text-[#C5A059]" />
            </div>
            <div>
          <h3 className="text-base sm:text-lg font-bold text-white">{confidential ? 'تسجيل معاملة سرية لإدارة النيابات' : 'تسجيل قيد جديد'} — {SECTION_DEFINITIONS[section].label}</h3>
              <p className="text-xs text-amber-100/80 mt-0.5">
                {confidential ? 'لا تظهر إلا للمخولين وتسجل كل عملية اطلاع في سجل التدقيق' : section === 'PRIMARY_INBOUND' ? 'قيد الوارد الإلكتروني وترحيله للنائب العام' : 'سجل مستقل للقسم مع مرفق محفوظ في مساره المعزول'}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            disabled={isSubmitting}
            type="button"
            className="p-1.5 rounded-lg text-amber-100/75 hover:text-white hover:bg-white/10 transition-colors disabled:opacity-40"
            aria-label="إغلاق النموذج"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 sm:p-6 overflow-y-auto space-y-6 flex-1 text-xs">
          {formError && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="font-semibold leading-relaxed">{formError}</div>
            </div>
          )}

          {/* =========================================================
              القسم الأول: بيانات الوارد الأساسية
             ========================================================= */}
          <section className="space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-stone-200">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-[#58141E] text-[#C5A059] font-mono font-bold text-xs flex items-center justify-center">
                  1
                </span>
                <h4 className="text-sm font-bold text-stone-900">القسم الأول: بيانات الوارد الأساسية</h4>
              </div>
              <span className="text-[11px] text-stone-500">الحقول التلقائية تُحسم من الخادم عند الحفظ</span>
            </div>

            {/* Automatic Read-Only Fields: رقم الوارد + السنة + تاريخ الوصول */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* 1. رقم الوارد (تلقائي للقراءة فقط) */}
              <div className="p-3 rounded-xl bg-stone-50 border border-stone-200/90">
                <label className="text-[11px] font-semibold text-stone-500 flex items-center justify-between mb-1">
                  <span className="flex items-center gap-1">
                    <Hash className="w-3.5 h-3.5 text-[#58141E]" />
                    رقم الوارد
                  </span>
                  <span className="text-[10px] bg-[#58141E]/10 text-[#58141E] px-1.5 py-0.5 rounded font-bold">
                    تلقائي • للقراءة فقط
                  </span>
                </label>
                <div className="flex items-baseline justify-between gap-2 mt-1">
                  <input
                    type="text"
                    readOnly
                    tabIndex={-1}
                    value={isLoadingMeta ? '...' : String(expectedSequence)}
                    aria-label="رقم الوارد التلقائي"
                    className="w-full bg-transparent font-mono tabular-nums text-base font-extrabold text-[#58141E] focus:outline-none cursor-default"
                  />
                  {expectedFormattedRef && (
                    <span className="font-mono tabular-nums text-[10px] text-stone-500 shrink-0">
                      ({expectedFormattedRef})
                    </span>
                  )}
                </div>
              </div>

              {/* 2. السنة (تلقائية للقراءة فقط) */}
              <div className="p-3 rounded-xl bg-stone-50 border border-stone-200/90">
                <label className="text-[11px] font-semibold text-stone-500 flex items-center justify-between mb-1">
                  <span className="flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-[#58141E]" />
                    السنة
                  </span>
                  <span className="text-[10px] bg-stone-200/80 text-stone-700 px-1.5 py-0.5 rounded font-semibold">
                    تلقائية
                  </span>
                </label>
                <input
                  type="text"
                  readOnly
                  tabIndex={-1}
                  value={String(arrivalYear)}
                  aria-label="سنة الوصول التلقائية"
                  className="w-full bg-transparent font-mono tabular-nums text-base font-bold text-stone-900 mt-1 focus:outline-none cursor-default"
                />
              </div>

              {/* 3. تاريخ الوصول (تلقائي للقراءة فقط) */}
              <div className="p-3 rounded-xl bg-stone-50 border border-stone-200/90">
                <label className="text-[11px] font-semibold text-stone-500 flex items-center justify-between mb-1">
                  <span className="flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-[#58141E]" />
                    تاريخ الوصول
                  </span>
                  <span className="text-[10px] bg-stone-200/80 text-stone-700 px-1.5 py-0.5 rounded font-semibold">
                    توقيت النظام
                  </span>
                </label>
                <input
                  type="text"
                  readOnly
                  tabIndex={-1}
                  value={arrivalDateTime}
                  aria-label="تاريخ ووقت الوصول التلقائي"
                  className="w-full bg-transparent font-mono tabular-nums text-xs sm:text-sm font-bold text-stone-900 mt-1.5 focus:outline-none cursor-default"
                />
              </div>
            </div>

            {/* 4. جهة الورود (حقل إدخال نصي إلزامي يكتبه الموظف) + 6. نوع الوارد (6 خيارات حصرية) */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-7">
                <label htmlFor="inbound-sender-entity" className="block font-bold text-stone-800 mb-1.5">
                  جهة الورود <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <Building className="w-4 h-4 absolute right-3 top-2.5 text-stone-400 pointer-events-none" />
                  <input
                    id="inbound-sender-entity"
                    type="text"
                    required
                    value={senderEntity}
                    onChange={(e) => setSenderEntity(e.target.value)}
                    placeholder="اكتب اسم الجهة الوارد منها الكتاب أو المراسلة..."
                    className="w-full pr-9 pl-3 py-2.5 rounded-xl bg-white border border-stone-300 text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#58141E]/20 focus:border-[#58141E] transition-colors"
                  />
                </div>
              </div>

              <div className="sm:col-span-5">
                <label htmlFor="inbound-category" className="block font-bold text-stone-800 mb-1.5">
                  نوع الوارد <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <Tag className="w-4 h-4 absolute right-3 top-2.5 text-stone-400 pointer-events-none" />
                  <select
                    id="inbound-category"
                    required
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full pr-9 pl-3 py-2.5 rounded-xl bg-white border border-stone-300 text-stone-900 font-semibold focus:outline-none focus:ring-2 focus:ring-[#58141E]/20 focus:border-[#58141E] transition-colors"
                  >
                    {availableInboundTypes.map((typeOption) => (
                      <option key={typeOption} value={typeOption}>
                        {typeOption}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* 5. موضوع الوارد (العنوان) */}
            <div>
              <label htmlFor="inbound-subject" className="block font-bold text-stone-800 mb-1.5">
                موضوع الوارد (العنوان) <span className="text-rose-600">*</span>
              </label>
              <input
                id="inbound-subject"
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="اكتب عنواناً واضحاً ومباشراً لموضوع المعاملة الواردة..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-300 text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#58141E]/20 focus:border-[#58141E] transition-colors"
              />
            </div>
          </section>

          {/* =========================================================
              القسم الثاني: الأهمية والمرفقات
             ========================================================= */}
          <section className="space-y-4 pt-2 border-t border-stone-100">
            <div className="flex items-center justify-between pb-2 border-b border-stone-200">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-[#58141E] text-[#C5A059] font-mono font-bold text-xs flex items-center justify-center">
                  2
                </span>
                <h4 className="text-sm font-bold text-stone-900">القسم الثاني: الأهمية والمرفقات</h4>
              </div>
              <span className="text-[11px] text-stone-500">يُحفظ أصل المستند PDF دون تعديل</span>
            </div>

            {/* 1. مستوى الأهمية */}
            <div>
              <label htmlFor="inbound-importance" className="block font-bold text-stone-800 mb-1.5">
                مستوى الأهمية <span className="text-rose-600">*</span>
              </label>
              <select
                id="inbound-importance"
                required
                value={urgency}
                onChange={(e) => setUrgency(e.target.value as InboundUrgency)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-300 text-stone-900 font-semibold focus:outline-none focus:ring-2 focus:ring-[#58141E]/20 focus:border-[#58141E] transition-colors"
              >
                {IMPORTANCE_LEVELS.map((lvl) => (
                  <option key={lvl.value} value={lvl.value}>
                    {lvl.fullLabel}
                  </option>
                ))}
              </select>
            </div>

            {/* 2. الملف الأصلي PDF */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="font-bold text-stone-800 flex items-center gap-1.5">
                  <Paperclip className="w-4 h-4 text-[#58141E]" />
                  <span>
                    الملف الأصلي PDF <span className="text-rose-600">*</span>
                  </span>
                </label>
                <span className="text-[11px] text-stone-500">
                  الصيغة المعتمدة: PDF فقط • الحد الأقصى 15 ميجابايت
                </span>
              </div>

              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileInputChange}
                accept=".pdf,application/pdf"
                className="hidden"
              />

              {!selectedPdf ? (
                <div
                  onDragEnter={handleDragOver}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-xl p-5 text-center cursor-pointer transition-all flex flex-col sm:flex-row items-center justify-between gap-4 ${
                    isDraggingOver
                      ? 'border-[#58141E] bg-[#58141E]/5 ring-2 ring-[#58141E]/15'
                      : 'border-stone-300 hover:border-[#58141E] bg-stone-50/70 hover:bg-stone-50'
                  }`}
                >
                  <div className="flex items-center gap-3 text-right">
                    <div className="w-10 h-10 rounded-xl bg-[#58141E]/10 flex items-center justify-center text-[#58141E] shrink-0">
                      <UploadCloud className="w-5 h-5" />
                    </div>
                    <div>
                      <span className="font-bold text-stone-900 block text-xs sm:text-sm">
                        اسحب وأفلت ملف PDF الأصلي هنا، أو استخدم زر الاختيار
                      </span>
                      <span className="text-[11px] text-stone-500 block mt-0.5">
                        يتم التحقق تلقائياً من سلامة بنية PDF وبصمة SHA-256 قبل الحفظ والترحيل
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      fileInputRef.current?.click();
                    }}
                    className="px-4 py-2 rounded-xl bg-[#58141E] hover:bg-[#4A0E17] text-white font-bold text-xs shrink-0 shadow-xs transition-colors"
                  >
                    اختيار ملف PDF
                  </button>
                </div>
              ) : (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                        <FileText className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-stone-900 text-xs sm:text-sm truncate">
                            {selectedPdf.name}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded">
                            <CheckCircle2 className="w-3 h-3" />
                            PDF صالح
                          </span>
                        </div>
                        <span className="font-mono tabular-nums text-[11px] text-stone-500 block mt-0.5">
                          الحجم: {formatFileSize(selectedPdf.size)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setShowInlinePreview((prev) => !prev)}
                        className="px-3 py-1.5 rounded-lg bg-white hover:bg-stone-100 text-stone-800 border border-stone-200 font-semibold text-xs flex items-center gap-1.5 transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#58141E]" />
                        <span>{showInlinePreview ? 'إخفاء المعاينة' : 'معاينة PDF'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-3 py-1.5 rounded-lg bg-white hover:bg-stone-100 text-stone-700 border border-stone-200 font-semibold text-xs transition-colors"
                      >
                        استبدال
                      </button>

                      <button
                        type="button"
                        onClick={handleRemovePdf}
                        className="p-1.5 rounded-lg text-stone-400 hover:text-rose-700 hover:bg-rose-50 transition-colors"
                        title="إزالة الملف"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {showInlinePreview && pdfPreviewUrl && (
                    <div className="rounded-xl overflow-hidden border border-stone-300 bg-stone-900 h-72">
                      <iframe
                        src={pdfPreviewUrl}
                        title={`معاينة ${selectedPdf.name}`}
                        className="w-full h-full border-0 bg-white"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 3. ملاحظات أولية للموظف (اختياري) */}
            <div>
              <label htmlFor="inbound-clerk-notes" className="block font-bold text-stone-800 mb-1.5">
                ملاحظات أولية للموظف <span className="text-stone-400 font-normal">(اختياري)</span>
              </label>
              <textarea
                id="inbound-clerk-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="أدخل أي ملاحظات إجرائية أولية تود عرضها أمام معالي النائب العام عند المراجعة..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-300 text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#58141E]/20 focus:border-[#58141E] transition-colors resize-y"
              />
            </div>
          </section>

          {/* =========================================================
              ملخص الاعتماد قبل الحفظ + أزرار التحكم
             ========================================================= */}
          <div className="pt-3 border-t border-stone-200 space-y-3">
            {/* Summary Strip */}
            <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200/90 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <div>
                  <span className="text-stone-600 font-medium">التصنيف المعتمد قبل الحفظ: </span>
                  <strong className="text-[#58141E] font-bold">{category}</strong>
                </div>
                <span className="hidden sm:inline text-amber-300">|</span>
                <div>
                  <span className="text-stone-600 font-medium">الأهمية: </span>
                  <strong className="text-stone-900 font-bold">{selectedImportanceObj.fullLabel}</strong>
                </div>
              </div>
              <div className="text-[11px] text-stone-500">
                المسجّل: <strong className="text-stone-800">{currentUser.name}</strong>
              </div>
            </div>

            {/* Submit & Cancel Actions */}
            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="px-4 py-2.5 rounded-xl border border-stone-300 text-stone-700 hover:bg-stone-50 font-semibold text-xs transition-colors disabled:opacity-50"
              >
                إلغاء
              </button>

              <button
                type="submit"
                disabled={isSubmitting}
                className="px-6 py-2.5 rounded-xl bg-[#58141E] hover:bg-[#4A0E17] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm shadow-[#58141E]/20 transition-all disabled:opacity-50"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#C5A059]" />
                    <span>
                      {section === 'PRIMARY_INBOUND'
                        ? 'جاري حفظ الوارد والمرفق وترحيلهما للنائب العام...'
                        : 'جاري حفظ قيد القسم والمرفق في المسار المعزول...'}
                    </span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4 text-[#C5A059]" />
                    <span>{section === 'PRIMARY_INBOUND' ? 'حفظ الوارد وترحيله للنائب العام' : 'حفظ قيد القسم والمرفق'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
