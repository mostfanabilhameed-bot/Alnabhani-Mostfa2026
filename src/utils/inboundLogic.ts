import {
  InboundTransaction,
  InboundFilter,
  InboundStats,
  UserRole,
  PermissionKey,
  RolePermissionConfig,
  InboundUrgency,
  InboundConfidentiality,
  InboundStatus,
  DeliveryMethod,
} from '../types';
import { ROLE_CONFIGS } from './permissionGuard';

export const ROLE_PERMISSIONS: Record<UserRole, RolePermissionConfig> = ROLE_CONFIGS;

/**
 * الخيارات الستة الحصرية المعتمدة لنوع الوارد عند التسجيل
 */
export const INBOUND_TYPES = [
  'وارد مكاتبات',
  'وارد خاص',
  'وارد اتصال',
  'وارد قضائي',
  'وارد شكاوي',
  'وارد رئاسي',
] as const;

export type OfficialInboundType = (typeof INBOUND_TYPES)[number];

/**
 * مستويات الأهمية الثلاثة المعتمدة في نموذج التسجيل
 * مرتبطة بقيم قاعدة البيانات المتوافقة دون تغيير المخطط
 */
export const IMPORTANCE_LEVELS: {
  value: InboundUrgency;
  shortLabel: string;
  fullLabel: string;
  description: string;
}[] = [
  {
    value: 'routine',
    shortLabel: 'عادي',
    fullLabel: 'عادي: معالجة اعتيادية.',
    description: 'معالجة اعتيادية.',
  },
  {
    value: 'urgent',
    shortLabel: 'مهم',
    fullLabel: 'مهم: أولوية متابعة.',
    description: 'أولوية متابعة.',
  },
  {
    value: 'top_urgent',
    shortLabel: 'عاجل',
    fullLabel: 'عاجل: يتطلب إجراءً سريعاً.',
    description: 'يتطلب إجراءً سريعاً.',
  },
];

/**
 * Formats an inbound registration number e.g. "و-2026-00142"
 */
export function formatInboundNumber(sequence: number, year: number = new Date().getFullYear(), prefix: string = 'و'): string {
  const padded = String(sequence).padStart(5, '0');
  return `${prefix}-${year}-${padded}`;
}

/**
 * Extracts clean sequential number for display (e.g. 1, 2, 3, ... or parsed from inboundNumber)
 */
