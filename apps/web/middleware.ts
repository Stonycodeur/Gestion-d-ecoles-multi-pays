import { NextResponse, type NextRequest } from 'next/server';

/**
 * Custom domains. A school's own address (for instance ecole.example.com) points to this same web app; here the host is looked up in the
 * registry kept by the platform administrator and the visit is shown on that school's public site. Any other host (the platform's own
 * address, localhost, an unknown name) is left untouched, so a failed lookup can never break the platform itself.
 */
const API = process.env.NEXT_PUBLIC_API_BASE ?? 'http://localhost:3000';
const PUBLIC_SECTIONS = new Set(['presentation', 'levels', 'programs', 'results', 'news', 'enrol', 'admissions', 'tour', 'contact']);
const cache = new Map<string, { slug: string | null; at: number }>();

async function schoolOf(host: string): Promise<string | null> {
  const hit = cache.get(host); if (hit && Date.now() - hit.at < 60_000) return hit.slug;
  let slug: string | null = null;
  try {
    const r = await fetch(`${API}/public/branding?host=${encodeURIComponent(host)}`, { headers: { accept: 'application/json' } });
    if (r.ok) slug = ((await r.json()) as { slug?: string }).slug ?? null;
  } catch { slug = null; }
  if (cache.size > 500) cache.clear();
  cache.set(host, { slug, at: Date.now() }); return slug;
}

export async function middleware(req: NextRequest) {
  const host = (req.headers.get('host') ?? '').split(':')[0].toLowerCase();
  if (!host || host === 'localhost' || /^[\d.]+$/.test(host) || host.endsWith('.onrender.com')) return NextResponse.next();
  const path = req.nextUrl.pathname;
  const first = path.split('/')[1] ?? '';
  if (path !== '/' && !PUBLIC_SECTIONS.has(first)) return NextResponse.next();
  const slug = await schoolOf(host); if (!slug) return NextResponse.next();
  const url = req.nextUrl.clone();
  url.pathname = path === '/' ? `/ecole/${slug}` : `/ecole/${slug}${path}`;
  return NextResponse.rewrite(url);
}

export const config = { matcher: ['/((?!_next/|api/|favicon|.*\\..*).*)'] };
