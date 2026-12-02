import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/api_client.dart';
import '../core/navigation.dart';
import '../core/session.dart';
import 'home_screen.dart' show navigationProvider;
import 'pedagogy_screens.dart' show cacheProvider;

bool _fr(BuildContext c) => Localizations.localeOf(c).languageCode == 'fr';

/// Roles the root super-admin can open the school as (same list as the web console).
const viewRoles = <(String, String, String)>[
  ('country_super_admin', 'Super-Admin du pays', 'Country super-admin'), ('admin', 'Administrateur d’école', 'School administrator'), ('head', 'Direction', 'School head'),
  ('teacher', 'Enseignant', 'Teacher'), ('education_assistant', 'Assistant d’éducation', 'Education assistant'), ('accountant', 'Comptable', 'Accountant'),
  ('student', 'Élève / étudiant', 'Student'), ('guardian', 'Parent / tuteur', 'Parent'), ('inspector', 'Inspecteur', 'Inspector'),
];

/// School accounts for administrators: "view as" a person (or, for the root, a whole role) and hand out the country's custom roles.
/// Everything else (creating accounts, passwords, rights) stays on the web console.
class SchoolUsersScreen extends ConsumerStatefulWidget {
  const SchoolUsersScreen({super.key, required this.nav});
  final SchoolNav nav;
  @override
  ConsumerState<SchoolUsersScreen> createState() => _SchoolUsersState();
}

class _SchoolUsersState extends ConsumerState<SchoolUsersScreen> {
  List<Map<String, dynamic>> users = [];
  List<Map<String, dynamic>> customRoles = [];
  String error = '';
  String query = '';
  bool loading = true;

  bool get canAssign => widget.nav.has('roles:manage') || widget.nav.has('country:manage') || widget.nav.has('tenants:manage');

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<dynamic> _get(String path) async {
    final s = ref.read(sessionProvider);
    return (await ref.read(apiProvider).getJson(s.school!, s.token!, path, ref.read(cacheProvider))).data;
  }

  Future<void> _load() async {
    try {
      final raw = await _get('/school/users') as Map;
      users = [for (final u in (raw['users'] as List)) (u as Map).cast<String, dynamic>()];
      if (canAssign && widget.nav.country.isNotEmpty) {
        try {
          final m = await _get('/roles/matrix?country=${widget.nav.country}') as Map;
          customRoles = [for (final r in (m['roles'] as List)) if ((r as Map)['custom'] == true) r.cast<String, dynamic>()];
        } catch (_) { customRoles = []; }
      }
      error = '';
    } catch (e) {
      error = '$e';
    }
    if (mounted) setState(() => loading = false);
  }

  void _viewAs(ViewAs v) {
    ref.read(viewAsProvider.notifier).state = v;
    ApiClient.viewAs = v;
    ref.invalidate(navigationProvider);
    Navigator.of(context).popUntil((r) => r.isFirst);
  }

  Future<void> _assign(Map<String, dynamic> u, String? code) async {
    final fr = _fr(context);
    final s = ref.read(sessionProvider);
    final messenger = ScaffoldMessenger.of(context);
    try {
      await ref.read(apiProvider).putOnline(s.school!, s.token!, '/roles/custom/assign/${widget.nav.slug}/${u['id']}?country=${widget.nav.country}', {'custom_role': code});
      u['custom_role'] = code;
      if (mounted) setState(() {});
      messenger.showSnackBar(SnackBar(content: Text(code == null ? (fr ? 'Rôle personnalisé retiré.' : 'Custom role removed.') : (fr ? 'Rôle personnalisé attribué.' : 'Custom role assigned.'))));
    } catch (_) {
      messenger.showSnackBar(SnackBar(content: Text(fr ? 'Action refusée ou connexion requise.' : 'Refused, or a connection is required.')));
    }
  }

