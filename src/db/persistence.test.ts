import test from 'node:test';
import assert from 'node:assert/strict';
import { runMigrations } from './migrator';
import { userRepo, inboundRepo, attachmentRepo, auditRepo } from './repository';
import { closeDb, getDb } from './connection';
import { User, InboundTransaction } from '../types';

test('1. Database Initialization & Migrations Execution', async () => {
  await runMigrations();
  const db = await getDb();
  const res = await db.query<{ count: string }>('SELECT COUNT(*) as count FROM users;');
  assert.ok(parseInt(res.rows[0].count, 10) >= 4, 'Users table should contain seeded judicial users');
});

test('2. Atomic Sequence Generation: Prevents duplicate inbound numbers under concurrent calls', async () => {
  // Simulate 10 concurrent requests to generate sequence
  const promises = Array.from({ length: 10 }, () =>
    inboundRepo.generateNextInboundNumber(2026, 'و')
  );
  const results = await Promise.all(promises);
  const numbers = results.map((r) => r.fullNumber);
  const uniqueNumbers = new Set(numbers);

  assert.equal(
    numbers.length,
    uniqueNumbers.size,
    'All concurrent sequence numbers must be strictly unique'
  );
});

test('3. Transaction Creation and Persistence', async () => {
  const admin = (await userRepo.findById('u-3'))!;
  assert.ok(admin, 'Admin user u-3 must exist');

  const created = await inboundRepo.create(
    {
      subject: 'معاملة اختبارية للتأكد من التخزين الدائم في PostgreSQL',
      senderEntity: 'وزارة العدل',
      externalLetterNumber: 'ق/تست/999',
      externalLetterDate: '2026-11-02',
      category: 'قضايا جزائية',
      urgency: 'routine',
      confidentiality: 'normal',
    },
    admin
  );

  assert.ok(created.id, 'Transaction must have generated ID');
  assert.ok(created.inboundNumber.startsWith('و-2026-'), 'Inbound number must match format');

  // Verify direct DB persistence
  const fetched = await inboundRepo.findById(created.id, admin);
  assert.ok(fetched, 'Transaction must be fetchable');
  assert.equal(fetched.subject, 'معاملة اختبارية للتأكد من التخزين الدائم في PostgreSQL');
});

test('4. Connection Restart Persistence: Data remains intact after DB disconnect and reconnect', async () => {
  // First insert a test marker transaction
  const admin = (await userRepo.findById('u-3'))!;
  const testMarkerSubject = `علامة_استمرارية_${Date.now()}`;
  const created = await inboundRepo.create(
    {
      subject: testMarkerSubject,
      senderEntity: 'هيئة الرقابة',
      externalLetterNumber: 'ر/111',
      category: 'تحقيق قضائي',
    },
    admin
  );

  // Close the database connection to simulate complete server shutdown
  await closeDb();

  // Re-open fresh database connection
  const reopenedAdmin = (await userRepo.findById('u-3'))!;
  assert.ok(reopenedAdmin, 'Admin user must persist after restart');

  const reloaded = await inboundRepo.findById(created.id, reopenedAdmin);
  assert.ok(reloaded, 'Transaction must persist on disk across database restart');
  assert.equal(reloaded.subject, testMarkerSubject);
});

test('5. User Creation & Individual Custom Permission Persistence', async () => {
  const newUserId = `u-test-${Date.now()}`;
  const createdUser = await userRepo.createUser({
    id: newUserId,
    username: `sultan_${Date.now()}`,
    name: 'المحقق / سلطان بن تركي العتيبي',
    role: 'clerk',
    title: 'مساعد تحقيق وقيد',
    email: `sultan.${Date.now()}@prosecution.gov`,
    department: 'شعبة التحقيقات',
    badgeNumber: `CLK-TST-${Date.now() % 10000}`,
    status: 'active',
    lastLogin: '2026-11-02 10:00',
    customPermissions: {},
  }, 'Test-User-Password-2026!');

  assert.ok(createdUser, 'User created');
  assert.equal(createdUser.customPermissions?.canViewConfidential, undefined);

  // Update individual custom permission: grant canViewConfidential exclusively to this user
  const updated = await userRepo.updateCustomPermissions(newUserId, {
    canViewConfidential: true,
  });

  assert.equal(updated.customPermissions?.canViewConfidential, true);

  // Reload directly from DB
  const reloadedUser = await userRepo.findById(newUserId);
  assert.equal(
    reloadedUser?.customPermissions?.canViewConfidential,
    true,
    'Custom permission override must be saved to PostgreSQL'
  );
});

