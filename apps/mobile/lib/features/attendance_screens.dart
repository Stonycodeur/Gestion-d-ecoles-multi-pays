import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../core/qr_scanner.dart';
import '../core/session.dart';
import 'pedagogy_screens.dart' show cacheProvider;

bool _fr(BuildContext c) => Localizations.localeOf(c).languageCode == 'fr';

String _today() {
  final d = DateTime.now();
  String two(int n) => n.toString().padLeft(2, '0');
  return '${d.year}-${two(d.month)}-${two(d.day)}';
}

/// Attendance by badge for staff: type or scan (RFID readers type the code) a badge, see the live roll of the class, close the roll.
class AttendanceScanScreen extends ConsumerStatefulWidget {
  const AttendanceScanScreen({super.key});
  @override
  ConsumerState<AttendanceScanScreen> createState() => _AttendanceScanState();
}

class _AttendanceScanState extends ConsumerState<AttendanceScanScreen> {
  final _code = TextEditingController();
  List<Map<String, dynamic>> classes = [];
  List<Map<String, dynamic>> roll = [];
  String? classId;
  String message = '';
  bool error = false;

  @override
  void initState() {
    super.initState();
    _loadClasses();
  }

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  Future<dynamic> _get(String path) async {
    final s = ref.read(sessionProvider);
    return (await ref.read(apiProvider).getJson(s.school!, s.token!, path, ref.read(cacheProvider))).data;
  }

  Future<dynamic> _post(String path, Map<String, dynamic> body) {
    final s = ref.read(sessionProvider);
    return ref.read(apiProvider).postOnline(s.school!, s.token!, path, body);
  }

  Future<void> _loadClasses() async {
    try {
      final raw = await _get('/classes');
      final list = raw is Map ? raw['data'] as List : raw as List;
      if (!mounted) return;
      setState(() => classes = [for (final c in list) Map<String, dynamic>.from(c as Map)]);
    } catch (e) {
      if (mounted) setState(() { message = e.toString(); error = true; });
    }
  }

  Future<void> _loadRoll() async {
    if (classId == null) return;
    try {
      final raw = await _get('/attendance/roll?class_id=$classId&date=${_today()}');
      if (!mounted) return;
      setState(() => roll = [for (final r in (raw as List)) Map<String, dynamic>.from(r as Map)]);
    } catch (e) {
      if (mounted) setState(() { message = e.toString(); error = true; });
    }
  }

  Future<void> _scan(bool fr) async {
    final code = _code.text.trim();
    if (code.isEmpty) return;
    try {
      final r = await _post('/attendance/scan', {'code': code}) as Map;
      _code.clear();
      setState(() {
        error = false;
        message = r['duplicate'] == true
            ? (fr ? '${r['student']} : déjà pointé.' : '${r['student']}: already scanned.')
            : (fr ? '${r['student']} : ${r['status']}' : '${r['student']}: ${r['status']}');
      });
      await _loadRoll();
    } catch (e) {
      setState(() { error = true; message = fr ? 'Badge inconnu, révoqué ou accès refusé.' : 'Unknown or revoked badge, or access denied.'; });
    }
  }

  Future<void> _close(bool fr) async {
    if (classId == null) return;
    try {
      final r = await _post('/attendance/close', {'class_id': classId, 'on_date': _today()}) as Map;
      setState(() { error = false; message = fr ? '${r['absent']} absence(s) enregistrée(s).' : '${r['absent']} absence(s) recorded.'; });
      await _loadRoll();
    } catch (e) {
      setState(() { error = true; message = e.toString(); });
    }
  }

  @override
  Widget build(BuildContext context) {
    final fr = _fr(context);
    return Scaffold(
      appBar: AppBar(title: Text(fr ? 'Pointage par badge' : 'Badge attendance')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        DropdownButtonFormField<String>(
          value: classId,
          decoration: InputDecoration(labelText: fr ? 'Classe' : 'Class'),
          items: [for (final c in classes) DropdownMenuItem(value: '${c['id']}', child: Text('${c['name']}'))],
          onChanged: (v) { setState(() => classId = v); _loadRoll(); },
        ),
        const SizedBox(height: 12),
        TextField(
          controller: _code,
          autocorrect: false,
          textInputAction: TextInputAction.done,
          decoration: InputDecoration(labelText: fr ? 'Code du badge (QR ou carte RFID)' : 'Badge code (QR or RFID card)',
            suffixIcon: IconButton(
              tooltip: fr ? 'Scanner avec la caméra' : 'Scan with the camera', icon: const Icon(Icons.qr_code_scanner),
              onPressed: () async {
                final c = await scanQr(context, title: fr ? 'Scanner un badge' : 'Scan a badge', hint: fr ? 'Place le QR du badge dans le cadre. La caméra n’est utilisée que pour lire le code.' : 'Point the camera at the badge QR. The camera is only used to read the code.');
                if (c != null) { _code.text = c; await _scan(fr); }
              })),
          onSubmitted: (_) => _scan(fr),
        ),
        const SizedBox(height: 8),
        Row(children: [
          Expanded(child: FilledButton(onPressed: () => _scan(fr), child: Text(fr ? 'Pointer' : 'Scan'))),
          const SizedBox(width: 8),
          Expanded(child: OutlinedButton(onPressed: classId == null ? null : () => _close(fr), child: Text(fr ? 'Clôturer l’appel' : 'Close the roll'))),
        ]),
        if (message.isNotEmpty) Padding(padding: const EdgeInsets.symmetric(vertical: 12), child: Semantics(liveRegion: true, child: Text(message, style: TextStyle(color: error ? Theme.of(context).colorScheme.error : null)))),
        const Divider(),
        for (final r in roll)
          ListTile(
            dense: true,
            title: Text('${r['last_name']} ${r['first_name']}'),
            trailing: Text(r['status'] == null ? '—' : (r['status'] == 'late' ? '${fr ? 'Retard' : 'Late'} ${r['minutes_late']} min' : (fr ? 'Présent' : 'Present'))),
          ),
      ]),
    );
  }
}
