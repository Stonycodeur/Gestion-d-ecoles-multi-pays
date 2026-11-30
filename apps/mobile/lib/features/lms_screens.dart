import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../core/navigation.dart';
import '../core/session.dart';
import 'pedagogy_screens.dart' show cacheProvider;

Future<dynamic> _get(WidgetRef ref, String path) async {
  final s = ref.read(sessionProvider);
  return (await ref.read(apiProvider).getJson(s.school!, s.token!, path, ref.read(cacheProvider))).data;
}

Future<dynamic> _post(WidgetRef ref, String path, Map<String, dynamic> body) {
  final s = ref.read(sessionProvider);
  return ref.read(apiProvider).postOnline(s.school!, s.token!, path, body);
}

bool _fr(BuildContext c) => Localizations.localeOf(c).languageCode == 'fr';

String _when(String? iso, bool fr) {
  if (iso == null) return '';
  final d = DateTime.tryParse(iso)?.toLocal();
  if (d == null) return iso;
  String two(int n) => n.toString().padLeft(2, '0');
  return fr ? '${two(d.day)}/${two(d.month)}/${d.year} ${two(d.hour)}:${two(d.minute)}' : '${d.year}-${two(d.month)}-${two(d.day)} ${two(d.hour)}:${two(d.minute)}';
}

/// Shared list scaffold: loads a JSON list (cached offline), pull to refresh, empty and error states.
class _LmsList extends ConsumerStatefulWidget {
  final String title, path, emptyFr, emptyEn;
  final Widget Function(BuildContext, Map<String, dynamic>, Future<void> Function()) tile;
  const _LmsList({required this.title, required this.path, required this.emptyFr, required this.emptyEn, required this.tile});
  @override
  ConsumerState<_LmsList> createState() => _LmsListState();
}

class _LmsListState extends ConsumerState<_LmsList> {
  List<Map<String, dynamic>>? rows;
  String error = '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final raw = await _get(ref, widget.path);
      if (!mounted) return;
      setState(() { rows = [for (final r in (raw as List)) Map<String, dynamic>.from(r as Map)]; error = ''; });
    } catch (e) {
      if (!mounted) return;
      setState(() { rows = rows ?? []; error = e.toString(); });
    }
  }

  @override
  Widget build(BuildContext context) {
    final fr = _fr(context);
    return Scaffold(
      appBar: AppBar(title: Text(widget.title)),
      body: rows == null
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _load,
              child: rows!.isEmpty
                  ? ListView(children: [Padding(padding: const EdgeInsets.all(24), child: Text(error.isNotEmpty ? error : (fr ? widget.emptyFr : widget.emptyEn)))])
                  : ListView.separated(
                      itemCount: rows!.length,
                      separatorBuilder: (_, __) => const Divider(height: 1),
                      itemBuilder: (c, i) => widget.tile(c, rows![i], _load)),
            ),
    );
  }
}

/// Courses: structured content with the student's progress; a student marks items as done.
class LmsCoursesScreen extends ConsumerWidget {
  final SchoolNav nav;
  const LmsCoursesScreen({super.key, required this.nav});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final fr = _fr(context);
    return _LmsList(
      title: fr ? 'Cours en ligne' : 'Online courses', path: '/lms/courses', emptyFr: 'Aucun cours.', emptyEn: 'No courses.',
      tile: (c, r, reload) => ListTile(
        title: Text('${r['title']}'),
        subtitle: Text([if (r['subject'] != null) '${r['subject']}', '${r['items_count']} ${fr ? 'contenu(s)' : 'item(s)'}'].join(' · ')),
        trailing: nav.has('lms:learn') ? SizedBox(width: 56, child: Text('${r['progress']}%', textAlign: TextAlign.end)) : null,
        onTap: () async {
          await Navigator.of(c).push(MaterialPageRoute(builder: (_) => _CourseDetail(id: '${r['id']}', learn: nav.has('lms:learn'))));
          await reload();
        },
      ),
    );
  }
}

class _CourseDetail extends ConsumerStatefulWidget {
  final String id;
  final bool learn;
  const _CourseDetail({required this.id, required this.learn});
  @override
  ConsumerState<_CourseDetail> createState() => _CourseDetailState();
}

