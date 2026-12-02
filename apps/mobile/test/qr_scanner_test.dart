import 'package:ecolemanager_mobile/core/qr_scanner.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('cleanScan trims, refuses empty and oversized codes', () {
    expect(cleanScan('  BADGE-123 \n'), 'BADGE-123');
    expect(cleanScan(null), isNull);
    expect(cleanScan('   '), isNull);
    expect(cleanScan('x' * 501), isNull);
    expect(cleanScan('x' * 500), hasLength(500));
  });
}
