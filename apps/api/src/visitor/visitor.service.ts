import { BrandingService } from '../branding/branding.service';
import { FormationsService } from './formations.service';
import { BadRequestException, ForbiddenException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { can, publicStat, sampleSite, successRate, validateApplication, type Principal } from '@ecolemanager/shared';
import { TenantDb, type Q } from '../pedagogy/tenant-db.service';
import { mapDbError, optStr, str, uuid } from '../pedagogy/validate';
import { ModulesService } from '../modules/modules.service';
import { NotificationService } from '../comms/notification.service';
import { AuditService } from '../core/audit.service';
import { PedagogyService } from '../pedagogy/pedagogy.service';
import { Adapters } from '../adapters/adapters';
import { randomUUID } from 'node:crypto';

/** Pictures and videos a school uploads for its public site (virtual tour). Any image or video type a browser can show is accepted. */
const EXT_BY_TYPE: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov', 'video/ogg': 'ogv', 'video/x-matroska': 'mkv', 'video/x-m4v': 'm4v', 'video/mpeg': 'mpg', 'video/3gpp': '3gp', 'video/x-msvideo': 'avi' };
const TYPE_BY_EXT = Object.fromEntries(Object.entries(EXT_BY_TYPE).map(([k, x]) => [x, k]));
export const SITE_MEDIA_FILE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]{2,6}$/;

export const VISITOR_MODULE = 'module-visitor';
const SITE_KEYS = ['hero', 'history', 'values', 'facilities', 'faculty', 'programs', 'contact_info', 'tour360', 'blocks', 'prefs', 'levels', 'results', 'news', 'enrol', 'tour'];
const BLOCK_PAGES = ['presentation', 'programs', 'results', 'news', 'contact', 'tour'];
const BLOCK_SLOTS = ['top', 'bottom', 'left', 'right'];
type Tenant = { id: string; slug: string; country: string; schoolType: string };

/** Public (unauthenticated) space: showcase, online enrolment, public news, contact form, statistics. Every public route is gated by the module flag and rate limited. */
@Injectable()
export class VisitorService {
  private hits = new Map<string, number[]>();
  constructor(private readonly db: TenantDb, private readonly modules: ModulesService, private readonly notif: NotificationService, private readonly audit: AuditService, private readonly pedagogy: PedagogyService, private readonly branding: BrandingService, private readonly formations: FormationsService, private readonly adapters: Adapters) {}
  private tx<T>(slug: string, fn: (q: Q, t: Tenant) => Promise<T>): Promise<T> { return this.db.run(slug, fn).catch((e) => mapDbError(e)); }
  private authorize(p: Principal, slug: string, perm: string) { const d = can(p, perm, { tenantId: slug }); if (!d.allowed) throw new ForbiddenException(d.reason); }
  private open(slug: string) { if (!this.modules.registry.isEnabled(slug, VISITOR_MODULE)) throw new NotFoundException('public space is not available'); }
  private throttle(key: string) {
    const limit = Number(process.env.PUBLIC_FORM_LIMIT ?? 10), now = Date.now();
    const recent = (this.hits.get(key) ?? []).filter((t) => now - t < 3600_000);
    if (recent.length >= limit) throw new HttpException('too many requests, try again later', 429);
    recent.push(now); this.hits.set(key, recent);
  }