class _CourseDetailState extends ConsumerState<_CourseDetail> {
  Map<String, dynamic>? course;
  String error = '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final raw = await _get(ref, '/lms/courses/${widget.id}');
      if (mounted) setState(() => course = Map<String, dynamic>.from(raw as Map));
    } catch (e) {
      if (mounted) setState(() => error = e.toString());
    }
  }

  Future<void> _done(String itemId) async {
    try {
      await _post(ref, '/lms/items/$itemId/complete', {});
      await _load();
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(_fr(context) ? 'Connexion requise pour valider une étape.' : 'A connection is needed to mark a step as done.')));
    }
  }

  @override
  Widget build(BuildContext context) {
    final fr = _fr(context);
    final c = course;
    final items = c == null ? <Map<String, dynamic>>[] : [for (final i in (c['items'] as List)) Map<String, dynamic>.from(i as Map)];
    final sections = <String>[for (final i in items) '${i['section']}'].toSet().toList();
    return Scaffold(
      appBar: AppBar(title: Text(c == null ? (fr ? 'Cours' : 'Course') : '${c['title']}')),
      body: c == null
          ? Center(child: error.isEmpty ? const CircularProgressIndicator() : Text(error))
          : ListView(padding: const EdgeInsets.all(16), children: [
              if (c['description'] != null) Padding(padding: const EdgeInsets.only(bottom: 12), child: Text('${c['description']}')),
              if (widget.learn) Padding(padding: const EdgeInsets.only(bottom: 12), child: LinearProgressIndicator(value: ((c['progress'] as num?) ?? 0) / 100)),
              for (final s in sections) ...[
                Text(s, style: Theme.of(context).textTheme.titleMedium),
                for (final i in items.where((x) => '${x['section']}' == s))
                  Card(child: ListTile(
                    title: Text('${i['title']}'),
                    subtitle: Text([if (i['content'] != null) '${i['content']}', if (i['url'] != null) '${i['url']}'].join('\n')),
                    trailing: widget.learn ? (i['done'] == true ? const Icon(Icons.check_circle, color: Colors.green, semanticLabel: 'done') : TextButton(onPressed: () => _done('${i['id']}'), child: Text(fr ? 'Terminé' : 'Done'))) : null,
                  )),
              ],
            ]),
    );
  }
}

/// Virtual classes: video sessions; the link can be copied and opened in the browser or the video app.
class LmsVirtualScreen extends ConsumerWidget {
  const LmsVirtualScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final fr = _fr(context);
    return _LmsList(
      title: fr ? 'Classes virtuelles' : 'Virtual classes', path: '/lms/virtual-classes', emptyFr: 'Aucune séance.', emptyEn: 'No sessions.',
      tile: (c, r, reload) => ListTile(
        title: Text('${r['title']}'),
        subtitle: Text('${r['class_name']} · ${_when('${r['starts_at']}', fr)} · ${r['duration_min']} min\n${r['room_url']}'),
        isThreeLine: true,
        trailing: IconButton(
          icon: const Icon(Icons.copy, semanticLabel: 'copy'),
          tooltip: fr ? 'Copier le lien' : 'Copy link',
          onPressed: () async {
            await Clipboard.setData(ClipboardData(text: '${r['room_url']}'));
            if (c.mounted) ScaffoldMessenger.of(c).showSnackBar(SnackBar(content: Text(fr ? 'Lien copié.' : 'Link copied.')));
          },
        ),
      ),
    );
  }
}

