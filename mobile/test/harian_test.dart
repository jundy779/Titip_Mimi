import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:titip_mimi/bantu.dart';
import 'package:titip_mimi/device_reminders.dart';
import 'package:titip_mimi/entry.dart';
import 'package:titip_mimi/harian.dart';
import 'package:titip_mimi/iqlima.dart';
import 'package:titip_mimi/main.dart';
import 'teman_test.dart' show FakeTools;

// Enam fitur yang tadinya hanya di web: Cek sebelum keluar, Dinding bangga, Ruang lega,
// rutinitas berulang, jam tenang, dan impor CSV akun. Data uji fiktif.
void main() {
  Future<SharedPreferences> boot(WidgetTester tester, {List<Entry> entries = const [], Map<String, Object> extra = const {}}) async {
    SharedPreferences.setMockInitialValues({
      'entries': jsonEncode(entries.map((e) => e.toJson()).toList()),
      ...extra,
    });
    final prefs = await SharedPreferences.getInstance();
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(900, 4000);
    addTearDown(tester.view.reset);
    router.go('/');
    await tester.pumpWidget(ProviderScope(overrides: [prefsProvider.overrideWithValue(prefs)], child: const MimiApp()));
    await tester.pumpAndSettle();
    return prefs;
  }

  Future<void> tap(WidgetTester tester, Finder finder) async {
    await tester.ensureVisible(finder);
    await tester.pumpAndSettle();
    await tester.tap(finder);
    await tester.pumpAndSettle();
  }

  testWidgets('Hari Ini: cek sebelum keluar dan dinding bangga', (tester) async {
    final prefs = await boot(tester);
    expect(find.text('0 dari 4 sudah dibawa'), findsOneWidget);
    for (final item in defaultOut) {
      await tap(tester, find.widgetWithText(CheckboxListTile, item));
    }
    expect(find.text('Semua sudah dibawa. Hati-hati di jalan ♡'), findsOneWidget);
    final out = jsonDecode(prefs.getString(outKey)!) as Map;
    expect(out['checked'], defaultOut);
    expect(out['day'], dayKeyOf(DateTime.now()));
    // Barang baru, maksimal 40 huruf, tanpa dobel.
    await tester.enterText(find.widgetWithText(TextField, 'Tambah barang'), 'Payung');
    await tap(tester, find.byTooltip('Tambah barang'));
    expect(find.text('4 dari 5 sudah dibawa'), findsOneWidget);

    expect(find.text('Minggu ini baru mulai. Satu langkah kecil juga dihitung, ya ♡'), findsOneWidget);
    await tester.enterText(find.widgetWithText(TextField, 'Kemenangan kecil hari ini'), 'Berani bilang tidak');
    await tap(tester, find.byTooltip('Catat kemenangan'));
    expect(find.text('✦ Berani bilang tidak'), findsOneWidget);
    expect(find.textContaining('1 kemenangan kecil'), findsOneWidget);
    expect(readWins(prefs).single['kind'], 'win');
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('Ruang lega: balasan sesuai perasaan, kalimat mengkhawatirkan memunculkan bantuan', (tester) async {
    final prefs = await boot(tester);
    await tap(tester, find.text('Ruang lega'));
    expect(find.text(firstbornLine), findsOneWidget);
    await tap(tester, find.widgetWithText(ChoiceChip, 'Capek'));
    await tester.enterText(find.widgetWithText(TextField, 'Isi ruang lega'), 'kerjaan numpuk banget');
    await tap(tester, find.text('Simpan untukku'));
    expect(find.text(feelings['capek']!.reply), findsOneWidget);
    expect(find.text('Ceritakan ke Jundy lewat WhatsApp'), findsOneWidget);
    await tester.enterText(find.widgetWithText(TextField, 'Isi ruang lega'), 'rasanya pengen mati aja');
    await tap(tester, find.text('Simpan untukku'));
    expect(find.text(supportText), findsOneWidget);
    expect(find.text('Telepon 119 ekstensi 8'), findsOneWidget);
    final saved = jsonDecode(prefs.getString(legaKey)!) as List;
    expect(saved.map((e) => e['feeling']), ['capek', 'capek']);
    expect(find.text('Catatan sebelumnya (2)'), findsOneWidget);
    // Ruang lega tidak pernah ikut sinkron.
    expect(Entries(prefs).current, isEmpty);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('rutinitas: selesai membuat jadwal berikutnya, ubah pengulangan di form', (tester) async {
    final now = DateTime.now();
    final start = DateTime(now.year, now.month, now.day - 1, 8);
    final prefs = await boot(tester, entries: [
      Entry(id: '1764316800000101', kind: 'Agenda', title: 'Senam pagi', body: 'bawa matras', time: start, extra: const {'repeat': 'weekly'}),
    ]);
    await tester.tap(find.byIcon(Icons.calendar_month_outlined).first);
    await tester.pumpAndSettle();
    expect(find.textContaining('↻ Setiap minggu'), findsOneWidget);
    await tap(tester, find.widgetWithText(ListTile, 'Senam pagi').first);
    expect(find.text('↻ Setiap minggu'), findsOneWidget);
    await tap(tester, find.text('Sudah selesai').last);
    expect(find.textContaining('Mimi sudah siapkan jadwal berikutnya'), findsOneWidget);
    final all = Entries(prefs).current;
    expect(all, hasLength(2));
    final finished = all.firstWhere((e) => e.id == '1764316800000101');
    final upcoming = all.firstWhere((e) => e.id != '1764316800000101');
    expect(finished.done, isTrue);
    expect(finished.extra['repeat'], isNull);
    expect(finished.extra['repeated'], 'weekly');
    expect(upcoming.done, isFalse);
    expect(upcoming.time, DateTime(start.year, start.month, start.day + 7, 8));
    expect(upcoming.body, 'bawa matras');
    expect(upcoming.extra['repeat'], 'weekly');
    expect(readWins(prefs).single['ref'], '1764316800000101');

    // Ubah jadi bulanan: tanggal aslinya ikut diingat.
    await tap(tester, find.widgetWithText(ListTile, 'Senam pagi').first);
    await tap(tester, find.text('Ubah'));
    expect(find.text('Setiap minggu'), findsOneWidget);
    await tap(tester, find.text('Setiap minggu'));
    await tap(tester, find.text('Setiap bulan').last);
    await tap(tester, find.text('Simpan titipan'));
    final edited = Entries(prefs).current.firstWhere((e) => e.id == upcoming.id);
    expect(edited.extra['repeat'], 'monthly');
    expect(edited.extra['repeatDay'], upcoming.time!.day);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('jam tenang: diatur di Profil dan dipakai pengingat HP', (tester) async {
    final prefs = await boot(tester);
    await tester.tap(find.byIcon(Icons.person_outline).first);
    await tester.pumpAndSettle();
    await tap(tester, find.text('Jam tenang'));
    expect(readQuiet(prefs.getString(quietKey)), (start: 1320, end: 360));
    expect(find.text('Mulai 22.00'), findsOneWidget);
    expect(find.text('Sampai 06.00'), findsOneWidget);
    expect(find.text('Jam tenang 22.00 sampai 06.00 ♡'), findsOneWidget);

    final now = DateTime(2026, 11, 28, 18);
    final times = reminderTimes([
      Entry(id: 'malam', kind: 'Agenda', title: 'Telepon ibu', time: DateTime(2026, 11, 28, 23)),
      Entry(id: 'sore', kind: 'Agenda', title: 'Ambil jahitan', time: DateTime(2026, 11, 28, 19)),
    ], defaultCare, (start: 1320, end: 360), now);
    // Waktu agendanya tetap 23.00; notifikasinya saja yang menunggu sampai 06.00.
    expect(times['malam'], DateTime(2026, 11, 29, 6));
    expect(times['sore'], DateTime(2026, 11, 28, 19));
    expect(times.keys.where((k) => k.startsWith('care:sleep-22:30')), isEmpty);
    expect(times.keys, contains('care:water-19:00:2026-11-28'));

    await tap(tester, find.text('Jam tenang'));
    expect(readQuiet(prefs.getString(quietKey)), (start: null, end: null));
    expect(reminderTimes([], defaultCare, (start: null, end: null), now).keys, contains('care:sleep-22:30:2026-11-28'));
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('impor CSV: pilih akun, tanpa kata sandi, kartu yang sudah ada dilewati', (tester) async {
    final tools = FakeTools()
      ..csv = 'name,url,username,password,note\r\nGmail,https://accounts.google.com,iqlima.uji@contoh.id,rahasia123,"catatan, rahasia"\r\n,https://www.netflix.com/login,iqlima.uji@contoh.id,x,\r\n';
    CaptureTools.instance = tools;
    final prefs = await boot(tester, entries: [
      Entry(id: '1764316800000201', kind: 'Akun', title: 'www.netflix.com', body: 'iqlima.uji@contoh.id'),
    ]);
    await tester.tap(find.byIcon(Icons.collections_bookmark_outlined).first);
    await tester.pumpAndSettle();
    expect(find.text('Impor kartu akun'), findsNothing);
    await tap(tester, find.widgetWithText(ChoiceChip, 'Akun'));
    await tap(tester, find.text('Impor kartu akun'));
    await tap(tester, find.text('Pilih file CSV'));
    expect(find.text('Gmail · iqlima.uji@contoh.id'), findsOneWidget);
    expect(find.text('www.netflix.com · iqlima.uji@contoh.id'), findsNothing);
    await tap(tester, find.text('Gmail · iqlima.uji@contoh.id'));
    await tap(tester, find.text('Simpan pilihan'));
    expect(find.text('1 kartu akun sudah Mimi simpan.'), findsOneWidget);
    final gmail = Entries(prefs).current.firstWhere((e) => e.title == 'Gmail');
    expect(gmail.kind, 'Akun');
    expect(gmail.body, 'iqlima.uji@contoh.id');
    expect(gmail.method, 'Belum diisi');
    expect(gmail.history.single['label'], 'Diimpor');
    expect(prefs.getString('entries'), isNot(contains('rahasia')));
    // Kartu impor bisa diubah walau cara masuknya belum ada di daftar.
    await tap(tester, find.text('Gmail').first);
    await tap(tester, find.text('Ubah'));
    expect(find.text('Belum diisi'), findsWidgets);

    // CSV rusak tidak menyimpan apa pun.
    tools.csv = 'title,password\nA,b\n';
    Navigator.of(tester.element(find.text('Ubah titipan'))).pop();
    await tester.pumpAndSettle();
    await tap(tester, find.text('Pilih file CSV'));
    expect(find.textContaining('File belum bisa dibaca'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });
}
