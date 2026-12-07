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

  test('acara Luma diingatkan 28 jam, 24 jam, 6 jam, 2 jam, 30 menit sebelumnya; agenda biasa pas jamnya', () {
    final times = reminderTimes([kelas, biasa], defaultCare, noQuiet, now);
    const id = 'luma-abc123def456';
    expect({for (final k in times.keys.where((k) => k.startsWith('luma:'))) k: times[k]}, {
      'luma:$id:h28': DateTime(2026, 12, 4, 15),
      'luma:$id:h24': DateTime(2026, 12, 4, 19),
      'luma:$id:h6': DateTime(2026, 12, 5, 13),
      'luma:$id:h2': DateTime(2026, 12, 5, 17),
      'luma:$id:m30': DateTime(2026, 12, 5, 18, 30),
    });
    expect(times.containsKey(id), isFalse, reason: 'tidak pas jam mulai');
    expect(times['agenda-biasa-01'], DateTime(2026, 12, 5, 19));
    // Jam tenang 12.00 sampai 14.00: pengingat 13.00 dilewati, bukan ditunda.
    final quiet = reminderTimes([kelas], defaultCare, (start: 12 * 60, end: 14 * 60), now);
    expect(quiet.containsKey('luma:$id:h6'), isFalse);
    expect(quiet.keys.where((k) => k.startsWith('luma:')).length, 4);
    // Seharian: malam sebelumnya 19.00 dan pagi 07.00; selesai berarti tidak diingatkan lagi; Telegram saja berarti HP diam.
    final seharian = Entry(id: 'luma-seharian001', kind: 'Agenda', title: 'Festival', time: DateTime(2026, 12, 6), extra: {'source': 'luma', 'allDay': true});
    expect(lumaReminders([seharian], now), {'luma:luma-seharian001:eve': DateTime(2026, 12, 5, 19), 'luma:luma-seharian001:morning': DateTime(2026, 12, 6, 7)});
    expect(lumaReminders([Entry.fromJson({...kelas.toJson(), 'done': true})], now), isEmpty);
    expect(reminderTimes([kelas], defaultCare, noQuiet, now, telegramOnly: true).keys.where((k) => k.startsWith('luma:')), isEmpty);
  });

  test('kalimat notifikasi: judul sesuai jarak ke acara, lalu nama acara, jam, dan tempat', () {
    final labels = lumaLabels([kelas]);
    expect(labels['luma:luma-abc123def456:h28'], 'Besok jam 19.00 ada acara, jangan lupa ya ♡\nKelas Desain UI\nSabtu, 5 Des, 19.00\nTempat: Kopi Senja, Depok');
    expect(labels['luma:luma-abc123def456:h6']!.split('\n').first, 'Nanti jam 19.00 ada acara, jangan lupa ya ♡');
    expect(labels['luma:luma-abc123def456:m30']!.split('\n').first, '30 menit lagi acaranya mulai, yuk berangkat ♡');
    expect(lumaLead('h28', DateTime(2026, 12, 5, 3), DateTime(2026, 12, 3, 23)), 'Lusa jam 03.00 ada acara, jangan lupa ya ♡');
    expect(lumaLabels([biasa]), isEmpty);
  });

  test('sampul hanya dari CDN gambar Luma', () {
    expect(coverImage(Entry(id: 'luma-sampul00001', kind: 'Agenda', title: 'A', extra: {'image': 'https://images.lumacdn.com/event-covers/ab/x.png'}), 52), isNotNull);
    expect(coverImage(Entry(id: 'luma-sampul00002', kind: 'Agenda', title: 'A', extra: {'image': 'https://jahat.id/x.png'}), 52), isNull);
    expect(coverImage(kelas, 52), isNull);
  });

  test('jam acara ditulis sama dengan web', () {
    expect(eventWhen('2026-12-05T19:00'), 'Sabtu, 5 Des, 19.00');
    expect(eventWhen('2026-12-06T00:00', allDay: true), 'Minggu, 6 Des (seharian)');
    expect(eventWhen(''), '');
    expect(providerGuides.keys, ['luma', 'google', 'outlook', 'apple']);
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

  testWidgets('sambungkan kalender: link dikirim sekali, kolom dikosongkan, kalender dan acaranya tampil', (tester) async {
    var connected = false;
    final (sync, calls) = await signedIn((path, body) {
      if (path == '/v1/calendars/connect') {
        if (!(body['url'] as String).contains('google.com')) {
          return {'__status': 400, 'code': 'bad_url', 'message': 'Tempel link iCal dari Luma, Google Kalender, Outlook, atau Kalender Apple.'};
        }
        connected = true;
        return {'id': 'abc'};
      }
      if (path == '/v1/sync') return {'results': [], 'items': [], 'cursor': 0, 'more': false};
      if (path == '/v1/journal') return {'docs': [], 'cursor': 0, 'more': false};
      if (path == '/v1/push') return {'via': 'semua', 'telegram': false};
      return {'feeds': connected ? [
        {'id': 'abc', 'kind': 'google', 'provider': 'Google Kalender', 'name': 'Kuliah Iqlima', 'upcoming': 9, 'lastOkAt': now.millisecondsSinceEpoch, 'error': null, 'message': '',
          'events': [
            {'title': 'Kuliah Statistika', 'time': '2026-12-07T08:00', 'place': 'Gedung C', 'past': false},
            {'title': 'Talk Karier Data', 'time': '2026-12-02T18:45', 'past': true},
          ]},
      ] : []};
    });
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: SingleChildScrollView(child: CalendarSettings(sync: sync, clock: () => now)))));
    await tester.pumpAndSettle();
    expect(find.textContaining('Sinkronisasi Kalender'), findsOneWidget, reason: 'panduan Luma tampil pertama');
    await tester.tap(find.text('Google Kalender'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Alamat rahasia dalam format iCal'), findsOneWidget);
    await tester.enterText(find.byType(TextField), 'https://contoh.id/kalender.ics');
    await tester.tap(find.text('Sambungkan'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Tempel link iCal dari Luma'), findsOneWidget);
    await tester.enterText(find.byType(TextField), 'https://calendar.google.com/calendar/ical/uji/private-rahasia/basic.ics');
    await tester.tap(find.text('Sambungkan'));
    await tester.pumpAndSettle();
    expect(calls.where((c) => c.$1 == '/v1/calendars/connect').last.$2, {'url': 'https://calendar.google.com/calendar/ical/uji/private-rahasia/basic.ics'});
    expect(find.text('Google Kalender · Kuliah Iqlima'), findsOneWidget);
    expect(find.textContaining('9 acara mendatang · dicek barusan'), findsOneWidget);
    expect(find.textContaining('private-rahasia'), findsNothing, reason: 'kolom link dikosongkan setelah tersambung');
    expect(calls.any((c) => c.$1 == '/v1/sync'), isTrue, reason: 'agenda baru langsung ditarik');
    await tester.tap(find.text('Lihat acara yang terbaca (2)'));
    await tester.pumpAndSettle();
    expect(find.text('Senin, 7 Des, 08.00\nGedung C'), findsOneWidget);
    expect(find.text('sudah lewat'), findsOneWidget);
  });
}
