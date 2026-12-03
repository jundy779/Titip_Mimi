// Rapor mingguan Mimi: ringkasan satu minggu (Senin sampai Minggu) dari catatan kemenangan
// dan agenda, ditampilkan sebagai kartu yang bisa dibagikan jadi gambar.
// Semua dihitung di HP dari data yang sudah ada; tidak ada data baru yang dikirim ke server.
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'entry.dart';
import 'harian.dart' show readWins;
import 'hp.dart' show inboxChannel;
import 'iqlima.dart' show WeekStats, praise, weekStart;
import 'sheet.dart';

const raporClosedKey = 'rapor_tutup';
const _days = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

class WeekReport {
  const WeekReport({
    required this.from,
    required this.to,
    required this.done,
    required this.small,
    required this.care,
    required this.agenda,
    required this.agendaDone,
    required this.busiest,
    required this.highlights,
  });
  final DateTime from, to;
  final int done, small, care, agenda, agendaDone;
  final String? busiest;
  final List<String> highlights;
  int get total => done + small + care;
  String get range {
    final last = to.subtract(const Duration(days: 1));
    return from.month == last.month
        ? '${from.day}–${last.day} ${_months[last.month - 1]} ${last.year}'
        : '${from.day} ${_months[from.month - 1]} – ${last.day} ${_months[last.month - 1]} ${last.year}';
  }

  String get cheer => praise(WeekStats(total, done, 0, small, care, highlights));
}

/// Minggu yang dirapor: Senin sampai Minggu. Pada hari Senin, rapor minggu lalu.
(DateTime, DateTime) reportRange(DateTime now) {
  final start = weekStart(now);
  if (now.weekday == DateTime.monday) return (start.subtract(const Duration(days: 7)), start);
  return (start, start.add(const Duration(days: 7)));
}

/// Kartu rapor muncul di Hari Ini dari Minggu siang sampai akhir Senin.
bool reportTime(DateTime now) => (now.weekday == DateTime.sunday && now.hour >= 12) || now.weekday == DateTime.monday;

WeekReport weekReport(List<Map<String, dynamic>> wins, List<Entry> entries, DateTime now) {
  final (from, to) = reportRange(now);
  bool inside(DateTime? t) => t != null && !t.isBefore(from) && t.isBefore(to);
  final week = [
    for (final w in wins)
      if (DateTime.tryParse('${w['at']}')?.toLocal() case final at? when inside(at)) (w, at),
  ];
  int count(bool Function(String kind) test) => week.where((x) => test('${x.$1['kind']}')).length;
  final agenda = entries.where((e) => e.kind == 'Agenda' && inside(e.time)).toList();
  final perDay = List.filled(7, 0);
  for (final x in week) {
    perDay[x.$2.weekday - 1]++;
  }
  for (final e in agenda) {
    perDay[e.time!.weekday - 1]++;
  }
  var best = -1;
  for (var i = 0; i < 7; i++) {
    if (perDay[i] > 0 && (best < 0 || perDay[i] > perDay[best])) best = i;
  }
  final mine = week.where((x) => x.$1['kind'] == 'win').map((x) => '${x.$1['text']}').toList();
  return WeekReport(
    from: from,
    to: to,
    done: count((k) => k == 'done' || k == 'task'),
    small: count((k) => k == 'win'),
    care: count((k) => k == 'care'),
    agenda: agenda.length,
    agendaDone: agenda.where((e) => e.done).length,
    busiest: best < 0 ? null : _days[best],
    highlights: mine.sublist(mine.length > 3 ? mine.length - 3 : 0).reversed.toList(),
  );
}

/// Kartu rapor. Warnanya tetap terang supaya gambar yang dibagikan selalu sama.
class RaporCard extends StatelessWidget {
  const RaporCard({super.key, required this.report});
  final WeekReport report;

