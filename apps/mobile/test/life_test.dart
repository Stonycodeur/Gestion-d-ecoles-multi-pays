import 'package:flutter_test/flutter_test.dart';
import 'package:ecolemanager_mobile/core/navigation.dart';
import 'package:ecolemanager_mobile/features/life_screens.dart';

void main() {
  test('every school-life module has a native page and well-formed tabs', () {
    expect(lifeModules.keys.toSet(), {'discipline', 'council', 'canteen', 'transport', 'library', 'infirmary'});
    for (final e in lifeModules.entries) {
      expect(nativePages.contains('/life/${e.key}'), isTrue, reason: e.key);
      for (final t in e.value.tabs) {
        expect(t.cols, isNotEmpty);
        expect(t.fields.where((f) => f.req), isNotEmpty, reason: '${e.key}/${t.res}');
        for (final f in t.fields.where((f) => f.kind == 'select')) {
          expect(f.opts, isNotEmpty, reason: f.n);
        }
        for (final f in t.fields.where((f) => f.kind == 'ref')) {
          expect(f.ref, isNotEmpty, reason: f.n);
        }
      }
    }
  });

  test('the actions of the web school-life screens exist on mobile: minutes PDF, subscription invoice, overdue loan reminder', () {
    LifeTab tab(String mod, String res) => lifeModules[mod]!.tabs.firstWhere((t) => t.res == res);
    expect(tab('council', 'councils').pv, isTrue);
    expect(tab('canteen', 'canteen-subscriptions').invoice, isTrue);
    expect(tab('transport', 'transport-subscriptions').invoice, isTrue);
    expect(tab('library', 'loans').remind, isTrue);
    expect(tab('library', 'books').remind, isFalse);
  });
}
