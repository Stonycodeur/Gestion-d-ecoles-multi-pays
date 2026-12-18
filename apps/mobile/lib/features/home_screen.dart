import 'life_screens.dart';
import 'lms_screens.dart';
import 'attendance_screens.dart';
import 'diplomas_screens.dart';
import 'locker_screens.dart';
import 'school_users_screens.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../core/api_client.dart';
import '../core/home_layout.dart';
import '../core/navigation.dart';
import '../core/session.dart';
import '../l10n/app_localizations.dart';
import 'pedagogy_screens.dart';
import 'school_screens.dart';
import 'comms_screens.dart';
import 'oaa_games_screens.dart';
import 'payment_gps_screens.dart';
import 'account_screen.dart';
import 'ai_xr_screens.dart';
import 'integrations_screens.dart';
import 'orientation_screens.dart';

/// The menu of this person in this school, computed by the API from rights, enabled modules and the school level.
final navigationProvider = FutureProvider.autoDispose<SchoolNav>((ref) async {
  final s = ref.watch(sessionProvider);
  final r = await ref.read(apiProvider).getJson(s.school!, s.token!, '/me/navigation', ref.read(cacheProvider));
  return SchoolNav.fromJson((r.data as Map).cast<String, dynamic>());
});

/// Set-up progress of the school (administrators only): computed by the API from the school's real data.
final onboardingProvider = FutureProvider.autoDispose<Map<String, dynamic>?>((ref) async {
  final s = ref.watch(sessionProvider);
  final n = await ref.watch(navigationProvider.future);
  if (!n.has('school:configure') || s.school == null || s.token == null) return null;
  try { return await ref.read(apiProvider).getRaw(s.school!, s.token!, '/settings/onboarding'); } catch (_) { return null; }
});

IconData iconFor(String name) => switch (name) {
      'calendar' => Icons.calendar_month,
      'grades' => Icons.grade,
      'absence' => Icons.event_busy,
      'book' => Icons.menu_book,
      'cap' => Icons.school,
      'folder' => Icons.folder_open,
      'chat' => Icons.chat,
      'news' => Icons.newspaper,
      'bell' => Icons.notifications,
      'target' => Icons.track_changes,
      'game' => Icons.sports_esports,
      'alert' => Icons.warning_amber,
      'compass' => Icons.explore,
      'pin' => Icons.location_on,
      'card' => Icons.payments,
      'bank' => Icons.account_balance,
      'spark' => Icons.auto_awesome,
      'cube' => Icons.view_in_ar,
      'users' => Icons.groups,
      'school' => Icons.school,
      _ => Icons.chevron_right,
    };

/// The native screen behind a page of the menu; null for pages that stay on the web.
Widget? screenFor(String href, SchoolNav nav) => switch (href) {
      '/timetable' => const TimetableScreen(),
      '/grades' => const GradesScreen(),
      '/absences' => const AbsencesScreen(),
      '/lessons' => const LessonsScreen(),
      '/resources' => const ResourcesScreen(),
      '/messages' => const ThreadsScreen(),
      '/news' => const NewsScreen(),
      '/notifications' => const NotificationsScreen(),
      '/oaa' => const OaaPickerScreen(),
      '/play' => const QuizListScreen(),
      '/risk' => const RiskDashboardScreen(),
      '/orientation' => const OrientationScreen(),
      '/gps' => nav.has('gps:report') && !nav.has('gps:read') ? const GpsStudentScreen() : const GpsParentScreen(),
      '/payments' => const PaymentScreen(),
      '/ministry' => const MinistryScreen(),
      '/marketplace' => const MarketplaceScreen(),
      '/assistant' => AssistantScreen(tutor: nav.has('ai:tutor') && !nav.has('ai:use')),
      '/xr' => const XrViewerScreen(),
      '/visitor' => const VisitorApplicationsScreen(),
      '/formations' => const FormationsScreen(),
      '/school/classes' => const ClassesScreen(),
      '/attendance' => const AttendanceScanScreen(),
      '/diplomas' => const DiplomasScreen(),
      '/locker' => const LockerScreen(),
      '/school/users' => SchoolUsersScreen(nav: nav),
      '/lms/courses' => LmsCoursesScreen(nav: nav),
      '/lms/assignments' => LmsAssignmentsScreen(nav: nav),
      '/lms/exams' => LmsExamsScreen(nav: nav),
      '/lms/classes' => const LmsVirtualScreen(),
      '/life/discipline' => LifeModuleScreen(mod: 'discipline', nav: nav),
      '/life/council' => LifeModuleScreen(mod: 'council', nav: nav),
      '/life/canteen' => LifeModuleScreen(mod: 'canteen', nav: nav),
      '/life/transport' => LifeModuleScreen(mod: 'transport', nav: nav),
      '/life/library' => LifeModuleScreen(mod: 'library', nav: nav),
      '/life/infirmary' => LifeModuleScreen(mod: 'infirmary', nav: nav),
      _ => null,
    };

