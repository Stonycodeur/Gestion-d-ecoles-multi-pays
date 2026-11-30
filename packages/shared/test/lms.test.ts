import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkPlagiarism, gradeExam, isCorrect, proctorSummary, shuffleForAttempt, shingles, courseProgress } from '../src/index.ts';

const TEXT = 'La photosynthèse est le processus par lequel les plantes vertes transforment la lumière du soleil en énergie chimique stockée dans le glucose';

test('plagiarism: copy is detected, accents and case ignored, original text is clean', () => {
  const copy = TEXT.toUpperCase().replace('é', 'e');
  const r = checkPlagiarism(copy, [{ submission_id: 's1', student_id: 'a', content: TEXT }, { submission_id: 's2', student_id: 'b', content: 'Un devoir tout à fait différent sur la révolution française' }]);
  assert.equal(r.level, 'high'); assert.equal(r.matches[0].submission_id, 's1'); assert.ok(r.score >= 90);
  assert.equal(checkPlagiarism('Les volcans se forment aux frontières des plaques tectoniques sous la mer', [{ submission_id: 's1', student_id: 'a', content: TEXT }]).level, 'low');
  assert.equal(checkPlagiarism('', []).score, 0);
});

test('plagiarism: partial reuse is medium', () => {
  const half = TEXT.split(' ').slice(0, 12).join(' ') + ' puis une conclusion personnelle entièrement différente sur le climat et les forêts tropicales humides';
  const r = checkPlagiarism(half, [{ submission_id: 's1', student_id: 'a', content: TEXT }]);
  assert.ok(r.score >= 20 && r.score < 70, String(r.score));
});

test('shingles of short texts', () => { assert.equal(shingles('bonjour').size, 1); assert.equal(shingles('').size, 0); });

const Q = [
  { id: 'q1', kind: 'mcq' as const, prompt: '2+2', options: ['3', '4', '5'], answer: 1, points: 2 },
  { id: 'q2', kind: 'truefalse' as const, prompt: 'La Terre est plate', options: [], answer: false, points: 1 },
  { id: 'q3', kind: 'short' as const, prompt: 'Capitale du Gabon', options: [], answer: ['Libreville'], points: 2 },
  { id: 'q4', kind: 'mcq' as const, prompt: 'Premiers', options: ['2', '3', '4'], answer: [0, 1], points: 1 },
];
test('exam grading: mcq, true/false, short, multi-answer', () => {
  const g = gradeExam(Q, { q1: 1, q2: false, q3: ' libreville ', q4: [1, 0] });
  assert.deepEqual([g.score, g.max, g.percent], [6, 6, 100]);
  const h = gradeExam(Q, { q1: 0, q2: true, q3: 'Port-Gentil', q4: [0] });
  assert.deepEqual([h.score, h.percent], [0, 0]);
  assert.equal(gradeExam(Q, {}).score, 0);
  assert.equal(isCorrect(Q[1], 'false'), false);
});

test('proctoring summary weights events and never reads the offline flag as cheating', () => {
  assert.equal(proctorSummary([]).level, 'none');
  assert.equal(proctorSummary([{ kind: 'offline' }, { kind: 'offline' }]).level, 'none');
  assert.equal(proctorSummary([{ kind: 'window_blur' }]).level, 'low');
  assert.equal(proctorSummary([{ kind: 'tab_hidden' }, { kind: 'copy' }, { kind: 'paste' }, { kind: 'fullscreen_exit' }, { kind: 'tab_hidden' }]).level, 'high');
});

test('seeded shuffle is stable per seed and keeps every item', () => {
  const a = shuffleForAttempt([1, 2, 3, 4, 5, 6], 'x'); assert.deepEqual(a, shuffleForAttempt([1, 2, 3, 4, 5, 6], 'x')); assert.deepEqual([...a].sort(), [1, 2, 3, 4, 5, 6]);
});

test('course progress', () => { assert.equal(courseProgress(1, 3), 33); assert.equal(courseProgress(0, 0), 0); assert.equal(courseProgress(9, 3), 100); });
