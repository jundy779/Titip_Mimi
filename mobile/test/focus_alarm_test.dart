import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:titip_mimi/device_reminders.dart';
import 'package:titip_mimi/fokus.dart';
import 'package:titip_mimi/jurnal.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  final messenger = TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
  final calls = <MethodCall>[];
  late SharedPreferences prefs;

  setUp(() async {
    SharedPreferences.setMockInitialValues({reminderPreference: true});
    prefs = await SharedPreferences.getInstance();
    calls.clear();
    focusProblem.value = null;
    messenger.setMockMethodCallHandler(reminderChannel, (call) async {
      calls.add(call);
      return null;
    });
  });
  tearDown(() => messenger.setMockMethodCallHandler(reminderChannel, null));

  test('Deadline stays absolute, respects midnight quiet hours and never revives an expired timer', () async {
    final now = DateTime(2027, 1, 1, 23, 50);
    final ms = now.millisecondsSinceEpoch;
    final session = const MimiTimer().act('start', 25, ms);
    expect(focusAlarm(prefs, session, now.add(const Duration(minutes: 9))),
        {'at': ms + 25*60000, 'rest': false});
    expect(focusAlarm(prefs, session, now.add(const Duration(minutes: 25))), isEmpty);
    expect(focusAlarm(prefs, session.act('toggle', 25, ms+1), now), isEmpty);
    await prefs.setString(quietKey, '{"start":1320,"end":360}');
    expect(focusAlarm(prefs, session, now), isEmpty);
    await prefs.remove(quietKey);
    await prefs.setBool(reminderPreference, false);
    expect(focusAlarm(prefs, session, now), isEmpty);
  });

  test('Rest uses one native slot, switching users or signing out clears it', () async {
    final at = DateTime.now().millisecondsSinceEpoch;
    final rest = const MimiTimer().act('start', 15, at-900000).act('rest', 15, at);
    await prefs.setString('mimi_user', '{"id":"A"}');
    await prefs.setString(profileField(prefs, focusKey), rest.encode());
    await syncFocusReminder(prefs);
    expect(calls.single.method, 'focus');
    expect(calls.single.arguments, {'at': at + 300000, 'rest': true});
    await prefs.setString('mimi_user', '{"id":"B"}');
    await syncFocusReminder(prefs);
    expect(calls.last.arguments, isEmpty);
    await syncFocusReminder(prefs, cancel: true);
    expect(calls.last.arguments, isEmpty);
  });

  test('Web pause cancels the local alarm even if the next batch fails', () async {
    await prefs.setString('mimi_user', '{"id":"A"}');
    final now = DateTime.now().millisecondsSinceEpoch;
    final s = const MimiTimer().act('start', 45, now-10000);
    await prefs.setString(profileField(prefs,focusKey), s.encode());
    await syncFocusReminder(prefs);
    expect(calls.single.arguments['at'], s.at+s.left);
    var first = true;
    Future<Map<String,dynamic>> call(String path, [Map<String,dynamic>? body]) async {
      if (!first) throw StateError('offline');
      first = false;
      return {'profileV1':true,'focusV1':true,'more':true,'cursor':1,'docs':[
        {'key':focusKey,'data':{'mode':'focus','minutes':45,'at':now,'paused':true,'left':2690000}}
      ]};
    }
    await expectLater(syncJournal(call, prefs, 'A', onFocusChanged: () => syncFocusReminder(prefs)), throwsStateError);
    expect(calls.last.method, 'focus');
    expect(calls.last.arguments, isEmpty);
  });

  testWidgets('Starting, pausing, resuming and ending do not alter the agenda', (tester) async {
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: SingleChildScrollView(
      child: FocusCard(prefs: prefs, sync: () {}, entries: const [])))));
    for (final text in ['Mulai fokus', 'Jeda', 'Lanjutkan', 'Akhiri']) {
      expect(find.text(text), findsOneWidget, reason: 'Tombol $text harus tersedia');
      await tester.ensureVisible(find.text(text));
      await tester.tap(find.text(text));
      await tester.pumpAndSettle();
    }
    expect(calls.map((c) => c.method), ['focus','focus','focus','focus']);
    expect(calls.map((c) => (c.arguments as Map).isEmpty), [false,true,false,true]);
    expect(focusProblem.value, isNull);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('The timer can pause while the operating system is still scheduling', (tester) async {
    final waiting = Completer<void>();
    messenger.setMockMethodCallHandler(reminderChannel, (call) async {
      calls.add(call);
      await waiting.future;
      return null;
    });
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: SingleChildScrollView(
      child: FocusCard(prefs: prefs, sync: () {}, entries: const [])))));
    for (final label in ['Mulai fokus','Jeda']) {
      await tester.ensureVisible(find.text(label));
      await tester.tap(find.text(label));
      await tester.pumpAndSettle();
    }
    expect(find.text('Lanjutkan'), findsOneWidget);
    waiting.complete();
    await tester.pumpAndSettle();
    expect(calls.last.arguments, isEmpty);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('A failed cancellation remains visible while paused and can be retried', (tester) async {
    final now = DateTime.now().millisecondsSinceEpoch;
    await prefs.setString(focusKey, const MimiTimer().act('start', 15, now).encode());
    messenger.setMockMethodCallHandler(reminderChannel, (call) async => throw PlatformException(code:'cancel'));
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: SingleChildScrollView(
      child: FocusCard(prefs: prefs, sync: () {}, entries: const [])))));
    await tester.ensureVisible(find.text('Jeda'));
    await tester.tap(find.text('Jeda'));
    await tester.pumpAndSettle();
    expect(find.text('Lanjutkan'),findsOneWidget);
    expect(find.textContaining('Pengingat lama'),findsOneWidget);
    messenger.setMockMethodCallHandler(reminderChannel, (call) async {
      calls.add(call);
      return null;
    });
    await tester.ensureVisible(find.text('Coba lagi'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Coba lagi'));
    await tester.pumpAndSettle();
    expect(calls.single.arguments,isEmpty);
    expect(find.textContaining('Pengingat lama'),findsNothing);
    expect(find.text('Lanjutkan'),findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });
  test('Platform errors are visible and a retry clears them', () async {
    messenger.setMockMethodCallHandler(reminderChannel, (call) async => throw PlatformException(code:'permission'));
    await syncFocusReminder(prefs);
    expect(focusProblem.value, isNotNull);
    messenger.setMockMethodCallHandler(reminderChannel, (call) async => null);
    await syncFocusReminder(prefs);
    expect(focusProblem.value, isNull);
  });
}