  // ---- public ----------------------------------------------------------------------------------------------------------
  /** The stored content, with a ready-made example standing in for every part the school has not written yet (`example_keys` lists them), so no public page is ever empty. */
  async site(slug: string) {
    this.open(slug);
    return this.tx(slug, async (q, t) => {
      const rows = await q('SELECT key, value FROM site_content');
      const country = (await q('SELECT name_fr, name_en, default_locale, languages FROM public.countries WHERE code = $1', [t.country]))[0];
      const school = (await q('SELECT name, city FROM public.tenants WHERE slug = $1', [slug]))[0];
      const stored = Object.fromEntries(rows.map((r: any) => [r.key, r.value]));
      const example = sampleSite({ name: school?.name ?? slug, type: t.schoolType, city: school?.city ?? null }, { withContactData: false });
      const exampleKeys = Object.keys(example).filter((k) => !(k in stored));
      return { school: school?.name ?? slug, school_type: t.schoolType, country, content: { ...example, ...stored }, example_keys: exampleKeys };
    });
  }
  /** Public news; while the school has published none, two welcome notes stand in (flagged `example`). */
  async publicNews(slug: string) {
    this.open(slug);
    return this.tx(slug, async (q, t) => {
      const rows = await q('SELECT id, title, body, published_at FROM news WHERE is_public ORDER BY published_at DESC LIMIT 50');
      if (rows.length) return rows;
      const since = (await q('SELECT created_at FROM public.tenants WHERE slug = $1', [slug]))[0]?.created_at ?? new Date();
      return [
        { id: 'example-1', example: true, title: 'Bienvenue sur notre site', title_en: 'Welcome to our website', title_ar: 'مرحبًا بكم في موقعنا', body: 'Retrouvez ici toutes les informations de l’établissement : niveaux, formations, inscription et contact. D’autres actualités suivront.', body_en: 'Find all the school’s information here: levels, programmes, enrolment and contact. More news will follow.', body_ar: 'تجدون هنا كل معلومات المؤسسة: المستويات والتكوينات والتسجيل والاتصال. وستتبعها أخبار أخرى.', published_at: since },
        { id: 'example-2', example: true, title: 'Inscriptions ouvertes', title_en: 'Enrolment is open', title_ar: 'التسجيل مفتوح', body: 'Les inscriptions pour la prochaine rentrée sont ouvertes : remplissez le formulaire en ligne, l’établissement vous recontacte.', body_en: 'Enrolment for the next school year is open: fill in the online form and the school will contact you.', body_ar: 'التسجيل للدخول المدرسي المقبل مفتوح: املأوا الاستمارة وستتصل بكم المؤسسة.', published_at: since },
      ];
    });
  }
  async publicEvents(slug: string) {
    this.open(slug);
    return this.tx(slug, async (q) => { const cols = await q("SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'events'"); const has = (c: string) => cols.some((x: any) => x.column_name === c);
      if (!has('is_public')) return []; return q('SELECT * FROM events WHERE is_public ORDER BY 1 LIMIT 50'); });
  }
  async levels(slug: string): Promise<string[]> {
    return this.tx(slug, async (q, t) => {
      const r = (await q('SELECT levels FROM public.education_systems WHERE country_code = $1 AND school_type = $2', [t.country, t.schoolType]))[0];
      return (r?.levels ?? []) as string[];
    });
  }
  async apply(slug: string, ip: string, b: any) {
    this.open(slug); this.throttle(`${slug}|apply|${ip}`);
    if (!(await this.branding.rulesOf(slug)).online_enrolment) throw new ForbiddenException('online enrolment is closed for this school');
    const levels = await this.levels(slug);
    const v = validateApplication(b ?? {}, levels);
    if (!v.ok) { if (v.spam) return { received: true }; throw new BadRequestException({ message: 'invalid application', errors: v.errors }); }   // honeypot: silently accepted, nothing stored
    // optional formation chosen on the public site: it must be open and have seats left
    await this.formations.prepare(slug);
    const formationId = b?.formation_id ? (await this.formations.assertApplicable(slug, String(b.formation_id), true)).id : null;
    const row = await this.tx(slug, async (q) => (await q(`INSERT INTO visitor_applications(first_name, last_name, birth_date, level_code, guardian_name, guardian_email, guardian_phone, message, formation_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`, [v.data.first_name, v.data.last_name, v.data.birth_date, v.data.level_code, v.data.guardian_name, v.data.guardian_email, v.data.guardian_phone, v.data.message, formationId]))[0]);
    await this.notif.notifyAll(slug, 'application.received', { text: `${v.data.first_name} ${v.data.last_name} (${v.data.level_code})` }, { application_id: row.id }, ['tenant_super_admin', 'admin', 'head']);
    return { received: true, reference: row.id };
  }
  async contact(slug: string, ip: string, b: any) {
    this.open(slug); this.throttle(`${slug}|contact|${ip}`);
    if (typeof b?.website === 'string' && b.website) return { received: true };
    const email = str(b?.email, 'email', 200); if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new BadRequestException('email is invalid');
    await this.tx(slug, (q) => q('INSERT INTO contact_messages(name, email, subject, body) VALUES ($1,$2,$3,$4)', [str(b.name, 'name', 120), email, str(b.subject, 'subject', 200), str(b.body, 'body', 5000)]));
    return { received: true };
  }
  /** Aggregates only; a figure computed on a cohort smaller than the configured minimum is withheld (null) to protect minors. */
  async stats(slug: string) {
    this.open(slug);
    const min = Number(this.modules.registry.config(slug, VISITOR_MODULE).min_cohort_public_stats ?? 10);
    return this.tx(slug, async (q) => {
      const enrolled = Number((await q("SELECT COUNT(*)::int AS n FROM students WHERE status IN ('enrolled','active')"))[0].n);
      const exams = await q('SELECT exam_code, school_year, COUNT(*)::int AS candidates, SUM(CASE WHEN passed THEN 1 ELSE 0 END)::int AS passed FROM exam_outcomes GROUP BY exam_code, school_year ORDER BY school_year DESC, exam_code');
      return { enrolled: publicStat(enrolled, 1, enrolled), min_cohort: min,
        success: exams.map((e: any) => ({ exam_code: e.exam_code, school_year: e.school_year, success_rate_pct: publicStat(successRate(e.passed, e.candidates) ?? 0, min, e.candidates) === null ? null : successRate(e.passed, e.candidates), candidates: e.candidates >= min ? e.candidates : null })) };
    });
  }

