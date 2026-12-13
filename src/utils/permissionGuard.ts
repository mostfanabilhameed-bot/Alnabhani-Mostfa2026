import {
  User,
  UserRole,
  PermissionKey,
  RolePermissionConfig,
  InboundTransaction,
  SectionCode,
} from '../types';

export const SECTION_DEFINITIONS: Record<SectionCode, { code: SectionCode; label: string; shortLabel: string; attachmentFolder: string }> = {
  PRIMARY_INBOUND: { code: 'PRIMARY_INBOUND', label: 'وارد الأوليات', shortLabel: 'وارد الأوليات', attachmentFolder: 'Incoming_First_Papers' },
  FINANCE: { code: 'FINANCE', label: 'الشئون المالية', shortLabel: 'الشئون المالية', attachmentFolder: 'Financial_Affairs' },
  PROSECUTION_ADMINISTRATION: {
    code: 'PROSECUTION_ADMINISTRATION',
    label: 'إدارة النيابات',
    shortLabel: 'إدارة النيابات',
    attachmentFolder: 'Prosecution_Management',
  },
};

export function getUserSectionScopes(user: User | null | undefined): SectionCode[] {
  if (!user || user.status === 'suspended') return [];
  if (user.role === 'admin' || user.role === 'attorney_general') {
    return Object.keys(SECTION_DEFINITIONS) as SectionCode[];
  }
  if (user.role === 'finance_general_manager') return ['FINANCE'];
  if (user.role === 'prosecution_general_manager') return ['PROSECUTION_ADMINISTRATION'];
  if (user.sectionScopes && user.sectionScopes.length > 0) {
    return [user.sectionScopes[0]];
  }
  if (user.primarySection) {
    return [user.primarySection];
  }
  return ['PRIMARY_INBOUND'];
}

export function getPrimarySection(user: User | null | undefined): SectionCode {
  const scopes = getUserSectionScopes(user);
  return scopes[0] || 'PRIMARY_INBOUND';
}

export function canAccessSection(user: User | null | undefined, section: SectionCode): boolean {
  return getUserSectionScopes(user).includes(section);
}

