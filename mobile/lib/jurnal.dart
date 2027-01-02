// Sinkron catatan harian (dinding bangga, catatan lega, cek sebelum keluar, To-Do harian) lewat server.
// Kuncinya sama dengan web (localStorage), jadi HP dan web saling melihat isi yang sama.
// Sama dengan src/scripts/mimi-journal.mjs. Aturan gabung ada di server/src/journal.ts.
import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Naik setiap ada catatan harian yang berubah karena sinkron, supaya layar yang terbuka memuat ulang.
final journalRevision = ValueNotifier<int>(0);

typedef JournalCall = Future<Map<String, dynamic>> Function(String path, [Map<String, dynamic>? body]);

final Map<String, String Function(Map)> journalListIds = {
  'mimi-wins-v1': (e) => '${e['at']}|${e['kind'] ?? ''}|${e['ref'] ?? ''}',
  'mimi-lega-v1': (e) => '${e['at']}',
};
final _whole = RegExp(r'^(mimi-almanak-v1|mimi-places-v1|mimi-focus-v1|mimi-theme-v1|mimi-birthday-v1|mimi-care-settings-v1|mimi-out-v1|mimi-daily-list:\d{4}-\d{2}-\d{2})$');
bool isJournalKey(String k) => journalListIds.containsKey(k) || _whole.hasMatch(k);
const calendarKey = 'mimi-almanak-v1';
const placesKey = 'mimi-places-v1';
const focusKey = 'mimi-focus-v1';
const journalStateKey = 'mimi-journal-sync-v1';

const _profiles = {'mimi-birthday-v1': 'birthday', 'mimi-care-settings-v1': 'care_settings'};

// Keep the original local representation for native UI and notification scheduling.
String profileField(SharedPreferences prefs, String field) {
  final raw = prefs.getString('mimi_user');
  if (raw == null) return field;
  final id = (jsonDecode(raw) as Map)['id'];
  return id == null ? field : 'mimi-profile:$id:$field';
}

/// Ringkasan isi (FNV-1a 32 bit atas unit UTF-16, sama dengan web) untuk tahu apakah catatan berubah.
String journalDigest(String text) {
  var h = 2166136261;
  for (final c in text.codeUnits) {
    h ^= c;
    h = (h * 16777619) & 0xFFFFFFFF;
  }
  return '${h.toRadixString(36)}:${text.length}';
}

/// Gabung isi server dengan isi lokal yang belum pernah disinkronkan (pertama kali di HP ini).
Object? mergeJournalDoc(Object? server, Object? local) {
  if (server is List && local is List) {
    final out = [...server];
    Object? idOf(Object? v) => v is Map ? v['id'] : v;
    for (final v in local) {
      final id = idOf(v);
      final at = id == null ? -1 : out.indexWhere((s) => idOf(s) == id);
      if (at >= 0) {
        out[at] = v;
      } else {
        out.add(v);
      }
    }
    return out;
  }
  if (server is Map && local is Map) {
    final out = Map<String, dynamic>.from(server);
    for (final e in local.entries) {
      out['${e.key}'] = server.containsKey(e.key) ? mergeJournalDoc(server[e.key], e.value) : e.value;
    }
    return out;
  }
  return local == '' || local == null ? server : local;
}

List<String> _idsOf(String key, Object? data) =>
    data is List ? data.whereType<Map>().map(journalListIds[key]!).toList() : <String>[];

