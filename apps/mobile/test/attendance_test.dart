import 'package:flutter_test/flutter_test.dart';
import 'package:ecolemanager_mobile/core/navigation.dart';

void main() {
  test('badge attendance has a native screen', () {
    expect(nativePages.contains('/attendance'), isTrue);
  });

  test('diplomas have a native screen', () {
    expect(nativePages.contains('/diplomas'), isTrue);
  });

  test('the digital locker has a native screen', () {
    expect(nativePages.contains('/locker'), isTrue);
  });
}
