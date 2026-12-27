import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:titip_mimi/device_reminders.dart';
import 'package:titip_mimi/entry.dart';
import 'package:titip_mimi/hp.dart';
import 'package:titip_mimi/main.dart';
import 'package:titip_mimi/server.dart';

// Fitur khusus HP: Bagikan ke Titip Mimi, pintasan ikon, tombol notifikasi, dan Kunci aplikasi.
// Kanal Android ditiru; data dan akun fiktif.
void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  final messenger = TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
  tearDown(() => messenger.setMockMethodCallHandler(inboxChannel, null));

  group('isi Bagikan', () {
    test('tautan saja jadi "Tautan dari situs"', () {
      final d = shareDraft('https://www.tokopedia.com/toko/sepatu-putih?x=1', '');
      expect(d.title, 'Tautan dari tokopedia.com');
      expect(d.body, 'https://www.tokopedia.com/toko/sepatu-putih?x=1');
    });
    test('subjek dipakai sebagai judul, teks jadi isi', () {
      final d = shareDraft('Cek ini https://contoh.id/a', 'Resep bolu pandan');
      expect(d.title, 'Resep bolu pandan');
      expect(d.body, 'Cek ini https://contoh.id/a');
    });
    test('baris pertama jadi judul, sisanya isi; judul panjang dipotong dan teks utuh di isi', () {
      final d = shareDraft('Beli kado buat Rina\nwarna lilac\nukuran M', '');
      expect(d.title, 'Beli kado buat Rina');
      expect(d.body, 'warna lilac\nukuran M');
      final long = 'a' * 120;
      final l = shareDraft(long, '');
      expect(l.title.length, 80);
      expect(l.title.endsWith('…'), isTrue);
      expect(l.body, long);
    });
    test('hanya file: judul menyebut jumlahnya', () {
      expect(shareDraft('', '', files: 1).title, 'File dari HP');
      expect(shareDraft('', '', files: 3).title, '3 file dari HP');
    });
    test('kiriman native dibaca aman; pintasan tak dikenal dan kiriman kosong diabaikan', () {
      final i = parseInbox({'text': ' halo ', 'subject': '', 'files': [{'path': '/cache/0-nota.jpg', 'name': '0-nota.jpg', 'type': 'image/jpeg'}, {'name': 'tanpa-path'}], 'skipped': 1})!;
      expect(i.text, 'halo');
      expect(i.files.single.type, 'image/jpeg');
      expect(i.skipped, 1);
      expect(parseInbox({'shortcut': 'catatan'})!.shortcut, 'catatan');
      expect(parseInbox({'shortcut': 'hapus-semua'}), isNull);
      expect(parseInbox({'text': '', 'files': []}), isNull);
      expect(parseInbox(null), isNull);
    });
  });

  test('file yang dibagikan diunggah ke Telegram pemilik; Telegram belum tersambung dijelaskan', () async {
    final dir = await Directory.systemTemp.createTemp('mimi-share');
    final f = File('${dir.path}/0-nota.jpg')..writeAsBytesSync([9, 8, 7]);
    var unlinked = false;
    final sent = <http.Request>[];
    final client = MockClient((req) async {
      sent.add(req);
      if (unlinked) {
        return http.Response(jsonEncode({'code': 'telegram_unlinked', 'message': 'x'}), 409, headers: {'content-type': 'application/json'});
      }
      return http.Response(jsonEncode({'kind': 'photo', 'id': 'up77', 'name': '0-nota.jpg'}), 200, headers: {'content-type': 'application/json'});
    });
    SharedPreferences.setMockInitialValues({
      'mimi_server': 'https://mimi.contoh.id',
      'mimi_token': 'tok-iqlima',
      'mimi_user': jsonEncode({'id': 'iqlima', 'name': 'Iqlima Uji', 'email': 'iqlima.uji@contoh.id'}),
      'mimi_migrated': true,
    });
    final sync = MimiSync(await SharedPreferences.getInstance(), client: client);
    final files = [SharedFile(f.path, '0-nota.jpg', 'image/jpeg')];
    final ok = await uploadShared(sync, files, 'Nota sepatu');
    expect(ok.problem, isNull);
    expect(ok.added.single['id'], 'up77');
    expect(sent.single.bodyBytes, [9, 8, 7]);
    expect(sent.single.headers['X-Caption'], Uri.encodeComponent('Nota sepatu'));
    unlinked = true;
    final bad = await uploadShared(sync, files, 'Nota sepatu');
    expect(bad.added, isEmpty);
    expect(bad.problem, contains('Hubungkan Telegram'));
    final missing = await uploadShared(sync, [SharedFile('${dir.path}/hilang.jpg', 'hilang.jpg', 'image/jpeg')], '');
    expect(missing.problem, 'Ada file yang belum bisa dibaca.');
    await dir.delete(recursive: true);
  });

  Future<SharedPreferences> boot(WidgetTester tester, {List<Entry> entries = const [], Map<String, Object> extra = const {}}) async {
    SharedPreferences.setMockInitialValues({'entries': jsonEncode(entries.map((e) => e.toJson()).toList()), ...extra});
    final prefs = await SharedPreferences.getInstance();
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(900, 4000);
    addTearDown(tester.view.reset);
    router.go('/');
    await tester.pumpWidget(ProviderScope(overrides: [prefsProvider.overrideWithValue(prefs)], child: const MimiApp()));
    await tester.pumpAndSettle();
    return prefs;
  }

  testWidgets('tombol Selesai dan Tunda di notifikasi diterapkan saat aplikasi dibuka', (tester) async {
    final now = DateTime.now();
    final due = DateTime.fromMillisecondsSinceEpoch(now.millisecondsSinceEpoch)
        .subtract(const Duration(minutes: 20))
        .add(const Duration(microseconds: 700));
    final tap = now.subtract(const Duration(minutes: 6)).millisecondsSinceEpoch;
    var actions = <Map<String, Object>>[
      {'id': 'agenda-1', 'action': 'done', 'at': tap},
      {'id': 'agenda-2', 'action': 'snooze', 'at': tap},
      {'id': 'agenda-3', 'action': 'snooze', 'at': due.millisecondsSinceEpoch},
      {'id': 'agenda-4', 'action': 'snooze', 'at': tap},
      {'id': 'tidak-ada', 'action': 'done', 'at': 1},
    ];
    messenger.setMockMethodCallHandler(inboxChannel, (call) async {
      if (call.method == 'actions') { final a = actions; actions = []; return a; }
      return null;
    });
    final prefs = await boot(tester, entries: [
      Entry(id: 'agenda-1', kind: 'Agenda', title: 'Ambil paket', time: due, updatedAt: 1),
      Entry(id: 'agenda-2', kind: 'Agenda', title: 'Telepon Ibu', time: due, updatedAt: 1),
      Entry(id: 'agenda-3', kind: 'Agenda', title: 'Sudah lewat', time: due),
      Entry(id: 'agenda-4', kind: 'Agenda', title: 'Sudah dipindah', time: now.add(const Duration(hours: 1))),
    ]);
    final saved = {for (final e in Entries(prefs).current) e.id: e};
    expect(saved['agenda-1']!.done, isTrue);
    expect(saved['agenda-2']!.done, isFalse);
    expect(saved['agenda-2']!.snooze!.millisecondsSinceEpoch, tap + 600000);
    expect(saved['agenda-3']!.snooze!.millisecondsSinceEpoch, due.millisecondsSinceEpoch + 600000);
    expect(saved['agenda-4']!.snooze, isNull);
    expect(saved.length, 4);
  });

  testWidgets('pintasan Titip catatan membuka form; Bagikan membuka form terisi', (tester) async {
    await boot(tester);
    inboxNotifier.value = const Inbox(shortcut: 'catatan');
    await tester.pumpAndSettle();
    expect(find.text('Titip ke Mimi ♡'), findsOneWidget);
    Navigator.of(tester.element(find.text('Titip ke Mimi ♡'))).pop();
    await tester.pumpAndSettle();
    inboxNotifier.value = const Inbox(text: 'https://shopee.co.id/kado-lilac');
    await tester.pumpAndSettle();
    expect(find.text('Tautan dari shopee.co.id'), findsOneWidget);
    expect(find.text('https://shopee.co.id/kado-lilac'), findsOneWidget);
    expect(inboxNotifier.value, isNull);
  });

  group('Kunci aplikasi', () {
    Future<SharedPreferences> prefsWith(bool lock) async {
      SharedPreferences.setMockInitialValues({if (lock) lockKey: true});
      return SharedPreferences.getInstance();
    }

    testWidgets('terkunci saat dibuka; gagal tetap tertutup, berhasil memperlihatkan isi', (tester) async {
      final results = [false, true];
      var calls = 0;
      messenger.setMockMethodCallHandler(inboxChannel, (call) async {
        if (call.method == 'unlock') return results[calls++];
        return null;
      });
      final prefs = await prefsWith(true);
      await tester.pumpWidget(MaterialApp(home: LockGate(prefs: prefs, child: const Text('isi rahasia'))));
      await tester.pumpAndSettle();
      expect(calls, 1);
      expect(find.text('Ruang Iqlima terkunci'), findsOneWidget);
      expect(find.text('Belum terbuka. Coba lagi, ya.'), findsOneWidget);
      await tester.tap(find.text('Buka'));
      await tester.pumpAndSettle();
      expect(calls, 2);
      expect(find.text('Ruang Iqlima terkunci'), findsNothing);
      expect(find.text('isi rahasia'), findsOneWidget);
    });

    testWidgets('mengunci lagi setelah ditinggal 30 detik, tidak bila sebentar', (tester) async {
      var unlocks = 0;
      messenger.setMockMethodCallHandler(inboxChannel, (call) async {
        if (call.method == 'unlock') { unlocks++; return false; }
        return null;
      });
      var clock = DateTime(2026, 11, 30, 21);
      final prefs = await prefsWith(false);
      await tester.pumpWidget(MaterialApp(home: LockGate(prefs: prefs, clock: () => clock, child: const Text('isi rahasia'))));
      await prefs.setBool(lockKey, true);
      Future<void> away(Duration d) async {
        for (final s in [AppLifecycleState.inactive, AppLifecycleState.hidden, AppLifecycleState.paused]) {
          tester.binding.handleAppLifecycleStateChanged(s);
        }
        clock = clock.add(d);
        for (final s in [AppLifecycleState.hidden, AppLifecycleState.inactive, AppLifecycleState.resumed]) {
          tester.binding.handleAppLifecycleStateChanged(s);
        }
        await tester.pumpAndSettle();
      }
      await away(const Duration(seconds: 10));
      expect(find.text('Ruang Iqlima terkunci'), findsNothing);
      expect(unlocks, 0);
      await away(const Duration(seconds: 31));
      expect(find.text('Ruang Iqlima terkunci'), findsOneWidget);
      expect(unlocks, 1);
    });

    testWidgets('layar aman ikut Kunci aplikasi: menyala saat dibuka bila kunci aktif', (tester) async {
      final sent = <Object?>[];
      messenger.setMockMethodCallHandler(inboxChannel, (call) async {
        if (call.method == 'secure') sent.add(call.arguments);
        if (call.method == 'unlock') return true;
        return null;
      });
      final prefs = await prefsWith(true);
      await tester.pumpWidget(MaterialApp(home: LockGate(prefs: prefs, child: const Text('isi rahasia'))));
      await tester.pumpAndSettle();
      expect(sent, [true]);
      sent.clear();
      await prefs.setBool(lockKey, false);
      await tester.pumpWidget(MaterialApp(home: LockGate(key: UniqueKey(), prefs: prefs, child: const Text('isi biasa'))));
      await tester.pumpAndSettle();
      expect(sent, [false], reason: 'tanpa kunci, screenshot tetap boleh');
    });

    testWidgets('pengaturan: tanpa kunci layar HP ditolak; dengan kunci, harus berhasil buka dulu', (tester) async {
      var secure = false;
      final screens = <Object?>[];
      messenger.setMockMethodCallHandler(inboxChannel, (call) async {
        if (call.method == 'lockAvailable') return secure;
        if (call.method == 'unlock') return true;
        if (call.method == 'secure') screens.add(call.arguments);
        return null;
      });
      final prefs = await prefsWith(false);
      await tester.pumpWidget(MaterialApp(home: Scaffold(body: LockSettings(prefs: prefs))));
      await tester.tap(find.text('Kunci aplikasi'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Pasang kunci layar'), findsOneWidget);
      expect(prefs.getBool(lockKey), isNull);
      secure = true;
      await tester.tap(find.text('Kunci aplikasi'));
      await tester.pumpAndSettle();
      expect(prefs.getBool(lockKey), isTrue);
      expect(find.textContaining('30 detik'), findsOneWidget);
      expect(screens, [true], reason: 'layar aman menyala bersama kunci');
      await tester.tap(find.text('Kunci aplikasi'));
      await tester.pumpAndSettle();
      expect(prefs.getBool(lockKey), isFalse);
      expect(screens, [true, false], reason: 'mati bersama kunci');
    });

    testWidgets('di luar Android (kanal tidak ada) pemilik tidak terkurung', (tester) async {
      messenger.setMockMethodCallHandler(inboxChannel, (call) async => throw MissingPluginException());
      final prefs = await prefsWith(true);
      await tester.pumpWidget(MaterialApp(home: LockGate(prefs: prefs, child: const Text('isi rahasia'))));
      await tester.pumpAndSettle();
      expect(find.text('Ruang Iqlima terkunci'), findsNothing);
    });
  });

  testWidgets('status pengingat tepat waktu: alarm presisi dan hemat baterai, tombol ke pengaturan', (tester) async {
    final calls = <String>[];
    var power = {'exact': false, 'battery': false};
    messenger.setMockMethodCallHandler(reminderChannel, (call) async {
      calls.add(call.method);
      if (call.method == 'power') return power;
      return null;
    });
    addTearDown(() => messenger.setMockMethodCallHandler(reminderChannel, null));
    await tester.pumpWidget(const MaterialApp(home: Scaffold(body: PowerStatus())));
    await tester.pumpAndSettle();
    expect(find.textContaining('Alarm presisi belum diizinkan'), findsOneWidget);
    expect(find.textContaining('Masih dibatasi hemat baterai'), findsOneWidget);
    await tester.tap(find.text('Buka pengaturan baterai Titip Mimi'));
    await tester.pumpAndSettle();
    expect(calls, contains('batterySettings'));
    // Kembali dari pengaturan HP: status dicek ulang.
    power = {'exact': true, 'battery': true};
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pumpAndSettle();
    expect(find.text('Alarm presisi aktif'), findsOneWidget);
    expect(find.text('Tidak dibatasi hemat baterai'), findsOneWidget);
    expect(find.text('Buka pengaturan baterai Titip Mimi'), findsNothing);
  });

  test('hitung mundur status bar: hanya agenda, judul dipendekkan, ikut jadwal yang dititipkan', () async {
    final at = DateTime(2026, 12, 1, 9);
    final entries = [
      Entry(id: 'ag1', kind: 'Agenda', title: 'Bimbingan skripsi ${'panjang ' * 10}', time: at),
      Entry(id: 'n1', kind: 'Catatan', title: 'Catatan biasa'),
    ];
    final items = liveItems(entries, [MapEntry('ag1', at), MapEntry('care:water-09:00:2026-12-01', at), MapEntry('n1', at)]);
    expect(items, hasLength(1));
    expect(items.single['id'], 'ag1');
    expect((items.single['title'] as String).length, 60);
    expect(items.single['at'], at.millisecondsSinceEpoch);

    final calls = <MethodCall>[];
    messenger.setMockMethodCallHandler(reminderChannel, (call) async { calls.add(call); return null; });
    addTearDown(() => messenger.setMockMethodCallHandler(reminderChannel, null));
    SharedPreferences.setMockInitialValues({reminderPreference: true});
    final prefs = await SharedPreferences.getInstance();
    final soon = DateTime.now().add(const Duration(hours: 1));
    await syncDeviceReminders(prefs, [Entry(id: 'ag2', kind: 'Agenda', title: 'Ambil paket', time: soon)]);
    expect(calls.map((c) => c.method), ['sync', 'labels', 'live']);
    expect((calls.last.arguments as List).single, {'id': 'ag2', 'title': 'Ambil paket', 'at': soon.millisecondsSinceEpoch});
    calls.clear();
    await prefs.setBool(reminderPreference, false);
    await syncDeviceReminders(prefs, [Entry(id: 'ag2', kind: 'Agenda', title: 'Ambil paket', time: soon)]);
    expect(calls.map((c) => c.method), ['disable', 'labels', 'live']);
    expect(calls.last.arguments, isEmpty);
  });
}
