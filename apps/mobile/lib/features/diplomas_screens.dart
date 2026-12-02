import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:path_provider/path_provider.dart';
import '../core/session.dart';
import 'pedagogy_screens.dart' show cacheProvider;

/// Diplomas and certificates of the student (or of the linked children): serial number, status and the public verification address printed in the QR code.
class DiplomasScreen extends ConsumerStatefulWidget {
  const DiplomasScreen({super.key});
  @override
  ConsumerState<DiplomasScreen> createState() => _DiplomasState();
}

class _DiplomasState extends ConsumerState<DiplomasScreen> {
  List<Map<String, dynamic>> rows = [];
  String error = '';

  /// Downloads the official PDF (letterhead, QR code) and keeps a copy in the app documents. The bearer token cannot go through a plain link.
  Future<void> _download(Map<String, dynamic> d, bool fr) async {
    final s = ref.read(sessionProvider);
    final messenger = ScaffoldMessenger.of(context);
    try {
      final f = await ref.read(apiProvider).getBytes(s.school!, s.token!, '/diplomas/${d['id']}/pdf?locale=${fr ? 'fr' : 'en'}');
      final dir = await getApplicationDocumentsDirectory();
      final name = 'diplome_${'${d['serial']}'.replaceAll(RegExp(r'[^\w.\-]'), '_')}.pdf';
      await File('${dir.path}/$name').writeAsBytes(f.bytes, flush: true);
      messenger.showSnackBar(SnackBar(content: Text(fr ? '$name enregistré (${(f.bytes.length / 1024).ceil()} Ko).' : '$name saved (${(f.bytes.length / 1024).ceil()} KB).')));
    } catch (_) {
      messenger.showSnackBar(SnackBar(content: Text(fr ? 'Téléchargement impossible : connexion requise.' : 'Download failed: a connection is required.')));
    }
  }
  bool loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final s = ref.read(sessionProvider);
    try {
      final r = await ref.read(apiProvider).getJson(s.school!, s.token!, '/diplomas', ref.read(cacheProvider));
      final list = r.data is Map ? (r.data as Map)['data'] as List : r.data as List;
      if (!mounted) return;
      setState(() { rows = [for (final x in list) Map<String, dynamic>.from(x as Map)]; loading = false; });
    } catch (e) {
      if (mounted) setState(() { error = e.toString(); loading = false; });
    }
  }

  @override
  Widget build(BuildContext context) {
    final fr = Localizations.localeOf(context).languageCode == 'fr';
    return Scaffold(
      appBar: AppBar(title: Text(fr ? 'Diplômes et attestations' : 'Diplomas and certificates')),
      body: loading
          ? const Center(child: CircularProgressIndicator())
          : error.isNotEmpty
              ? Center(child: Text(error))
              : rows.isEmpty
                  ? Center(child: Text(fr ? 'Aucun document.' : 'No documents.'))
                  : ListView(children: [
                      for (final d in rows)
                        ListTile(
                          title: Text('${d['title']}${d['mention'] != null ? ' — ${d['mention']}' : ''}'),
                          subtitle: SelectableText('${d['serial']} · ${d['status'] == 'active' ? (fr ? 'Valide' : 'Valid') : (fr ? 'Annulé' : 'Cancelled')}\n${d['verify_url']}'),
                          isThreeLine: true,
                          trailing: IconButton(tooltip: fr ? 'Télécharger le PDF' : 'Download the PDF', icon: const Icon(Icons.picture_as_pdf_outlined), onPressed: () => _download(d, fr)),
                        ),
                    ]),
    );
  }
}
