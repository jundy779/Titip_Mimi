// Dipanggil oleh tests/browser/paired.mjs --flutter dengan server uji sementara.
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:titip_mimi/device_reminders.dart';
import 'package:http/io_client.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:titip_mimi/entry.dart';
import 'package:titip_mimi/jurnal.dart' show profileField, focusKey, placesKey, calendarKey;
import 'package:titip_mimi/fokus.dart';
import 'package:titip_mimi/server.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  HttpOverrides.global = null; // Local e2e uses the real loopback server, not the widget test HTTP mock.
  test('Tukar kode web, baca agenda, lalu kirim edit dari Flutter', () async {
    final port = int.parse(Platform.environment['MIMI_QA_PORT']!);
    final code = Platform.environment['MIMI_QA_PAIR']!;
    final messenger = TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
    final alarms = <Map>[];
    messenger.setMockMethodCallHandler(reminderChannel, (call) async {
      if (call.method == 'focus') alarms.add(call.arguments as Map);
      return null;
    });
    addTearDown(() => messenger.setMockMethodCallHandler(reminderChannel, null));
    SharedPreferences.setMockInitialValues({reminderPreference:true});
    final prefs = await SharedPreferences.getInstance();
    final client = IOClient();
    addTearDown(client.close);
    final sync = MimiSync(prefs, client: client);
    addTearDown(sync.dispose);
    var entries = <Entry>[];
    sync.attach(read: () => entries, writeQuiet: (next) async { entries = next; });
    await sync.connect('http://127.0.0.1:$port', code);
    expect(sync.ready, isTrue);
    expect(sync.status, isEmpty);
    final bridge = Uri.parse(Platform.environment['MIMI_QA_VAULT']!);
    if (bridge.scheme != 'http' || bridge.host != '127.0.0.1' || bridge.userInfo.isNotEmpty) {
      throw StateError('Jembatan uji harus lokal');
    }
    final result = await sync.call('/v1/vault/ticket', {});
    final ticket = result['key'] as String;
    expect(RegExp(r'^[0-9a-f]{64}$').hasMatch(ticket), isTrue);
    final response = await client.post(bridge, body: ticket).timeout(const Duration(seconds: 45));
    expect(response.statusCode, 204);
    final focus = profileField(prefs, focusKey);
    final session = MimiTimer.read(prefs.getString(focus));
    expect(session.mode, 'focus');
    expect(session.minutes, 25);
    expect(session.paused, isFalse);
    expect(alarms.last, {'at': session.at + session.left, 'rest':false});
    final paused = session.act('toggle', 25, DateTime.now().millisecondsSinceEpoch);
    expect(paused.paused, isTrue);
    await prefs.setString(focus, paused.encode());
    await syncFocusReminder(prefs);
    expect(alarms.last, isEmpty);
    final calendar=profileField(prefs,calendarKey);
    final options=jsonDecode(prefs.getString(calendar)!) as Map;
    expect(options['alerts'],true);
    expect(options['fasting'],false);
    await prefs.setString(calendar,jsonEncode({...options,'at':DateTime.now().millisecondsSinceEpoch,'fasting':true}));
    final places = profileField(prefs, placesKey);
    final spots = jsonDecode(prefs.getString(places)!) as Map;
    expect(spots['pins'].single, {'name':'Rumah','lat':1,'lng':2});
    expect(prefs.containsKey(profileField(prefs, 'mimi-nearby-local')),isFalse);
    await prefs.setString(places,jsonEncode({'at':DateTime.now().millisecondsSinceEpoch,'pins':[]}));
    final birthday = profileField(prefs, 'birthday');
    final care = profileField(prefs, 'care_settings');
    expect(prefs.getString(birthday), '02-29');
    final settings = jsonDecode(prefs.getString(care)!) as Map;
    expect(settings['water'], isFalse);
    await prefs.setString(birthday, '11-21');
    await prefs.setString(care, jsonEncode({...settings, 'water': true}));
    final original = entries.single;
    expect(original.kind, 'Agenda');
    expect(original.title, 'Ambil jahitan');
    expect(original.body, 'Bawa nota');
    expect(original.time, isNotNull);
    final updated = Entry.fromJson({...original.toJson(), 'title': 'Jahitan sudah diambil'});
    entries = sync.stamp(entries, [updated]);
    await sync.sync();
    expect(sync.status, isEmpty);
    expect(sync.dirty, isEmpty);
    expect(sync.syncChecked, isTrue);
    expect(sync.pendingItems, 0);
    expect(sync.lastSync, greaterThan(0));
    final summary = await sync.call('/v1/recovery');
    expect(summary['id'], isNull);
    final snapshot = await sync.call('/v1/recovery', {
      'action': 'save', 'id': null, 'rev': summary['rev'],
    });
    expect(snapshot['count'], 1);
    expect(snapshot['missing'], 0);
    // Hapus dari Flutter, pulihkan lalu pastikan web membaca agenda yang sama.
    entries = sync.stamp(entries, <Entry>[]);
    await sync.sync();
    expect(entries, isEmpty);
    final preview = await sync.call('/v1/recovery');
    expect(preview['missing'], 1);
    final restored = await sync.call('/v1/recovery', {
      'action': 'restore', 'id': preview['id'], 'rev': preview['rev'],
    });
    expect(restored['restored'], 1);
    await sync.sync();
    expect(entries.single.id, original.id);
    expect(entries.single.title, 'Jahitan sudah diambil');
    expect(sync.pendingItems, 0);
    await sync.call('/v1/recovery', {
      'action': 'remove', 'id': snapshot['id'], 'rev': restored['rev'],
    });
    await sync.call('/v1/auth/logout', {});
    await sync.sync();
    expect(sync.signedIn, isFalse);
  });
}
