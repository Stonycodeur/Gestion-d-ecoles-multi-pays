import { Injectable, Logger } from '@nestjs/common';
import { sharedPool } from './shared-pool';

const ttl = () => { const v = Number(process.env.SESSION_CHECK_TTL_MS); return Number.isFinite(v) && v >= 0 ? v : 5000; };
/** Refuses an access token whose account was disabled or whose session was closed (the signed token alone would stay valid until it expires). */
@Injectable()
export class SessionCheck {
  private readonly log = new Logger('SessionCheck');
  private cache = new Map<string, { ok: boolean; at: number }>();
  private missing = false;

  /** true = the session may go on. The answer is cached for a few seconds, so a revocation applies within a few seconds on every instance. */
  async alive(userId: string, sessionId?: string): Promise<boolean> {
    const pool = sharedPool();
    if (!pool || this.missing || !/^[0-9a-f-]{36}$/i.test(userId)) return true;
    const sid = sessionId && /^[0-9a-f-]{36}$/i.test(sessionId) ? sessionId : null;
    const key = `${userId}:${sid ?? ''}`; const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < ttl()) return hit.ok;
    try {
      const r = await pool.query('SELECT session_alive($1::uuid, $2::uuid) AS ok', [userId, sid]);
      const ok = r.rows[0]?.ok !== false;
      if (this.cache.size > 5000) this.cache.clear();
      this.cache.set(key, { ok, at: Date.now() });
      return ok;
    } catch (e) {
      if ((e as { code?: string }).code === '42883') { this.missing = true; this.log.warn('session_alive() is not installed (122_session_alive.sql): revoked sessions are not refused'); return true; }
      this.log.error(`session check failed: ${(e as Error).message}`);
      if (hit) return hit.ok;   // keep the last known answer during a short outage
      throw e;
    }
  }
  /** Forget the cached answers of an account right after an administrator changed it (this instance; the others follow within a few seconds). */
  forget(userId: string) { for (const k of this.cache.keys()) if (k.startsWith(`${userId}:`)) this.cache.delete(k); }
}
