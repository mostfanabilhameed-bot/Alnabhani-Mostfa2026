import { PGlite } from '@electric-sql/pglite';
import path from 'path';
import fs from 'fs';

let pgliteInstance: PGlite | null = null;

function resolveDataDir(): string {
  return process.env.PGLITE_DATA_DIR || path.resolve(process.cwd(), 'data', 'postgres');
}

/**
 * Returns the active singleton PostgreSQL instance with automatic recovery and graceful in-memory fallback.
 */
export async function getDb(): Promise<PGlite> {
  if (pgliteInstance) {
    return pgliteInstance;
  }

  const dataDir = resolveDataDir();

  // 1. التعامل مع نمط الذاكرة المباشر
  if (dataDir === 'memory://') {
    console.log('[Database] تشغيل قاعدة البيانات في وضع الذاكرة (In-Memory)...');
    const instance = new PGlite();
    await instance.waitReady;
    pgliteInstance = instance;
    return pgliteInstance;
  }

  // 2. التأكد من وجود مجلد البيانات وإنشاؤه تلقائياً إذا كان مفقوداً
  try {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
  } catch (dirErr) {
    console.warn('[Database Warning] تعذر إنشاء مجلد البيانات، التحويل للذاكرة:', dirErr);
    const instance = new PGlite();
    await instance.waitReady;
    pgliteInstance = instance;
    return pgliteInstance;
  }

  // 3. تنظيف ملفات القفل القديمة (Stale Lock files) بأمان لمنع التعليق
  const pidFile = path.join(dataDir, 'postmaster.pid');
  if (fs.existsSync(pidFile)) {
    try {
      fs.unlinkSync(pidFile);
      console.log('[Database] تم إزالة ملف القفل القديم postmaster.pid بنجاح.');
    } catch {
      // تجاهل إذا تعذر الحذف
    }
  }

  // 4. محاولة تهيئة قاعدة البيانات من القرص
  try {
    const instance = new PGlite(dataDir);
    await instance.waitReady;
    pgliteInstance = instance;
    console.log(`[Database] تم الاتصال بقاعدة البيانات بنجاح من المسار: ${dataDir}`);
    return pgliteInstance;
  } catch (err: any) {
    console.warn(`[Database Warning] تعذر فتح قاعدة البيانات من القرص (${err?.message || err}). جاري محاولة إعادة التهيئة النظيفة...`);
    
    // محاولة مسح المجلد التالف وإعادة تهيئته نظيفاً
    try {
      fs.rmSync(dataDir, { recursive: true, force: true });
      fs.mkdirSync(dataDir, { recursive: true });
      const instance = new PGlite(dataDir);
      await instance.waitReady;
      pgliteInstance = instance;
      console.log('[Database] تمت إعادة تهيئة مجلد قاعدة البيانات بنجاح.');
      return pgliteInstance;
    } catch (cleanErr: any) {
      // الحل الأخير لضمان عمل المعاينة وعدم توقف السيرفر
      console.error('[Database Fallback] فشلت التهيئة من القرص، تم التحويل تلقائياً لوضع الذاكرة (In-Memory):', cleanErr?.message || cleanErr);
      const fallbackInstance = new PGlite();
      await fallbackInstance.waitReady;
      pgliteInstance = fallbackInstance;
      return pgliteInstance;
    }
  }
}

/**
 * Closes the database connection gracefully.
 */
export async function closeDb(): Promise<void> {
  if (pgliteInstance) {
    try {
      await pgliteInstance.close();
    } catch {
      // ignore
    }
    pgliteInstance = null;
  }
}
