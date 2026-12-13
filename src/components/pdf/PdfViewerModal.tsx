import React, { useState, useEffect, useRef, useCallback } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
// Configure worker for Vite bundler
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

import {
  X,
  ChevronRight,
  ChevronLeft,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Minimize2,
  RotateCw,
  PenTool,
  Highlighter,
  Eraser,
  Undo2,
  Redo2,
  Trash2,
  Save,
  CheckCircle2,
  AlertTriangle,
  Scale,
  Send,
  Lock,
  Download,
  FileText,
  Smartphone,
  Eye,
  RefreshCw,
} from 'lucide-react';
import { InboundTransaction, SectionCode, SectionInboundRecord, User } from '../../types';
import {
  AnnotationDraft,
  AnnotationStroke,
  InputInteractionMode,
} from '../../types/annotation';
import { StylusAnnotationCanvas } from './StylusAnnotationCanvas';
import { DraftStorageManager } from '../../utils/draftStorage';
import { api, getApiAuthToken } from '../../api/client';
import { getDisplaySequenceNumber, getDisplayInboundYear, getUrgencyInfo } from '../../utils/inboundLogic';
import { SECTION_DEFINITIONS } from '../../utils/permissionGuard';
import { JudicialEmblem } from '../JudicialEmblem';
import { DEFAULT_REFERRAL_DESTINATIONS } from '../../constants/referralDestinations';

export interface PdfViewerSectionContext {
  section: Exclude<SectionCode, 'PRIMARY_INBOUND'>;
  record: SectionInboundRecord;
  onSigned?: (result: { record: SectionInboundRecord; action: any; signedDocument: any }) => void;
}

interface PdfViewerModalProps {
  isOpen: boolean;
  onClose: () => void;
  transaction?: InboundTransaction | null;
  sectionContext?: PdfViewerSectionContext | null;
  currentUser: User;
  onDirectiveApproved?: (updatedTx: InboundTransaction) => void;
}

const PEN_COLORS = [
  { label: 'عنابي قضائي رسمي', value: '#58141E' },
  { label: 'ذهبي ديواني', value: '#C5A059' },
  { label: 'كحلي ملكي', value: '#1E3A8A' },
  { label: 'أسود رسمي', value: '#18181B' },
  { label: 'أحمر قرار', value: '#DC2626' },
  { label: 'أخضر اعتماد', value: '#047857' },
];

const PEN_SIZES = [
  { label: 'دقيق', value: 2 },
  { label: 'متوسط', value: 3 },
  { label: 'عريض', value: 5 },
  { label: 'بارز', value: 8 },
];

