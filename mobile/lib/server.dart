// Akun dan sinkron dengan server Mimi, aturannya sama dengan web (src/scripts/mimi-sync.js):
// titipan yang updatedAt-nya lebih baru menang, hapus dikirim sebagai tombstone, dan titipan
// lama di HP baru dikirim setelah Iqlima menekan "Pindahkan". HP masuk dengan kode sekali pakai
// yang dibuat di Profil web, jadi tidak perlu login Google di HP.
import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import 'device_reminders.dart' show storeReminderVia, syncDeviceReminders, reminderPreference, syncFocusReminder;
import 'entry.dart';
import 'iqlima.dart' show parseLocalTime, stampOf;
import 'jurnal.dart';

const _toServer = {'Catatan': 'note', 'Akun': 'account', 'Agenda': 'agenda'};
const _fromServer = {'note': 'Catatan', 'account': 'Akun', 'agenda': 'Agenda'};
const _known = {
  'clientId', 'kind', 'title', 'note', 'identity', 'method', 'time', 'done', 'snoozeUntil',
  'history', 'attachments', 'updatedAt', 'deleted', 'seq',
};

/// Titipan HP → bentuk titipan web/server.
Map<String, dynamic> entryToItem(Entry e) {
  final account = e.kind == 'Akun';
  return {
    ...e.extra,
    'clientId': e.id,
    'kind': _toServer[e.kind] ?? 'note',
    'title': e.title,
    'note': account ? '' : e.body,
    if (account) 'identity': e.body,
    if (account) 'method': e.method,
    'time': account || e.time == null ? '' : stampOf(e.time!),
    'done': e.done,
    if (e.snooze != null) 'snoozeUntil': e.snooze!.millisecondsSinceEpoch,
    if (account && e.history.isNotEmpty) 'history': e.history,
    if (e.attachments.isNotEmpty) 'attachments': e.attachments,
    'updatedAt': e.updatedAt,
  };
}

/// Titipan dari server → titipan HP. Kolom yang belum dikenal HP disimpan di [Entry.extra].
Entry itemToEntry(Map<String, dynamic> r) {
  final kind = _fromServer[r['kind']] ?? 'Catatan';
  final account = kind == 'Akun';
  final snooze = r['snoozeUntil'];
  return Entry(
    id: r['clientId'] as String,
    kind: kind,
    title: (r['title'] ?? '') as String,
    body: (account ? r['identity'] ?? '' : r['note'] ?? '') as String,
    method: (r['method'] ?? 'Google') as String,
    time: parseLocalTime(r['time'] as String?),
    snooze: snooze is num ? DateTime.fromMillisecondsSinceEpoch(snooze.toInt()) : null,
    done: r['done'] == true,
    history: (r['history'] as List? ?? [])
        .whereType<Map>()
        .map((e) => {'label': '${e['label']}', 'at': '${e['at']}'})
        .toList(),
    updatedAt: (r['updatedAt'] as num?)?.toInt() ?? 0,
    attachments: (r['attachments'] as List? ?? []).whereType<Map>().map((a) => Map<String, dynamic>.from(a)).toList(),
    extra: {for (final e in r.entries) if (!_known.contains(e.key)) e.key: e.value},
  );
}

Entry withUpdatedAt(Entry e, int at) => Entry.fromJson({...e.toJson(), 'updatedAt': at});
String _sameContent(Entry e) => jsonEncode({...e.toJson(), 'updatedAt': 0});

/// Gabungkan perubahan dari server. Versi lokal yang lebih baru tidak ditimpa.
({List<Entry> entries, bool changed}) mergeRemote(List<Entry> local, List<Map<String, dynamic>> remote, Set<String> dirty) {
  final next = [...local];
  var changed = false;
  for (final r in remote) {
    final id = r['clientId'];
    if (id is! String) continue;
    final index = next.indexWhere((e) => e.id == id);
    final mine = index < 0 ? null : next[index];
    final theirs = (r['updatedAt'] as num?)?.toInt() ?? 0;
    if (mine != null && mine.updatedAt > theirs) continue;
    if (r['deleted'] == true) {
      if (index >= 0) { next.removeAt(index); changed = true; }
      dirty.remove(id);
      continue;
    }
    final item = itemToEntry(r);
    if (mine != null && mine.updatedAt == item.updatedAt && _sameContent(mine) == _sameContent(item)) continue;
    if (index >= 0) { next[index] = item; } else { next.insert(0, item); }
    dirty.remove(id);
    changed = true;
  }
  return (entries: next, changed: changed);
}

