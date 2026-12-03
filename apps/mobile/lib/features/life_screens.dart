import 'dart:io';

import 'package:flutter/material.dart';
import 'package:path_provider/path_provider.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../core/navigation.dart';
import '../core/session.dart';
import 'pedagogy_screens.dart' show cacheProvider;

Future<dynamic> _get(WidgetRef ref, String path) async {
  final s = ref.read(sessionProvider);
  return (await ref.read(apiProvider).getJson(s.school!, s.token!, path, ref.read(cacheProvider))).data;
}

String _today() => DateTime.now().toIso8601String().substring(0, 10);

/// A choice: stored value, French and English label.
class LifeOpt {
  final String v, fr, en;
  const LifeOpt(this.v, this.fr, this.en);
}

/// A field of the entry form. kind: text, date, number, select, student, ref, check, list.
class LifeField {
  final String n, fr, en, kind;
  final List<LifeOpt> opts;
  final String ref;
  final bool req;
  final String? def;
  const LifeField(this.n, this.fr, this.en, this.kind, {this.opts = const [], this.ref = '', this.req = false, this.def});
}

class LifeTab {
  final String fr, en, res;
  final List<String> cols;
  final List<LifeField> fields;
  final String action; // '', 'validate' or 'return'
  final bool pv, invoice, remind; // council minutes PDF, bill a subscription, remind overdue loans
  const LifeTab(this.fr, this.en, this.res, this.cols, this.fields, {this.action = '', this.pv = false, this.invoice = false, this.remind = false});
}

const _kind = [LifeOpt('incident', 'Incident', 'Incident'), LifeOpt('sanction', 'Sanction', 'Sanction'), LifeOpt('reward', 'Encouragement', 'Reward')];
const _decision = [
  LifeOpt('passage', 'Passage en classe supérieure', 'Promotion'), LifeOpt('repeat', 'Redoublement', 'Repeat the year'), LifeOpt('orientation', 'Orientation', 'Guidance'),
  LifeOpt('congratulations', 'Félicitations', 'Congratulations'), LifeOpt('encouragements', 'Encouragements', 'Encouragements'), LifeOpt('honour_roll', 'Tableau d’honneur', 'Honour roll'),
  LifeOpt('work_warning', 'Avertissement travail', 'Work warning'), LifeOpt('conduct_warning', 'Avertissement conduite', 'Conduct warning'), LifeOpt('blame', 'Blâme', 'Reprimand'), LifeOpt('none', 'Aucune mention', 'No mention'),
];
const _words = <LifeOpt>[
  ..._kind, ..._decision,
  LifeOpt('open', 'À valider', 'To validate'), LifeOpt('validated', 'Validé', 'Validated'), LifeOpt('closed', 'Clos', 'Closed'), LifeOpt('draft', 'Brouillon', 'Draft'),
  LifeOpt('lunch', 'Déjeuner', 'Lunch'), LifeOpt('breakfast', 'Petit-déjeuner', 'Breakfast'), LifeOpt('snack', 'Goûter', 'Snack'), LifeOpt('dinner', 'Dîner', 'Dinner'),
  LifeOpt('monthly', 'Mensuelle', 'Monthly'), LifeOpt('daily', 'Journalière', 'Daily'), LifeOpt('weekly', 'Hebdomadaire', 'Weekly'), LifeOpt('term', 'Trimestrielle', 'Per term'), LifeOpt('occasional', 'Occasionnelle', 'Occasional'),
  LifeOpt('both', 'Aller-retour', 'Both ways'), LifeOpt('morning', 'Matin', 'Morning'), LifeOpt('evening', 'Soir', 'Evening'),
  LifeOpt('returned_to_class', 'Retour en classe', 'Back to class'), LifeOpt('sent_home', 'Renvoyé à la maison', 'Sent home'), LifeOpt('referred', 'Orienté vers un médecin', 'Referred to a doctor'), LifeOpt('other', 'Autre', 'Other'),
];

class LifeModule {
  final String fr, en, descFr, descEn;
  final List<LifeTab> tabs;
  const LifeModule(this.fr, this.en, this.descFr, this.descEn, this.tabs);
}