export const ROLE_CONFIGS: Record<UserRole, RolePermissionConfig> = {
  admin: {
    role: 'admin',
    label: 'مدير النظام',
    description: 'صلاحيات إدارية كاملة لإدارة المستخدمين، الصلاحيات الفردية، إعدادات النظام، ومراجعة سجلات التدقيق.',
    defaultPermissions: {
      canCreateInbound: true,
      canViewAllInbound: true,
      canViewConfidential: true,
      canEditInbound: true,
      canRequestModification: true,
      canReviewModification: true,
      canAddDirective: true,
      canApproveTransaction: true,
      canRejectTransaction: true,
      canDischargeDirective: true,
      canSaveDraft: true,
      canFinalDispatch: true,
      canViewReports: true,
      canManageUsers: true,
      canManageSettings: true,
      canViewAuditLogs: true,
      canArchive: true,
    },
  },
  attorney_general: {
    role: 'attorney_general',
    label: 'النائب العام',
    description: 'صلاحيات قضائية عليا للتأشير والتوجيه والاعتماد أو الرفض على المعاملات الواردة لمكتبه، والاطلاع على السري.',
    defaultPermissions: {
      canCreateInbound: false,
      canViewAllInbound: true,
      canViewConfidential: true,
      canEditInbound: false,
      canRequestModification: false,
      canReviewModification: false,
      canAddDirective: true,
      canApproveTransaction: true,
      canRejectTransaction: true,
      canDischargeDirective: false,
      canSaveDraft: false,
      canFinalDispatch: false,
      canViewReports: true,
      canManageUsers: false,
      canManageSettings: false,
      canViewAuditLogs: false,
      canArchive: false,
    },
  },
  dept_head: {
    role: 'dept_head',
    label: 'مدير القسم',
    description: 'إشراف على نطاق القسم، مراجعة واعتماد طلبات تعديل البيانات، التوجيه الإداري، والترحيل.',
    defaultPermissions: {
      canCreateInbound: true,
      canViewAllInbound: true,
      canViewConfidential: true,
      canEditInbound: true,
      canRequestModification: false,
      canReviewModification: true,
      canAddDirective: true,
      canApproveTransaction: true,
      canRejectTransaction: true,
      canDischargeDirective: false,
      canSaveDraft: true,
      canFinalDispatch: true,
      canViewReports: true,
      canManageUsers: false,
      canManageSettings: false,
      canViewAuditLogs: false,
      canArchive: true,
    },
  },
  finance_general_manager: {
    role: 'finance_general_manager',
    label: 'مدير عام الشؤون المالية',
    description: 'إدارة معاملات الشؤون المالية، بما فيها تسجيل المعاملات السرية ومراجعتها، دون الوصول إلى الأقسام الأخرى.',
    defaultPermissions: {
      canCreateInbound: true, canViewAllInbound: true, canViewConfidential: true, canEditInbound: true,
      canRequestModification: false, canReviewModification: true, canAddDirective: false,
      canApproveTransaction: false, canRejectTransaction: false, canDischargeDirective: false,
      canSaveDraft: true, canFinalDispatch: true, canViewReports: true, canManageUsers: false,
      canManageSettings: false, canViewAuditLogs: false, canArchive: true,
    },
  },
  prosecution_general_manager: {
    role: 'prosecution_general_manager',
    label: 'مدير عام إدارة النيابات',
    description: 'إدارة معاملات إدارة النيابات وتسجيل المعاملات السرية الخاصة بها، دون الوصول إلى الأقسام الأخرى.',
    defaultPermissions: {
      canCreateInbound: true, canViewAllInbound: true, canViewConfidential: true, canEditInbound: true,
      canRequestModification: false, canReviewModification: true, canAddDirective: false,
      canApproveTransaction: false, canRejectTransaction: false, canDischargeDirective: false,
      canSaveDraft: true, canFinalDispatch: true, canViewReports: true, canManageUsers: false,
      canManageSettings: false, canViewAuditLogs: false, canArchive: true,
    },
  },
  clerk: {
    role: 'clerk',
    label: 'الموظف (مأمور قيد الوارد)',
    description: 'استلام وقيد الوارد، طلب تعديل البيانات، تفريغ التوجيه، حفظ المسودة، والترحيل النهائي.',
    defaultPermissions: {
      canCreateInbound: true,
      canViewAllInbound: false,
      canViewConfidential: false,
      canEditInbound: false, // Cannot directly edit; must request modification
      canRequestModification: true,
      canReviewModification: false,
      canAddDirective: false,
      canApproveTransaction: false,
      canRejectTransaction: false,
      canDischargeDirective: false,
      canSaveDraft: false,
      canFinalDispatch: false,
      canViewReports: true,
      canManageUsers: false,
      canManageSettings: false,
      canViewAuditLogs: false,
      canArchive: false,
    },
  },
};

