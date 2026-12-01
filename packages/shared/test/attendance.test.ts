import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyScan, BADGE_CODE } from '../src/index.ts';

const start = '2031-10-01T08:00:00Z';
test('present within the grace period, late after it, absent after the limit', () => {
  assert.deepEqual(classifyScan('2031-10-01T07:50:00Z', start), { status: 'present', minutesLate: 0 });
  assert.equal(classifyScan('2031-10-01T08:05:00Z', start).status, 'present');
  assert.deepEqual(classifyScan('2031-10-01T08:12:00Z', start), { status: 'late', minutesLate: 12 });
  assert.equal(classifyScan('2031-10-01T08:30:00Z', start).status, 'late');
  assert.equal(classifyScan('2031-10-01T08:31:00Z', start).status, 'absent');
});
test('uses the school rule when given', () => {
  assert.equal(classifyScan('2031-10-01T08:10:00Z', start, { graceMin: 15, absentAfterMin: 60 }).status, 'present');
  assert.equal(classifyScan('2031-10-01T08:45:00Z', start, { graceMin: 0, absentAfterMin: 60 }).status, 'late');
});
test('rejects an invalid date and validates the badge code format', () => {
  assert.throws(() => classifyScan('x', start));
  assert.equal(BADGE_CODE.test('abc'), false);
  assert.equal(BADGE_CODE.test('A1b2C3d4E5'), true);
  assert.equal(BADGE_CODE.test('bad code!'), false);
});
