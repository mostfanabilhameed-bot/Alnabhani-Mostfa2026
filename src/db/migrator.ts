import { getDb, getDatabaseKind } from './connection';
import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import { INITIAL_USERS, INITIAL_INBOUND, SENDING_ENTITIES, JUDICIAL_CATEGORIES } from '../data/mockData';
import { hashPassword } from '../utils/authValidation';

const POSTGRES_MIGRATIONS_DIR = path.resolve(process.cwd(), 'src', 'db', 'migrations');
const MYSQL_MIGRATIONS_DIR = path.resolve(process.cwd(), 'src', 'db', 'migrations-mysql');

/**
 * Executes all pending database migrations and seeds initial baseline data if needed.
 */
export async function runMigrations(): Promise<void> {
  const DATA_DIR = path.resolve(process.cwd(), 'data', 'postgres');
  try {
    const db = await getDb();

    // Ensure migrations tracking table exists
    await db.exec(`
      CREATE TABLE IF NOT EXISTS migrations (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) UNIQUE NOT NULL,
        executed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      );
    `);

    // Read the dialect-specific migration files. The managed WebDev database is MySQL;
    // the PostgreSQL files remain available for the isolated PGlite test suite.
    const migrationsDir = getDatabaseKind() === 'mysql' ? MYSQL_MIGRATIONS_DIR : POSTGRES_MIGRATIONS_DIR;
    if (fs.existsSync(migrationsDir)) {
      const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
      
      for (const file of files) {
        const checkRes = await db.query<{ count: string }>(
          'SELECT COUNT(*) as count FROM migrations WHERE name = $1;',
          [file]
        );
        
        const alreadyRun = parseInt(checkRes.rows[0]?.count || '0', 10) > 0;
        if (!alreadyRun) {
          console.log(`[Database] Applying migration: ${file}`);
          const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');
          await db.exec(sql);
          await db.query('INSERT INTO migrations (name) VALUES ($1);', [file]);
          console.log(`[Database] Migration applied successfully: ${file}`);
        }
      }
    }

    // Seed baseline data if empty
    await seedInitialData();

    // Backfill primary_section, section_scopes, and unique username cleanly for any legacy users
    const allUsersRes = await db.query<any>('SELECT id, role, email, username, badge_number, section_scopes, primary_section FROM users ORDER BY created_at ASC;');
    const seenUsernames = new Set<string>();
    for (const row of allUsersRes.rows) {
      if (row.username && String(row.username).trim()) {
        seenUsernames.add(String(row.username).trim().toLowerCase());
      }
    }

    for (const u of allUsersRes.rows) {
      let scopes: string[] | null = null;
      if (typeof u.section_scopes === 'string') {
        try { scopes = JSON.parse(u.section_scopes); } catch { scopes = null; }
      } else if (Array.isArray(u.section_scopes)) {
        scopes = u.section_scopes;
      }
      const derivedScopes =
        u.role === 'admin' || u.role === 'attorney_general'
          ? ['PRIMARY_INBOUND', 'FINANCE', 'PROSECUTION_ADMINISTRATION']
          : u.role === 'finance_general_manager'
          ? ['FINANCE']
          : u.role === 'prosecution_general_manager'
          ? ['PROSECUTION_ADMINISTRATION']
          : scopes && scopes.length > 0
          ? [scopes[0]]
          : u.primary_section && ['PRIMARY_INBOUND', 'FINANCE', 'PROSECUTION_ADMINISTRATION'].includes(u.primary_section)
          ? [u.primary_section]
          : ['PRIMARY_INBOUND'];
      const derivedPrimary = u.role === 'admin' || u.role === 'attorney_general' ? 'PRIMARY_INBOUND' : derivedScopes[0];
      if (!scopes || scopes.length === 0 || !u.primary_section) {
        await db.query(
          'UPDATE users SET section_scopes = $1, primary_section = $2 WHERE id = $3;',
          [JSON.stringify(derivedScopes), derivedPrimary, u.id]
        );
      }

      if (!u.username || !String(u.username).trim()) {
        const seedMatch = INITIAL_USERS.find((su) => su.id === u.id);
        const emailLocal = u.email && String(u.email).includes('@') ? String(u.email).split('@')[0].trim() : '';
        const baseCandidate = (seedMatch?.username || emailLocal || u.badge_number || u.id).trim() || u.id;
        let candidate = baseCandidate;
        let suffix = 2;
        while (seenUsernames.has(candidate.toLowerCase())) {
          candidate = `${baseCandidate}_${suffix}`;
          suffix += 1;
        }
        seenUsernames.add(candidate.toLowerCase());
        await db.query('UPDATE users SET username = $1 WHERE id = $2;', [candidate, u.id]);
      }

      if (u.email !== null && String(u.email).trim() === '') {
        await db.query('UPDATE users SET email = NULL WHERE id = $1;', [u.id]);
      }
    }

    // Ensure Attachments directory hierarchy exists for all 3 sections (2026 & 2027)
    const attachmentsRoot = (process.env.ATTACHMENTS_DIR || '').trim()
      || ((process.env.UPLOADS_DIR || '').trim() && process.env.UPLOADS_DIR !== 'UPLOADS_DIR'
        ? path.resolve(process.env.UPLOADS_DIR!, 'Attachments')
        : path.resolve(process.cwd(), 'Attachments'));
    for (const folder of ['Incoming_First_Papers', 'Financial_Affairs', 'Prosecution_Management']) {
      for (const yr of ['2026', '2027']) {
        const dirPath = path.join(attachmentsRoot, folder, yr);
        if (!fs.existsSync(dirPath)) {
          fs.mkdirSync(dirPath, { recursive: true });
        }
      }
    }

    // Ensure operational password baselines are applied once on non-test databases
    if (process.env.NODE_ENV !== 'test') {
      const pwMigName = '008_set_all_users_password_mostfa2020';
      const pwMigCheck = await db.query<{ count: string }>(
        'SELECT COUNT(*) as count FROM migrations WHERE name = $1;',
        [pwMigName]
      );
      if (parseInt(pwMigCheck.rows[0]?.count || '0', 10) === 0) {
        const updatedHash = await bcrypt.hash('mostfa2020', 12);
        await db.query('UPDATE users SET password_hash = $1;', [updatedHash]);
        await db.query('INSERT INTO migrations (name) VALUES ($1);', [pwMigName]);
        console.log('[Database] Updated all users password to the configured password.');
      }

      const adminMigName = '011_set_admin_credentials_admin123';
      const adminMigCheck = await db.query<{ count: string }>(
        'SELECT COUNT(*) as count FROM migrations WHERE name = $1;',
        [adminMigName]
      );
      if (parseInt(adminMigCheck.rows[0]?.count || '0', 10) === 0) {
        const adminPwHash = await hashPassword('admin123');
        await db.query(
          "UPDATE users SET username = $1, password_hash = $2 WHERE id = 'u-3';",
          ['admin123', adminPwHash]
        );
        await db.query('INSERT INTO migrations (name) VALUES ($1);', [adminMigName]);
        console.log('[Database] Updated admin credentials to admin123.');
      }
    }

  } catch (err: any) {
    console.error('[FATAL DATABASE ERROR] فشل تنفيذ الترحيلات أو تهيئة قاعدة البيانات:', err.message || err);
    throw err;
  }
}