export function getDisplaySequenceNumber(item: Pick<InboundTransaction, 'sequenceNumber' | 'inboundNumber'>): number | string {
  if (typeof item.sequenceNumber === 'number' && !Number.isNaN(item.sequenceNumber) && item.sequenceNumber > 0) {
    return item.sequenceNumber;
  }
  const parts = (item.inboundNumber || '').split('-');
  if (parts.length === 3) {
    const parsed = parseInt(parts[2], 10);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return item.inboundNumber;
}

/**
 * Extracts authoritative arrival year for display
 */
export function getDisplayInboundYear(item: Pick<InboundTransaction, 'inboundYear' | 'inboundDate' | 'inboundNumber'>): number {
  if (typeof item.inboundYear === 'number' && item.inboundYear >= 1900) {
    return item.inboundYear;
  }
  if (item.inboundDate) {
    const dateYear = parseInt(item.inboundDate.slice(0, 4), 10);
    if (!Number.isNaN(dateYear) && dateYear >= 1900) {
      return dateYear;
    }
  }
  const parts = (item.inboundNumber || '').split('-');
  if (parts.length === 3) {
    const numYear = parseInt(parts[1], 10);
    if (!Number.isNaN(numYear) && numYear >= 1900) {
      return numYear;
    }
  }
  return new Date().getFullYear();
}

/**
 * Checks whether a given role has a specific permission
 */
export function hasPermission(
  role: UserRole,
  permission: PermissionKey
): boolean {
  const config = ROLE_PERMISSIONS[role];
  if (!config) return false;
  return Boolean(config.defaultPermissions[permission]);
}

/**
 * Filters incoming transactions according to the selected filter criteria
 */
export function filterInbound(
  items: InboundTransaction[],
  filter: InboundFilter
): InboundTransaction[] {
  return items.filter((item) => {
    if (filter.search && filter.search.trim() !== '') {
      const q = filter.search.toLowerCase().trim();
      const seqStr = String(getDisplaySequenceNumber(item)).toLowerCase();
      const yearStr = String(getDisplayInboundYear(item)).toLowerCase();
      const matchNumber = item.inboundNumber.toLowerCase().includes(q) || seqStr === q || seqStr.includes(q);
      const matchYear = yearStr === q;
      const matchExternal = (item.externalLetterNumber || '').toLowerCase().includes(q);
      const matchSender = item.senderEntity.toLowerCase().includes(q);
      const matchSubject = item.subject.toLowerCase().includes(q);
      const matchCategory = item.category.toLowerCase().includes(q);
      if (!matchNumber && !matchYear && !matchExternal && !matchSender && !matchSubject && !matchCategory) {
        return false;
      }
    }

    if (filter.status && filter.status !== 'all') {
      if (item.status !== filter.status) return false;
    }

    if (filter.urgency && filter.urgency !== 'all') {
      if (item.urgency !== filter.urgency) return false;
    }

    if (filter.confidentiality && filter.confidentiality !== 'all') {
      if (item.confidentiality !== filter.confidentiality) return false;
    }

    if (filter.category && filter.category !== 'all') {
      if (item.category !== filter.category) return false;
    }

    if (filter.senderEntity && filter.senderEntity !== 'all') {
      if (item.senderEntity !== filter.senderEntity) return false;
    }

    return true;
  });
}

/**
 * Calculates aggregated statistics for inbound transactions using actual system date
 */
export function calculateInboundStats(items: InboundTransaction[]): InboundStats {
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return {
    total: items.length,
    todayCount: items.filter((i) => (i.inboundDate || '').startsWith(today)).length,
    urgentCount: items.filter((i) => i.urgency === 'top_urgent' || i.urgency === 'immediate').length,
    referredToAGCount: items.filter((i) => i.status === 'referred_to_ag').length,
    underReviewCount: items.filter((i) => i.status === 'under_review').length,
    dispatchedCount: items.filter((i) => i.status === 'dispatched' || i.status === 'approved').length,
    confidentialCount: items.filter((i) => i.confidentiality === 'top_secret' || i.confidentiality === 'restricted').length,
  };
}

/**
 * Importance / Urgency badge metadata (عادي / مهم / عاجل + توافق السجلات التاريخية)
 */
export function getUrgencyInfo(urgency: InboundUrgency): {
  label: string;
  fullLabel: string;
  description: string;
  badgeClass: string;
  dotColor: string;
} {
  switch (urgency) {
    case 'immediate':
      return {
        label: 'عاجل (فوري)',
        fullLabel: 'عاجل: يتطلب إجراءً سريعاً.',
        description: 'يتطلب إجراءً سريعاً.',
        badgeClass: 'bg-red-50 text-red-800 border-red-300 ring-1 ring-red-400/30',
        dotColor: 'bg-red-600 animate-pulse',
      };
    case 'top_urgent':
      return {
        label: 'عاجل',
        fullLabel: 'عاجل: يتطلب إجراءً سريعاً.',
        description: 'يتطلب إجراءً سريعاً.',
        badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
        dotColor: 'bg-rose-600',
      };
    case 'urgent':
      return {
        label: 'مهم',
        fullLabel: 'مهم: أولوية متابعة.',
        description: 'أولوية متابعة.',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
        dotColor: 'bg-amber-500',
      };
    case 'routine':
    default:
      return {
        label: 'عادي',
        fullLabel: 'عادي: معالجة اعتيادية.',
        description: 'معالجة اعتيادية.',
        badgeClass: 'bg-stone-50 text-stone-700 border-stone-200',
        dotColor: 'bg-stone-400',
      };
  }
}

/**
 * Confidentiality badge metadata (for historical records compatibility)
 */
export function getConfidentialityInfo(conf: InboundConfidentiality): {
  label: string;
  badgeClass: string;
} {
  switch (conf) {
    case 'restricted':
      return {
        label: 'محظور التداول',
        badgeClass: 'bg-[#58141E] text-white border-[#8B2635]',
      };
    case 'top_secret':
      return {
        label: 'سري للغاية',
        badgeClass: 'bg-red-900 text-amber-100 border-red-800',
      };
    case 'confidential':
      return {
        label: 'سري',
        badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
      };
    case 'normal':
    default:
      return {
        label: 'عادي',
        badgeClass: 'bg-stone-100 text-stone-700 border-stone-200',
      };
  }
}

/**
 * Clear workflow status badge metadata
 */
export function getStatusInfo(status: InboundStatus): {
  label: string;
  badgeClass: string;
} {
  switch (status) {
    case 'new':
      return {
        label: 'تم الحفظ',
        badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
      };
    case 'referred_to_ag':
      return {
        label: 'بانتظار مراجعة النائب العام',
        badgeClass: 'bg-[#58141E]/10 text-[#58141E] border-[#58141E]/30 font-semibold',
      };
    case 'under_review':
      return {
        label: 'تمت المراجعة',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
      };
    case 'approved':
      return {
        label: 'تم التوجيه والاعتماد',
        badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      };
    case 'rejected':
      return {
        label: 'مرفوض',
        badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
      };
    case 'dispatched':
      return {
        label: 'تم التوجيه والترحيل',
        badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      };
    case 'archived':
      return {
        label: 'مؤرشف ومحفوظ',
        badgeClass: 'bg-stone-100 text-stone-600 border-stone-200',
      };
    default:
      return {
        label: 'قيد الإجراء',
        badgeClass: 'bg-stone-50 text-stone-700 border-stone-200',
      };
  }
}

/**
 * Delivery Method label
 */
export function getDeliveryMethodLabel(method: DeliveryMethod): string {
  switch (method) {
    case 'electronic_link':
      return 'ربط قضائي إلكتروني';
    case 'official_courier':
      return 'مراسل رسمي معتمد';
    case 'diplomatic_pouch':
      return 'حقيبة بريدية رسمية';
    case 'hand_delivery':
      return 'تسليم مباشر باليد';
    default:
      return 'مراسلة عادية';
  }
}
