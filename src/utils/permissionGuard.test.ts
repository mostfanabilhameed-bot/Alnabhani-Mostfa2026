import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hasUserPermission,
  canUserAccessTransaction,
  canModifyDirective,
  getPermittedTabs,
  canAccessSection,
  getPrimarySection,
} from './permissionGuard';
import { User, InboundTransaction } from '../types';

const mockAdmin: User = {
  id: 'u-admin',
  name: 'مدير النظام',
  role: 'admin',
  title: 'مدير النظام',
  email: 'admin@prosecution.gov',
  department: 'إدارة النظم',
  badgeNumber: 'ADM-1',
  lastLogin: '2026-11-02',
  status: 'active',
};

const mockAG: User = {
  id: 'u-ag',
  name: 'معالي النائب العام',
  role: 'attorney_general',
  title: 'النائب العام',
  email: 'ag@prosecution.gov',
  department: 'مكتب النائب العام',
  badgeNumber: 'AG-1',
  lastLogin: '2026-11-02',
  status: 'active',
};

const mockDeptHead: User = {
  id: 'u-dh',
  name: 'د. السديري',
  role: 'dept_head',
  title: 'مدير القسم',
  email: 'dh@prosecution.gov',
  department: 'الاتصالات الإدارية',
  badgeNumber: 'DH-1',
  lastLogin: '2026-11-02',
  status: 'active',
  primarySection: 'PRIMARY_INBOUND',
  sectionScopes: ['PRIMARY_INBOUND'],
};

const mockClerk: User = {
  id: 'u-clerk',
  name: 'ماجد الروقي',
  role: 'clerk',
  title: 'مأمور قيد',
  email: 'clerk@prosecution.gov',
  department: 'شعبة الوارد',
  badgeNumber: 'CLK-1',
  lastLogin: '2026-11-02',
  status: 'active',
  primarySection: 'PRIMARY_INBOUND',
  sectionScopes: ['PRIMARY_INBOUND'],
};

const mockFinanceClerk: User = {
  ...mockClerk,
  id: 'u-fin-clerk',
  email: 'fin.clerk@prosecution.gov',
  department: 'الشئون المالية',
  primarySection: 'FINANCE',
  sectionScopes: ['FINANCE'],
};

const mockProsecutionClerk: User = {
  ...mockClerk,
  id: 'u-pros-clerk',
  email: 'pros.clerk@prosecution.gov',
  department: 'إدارة النيابات',
  primarySection: 'PROSECUTION_ADMINISTRATION',
  sectionScopes: ['PROSECUTION_ADMINISTRATION'],
};

test('Default-Deny: invalid or suspended users get zero permissions', () => {
  assert.equal(hasUserPermission(null, 'canViewAllInbound'), false);
  const suspendedUser: User = { ...mockClerk, status: 'suspended' };
  assert.equal(hasUserPermission(suspendedUser, 'canCreateInbound'), false);
});

test('Role baseline permissions enforce strict separation', () => {
  assert.equal(hasUserPermission(mockAdmin, 'canManageUsers'), true);
  assert.equal(hasUserPermission(mockAdmin, 'canManageSettings'), true);

  assert.equal(hasUserPermission(mockAG, 'canManageUsers'), false);
  assert.equal(hasUserPermission(mockAG, 'canManageSettings'), false);
  assert.equal(hasUserPermission(mockAG, 'canAddDirective'), true);
  assert.equal(hasUserPermission(mockAG, 'canApproveTransaction'), true);
  assert.equal(hasUserPermission(mockAG, 'canRejectTransaction'), true);

  assert.equal(hasUserPermission(mockDeptHead, 'canReviewModification'), true);
  assert.equal(hasUserPermission(mockDeptHead, 'canManageUsers'), false);
  assert.equal(hasUserPermission(mockDeptHead, 'canManageSettings'), false);

  // Clerks can create & request modifications & view their own section's reports
  assert.equal(hasUserPermission(mockClerk, 'canCreateInbound'), true);
  assert.equal(hasUserPermission(mockClerk, 'canEditInbound'), false);
  assert.equal(hasUserPermission(mockClerk, 'canRequestModification'), true);
  assert.equal(hasUserPermission(mockClerk, 'canAddDirective'), false);
  assert.equal(hasUserPermission(mockClerk, 'canViewReports'), true);
  assert.equal(hasUserPermission(mockClerk, 'canManageUsers'), false);
});

test('Individual user permission overrides grant/revoke without affecting other users with same role', () => {
  assert.equal(hasUserPermission(mockClerk, 'canViewConfidential'), false);

  const clerkWithConfidentialAccess: User = {
    ...mockClerk,
    id: 'u-clerk-vip',
    customPermissions: {
      canViewConfidential: true,
    },
  };
  assert.equal(hasUserPermission(clerkWithConfidentialAccess, 'canViewConfidential'), true);
  assert.equal(hasUserPermission(mockClerk, 'canViewConfidential'), false);

  const restrictedDeptHead: User = {
    ...mockDeptHead,
    id: 'u-dh-restricted',
    customPermissions: {
      canCreateInbound: false,
    },
  };
  assert.equal(hasUserPermission(restrictedDeptHead, 'canCreateInbound'), false);
  assert.equal(hasUserPermission(mockDeptHead, 'canCreateInbound'), true);
});

