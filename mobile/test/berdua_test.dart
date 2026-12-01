import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:titip_mimi/main.dart';
import 'package:titip_mimi/server.dart';

// Surat dan rencana berdua di HP, dengan server palsu yang memakai bentuk API server Mimi.
// Akun fiktif: iqlima.uji@contoh.id tersambung dengan Jundy Uji.
void main() {
  testWidgets('surat dari Jundy, kirim balasan, rencana berdua ke agenda, dan status pasangan', (tester) async {
    final calls = <String, List<Map<String, dynamic>>>{};
    var read = false;
    final client = MockClient((req) async {
      final body = req.body.isEmpty ? <String, dynamic>{} : jsonDecode(req.body) as Map<String, dynamic>;
      (calls[req.url.path] ??= []).add(body);
      expect(req.headers['Authorization'], 'Bearer tok-iqlima');
      final res = switch (req.url.path) {
        '/v1/sync' => {'results': [], 'items': [], 'cursor': 0, 'more': false},
        '/v1/partner' => {'paired': true, 'partner': {'name': 'Jundy Uji'}, 'since': 1, 'unread': read ? 0 : 1, 'me': {'name': 'Iqlima Uji'}},
        '/v1/partner/letters' when req.method == 'GET' => {
          'received': [{'id': 'surat-1', 'body': 'Semangat ujiannya ♡', 'sticker': '🌸', 'at': '2026-11-28T03:00:00.000Z', 'read': read}],
          'sent': [], 'unread': read ? 0 : 1, 'from': 'Jundy Uji',
        },
        '/v1/partner/letters' => {'id': 'surat-2', 'body': body['body'], 'sticker': body['sticker'], 'at': '2026-11-28T04:00:00.000Z', 'read': false},
        '/v1/partner/plans' when req.method == 'GET' => {
          'plans': [{'id': 'rencana-1', 'title': 'Nonton film bareng', 'note': '', 'place': 'Bioskop Mall Kota', 'time': '2027-01-09T19:00', 'done': false, 'updatedAt': 5, 'byMe': false, 'by': 'Jundy Uji'}],
        },
        _ => <String, dynamic>{},
      };
      if (req.url.path == '/v1/partner/letters/surat-1/read') { read = true; return http.Response('', 204); }
      // Isi berisi emoji: kirim sebagai UTF-8, sama seperti server Mimi.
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

    // Hari Ini: ubin Surat membuka kartu surat dengan surat baru.
    expect(find.text('Surat untukmu'), findsNothing);
    await tester.tap(find.text('Surat'));
    await tester.pumpAndSettle();
    expect(find.text('Surat untukmu'), findsOneWidget);
    expect(find.text('Ada 1 surat baru untukmu ♡'), findsOneWidget);
    await tester.tap(find.text('Baca semua'));
    await tester.pumpAndSettle();
    // Di daftar surat, stiker tampil sebagai gambar Mimi, bukan emoji.
    expect(find.descendant(of: find.byType(ListTile), matching: find.text('Semangat ujiannya ♡')), findsOneWidget);
    expect(find.byWidgetPredicate((w) => w is Image && w.image is ResizeImage && '${(w.image as ResizeImage).imageProvider}'.contains('celebrate.webp')), findsWidgets);
    expect(find.textContaining('🌸'), findsNothing);
    await tester.tapAt(const Offset(10, 10));
    await tester.pumpAndSettle();
    expect(calls['/v1/partner/letters/surat-1/read'], isNotNull, reason: 'dibuka berarti dibaca');
    expect(find.text('Ada 1 surat baru untukmu ♡'), findsNothing);

    // Balas surat dengan stiker.
    await tester.tap(find.text('Tulis surat'));
    await tester.pumpAndSettle();
    await tester.enterText(find.widgetWithText(TextField, 'Isi surat'), 'Makasih sayang ♡');
    await tester.tap(find.text('Ngopi'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Kirim surat'));
    await tester.pumpAndSettle();
    expect(calls['/v1/partner/letters']!.last, {'body': 'Makasih sayang ♡', 'sticker': '☕'});
    await tester.tapAt(const Offset(10, 10));
    await tester.pumpAndSettle();

    // Agenda: rencana berdua ke agenda pribadi lengkap dengan tempat.
    await tester.tap(find.byIcon(Icons.calendar_month_outlined).first);
    await tester.pumpAndSettle();
    expect(find.text('Rencana berdua ♡'), findsOneWidget);
    expect(find.text('Nonton film bareng'), findsOneWidget);
    await tester.tap(find.text('Ke agendaku'));
    await tester.pumpAndSettle();
    final mine = Entries(prefs).current.single;
    expect(mine.kind, 'Agenda');
    expect(mine.time, DateTime(2027, 1, 9, 19));
    expect(mine.place, 'Bioskop Mall Kota');
    expect(mine.body, contains('Rencana berdua dengan Jundy'));

    // Profil: status pasangan.
    await tester.tap(find.byIcon(Icons.person_outline).first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Pasangan'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Tersambung dengan Jundy Uji'), findsOneWidget);
    expect(find.text('Putuskan pasangan'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });
}
