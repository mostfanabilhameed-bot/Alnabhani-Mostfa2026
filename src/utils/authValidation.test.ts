import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import {
  normalizeUsername,
  validateUsername,
  validatePassword,
  hashPassword,
  verifyPassword,
} from './authValidation';

test('Username validation permits Arabic, English, digits, symbols, and short (<6 char) names while trimming outer spaces', () => {
  assert.deepEqual(validateUsername('  أحمد  '), { valid: true, normalized: 'أحمد' });
  assert.deepEqual(validateUsername('ali'), { valid: true, normalized: 'ali' });
  assert.deepEqual(validateUsername('u_1'), { valid: true, normalized: 'u_1' });
  assert.deepEqual(validateUsername('مستخدم.نيابة-2026#1'), {
    valid: true,
    normalized: 'مستخدم.نيابة-2026#1',
  });
  assert.equal(normalizeUsername('   a b   '), 'a b');
  assert.equal(validateUsername('   ').valid, false);
  assert.equal(validateUsername('').valid, false);
});

test('Password validation permits short (<6), Arabic, symbol-rich, and long passwords without mutating characters', () => {
  assert.equal(validatePassword('1').valid, true);
  assert.equal(validatePassword('ab12').valid, true);
  assert.equal(validatePassword('كلمة#مرور@2026!').valid, true);
  assert.equal(validatePassword('p@$$w0rd!%^&*()').valid, true);
  assert.equal(validatePassword(' leadingAndTrailing ').valid, true);
  assert.equal(validatePassword('').valid, false);
});

test('hashPassword and verifyPassword preserve exact characters including >72 bytes and special symbols', async () => {
  const shortPw = 'a1!';
  const shortHash = await hashPassword(shortPw);
  assert.ok(shortHash.startsWith('$scrypt$'));
  assert.equal(await verifyPassword(shortPw, shortHash), true);
  assert.equal(await verifyPassword('a1! ', shortHash), false);

  const symbolPw = 'سري@#2026!$%^&*()_+-=[]{}|;:\'",.<>?/';
  const symbolHash = await hashPassword(symbolPw);
  assert.equal(await verifyPassword(symbolPw, symbolHash), true);

  // Over 72 UTF-8 bytes — ensure bytes past 72 are strictly verified (no truncation)
  const prefix72 = 'A'.repeat(72);
  const longPwA = `${prefix72}_SECRET_ALPHA`;
  const longPwB = `${prefix72}_SECRET_BETA`;
  const longHash = await hashPassword(longPwA);
  assert.equal(await verifyPassword(longPwA, longHash), true);
  assert.equal(await verifyPassword(longPwB, longHash), false);
});

test('verifyPassword remains compatible with existing bcrypt hashes', async () => {
  const legacyHash = await bcrypt.hash('mostfa2020', 8);
  assert.equal(await verifyPassword('mostfa2020', legacyHash), true);
  assert.equal(await verifyPassword('wrong', legacyHash), false);
});
