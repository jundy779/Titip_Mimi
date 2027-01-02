import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'entry.dart';
import 'almanak.dart';
import 'langganan.dart';
import 'iqlima.dart';
import 'jurnal.dart' show profileField, focusKey;
import 'focus_timer.dart';
import 'luma.dart';

const reminderChannel = MethodChannel('id.fusionify.titip_mimi/reminders');
const reminderPreference = 'device_reminders';
final reminderProblem = ValueNotifier<String?>(null);
Future<void> _pending = Future.value();

// One slot outside the agenda queue. A timer must never evict a reminder or
// reschedule a snoozed agenda. Each operation reads the current owner's state.
const focusNotificationId = '__mimi_focus__';
final focusProblem = ValueNotifier<String?>(null);
Future<void>? _focusQueue;

Map<String, Object> focusAlarm(SharedPreferences prefs, MimiTimer session, DateTime now) {
  if (prefs.getBool(reminderPreference) != true || session.mode == 'idle' || session.paused) return {};
  final deadline = session.at + session.left;
  if (deadline <= now.millisecondsSinceEpoch || deadline > now.millisecondsSinceEpoch + 46 * 60000) return {};
  final quiet = readQuiet(prefs.getString(quietKey));
  if (inQuiet(DateTime.fromMillisecondsSinceEpoch(deadline), quiet.start, quiet.end)) return {};
  return {'at': deadline, 'rest': session.mode == 'rest'};
}

String focusHint(SharedPreferences prefs, MimiTimer session, DateTime now) {
  if (prefs.getBool(reminderPreference) != true) {
    return 'Untuk notifikasi, aktifkan pengingat HP di Profil › Pengingat dan jam tenang.';
  }
  if (session.mode != 'idle' && session.at > now.millisecondsSinceEpoch + 60000) {
    return 'Cek jam HP dan perangkat lain agar pengingat tepat waktu.';
  }
  if (session.mode != 'idle' && focusAlarm(prefs, session, now).isEmpty) {
    return 'Sesi berakhir di jam tenang. Mimi tidak akan mengirim notifikasi.';
  }
  return 'Pengingat HP aktif. Perubahan dari web berlaku setelah HP tersinkron.';
}

Future<void> syncFocusReminder(SharedPreferences prefs, {bool cancel = false}) {
  final previous = _focusQueue;
  Future<void> update() async {
    if (previous != null) await previous;
    var cancelling = cancel;
    try {
      final current = cancel ? const MimiTimer() : MimiTimer.read(prefs.getString(profileField(prefs, focusKey)));
      final schedule = focusAlarm(prefs, current, DateTime.now());
      cancelling = schedule.isEmpty;
      await reminderChannel.invokeMethod<void>('focus', schedule).timeout(const Duration(seconds: 5));
      focusProblem.value = null;
    } catch (_) {
      focusProblem.value = cancelling
          ? 'Pembatalan belum terkonfirmasi. Pengingat lama mungkin masih berbunyi.'
          : 'Pengingat fokus belum diperbarui. Periksa izin notifikasi HP.';
    }
  }
  final pending = update();
  _focusQueue = pending;
  return pending.whenComplete(() {
    if (identical(_focusQueue, pending)) _focusQueue = null;
  });
}

Future<void> syncDeviceReminders(SharedPreferences prefs, List<Entry> entries) {
  final operation = _pending.then((_) async {
    final enabled = prefs.getBool(reminderPreference) ?? false;
    final now = DateTime.now();
    // Agenda dan jaga diri (minum, makan, istirahat, tidur) dititipkan ke HP bersama,
    // diurutkan menurut waktu. iOS hanya menyimpan 64 notifikasi tertunda, jadi Mimi titip 60.
    final due = enabled
        ? reminderTimes(entries, readCareSettings(prefs.getString(profileField(prefs, careSettingsKey))), readQuiet(prefs.getString(quietKey)), now,
            telegramOnly: telegramOnly(prefs))
        : <String, DateTime>{};
    final quiet=readQuiet(prefs.getString(quietKey));
    final labels=<String,String>{};
    if (enabled && !telegramOnly(prefs)) {
      for (final row in calendarAlarms(now,calendarPrefs(prefs)).entries) {
        if (!inQuiet(row.value.at,quiet.start,quiet.end)) {
          due[row.key]=row.value.at;
          labels[row.key]=row.value.label;
        }
      }
    }
    final soonest = due.entries.toList()..sort((a, b) => a.value.compareTo(b.value));
    // Calendar notices use only spare slots, never evict existing agenda alarms.
    final reserved = soonest.where((e) => !labels.containsKey(e.key)).take(60).toList();
    final chosen = [
      ...reserved,
      ...soonest.where((e) => labels.containsKey(e.key)).take(60 - reserved.length),
    ]..sort((a, b) => a.value.compareTo(b.value));
    await reminderChannel.invokeMethod<void>(enabled ? 'sync' : 'disable', {
      for (final e in chosen) e.key: e.value.millisecondsSinceEpoch,
    });
    // Kalimat notifikasi tagihan langganan ("Netflix ditagih 3 hari lagi").
    try {
      await reminderChannel.invokeMethod<void>('labels', {...billLabels(entries, now), ...lumaLabels(entries), ...labels});
    } on MissingPluginException {
      // Bukan Android.
    }
    // Live Updates (Android 16+): hitung mundur agenda di status bar sejak 30 menit sebelumnya.
    // HP yang lebih lama menampilkannya sebagai notifikasi biasa yang diam.
    try {
      await reminderChannel.invokeMethod<void>('live', liveItems(entries, chosen));
    } on MissingPluginException {
      // Bukan Android.
    }
    reminderProblem.value = null;
  });
  _pending = operation.catchError((Object _) {
    reminderProblem.value = 'Agenda tersimpan. Jadwal notifikasi belum diperbarui.';
  });
  return _pending;
}

