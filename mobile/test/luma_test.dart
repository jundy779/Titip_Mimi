import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:titip_mimi/device_reminders.dart';
import 'package:titip_mimi/entry.dart';
import 'package:titip_mimi/iqlima.dart';
import 'package:titip_mimi/luma.dart';
import 'package:titip_mimi/server.dart';

// Acara Luma di HP. Akun fiktif; link kalender tiruan.
void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  final now = DateTime(2026, 12, 3, 8);
  final kelas = Entry(id: 'luma-abc123def456', kind: 'Agenda', title: 'Kelas Desain UI', time: DateTime(2026, 12, 5, 19),
      extra: {'source': 'luma', 'place': 'Kopi Senja, Depok'});
  final biasa = Entry(id: 'agenda-biasa-01', kind: 'Agenda', title: 'Ambil jahitan', time: DateTime(2026, 12, 5, 19));
  const noQuiet = (start: null, end: null);

  test('acara Luma diingatkan malam sebelumnya 19.00 dan 2 jam sebelum mulai, agenda biasa pas jamnya', () {
    final times = reminderTimes([kelas, biasa], defaultCare, noQuiet, now);
    expect(times['luma:luma-abc123def456:eve'], DateTime(2026, 12, 4, 19));
    expect(times['luma:luma-abc123def456:2h'], DateTime(2026, 12, 5, 17));
    expect(times.containsKey('luma-abc123def456'), isFalse, reason: 'tidak pas jam mulai');
    expect(times['agenda-biasa-01'], DateTime(2026, 12, 5, 19));
    // Lewat tengah malam: malam sebelumnya tetap lebih dulu dari 2 jam sebelum mulai.
    final malam = Entry(id: 'luma-malam000001', kind: 'Agenda', title: 'Nobar', time: DateTime(2026, 12, 5, 0, 30), extra: {'source': 'luma'});
    expect(lumaReminders([malam], now), {'luma:luma-malam000001:eve': DateTime(2026, 12, 4, 19), 'luma:luma-malam000001:2h': DateTime(2026, 12, 4, 22, 30)});
    // Seharian hanya malam sebelumnya; selesai berarti tidak diingatkan lagi; Telegram saja berarti HP diam.
    final seharian = Entry(id: 'luma-seharian001', kind: 'Agenda', title: 'Festival', time: DateTime(2026, 12, 6), extra: {'source': 'luma', 'allDay': true});
    expect(lumaReminders([seharian], now).keys, ['luma:luma-seharian001:eve']);
    expect(lumaReminders([Entry.fromJson({...kelas.toJson(), 'done': true})], now), isEmpty);
    expect(reminderTimes([kelas], defaultCare, noQuiet, now, telegramOnly: true).keys.where((k) => k.startsWith('luma:')), isEmpty);
  });

  test('jam acara ditulis sama dengan web', () {
    expect(eventWhen('2026-12-05T19:00'), 'Sabtu, 5 Des, 19.00');
    expect(eventWhen('2026-12-06T00:00', allDay: true), 'Minggu, 6 Des (seharian)');
    expect(eventWhen(''), '');
  });

  test('kalimat notifikasi berisi nama acara, jam, dan tempat', () {
    expect(lumaLabels([kelas])['luma:luma-abc123def456:eve'], 'Kelas Desain UI\nSabtu, 5 Des, 19.00\nTempat: Kopi Senja, Depok');
    expect(lumaLabels([biasa]), isEmpty);
  });

  Future<(MimiSync, List<(String, Map<String, dynamic>)>)> signedIn(Map<String, dynamic> Function(String path, Map<String, dynamic> body) answer) async {
    SharedPreferences.setMockInitialValues({
      'mimi_server': 'https://mimi.contoh.id',
      'mimi_token': 'tok-iqlima',
      'mimi_user': jsonEncode({'id': 'iqlima', 'name': 'Iqlima Uji', 'email': 'iqlima.uji@contoh.id'}),
      'mimi_migrated': true,
    });
    final prefs = await SharedPreferences.getInstance();
    final calls = <(String, Map<String, dynamic>)>[];
    final client = MockClient((req) async {
      final body = req.body.isEmpty ? <String, dynamic>{} : (jsonDecode(req.body) as Map).cast<String, dynamic>();
      calls.add((req.url.path, body));
      final out = answer(req.url.path, body);
      final status = out['__status'] as int? ?? 200;
      return http.Response.bytes(utf8.encode(jsonEncode(out..remove('__status'))), status, headers: {'content-type': 'application/json'});
    });
    return (MimiSync(prefs, client: client), calls);
  }

  testWidgets('sambungkan: link dikirim sekali, kolom dikosongkan, status tampil', (tester) async {
    var connected = false;
    final (sync, calls) = await signedIn((path, body) {
      if (path == '/v1/luma/connect') {
        if (!(body['url'] as String).contains('lu.ma')) {
          return {'__status': 400, 'code': 'bad_url', 'message': 'Tempel link kalender dari Luma, ya.'};
        }
        connected = true;
      }
      if (path == '/v1/sync') return {'results': [], 'items': [], 'cursor': 0, 'more': false};
      if (path == '/v1/journal') return {'docs': [], 'cursor': 0, 'more': false};
      if (path == '/v1/push') return {'via': 'semua', 'telegram': false};
      return connected ? {'connected': true, 'host': 'api.lu.ma', 'upcoming': 2, 'lastOkAt': now.millisecondsSinceEpoch, 'error': null, 'message': '',
        'events': [
          {'title': 'Kelas Desain UI', 'time': '2026-12-05T19:00', 'place': 'Kopi Senja, Depok', 'past': false},
          {'title': 'Talk Karier Data', 'time': '2026-12-02T18:45', 'past': true},
        ]} : {'connected': false};
    });
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: SingleChildScrollView(child: LumaSettings(sync: sync, clock: () => now)))));
    await tester.pumpAndSettle();
    expect(find.textContaining('Calendar Syncing'), findsOneWidget);
    await tester.enterText(find.byType(TextField), 'https://contoh.id/kalender.ics');
    await tester.tap(find.text('Sambungkan'));
    await tester.pumpAndSettle();
    expect(find.text('Tempel link kalender dari Luma, ya.'), findsOneWidget);
    await tester.enterText(find.byType(TextField), 'webcal://api.lu.ma/ics/get?token=rahasia-uji');
    await tester.tap(find.text('Sambungkan'));
    await tester.pumpAndSettle();
    expect(calls.where((c) => c.$1 == '/v1/luma/connect').last.$2, {'url': 'webcal://api.lu.ma/ics/get?token=rahasia-uji'});
    expect(find.textContaining('2 acara mendatang · dicek barusan'), findsOneWidget);
    expect(find.text('Kelas Desain UI'), findsOneWidget);
    expect(find.text('Sabtu, 5 Des, 19.00\nKopi Senja, Depok'), findsOneWidget);
    expect(find.text('sudah lewat'), findsOneWidget);
    expect(find.textContaining('rahasia-uji'), findsNothing, reason: 'kolom link dikosongkan setelah tersambung');
    expect(calls.any((c) => c.$1 == '/v1/sync'), isTrue, reason: 'agenda baru langsung ditarik');
  });
}
