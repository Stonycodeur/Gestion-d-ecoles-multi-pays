import { enqueue, flush } from './offline-queue';
import { fetchAuthConfig, refreshSession, type AuthConfig } from './oidc';
import { decodeClaims } from './pkce';

export const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? 'http://localhost:3000';
export interface Session { school: string; token: string; refresh?: string; expiresAt?: number }

export const getSession = (): Session | null => {
  try { return JSON.parse(sessionStorage.getItem('em_session') ?? 'null') as Session | null; } catch { return null; }
};
/** Offline data belongs to one user: cached answers (grades, messages…) and queued writes are tied to `em_owner`. Explicit sign-out purges the cache;
 *  signing in as somebody else purges cache AND queue, so a shared school computer never shows or replays another person's data. */
const purge = (what: { cache?: boolean; queue?: boolean }) => {
  try {
    for (const k of Object.keys(localStorage)) {
      if ((what.cache && k.startsWith('em_cache:')) || (what.queue && (k === 'em_queue' || k === 'em_conflicts'))) localStorage.removeItem(k);
    }
  } catch { /* storage unavailable */ }
};
const ownerOf = (s: Session): string => `${s.school}|${String(decodeClaims(s.token).sub ?? '')}`;
const CTX = 'em_ctx';
/** The root super-admin belongs to no school: it works inside one by naming it (sent as X-Tenant, audited by the API). */
export const getContext = (): string => { try { return sessionStorage.getItem(CTX) ?? ''; } catch { return ''; } };
export const isRootSession = (s: Session | null = getSession()): boolean => s?.school === 'root';
/** A country super-admin manages every school of one country: like the root he opens a school by naming it, but only inside his country. */
export const isCountrySession = (s: Session | null = getSession()): boolean => s?.school === 'country';
export const isOutsideSchool = (s: Session | null = getSession()): boolean => isRootSession(s) || isCountrySession(s);
export const setContext = (slug: string) => {
  try { if (slug) sessionStorage.setItem(CTX, slug); else sessionStorage.removeItem(CTX); } catch { /* ignore */ }
  purge({ cache: true });   // cached answers belong to the previous school
};
export const setSession = (s: Session | null, opts: { purgeCache?: boolean } = { purgeCache: true }) => {
  if (s) {
    try {
      const o = ownerOf(s); const prev = localStorage.getItem('em_owner');
      if (prev && prev !== o) purge({ cache: true, queue: true });
      localStorage.setItem('em_owner', o);
    } catch { /* ignore */ }
    sessionStorage.setItem('em_session', JSON.stringify(s));
  } else { sessionStorage.removeItem('em_session'); sessionStorage.removeItem(CTX); if (opts.purgeCache !== false) purge({ cache: true }); }
};

const VIEW_AS = 'em_view_as';
/** "View as": an administrator looks at the school through the eyes of a lower-ranked person (read-only); the root may also act, or open the school as a whole role (X-View-Role). Always audited. */
export const getViewAs = (): { id: string; label: string; role?: string } | null => { try { return JSON.parse(sessionStorage.getItem(VIEW_AS) ?? 'null'); } catch { return null; } };
export const setViewAs = (v: { id: string; label: string; role?: string } | null) => { try { if (v) sessionStorage.setItem(VIEW_AS, JSON.stringify(v)); else sessionStorage.removeItem(VIEW_AS); Object.keys(localStorage).filter((k) => k.startsWith('em_nav:')).forEach((k) => localStorage.removeItem(k)); } catch { /* storage unavailable */ } };
const headers = (s: Session | null): Record<string, string> => {
  const tenant = s ? (s.school === 'root' || s.school === 'country' ? getContext() : s.school) : '';
  return { 'content-type': 'application/json', ...(s ? { ...(tenant ? { 'x-tenant': tenant } : {}), ...(getViewAs() ? (getViewAs()!.role ? { 'x-view-role': getViewAs()!.role! } : { 'x-view-as': getViewAs()!.id }) : {}), authorization: `Bearer ${s.token}` } : {}) };
};
/** Headers for a call made outside `api()` (raw file upload): token, school, no JSON content type. */
export const authHeadersRaw = (): Record<string, string> => { const h = { ...headers(getSession()) }; delete h['content-type']; return h; };
const cacheKey = (p: string) => `em_cache:${getViewAs() ? `as-${getViewAs()!.role ?? getViewAs()!.id}:` : ''}${p}`;

let authCfg: AuthConfig | undefined;
/** Renews an expired access token (OIDC mode). On failure the session is dropped so the user signs in again; queued writes stay in the queue. */
async function renew(): Promise<boolean> {
  const cur = getSession(); if (!cur?.refresh) return false;
  try { authCfg ??= await fetchAuthConfig(); } catch { return false; }
  const n = await refreshSession(cur, authCfg);
  if (!n) { setSession(null, { purgeCache: false }); return false; }   // keep offline data and queue: the same person signs in again
  setSession(n); return true;
}