/**
 * Seeds initial baseline judicial users, transactions, settings and sequences if not already seeded
 */
async function seedInitialData(): Promise<void> {
  const db = await getDb();

  const rawConfiguredPassword = (process.env.INITIAL_ADMIN_PASSWORD || '').trim();
  const configuredPassword = rawConfiguredPassword === 'INITIAL_ADMIN_PASSWORD' ? '' : rawConfiguredPassword;

  // Check if users exist
  const userCheck = await db.query<{ count: string }>('SELECT COUNT(*) as count FROM users;');
  const userCount = parseInt(userCheck.rows[0]?.count || '0', 10);

  if (userCount === 0) {
    console.log('[Database] Seeding initial judicial users...');
    const initialPassword = configuredPassword || (process.env.NODE_ENV === 'test' ? 'Prosecution@2026' : 'mostfa2020');
    const defaultPasswordHash = await bcrypt.hash(initialPassword, 12);

    const adminPasswordHash = process.env.NODE_ENV === 'test'
      ? defaultPasswordHash
      : await hashPassword(configuredPassword || 'admin123');

    for (const u of INITIAL_USERS) {
      const userPasswordHash = u.id === 'u-3' ? adminPasswordHash : defaultPasswordHash;
      await db.query(
        `INSERT INTO users (
          id, national_id, name, username, role, title, email, password_hash, department, badge_number, status, custom_permissions
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12);`,
        [
          u.id,
          `10${Math.floor(10000000 + Math.random() * 90000000)}`,
          u.name,
          u.username || (u.email ? u.email.split('@')[0] : u.id),
          u.role,
          u.title,
          u.email || null,
          userPasswordHash,
          u.department,
          u.badgeNumber,
          u.status,
          JSON.stringify(u.customPermissions || {}),
        ]
      );
    }
    console.log('[Database] Seeded 5 initial judicial users.');
  }

  // Check if system settings exist
  const settingsCheck = await db.query<{ count: string }>('SELECT COUNT(*) as count FROM system_settings WHERE key = $1;', ['general']);
  if (parseInt(settingsCheck.rows[0]?.count || '0', 10) === 0) {
    const settingsVal = {
      prefix: 'و',
      year: '2026',
      digits: 5,
      sendingEntities: [...SENDING_ENTITIES],
      judicialCategories: [...JUDICIAL_CATEGORIES],
    };
    await db.query(
      'INSERT INTO system_settings (key, value) VALUES ($1, $2);',
      ['general', JSON.stringify(settingsVal)]
    );
  }

  // Check if inbound transactions exist
  const inboundCheck = await db.query<{ count: string }>('SELECT COUNT(*) as count FROM inbound_transactions;');
  const inboundCount = parseInt(inboundCheck.rows[0]?.count || '0', 10);

  // Demo transactions must never appear implicitly in production. Tests may retain
  // the historical fixture, while an operator can opt in explicitly for a demo.
  const allowDemoInboundSeed =
    process.env.SEED_DEMO_INBOUND === 'true'
    || (process.env.NODE_ENV === 'test' && process.env.SKIP_SEED_INBOUND !== 'true');

  if (inboundCount === 0 && allowDemoInboundSeed) {
    console.log('[Database] Seeding baseline inbound transactions...');
    let maxSeq = 0;

    for (const item of INITIAL_INBOUND) {
      // Parse sequence number from e.g. "و-2026-00142"
      const parts = item.inboundNumber.split('-');
      const seq = parts.length === 3 ? parseInt(parts[2], 10) : 1;
      const year = parts.length === 3 ? parseInt(parts[1], 10) : 2026;
      if (seq > maxSeq) maxSeq = seq;

      await db.query(
        `INSERT INTO inbound_transactions (
          id, inbound_number, sequence_number, inbound_year, external_letter_number, external_letter_date,
          inbound_date, sender_entity, sender_department, subject, category, urgency, confidentiality,
          status, delivery_method, received_by, receiver_dept, notes, is_locked
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19);`,
        [
          item.id,
          item.inboundNumber,
          seq,
          year,
          item.externalLetterNumber,
          item.externalLetterDate,
          item.inboundDate,
          item.senderEntity,
          item.senderDepartment || '',
          item.subject,
          item.category,
          item.urgency,
          item.confidentiality,
          item.status,
          item.deliveryMethod,
          item.receivedBy,
          item.receiverDept,
          item.notes || '',
          item.status === 'approved' || item.status === 'rejected' || item.status === 'dispatched' || item.status === 'archived',
        ]
      );

      // Seed directive if present
      if (item.directive) {
        await db.query(
          `INSERT INTO judicial_directives (
            id, transaction_id, directive_text, directed_at, directed_by, action_required, decision_type, is_locked
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8);`,
          [
            `dir-${item.id}`,
            item.id,
            item.directive.directiveText,
            item.directive.date || item.directive.directedAt || '2026-11-02',
            item.directive.directedBy,
            item.directive.actionRequired,
            item.directive.decisionType || 'approved',
            Boolean(item.directive.isLocked),
          ]
        );
      }

      // Seed timeline entries
      if (item.timeline && item.timeline.length > 0) {
        for (let i = 0; i < item.timeline.length; i++) {
          const t = item.timeline[i];
          await db.query(
            `INSERT INTO timelines (id, transaction_id, timestamp, action, actor, notes)
             VALUES ($1, $2, $3, $4, $5, $6);`,
            [`time-${item.id}-${i}`, item.id, t.timestamp, t.action, t.actor, t.notes || '']
          );
        }
      }

      // Seed sample single attachment (strictly enforcing single-attachment rule)
      if (item.attachmentsList && item.attachmentsList.length > 0) {
        const att = item.attachmentsList[0];
        await db.query(
          `INSERT INTO attachments (id, transaction_id, name, size, type, storage_path, sha256, uploaded_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (transaction_id) DO NOTHING;`,
          [
            `att-${item.id}`,
            item.id,
            att.name,
            att.size,
            att.type,
            `data/uploads/sample_${att.name}`,
            'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
            item.receivedBy,
          ]
        );
      }
    }

    if (maxSeq > 0) {
      await db.query(
        `INSERT INTO sequences (year, prefix, last_number)
         VALUES (0, 'GLOBAL', $1)
         ON CONFLICT (year, prefix) DO UPDATE SET last_number = GREATEST(sequences.last_number, EXCLUDED.last_number);`,
        [maxSeq]
      );
      await db.query(
        `INSERT INTO sequences (year, prefix, last_number)
         VALUES (2026, 'و', $1)
         ON CONFLICT (year, prefix) DO UPDATE SET last_number = GREATEST(sequences.last_number, EXCLUDED.last_number);`,
        [maxSeq]
      );
      console.log(`[Database] Initialized sequence counter at ${maxSeq}.`);
    }
  }

  // Seed initial audit log if empty (demo/test environments only)
  const auditCheck = await db.query<{ count: string }>('SELECT COUNT(*) as count FROM audit_logs;');
  if (parseInt(auditCheck.rows[0]?.count || '0', 10) === 0 && allowDemoInboundSeed) {
    await db.query(
      `INSERT INTO audit_logs (id, timestamp, user_id, user_name, user_role, action, target, status, details, ip_address)
       VALUES 
       ('log-1', '2026-11-02 08:00', 'u-1', 'معالي المستشار / النائب العام', 'attorney_general', 'تسجيل دخول ناجح', 'بوابة النائب العام', 'allowed', 'تم الدخول وتأسيس الجلسة الرقمية المؤمنة', '10.0.1.15'),
       ('log-2', '2026-11-02 08:15', 'u-2', 'المستشار الدكتور / أحمد السديري', 'dept_head', 'اعتماد وإحالة معاملة', 'و-2026-00142', 'allowed', 'إحالة عاجلة لمكتب معالي النائب العام للتوجيه القضائي', '10.0.2.20'),
       ('log-3', '2026-11-02 08:35', 'u-4', 'الأستاذ / ماجد الروقي', 'clerk', 'محاولة فتح سجل المستخدمين', 'واجهة إدارة المستخدمين', 'denied', 'محاولة وصول غير مصرح بها تم صدها من قبل حارس الصلاحيات (Default-Deny)', '10.0.3.104');`
    );
    console.log('[Database] Seeded initial audit logs.');
  }
}
