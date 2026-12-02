import { GamificationService } from '../gamification/gamification.service';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { can, checkPlagiarism, courseProgress, gradeExam, proctorSummary, PROCTOR_EVENTS, shuffleForAttempt, type ExamQuestion, type Principal } from '@ecolemanager/shared';
import { TenantDb, type Q } from '../pedagogy/tenant-db.service';
import { mapDbError, num, optStr, str, uuid } from '../pedagogy/validate';
import { AuditService } from '../core/audit.service';
import { ModulesService } from '../modules/modules.service';
import { NotificationService } from '../comms/notification.service';
import { sharedPool } from '../core/shared-pool';

export const LMS_MODULE = 'module-lms';
const LEARNERS = ['student', 'guardian'];
const isLearner = (p: Principal) => !p.isRoot && p.roles.length > 0 && p.roles.every((r) => LEARNERS.includes(r));
const isTeacher = (p: Principal) => !p.isRoot && p.roles.length > 0 && p.roles.every((r) => r === 'teacher');
const ts = (v: unknown, name: string): string => { if (typeof v !== 'string' || Number.isNaN(Date.parse(v))) throw new BadRequestException(`${name} must be a date and time`); return new Date(v).toISOString(); };
const optUuid = (v: unknown, name: string) => (v === undefined || v === null || v === '' ? null : uuid(v, name));
const url = (v: unknown, name: string): string | null => { const s = optStr(v, name, 500); if (s && !/^https?:\/\//i.test(s)) throw new BadRequestException(`${name} must start with http:// or https://`); return s; };
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
const oneOf = <T extends string>(v: unknown, set: readonly T[], name: string, d?: T): T => { if ((v === undefined || v === null) && d) return d; if (typeof v !== 'string' || !set.includes(v as T)) throw new BadRequestException(`${name}: one of ${set.join(', ')}`); return v as T; };

/** Learning platform: structured courses and progress, virtual classes, homework with plagiarism check, question bank and proctored exams. */
@Injectable()
export class LmsService {
  private ready = new Set<string>();
  constructor(private readonly db: TenantDb, private readonly modules: ModulesService, private readonly audit: AuditService, private readonly notif: NotificationService, private readonly game: GamificationService) {}

  private async ensure(slug: string) {
    if (this.ready.has(slug)) return;
    await sharedPool()!.query('SELECT provision_lms($1)', [slug]);
    this.ready.add(slug);
  }
  private tx<T>(slug: string, fn: (q: Q) => Promise<T>): Promise<T> { return this.ensure(slug).then(() => this.db.run(slug, (q) => fn(q))).catch((e) => mapDbError(e)); }
  private guard(slug: string, p: Principal, perm: string) {
    if (!this.modules.registry.isEnabled(slug, LMS_MODULE)) throw new ForbiddenException('online learning module is not enabled for this school');
    const d = can(p, perm, { tenantId: slug }); if (!d.allowed) throw new ForbiddenException(d.reason);
  }
  /** Student ids of the caller (own record, or the children of a guardian). */
  private kids(p: Principal): string[] { return [...new Set([...(p.roles.includes('student') && p.studentId ? [p.studentId] : []), ...(p.roles.includes('guardian') ? (p.childIds ?? []) : [])])]; }
  private async classesOf(q: Q, p: Principal): Promise<string[]> {
    const ids = this.kids(p); if (!ids.length) return [];
    return (await q('SELECT DISTINCT class_id FROM students WHERE id = ANY($1::uuid[]) AND class_id IS NOT NULL', [ids])).map((r: any) => r.class_id);
  }
  private teacherClass(p: Principal, classId: string | null) { if (classId && isTeacher(p) && p.classIds && !p.classIds.includes(classId)) throw new ForbiddenException('not your class'); }
  /** Only a student (not a guardian) learns: progress, homework and exams belong to the student. */
  private me(p: Principal): string { if (!p.roles.includes('student') || !p.studentId) throw new ForbiddenException('only a student does this'); return p.studentId; }
  private async audited(slug: string, p: Principal, action: string, entity: string, id?: string, details?: Record<string, unknown>) { await this.audit.log({ actorId: p.id, tenant: slug, action: `lms.${action}`, entity, entityId: id, details }); }
  private studentName = async (q: Q, id: string) => { const r = (await q('SELECT first_name, last_name FROM students WHERE id = $1', [id]))[0]; return r ? `${r.last_name} ${r.first_name}` : ''; };

  // ---------------------------------------------------------------- courses
  async listCourses(slug: string, p: Principal) {
    this.guard(slug, p, 'lms:read');
    return this.tx(slug, async (q) => {
      const learner = isLearner(p); const classes = learner ? await this.classesOf(q, p) : []; const sid = learner ? this.kids(p)[0] ?? null : null;
      const rows = await q(`SELECT c.*, (SELECT COUNT(*)::int FROM course_items i WHERE i.course_id = c.id) AS items_count,
        (SELECT COUNT(*)::int FROM course_progress g JOIN course_items i ON i.id = g.item_id WHERE i.course_id = c.id AND g.student_id = $1::uuid) AS done_count
        FROM courses c ${learner ? 'WHERE c.published AND (c.class_id IS NULL OR c.class_id = ANY($2::uuid[]))' : ''} ORDER BY c.created_at DESC`, learner ? [sid, classes] : [null, []]);
      return rows.map((r: any) => ({ ...r, progress: courseProgress(r.done_count, r.items_count) }));
    });
  }
  async createCourse(slug: string, p: Principal, b: any) {
    this.guard(slug, p, 'lms:write');
    const classId = optUuid(b?.class_id, 'class_id'); this.teacherClass(p, classId);
    const row = await this.tx(slug, async (q) => {
      if (classId && !(await q('SELECT 1 FROM classes WHERE id = $1', [classId])).length) throw new NotFoundException('class not found');
      return (await q('INSERT INTO courses(title, description, subject, class_id, published, created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *', [str(b?.title, 'title', 200), optStr(b?.description, 'description', 4000), optStr(b?.subject, 'subject', 80), classId, bool(b?.published, false), p.id]))[0];
    });
    await this.audited(slug, p, 'course.create', 'courses', row.id); return row;
  }
  async updateCourse(slug: string, p: Principal, id: string, b: any) {
    this.guard(slug, p, 'lms:write'); uuid(id, 'id');
    const row = await this.tx(slug, async (q) => {
      const cur = (await q('SELECT * FROM courses WHERE id = $1', [id]))[0]; if (!cur) throw new NotFoundException('course not found'); this.teacherClass(p, cur.class_id);
      const classId = b?.class_id === undefined ? cur.class_id : optUuid(b.class_id, 'class_id'); this.teacherClass(p, classId);
      return (await q('UPDATE courses SET title=$2, description=$3, subject=$4, class_id=$5, published=$6 WHERE id=$1 RETURNING *', [id,
        b?.title === undefined ? cur.title : str(b.title, 'title', 200), b?.description === undefined ? cur.description : optStr(b.description, 'description', 4000),
        b?.subject === undefined ? cur.subject : optStr(b.subject, 'subject', 80), classId, bool(b?.published, cur.published)]))[0];
    });
    await this.audited(slug, p, 'course.update', 'courses', id); return row;
  }
  async deleteCourse(slug: string, p: Principal, id: string) {
    this.guard(slug, p, 'lms:write'); uuid(id, 'id');
    await this.tx(slug, async (q) => { const cur = (await q('SELECT class_id FROM courses WHERE id = $1', [id]))[0]; if (!cur) throw new NotFoundException('course not found'); this.teacherClass(p, cur.class_id); await q('DELETE FROM courses WHERE id = $1', [id]); });
    await this.audited(slug, p, 'course.delete', 'courses', id); return { deleted: id };
  }
  async getCourse(slug: string, p: Principal, id: string) {
    this.guard(slug, p, 'lms:read'); uuid(id, 'id');
    return this.tx(slug, async (q) => {
      const c = (await q('SELECT * FROM courses WHERE id = $1', [id]))[0]; if (!c) throw new NotFoundException('course not found');
      let done: string[] = [];
      if (isLearner(p)) {
        const classes = await this.classesOf(q, p);
        if (!c.published || (c.class_id && !classes.includes(c.class_id))) throw new NotFoundException('course not found');
        done = (await q('SELECT g.item_id FROM course_progress g JOIN course_items i ON i.id = g.item_id WHERE i.course_id = $1 AND g.student_id = $2::uuid', [id, this.kids(p)[0] ?? null])).map((r: any) => r.item_id);
      }
      const items = await q('SELECT * FROM course_items WHERE course_id = $1 ORDER BY position, created_at', [id]);
      return { ...c, items: items.map((i: any) => ({ ...i, done: done.includes(i.id) })), progress: courseProgress(done.length, items.length) };
    });
  }
  async addItem(slug: string, p: Principal, courseId: string, b: any) {
    this.guard(slug, p, 'lms:write'); uuid(courseId, 'course_id');
    const row = await this.tx(slug, async (q) => {
      const c = (await q('SELECT class_id FROM courses WHERE id = $1', [courseId]))[0]; if (!c) throw new NotFoundException('course not found'); this.teacherClass(p, c.class_id);
      const pos = b?.position === undefined ? Number((await q('SELECT COALESCE(MAX(position), -1) + 1 AS n FROM course_items WHERE course_id = $1', [courseId]))[0].n) : Math.round(num(b.position, 'position', 0, 100000));
      return (await q('INSERT INTO course_items(course_id, section, kind, title, content, url, position) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *', [courseId, optStr(b?.section, 'section', 80) ?? 'Général',
        oneOf(b?.kind, ['lesson', 'video', 'file', 'link', 'quiz'] as const, 'kind', 'lesson'), str(b?.title, 'title', 200), optStr(b?.content, 'content', 20000), url(b?.url, 'url'), pos]))[0];
    });
    await this.audited(slug, p, 'item.create', 'course_items', row.id); return row;
  }
  async updateItem(slug: string, p: Principal, id: string, b: any) {
    this.guard(slug, p, 'lms:write'); uuid(id, 'id');
    const row = await this.tx(slug, async (q) => {
      const cur = (await q('SELECT i.*, c.class_id FROM course_items i JOIN courses c ON c.id = i.course_id WHERE i.id = $1', [id]))[0]; if (!cur) throw new NotFoundException('item not found'); this.teacherClass(p, cur.class_id);
      return (await q('UPDATE course_items SET section=$2, kind=$3, title=$4, content=$5, url=$6, position=$7 WHERE id=$1 RETURNING *', [id,
        b?.section === undefined ? cur.section : optStr(b.section, 'section', 80) ?? 'Général', oneOf(b?.kind, ['lesson', 'video', 'file', 'link', 'quiz'] as const, 'kind', cur.kind),
        b?.title === undefined ? cur.title : str(b.title, 'title', 200), b?.content === undefined ? cur.content : optStr(b.content, 'content', 20000),
        b?.url === undefined ? cur.url : url(b.url, 'url'), b?.position === undefined ? cur.position : Math.round(num(b.position, 'position', 0, 100000))]))[0];
    });
    await this.audited(slug, p, 'item.update', 'course_items', id); return row;
  }
  async deleteItem(slug: string, p: Principal, id: string) {
    this.guard(slug, p, 'lms:write'); uuid(id, 'id');
    await this.tx(slug, async (q) => { const cur = (await q('SELECT c.class_id FROM course_items i JOIN courses c ON c.id = i.course_id WHERE i.id = $1', [id]))[0]; if (!cur) throw new NotFoundException('item not found'); this.teacherClass(p, cur.class_id); await q('DELETE FROM course_items WHERE id = $1', [id]); });
    await this.audited(slug, p, 'item.delete', 'course_items', id); return { deleted: id };
  }
  /** A student marks an item as done; returns the new progress of the course. */
  async completeItem(slug: string, p: Principal, itemId: string) {
    this.guard(slug, p, 'lms:learn'); uuid(itemId, 'id'); const sid = this.me(p);
    return this.tx(slug, async (q) => {
      const it = (await q('SELECT i.course_id, c.published, c.class_id FROM course_items i JOIN courses c ON c.id = i.course_id WHERE i.id = $1', [itemId]))[0];
      if (!it || !it.published || (it.class_id && !(await this.classesOf(q, p)).includes(it.class_id))) throw new NotFoundException('item not found');
      await q('INSERT INTO course_progress(student_id, item_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [sid, itemId]);
      const r = (await q('SELECT (SELECT COUNT(*)::int FROM course_items WHERE course_id = $1) AS total, (SELECT COUNT(*)::int FROM course_progress g JOIN course_items i ON i.id = g.item_id WHERE i.course_id = $1 AND g.student_id = $2) AS done', [it.course_id, sid]))[0];
      return { course_id: it.course_id, done: r.done, total: r.total, progress: courseProgress(r.done, r.total) };
    });
  }
  /** Teacher view: completion of every student of the course class. */
  async courseStudents(slug: string, p: Principal, courseId: string) {
    this.guard(slug, p, 'lms:write'); uuid(courseId, 'id');
    return this.tx(slug, async (q) => {
      const c = (await q('SELECT class_id FROM courses WHERE id = $1', [courseId]))[0]; if (!c) throw new NotFoundException('course not found'); this.teacherClass(p, c.class_id);
      const total = Number((await q('SELECT COUNT(*)::int AS n FROM course_items WHERE course_id = $1', [courseId]))[0].n);
      const rows = await q(`SELECT s.id, s.first_name, s.last_name, (SELECT COUNT(*)::int FROM course_progress g JOIN course_items i ON i.id = g.item_id WHERE i.course_id = $1 AND g.student_id = s.id) AS done
        FROM students s WHERE ($2::uuid IS NULL OR s.class_id = $2::uuid) ORDER BY s.last_name, s.first_name`, [courseId, c.class_id]);
      return rows.map((r: any) => ({ student_id: r.id, name: `${r.last_name} ${r.first_name}`, done: r.done, total, progress: courseProgress(r.done, total) }));
    });
  }

  // --------------------------------------------------------- virtual classes
  async listVirtual(slug: string, p: Principal) {
    this.guard(slug, p, 'lms:read');
    return this.tx(slug, async (q) => { const l = isLearner(p);
      return q(`SELECT v.*, c.name AS class_name FROM virtual_classes v JOIN classes c ON c.id = v.class_id ${l ? 'WHERE v.class_id = ANY($1::uuid[])' : ''} ORDER BY v.starts_at DESC LIMIT 200`, l ? [await this.classesOf(q, p)] : []); });
  }
  async createVirtual(slug: string, p: Principal, b: any) {
    this.guard(slug, p, 'lms:write'); const classId = uuid(b?.class_id, 'class_id'); this.teacherClass(p, classId);
    const room = url(b?.room_url, 'room_url') ?? `https://meet.jit.si/em-${slug}-${randomUUID().slice(0, 12)}`;
    const row = await this.tx(slug, async (q) => {
      if (!(await q('SELECT 1 FROM classes WHERE id = $1', [classId])).length) throw new NotFoundException('class not found');
      return (await q('INSERT INTO virtual_classes(class_id, course_id, title, starts_at, duration_min, room_url, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *',
        [classId, optUuid(b?.course_id, 'course_id'), str(b?.title, 'title', 200), ts(b?.starts_at, 'starts_at'), Math.round(num(b?.duration_min ?? 60, 'duration_min', 5, 480)), room, p.id]))[0];
    });
    await this.audited(slug, p, 'virtual.create', 'virtual_classes', row.id);
    await this.tx(slug, async (q) => { const fam = (await q('SELECT id FROM students WHERE class_id = $1', [classId])).map((r: any) => r.id as string); return fam; })
      .then((ids) => Promise.all(ids.map((sid) => this.notif.notifyFamily(slug, sid, 'schedule.published')))).catch(() => undefined);
    return row;
  }
  async deleteVirtual(slug: string, p: Principal, id: string) {
    this.guard(slug, p, 'lms:write'); uuid(id, 'id');
    await this.tx(slug, async (q) => { const v = (await q('SELECT class_id FROM virtual_classes WHERE id = $1', [id]))[0]; if (!v) throw new NotFoundException('session not found'); this.teacherClass(p, v.class_id); await q('DELETE FROM virtual_classes WHERE id = $1', [id]); });
    await this.audited(slug, p, 'virtual.delete', 'virtual_classes', id); return { deleted: id };
  }

  // -------------------------------------------------------------- assignments
  async listAssignments(slug: string, p: Principal) {
    this.guard(slug, p, 'lms:read');
    return this.tx(slug, async (q) => {
      if (isLearner(p)) {
        return q(`SELECT a.id, a.class_id, a.course_id, a.title, a.instructions, a.due_at, a.max_score, a.allow_late, c.name AS class_name,
          s.id AS submission_id, s.submitted_at, s.late, s.score, s.feedback FROM assignments a JOIN classes c ON c.id = a.class_id
          LEFT JOIN submissions s ON s.assignment_id = a.id AND s.student_id = $2::uuid WHERE a.class_id = ANY($1::uuid[]) ORDER BY a.due_at DESC`, [await this.classesOf(q, p), this.kids(p)[0] ?? null]);
      }
      return q(`SELECT a.*, c.name AS class_name, (SELECT COUNT(*)::int FROM submissions s WHERE s.assignment_id = a.id) AS submissions_count,
        (SELECT COUNT(*)::int FROM submissions s WHERE s.assignment_id = a.id AND s.plagiarism_score >= 70) AS flagged_count FROM assignments a JOIN classes c ON c.id = a.class_id ORDER BY a.due_at DESC`);
    });
  }
  async createAssignment(slug: string, p: Principal, b: any) {
    this.guard(slug, p, 'lms:write'); const classId = uuid(b?.class_id, 'class_id'); this.teacherClass(p, classId);
    const row = await this.tx(slug, async (q) => {
      if (!(await q('SELECT 1 FROM classes WHERE id = $1', [classId])).length) throw new NotFoundException('class not found');
      return (await q('INSERT INTO assignments(class_id, course_id, title, instructions, due_at, max_score, allow_late, plagiarism_check, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *',
        [classId, optUuid(b?.course_id, 'course_id'), str(b?.title, 'title', 200), optStr(b?.instructions, 'instructions', 8000), ts(b?.due_at, 'due_at'), num(b?.max_score ?? 20, 'max_score', 1, 1000), bool(b?.allow_late, false), bool(b?.plagiarism_check, true), p.id]))[0];
    });
    await this.audited(slug, p, 'assignment.create', 'assignments', row.id);
    await this.tx(slug, async (q) => (await q('SELECT id FROM students WHERE class_id = $1', [classId])).map((r: any) => r.id as string))
      .then((ids) => Promise.all(ids.map((sid) => this.notif.notifyFamily(slug, sid, 'schedule.substitution', { text: `${row.title}` })))).catch(() => undefined);
    return row;
  }
  async deleteAssignment(slug: string, p: Principal, id: string) {
    this.guard(slug, p, 'lms:write'); uuid(id, 'id');
    await this.tx(slug, async (q) => { const a = (await q('SELECT class_id FROM assignments WHERE id = $1', [id]))[0]; if (!a) throw new NotFoundException('assignment not found'); this.teacherClass(p, a.class_id); await q('DELETE FROM assignments WHERE id = $1', [id]); });
    await this.audited(slug, p, 'assignment.delete', 'assignments', id); return { deleted: id };
  }
  /** A student hands in (or replaces, until graded) a homework; the text is compared with the other submissions of the assignment. */
  async submit(slug: string, p: Principal, assignmentId: string, b: any) {
    this.guard(slug, p, 'lms:learn'); uuid(assignmentId, 'id'); const sid = this.me(p); const content = str(b?.content, 'content', 50000);
    const row = await this.tx(slug, async (q) => {
      const a = (await q('SELECT * FROM assignments WHERE id = $1', [assignmentId]))[0]; if (!a) throw new NotFoundException('assignment not found');
      if (!(await this.classesOf(q, p)).includes(a.class_id)) throw new ForbiddenException('this homework is not for your class');
      const late = Date.now() > new Date(a.due_at).getTime(); if (late && !a.allow_late) throw new ConflictException('the deadline has passed');
      const prev = (await q('SELECT id, score FROM submissions WHERE assignment_id = $1 AND student_id = $2', [assignmentId, sid]))[0];
      if (prev?.score !== null && prev?.score !== undefined) throw new ConflictException('already graded: it can no longer be replaced');
      let score: number | null = null; let matches: unknown[] = [];
      if (a.plagiarism_check) {
        const others = await q('SELECT id AS submission_id, student_id, content FROM submissions WHERE assignment_id = $1 AND student_id <> $2', [assignmentId, sid]);
        const r = checkPlagiarism(content, others); score = r.score; matches = r.matches;
      }
      return (await q(`INSERT INTO submissions(assignment_id, student_id, content, late, plagiarism_score, plagiarism_matches) VALUES ($1,$2,$3,$4,$5,$6)
        ON CONFLICT (assignment_id, student_id) DO UPDATE SET content = EXCLUDED.content, submitted_at = NOW(), late = EXCLUDED.late, plagiarism_score = EXCLUDED.plagiarism_score, plagiarism_matches = EXCLUDED.plagiarism_matches
        RETURNING id, assignment_id, submitted_at, late`, [assignmentId, sid, content, late, score, JSON.stringify(matches)]))[0];
    });
    await this.audited(slug, p, 'assignment.submit', 'submissions', row.id); return row;
  }
  async submissions(slug: string, p: Principal, assignmentId: string) {
    this.guard(slug, p, 'lms:read'); uuid(assignmentId, 'id');
    return this.tx(slug, async (q) => {
      const a = (await q('SELECT class_id, max_score FROM assignments WHERE id = $1', [assignmentId]))[0]; if (!a) throw new NotFoundException('assignment not found');
      if (isLearner(p)) {
        if (!(await this.classesOf(q, p)).includes(a.class_id)) throw new NotFoundException('assignment not found');
        return q('SELECT id, assignment_id, student_id, content, submitted_at, late, score, feedback FROM submissions WHERE assignment_id = $1 AND student_id = ANY($2::uuid[])', [assignmentId, this.kids(p)]);
      }
      this.teacherClass(p, a.class_id);
      return q(`SELECT s.*, st.first_name, st.last_name FROM submissions s JOIN students st ON st.id = s.student_id WHERE s.assignment_id = $1 ORDER BY s.plagiarism_score DESC NULLS LAST, st.last_name`, [assignmentId]);
    });
  }
  async grade(slug: string, p: Principal, submissionId: string, b: any) {
    this.guard(slug, p, 'lms:write'); uuid(submissionId, 'id');
    const out = await this.tx(slug, async (q) => {
      const s = (await q('SELECT s.id, s.student_id, a.class_id, a.max_score, a.title FROM submissions s JOIN assignments a ON a.id = s.assignment_id WHERE s.id = $1', [submissionId]))[0]; if (!s) throw new NotFoundException('submission not found'); this.teacherClass(p, s.class_id);
      const score = num(b?.score, 'score', 0, Number(s.max_score));
      const row = (await q('UPDATE submissions SET score = $2, feedback = $3, graded_by = $4, graded_at = NOW() WHERE id = $1 RETURNING id, score, feedback', [submissionId, score, optStr(b?.feedback, 'feedback', 4000), p.id]))[0];
      return { row, s, score };
    });
    await this.audited(slug, p, 'submission.grade', 'submissions', submissionId);
    await this.notif.notifyFamily(slug, out.s.student_id, 'grade.published', { subject: out.s.title, value: `${out.score}/${out.s.max_score}` });
    return out.row;
  }

  // ------------------------------------------------------------ question bank
  private question(b: any) {
    const kind = oneOf(b?.kind, ['mcq', 'truefalse', 'short'] as const, 'kind'); let options: string[] = []; let answer: unknown;
    if (kind === 'mcq') {
      if (!Array.isArray(b.options) || b.options.length < 2 || b.options.length > 8 || b.options.some((o: unknown) => typeof o !== 'string' || !o.trim() || o.length > 300)) throw new BadRequestException('options: 2 to 8 non-empty texts');
      options = b.options.map((o: string) => o.trim());
      const a = Array.isArray(b.answer) ? b.answer : [b.answer];
      if (!a.length || a.some((i: unknown) => !Number.isInteger(i) || (i as number) < 0 || (i as number) >= options.length) || new Set(a).size !== a.length) throw new BadRequestException('answer: valid option index (or list of indexes)');
      answer = Array.isArray(b.answer) ? a : a[0];
    } else if (kind === 'truefalse') { if (typeof b.answer !== 'boolean') throw new BadRequestException('answer: true or false'); answer = b.answer; }
    else {
      const a = Array.isArray(b.answer) ? b.answer : [b.answer];
      if (!a.length || a.length > 10 || a.some((x: unknown) => typeof x !== 'string' || !x.trim() || x.length > 200)) throw new BadRequestException('answer: accepted text (or list of texts)');
      answer = Array.isArray(b.answer) ? a.map((x: string) => x.trim()) : a[0].trim();
    }
    return { kind, options, answer };
  }
  async listQuestions(slug: string, p: Principal, f: Record<string, string | undefined>) {
    this.guard(slug, p, 'lms:write');
    return this.tx(slug, (q) => q(`SELECT * FROM question_bank WHERE ($1::text IS NULL OR subject = $1) AND ($2::text IS NULL OR level_code = $2) AND ($3::text IS NULL OR kind = $3) ORDER BY created_at DESC LIMIT 500`, [f.subject || null, f.level_code || null, f.kind || null]));
  }
  async createQuestion(slug: string, p: Principal, b: any) {
    this.guard(slug, p, 'lms:write'); const qq = this.question(b);
    const row = await this.tx(slug, async (q) => (await q('INSERT INTO question_bank(subject, level_code, kind, prompt, options, answer, points, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',
      [str(b?.subject, 'subject', 80), optStr(b?.level_code, 'level_code', 40), qq.kind, str(b?.prompt, 'prompt', 2000), JSON.stringify(qq.options), JSON.stringify(qq.answer), num(b?.points ?? 1, 'points', 0.25, 100), p.id]))[0]);
    await this.audited(slug, p, 'question.create', 'question_bank', row.id); return row;
  }
  async deleteQuestion(slug: string, p: Principal, id: string) {
    this.guard(slug, p, 'lms:write'); uuid(id, 'id');
    await this.tx(slug, async (q) => {
      if ((await q(`SELECT 1 FROM online_exams WHERE status <> 'draft' AND question_ids ? $1`, [id])).length) throw new ConflictException('this question is used by a published exam');
      if (!(await q('DELETE FROM question_bank WHERE id = $1 RETURNING id', [id])).length) throw new NotFoundException('question not found');
    });
    await this.audited(slug, p, 'question.delete', 'question_bank', id); return { deleted: id };
  }

  // -------------------------------------------------------------------- exams
  async listExams(slug: string, p: Principal) {
    this.guard(slug, p, 'lms:read');
    return this.tx(slug, async (q) => {
      if (isLearner(p)) {
        return q(`SELECT e.id, e.class_id, e.title, e.starts_at, e.duration_min, e.proctoring, e.status, jsonb_array_length(e.question_ids)::int AS questions,
          a.id AS attempt_id, a.submitted_at, a.score, a.max_score FROM online_exams e LEFT JOIN exam_attempts a ON a.exam_id = e.id AND a.student_id = $2::uuid
          WHERE e.status <> 'draft' AND e.class_id = ANY($1::uuid[]) ORDER BY e.starts_at DESC`, [await this.classesOf(q, p), this.kids(p)[0] ?? null]);
      }
      return q(`SELECT e.*, c.name AS class_name, jsonb_array_length(e.question_ids)::int AS questions, (SELECT COUNT(*)::int FROM exam_attempts a WHERE a.exam_id = e.id) AS attempts
        FROM online_exams e JOIN classes c ON c.id = e.class_id ORDER BY e.starts_at DESC`);
    });
  }
  async createExam(slug: string, p: Principal, b: any) {
    this.guard(slug, p, 'lms:write'); const classId = uuid(b?.class_id, 'class_id'); this.teacherClass(p, classId);
    if (!Array.isArray(b?.question_ids) || b.question_ids.length > 200) throw new BadRequestException('question_ids: list of question identifiers');
    const ids = [...new Set(b.question_ids.map((x: unknown) => uuid(x, 'question_ids')))] as string[];
    const row = await this.tx(slug, async (q) => {
      if (!(await q('SELECT 1 FROM classes WHERE id = $1', [classId])).length) throw new NotFoundException('class not found');
      if (ids.length && Number((await q('SELECT COUNT(*)::int AS n FROM question_bank WHERE id = ANY($1::uuid[])', [ids]))[0].n) !== ids.length) throw new NotFoundException('unknown question in the list');
      return (await q('INSERT INTO online_exams(class_id, title, starts_at, duration_min, question_ids, shuffle, proctoring, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',
        [classId, str(b?.title, 'title', 200), ts(b?.starts_at, 'starts_at'), Math.round(num(b?.duration_min ?? 60, 'duration_min', 5, 480)), JSON.stringify(ids), bool(b?.shuffle, true), bool(b?.proctoring, true), p.id]))[0];
    });
    await this.audited(slug, p, 'exam.create', 'online_exams', row.id); return row;
  }
  async setExamStatus(slug: string, p: Principal, id: string, status: 'published' | 'closed') {
    this.guard(slug, p, 'lms:write'); uuid(id, 'id');
    const row = await this.tx(slug, async (q) => {
      const e = (await q('SELECT * FROM online_exams WHERE id = $1', [id]))[0]; if (!e) throw new NotFoundException('exam not found'); this.teacherClass(p, e.class_id);
      if (status === 'published' && (e.status !== 'draft' || !e.question_ids.length)) throw new ConflictException('only a draft exam with at least one question can be published');
      if (status === 'closed' && e.status !== 'published') throw new ConflictException('only a published exam can be closed');
      return (await q('UPDATE online_exams SET status = $2 WHERE id = $1 RETURNING *', [id, status]))[0];
    });
    await this.audited(slug, p, `exam.${status}`, 'online_exams', id);
    if (status === 'published') await this.tx(slug, async (q) => (await q('SELECT id FROM students WHERE class_id = $1', [row.class_id])).map((r: any) => r.id as string))
      .then((ids) => Promise.all(ids.map((sid) => this.notif.notifyFamily(slug, sid, 'schedule.published')))).catch(() => undefined);
    return row;
  }
  async deleteExam(slug: string, p: Principal, id: string) {
    this.guard(slug, p, 'lms:write'); uuid(id, 'id');
    await this.tx(slug, async (q) => { const e = (await q('SELECT class_id, status FROM online_exams WHERE id = $1', [id]))[0]; if (!e) throw new NotFoundException('exam not found'); this.teacherClass(p, e.class_id); if (e.status !== 'draft') throw new ConflictException('only a draft exam can be deleted'); await q('DELETE FROM online_exams WHERE id = $1', [id]); });
    await this.audited(slug, p, 'exam.delete', 'online_exams', id); return { deleted: id };
  }
  /** Starts (or resumes) the attempt of the student. Questions are sent WITHOUT their answers, in a stable per-attempt order. */
  async start(slug: string, p: Principal, examId: string) {
    this.guard(slug, p, 'lms:learn'); uuid(examId, 'id'); const sid = this.me(p);
    return this.tx(slug, async (q) => {
      const e = (await q('SELECT * FROM online_exams WHERE id = $1', [examId]))[0]; if (!e || e.status !== 'published') throw new NotFoundException('exam not found');
      if (!(await this.classesOf(q, p)).includes(e.class_id)) throw new ForbiddenException('this exam is not for your class');
      const open = new Date(e.starts_at).getTime(), close = open + e.duration_min * 60000;
      let at = (await q('SELECT * FROM exam_attempts WHERE exam_id = $1 AND student_id = $2', [examId, sid]))[0];
      if (at?.submitted_at) throw new ConflictException('you already handed in this exam');
      if (!at) {
        if (Date.now() < open) throw new ConflictException('the exam has not started yet'); if (Date.now() > close) throw new ConflictException('the exam is over');
        at = (await q('INSERT INTO exam_attempts(exam_id, student_id) VALUES ($1,$2) RETURNING *', [examId, sid]))[0];
      }
      const deadline = Math.min(new Date(at.started_at).getTime() + e.duration_min * 60000, close);
      const qs = await q('SELECT id, kind, prompt, options, points FROM question_bank WHERE id = ANY($1::uuid[])', [e.question_ids]);
      const byId = new Map(qs.map((r: any) => [r.id, r])); const ordered = (e.question_ids as string[]).map((i) => byId.get(i)).filter(Boolean);
      return { attempt_id: at.id, exam_id: examId, title: e.title, proctoring: e.proctoring, deadline: new Date(deadline).toISOString(), answers: at.answers, questions: e.shuffle ? shuffleForAttempt(ordered, at.id) : ordered };
    });
  }
  async event(slug: string, p: Principal, attemptId: string, b: any) {
    this.guard(slug, p, 'lms:learn'); uuid(attemptId, 'id'); const sid = this.me(p); const kind = oneOf(b?.kind, PROCTOR_EVENTS, 'kind');
    return this.tx(slug, async (q) => {
      const a = (await q('SELECT a.id, a.submitted_at, e.proctoring FROM exam_attempts a JOIN online_exams e ON e.id = a.exam_id WHERE a.id = $1 AND a.student_id = $2', [attemptId, sid]))[0];
      if (!a) throw new NotFoundException('attempt not found'); if (a.submitted_at) throw new ConflictException('attempt already handed in'); if (!a.proctoring) return { recorded: false };
      if (Number((await q('SELECT COUNT(*)::int AS n FROM proctor_events WHERE attempt_id = $1', [attemptId]))[0].n) >= 500) return { recorded: false };
      await q('INSERT INTO proctor_events(attempt_id, kind) VALUES ($1,$2)', [attemptId, kind]); return { recorded: true };
    });
  }
  /** Hands in the attempt: automatic grading. After the deadline (+1 min of grace) the answers are ignored and the score is 0. */
  async finish(slug: string, p: Principal, attemptId: string, b: any) {
    this.guard(slug, p, 'lms:learn'); uuid(attemptId, 'id'); const sid = this.me(p);
    if (b?.answers !== undefined && (b.answers === null || typeof b.answers !== 'object' || Array.isArray(b.answers) || JSON.stringify(b.answers).length > 100000)) throw new BadRequestException('answers: object of answers by question');
    const out = await this.tx(slug, async (q) => {
      const a = (await q('SELECT a.*, e.question_ids, e.duration_min, e.starts_at, e.title FROM exam_attempts a JOIN online_exams e ON e.id = a.exam_id WHERE a.id = $1 AND a.student_id = $2', [attemptId, sid]))[0];
      if (!a) throw new NotFoundException('attempt not found'); if (a.submitted_at) throw new ConflictException('already handed in');
      const deadline = Math.min(new Date(a.started_at).getTime() + a.duration_min * 60000, new Date(a.starts_at).getTime() + a.duration_min * 60000);
      const late = Date.now() > deadline + 60000; const answers = late ? {} : (b?.answers ?? a.answers ?? {});
      const qs: ExamQuestion[] = (await q('SELECT id, kind, prompt, options, answer, points::float AS points FROM question_bank WHERE id = ANY($1::uuid[])', [a.question_ids])).map((r: any) => ({ ...r, points: Number(r.points) }));
      const g = gradeExam(qs, answers);
      await q('UPDATE exam_attempts SET submitted_at = NOW(), answers = $2, score = $3, max_score = $4 WHERE id = $1', [attemptId, JSON.stringify(answers), g.score, g.max]);
      return { score: g.score, max: g.max, percent: g.percent, late };
    });
    await this.audited(slug, p, 'exam.finish', 'exam_attempts', attemptId);
    // gamification and OAA are fed by the handed-in exam; a failure there never loses the student's result
    const gain = await this.game.recordOnlineExam(slug, sid, attemptId, out.percent).catch(() => null);
    return gain ? { ...out, xp: gain.xp, badges: gain.badges } : out;
  }
  async results(slug: string, p: Principal, examId: string) {
    this.guard(slug, p, 'lms:write'); uuid(examId, 'id');
    return this.tx(slug, async (q) => {
      const e = (await q('SELECT class_id, title, proctoring FROM online_exams WHERE id = $1', [examId]))[0]; if (!e) throw new NotFoundException('exam not found'); this.teacherClass(p, e.class_id);
      const rows = await q(`SELECT a.id, a.student_id, a.started_at, a.submitted_at, a.score, a.max_score FROM exam_attempts a JOIN students s ON s.id = a.student_id WHERE a.exam_id = $1 ORDER BY s.last_name, s.first_name`, [examId]);
      const out = [];
      for (const r of rows) {
        const ev = await q('SELECT kind FROM proctor_events WHERE attempt_id = $1', [r.id]);
        out.push({ ...r, name: await this.studentName(q, r.student_id), percent: r.max_score ? Math.round((Number(r.score) / Number(r.max_score)) * 100) : null, proctoring: e.proctoring ? proctorSummary(ev) : null });
      }
      return { exam: examId, title: e.title, results: out };
    });
  }
}