/// Agenda (bukan jaga diri) yang ikut hitung mundur di status bar. Kosong bila pengingat HP mati.
List<Map<String, Object>> liveItems(List<Entry> entries, List<MapEntry<String, DateTime>> chosen) {
  final byId = {for (final e in entries) e.id: e};
  return [
    for (final c in chosen)
      if (byId[c.key] case final e? when e.kind == 'Agenda')
        {'id': c.key, 'title': e.title.length > 60 ? '${e.title.substring(0, 59)}…' : e.title, 'at': c.value.millisecondsSinceEpoch},
  ];
}

const quietKey = 'quiet_hours';

/// Jam tenang tersimpan sebagai {"start": menit, "end": menit}; kosong berarti mati.
({int? start, int? end}) readQuiet(String? json) {
  try {
    final m = jsonDecode(json ?? '{}') as Map;
    final start = m['start'], end = m['end'];
    if (start is int && end is int && start >= 0 && start < 1440 && end >= 0 && end < 1440) return (start: start, end: end);
  } catch (_) {}
  return (start: null, end: null);
}

/// Waktu notifikasi yang dititipkan ke HP. Aturannya sama dengan Telegram dan Web Push di server:
/// agenda yang jatuh di jam tenang ditahan sampai jam tenang selesai (waktu agendanya sendiri
/// tidak berubah), jaga diri di jam tenang dilewati.
/// Bila Iqlima memilih "Telegram saja" (dan Telegram memang tersambung), agenda dan tagihan
/// tidak dititipkan ke HP supaya tidak dobel. Jaga diri tetap di HP karena Telegram tidak mengirimnya.
Map<String, DateTime> reminderTimes(List<Entry> entries, Map<String, bool> care, ({int? start, int? end}) quiet, DateTime now,
    {bool telegramOnly = false}) {
  DateTime shift(DateTime t) => inQuiet(t, quiet.start, quiet.end) ? quietEnds(t, quiet.end!) : t;
  return {
    if (!telegramOnly)
      for (final e in entries)
        if (!e.done && !isLuma(e) && e.due?.isAfter(now) == true) e.id: shift(e.due!),
    // Acara Luma: 28 jam, 24 jam, 6 jam, 2 jam, 30 menit sebelum mulai; yang di jam tenang dilewati. Sama dengan server.
    if (!telegramOnly)
      for (final l in lumaReminders(entries, now, quiet).entries) l.key: l.value,
    for (final c in careSchedule(care, now).entries)
      if (!inQuiet(c.value, quiet.start, quiet.end)) c.key: c.value,
    // Tagihan langganan: 09.00 tiga hari sebelumnya dan pada harinya, digeser bila jam tenang.
    if (!telegramOnly)
      for (final b in billReminders(entries, now).entries) b.key: shift(b.value),
  };
}

// ---------- Saluran pengingat (sama dengan web, disimpan di server) ----------
const reminderViaKey = 'reminder_via';
const telegramLinkedKey = 'telegram_linked';
const reminderVias = ['semua', 'hp', 'telegram'];

String readReminderVia(SharedPreferences prefs) {
  final v = prefs.getString(reminderViaKey);
  return reminderVias.contains(v) ? v! : 'semua';
}

/// Agenda dan tagihan hanya lewat Telegram. Bila Telegram terputus, HP kembali mengingatkan.
bool telegramOnly(SharedPreferences prefs) => readReminderVia(prefs) == 'telegram' && (prefs.getBool(telegramLinkedKey) ?? false);

