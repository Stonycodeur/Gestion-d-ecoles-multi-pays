import 'dart:io';
import 'package:flutter/material.dart';
import 'package:path_provider/path_provider.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../core/json_cache.dart';
import '../core/offline_queue.dart';
import '../core/session.dart';
import 'oaa_games_screens.dart';

final queueProvider = Provider<OfflineQueue>((ref) => OfflineQueue(ref.read(tokenStoreProvider)));
final cacheProvider = Provider<JsonCache>((ref) => JsonCache(ref.read(tokenStoreProvider)));

/// Generic read-only list screen that works offline (cached answer + banner).
class JsonListScreen extends ConsumerWidget {
  final String title, path;
  final String Function(Map<String, dynamic>) line;
  final List<Widget> actions;
  const JsonListScreen(this.title, this.path, this.line, {this.actions = const []});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = ref.watch(sessionProvider);
    return Scaffold(
      appBar: AppBar(title: Text(title), actions: actions),
      body: FutureBuilder(
        future: ref.read(apiProvider).getJson(s.school!, s.token!, path, ref.read(cacheProvider)),
        builder: (c, snap) {
          if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
          if (snap.hasError) return Center(child: Text('${snap.error}'));
          final r = snap.data!;
          final rows = (r.data as List).cast<Map<String, dynamic>>();
          return Column(children: [
            if (r.fromCache) const MaterialBanner(content: Text('Hors ligne / Offline'), actions: [SizedBox()]),
            Expanded(child: ListView(children: [for (final m in rows) ListTile(title: Text(line(m)))])),
          ]);
        },
      ),
    );
  }
}

String attachmentSize(num bytes) => bytes >= 1048576 ? '${(bytes / 1048576).toStringAsFixed(1)} Mo' : '${(bytes / 1024).ceil()} Ko';

/// Class log: homework, attachments (downloaded with the session token, offline list from cache) and the linked quiz.
class LessonsScreen extends ConsumerStatefulWidget {
  const LessonsScreen({super.key});
  @override
  ConsumerState<LessonsScreen> createState() => _LessonsState();
}

class _LessonsState extends ConsumerState<LessonsScreen> {
  late Future<({dynamic data, bool fromCache})> _f;
  bool _canWrite = false;
  @override
  void initState() {
    super.initState();
    _f = _load();
    _loadAbility();
  }
  Future<({dynamic data, bool fromCache})> _load() {
    final s = ref.read(sessionProvider);
    return ref.read(apiProvider).getJson(s.school!, s.token!, '/lessons', ref.read(cacheProvider));
  }
  // the same ability the web uses: only a role allowed to write the class log sees the "new lesson" button
  Future<void> _loadAbility() async {
    try {
      final s = ref.read(sessionProvider);
      final r = await ref.read(apiProvider).getJson(s.school!, s.token!, '/me/abilities', ref.read(cacheProvider));
      final ab = (r.data as Map).cast<String, dynamic>();
      if (mounted) setState(() => _canWrite = ab['lessons_write'] == true);
    } catch (_) {}
  }
  Future<void> _compose() async {
    final done = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => const NewLessonScreen()));
    if (done == true && mounted) setState(() => _f = _load());
  }

  Future<void> _open(BuildContext context, WidgetRef ref, String lessonId, Map<String, dynamic> att) async {
    final s = ref.read(sessionProvider);
    final messenger = ScaffoldMessenger.of(context);
    try {
      final f = await ref.read(apiProvider).getBytes(s.school!, s.token!, '/lessons/$lessonId/attachments/${att['id']}');
      if (!context.mounted) return;
      if (f.contentType.startsWith('image/')) {
        await showDialog<void>(context: context, builder: (_) => Dialog(child: InteractiveViewer(child: Image.memory(f.bytes))));
      } else {
        final dir = await getApplicationDocumentsDirectory();
        final name = (att['filename'] as String).replaceAll(RegExp(r'[^\w.\- ]'), '_');
        final file = File('${dir.path}/$name');
        await file.writeAsBytes(f.bytes, flush: true);
        messenger.showSnackBar(SnackBar(content: Text('$name (${attachmentSize(f.bytes.length)}) enregistré / saved')));
      }
    } catch (_) {
      messenger.showSnackBar(const SnackBar(content: Text('Connexion requise pour télécharger / Connection needed to download')));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Cahier de textes')),
      floatingActionButton: _canWrite
          ? FloatingActionButton(key: const Key('new-lesson'), tooltip: 'Nouvelle séance / New lesson', onPressed: _compose, child: const Icon(Icons.edit))
          : null,
      body: FutureBuilder(
        future: _f,
        builder: (c, snap) {
          if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
          if (snap.hasError) return Center(child: Text('${snap.error}'));
          final r = snap.data!;
          final rows = (r.data as List).cast<Map<String, dynamic>>();
          return Column(children: [
            if (r.fromCache) const MaterialBanner(content: Text('Hors ligne / Offline'), actions: [SizedBox()]),
            Expanded(
              child: ListView(children: [
                for (final m in rows)
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(8),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('${(m['on_date'] as String).substring(0, 10)}  ${m['title']}', style: Theme.of(c).textTheme.titleSmall),
                        if (m['homework'] != null) Text('Devoirs / Homework : ${m['homework']}'),
                        for (final a in ((m['attachments'] as List?) ?? const []).cast<Map<String, dynamic>>())
                          ListTile(
                            dense: true,
                            leading: const Icon(Icons.attach_file),
                            title: Text('${a['filename']}'),
                            subtitle: Text(attachmentSize((a['size_bytes'] ?? 0) as num)),
                            onTap: () => _open(c, ref, m['id'] as String, a),
                          ),
                        if (m['quiz_id'] != null)
                          Align(
                            alignment: Alignment.centerLeft,
                            child: TextButton.icon(
                              icon: const Icon(Icons.quiz),
                              label: const Text('QCM / Quiz'),
                              onPressed: () => Navigator.of(c).push(MaterialPageRoute(builder: (_) => QuizPlayerScreen(quizId: m['quiz_id'] as String))),
                            ),
                          ),
                      ]),
                    ),
                  ),
              ]),
            ),
          ]);
        },
      ),
    );
  }
}