final lifeModules = <String, LifeModule>{
  'discipline': LifeModule('Discipline et sanctions', 'Discipline and sanctions', 'Incidents, sanctions, encouragements validés par la direction.', 'Incidents, sanctions and rewards validated by the direction.', [
    LifeTab('Dossier disciplinaire', 'Discipline record', 'incidents', ['occurred_on', 'student_id', 'kind', 'category', 'description', 'status'], [
      LifeField('student_id', 'Élève', 'Student', 'student', req: true), LifeField('kind', 'Type', 'Type', 'select', opts: _kind, def: 'incident'), LifeField('occurred_on', 'Date (AAAA-MM-JJ)', 'Date (YYYY-MM-DD)', 'date', def: ''),
      LifeField('category', 'Catégorie', 'Category', 'text'), LifeField('description', 'Description des faits', 'What happened', 'text', req: true),
      LifeField('sanction_type', 'Sanction', 'Sanction', 'text'), LifeField('sanction_until', 'Jusqu’au (AAAA-MM-JJ)', 'Until (YYYY-MM-DD)', 'date'), LifeField('points', 'Points (+/−)', 'Points (+/−)', 'number'),
    ], action: 'validate'),
  ]),
  'council': LifeModule('Conseil de classe', 'Class council', 'Décisions et appréciations par classe et période.', 'Decisions and comments per class and period.', [
    LifeTab('Conseils', 'Councils', 'councils', ['school_year', 'period_code', 'class_id', 'held_on', 'president', 'status'], [
      LifeField('class_id', 'Classe', 'Class', 'ref', ref: 'classes', req: true), LifeField('period_code', 'Période (T1, S1…)', 'Period (T1, S1…)', 'text', req: true), LifeField('school_year', 'Année scolaire', 'School year', 'text', req: true),
      LifeField('held_on', 'Date (AAAA-MM-JJ)', 'Date (YYYY-MM-DD)', 'date'), LifeField('president', 'Président', 'Chair', 'text'),
    ], action: 'validate', pv: true),
    LifeTab('Décisions', 'Decisions', 'decisions', ['council_id', 'student_id', 'decision', 'appreciation'], [
      LifeField('council_id', 'Conseil', 'Council', 'ref', ref: 'councils', req: true), LifeField('student_id', 'Élève', 'Student', 'student', req: true),
      LifeField('decision', 'Décision', 'Decision', 'select', opts: _decision, req: true), LifeField('appreciation', 'Appréciation', 'Comment', 'text'),
    ]),
  ]),
  'canteen': LifeModule('Cantine', 'Canteen', 'Menus, abonnements et repas pris.', 'Menus, subscriptions and meals taken.', [
    LifeTab('Menus', 'Menus', 'menus', ['on_date', 'meal', 'items', 'price'], [
      LifeField('on_date', 'Date (AAAA-MM-JJ)', 'Date (YYYY-MM-DD)', 'date', req: true), LifeField('meal', 'Repas', 'Meal', 'select', opts: [LifeOpt('lunch', 'Déjeuner', 'Lunch'), LifeOpt('breakfast', 'Petit-déjeuner', 'Breakfast'), LifeOpt('snack', 'Goûter', 'Snack'), LifeOpt('dinner', 'Dîner', 'Dinner')], def: 'lunch'),
      LifeField('items', 'Plats', 'Dishes', 'text', req: true), LifeField('price', 'Prix', 'Price', 'number'),
    ]),
    LifeTab('Abonnements', 'Subscriptions', 'canteen-subscriptions', ['student_id', 'plan', 'active', 'starts_on', 'ends_on'], [
      LifeField('student_id', 'Élève', 'Student', 'student', req: true),
      LifeField('plan', 'Formule', 'Plan', 'select', opts: [LifeOpt('monthly', 'Mensuelle', 'Monthly'), LifeOpt('daily', 'Journalière', 'Daily'), LifeOpt('weekly', 'Hebdomadaire', 'Weekly'), LifeOpt('term', 'Trimestrielle', 'Per term'), LifeOpt('occasional', 'Occasionnelle', 'Occasional')], def: 'monthly'),
    ], invoice: true),
    LifeTab('Repas pris', 'Meals taken', 'canteen-meals', ['on_date', 'student_id'], [LifeField('student_id', 'Élève', 'Student', 'student', req: true), LifeField('on_date', 'Date (AAAA-MM-JJ)', 'Date (YYYY-MM-DD)', 'date')]),
  ]),
  'transport': LifeModule('Transport scolaire', 'School transport', 'Lignes, arrêts, horaires et inscriptions.', 'Routes, stops, times and subscriptions.', [
    LifeTab('Lignes', 'Routes', 'routes', ['name', 'stops', 'driver_name', 'vehicle', 'capacity', 'morning_time', 'evening_time'], [
      LifeField('name', 'Nom de la ligne', 'Route name', 'text', req: true), LifeField('stops', 'Arrêts (séparés par des virgules)', 'Stops (comma-separated)', 'list'), LifeField('driver_name', 'Chauffeur', 'Driver', 'text'),
      LifeField('vehicle', 'Véhicule', 'Vehicle', 'text'), LifeField('capacity', 'Places', 'Seats', 'number'), LifeField('morning_time', 'Départ matin', 'Morning time', 'text'), LifeField('evening_time', 'Départ soir', 'Evening time', 'text'),
    ]),
    LifeTab('Inscriptions', 'Subscriptions', 'transport-subscriptions', ['student_id', 'route_id', 'stop_name', 'direction', 'active'], [
      LifeField('student_id', 'Élève', 'Student', 'student', req: true), LifeField('route_id', 'Ligne', 'Route', 'ref', ref: 'routes', req: true), LifeField('stop_name', 'Arrêt', 'Stop', 'text'),
      LifeField('direction', 'Trajet', 'Direction', 'select', opts: [LifeOpt('both', 'Aller-retour', 'Both ways'), LifeOpt('morning', 'Matin', 'Morning'), LifeOpt('evening', 'Soir', 'Evening')], def: 'both'),
    ], invoice: true),
  ]),
  'library': LifeModule('Bibliothèque', 'Library', 'Catalogue, prêts et retours.', 'Catalogue, loans and returns.', [
    LifeTab('Catalogue', 'Catalogue', 'books', ['title', 'author', 'category', 'copies'], [
      LifeField('title', 'Titre', 'Title', 'text', req: true), LifeField('author', 'Auteur', 'Author', 'text'), LifeField('isbn', 'ISBN', 'ISBN', 'text'), LifeField('category', 'Catégorie', 'Category', 'text'), LifeField('copies', 'Exemplaires', 'Copies', 'number', def: '1'),
    ]),
    LifeTab('Prêts', 'Loans', 'loans', ['book_id', 'student_id', 'loaned_on', 'due_on', 'returned_on'], [
      LifeField('book_id', 'Livre', 'Book', 'ref', ref: 'books', req: true), LifeField('student_id', 'Élève', 'Student', 'student', req: true), LifeField('due_on', 'À rendre le (AAAA-MM-JJ)', 'Due on (YYYY-MM-DD)', 'date', req: true),
    ], action: 'return', remind: true),
  ]),
  'infirmary': LifeModule('Infirmerie', 'Infirmary', 'Passages à l’infirmerie. Données de santé : accès restreint.', 'Infirmary visits. Health data: restricted access.', [
    LifeTab('Passages', 'Visits', 'visits', ['visited_at', 'student_id', 'reason', 'care', 'outcome', 'guardian_notified'], [
      LifeField('student_id', 'Élève', 'Student', 'student', req: true), LifeField('reason', 'Motif', 'Reason', 'text', req: true), LifeField('care', 'Soins donnés', 'Care given', 'text'),
      LifeField('outcome', 'Issue', 'Outcome', 'select', opts: [LifeOpt('returned_to_class', 'Retour en classe', 'Back to class'), LifeOpt('sent_home', 'Renvoyé à la maison', 'Sent home'), LifeOpt('referred', 'Orienté vers un médecin', 'Referred to a doctor'), LifeOpt('other', 'Autre', 'Other')], def: 'returned_to_class'),
      LifeField('guardian_notified', 'Parent prévenu', 'Guardian informed', 'check'),
    ]),
  ]),
};

