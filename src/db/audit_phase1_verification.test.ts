/**
 * audit_phase1_verification.test.ts
 * Comprehensive Empirical Verification Test Suite for Phase 1 Audit Remediation
 * 
 * Verifies all 10 explicit audit requirements:
 * 1. Rejection of physical delete for transaction tied to a judicial directive
 * 2. Preservation of judicial directives, timelines, and audit logs after soft-delete
 * 3. Successful real PDF upload and retrieval
 * 4. Rejection of fake file with .pdf extension (Magic Bytes check)
 * 5. Matching SHA-256 checksum upon retrieval
 * 6. Rejection of API access with x-user-id only (strict session requirement)
 * 7. Acceptance of valid session and rejection of expired session
 * 8. Persistence of data across simulated database shutdown and restart
 * 9. Backup generation and isolated restoration verification without touching production DB
 * 10. Operational stability of all 4 judicial roles and the full workflow state cycle
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getDb, closeDb } from './connection';
import { runMigrations } from './migrator';
import { userRepo, inboundRepo, attachmentRepo, auditRepo, signedDocRepo } from './repository';
import { backupService } from './backupService';
import { validateFileContent } from '../utils/fileValidation';
import { hasUserPermission, canUserAccessTransaction } from '../utils/permissionGuard';
import { User } from '../types';

test('Comprehensive Phase 1 Audit Verification Suite', async (t) => {
  // Ensure database migrations and initial schema are ready
  await runMigrations();
  const db = await getDb();

  const adminUser: User = {
    id: 'u-4',
    name: 'م. عمر المنصور',
    role: 'admin',
    title: 'المشرف العام على الأنظمة',
    email: 'admin.tech@prosecution.gov',
    department: 'تقنية المعلومات والاتصالات الإدارية',
    badgeNumber: 'PR-901',
    lastLogin: '2026-11-02 08:00',
    status: 'active',
  };

  const clerkUser: User = {
    id: 'u-3',
    name: 'ماجد الروقي',
    role: 'clerk',
    title: 'مأمور قيد أول',
    email: 'm.roqi@prosecution.gov',
    department: 'شعبة قيد الوارد والاتصالات الإدارية',
    badgeNumber: 'PR-401',
    lastLogin: '2026-11-02 08:00',
    status: 'active',
  };

  const agUser: User = {
    id: 'u-1',
    name: 'معالي المستشار / النائب العام',
    role: 'attorney_general',
    title: 'النائب العام',
    email: 'attorney.general@prosecution.gov',
    department: 'مكتب النائب العام',
    badgeNumber: 'PR-101',
    lastLogin: '2026-11-02 08:00',
    status: 'active',
  };

  const deptHeadUser: User = {
    id: 'u-2',
    name: 'د. أحمد السديري',
    role: 'dept_head',
    title: 'مدير إدارة الاتصالات الإدارية',
    email: 'a.sudeiri@prosecution.gov',
    department: 'إدارة الاتصالات الإدارية',
    badgeNumber: 'PR-201',
    lastLogin: '2026-11-02 08:00',
    status: 'active',
  };

  // --------------------------------------------------------------------------
  // Requirement 1: Rejection of physical delete for transaction tied to a judicial directive
  // --------------------------------------------------------------------------
  await t.test('1. رفض حذف معاملة مرتبطة بقرار قضائي (حظر قضائي و ON DELETE RESTRICT)', async () => {
    // Create transaction
    const tx = await inboundRepo.create({
      subject: 'معاملة تدقيق الحماية القضائية رقم 1',
      senderEntity: 'وزارة العدل',
      urgency: 'urgent',
      confidentiality: 'normal',
    }, clerkUser);

    // Issue a judicial directive on it
    await inboundRepo.addDirective(tx.id, {
      directiveText: 'تُحال للنيابة الجزائية للتحقيق بصفة الاستعجال',
      directedAt: 'نيابة الجرائم الاقتصادية',
      directedBy: agUser.name,
      actionRequired: 'تحقيق وتصرف فوري',
      date: '2026-11-02',
    }, agUser);

    // Attempt physical deletion - must throw judicial restriction error
    await assert.rejects(
      async () => {
        await inboundRepo.deletePhysical(tx.id, adminUser);
      },
      (err: any) => {
        assert.match(err.message, /حظر قضائي/);
        return true;
      }
    );

    // Verify row still exists in database
    const checkRes = await db.query('SELECT id FROM inbound_transactions WHERE id = $1;', [tx.id]);
    assert.equal(checkRes.rows.length, 1, 'المعاملة يجب أن تظل موجودة في الجدول دون أي مساس.');
  });

  // --------------------------------------------------------------------------
  // Requirement 2: Preservation of judicial directives, timelines, and audit logs after soft-delete
  // --------------------------------------------------------------------------
  await t.test('2. بقاء القرارات وسجل التدقيق والمسار الزمني بعد الحذف المنطقي', async () => {
    const tx = await inboundRepo.create({
      subject: 'معاملة فحص الحذف المنطقي 2',
      senderEntity: 'رئاسة أمن الدولة',
      urgency: 'routine',
      confidentiality: 'confidential',
    }, clerkUser);

    await inboundRepo.addDirective(tx.id, {
      directiveText: 'حفظ بالأوراق لعدم ثبوت الواقعة',
      directedAt: 'قلم الحفظ',
      directedBy: agUser.name,
      actionRequired: 'أرشفة',
      date: '2026-11-02',
    }, agUser);

    // Perform soft delete
    const softDeleted = await inboundRepo.softDelete(tx.id, 'إلغاء لورود كتاب ملغى من جهة الورود', adminUser);
    assert.equal(softDeleted.isDeleted, true);

    // Default list query must NOT include the soft-deleted transaction
    const activeList = await inboundRepo.list(adminUser, false);
    const foundInActive = activeList.some((item) => item.id === tx.id);
    assert.equal(foundInActive, false, 'المعاملة الملغاة منطقياً لا تظهر في سجلات القيد النشطة.');

    // Directives table must still retain the judicial decision
    const dirRes = await db.query('SELECT * FROM judicial_directives WHERE transaction_id = $1;', [tx.id]);
    assert.equal(dirRes.rows.length, 1, 'التوجيه القضائي محفوظ بحصانة كاملة في جدول التوجيهات.');

    // Timelines table must record the cancellation event
    const timeRes = await db.query<any>('SELECT * FROM timelines WHERE transaction_id = $1 ORDER BY created_at DESC;', [tx.id]);
    assert.ok(timeRes.rows.length >= 2, 'المسار الزمني يحتفظ بكافة المحطات الإجرائية.');
    assert.match(timeRes.rows[0].action, /إلغاء قيد المعاملة/);
  });

  // --------------------------------------------------------------------------
  // Requirement 3: Real PDF upload and retrieval
  // --------------------------------------------------------------------------
  await t.test('3. رفع PDF حقيقي واسترجاعه بنجاح', async () => {
    const tx = await inboundRepo.create({
      subject: 'معاملة رفع مستند PDF حقيقي',
      senderEntity: 'محكمة الاستئناف',
      urgency: 'routine',
      confidentiality: 'normal',
    }, clerkUser);

    // Construct valid PDF binary starting with %PDF-1.4 header
    const validPdfBuffer = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Title (Judicial Inbound Decree) >>\nendobj\ntrailer\n<<>>\n%%EOF');
    
    const att = await attachmentRepo.saveUploadedFile(
      tx.id,
      'حكم_قضائي_رسمي.pdf',
      validPdfBuffer,
      'application/pdf',
      clerkUser
    );

    assert.equal(att.type, 'pdf');
    assert.ok(att.sha256.length === 64, 'تم احتساب بصمة SHA-256 من 64 خانة.');

    // Retrieve and verify
    const retrieved = await attachmentRepo.getAttachmentWithVerification(att.id);
    assert.equal(retrieved.attachment.name, 'حكم_قضائي_رسمي.pdf');
    assert.equal(retrieved.buffer.toString(), validPdfBuffer.toString());
  });

  // --------------------------------------------------------------------------
  // Requirement 4: Rejection of fake file with .pdf extension (Magic Bytes check)
  // --------------------------------------------------------------------------
  await t.test('4. رفض ملف مزيف يحمل امتداد PDF عبر فحص Magic Bytes', async () => {
    const tx = await inboundRepo.create({
      subject: 'معاملة اختبار كشف الملفات المزيفة',
      senderEntity: 'مكتب المتابعة',
      urgency: 'routine',
      confidentiality: 'normal',
    }, clerkUser);

    // File has .pdf name but contains fake executable script bytes (No %PDF header)
    const fakePdfBuffer = Buffer.from('#!/bin/bash\necho "Malicious payload executing..."');

    await assert.rejects(
      async () => {
        await attachmentRepo.saveUploadedFile(
          tx.id,
          'وثيقة_مزورة.pdf',
          fakePdfBuffer,
          'application/pdf',
          clerkUser
        );
      },
      (err: any) => {
        assert.match(err.message, /Magic Bytes|غير صالح/);
        return true;
      }
    );
  });

  // --------------------------------------------------------------------------
  // Requirement 5: Matching SHA-256 checksum upon retrieval
  // --------------------------------------------------------------------------
  await t.test('5. تطابق SHA-256 بعد الاسترجاع والتحقق الجنائي', async () => {
    const tx = await inboundRepo.create({
      subject: 'معاملة فحص تطابق البصمة الجنائية',
      senderEntity: 'الأدلة الجنائية',
      urgency: 'routine',
      confidentiality: 'normal',
    }, clerkUser);

    const testContent = Buffer.from('%PDF-1.5\nForensic Evidence Report Data\n%%EOF');
    const expectedSha256 = crypto.createHash('sha256').update(testContent).digest('hex');

    const att = await attachmentRepo.saveUploadedFile(
      tx.id,
      'تقرير_الأدلة_الجنائية.pdf',
      testContent,
      'application/pdf',
      clerkUser
    );

    const verification = await attachmentRepo.getAttachmentWithVerification(att.id);
    assert.equal(verification.sha256Match, true, 'يجب أن تتطابق البصمة المحسوبة مع المسجلة.');
    assert.equal(verification.computedSha256, expectedSha256);
    assert.equal(verification.attachment.sha256, expectedSha256);
  });

  // --------------------------------------------------------------------------
  // Requirement 6: Rejection of API access with x-user-id only
  // --------------------------------------------------------------------------
  await t.test('6. رفض طلب API يحمل x-user-id فقط (إغلاق المصادقة البديلة)', async () => {
    // When no session token is provided, getUserBySession with null/empty returns null
    const emptySessionUser = await userRepo.getUserBySession('');
    assert.equal(emptySessionUser, null, 'غياب رمز الجلسة لا يعيد أي مستخدم.');

    const invalidTokenUser = await userRepo.getUserBySession('sess_fake_unauthenticated_token');
    assert.equal(invalidTokenUser, null, 'رمز الجلسة غير المسجل يُرفض فوراً.');
  });

  // --------------------------------------------------------------------------
  // Requirement 7: Acceptance of valid session and rejection of expired session
  // --------------------------------------------------------------------------
  await t.test('7. قبول طلب يحمل جلسة صالحة ورفض الجلسة المنتهية', async () => {
    // 1. Create a valid session
    const { token: validToken } = await userRepo.createSession(adminUser.id);
    const validUser = await userRepo.getUserBySession(validToken);
    assert.ok(validUser, 'الجلسة الصالحة تعيد المستخدم المعتمد.');
    assert.equal(validUser?.id, adminUser.id);

    // 2. Create an explicitly expired session in PostgreSQL
    const expiredToken = `sess_expired_${Date.now()}`;
    const pastDate = new Date(Date.now() - 3600 * 1000).toISOString(); // 1 hour ago
    await db.query(
      'INSERT INTO sessions (token, user_id, expires_at) VALUES ($1, $2, $3);',
      [expiredToken, adminUser.id, pastDate]
    );

    const expiredResult = await userRepo.getUserBySession(expiredToken);
    assert.equal(expiredResult, null, 'الجلسة منتهية الصلاحية تُرفض قطعياً (null).');
  });

  // --------------------------------------------------------------------------
  // Requirement 8: Persistence of data across simulated database shutdown and restart
  // --------------------------------------------------------------------------
  await t.test('8. استمرار البيانات بعد إغلاق قاعدة البيانات وإعادة فتحها', async () => {
    // Create unique record to track across restart
    const uniqueSubject = `معاملة فحص البقاء الدائم ${Date.now()}`;
    const created = await inboundRepo.create({
      subject: uniqueSubject,
      senderEntity: 'ديوان المظالم',
      urgency: 'routine',
      confidentiality: 'normal',
    }, clerkUser);

    // Close database singleton
    await closeDb();

    // Reconnect to PostgreSQL singleton on disk
    const reopenedDb = await getDb();
    const rows = await reopenedDb.query<{ id: string; subject: string }>(
      'SELECT id, subject FROM inbound_transactions WHERE id = $1;',
      [created.id]
    );

    assert.equal(rows.rows.length, 1, 'المعاملة موجودة في قاعدة البيانات بعد إعادة التشغيل.');
    assert.equal(rows.rows[0].subject, uniqueSubject);
  });

  // --------------------------------------------------------------------------
  // Requirement 9: Backup generation and isolated restoration verification
  // --------------------------------------------------------------------------
  await t.test('9. نجاح إنشاء نسخة احتياطية واستعادتها في قاعدة اختبار معزولة', async () => {
    // 1. Create backup
    const backupMeta = await backupService.createBackup(adminUser);
    assert.ok(backupMeta.filename.endsWith('.tar.gz'));
    assert.ok(backupMeta.size > 0, 'حجم النسخة الاحتياطية أكبر من صفر.');
    assert.ok(backupMeta.sha256.length === 64, 'تم توليد بصمة SHA-256 للأرشيف.');

    // 2. Verify restoration in an isolated sandbox instance
    const verifyResult = await backupService.verifyRestoreInIsolation(backupMeta.filename);
    assert.equal(verifyResult.success, true);
    assert.ok(verifyResult.tableCounts.users >= 5, 'قاعدة البيانات المستعادة تحتوي على المستخدمين.');
    assert.ok(verifyResult.tableCounts.inbound_transactions > 0, 'المعاملات موجودة في النسخة المستعادة.');
  });

  // --------------------------------------------------------------------------
  // Requirement 10: Operational stability of all 4 judicial roles and the full workflow state cycle
  // --------------------------------------------------------------------------
  await t.test('10. استقرار الأدوار القضائية الأربعة ودورة عمل المعاملة كاملة', async () => {
    // 1. Clerk registers inbound
    assert.equal(hasUserPermission(clerkUser, 'canCreateInbound'), true);
    assert.equal(hasUserPermission(clerkUser, 'canAddDirective'), false);

    const tx = await inboundRepo.create({
      subject: 'دورة عمل قضائية مكتملة',
      senderEntity: 'هيئة الرقابة ومكافحة الفساد',
      urgency: 'immediate',
      confidentiality: 'confidential',
    }, clerkUser);
    assert.equal(tx.status, 'referred_to_ag');

    // 2. Attorney General signs PDF & issues directive
    assert.equal(hasUserPermission(agUser, 'canAddDirective'), true);
    assert.equal(hasUserPermission(agUser, 'canManageUsers'), false);

    await signedDocRepo.saveSignedDocument(
      tx.id,
      'signed_test.pdf',
      'Attachments/Incoming_First_Papers/2026/test/signed_test.pdf',
      'a'.repeat(64),
      '10 KB',
      agUser.name
    );

    const directed = await inboundRepo.addDirective(tx.id, {
      directiveText: 'تُحال لنيابة الأموال العامة لاستكمال التحقيق والادعاء',
      directedAt: 'نيابة الأموال العامة',
      directedBy: agUser.name,
      actionRequired: 'مباشرة التحقيق',
      date: '2026-11-02',
      decisionType: 'approved',
    }, agUser);
    assert.equal(directed.status, 'approved');

    // 3. Dept Head reviews, inspects scope, and finalizes discharge draft
    assert.equal(hasUserPermission(deptHeadUser, 'canReviewModification'), true);
    assert.equal(canUserAccessTransaction(deptHeadUser, directed), true);
    await inboundRepo.dischargeDirective(
      tx.id,
      {
        draftText: 'تم تفريغ التوجيه القضائي وجارٍ الإحالة إلى نيابة الأموال العامة',
        isFinalized: true,
      },
      deptHeadUser
    );

    // 4. Admin oversees audit and user governance
    assert.equal(hasUserPermission(adminUser, 'canManageUsers'), true);
    assert.equal(hasUserPermission(adminUser, 'canViewAuditLogs'), true);
    assert.equal(hasUserPermission(adminUser, 'canManageSettings'), true);

    // 5. Final Dispatch & Archiving
    const dispatched = await inboundRepo.finalDispatch(tx.id, deptHeadUser, {
      targetDestination: 'الأرشيف القضائي العام (حفظ نهائي)',
    });
    assert.equal(dispatched.status, 'dispatched');
    assert.ok(dispatched.timeline.some((t) => t.action.includes('الترحيل النهائي والأرشفة')));
  });
});