test('6. Real Attachment Storage, SHA-256 Checksum, and Verification', async () => {
  const admin = (await userRepo.findById('u-3'))!;
  const samplePdfContent = Buffer.from('%PDF-1.4 Official Judicial Inbound Document Signature 2026');
  
  // Create transaction to attach to
  const tx = await inboundRepo.create(
    {
      subject: 'معاملة لاختبار المرفقات والهاش الرقمي',
      senderEntity: 'النيابة العامة',
    },
    admin
  );

  const attachment = await attachmentRepo.saveUploadedFile(
    tx.id,
    'قرار_قضائي_رسمي.pdf',
    samplePdfContent,
    'application/pdf',
    admin
  );

  assert.ok(attachment.id, 'Attachment must have an ID');
  assert.equal(attachment.name, 'قرار_قضائي_رسمي.pdf');
  assert.ok(attachment.sha256, 'SHA-256 checksum must be computed');
  assert.equal(attachment.sha256.length, 64, 'SHA-256 string length must be 64 characters');

  // Verify attachment stored in PostgreSQL and accessible
  const dbRecord = await attachmentRepo.getAttachmentById(attachment.id);
  assert.ok(dbRecord, 'Attachment record exists in PostgreSQL');
  assert.equal(dbRecord.sha256, attachment.sha256);
});

test('7. Security Access Isolation: Default-Deny blocks unauthorized clerk from confidential records', async () => {
  const admin = (await userRepo.findById('u-3'))!;
  const regularClerk = (await userRepo.findById('u-5'))!; // نورة التميمي (clerk without confidential permission)
  assert.ok(regularClerk, 'Clerk u-5 exists');

  // Create top secret confidential transaction
  const secretTx = await inboundRepo.create(
    {
      subject: 'ملف سري للغاية يتعلق بقضية أمن دولة',
      confidentiality: 'top_secret',
      urgency: 'routine',
      status: 'under_review',
    },
    admin
  );

  // Admin can access
  const adminView = await inboundRepo.findById(secretTx.id, admin);
  assert.ok(adminView, 'Admin can view top_secret item');

  // Regular Clerk CANNOT access
  const clerkView = await inboundRepo.findById(secretTx.id, regularClerk);
  assert.equal(clerkView, null, 'Regular clerk must be blocked from top_secret transaction');
});

test('8. Directive Immutability: Locked judicial decision rejects unauthorized modification', async () => {
  const ag = (await userRepo.findById('u-1'))!;
  const clerk = (await userRepo.findById('u-4'))!;

  // Create transaction
  const tx = await inboundRepo.create(
    {
      subject: 'طلب اعتماد قرار اتهام وإحالة للمحكمة',
      senderEntity: 'دائرة التحقيق',
    },
    ag
  );

  // AG approves and locks directive
  await inboundRepo.addDirective(
    tx.id,
    {
      directiveText: 'يُعتمد قرار الاتهام وتُحال الدعوى للمحكمة الجزائية بصفة عاجلة.',
      directedAt: '2026-11-02',
      date: '2026-11-02',
      directedBy: ag.name,
      actionRequired: 'إحالة فورية للمحكمة',
      decisionType: 'approved',
    },
    ag
  );

  // Clerk attempts to mutate the approved directive -> must throw error
  await assert.rejects(
    async () => {
      await inboundRepo.addDirective(
        tx.id,
        {
          directiveText: 'محاولة تعديل غير مصرح بها من قبل مأمور القيد',
          directedAt: '2026-11-02',
          date: '2026-11-02',
          directedBy: clerk.name,
          actionRequired: 'تغيير المسار',
          decisionType: 'approved',
        },
        clerk
      );
    },
    {
      message: /المستخدم لا يمتلك صلاحية|حظر أمني|لا يجوز تعديله/,
    },
    'Locked directive must reject unauthorized modification'
  );
});

test('9. Audit Log Persistence in PostgreSQL', async () => {
  const log = await auditRepo.log({
    timestamp: '2026-11-02 11:30',
    userId: 'u-1',
    userName: 'معالي المستشار / النائب العام',
    userRole: 'attorney_general',
    action: 'تأشير قضائي معتمد',
    target: 'و-2026-00142',
    status: 'allowed',
    details: 'تم الاعتماد والتوجيه القضائي وحفظ السجل التراكمي في PostgreSQL',
    ipAddress: '10.0.1.15',
  });

  assert.ok(log.id, 'Log must have generated ID');

  const allLogs = await auditRepo.list(10);
  const found = allLogs.find((l) => l.id === log.id);
  assert.ok(found, 'Log entry must be stored and retrieved from PostgreSQL');
  assert.equal(found.target, 'و-2026-00142');

  await closeDb();
});