const _colNames = <String, List<String>>{
  'occurred_on': ['Date', 'Date'], 'student_id': ['Élève', 'Student'], 'kind': ['Type', 'Type'], 'category': ['Catégorie', 'Category'], 'description': ['Faits', 'Facts'], 'status': ['Statut', 'Status'],
  'school_year': ['Année', 'Year'], 'period_code': ['Période', 'Period'], 'class_id': ['Classe', 'Class'], 'held_on': ['Date', 'Date'], 'president': ['Président', 'Chair'], 'council_id': ['Conseil', 'Council'],
  'decision': ['Décision', 'Decision'], 'appreciation': ['Appréciation', 'Comment'], 'on_date': ['Date', 'Date'], 'meal': ['Repas', 'Meal'], 'items': ['Plats', 'Dishes'], 'price': ['Prix', 'Price'],
  'plan': ['Formule', 'Plan'], 'active': ['Actif', 'Active'], 'starts_on': ['Début', 'Start'], 'ends_on': ['Fin', 'End'], 'name': ['Ligne', 'Route'], 'stops': ['Arrêts', 'Stops'], 'driver_name': ['Chauffeur', 'Driver'],
  'vehicle': ['Véhicule', 'Vehicle'], 'capacity': ['Places', 'Seats'], 'morning_time': ['Matin', 'Morning'], 'evening_time': ['Soir', 'Evening'], 'route_id': ['Ligne', 'Route'], 'stop_name': ['Arrêt', 'Stop'],
  'direction': ['Trajet', 'Direction'], 'title': ['Titre', 'Title'], 'author': ['Auteur', 'Author'], 'copies': ['Exemplaires', 'Copies'], 'book_id': ['Livre', 'Book'], 'loaned_on': ['Prêté le', 'Loaned'],
  'due_on': ['À rendre', 'Due'], 'returned_on': ['Rendu le', 'Returned'], 'visited_at': ['Date et heure', 'Date and time'], 'reason': ['Motif', 'Reason'], 'care': ['Soins', 'Care'], 'outcome': ['Issue', 'Outcome'],
  'guardian_notified': ['Parent prévenu', 'Guardian informed'],
};

