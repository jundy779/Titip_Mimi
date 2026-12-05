import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:titip_mimi/perangkat.dart';
import 'package:titip_mimi/server.dart';

// Perangkat dan riwayat masuk. Akun fiktif: Iqlima masuk dari HP dan laptop.
void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  final now = DateTime(2026, 12, 5, 14, 5);
  const samsung = {
    'kind': 'android', 'brand': 'Samsung', 'model': 'SM-A546E', 'name': 'Galaxy A54 Iqlima', 'os': 'Android', 'osVersion': '14 (API 34)',
    'app': 'Ruang Iqlima', 'appVersion': '0.1.0 (2097)', 'ramMb': 7820, 'storageGb': 128, 'screen': '1080x2340', 'cpu': 'Exynos 1380',
  };

  test('spesifikasi, waktu, dan lokasi ditulis rapi', () {
    final d = const DeviceInfo(samsung);
    expect(d.title, 'Galaxy A54 Iqlima');
    expect(d.specs, [
      'Samsung SM-A546E',
      'Android 14 (API 34)',
      'RAM 7,6 GB · Penyimpanan 128 GB · Layar 1080 x 2340 · Prosesor Exynos 1380',
      'Ruang Iqlima 0.1.0 (2097)',
    ]);
    expect(const DeviceInfo({'brand': 'Xiaomi', 'model': 'Redmi Note 13'}).title, 'Xiaomi Redmi Note 13');
    expect(gb(12), '12 GB');
    expect(whenText(DateTime(2026, 12, 5, 9, 3)), '5 Des 2026, 09.03');
    expect(agoText(now.subtract(const Duration(seconds: 30)), now), 'baru saja');
    expect(agoText(now.subtract(const Duration(minutes: 12)), now), '12 menit lalu');
    expect(agoText(now.subtract(const Duration(hours: 3)), now), '3 jam lalu');
    expect(agoText(DateTime(2026, 12, 4, 23), now), '15 jam lalu');
    expect(agoText(DateTime(2026, 12, 4, 9), now), 'kemarin');
    expect(agoText(DateTime(2026, 12, 1, 8), now), '4 hari lalu');
    expect(Place.fromJson({'lat': -6.40251, 'lng': 106.7942, 'accuracy': 18.4, 'place': 'Beji, Depok, Jawa Barat'}).label, 'Beji, Depok, Jawa Barat (kurang lebih 18 m)');
    expect(Place.fromJson({'lat': -6.4, 'lng': 106.8}).label, '-6.40000, 106.80000');
  });

  Future<(MimiSync, Map<String, List<Map<String, dynamic>>>)> signedIn(Map<String, dynamic> Function(http.Request req) answer) async {
    SharedPreferences.setMockInitialValues({
      'mimi_server': 'https://mimi.contoh.id',
      'mimi_token': 'tok-iqlima',
      'mimi_user': jsonEncode({'id': 'iqlima', 'name': 'Iqlima Uji', 'email': 'iqlima.uji@contoh.id'}),
      'mimi_migrated': true,
    });
    final prefs = await SharedPreferences.getInstance();
    final calls = <String, List<Map<String, dynamic>>>{};
    final client = MockClient((req) async {
      (calls[req.url.path] ??= []).add(req.body.isEmpty ? {} : (jsonDecode(req.body) as Map).cast<String, dynamic>());
      if (req.url.path.endsWith('/sign-out') || req.url.path.endsWith('/remove')) return http.Response('', 204);
      return http.Response.bytes(utf8.encode(jsonEncode(answer(req))), 200, headers: {'content-type': 'application/json'});
    });
    return (MimiSync(prefs, client: client), calls);
  }

  testWidgets('setelah masuk: dialog izin lalu data HP dan lokasi dikirim sekali', (tester) async {
    final (sync, calls) = await signedIn((_) => {'located': true});
    final channelCalls = <String>[];
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(deviceChannel, (call) async {
      channelCalls.add(call.method);
      return switch (call.method) {
        'info' => samsung,
        'locationAllowed' => false,
        'locate' => {'lat': -6.40251, 'lng': 106.7942, 'accuracy': 18.0, 'place': 'Beji, Depok, Jawa Barat'},
        _ => null,
      };
    });
    addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(deviceChannel, null));
    final nav = GlobalKey<NavigatorState>();
    await tester.pumpWidget(MaterialApp(navigatorKey: nav, home: const Scaffold()));
    final done = reportDevice(sync, fresh: true, nav: nav);
    await tester.pumpAndSettle();
    expect(find.text('Catat lokasi saat masuk?'), findsOneWidget);
    expect(find.textContaining('pasangan tidak'), findsOneWidget);
    await tester.tap(find.text('Izinkan'));
    await tester.pumpAndSettle();
    await done;
    expect(channelCalls, ['info', 'locationAllowed', 'locate']);
    final sent = calls['/v1/devices/current']!.single;
    expect(sent['device']['model'], 'SM-A546E');
    expect(sent['location']['place'], 'Beji, Depok, Jawa Barat');

    // Dibuka lagi tanpa perubahan: tidak ada kiriman baru dan tidak minta lokasi.
    await reportDevice(sync, fresh: false, nav: nav);
    expect(calls['/v1/devices/current']!.length, 1);
    expect(channelCalls.where((c) => c == 'locate').length, 1);
  });

  testWidgets('Lewati: data HP tetap dikirim, lokasi tidak', (tester) async {
    final (sync, calls) = await signedIn((_) => {'located': false});
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(deviceChannel, (call) async => switch (call.method) {
          'info' => samsung,
          'locationAllowed' => false,
          'locate' => fail('lokasi tidak boleh diminta'),
          _ => null,
        });
    addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(deviceChannel, null));
    final nav = GlobalKey<NavigatorState>();
    await tester.pumpWidget(MaterialApp(navigatorKey: nav, home: const Scaffold()));
    final done = reportDevice(sync, fresh: true, nav: nav);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Lewati'));
    await tester.pumpAndSettle();
    await done;
    final sent = calls['/v1/devices/current']!.single;
    expect(sent.containsKey('location'), isFalse);
  });

  testWidgets('halaman perangkat: kartu, keluar, laporkan, hapus', (tester) async {
    var devices = [
      {'id': 'sesi-hp', 'current': true, 'method': 'google-hp', 'ip': '36.70.1.x', 'agent': 'Aplikasi HP', 'device': samsung,
        'location': {'lat': -6.40251, 'lng': 106.7942, 'accuracy': 18, 'place': 'Beji, Depok, Jawa Barat'},
        'signedInAt': '2026-12-05T02:00:00.000Z', 'lastSeenAt': '2026-12-05T07:00:00.000Z'},
      {'id': 'sesi-laptop', 'current': false, 'method': 'google', 'ip': '103.10.20.x', 'agent': 'Chrome di Windows', 'device': null, 'location': null,
        'signedInAt': '2026-12-03T02:00:00.000Z', 'lastSeenAt': '2026-12-05T06:50:00.000Z'},
    ];
    final logins = [
      {'id': 'masuk-hp', 'at': '2026-12-05T02:00:00.000Z', 'method': 'google-hp', 'ip': '36.70.1.x', 'agent': 'Aplikasi HP', 'device': samsung,
        'location': {'lat': -6.40251, 'lng': 106.7942, 'accuracy': 18, 'place': 'Beji, Depok, Jawa Barat'}, 'active': true, 'current': true, 'reported': false},
      {'id': 'masuk-laptop', 'at': '2026-12-03T02:00:00.000Z', 'method': 'google', 'ip': '103.10.20.x', 'agent': 'Chrome di Windows', 'device': null, 'location': null,
        'active': true, 'current': false, 'reported': false},
    ];
    final (sync, calls) = await signedIn((req) => switch (req.url.path) {
          '/v1/devices' => {'devices': devices},
          '/v1/logins' => {'logins': logins},
          '/v1/logins/masuk-laptop/report' => {'signedOut': true, 'signedOutHere': false},
          _ => <String, dynamic>{},
        });
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(420, 2600);
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: SingleChildScrollView(child: DevicesPage(sync: sync, clock: () => DateTime.utc(2026, 12, 5, 7, 5).toLocal())))));
    await tester.pumpAndSettle();

    expect(find.text('Perangkat yang sedang masuk (2)'), findsOneWidget);
    expect(find.text('Galaxy A54 Iqlima'), findsNWidgets(2));
    expect(find.text('Perangkat ini'), findsNWidgets(2));
    expect(find.text('RAM 7,6 GB · Penyimpanan 128 GB · Layar 1080 x 2340 · Prosesor Exynos 1380'), findsOneWidget);
    expect(find.text('Lokasi saat masuk: Beji, Depok, Jawa Barat (kurang lebih 18 m)'), findsOneWidget);
    expect(find.text('Terakhir aktif 15 menit lalu'), findsOneWidget);
    expect(find.text('Lokasi saat masuk tidak dicatat'), findsOneWidget);
    expect(find.text('Masih masuk'), findsOneWidget);
    expect(find.textContaining('Pasangan tidak bisa melihat'), findsOneWidget);

    // Keluarkan laptop.
    await tester.tap(find.text('Keluarkan'));
    await tester.pumpAndSettle();
    expect(find.text('Keluarkan Chrome di Windows?'), findsOneWidget);
    devices = [devices.first];
    await tester.tap(find.widgetWithText(FilledButton, 'Keluarkan'));
    await tester.pumpAndSettle();
    expect(calls['/v1/devices/sesi-laptop/sign-out'], isNotNull);
    expect(find.text('Perangkat yang sedang masuk (1)'), findsOneWidget);

    // Laporkan catatan laptop di riwayat.
    logins[1] = {...logins[1], 'active': false, 'reported': true};
    await tester.tap(find.text('Laporkan').last);
    await tester.pumpAndSettle();
    expect(find.text('Bukan kamu yang masuk?'), findsOneWidget);
    await tester.tap(find.widgetWithText(FilledButton, 'Laporkan'));
    await tester.pumpAndSettle();
    expect(calls['/v1/logins/masuk-laptop/report'], isNotNull);
    expect(find.text('Dilaporkan'), findsOneWidget);
    expect(sync.signedIn, isTrue, reason: 'melapor perangkat lain tidak mengeluarkan HP ini');

    // Hapus catatan laptop dari riwayat.
    await tester.tap(find.text('Hapus').last);
    await tester.pumpAndSettle();
    expect(find.text('Catatan masuk ini dihapus dari server.'), findsOneWidget);
    logins.removeLast();
    await tester.tap(find.widgetWithText(FilledButton, 'Hapus'));
    await tester.pumpAndSettle();
    expect(calls['/v1/logins/masuk-laptop/remove'], isNotNull);
    expect(find.text('Dilaporkan'), findsNothing);
  });

  testWidgets('tanpa akun: arahkan ke Akun dan sinkron', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final sync = MimiSync(await SharedPreferences.getInstance(), client: MockClient((_) async => fail('tidak boleh memanggil server')));
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: DevicesPage(sync: sync))));
    await tester.pumpAndSettle();
    expect(find.text('Belum ada akun'), findsOneWidget);
  });
}
