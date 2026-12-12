export interface Point {
  x: number;
  y: number;
  pressure?: number;
  time?: number;
}

export interface AnnotationStroke {
  id: string;
  pageNumber: number; // 1-indexed
  color: string;
  lineWidth: number;
  points: Point[]; // Absolute canvas coordinates at capture
  normalizedPoints: { xRatio: number; yRatio: number; pressure?: number }[]; // Invariant to zoom & screen DPI
  tool: 'pen' | 'highlighter' | 'eraser';
  createdAt: number;
}

export type InputInteractionMode = 'stylus_only' | 'stylus_and_touch' | 'pan_zoom';

export interface AnnotationDraft {
  transactionId: string;
  version: number;
  updatedAt: string;
  updatedBy: string;
  strokes: AnnotationStroke[];
  directiveText?: string;
  directedAt?: string;
  actionRequired?: string;
  decisionType?: 'approved' | 'rejected' | 'referred';
  syncStatus: 'local_only' | 'syncing' | 'synced_server' | 'conflict';
  serverVersion?: number;
}

export interface DraftConflictData {
  localDraft: AnnotationDraft;
  serverDraft: AnnotationDraft;
  detectedAt: string;
}

export interface SignedPdfResult {
  signedAttachmentId: string;
  signedFileName: string;
  sha256: string;
  sizeBytes: number;
  approvedBy: string;
  approvedAt: string;
  pageCount: number;
  downloadUrl: string;
}