/// Simpan pilihan dari jawaban GET/POST /v1/push. Mengembalikan true bila ada yang berubah.
Future<bool> storeReminderVia(SharedPreferences prefs, Map<String, dynamic> status) async {
  final raw = status['via'];
  final via = raw is String && reminderVias.contains(raw) ? raw : (status['telegramFirst'] == true ? 'telegram' : 'semua');
  final linked = status['telegram'] == true;
  final changed = readReminderVia(prefs) != via || (prefs.getBool(telegramLinkedKey) ?? false) != linked;
  await prefs.setString(reminderViaKey, via);
  await prefs.setBool(telegramLinkedKey, linked);
  return changed;
}

typedef ApiCall = Future<Map<String, dynamic>> Function(String path, [Map<String, dynamic>? body]);

class ReminderViaSettings extends StatefulWidget {
  const ReminderViaSettings({super.key, required this.prefs, required this.call, required this.signedIn, required this.changed});
  final SharedPreferences prefs;
  final ApiCall call;
  final bool signedIn;
  final VoidCallback changed;
  @override
  State<ReminderViaSettings> createState() => _ReminderViaSettingsState();
}

class _ReminderViaSettingsState extends State<ReminderViaSettings> {
  static const labels = {
    'semua': ('HP, browser, dan Telegram', 'Semua saluran ikut mengingatkan.'),
    'hp': ('HP dan browser saja', 'Telegram tidak mengirim pengingat agenda dan tagihan.'),
    'telegram': ('Telegram saja', 'HP dan browser diam untuk agenda dan tagihan.'),
  };
  String note = '';
  bool busy = false;

  @override
  void initState() {
    super.initState();
    if (widget.signedIn) pull();
  }

  Future<void> pull() async {
    try {
      if (await storeReminderVia(widget.prefs, await widget.call('/v1/push'))) widget.changed();
      if (mounted) setState(() {});
    } catch (_) {
      // Tetap pakai yang tersimpan di HP.
    }
  }

  Future<void> choose(String via) async {
    setState(() { busy = true; note = ''; });
    try {
      await storeReminderVia(widget.prefs, await widget.call('/v1/push/options', {'via': via}));
      widget.changed();
      note = via == 'telegram'
          ? 'Oke, agenda dan tagihan cukup lewat Telegram ♡'
          : via == 'hp' ? 'Oke, Telegram tidak ikut mengingatkan agenda dan tagihan ♡' : 'Pengingat datang di semua tempat.';
    } catch (_) {
      note = 'Belum tersimpan. Cek internet, lalu coba lagi, ya.';
    }
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) {
    if (!widget.signedIn) return const SizedBox.shrink();
    final linked = widget.prefs.getBool(telegramLinkedKey) ?? false;
    final via = readReminderVia(widget.prefs);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text('Pengingat agenda dan tagihan lewat', style: Theme.of(context).textTheme.titleSmall),
      if (!linked)
        const Padding(
          padding: EdgeInsets.only(top: 4),
          child: Text('Telegram belum tersambung, jadi pengingat datang lewat HP dan browser. Pilihan ini muncul setelah Telegram tersambung.'),
        )
      else ...[
        const SizedBox(height: 6),
        Wrap(spacing: 8, runSpacing: 4, children: [
          for (final v in reminderVias)
            ChoiceChip(
              label: Text(labels[v]!.$1),
              selected: via == v,
              onSelected: busy ? null : (_) { if (via != v) choose(v); },
            ),
        ]),
        Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Text(labels[via]!.$2)),
        const Text('Jaga diri (minum, makan, istirahat) tetap lewat HP. Pilihan ini juga berlaku di web.'),
      ],
      if (note.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: Text(note)),
    ]);
  }
}

class DeviceReminderSettings extends StatefulWidget {
  const DeviceReminderSettings({super.key, required this.prefs, required this.entries});
  final SharedPreferences prefs;
  final List<Entry> entries;
  @override
  State<DeviceReminderSettings> createState() => _DeviceReminderSettingsState();
}