/// Permintaan masuk yang sedang menunggu persetujuan di browser atau Telegram.
class AppLogin {
  const AppLogin({required this.id, required this.secret, required this.pin, required this.url, required this.expiresAt});
  final String id, secret, pin, url;
  final DateTime expiresAt;
}

class ApiError implements Exception {
  ApiError(this.status, this.message, [this.code = '']);
  final int status;
  final String message, code;
  @override
  String toString() => message;
}

/// Alamat server: https, atau http hanya untuk uji di jaringan lokal.
String? cleanServer(String raw) {
  final uri = Uri.tryParse(raw.trim().replaceFirst(RegExp(r'/+$'), ''));
  if (uri == null || !uri.hasAuthority || uri.host.isEmpty) return null;
  final local = uri.host == 'localhost' || uri.host == '10.0.2.2' || uri.host.startsWith('192.168.') || uri.host == '127.0.0.1';
  if (uri.scheme != 'https' && !(uri.scheme == 'http' && local)) return null;
  return Uri(scheme: uri.scheme, host: uri.host, port: uri.hasPort ? uri.port : null).toString();
}

class MimiSync extends ChangeNotifier {
  MimiSync(this.prefs, {http.Client? client}) : _client = client ?? http.Client() {
    _load();
    // Perangkat yang sudah masuk sebelumnya: kirim data HP bila berubah (tanpa lokasi).
    if (signedIn && deviceReporter != null) scheduleMicrotask(() => deviceReporter?.call(this, false));
  }

  /// Dipasang di main(): kirim data perangkat setelah masuk (true) atau saat dibuka (false).
  /// Di uji tidak dipasang, jadi tidak ada panggilan tambahan.
  static Future<void> Function(MimiSync sync, bool fresh)? deviceReporter;
  final SharedPreferences prefs;
  final http.Client _client;
  String server = '', _token = '', status = '';
  Map<String, dynamic>? user;
  int cursor = 0, lastSync = 0;
  bool migrated = false;
  bool syncChecked = false;
  int get pendingItems => dirty.length + tombstones.length;
  Set<String> dirty = {};
  List<Map<String, dynamic>> tombstones = [];
  List<Entry> Function() _read = () => const [];
  Future<void> Function(List<Entry>) _writeQuiet = (_) async {};
  Timer? _timer, _debounce;
  Future<void>? _running;
  String? _runningToken;
  bool _again = false;

  bool get signedIn => user != null && _token.isNotEmpty;
  bool get ready => signedIn && migrated;
  Map<String, String> get authHeaders => {'Authorization': 'Bearer $_token', 'X-Mimi-Client': 'token'};
  Uri mediaUrl(String id) => Uri.parse('$server/v1/media/${Uri.encodeComponent(id)}');

  /// Isi foto lampiran (paling besar 10 MB) untuk dibaca tulisannya. null bila gagal.
  Future<List<int>?> mediaBytes(String id) async {
    if (!signedIn) return null;
    try {
      final res = await _client.get(mediaUrl(id), headers: authHeaders).timeout(const Duration(seconds: 30));
      if (res.statusCode != 200 || res.bodyBytes.length > 10 * 1024 * 1024) return null;
      return res.bodyBytes;
    } on Exception {
      return null;
    }
  }
  Uri webUrl(String path) => Uri.parse('$server/$path');

  void _load() {
    server = prefs.getString('mimi_server') ?? const String.fromEnvironment('MIMI_API');
    _token = prefs.getString('mimi_token') ?? '';
    final u = prefs.getString('mimi_user');
    user = u == null ? null : Map<String, dynamic>.from(jsonDecode(u) as Map);
    cursor = prefs.getInt('mimi_cursor') ?? 0;
    lastSync = prefs.getInt('mimi_last_sync') ?? 0;
    migrated = prefs.getBool('mimi_migrated') ?? false;
    dirty = (prefs.getStringList('mimi_dirty') ?? const []).toSet();
    tombstones = ((jsonDecode(prefs.getString('mimi_tombs') ?? '[]') as List).whereType<Map>().map((t) => Map<String, dynamic>.from(t))).toList();
  }