export const PERMISSION_LABELS: Record<PermissionKey, { label: string; group: string; desc: string }> = {
  canCreateInbound: {
    label: 'تسجيل وقيد وارد جديد',
    group: 'إدارة القيود',
    desc: 'إدخال المعاملات الجديدة في السجل واستخراج رقم القيد',
  },
  canViewAllInbound: {
    label: 'استعراض كافة قيود الوارد',
    group: 'إدارة القيود',
    desc: 'مشاهدة كافة المعاملات دون حصرها بنطاق معين',
  },
  canViewConfidential: {
    label: 'الاطلاع على المعاملات السرية والمحظورة',
    group: 'السرية والأمان',
    desc: 'فتح ملفات المعاملات ذات درجة سري وسري للغاية ومحظور التداول',
  },
  canEditInbound: {
    label: 'تعديل بيانات القيد المباشر',
    group: 'إدارة القيود',
    desc: 'تعديل الموضوع والجهة والتصنيف مباشرة دون الحاجة لطلب مراجعة',
  },
  canRequestModification: {
    label: 'طلب تعديل بيانات القيد',
    group: 'إدارة القيود',
    desc: 'رفع طلب رسمي لتعديل بيانات معاملة إلى مدير القسم للموافقة',
  },
  canReviewModification: {
    label: 'مراجعة واعتماد طلبات التعديل',
    group: 'الإشراف والاعتماد',
    desc: 'الموافقة أو الرفض على طلبات تعديل البيانات المقدمة من الموظفين',
  },
  canAddDirective: {
    label: 'إصدار التأشيرات والتوجيه القضائي',
    group: 'القرارات القضائية',
    desc: 'كتابة تأشيرة ملزمة وتحديد الإجراء والجهة المحال إليها',
  },
  canApproveTransaction: {
    label: 'اعتماد المعاملة',
    group: 'القرارات القضائية',
    desc: 'اعتماد المعاملة والتوجيه الصادر عليها',
  },
  canRejectTransaction: {
    label: 'رفض المعاملة أو الإحالة',
    group: 'القرارات القضائية',
    desc: 'رفض المعاملة مع بيان الأسباب الإجرائية',
  },
  canDischargeDirective: {
    label: 'تفريغ التوجيه القضائي',
    group: 'إجراءات المتابعة والتنفيذ',
    desc: 'تفريغ وتدوين منطوق التوجيه القضائي في السجل الإجرائي',
  },
  canSaveDraft: {
    label: 'حفظ المسودة الإجرائية',
    group: 'إجراءات المتابعة والتنفيذ',
    desc: 'حفظ مسودات المذكرات والتفريغ قبل الترحيل النهائي',
  },
  canFinalDispatch: {
    label: 'الترحيل النهائي للمعاملة',
    group: 'إجراءات المتابعة والتنفيذ',
    desc: 'إرسال المعاملة المكتملة إلى الجهة المختصة أو الأرشيف',
  },
  canViewReports: {
    label: 'استخراج الكشوفات والتقارير الرسمية',
    group: 'التقارير والكشوفات',
    desc: 'الوصول لمركز التقارير وطباعة البيانات المعتمدة',
  },
  canManageUsers: {
    label: 'إدارة المستخدمين وتخصيص الصلاحيات',
    group: 'إدارة النظام',
    desc: 'إضافة المستخدمين وتعديل صلاحياتهم الفردية وسحبها',
  },
  canManageSettings: {
    label: 'إدارة إعدادات النظام والهوية',
    group: 'إدارة النظام',
    desc: 'تعديل قواعد الترقيم، وقوائم الجهات والتصنيفات',
  },
  canViewAuditLogs: {
    label: 'مراجعة سجلات التدقيق الأمني',
    group: 'إدارة النظام',
    desc: 'الاطلاع على سجلات الدخول والعمليات ومحاولات الوصول المرفوضة',
  },
  canArchive: {
    label: 'صلاحيات الحفظ والأرشفة القضائية',
    group: 'إجراءات المتابعة والتنفيذ',
    desc: 'ترحيل المعاملة إلى سجل الأرشيف النهائي المقفل',
  },
};

/**
 * Checks if a user has a specific permission enforcing Default-Deny
 * Checks individual custom overrides first, then falls back to role default.
 */
export function hasUserPermission(user: User | null | undefined, permission: PermissionKey): boolean {
  if (!user || user.status === 'suspended') {
    return false; // Default-Deny on invalid or suspended users
  }

  // 1. Check individual user override (customPermissions)
  if (user.customPermissions && user.customPermissions[permission] !== undefined) {
    return Boolean(user.customPermissions[permission]);
  }

  // 2. Fall back to role default permissions
  const roleCfg = ROLE_CONFIGS[user.role];
  if (!roleCfg) return false;

  return Boolean(roleCfg.defaultPermissions[permission]);
}

/**
 * Section-scoped permission check. An explicit override for the section wins;
 * otherwise the existing global user/role permission remains authoritative.
 */
export function hasUserSectionPermission(
  user: User | null | undefined,
  section: SectionCode,
  permission: PermissionKey,
): boolean {
  if (!user || user.status === 'suspended') return false;
  const sectionOverride = user.sectionPermissions?.[section]?.[permission];
  if (sectionOverride !== undefined) return Boolean(sectionOverride);
  return hasUserPermission(user, permission);
}

/**
 * Determines whether a user can see a specific transaction
 */
export function canUserAccessTransaction(user: User | null | undefined, item: InboundTransaction): boolean {
  if (!user || user.status === 'suspended') return false;

  // Strict Section Isolation: only PRIMARY_INBOUND-scoped users (or admin/AG) can ever access primary inbound records
  if (!canAccessSection(user, 'PRIMARY_INBOUND')) {
    return false;
  }

  // Admin has access to all transactions
  if (user.role === 'admin') return true;

  // Check Confidentiality Access:
  const isConfidential = item.confidentiality === 'confidential' || item.confidentiality === 'top_secret' || item.confidentiality === 'restricted';
  if (isConfidential && !hasUserPermission(user, 'canViewConfidential')) {
    return false;
  }

  // Attorney General scope:
  if (user.role === 'attorney_general') {
    // The Attorney General can review all records and reports, while edit
    // permissions remain disabled separately by the role configuration.
    return hasUserPermission(user, 'canViewAllInbound');
  }

  // Department Head scope:
  if (user.role === 'dept_head') {
    return true; // Sees PRIMARY_INBOUND items
  }

  // Clerk scope:
  if (user.role === 'clerk') {
    // Restricted or top secret items are hidden from clerk unless explicitly granted
    if (item.confidentiality === 'restricted' || item.confidentiality === 'top_secret') {
      return hasUserPermission(user, 'canViewConfidential');
    }
    return true;
  }

  return false;
}

