import 'package:ecolemanager_mobile/core/brand.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('brandColor reads #RRGGBB and falls back to the platform colour', () {
    expect(brandColor('#0f766e'), const Color(0xFF0F766E));
    expect(brandColor('red'), platformSeed);
    expect(brandColor(null), platformSeed);
    expect(brandColor('#12345'), platformSeed);
  });

  test('Brand.fromJson keeps the name and tagline, defaults when the payload is odd', () {
    final b = Brand.fromJson({'branding': {'primary_color': '#7c3aed', 'display_name': 'Alpha', 'tagline': 'Excellence'}});
    expect(b.seed, const Color(0xFF7C3AED)); expect(b.name, 'Alpha'); expect(b.tagline, 'Excellence');
    expect(Brand.fromJson(null).seed, platformSeed);
    expect(Brand.fromJson({'branding': 'x'}).name, isNull);
  });
}
