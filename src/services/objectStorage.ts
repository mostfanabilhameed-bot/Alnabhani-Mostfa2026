import crypto from 'crypto';

const STORAGE_PREFIX = '/manus-storage/';

function platformConfig(): { baseUrl: string; apiKey: string } {
  const baseUrl = (process.env.MANUS_API_URL || '').replace(/\/$/, '');
  const apiKey = process.env.MANUS_API_KEY || '';
  if (!baseUrl || !apiKey) {
    throw new Error('خدمة التخزين الدائم غير مهيأة في بيئة الخادم.');
  }
  return { baseUrl, apiKey };
}

export function usesManagedObjectStorage(): boolean {
  return process.env.NODE_ENV !== 'test' && Boolean(process.env.MANUS_API_URL && process.env.MANUS_API_KEY);
}

export function isManagedStoragePath(storagePath: string): boolean {
  return storagePath.startsWith(STORAGE_PREFIX);
}

export function buildStorageKey(scope: string, recordId: string, originalName: string): string {
  const safeScope = scope.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeRecordId = recordId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeName = originalName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-120) || 'document.bin';
  const suffix = crypto.randomBytes(8).toString('hex');
  return `eisystem/${safeScope}/${safeRecordId}/${Date.now()}-${suffix}-${safeName}`;
}

async function presign(operation: 'put' | 'get', key: string): Promise<string> {
  if (!/^[\x21-\x7E]+$/.test(key) || key.includes('..')) {
    throw new Error('مسار التخزين غير صالح.');
  }
  const { baseUrl, apiKey } = platformConfig();
  const response = await fetch(`${baseUrl}/v1/storage/presign/${operation}?path=${encodeURIComponent(key)}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || typeof payload.url !== 'string' || !payload.url) {
    throw new Error('تعذر الحصول على رابط التخزين الآمن.');
  }
  return payload.url;
}

export async function putManagedObject(key: string, buffer: Buffer, contentType: string): Promise<string> {
  const uploadUrl = await presign('put', key);
  const response = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': contentType || 'application/octet-stream' },
    body: new Uint8Array(buffer),
  });
  if (!response.ok) {
    throw new Error('تعذر رفع الملف إلى التخزين الدائم.');
  }
  return `${STORAGE_PREFIX}${key}`;
}

export async function getManagedObject(storagePath: string): Promise<Buffer> {
  if (!isManagedStoragePath(storagePath)) {
    throw new Error('مسار التخزين ليس كائنًا مُدارًا.');
  }
  const key = storagePath.slice(STORAGE_PREFIX.length);
  const downloadUrl = await presign('get', key);
  const response = await fetch(downloadUrl);
  if (!response.ok) {
    throw new Error('تعذر تنزيل الملف من التخزين الدائم.');
  }
  return Buffer.from(await response.arrayBuffer());
}
