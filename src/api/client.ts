import {
  User,
  InboundTransaction,
  InboundDirective,
  ModificationRequest,
  DischargedDraft,
  AuditLogEntry,
  PermissionKey,
  SectionCode,
  SectionInboundRecord,
  SectionSummaryStats,
} from '../types';

// Cryptographic session token and CSRF token stored purely in memory (Never in localStorage)
let currentSessionToken: string | null = null;
let currentCsrfToken: string | null = null;
let currentAuthenticatedUser: User | null = null;

export function setApiAuthToken(token: string | null, csrfToken: string | null = null) {
  currentSessionToken = token;
  if (csrfToken) currentCsrfToken = csrfToken;
  if (!token) currentCsrfToken = null;
}

export function setApiCsrfToken(csrfToken: string | null) {
  currentCsrfToken = csrfToken;
}

export function getApiAuthToken(): string | null {
  return currentSessionToken;
}

export function setApiAuthUser(user: User | null) {
  currentAuthenticatedUser = user;
}

export function getApiAuthUser(): User | null {
  return currentAuthenticatedUser;
}

/**
 * Standard HTTP Request Wrapper
 * Strictly relies on HttpOnly Session Cookies, Authorization Bearer header, and x-csrf-token.
 */
async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(currentSessionToken ? { Authorization: `Bearer ${currentSessionToken}`, 'x-session-token': currentSessionToken } : {}),
    ...(['POST', 'PUT', 'DELETE', 'PATCH'].includes(method) && currentCsrfToken ? { 'x-csrf-token': currentCsrfToken } : {}),
    ...((options.headers as Record<string, string>) || {}),
  };

  const response = await fetch(path, {
    ...options,
    headers,
    credentials: 'include', // Includes HttpOnly session_token cookie automatically
  });

  if (!response.ok) {
    let errorMsg = `خطأ (${response.status})`;
    try {
      const data = await response.json();
      if (data.error) errorMsg = data.error;
    } catch {
      // ignore
    }
    throw new Error(errorMsg);
  }

  return response.json();
}

