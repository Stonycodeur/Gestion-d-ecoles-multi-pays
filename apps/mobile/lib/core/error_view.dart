import 'package:flutter/material.dart';

/// Turns a technical failure ("Exception: GET /grades failed (403)") into a sentence a parent, a student or a teacher can act on.
/// The API client throws `... failed (<status>)`; a lost connection surfaces as a socket/client exception.
String friendlyError(Object error) {
  final e = '$error';
  final status = RegExp(r'\((\d{3})\)').firstMatch(e)?.group(1);
  switch (status) {
    case '401':
      return 'Session expirée : reconnectez-vous. / Session expired: please sign in again.';
    case '403':
      return 'Cette rubrique n’est pas ouverte à votre profil. / This section is not available for your role.';
    case '404':
      return 'Rien à afficher pour le moment. / Nothing to show yet.';
    case '429':
      return 'Trop de demandes : patientez un instant. / Too many requests: please wait a moment.';
  }
  if (status != null && status.startsWith('5')) return 'Le service est momentanément indisponible. Réessayez. / The service is temporarily unavailable. Try again.';
  final lower = e.toLowerCase();
  if (lower.contains('socketexception') || lower.contains('clientexception') || lower.contains('timeout') || lower.contains('failed host lookup') || lower.contains('connection')) {
    return 'Pas de connexion et aucune copie enregistrée. / No connection and no saved copy.';
  }
  return 'Une erreur est survenue. Réessayez. / Something went wrong. Please try again.';
}

/// Centered, screen-reader friendly error message (announced as a live region).
class ErrorView extends StatelessWidget {
  final Object error;
  const ErrorView(this.error, {super.key});
  @override
  Widget build(BuildContext context) => Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Semantics(liveRegion: true, child: Text(friendlyError(error), textAlign: TextAlign.center)),
        ),
      );
}
