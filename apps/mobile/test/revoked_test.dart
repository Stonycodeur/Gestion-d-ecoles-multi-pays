import 'dart:async';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:ecolemanager_mobile/core/api_client.dart';

void main() {
  tearDown(() => ApiClient.onRevoked = null);

  test('401 session revoked triggers the sign-out callback', () async {
    var n = 0;
    ApiClient.onRevoked = () => n++;
    final api = ApiClient(MockClient((_) async => http.Response('{"message":"session revoked"}', 401)));
    await expectLater(api.getRaw('ecole', 't', '/me'), throwsException);
    await Future<void>.delayed(Duration.zero);
    expect(n, 1);
  });

  test('403 account locked triggers the sign-out callback', () async {
    var n = 0;
    ApiClient.onRevoked = () => n++;
    final api = ApiClient(MockClient((_) async => http.Response('{"message":"account locked"}', 403)));
    await expectLater(api.getRaw('ecole', 't', '/me'), throwsException);
    await Future<void>.delayed(Duration.zero);
    expect(n, 1);
  });

  test('other errors do not sign the user out', () async {
    var n = 0;
    ApiClient.onRevoked = () => n++;
    final api = ApiClient(MockClient((_) async => http.Response('{"message":"forbidden"}', 403)));
    await expectLater(api.getRaw('ecole', 't', '/me'), throwsException);
    await Future<void>.delayed(Duration.zero);
    expect(n, 0);
  });
}
