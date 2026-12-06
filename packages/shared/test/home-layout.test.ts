import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arrange, EMPTY_LAYOUT, layoutOf, layoutPayload, moveBlock, toggleFavorite, toggleHidden, MAX_FAVORITES } from '../../../apps/web/lib/home-layout.ts';

const groups = [
  { key: 'teach', items: [{ href: '/timetable' }, { href: '/grades' }] },
  { key: 'comm', items: [{ href: '/messages' }] },
  { key: 'finance', items: [{ href: '/payments' }] },
];

test('without any choice the page is unchanged', () => {
  const r = arrange(groups, EMPTY_LAYOUT);
  assert.deepEqual(r.groups.map((g) => g.key), ['teach', 'comm', 'finance']);
  assert.deepEqual(r.favorites, []);
});
test('favourites keep the chosen order and drop pages the person can no longer open', () => {
  const r = arrange(groups, { ...EMPTY_LAYOUT, favorites: ['/payments', '/gone', '/timetable'] });
  assert.deepEqual(r.favorites.map((i) => i.href), ['/payments', '/timetable']);
});
test('hidden blocks disappear and the chosen order wins, unlisted blocks follow', () => {
  const r = arrange(groups, { favorites: [], hidden: ['comm'], order: ['finance'] });
  assert.deepEqual(r.groups.map((g) => g.key), ['finance', 'teach']);
});
test('toggling and the favourite limit', () => {
  let l = toggleFavorite(EMPTY_LAYOUT, '/grades'); assert.deepEqual(l.favorites, ['/grades']);
  l = toggleFavorite(l, '/grades'); assert.deepEqual(l.favorites, []);
  for (let i = 0; i < MAX_FAVORITES + 3; i++) l = toggleFavorite(l, `/p${i}`);
  assert.equal(l.favorites.length, MAX_FAVORITES);
  assert.deepEqual(toggleHidden(EMPTY_LAYOUT, 'news').hidden, ['news']);
  assert.deepEqual(toggleHidden({ ...EMPTY_LAYOUT, hidden: ['news'] }, 'news').hidden, []);
});
test('moving a block swaps it with its neighbour and stops at the ends', () => {
  const shown = ['tiles', 'teach', 'comm'];
  let l = moveBlock(EMPTY_LAYOUT, shown, 'comm', -1); assert.deepEqual(l.order, ['tiles', 'comm', 'teach']);
  assert.equal(moveBlock(EMPTY_LAYOUT, shown, 'tiles', -1), EMPTY_LAYOUT);
  l = moveBlock(l, shown, 'tiles', 1); assert.deepEqual(l.order, ['comm', 'tiles', 'teach']);
});
test('layout is read defensively from saved preferences', () => {
  assert.deepEqual(layoutOf({ favorites: ['/a', 3, '/a'], home_hidden: 'x', home_order: ['k'] }), { favorites: ['/a'], hidden: [], order: ['k'] });
  assert.deepEqual(layoutOf(undefined), EMPTY_LAYOUT);
  assert.deepEqual(layoutPayload({ favorites: ['/a'], hidden: ['b'], order: ['c'] }), { favorites: ['/a'], home_hidden: ['b'], home_order: ['c'] });
});
