import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:titip_mimi/entry.dart';
import 'package:titip_mimi/main.dart';

// Audit aksesibilitas untuk pemakai: setiap halaman dan lembar utama di ukuran HP kecil,
// dengan huruf normal, 1,3× dan 2×. Diperiksa: tidak ada yang meluber (overflow),
// area sentuh minimal 48 dp, tombol berlabel untuk pembaca layar, dan kontras teks.
// Mode laporan (AUDIT_LAPOR=1) mencetak semua temuan tanpa menggagalkan tes.
const report = bool.fromEnvironment('AUDIT_LAPOR');

void main() {
  final now = DateTime.now();
  final entries = [
    Entry(id: 'a1', kind: 'Agenda', title: 'Ambil paket di loket kampus', time: now.add(const Duration(hours: 2)), updatedAt: 1),
    Entry(id: 'n1', kind: 'Catatan', title: 'Ukuran cincin dan warna favorit', body: 'Lilac, ukuran 13', updatedAt: 1),
    Entry(id: 'k1', kind: 'Akun', title: 'Canva', method: 'Google', updatedAt: 1),
  ];

  // Kontrol: pemeriksaan benar-benar bisa menangkap masalah (tombol kecil tanpa label, teks pucat).
  testWidgets('pemeriksa audit menangkap pelanggaran', (tester) async {
    final semantics = tester.ensureSemantics();
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
      GestureDetector(onTap: () {}, child: const SizedBox(width: 20, height: 20)),
      const Text('pucat', style: TextStyle(color: Color(0xFFEDEDED))),
    ])))));
    expect((await androidTapTargetGuideline.evaluate(tester)).passed, isFalse);
    expect((await labeledTapTargetGuideline.evaluate(tester)).passed, isFalse);
    expect((await textContrastGuideline.evaluate(tester)).passed, isFalse);
    semantics.dispose();
  });

  for (final scale in [1.0, 1.3, 2.0]) {
    for (final (page, path) in [('Hari Ini', '/'), ('Koleksi', '/koleksi'), ('Agenda', '/agenda'), ('Profil', '/profil')]) {
      testWidgets('$page, huruf ${scale}x, layar 360×780', (tester) async {
        final problems = <String>[];
        final original = FlutterError.onError;
        FlutterError.onError = (details) {
          final text = details.exceptionAsString();
          if (text.contains('overflowed')) {
            problems.add('LUBER: ${text.split('\n').first}');
          } else {
            original?.call(details);
          }
        };
        addTearDown(() => FlutterError.onError = original);
        SharedPreferences.setMockInitialValues({'entries': jsonEncode(entries.map((e) => e.toJson()).toList())});
        final prefs = await SharedPreferences.getInstance();
        tester.view.devicePixelRatio = 2;
        tester.view.physicalSize = const Size(720, 1560);
        tester.platformDispatcher.textScaleFactorTestValue = scale;
        addTearDown(tester.view.reset);
        addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
        final semantics = tester.ensureSemantics();
        router.go(path);
        await tester.pumpWidget(ProviderScope(overrides: [prefsProvider.overrideWithValue(prefs)], child: const MimiApp()));
        await tester.pumpAndSettle();
        for (final (name, guideline) in [
          ('AREA SENTUH', androidTapTargetGuideline),
          ('LABEL', labeledTapTargetGuideline),
          ('KONTRAS', textContrastGuideline),
        ]) {
          final result = await guideline.evaluate(tester);
          if (!result.passed) problems.add('$name: ${result.reason}');
        }
        semantics.dispose();
        // Kembalikan penangkap galat sebelum expect, supaya tes yang gagal tidak macet.
        FlutterError.onError = original;
        if (problems.isNotEmpty) {
          debugPrint('=== AUDIT $page ${scale}x ===\n${problems.join('\n')}\n=== AKHIR ===');
        }
        if (!report) expect(problems, isEmpty, reason: problems.join('\n'));
      });
    }
  }
}
