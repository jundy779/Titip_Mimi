import 'dart:async';
import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:titip_mimi/server.dart' show MimiSync;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:titip_mimi/jurnal.dart';

// Catatan harian HP dan web lewat server tiruan dengan aturan gabung yang sama seperti server/src/journal.ts.
class FakeJournalServer {
  final docs = <String, Map<String, dynamic>>{};
  var seq = 0;
  String idOf(Map e) => '${e['at']}|${e['kind'] ?? ''}|${e['ref'] ?? ''}';

  Future<Map<String, dynamic>> call(String path, [Map<String, dynamic>? body]) async {
    if (body == null) {
      final since = int.parse(Uri.parse('http://x$path').queryParameters['since'] ?? '0');
      return {
        'docs': [for (final e in docs.entries) if ((e.value['seq'] as int) > since) {'key': e.key, 'data': e.value['data'], 'updatedAt': e.value['updatedAt']}],
        'profileV1': true,
        'cursor': seq,
        'more': false,
      };
    }
    final out = <Map<String, dynamic>>[];
    for (final c in (body['changes'] as List).cast<Map<String, dynamic>>()) {
      final key = c['key'] as String;
      final cur = docs[key];
      Object? data = c['data'];
      if (key == 'mimi-wins-v1') {
        final gone = {...?(cur?['removed'] as Set<String>?), ...((c['removed'] as List?) ?? const []).cast<String>()};
        final m = <String, Map>{};
        for (final e in [...((cur?['data'] as List?) ?? const []), ...(c['data'] as List)].cast<Map>()) {
          final id = idOf(e);
          if (!gone.contains(id)) m.putIfAbsent(id, () => e);
        }
        data = m.values.toList()..sort((a, b) => '${a['at']}'.compareTo('${b['at']}'));
        docs[key] = {'data': data, 'removed': gone, 'updatedAt': c['updatedAt'], 'seq': ++seq};
      } else if (cur == null || (cur['updatedAt'] as int) <= (c['updatedAt'] as int)) {
        docs[key] = {'data': data, 'updatedAt': c['updatedAt'], 'seq': ++seq};
      } else {
        data = cur['data'];
      }
      out.add({'key': key, 'data': data, 'updatedAt': docs[key]!['updatedAt']});
    }
    return {'docs': out};
  }
}