  Future<void> _persist() async {
    await prefs.setString('mimi_server', server);
    if (_token.isEmpty) { await prefs.remove('mimi_token'); } else { await prefs.setString('mimi_token', _token); }
    if (user == null) { await prefs.remove('mimi_user'); } else { await prefs.setString('mimi_user', jsonEncode(user)); }
    await prefs.setInt('mimi_cursor', cursor);
    await prefs.setInt('mimi_last_sync', lastSync);
    await prefs.setBool('mimi_migrated', migrated);
    await prefs.setStringList('mimi_dirty', dirty.toList());
    await prefs.setString('mimi_tombs', jsonEncode(tombstones));
  }

  /// Dipanggil sekali oleh penyimpanan titipan.
  void attach({required List<Entry> Function() read, required Future<void> Function(List<Entry>) writeQuiet}) {
    _read = read;
    _writeQuiet = writeQuiet;
    _timer ??= Timer.periodic(const Duration(seconds: 60), (_) { if (ready) unawaited(sync()); });
    if (ready) schedule(const Duration(milliseconds: 300));
  }

  /// Sebelum titipan disimpan: beri updatedAt pada yang berubah dan catat yang dihapus.
  List<Entry> stamp(List<Entry> prev, List<Entry> next) {
    if (!ready) return next;
    final now = DateTime.now().millisecondsSinceEpoch;
    final before = {for (final e in prev) e.id: e};
    final out = <Entry>[];
    for (final e in next) {
      final old = before[e.id];
      if (old != null && _sameContent(old) == _sameContent(e)) {
        out.add(e);
      } else {
        dirty.add(e.id);
        out.add(withUpdatedAt(e, now));
      }
    }
    final kept = next.map((e) => e.id).toSet();
    for (final old in prev) {
      if (kept.contains(old.id)) continue;
      dirty.remove(old.id);
      tombstones.add({'clientId': old.id, 'deleted': true, 'updatedAt': now});
    }
    unawaited(_persist());
    return out;
  }

  void schedule([Duration delay = const Duration(milliseconds: 800)]) {
    if (!ready) return;
    _debounce?.cancel();
    _debounce = Timer(delay, () => unawaited(sync()));
  }

  Future<Map<String, dynamic>> _call(String path, [Map<String, dynamic>? body]) async {
    final uri = Uri.parse('$server$path');
    final headers = {...authHeaders, 'X-Mimi': '1', if (body != null) 'Content-Type': 'application/json'};
    final http.Response res;
    try {
      res = body == null
          ? await _client.get(uri, headers: headers).timeout(const Duration(seconds: 20))
          : await _client.post(uri, headers: headers, body: jsonEncode(body)).timeout(const Duration(seconds: 20));
    } on Exception {
      throw ApiError(0, 'Server Mimi belum terjangkau. Cek internet, ya.');
    }
    // Selalu UTF-8: surat berisi emoji, apa pun charset yang ditulis server.
    // A proxy can send an HTML error instead of JSON. Keep the offline queue intact.
    final Object? data;
    try {
      data = res.bodyBytes.isEmpty ? <String, dynamic>{} : jsonDecode(utf8.decode(res.bodyBytes));
    } on FormatException {
      throw ApiError(res.statusCode >= 400 ? res.statusCode : 502, 'Server Mimi belum siap.');
    }
    if (data is! Map<String, dynamic>) throw ApiError(res.statusCode >= 400 ? res.statusCode : 502, 'Respons server tidak sesuai.');
    if (res.statusCode >= 400) {
      throw ApiError(res.statusCode, data['message'] is String ? data['message'] as String : 'Gagal',
          data['code'] is String ? data['code'] as String : '');
    }
    return data;
  }

  /// Panggilan API untuk fitur lain (pasangan, surat, rencana). Sesi habis berarti keluar dengan rapi.
  Future<Map<String, dynamic>> call(String path, [Map<String, dynamic>? body]) async {
    if (!signedIn) throw ApiError(401, 'Sambungkan akun di Profil dulu, ya.');
    try {
      return await _call(path, body);
    } on ApiError catch (e) {
      if (e.status == 401) await _signedOut('Sesi berakhir. Sambungkan lagi dari Profil, ya.');
      rethrow;
    }
  }