test('Transaction data access filtering respects confidentiality AND strict section isolation', () => {
  const confidentialItem: InboundTransaction = {
    id: 't-conf',
    inboundNumber: 'و-2026-0001',
    externalLetterNumber: '123',
    externalLetterDate: '2026-11-02',
    inboundDate: '2026-11-02',
    senderEntity: 'وزارة العدل',
    subject: 'ملف سري للغاية',
    category: 'قضايا عامة',
    urgency: 'routine',
    confidentiality: 'restricted',
    status: 'under_review',
    deliveryMethod: 'official_courier',
    receivedBy: 'ماجد',
    receiverDept: 'الوارد',
    attachmentsCount: 1,
    attachmentsList: [],
    notes: '',
    timeline: [],
  };

  const normalItem: InboundTransaction = {
    ...confidentialItem,
    id: 't-normal',
    confidentiality: 'normal',
    status: 'under_review',
  };

  assert.equal(canUserAccessTransaction(mockClerk, confidentialItem), false);
  assert.equal(canUserAccessTransaction(mockClerk, normalItem), true);
  assert.equal(canUserAccessTransaction(mockAG, confidentialItem), true);

  // Finance and Prosecution employees must NEVER access PRIMARY_INBOUND transactions
  assert.equal(canAccessSection(mockFinanceClerk, 'PRIMARY_INBOUND'), false);
  assert.equal(canAccessSection(mockProsecutionClerk, 'PRIMARY_INBOUND'), false);
  assert.equal(canUserAccessTransaction(mockFinanceClerk, normalItem), false);
  assert.equal(canUserAccessTransaction(mockProsecutionClerk, normalItem), false);
});

test('Directive Immutability Guard blocks mutation of locked decisions', () => {
  const lockedTransaction: InboundTransaction = {
    id: 't-locked',
    inboundNumber: 'و-2026-0099',
    externalLetterNumber: '999',
    externalLetterDate: '2026-11-02',
    inboundDate: '2026-11-02',
    senderEntity: 'محكمة الاستئناف',
    subject: 'حكم نهائي',
    category: 'أحكام قضائية',
    urgency: 'routine',
    confidentiality: 'normal',
    status: 'approved',
    deliveryMethod: 'official_courier',
    receivedBy: 'ماجد',
    receiverDept: 'الوارد',
    attachmentsCount: 0,
    attachmentsList: [],
    notes: '',
    directive: {
      directiveText: 'توجيه معتمد ونهائي من النائب العام',
      directedAt: 'المكتب الفني',
      directedBy: 'معالي النائب العام',
      actionRequired: 'تنفيذ الحكم',
      date: '2026-11-02',
      isLocked: true,
    },
    timeline: [],
  };

  assert.equal(canModifyDirective(mockDeptHead, lockedTransaction).allowed, false);
  assert.equal(canModifyDirective(mockAG, lockedTransaction).allowed, true);
  assert.equal(canModifyDirective(mockAdmin, lockedTransaction).allowed, true);
});

test('getPermittedTabs filters sidebar views strictly by role and isolated section', () => {
  const clerkTabs = getPermittedTabs(mockClerk).map((t) => t.id);
  assert.ok(clerkTabs.includes('dashboard'));
  assert.ok(clerkTabs.includes('inbound'));
  assert.ok(clerkTabs.includes('reports'));
  assert.ok(!clerkTabs.includes('finance'));
  assert.ok(!clerkTabs.includes('prosecution_admin'));
  assert.ok(!clerkTabs.includes('users'));

  const financeTabs = getPermittedTabs(mockFinanceClerk).map((t) => t.id);
  assert.equal(getPrimarySection(mockFinanceClerk), 'FINANCE');
  assert.ok(financeTabs.includes('dashboard'));
  assert.ok(financeTabs.includes('finance'));
  assert.ok(financeTabs.includes('reports'));
  assert.ok(!financeTabs.includes('inbound'));
  assert.ok(!financeTabs.includes('prosecution_admin'));

  const prosecutionTabs = getPermittedTabs(mockProsecutionClerk).map((t) => t.id);
  assert.equal(getPrimarySection(mockProsecutionClerk), 'PROSECUTION_ADMINISTRATION');
  assert.ok(prosecutionTabs.includes('dashboard'));
  assert.ok(prosecutionTabs.includes('prosecution_admin'));
  assert.ok(prosecutionTabs.includes('reports'));
  assert.ok(!prosecutionTabs.includes('inbound'));
  assert.ok(!prosecutionTabs.includes('finance'));

  const adminTabs = getPermittedTabs(mockAdmin).map((t) => t.id);
  assert.ok(adminTabs.includes('inbound'));
  assert.ok(adminTabs.includes('finance'));
  assert.ok(adminTabs.includes('prosecution_admin'));
  assert.ok(adminTabs.includes('users'));
  assert.ok(adminTabs.includes('settings'));
  assert.ok(adminTabs.includes('audit'));
  assert.ok(adminTabs.includes('reports'));
});
