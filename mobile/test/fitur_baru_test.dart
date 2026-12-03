import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:titip_mimi/baca_foto.dart';
import 'package:titip_mimi/device_reminders.dart';
import 'package:titip_mimi/entry.dart';
import 'package:titip_mimi/iqlima.dart' show winsKey;
import 'package:titip_mimi/rapor.dart';
import 'package:titip_mimi/server.dart';

// Widget layar utama, cari tulisan di foto, dan rapor mingguan. Akun fiktif.
class FakeReader implements PhotoReader {
  final read0 = <int>[];
  @override
  Future<String> read(List<int> bytes) async {
    read0.add(bytes.length);
    return utf8.decode(bytes) == 'NOTA' ? 'INDOMARET\n Susu UHT  2x' : '';
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  // Kamis, 3 Desember 2026 pukul 10.00.
  final now = DateTime(2026, 12, 3, 10);

  group('widget layar utama', () {
    test('agenda belum selesai, paling dekat dulu; yang selesai, lama, dan akun tidak ikut', () {
      final data = homeWidgetData([
        Entry(id: '1', kind: 'Agenda', title: 'Kelas pilates', time: DateTime(2026, 12, 4, 7)),
        Entry(id: '2', kind: 'Agenda', title: 'Makan malam', time: DateTime(2026, 12, 3, 19)),
        Entry(id: '3', kind: 'Agenda', title: 'Sudah lewat', time: DateTime(2026, 12, 3, 8)),
        Entry(id: '4', kind: 'Agenda', title: 'Sudah beres', time: DateTime(2026, 12, 3, 12), done: true),
        Entry(id: '5', kind: 'Agenda', title: 'Minggu lalu', time: DateTime(2026, 11, 25, 8)),
        Entry(id: '6', kind: 'Catatan', title: 'Beli kado'),
        Entry(id: '7', kind: 'Akun', title: 'Netflix'),
      ], now);
      expect([for (final e in data['items'] as List) (e as Map)['title']], ['Sudah lewat', 'Makan malam', 'Kelas pilates']);
      expect(data['open'], 5);
    });
  });

  group('rapor mingguan', () {
    List<Map<String, dynamic>> wins(List<(String, String, DateTime)> w) => [for (final x in w) {'kind': x.$1, 'text': x.$2, 'at': x.$3.toUtc().toIso8601String()}];

    test('Senin sampai Minggu; hari Senin melihat minggu lalu', () {
      expect(reportRange(now).$1, DateTime(2026, 11, 30));
      expect(reportRange(DateTime(2026, 12, 7, 8)).$1, DateTime(2026, 11, 30));
      expect(reportTime(DateTime(2026, 12, 6, 13)), isTrue);
      expect(reportTime(DateTime(2026, 12, 6, 9)), isFalse);
      expect(reportTime(now), isFalse);
    });

    test('hitung beres, kemenangan kecil, jaga diri, agenda, dan hari tersibuk', () {
      final r = weekReport(
        wins([
          ('done', 'Bayar listrik', DateTime(2026, 12, 2, 9)),
          ('task', 'Cuci baju', DateTime(2026, 12, 2, 10)),
          ('win', 'Presentasi lancar', DateTime(2026, 12, 2, 15)),
          ('care', 'Minum air', DateTime(2026, 12, 1, 9)),
          ('win', 'Minggu lalu', DateTime(2026, 11, 27, 9)),
        ]),
        [
          Entry(id: 'a', kind: 'Agenda', title: 'Rapat', time: DateTime(2026, 12, 1, 9), done: true),
          Entry(id: 'b', kind: 'Agenda', title: 'Kondangan', time: DateTime(2026, 12, 5, 11)),
        ],
        now,
      );
      expect([r.done, r.small, r.care, r.agenda, r.agendaDone], [2, 1, 1, 2, 1]);
      expect(r.busiest, 'Rabu');
      expect(r.highlights, ['Presentasi lancar']);
      expect(r.range, '30 Nov – 6 Des 2026');
    });

    testWidgets('kartu rapor tampil, pita hilang setelah rapor minggu itu ditutup', (tester) async {
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      final sunday = DateTime(2026, 12, 6, 18);
      final report = weekReport(const [], const [], sunday);
      await tester.pumpWidget(MaterialApp(home: Scaffold(body: ListView(children: [
        RaporBanner(prefs: prefs, now: sunday, onOpen: () {}),
        RaporCard(report: report),
      ]))));
      expect(find.text('Rapor minggu ini sudah siap ♡'), findsOneWidget);
      expect(find.text('Rapor Mimi'), findsOneWidget);
      expect(find.text('hal beres'), findsOneWidget);
      await prefs.setString(raporClosedKey, reportRange(sunday).$1.toIso8601String());
      await tester.pumpWidget(MaterialApp(home: Scaffold(body: RaporBanner(prefs: prefs, now: sunday, onOpen: () {}))));
      expect(find.text('Rapor minggu ini sudah siap ♡'), findsNothing);
      expect(winsKey, isNotEmpty);
    });
  });

  group('cari tulisan di foto lampiran', () {
    test('foto dibaca sekali, teks disimpan di lampiran, gagal unduh dicoba lagi', () async {
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      var mediaUp = false;
      final client = MockClient((req) async {
        final body = req.body.isEmpty ? <String, dynamic>{} : jsonDecode(req.body) as Map<String, dynamic>;
        if (req.url.path == '/v1/auth/app-login') {
          return http.Response(jsonEncode({'id': 'a' * 24, 'secret': 's', 'pin': '1111', 'url': '/masuk-hp/#x', 'expiresAt': DateTime.now().add(const Duration(minutes: 9)).millisecondsSinceEpoch}), 200);
        }
        if (req.url.path == '/v1/auth/app-login/poll') {
          return http.Response(jsonEncode({'status': 'ok', 'token': 'tok', 'user': {'id': 'u', 'name': 'Uji', 'email': 'iqlima.uji@contoh.id'}}), 200);
        }
        if (req.url.path.startsWith('/v1/media/')) {
          if (req.headers['Authorization'] != 'Bearer tok') return http.Response('', 401);
          if (req.url.path.endsWith('/foto-2') && !mediaUp) return http.Response('', 503);
          return http.Response(req.url.path.endsWith('/foto-1') ? 'NOTA' : 'KOSONG', 200);
        }
        return http.Response(jsonEncode({'code': 'x', 'message': body.toString()}), 404);
      });
      var stored = [
        Entry(id: 'n', kind: 'Catatan', title: 'Nota', attachments: [
          {'kind': 'photo', 'id': 'foto-1'},
          {'kind': 'photo', 'id': 'foto-2'},
          {'kind': 'document', 'id': 'dok-1'},
        ]),
      ];
      final sync = MimiSync(prefs, client: client)..attach(read: () => stored, writeQuiet: (_) async {});
      await sync.pollLogin(await sync.startLogin('google', rawServer: 'https://mimi.contoh.id'));
      final reader = FakeReader();
      PhotoReader.instance = reader;
      Future<int> run() => readAttachmentPhotos(
            entries: stored,
            sync: sync,
            prefs: prefs,
            put: (e) async => stored = [e],
            fresh: (id) => stored.firstWhere((x) => x.id == id),
          );
      expect(await run(), 1);
      expect(stored.single.attachments[0]['text'], 'INDOMARET Susu UHT 2x');
      expect(stored.single.attachments[1]['text'], isNull);
      expect(reader.read0.length, 1, reason: 'foto-2 gagal diunduh, dokumen tidak dibaca');
      mediaUp = true;
      expect(await run(), 0, reason: 'foto-2 terbaca tapi tidak ada tulisan');
      expect(reader.read0.length, 2);
      expect(await run(), 0);
      expect(reader.read0.length, 2, reason: 'yang sudah dibaca tidak dibaca ulang');
    });
  });
}
