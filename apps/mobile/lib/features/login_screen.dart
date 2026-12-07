import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../core/models.dart';
import '../core/session.dart';
import '../l10n/app_localizations.dart';

class LoginScreen extends ConsumerStatefulWidget {
  /// School code chosen on the public home (the school's page → "Go to my space").
  final String? school;
  const LoginScreen({super.key, this.school});
  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _code = TextEditingController();
  final _email = TextEditingController();
  final _password = TextEditingController();
  bool _pwd = false;
  String _role = 'student';
  String? _error;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    if (widget.school != null && isValidSchoolCode(widget.school!)) _code.text = widget.school!;
    ref.read(sessionProvider.notifier).authConfig().then((c) {
      if (mounted) setState(() => _pwd = c.isPassword);
    }).catchError((_) {});
  }

  Future<void> _submit() async {
    final t = AppLocalizations.of(context)!;
    if (_pwd) {
      setState(() { _busy = true; _error = null; });
      try {
        await ref.read(sessionProvider.notifier).signInWithPassword(_email.text, _password.text, school: _code.text);
      } catch (e) {
        setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
      } finally {
        if (mounted) setState(() => _busy = false);
      }
      return;
    }
    if (!isValidSchoolCode(_code.text)) {
      setState(() => _error = t.invalidCode);
      return;
    }
    setState(() { _busy = true; _error = null; });
    try {
      await ref.read(sessionProvider.notifier).signIn(_code.text, _role);
    } catch (e) {
      setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context)!;
    return Scaffold(
      appBar: AppBar(title: Text(t.appTitle), leading: IconButton(icon: const Icon(Icons.arrow_back), tooltip: 'Accueil / Home', onPressed: () => context.go('/welcome'))),
      body: Padding(
        padding: const EdgeInsets.all(24),
        child: _pwd
            ? Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                TextField(controller: _email, keyboardType: TextInputType.emailAddress, autofillHints: const [AutofillHints.username], decoration: const InputDecoration(labelText: 'Email')),
                const SizedBox(height: 16),
                TextField(controller: _password, obscureText: true, autofillHints: const [AutofillHints.password], decoration: InputDecoration(labelText: 'Mot de passe / Password', errorText: _error)),
                const SizedBox(height: 16),
                TextField(key: const Key('root-school'), controller: _code, decoration: const InputDecoration(labelText: 'Code établissement (Super-Admin seulement) / School code (root only)')),
                const SizedBox(height: 24),
                FilledButton(onPressed: _busy ? null : _submit, child: Text(t.login)),
              ])
            : Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          TextField(controller: _code, decoration: InputDecoration(labelText: t.schoolCode, errorText: _error)),
          const SizedBox(height: 16),
          DropdownButtonFormField<String>(
            initialValue: _role,
            decoration: InputDecoration(labelText: t.roleLabel),
            items: const ['student', 'guardian', 'teacher', 'head']
                .map((r) => DropdownMenuItem(value: r, child: Text(r)))
                .toList(),
            onChanged: (v) => setState(() => _role = v ?? 'student'),
          ),
          const SizedBox(height: 24),
          FilledButton(onPressed: _busy ? null : _submit, child: Text(t.login)),
        ]),
      ),
    );
  }
}