/// Satu putaran: tarik dulu (gabung bila HP ini belum pernah sinkron), lalu kirim yang berubah.
/// Mengembalikan kunci yang isinya berubah di HP ini.
Future<Set<String>> syncJournal(JournalCall call, SharedPreferences prefs, String userId, {int? now, VoidCallback? onProfilePending, Future<void> Function()? onFocusChanged}) async {
  Map<String, dynamic> st;
  try {
    st = (jsonDecode(prefs.getString(journalStateKey) ?? 'null') as Map?)?.cast<String, dynamic>() ?? {};
  } catch (_) {
    st = {};
  }
  final sameOwner = st['user'] == userId;
  if (!sameOwner) st = {'user': userId, 'cursor': 0, 'seen': <String, dynamic>{}};
  if (st['profileV1'] != true || st['focusV1'] == null || st['placesV1'] == null || st['almanakV1'] == null) {
    st['cursor'] = 0;
    st['profileV1'] = true;
  }
  String localKey(String key) => key == focusKey || key == placesKey || key == calendarKey ? 'mimi-profile:$userId:$key' : _profiles.containsKey(key) ? 'mimi-profile:$userId:${_profiles[key]}' : key;
  String? localText(String key) {
    final value = prefs.getString(localKey(key));
    return key == 'mimi-birthday-v1' && value != null ? jsonEncode({'md': value}) : value;
  }
  final seen = (st['seen'] as Map).cast<String, dynamic>();
  final changed = <String>{};
  Future<void> write(String key, Object? data) async {
    final text = jsonEncode(data);
    final value = key == 'mimi-birthday-v1' ? (data as Map)['md'] as String : text;
    if (!await prefs.setString(localKey(key), value)) throw StateError('Profil belum tersimpan');
    seen[key] = {'hash': journalDigest(text), if (journalListIds.containsKey(key)) 'ids': _idsOf(key, data)};
    changed.add(key);
    // Apply an incoming pause before a later batch can fail offline.
    if (key == focusKey) await onFocusChanged?.call();
  }

  // Server versi lama menolak seluruh batch jika ada kunci profil baru.
  var canSyncProfile = false;
  var profilePending = false;
  // 1. Tarik perubahan dari web atau HP lain.
  for (var round = 0; round < 20; round++) {
    final res = await call('/v1/journal?since=${st['cursor'] ?? 0}');
    canSyncProfile = res['profileV1'] == true;
    st['almanakV1'] = res['almanakV1'] == true;
    st['placesV1'] = res['placesV1'] == true;
    st['focusV1'] = res['focusV1'] == true;
    for (final doc in (res['docs'] as List? ?? const []).whereType<Map>()) {
      final key = '${doc['key']}';
      if (!isJournalKey(key)) continue;
      final raw = localText(key);
      if (key == focusKey || key == placesKey || key == calendarKey) {
        var localAt = 0;
        try {
          final local = jsonDecode(raw ?? 'null');
          if (local is Map && local['at'] is int) localAt = local['at'] as int;
        } on FormatException {
          // Prefer the valid server timer.
        }
        if (localAt <= doc['data']['at']) await write(key, doc['data']);
        continue;
      }
      final mine = seen[key] as Map?;
      if (raw == null || (mine == null && _profiles.containsKey(key)) || (mine != null && mine['hash'] == journalDigest(raw))) {
        await write(key, doc['data']);
      } else if (mine == null) {
        Object? local;
        try {
          local = jsonDecode(raw);
        } catch (_) {
          local = null;
        }
        if (!journalListIds.containsKey(key)) {
          await prefs.setString(key, jsonEncode(mergeJournalDoc(doc['data'], local)));
          changed.add(key);
        }
        // Daftar: belum ada yang pernah disinkronkan dari sini, jadi tidak ada yang dianggap dihapus.
        seen[key] = {'hash': journalDigest(jsonEncode(doc['data'])), if (journalListIds.containsKey(key)) 'ids': <String>[]};
      }
    }
    if (res['cursor'] is num) st['cursor'] = (res['cursor'] as num).toInt();
    if (res['more'] != true) break;
  }

  // 2. Kirim catatan yang berubah di HP ini.
  // Adopt old HP values only for a previously synced owner and never over a server value.
  if (sameOwner && st['adoptedProfile'] != true) {
    for (final key in _profiles.keys) {
      final old = prefs.getString(_profiles[key]!);
      if (old != null && localText(key) == null) await prefs.setString(localKey(key), old);
    }
  }
  st['adoptedProfile'] = true;
  final keys = {calendarKey, placesKey, focusKey, ..._profiles.keys, ...journalListIds.keys, 'mimi-out-v1', ...prefs.getKeys().where(_whole.hasMatch)};
  final changes = <Map<String, dynamic>>[];
  for (final key in keys) {
    final raw = localText(key);
    if (raw == null || (seen[key] as Map?)?['hash'] == journalDigest(raw)) continue;
    if (_profiles.containsKey(key) && !canSyncProfile) {
      profilePending = true;
      continue;
    }
    Object? data;
    try {
      data = jsonDecode(raw);
    } catch (_) {
      continue;
    }
    if (key == focusKey || key == placesKey || key == calendarKey) {
      if (st[key == calendarKey ? 'almanakV1' : key == focusKey ? 'focusV1' : 'placesV1'] != true) {
        profilePending = true;
        continue;
      }
      if (data is! Map || data['at'] is! int) continue;
    }
    final change = <String, dynamic>{'key': key, 'data': data,
      'updatedAt': key == focusKey || key == placesKey || key == calendarKey ? (data as Map)['at'] : (now ?? DateTime.now().millisecondsSinceEpoch)};
    if (journalListIds.containsKey(key)) {
      final have = _idsOf(key, data).toSet();
      change['removed'] = [for (final id in ((seen[key] as Map?)?['ids'] as List? ?? const [])) if (!have.contains(id)) id];
    }
    changes.add(change);
  }
  for (var i = 0; i < changes.length; i += 100) {
    final part = changes.sublist(i, i + 100 > changes.length ? changes.length : i + 100);
    final res = await call('/v1/journal', {'changes': part});
    for (final doc in (res['docs'] as List? ?? const []).whereType<Map>()) {
      final key = '${doc['key']}';
      final sent = part.firstWhere((c) => c['key'] == key, orElse: () => const {});
      // Jangan timpa bila pengguna mengubah lagi selama permintaan berjalan.
      if (sent.isNotEmpty && localText(key) == jsonEncode(sent['data'])) {
        if (jsonEncode(doc['data']) != localText(key)) {
          await write(key, doc['data']);
        } else {
          seen[key] = {'hash': journalDigest(localText(key)!), if (journalListIds.containsKey(key)) 'ids': _idsOf(key, doc['data'])};
        }
      }
    }
  }
  st['seen'] = seen;
  await prefs.setString(journalStateKey, jsonEncode(st));
  if (profilePending) onProfilePending?.call();
  return changed;
}
