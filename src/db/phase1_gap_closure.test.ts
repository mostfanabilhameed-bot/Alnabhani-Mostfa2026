/**
 * phase1_gap_closure.test.ts
 * Rigorous test suite validating all 3 closed gaps for Phase 1:
 * 1. CSRF Protection (rejection of missing/invalid tokens, origin mismatch, sec-fetch-site cross-site, acceptance of valid requests)
 * 2. Single Attachment Atomic Database Guarantee (concurrency race test: exactly 1 file saved, 2nd rejected with 409 and denied audit)
 * 3. Backup Download via HTTP GET (admin authorization, non-admin 403 rejection, SHA-256 integrity verification, path traversal defense)
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const BASE_URL = 'http://127.0.0.1:3000';

test('المجموعة الشاملة لإغلاق الفجوات الأمنية والتشغيلية — المرحلة الأولى', async (t) => {
  // Helper to login and establish authenticated session
  async function loginAs(username: string, password: string) {
    const res = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    assert.equal(res.status, 200, `تسجيل الدخول باسم المستخدم [${username}] يجب أن ينجح.`);
    const data = await res.json();
    return {
      user: data.user,
      token: data.token,
      csrfToken: data.csrfToken,
      cookie: `session_token=${data.token}`,
    };
  }

  const adminSession = await loginAs('admin123', 'admin123');
  const clerkSession = await loginAs('m.roqi', 'mostfa2020');

  // ==========================================================================
  // الاختبار 1: رفض الطلبات الحساسة غير المحمية بـ CSRF
  // ==========================================================================
  await t.test('1.1. رفض طلب حساس دون رمز CSRF (Missing x-csrf-token -> 403)', async () => {
    const res = await fetch(`${BASE_URL}/api/inbound`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminSession.token}`,
        Cookie: adminSession.cookie,
        // x-csrf-token deliberately omitted!
      },
      body: JSON.stringify({
        subject: 'معاملة هجومية بدون رمز CSRF',
        senderEntity: 'جهة وهمية',
        externalLetterNumber: 'ع/100',
        externalLetterDate: '2026-11-03',
        category: 'قضايا جزائية',
      }),
    });

    assert.equal(res.status, 403, 'يجب رفض الطلب الحساس عند غياب رمز CSRF بكود 403');
    const data = await res.json();
    assert.match(data.error, /CSRF/, 'رسالة الخطأ يجب أن توضح رفض CSRF');
  });

  await t.test('1.2. رفض طلب حساس برمز CSRF غير متطابق أو مزيف (Mismatched CSRF -> 403)', async () => {
    const res = await fetch(`${BASE_URL}/api/inbound`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminSession.token}`,
        Cookie: adminSession.cookie,
        'x-csrf-token': 'csrf_fake_attacker_forged_token_12345',
      },
      body: JSON.stringify({
        subject: 'معاملة هجومية برمز مزيف',
        senderEntity: 'جهة وهمية',
        externalLetterNumber: 'ع/101',
        externalLetterDate: '2026-11-03',
        category: 'قضايا جزائية',
      }),
    });

    assert.equal(res.status, 403, 'يجب رفض الطلب عند عدم تطابق رمز CSRF بكود 403');
  });

  await t.test('1.3. رفض طلب بمصدر خارجي غير متطابق (Origin mismatch -> 403)', async () => {
    const res = await fetch(`${BASE_URL}/api/inbound`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminSession.token}`,
        Cookie: adminSession.cookie,
        'x-csrf-token': adminSession.csrfToken,
        Origin: 'https://malicious-prosecution-phishing.org',
      },
      body: JSON.stringify({
        subject: 'معاملة هجومية بمصدر خارجي',
        senderEntity: 'جهة وهمية',
        externalLetterNumber: 'ع/102',
        externalLetterDate: '2026-11-03',
        category: 'قضايا جزائية',
      }),
    });

    assert.equal(res.status, 403, 'يجب رفض الطلب القادم من Origin غير معتمد بكود 403');
  });

  await t.test('1.4. رفض طلب يحمل ترويسة عابرة للمواقع (Sec-Fetch-Site: cross-site -> 403)', async () => {
    const res = await fetch(`${BASE_URL}/api/inbound`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminSession.token}`,
        Cookie: adminSession.cookie,
        'x-csrf-token': adminSession.csrfToken,
        'Sec-Fetch-Site': 'cross-site',
      },
      body: JSON.stringify({
        subject: 'معاملة هجومية عبر موقع وسيط',
        senderEntity: 'جهة وهمية',
        externalLetterNumber: 'ع/103',
        externalLetterDate: '2026-11-03',
        category: 'قضايا جزائية',
      }),
    });

    assert.equal(res.status, 403, 'يجب رفض طلب cross-site بكود 403');
  });

  // ==========================================================================
  // الاختبار 2: نجاح الطلب الموثق بجلسة ورمز CSRF صالح
  // ==========================================================================
  let createdTxId = '';
  await t.test('2. قبول الطلب الموثق بجلسة صالحة ورمز CSRF مطابق (Valid Request -> 201)', async () => {
    const res = await fetch(`${BASE_URL}/api/inbound`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminSession.token}`,
        Cookie: adminSession.cookie,
        'x-csrf-token': adminSession.csrfToken,
      },
      body: JSON.stringify({
        subject: 'معاملة اختبارية معتمدة برمز CSRF سليم',
        senderEntity: 'وزارة الداخلية',
        externalLetterNumber: 'د/2026/اختبار',
        externalLetterDate: '2026-11-03',
        category: 'قضايا جزائية',
        urgency: 'routine',
        confidentiality: 'normal',
      }),
    });

    assert.equal(res.status, 201, 'الطلب الموثق برمز CSRF مطابق يجب أن يُقبل بنجاح (201 Created)');
    const body = await res.json();
    assert.ok(body.transaction?.id, 'يجب إرجاع المعاملة المنشأة');
    createdTxId = body.transaction.id;
  });

  // ==========================================================================
  // الاختبار 3: انتهاء الجلسة ورفض الطلب
  // ==========================================================================
  await t.test('3. انتهاء صلاحية الجلسة ورفض الطلب (Expired/Invalid Session -> 401)', async () => {
    const expiredFakeToken = `sess_expired_invalid_${Date.now()}`;

    const res = await fetch(`${BASE_URL}/api/inbound`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${expiredFakeToken}`,
        'x-csrf-token': 'csrf_any_token',
      },
      body: JSON.stringify({
        subject: 'طلب بجلسة منتهية الصلاحية',
        senderEntity: 'وزارة العدل',
        externalLetterNumber: 'ع/منتهي',
        externalLetterDate: '2026-11-03',
        category: 'قضايا جزائية',
      }),
    });

    assert.equal(res.status, 401, 'الجلسة منتهية الصلاحية أو غير الصالحة يجب أن تُرفض بكود 401');
  });

  // ==========================================================================
  // الاختبار 4: إضافة مرفقين بالتزامن للمعاملة نفسها (Race condition test)
  // ==========================================================================
  await t.test('4. ضمان ملف واحد لكل معاملة: طلبان متزامنان لرفع مرفقين للمعاملة نفسها', async () => {
    // Ensure we have a fresh target transaction for concurrency test
    const txRes = await fetch(`${BASE_URL}/api/inbound`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminSession.token}`,
        'x-csrf-token': adminSession.csrfToken,
      },
      body: JSON.stringify({
        subject: 'معاملة اختبار التزامن للمرفقات الأحادية',
        senderEntity: 'هيئة التحقيق والادعاء',
        externalLetterNumber: 'تزامن/2026/01',
        externalLetterDate: '2026-11-03',
        category: 'تحقيق قضائي',
        urgency: 'routine',
        confidentiality: 'normal',
      }),
    });
    const txData = await txRes.json();
    const targetTxId = txData.transaction.id;

    // Prepare two distinct valid PDF payloads
    const pdfHeader = '%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n';
    const file1Buffer = Buffer.from(`${pdfHeader}Content of Concurrent File 1 - ${Date.now()}`);
    const file2Buffer = Buffer.from(`${pdfHeader}Content of Concurrent File 2 - ${Date.now()}`);

    // Create native FormData with Blob for multipart uploads
    const form1 = new FormData();
    form1.append('file', new Blob([file1Buffer], { type: 'application/pdf' }), 'ملف_تزامني_1.pdf');

    const form2 = new FormData();
    form2.append('file', new Blob([file2Buffer], { type: 'application/pdf' }), 'ملف_تزامني_2.pdf');

    // Launch BOTH uploads simultaneously in parallel
    const [res1, res2] = await Promise.all([
      fetch(`${BASE_URL}/api/inbound/${targetTxId}/attachments`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminSession.token}`,
          Cookie: adminSession.cookie,
          'x-csrf-token': adminSession.csrfToken,
        },
        body: form1,
      }),
      fetch(`${BASE_URL}/api/inbound/${targetTxId}/attachments`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminSession.token}`,
          Cookie: adminSession.cookie,
          'x-csrf-token': adminSession.csrfToken,
        },
        body: form2,
      }),
    ]);

    const statuses = [res1.status, res2.status].sort();
    
    // Exactly ONE must succeed (201) and exactly ONE must be rejected (409)
    assert.deepEqual(
      statuses,
      [201, 409],
      'يجب أن ينجح طلب واحد فقط (201) ويُرفض الطلب المتزامن الآخر بـ 409 Conflict'
    );

    // Verify in PostgreSQL database via API that exactly 1 attachment is saved for this transaction
    const inbCheckRes = await fetch(`${BASE_URL}/api/inbound`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${adminSession.token}`,
        Cookie: adminSession.cookie,
      },
    });
    const inbCheckData = await inbCheckRes.json();
    const verifiedTx = inbCheckData.transactions.find((t: any) => t.id === targetTxId);
    assert.equal(
      verifiedTx?.attachmentsCount,
      1,
      'العدد النهائي للمرفقات في قاعدة البيانات يجب أن يكون 1 تماماً دون أي ازدواجية'
    );
    assert.equal(
      verifiedTx?.attachmentsList?.length,
      1,
      'قائمة المرفقات تحوي ملفاً واحداً فقط'
    );

    // Verify audit logs recorded the rejected attempt with status 'denied'
    const auditRes = await fetch(`${BASE_URL}/api/audit-logs`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${adminSession.token}`,
        Cookie: adminSession.cookie,
      },
    });
    const auditData = await auditRes.json();
    const deniedEntry = auditData.logs.find(
      (l: any) => l.target === targetTxId && l.action === 'محاولة رفع مرفق إضافي مرفوضة' && l.status === 'denied'
    );
    assert.ok(
      deniedEntry,
      'يجب تسجيل محاولة الرفع المتزامنة المرفوضة في سجل التدقيق كعملية مرفوضة (denied)'
    );
  });

  // ==========================================================================
  // الاختبار 5: تنزيل نسخة احتياطية من حساب مشرف
  // ==========================================================================
  let backupFilename = '';
  let expectedSha256 = '';

  await t.test('5. تنزيل نسخة احتياطية من حساب مشرف (Admin Backup Download -> 200)', async () => {
    // 1. Create a fresh verified backup via API
    const bkpRes = await fetch(`${BASE_URL}/api/admin/backups`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminSession.token}`,
        Cookie: adminSession.cookie,
        'x-csrf-token': adminSession.csrfToken,
      },
    });
    assert.equal(bkpRes.status, 201, 'إنشاء النسخة الاحتياطية للمشرف يجب أن يعيد 201');
    const bkpData = await bkpRes.json();
    backupFilename = bkpData.backup.filename;
    expectedSha256 = bkpData.backup.sha256;

    // 2. Download via HTTP GET endpoint
    const res = await fetch(`${BASE_URL}/api/admin/backups/download/${backupFilename}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${adminSession.token}`,
        Cookie: adminSession.cookie,
      },
    });

    assert.equal(res.status, 200, 'المشرف يجب أن يتمكن من تنزيل النسخة الاحتياطية بنجاح (200 OK)');
    assert.equal(res.headers.get('content-type'), 'application/gzip', 'نوع المحتوى يجب أن يكون application/gzip');
    assert.match(
      res.headers.get('content-disposition') || '',
      new RegExp(`attachment; filename="${backupFilename}"`),
      'ترويسة التنزيل يجب أن تحدد اسم الملف كملف مرفق'
    );
    assert.equal(
      res.headers.get('x-sha256-checksum'),
      expectedSha256,
      'ترويسة X-SHA256-Checksum يجب أن تطابق بصمة النسخة الاحتياطية'
    );
  });

  // ==========================================================================
  // الاختبار 6: رفض تنزيل النسخة من حساب لا يملك الصلاحية (Clerk -> 403)
  // ==========================================================================
  await t.test('6. رفض تنزيل النسخة الاحتياطية من حساب غير مصرح (Clerk -> 403 Forbidden)', async () => {
    assert.ok(backupFilename, 'يجب وجود ملف نسخة احتياطية للاختبار');

    const res = await fetch(`${BASE_URL}/api/admin/backups/download/${backupFilename}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${clerkSession.token}`,
        Cookie: clerkSession.cookie,
      },
    });

    assert.equal(res.status, 403, 'يجب حظر مأمور القيد (clerk) من تنزيل النسخة الاحتياطية بكود 403');
    const body = await res.json();
    assert.match(body.error, /ليس لديك صلاحية/, 'الرسالة يجب أن توضح غياب الصلاحية الإدارية');

    // Verify audit log recorded denied unauthorized backup download attempt
    const auditRes = await fetch(`${BASE_URL}/api/audit-logs`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${adminSession.token}`,
        Cookie: adminSession.cookie,
      },
    });
    const auditData = await auditRes.json();
    const foundLog = auditData.logs.find(
      (l: any) => l.userId === clerkSession.user.id && l.status === 'denied' && (l.action.includes('canManageSettings') || l.details.includes('canManageSettings'))
    );
    assert.ok(foundLog, 'محاولة التنزيل غير المصرح بها يجب أن تُسجل كعملية denied في التدقيق');
  });

  // ==========================================================================
  // الاختبار 7: التحقق من بصمة SHA-256 للملف الذي تم تنزيله
  // ==========================================================================
  await t.test('7. التحقق التام من بصمة SHA-256 للملف المنزّل فعلياً', async () => {
    assert.ok(backupFilename, 'يجب وجود ملف للاختبار');

    const res = await fetch(`${BASE_URL}/api/admin/backups/download/${backupFilename}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${adminSession.token}`,
      },
    });

    const arrayBuf = await res.arrayBuffer();
    const downloadedBuffer = Buffer.from(arrayBuf);

    // Compute cryptographic SHA-256 on downloaded bytes
    const computedHash = crypto.createHash('sha256').update(downloadedBuffer).digest('hex');

    assert.equal(
      computedHash,
      expectedSha256,
      'البصمة المحسوبة للبيانات المنزلة عبر HTTP تطابق 100% بصمة النسخة الاحتياطية'
    );
    assert.equal(
      computedHash,
      res.headers.get('x-sha256-checksum'),
      'البصمة المحسوبة تطابق قيمة ترويسة X-SHA256-Checksum'
    );
  });

  // ==========================================================================
  // الاختبار الإضافي: حماية مسار التنزيل من هجمات Path Traversal
  // ==========================================================================
  await t.test('8. رفض محاولات اجتياز المسارات (Path Traversal Attack -> 400/404)', async () => {
    const maliciousPaths = [
      '..%2F..%2Fserver.ts',
      'pg_backup_test_malicious.sh',
      'pg_backup_invalid..tar.gz',
      'non_existent_file.tar.gz',
    ];

    for (const p of maliciousPaths) {
      const res = await fetch(`${BASE_URL}/api/admin/backups/download/${p}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${adminSession.token}`,
        },
      });

      assert.ok(
        res.status === 400 || res.status === 404,
        `محاولة اجتياز المسار (${p}) يجب أن تُرفض بـ 400 أو 404. تم استلام: ${res.status}`
      );
    }
  });
});