/// One school-life module of the menu: a tab per resource; the people who may write get an add button. Students and parents see their own record.
class LifeModuleScreen extends ConsumerWidget {
  final String mod;
  final SchoolNav nav;
  const LifeModuleScreen({super.key, required this.mod, required this.nav});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final fr = Localizations.localeOf(context).languageCode == 'fr';
    final m = lifeModules[mod]!;
    final write = nav.has('$mod:write');
    final body = m.tabs.length == 1
        ? _LifeTabView(tab: m.tabs.first, write: write)
        : TabBarView(children: [for (final t in m.tabs) _LifeTabView(tab: t, write: write)]);
    return DefaultTabController(
      length: m.tabs.length,
      child: Scaffold(
        appBar: AppBar(
          title: Text(fr ? m.fr : m.en),
          bottom: m.tabs.length == 1 ? null : TabBar(isScrollable: true, tabs: [for (final t in m.tabs) Tab(text: fr ? t.fr : t.en)]),
        ),
        body: body,
      ),
    );
  }
}

class _LifeTabView extends ConsumerStatefulWidget {
  final LifeTab tab;
  final bool write;
  const _LifeTabView({required this.tab, required this.write});
  @override
  ConsumerState<_LifeTabView> createState() => _LifeTabState();
}

class _LifeTabState extends ConsumerState<_LifeTabView> {
  List<Map<String, dynamic>>? rows;
  Map<String, String> students = {};
  final Map<String, Map<String, String>> refs = {};
  String error = '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<Map<String, String>> _names(String path, String Function(Map<String, dynamic>) label) async {
    try {
      final raw = await _get(ref, path);
      final list = (raw is List ? raw : (raw is Map ? (raw['data'] as List? ?? const []) : const [])).cast<Map<String, dynamic>>();
      return {for (final r in list) '${r['id']}': label(r)};
    } catch (_) {
      return {};
    }
  }

  Future<void> _load() async {
    setState(() => error = '');
    try {
      final data = (await _get(ref, '/life/${widget.tab.res}') as List).cast<Map<String, dynamic>>();
      final st = await _names('/students', (r) => '${r['last_name'] ?? ''} ${r['first_name'] ?? ''}'.trim());
      for (final f in widget.tab.fields.where((f) => f.kind == 'ref')) {
        refs[f.ref] = f.ref == 'classes'
            ? await _names('/classes', (r) => '${r['name']}')
            : await _names('/life/${f.ref}', (r) => '${r['title'] ?? r['name'] ?? '${r['period_code'] ?? ''} ${r['school_year'] ?? ''}'.trim()}');
      }
      if (!mounted) return;
      setState(() {
        rows = data;
        students = st;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        rows = [];
        error = '$e';
      });
    }
  }

  bool get _fr => Localizations.localeOf(context).languageCode == 'fr';
  String _col(String c) => (_colNames[c] ?? [c, c])[_fr ? 0 : 1];
  String _word(String v) {
    for (final o in _words) {
      if (o.v == v) return _fr ? o.fr : o.en;
    }
    return v;
  }

  String _show(String c, dynamic v) {
    if (v == null || '$v'.isEmpty) return '—';
    if (c == 'student_id') return students['$v'] ?? '$v'.substring(0, 8);
    if (c == 'class_id') return refs['classes']?['$v'] ?? '$v'.substring(0, 8);
    if (c == 'book_id') return refs['books']?['$v'] ?? '$v'.substring(0, 8);
    if (c == 'route_id') return refs['routes']?['$v'] ?? '$v'.substring(0, 8);
    if (c == 'council_id') return refs['councils']?['$v'] ?? '$v'.substring(0, 8);
    if (v is bool) return v ? (_fr ? 'Oui' : 'Yes') : (_fr ? 'Non' : 'No');
    if (v is List) return v.join(', ');
    final s = '$v';
    if (RegExp(r'^\d{4}-\d{2}-\d{2}T').hasMatch(s)) return s.substring(0, 16).replaceFirst('T', ' ');
    return _word(s);
  }

  Future<void> _patch(String id, Map<String, dynamic> body, String ok) async {
    final s = ref.read(sessionProvider);
    try {
      await ref.read(apiProvider).patchOnline(s.school!, s.token!, '/life/${widget.tab.res}/$id', body);
      _snack(ok);
      await _load();
    } catch (e) {
      _snack('$e');
    }
  }

  /// Class council minutes: official PDF (letterhead of the school) saved in the app documents.
  Future<void> _pv(String id) async {
    final s = ref.read(sessionProvider);
    try {
      final f = await ref.read(apiProvider).getBytes(s.school!, s.token!, '/life/councils/$id/pv?locale=${_fr ? 'fr' : 'en'}');
      final dir = await getApplicationDocumentsDirectory();
      final name = 'pv_conseil_${id.substring(0, 8)}.pdf';
      await File('${dir.path}/$name').writeAsBytes(f.bytes, flush: true);
      _snack(_fr ? '$name enregistré (${(f.bytes.length / 1024).ceil()} Ko).' : '$name saved (${(f.bytes.length / 1024).ceil()} KB).');
    } catch (_) {
      _snack(_fr ? 'Impossible de générer le PV : connexion requise.' : 'Could not generate the minutes: a connection is required.');
    }
  }

  Future<void> _remind() async {
    final s = ref.read(sessionProvider);
    try {
      final r = await ref.read(apiProvider).postOnline(s.school!, s.token!, '/life/loans/remind', {}) as Map;
      _snack(_fr ? '${r['reminded']} famille(s) prévenue(s) sur ${r['overdue']} prêt(s) en retard.' : '${r['reminded']} family(ies) reminded out of ${r['overdue']} overdue loan(s).');
    } catch (e) {
      _snack('$e');
    }
  }

  /// Bills a canteen or transport subscription: the API creates the invoice in the payment module.
  Future<void> _invoice(String id) async {
    final amount = TextEditingController(), due = TextEditingController(text: _today());
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(_fr ? 'Facturer l’abonnement' : 'Bill the subscription'),
        content: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(controller: amount, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: InputDecoration(labelText: _fr ? 'Montant (devise du pays)' : 'Amount (country currency)')),
          TextField(controller: due, decoration: InputDecoration(labelText: _fr ? 'Première échéance (AAAA-MM-JJ)' : 'First due date (YYYY-MM-DD)')),
        ]),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(_fr ? 'Annuler' : 'Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(_fr ? 'Facturer' : 'Bill')),
        ],
      ),
    );
    if (ok != true) return;
    final s = ref.read(sessionProvider);
    try {
      final r = await ref.read(apiProvider).postOnline(s.school!, s.token!, '/life/${widget.tab.res}/$id/invoice',
          {'amount': double.tryParse(amount.text.replaceAll(',', '.')) ?? 0, 'first_due_on': due.text, 'installments': 1}) as Map;
      _snack(_fr ? 'Facture ${r['number']} émise.' : 'Invoice ${r['number']} issued.');
    } catch (e) {
      _snack('$e');
    }
  }

  void _snack(String m) => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(m)));

  Future<void> _add() async {
    final done = await showDialog<bool>(context: context, builder: (_) => _LifeForm(tab: widget.tab, students: students, refs: refs));
    if (done == true) {
      _snack(_fr ? 'Enregistré.' : 'Saved.');
      await _load();
    }
  }

  @override
  Widget build(BuildContext context) {
    final tab = widget.tab;
    final r = rows;
    final titleCol = tab.cols.firstWhere((c) => c != 'status', orElse: () => tab.cols.first);
    return Scaffold(
      floatingActionButton: widget.write ? FloatingActionButton(onPressed: _add, tooltip: _fr ? 'Ajouter' : 'Add', child: const Icon(Icons.add)) : null,
      body: r == null
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(padding: const EdgeInsets.all(12), children: [
                if (tab.remind && widget.write) Align(alignment: Alignment.centerLeft, child: OutlinedButton.icon(key: const Key('remind-loans'), icon: const Icon(Icons.notifications_active_outlined), onPressed: _remind, label: Text(_fr ? 'Relancer les prêts en retard' : 'Remind overdue loans'))),
                if (error.isNotEmpty) Padding(padding: const EdgeInsets.all(8), child: Text(error, style: TextStyle(color: Theme.of(context).colorScheme.error))),
                if (r.isEmpty && error.isEmpty) Padding(padding: const EdgeInsets.all(24), child: Center(child: Text(_fr ? 'Aucun enregistrement.' : 'No records.'))),
                for (final row in r)
                  Card(
                    child: ListTile(
                      isThreeLine: true,
                      title: Text(_show(titleCol, row[titleCol])),
                      subtitle: Text([for (final c in tab.cols.where((c) => c != titleCol)) '${_col(c)} : ${_show(c, row[c])}'].join('\n')),
                      trailing: !widget.write
                          ? (tab.pv ? IconButton(tooltip: _fr ? 'PV en PDF' : 'Minutes (PDF)', icon: const Icon(Icons.picture_as_pdf_outlined), onPressed: () => _pv('${row['id']}')) : null)
                          : tab.pv && row['status'] == 'validated'
                              ? IconButton(tooltip: _fr ? 'PV en PDF' : 'Minutes (PDF)', icon: const Icon(Icons.picture_as_pdf_outlined), onPressed: () => _pv('${row['id']}'))
                              : tab.invoice
                                  ? TextButton(onPressed: () => _invoice('${row['id']}'), child: Text(_fr ? 'Facturer' : 'Bill'))
                                  : tab.action == 'validate' && row['status'] != 'validated' && row['status'] != 'closed'
                              ? TextButton(onPressed: () => _patch('${row['id']}', {'status': 'validated'}, _fr ? 'Validé.' : 'Validated.'), child: Text(_fr ? 'Valider' : 'Validate'))
                              : tab.action == 'return' && row['returned_on'] == null
                                  ? TextButton(onPressed: () => _patch('${row['id']}', {'returned_on': _today()}, _fr ? 'Retour enregistré.' : 'Return recorded.'), child: Text(_fr ? 'Retour' : 'Return'))
                                  : null,
                    ),
                  ),
              ]),
            ),
    );
  }
}