  @override
  Widget build(BuildContext context) {
    const ink = Color(0xff402e39), soft = Color(0xff705965), accent = Color(0xff96395f);
    Widget stat(String number, String label) => Expanded(
          child: Container(
            padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 6),
            decoration: BoxDecoration(color: Colors.white.withValues(alpha: .72), borderRadius: BorderRadius.circular(18)),
            child: Column(children: [
              Text(number, style: const TextStyle(fontFamily: 'serif', fontSize: 28, fontWeight: FontWeight.w700, color: accent)),
              Text(label, textAlign: TextAlign.center, style: const TextStyle(fontSize: 12.5, color: soft, height: 1.2)),
            ]),
          ),
        );
    final r = report;
    return Container(
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 16),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(28),
        gradient: const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xfffbe3ea), Color(0xfffff1e3)]),
      ),
      child: DefaultTextStyle.merge(
        style: const TextStyle(color: ink, fontSize: 14.5, height: 1.35),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
          Row(children: [
            Image.asset('assets/mimi/v1/${r.total >= 5 ? 'celebrate' : 'welcome'}.webp', width: 64, height: 64, cacheWidth: 192, excludeFromSemantics: true),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const Text('Rapor Mimi', style: TextStyle(fontFamily: 'serif', fontSize: 24, fontWeight: FontWeight.w700, color: ink)),
                Text(r.range, style: const TextStyle(color: soft)),
              ]),
            ),
          ]),
          const SizedBox(height: 16),
          // Tiga kotak selalu sama tinggi walau labelnya dua baris.
          IntrinsicHeight(child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            stat('${r.done}', 'hal beres'),
            const SizedBox(width: 8),
            stat('${r.small}', 'kemenangan kecil'),
            const SizedBox(width: 8),
            stat('${r.care}', 'kali jaga diri'),
          ])),
          const SizedBox(height: 14),
          if (r.agenda > 0) Text('Agenda: ${r.agendaDone} dari ${r.agenda} ditandai selesai'),
          if (r.busiest != null) Text('Hari tersibuk: ${r.busiest}'),
          if (r.highlights.isNotEmpty) ...[
            const SizedBox(height: 10),
            const Text('Yang paling dibanggakan', style: TextStyle(fontWeight: FontWeight.w700)),
            for (final h in r.highlights) Text('·  $h', maxLines: 2, overflow: TextOverflow.ellipsis),
          ],
          const SizedBox(height: 12),
          Text(r.cheer, style: const TextStyle(fontStyle: FontStyle.italic, color: accent)),
          const SizedBox(height: 10),
          const Align(alignment: Alignment.centerRight, child: Text('Ruang Iqlima ♡', style: TextStyle(fontSize: 12, color: soft))),
        ]),
      ),
    );
  }
}

/// Lembar rapor dengan tombol bagikan sebagai gambar.
Future<void> openRapor(BuildContext context, SharedPreferences prefs, List<Entry> entries) {
  final report = weekReport(readWins(prefs), entries, DateTime.now());
  final frame = GlobalKey();
  return showMimiSheet(
    context: context,
    builder: (sheet) => SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        RepaintBoundary(key: frame, child: RaporCard(report: report)),
        const SizedBox(height: 14),
        FilledButton.icon(
          onPressed: () async {
            final note = ScaffoldMessenger.of(context);
            try {
              final boundary = frame.currentContext!.findRenderObject()! as RenderRepaintBoundary;
              final image = await boundary.toImage(pixelRatio: 3);
              final png = await image.toByteData(format: ui.ImageByteFormat.png);
              image.dispose();
              await inboxChannel.invokeMethod('shareImage', {'bytes': png!.buffer.asUint8List(), 'text': 'Rapor Mimi ${report.range} ♡'});
            } on Exception {
              note.showSnackBar(const SnackBar(content: Text('Gambarnya belum bisa dibagikan. Coba lagi, ya.')));
            }
          },
          icon: const Icon(Icons.ios_share),
          label: const Text('Bagikan sebagai gambar'),
        ),
        TextButton(
          onPressed: () async {
            await prefs.setString(raporClosedKey, report.from.toIso8601String());
            if (sheet.mounted) Navigator.pop(sheet);
          },
          child: const Text('Tutup rapor minggu ini'),
        ),
      ]),
    ),
  );
}

/// Pita kecil di Hari Ini saat rapor siap. Hilang setelah rapor minggu itu ditutup.
class RaporBanner extends StatelessWidget {
  const RaporBanner({super.key, required this.prefs, required this.onOpen, required this.now});
  final SharedPreferences prefs;
  final VoidCallback onOpen;
  final DateTime now;

  @override
  Widget build(BuildContext context) {
    if (!reportTime(now) || prefs.getString(raporClosedKey) == reportRange(now).$1.toIso8601String()) {
      return const SizedBox.shrink();
    }
    final colors = Theme.of(context).colorScheme;
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      color: colors.secondaryContainer,
      child: ListTile(
        leading: Image.asset('assets/mimi/v1/celebrate.webp', width: 40, height: 40, cacheWidth: 120, excludeFromSemantics: true),
        title: const Text('Rapor minggu ini sudah siap ♡'),
        trailing: const Icon(Icons.chevron_right),
        onTap: onOpen,
      ),
    );
  }
}