  /// Unggah lampiran: server meneruskannya ke Telegram pemilik lewat bot dan mengembalikan
  /// penanda lampiran ({kind, id, name, mime, size}) untuk dipasang ke titipan.
  Future<Map<String, dynamic>> upload(List<int> bytes, {required String name, required String type, String caption = ''}) async {
    if (!signedIn) throw ApiError(401, 'Sambungkan akun di Profil dulu, ya.');
    if (bytes.isEmpty) throw ApiError(400, 'Filenya kosong.');
    if (bytes.length > 20 * 1024 * 1024) throw ApiError(413, 'File maksimal 20 MB, ya.');
    final http.Response res;
    try {
      res = await _client.post(
        Uri.parse('$server/v1/media/upload'),
        headers: {
          ...authHeaders, 'X-Mimi': '1', 'Content-Type': type,
          'X-File-Name': Uri.encodeComponent(name),
          'X-Caption': Uri.encodeComponent(caption.length > 200 ? caption.substring(0, 200) : caption),
        },
        body: bytes,
      ).timeout(const Duration(seconds: 120));
    } on Exception {
      throw ApiError(0, 'Server Mimi belum terjangkau. Cek internet, ya.');
    }
    final text = utf8.decode(res.bodyBytes, allowMalformed: true);
    Map<String, dynamic> data = {};
    try { if (text.isNotEmpty) data = (jsonDecode(text) as Map).cast<String, dynamic>(); } catch (_) {}
    if (res.statusCode == 401) await _signedOut('Sesi berakhir. Sambungkan lagi dari Profil, ya.');
    if (res.statusCode >= 400) {
      throw ApiError(res.statusCode, (data['message'] ?? (res.statusCode == 413 ? 'File maksimal 20 MB, ya.' : 'Belum bisa mengunggah.')) as String, (data['code'] ?? '') as String);
    }
    return data;
  }

  /// Tukar kode dari Profil web menjadi sesi di HP ini.
  Future<void> connect(String rawServer, String code) async {
    final base = cleanServer(rawServer);
    if (base == null) throw ApiError(400, 'Alamat server harus diawali https://');
    server = base;
    _token = '';
    await _adopt(await _call('/v1/auth/device-code/redeem', {'code': code}));
  }

  static const _google = MethodChannel('id.fusionify.titip_mimi/google');

  /// Masuk dengan Google bawaan Android: lembar pilih akun, otomatis untuk akun yang pernah dipakai.
  /// true = masuk, false = dibatalkan pengguna, null = belum bisa di HP ini (pakai jalur browser).
  Future<bool?> signInWithGoogleNative({String? rawServer}) async {
    final base = cleanServer(rawServer ?? server);
    if (base == null) throw ApiError(400, 'Alamat server harus diawali https://');
    server = base;
    _token = '';
    final clientId = (await _call('/v1/auth/google/client'))['clientId'];
    if (clientId is! String || clientId.isEmpty) throw ApiError(503, 'Login Google belum diaktifkan di server.');
    final String? idToken;
    try {
      idToken = await _google.invokeMethod<String>('idToken', {'clientId': clientId});
    } on PlatformException catch (e) {
      return e.code == 'cancelled' ? false : null;
    } on MissingPluginException {
      return null;
    }
    if (idToken == null || idToken.isEmpty) return null;
    await _adopt(await _call('/v1/auth/google', {'credential': idToken}));
    return true;
  }

  /// Mulai masuk dengan Google atau Telegram. HP menyimpan secret; [AppLogin.url] dibuka
  /// di browser (Google) atau Telegram, lalu [pollLogin] dipanggil sampai disetujui.
  Future<AppLogin> startLogin(String method, {String? rawServer}) async {
    final base = cleanServer(rawServer ?? server);
    if (base == null) throw ApiError(400, 'Alamat server harus diawali https://');
    server = base;
    _token = '';
    final res = await _call('/v1/auth/app-login', {'method': method});
    final url = res['url'] as String;
    return AppLogin(
      id: res['id'] as String,
      secret: res['secret'] as String,
      pin: res['pin'] as String,
      url: url.startsWith('/') ? '$server$url' : url,
      expiresAt: DateTime.fromMillisecondsSinceEpoch((res['expiresAt'] as num).toInt()),
    );
  }

  /// true bila sudah masuk. false bila masih menunggu. ApiError 410 bila kedaluwarsa atau dibatalkan.
  Future<bool> pollLogin(AppLogin login) async {
    final res = await _call('/v1/auth/app-login/poll', {'id': login.id, 'secret': login.secret});
    if (res['status'] != 'ok') return false;
    await _adopt(res);
    return true;
  }

