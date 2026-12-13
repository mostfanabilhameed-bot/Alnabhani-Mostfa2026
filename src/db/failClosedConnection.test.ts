import test from 'node:test';
import assert from 'node:assert';
import fs from 'fs';
import path from 'path';
import { getDb, closeDb } from './connection';
import { runMigrations } from './migrator';

test('Fail-Closed Database Connection Tests', async (t) => {
  const tmpBase = path.resolve(process.cwd(), 'data', `test_sandbox_${Date.now()}`);
  
  try {
    fs.mkdirSync(tmpBase, { recursive: true });

    // 1. Missing data directory: must throw error and NOT auto-create
    await t.test('Missing data directory fails and does not auto-create', async () => {
      const nonExistentDir = path.join(tmpBase, 'non_existent_postgres');
      process.env.PGLITE_DATA_DIR = nonExistentDir;
      process.env.NODE_ENV = 'production';

      await closeDb();
      let errorThrown = false;
      try {
        await getDb();
      } catch (err: any) {
        errorThrown = true;
        assert.ok(err.message.includes('مجلد قاعدة البيانات الدائمة غير موجود'));
      }
      assert.strictEqual(errorThrown, true, 'Should throw error when data directory is missing');
      assert.strictEqual(fs.existsSync(nonExistentDir), false, 'Should NOT auto-create missing directory');
    });

    // 2. Active process lock in postmaster.pid: must fail closed
    await t.test('Active process lock in postmaster.pid fails closed', async () => {
      const lockedDir = path.join(tmpBase, 'locked_postgres');
      fs.mkdirSync(lockedDir, { recursive: true });
      const pidPath = path.join(lockedDir, 'postmaster.pid');
      fs.writeFileSync(pidPath, `${process.pid}\n/pglite/data`);

      process.env.PGLITE_DATA_DIR = lockedDir;
      process.env.NODE_ENV = 'production';

      await closeDb();
      let errorThrown = false;
      try {
        await getDb();
      } catch (err: any) {
        errorThrown = true;
        assert.ok(err.message.includes('قاعدة البيانات قيد الاستخدام حالياً بواسطة عملية نشطة'));
      }
      assert.strictEqual(errorThrown, true, 'Should fail closed when an active process holds the lock');
    });

    // 3. Stale lock in postmaster.pid (dead process): safely cleared and succeeds
    await t.test('Stale lock in postmaster.pid (dead process) is safely cleared and opens db', async () => {
      const staleDir = path.join(tmpBase, 'stale_postgres');
      fs.mkdirSync(staleDir, { recursive: true });
      const pidPath = path.join(staleDir, 'postmaster.pid');
      // Use a non-existent PID guaranteed to be dead
      fs.writeFileSync(pidPath, `999999\n/pglite/data`);

      process.env.PGLITE_DATA_DIR = staleDir;
      process.env.NODE_ENV = 'test';

      await closeDb();
      const db = await getDb();
      assert.ok(db, 'Database instance should open successfully after clearing stale lock');
      await closeDb();
    });

    // 4. No fallback to memory when PGLITE_DATA_DIR is invalid in production
    await t.test('No fallback to memory in production/operational environment', async () => {
      process.env.PGLITE_DATA_DIR = 'memory://';
      process.env.NODE_ENV = 'production';
      process.env.ALLOW_IN_MEMORY_DB = 'undefined';

      await closeDb();
      let errorThrown = false;
      try {
        await getDb();
      } catch (err: any) {
        errorThrown = true;
        assert.ok(err.message.includes('محظور في البيئة التشغيلية'));
      }
      assert.strictEqual(errorThrown, true, 'Should prohibit memory:// in production');
    });

    // 5. Successful connection with valid permanent test directory
    await t.test('Successful connection with valid permanent test directory', async () => {
      const validDir = path.join(tmpBase, 'valid_postgres');
      fs.mkdirSync(validDir, { recursive: true });

      process.env.PGLITE_DATA_DIR = validDir;
      process.env.NODE_ENV = 'test';

      await closeDb();
      const db = await getDb();
      assert.ok(db, 'Database instance should be returned successfully');
      
      await runMigrations();
      
      const res = await db.query('SELECT 1 as val;');
      assert.strictEqual((res.rows[0] as any).val, 1);
      await closeDb();
    });

  } finally {
    await closeDb();
    try {
      fs.rmSync(tmpBase, { recursive: true, force: true });
    } catch {
      // ignore
    }
    delete process.env.PGLITE_DATA_DIR;
    delete process.env.NODE_ENV;
  }
});