class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = AppLocalizations.of(context)!;
    final lang = Localizations.localeOf(context).languageCode == 'fr' ? 'fr' : 'en';
    final fr = lang == 'fr';
    ref.watch(sessionProvider);
    ref.watch(pushRegistrationProvider);
    final nav = ref.watch(navigationProvider);
    final viewAs = ref.watch(viewAsProvider);
    final layout = ref.watch(homeLayoutProvider);
    void open(Widget w) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => w));
    return Scaffold(
      appBar: AppBar(title: Text(nav.valueOrNull?.schoolName.isNotEmpty == true ? nav.value!.schoolName : t.appTitle), actions: [
        IconButton(icon: const Icon(Icons.tune), tooltip: fr ? 'Personnaliser l’accueil' : 'Customize home', onPressed: nav.valueOrNull == null ? null : () => _customize(context, ref, nav.value!, lang)),
        IconButton(icon: const Icon(Icons.notifications_outlined), tooltip: 'Notifications', onPressed: () => open(const NotificationsScreen())),
        IconButton(icon: const Icon(Icons.settings), tooltip: fr ? 'Paramètres' : 'Settings', onPressed: () => open(const AccountScreen())),
        IconButton(icon: const Icon(Icons.logout), tooltip: t.signOut, onPressed: () => ref.read(sessionProvider.notifier).signOut()),
      ], bottom: viewAs == null ? null : PreferredSize(preferredSize: const Size.fromHeight(44), child: Container(
        width: double.infinity, color: Theme.of(context).colorScheme.tertiaryContainer, padding: const EdgeInsets.symmetric(horizontal: 12),
        child: Row(children: [
          const Icon(Icons.visibility_outlined, size: 18), const SizedBox(width: 8),
          Expanded(child: Text(fr ? 'Vue « ${viewAs.label} »' : 'Viewing as “${viewAs.label}”', maxLines: 1, overflow: TextOverflow.ellipsis)),
          TextButton(onPressed: () { ref.read(viewAsProvider.notifier).state = null; ApiClient.viewAs = null; ref.invalidate(navigationProvider); }, child: Text(fr ? 'Quitter' : 'Exit')),
        ]),
      ))),
      body: nav.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ListView(padding: const EdgeInsets.all(24), children: [
          Text(fr ? 'Impossible de charger votre menu.' : 'Your menu could not be loaded.', style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 8),
          Text(fr ? 'Si votre compte est verrouillé ou si un nouveau mot de passe vous est demandé, contactez l’administrateur de votre établissement ou changez-le dans Paramètres.' : 'If your account is locked or a new password is required, contact your school administrator or change it in Settings.'),
          const SizedBox(height: 16),
          FilledButton(onPressed: () => ref.invalidate(navigationProvider), child: Text(fr ? 'Réessayer' : 'Retry')),
        ]),
        data: (n) {
          final webOnly = n.items.where((i) => screenFor(i.href, n) == null).length;
          return RefreshIndicator(
            onRefresh: () async => ref.refresh(navigationProvider.future),
            child: ListView(children: [
              ListTile(title: Text(n.typeLabel(lang), style: Theme.of(context).textTheme.labelLarge), dense: true),
              if (ref.watch(onboardingProvider).valueOrNull case final o? when o['complete'] != true)
                Card(margin: const EdgeInsets.fromLTRB(16, 4, 16, 8), child: Padding(padding: const EdgeInsets.all(16), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(fr ? 'Mettre en service votre école' : 'Set up your school', style: Theme.of(context).textTheme.titleSmall),
                  const SizedBox(height: 8),
                  LinearProgressIndicator(value: (o['total'] as num) == 0 ? 0 : (o['done'] as num) / (o['total'] as num)),
                  const SizedBox(height: 8),
                  Text(fr ? '${o['done']} étape(s) sur ${o['total']}. Les étapes de configuration se terminent sur le site web.' : '${o['done']} of ${o['total']} steps. Configuration steps are completed on the website.'),
                  for (final x in (o['steps'] as List).cast<Map<String, dynamic>>().where((x) => x['done'] != true && x['optional'] != true))
                    Padding(padding: const EdgeInsets.only(top: 4), child: Text('○ ${((x['label'] as Map)[lang])}')),
                ]))),
              if (layout.favoriteItems(n.groups).any((i) => screenFor(i.href, n) != null)) ...[
                Padding(padding: const EdgeInsets.fromLTRB(16, 12, 16, 4), child: Text(fr ? 'Mes favoris' : 'My favourites', style: Theme.of(context).textTheme.titleSmall)),
                for (final i in layout.favoriteItems(n.groups))
                  if (screenFor(i.href, n) case final w?) _tile(context, ref, layout, i, w, lang, open),
              ],
              for (final g in layout.visibleGroups(n.groups)) ...[
                if (g.items.any((i) => screenFor(i.href, n) != null))
                  Padding(padding: const EdgeInsets.fromLTRB(16, 12, 16, 4), child: Text(g.title(lang), style: Theme.of(context).textTheme.titleSmall)),
                for (final i in g.items)
                  if (screenFor(i.href, n) case final w?) _tile(context, ref, layout, i, w, lang, open),
              ],
              if (webOnly > 0) Padding(padding: const EdgeInsets.all(16), child: Text(fr ? '$webOnly page(s) de gestion sont disponibles sur le site web.' : '$webOnly management page(s) are available on the website.', style: Theme.of(context).textTheme.bodySmall)),
            ]),
          );
        },
      ),
    );
  }
}

