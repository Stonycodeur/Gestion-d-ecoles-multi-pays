import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;
import '../core/api_client.dart';
import '../core/error_view.dart';
import '../core/session.dart';
import 'pedagogy_screens.dart';
import '../core/push_token.dart';

/// Registers this device for push. Sandbox mode: a local token the API stores like a real FCM/APNs token
/// (the API then writes to push_outbox instead of calling Firebase). With a real Firebase project,
/// firebase_messaging supplies the token instead (docs/INTEGRATIONS.md).
final pushRegistrationProvider = FutureProvider<void>((ref) async {
  final s = ref.watch(sessionProvider);
  if (s.token == null || s.school == null) return;
  final platform = defaultTargetPlatform == TargetPlatform.iOS ? 'ios' : 'android';
  Future<void> register(String token) => http.post(Uri.parse('$apiBase/devices'),
      headers: {'content-type': 'application/json', 'x-tenant': s.school!, 'authorization': 'Bearer ${s.token}'},
      body: jsonEncode({'platform': platform, 'token': token}));
  try {
    // Real FCM/APNs token when Firebase is configured for this build, otherwise a local sandbox token (same API flow).
    final real = await realPushToken();
    await register(real ?? 'sandbox-${s.school}-${s.token!.hashCode}');
    listenPushTokenRefresh((t) { register(t).catchError((_) => http.Response('', 0)); });
  } catch (_) {/* offline: retried at next start */}
});

/// News, polls and events in one screen with three tabs. Publishing (news, polls, events, newsletter) is a task of the school and stays on the web.
class NewsScreen extends StatelessWidget {
  const NewsScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final fr = Localizations.localeOf(context).languageCode == 'fr';
    return DefaultTabController(
      length: 3,
      child: Scaffold(
        appBar: AppBar(
          title: Text(fr ? 'Actualités' : 'News'),
          bottom: TabBar(tabs: [Tab(text: fr ? 'Actualités' : 'News'), Tab(text: fr ? 'Sondages' : 'Polls'), Tab(text: fr ? 'Événements' : 'Events')]),
        ),
        body: const TabBarView(children: [_NewsTab(), SurveysTab(), _EventsTab()]),
      ),
    );
  }
}

class _NewsTab extends ConsumerWidget {
  const _NewsTab();
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = ref.watch(sessionProvider);
    return FutureBuilder(
      future: ref.read(apiProvider).getJson(s.school!, s.token!, '/news', ref.read(cacheProvider)),
      builder: (c, snap) {
        if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
        if (snap.hasError) return ErrorView(snap.error!);
        final rows = (snap.data!.data as List).cast<Map<String, dynamic>>();
        if (rows.isEmpty) return const Center(child: Text('Aucune actualité / No news'));
        return ListView(children: [for (final m in rows) ListTile(title: Text('${m['title']}'), subtitle: Text('${m['body']}'))]);
      },
    );
  }
}

class _EventsTab extends ConsumerWidget {
  const _EventsTab();
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = ref.watch(sessionProvider);
    return FutureBuilder(
      future: ref.read(apiProvider).getJson(s.school!, s.token!, '/events', ref.read(cacheProvider)),
      builder: (c, snap) {
        if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
        if (snap.hasError) return ErrorView(snap.error!);
        final rows = (snap.data!.data as List).cast<Map<String, dynamic>>();
        if (rows.isEmpty) return const Center(child: Text('Aucun événement / No events'));
        return ListView(children: [
          for (final m in rows)
            ListTile(title: Text('${m['title']}'), subtitle: Text('${'${m['starts_at']}'.replaceFirst('T', ' ').substring(0, 16)}${m['location'] != null ? ' · ${m['location']}' : ''}')),
        ]);
      },
    );
  }
}

/// Polls: one vote each; after voting (or when closed) the results are shown.
class SurveysTab extends ConsumerStatefulWidget {
  const SurveysTab({super.key});
  @override
  ConsumerState<SurveysTab> createState() => _SurveysTabState();
}

