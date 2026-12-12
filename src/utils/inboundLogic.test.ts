import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatInboundNumber,
  hasPermission,
  filterInbound,
  calculateInboundStats,
  getUrgencyInfo,
  getStatusInfo,
} from './inboundLogic';
import { InboundTransaction } from '../types';

const now = new Date();
const currentYear = now.getFullYear();
const todayDateStr = `${currentYear}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
const historicalDateStr = `${currentYear - 1}-10-29`;

test('formatInboundNumber creates standard judicial sequence code', () => {
  assert.equal(formatInboundNumber(1), `و-${currentYear}-00001`);
  assert.equal(formatInboundNumber(142), `و-${currentYear}-00142`);
  assert.equal(formatInboundNumber(9876, 2027, 'ق'), 'ق-2027-09876');
});

test('hasPermission enforces role boundaries accurately', () => {
  // admin has full rights
  assert.equal(hasPermission('admin', 'canManageUsers'), true);
  assert.equal(hasPermission('admin', 'canManageSettings'), true);

  // attorney_general can directive & view reports, but cannot manage users or settings
  assert.equal(hasPermission('attorney_general', 'canAddDirective'), true);
  assert.equal(hasPermission('attorney_general', 'canViewConfidential'), true);
  assert.equal(hasPermission('attorney_general', 'canManageUsers'), false);
  assert.equal(hasPermission('attorney_general', 'canCreateInbound'), false);

  // clerk can create inbound, but cannot add judicial directives or view confidential
  assert.equal(hasPermission('clerk', 'canCreateInbound'), true);
  assert.equal(hasPermission('clerk', 'canAddDirective'), false);
  assert.equal(hasPermission('clerk', 'canManageUsers'), false);

  // dept_head can create and directive, but cannot manage system users
  assert.equal(hasPermission('dept_head', 'canCreateInbound'), true);
  assert.equal(hasPermission('dept_head', 'canAddDirective'), true);
  assert.equal(hasPermission('dept_head', 'canManageUsers'), false);
});

const sampleData: InboundTransaction[] = [
  {
    id: 't-1',
    inboundNumber: `و-${currentYear}-00101`,
    externalLetterNumber: `ق/9482/${currentYear}`,
    externalLetterDate: todayDateStr,
    inboundDate: todayDateStr,
    senderEntity: 'وزارة العدل',
    subject: 'طلب تزويد بملف التحقيق في القضية رقم 402',
    category: 'قضايا عامة',
    urgency: 'top_urgent',
    confidentiality: 'confidential',
    status: 'referred_to_ag',
    deliveryMethod: 'electronic_link',
    receivedBy: 'عبدالرحمن الشهري',
    receiverDept: 'إدارة الاتصالات الإدارية',
    attachmentsCount: 3,
    attachmentsList: [{ name: 'مذكرة_الإحالة.pdf', size: '2.4 MB', type: 'pdf' }],
    notes: 'معاملة هامة تتطلب عرضاً عاجلاً',
    timeline: [],
  },
  {
    id: 't-2',
    inboundNumber: `و-${currentYear}-00102`,
    externalLetterNumber: `د/1102/${currentYear}`,
    externalLetterDate: todayDateStr,
    inboundDate: todayDateStr,
    senderEntity: 'هيئة الرقابة ومكافحة الفساد',
    subject: 'إحالة نتائج تحريات قضائية سرية',
    category: 'أموال عامة',
    urgency: 'immediate',
    confidentiality: 'top_secret',
    status: 'under_review',
    deliveryMethod: 'official_courier',
    receivedBy: 'فهد المطيري',
    receiverDept: 'مكتب النائب العام',
    attachmentsCount: 5,
    attachmentsList: [{ name: 'محضر_التحريات.pdf', size: '6.1 MB', type: 'pdf' }],
    notes: 'تسليم يدوي بمظروف مختوم بالشمع الأحمر',
    timeline: [],
  },
  {
    id: 't-3',
    inboundNumber: `و-${currentYear - 1}-00095`,
    externalLetterNumber: `ش/55/${currentYear - 1}`,
    externalLetterDate: historicalDateStr,
    inboundDate: historicalDateStr,
    senderEntity: 'ديوان المظالم',
    subject: 'استفسار عن موعد نظر الطعن الإداري',
    category: 'استفسارات قضائية',
    urgency: 'routine',
    confidentiality: 'normal',
    status: 'dispatched',
    deliveryMethod: 'hand_delivery',
    receivedBy: 'سعد العتيبي',
    receiverDept: 'قلم الكتاب',
    attachmentsCount: 1,
    attachmentsList: [],
    notes: 'تم الرد والتأشير',
    timeline: [],
  },
];

test('filterInbound searches by subject, sender, and number', () => {
  // Search by text "مكافحة الفساد"
  const searchResult1 = filterInbound(sampleData, { search: 'مكافحة الفساد' });
  assert.equal(searchResult1.length, 1);
  assert.equal(searchResult1[0].id, 't-2');

  // Search by inbound number
  const searchResult2 = filterInbound(sampleData, { search: '00095' });
  assert.equal(searchResult2.length, 1);
  assert.equal(searchResult2[0].id, 't-3');

  // Filter by status
  const statusResult = filterInbound(sampleData, { status: 'referred_to_ag' });
  assert.equal(statusResult.length, 1);
  assert.equal(statusResult[0].id, 't-1');

  // Filter by urgency
  const urgentResult = filterInbound(sampleData, { urgency: 'routine' });
  assert.equal(urgentResult.length, 1);
  assert.equal(urgentResult[0].id, 't-3');
});

test('calculateInboundStats computes correct counts', () => {
  const stats = calculateInboundStats(sampleData);
  assert.equal(stats.total, 3);
  assert.equal(stats.todayCount, 2);
  assert.equal(stats.urgentCount, 2); // top_urgent + immediate
  assert.equal(stats.referredToAGCount, 1);
  assert.equal(stats.underReviewCount, 1);
  assert.equal(stats.dispatchedCount, 1);
  assert.equal(stats.confidentialCount, 1); // top_secret
});

test('badge helpers return correct labels', () => {
  assert.equal(getUrgencyInfo('routine').label, 'عادي');
  assert.equal(getUrgencyInfo('urgent').label, 'مهم');
  assert.equal(getUrgencyInfo('top_urgent').label, 'عاجل');
  assert.equal(getUrgencyInfo('immediate').label, 'عاجل (فوري)');
  assert.equal(getStatusInfo('referred_to_ag').label, 'بانتظار مراجعة النائب العام');
});
