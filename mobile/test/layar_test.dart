// Foto layar semua menu untuk diperiksa mata, bukan uji lulus/gagal.
// Hanya jalan bila MIMI_SHOTS=1 (langkah "Foto layar" di CI). Hasil: build/layar/*.png.
// Data contoh memakai nama dan akun fiktif. Bayangan tampil sebagai garis hitam (aturan uji Flutter), bukan cacat.
import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:titip_mimi/entry.dart';
import 'package:titip_mimi/main.dart';
import 'package:titip_mimi/splash.dart';

final shots = Platform.environment['MIMI_SHOTS'] == '1';
const phone = Size(411, 914);

Future<void> loadFonts() async {
  Future<void> family(String name, Iterable<File> files) async {
    final loader = FontLoader(name);
    for (final f in files) {
      loader.addFont(f.readAsBytes().then((b) => ByteData.view(b.buffer)));
    }
    await loader.load();
  }

  final material = Directory(Platform.environment['MIMI_MATERIAL_FONTS'] ?? '');
  if (material.existsSync()) {
    final files = material.listSync().whereType<File>().toList();
    await family('Roboto', files.where((f) => f.uri.pathSegments.last.startsWith('Roboto')));
    await family('MaterialIcons', files.where((f) => f.uri.pathSegments.last.startsWith('MaterialIcons')));
  }
  final noto = Directory('/usr/share/fonts/truetype/noto');
  if (noto.existsSync()) {
    final files = noto.listSync().whereType<File>().toList();
    await family('serif', files.where((f) => RegExp(r'^NotoSerif-(Regular|Bold|Italic|SemiBold)\.ttf$').hasMatch(f.uri.pathSegments.last)));
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  autoUpdateGoldenFiles = true;
  setUpAll(() async {
    if (shots) await loadFonts();
  });

  final now = DateTime.now();
  final today = DateTime(now.year, now.month, now.day);
  final entries = [
    Entry(id: 'c1', kind: 'Catatan', title: 'Beli kado ulang tahun Ibu', body: 'Syal rajut warna lilac, ukuran sedang.', updatedAt: 1),
    Entry(id: 'c2', kind: 'Catatan', title: 'Resep bolu pandan', body: 'Telur 4, gula 120 g, santan 100 ml.', updatedAt: 1),
    Entry(id: 'a1', kind: 'Agenda', title: 'Makan malam keluarga', time: today.add(const Duration(hours: 23, minutes: 30)), updatedAt: 1, extra: const {'place': 'Rumah Nenek'}),
    Entry(id: 'a2', kind: 'Agenda', title: 'Kelas pilates', time: today.add(const Duration(days: 1, hours: 7)), updatedAt: 1),
    Entry(id: 'k1', kind: 'Akun', title: 'Netflix', body: 'iqlima.uji@contoh.id', method: 'Email dan kata sandi', updatedAt: 1),
  ];

  Future<void> precache(WidgetTester tester) async {
    final images = find.byType(Image).evaluate().toList();
    await tester.runAsync(() async {
      for (final e in images) {
        if (e.mounted) await precacheImage((e.widget as Image).image, e);
      }
    });
    await tester.pump();
  }

  Future<void> shot(WidgetTester tester, String name) async {
    await tester.pumpAndSettle();
    await precache(tester);
    await tester.pump(const Duration(milliseconds: 300));
    await expectLater(find.byType(MaterialApp).first, matchesGoldenFile('../build/layar/$name.png'));
  }

  void size(WidgetTester tester, Size logical) {
    tester.view.devicePixelRatio = 2;
    tester.view.physicalSize = logical * 2;
  }

  Future<void> boot(WidgetTester tester, {bool dark = false}) async {
    SharedPreferences.setMockInitialValues({
      'entries': jsonEncode(entries.map((e) => e.toJson()).toList()),
      if (dark) 'theme': 'dark',
    });
    final prefs = await SharedPreferences.getInstance();
    size(tester, phone);
    addTearDown(tester.view.reset);
    router.go('/');
    await tester.pumpWidget(ProviderScope(overrides: [prefsProvider.overrideWithValue(prefs)], child: const MimiApp()));
    await tester.pumpAndSettle();
  }

  Future<void> back(WidgetTester tester) async {
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
  }

  Future<void> open(WidgetTester tester, Finder target) async {
    await tester.ensureVisible(target);
    await tester.pumpAndSettle();
    await tester.tap(target, warnIfMissed: false);
    await tester.pumpAndSettle();
  }

  for (final dark in [false, true]) {
    final mode = dark ? 'gelap' : 'terang';

    testWidgets('$mode: halaman utama', skip: !shots, (tester) async {
      await boot(tester, dark: dark);
      await shot(tester, '$mode-01-hari-ini');
      for (final (i, page) in ['/koleksi', '/agenda', '/profil'].indexed) {
        router.go(page);
        await tester.pumpAndSettle();
        await shot(tester, '$mode-0${i + 2}-${page.substring(1)}');
      }
    });

    testWidgets('$mode: lembar Hari Ini', skip: !shots, (tester) async {
      await boot(tester, dark: dark);
      for (final (i, label) in ['To-Do', 'Cek keluar', 'Bangga', 'Surat', 'Ruang lega'].indexed) {
        await open(tester, find.text(label).first);
        await shot(tester, '$mode-1$i-lembar-${label.toLowerCase().replaceAll(' ', '-')}');
        await back(tester);
      }
      await open(tester, find.text('Tumpahkan').first);
      await shot(tester, '$mode-15-lembar-tumpahkan');
      await back(tester);
    });

    testWidgets('$mode: form titip', skip: !shots, (tester) async {
      await boot(tester, dark: dark);
      for (final kind in ['Catatan', 'Agenda', 'Akun']) {
        await open(tester, find.text(kind).first);
        await shot(tester, '$mode-2-form-${kind.toLowerCase()}');
        if (kind == 'Akun') {
          await open(tester, find.byType(DropdownButtonFormField<String>).first);
          await shot(tester, '$mode-2-form-akun-pilih-jenis');
          await back(tester);
        }
        await back(tester);
      }
    });

    testWidgets('$mode: ketik ala ngobrol dan rapor', skip: !shots, (tester) async {
      await boot(tester, dark: dark);
      await open(tester, find.text('Catatan').first);
      await tester.enterText(find.widgetWithText(TextFormField, 'Judul titipan'), 'besok jam 7 makan malam di rumah nenek');
      await shot(tester, '$mode-25-form-ketik-ngobrol');
      await back(tester);
      router.go('/profil');
      await tester.pumpAndSettle();
      await open(tester, find.text('Rapor mingguan').first);
      await shot(tester, '$mode-26-rapor');
    });

    testWidgets('$mode: detail titipan', skip: !shots, (tester) async {
      await boot(tester, dark: dark);
      router.go('/koleksi');
      await tester.pumpAndSettle();
      await open(tester, find.text('Makan malam keluarga').first);
      await shot(tester, '$mode-30-detail-agenda');
      await back(tester);
      await open(tester, find.text('Netflix').first);
      await shot(tester, '$mode-31-detail-akun');
    });

    testWidgets('$mode: pengaturan Profil', skip: !shots, (tester) async {
      await boot(tester, dark: dark);
      router.go('/profil');
      await tester.pumpAndSettle();
      final menus = [
        'Akun dan sinkron',
        'Pengingat dan jam tenang',
        'Pasangan',
        'Tampilan dan Mimi manja',
        'Kunci aplikasi',
        'Kontak dan ulang tahun',
        'Telegram dan kalender',
      ];
      for (final (i, menu) in menus.indexed) {
        await open(tester, find.text(menu).first);
        // Halaman pengaturan difoto memanjang supaya isinya kelihatan semua.
        size(tester, const Size(411, 1900));
        await shot(tester, '$mode-4$i-profil-${menu.toLowerCase().replaceAll(' ', '-')}');
        size(tester, phone);
        await tester.pumpAndSettle();
        await back(tester);
      }
    });
  }

  testWidgets('layar pembuka', skip: !shots, (tester) async {
    size(tester, phone);
    addTearDown(tester.view.reset);
    await tester.pumpWidget(const MaterialApp(home: SplashView()));
    await precache(tester);
    await tester.pump(const Duration(milliseconds: 300));
    await expectLater(find.byType(MaterialApp), matchesGoldenFile('../build/layar/50-layar-pembuka.png'));
  });
}
