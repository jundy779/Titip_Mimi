import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:titip_mimi/entry.dart';
import 'package:titip_mimi/fokus.dart';
import 'package:titip_mimi/jurnal.dart';

void main() {
  test('Pause and resume survive serialization and a long sleep', () {
    final start = const MimiTimer().act('start', 45, 1000);
    final paused = start.act('toggle', 45, 31000);
    expect(MimiTimer.read(paused.encode()).remaining(500000), 2670000);
    final resumed = paused.act('toggle', 45, 500000);
    expect(resumed.remaining(3170000), 0);
    expect(resumed.act('rest', 45, 3170000).minutes, 5);
    expect(MimiTimer.read('{').mode, 'idle');
  });
  test('Tomorrow and equal starts across New Year', () {
    final now = DateTime(2026, 12, 31, 22);
    final entries = [for (var i = 0; i < 3; i++) Entry(id: '$i', kind: 'Agenda', title: 'Uji',
      time: now.add(Duration(minutes: i < 2 ? 30 : 150)))];
    final day = DayPlan(entries, now, false);
    expect(day.suggestion, 25);
    expect(day.nextTime, '22.30');
    expect(day.counts['22.30'], 2);
    expect(DayPlan(entries, now, true).rows.length, 1);
  });
  test('Timer sync is owner-specific and older devices can wait for the API', () async {
    SharedPreferences.setMockInitialValues({'mimi_user': '{"id":"A"}'});
    final prefs = await SharedPreferences.getInstance();
    final session = const MimiTimer().act('start', 25, 1000);
    await prefs.setString(profileField(prefs, focusKey), session.encode());
    var supported = false;
    final sent = <Map>[];
    Future<Map<String,dynamic>> call(String path, [Map<String,dynamic>? body]) async {
      if (body != null) sent.addAll((body['changes'] as List).cast<Map>());
      return {'focusV1':supported, 'profileV1':true, 'docs':body?['changes'] ?? []};
    }
    await syncJournal(call, prefs, 'A');
    expect(sent, isEmpty);
    supported = true;
    await syncJournal(call, prefs, 'A');
    expect(sent.single['updatedAt'], 1000);
    await prefs.setString('mimi_user', '{"id":"B"}');
    expect(prefs.getString(profileField(prefs, focusKey)), isNull);
    await syncJournal(call, prefs, 'B');
    expect(sent.length, 1);
  });
  testWidgets('An action on stale controls refreshes the view without overwriting a remote reset', (tester) async {
    final paused = const MimiTimer().act('start', 25, 1000).act('toggle', 25, 2000);
    SharedPreferences.setMockInitialValues({focusKey: paused.encode()});
    final prefs = await SharedPreferences.getInstance();
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: SingleChildScrollView(
      child: FocusCard(prefs: prefs, sync: () {}, entries: const [])))));
    final reset = paused.act('reset', 25, 3000);
    await prefs.setString(focusKey, reset.encode());
    await tester.tap(find.text('Lanjutkan'));
    await tester.pumpAndSettle();
    expect(find.text('Mulai fokus'), findsOneWidget);
    expect(prefs.getString(focusKey), reset.encode());
    await tester.pumpWidget(const SizedBox());
  });
  testWidgets('Start, pause and reset from the sheet', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: SingleChildScrollView(
      child: FocusCard(prefs: prefs, sync: () {}, entries: const [])))));
    for (final text in ['15 menit','Mulai fokus','Jeda','Lanjutkan','Akhiri']) {
      await tester.ensureVisible(find.text(text));
      await tester.tap(find.text(text));
      await tester.pumpAndSettle();
    }
    expect(find.text('Mulai fokus'),findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });
}