  /** A complete example of the school's public site (to start from); nothing is saved until the administrator saves each part. */
  async sampleSite(slug: string, p: Principal) {
    this.authorize(p, slug, 'site:write');
    const t = (await this.db.run(slug, async (q) => (await q('SELECT name, school_type, city FROM public.tenants WHERE slug = $1', [slug]))[0]).catch((e) => mapDbError(e))) as any;
    return sampleSite({ name: t?.name ?? slug, type: t?.school_type ?? 'lycee', city: t?.city ?? null }, { withContactData: false });
  }

  async uploadMedia(slug: string, p: Principal, data: unknown, contentType: string) {
    this.authorize(p, slug, 'site:write');
    if (!Buffer.isBuffer(data) || data.length === 0) throw new BadRequestException('send the file as the raw request body (non-empty)');
    const type = String(contentType ?? '').split(';')[0].trim().toLowerCase();
    if (!/^(image|video)\/[a-z0-9.+-]+$/.test(type) || type === 'image/svg+xml') throw new BadRequestException('only pictures and videos can be uploaded (SVG is not accepted)');
    const sub = type.split('/')[1].replace(/^x-/, '').replace(/[^a-z0-9]/g, '').slice(0, 6) || 'bin';
    const ext = EXT_BY_TYPE[type] ?? (sub.length >= 2 ? sub : 'bin');
    const file = `${randomUUID()}.${ext}`;
    await this.adapters.storage().put(`site-media/${slug}/${file}`, data, type);
    return { file, size: data.length, type };
  }
  async readMedia(slug: string, file: string) {
    if (!SITE_MEDIA_FILE.test(file) || !/^[a-z0-9_-]+$/i.test(slug)) throw new NotFoundException('media not found');
    const ext = file.split('.').pop()!;
    const data = await this.adapters.storage().get(`site-media/${slug}/${file}`).catch(() => null);
    if (!data) throw new NotFoundException('media not found');
    return { data, type: TYPE_BY_EXT[ext] ?? (['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif'].includes(ext) ? `image/${ext}` : `video/${ext}`) };
  }