class _SurveysTabState extends ConsumerState<SurveysTab> {
  late Future<({dynamic data, bool fromCache})> _f;
  final Map<String, List<Map<String, dynamic>>> _results = {};
  String? _note;
  @override
  void initState() { super.initState(); _f = _load(); }
  Future<({dynamic data, bool fromCache})> _load() {
    final s = ref.read(sessionProvider);
    return ref.read(apiProvider).getJson(s.school!, s.token!, '/surveys', ref.read(cacheProvider));
  }
  Future<void> _showResults(String id) async {
    final s = ref.read(sessionProvider);
    try {
      final r = await ref.read(apiProvider).getJson(s.school!, s.token!, '/surveys/$id/results', ref.read(cacheProvider));
      final opts = ((r.data as Map)['options'] as List).map((x) => Map<String, dynamic>.from(x as Map)).toList();
      if (mounted) setState(() => _results[id] = opts);
    } catch (_) {/* offline: results need a connection */}
  }
  Future<void> _vote(String id, int i) async {
    final s = ref.read(sessionProvider);
    try {
      await ref.read(apiProvider).postOnline(s.school!, s.token!, '/surveys/$id/vote', {'option_index': i});
      _note = 'Vote enregistré / Vote recorded';
    } catch (e) {
      _note = '$e'.contains('409') ? 'Vous avez déjà voté / Already voted' : '$e'.contains('400') ? 'Sondage clos / Poll closed' : 'Connexion requise pour voter / A connection is required to vote';
    }
    if (!mounted) return;
    setState(() { _f = _load(); });
    await _showResults(id);
  }
  @override
  Widget build(BuildContext context) => FutureBuilder(
        future: _f,
        builder: (c, snap) {
          if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
          if (snap.hasError) return ErrorView(snap.error!);
          final rows = (snap.data!.data as List).cast<Map<String, dynamic>>();
          if (rows.isEmpty) return const Center(child: Text('Aucun sondage / No polls'));
          return ListView(children: [
            if (_note != null) Padding(padding: const EdgeInsets.all(8), child: Text(_note!, semanticsLabel: _note)),
            for (final sv in rows) _card(sv),
          ]);
        },
      );
  Widget _card(Map<String, dynamic> sv) {
    final id = '${sv['id']}';
    final options = (sv['options'] as List).cast<String>();
    final mine = sv['my_vote'] as int?;
    final closed = sv['closes_at'] != null && DateTime.tryParse('${sv['closes_at']}')?.isBefore(DateTime.now()) == true;
    final res = _results[id];
    return Card(
      margin: const EdgeInsets.all(8),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('${sv['question']}${closed ? ' (clos / closed)' : ''}', style: Theme.of(context).textTheme.titleMedium),
          for (var i = 0; i < options.length; i++)
            if (mine == null && !closed)
              OutlinedButton(key: Key('vote-$id-$i'), onPressed: () => _vote(id, i), child: Text(options[i]))
            else
              Text('${mine == i ? '✔ ' : ''}${options[i]}${res != null ? ' — ${res[i]['votes']}' : ''}'),
          if (mine != null || closed) TextButton(onPressed: () => _showResults(id), child: const Text('Résultats / Results')),
        ]),
      ),
    );
  }
}

class NotificationsScreen extends StatelessWidget {
  const NotificationsScreen({super.key});
  @override
  Widget build(BuildContext context) => JsonListScreen('Notifications', '/notifications', (m) => '${m['title']} — ${m['body']}', actions: [
        IconButton(
          tooltip: 'Canaux SMS / e-mail',
          icon: const Icon(Icons.tune),
          onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const NotificationPrefsScreen())),
        ),
      ]);
}

/// Optional channels: absences and payment reminders also go by SMS and e-mail unless switched off here (push and in-app stay on).
class NotificationPrefsScreen extends ConsumerStatefulWidget {
  const NotificationPrefsScreen({super.key});
  @override
  ConsumerState<NotificationPrefsScreen> createState() => _PrefsState();
}

class _PrefsState extends ConsumerState<NotificationPrefsScreen> {
  Map<String, dynamic>? prefs;
  String message = '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final s = ref.read(sessionProvider);
    try {
      final p = await ref.read(apiProvider).getRaw(s.school!, s.token!, '/me/notification-preferences');
      if (mounted) setState(() => prefs = p);
    } catch (_) {
      if (mounted) setState(() => message = 'Connexion requise / Connection needed');
    }
  }

  Future<void> _set(String key, bool v) async {
    final s = ref.read(sessionProvider);
    try {
      final p = await ref.read(apiProvider).putOnline(s.school!, s.token!, '/me/notification-preferences', {key: v}) as Map<String, dynamic>;
      if (mounted) setState(() => prefs = p);
    } catch (_) {
      if (mounted) setState(() => message = 'Enregistrement impossible hors connexion / Cannot save offline');
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = prefs;
    return Scaffold(
      appBar: AppBar(title: const Text('Canaux de notification')),
      body: ListView(padding: const EdgeInsets.all(12), children: [
        if (message.isNotEmpty) Semantics(liveRegion: true, child: Text(message)),
        const Text('Les notifications dans l’application et les push restent actives. / In-app and push notifications stay on.'),
        if (p != null) ...[
          SwitchListTile(
            title: const Text('SMS (absences, rappels de paiement)'),
            subtitle: Text(p['has_phone'] == true ? 'Numéro enregistré' : 'Aucun numéro enregistré par l’établissement'),
            value: p['sms'] == true,
            onChanged: (v) => _set('sms', v),
          ),
          SwitchListTile(
            title: const Text('E-mail (absences, factures, rappels)'),
            subtitle: Text(p['has_email'] == true ? 'Adresse enregistrée' : 'Aucune adresse enregistrée par l’établissement'),
            value: p['email'] == true,
            onChanged: (v) => _set('email', v),
          ),
        ],
      ]),
    );
  }
}


