import { BadRequestException, ForbiddenException, Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { can, type Principal } from '@ecolemanager/shared';
import { Pool } from 'pg';
import { TenantDb, type Q } from '../pedagogy/tenant-db.service';
import { mapDbError } from '../pedagogy/validate';
import { AuditService } from '../core/audit.service';
import { ModulesService } from '../modules/modules.service';
import { poolConfig } from '../core/db-config';
import { ENTITIES, MODULE, type Col, type Ent } from './life.config';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DIRECTION = ['admin', 'tenant_super_admin', 'country_super_admin', 'head'];
const isDirection = (p: Principal) => p.isRoot === true || p.roles.some((r) => DIRECTION.includes(r));
const onlyRoles = (p: Principal, set: string[]) => !p.isRoot && p.roles.length > 0 && p.roles.every((r) => set.includes(r));

/** Discipline, class councils, canteen, transport, library and infirmary. Reads and writes are built from the entity table in life.config.ts. */
@Injectable()
export class LifeService {
  private ready = new Set<string>(); private pool?: Pool;
  constructor(private readonly db: TenantDb, private readonly modules: ModulesService, private readonly audit: AuditService) {}

  /** Creates the school-life tables of the school once per process (idempotent SQL function, see 120_school_life.sql). */
  private async ensure(slug: string) {
    if (this.ready.has(slug)) return;
    this.pool ??= new Pool(poolConfig());
    await this.pool.query('SELECT provision_school_life($1)', [slug]);
    this.ready.add(slug);
  }
  private tx<T>(slug: string, fn: (q: Q) => Promise<T>): Promise<T> { return this.ensure(slug).then(() => this.db.run(slug, (q) => fn(q))).catch((e) => mapDbError(e)); }
  private ent(name: string): Ent { const e = ENTITIES[name]; if (!e) throw new NotFoundException('unknown school-life resource'); return e; }
  private enabled(slug: string) { if (!this.modules.registry.isEnabled(slug, MODULE)) throw new ForbiddenException('school-life module is not enabled for this school'); }
  private authorize(p: Principal, slug: string, perm: string) { const d = can(p, perm, { tenantId: slug }); if (!d.allowed) throw new ForbiddenException(d.reason); }

  private clean(c: Col, v: unknown): unknown {
    const bad = (m: string) => new BadRequestException(`${c.n}: ${m}`);
    switch (c.t) {
      case 'text': { if (typeof v !== 'string') throw bad('text expected'); const s = v.trim(); if (!s && c.req) throw bad('required'); if (s.length > (c.max ?? 500)) throw bad('too long'); if (c.en && !c.en.includes(s)) throw bad(`one of ${c.en.join(', ')}`); return s || null; }
      case 'uuid': if (typeof v !== 'string' || !UUID.test(v)) throw bad('invalid identifier'); return v;
      case 'date': if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) throw bad('date YYYY-MM-DD expected'); return v;
      case 'ts': if (typeof v !== 'string' || Number.isNaN(Date.parse(v))) throw bad('date and time expected'); return new Date(v).toISOString();
      case 'int': { const n = Number(v); if (!Number.isInteger(n) || n < (c.lo ?? -2147483648) || n > (c.hi ?? 2147483647)) throw bad(`integer between ${c.lo} and ${c.hi} expected`); return n; }
      case 'num': { const n = Number(v); if (!Number.isFinite(n) || n < (c.lo ?? 0) || n > (c.hi ?? 1e12)) throw bad('number out of range'); return n; }
      case 'bool': if (typeof v !== 'boolean') throw bad('true or false expected'); return v;
      case 'json': { if (v === null || typeof v !== 'object' || JSON.stringify(v).length > 4000) throw bad('list or object under 4000 characters expected'); return JSON.stringify(v); }
    }
  }
  private values(e: Ent, b: any, partial: boolean) {
    const out: Record<string, unknown> = {};
    for (const c of e.cols) {
      if (b?.[c.n] === undefined || (b[c.n] === null && !c.req)) { if (!partial && c.req) throw new BadRequestException(`${c.n}: required`); if (b?.[c.n] === null && partial) out[c.n] = null; continue; }
      out[c.n] = this.clean(c, b[c.n]);
    }
    return out;
  }

  /** Students and guardians see only their own (children's) rows; teachers see councils of their classes only. */
  private scope(p: Principal, e: Ent) {
    const own = onlyRoles(p, ['student', 'guardian']);
    const teacher = onlyRoles(p, ['teacher']);
    const ids = own ? [...new Set([...(p.roles.includes('student') && p.studentId ? [p.studentId] : []), ...(p.roles.includes('guardian') ? (p.childIds ?? []) : [])])] : null;
    if (own && !e.open && !e.student) throw new ForbiddenException('not available to students and guardians');
    if (teacher && !e.open && !e.classVia) throw new ForbiddenException('not available to teachers');
    return { own, ids, classes: teacher && e.classVia ? (p.classIds ?? []) : null };
  }

  async list(slug: string, p: Principal, name: string, f: Record<string, string | undefined>) {
    const e = this.ent(name); this.enabled(slug); this.authorize(p, slug, `${e.mod}:read`);
    const sc = this.scope(p, e); const where: string[] = []; const args: unknown[] = [];
    for (const k of e.filters) {
      const v = f[k]; if (v === undefined || v === '') continue;
      const col = e.cols.find((c) => c.n === k); if (col?.t === 'uuid' && !UUID.test(v)) throw new BadRequestException(`${k}: invalid identifier`);
      if (col?.t === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new BadRequestException(`${k}: invalid date`);
      args.push(col?.t === 'bool' ? v === 'true' : v); where.push(`${k} = $${args.length}`);
    }
    if (sc.own && e.student) {
      const asked = f.student_id; if (asked && !sc.ids!.includes(asked)) throw new ForbiddenException('not your child');
      args.push(asked ? [asked] : sc.ids); where.push(`student_id = ANY($${args.length}::uuid[])`);
      if (e.ownFilter) where.push(e.ownFilter);
    }
    if (sc.classes) {
      args.push(sc.classes);
      where.push(e.classVia === 'class_id' ? `class_id = ANY($${args.length}::uuid[])` : `council_id IN (SELECT id FROM class_councils WHERE class_id = ANY($${args.length}::uuid[]))`);
    }
    const limit = Math.min(Math.max(Number(f.limit) || 100, 1), 500); const offset = Math.max(Number(f.offset) || 0, 0);
    const cols = ['id', ...e.cols.map((c) => c.n), ...(e.stamp ? [e.stamp] : []), ...(e.table === 'discipline_incidents' ? ['decided_by'] : []), ...(e.table === 'class_councils' ? ['validated_by'] : [])];
    return this.tx(slug, (q) => q(`SELECT ${cols.join(', ')} FROM ${e.table} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY ${e.order} LIMIT ${limit} OFFSET ${offset}`, args));
  }

  async create(slug: string, p: Principal, name: string, b: any) {
    const e = this.ent(name); this.enabled(slug); this.authorize(p, slug, `${e.mod}:write`);
    const v = this.values(e, b, false);
    const reporterOnly = e.table === 'discipline_incidents' && onlyRoles(p, ['teacher']);
    if (e.table === 'discipline_incidents') {
      if (reporterOnly || !isDirection(p)) { v.status = 'open'; }
      if (reporterOnly) { if (v.kind === 'sanction') throw new ForbiddenException('only the direction or the education team records a sanction'); delete v.sanction_type; delete v.sanction_until; }
      if (v.status && v.status !== 'open') v.decided_by = p.id;
    }
    if (e.table === 'class_councils' && !isDirection(p)) throw new ForbiddenException('only the direction opens a class council');
    if (e.table === 'class_councils') v.status = 'draft';
    const row = await this.tx(slug, async (q) => {
      if (e.table === 'council_decisions') await this.councilOpen(q, String(v.council_id));
      if (e.table === 'library_loans') {
        const bk = (await q('SELECT copies, (SELECT COUNT(*) FROM library_loans WHERE book_id = b.id AND returned_on IS NULL)::int AS out FROM library_books b WHERE id = $1', [v.book_id]))[0];
        if (!bk) throw new NotFoundException('book not found'); if (bk.out >= bk.copies) throw new ConflictException('no copy available');
        if (v.loaned_on && v.due_on && String(v.due_on) < String(v.loaned_on)) throw new BadRequestException('due_on: before loaned_on');
      }
      if (e.table === 'transport_subscriptions') {
        const r = (await q('SELECT capacity, (SELECT COUNT(*) FROM transport_subscriptions WHERE route_id = r.id AND active)::int AS taken FROM transport_routes r WHERE id = $1', [v.route_id]))[0];
        if (!r) throw new NotFoundException('route not found'); if (r.capacity && r.taken >= r.capacity && v.active !== false) throw new ConflictException('route is full');
      }
      if (e.table === 'class_councils' && !(await q('SELECT 1 FROM classes WHERE id = $1', [v.class_id])).length) throw new NotFoundException('class not found');
      const cols = Object.keys(v); const vals: unknown[] = Object.values(v);
      if (e.stamp) { cols.push(e.stamp); vals.push(p.id); }
      return (await q(`INSERT INTO ${e.table}(${cols.join(', ')}) VALUES (${vals.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`, vals))[0];
    });
    await this.audit.log({ actorId: p.id, tenant: slug, action: `life.${name}.create`, entity: e.table, entityId: row.id });
    return row;
  }

  private async councilOpen(q: Q, id: string) {
    const c = (await q('SELECT status FROM class_councils WHERE id = $1', [id]))[0];
    if (!c) throw new NotFoundException('council not found'); if (c.status === 'validated') throw new ConflictException('this council is validated: decisions are closed');
  }

  async update(slug: string, p: Principal, name: string, id: string, b: any) {
    const e = this.ent(name); this.enabled(slug); this.authorize(p, slug, `${e.mod}:write`);
    if (!UUID.test(id)) throw new BadRequestException('invalid identifier');
    if (e.table === 'discipline_incidents' && onlyRoles(p, ['teacher'])) throw new ForbiddenException('a teacher reports; the direction decides');
    const v = this.values(e, b, true); delete v.student_id; delete v.class_id; delete v.book_id; delete v.council_id;
    if (!Object.keys(v).length) throw new BadRequestException('nothing to change');
    if (e.table === 'discipline_incidents' && (v.status === 'validated' || v.status === 'closed')) { if (!isDirection(p)) throw new ForbiddenException('only the direction validates a sanction'); v.decided_by = p.id; }
    if (e.table === 'class_councils' && v.status === 'validated') { if (!isDirection(p)) throw new ForbiddenException('only the direction validates a council'); v.validated_by = p.id; }
    const row = await this.tx(slug, async (q) => {
      if (e.table === 'council_decisions') { const d = (await q('SELECT council_id FROM council_decisions WHERE id = $1', [id]))[0]; if (!d) throw new NotFoundException('not found'); await this.councilOpen(q, d.council_id); }
      if (e.table === 'class_councils') { const c = (await q('SELECT status FROM class_councils WHERE id = $1', [id]))[0]; if (c?.status === 'validated' && !p.isRoot) throw new ConflictException('this council is validated'); }
      const keys = Object.keys(v);
      const r = (await q(`UPDATE ${e.table} SET ${keys.map((k, i) => `${k} = $${i + 1}`).join(', ')} WHERE id = $${keys.length + 1} RETURNING *`, [...Object.values(v), id]))[0];
      if (!r) throw new NotFoundException('not found'); return r;
    });
    await this.audit.log({ actorId: p.id, tenant: slug, action: `life.${name}.update`, entity: e.table, entityId: id, details: { fields: Object.keys(v) } });
    return row;
  }

  async remove(slug: string, p: Principal, name: string, id: string) {
    const e = this.ent(name); this.enabled(slug); this.authorize(p, slug, `${e.mod}:write`);
    if (!UUID.test(id)) throw new BadRequestException('invalid identifier');
    if (!isDirection(p) && (e.table === 'discipline_incidents' || e.table === 'class_councils')) throw new ForbiddenException('only the direction deletes this');
    if (e.table === 'discipline_incidents' && onlyRoles(p, ['teacher'])) throw new ForbiddenException('not allowed');
    await this.tx(slug, async (q) => {
      if (e.table === 'council_decisions') { const d = (await q('SELECT council_id FROM council_decisions WHERE id = $1', [id]))[0]; if (d) await this.councilOpen(q, d.council_id); }
      if (!(await q(`DELETE FROM ${e.table} WHERE id = $1 RETURNING id`, [id])).length) throw new NotFoundException('not found');
    });
    await this.audit.log({ actorId: p.id, tenant: slug, action: `life.${name}.delete`, entity: e.table, entityId: id });
    return { deleted: id };
  }
}