  Future<void> _adopt(Map<String, dynamic> res) async {
    _token = res['token'] as String;
    user = Map<String, dynamic>.from(res['user'] as Map);
    syncChecked = false;
    lastSync = 0;
    cursor = 0;
    dirty = {};
    tombstones = [];
    // Seperti web: kalau HP ini belum punya titipan, langsung ikut akun. Kalau punya, tanya dulu.
    migrated = _read().isEmpty;
    status = '';
    await _persist();
    await syncFocusReminder(prefs);
    if (prefs.getBool(reminderPreference) == true) await syncDeviceReminders(prefs, _read());
    journalRevision.value++;
    notifyListeners();
    final report = deviceReporter;
    if (report != null) unawaited(report(this, true).catchError((Object _) {}));
    if (migrated) await sync();
  }

  /// Kirim titipan yang sudah ada di HP ke akun (atas persetujuan Iqlima). Aman diulang.
  Future<void> migrate() async {
    if (!signedIn) return;
    final entries = _read();
    final stamped = [for (final e in entries) e.updatedAt > 0 ? e : withUpdatedAt(e, 1)];
    dirty.addAll(entries.map((e) => e.id));
    migrated = true;
    await _writeQuiet(stamped);
    await _persist();
    notifyListeners();
    await sync();
  }

  Future<void> sync() {
    if (!ready) return Future.value();
    if (_running != null && _runningToken == _token) { _again = true; return _running!; }
    final token = _token;
    _runningToken = token;
    final run = _syncLoop();
    _running = run;
    return run.whenComplete(() {
      if (!identical(_running, run)) return;
      _running = null;
      _runningToken = null;
      // Perubahan yang masuk ketika jurnal sedang dikirim tetap mendapat giliran.
      if (_again && ready && token == _token && status.isEmpty) schedule();
    });
  }

  // Kalender tersambung: selama aplikasi terbuka, minta server mengecek yang sudah lebih dari 2 menit,
  // tepat sebelum menarik titipan, supaya acara Luma yang baru didaftar langsung muncul.
  int _calendarPoke = 0;
  Future<void> _pokeCalendars() async {
    final now = DateTime.now().millisecondsSinceEpoch;
    if (now - _calendarPoke < 2 * 60000) return;
    _calendarPoke = now;
    try {
      await _call('/v1/calendars/refresh-stale', {});
    } on ApiError catch (e) {
      if (e.status == 401) rethrow;
    }
  }