/**
 * Filter transactions list strictly by user permissions
 */
export function filterPermittedTransactions(user: User, items: InboundTransaction[]): InboundTransaction[] {
  return items.filter((item) => canUserAccessTransaction(user, item));
}

/**
 * Immutability Guard: Checks whether a directive can be modified
 */
export function canModifyDirective(user: User, item: InboundTransaction): { allowed: boolean; reason?: string } {
  if (!hasUserPermission(user, 'canAddDirective')) {
    return { allowed: false, reason: 'المستخدم لا يمتلك صلاحية إصدار أو تعديل التأشيرة القضائية.' };
  }

  if (item.directive?.isLocked) {
    // Only Attorney General or Admin can modify once locked
    if (user.role !== 'attorney_general' && user.role !== 'admin') {
      return { allowed: false, reason: 'تم قفل واعتماد هذا التوجيه القضائي ولا يمكن تعديله إلا من معالي النائب العام.' };
    }
  }

  return { allowed: true };
}

/**
 * Returns the permitted main navigation tabs for a user
 */
export function getPermittedTabs(user: User): {
  id: string;
  label: string;
  sublabel: string;
}[] {
  const tabs: { id: string; label: string; sublabel: string }[] = [];

  const primarySection = getPrimarySection(user);

  // Dashboard is always present, tailored to the user's role & isolated section
  tabs.push({
    id: 'dashboard',
    label:
      user.role === 'admin' || user.role === 'attorney_general'
        ? 'لوحة التحكم المركزية'
        : `لوحة ${SECTION_DEFINITIONS[primarySection].label}`,
    sublabel: user.role === 'attorney_general'
      ? 'ديوان معالي النائب العام – الأقسام الثلاثة'
      : user.role === 'admin'
      ? 'الإدارة العامة والإشراف على الأقسام الثلاثة'
      : `نطاق ${SECTION_DEFINITIONS[primarySection].label} المعزول`,
  });

  // Primary Inbound management ONLY for PRIMARY_INBOUND-scoped users (or admin / attorney_general)
  if (canAccessSection(user, 'PRIMARY_INBOUND')) {
    tabs.push({
      id: 'inbound',
      label: user.role === 'clerk' ? 'سجل وارد الأوليات' : 'إدارة وارد الأوليات',
      sublabel: 'معاملات قسم وارد الأوليات فقط',
    });
  }

  // AG specific queue
  if (user.role === 'attorney_general' || user.role === 'admin') {
    tabs.push({
      id: 'ag_queue',
      label: 'وارد مكتب النائب العام',
      sublabel: 'المعاملات المحالة للتأشير',
    });
  }

  if (canAccessSection(user, 'FINANCE')) {
    tabs.push({
      id: 'finance',
      label: SECTION_DEFINITIONS.FINANCE.label,
      sublabel: 'وارد القسم والتقارير المعزولة',
    });
  }

  if (canAccessSection(user, 'PROSECUTION_ADMINISTRATION')) {
    tabs.push({
      id: 'prosecution_admin',
      label: SECTION_DEFINITIONS.PROSECUTION_ADMINISTRATION.label,
      sublabel: 'وارد القسم والتقارير المعزولة',
    });
  }

  // Reports
  if (hasUserPermission(user, 'canViewReports')) {
    tabs.push({
      id: 'reports',
      label: 'مركز التقارير',
      sublabel: 'كشوفات وطباعة معتمدة',
    });
  }

  // Admin users management
  if (hasUserPermission(user, 'canManageUsers')) {
    tabs.push({
      id: 'users',
      label: 'المستخدمين والصلاحيات',
      sublabel: 'إدارة الأدوار والتخصيص الفردي',
    });
  }

  // Admin settings
  if (hasUserPermission(user, 'canManageSettings')) {
    tabs.push({
      id: 'settings',
      label: 'إعدادات النظام والهوية',
      sublabel: 'جهات الورود وقواعد الترقيم',
    });
  }

  // Audit Logs
  if (hasUserPermission(user, 'canViewAuditLogs')) {
    tabs.push({
      id: 'audit',
      label: 'سجلات التدقيق الأمني',
      sublabel: 'العمليات ومحاولات الوصول',
    });
  }

  return tabs;
}
