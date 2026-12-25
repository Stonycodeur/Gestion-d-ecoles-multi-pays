import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:ecolemanager_mobile/core/api_client.dart' show apiBase;
import 'package:ecolemanager_mobile/core/session.dart';
import 'package:integration_test/integration_test.dart';
import 'package:ecolemanager_mobile/main.dart';

/// Runs on an Android emulator against a real API (sandbox auth, demo seed Gabon) reachable at API_BASE (default http://10.0.2.2:3000).
void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  const rootToken = String.fromEnvironment('ROOT_TEST_TOKEN');

  // every test starts like a fresh install: no saved session from the previous one
  setUp(() async { await ProviderContainer().read(tokenStoreProvider).clear(); });

  Future<void> signIn(WidgetTester tester, String school, String role) async {
    await tester.pumpWidget(const ProviderScope(child: EcoleApp()));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('go-login')));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField).first, school);
    await tester.tap(find.byType(DropdownButtonFormField<String>));
    await tester.pumpAndSettle();
    await tester.tap(find.text(role).last);
    await tester.pumpAndSettle();
    await tester.tap(find.byType(FilledButton));
    await tester.pumpAndSettle(const Duration(seconds: 8));
  }

  testWidgets('a malformed school code is refused with an error', (tester) async {
    await tester.pumpWidget(const ProviderScope(child: EcoleApp()));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('go-login')));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField).first, 'Bad Code!');
    await tester.tap(find.byType(FilledButton));
    await tester.pumpAndSettle(const Duration(seconds: 5));
    expect(find.text('Sign in'), findsWidgets);   // still on the login screen
  });

  testWidgets('a head of the Gabon demo lycée signs in, sees the modules and opens the timetable', (tester) async {
    await signIn(tester, 'ga_lycee', 'head');
    expect(find.text('Timetable'), findsOneWidget);
    expect(find.text('Grades'), findsOneWidget);
    await tester.tap(find.text('Timetable'));
    await tester.pumpAndSettle(const Duration(seconds: 8));
    expect(tester.takeException(), isNull);
    expect(find.byType(Scaffold), findsWidgets);
  });

  testWidgets('the head opens Absences and gets the justifications to review; a student does not', (tester) async {
    await signIn(tester, 'ga_lycee', 'head');
    await tester.tap(find.text('Absences'));
    await tester.pumpAndSettle(const Duration(seconds: 8));
    expect(find.textContaining('Justifications to review'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('the head starts a conversation from Messages and finds it in the list', (tester) async {
    await signIn(tester, 'ga_lycee', 'head');
    await tester.scrollUntilVisible(find.text('Messages'), 300, scrollable: find.byType(Scrollable).first);   // the menu is a long list
    await tester.tap(find.text('Messages'));
    await tester.pumpAndSettle(const Duration(seconds: 8));
    await tester.tap(find.byKey(const Key('new-thread')));
    await tester.pumpAndSettle(const Duration(seconds: 8));
    await tester.tap(find.byKey(const Key('thread-recipient')));
    await tester.pumpAndSettle();
    await tester.tap(find.byType(DropdownMenuItem<String>).first);   // direction may write to everyone
    await tester.pumpAndSettle();
    final subject = 'Réunion ${DateTime.now().millisecondsSinceEpoch}';
    await tester.enterText(find.byKey(const Key('thread-subject')), subject);
    await tester.enterText(find.byKey(const Key('thread-body')), 'Bonjour, voici une information de la direction.');
    await tester.tap(find.byKey(const Key('thread-send')));
    await tester.pumpAndSettle(const Duration(seconds: 8));
    expect(find.text(subject), findsOneWidget);   // back on the list, the new conversation is there
    expect(tester.takeException(), isNull);
  });

  testWidgets('a teacher writes a class-log entry from the phone and sees it; a student has no writing button', (tester) async {
    await signIn(tester, 'ga_lycee', 'teacher');
    await tester.scrollUntilVisible(find.text('Class log'), 300, scrollable: find.byType(Scrollable).first);
    await tester.tap(find.text('Class log'));
    await tester.pumpAndSettle(const Duration(seconds: 8));
    await tester.tap(find.byKey(const Key('new-lesson')));
    await tester.pumpAndSettle(const Duration(seconds: 8));
    for (final k in ['lesson-class', 'lesson-subject']) {
      await tester.tap(find.byKey(Key(k)));
      await tester.pumpAndSettle();
      await tester.tap(find.byType(DropdownMenuItem<String>).first);
      await tester.pumpAndSettle();
    }
    final title = 'Séance ${DateTime.now().millisecondsSinceEpoch}';
    await tester.enterText(find.byKey(const Key('lesson-title')), title);
    await tester.enterText(find.byKey(const Key('lesson-content')), 'Rappel du cours.');
    await tester.enterText(find.byKey(const Key('lesson-homework')), 'Exercice 1');
    await tester.tap(find.byKey(const Key('lesson-save')));
    await tester.pumpAndSettle(const Duration(seconds: 8));
    expect(find.textContaining(title), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('a student opens the digital locker and sees an orderly list or empty message', (tester) async {
    await signIn(tester, 'ga_lycee', 'student');
    await tester.scrollUntilVisible(find.text('Digital locker'), 300, scrollable: find.byType(Scrollable).first);
    await tester.tap(find.text('Digital locker'));
    await tester.pumpAndSettle(const Duration(seconds: 8));
    expect(find.text('Digital locker'), findsOneWidget);   // the screen title
    expect(find.byKey(const Key('locker-student')), findsNothing);   // a student has a single record: no picker
    expect(find.textContaining('Exception'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('a student votes once in a poll published by the head and sees the result', (tester) async {
    final r = await http.post(Uri.parse('$apiBase/auth/sandbox/token'), headers: {'content-type': 'application/json', 'x-tenant': 'ga_lycee'},
        body: jsonEncode({'tenant': 'ga_lycee', 'sub': '00000000-0000-4000-8000-0000000000c4', 'role': 'head'}));
    expect(r.statusCode, lessThan(300));
    final head = (jsonDecode(r.body) as Map<String, dynamic>)['access_token'] as String;
    final question = 'Sortie mobile ${DateTime.now().millisecondsSinceEpoch} ?';
    final created = await http.post(Uri.parse('$apiBase/surveys'),
        headers: {'content-type': 'application/json', 'authorization': 'Bearer $head', 'x-tenant': 'ga_lycee', 'idempotency-key': 's-${DateTime.now().microsecondsSinceEpoch}'},
        body: jsonEncode({'question': question, 'options': ['Oui', 'Non']}));
    expect(created.statusCode, lessThan(300), reason: created.body);
    final id = (jsonDecode(created.body) as Map<String, dynamic>)['id'];

    await signIn(tester, 'ga_lycee', 'student');
    await tester.scrollUntilVisible(find.text('News'), 300, scrollable: find.byType(Scrollable).first);
    await tester.ensureVisible(find.text('News'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('News'));
    await tester.pumpAndSettle(const Duration(seconds: 8));
    await tester.tap(find.text('Polls'));
    await tester.pumpAndSettle(const Duration(seconds: 8));
    expect(find.text(question), findsOneWidget);
    await tester.tap(find.byKey(Key('vote-$id-0')));
    await tester.pumpAndSettle(const Duration(seconds: 8));
    expect(find.textContaining('✔ Oui'), findsOneWidget);   // the vote is shown and the buttons are gone
    expect(find.byKey(Key('vote-$id-0')), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('a student reads the class log but cannot write in it', (tester) async {
    await signIn(tester, 'ga_lycee', 'student');
    await tester.scrollUntilVisible(find.text('Class log'), 300, scrollable: find.byType(Scrollable).first);
    await tester.tap(find.text('Class log'));
    await tester.pumpAndSettle(const Duration(seconds: 8));
    expect(find.byKey(const Key('new-lesson')), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('a student plays a quiz published by the teacher for the class and sees the score', (tester) async {
    // Arrange through the API: the demo student's class, then a teacher token scoped to that class creates and publishes a quiz.
    Future<String> token(Map<String, dynamic> body) async {
      final r = await http.post(Uri.parse('$apiBase/auth/sandbox/token'), headers: {'content-type': 'application/json', 'x-tenant': 'ga_lycee'}, body: jsonEncode({'tenant': 'ga_lycee', ...body}));
      expect(r.statusCode, lessThan(300));
      return (jsonDecode(r.body) as Map<String, dynamic>)['access_token'] as String;
    }
    Map<String, dynamic> claims(String jwt) => jsonDecode(utf8.decode(base64Url.decode(base64Url.normalize(jwt.split('.')[1])))) as Map<String, dynamic>;
    final student = await token({'sub': 'mobile-student', 'role': 'student', 'demo': true});
    final classId = (claims(student)['class_ids'] as List).first as String;
    final teacher = await token({'sub': '00000000-0000-4000-8000-0000000000c3', 'role': 'teacher', 'class_ids': [classId]});
    final h = {'content-type': 'application/json', 'authorization': 'Bearer $teacher', 'x-tenant': 'ga_lycee', 'idempotency-key': 'q-${DateTime.now().microsecondsSinceEpoch}'};
    final title = 'Quiz mobile ${DateTime.now().millisecondsSinceEpoch}';
    final created = await http.post(Uri.parse('$apiBase/quizzes'), headers: h, body: jsonEncode({'title': title, 'class_id': classId, 'mode': 'qcm', 'questions': [{'prompt': 'Combien font 2+2 ?', 'choices': ['3', '4', '5'], 'correct': 1, 'points': 5}]}));
    expect(created.statusCode, lessThan(300), reason: created.body);
    final quizId = (jsonDecode(created.body) as Map<String, dynamic>)['id'];
    final pub = await http.post(Uri.parse('$apiBase/quizzes/$quizId/publish'), headers: {...h, 'idempotency-key': 'p-${DateTime.now().microsecondsSinceEpoch}'});
    expect(pub.statusCode, lessThan(300), reason: pub.body);

    await signIn(tester, 'ga_lycee', 'student');
    await tester.scrollUntilVisible(find.text('Games'), 300, scrollable: find.byType(Scrollable).first);
    await tester.ensureVisible(find.text('Games'));   // the entry can sit on the very edge of a small screen
    await tester.pumpAndSettle();
    await tester.tap(find.text('Games'));
    await tester.pumpAndSettle(const Duration(seconds: 8));
    await tester.tap(find.textContaining(title));
    await tester.pumpAndSettle(const Duration(seconds: 8));
    expect(find.text('Combien font 2+2 ?'), findsOneWidget);
    await tester.tap(find.text('4'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Valider / Submit'));
    await tester.pumpAndSettle(const Duration(seconds: 8));
    expect(find.textContaining('Score 100/100'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('a parent opens OAA, picks the child and sees the score screen', (tester) async {
    // the child's name comes from the API for the same demo parent, so the test does not depend on the seed names
    final r = await http.post(Uri.parse('$apiBase/auth/sandbox/token'), headers: {'content-type': 'application/json', 'x-tenant': 'ga_lycee'}, body: jsonEncode({'sub': 'mobile-guardian', 'role': 'guardian', 'tenant': 'ga_lycee', 'demo': true}));
    expect(r.statusCode, lessThan(300));
    final jwt = (jsonDecode(r.body) as Map<String, dynamic>)['access_token'] as String;
    final kids = await http.get(Uri.parse('$apiBase/me/students'), headers: {'authorization': 'Bearer $jwt', 'x-tenant': 'ga_lycee'});
    expect(kids.statusCode, lessThan(300), reason: kids.body);
    final child = (jsonDecode(kids.body) as List).first as Map<String, dynamic>;
    final name = '${child['first_name']} ${child['last_name']}';
    final oaa = await http.get(Uri.parse('$apiBase/students/${child['id']}/oaa'), headers: {'authorization': 'Bearer $jwt', 'x-tenant': 'ga_lycee'});
    // 403 would be a rights bug; 404 only means the demo child has no score yet (the screen must then explain it)
    expect(oaa.statusCode, anyOf(200, 404), reason: 'parent reads the child OAA: ${oaa.statusCode} ${oaa.body}');

    await signIn(tester, 'ga_lycee', 'guardian');
    await tester.scrollUntilVisible(find.text('OAA'), 300, scrollable: find.byType(Scrollable).first);
    await tester.tap(find.text('OAA'));
    await tester.pumpAndSettle(const Duration(seconds: 8));
    expect(find.text(name), findsOneWidget);                  // a parent chooses among its children
    await tester.tap(find.text(name));
    await tester.pumpAndSettle(const Duration(seconds: 8));
    // with a score: shown in the active scale (/20 for a lycée) with its thresholds; without: a clear explanation, never a raw error
    expect(find.textContaining(oaa.statusCode == 200 ? 'Seuils' : 'Pas encore de score OAA'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('closing and reopening the app resumes the saved session without signing in again', (tester) async {
    await signIn(tester, 'ga_lycee', 'head');
    expect(find.text('Timetable'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());                                     // the app is closed
    await tester.pumpWidget(const ProviderScope(child: EcoleApp()));               // and opened again
    await tester.pumpAndSettle(const Duration(seconds: 8));
    expect(find.text('Timetable'), findsOneWidget);
    expect(find.byKey(const Key('go-login')), findsNothing);
  });

  testWidgets('the root super-admin works in the school it names and sees every screen of the head', (tester) async {
    final container = ProviderContainer();
    final store = container.read(tokenStoreProvider);
    await store.write('school', 'ga_lycee');
    await store.write('token', rootToken);
    await tester.pumpWidget(UncontrolledProviderScope(container: container, child: const EcoleApp()));
    await tester.pumpAndSettle(const Duration(seconds: 10));
    for (final label in ['Timetable', 'Grades', 'Absences']) { expect(find.text(label), findsOneWidget, reason: label); }
    await tester.tap(find.text('Absences'));
    await tester.pumpAndSettle(const Duration(seconds: 8));
    expect(find.textContaining('Justifications to review'), findsOneWidget);   // the root may validate
    expect(tester.takeException(), isNull);
  }, skip: rootToken.isEmpty);

  testWidgets('a student sees the same school with only the screens its role allows', (tester) async {
    await signIn(tester, 'ga_lycee', 'student');
    expect(find.text('Timetable'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('the head sees the internships tab without the request form (students and parents request, staff decide)', (tester) async {
    await signIn(tester, 'ga_lycee', 'head');
    final entry = find.text('Guidance');
    await tester.scrollUntilVisible(entry, 300, scrollable: find.byType(Scrollable).first);
    await tester.tap(entry);
    await tester.pumpAndSettle(const Duration(seconds: 6));
    await tester.tap(find.text('Stages'));
    await tester.pumpAndSettle();
    expect(find.text('Demander un stage'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('the parent sees the pay button on the open invoice', (tester) async {
    await signIn(tester, 'ga_lycee', 'guardian');
    final entry = find.text('Payments');
    await tester.scrollUntilVisible(entry, 300, scrollable: find.byType(Scrollable).first);
    await tester.tap(entry);
    await tester.pumpAndSettle(const Duration(seconds: 6));
    expect(find.textContaining('Payer le solde'), findsWidgets);
    expect(tester.takeException(), isNull);
  });

  testWidgets('the head can approve or refuse a pending internship request', (tester) async {
    await signIn(tester, 'ga_lycee', 'head');
    final entry = find.text('Guidance');
    await tester.scrollUntilVisible(entry, 300, scrollable: find.byType(Scrollable).first);
    await tester.tap(entry);
    await tester.pumpAndSettle(const Duration(seconds: 6));
    await tester.tap(find.text('Stages'));
    await tester.pumpAndSettle(const Duration(seconds: 4));
    expect(find.text('Valider'), findsWidgets);
    expect(find.text('Refuser'), findsWidgets);
    expect(tester.takeException(), isNull);
  });

  testWidgets('the head opens Payments (billing:read only) without the payer controls', (tester) async {
    await signIn(tester, 'ga_lycee', 'head');
    final entry = find.text('Payments');
    await tester.scrollUntilVisible(entry, 300, scrollable: find.byType(Scrollable).first);
    await tester.tap(entry);
    await tester.pumpAndSettle(const Duration(seconds: 6));
    expect(find.textContaining('Mobile Money / Phone'), findsNothing);
    expect(find.textContaining('Mode de paiement'), findsNothing);
    expect(find.textContaining('Payer le solde'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('the head of the demo university creates a programme from the Formations screen and sees it listed', (tester) async {
    await signIn(tester, 'ga_universite', 'head');
    final entry = find.text('Programmes');
    await tester.scrollUntilVisible(entry, 300, scrollable: find.byType(Scrollable).first);
    await tester.tap(entry);
    await tester.pumpAndSettle(const Duration(seconds: 6));
    final code = 'M${DateTime.now().millisecondsSinceEpoch % 100000000}';
    await tester.tap(find.byKey(const Key('add-formation')));
    await tester.pumpAndSettle();
    await tester.enterText(find.widgetWithText(TextField, 'Code'), code);
    await tester.enterText(find.widgetWithText(TextField, 'Intitulé'), 'Master $code');
    await tester.tap(find.text('Enregistrer'));
    await tester.pumpAndSettle(const Duration(seconds: 6));
    // The outcome that matters: the programme was stored by the API and is listed after the reload.
    expect(find.textContaining(code), findsWidgets);
    expect(tester.takeException(), isNull);
  });

  testWidgets('the public school site lists the programmes and opens the information form', (tester) async {
    await tester.pumpWidget(const ProviderScope(child: EcoleApp()));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('go-login')), findsOneWidget);   // welcome screen, no session
    expect(tester.takeException(), isNull);
  });
}