  // ---- staff -----------------------------------------------------------------------------------------------------------
  async putSite(slug: string, p: Principal, key: string, value: unknown) {
    this.authorize(p, slug, 'site:write');
    if (!SITE_KEYS.includes(key)) throw new BadRequestException(`key must be one of ${SITE_KEYS.join(', ')}`);
    const cap = key === 'blocks' || key === 'tour360' ? 900_000 : key === 'hero' ? 400_000 : 50_000;   // hero/blocks may carry downscaled pictures (data URLs)
    if (value === undefined || JSON.stringify(value).length > cap) throw new BadRequestException(`value is required (max ${Math.round(cap / 1000)} KB)`);
    if (key === 'tour360' && !(value && typeof value === 'object' && Array.isArray((value as any).scenes))) throw new BadRequestException('tour360 needs {scenes:[{id,title,kind,image_url|video_url|link_url}]}');
    if (key === 'tour360') {
      const scenes = (value as any).scenes as any[];
      if (scenes.length > 30) throw new BadRequestException('at most 30 places in the tour');
      for (const s of scenes) {
        if (!s || typeof s !== 'object') throw new BadRequestException('each place must be an object');
        if (s.file !== undefined && s.file !== '' && !(typeof s.file === 'string' && SITE_MEDIA_FILE.test(s.file))) throw new BadRequestException('file must be a file returned by the upload');
        if (s.projection !== undefined && !['auto', '360', 'flat'].includes(s.projection)) throw new BadRequestException('projection must be auto, 360 or flat');
        if (s.kind !== undefined && !['image', 'video', 'link'].includes(s.kind)) throw new BadRequestException('place kind must be image, video or link');
        for (const f of ['image_url', 'video_url', 'link_url'] as const) {
          const v = s[f]; if (v === undefined || v === null || v === '') continue;
          if (typeof v !== 'string' || !(/^https:\/\//i.test(v) || (f === 'image_url' && /^data:image\/(jpeg|png|webp|svg\+xml)[;,]/i.test(v)))) throw new BadRequestException(`${f} must be an https link${f === 'image_url' ? ' or an uploaded picture' : ''}`);
        }
      }
    }
    if (key === 'prefs') {
      const v = value as any;
      if (v.accent !== undefined && v.accent !== '' && !/^#[0-9a-f]{6}$/i.test(String(v.accent))) throw new BadRequestException('accent must be a #rrggbb colour');
      for (const [k, ok] of [['theme', ['auto', 'light', 'dark']], ['font', ['sans', 'serif', 'rounded']], ['radius', ['sharp', 'normal', 'round']], ['hero_style', ['image', 'gradient', 'plain']]] as const) if (v[k] !== undefined && v[k] !== '' && !(ok as readonly string[]).includes(v[k])) throw new BadRequestException(`${k} must be one of ${ok.join(', ')}`);
    }
    if (value !== null && typeof value !== 'object') throw new BadRequestException('value must be an object');
    if (key === 'contact_info') {
      const v = value as any;
      for (const [k, lo, hi] of [['lat', -90, 90], ['lng', -180, 180]] as const) if (v[k] !== undefined && v[k] !== null && v[k] !== '' && !(Number.isFinite(Number(v[k])) && Number(v[k]) >= lo && Number(v[k]) <= hi)) throw new BadRequestException(`${k} must be a number between ${lo} and ${hi}`);
    }
    if (key === 'blocks') {
      const items = (value as any)?.items;
      if (!Array.isArray(items) || items.length > 30) throw new BadRequestException('blocks needs {items:[…]} with at most 30 blocks');
      for (const b of items) {
        if (!b || typeof b !== 'object' || typeof b.title !== 'string' || !b.title.trim()) throw new BadRequestException('every block needs a title');
        if (!BLOCK_PAGES.includes(b.page)) throw new BadRequestException(`block page must be one of ${BLOCK_PAGES.join(', ')}`);
        if (!BLOCK_SLOTS.includes(b.slot)) throw new BadRequestException(`block slot must be one of ${BLOCK_SLOTS.join(', ')}`);
      }
    }
    const row = await this.tx(slug, async (q) => (await q(`INSERT INTO site_content(key, value, updated_by) VALUES ($1,$2,$3) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = NOW() RETURNING key, value`, [key, JSON.stringify(value), p.id]))[0]);
    await this.audit.log({ actorId: p.id, tenant: slug, action: 'site.update', entity: 'site_content', entityId: key });
    return row;
  }
  async applications(slug: string, p: Principal, status?: string) {
    this.authorize(p, slug, 'applications:manage');
    await this.formations.prepare(slug);     // the join below needs the formations table (provisioned lazily)
    return this.tx(slug, (q) => q('SELECT a.*, f.title AS formation_title, f.code AS formation_code FROM visitor_applications a LEFT JOIN formations f ON f.id = a.formation_id WHERE ($1::text IS NULL OR a.status = $1) ORDER BY a.created_at DESC', [status ?? null]));
  }
  /** Accepting creates the student through the regular enrolment path (initial OAA score, enrolment invoice). Rejecting needs no side effect. */
  async decide(slug: string, p: Principal, id: string, b: any) {
    this.authorize(p, slug, 'applications:manage');
    const app = await this.tx(slug, async (q) => (await q('SELECT *, birth_date::text AS birth_date_iso FROM visitor_applications WHERE id = $1 FOR UPDATE', [uuid(id, 'id')]))[0]);
    if (!app) throw new NotFoundException('application not found');
    if (app.status !== 'pending') throw new BadRequestException('application already decided');
    if (b?.accept !== true) {
      const r = await this.tx(slug, async (q) => (await q("UPDATE visitor_applications SET status = 'rejected', decided_by = $2, decided_at = NOW() WHERE id = $1 AND status = 'pending' RETURNING *", [app.id, p.id]))[0]);
      await this.audit.log({ actorId: p.id, tenant: slug, action: 'application.reject', entity: 'application', entityId: id });
      return { application: r, student: null };
    }
    const created = await this.pedagogy.createStudent(slug, p.id, {
      first_name: app.first_name, last_name: app.last_name, birth_date: app.birth_date_iso ?? undefined, class_id: b.class_id,
      guardians: [{ full_name: app.guardian_name, relation: 'guardian', email: app.guardian_email ?? undefined, phone: app.guardian_phone ?? undefined }],
    });
    const r = await this.tx(slug, async (q) => (await q("UPDATE visitor_applications SET status = 'accepted', student_id = $2, decided_by = $3, decided_at = NOW() WHERE id = $1 RETURNING *", [app.id, created.student.id, p.id]))[0]);
    await this.audit.log({ actorId: p.id, tenant: slug, action: 'application.accept', entity: 'application', entityId: id });
    return { application: r, student: created.student };
  }
  async contactMessages(slug: string, p: Principal) { this.authorize(p, slug, 'applications:manage'); return this.tx(slug, (q) => q('SELECT * FROM contact_messages ORDER BY created_at DESC LIMIT 200')); }
  async handleContact(slug: string, p: Principal, id: string) { this.authorize(p, slug, 'applications:manage'); return this.tx(slug, async (q) => (await q('UPDATE contact_messages SET handled = TRUE WHERE id = $1 RETURNING *', [uuid(id, 'id')]))[0] ?? (() => { throw new NotFoundException('message not found'); })()); }
  optional(v: unknown) { return optStr(v, 'value', 100); }
}