/// Silent refresh every few seconds while a screen is open: new messages appear without leaving and returning
/// (no Socket.IO on mobile: push wakes the app, this keeps an open conversation current). Only swaps the data when it changed.
mixin LiveRefresh<T extends ConsumerStatefulWidget> on ConsumerState<T> {
  Timer? _live;
  String _seen = '';
  Future<({dynamic data, bool fromCache})> liveLoad();
  void liveApply(Future<({dynamic data, bool fromCache})> f);
  void startLive([Duration every = const Duration(seconds: 8)]) {
    _live = Timer.periodic(every, (_) async {
      try {
        final r = await liveLoad();
        final sig = jsonEncode(r.data);
        if (r.fromCache || sig == _seen || !mounted) return;
        _seen = sig;
        liveApply(Future.value(r));
      } catch (_) { /* offline or refused: keep what is shown */ }
    });
  }
  void stopLive() { _live?.cancel(); }
}

class ThreadsScreen extends ConsumerStatefulWidget {
  const ThreadsScreen({super.key});
  @override
  ConsumerState<ThreadsScreen> createState() => _ThreadsState();
}

class _ThreadsState extends ConsumerState<ThreadsScreen> with LiveRefresh<ThreadsScreen> {
  late Future<({dynamic data, bool fromCache})> _f;
  @override
  void initState() { super.initState(); _f = _load(); startLive(); }
  @override
  void dispose() { stopLive(); super.dispose(); }
  @override
  Future<({dynamic data, bool fromCache})> liveLoad() => _load();
  @override
  void liveApply(Future<({dynamic data, bool fromCache})> f) { if (mounted) setState(() => _f = f); }
  Future<({dynamic data, bool fromCache})> _load() {
    final s = ref.read(sessionProvider);
    return ref.read(apiProvider).getJson(s.school!, s.token!, '/threads', ref.read(cacheProvider));
  }
  Future<void> _compose() async {
    final sent = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => const NewThreadScreen()));
    if (sent == true && mounted) setState(() => _f = _load());
  }
  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Messages')),
      floatingActionButton: FloatingActionButton(
        key: const Key('new-thread'),
        tooltip: 'Nouvelle conversation / New conversation',
        onPressed: _compose,
        child: const Icon(Icons.edit),
      ),
      body: FutureBuilder(
        future: _f,
        builder: (c, snap) {
          if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
          if (snap.hasError) return ErrorView(snap.error!);
          final rows = (snap.data!.data as List).cast<Map<String, dynamic>>();
          return ListView(children: [
            for (final t in rows)
              ListTile(
                title: Text('${t['subject']}'),
                trailing: (t['unread'] as int? ?? 0) > 0 ? CircleAvatar(radius: 12, child: Text('${t['unread']}')) : null,
                onTap: () async {
                  await Navigator.of(context).push(MaterialPageRoute(builder: (_) => ThreadScreen(id: t['id'] as String, subject: '${t['subject']}')));
                  if (mounted) setState(() => _f = _load());
                },
              ),
          ]);
        },
      ),
    );
  }
}

/// Starts a conversation: the recipient comes from the school directory (the API applies the "who may write to whom" rules and refuses the others).
class NewThreadScreen extends ConsumerStatefulWidget {
  const NewThreadScreen({super.key});
  @override
  ConsumerState<NewThreadScreen> createState() => _NewThreadState();
}