Map<String, dynamic> win(String at, String text) => {'kind': 'win', 'text': text, 'at': at};
List<String> wins(SharedPreferences p) => (jsonDecode(p.getString('mimi-wins-v1') ?? '[]') as List).map((w) => '${w['text']}').toList();

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  // SharedPreferences tiruan hanya punya satu tempat; HP dan web dipisah dengan menukar isinya.
  Future<SharedPreferences> device(Map<String, Object> values) async {
    SharedPreferences.setMockInitialValues(values);
    return SharedPreferences.getInstance();
  }

  Map<String, Object> dump(SharedPreferences p) => {for (final k in p.getKeys()) k: p.get(k)!};

  test('dinding bangga HP dan web saling melihat, hapus ikut tersebar', () async {
    final server = FakeJournalServer();
    var hp = await device({'mimi-wins-v1': jsonEncode([win('2026-12-01T01:00:00Z', 'Presentasi lancar')])});
    await syncJournal(server.call, hp, 'iqlima', now: 1000);
    final hpState = dump(hp);
    var web = await device({'mimi-wins-v1': jsonEncode([win('2026-12-02T01:00:00Z', 'Lari pagi')])});
    await syncJournal(server.call, web, 'iqlima', now: 2000);
    expect(wins(web), ['Presentasi lancar', 'Lari pagi']);
    final webState = dump(web);
    hp = await device(hpState);
    await syncJournal(server.call, hp, 'iqlima', now: 3000);
    expect(wins(hp), ['Presentasi lancar', 'Lari pagi']);
    // Hapus "Lari pagi" di HP, web ikut.
    await hp.setString('mimi-wins-v1', jsonEncode([win('2026-12-01T01:00:00Z', 'Presentasi lancar')]));
    await syncJournal(server.call, hp, 'iqlima', now: 4000);
    web = await device(webState);
    await syncJournal(server.call, web, 'iqlima', now: 5000);
    expect(wins(web), ['Presentasi lancar']);
  });

  test('To-Do harian: isi lokal pertama kali digabung, lalu yang terakhir diubah menang', () async {
    final server = FakeJournalServer();
    const key = 'mimi-daily-list:2026-12-05';
    var web = await device({key: jsonEncode({'Tugasku': [{'id': 'a', 'title': 'Beli kado', 'done': false}]})});
    await syncJournal(server.call, web, 'iqlima', now: 1000);
    final webState = dump(web);
    final hp = await device({key: jsonEncode({'Tugasku': [{'id': 'b', 'title': 'Telepon ibu', 'done': true}], 'Catatan': 'jangan lupa makan'})});
    final changed = await syncJournal(server.call, hp, 'iqlima', now: 2000);
    expect(changed, contains(key));
    final merged = jsonDecode(hp.getString(key)!) as Map;
    expect([for (final t in merged['Tugasku'] as List) t['title']], ['Beli kado', 'Telepon ibu']);
    expect(merged['Catatan'], 'jangan lupa makan');
    (merged['Tugasku'] as List).first['done'] = true;
    await hp.setString(key, jsonEncode(merged));
    await syncJournal(server.call, hp, 'iqlima', now: 3000);
    web = await device(webState);
    await syncJournal(server.call, web, 'iqlima', now: 4000);
    expect(((jsonDecode(web.getString(key)!) as Map)['Tugasku'] as List).first['done'], isTrue);
  });

  test('tanpa perubahan tidak mengirim; ringkasan sama dengan web', () async {
    final server = FakeJournalServer();
    var posts = 0;
    Future<Map<String, dynamic>> call(String p, [Map<String, dynamic>? b]) {
      if (b != null) posts++;
      return server.call(p, b);
    }
    final hp = await device({'mimi-out-v1': jsonEncode({'items': ['Kunci', 'Dompet'], 'day': '', 'checked': []})});
    await syncJournal(call, hp, 'iqlima', now: 1);
    await syncJournal(call, hp, 'iqlima', now: 2);
    expect(posts, 1);
    // Nilai dari src/scripts/mimi-journal.mjs digest('{"a":1}') supaya HP dan web sepakat kapan catatan berubah.
    expect(journalDigest('{"a":1}'), journalDigestWeb);
    expect(mergeJournalDoc({'a': ['x'], 'b': ''}, {'a': ['y'], 'b': 'isi'}), {'a': ['x', 'y'], 'b': 'isi'});
  });

  test('jawaban sinkron yang terlambat tidak menulis data setelah keluar', () async {
    final prefs = await device({
      'mimi_server': 'https://server.invalid',
      'mimi_user': jsonEncode({'id':'uji'}),
      'mimi_token':'akun-uji',
      'mimi_migrated':true,
    });
    final started = Completer<void>();
    final reply = Completer<http.Response>();
    final client = MockClient((request) async {
      if (request.url.path == '/v1/sync') {
        started.complete();
        return reply.future;
      }
      return http.Response('{}', 200);
    });
    final sync = MimiSync(prefs, client: client);
    addTearDown(sync.dispose);
    final pending = sync.sync();
    await started.future;
    await sync.logout();
    reply.complete(http.Response(jsonEncode({'cursor':77,'items':[], 'results':[]}), 200));
    await pending;
    expect(sync.signedIn, isFalse);
    expect(sync.cursor, 0);
    expect(sync.lastSync, 0);
    expect(sync.syncChecked, isFalse);
    expect(prefs.getInt('mimi_cursor'), 0);
    expect(sync.status, contains('Sudah keluar'));
  });

  test('respons HTML ketika koneksi bermasalah tidak menghapus antrean HP', () async {
    final prefs = await device({
      'mimi_server': 'https://server.invalid',
      'mimi_user': jsonEncode({'id': 'uji'}),
      'mimi_token': 'uji',
      'mimi_migrated': true,
      'mimi_dirty': <String>['belum-terkirim'],
      'mimi-profile:uji:birthday': '02-29',
    });
    final client = MockClient((request) async => http.Response('<html>Unavailable</html>', 403));
    final sync = MimiSync(prefs, client: client);
    addTearDown(sync.dispose);
    await sync.sync();
    expect(sync.status, contains('Belum bisa sinkron'));
    expect(sync.dirty, contains('belum-terkirim'));
    expect(sync.signedIn, isTrue);
    expect(prefs.getString('mimi-profile:uji:birthday'), '02-29');
  });

  test('APK baru tetap mengirim jurnal ke server lama dan menyusulkan profil sekali', () async {
    final server = FakeJournalServer();
    final prefs = await device({
      'mimi-profile:uji:birthday': '02-29',
      'mimi-profile:uji:care_settings': jsonEncode({'meal': false}),
      'mimi-wins-v1': jsonEncode([win('2026-12-28T08:00:00Z', 'Selesai')]),
    });
    var pending = false;
    Future<Map<String, dynamic>> old(String path, [Map<String, dynamic>? body]) async {
      if (body != null) {
        final changes = (body['changes'] as List).cast<Map>();
        expect(changes.map((c) => c['key']), ['mimi-wins-v1']);
      }
      final response = await server.call(path, body);
      response.remove('profileV1');
      return response;
    }
    await syncJournal(old, prefs, 'uji', now: 1, onProfilePending: () { pending = true; });
    expect(pending, isTrue);
    expect(server.docs.keys, ['mimi-wins-v1']);
    expect(prefs.getString('mimi-profile:uji:birthday'), '02-29');
    await syncJournal(server.call, prefs, 'uji', now: 2);
    await syncJournal(server.call, prefs, 'uji', now: 3);
    expect(server.docs['mimi-birthday-v1']!['data'], {'md': '02-29'});
    expect(server.docs['mimi-care-settings-v1']!['data'], {'meal': false});
    expect(server.seq, 3);
  });

  test('ulang tahun dan pilihan Jaga Diri dua arah tanpa kontak lokal', () async {
    final server = FakeJournalServer();
    final hp = await device({
      'mimi_user': jsonEncode({'id':'akun-a'}),
      'jundy_wa':'contoh',
      'mimi-profile:akun-a:birthday':'02-29',
      'mimi-profile:akun-a:care_settings':jsonEncode({'water':false}),
    });
    await syncJournal(server.call, hp, 'akun-a', now: 1);
    expect(server.docs.keys, unorderedEquals(['mimi-birthday-v1','mimi-care-settings-v1']));
    expect(server.docs['mimi-birthday-v1']!['data'], {'md':'02-29'});
    await server.call('/v1/journal', {'changes': [
      <String,dynamic>{'key':'mimi-birthday-v1','data':{'md':'11-21'},'updatedAt':2},
      <String,dynamic>{'key':'mimi-care-settings-v1','data':{'water':true},'updatedAt':2},
    ]});
    await syncJournal(server.call, hp, 'akun-a', now: 3);
    expect(hp.getString(profileField(hp,'birthday')), '11-21');
    expect(jsonDecode(hp.getString(profileField(hp,'care_settings'))!), {'water':true});
    await hp.setString('mimi_user', jsonEncode({'id':'akun-b'}));
    final other = FakeJournalServer();
    await syncJournal(other.call, hp, 'akun-b', now: 4);
    expect(other.docs, isEmpty);
    expect(hp.getString(profileField(hp,'birthday')), isNull);
  });
}

const journalDigestWeb = '12qlvkh:7';