Widget _tile(BuildContext context, WidgetRef ref, HomeLayout layout, NavItem i, Widget w, String lang, void Function(Widget) open) {
  final fr = lang == 'fr'; final fav = layout.isFavorite(i.href);
  return ListTile(
    leading: Icon(iconFor(i.icon)), title: Text(i.label(lang)), onTap: () => open(w),
    trailing: IconButton(
      key: ValueKey('fav-${i.href}'), icon: Icon(fav ? Icons.star : Icons.star_border),
      tooltip: fav ? (fr ? 'Retirer des favoris' : 'Remove from favourites') : (fr ? 'Ajouter aux favoris' : 'Add to favourites'),
      onPressed: () => ref.read(homeLayoutProvider.notifier).update(layout.toggleFavorite(i.href))),
  );
}

/// Choose which groups of the home menu are shown and in which order (saved on the account).
void _customize(BuildContext context, WidgetRef ref, SchoolNav n, String lang) {
  final fr = lang == 'fr';
  showModalBottomSheet<void>(context: context, isScrollControlled: true, builder: (_) => Consumer(builder: (ctx, ref, _) {
    final layout = ref.watch(homeLayoutProvider); final notifier = ref.read(homeLayoutProvider.notifier);
    final keys = layout.ordered(n.groups); final byKey = {for (final g in n.groups) g.key: g};
    return SafeArea(child: ListView(shrinkWrap: true, children: [
      Padding(padding: const EdgeInsets.all(16), child: Text(fr ? 'Personnaliser l’accueil' : 'Customize home', style: Theme.of(ctx).textTheme.titleMedium)),
      for (var idx = 0; idx < keys.length; idx++)
        SwitchListTile(
          key: ValueKey('group-${keys[idx]}'), value: !layout.hidden.contains(keys[idx]), title: Text(byKey[keys[idx]]!.title(lang)),
          secondary: Row(mainAxisSize: MainAxisSize.min, children: [
            IconButton(icon: const Icon(Icons.arrow_upward), tooltip: fr ? 'Monter' : 'Move up', onPressed: idx == 0 ? null : () => notifier.update(layout.move(n.groups, keys[idx], -1))),
            IconButton(icon: const Icon(Icons.arrow_downward), tooltip: fr ? 'Descendre' : 'Move down', onPressed: idx == keys.length - 1 ? null : () => notifier.update(layout.move(n.groups, keys[idx], 1))),
          ]),
          onChanged: (_) => notifier.update(layout.toggleHidden(keys[idx]))),
      Padding(padding: const EdgeInsets.all(16), child: OutlinedButton(onPressed: () => notifier.update(const HomeLayout()), child: Text(fr ? 'Rétablir l’accueil par défaut' : 'Reset home to default'))),
    ]));
  }));
}
