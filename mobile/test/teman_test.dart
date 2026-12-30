import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:titip_mimi/bantu.dart';
import 'package:titip_mimi/entry.dart';
import 'package:titip_mimi/iqlima.dart';
import 'package:titip_mimi/main.dart';
import 'package:titip_mimi/teman.dart';

// Fitur yang dikejar dari web: tumpahkan pikiran, minta tolong, jaga diri,
// ulang tahun, akun, dan lampiran Telegram. Data uji fiktif.
void main() {
  Future<SharedPreferences> boot(WidgetTester tester, {List<Entry> entries = const [], Map<String, Object> extra = const {}}) async {
    SharedPreferences.setMockInitialValues({
      'entries': jsonEncode(entries.map((e) => e.toJson()).toList()),
      ...extra,
    });
    final prefs = await SharedPreferences.getInstance();
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(900, 3200);
    addTearDown(tester.view.reset);
    // Router aplikasi global: tes sebelumnya bisa berhenti di halaman lain.
    router.go('/');
    await tester.pumpWidget(ProviderScope(overrides: [prefsProvider.overrideWithValue(prefs)], child: const MimiApp()));
    await tester.pumpAndSettle();
    return prefs;
  }

  testWidgets('tumpahkan pikiran: dua baris jadi dua titipan, satu terjadwal', (tester) async {
    final prefs = await boot(tester);
    await tester.tap(find.text('Tumpahkan'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField).last, 'bayar kos besok\nbeli kado ibu');
    await tester.pumpAndSettle();
    expect(find.text('Titip 2 titipan'), findsOneWidget);
    await tester.tap(find.text('Titip 2 titipan'));
    await tester.pumpAndSettle();
    final saved = Entries(prefs).current;
    expect(saved.map((e) => e.title), containsAll(['Bayar kos', 'Beli kado ibu']));
    expect(saved.firstWhere((e) => e.title == 'Bayar kos').kind, 'Agenda');
    expect(saved.firstWhere((e) => e.title == 'Beli kado ibu').kind, 'Catatan');
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('detail: tempat dengan peta, lampiran Telegram, dan minta tolong Jundy', (tester) async {
    final when = DateTime.now().add(const Duration(days: 2));
    await boot(tester, entries: [
      Entry(
        id: '1764316800000001', kind: 'Agenda', title: 'Resepsi Rina', body: 'bawa kado', time: DateTime(when.year, when.month, when.day, 10),
        attachments: const [{'kind': 'photo', 'id': 'AQADb2xy', 'mime': 'image/jpeg'}],
        extra: const {'place': 'Gedung Melati', 'source': 'telegram', 'repeat': 'weekly'},
      ),
    ], extra: {'jundy_wa': '6281234567890'});
    await tester.tap(find.byIcon(Icons.collections_bookmark_outlined).first);
    await tester.pumpAndSettle();
    expect(find.textContaining('1 lampiran · dari Telegram'), findsOneWidget);
    await tester.tap(find.text('Resepsi Rina'));
    await tester.pumpAndSettle();
    expect(find.text('Tempat: Gedung Melati'), findsOneWidget);
    expect(find.text('Buka peta'), findsOneWidget);
    expect(find.text('Sambungkan akun di Profil untuk melihat lampiran.'), findsOneWidget);
    await tester.tap(find.text('Minta tolong Jundy'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Jundy, aku minta tolong ya: Resepsi Rina'), findsOneWidget);
    expect(find.text('Kirim lewat WhatsApp'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('Profil: akun, jaga diri, ulang tahun, dan kontak Jundy', (tester) async {
    final prefs = await boot(tester);
    await tester.tap(find.byIcon(Icons.person_outline).first);
    await tester.pumpAndSettle();
    // Profil berupa daftar menu; tiap pengaturan punya halaman sendiri.
    for (final menu in ['Akun dan sinkron', 'Pengingat dan jam tenang', 'Pasangan', 'Tampilan dan Mimi manja', 'Kontak dan ulang tahun', 'Telegram dan kalender']) {
      expect(find.text(menu), findsOneWidget);
    }
    expect(find.text('Akun Titip Mimi'), findsNothing);
    Future<void> open(String menu) async {
      await tester.tap(find.text(menu));
      await tester.pumpAndSettle();
    }
    Future<void> back(String inside) async {
      Navigator.of(tester.element(find.text(inside).first)).pop();
      await tester.pumpAndSettle();
    }
    await open('Pengingat dan jam tenang');
    expect(find.text('Jaga diri'), findsOneWidget);
    await tester.ensureVisible(find.text('Minum air'));
    await tester.tap(find.text('Minum air'));
    await tester.pumpAndSettle();
    expect(readCareSettings(prefs.getString(careSettingsKey))['water'], isFalse);
    await back('Jaga diri');
    await open('Kontak dan ulang tahun');
    expect(find.text('Ulang tahunmu'), findsOneWidget);
    await tester.enterText(find.widgetWithText(TextField, 'Nomor WhatsApp Jundy'), '0812-3456-7890');
    await tester.tap(find.text('Simpan kontak'));
    await tester.pumpAndSettle();
    expect(prefs.getString(jundyWaKey), '6281234567890');
    await back('Ulang tahunmu');
    await open('Akun dan sinkron');
    expect(find.text('Akun Titip Mimi'), findsOneWidget);
    expect(find.text('Masuk dengan Google'), findsOneWidget);
    expect(find.text('Masuk dengan Telegram'), findsOneWidget);
    await tester.tap(find.text('Pakai kode dari web'));
    await tester.pumpAndSettle();
    expect(find.text('Sambungkan'), findsOneWidget);
    // Alamat server tanpa https ditolak sebelum menghubungi apa pun.
    await tester.enterText(find.widgetWithText(TextField, 'Alamat server'), 'http://mimi.contoh.id');
    await tester.enterText(find.widgetWithText(TextField, 'Kode dari web'), 'ABCD2345');
    await tester.tap(find.text('Sambungkan'));
    await tester.pumpAndSettle();
    expect(find.text('Alamat server harus diawali https://'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('Hari Ini: lencana ulang tahun dan kartu jaga diri bisa ditutup', (tester) async {
    final now = DateTime.now();
    final mmdd = '${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
    await boot(tester, extra: {birthdayKey: mmdd});
    expect(find.textContaining('Selamat ulang tahun, Iqlima'), findsOneWidget);
    // Kartu jaga diri bergantung jam; diuji langsung dengan jam tetap.
    final prefs = await SharedPreferences.getInstance();
    var changed = 0;
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: CareBanner(prefs: prefs, now: DateTime(2026, 11, 28, 9, 10), changed: () => changed++))));
    expect(find.text('Minum air'), findsOneWidget);
    expect(find.byIcon(Icons.favorite_border_rounded), findsOneWidget);
    await tester.tap(find.text('Udah'));
    await tester.pumpAndSettle();
    expect(changed, 1);
    expect(jsonDecode(prefs.getString(careShownKey)!)['water-09:00'], '2026-11-28');
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: CareBanner(prefs: prefs, now: DateTime(2026, 11, 28, 9, 20), changed: () {}))));
    expect(find.text('Minum air'), findsNothing);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('form titipan: foto undangan mengisi agenda, dikte menambah catatan, tempat tersimpan', (tester) async {
    final tools = FakeTools()
      ..photo = 'UNDANGAN PERNIKAHAN\nRina & Bagas\nSabtu, 12 Desember 2027\nPukul 10.00 WIB\nBertempat di\nGedung Serbaguna Melati\nJl. Kenanga No. 5'
      ..words = 'bawa kado';
    CaptureTools.instance = tools;
    final prefs = await boot(tester);
    await tester.tap(find.text('Titip sesuatu'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Baca dari foto undangan'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Pilih dari galeri'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Sudah terbaca'), findsOneWidget);
    expect(find.text('Pernikahan Rina & Bagas'), findsOneWidget);
    expect(find.text('Gedung Serbaguna Melati, Jl. Kenanga No. 5'), findsOneWidget);
    await tester.tap(find.byTooltip('Dikte catatan'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Simpan titipan'));
    await tester.pumpAndSettle();
    final saved = Entries(prefs).current.single;
    expect(saved.kind, 'Agenda');
    expect(saved.time, DateTime(2027, 12, 12, 10));
    expect(saved.place, 'Gedung Serbaguna Melati, Jl. Kenanga No. 5');
    expect(saved.body, startsWith('Dari foto undangan:'));
    expect(saved.body, endsWith('bawa kado'));
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('Koleksi di HP menampilkan brankas tanpa menutupi daftar titipan', (tester) async {
    await boot(tester);
    tester.view.physicalSize = const Size(390, 844);
    await tester.pumpAndSettle();
    await tester.tap(find.byIcon(Icons.collections_bookmark_outlined).first);
    await tester.pumpAndSettle();
    expect(find.byType(FloatingActionButton), findsNothing);
    expect(find.byTooltip('Titip sesuatu'), findsOneWidget);
    await tester.tap(find.text('Brankas Sandi'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 350));
    expect(find.text('Masuk dari Profil dulu untuk membuka brankas.'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('kartu akun: peringatan kata sandi dan tempat sandinya disimpan', (tester) async {
    final prefs = await boot(tester);
    await tester.tap(find.text('Titip sesuatu'));
    await tester.pumpAndSettle();
    await tester.tap(find.byType(DropdownButtonFormField<String>).first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Akun').last);
    await tester.pumpAndSettle();
    await tester.enterText(find.widgetWithText(TextFormField, 'Nama layanan'), 'Shopee');
    await tester.enterText(find.widgetWithText(TextFormField, 'Email atau label akun'), 'iqlima.uji@contoh.id password: rahasia123');
    await tester.pumpAndSettle();
    expect(find.textContaining('Sepertinya ada kata sandi'), findsOneWidget);
    await tester.enterText(find.widgetWithText(TextFormField, 'Email atau label akun'), 'iqlima.uji@contoh.id');
    await tester.pumpAndSettle();
    expect(find.textContaining('Sepertinya ada kata sandi'), findsNothing);
    await tester.tap(find.text('Belum dipilih'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Bitwarden').last);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Simpan titipan'));
    await tester.pumpAndSettle();
    final card = Entries(prefs).current.single;
    expect(card.extra['vault'], 'bitwarden');
    await tester.tap(find.byIcon(Icons.collections_bookmark_outlined).first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Shopee'));
    await tester.pumpAndSettle();
    expect(find.text('Kata sandi di: Bitwarden'), findsOneWidget);
    expect(find.text('Buka Bitwarden'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });
}

class FakeTools implements CaptureTools {
  String? photo;
  String words = '';
  int stops = 0;
  @override
  Future<String?> readPhoto({required bool camera}) async => photo;
  @override
  Future<bool> listen({required void Function(String words) onWords, required void Function() onDone}) async {
    onWords(words);
    return true;
  }
  @override
  Future<void> stop() async { stops++; }
  String? csv;
  @override
  Future<String?> pickCsv() async => csv;
  PickedFile? attachment;
  final picked = <String>[];
  @override
  Future<PickedFile?> pickAttachment(String from) async { picked.add(from); return attachment; }
}
