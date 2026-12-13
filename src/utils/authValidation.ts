import crypto from 'crypto';
import bcrypt from 'bcryptjs';

const SCRYPT_PREFIX = '$scrypt$';
const SCRYPT_KEY_LEN = 64;
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1 };

/**
 * Normalizes a username by trimming outer whitespace only.
 * Internal characters (Arabic, English, numbers, symbols, internal spaces) are preserved faithfully.
 */
export function normalizeUsername(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim();
}

/**
 * Validates a username with no unnecessary minimum length (allows < 6 chars)
 * and permits Arabic/English letters, numbers, and suitable symbols.
 */
export function validateUsername(raw: unknown): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = normalizeUsername(raw);
  if (!normalized) {
    return {
      valid: false,
      normalized: '',
      error: 'اسم المستخدم إلزامي ولا يمكن أن يكون فارغاً.',
    };
  }
  if (normalized.length > 190) {
    return {
      valid: false,
      normalized,
      error: 'اسم المستخدم يتجاوز الحد الأقصى المسموح به (190 حرفاً).',
    };
  }
  if (/[\u0000-\u001F\u007F]/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'اسم المستخدم يحتوي على محارف تحكم غير صالحة.',
    };
  }
  return { valid: true, normalized };
}

/**
 * Validates a password without imposing an unnecessary 6-char/12-char minimum
 * or blocking short, Arabic, symbol-heavy, or long (>72-byte) passwords.
 * Preserves the exact raw password characters without trimming or altering them.
 */
export function validatePassword(raw: unknown): { valid: boolean; error?: string } {
  if (typeof raw !== 'string' || raw.length === 0) {
    return {
      valid: false,
      error: 'كلمة المرور مطلوبة ولا يمكن أن تكون فارغة.',
    };
  }
  if (raw.length > 4096) {
    return {
      valid: false,
      error: 'كلمة المرور طويلة جداً.',
    };
  }
  return { valid: true };
}

/**
 * Hashes a password using scrypt with a 16-byte random salt.
 * Unlike bcrypt (which truncates at 72 UTF-8 bytes), scrypt hashes arbitrary-length passwords in full.
 */
export async function hashPassword(rawPassword: string): Promise<string> {
  const check = validatePassword(rawPassword);
  if (!check.valid) {
    throw new Error(check.error || 'كلمة المرور غير صالحة.');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(
      Buffer.from(rawPassword, 'utf8'),
      Buffer.from(salt, 'hex'),
      SCRYPT_KEY_LEN,
      SCRYPT_OPTIONS,
      (err, key) => {
        if (err) reject(err);
        else resolve(key);
      }
    );
  });
  return `${SCRYPT_PREFIX}${salt}$${derived.toString('hex')}`;
}

/**
 * Verifies a raw password against either a modern `$scrypt$...` hash
 * or a legacy `$2a$/$2b$/$2y$` bcrypt hash without modifying the input characters.
 */
export async function verifyPassword(rawPassword: string, storedHash: string): Promise<boolean> {
  if (typeof rawPassword !== 'string' || rawPassword.length === 0 || !storedHash) {
    return false;
  }

  if (storedHash.startsWith(SCRYPT_PREFIX)) {
    const parts = storedHash.slice(SCRYPT_PREFIX.length).split('$');
    if (parts.length !== 2) return false;
    const [saltHex, expectedHex] = parts;
    if (!saltHex || !expectedHex) return false;

    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const derived = await new Promise<Buffer>((resolve, reject) => {
      crypto.scrypt(
        Buffer.from(rawPassword, 'utf8'),
        Buffer.from(saltHex, 'hex'),
        expectedBuf.length,
        SCRYPT_OPTIONS,
        (err, key) => {
          if (err) reject(err);
          else resolve(key);
        }
      );
    });
    if (derived.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(derived, expectedBuf);
  }

  // Legacy bcrypt hash compatibility for preserved existing user accounts
  return bcrypt.compare(rawPassword, storedHash);
}
