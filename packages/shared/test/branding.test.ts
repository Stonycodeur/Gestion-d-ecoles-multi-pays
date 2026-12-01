import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contrastRatio, validateBranding, resolveBranding, validateRules, lockedViolations, resolveRules, normalizeHost, PLATFORM_BRANDING } from '../src/index.ts';

test('contrast ratio follows WCAG (black/white = 21)', () => {
  assert.ok(Math.abs(contrastRatio('#000000', '#ffffff') - 21) < 0.01);
  assert.ok(contrastRatio('#1d4ed8', '#ffffff') > 4.5);
  assert.ok(contrastRatio('#ffff00', '#ffffff') < 2);
});
test('branding: colour needs enough contrast, logo must be a small raster image', () => {
  assert.deepEqual(validateBranding({ primary_color: '#0b6e4f', display_name: ' Collège Lumière ' }), { ok: true, value: { primary_color: '#0b6e4f', display_name: 'Collège Lumière' } });
  const light = validateBranding({ primary_color: '#ffee00' }); assert.equal(light.ok, false);
  assert.equal(validateBranding({ primary_color: 'red' }).ok, false);
  assert.equal(validateBranding({ logo_data: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' }).ok, false);
  assert.equal(validateBranding({ logo_data: 'data:image/png;base64,iVBORw0KGgo=' }).ok, true);
  assert.equal(validateBranding({ logo_data: 'data:image/png;base64,' + 'A'.repeat(150_001) }).ok, false);
  assert.equal(validateBranding({ website: 'http://insecure.example' }).ok, false);
  assert.equal(validateBranding({ support_email: 'nope' }).ok, false);
  assert.equal(validateBranding([]).ok, false);
});
test('effective branding: platform, then group, then school', () => {
  assert.deepEqual(resolveBranding('Lycée A', null, null).display_name, 'Lycée A');
  assert.equal(resolveBranding('Lycée A', null, null).primary_color, PLATFORM_BRANDING.primary_color);
  const r = resolveBranding('Lycée A', { primary_color: '#0b6e4f', tagline: 'Réseau X' }, { tagline: 'Notre lycée' });
  assert.equal(r.primary_color, '#0b6e4f'); assert.equal(r.tagline, 'Notre lycée');
  assert.equal(resolveBranding('Lycée A', { display_name: 'Réseau X' }, null).display_name, 'Réseau X');
});
test('rules: group locks win, schools override the rest', () => {
  assert.equal(validateRules({ flags: { online_enrolment: 'yes' } }).ok, false);
  assert.equal(validateRules({ flags: { teleport: true } }).ok, false);
  const group = { flags: { student_ranking: false }, locked: ['student_ranking' as const] };
  assert.deepEqual(lockedViolations(group, { flags: { student_ranking: true, online_enrolment: false } }), ['student_ranking']);
  const eff = resolveRules(group, { flags: { student_ranking: true, online_enrolment: false } });
  assert.equal(eff.student_ranking, false); assert.equal(eff.online_enrolment, false); assert.equal(eff.public_directory, true);
});
test('custom domain normalisation', () => {
  assert.equal(normalizeHost(' Ecole.Example.COM '), 'ecole.example.com');
  assert.equal(normalizeHost('https://ecole.example.com'), null);
  assert.equal(normalizeHost('localhost'), null);
  assert.equal(normalizeHost('a b.com'), null);
});
