import { BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { can, seatsLeft, validateFormation, validateInfoRequest, type Principal } from '@ecolemanager/shared';
import { TenantDb, type Q } from '../pedagogy/tenant-db.service';
import { mapDbError, uuid } from '../pedagogy/validate';
import { ModulesService } from '../modules/modules.service';
import { NotificationService } from '../comms/notification.service';
import { AuditService } from '../core/audit.service';
import { sharedPool } from '../core/shared-pool';

const MODULE = 'module-visitor';

/** Formations a school offers (public catalogue with seats left) and the admission information requests visitors send about them. */
@Injectable()
export class FormationsService {
  private ready = new Set<string>();
  private hits = new Map<string, number[]>();
  constructor(private readonly db: TenantDb, private readonly modules: ModulesService, private readonly notif: NotificationService, private readonly audit: AuditService) {}

  private async ensure(slug: string) {
    if (this.ready.has(slug)) return;
    await sharedPool()!.query('SELECT provision_formations($1)', [slug]);
    this.ready.add(slug);
  }
  /** Makes sure the formation tables (and the formation column of applications) exist for this school. */
  prepare(slug: string) { return this.ensure(slug); }
  private tx<T>(slug: string, fn: (q: Q) => Promise<T>): Promise<T> { return this.ensure(slug).then(() => this.db.run(slug, (q) => fn(q))).catch((e) => mapDbError(e)); }
  private authorize(p: Principal, slug: string) { const d = can(p, 'applications:manage', { tenantId: slug }); if (!d.allowed) throw new ForbiddenException(d.reason); }
  private open(slug: string) { if (!this.modules.registry.isEnabled(slug, MODULE)) throw new NotFoundException('public space is not available'); }
  private throttle(key: string) {
    const limit = Number(process.env.PUBLIC_FORM_LIMIT ?? 10), now = Date.now();
    const recent = (this.hits.get(key) ?? []).filter((t) => now - t < 3600_000);
    if (recent.length >= limit) throw new HttpException('too many requests, try again later', 429);
    recent.push(now); this.hits.set(key, recent);
  }
  private static SELECT = `SELECT f.id, f.code, f.title, f.level, f.duration_months, f.description, f.tuition_minor, f.currency, f.seats, f.start_date::text AS start_date, f.is_open,
    (SELECT count(*)::int FROM visitor_applications a WHERE a.formation_id = f.id AND a.status = 'accepted') AS accepted FROM formations f`;
  private shape = (r: any) => { const { accepted, ...f } = r; return { ...f, seats_left: seatsLeft(r.seats, accepted ?? 0) }; };

  // ---- public ------------------------------------------------------------------------------------------------------------
  async catalogue(slug: string) { this.open(slug); return (await this.tx(slug, (q) => q(`${FormationsService.SELECT} WHERE f.is_open ORDER BY f.start_date NULLS LAST, f.title`))).map(this.shape); }

  /** The formation an application or request refers to: it must exist and be open; a full formation refuses new applications. */
  async assertApplicable(slug: string, id: string, forApplication: boolean) {
    const f = (await this.tx(slug, (q) => q(`${FormationsService.SELECT} WHERE f.id = $1`, [uuid(id, 'formation_id')])))[0];
    if (!f || !f.is_open) throw new BadRequestException('formation is not open');
    if (forApplication && seatsLeft(f.seats, f.accepted) === 0) throw new ConflictException('formation is full');
    return f;
  }

  async infoRequest(slug: string, ip: string, b: any) {
    this.open(slug); this.throttle(`${slug}|info|${ip}`);
    const v = validateInfoRequest(b ?? {});
    if (!v.ok) { if (v.spam) return { received: true }; throw new BadRequestException({ message: 'invalid request', errors: v.errors }); }   // honeypot: silently accepted, nothing stored
    let title = '';
    if (v.data.formation_id) title = (await this.assertApplicable(slug, v.data.formation_id, false)).title;
    const row = await this.tx(slug, async (q) => (await q('INSERT INTO info_requests(formation_id, name, email, phone, message) VALUES ($1,$2,$3,$4,$5) RETURNING id',
      [v.data.formation_id, v.data.name, v.data.email, v.data.phone, v.data.message]))[0]);
    await this.notif.notifyAll(slug, 'application.received', { text: `${v.data.name}${title ? ` — ${title}` : ''}` }, { info_request_id: row.id }, ['tenant_super_admin', 'admin', 'head']);
    return { received: true, reference: row.id };
  }

  // ---- school staff ------------------------------------------------------------------------------------------------------
  async list(slug: string, p: Principal) { this.authorize(p, slug); return (await this.tx(slug, (q) => q(`${FormationsService.SELECT} ORDER BY f.created_at DESC`))).map(this.shape); }
  async create(slug: string, p: Principal, b: any) {
    this.authorize(p, slug); const v = validateFormation(b ?? {}); if (!v.ok) throw new BadRequestException({ message: 'invalid formation', errors: v.errors });
    const d = v.data;
    const row = await this.tx(slug, async (q) => (await q(`INSERT INTO formations(code, title, level, duration_months, description, tuition_minor, currency, seats, start_date, is_open, created_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`, [d.code, d.title, d.level, d.duration_months, d.description, d.tuition_minor, d.currency, d.seats, d.start_date, d.is_open, p.id]))[0]);
    await this.audit.log({ actorId: p.id, tenant: slug, action: 'formation.create', entity: 'formation', entityId: row.id, details: { code: d.code } });
    return this.one(slug, row.id);
  }
  async update(slug: string, p: Principal, id: string, b: any) {
    this.authorize(p, slug); const v = validateFormation(b ?? {}); if (!v.ok) throw new BadRequestException({ message: 'invalid formation', errors: v.errors });
    const d = v.data;
    const n = await this.tx(slug, (q) => q(`UPDATE formations SET code=$2, title=$3, level=$4, duration_months=$5, description=$6, tuition_minor=$7, currency=$8, seats=$9, start_date=$10, is_open=$11, updated_at=NOW()
      WHERE id=$1 RETURNING id`, [uuid(id, 'id'), d.code, d.title, d.level, d.duration_months, d.description, d.tuition_minor, d.currency, d.seats, d.start_date, d.is_open]));
    if (!n.length) throw new NotFoundException('unknown formation');
    await this.audit.log({ actorId: p.id, tenant: slug, action: 'formation.update', entity: 'formation', entityId: id });
    return this.one(slug, id);
  }
  async remove(slug: string, p: Principal, id: string) {
    this.authorize(p, slug);
    const n = await this.tx(slug, (q) => q('DELETE FROM formations WHERE id = $1 RETURNING id', [uuid(id, 'id')]));
    if (!n.length) throw new NotFoundException('unknown formation');
    await this.audit.log({ actorId: p.id, tenant: slug, action: 'formation.delete', entity: 'formation', entityId: id });
    return { deleted: true };
  }
  private async one(slug: string, id: string) { return this.shape((await this.tx(slug, (q) => q(`${FormationsService.SELECT} WHERE f.id = $1`, [id])))[0]); }

  async infoRequests(slug: string, p: Principal, status?: string) {
    this.authorize(p, slug); if (status && !['new', 'handled'].includes(status)) throw new BadRequestException('status must be new or handled');
    return this.tx(slug, (q) => q(`SELECT r.id, r.name, r.email, r.phone, r.message, r.status, r.created_at, r.handled_at, f.title AS formation FROM info_requests r LEFT JOIN formations f ON f.id = r.formation_id
      WHERE ($1::text IS NULL OR r.status = $1) ORDER BY r.created_at DESC LIMIT 500`, [status ?? null]));
  }
  async handle(slug: string, p: Principal, id: string) {
    this.authorize(p, slug);
    const r = await this.tx(slug, (q) => q("UPDATE info_requests SET status='handled', handled_by=$2, handled_at=NOW() WHERE id=$1 AND status='new' RETURNING id", [uuid(id, 'id'), p.id]));
    if (!r.length) throw new NotFoundException('unknown or already handled request');
    await this.audit.log({ actorId: p.id, tenant: slug, action: 'info_request.handle', entity: 'info_request', entityId: id });
    return { handled: true };
  }
}
