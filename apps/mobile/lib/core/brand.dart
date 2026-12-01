import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'session.dart';

/// Platform colour used when a school has no brand of its own.
const platformSeed = Color(0xFF0B5CAB);

/// White label: reads "#RRGGBB" from the API, falls back to the platform colour on anything else.
Color brandColor(Object? hex) {
  if (hex is! String || !RegExp(r'^#[0-9a-fA-F]{6}$').hasMatch(hex)) return platformSeed;
  return Color(0xFF000000 | int.parse(hex.substring(1), radix: 16));
}

class Brand {
  final Color seed;
  final String? name;
  final String? tagline;
  const Brand({this.seed = platformSeed, this.name, this.tagline});

  factory Brand.fromJson(Object? json) {
    final b = json is Map ? json['branding'] : null;
    if (b is! Map) return const Brand();
    return Brand(seed: brandColor(b['primary_color']), name: b['display_name'] as String?, tagline: b['tagline'] as String?);
  }
}

/// The brand of the signed-in school (colour of the whole app); the platform brand before sign-in or offline.
final brandProvider = FutureProvider<Brand>((ref) async {
  final school = ref.watch(sessionProvider.select((s) => s.school));
  if (school == null) return const Brand();
  final data = await ref.read(apiProvider).publicGet('/public/${Uri.encodeComponent(school)}/branding');
  return Brand.fromJson(data);
});
