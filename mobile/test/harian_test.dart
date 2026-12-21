import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:titip_mimi/bantu.dart';
import 'package:titip_mimi/device_reminders.dart';
import 'package:titip_mimi/entry.dart';
import 'package:titip_mimi/harian.dart';
import 'package:titip_mimi/iqlima.dart';
import 'package:titip_mimi/main.dart';
import 'package:titip_mimi/server.dart';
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

  testWidgets('Tujuh hari sejajar pada HP 360 dp dan tetap bisa diketuk', (tester) async {
    await boot(tester);
    tester.view.physicalSize = const Size(360, 780);
    await tester.pumpAndSettle();
    final dates = List.generate(7, (i) => find.byKey(ValueKey('week-$i')));
    // Pengingat jaga diri dan rapor dapat mendorong kalender ke bawah layar.
    await tester.dragUntilVisible(dates.first, find.byType(ListView).first, const Offset(0, -140));
    await tester.pumpAndSettle();
    final first = tester.getRect(dates.first);
    for (final date in dates) {
      final rect = tester.getRect(date);
      expect(rect.top, closeTo(first.top, 0.1));
      expect(rect.width, greaterThanOrEqualTo(kMinInteractiveDimension));
      expect(rect.right, lessThanOrEqualTo(360));
    }
    await tester.tap(dates.last);
    await tester.pumpAndSettle();
    expect(find.text('Tidak ada agenda tersisa.'), findsOneWidget);
  });

  testWidgets('Hari Ini: cek sebelum keluar dan dinding bangga', (tester) async {
    final prefs = await boot(tester);
    // Hari Ini muat satu layar: fitur dibuka dari ubin ke lembar bawah.
    expect(find.text('Sekarang'), findsOneWidget);
    expect(find.text('0 dari 4 sudah dibawa'), findsNothing);
    await tap(tester, find.text('Cek keluar'));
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
    await tester.tapAt(const Offset(10, 10));
    await tester.pumpAndSettle();
    await tap(tester, find.text('Bangga'));

    expect(find.text('Minggu ini baru mulai. Satu langkah kecil juga dihitung, ya ♡'), findsOneWidget);
    await tester.enterText(find.widgetWithText(TextField, 'Kemenangan kecil hari ini'), 'Berani bilang tidak');
    await tap(tester, find.byTooltip('Catat kemenangan'));
    expect(find.text('• Berani bilang tidak'), findsOneWidget);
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
    expect(find.textContaining('Diulang setiap minggu'), findsOneWidget);
    await tap(tester, find.widgetWithText(ListTile, 'Senam pagi').first);
    expect(find.text('Diulang setiap minggu'), findsOneWidget);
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
    await tap(tester, find.text('Pengingat dan jam tenang'));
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

  testWidgets('lampiran dari HP: foto dikirim ke server, dipasang ke titipan, gagal dijelaskan', (tester) async {
    final tools = FakeTools()..attachment = (bytes: [1, 2, 3, 4], name: 'nota.jpg', type: 'image/jpeg');
    CaptureTools.instance = tools;
    final uploads = <http.Request>[];
    var unlinked = false;
    final client = MockClient((req) async {
      if (req.url.path == '/v1/media/upload') {
        uploads.add(req);
        if (unlinked) {
          return http.Response.bytes(utf8.encode(jsonEncode({'code': 'telegram_unlinked', 'message': 'Hubungkan Telegram dulu di Profil. Lampiran disimpan di Telegram-mu.'})), 409, headers: {'content-type': 'application/json; charset=utf-8'});
        }
        return http.Response(jsonEncode({'kind': 'photo', 'id': 'up901', 'name': 'nota.jpg', 'mime': 'image/jpeg', 'size': 4}), 200, headers: {'content-type': 'application/json'});
      }
      if (req.url.path == '/v1/sync') return http.Response(jsonEncode({'results': [], 'items': [], 'cursor': 0, 'more': false}), 200);
      return http.Response('{}', 200);
    });
    SharedPreferences.setMockInitialValues({
      'entries': jsonEncode([Entry(id: '1764316800000301', kind: 'Catatan', title: 'Nota jahit', updatedAt: 1).toJson()]),
      'mimi_server': 'https://mimi.contoh.id',
      'mimi_token': 'tok-iqlima',
      'mimi_user': jsonEncode({'id': 'iqlima', 'name': 'Iqlima Uji', 'email': 'iqlima.uji@contoh.id'}),
      'mimi_migrated': true,
    });
    final prefs = await SharedPreferences.getInstance();
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(900, 4000);
    addTearDown(tester.view.reset);
    router.go('/');
    await tester.pumpWidget(ProviderScope(
      overrides: [
        prefsProvider.overrideWithValue(prefs),
        syncProvider.overrideWith((ref) {
          final sync = MimiSync(prefs, client: client);
          ref.onDispose(sync.dispose);
          return sync;
        }),
      ],
      child: const MimiApp(),
    ));
    await tester.pumpAndSettle();
    await tester.tap(find.byIcon(Icons.collections_bookmark_outlined).first);
    await tester.pumpAndSettle();
    await tap(tester, find.widgetWithText(ListTile, 'Nota jahit'));
    await tap(tester, find.text('Tambah foto atau file'));
    await tap(tester, find.text('Pilih dari galeri'));
    expect(tools.picked, ['gallery']);
    expect(uploads, hasLength(1));
    final req = uploads.single;
    expect(req.headers['Authorization'], 'Bearer tok-iqlima');
    expect(req.headers['X-Mimi'], '1');
    expect(req.headers['Content-Type'], startsWith('image/jpeg'));
    expect(req.headers['X-File-Name'], 'nota.jpg');
    expect(req.headers['X-Caption'], Uri.encodeComponent('Nota jahit'));
    expect(req.bodyBytes, [1, 2, 3, 4]);
    expect(find.text('Lampiran tersimpan di Telegram-mu ♡'), findsOneWidget);
    final saved = Entries(prefs).current.single;
    expect(saved.attachments.single['id'], 'up901');
    expect(find.textContaining('1 lampiran'), findsWidgets);

    // Telegram belum tertaut di server: pesan dari server ditampilkan, titipan tidak berubah.
    unlinked = true;
    await tap(tester, find.text('Tambah foto atau file'));
    await tap(tester, find.text('Pilih file'));
    expect(find.text('Hubungkan Telegram dulu di Profil. Lampiran disimpan di Telegram-mu.'), findsOneWidget);
    expect(Entries(prefs).current.single.attachments, hasLength(1));

    // Lebih dari 20 MB ditolak di HP, tidak dikirim.
    tools.attachment = (bytes: List<int>.filled(20 * 1024 * 1024 + 1, 0), name: 'besar.mp4', type: 'video/mp4');
    await tap(tester, find.text('Tambah foto atau file'));
    await tap(tester, find.text('Pilih file'));
    expect(find.text('File maksimal 20 MB, ya.'), findsOneWidget);
    expect(uploads, hasLength(2));
    await tester.pumpWidget(const SizedBox());
  });

  test('tipe file ditebak dari nama bila HP tidak memberi tahu', () {
    expect(guessType('nota.JPG'), 'image/jpeg');
    expect(guessType('undangan.pdf'), 'application/pdf');
    expect(guessType('video.mp4', null), 'video/mp4');
    expect(guessType('tanpa-titik'), 'application/octet-stream');
    expect(guessType('foto.heic', 'image/heic'), 'image/heic');
    expect(guessType('x.bin', 'bukan tipe'), 'application/octet-stream');
  });
}