class _LifeForm extends ConsumerStatefulWidget {
  final LifeTab tab;
  final Map<String, String> students;
  final Map<String, Map<String, String>> refs;
  const _LifeForm({required this.tab, required this.students, required this.refs});
  @override
  ConsumerState<_LifeForm> createState() => _LifeFormState();
}

class _LifeFormState extends ConsumerState<_LifeForm> {
  final Map<String, dynamic> values = {};
  final Map<String, TextEditingController> ctl = {};
  String error = '';
  bool busy = false;

  @override
  void initState() {
    super.initState();
    for (final f in widget.tab.fields) {
      if (f.kind == 'select' || f.kind == 'check') {
        if (f.def != null) values[f.n] = f.def;
      } else if (f.kind == 'date' && f.def != null) {
        ctl[f.n] = TextEditingController(text: _today());
      } else {
        ctl[f.n] = TextEditingController(text: f.def ?? '');
      }
    }
  }

  @override
  void dispose() {
    for (final c in ctl.values) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    final fr = Localizations.localeOf(context).languageCode == 'fr';
    final body = <String, dynamic>{};
    for (final f in widget.tab.fields) {
      dynamic v;
      if (f.kind == 'select' || f.kind == 'student' || f.kind == 'ref') {
        v = values[f.n];
      } else if (f.kind == 'check') {
        v = values[f.n] == true;
      } else {
        final t = ctl[f.n]?.text.trim() ?? '';
        v = t.isEmpty ? null : (f.kind == 'number' ? num.tryParse(t) : f.kind == 'list' ? t.split(',').map((x) => x.trim()).where((x) => x.isNotEmpty).toList() : t);
      }
      if (v == null || (v is String && v.isEmpty)) {
        if (f.req) {
          setState(() => error = '${fr ? f.fr : f.en} : ${fr ? 'obligatoire' : 'required'}');
          return;
        }
        continue;
      }
      body[f.n] = v;
    }
    setState(() {
      busy = true;
      error = '';
    });
    final s = ref.read(sessionProvider);
    try {
      await ref.read(apiProvider).postOnline(s.school!, s.token!, '/life/${widget.tab.res}', body);
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      if (mounted) {
        setState(() {
          busy = false;
          error = '$e';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final fr = Localizations.localeOf(context).languageCode == 'fr';
    return AlertDialog(
      title: Text(fr ? 'Ajouter' : 'Add'),
      content: SingleChildScrollView(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          for (final f in widget.tab.fields) ...[
            if (f.kind == 'check')
              CheckboxListTile(contentPadding: EdgeInsets.zero, value: values[f.n] == true, title: Text(fr ? f.fr : f.en), onChanged: (v) => setState(() => values[f.n] = v == true))
            else if (f.kind == 'select')
              DropdownButtonFormField<String>(
                initialValue: values[f.n] as String?,
                decoration: InputDecoration(labelText: '${fr ? f.fr : f.en}${f.req ? ' *' : ''}'),
                items: [for (final o in f.opts) DropdownMenuItem(value: o.v, child: Text(fr ? o.fr : o.en))],
                onChanged: (v) => setState(() => values[f.n] = v),
              )
            else if (f.kind == 'student' || f.kind == 'ref')
              DropdownButtonFormField<String>(
                initialValue: values[f.n] as String?,
                isExpanded: true,
                decoration: InputDecoration(labelText: '${fr ? f.fr : f.en}${f.req ? ' *' : ''}'),
                items: [for (final e in (f.kind == 'student' ? widget.students : (widget.refs[f.ref] ?? const <String, String>{})).entries) DropdownMenuItem(value: e.key, child: Text(e.value, overflow: TextOverflow.ellipsis))],
                onChanged: (v) => setState(() => values[f.n] = v),
              )
            else
              TextField(
                controller: ctl[f.n],
                keyboardType: f.kind == 'number' ? TextInputType.number : TextInputType.text,
                decoration: InputDecoration(labelText: '${fr ? f.fr : f.en}${f.req ? ' *' : ''}'),
              ),
            const SizedBox(height: 8),
          ],
          if (error.isNotEmpty) Text(error, style: TextStyle(color: Theme.of(context).colorScheme.error)),
        ]),
      ),
      actions: [
        TextButton(onPressed: busy ? null : () => Navigator.of(context).pop(false), child: Text(fr ? 'Annuler' : 'Cancel')),
        FilledButton(onPressed: busy ? null : _save, child: Text(fr ? 'Enregistrer' : 'Save')),
      ],
    );
  }
}