/// Homework: students read the instructions and hand in a text; teachers see the counts (grading and similarity review are on the web).
class LmsAssignmentsScreen extends ConsumerWidget {
  final SchoolNav nav;
  const LmsAssignmentsScreen({super.key, required this.nav});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final fr = _fr(context);
    final learn = nav.has('lms:learn');
    return _LmsList(
      title: fr ? 'Devoirs' : 'Homework', path: '/lms/assignments', emptyFr: 'Aucun devoir.', emptyEn: 'No homework.',
      tile: (c, r, reload) {
        final graded = r['score'] != null;
        final sub = learn
            ? (r['submission_id'] != null ? '${fr ? 'Rendu' : 'Handed in'}${graded ? ' — ${r['score']}/${r['max_score']}' : ''}' : (fr ? 'À rendre' : 'To do'))
            : '${r['submissions_count']} ${fr ? 'rendu(s)' : 'submission(s)'}${(r['flagged_count'] ?? 0) > 0 ? ' · ${r['flagged_count']} ${fr ? 'à vérifier' : 'to check'}' : ''}';
        return ListTile(
          title: Text('${r['title']}'),
          subtitle: Text('${fr ? 'Avant le' : 'Due'} ${_when('${r['due_at']}', fr)}\n$sub'),
          isThreeLine: true,
          onTap: learn && !graded ? () async { if (await _handIn(c, ref, r)) await reload(); } : null,
        );
      },
    );
  }

  Future<bool> _handIn(BuildContext context, WidgetRef ref, Map<String, dynamic> a) async {
    final fr = _fr(context);
    final ctl = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (d) => AlertDialog(
        title: Text('${a['title']}'),
        content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (a['instructions'] != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text('${a['instructions']}')),
          TextField(controller: ctl, minLines: 5, maxLines: 12, decoration: InputDecoration(labelText: fr ? 'Votre devoir' : 'Your work')),
        ])),
        actions: [
          TextButton(onPressed: () => Navigator.pop(d, false), child: Text(fr ? 'Annuler' : 'Cancel')),
          FilledButton(onPressed: () => Navigator.pop(d, true), child: Text(fr ? 'Rendre' : 'Hand in')),
        ],
      ),
    );
    if (ok != true || ctl.text.trim().isEmpty) return false;
    try {
      await _post(ref, '/lms/assignments/${a['id']}/submit', {'content': ctl.text});
      if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(fr ? 'Devoir rendu.' : 'Homework handed in.')));
      return true;
    } catch (e) {
      if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
      return false;
    }
  }
}

/// Online exams: the list, and the proctored exam itself (the app reports when it goes to the background).
class LmsExamsScreen extends ConsumerWidget {
  final SchoolNav nav;
  const LmsExamsScreen({super.key, required this.nav});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final fr = _fr(context);
    final learn = nav.has('lms:learn');
    return _LmsList(
      title: fr ? 'Examens en ligne' : 'Online exams', path: '/lms/exams', emptyFr: 'Aucun examen.', emptyEn: 'No exams.',
      tile: (c, r, reload) {
        final done = r['submitted_at'] != null;
        final can = learn && r['status'] == 'published' && !done;
        return ListTile(
          title: Text('${r['title']}'),
          subtitle: Text('${_when('${r['starts_at']}', fr)} · ${r['duration_min']} min · ${r['questions']} ${fr ? 'question(s)' : 'question(s)'}'),
          trailing: done ? Text('${r['score']}/${r['max_score']}') : (can ? FilledButton(onPressed: () async {
            await Navigator.of(c).push(MaterialPageRoute(builder: (_) => _ExamRun(examId: '${r['id']}')));
            await reload();
          }, child: Text(r['attempt_id'] != null ? (fr ? 'Reprendre' : 'Resume') : (fr ? 'Commencer' : 'Start'))) : Text('${r['status']}')),
        );
      },
    );
  }
}

class _ExamRun extends ConsumerStatefulWidget {
  final String examId;
  const _ExamRun({required this.examId});
  @override
  ConsumerState<_ExamRun> createState() => _ExamRunState();
}

