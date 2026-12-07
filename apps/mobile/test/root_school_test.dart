import 'dart:convert';
import 'package:ecolemanager_mobile/core/oidc_auth.dart';
import 'package:flutter_test/flutter_test.dart';

String jwt(Map<String, dynamic> claims) {
  String b(Map<String, dynamic> m) => base64Url.encode(utf8.encode(jsonEncode(m))).replaceAll('=', '');
  return '${b({'alg': 'HS256'})}.${b(claims)}.sig';
}

void main() {
  test('a school account keeps the school of its token, whatever is typed', () {
    final t = jwt({'roles': ['teacher'], 'tenant': 'ga_lycee'});
    expect(resolveSchool(t, 'other_school'), 'ga_lycee');
    expect(isRootToken(t), isFalse);
  });

  test('the root has no school: it works in the one it types', () {
    final t = jwt({'roles': ['root_super_admin']});
    expect(isRootToken(t), isTrue);
    expect(resolveSchool(t, ' GA_College '), 'ga_college');
    expect(resolveSchool(t, ''), isNull);
    expect(resolveSchool(t, 'Bad Code!'), isNull);
  });

  test('anyone else without a school cannot choose one', () {
    final t = jwt({'roles': ['teacher']});
    expect(resolveSchool(t, 'ga_lycee'), isNull);
  });
}
