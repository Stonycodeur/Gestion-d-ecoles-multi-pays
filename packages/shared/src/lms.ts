/** Pure rules of the learning platform (no I/O): plagiarism detection, automatic grading of online exams, e-proctoring summary. */

export const normalizeText = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

/** Set of word n-grams ("shingles") of a text; short texts fall back to single words. */
export function shingles(text: string, n = 3): Set<string> {
  const w = normalizeText(text).split(' ').filter(Boolean);
  const out = new Set<string>();
  if (w.length === 0) return out;
  if (w.length < n) { out.add(w.join(' ')); return out; }
  for (let i = 0; i <= w.length - n; i++) out.add(w.slice(i, i + n).join(' '));
  return out;
}

/** Share (0-100) of the shingles of `a` that also appear in `b`: how much of A is copied from B. */
export function containment(a: Set<string>, b: Set<string>): number {
  if (a.size === 0) return 0;
  let k = 0; for (const x of a) if (b.has(x)) k++;
  return Math.round((k / a.size) * 100);
}

export interface PlagiarismMatch { submission_id: string; student_id: string; similarity: number }
export interface PlagiarismResult { score: number; level: 'low' | 'medium' | 'high'; matches: PlagiarismMatch[] }
export const PLAGIARISM_MEDIUM = 40, PLAGIARISM_HIGH = 70;

/** Compares a text with the other submissions of the same assignment. Score = the highest similarity found; matches above 20 % are listed. Aid for the teacher, never a sanction. */
export function checkPlagiarism(text: string, others: { submission_id: string; student_id: string; content: string }[]): PlagiarismResult {
  const mine = shingles(text); const matches: PlagiarismMatch[] = [];
  for (const o of others) {
    const sim = containment(mine, shingles(o.content));
    if (sim > 20) matches.push({ submission_id: o.submission_id, student_id: o.student_id, similarity: sim });
  }
  matches.sort((x, y) => y.similarity - x.similarity);
  const score = matches[0]?.similarity ?? 0;
  return { score, level: score >= PLAGIARISM_HIGH ? 'high' : score >= PLAGIARISM_MEDIUM ? 'medium' : 'low', matches: matches.slice(0, 5) };
}

export type QuestionKind = 'mcq' | 'truefalse' | 'short';
export interface ExamQuestion { id: string; kind: QuestionKind; prompt: string; options: string[]; answer: unknown; points: number }

/** mcq: answer = index or list of indexes; truefalse: boolean; short: accepted string or list of strings (accents and case ignored). */
export function isCorrect(q: Pick<ExamQuestion, 'kind' | 'answer'>, given: unknown): boolean {
  if (given === undefined || given === null) return false;
  if (q.kind === 'truefalse') return typeof given === 'boolean' && given === q.answer;
  if (q.kind === 'mcq') {
    const want = (Array.isArray(q.answer) ? q.answer : [q.answer]).map(Number).sort();
    const got = (Array.isArray(given) ? given : [given]).map(Number).sort();
    return want.length === got.length && want.every((v, i) => Number.isInteger(v) && v === got[i]);
  }
  if (typeof given !== 'string') return false;
  const acc = (Array.isArray(q.answer) ? q.answer : [q.answer]).map((x) => normalizeText(String(x)));
  return acc.includes(normalizeText(given));
}

export interface GradedExam { score: number; max: number; percent: number; details: { question_id: string; correct: boolean; points: number }[] }
export function gradeExam(questions: ExamQuestion[], answers: Record<string, unknown>): GradedExam {
  let score = 0, max = 0; const details = [];
  for (const q of questions) {
    const ok = isCorrect(q, answers?.[q.id]); const pts = ok ? q.points : 0;
    score += pts; max += q.points; details.push({ question_id: q.id, correct: ok, points: pts });
  }
  return { score: Math.round(score * 100) / 100, max: Math.round(max * 100) / 100, percent: max > 0 ? Math.round((score / max) * 100) : 0, details };
}

export const PROCTOR_EVENTS = ['tab_hidden', 'window_blur', 'fullscreen_exit', 'copy', 'paste', 'context_menu', 'offline'] as const;
export type ProctorEvent = (typeof PROCTOR_EVENTS)[number];
const WEIGHT: Record<ProctorEvent, number> = { tab_hidden: 3, window_blur: 1, fullscreen_exit: 2, copy: 3, paste: 3, context_menu: 1, offline: 0 };
/** Integrity flags of an attempt. Informs the teacher; the exam is never cancelled automatically. */
export function proctorSummary(events: { kind: string }[]): { points: number; level: 'none' | 'low' | 'medium' | 'high'; counts: Record<string, number> } {
  const counts: Record<string, number> = {}; let points = 0;
  for (const e of events) { counts[e.kind] = (counts[e.kind] ?? 0) + 1; points += WEIGHT[e.kind as ProctorEvent] ?? 0; }
  return { points, level: points === 0 ? 'none' : points < 5 ? 'low' : points < 12 ? 'medium' : 'high', counts };
}

/** Deterministic shuffle (same attempt = same order after a reload). */
export function shuffleForAttempt<T>(items: T[], seed: string): T[] {
  let h = 2166136261; for (const c of seed) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  const rnd = () => { h += 0x6d2b79f5; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const a = [...items]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** Share of the items of a course completed by a student, 0-100. */
export const courseProgress = (done: number, total: number): number => (total <= 0 ? 0 : Math.min(100, Math.round((done / total) * 100)));
