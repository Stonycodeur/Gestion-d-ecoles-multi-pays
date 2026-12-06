import { sharedPool } from './shared-pool';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { SignJWT, jwtVerify, createRemoteJWKSet, type JWTPayload } from 'jose';
import type { Principal, RoleCode } from '@ecolemanager/shared';

const ROLES: RoleCode[] = ['root_super_admin', 'country_super_admin', 'tenant_super_admin', 'admin', 'head', 'teacher', 'education_assistant', 'accountant', 'student', 'guardian', 'visitor', 'inspector'];

export interface AuthContext { principal: Principal; tenantSlug?: string; sessionId?: string }

@Injectable()
export class AuthService {
  private get mode() { return process.env.AUTH_MODE ?? 'oidc'; }

  private sandboxKey(): Uint8Array {
    const s = process.env.SANDBOX_JWT_SECRET;
    if (!s || s.length < 32) throw new Error('SANDBOX_JWT_SECRET (>=32 chars) is required when AUTH_MODE=sandbox');
    return new TextEncoder().encode(s);
  }

  /** Dev/test only. Never mints a root token. Disabled in production. */
  /** Demo sign-in: the first directory entry of that role in the school (same id and links as the seeded account), so a demo teacher, student or parent has real data to see. */
  private async demoIdentity(tenant: string, role: string): Promise<{ sub: string; class_ids?: string[]; child_ids?: string[]; student_id?: string } | null> {
    if (!/^[a-z0-9_]{2,40}$/.test(tenant) || !['teacher', 'student', 'guardian'].includes(role)) return null;
    const pool = sharedPool(); if (!pool) return null;
    const c = await pool.connect();
    try {
      await c.query('BEGIN'); await c.query("SELECT set_config('app.root_bypass', 'on', true)");
      const r = (await c.query(`SELECT user_id, class_ids, child_ids, student_id FROM "tenant_${tenant}".directory WHERE role = $1 ORDER BY display_name, user_id LIMIT 1`, [role])).rows[0];
      await c.query('COMMIT');
      return r ? { sub: r.user_id, class_ids: r.class_ids ?? undefined, child_ids: r.child_ids ?? undefined, student_id: r.student_id ?? undefined } : null;
    } catch { await c.query('ROLLBACK').catch(() => undefined); return null; } finally { c.release(); }
  }

  async issueSandbox(input: { sub: string; role: RoleCode; tenant: string; class_ids?: string[]; child_ids?: string[]; student_id?: string; session_id?: string; demo?: boolean }): Promise<string> {
    if (this.mode !== 'sandbox' || process.env.NODE_ENV === 'production') throw new UnauthorizedException('sandbox auth disabled');
    if (input.role === 'root_super_admin') throw new UnauthorizedException('root cannot be issued by sandbox');
    if (!ROLES.includes(input.role)) throw new UnauthorizedException('unknown role');
    if (input.demo === true && !input.class_ids && !input.child_ids && !input.student_id) input = { ...input, ...((await this.demoIdentity(input.tenant, input.role)) ?? {}) };
    return new SignJWT({ roles: [input.role], tenant: input.tenant, class_ids: input.class_ids, child_ids: input.child_ids, student_id: input.student_id, session_id: input.session_id })
      .setProtectedHeader({ alg: 'HS256' }).setSubject(input.sub).setIssuedAt().setExpirationTime('15m').sign(this.sandboxKey());
  }

  async verify(token: string): Promise<AuthContext> {
    let payload: JWTPayload;
    try {
      if (this.mode === 'sandbox') {
        payload = (await jwtVerify(token, this.sandboxKey(), { algorithms: ['HS256'] })).payload;
      } else {
        const jwks = createRemoteJWKSet(new URL(process.env.OIDC_JWKS_URI ?? ''));
        payload = (await jwtVerify(token, jwks, { issuer: process.env.OIDC_ISSUER, audience: process.env.OIDC_AUDIENCE, algorithms: ['RS256', 'RS384', 'RS512', 'PS256', 'ES256', 'ES384'], clockTolerance: 5 })).payload;
      }
    } catch { throw new UnauthorizedException('invalid token'); }
    const roles = ((payload.roles as string[] | undefined) ?? []).filter((r): r is RoleCode => ROLES.includes(r as RoleCode));
    const isRoot = roles.includes('root_super_admin') && payload.is_root !== false;
    return {
      tenantSlug: payload.tenant as string | undefined,
      sessionId: typeof payload.session_id === 'string' ? payload.session_id : undefined,
      principal: {
        id: String(payload.sub), roles, isRoot, countryCode: typeof payload.country === 'string' ? payload.country.toUpperCase() : undefined, tenantId: (payload.tenant as string | undefined) ?? null,
        classIds: payload.class_ids as string[] | undefined, childIds: payload.child_ids as string[] | undefined, studentId: payload.student_id as string | undefined,
      },
    };
  }
}
