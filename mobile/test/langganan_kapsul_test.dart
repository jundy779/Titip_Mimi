import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:titip_mimi/berdua.dart';
import 'package:titip_mimi/entry.dart';
import 'package:titip_mimi/langganan.dart';
import 'package:titip_mimi/main.dart';
import 'package:titip_mimi/server.dart';

// Pengingat langganan di kartu akun dan kapsul waktu di surat pasangan. Akun fiktif.
void main() {
  // Kamis, 3 Desember 2026 pukul 10.00.
  final now = DateTime(2026, 12, 3, 10);
  Entry akun(String id, String title, Map<String, dynamic> bill) => Entry(id: id, kind: 'Akun', title: title, extra: bill);

  group('langganan', () {
    test('tanggal tagih bulanan dan tahunan, termasuk tanggal 31 di bulan pendek', () {
      expect(nextBill(const Bill(every: 'monthly', day: 15), now), DateTime(2026, 12, 15));
      expect(nextBill(const Bill(every: 'monthly', day: 3), now), DateTime(2026, 12, 3), reason: 'hari ini masih terhitung');
      expect(nextBill(const Bill(every: 'monthly', day: 2), now), DateTime(2027, 1, 2));
      expect(nextBill(const Bill(every: 'monthly', day: 31), DateTime(2027, 2, 5)), DateTime(2027, 2, 28));
      expect(nextBill(const Bill(every: 'yearly', day: 10, month: 3), now), DateTime(2027, 3, 10));
      expect(nextBill(const Bill(every: 'yearly', day: 29, month: 2), DateTime(2027, 1, 1)), DateTime(2027, 2, 28));
    });

    test('data langganan dibaca hanya dari akun yang lengkap', () {
      expect(billOf(akun('1', 'Netflix', {'billEvery': 'monthly', 'billDay': 15, 'billPrice': 54990}))?.price, 54990);
      expect(billOf(akun('2', 'iCloud', {'billEvery': 'yearly', 'billDay': 15})), isNull, reason: 'tahunan wajib ada bulan');
      expect(billOf(akun('3', 'Aneh', {'billEvery': 'weekly', 'billDay': 2})), isNull);
      expect(billOf(Entry(id: '4', kind: 'Catatan', title: 'Bukan akun', extra: {'billEvery': 'monthly', 'billDay': 2})), isNull);
    });

    test('rupiah dan kalimat detail', () {
      expect(rupiah(0), 'Rp 0');
      expect(rupiah(54990), 'Rp 54.990');
      expect(rupiah(1250000), 'Rp 1.250.000');
      expect(billLine(const Bill(every: 'monthly', day: 15, price: 54990), now), 'Ditagih tiap bulan tanggal 15 · berikutnya 15 Des · Rp 54.990');
      expect(billLine(const Bill(every: 'yearly', day: 10, month: 3), now), 'Ditagih tiap tahun 10 Mar · berikutnya 10 Mar');
    });

    test('pengingat 09.00 tiga hari sebelum dan pada harinya, yang sudah lewat dilewati', () {
      final entries = [
        akun('nf', 'Netflix', {'billEvery': 'monthly', 'billDay': 15, 'billPrice': 54990}),
        akun('sp', 'Spotify', {'billEvery': 'monthly', 'billDay': 5}),
        akun('ic', 'iCloud', {'billEvery': 'monthly', 'billDay': 3}),
      ];
      final r = billReminders(entries, now);
      expect(r['bill:nf:3'], DateTime(2026, 12, 12, 9));
      expect(r['bill:nf:0'], DateTime(2026, 12, 15, 9));
      expect(r.containsKey('bill:sp:3'), isFalse, reason: '2 Desember sudah lewat');
      expect(r['bill:sp:0'], DateTime(2026, 12, 5, 9));
      expect(r.containsKey('bill:ic:0'), isFalse, reason: 'hari ini pukul 09.00 sudah lewat');
      final labels = billLabels(entries, now);
      expect(labels['bill:nf:3'], startsWith('Netflix ditagih 3 hari lagi (Rp 54.990).'));
      expect(labels['bill:sp:0'], startsWith('Spotify ditagih hari ini.'));
    });

    testWidgets('ringkasan Koleksi: jumlah, per bulan, dan yang terdekat', (tester) async {
      Entry? opened;
      await tester.pumpWidget(MaterialApp(
        home: Scaffold(
          body: BillSummary(
            now: now,
            onOpen: (e) => opened = e,
            entries: [
              akun('nf', 'Netflix', {'billEvery': 'monthly', 'billDay': 15, 'billPrice': 54990}),
              akun('ic', 'iCloud', {'billEvery': 'yearly', 'billDay': 4, 'billMonth': 12, 'billPrice': 120000}),
              Entry(id: 'c', kind: 'Catatan', title: 'Belanja'),
            ],
          ),
        ),
      ));
      expect(find.text('2 langganan · sekitar Rp 64.990 per bulan'), findsOneWidget);
      expect(find.text('Berikutnya iCloud, besok'), findsOneWidget);
      await tester.tap(find.byType(BillSummary));
      expect(opened?.title, 'iCloud');
    });

    testWidgets('tanpa langganan, ringkasan tidak tampil', (tester) async {
      await tester.pumpWidget(MaterialApp(home: Scaffold(body: BillSummary(now: now, onOpen: (_) {}, entries: [akun('a', 'Gmail', {})]))));
      expect(find.byType(Card), findsNothing);
    });
  });

  group('kapsul waktu', () {
    test('sisa hari dan jam buka', () {
      expect(capsuleLeft(DateTime(2026, 12, 3, 23), now), 'hari ini');
      expect(capsuleLeft(DateTime(2026, 12, 4, 7), now), 'besok');
      expect(capsuleLeft(DateTime(2027, 2, 14, 7), now), '73 hari lagi');
      expect(capsuleOpenAt(DateTime(2027, 2, 14)), DateTime(2027, 2, 14, 7));
      expect(capsuleDate(DateTime(2027, 2, 14)), '14 Februari 2027');
    });

    test('surat biasa bukan kapsul', () {
      final l = Letter.fromJson({'id': 's', 'body': 'Hai', 'sticker': '♡', 'at': '2026-12-01T00:00:00.000Z', 'read': true});
      expect(l.capsule, isFalse);
      expect(l.locked, isFalse);
      final k = Letter.fromJson({'id': 'k', 'body': '', 'sticker': '♡', 'at': '2026-12-01T00:00:00.000Z', 'read': false, 'openAt': '2027-02-14T05:00:00.000Z', 'locked': true});
      expect(k.capsule, isTrue);
      expect(k.locked, isTrue);
    });

    testWidgets('kapsul terkunci tidak terbaca, tidak dihitung surat baru, dan bisa dikirim', (tester) async {
      final calls = <String, List<Map<String, dynamic>>>{};
      final client = MockClient((req) async {
        final body = req.body.isEmpty ? <String, dynamic>{} : jsonDecode(req.body) as Map<String, dynamic>;
        (calls[req.url.path] ??= []).add(body);
        final res = switch (req.url.path) {
          '/v1/sync' => {'results': [], 'items': [], 'cursor': 0, 'more': false},
          '/v1/partner' => {'paired': true, 'partner': {'name': 'Jundy Uji'}, 'since': 1, 'unread': 1, 'me': {'name': 'Iqlima Uji'}},
          '/v1/partner/letters' when req.method == 'GET' => {
            'received': [
              {'id': 'kapsul-1', 'body': '', 'sticker': '♡', 'at': '2026-11-30T03:00:00.000Z', 'read': false, 'openAt': '2027-02-14T05:00:00.000Z', 'locked': true},
              {'id': 'surat-1', 'body': 'Semangat ujiannya', 'sticker': '♡', 'at': '2026-11-28T03:00:00.000Z', 'read': false},
            ],
            'sent': [], 'unread': 1, 'from': 'Jundy Uji',
          },
          '/v1/partner/letters' => {'id': 'kapsul-2', 'body': body['body'], 'sticker': body['sticker'], 'at': '2026-12-03T04:00:00.000Z', 'read': false, 'openAt': body['openAt'], 'locked': true},
          '/v1/partner/plans' when req.method == 'GET' => {'plans': []},
          _ => <String, dynamic>{},
        };
        if (req.url.path.endsWith('/read')) return http.Response('', 204);
        return http.Response.bytes(
          utf8.encode(jsonEncode(res)),
          req.url.path == '/v1/partner/letters' && req.method == 'POST' ? 201 : 200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });
      SharedPreferences.setMockInitialValues({
        'entries': '[]',
        'mimi_server': 'https://mimi.contoh.id',
        'mimi_token': 'tok-iqlima',
        'mimi_user': jsonEncode({'id': 'iqlima', 'name': 'Iqlima Uji', 'email': 'iqlima.uji@contoh.id'}),
        'mimi_migrated': true,
      });
      final prefs = await SharedPreferences.getInstance();
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(900, 3200);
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

      await tester.tap(find.text('Surat'));
      await tester.pumpAndSettle();
      expect(find.text('Ada 1 surat baru untukmu ♡'), findsOneWidget, reason: 'kapsul terkunci tidak dihitung');
      expect(find.textContaining('Ada kapsul waktu, boleh dibuka'), findsOneWidget);
      expect(find.text('Semangat ujiannya'), findsOneWidget, reason: 'pratinjau memakai surat yang bisa dibaca');

      await tester.tap(find.text('Baca semua'));
      await tester.pumpAndSettle();
      expect(find.text('Kapsul waktu dari Jundy'), findsOneWidget);
      expect(find.textContaining('Terkunci sampai 14 Februari 2027'), findsOneWidget);
      await tester.tapAt(const Offset(10, 10));
      await tester.pumpAndSettle();
      expect(calls['/v1/partner/letters/surat-1/read'], isNotNull);
      expect(calls['/v1/partner/letters/kapsul-1/read'], isNull, reason: 'kapsul terkunci tidak ditandai dibaca');

      await tester.tap(find.text('Tulis surat'));
      await tester.pumpAndSettle();
      await tester.enterText(find.widgetWithText(TextField, 'Isi surat'), 'Buka pas ulang tahun ya');
      await tester.tap(find.text('Jadikan kapsul waktu'));
      await tester.pumpAndSettle();
      expect(find.byType(DatePickerDialog), findsOneWidget);
      await tester.tap(find.descendant(of: find.byType(DatePickerDialog), matching: find.byType(TextButton)).last);
      await tester.pumpAndSettle();
      final day = DateUtils.dateOnly(DateTime.now()).add(const Duration(days: 30));
      expect(find.text('Baru bisa dibaca ${capsuleDate(day)} pukul 07.00'), findsOneWidget);
      await tester.tap(find.text('Kunci dan kirim'));
      await tester.pumpAndSettle();
      final sent = calls['/v1/partner/letters']!.last;
      expect(sent['body'], 'Buka pas ulang tahun ya');
      expect(DateTime.parse(sent['openAt'] as String).toLocal(), capsuleOpenAt(day));
      expect(find.text('Kapsul terkunci sampai ${capsuleDate(day)} ♡'), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
    });
  });
}