export const PdfViewerModal: React.FC<PdfViewerModalProps> = ({
  isOpen,
  onClose,
  transaction = null,
  sectionContext = null,
  currentUser,
  onDirectiveApproved,
}) => {
  // Document and PDF State
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [scale, setScale] = useState<number>(1.2);
  const [fitMode, setFitMode] = useState<'custom' | 'width' | 'page'>('width');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pageSize, setPageSize] = useState<{ width: number; height: number }>({ width: 595, height: 842 });

  // Annotation and Stylus State
  const [strokes, setStrokes] = useState<AnnotationStroke[]>([]);
  const [undoStack, setUndoStack] = useState<AnnotationStroke[][]>([]);
  const [redoStack, setRedoStack] = useState<AnnotationStroke[][]>([]);
  const [activeTool, setActiveTool] = useState<'pen' | 'highlighter' | 'eraser'>('pen');
  const [activeColor, setActiveColor] = useState<string>('#58141E');
  const [activeLineWidth, setActiveLineWidth] = useState<number>(3);
  const [interactionMode, setInteractionMode] = useState<InputInteractionMode>('stylus_only');

  // Directive Decision Form
  const [directiveText, setDirectiveText] = useState<string>('');
  const [referralDestinations, setReferralDestinations] = useState<string[]>([...DEFAULT_REFERRAL_DESTINATIONS]);
  const [directedAt, setDirectedAt] = useState<string>(DEFAULT_REFERRAL_DESTINATIONS[0]);
  const [actionRequired, setActionRequired] = useState<string>('إجراء قضائي لازم ومتابعة النتيجة');
  const [decisionType, setDecisionType] = useState<'approved' | 'rejected'>('approved');

  // Sync and Versioning State
  const [draftVersion, setDraftVersion] = useState<number>(1);
  const [syncStatus, setSyncStatus] = useState<'local_only' | 'syncing' | 'synced_server' | 'conflict'>('synced_server');
  const [serverVersion, setServerVersion] = useState<number | undefined>(undefined);
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(null);
  const [conflictWarning, setConflictWarning] = useState<string | null>(null);
  const [isApproving, setIsApproving] = useState<boolean>(false);
  const [confirmingApprove, setConfirmingApprove] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isDownloadingOriginal, setIsDownloadingOriginal] = useState<boolean>(false);

  // Canvas and viewport refs
  const pdfCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const syncTimeoutRef = useRef<any>(null);

  const activeRecordId = sectionContext
    ? `section_${sectionContext.section}_${sectionContext.record.id}`
    : transaction?.id || '';

  const isSectionMode = Boolean(sectionContext);
  const isReadOnly = isSectionMode
    ? Boolean(
        sectionContext?.record.status === 'archived' ||
          (currentUser.role !== 'attorney_general' && currentUser.role !== 'admin')
      )
    : Boolean(
        transaction?.isLocked ||
          transaction?.signedDocument ||
          (currentUser.role !== 'attorney_general' && currentUser.role !== 'admin')
      );
  const isAttorneyGeneralSigner = isSectionMode
    ? currentUser.role === 'attorney_general' || currentUser.role === 'admin'
    : currentUser.role === 'attorney_general' && !transaction?.signedDocument;

  // Load PDF Binary and Existing Draft upon opening
  useEffect(() => {
    if (!isOpen || (!transaction && !sectionContext)) return;

    let isCancelled = false;
    setIsLoading(true);
    setLoadError(null);
    setStrokes([]);
    setUndoStack([]);
    setRedoStack([]);
    setDirectiveText('');

    const fetchDocumentAndDraft = async () => {
      try {
        if (sectionContext) {
          const secLabel = SECTION_DEFINITIONS[sectionContext.section].label;
          setReferralDestinations([secLabel, ...DEFAULT_REFERRAL_DESTINATIONS]);
          setDirectedAt(secLabel);
          setActionRequired('التنفيذ وفق التوقيع والتوجيه القضائي');
        } else {
          setReferralDestinations([...DEFAULT_REFERRAL_DESTINATIONS]);
          setDirectedAt(DEFAULT_REFERRAL_DESTINATIONS[0]);
          try {
            const settingsRes = await api.getSettings();
            if (Array.isArray(settingsRes.settings?.referralDestinations) && settingsRes.settings.referralDestinations.length > 0) {
              setReferralDestinations(settingsRes.settings.referralDestinations);
              setDirectedAt(settingsRes.settings.referralDestinations[0]);
            }
          } catch {
            // Keep the official built-in destinations when settings cannot be loaded.
          }
        }

        // 1. Determine PDF endpoint for Primary Inbound OR Independent Section
        let pdfUrl: string;
        if (sectionContext) {
          pdfUrl = `/api/sections/${sectionContext.section}/records/${sectionContext.record.id}/attachment`;
        } else {
          const attachment = transaction!.attachmentsList?.[0];
          const attachmentId = attachment?.id || `att-${transaction!.id}`;
          pdfUrl = `/api/inbound/${transaction!.id}/attachments/${attachmentId}`;
        }

        const token = getApiAuthToken();
        const response = await fetch(pdfUrl, {
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}`, 'x-session-token': token } : undefined,
        });
        if (!response.ok) {
          throw new Error('تعذر تحميل ملف PDF عبر الخادم المحمي.');
        }

        const arrayBuffer = await response.arrayBuffer();
        if (isCancelled) return;

        const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
        const doc = await loadingTask.promise;
        if (isCancelled) return;

        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setCurrentPage(1);

        // 2. Fetch Existing Draft from Server (primary inbound) or Local Storage
        setConfirmingApprove(false);
        setActionError(null);
        if (sectionContext) {
          const localDraft = DraftStorageManager.getLocalDraft(activeRecordId);
          if (localDraft) {
            setStrokes(localDraft.strokes || []);
            setDraftVersion(localDraft.version);
            if (localDraft.directiveText) setDirectiveText(localDraft.directiveText);
          }
          setSyncStatus('synced_server');
        } else if (transaction) {
          try {
            const draftRes = await api.getAnnotationDraft(transaction.id);
            if (draftRes && draftRes.draft) {
              setStrokes(draftRes.draft.strokes || []);
              setDraftVersion(draftRes.draft.version);
              setServerVersion(draftRes.draft.version);
              setSyncStatus('synced_server');
              if (draftRes.draft.directiveText) setDirectiveText(draftRes.draft.directiveText);
              if (draftRes.draft.directedAt) setDirectedAt(draftRes.draft.directedAt);
              if (draftRes.draft.actionRequired) setActionRequired(draftRes.draft.actionRequired);
              if (draftRes.draft.decisionType === 'rejected') setDecisionType('rejected');
              setLastSavedTime(draftRes.draft.updatedAt);
            } else {
              const localDraft = DraftStorageManager.getLocalDraft(transaction.id);
              if (localDraft) {
                setStrokes(localDraft.strokes || []);
                setDraftVersion(localDraft.version);
                setSyncStatus('local_only');
                if (localDraft.directiveText) setDirectiveText(localDraft.directiveText);
              } else {
                setSyncStatus('synced_server');
                setDirectiveText('');
              }
            }
          } catch {
            const localDraft = DraftStorageManager.getLocalDraft(transaction.id);
            if (localDraft) {
              setStrokes(localDraft.strokes || []);
              setDraftVersion(localDraft.version);
              setSyncStatus('local_only');
            } else {
              setSyncStatus('synced_server');
            }
          }
        }

        setIsLoading(false);
      } catch (err: any) {
        if (!isCancelled) {
          setLoadError(err.message || 'فشل فتح مستند PDF.');
          setIsLoading(false);
        }
      }
    };

    fetchDocumentAndDraft();

    return () => {
      isCancelled = true;
    };
  }, [isOpen, transaction, sectionContext, activeRecordId]);

  // Render current PDF page onto background canvas
  useEffect(() => {
    if (!pdfDoc || currentPage < 1 || currentPage > numPages) return;

    let renderTask: any = null;

    const renderPage = async () => {
      try {
        const page = await pdfDoc.getPage(currentPage);
        const unscaledViewport = page.getViewport({ scale: 1.0 });

        // Calculate fit scale if requested
        let effectiveScale = scale;
        if (fitMode === 'width' && containerRef.current) {
          const containerWidth = containerRef.current.clientWidth - 48;
          effectiveScale = Math.max(0.6, containerWidth / unscaledViewport.width);
        } else if (fitMode === 'page' && containerRef.current) {
          const containerHeight = containerRef.current.clientHeight - 80;
          effectiveScale = Math.max(0.5, containerHeight / unscaledViewport.height);
        }

        const viewport = page.getViewport({ scale: effectiveScale });
        setPageSize({ width: unscaledViewport.width, height: unscaledViewport.height });

        const canvas = pdfCanvasRef.current;
        if (!canvas) return;

        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        renderTask = page.render({
          canvasContext: ctx,
          viewport,
          canvas,
        });

        await renderTask.promise;
      } catch (err: any) {
        if (err.name !== 'RenderingCancelledException') {
          console.warn('[PDF Render Error]', err);
        }
      }
    };

    renderPage();

    return () => {
      if (renderTask) {
        renderTask.cancel();
      }
    };
  }, [pdfDoc, currentPage, scale, fitMode, numPages]);

  // Handle stroke changes (Local save immediately + Debounced Server Sync)
  const handleStrokesChange = (updatedStrokes: AnnotationStroke[]) => {
    setUndoStack((prev) => [...prev, strokes]);
    setRedoStack([]);
    setStrokes(updatedStrokes);

    const nextVer = draftVersion + 1;
    setDraftVersion(nextVer);
    setSyncStatus(sectionContext ? 'synced_server' : 'local_only');

    // 1. Instant local persistence
    if (sectionContext) {
      DraftStorageManager.saveLocalDraft({
        transactionId: activeRecordId,
        version: nextVer,
        updatedAt: new Date().toISOString(),
        updatedBy: currentUser.name,
        strokes: updatedStrokes,
        directiveText,
        directedAt,
        actionRequired,
        decisionType,
        syncStatus: 'synced_server',
        serverVersion,
      });
    } else if (transaction) {
      const draftObj: AnnotationDraft = {
        transactionId: transaction.id,
        version: nextVer,
        updatedAt: new Date().toISOString(),
        updatedBy: currentUser.name,
        strokes: updatedStrokes,
        directiveText,
        directedAt,
        actionRequired,
        decisionType,
        syncStatus: 'local_only',
        serverVersion,
      };
      DraftStorageManager.saveLocalDraft(draftObj);

      // 2. Debounced sync with server (waits 800ms of inactivity)
      if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
      setSyncStatus('syncing');

      syncTimeoutRef.current = setTimeout(async () => {
        try {
          const res = await api.saveAnnotationDraft(transaction.id, {
            version: nextVer,
            strokes: updatedStrokes,
            directiveText,
            directedAt,
            actionRequired,
            decisionType,
            baseVersion: serverVersion,
          });

          if (res && res.success) {
            setSyncStatus('synced_server');
            setServerVersion(res.version);
            setLastSavedTime(res.updatedAt || new Date().toISOString());
            setConflictWarning(null);
          }
        } catch (err: any) {
          if (err.message && err.message.includes('تعارض')) {
            setSyncStatus('conflict');
            setConflictWarning('تم اكتشاف تعارض مع مسودة أخرى على الخادم! تم حفظ نسختك محلياً منعاً لفقدانها.');
          } else {
            setSyncStatus('local_only');
          }
        }
      }, 800);
    }
  };

  // Undo Handler
  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setRedoStack((prev) => [...prev, strokes]);
    setUndoStack((prev) => prev.slice(0, -1));
    setStrokes(previous);
    handleStrokesChange(previous);
  };

  // Redo Handler
  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((prev) => [...prev, strokes]);
    setRedoStack((prev) => prev.slice(0, -1));
    setStrokes(next);
    handleStrokesChange(next);
  };

  // Clear current page annotations
  const handleClearCurrentPage = () => {
    const remaining = strokes.filter((s) => s.pageNumber !== currentPage);
    handleStrokesChange(remaining);
  };

  const handleDownloadOriginalPdf = async () => {
    setIsDownloadingOriginal(true);
    setActionError(null);
    try {
      if (sectionContext) {
        await api.downloadSectionAttachment(
          sectionContext.section,
          sectionContext.record.id,
          sectionContext.record.attachmentName || `${sectionContext.record.inboundNumber}.pdf`
        );
      } else if (transaction) {
        const att = transaction.attachmentsList?.[0];
        const attId = att?.id || `att-${transaction.id}`;
        const attName = att?.name || `${transaction.inboundNumber}.pdf`;
        await api.downloadAttachmentFile(transaction.id, attId, attName);
      }
    } catch (err: any) {
      setActionError(err.message || 'تعذر تنزيل المستند الأصلي PDF.');
    } finally {
      setIsDownloadingOriginal(false);
    }
  };

  // Validate before showing inline confirmation
  const requestFinalApproval = () => {
    if (!transaction && !sectionContext) return;
    setActionError(null);

    if (sectionContext) {
      if (strokes.length === 0) {
        setActionError('يرجى التوقيع أو التأشير بالقلم على المستند أولاً قبل الاعتماد.');
        return;
      }
      setConfirmingApprove(true);
      return;
    }

    if (syncStatus === 'conflict') {
      setActionError('يوجد تعارض في المسودات مع جلسة أخرى يجب حله أولاً قبل الاعتماد.');
      return;
    }

    if (!isAttorneyGeneralSigner && !directiveText.trim()) {
      setActionError('يرجى تدوين منطوق التوجيه والقرار القضائي كتابياً قبل الاعتماد النهائي.');
      return;
    }

    setConfirmingApprove(true);
  };

  // Execute Final Judicial Approval (syncs any local draft first, then flattens & locks)
  const executeFinalApproval = async () => {
    if (!transaction && !sectionContext) return;
    setActionError(null);
    setIsApproving(true);

    try {
      if (sectionContext) {
        const res = await api.approveSectionSignedPdf(
          sectionContext.section,
          sectionContext.record.id,
          {
            strokes,
            directiveText: directiveText.trim() || undefined,
            directedAt,
            actionRequired,
            decisionType,
          }
        );
        DraftStorageManager.clearLocalDraft(activeRecordId);
        setConfirmingApprove(false);
        sectionContext.onSigned?.({
          record: res.record,
          action: res.action,
          signedDocument: res.signedDocument,
        });
        onClose();
        return;
      }

      if (!transaction) return;

      // Ensure latest draft state is persisted on server before final flattening
      if (syncTimeoutRef.current) {
        clearTimeout(syncTimeoutRef.current);
      }
      if (syncStatus === 'local_only' || strokes.length > 0) {
        const syncRes = await api.saveAnnotationDraft(transaction.id, {
          version: draftVersion,
          strokes,
          directiveText: directiveText.trim(),
          directedAt,
          actionRequired,
          decisionType,
          baseVersion: serverVersion,
        });
        if (syncRes?.conflict) {
          setSyncStatus('conflict');
          setConfirmingApprove(false);
          setActionError('تم اكتشاف تعارض مع مسودة أحدث على الخادم. يرجى مراجعة النسخة قبل الاعتماد.');
          return;
        }
        setSyncStatus('synced_server');
        setServerVersion(syncRes.version);
      }

      const approvalDecisionType = isAttorneyGeneralSigner ? 'referred' : decisionType;
      const res = await api.approveSignedPdf(transaction.id, {
        strokes,
        directiveText: directiveText.trim(),
        directedAt,
        actionRequired,
        decisionType: approvalDecisionType,
        inboundNumber: transaction.inboundNumber,
      });

      if (res && res.transaction) {
        DraftStorageManager.clearLocalDraft(transaction.id);
        setConfirmingApprove(false);
        if (onDirectiveApproved) {
          onDirectiveApproved(res.transaction);
        }
        onClose();
      }
    } catch (err: any) {
      setActionError(err.message || 'فشل اعتماد المستند والتوجيه.');
      setConfirmingApprove(false);
    } finally {
      setIsApproving(false);
    }
  };

  if (!isOpen || (!transaction && !sectionContext)) return null;

  const displaySeq = sectionContext ? sectionContext.record.inboundNumber : getDisplaySequenceNumber(transaction!);
  const displayYear = sectionContext ? sectionContext.record.inboundYear : getDisplayInboundYear(transaction!);
  const urgencyMeta = getUrgencyInfo(sectionContext ? sectionContext.record.urgency : transaction!.urgency);
  const headerSubject = sectionContext ? sectionContext.record.subject : transaction!.subject;
  const headerSender = sectionContext ? sectionContext.record.senderEntity : transaction!.senderEntity;
  const headerCategory = sectionContext ? sectionContext.record.category : transaction!.category;
  const headerDate = sectionContext ? sectionContext.record.createdAt.slice(0, 10) : transaction!.inboundDate;
  const headerNotes = sectionContext ? sectionContext.record.notes : transaction!.notes;
  const sectionLabel = sectionContext ? SECTION_DEFINITIONS[sectionContext.section].label : null;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-stone-950/85 backdrop-blur-xs flex flex-col animate-in fade-in duration-200" dir="rtl">
      
      {/* 1. Official Header Bar */}
      <div className="bg-[#4A0E17] text-white px-4 py-2.5 flex items-center justify-between border-b border-[#8B2635] shrink-0 select-none">
        <div className="flex items-center gap-3 min-w-0">
          <JudicialEmblem variant="gold" size="sm" subtitle={sectionLabel || 'ديوان التأشير الإلكتروني'} />
          <div className="border-r border-white/20 pr-3 min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-amber-200">
                {sectionLabel ? `قيد ${sectionLabel}:` : 'الوارد رقم:'}
              </span>
              <span className="font-mono tabular-nums text-xs font-extrabold bg-[#C5A059] text-[#4A0E17] px-2 py-0.5 rounded">
                {displaySeq}
              </span>
              <span className="font-mono tabular-nums text-[11px] text-amber-200/80">
                ({displayYear})
              </span>
              <span className="text-xs text-stone-200 truncate max-w-xs sm:max-w-md font-medium">
                — {headerSubject}
              </span>
            </div>
            <span className="text-[11px] text-amber-100/75 block truncate">
              جهة الورود: {headerSender} • النوع: {headerCategory} • التاريخ: {headerDate}
            </span>
          </div>
        </div>

        {/* Sync Status Badge */}
        <div className="flex items-center gap-3">
          <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border"
            style={{
              backgroundColor:
                syncStatus === 'synced_server' ? 'rgba(4, 120, 87, 0.25)' :
                syncStatus === 'syncing' ? 'rgba(30, 58, 138, 0.3)' :
                syncStatus === 'conflict' ? 'rgba(220, 38, 38, 0.3)' : 'rgba(217, 119, 6, 0.25)',
              borderColor:
                syncStatus === 'synced_server' ? '#10B981' :
                syncStatus === 'syncing' ? '#3B82F6' :
                syncStatus === 'conflict' ? '#EF4444' : '#F59E0B',
              color:
                syncStatus === 'synced_server' ? '#6EE7B7' :
                syncStatus === 'syncing' ? '#93C5FD' :
                syncStatus === 'conflict' ? '#FCA5A5' : '#FDE68A',
            }}
          >
            {syncStatus === 'synced_server' && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
            {syncStatus === 'syncing' && <RefreshCw className="w-3.5 h-3.5 animate-spin text-blue-400" />}
            {syncStatus === 'local_only' && <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />}
            <span>
              {syncStatus === 'synced_server' ? `مؤكد بالخادم [#${serverVersion || draftVersion}]` :
               syncStatus === 'syncing' ? 'جاري المزامنة...' :
               syncStatus === 'conflict' ? 'تعارض نسخ!' : 'محفوظ محلياً فقط (غير متزامن)'}
            </span>
          </div>

          <button
            onClick={onClose}
            type="button"
            className="p-1.5 rounded-lg text-amber-100/80 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="إغلاق العارض"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* 2. Top Interactive Toolbar */}
      <div className="bg-stone-900 text-stone-200 px-4 py-2 border-b border-stone-800 flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs select-none">
        
        {/* Navigation & Zoom Group */}
        <div className="flex items-center gap-1 sm:gap-2">
          {/* Page Navigator */}
          <div className="flex items-center gap-1 bg-stone-800 px-2 py-1 rounded-lg border border-stone-700">
            <button
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1}
              className="p-1 text-stone-300 hover:text-white disabled:opacity-30 disabled:hover:text-stone-300"
              title="الصفحة السابقة"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <span className="font-mono text-xs px-1 text-amber-200">
              {currentPage} / {numPages || 1}
            </span>
            <button
              onClick={() => setCurrentPage((p) => Math.min(numPages, p + 1))}
              disabled={currentPage >= numPages}
              className="p-1 text-stone-300 hover:text-white disabled:opacity-30 disabled:hover:text-stone-300"
              title="الصفحة التالية"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>

          <div className="h-4 w-px bg-stone-700 mx-1" />

          {/* Zoom Controls */}
          <button
            onClick={() => { setScale((s) => Math.min(2.5, s + 0.15)); setFitMode('custom'); }}
            className="p-1.5 rounded hover:bg-stone-800 text-stone-300 hover:text-white"
            title="تكبير"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <span className="font-mono text-[11px] text-stone-400 w-10 text-center">
            {Math.round(scale * 100)}%
          </span>
          <button
            onClick={() => { setScale((s) => Math.max(0.5, s - 0.15)); setFitMode('custom'); }}
            className="p-1.5 rounded hover:bg-stone-800 text-stone-300 hover:text-white"
            title="تصغير"
          >
            <ZoomOut className="w-4 h-4" />
          </button>

          <button
            onClick={() => setFitMode('width')}
            className={`px-2 py-1 rounded border text-[11px] ${
              fitMode === 'width' ? 'bg-[#58141E] border-[#8B2635] text-amber-200' : 'bg-stone-800 border-stone-700 text-stone-300'
            }`}
            title="ملاءمة العرض"
          >
            ملاءمة العرض
          </button>
          <button
            onClick={() => setFitMode('page')}
            className={`px-2 py-1 rounded border text-[11px] ${
              fitMode === 'page' ? 'bg-[#58141E] border-[#8B2635] text-amber-200' : 'bg-stone-800 border-stone-700 text-stone-300'
            }`}
            title="ملاءمة الصفحة"
          >
            ملاءمة الصفحة
          </button>

          <button
            type="button"
            onClick={handleDownloadOriginalPdf}
            disabled={isDownloadingOriginal}
            className="px-2.5 py-1 rounded border border-stone-700 bg-stone-800 hover:bg-stone-700 text-amber-200 text-[11px] font-semibold flex items-center gap-1 transition-colors disabled:opacity-50"
            title="تنزيل المستند الأصلي PDF دون أي تعديل"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isDownloadingOriginal ? 'جاري التنزيل...' : 'تنزيل الأصل PDF'}</span>
          </button>
        </div>

        {/* Stylus & Palm Rejection Controls */}
        {!isReadOnly && (
          <div className="flex items-center gap-1 sm:gap-2">
            
            {/* Tool Selection */}
            <div className="flex items-center bg-stone-800 p-0.5 rounded-lg border border-stone-700">
              <button
                onClick={() => setActiveTool('pen')}
                className={`p-1.5 rounded flex items-center gap-1 ${
                  activeTool === 'pen' ? 'bg-[#58141E] text-amber-200 font-bold' : 'text-stone-400 hover:text-white'
                }`}
                title="القلم القضائي"
              >
                <PenTool className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">القلم</span>
              </button>
              <button
                onClick={() => setActiveTool('highlighter')}
                className={`p-1.5 rounded flex items-center gap-1 ${
                  activeTool === 'highlighter' ? 'bg-amber-600 text-white font-bold' : 'text-stone-400 hover:text-white'
                }`}
                title="قلم التمييز الشفاف"
              >
                <Highlighter className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">تمييز</span>
              </button>
              <button
                onClick={() => setActiveTool('eraser')}
                className={`p-1.5 rounded flex items-center gap-1 ${
                  activeTool === 'eraser' ? 'bg-stone-700 text-white font-bold' : 'text-stone-400 hover:text-white'
                }`}
                title="الممحاة"
              >
                <Eraser className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">ممحاة</span>
              </button>
            </div>

            {/* Colors */}
            <div className="flex items-center gap-1 bg-stone-800 px-2 py-1 rounded-lg border border-stone-700">
              {PEN_COLORS.map((c) => (
                <button
                  key={c.value}
                  onClick={() => setActiveColor(c.value)}
                  style={{ backgroundColor: c.value }}
                  className={`w-4 h-4 rounded-full border transition-all ${
                    activeColor === c.value ? 'scale-125 border-white ring-2 ring-amber-300' : 'border-stone-500 hover:scale-110'
                  }`}
                  title={c.label}
                />
              ))}
            </div>

            {/* Thickness */}
            <div className="flex items-center bg-stone-800 px-1.5 py-1 rounded-lg border border-stone-700 gap-1">
              {PEN_SIZES.map((s) => (
                <button
                  key={s.value}
                  onClick={() => setActiveLineWidth(s.value)}
                  className={`px-1.5 py-0.5 rounded text-[10px] ${
                    activeLineWidth === s.value ? 'bg-[#58141E] text-amber-200 font-bold' : 'text-stone-400'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <div className="h-4 w-px bg-stone-700 mx-1" />

            {/* Palm Rejection Mode Switcher */}
            <div className="flex items-center bg-stone-800 p-0.5 rounded-lg border border-stone-700">
              <button
                onClick={() => setInteractionMode('stylus_only')}
                className={`px-2 py-1 rounded text-[10px] flex items-center gap-1 ${
                  interactionMode === 'stylus_only'
                    ? 'bg-emerald-900/80 text-emerald-200 border border-emerald-600 font-bold'
                    : 'text-stone-400 hover:text-stone-200'
                }`}
                title="عزل راحة اليد التام: الرسم مقتصر على القلم الإلكتروني فقط"
              >
                <Smartphone className="w-3 h-3 text-emerald-400" />
                <span>قلم فقط (عزل الكف)</span>
              </button>
              <button
                onClick={() => setInteractionMode('stylus_and_touch')}
                className={`px-2 py-1 rounded text-[10px] ${
                  interactionMode === 'stylus_and_touch'
                    ? 'bg-[#58141E] text-amber-200 font-bold'
                    : 'text-stone-400 hover:text-stone-200'
                }`}
                title="الرسم بالقلم أو الأصبع"
              >
                قلم ولمس
              </button>
              <button
                onClick={() => setInteractionMode('pan_zoom')}
                className={`px-2 py-1 rounded text-[10px] ${
                  interactionMode === 'pan_zoom'
                    ? 'bg-blue-900/80 text-blue-200 border border-blue-600 font-bold'
                    : 'text-stone-400 hover:text-stone-200'
                }`}
                title="إيقاف الرسم واستخدام اللمس للتحريك والتكبير فقط"
              >
                تحريك
              </button>
            </div>

            {/* Undo / Redo */}
            <button
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              className="p-1.5 rounded hover:bg-stone-800 text-stone-300 disabled:opacity-30"
              title="تراجع (Undo)"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              className="p-1.5 rounded hover:bg-stone-800 text-stone-300 disabled:opacity-30"
              title="إعادة (Redo)"
            >
              <Redo2 className="w-4 h-4" />
            </button>
            <button
              onClick={handleClearCurrentPage}
              className="p-1.5 rounded hover:bg-rose-950 text-rose-300"
              title="مسح تأشيرات الصفحة الحالية"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* 3. Conflict Warning Banner if any */}
      {conflictWarning && (
        <div className="bg-amber-500/20 border-b border-amber-500/50 px-4 py-2 flex items-center justify-between text-xs text-amber-200 shrink-0">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{conflictWarning}</span>
          </div>
          <button
            onClick={() => setConflictWarning(null)}
            className="px-2 py-0.5 rounded bg-amber-500/30 hover:bg-amber-500/50 text-white text-[11px]"
          >
            إغلاق التنبيه
          </button>
        </div>
      )}

      {/* 4. Main Body: Split into Document Canvas + Judicial Directive Drawer */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden relative">
        
        {/* PDF Canvas Area */}
        <div
          ref={containerRef}
          className="flex-1 overflow-auto bg-stone-900/90 p-4 flex items-center justify-center relative select-none"
        >
          {isLoading ? (
            <div className="text-center text-amber-200 space-y-3">
              <RefreshCw className="w-8 h-8 animate-spin mx-auto text-[#C5A059]" />
              <p className="text-sm font-semibold">جاري فتح وفحص مستند الوارد القضائي من الخادم...</p>
            </div>
          ) : loadError ? (
            <div className="text-center text-rose-300 bg-rose-950/60 p-6 rounded-2xl border border-rose-800/80 max-w-md space-y-3">
              <AlertTriangle className="w-8 h-8 mx-auto text-rose-400" />
              <p className="text-sm font-bold">{loadError}</p>
              <button
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-semibold text-white"
              >
                العودة للمعاملات
              </button>
            </div>
          ) : (
            <div
              className="relative shadow-2xl bg-white border border-stone-400/30 rounded-sm overflow-hidden"
              style={{
                width: Math.round(pageSize.width * scale),
                height: Math.round(pageSize.height * scale),
              }}
            >
              {/* Background PDF Render Layer */}
              <canvas
                ref={pdfCanvasRef}
                className="absolute inset-0 z-0 block w-full h-full pointer-events-none"
              />

              {/* Interactive Stylus Annotation Layer */}
              <StylusAnnotationCanvas
                pageNumber={currentPage}
                pageWidth={pageSize.width}
                pageHeight={pageSize.height}
                scale={scale}
                strokes={strokes}
                onStrokesChange={handleStrokesChange}
                activeColor={activeColor}
                activeLineWidth={activeLineWidth}
                activeTool={activeTool}
                interactionMode={interactionMode}
                isReadOnly={isReadOnly}
              />
            </div>
          )}
        </div>

        {/* Judicial Directive & Approval Drawer */}
        <div className="w-full lg:w-96 bg-stone-50 border-t lg:border-t-0 lg:border-r border-stone-200 flex flex-col shrink-0 overflow-y-auto p-4 sm:p-5 text-xs text-stone-800 space-y-4 shadow-xl">
          <div className="flex items-center gap-2 pb-2 border-b border-stone-200">
            <Scale className="w-4 h-4 text-[#58141E]" />
            <h3 className="font-bold text-stone-900 text-sm font-judicial-traditional">
              مراجعة الوارد والتوجيه والتوقيع الإلكتروني
            </h3>
          </div>

          {/* Summary of Record inside AG Drawer */}
          <div className="p-3 rounded-xl bg-white border border-stone-200 space-y-1.5 text-[11px]">
            <div className="flex items-center justify-between">
              <span className="text-stone-500">رقم القيد / السنة:</span>
              <strong className="font-mono tabular-nums text-[#58141E]">
                #{displaySeq} / {displayYear}
              </strong>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-stone-500">التاريخ:</span>
              <strong className="font-mono tabular-nums text-stone-800">{headerDate}</strong>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-stone-500">النوع / الأهمية:</span>
              <strong className="text-stone-900">
                {headerCategory} • {urgencyMeta.label}
              </strong>
            </div>
            {headerNotes && headerNotes.trim() !== '' && (
              <div className="pt-1.5 border-t border-stone-100 text-stone-700">
                <span className="font-bold text-stone-800">ملاحظات الموظف: </span>
                <span>{headerNotes}</span>
              </div>
            )}
          </div>

          {actionError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{actionError}</span>
            </div>
          )}

          {/* Locked Notice if Primary Inbound already approved */}
          {transaction?.isLocked ? (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2">
              <div className="flex items-center gap-2 text-emerald-800 font-bold">
                <Lock className="w-4 h-4 text-emerald-600" />
                <span>المعاملة معتمدة ومقفلة قضائياً</span>
              </div>
              <p className="text-[11px] text-emerald-700 leading-relaxed">
                تم اعتماد التوجيه وحفظ المستند النهائي الموقع بالبصمة الجنائية الرقمية. لا يجوز التعديل أو التراجع بعد الاعتماد.
              </p>
              {transaction.signedDocument && (
                <div className="pt-2 border-t border-emerald-200/80 font-mono text-[10px] text-emerald-900 space-y-1">
                  <div>الملف: {transaction.signedDocument.name}</div>
                  <div className="truncate">SHA-256: {transaction.signedDocument.sha256}</div>
                  <div>المعتمد: {transaction.signedDocument.signedBy} ({transaction.signedDocument.signedAt})</div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!transaction.signedDocument) return;
                      try {
                        const token = getApiAuthToken();
                        const res = await fetch(transaction.signedDocument.downloadUrl, {
                          credentials: 'include',
                          headers: token ? { Authorization: `Bearer ${token}`, 'x-session-token': token } : undefined,
                        });
                        if (!res.ok) throw new Error('تعذر تنزيل المستند المعتمد');
                        const blob = await res.blob();
                        const blobUrl = URL.createObjectURL(blob);
                        const link = document.createElement('a');
                        link.href = blobUrl;
                        link.download = transaction.signedDocument.name || `${transaction.inboundNumber}_signed.pdf`;
                        document.body.appendChild(link);
                        link.click();
                        document.body.removeChild(link);
                        URL.revokeObjectURL(blobUrl);
                      } catch (err) {
                        console.error(err);
                      }
                    }}
                    className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-bold text-xs hover:bg-emerald-800 transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>تنزيل المستند المعتمد النهائي</span>
                  </button>
                </div>
              )}
            </div>
          ) : !isReadOnly ? (
            <>
              {isSectionMode ? (
                <>
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-1.5 text-[11px] text-amber-900 leading-relaxed">
                    <div className="font-bold text-stone-900">
                      توقيع معالي النائب العام بالقلم ({sectionLabel})
                    </div>
                    <p>
                      وقّع مباشرة على مرفق الوارد باستخدام القلم أعلاه، ثم أضف التوجيه أو التأشيرة اختيارياً واحفظ النسخة الموقعة داخل مجلد القسم المعزول.
                    </p>
                  </div>

                  <div>
                    <label className="block font-semibold text-stone-700 mb-1">
                      الإحالة / الجهة المختصة بالقسم:
                    </label>
                    <input
                      type="text"
                      value={directedAt}
                      onChange={(e) => setDirectedAt(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-white border border-stone-200 text-xs focus:ring-2 focus:ring-[#58141E]/20"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-stone-700 mb-1">
                      منطوق التوجيه أو التأشيرة (اختياري):
                    </label>
                    <textarea
                      rows={3}
                      value={directiveText}
                      onChange={(e) => setDirectiveText(e.target.value)}
                      placeholder="دوّن التوجيه الصادر مع التوقيع بالقلم إن وجد..."
                      className="w-full p-2.5 rounded-xl bg-white border border-stone-200 text-xs leading-relaxed focus:ring-2 focus:ring-[#58141E]/20"
                    />
                  </div>
                </>
              ) : (
                <>
                  {currentUser.role === 'attorney_general' ? (
                    <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2 text-[11px] text-amber-900 leading-relaxed">
                      <div className="font-bold text-stone-900">إجراء النائب العام</div>
                      <p>يتم هنا التوقيع على المرفق بالقلم فقط. بعد تأكيد التوقيع ستُرحّل المعاملة تلقائياً إلى مدير القسم لاستكمال الإحالة ونوع الإجراء ومنطوق التوجيه.</p>
                    </div>
                  ) : null}

                  {currentUser.role !== 'attorney_general' && (
                    <>
                      {/* Decision Choice */}
                      <div>
                        <label className="block font-semibold text-stone-700 mb-1">
                          نوع القرار القضائي:
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setDecisionType('approved')}
                            className={`py-2 px-3 rounded-xl border font-bold flex items-center justify-center gap-1.5 transition-all ${
                              decisionType === 'approved'
                                ? 'bg-[#58141E] text-amber-200 border-[#8B2635] shadow-xs'
                                : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-100'
                            }`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#C5A059]" />
                            <span>اعتماد وتوجيه</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDecisionType('rejected')}
                            className={`py-2 px-3 rounded-xl border font-bold flex items-center justify-center gap-1.5 transition-all ${
                              decisionType === 'rejected'
                                ? 'bg-rose-700 text-white border-rose-800 shadow-xs'
                                : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-100'
                            }`}
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>رفض المعاملة</span>
                          </button>
                        </div>
                      </div>

                      {/* Destination */}
                      <div>
                        <label className="block font-semibold text-stone-700 mb-1">
                          الإحالة إلى:
                        </label>
                        <select
                          value={directedAt}
                          onChange={(e) => setDirectedAt(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg bg-white border border-stone-200 text-xs focus:ring-2 focus:ring-[#58141E]/20"
                        >
                          {referralDestinations.map((destination) => (
                            <option key={destination} value={destination}>
                              {destination}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Action Required */}
                      <div>
                        <label className="block font-semibold text-stone-700 mb-1">
                          نوع الإجراء:
                        </label>
                        <input
                          type="text"
                          value={actionRequired}
                          onChange={(e) => setActionRequired(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg bg-white border border-stone-200 text-xs focus:ring-2 focus:ring-[#58141E]/20"
                        />
                      </div>

                      {/* Directive Text */}
                      <div>
                        <label className="block font-semibold text-stone-700 mb-1">
                          منطوق التوجيه والقرار الكتابي: <span className="text-red-600">*</span>
                        </label>
                        <textarea
                          rows={3}
                          value={directiveText}
                          onChange={(e) => setDirectiveText(e.target.value)}
                          placeholder="دوّن التوجيه القضائي الصادر مع التأشيرة اليدوية..."
                          className="w-full p-2.5 rounded-xl bg-white border border-stone-200 text-xs leading-relaxed focus:ring-2 focus:ring-[#58141E]/20"
                        />
                      </div>

                      {/* Legal Notice */}
                      <div className="p-3 rounded-xl bg-stone-100 border border-stone-200/80 text-[11px] text-stone-600 leading-relaxed">
                        <span className="font-bold text-stone-900 block mb-0.5">ضوابط النزاهة القضائية:</span>
                        المستند الأصلي محمي ولا يُعدل مطلقاً. سينتج الاعتماد ملف PDF موقعاً مستقلاً يحمل بصمة SHA-256 وسجل تدقيق جنائي غير قابل للحذف.
                      </div>
                    </>
                  )}
                </>
              )}

              {/* Action Approval Button & Inline Confirmation (Iframe-Safe) */}
              <div className="pt-2 space-y-2.5">
                {!confirmingApprove ? (
                  <button
                    type="button"
                    disabled={isApproving || syncStatus === 'syncing'}
                    onClick={requestFinalApproval}
                    className={`w-full py-3 px-4 rounded-xl font-bold text-xs flex items-center justify-center gap-2 shadow-md transition-all ${
                      isApproving || syncStatus === 'syncing'
                        ? 'bg-stone-300 text-stone-500 cursor-not-allowed'
                        : decisionType === 'rejected'
                        ? 'bg-rose-700 hover:bg-rose-800 text-white'
                        : 'bg-[#58141E] hover:bg-[#4A0E17] text-white'
                    }`}
                  >
                    {syncStatus === 'syncing' ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin text-amber-300" />
                        <span>جاري مزامنة التأشيرة...</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-4 h-4 text-[#C5A059]" />
                        <span>
                          {isSectionMode
                            ? 'حفظ التوقيع بالقلم على مرفق القسم'
                            : decisionType === 'rejected'
                            ? 'تثبيت قرار الرفض وقفل المعاملة'
                            : currentUser.role === 'attorney_general'
                            ? 'توقيع المرفق وترحيله إلى مدير القسم'
                            : 'اعتماد التوجيه والتوقيع الإلكتروني'}
                        </span>
                      </>
                    )}
                  </button>
                ) : (
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 space-y-2.5">
                    <p className="text-[11px] font-bold text-stone-900 leading-relaxed">
                      تأكيد قضائي: سيتم إنتاج مستند PDF موقع مستقل ببصمة SHA-256 مع الحفاظ على المستند الأصلي وقفل المعاملة. هل تؤكدون الاعتماد؟
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isApproving}
                        onClick={executeFinalApproval}
                        className="flex-1 py-2 px-3 rounded-lg bg-[#58141E] hover:bg-[#4A0E17] text-white font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        {isApproving ? (
                          <>
                            <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#C5A059]" />
                            <span>جاري التوقيع والاعتماد...</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#C5A059]" />
                            <span>تأكيد الاعتماد والتوقيع</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={isApproving}
                        onClick={() => setConfirmingApprove(false)}
                        className="py-2 px-3 rounded-lg bg-white border border-stone-300 text-stone-700 hover:bg-stone-100 font-semibold text-xs"
                      >
                        تراجع
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="py-6 text-center text-xs text-stone-500">
              صلاحية التأشير بالقلم والاعتماد مخصصة لمعالي النائب العام.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