export const api = {
  // 1. Auth: Login strictly with username + password
  login: async (username: string, password: string) => {
    const cleanUsername = username.trim();
    if (!cleanUsername) throw new Error('اسم المستخدم مطلوب لتسجيل الدخول.');
    if (!password) throw new Error('كلمة المرور مطلوبة لتسجيل الدخول.');

    const res = await request<{ user: User; token: string; csrfToken?: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: cleanUsername, password }),
    });

    if (res.token) {
      setApiAuthToken(res.token, res.csrfToken || null);
    }
    if (res.user) {
      setApiAuthUser(res.user);
    }
    return res;
  },

  logout: async () => {
    try {
      await request('/api/auth/logout', { method: 'POST' });
    } finally {
      setApiAuthToken(null);
      setApiAuthUser(null);
    }
  },

  getCurrentUser: async () => {
    const res = await request<{ user: User; csrfToken?: string | null }>('/api/auth/me');
    setApiCsrfToken(res.csrfToken || null);
    return res;
  },

  // 2. Inbound Transactions
  getInbound: async () => {
    return request<{ transactions: InboundTransaction[]; totalCount: number; accessibleCount: number }>('/api/inbound');
  },

  getNextInboundInfo: async () => {
    return request<{
      nextSequence: number;
      nextFormattedNumber: string;
      inboundYear: number;
      serverArrivalTimestamp: string;
      annualReset: boolean;
    }>('/api/inbound/next-number');
  },

  /**
   * Atomically registers a new inbound transaction together with its mandatory original PDF file
   * and routes it directly to the Attorney General.
   */
  registerInbound: async (
    payload: {
      senderEntity: string;
      subject: string;
      category: string;
      urgency: string;
      notes?: string;
      idempotencyKey?: string;
    },
    pdfFile: File
  ) => {
    const formData = new FormData();
    formData.append('senderEntity', payload.senderEntity);
    formData.append('subject', payload.subject);
    formData.append('category', payload.category);
    formData.append('urgency', payload.urgency);
    if (payload.notes) {
      formData.append('notes', payload.notes);
    }
    if (payload.idempotencyKey) {
      formData.append('idempotencyKey', payload.idempotencyKey);
    }
    formData.append('file', pdfFile);

    const headers: Record<string, string> = {
      ...(currentSessionToken ? { Authorization: `Bearer ${currentSessionToken}`, 'x-session-token': currentSessionToken } : {}),
      ...(currentCsrfToken ? { 'x-csrf-token': currentCsrfToken } : {}),
      ...(payload.idempotencyKey ? { 'x-idempotency-key': payload.idempotencyKey } : {}),
    };

    const response = await fetch('/api/inbound/register', {
      method: 'POST',
      headers,
      credentials: 'include',
      body: formData,
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || `فشل حفظ الوارد وترحيله (${response.status})`);
    }

    return response.json() as Promise<{ transaction: InboundTransaction; idempotentReplay?: boolean }>;
  },

  getSectionNextNumber: async (section: Exclude<SectionCode, 'PRIMARY_INBOUND'>) => {
    return request<{ nextSequence: number; nextFormattedNumber: string; inboundYear: number; serverArrivalTimestamp: string }>(`/api/sections/${section}/next-number`);
  },

  getSectionRecords: async (
    section: SectionCode,
    filters: { search?: string; status?: string; urgency?: string; dateFrom?: string; dateTo?: string } = {}
  ) => {
    const query = new URLSearchParams();
    if (filters.search) query.set('search', filters.search);
    if (filters.status && filters.status !== 'all') query.set('status', filters.status);
    if (filters.urgency && filters.urgency !== 'all') query.set('urgency', filters.urgency);
    if (filters.dateFrom) query.set('dateFrom', filters.dateFrom);
    if (filters.dateTo) query.set('dateTo', filters.dateTo);
    return request<{ section: SectionCode; records: SectionInboundRecord[] }>(`/api/sections/${section}/records${query.toString() ? `?${query.toString()}` : ''}`);
  },

  getSectionRecord: async (section: Exclude<SectionCode, 'PRIMARY_INBOUND'>, id: string) => request<{ section: SectionCode; record: SectionInboundRecord }>(`/api/sections/${section}/records/${id}`),

  updateSectionRecord: async (section: Exclude<SectionCode, 'PRIMARY_INBOUND'>, id: string, data: Partial<Pick<SectionInboundRecord, 'senderEntity' | 'subject' | 'category' | 'urgency' | 'notes' | 'status'>>) => request<{ section: SectionCode; record: SectionInboundRecord }>(`/api/sections/${section}/records/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),

  archiveSectionRecord: async (section: Exclude<SectionCode, 'PRIMARY_INBOUND'>, id: string) => request<{ section: SectionCode; record: SectionInboundRecord }>(`/api/sections/${section}/records/${id}`, { method: 'DELETE' }),

  getSectionActions: async (section: Exclude<SectionCode, 'PRIMARY_INBOUND'>, id: string) => request<{ section: SectionCode; actions: any[] }>(`/api/sections/${section}/records/${id}/actions`),

  downloadSectionAttachment: async (section: Exclude<SectionCode, 'PRIMARY_INBOUND'>, id: string, suggestedFilename: string) => {
    const url = `/api/sections/${section}/records/${id}/attachment?download=1`;
    const headers: Record<string, string> = {
      ...(currentSessionToken ? { Authorization: `Bearer ${currentSessionToken}`, 'x-session-token': currentSessionToken } : {}),
    };
    const response = await fetch(url, { headers, credentials: 'include' });
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.error || 'تعذر تنزيل مرفق القسم.');
    }
    const blob = await response.blob();
    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = suggestedFilename || `section_${id}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
  },

  getSectionAttachmentBlobUrl: async (section: Exclude<SectionCode, 'PRIMARY_INBOUND'>, id: string): Promise<string> => {
    const url = `/api/sections/${section}/records/${id}/attachment`;
    const headers: Record<string, string> = {
      ...(currentSessionToken ? { Authorization: `Bearer ${currentSessionToken}`, 'x-session-token': currentSessionToken } : {}),
    };
    const response = await fetch(url, { headers, credentials: 'include' });
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.error || 'تعذر معاينة مرفق القسم.');
    }
    const blob = await response.blob();
    return URL.createObjectURL(blob);
  },

  downloadSectionSignedPdf: async (section: Exclude<SectionCode, 'PRIMARY_INBOUND'>, id: string, actionId: string, suggestedFilename: string) => {
    const url = `/api/sections/${section}/records/${id}/actions/${actionId}/signed-pdf?download=1`;
    const headers: Record<string, string> = {
      ...(currentSessionToken ? { Authorization: `Bearer ${currentSessionToken}`, 'x-session-token': currentSessionToken } : {}),
    };
    const response = await fetch(url, { headers, credentials: 'include' });
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.error || 'تعذر تنزيل المستند الموقع.');
    }
    const blob = await response.blob();
    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = suggestedFilename || `signed_${id}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
  },

  signSectionRecord: async (section: Exclude<SectionCode, 'PRIMARY_INBOUND'>, id: string, pdfFile: File) => {
    const formData = new FormData(); formData.append('file', pdfFile);
    const headers: Record<string, string> = { ...(currentSessionToken ? { Authorization: `Bearer ${currentSessionToken}`, 'x-session-token': currentSessionToken } : {}), ...(currentCsrfToken ? { 'x-csrf-token': currentCsrfToken } : {}) };
    const response = await fetch(`/api/sections/${section}/records/${id}/sign`, { method: 'POST', headers, credentials: 'include', body: formData });
    if (!response.ok) { const data = await response.json().catch(() => ({})); throw new Error(data.error || 'فشل حفظ المرفق الموقع.'); }
    return response.json() as Promise<{ section: SectionCode; action: any }>;
  },

  addSectionDirective: async (section: Exclude<SectionCode, 'PRIMARY_INBOUND'>, id: string, data: { directiveText: string; directedAt?: string; actionRequired?: string }) => request<{ section: SectionCode; action: any }>(`/api/sections/${section}/records/${id}/directive`, { method: 'POST', body: JSON.stringify(data) }),

  approveSectionSignedPdf: async (
    section: Exclude<SectionCode, 'PRIMARY_INBOUND'>,
    id: string,
    data: {
      strokes: any[];
      directiveText?: string;
      directedAt?: string;
      actionRequired?: string;
      decisionType?: 'approved' | 'rejected' | 'referred';
    }
  ) =>
    request<{ section: SectionCode; record: SectionInboundRecord; action: any; signedDocument: any }>(
      `/api/sections/${section}/records/${id}/approve-signed-pdf`,
      { method: 'POST', body: JSON.stringify(data) }
    ),

  registerSectionInbound: async (
    section: Exclude<SectionCode, 'PRIMARY_INBOUND'>,
    payload: { senderEntity: string; subject: string; category: string; urgency: string; notes?: string; isConfidential?: boolean; idempotencyKey?: string },
    pdfFile: File
  ) => {
    const formData = new FormData();
    Object.entries(payload).forEach(([key, value]) => { if (value !== undefined && value !== null && value !== '') formData.append(key, String(value)); });
    formData.append('file', pdfFile);
    const headers: Record<string, string> = {
      ...(currentSessionToken ? { Authorization: `Bearer ${currentSessionToken}`, 'x-session-token': currentSessionToken } : {}),
      ...(currentCsrfToken ? { 'x-csrf-token': currentCsrfToken } : {}),
      ...(payload.idempotencyKey ? { 'x-idempotency-key': payload.idempotencyKey } : {}),
    };
    const response = await fetch(`/api/sections/${section}/records`, { method: 'POST', headers, credentials: 'include', body: formData });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || `فشل حفظ قيد القسم (${response.status})`);
    }
    return response.json() as Promise<{ section: SectionCode; record: SectionInboundRecord; idempotentReplay?: boolean }>;
  },

  createInbound: async (data: Partial<InboundTransaction>) => {
    return request<{ transaction: InboundTransaction }>('/api/inbound', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  softDeleteInbound: async (id: string, reason: string) => {
    return request<{ success: boolean; transaction: InboundTransaction; message: string }>(`/api/inbound/${id}`, {
      method: 'DELETE',
      body: JSON.stringify({ reason }),
    });
  },

  // 3. Judicial Directives
  issueDirective: async (
    id: string,
    data: { directiveText: string; directedAt: string; actionRequired: string; decisionType?: 'approved' | 'rejected' | 'referred' }
  ) => {
    return request<{ transaction: InboundTransaction }>(`/api/inbound/${id}/directive`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  requestModification: async (
    id: string,
    data: { reason: string; proposedSubject?: string; proposedCategory?: string; proposedUrgency?: string }
  ) => {
    return request<{ transaction: InboundTransaction }>(`/api/inbound/${id}/request-modification`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  reviewModification: async (
    id: string,
    data: {
      requestId?: string;
      decision?: 'approved' | 'rejected';
      status?: 'approved' | 'rejected';
      reviewNotes?: string;
    }
  ) => {
    return request<{ transaction: InboundTransaction }>(`/api/inbound/${id}/review-modification`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  dischargeDirective: async (id: string, data: { draftText: string; isFinalized: boolean; notes?: string }) => {
    return request<{ transaction: InboundTransaction }>(`/api/inbound/${id}/discharge`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  finalDispatch: async (id: string, data: { targetDestination: string; dispatchNotes?: string; archiveDirectly?: boolean }) => {
    return request<{ transaction: InboundTransaction }>(`/api/inbound/${id}/dispatch`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  // 4. Attachments: Multipart/form-data upload with real binary streaming
  uploadAttachment: async (transactionId: string, file: File) => {
    const formData = new FormData();
    formData.append('file', file);

    const headers: Record<string, string> = {
      ...(currentSessionToken ? { Authorization: `Bearer ${currentSessionToken}`, 'x-session-token': currentSessionToken } : {}),
      ...(currentCsrfToken ? { 'x-csrf-token': currentCsrfToken } : {}),
    };

    const response = await fetch(`/api/inbound/${transactionId}/attachments`, {
      method: 'POST',
      headers,
      credentials: 'include',
      body: formData,
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || 'فشل رفع الملف إلى السجل القضائي');
    }

    return response.json();
  },

  getAttachmentUrl: (transactionId: string, attachmentId: string) => {
    return `/api/inbound/${transactionId}/attachments/${attachmentId}`;
  },

  /**
   * Downloads original PDF attachment securely via authenticated fetch (compatible with sandboxed iframes)
   */
  downloadAttachmentFile: async (transactionId: string, attachmentId: string, suggestedFilename: string) => {
    const url = `/api/inbound/${transactionId}/attachments/${attachmentId}?download=1`;
    const headers: Record<string, string> = {
      ...(currentSessionToken ? { Authorization: `Bearer ${currentSessionToken}`, 'x-session-token': currentSessionToken } : {}),
    };
    const response = await fetch(url, { headers, credentials: 'include' });
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.error || 'تعذر تنزيل المستند الأصلي PDF.');
    }
    const blob = await response.blob();
    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = suggestedFilename || `inbound_${transactionId}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
  },

  // 4b. Annotation Drafts & In-App Stylus Signing
  getAnnotationDraft: async (transactionId: string) => {
    return request<{ draft: any }>(`/api/inbound/${transactionId}/annotation-draft`);
  },

  saveAnnotationDraft: async (transactionId: string, data: any) => {
    return request<{ success: boolean; version: number; updatedAt: string; conflict?: boolean; serverDraft?: any }>(
      `/api/inbound/${transactionId}/annotation-draft`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    );
  },

  approveSignedPdf: async (transactionId: string, data: any) => {
    return request<{ transaction: InboundTransaction; signedDocument: any }>(
      `/api/inbound/${transactionId}/approve-signed-pdf`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    );
  },

  getSignedPdfUrl: (transactionId: string) => {
    return `/api/inbound/${transactionId}/signed-pdf`;
  },

  // 5. Users & Permissions (Admin)
  getUsers: async () => {
    return request<{ users: User[] }>('/api/users');
  },

  addUser: async (userData: Partial<User>) => {
    return request<{ user: User }>('/api/users', {
      method: 'POST',
      body: JSON.stringify(userData),
    });
  },

  updateUser: async (userId: string, userData: Partial<User> & { password?: string }) => {
    return request<{ user: User }>(`/api/users/${userId}`, {
      method: 'PUT',
      body: JSON.stringify(userData),
    });
  },

  deleteUser: async (userId: string) => {
    return request<{ userId: string; message: string }>(`/api/users/${userId}`, {
      method: 'DELETE',
    });
  },

  updateUserStatus: async (userId: string, status: User['status']) => {
    return request<{ user: User; message: string }>(`/api/users/${userId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },

  updateUserPermissions: async (
    userId: string,
    customPermissions: Partial<Record<PermissionKey, boolean>>,
    sectionPermissions: Partial<Record<SectionCode, Partial<Record<PermissionKey, boolean>>>> = {}
  ) => {
    return request<{ user: User }>(`/api/users/${userId}/permissions`, {
      method: 'PUT',
      body: JSON.stringify({ customPermissions, sectionPermissions }),
    });
  },

  // 5b. Isolated Reports & Central Admin Summary
  getSectionReport: async (
    section: SectionCode,
    params: { reportType?: string; dateFrom?: string; dateTo?: string; search?: string; status?: string; urgency?: string } = {}
  ) => {
    const query = new URLSearchParams();
    if (params.reportType) query.set('reportType', params.reportType);
    if (params.dateFrom) query.set('dateFrom', params.dateFrom);
    if (params.dateTo) query.set('dateTo', params.dateTo);
    if (params.search) query.set('search', params.search);
    if (params.status && params.status !== 'all') query.set('status', params.status);
    if (params.urgency && params.urgency !== 'all') query.set('urgency', params.urgency);
    return request<{
      section: SectionCode;
      sectionLabel: string;
      totalCount: number;
      records: Array<{
        id: string;
        section: SectionCode;
        inboundNumber: string;
        sequenceNumber: number;
        inboundYear: number;
        senderEntity: string;
        externalLetter: string;
        externalLetterDate: string;
        subject: string;
        category: string;
        urgency: string;
        confidentiality: string;
        isConfidential: boolean;
        status: string;
        date: string;
        registeredByName: string;
        directiveNote: string;
      }>;
    }>(`/api/reports/${section}${query.toString() ? `?${query.toString()}` : ''}`);
  },

  getAdminSectionsSummary: async () => {
    return request<{ summaries: SectionSummaryStats[] }>('/api/admin/sections-summary');
  },

  // 6. Audit Logs (Admin)
  getAuditLogs: async (section?: SectionCode | 'SYSTEM') => {
    const query = section ? `?section=${encodeURIComponent(section)}` : '';
    return request<{ logs: AuditLogEntry[] }>(`/api/audit-logs${query}`);
  },

  // 7. System Settings
  getSettings: async () => {
    return request<{ settings: any }>('/api/settings');
  },

  updateSettings: async (settings: any) => {
    return request<{ settings: any }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    });
  },

  // 8. PGlite Backups & Isolated Restoration Verification (Admin)
  createBackup: async () => {
    return request<{ success: boolean; backup: any }>('/api/admin/backups', {
      method: 'POST',
    });
  },

  listBackups: async () => {
    return request<{ backups: any[] }>('/api/admin/backups');
  },

  verifyRestore: async (filename: string) => {
    return request<{ success: boolean; verifiedAt: string; tableCounts: Record<string, number>; message: string }>('/api/admin/backups/verify-restore', {
      method: 'POST',
      body: JSON.stringify({ filename }),
    });
  },

  downloadBackupUrl: (filename: string) => `/api/admin/backups/download/${encodeURIComponent(filename)}`,

  downloadBackup: async (filename: string) => {
    const url = `/api/admin/backups/download/${encodeURIComponent(filename)}`;
    const headers: Record<string, string> = {
      ...(currentSessionToken ? { Authorization: `Bearer ${currentSessionToken}`, 'x-session-token': currentSessionToken } : {}),
    };
    const response = await fetch(url, { headers, credentials: 'include' });
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.error || 'فشل تنزيل النسخة الاحتياطية');
    }
    const blob = await response.blob();
    const sha256 = response.headers.get('X-SHA256-Checksum');
    return { blob, sha256, filename };
  },
};
