import 'dart:io';

import 'package:ecolemanager_mobile/core/navigation.dart';
import 'package:flutter_test/flutter_test.dart';

/// Every page of the shared menu is either a native screen or a management page declared as web-only.
/// Reads the menu catalogue (packages/shared) and the router (home_screen.dart) as source, so a page added to one side only fails here.
const webOnly = {
  '/academic', '/administration', '/branding', '/integrations', '/school/assignments', '/school/rooms',
  '/school/settings', '/school/staff', '/school/students', '/school/subjects', '/school/years',
};

void main() {
  final catalogue = File('../../packages/shared/src/navigation.ts').readAsStringSync();
  final router = File('lib/features/home_screen.dart').readAsStringSync();
  final pages = RegExp(r"^  e\('(/[^']+)'", multiLine: true).allMatches(catalogue).map((m) => m.group(1)!).toSet();

  test('the menu catalogue was read', () => expect(pages.length, greaterThan(30)));

  test('every menu page has a native screen or is declared web-only', () {
    final missing = pages.where((p) => !nativePages.contains(p) && !webOnly.contains(p)).toList();
    expect(missing, isEmpty, reason: 'pages with neither a native screen nor a web-only declaration: $missing');
  });

  test('every native page is routed to a screen', () {
    final unrouted = nativePages.where((p) => !router.contains("'$p' =>")).toList();
    expect(unrouted, isEmpty, reason: 'native pages without a route: $unrouted');
  });

  test('web-only pages really have no native screen, and are real menu pages', () {
    expect(webOnly.where(nativePages.contains), isEmpty);
    expect(webOnly.where((p) => !pages.contains(p)), isEmpty);
  });
}
