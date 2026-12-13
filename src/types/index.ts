export type UserRole = 'admin' | 'dept_head' | 'finance_general_manager' | 'prosecution_general_manager' | 'attorney_general' | 'clerk';

export type SectionCode = 'PRIMARY_INBOUND' | 'FINANCE' | 'PROSECUTION_ADMINISTRATION';

export interface SectionDefinition {
  code: SectionCode;
  label: string;
  shortLabel: string;
}

export type PermissionKey =
  | 'canCreateInbound'
  | 'canViewAllInbound'
  | 'canViewConfidential'
  | 'canEditInbound'
  | 'canRequestModification'
  | 'canReviewModification'
  | 'canAddDirective'
  | 'canApproveTransaction'
  | 'canRejectTransaction'
  | 'canDischargeDirective'
  | 'canSaveDraft'
  | 'canFinalDispatch'
  | 'canViewReports'
  | 'canManageUsers'
  | 'canManageSettings'
  | 'canViewAuditLogs'
  | 'canArchive';

export interface User {
  id: string;
  username?: string;
  name: string;
  role: UserRole;
  title: string;
  email?: string;
  department: string;
  badgeNumber: string;
  lastLogin: string;
  status: 'active' | 'suspended';
  /** Explicit section memberships. Admin and AG are handled as system-wide scopes. */
  sectionScopes?: SectionCode[];
  /** Authoritative primary operational section stored in DB. */
  primarySection?: SectionCode;
  /** Individual permission overrides (grant true or revoke false) */
  customPermissions?: Partial<Record<PermissionKey, boolean>>;
  /** Section-scoped permission overrides for isolated workspaces. */
  sectionPermissions?: Partial<Record<SectionCode, Partial<Record<PermissionKey, boolean>>>>;
}

export type InboundUrgency = 'routine' | 'urgent' | 'top_urgent' | 'immediate';
export type InboundConfidentiality = 'normal' | 'confidential' | 'top_secret' | 'restricted';
export type InboundStatus =
  | 'new'
  | 'under_review'
  | 'referred_to_ag'
  | 'approved'
  | 'rejected'
  | 'dispatched'
  | 'archived';
export type DeliveryMethod = 'electronic_link' | 'official_courier' | 'diplomatic_pouch' | 'hand_delivery';

export interface InboundDirective {
  directiveText: string;
  directedAt: string;
  directedBy: string;
  actionRequired: string;
  date: string;
  decisionType?: 'approved' | 'rejected' | 'referred';
  isLocked?: boolean; // Immutability guard once confirmed
}

export interface ModificationRequest {
  id: string;
  requestedBy: string;
  requestedAt: string;
  reason: string;
  proposedSubject?: string;
  proposedCategory?: string;
  proposedUrgency?: InboundUrgency;
  status: 'pending' | 'approved' | 'rejected';
  reviewedBy?: string;
  reviewNotes?: string;
  reviewedAt?: string;
}

export interface DischargedDraft {
  draftText: string;
  draftedBy: string;
  draftedAt: string;
  isFinalized: boolean;
  notes?: string;
  approvedBy?: string;
  approvedAt?: string;
}

export interface FinalDispatchInfo {
  targetDestination: string;
  dispatchNotes?: string;
  dispatchedBy: string;
  dispatchedAt: string;
}

export interface InboundTimelineEntry {
  timestamp: string;
  action: string;
  actor: string;
  notes?: string;
}

export interface Attachment {
  id?: string;
  name: string;
  size: string;
  type: string;
  sha256?: string;
  url?: string;
}

export interface SignedDocument {
  id: string;
  name: string;
  sha256: string;
  size: string;
  signedBy: string;
  signedAt: string;
  downloadUrl: string;
}

export interface InboundTransaction {
  id: string;
  inboundNumber: string; // e.g. "و-2026-00142"
  sequenceNumber?: number; // الرقم التسلسلي الفعلي (1, 2, 3, ...)
  inboundYear?: number; // سنة الوصول المستنتجة تلقائياً
  externalLetterNumber: string; // رقم كتاب الجهة الواردة
  externalLetterDate: string; // تاريخ كتاب الجهة
  inboundDate: string; // تاريخ ووقت الوصول الفعلي
  senderEntity: string; // جهة الورود
  senderDepartment?: string; // الإدارة الفرعية
  subject: string; // موضوع المعاملة
  category: string; // التصنيف القضائي
  urgency: InboundUrgency; // درجة الأسبقية
  confidentiality: InboundConfidentiality; // درجة السرية
  status: InboundStatus; // حالة المعاملة
  deliveryMethod: DeliveryMethod; // طريقة الورود
  receivedBy: string; // اسم الموظف المستلم
  receiverDept: string; // الإدارة المستلمة
  attachmentsCount: number;
  attachmentsList: Attachment[];
  notes: string;
  isDeleted?: boolean;
  deletedAt?: string;
  deletedBy?: string;
  deleteReason?: string;
  isLocked?: boolean;
  directive?: InboundDirective;
  modificationRequest?: ModificationRequest;
  dischargedDraft?: DischargedDraft;
  finalDispatch?: FinalDispatchInfo;
  signedDocument?: SignedDocument;
  timeline: InboundTimelineEntry[];
}

export interface SectionInboundRecord {
  id: string;
  section: SectionCode;
  inboundNumber: string;
  sequenceNumber: number;
  inboundYear: number;
  senderEntity: string;
  subject: string;
  category: string;
  urgency: InboundUrgency;
  notes: string;
  status: 'new' | 'in_progress' | 'completed' | 'archived';
  isConfidential: boolean;
  registeredById: string;
  registeredByName: string;
  attachmentName: string;
  attachmentUrl?: string;
  attachmentSha256?: string;
  createdAt: string;
  dischargedDraft?: DischargedDraft;
  finalDispatch?: FinalDispatchInfo;
}

export interface SectionSummaryStats {
  section: SectionCode;
  label: string;
  total: number;
  newCount: number;
  inProgressCount: number;
  completedCount: number;
  urgentCount: number;
  confidentialCount: number;
  archivedCount: number;
  usersCount: number;
}

export interface RolePermissionConfig {
  role: UserRole;
  label: string;
  description: string;
  defaultPermissions: Record<PermissionKey, boolean>;
}

export interface InboundFilter {
  search?: string;
  status?: InboundStatus | 'all';
  urgency?: InboundUrgency | 'all';
  confidentiality?: InboundConfidentiality | 'all';
  category?: string | 'all';
  senderEntity?: string | 'all';
}

export interface InboundStats {
  total: number;
  todayCount: number;
  urgentCount: number;
  referredToAGCount: number;
  underReviewCount: number;
  dispatchedCount: number;
  confidentialCount: number;
  pendingModificationsCount?: number;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  action: string;
  target: string;
  status: 'allowed' | 'denied';
  details: string;
  ipAddress: string;
  sectionCode?: SectionCode | 'SYSTEM';
}
