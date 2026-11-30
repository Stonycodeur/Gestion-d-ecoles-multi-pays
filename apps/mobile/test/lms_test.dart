import 'package:flutter_test/flutter_test.dart';
import 'package:ecolemanager_mobile/core/navigation.dart';

void main() {
  test('every online-learning page has a native screen', () {
    for (final p in ['/lms/courses', '/lms/assignments', '/lms/exams', '/lms/classes']) {
      expect(nativePages.contains(p), isTrue, reason: p);
    }
  });
}
