// Kalender tersambung: Luma, Google Kalender, Outlook, Kalender Apple. Sama dengan web (mimi-calendars.js).
// Link iCal rahasia dikirim sekali ke server; server mengambilnya tiap 30 menit dan menjadikan acaranya Agenda.
// Link tidak pernah disimpan di HP dan tidak pernah dikirim balik oleh server.
// Acara Luma diingatkan berkali-kali mulai 28 jam sebelumnya (aturannya sama dengan `occurrencesOf` di server).
import 'dart:async';
import 'package:flutter/material.dart';
import 'entry.dart';
import 'iqlima.dart' show inQuiet;
import 'server.dart';

bool isLuma(Entry e) => e.extra['source'] == 'luma';

/// Sampul acara dari kalender tersambung (hanya CDN gambar Luma). Tidak ada atau gagal dimuat: tidak tampil.
Widget? coverImage(Entry e, double size) {
  final url = e.extra['image'];
  if (url is! String || !url.startsWith('https://images.lumacdn.com/')) return null;
  return ClipRRect(
    borderRadius: BorderRadius.circular(size / 5),
    child: Image.network(url, width: size, height: size, fit: BoxFit.cover,
        semanticLabel: 'Sampul acara', errorBuilder: (_, _, _) => const SizedBox.shrink()),
  );
}

/// 28 jam, 24 jam, 6 jam, 2 jam, 30 menit sebelum mulai. Acara seharian: malam sebelumnya 19.00 dan pagi 07.00.
const lumaSeries = [('h28', Duration(hours: 28)), ('h24', Duration(hours: 24)), ('h6', Duration(hours: 6)), ('h2', Duration(hours: 2)), ('m30', Duration(minutes: 30))];

