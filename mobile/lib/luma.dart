// Acara Luma: link iCal pribadi dari Luma (Settings > Calendar Syncing) disimpan di server,
// server mengambilnya tiap 30 menit dan menjadikan acaranya Agenda. Link tidak pernah disimpan di HP
// dan tidak pernah dikirim balik oleh server. Pengingatnya malam sebelumnya 19.00 dan 2 jam sebelum mulai.
import 'dart:async';
import 'package:flutter/material.dart';
import 'entry.dart';
import 'server.dart';

bool isLuma(Entry e) => e.extra['source'] == 'luma';

/// Waktu pengingat acara Luma di HP. Aturannya sama dengan `occurrencesOf` di server.
Map<String, DateTime> lumaReminders(List<Entry> entries, DateTime now) {
  final out = <String, DateTime>{};
  for (final e in entries) {
    final start = e.time;
    if (!isLuma(e) || e.done || start == null) continue;
    final before = e.extra['allDay'] == true ? null : start.subtract(const Duration(hours: 2));
    final eve = DateTime(start.year, start.month, start.day - 1, 19);
    if ((before == null || eve.isBefore(before)) && eve.isAfter(now)) out['luma:${e.id}:eve'] = eve;
    if (before != null && before.isAfter(now)) out['luma:${e.id}:2h'] = before;
    // Tunda dari notifikasi web atau Telegram.
    if (e.snooze case final s? when s.isAfter(now) && s.isBefore(start.add(const Duration(hours: 1)))) out[e.id] = s;
  }
  return out;
}

const _days = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
String _two(int n) => n.toString().padLeft(2, '0');

/// "Sabtu, 5 Des, 19.00" dari jam dinding "2026-12-05T19:00". Sama dengan web.
String eventWhen(String time, {bool allDay = false}) {
  final t = DateTime.tryParse(time);
  if (t == null) return '';
  final day = '${_days[t.weekday - 1]}, ${t.day} ${_months[t.month - 1]}';
  return allDay ? '$day (seharian)' : '$day, ${_two(t.hour)}.${_two(t.minute)}';
}

/// Kalimat notifikasi Android: nama acara, jam, tempat.
Map<String, String> lumaLabels(List<Entry> entries) {
  final out = <String, String>{};
  for (final e in entries) {
    final t = e.time;
    if (!isLuma(e) || t == null) continue;
    final when = e.extra['allDay'] == true
        ? '${_days[t.weekday - 1]}, ${t.day} ${_months[t.month - 1]} (seharian)'
        : '${_days[t.weekday - 1]}, ${t.day} ${_months[t.month - 1]}, ${_two(t.hour)}.${_two(t.minute)}';
    final text = [e.title, when, if (e.place != null) 'Tempat: ${e.place}'].join('\n');
    out['luma:${e.id}:eve'] = text;
    out['luma:${e.id}:2h'] = text;
  }
  return out;
}

String lastCheckText(int? millis, DateTime now) {
  if (millis == null) return 'belum pernah';
  final t = DateTime.fromMillisecondsSinceEpoch(millis);
  final minutes = now.difference(t).inMinutes;
  if (minutes < 1) return 'barusan';
  if (minutes < 60) return '$minutes menit lalu';
  final sameDay = t.year == now.year && t.month == now.month && t.day == now.day;
  return sameDay ? 'jam ${_two(t.hour)}.${_two(t.minute)}' : '${t.day} ${_months[t.month - 1]}, ${_two(t.hour)}.${_two(t.minute)}';
}

class LumaSettings extends StatefulWidget {
  const LumaSettings({super.key, required this.sync, this.clock});
  final MimiSync sync;
  final DateTime Function()? clock;
  @override
  State<LumaSettings> createState() => _LumaSettingsState();
}

class _LumaSettingsState extends State<LumaSettings> {
  final link = TextEditingController();
  Map<String, dynamic>? status;
  String note = '';
  bool busy = false;

  DateTime get now => (widget.clock ?? DateTime.now)();

  @override
  void initState() {
    super.initState();
    if (widget.sync.signedIn) load();
  }

  @override
  void dispose() {
    link.dispose();
    super.dispose();
  }

  Future<void> load() => run(() => widget.sync.call('/v1/luma'));

  Future<void> run(Future<Map<String, dynamic>> Function() action, {String done = ''}) async {
    setState(() { busy = true; note = ''; });
    try {
      status = await action();
      note = done;
      // Agenda baru dari Luma ditarik sekarang, tidak menunggu sinkron berikutnya.
      if (done.isNotEmpty) unawaited(widget.sync.sync());
    } on ApiError catch (e) {
      note = e.message;
    } catch (_) {
      note = 'Belum tersambung ke server. Cek internet, lalu coba lagi, ya.';
    }
    if (mounted) setState(() => busy = false);
  }

