import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'api_client.dart';
import 'navigation.dart';
import 'session.dart';

/// Personal layout of the home menu: favourite pages, hidden groups and group order.
/// Same rules and same saved keys as the web home page (favorites, home_hidden, home_order), so it follows the account.
class HomeLayout {
  static const maxFavorites = 12;
  final List<String> favorites, hidden, order;
  const HomeLayout({this.favorites = const [], this.hidden = const [], this.order = const []});

  static List<String> _strings(Object? v) => v is List ? {for (final x in v) if (x is String) x}.toList() : <String>[];

  factory HomeLayout.fromPreferences(Map<String, dynamic>? p) => HomeLayout(
        favorites: _strings(p?['favorites']).take(maxFavorites).toList(), hidden: _strings(p?['home_hidden']), order: _strings(p?['home_order']));

  Map<String, dynamic> toPreferences() => {'favorites': favorites, 'home_hidden': hidden, 'home_order': order};

  bool isFavorite(String href) => favorites.contains(href);

  HomeLayout toggleFavorite(String href) {
    if (isFavorite(href)) return HomeLayout(favorites: [...favorites]..remove(href), hidden: hidden, order: order);
    if (favorites.length >= maxFavorites) return this;
    return HomeLayout(favorites: [...favorites, href], hidden: hidden, order: order);
  }

  HomeLayout toggleHidden(String key) =>
      HomeLayout(favorites: favorites, hidden: hidden.contains(key) ? (List.of(hidden)..remove(key)) : [...hidden, key], order: order);

  int _rank(String k) { final n = order.indexOf(k); return n < 0 ? 1 << 30 : n; }

  /// All group keys in the order currently displayed (hidden ones included, so they can be shown again).
  List<String> ordered(List<NavGroup> groups) {
    final idx = {for (var i = 0; i < groups.length; i++) groups[i].key: i};
    final keys = groups.map((g) => g.key).toList();
    keys.sort((a, b) { final c = _rank(a).compareTo(_rank(b)); return c != 0 ? c : idx[a]!.compareTo(idx[b]!); });
    return keys;
  }

  HomeLayout move(List<NavGroup> groups, String key, int dir) {
    final cur = ordered(groups); final i = cur.indexOf(key); final j = i + dir;
    if (i < 0 || j < 0 || j >= cur.length) return this;
    final t = cur[i]; cur[i] = cur[j]; cur[j] = t;
    return HomeLayout(favorites: favorites, hidden: hidden, order: cur);
  }

  /// Pages the person can still open that are favourites, in the order chosen.
  List<NavItem> favoriteItems(List<NavGroup> groups) {
    final all = [for (final g in groups) ...g.items];
    return [for (final h in favorites) ...all.where((i) => i.href == h).take(1)];
  }

  /// Groups to display: hidden ones removed, chosen order first.
  List<NavGroup> visibleGroups(List<NavGroup> groups) {
    final byKey = {for (final g in groups) g.key: g};
    return [for (final k in ordered(groups)) if (!hidden.contains(k)) byKey[k]!];
  }

}

class HomeLayoutNotifier extends StateNotifier<HomeLayout> {
  HomeLayoutNotifier(this._ref) : super(const HomeLayout()) { _load(); }
  final Ref _ref;

  Future<void> _load() async {
    final s = _ref.read(sessionProvider);
    if (s.school == null || s.token == null) return;
    try {
      final p = await _ref.read(apiProvider).getRaw(s.school!, s.token!, '/me/profile');
      state = HomeLayout.fromPreferences((p['preferences'] as Map?)?.cast<String, dynamic>());
    } catch (_) { /* offline: the default home is shown */ }
  }

  /// Applies the change at once and saves it on the account; offline, the choice lasts for this session only.
  Future<void> update(HomeLayout next) async {
    state = next;
    final s = _ref.read(sessionProvider);
    if (s.school == null || s.token == null) return;
    try { await _ref.read(apiProvider).putOnline(s.school!, s.token!, '/me/profile', {'preferences': next.toPreferences()}); } catch (_) { /* kept in memory */ }
  }
}

final homeLayoutProvider = StateNotifierProvider.autoDispose<HomeLayoutNotifier, HomeLayout>((ref) => HomeLayoutNotifier(ref));