export interface ApiResult<T> { ok: boolean; status: number; data?: T; error?: string; queued?: boolean; fromCache?: boolean }

/** GET: network first, falls back to the last cached answer offline. Writes: queued when offline. */
/** `online: true` for writes that must never be queued (payments, quizzes, GPS): offline they fail visibly instead of being replayed later. */
export async function api<T = any>(path: string, init: { method?: string; body?: unknown; headers?: Record<string, string>; online?: boolean } = {}): Promise<ApiResult<T>> {
  const s = getSession(); const method = init.method ?? 'GET';
  const idem = method === 'GET' ? undefined : crypto.randomUUID();   // same key for the first attempt and the queued replay
  try {
    const send = () => fetch(`${API_BASE}${path}`, { method, headers: { ...headers(getSession()), ...(idem ? { 'idempotency-key': idem } : {}), ...(init.headers ?? {}) }, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
    let r = await send();
    if (r.status === 401 && s?.refresh && (await renew())) r = await send();   // same Idempotency-Key: a retried write cannot be applied twice
    const text = await r.text(); let data: any; try { data = text ? JSON.parse(text) : undefined; } catch { data = text; }
    // an administrator disabled, locked or signed out this account: leave at once (offline data stays, the same person can sign in again)
    if (s && ((r.status === 401 && text.includes('session revoked')) || (r.status === 403 && text.includes('account locked'))) && !location.pathname.startsWith('/login')) { setSession(null, { purgeCache: false }); location.assign('/login?reason=revoked'); }
    if (r.status === 403 && text.includes('password_change_required') && !location.pathname.startsWith('/account')) location.assign('/account/security?force=1');   // the account must change its password first
    if (r.ok && method === 'GET') { try { localStorage.setItem(cacheKey(path), text); } catch { /* ignore */ } }
    return r.ok ? { ok: true, status: r.status, data } : { ok: false, status: r.status, error: data?.message ? JSON.stringify(data.message) : r.statusText };
  } catch {
    if (method === 'GET') {
      const c = localStorage.getItem(cacheKey(path));
      return c ? { ok: true, status: 200, data: JSON.parse(c) as T, fromCache: true } : { ok: false, status: 0, error: 'offline' };
    }
    if (init.online) return { ok: false, status: 0, error: 'offline: this action needs a connection' };
    enqueue({ id: idem, method, path, body: init.body });
    return { ok: true, status: 202, queued: true };
  }
}

export const replayQueue = () => flush(async (op) => {
  if (getSession()?.expiresAt && Date.now() > (getSession()!.expiresAt as number) - 5000) await renew();
  const r = await fetch(`${API_BASE}${op.path}`, { method: op.method, headers: { ...headers(getSession()), 'idempotency-key': op.id }, body: op.body === undefined ? undefined : JSON.stringify(op.body) });
  return { status: r.status, message: r.statusText };
});

/** Sandbox accounts need a UUID subject (user ids are uuid columns); derived from the name so it stays stable. */
const stableUuid = (name: string): string => {
  let hex = '';
  for (let seed = 0; hex.length < 32; seed++) {
    let h = 0x811c9dc5 ^ seed;
    for (const c of name) { h ^= c.charCodeAt(0); h = Math.imul(h, 0x01000193); }
    hex += (h >>> 0).toString(16).padStart(8, '0');
  }
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
};

export const login = async (school: string, role: string): Promise<Session> => {
  const r = await fetch(`${API_BASE}/auth/sandbox/token`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-tenant': school },
    body: JSON.stringify({ sub: stableUuid(`web-${school}-${role}`), role, tenant: school, demo: true }) });
  if (!r.ok) throw new Error(`login failed (${r.status})`);
  return { school, token: (await r.json()).access_token as string };
};

/** Authenticated download (PDF receipts, bulletins): opens the file in a new tab. */
export async function openPdf(path: string): Promise<boolean> {
  try {
    const r = await fetch(`${API_BASE}${path}`, { headers: headers(getSession()) });
    if (!r.ok) return false;
    window.open(URL.createObjectURL(new Blob([await r.blob()], { type: 'application/pdf' })), '_blank', 'noopener');   // the type is forced: a blob URL shares the origin of the app
    return true;
  } catch { return false; }
}

/** Authenticated download of any file (locker documents): opens it in a new tab with the type the server declared, never a script type. */
export async function openFile(path: string): Promise<boolean> {
  try {
    const r = await fetch(`${API_BASE}${path}`, { headers: headers(getSession()) });
    if (!r.ok) return false;
    const type = (r.headers.get('content-type') ?? '').split(';')[0];
    const safe = ['application/pdf', 'image/png', 'image/jpeg'].includes(type) ? type : 'application/octet-stream';   // a blob URL shares the origin of the app: no HTML or script
    const url = URL.createObjectURL(new Blob([await r.blob()], { type: safe }));
    if (safe === 'application/octet-stream') { const a = document.createElement('a'); a.href = url; a.download = 'document'; a.click(); }
    else window.open(url, '_blank', 'noopener');
    return true;
  } catch { return false; }
}