/// Waktu pengingat acara Luma di HP. Yang jatuh di jam tenang dilewati (bukan ditunda), karena masih ada pengingat lain.
Map<String, DateTime> lumaReminders(List<Entry> entries, DateTime now, [({int? start, int? end}) quiet = (start: null, end: null)]) {
  final out = <String, DateTime>{};
  for (final e in entries) {
    final start = e.time;
    if (!isLuma(e) || e.done || start == null) continue;
    final times = e.extra['allDay'] == true
        ? [('eve', DateTime(start.year, start.month, start.day - 1, 19)), ('morning', DateTime(start.year, start.month, start.day, 7))]
        : [for (final (lead, before) in lumaSeries) (lead, start.subtract(before))];
    for (final (lead, at) in times) {
      if (at.isAfter(now) && !inQuiet(at, quiet.start, quiet.end)) out['luma:${e.id}:$lead'] = at;
    }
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

/// Kalimat pembuka sesuai jarak ke acara. Sama dengan `leadText` di server.
String lumaLead(String lead, DateTime event, DateTime at, {bool allDay = false}) {
  if (lead == 'h2') return 'Dua jam lagi acaranya mulai, siap-siap ya ♡';
  if (lead == 'm30') return '30 menit lagi acaranya mulai, yuk berangkat ♡';
  final days = (DateTime.utc(event.year, event.month, event.day).difference(DateTime.utc(at.year, at.month, at.day)).inHours / 24).round();
  final when = days <= 0 ? 'Nanti' : days == 1 ? 'Besok' : days == 2 ? 'Lusa' : '$days hari lagi';
  return allDay ? '$when ada acara seharian, jangan lupa ya ♡' : '$when jam ${_two(event.hour)}.${_two(event.minute)} ada acara, jangan lupa ya ♡';
}

/// Kalimat notifikasi Android. Baris pertama jadi judul notifikasi, sisanya isi: nama acara, jam, tempat.
Map<String, String> lumaLabels(List<Entry> entries) {
  final out = <String, String>{};
  for (final e in entries) {
    final t = e.time;
    if (!isLuma(e) || t == null) continue;
    final allDay = e.extra['allDay'] == true;
    final body = [e.title, eventWhen(t.toIso8601String().substring(0, 16), allDay: allDay), if (e.place != null) 'Tempat: ${e.place}'].join('\n');
    final times = allDay
        ? [('eve', DateTime(t.year, t.month, t.day - 1, 19)), ('morning', DateTime(t.year, t.month, t.day, 7))]
        : [for (final (lead, before) in lumaSeries) (lead, t.subtract(before))];
    for (final (lead, at) in times) {
      out['luma:${e.id}:$lead'] = '${lumaLead(lead, t, at, allDay: allDay)}\n$body';
    }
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

/// Cara mengambil link iCal di tiap penyedia. Sama dengan web.
const providerGuides = <String, (String, List<String>, String)>{
  'luma': ('Luma', ['Buka luma.com, lalu Pengaturan (Settings).', 'Cari Sinkronisasi Kalender, pilih Tambahkan Langganan iCal.', 'Salin link-nya, tempel di bawah.'],
      'Acara yang kamu daftar diingatkan mulai 28 jam sebelumnya, sampai 5 kali.'),
  'google': ('Google Kalender', ['Buka calendar.google.com di laptop atau browser HP (mode desktop).', 'Arahkan ke kalendermu, pilih titik tiga, lalu Setelan dan berbagi.', 'Di bagian Integrasikan kalender, salin Alamat rahasia dalam format iCal.'],
      'Pakai alamat rahasia, bukan alamat publik. Kalau link-nya pernah tersebar, tekan Setel ulang di Google lalu tempel link barunya.'),
  'outlook': ('Outlook', ['Buka outlook.com, lalu Setelan, Kalender, Kalender bersama.', 'Di Terbitkan kalender, pilih kalendermu dan Dapat melihat semua detail, lalu Terbitkan.', 'Salin link ICS, tempel di bawah.'],
      'Kalender yang diterbitkan bisa dibaca siapa pun yang memegang link-nya. Jangan dibagikan.'),
  'apple': ('Kalender Apple', ['Buka icloud.com/calendar atau app Kalender di iPhone.', 'Pilih info (i) di kalendermu, nyalakan Kalender Publik.', 'Salin link-nya (diawali webcal://), tempel di bawah.'],
      'Kalender publik bisa dibaca siapa pun yang memegang link-nya. Jangan dibagikan.'),
};

class CalendarSettings extends StatefulWidget {
  const CalendarSettings({super.key, required this.sync, this.clock});
  final MimiSync sync;
  final DateTime Function()? clock;
  @override
  State<CalendarSettings> createState() => _CalendarSettingsState();
}

class _CalendarSettingsState extends State<CalendarSettings> {
  final link = TextEditingController();
  List<Map<String, dynamic>>? feeds;
  String note = '', guide = 'luma';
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

  Future<void> load() async {
    setState(() => busy = true);
    try {
      final res = await widget.sync.call('/v1/calendars');
      feeds = [for (final f in (res['feeds'] as List? ?? const []).whereType<Map>()) f.cast<String, dynamic>()];
    } on ApiError catch (e) {
      note = e.message;
    } catch (_) {
      note = 'Belum tersambung ke server. Cek internet, lalu coba lagi, ya.';
    }
    if (mounted) setState(() => busy = false);
  }

  Future<bool> run(Future<Map<String, dynamic>> Function() action, String done) async {
    setState(() { busy = true; note = ''; });
    var ok = false;
    try {
      await action();
      note = done;
      ok = true;
      // Agenda baru ditarik sekarang, tidak menunggu sinkron berikutnya.
      unawaited(widget.sync.sync());
    } on ApiError catch (e) {
      note = e.message;
    } catch (_) {
      note = 'Belum tersambung ke server. Cek internet, lalu coba lagi, ya.';
    }
    if (mounted) setState(() => busy = false);
    if (ok) await load();
    return ok;
  }

  Future<void> connect() async {
    final url = link.text.trim();
    if (url.isEmpty) {
      setState(() => note = 'Tempel link kalendernya dulu, ya.');
      return;
    }
    if (await run(() => widget.sync.call('/v1/calendars/connect', {'url': url}), 'Tersambung ♡ Acaranya sudah masuk Agenda.')) link.clear();
  }

  Future<void> disconnect(Map<String, dynamic> f) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text('Putuskan ${f['provider']}?'),
        content: const Text('Link kalendernya dihapus dari server. Agenda dari kalender ini yang belum lewat ikut dihapus. Kalender aslinya tidak berubah.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Batal')),
          FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Putuskan')),
        ],
      ),
    );
    if (ok == true) await run(() => widget.sync.call('/v1/calendars/${f['id']}/disconnect', {}), 'Kalender sudah diputus.');
  }

  Widget feedCard(Map<String, dynamic> f) {
    final text = Theme.of(context).textTheme;
    final events = (f['events'] as List? ?? const []).whereType<Map>().toList();
    final name = '${f['name'] ?? ''}';
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 8, 8),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.event_available_outlined),
            title: Text(name.isNotEmpty && name != f['provider'] ? '${f['provider']} · $name' : '${f['provider']}'),
            subtitle: Text('${f['upcoming'] ?? 0} acara mendatang · dicek ${lastCheckText(f['lastOkAt'] as int?, now)}'),
          ),
          if ((f['message'] as String? ?? '').isNotEmpty)
            Text(f['message'] as String, style: TextStyle(color: Theme.of(context).colorScheme.error)),
          if (events.isEmpty)
            Text('Belum ada acara 30 hari terakhir atau yang akan datang.', style: text.bodySmall)
          else
            ExpansionTile(
              tilePadding: EdgeInsets.zero,
              title: Text('Lihat acara yang terbaca (${events.length})'),
              children: [
                for (final e in events)
                  Opacity(
                    opacity: e['past'] == true ? .7 : 1,
                    child: ListTile(
                      contentPadding: EdgeInsets.zero,
                      dense: true,
                      title: Text('${e['title'] ?? ''}'),
                      subtitle: Text([eventWhen('${e['time'] ?? ''}', allDay: e['allDay'] == true), if (e['place'] is String) '${e['place']}'].join('\n')),
                      trailing: e['past'] == true ? const Chip(label: Text('sudah lewat'), visualDensity: VisualDensity.compact) : null,
                    ),
                  ),
                if (events.any((e) => e['past'] == true))
                  Text('Acara yang sudah lewat hanya ditampilkan di sini, tidak dimasukkan ke Agenda.', style: text.bodySmall),
              ],
            ),
          Wrap(spacing: 8, children: [
            TextButton(onPressed: busy ? null : () => run(() => widget.sync.call('/v1/calendars/${f['id']}/refresh', {}), 'Sudah dicek ♡'), child: const Text('Cek sekarang')),
            TextButton(onPressed: busy ? null : () => disconnect(f), child: const Text('Putuskan')),
          ]),
        ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    if (!widget.sync.signedIn) {
      return const Text('Sambungkan akun di Profil dulu, ya. Link kalender disimpan di server supaya web dan HP sama-sama dapat acaranya.');
    }
    final g = providerGuides[guide]!;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text('Sambungkan sekali, acaranya masuk Agenda sendiri dan selalu terbarui. Acara kalender biasa diingatkan pas jamnya; acara Luma mulai 28 jam sebelumnya.', style: text.bodyMedium),
      const SizedBox(height: 12),
      if (feeds == null && busy) const LinearProgressIndicator(),
      for (final f in feeds ?? const <Map<String, dynamic>>[]) feedCard(f),
      if (feeds != null) ...[
        Text('Sambungkan kalender', style: text.titleSmall),
        const SizedBox(height: 8),
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final entry in providerGuides.entries)
            ChoiceChip(label: Text(entry.value.$1), selected: guide == entry.key, onSelected: (_) => setState(() => guide = entry.key)),
        ]),
        const SizedBox(height: 8),
        for (final (i, step) in g.$2.indexed) Text('${i + 1}. $step'),
        const SizedBox(height: 4),
        Text(g.$3, style: text.bodySmall),
        const SizedBox(height: 12),
        TextField(
          controller: link,
          enabled: !busy,
          keyboardType: TextInputType.url,
          autocorrect: false,
          decoration: const InputDecoration(labelText: 'Link kalender', hintText: 'webcal://… atau https://…', border: OutlineInputBorder()),
          onSubmitted: (_) => connect(),
        ),
        const SizedBox(height: 8),
        FilledButton(onPressed: busy ? null : connect, child: const Text('Sambungkan')),
        const SizedBox(height: 8),
        Text('Link ini seperti kunci kalendermu. Mimi hanya menyimpannya di server, tidak menampilkannya lagi, dan mengecek tiap 30 menit.', style: text.bodySmall),
      ],
      if (note.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text(note)),
    ]);
  }
}
