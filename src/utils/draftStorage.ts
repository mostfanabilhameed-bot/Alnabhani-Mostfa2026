import { AnnotationDraft, AnnotationStroke, DraftConflictData, Point } from '../types/annotation';

const LOCAL_STORAGE_PREFIX = 'judicial_draft_';
const CONFLICT_STORAGE_PREFIX = 'judicial_draft_conflict_';

/**
 * Normalizes an array of points (canvas pixels) into relative ratios (0.0 to 1.0)
 * based on the underlying page dimensions. This guarantees that strokes remain
 * perfectly anchored across different zoom levels, viewport scales, and screen DPIS.
 */
export function normalizeStrokePoints(
  points: Point[],
  pageWidth: number,
  pageHeight: number
): { xRatio: number; yRatio: number; pressure?: number }[] {
  if (pageWidth <= 0 || pageHeight <= 0) {
    return points.map((p) => ({ xRatio: 0, yRatio: 0, pressure: p.pressure }));
  }

  return points.map((p) => ({
    xRatio: Math.max(0, Math.min(1, p.x / pageWidth)),
    yRatio: Math.max(0, Math.min(1, p.y / pageHeight)),
    pressure: p.pressure,
  }));
}

/**
 * Denormalizes relative ratios (0.0 to 1.0) back to actual canvas pixel coordinates
 * for the current target rendering scale.
 */
export function denormalizeStrokePoints(
  normalizedPoints: { xRatio: number; yRatio: number; pressure?: number }[],
  pageWidth: number,
  pageHeight: number
): Point[] {
  return normalizedPoints.map((p) => ({
    x: p.xRatio * pageWidth,
    y: p.yRatio * pageHeight,
    pressure: p.pressure,
  }));
}

/**
 * Draft Storage Manager
 * Designed as an independent abstraction layer.
 * Currently persists immediately to Browser Local/Indexed storage,
 * and synchronizes with server draft endpoints via optimistic versioning.
 */
export class DraftStorageManager {
  /**
   * Save draft locally immediately (0ms latency on every stroke)
   */
  static saveLocalDraft(draft: AnnotationDraft): void {
    try {
      const key = `${LOCAL_STORAGE_PREFIX}${draft.transactionId}`;
      localStorage.setItem(key, JSON.stringify(draft));
    } catch (err) {
      console.warn('[DraftStorage] Failed to save local draft:', err);
    }
  }

  /**
   * Load local draft for a transaction
   */
  static getLocalDraft(transactionId: string): AnnotationDraft | null {
    try {
      const key = `${LOCAL_STORAGE_PREFIX}${transactionId}`;
      const item = localStorage.getItem(key);
      if (!item) return null;
      return JSON.parse(item) as AnnotationDraft;
    } catch {
      return null;
    }
  }

  /**
   * Clear local draft (only permissible before final approval or upon explicit reset)
   */
  static clearLocalDraft(transactionId: string): void {
    try {
      localStorage.removeItem(`${LOCAL_STORAGE_PREFIX}${transactionId}`);
    } catch {
      // ignore
    }
  }

  /**
   * Record a draft conflict without dropping either version.
   * Both the local draft and conflicting server draft are preserved.
   */
  static recordConflict(transactionId: string, localDraft: AnnotationDraft, serverDraft: AnnotationDraft): DraftConflictData {
    const conflict: DraftConflictData = {
      localDraft,
      serverDraft,
      detectedAt: new Date().toISOString(),
    };
    try {
      const key = `${CONFLICT_STORAGE_PREFIX}${transactionId}_${Date.now()}`;
      localStorage.setItem(key, JSON.stringify(conflict));
    } catch (err) {
      console.warn('[DraftStorage] Failed to preserve conflict record:', err);
    }
    return conflict;
  }

  /**
   * Verifies if a draft is ready for final approval.
   * STRICT GUARD: An approval is strictly forbidden if the draft has unsynced changes.
   */
  static canApproveDraft(draft: AnnotationDraft | null, isSyncPending: boolean): { canApprove: boolean; reason?: string } {
    if (!draft) {
      return { canApprove: false, reason: 'لا توجد مسودة تأشيرة أو توجيه لاعتمادها.' };
    }

    if (isSyncPending || draft.syncStatus === 'syncing') {
      return { canApprove: false, reason: 'جاري مزامنة آخر تعديل مع الخادم. يرجى الانتظار لحين اكتمال الحفظ.' };
    }

    if (draft.syncStatus === 'local_only') {
      return { canApprove: false, reason: 'المسودة محفوظة محلياً فقط ولم يتم تأكيد حفظها على الخادم بعد.' };
    }

    if (draft.syncStatus === 'conflict') {
      return { canApprove: false, reason: 'يوجد تعارض في المسودات مع جلسة أخرى يجب حله أولاً قبل الاعتماد.' };
    }

    return { canApprove: true };
  }
}
