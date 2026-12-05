import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:titip_mimi/device_reminders.dart';
import 'package:titip_mimi/entry.dart';
import 'package:titip_mimi/iqlima.dart';

void main() {
  final now = DateTime(2026, 12, 1, 8);
  final entries = [
    Entry(id: 'kelas', kind: 'Agenda', title: 'Kelas pagi', time: DateTime(2026, 12, 1, 10)),
    Entry(id: 'nf', kind: 'Akun', title: 'Netflix', extra: {'billEvery': 'monthly', 'billDay': 4}),
  ];
  const noQuiet = (start: null, end: null);

  test('Telegram saja: agenda dan tagihan tidak dititipkan ke HP, jaga diri tetap', () {
    final all = reminderTimes(entries, defaultCare, noQuiet, now);
    expect(all.keys, containsAll(['kelas', 'bill:nf:3']));
    final tg = reminderTimes(entries, defaultCare, noQuiet, now, telegramOnly: true);
    expect(tg.containsKey('kelas'), isFalse);
    expect(tg.keys.where((k) => k.startsWith('bill:')), isEmpty);
    expect(tg.keys, contains('care:water-09:00:2026-12-01'));
  });

  test('pilihan dari server: nilai asing jadi "semua", Telegram terputus berarti HP mengingatkan lagi', () async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    expect(readReminderVia(prefs), 'semua');
    expect(await storeReminderVia(prefs, {'via': 'telegram', 'telegram': true}), isTrue);
    expect(telegramOnly(prefs), isTrue);
    expect(await storeReminderVia(prefs, {'via': 'telegram', 'telegram': true}), isFalse, reason: 'tidak berubah');
    await storeReminderVia(prefs, {'via': 'telegram', 'telegram': false});
    expect(telegramOnly(prefs), isFalse);
    await storeReminderVia(prefs, {'via': 'merpati', 'telegram': true});
    expect(readReminderVia(prefs), 'semua');
    // Server lama hanya mengirim telegramFirst.
    await storeReminderVia(prefs, {'telegramFirst': true, 'telegram': true});
    expect(readReminderVia(prefs), 'telegram');
  });

  testWidgets('pilih saluran di HP: dikirim ke server, alarm HP ikut diperbarui', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    final calls = <(String, Map<String, dynamic>?)>[];
    var server = {'via': 'semua', 'telegram': true};
    var changed = 0;
    Future<Map<String, dynamic>> call(String path, [Map<String, dynamic>? body]) async {
      calls.add((path, body));
      if (body != null) server = {'via': body['via'] as String, 'telegram': true};
      return {...server};
    }

    await tester.pumpWidget(MaterialApp(home: Scaffold(body: ReminderViaSettings(
      prefs: prefs, call: call, signedIn: true, changed: () => changed++))));
    await tester.pumpAndSettle();
    expect(calls.single.$1, '/v1/push');
    expect(find.text('Telegram saja'), findsOneWidget);
    await tester.tap(find.text('Telegram saja'));
    await tester.pumpAndSettle();
    expect(calls.last.$1, '/v1/push/options');
    expect(calls.last.$2, {'via': 'telegram'});
    expect(readReminderVia(prefs), 'telegram');
    expect(changed, greaterThanOrEqualTo(1));
    expect(find.text('Oke, agenda dan tagihan cukup lewat Telegram ♡'), findsOneWidget);
  });

  testWidgets('Telegram belum tersambung: tidak ada pilihan, hanya penjelasan', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    Future<Map<String, dynamic>> call(String path, [Map<String, dynamic>? body]) async => {'via': 'telegram', 'telegram': false};
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: ReminderViaSettings(
      prefs: prefs, call: call, signedIn: true, changed: () {}))));
    await tester.pumpAndSettle();
    expect(find.text('Telegram saja'), findsNothing);
    expect(find.textContaining('Telegram belum tersambung'), findsOneWidget);
    expect(telegramOnly(prefs), isFalse);
  });
}
