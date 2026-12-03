import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seatsLeft, validateFormation, validateInfoRequest } from '../src/index.ts';

test('a valid formation is cleaned (code upper-cased, open by default, currency upper-cased)', () => {
  const r = validateFormation({ code: 'lic-info', title: ' Licence Informatique ', level: 'Licence', duration_months: 36, tuition_minor: 450000, currency: 'xaf', seats: 40, start_date: '2027-10-01' });
  assert.ok(r.ok); assert.deepEqual(r.data, { code: 'LIC-INFO', title: 'Licence Informatique', level: 'Licence', duration_months: 36, description: null, tuition_minor: 450000, currency: 'XAF', seats: 40, start_date: '2027-10-01', is_open: true });
});

test('formation errors are reported field by field', () => {
  const r = validateFormation({ code: '!', title: '', duration_months: 0, tuition_minor: 10, seats: -1, start_date: '2027-13-40', is_open: 'yes' });
  assert.ok(!r.ok); const e = r.errors.join('|');
  for (const k of ['code', 'title is required', 'duration_months', 'currency is required', 'seats', 'start_date', 'is_open']) assert.ok(e.includes(k), k);
});

test('information request: needs a contact, consent, valid formation id; honeypot is spam', () => {
  const ok = validateInfoRequest({ name: 'Ada', email: 'ada@example.org', consent: true, formation_id: '11111111-1111-4111-8111-111111111111' });
  assert.ok(ok.ok); assert.equal(ok.data.formation_id, '11111111-1111-4111-8111-111111111111');
  const bad = validateInfoRequest({ name: 'A', consent: false, formation_id: 'x' }); assert.ok(!bad.ok);
  assert.ok(!bad.ok && bad.errors.some((m) => m.includes('email or phone')) && bad.errors.some((m) => m.includes('consent')) && bad.errors.some((m) => m.includes('formation_id')));
  const spam = validateInfoRequest({ name: 'Bot', email: 'b@example.org', consent: true, website: 'http://spam' }); assert.ok(!spam.ok && spam.spam === true);
});

test('seats left', () => { assert.equal(seatsLeft(null, 5), null); assert.equal(seatsLeft(10, 4), 6); assert.equal(seatsLeft(3, 9), 0); });
