import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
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
                        ),
                    ]),
    );
  }
}
