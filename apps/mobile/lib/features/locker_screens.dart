import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:path_provider/path_provider.dart';
import '../core/error_view.dart';
import '../core/session.dart';
import 'pedagogy_screens.dart' show cacheProvider;

/// Digital locker: official documents of the student (or of each linked child), kept for a limited time.
/// Filing documents is done by the school on the web; here they are read and downloaded.
class LockerScreen extends ConsumerStatefulWidget {
  const LockerScreen({super.key});
  @override
  ConsumerState<LockerScreen> createState() => _LockerState();
}

class _LockerState extends ConsumerState<LockerScreen> {
  List<Map<String, dynamic>> students = [];
  String? sid;
  late Future<List<Map<String, dynamic>>> _docs = Future.value(const []);
  Object? loadError;
  bool loading = true;

  @override
  void initState() {
    super.initState();
    _init();
  }

  Future<void> _init() async {
    final s = ref.read(sessionProvider);
    try {
      final r = await ref.read(apiProvider).getJson(s.school!, s.token!, '/me/students', ref.read(cacheProvider));
      final list = (r.data as List).map((x) => Map<String, dynamic>.from(x as Map)).toList();
      if (!mounted) return;
      setState(() { students = list; sid = list.isEmpty ? null : '${list.first['id']}'; loading = false; if (sid != null) _docs = _load(sid!); });
    } catch (e) {
      if (mounted) setState(() { loadError = e; loading = false; });
    }
  }

  Future<List<Map<String, dynamic>>> _load(String id) async {
    final s = ref.read(sessionProvider);
    final r = await ref.read(apiProvider).getJson(s.school!, s.token!, '/students/$id/locker', ref.read(cacheProvider));
    return (r.data as List).map((x) => Map<String, dynamic>.from(x as Map)).toList();
  }

  static String _ext(String type) => switch (type) { 'application/pdf' => 'pdf', 'image/png' => 'png', 'image/jpeg' => 'jpg', _ => 'bin' };

  Future<void> _download(Map<String, dynamic> d, bool fr) async {
    final s = ref.read(sessionProvider);
    final messenger = ScaffoldMessenger.of(context);
    try {
      final f = await ref.read(apiProvider).getBytes(s.school!, s.token!, '/locker/${d['id']}/download');
      final dir = await getApplicationDocumentsDirectory();
      final name = '${'${d['title']}'.replaceAll(RegExp(r'[^\w.\-]'), '_')}.${_ext(f.contentType.split(';').first)}';
      await File('${dir.path}/$name').writeAsBytes(f.bytes, flush: true);
      messenger.showSnackBar(SnackBar(content: Text(fr ? '$name enregistré (${(f.bytes.length / 1024).ceil()} Ko).' : '$name saved (${(f.bytes.length / 1024).ceil()} KB).')));
    } catch (_) {
      messenger.showSnackBar(SnackBar(content: Text(fr ? 'Téléchargement impossible : connexion requise.' : 'Download failed: a connection is required.')));
    }
  }

  @override
  Widget build(BuildContext context) {
    final fr = Localizations.localeOf(context).languageCode == 'fr';
    return Scaffold(
      appBar: AppBar(title: Text(fr ? 'Casier numérique' : 'Digital locker')),
      body: loading
          ? const Center(child: CircularProgressIndicator())
          : loadError != null
              ? ErrorView(loadError!)
              : students.isEmpty
                  ? Center(child: Text(fr ? 'Aucun élève rattaché à ce compte.' : 'No student linked to this account.'))
                  : Column(children: [
                      if (students.length > 1)
                        Padding(
                          padding: const EdgeInsets.all(8),
                          child: DropdownButtonFormField<String>(
                            key: const Key('locker-student'),
                            isExpanded: true,
                            value: sid,
                            decoration: InputDecoration(labelText: fr ? 'Élève' : 'Student'),
                            items: [for (final st in students) DropdownMenuItem(value: '${st['id']}', child: Text('${st['first_name']} ${st['last_name']}'))],
                            onChanged: (v) => setState(() { sid = v; _docs = _load(v!); }),
                          ),
                        ),
                      Expanded(
                        child: FutureBuilder<List<Map<String, dynamic>>>(
                          future: _docs,
                          builder: (c, snap) {
                            if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
                            if (snap.hasError) return ErrorView(snap.error!);
                            final rows = snap.data!;
                            if (rows.isEmpty) return Center(child: Text(fr ? 'Aucun document dans ce casier.' : 'No documents in this locker.'));
                            return ListView(children: [
                              for (final d in rows)
                                ListTile(
                                  title: Text('${d['title']}'),
                                  subtitle: Text('${fr ? 'Conservé jusqu’au' : 'Kept until'} ${'${d['expires_at']}'.substring(0, 10)}'),
                                  trailing: IconButton(icon: const Icon(Icons.download), tooltip: fr ? 'Télécharger' : 'Download', onPressed: () => _download(d, fr)),
                                ),
                            ]);
                          },
                        ),
                      ),
                    ]),
    );
  }
}
