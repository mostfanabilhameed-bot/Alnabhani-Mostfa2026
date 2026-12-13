import { PGlite } from '@electric-sql/pglite';
import mysql, { type Connection, type FieldPacket, type ResultSetHeader, type RowDataPacket } from 'mysql2/promise';
import path from 'path';
import fs from 'fs';

type QueryResult<T = any> = {
  rows: T[];
  rowCount: number;
  fields?: FieldPacket[];
};

type DatabaseLike = {
  query<T = any>(sql: string, params?: any[]): Promise<QueryResult<T>>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
};

let databaseInstance: DatabaseLike | null = null;
let databaseKind: 'mysql' | 'pglite' | null = null;

function getConfiguredDatabaseUrl(): string {
  const raw = (process.env.DATABASE_URL || '').trim();
  if (!raw || raw === 'DATABASE_URL') return '';
  return raw;
}

function getExplicitPgliteDir(): string {
  const raw = (process.env.PGLITE_DATA_DIR || '').trim();
  if (!raw || raw === 'PGLITE_DATA_DIR') return '';
  return raw;
}

function shouldUsePglite(): boolean {
  // Tests deliberately exercise the fail-closed PGlite behavior. Runtime uses MySQL
  // whenever a valid DATABASE_URL is injected and no explicit PGlite directory is supplied.
  return process.env.NODE_ENV === 'test' || Boolean(getExplicitPgliteDir()) || !getConfiguredDatabaseUrl();
}

function resolveDataDir(): string {
  return getExplicitPgliteDir() || path.resolve(process.cwd(), 'data', 'postgres');
}

function mysqlSql(sql: string): string {
  const insertIgnore = /ON\s+CONFLICT\s*\([^)]*\)\s*DO\s+NOTHING/i.test(sql);
  let converted = sql
    .replace(/TIMESTAMP\s+WITH\s+TIME\s+ZONE/gi, 'DATETIME')
    .replace(/JSONB/gi, 'TEXT')
    .replace(/SERIAL\s+PRIMARY\s+KEY/gi, 'INT AUTO_INCREMENT PRIMARY KEY')
    .replace(/CREATE\s+(UNIQUE\s+)?INDEX\s+IF\s+NOT\s+EXISTS/gi, 'CREATE $1INDEX')
    .replace(/ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS/gi, 'ADD COLUMN')
    .replace(/ON\s+CONFLICT\s*\([^)]*\)\s*DO\s+NOTHING/gi, '')
    .replace(/ON\s+CONFLICT\s*\([^)]*\)\s*DO\s+UPDATE\s+SET/gi, 'ON DUPLICATE KEY UPDATE')
    .replace(/\bEXCLUDED\.([A-Za-z_][A-Za-z0-9_]*)/gi, 'VALUES($1)')
    .replace(/system_settings\s+WHERE\s+key\b/gi, 'system_settings WHERE `key`')
    .replace(/system_settings\s+\(key\b/gi, 'system_settings (`key`')
    .replace(/\$\{process\.env\.DATABASE_URL\}/g, '');
  if (insertIgnore) converted = converted.replace(/^\s*INSERT\s+INTO\b/i, 'INSERT IGNORE INTO');
  return converted;
}

function interpolatePlaceholders(sql: string, params: any[]): { sql: string; params: any[] } {
  const ordered: any[] = [];
  const rewritten = sql.replace(/\$(\d+)/g, (_match, indexText: string) => {
    ordered.push(params[Number(indexText) - 1]);
    return '?';
  });
  return { sql: mysqlSql(rewritten), params: ordered };
}

function splitStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = '';
  let quote: string | null = null;
  let escaped = false;
  for (const char of sql) {
    if (escaped) {
      current += char;
      escaped = false;
      continue;
    }
    if (char === '\\' && quote) {
      current += char;
      escaped = true;
      continue;
    }
    if ((char === "'" || char === '"' || char === '`') && (!quote || quote === char)) {
      quote = quote ? null : char;
    }
    if (char === ';' && !quote) {
      if (current.trim()) statements.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  if (current.trim()) statements.push(current.trim());
  return statements;
}

class ManagedMySqlDatabase implements DatabaseLike {
  private constructor(private connection: Connection, private readonly dsn: string) {}

  static async open(dsn: string): Promise<ManagedMySqlDatabase> {
    const url = new URL(dsn);
    const connection = await mysql.createConnection({
      uri: dsn,
      ssl: url.hostname.endsWith('tidbcloud.com') ? { rejectUnauthorized: true } : undefined,
      decimalNumbers: true,
      dateStrings: false,
      multipleStatements: false,
    });
    return new ManagedMySqlDatabase(connection, dsn);
  }

  private async reconnect(): Promise<void> {
    try { await this.connection.destroy(); } catch { /* already closed */ }
    const url = new URL(this.dsn);
    this.connection = await mysql.createConnection({
      uri: this.dsn,
      ssl: url.hostname.endsWith('tidbcloud.com') ? { rejectUnauthorized: true } : undefined,
      decimalNumbers: true,
      dateStrings: false,
      multipleStatements: false,
    });
  }

  private isClosedConnectionError(err: unknown): boolean {
    const message = err instanceof Error ? err.message : String(err);
    return /connection (?:is )?closed|closed state|PROTOCOL_CONNECTION_LOST|ECONNRESET|EPIPE/i.test(message);
  }

  async query<T = any>(sql: string, params: any[] = []): Promise<QueryResult<T>> {
    const prepared = interpolatePlaceholders(sql, params);
    let result: any;
    let fields: any;
    try {
      [result, fields] = await this.connection.query(prepared.sql, prepared.params);
    } catch (err) {
      if (!this.isClosedConnectionError(err)) throw err;
      await this.reconnect();
      [result, fields] = await this.connection.query(prepared.sql, prepared.params);
    }
    if (Array.isArray(result)) {
      return { rows: result as T[], rowCount: result.length, fields: fields as FieldPacket[] };
    }
    const header = result as ResultSetHeader;
    return { rows: [], rowCount: header.affectedRows, fields: fields as FieldPacket[] };
  }

  async exec(sql: string): Promise<void> {
    const normalized = sql.trim();
    if (/^BEGIN\s*;?$/i.test(normalized)) {
      try { await this.connection.beginTransaction(); } catch (err) {
        if (!this.isClosedConnectionError(err)) throw err;
        await this.reconnect();
        await this.connection.beginTransaction();
      }
      return;
    }
    if (/^COMMIT\s*;?$/i.test(normalized)) {
      await this.connection.commit();
      return;
    }
    if (/^ROLLBACK\s*;?$/i.test(normalized)) {
      await this.connection.rollback();
      return;
    }
    for (const statement of splitStatements(sql)) {
      const prepared = interpolatePlaceholders(mysqlSql(statement), []);
      try { await this.connection.query(prepared.sql, prepared.params); } catch (err) {
        if (!this.isClosedConnectionError(err)) throw err;
        await this.reconnect();
        await this.connection.query(prepared.sql, prepared.params);
      }
    }
  }

  async close(): Promise<void> {
    await this.connection.end();
  }
}

async function openPglite(): Promise<DatabaseLike> {
  const explicitDir = Boolean(getExplicitPgliteDir());
  const dataDir = resolveDataDir();

  if (dataDir === 'memory://') {
    if (process.env.NODE_ENV !== 'test' && process.env.ALLOW_IN_MEMORY_DB !== 'true') {
      throw new Error('[FATAL DATABASE ERROR] استخدام قاعدة بيانات الذاكرة (memory://) محظور في البيئة التشغيلية أو الإنتاجية.');
    }
    const instance = new PGlite();
    await instance.waitReady;
    return instance as unknown as DatabaseLike;
  }

  if (!fs.existsSync(dataDir)) {
    if (explicitDir) {
      const errMsg = `[FATAL DATABASE ERROR] مجلد قاعدة البيانات الدائمة غير موجود في المسار: ${dataDir}. يمنع إنشاء قاعدة بيانات جديدة أو فارغة تلقائياً.`;
      console.error(errMsg);
      throw new Error(errMsg);
    }
    try {
      fs.mkdirSync(dataDir, { recursive: true });
    } catch (mkdirErr: any) {
      console.warn(`[Database] Could not create ${dataDir}, using in-memory PGlite:`, mkdirErr?.message || mkdirErr);
      const memInstance = new PGlite();
      await memInstance.waitReady;
      return memInstance as unknown as DatabaseLike;
    }
  }

  const pidFile = path.join(dataDir, 'postmaster.pid');
  if (fs.existsSync(pidFile)) {
    try {
      const firstLine = fs.readFileSync(pidFile, 'utf-8').split('\n')[0].trim();
      const pid = parseInt(firstLine, 10);
      let isProcessAlive = false;
      if (!isNaN(pid) && pid > 0) {
        try {
          process.kill(pid, 0);
          isProcessAlive = true;
        } catch (err: any) {
          isProcessAlive = err.code !== 'ESRCH';
        }
      }
      if (isProcessAlive) {
        throw new Error(`[FATAL DATABASE ERROR] قاعدة البيانات قيد الاستخدام حالياً بواسطة عملية نشطة (PID: ${pid}). يُمنع فتح قاعدة البيانات بشكل متزامن.`);
      }
      fs.unlinkSync(pidFile);
    } catch (pidErr: any) {
      if (pidErr.message?.includes('[FATAL DATABASE ERROR]')) throw pidErr;
      try { fs.unlinkSync(pidFile); } catch { /* ignore stale lock cleanup */ }
    }
  }

  try {
    const instance = new PGlite(dataDir);
    await instance.waitReady;
    return instance as unknown as DatabaseLike;
  } catch (err: any) {
    if (!explicitDir) {
      console.warn(`[Database] Failed opening PGlite at ${dataDir}, falling back to in-memory PGlite:`, err?.message || err);
      const memInstance = new PGlite();
      await memInstance.waitReady;
      return memInstance as unknown as DatabaseLike;
    }
    throw new Error(`[FATAL DATABASE ERROR] فشل فتح أو استئناف قاعدة البيانات الدائمة من المسار: ${dataDir}. السبب الأصلي: ${err.message || err}.`);
  }
}

export async function getDb(): Promise<DatabaseLike> {
  if (!databaseInstance) {
    if (shouldUsePglite()) {
      databaseInstance = await openPglite();
      databaseKind = 'pglite';
      console.warn('[Database] Using PGlite compatibility mode (tests or explicit PGLITE_DATA_DIR).');
    } else {
      const databaseUrl = getConfiguredDatabaseUrl();
      if (!databaseUrl) {
        throw new Error('[FATAL DATABASE ERROR] DATABASE_URL is required for the managed MySQL database.');
      }
      databaseInstance = await ManagedMySqlDatabase.open(databaseUrl);
      databaseKind = 'mysql';
      console.log('[Database] Connected to the managed MySQL database.');
    }
  }
  return databaseInstance;
}

export function getDatabaseKind(): 'mysql' | 'pglite' {
  return databaseKind || (shouldUsePglite() ? 'pglite' : 'mysql');
}

export async function closeDb(): Promise<void> {
  if (databaseInstance) {
    try { await databaseInstance.close(); } catch { /* ignore close errors */ }
    databaseInstance = null;
    databaseKind = null;
  }
}