  Future<void> connect() async {
    final url = link.text.trim();
    if (url.isEmpty) {
      setState(() => note = 'Tempel link kalender dari Luma dulu, ya.');
      return;
    }
    await run(() => widget.sync.call('/v1/luma/connect', {'url': url}), done: 'Tersambung ♡ Acara Luma-mu sudah masuk Agenda.');
    if (status?['connected'] == true) link.clear();
  }

  Future<void> disconnect() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Putuskan Luma?'),
        content: const Text('Link kalendernya dihapus dari server. Agenda dari Luma yang belum lewat ikut dihapus. Acara di Luma sendiri tidak berubah.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Batal')),
          FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Putuskan')),
        ],
      ),
    );
    if (ok == true) await run(() => widget.sync.call('/v1/luma/disconnect', {}), done: 'Luma sudah diputus.');
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    if (!widget.sync.signedIn) {
      return const Text('Sambungkan akun di Profil dulu, ya. Link Luma disimpan di server supaya web dan HP sama-sama dapat acaranya.');
    }
    final s = status;
    final connected = s?['connected'] == true;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text('Acara yang kamu daftar di Luma otomatis masuk Agenda. Mimi ingetin malam sebelumnya jam 19.00 dan 2 jam sebelum mulai.', style: text.bodyMedium),
      const SizedBox(height: 12),
      if (s == null && busy) const LinearProgressIndicator(),
      if (connected) ...[
        ListTile(
          contentPadding: EdgeInsets.zero,
          leading: const Icon(Icons.event_available_outlined),
          title: const Text('Tersambung'),
          subtitle: Text('${s!['upcoming'] ?? 0} acara mendatang · dicek ${lastCheckText(s['lastOkAt'] as int?, now)}'),
        ),
        if ((s['message'] as String? ?? '').isNotEmpty)
          Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(s['message'] as String, style: TextStyle(color: Theme.of(context).colorScheme.error))),
        Wrap(spacing: 8, runSpacing: 8, children: [
          FilledButton.tonal(onPressed: busy ? null : () => run(() => widget.sync.call('/v1/luma/refresh', {}), done: 'Sudah dicek ♡'), child: const Text('Cek sekarang')),
          TextButton(onPressed: busy ? null : disconnect, child: const Text('Putuskan')),
        ]),
        const SizedBox(height: 8),
        Text('Terbaca dari Luma', style: text.titleSmall),
        if ((s['events'] as List? ?? const []).isEmpty)
          const Text('Belum ada acara di link ini dalam 30 hari terakhir atau yang akan datang.')
        else
          for (final e in (s['events'] as List).whereType<Map>())
            Opacity(
              opacity: e['past'] == true ? .7 : 1,
              child: ListTile(
                contentPadding: EdgeInsets.zero,
                dense: true,
                title: Text('${e['title'] ?? ''}'),
                subtitle: Text([
                  eventWhen('${e['time'] ?? ''}', allDay: e['allDay'] == true),
                  if (e['place'] is String) '${e['place']}',
                ].join('\n')),
                trailing: e['past'] == true ? const Chip(label: Text('sudah lewat'), visualDensity: VisualDensity.compact) : null,
              ),
            ),
        if ((s['events'] as List? ?? const []).whereType<Map>().any((e) => e['past'] == true))
          Text('Acara yang sudah lewat hanya ditampilkan di sini, tidak dimasukkan ke Agenda.', style: text.bodySmall),
        const SizedBox(height: 8),
        Text('Mau ganti link? Tempel link baru di bawah.', style: text.bodySmall),
      ] else if (s != null) ...[
        Text('Cara ambil link-nya:', style: text.titleSmall),
        const SizedBox(height: 4),
        const Text('1. Buka luma.com dan masuk.\n2. Buka Settings, cari Calendar Syncing.\n3. Pilih Add iCal Subscription, lalu salin link-nya.\n4. Tempel di bawah.'),
        const SizedBox(height: 8),
        Text('Link ini seperti kunci daftar acaramu. Jangan dibagikan ke siapa pun. Mimi hanya menyimpannya di server dan tidak menampilkannya lagi.', style: text.bodySmall),
      ],
      if (s != null) ...[
        const SizedBox(height: 8),
        TextField(
          controller: link,
          enabled: !busy,
          keyboardType: TextInputType.url,
          autocorrect: false,
          decoration: const InputDecoration(labelText: 'Link kalender Luma', hintText: 'webcal://… atau https://…', border: OutlineInputBorder()),
          onSubmitted: (_) => connect(),
        ),
        const SizedBox(height: 8),
        FilledButton(onPressed: busy ? null : connect, child: Text(connected ? 'Ganti link' : 'Sambungkan')),
      ],
      if (note.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text(note)),
    ]);
  }
}
