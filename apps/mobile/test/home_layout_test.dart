import 'package:ecolemanager_mobile/core/home_layout.dart';
import 'package:ecolemanager_mobile/core/navigation.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  final groups = [
    const NavGroup('teach', 'Pédagogie', 'Teaching', [NavItem('/timetable', 'calendar', 'EDT', 'Timetable'), NavItem('/grades', 'grades', 'Notes', 'Grades')]),
    const NavGroup('comm', 'Communication', 'Communication', [NavItem('/messages', 'chat', 'Messages', 'Messages')]),
    const NavGroup('finance', 'Finances', 'Finance', [NavItem('/payments', 'pay', 'Paiement', 'Payment')]),
  ];

  test('without any choice the menu is unchanged', () {
    const l = HomeLayout();
    expect(l.visibleGroups(groups).map((g) => g.key), ['teach', 'comm', 'finance']);
    expect(l.favoriteItems(groups), isEmpty);
  });

  test('favourites keep their order and drop pages that are no longer available', () {
    const l = HomeLayout(favorites: ['/payments', '/gone', '/timetable']);
    expect(l.favoriteItems(groups).map((i) => i.href), ['/payments', '/timetable']);
  });

  test('hidden groups disappear, chosen order first, the rest follows', () {
    const l = HomeLayout(hidden: ['comm'], order: ['finance']);
    expect(l.visibleGroups(groups).map((g) => g.key), ['finance', 'teach']);
  });

  test('toggle, limit and move', () {
    var l = const HomeLayout().toggleFavorite('/grades');
    expect(l.favorites, ['/grades']);
    expect(l.toggleFavorite('/grades').favorites, isEmpty);
    for (var i = 0; i < HomeLayout.maxFavorites + 3; i++) { l = l.toggleFavorite('/p$i'); }
    expect(l.favorites.length, HomeLayout.maxFavorites);
    expect(const HomeLayout().toggleHidden('comm').hidden, ['comm']);
    final m = const HomeLayout().move(groups, 'comm', -1);
    expect(m.order, ['comm', 'teach', 'finance']);
    expect(const HomeLayout().move(groups, 'teach', -1).order, isEmpty);
  });

  test('read defensively from saved preferences, same keys as the web', () {
    final l = HomeLayout.fromPreferences({'favorites': ['/a', 3, '/a'], 'home_hidden': 'x', 'home_order': ['k']});
    expect(l.favorites, ['/a']);
    expect(l.hidden, isEmpty);
    expect(l.order, ['k']);
    expect(const HomeLayout(favorites: ['/a'], hidden: ['b'], order: ['c']).toPreferences(), {'favorites': ['/a'], 'home_hidden': ['b'], 'home_order': ['c']});
  });
}