  Future<void> _details(Map<String, dynamic> u) async {
    final fr = _fr(context);
    final name = '${u['name'] ?? u['email'] ?? u['id']}';
    String? current = u['custom_role'] as String?;
    if (canAssign && customRoles.isNotEmpty && current == null) {
      try { final d = await _get('/school/users/${u['id']}') as Map; current = d['custom_role'] as String?; u['custom_role'] = current; } catch (_) {}
    }
    if (!mounted) return;
    await showModalBottomSheet<void>(context: context, showDragHandle: true, builder: (ctx) => SafeArea(child: Padding(padding: const EdgeInsets.all(16), child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(name, style: Theme.of(ctx).textTheme.titleMedium),
      Text('${u['email'] ?? ''} · ${u['role'] ?? ''}'),
      const SizedBox(height: 12),
      FilledButton.icon(
        icon: const Icon(Icons.visibility_outlined),
        label: Text(fr ? 'Voir comme cette personne' : 'View as this person'),
        onPressed: u['manageable'] == true || widget.nav.has('tenants:manage') ? () { Navigator.of(ctx).pop(); _viewAs(ViewAs.user('${u['id']}', name)); } : null,
      ),
      if (canAssign && customRoles.isNotEmpty) ...[
        const SizedBox(height: 12),
        DropdownButtonFormField<String?>(
          value: customRoles.any((r) => r['code'] == current) ? current : null,
          decoration: InputDecoration(labelText: fr ? 'Rôle personnalisé du pays' : 'Country custom role'),
          items: [
            DropdownMenuItem<String?>(value: null, child: Text(fr ? '— aucun (rôle standard) —' : '— none (standard role) —')),
            for (final r in customRoles) DropdownMenuItem<String?>(value: '${r['code']}', child: Text('${fr ? r['label_fr'] : r['label_en']}')),
          ],
          onChanged: (v) { Navigator.of(ctx).pop(); _assign(u, v); },
        ),
      ],
    ]))));
  }

  @override
  Widget build(BuildContext context) {
    final fr = _fr(context);
    final q = query.toLowerCase();
    final shown = [for (final u in users) if (q.isEmpty || '${u['name']} ${u['email']} ${u['role']}'.toLowerCase().contains(q)) u];
    return Scaffold(
      appBar: AppBar(title: Text(fr ? 'Utilisateurs' : 'Users')),
      body: loading
          ? const Center(child: CircularProgressIndicator())
          : error.isNotEmpty
              ? Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(error)))
              : ListView(children: [
                  if (widget.nav.has('tenants:manage')) ...[
                    ListTile(title: Text(fr ? 'Voir l’école comme un rôle' : 'View the school as a role'), subtitle: Text(fr ? 'Vous pouvez agir à sa place ; chaque action est tracée à votre nom.' : 'You can act in its place; every action is traced to your name.')),
                    Padding(padding: const EdgeInsets.symmetric(horizontal: 12), child: Wrap(spacing: 8, runSpacing: 4, children: [
                      for (final r in viewRoles) ActionChip(label: Text(fr ? r.$2 : r.$3), onPressed: () => _viewAs(ViewAs.role(r.$1, fr ? r.$2 : r.$3))),
                    ])),
                    const Divider(),
                  ],
                  Padding(padding: const EdgeInsets.all(12), child: TextField(
                    decoration: InputDecoration(prefixIcon: const Icon(Icons.search), labelText: fr ? 'Rechercher un compte' : 'Search an account'),
                    onChanged: (v) => setState(() => query = v),
                  )),
                  if (shown.isEmpty) Padding(padding: const EdgeInsets.all(24), child: Center(child: Text(fr ? 'Aucun compte.' : 'No account.'))),
                  for (final u in shown)
                    ListTile(
                      leading: const Icon(Icons.person_outline),
                      title: Text('${u['name'] ?? u['email'] ?? u['id']}'),
                      subtitle: Text('${u['email'] ?? ''} · ${u['role'] ?? ''}'),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () => _details(u),
                    ),
                ]),
    );
  }
}
