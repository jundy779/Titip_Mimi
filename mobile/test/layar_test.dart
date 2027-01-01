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
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:titip_mimi/main.dart';
import 'package:titip_mimi/perangkat.dart';
import 'package:titip_mimi/server.dart';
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
      for (final (i, label) in ['To-Do', 'Cek keluar', 'Bangga', 'Surat', 'Ruang lega', 'Fokus', 'Agenda pintar', 'Besok'].indexed) {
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
        'Perangkat dan riwayat masuk',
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

  for (final dark in [false, true]) {
    testWidgets('perangkat dan riwayat masuk (${dark ? 'gelap' : 'terang'})', skip: !shots, (tester) async {
      const hp = {'kind': 'android', 'brand': 'Samsung', 'model': 'SM-A546E', 'name': 'Galaxy A54 Iqlima', 'os': 'Android', 'osVersion': '14 (API 34)',
        'app': 'Ruang Iqlima', 'appVersion': '0.1.0 (2097)', 'ramMb': 7820, 'storageGb': 128, 'screen': '1080x2340', 'cpu': 'Exynos 1380'};
      const place = {'lat': -6.40251, 'lng': 106.7942, 'accuracy': 18, 'place': 'Beji, Depok, Jawa Barat'};
      final at = DateTime.now().toUtc();
      String ago(int m) => at.subtract(Duration(minutes: m)).toIso8601String();
      final data = {
        '/v1/devices': {'devices': [
          {'id': 'a', 'current': true, 'method': 'google-hp', 'ip': '36.70.1.x', 'agent': 'Aplikasi HP', 'device': hp, 'location': place, 'signedInAt': ago(300), 'lastSeenAt': ago(0)},
          {'id': 'b', 'current': false, 'method': 'google', 'ip': '103.10.20.x', 'agent': 'Chrome di Windows', 'device': null, 'location': null, 'signedInAt': ago(3000), 'lastSeenAt': ago(15)},
        ]},
        '/v1/logins': {'logins': [
          {'id': '1', 'at': ago(300), 'method': 'google-hp', 'ip': '36.70.1.x', 'agent': 'Aplikasi HP', 'device': hp, 'location': place, 'active': true, 'current': true, 'reported': false},
          {'id': '2', 'at': ago(3000), 'method': 'google', 'ip': '103.10.20.x', 'agent': 'Chrome di Windows', 'device': null, 'location': null, 'active': true, 'current': false, 'reported': false},
          {'id': '3', 'at': ago(9000), 'method': 'telegram', 'ip': '182.1.2.x', 'agent': 'Aplikasi HP', 'device': {'kind': 'android', 'brand': 'Xiaomi', 'model': 'Redmi Note 13', 'os': 'Android', 'osVersion': '14 (API 34)'}, 'location': null, 'active': false, 'current': false, 'reported': true},
        ]},
      };
      SharedPreferences.setMockInitialValues({
        'mimi_server': 'https://mimi.contoh.id', 'mimi_token': 'tok-iqlima', 'mimi_migrated': true,
        'mimi_user': jsonEncode({'id': 'iqlima', 'name': 'Iqlima Uji', 'email': 'iqlima.uji@contoh.id'}),
      });
      final sync = MimiSync(await SharedPreferences.getInstance(),
          client: MockClient((req) async => http.Response.bytes(utf8.encode(jsonEncode(data[req.url.path] ?? {})), 200, headers: {'content-type': 'application/json'})));
      size(tester, const Size(411, 2000));
      addTearDown(tester.view.reset);
      final app = const MimiApp();
      await tester.pumpWidget(MaterialApp(
        theme: app.theme(dark ? Brightness.dark : Brightness.light),
        home: Scaffold(
          appBar: AppBar(title: const Text('Perangkat dan riwayat masuk')),
          body: ListView(padding: const EdgeInsets.fromLTRB(18, 8, 18, 32), children: [DevicesPage(sync: sync)]),
        ),
      ));
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
      await shot(tester, '${dark ? 'gelap' : 'terang'}-48-perangkat-berisi');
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
