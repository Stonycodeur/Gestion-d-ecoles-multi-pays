import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diplomaSerial, maskName, verifyUrl, DIPLOMA_KINDS } from '../src/index.ts';

test('serial numbers are zero-padded and validated', () => {
  assert.equal(diplomaSerial('DIP', 2033, 12), 'DIP-2033-000012');
  assert.throws(() => diplomaSerial('dip', 2033, 1));
  assert.throws(() => diplomaSerial('DIP', 2033, 0));
});
test('public name is reduced', () => {
  assert.equal(maskName('ada', 'Obiang'), 'A. OBIANG');
  assert.equal(maskName('', 'Obiang'), 'OBIANG');
});
test('verification url carries only the school and a random token', () => {
  assert.equal(verifyUrl('https://x.org/', 'lycee_a', 'abcdefghijklmnop1234'), 'https://x.org/verify/lycee_a/abcdefghijklmnop1234');
  assert.throws(() => verifyUrl('https://x.org', 'Bad Slug', 'abcdefghijklmnop1234'));
  assert.throws(() => verifyUrl('https://x.org', 'lycee_a', 'short'));
  assert.equal(DIPLOMA_KINDS.length, 3);
});