class ClassesScreen extends StatelessWidget {
  const ClassesScreen({super.key});
  @override
  Widget build(BuildContext context) => JsonListScreen('Classes', '/classes', (m) => '${m['name']} (${m['level_code']})');
}


/// Writes a class-log entry (same API and rules as the web form). Offline, the entry is queued and sent with its idempotency key on reconnection.
class NewLessonScreen extends ConsumerStatefulWidget {
  const NewLessonScreen({super.key});
  @override
  ConsumerState<NewLessonScreen> createState() => _NewLessonState();
}

class _NewLessonState extends ConsumerState<NewLessonScreen> {
  final _title = TextEditingController();
  final _content = TextEditingController();
  final _homework = TextEditingController();
  late Future<List<List<Map<String, dynamic>>>> _refs;
  String? _cls, _subject, _note;
  bool _busy = false;
  @override
  void initState() {
    super.initState();
    final s = ref.read(sessionProvider);
    Future<List<Map<String, dynamic>>> list(String path) async => ((await ref.read(apiProvider).getJson(s.school!, s.token!, path, ref.read(cacheProvider))).data as List).cast<Map<String, dynamic>>();
    _refs = Future.wait([list('/classes'), list('/subjects')]);
  }
  @override
  void dispose() { _title.dispose(); _content.dispose(); _homework.dispose(); super.dispose(); }
  Future<void> _save() async {
    final s = ref.read(sessionProvider);
    if (_cls == null || _subject == null || _title.text.trim().isEmpty) { setState(() => _note = 'Classe, matière et titre requis / Class, subject and title required'); return; }
    final now = DateTime.now();
    final day = '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
    final body = <String, dynamic>{'class_id': _cls, 'subject_id': _subject, 'on_date': day, 'title': _title.text.trim(), 'content': _content.text.trim()};
    if (_homework.text.trim().isNotEmpty) body['homework'] = _homework.text.trim();
    setState(() { _busy = true; _note = null; });
    try {
      final queued = await ref.read(apiProvider).post(s.school!, s.token!, '/lessons', body, ref.read(queueProvider));
      if (!mounted) return;
      if (queued) { setState(() { _busy = false; _note = 'Hors ligne : séance mise en file / queued'; }); return; }
      Navigator.of(context).pop(true);
    } catch (e) { if (mounted) setState(() { _busy = false; _note = 'Refusé / Refused : $e'; }); }
  }
  DropdownButtonFormField<String> _pick(Key k, String label, List<Map<String, dynamic>> rows, String? value, ValueChanged<String?> on) => DropdownButtonFormField<String>(
        key: k,
        isExpanded: true,
        decoration: InputDecoration(labelText: label),
        value: value,
        items: [for (final r in rows) DropdownMenuItem(value: '${r['id']}', child: Text('${r['name']}', overflow: TextOverflow.ellipsis))],
        onChanged: on,
      );
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Nouvelle séance')),
        body: FutureBuilder(
          future: _refs,
          builder: (c, snap) {
            if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
            if (snap.hasError) return Center(child: Text('${snap.error}'));
            final classes = snap.data![0], subjects = snap.data![1];
            return ListView(padding: const EdgeInsets.all(16), children: [
              _pick(const Key('lesson-class'), 'Classe / Class', classes, _cls, (v) => setState(() => _cls = v)),
              _pick(const Key('lesson-subject'), 'Matière / Subject', subjects, _subject, (v) => setState(() => _subject = v)),
              TextField(key: const Key('lesson-title'), controller: _title, decoration: const InputDecoration(labelText: 'Titre / Title')),
              TextField(key: const Key('lesson-content'), controller: _content, minLines: 2, maxLines: 6, decoration: const InputDecoration(labelText: 'Contenu / Content')),
              TextField(key: const Key('lesson-homework'), controller: _homework, decoration: const InputDecoration(labelText: 'Travail à faire / Homework')),
              if (_note != null) Semantics(liveRegion: true, child: Padding(padding: const EdgeInsets.symmetric(vertical: 8), child: Text(_note!))),
              const SizedBox(height: 12),
              FilledButton(key: const Key('lesson-save'), onPressed: _busy ? null : _save, child: const Text('Enregistrer / Save')),
            ]);
          },
        ),
      );
}