class _NewThreadState extends ConsumerState<NewThreadScreen> {
  final _subject = TextEditingController();
  final _body = TextEditingController();
  late Future<({dynamic data, bool fromCache})> _dir;
  String? _to;
  String? _note;
  bool _busy = false;
  @override
  void initState() {
    super.initState();
    final s = ref.read(sessionProvider);
    _dir = ref.read(apiProvider).getJson(s.school!, s.token!, '/directory?writable=1', ref.read(cacheProvider));
  }
  @override
  void dispose() { _subject.dispose(); _body.dispose(); super.dispose(); }
  Future<void> _send() async {
    final s = ref.read(sessionProvider);
    if (_to == null || _subject.text.trim().isEmpty || _body.text.trim().isEmpty) { setState(() => _note = 'Destinataire, objet et message requis / Recipient, subject and message required'); return; }
    setState(() { _busy = true; _note = null; });
    try {
      final queued = await ref.read(apiProvider).post(s.school!, s.token!, '/threads', {'subject': _subject.text.trim(), 'member_ids': [_to], 'body': _body.text.trim()}, ref.read(queueProvider));
      if (!mounted) return;
      if (queued) { setState(() { _busy = false; _note = 'Hors ligne : message mis en file / queued'; }); return; }
      Navigator.of(context).pop(true);
    } catch (e) { if (mounted) setState(() { _busy = false; _note = 'Refusé / Refused : $e'; }); }
  }
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Nouvelle conversation')),
        body: FutureBuilder(
          future: _dir,
          builder: (c, snap) {
            if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
            if (snap.hasError) return ErrorView(snap.error!);
            final people = (snap.data!.data as List).cast<Map<String, dynamic>>();
            return ListView(padding: const EdgeInsets.all(16), children: [
              DropdownButtonFormField<String>(
                key: const Key('thread-recipient'),
                isExpanded: true,
                decoration: const InputDecoration(labelText: 'Destinataire / Recipient'),
                value: _to,
                items: [for (final d in people) DropdownMenuItem(value: '${d['user_id']}', child: Text('${d['display_name']} (${d['role']})', overflow: TextOverflow.ellipsis))],
                onChanged: (v) => setState(() => _to = v),
              ),
              TextField(key: const Key('thread-subject'), controller: _subject, decoration: const InputDecoration(labelText: 'Objet / Subject')),
              TextField(key: const Key('thread-body'), controller: _body, minLines: 2, maxLines: 6, decoration: const InputDecoration(labelText: 'Message')),
              if (_note != null) Semantics(liveRegion: true, child: Padding(padding: const EdgeInsets.symmetric(vertical: 8), child: Text(_note!))),
              const SizedBox(height: 12),
              FilledButton(key: const Key('thread-send'), onPressed: _busy ? null : _send, child: const Text('Envoyer / Send')),
            ]);
          },
        ),
      );
}

class ThreadScreen extends ConsumerStatefulWidget {
  final String id, subject;
  const ThreadScreen({super.key, required this.id, required this.subject});
  @override
  ConsumerState<ThreadScreen> createState() => _ThreadScreenState();
}

class _ThreadScreenState extends ConsumerState<ThreadScreen> with LiveRefresh<ThreadScreen> {
  final _ctl = TextEditingController();
  late Future<({dynamic data, bool fromCache})> _f;
  String? _note;
  @override
  void initState() { super.initState(); _f = _load(); startLive(); }
  @override
  void dispose() { _ctl.dispose(); stopLive(); super.dispose(); }
  @override
  Future<({dynamic data, bool fromCache})> liveLoad() => _load();
  @override
  void liveApply(Future<({dynamic data, bool fromCache})> f) { if (mounted) setState(() => _f = f); }
  Future<({dynamic data, bool fromCache})> _load() {
    final s = ref.read(sessionProvider);
    return ref.read(apiProvider).getJson(s.school!, s.token!, '/threads/${widget.id}', ref.read(cacheProvider));
  }
  Future<void> _send() async {
    final s = ref.read(sessionProvider);
    final text = _ctl.text.trim();
    if (text.isEmpty) return;
    try {
      final queued = await ref.read(apiProvider).post(s.school!, s.token!, '/threads/${widget.id}/messages', {'body': text}, ref.read(queueProvider));
      _ctl.clear();
      setState(() { _note = queued ? 'Hors ligne : message mis en file / queued' : null; _f = _load(); });
    } catch (e) { setState(() => _note = '$e'); }
  }
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(widget.subject)),
        body: Column(children: [
          Expanded(child: FutureBuilder(
            future: _f,
            builder: (c, snap) {
              if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
              if (snap.hasError) return ErrorView(snap.error!);
              final rows = (snap.data!.data as List).cast<Map<String, dynamic>>();
              return ListView(children: [for (final m in rows) ListTile(title: Text('${m['body']}'), subtitle: Text('${m['created_at']}'.substring(0, 16)))]);
            },
          )),
          if (_note != null) Padding(padding: const EdgeInsets.all(8), child: Text(_note!)),
          Padding(padding: const EdgeInsets.all(8), child: Row(children: [
            Expanded(child: TextField(controller: _ctl, decoration: const InputDecoration(hintText: 'Message'), onSubmitted: (_) => _send())),
            IconButton(icon: const Icon(Icons.send), tooltip: 'Envoyer / Send', onPressed: _send),
          ])),
        ]),
      );
}