  Future<void> _syncLoop() async {
    final token = _token;
    final endpoint = server;
    bool active() => ready && token == _token && endpoint == server;
    // Abaikan respons yang tiba setelah keluar atau berpindah akun.
    Future<Map<String, dynamic>> scoped(String path, [Map<String, dynamic>? body]) async {
      if (!active()) throw ApiError(409, 'Sesi berubah.');
      final result = await _call(path, body);
      if (!active()) throw ApiError(409, 'Sesi berubah.');
      return result;
    }
    syncChecked = false;
    status = 'Menyinkronkan…';
    notifyListeners();
    try {
      await _pokeCalendars();
      if (!active()) return;
      final rejected = <String>{};
      do {
        _again = false;
        final changes = [
          ..._read().where((e) => dirty.contains(e.id)).map(entryToItem),
          ...tombstones,
        ].where((c) => !rejected.contains(c['clientId'])).take(500).toList();
        final sentAt = {for (final c in changes) c['clientId'] as String: c['updatedAt']};
        final sentTombs = changes.where((c) => c['deleted'] == true).toSet();
        final res = await scoped('/v1/sync', {'changes': changes, 'since': cursor});
        final results = (res['results'] as List).whereType<Map>();
        rejected.addAll(results.where((r) => r['status'] == 'invalid').map((r) => r['clientId'] as String));
        final done = results.where((r) => r['status'] != 'invalid').map((r) => r['clientId'] as String).toSet();
        final current = {for (final e in _read()) e.id: e.updatedAt};
        // Tanda "belum terkirim" hanya dihapus bila titipan tidak berubah lagi selama permintaan berjalan.
        dirty.removeWhere((id) => done.contains(id) && current[id] == sentAt[id]);
        tombstones.removeWhere((t) => sentTombs.contains(t) && done.contains(t['clientId']));
        final merged = mergeRemote(_read(), (res['items'] as List).whereType<Map>().where((r) => !rejected.contains(r['clientId'])).map((i) => Map<String, dynamic>.from(i)).toList(), dirty);
        if (merged.changed) await _writeQuiet(merged.entries);
        if (!active()) return;
        final previousCursor = cursor;
        cursor = (res['cursor'] as num).toInt();
        await _persist();
        if (!active()) return;
        final pending = dirty.any((id) => !rejected.contains(id)) ||
            tombstones.any((t) => !rejected.contains(t['clientId']));
        if ((res['more'] == true && cursor > previousCursor) ||
            (pending && changes.length == 500 && results.isNotEmpty)) {
          _again = true;
        }
      } while (_again);
      var journalPending = false;
      var profilePending = false;
      // Catatan harian (dinding bangga, lega, cek keluar, To-Do harian) ikut sinkron dengan web.
      try {
        final changed = await syncJournal(scoped, prefs, '${user?['id'] ?? ''}',
            onProfilePending: () { profilePending = true; },
            onFocusChanged: () async {
              if (active()) await syncFocusReminder(prefs);
            });
        if (!active()) return;
        if (changed.isNotEmpty) journalRevision.value++;
        if ((changed.contains(calendarKey) || changed.contains('mimi-care-settings-v1')) && (prefs.getBool(reminderPreference) ?? false)) {
          unawaited(syncDeviceReminders(prefs, _read()));
        }
      } on ApiError catch (e) {
        if (e.status == 401) rethrow;
        journalPending = true;
        // Server lama tanpa /v1/journal atau gangguan sesaat: titipan tetap tersinkron, catatan harian dicoba lagi nanti.
      } on StateError {
        journalPending = true;
      }
      // Saluran pengingat dipilih di web atau HP: HP berhenti/mulai lagi menitipkan alarm agenda dan tagihan.
      try {
        if (await storeReminderVia(prefs, await scoped('/v1/push')) && (prefs.getBool(reminderPreference) ?? false)) {
          unawaited(syncDeviceReminders(prefs, _read()));
        }
      } on ApiError catch (e) {
        if (e.status == 401) rethrow;
      }
      if (!active()) return;
      if (!_again && rejected.isEmpty && !profilePending && !journalPending && pendingItems == 0) {
        lastSync = DateTime.now().millisecondsSinceEpoch;
        await _persist();
        if (!active()) return;
        syncChecked = !_again;
      }
      status = rejected.isNotEmpty
          ? '${rejected.length} perubahan belum diterima. Periksa isi titipan.'
          : journalPending ? 'Titipan tersinkron. Profil dan jurnal akan dicoba lagi.'
          : profilePending ? 'Profil tersimpan di HP. Sinkron otomatis setelah server diperbarui.' : '';
    } on ApiError catch (e) {
      if (!active()) return;
      if (e.status == 401) {
        await _signedOut('Sesi berakhir. Sambungkan lagi dari Profil, ya.');
        return;
      }
      status = e.status == 0 ? 'Sedang offline. Titipan aman di HP, nanti Mimi coba lagi.' : 'Belum bisa sinkron. Mimi coba lagi sebentar lagi.';
    }
    notifyListeners();
  }

  Future<void> _signedOut(String message) async {
    _token = '';
    user = null;
    syncChecked = false;
    lastSync = 0;
    migrated = false;
    cursor = 0;
    dirty = {};
    tombstones = [];
    status = message;
    await _persist();
    await syncFocusReminder(prefs, cancel: true);
    if (prefs.getBool(reminderPreference) == true) await syncDeviceReminders(prefs, _read());
    journalRevision.value++;
    notifyListeners();
  }

  Future<void> logout() async {
    try { await _call('/v1/auth/logout', {}); } on ApiError { /* sesi di server berakhir sendiri */ }
    // Supaya akun Google tidak langsung terpilih otomatis lagi saat masuk berikutnya.
    try { await _google.invokeMethod('signOut'); } on Exception { /* bukan Android atau tidak tersedia */ }
    await _signedOut('Sudah keluar. Titipan di HP ini tetap ada.');
  }

  @override
  void dispose() {
    _timer?.cancel();
    _debounce?.cancel();
    super.dispose();
  }
}
