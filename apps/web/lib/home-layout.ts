/** Personal layout of the home page: favourite pages, hidden blocks and block order. Pure functions (no imports) so they can be tested on their own; the same rules exist in the mobile app. */
export interface HomeLayout { favorites: string[]; hidden: string[]; order: string[] }
export const MAX_FAVORITES = 12;
export const EMPTY_LAYOUT: HomeLayout = { favorites: [], hidden: [], order: [] };
/** Blocks of the home page that are not page groups. */
export const SPECIAL_BLOCKS = ['tiles', 'news'];

const strings = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string'))] : []);
/** Reads the layout from the saved preferences (anything unknown is ignored). */
export const layoutOf = (prefs: Record<string, unknown> | null | undefined): HomeLayout => ({
  favorites: strings(prefs?.favorites).slice(0, MAX_FAVORITES), hidden: strings(prefs?.home_hidden), order: strings(prefs?.home_order),
});
export const layoutPayload = (l: HomeLayout) => ({ favorites: l.favorites, home_hidden: l.hidden, home_order: l.order });

interface Group<I> { key: string; items: I[] }
/** Favourites (only pages the person can still open, in the order chosen) and groups (hidden ones removed, chosen order first, the rest as before). */
export function arrange<I extends { href: string }, G extends Group<I>>(groups: G[], l: HomeLayout): { favorites: I[]; groups: G[] } {
  const all = groups.flatMap((g) => g.items);
  const favorites = l.favorites.map((h) => all.find((i) => i.href === h)).filter((i): i is I => !!i);
  const rank = (k: string) => { const n = l.order.indexOf(k); return n < 0 ? Number.MAX_SAFE_INTEGER : n; };
  const kept = groups.map((g, n) => ({ g, n })).filter(({ g }) => !l.hidden.includes(g.key)).sort((a, b) => rank(a.g.key) - rank(b.g.key) || a.n - b.n).map(({ g }) => g);
  return { favorites, groups: kept };
}
export const isFavorite = (l: HomeLayout, href: string) => l.favorites.includes(href);
export function toggleFavorite(l: HomeLayout, href: string): HomeLayout {
  if (l.favorites.includes(href)) return { ...l, favorites: l.favorites.filter((h) => h !== href) };
  return l.favorites.length >= MAX_FAVORITES ? l : { ...l, favorites: [...l.favorites, href] };
}
export const toggleHidden = (l: HomeLayout, key: string): HomeLayout => ({ ...l, hidden: l.hidden.includes(key) ? l.hidden.filter((k) => k !== key) : [...l.hidden, key] });
/** Moves a block one place up or down within the full list of blocks as currently displayed. */
export function moveBlock(l: HomeLayout, shown: string[], key: string, dir: -1 | 1): HomeLayout {
  const cur = [...shown].sort((a, b) => { const r = (k: string) => { const n = l.order.indexOf(k); return n < 0 ? Number.MAX_SAFE_INTEGER : n; }; return r(a) - r(b) || shown.indexOf(a) - shown.indexOf(b); });
  const i = cur.indexOf(key); const j = i + dir;
  if (i < 0 || j < 0 || j >= cur.length) return l;
  [cur[i], cur[j]] = [cur[j], cur[i]];
  return { ...l, order: cur };
}
