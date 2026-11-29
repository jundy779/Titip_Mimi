import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'entry.dart';
import 'iqlima.dart';

const reminderChannel = MethodChannel('id.fusionify.titip_mimi/reminders');
const reminderPreference = 'device_reminders';
final reminderProblem = ValueNotifier<String?>(null);
Future<void> _pending = Future.value();

Future<void> syncDeviceReminders(SharedPreferences prefs, List<Entry> entries) {
  final operation = _pending.then((_) async {
    final enabled = prefs.getBool(reminderPreference) ?? false;
    final now = DateTime.now();
    // Agenda dan jaga diri (minum, makan, istirahat, tidur) dititipkan ke HP bersama,
    // diurutkan menurut waktu. iOS hanya menyimpan 64 notifikasi tertunda, jadi Mimi titip 60.
    final due = enabled
        ? reminderTimes(entries, readCareSettings(prefs.getString(careSettingsKey)), readQuiet(prefs.getString(quietKey)), now)
        : <String, DateTime>{};
    final soonest = due.entries.toList()..sort((a, b) => a.value.compareTo(b.value));
    await reminderChannel.invokeMethod<void>(enabled ? 'sync' : 'disable', {
      for (final e in soonest.take(60)) e.key: e.value.millisecondsSinceEpoch,
    });
    reminderProblem.value = null;
  });
  _pending = operation.catchError((Object _) {
    reminderProblem.value = 'Agenda tersimpan. Jadwal notifikasi belum diperbarui.';
  });
  return _pending;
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
Map<String, DateTime> reminderTimes(List<Entry> entries, Map<String, bool> care, ({int? start, int? end}) quiet, DateTime now) {
  DateTime shift(DateTime t) => inQuiet(t, quiet.start, quiet.end) ? quietEnds(t, quiet.end!) : t;
  return {
    for (final e in entries)
      if (!e.done && e.due?.isAfter(now) == true) e.id: shift(e.due!),
    for (final c in careSchedule(care, now).entries)
      if (!inQuiet(c.value, quiet.start, quiet.end)) c.key: c.value,
  };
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
        const Text('Mimi menitipkan hingga 60 pengingat terdekat (agenda dan jaga diri) ke HP, jadi tetap muncul walau aplikasi ditutup.'),
        Wrap(spacing: 8, children: [
          TextButton(onPressed: busy ? null : () => change(),
            child: Text(enabled ? 'Matikan pengingat HP' : 'Aktifkan pengingat HP')),
          TextButton(onPressed: busy || !enabled ? null : () => change(test: true),
            child: const Text('Coba notifikasi')),
        ]),
        ValueListenableBuilder<String?>(valueListenable: reminderProblem,
          builder: (_, problem, child) => Text(problem ?? message)),
      ],
    ));
  }
}