class _DeviceReminderSettingsState extends State<DeviceReminderSettings> {
  String message = '';
  bool busy = false;
  Future<void> change({bool test = false}) async {
    setState(() => busy = true);
    try {
      final enabled = widget.prefs.getBool(reminderPreference) ?? false;
      if (test) {
        await reminderChannel.invokeMethod<void>('test');
        message = 'Kunci layar. Tes dijadwalkan sekitar satu menit lagi.';
      } else if (!enabled && await reminderChannel.invokeMethod<bool>('allow') != true) {
        message = 'Izin belum aktif. Cek pengaturan notifikasi Titip Mimi di HP.';
      } else {
        if (!await widget.prefs.setBool(reminderPreference, !enabled)) {
          throw StateError('Gagal menyimpan');
        }
        await syncFocusReminder(widget.prefs);
        await syncDeviceReminders(widget.prefs, widget.entries);
        message = enabled ? 'Pengingat HP dimatikan.' : 'Pengingat HP diaktifkan.';
      }
    } catch (_) { message = 'Pengingat HP belum siap. Periksa izin notifikasi dan coba lagi.'; }
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final enabled = widget.prefs.getBool(reminderPreference) ?? false;
    return Card(child: ExpansionTile(
      title: const Text('Atur pengingat'),
      childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
      expandedCrossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text('Mimi menitipkan hingga 60 pengingat agenda dan jaga diri ke HP. Fokus dan istirahat punya pengingat terpisah yang mengikuti jam tenang.'),
        Wrap(spacing: 8, children: [
          TextButton(onPressed: busy ? null : () => change(),
            child: Text(enabled ? 'Matikan pengingat HP' : 'Aktifkan pengingat HP')),
          TextButton(onPressed: busy || !enabled ? null : () => change(test: true),
            child: const Text('Coba notifikasi')),
        ]),
        ValueListenableBuilder<String?>(valueListenable: reminderProblem,
          builder: (_, problem, child) => Text(problem ?? message)),
        if (enabled) const PowerStatus(),
      ],
    ));
  }
}

/// Supaya pengingat tepat waktu: status alarm presisi dan hemat baterai, plus jalan ke pengaturannya.
class PowerStatus extends StatefulWidget {
  const PowerStatus({super.key});
  @override
  State<PowerStatus> createState() => _PowerStatusState();
}

class _PowerStatusState extends State<PowerStatus> with WidgetsBindingObserver {
  bool? exact, battery;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    check();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  // Kembali dari pengaturan HP: cek lagi.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) check();
  }

  Future<void> check() async {
    try {
      final m = await reminderChannel.invokeMethod<Map<Object?, Object?>>('power');
      if (!mounted || m == null) return;
      setState(() { exact = m['exact'] == true; battery = m['battery'] == true; });
    } on PlatformException {
      // Bukan Android: tidak ada yang perlu diatur.
    } on MissingPluginException {
      // Idem.
    }
  }

  @override
  Widget build(BuildContext context) {
    if (exact == null) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Supaya tepat waktu', style: Theme.of(context).textTheme.titleSmall),
        const SizedBox(height: 4),
        Text(exact! ? 'Alarm presisi aktif' : 'Alarm presisi belum diizinkan, pengingat bisa telat beberapa menit'),
        Text(battery! ? 'Tidak dibatasi hemat baterai' : 'Masih dibatasi hemat baterai. Di HP Xiaomi, Oppo, Vivo, atau Samsung, pengingat bisa telat atau tidak muncul'),
        if (!battery!)
          TextButton(
            onPressed: () async {
              try { await reminderChannel.invokeMethod<void>('batterySettings'); } on PlatformException { /* tidak tersedia */ }
            },
            child: const Text('Buka pengaturan baterai Titip Mimi'),
          ),
        if (!battery!)
          const Text('Pilih Baterai, lalu "Tidak dibatasi" atau "Izinkan aktivitas latar belakang". Nama menunya beda tiap merek HP. '
              'Di Xiaomi/Redmi, nyalakan juga "Mulai otomatis" supaya pengingat tetap ada setelah HP dinyalakan ulang.'),
      ]),
    );
  }
}


// ---------- Widget Mimi di layar utama ----------
/// Isi widget: titipan berjadwal yang belum selesai (paling dekat dulu) dan jumlah yang belum selesai.
/// Widget menghitung sendiri mana yang telat, berikutnya, atau kosong, jadi tetap benar
/// walau aplikasi tidak dibuka.
Map<String, Object> homeWidgetData(List<Entry> entries, DateTime now) {
  final timed = entries.where((e) => !e.done && e.due != null).toList()..sort((a, b) => a.due!.compareTo(b.due!));
  // Yang sudah lewat lebih dari 2 hari tidak dianggap "kelewat" lagi di widget.
  final recent = timed.where((e) => e.due!.isAfter(now.subtract(const Duration(days: 2)))).take(12);
  return {
    'items': [
      for (final e in recent)
        {'title': e.title.length > 60 ? '${e.title.substring(0, 59)}…' : e.title, 'at': e.due!.millisecondsSinceEpoch, 'kind': e.kind},
    ],
    'open': entries.where((e) => !e.done && e.kind != 'Akun').length,
  };
}

Future<void> updateHomeWidget(List<Entry> entries) async {
  try {
    await reminderChannel.invokeMethod<void>('widget', jsonEncode(homeWidgetData(entries, DateTime.now())));
  } catch (_) {
    // Bukan Android, widget tidak terpasang, atau peluncur menolak: aplikasi tetap jalan.
  }
}