class _ExamRunState extends ConsumerState<_ExamRun> with WidgetsBindingObserver {
  Map<String, dynamic>? exam;
  final Map<String, dynamic> answers = {};
  Timer? timer;
  int left = 0;
  String error = '';
  bool finishing = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _start();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    timer?.cancel();
    super.dispose();
  }

  Future<void> _start() async {
    try {
      final r = Map<String, dynamic>.from(await _post(ref, '/lms/exams/${widget.examId}/start', {}) as Map);
      final a = r['answers'];
      if (a is Map) answers.addAll(Map<String, dynamic>.from(a));
      final end = DateTime.parse('${r['deadline']}');
      timer = Timer.periodic(const Duration(seconds: 1), (_) {
        final s = end.difference(DateTime.now()).inSeconds;
        if (!mounted) return;
        setState(() => left = s < 0 ? 0 : s);
        if (s <= 0) _finish(true);
      });
      if (mounted) setState(() => exam = r);
    } catch (e) {
      if (mounted) setState(() => error = e.toString());
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    final e = exam;
    if (e == null || e['proctoring'] != true || finishing) return;
    if (state == AppLifecycleState.paused || state == AppLifecycleState.inactive) {
      _post(ref, '/lms/attempts/${e['attempt_id']}/events', {'kind': 'tab_hidden'}).catchError((_) => null);
    }
  }

  Future<void> _finish(bool auto) async {
    final e = exam;
    if (e == null || finishing) return;
    finishing = true;
    timer?.cancel();
    try {
      final r = Map<String, dynamic>.from(await _post(ref, '/lms/attempts/${e['attempt_id']}/finish', {'answers': answers}) as Map);
      if (!mounted) return;
      final fr = _fr(context);
      await showDialog<void>(context: context, builder: (d) => AlertDialog(
        title: Text(fr ? 'Examen rendu' : 'Exam handed in'),
        content: Text('${auto ? (fr ? 'Temps écoulé. ' : 'Time is up. ') : ''}${fr ? 'Résultat' : 'Result'} : ${r['score']}/${r['max']}'),
        actions: [TextButton(onPressed: () => Navigator.pop(d), child: const Text('OK'))],
      ));
      if (mounted) Navigator.of(context).pop();
    } catch (err) {
      finishing = false;
      if (mounted) setState(() => error = err.toString());
    }
  }

  @override
  Widget build(BuildContext context) {
    final fr = _fr(context);
    final e = exam;
    final qs = e == null ? <Map<String, dynamic>>[] : [for (final q in (e['questions'] as List)) Map<String, dynamic>.from(q as Map)];
    return Scaffold(
      appBar: AppBar(title: Text(e == null ? (fr ? 'Examen' : 'Exam') : '${e['title']}'), actions: [
        if (e != null) Center(child: Padding(padding: const EdgeInsets.only(right: 16), child: Semantics(label: fr ? 'Temps restant' : 'Time left', child: Text('${left ~/ 60}:${(left % 60).toString().padLeft(2, '0')}')))),
      ]),
      body: e == null
          ? Center(child: error.isEmpty ? const CircularProgressIndicator() : Padding(padding: const EdgeInsets.all(24), child: Text(error)))
          : ListView(padding: const EdgeInsets.all(16), children: [
              if (e['proctoring'] == true) Padding(padding: const EdgeInsets.only(bottom: 12), child: Text(fr ? 'Examen surveillé : quitter l’application est signalé à l’enseignant.' : 'Proctored exam: leaving the app is reported to the teacher.')),
              if (error.isNotEmpty) Padding(padding: const EdgeInsets.only(bottom: 12), child: Text(error, style: const TextStyle(color: Colors.red))),
              for (var i = 0; i < qs.length; i++) _question(i, qs[i], fr),
              FilledButton(onPressed: () => _finish(false), child: Text(fr ? 'Rendre l’examen' : 'Hand in the exam')),
            ]),
    );
  }

  Widget _question(int i, Map<String, dynamic> q, bool fr) {
    final id = '${q['id']}';
    final kind = '${q['kind']}';
    return Card(child: Padding(padding: const EdgeInsets.all(12), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text('${i + 1}. ${q['prompt']} (${q['points']} pt)', style: Theme.of(context).textTheme.titleSmall),
      if (kind == 'mcq')
        for (var k = 0; k < (q['options'] as List).length; k++)
          CheckboxListTile(
            dense: true,
            title: Text('${(q['options'] as List)[k]}'),
            value: (answers[id] is List ? (answers[id] as List).contains(k) : answers[id] == k),
            onChanged: (v) => setState(() {
              final cur = answers[id] is List ? List<int>.from((answers[id] as List).map((x) => (x as num).toInt())) : (answers[id] == null ? <int>[] : <int>[(answers[id] as num).toInt()]);
              v == true ? cur.add(k) : cur.remove(k);
              answers[id] = cur;
            }),
          ),
      if (kind == 'truefalse')
        for (final v in [true, false])
          RadioListTile<bool>(dense: true, title: Text(v ? (fr ? 'Vrai' : 'True') : (fr ? 'Faux' : 'False')), value: v, groupValue: answers[id] as bool?, onChanged: (x) => setState(() => answers[id] = x)),
      if (kind == 'short')
        TextFormField(initialValue: answers[id] as String?, onChanged: (v) => answers[id] = v, decoration: InputDecoration(labelText: fr ? 'Votre réponse' : 'Your answer')),
    ])));
  }
}
