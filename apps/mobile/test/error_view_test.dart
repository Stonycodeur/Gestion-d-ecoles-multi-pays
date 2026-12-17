import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:ecolemanager_mobile/core/error_view.dart';

void main() {
  test('each HTTP status gets a sentence a user can act on, never the raw exception', () {
    expect(friendlyError(Exception('GET /grades failed (401)')), contains('Session expirée'));
    expect(friendlyError(Exception('GET /grades failed (403)')), contains('pas ouverte à votre profil'));
    expect(friendlyError(Exception('GET /students/1/oaa failed (404)')), contains('Rien à afficher'));
    expect(friendlyError(Exception('GET /x failed (429)')), contains('Trop de demandes'));
    expect(friendlyError(Exception('GET /x failed (503)')), contains('momentanément indisponible'));
  });

  test('a lost connection and unknown failures are explained too, in French and English', () {
    expect(friendlyError(Exception('SocketException: Failed host lookup')), contains('No connection'));
    final other = friendlyError(StateError('boom'));
    expect(other, contains('Something went wrong'));
    for (final m in [friendlyError(Exception('GET /x failed (403)')), other]) {
      expect(m, isNot(contains('Exception')));
      expect(m, isNot(contains('GET ')));
    }
  });

  testWidgets('ErrorView shows the friendly message as a live region', (tester) async {
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: ErrorView(Exception('GET /x failed (403)')))));
    expect(find.textContaining('pas ouverte à votre profil'), findsOneWidget);
    expect(find.textContaining('failed (403)'), findsNothing);
  });
}
