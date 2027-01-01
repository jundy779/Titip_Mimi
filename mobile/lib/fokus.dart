import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'entry.dart';
import 'jurnal.dart';

const focusLengths = [15, 25, 45];

class MimiTimer {
  const MimiTimer({this.mode = 'idle', this.minutes = 45, this.at = 0, this.left = 0, this.paused = false});
  final String mode;
  final int minutes, at, left;
  final bool paused;

  static MimiTimer read(String? raw) {
    try {
      final s = jsonDecode(raw ?? 'null');
      if (s is Map && s['minutes'] is int && s['at'] is int && s['left'] is int && s['paused'] is bool &&
          (s['mode'] == 'rest' ? s['minutes'] == 5 : ['idle', 'focus'].contains(s['mode']) && focusLengths.contains(s['minutes'])) &&
          s['at'] > 0 && s['left'] <= s['minutes'] * 60000 &&
          (s['mode'] == 'idle' ? s['left'] == 0 && !s['paused'] : s['left'] > 0)) {
        return MimiTimer(mode: s['mode'], minutes: s['minutes'], at: s['at'], left: s['left'], paused: s['paused']);
      }
    } on FormatException {
      // Do not block the dashboard on unreadable local data.
    }
    return const MimiTimer();
  }

  String encode() => jsonEncode({'mode': mode, 'minutes': minutes, 'at': at, 'left': left, 'paused': paused});
  int remaining(int now) => paused ? left : (left - (now - at)).clamp(0, left).toInt();

  MimiTimer act(String action, int length, int now) {
    final ms = remaining(now);
    if (action == 'reset') return MimiTimer(at: now);
    if (action == 'toggle' && ms > 0) return MimiTimer(mode: mode, minutes: minutes, at: now, left: ms, paused: !paused);
    if (ms > 0) return this;
    if (action == 'rest' && mode == 'focus') return MimiTimer(mode: 'rest', minutes: 5, at: now, left: 300000);
    if (action == 'start' && focusLengths.contains(length)) return MimiTimer(mode: 'focus', minutes: length, at: now, left: length * 60000);
    return this;
  }
}

String _two(int n) => n.toString().padLeft(2, '0');
String _when(Entry e) {
  final t = e.time!.toLocal();
  return e.extra['allDay'] == true ? 'Seharian' : '${_two(t.hour)}.${_two(t.minute)}';
}

class DayPlan {
  DayPlan(List<Entry> entries, DateTime now, bool tomorrow) {
    final day = DateTime(now.year, now.month, now.day + (tomorrow ? 1 : 0));
    final start = DateTime(now.year, now.month, now.day, now.hour, now.minute);
    for (final entry in entries) {
      final t = entry.time?.toLocal();
      if (t == null || entry.done || !DateUtils.isSameDay(day, t)) continue;
      if (entry.extra['allDay'] != true) {
        if (!tomorrow && t.isBefore(start)) continue;
        final label = _when(entry);
        counts[label] = (counts[label] ?? 0) + 1;
        if (!tomorrow) {
          final diff = t.isBefore(now) ? 0 : t.difference(now).inMinutes;
          if (gap == null || gap! > diff) {
            gap = diff;
            nextTime = label;
          }
        }
      }
      rows.add(entry);
    }
    rows.sort((a,b) {
      final allA = a.extra['allDay'] == true, allB = b.extra['allDay'] == true;
      if (allA != allB) return allA ? -1 : 1;
      return a.time!.compareTo(b.time!);
    });
    for (final n in focusLengths) {
      if (gap != null && n + 5 <= gap!) suggestion = n;
    }
  }
  final rows = <Entry>[];
  final counts = <String,int>{};
  int? gap, suggestion;
  String? nextTime;
}

class PlanCard extends StatelessWidget {
  const PlanCard({super.key, required this.plan, required this.tomorrow, required this.go});
  final DayPlan plan;
  final bool tomorrow;
  final VoidCallback go;
  @override
  Widget build(BuildContext context) {
    final n = plan.rows.length;
    final text = n == 0 ? (tomorrow ? 'Besok belum ada agenda. Waktunya santai, Qia.' : 'Tidak ada agenda lagi hari ini.') :
      tomorrow ? 'Besok ada $n agenda. Siapkan yang perlu dibawa dari sekarang, ya.' :
      plan.gap == null ? 'Tinggal agenda seharian.' : plan.gap == 0 ? 'Ada agenda yang mulai sekarang.' :
      'Agenda berikutnya pukul ${plan.nextTime}.${plan.suggestion == null ? "" : " Bisa fokus ${plan.suggestion} menit dan sisakan waktu untuk bersiap."}';
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(tomorrow ? 'Persiapan besok' : 'Agenda pintar', style: Theme.of(context).textTheme.titleLarge),
      const SizedBox(height: 12),
      Text(text),
      for (final e in plan.rows) ...[
        const Divider(height: 24),
        Text(_when(e), style: TextStyle(color: Theme.of(context).colorScheme.primary)),
        Text(e.title),
        if ((plan.counts[_when(e)] ?? 0) > 1) const Text('Jam mulai sama'),
      ],
      const SizedBox(height: 18),
      FilledButton(onPressed: go, child: Text(tomorrow ? 'Cek barang bawaan' : 'Buka fokus')),
    ]);
  }
}

class FocusCard extends StatefulWidget {
  const FocusCard({super.key, required this.prefs, required this.sync, required this.entries, this.initial = 45});
  final SharedPreferences prefs;
  final VoidCallback sync;
  final List<Entry> entries;
  final int initial;
  @override
  State<FocusCard> createState() => _FocusCardState();
}

class _FocusCardState extends State<FocusCard> with WidgetsBindingObserver {
  late final String keyName;
  late int minutes;
  Timer? clock;
  bool saving = false, failed = false, visible = true;
  MimiTimer get session => MimiTimer.read(widget.prefs.getString(keyName));

  @override
  void initState() {
    super.initState();
    keyName = profileField(widget.prefs, focusKey);
    minutes = widget.initial;
    WidgetsBinding.instance.addObserver(this);
    journalRevision.addListener(refresh);
    wake();
    widget.sync();
  }

  @override
  void dispose() {
    clock?.cancel();
    journalRevision.removeListener(refresh);
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    visible = state == AppLifecycleState.resumed;
    if (visible) widget.sync();
    refresh();
  }

  void wake() {
    clock?.cancel();
    final s = session;
    final ms = s.remaining(DateTime.now().millisecondsSinceEpoch);
    if (visible && s.mode == 'idle') {
      clock = Timer(const Duration(minutes: 1), refresh);
    } else if (visible && !s.paused && ms > 0) {
      clock = Timer(Duration(milliseconds: (ms-1) % 1000 + 1), refresh);
    }
  }

  void refresh() {
    if (!mounted) return;
    wake();
    setState(() {});
  }

  Future<void> act(MimiTimer shown, String action) async {
    if (saving || profileField(widget.prefs, focusKey) != keyName) return;
    if (session.at != shown.at) {
      refresh();
      return;
    }
    final next = shown.act(action, minutes, DateTime.now().millisecondsSinceEpoch);
    if (identical(next, shown)) { refresh(); return; }
    setState(() { saving = true; });
    try {
      failed = !await widget.prefs.setString(keyName, next.encode());
      if (!failed && mounted) widget.sync();
    } catch (_) {
      failed = true;
    } finally {
      saving = false;
      refresh();
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = session;
    final now = DateTime.now();
    final idle = s.mode == 'idle', rest = s.mode == 'rest';
    final ms = idle ? minutes*60000 : s.remaining(now.millisecondsSinceEpoch);
    final finished = ms == 0;
    final seconds = (ms+999) ~/ 1000;
    final pose = finished ? 'done' : idle || s.paused || rest ? 'write' : 'sleep';
    final action = idle ? 'start' : finished ? (rest ? 'reset' : 'rest') : 'toggle';
    final title = idle ? 'Mulai fokus' : finished ? (rest ? 'Pilih sesi baru' : 'Istirahat 5 menit') : s.paused ? 'Lanjutkan' : 'Jeda';
    final message = idle ? 'Mau fokus berapa lama, Qia?' : finished ?
      (rest ? 'Istirahat selesai. Lanjut kalau sudah siap, ya.' : 'Selesai, Qia! Yuk, regangkan badan sebentar.') :
      s.paused ? 'Mimi tunggu di sini, ya.' : rest ? 'Minum dulu, yuk. Mata juga perlu jeda.' : 'Qia fokus dulu, Mimi tidur di sini.';
    final plan = idle ? DayPlan(widget.entries, now, false) : null;
    final gap = plan?.gap;
    return Column(mainAxisSize: MainAxisSize.min, children: [
      Text('Fokus bersama Mimi', style: Theme.of(context).textTheme.titleLarge),
      const SizedBox(height: 10),
      SizedBox(width: 210, height: 128, child: Stack(children: [
        const Positioned(bottom: 4, left: 0, child: SizedBox(width: 112, height: 81, child: CustomPaint(painter: _Laptop()))),
        if (pose == 'sleep') Positioned(right: 10, top: 0, child: Text('z Z', style: TextStyle(
          fontFamily: 'serif', fontSize: 20, color: Theme.of(context).colorScheme.primary))),
        Positioned(right: 0, bottom: 0, child: Image.asset('assets/mimi/v1/$pose.webp', width: 125, height: 125, cacheWidth: 320, excludeFromSemantics: true)),
      ])),
      Semantics(liveRegion: true, child: Text(message, textAlign: TextAlign.center)),
      FittedBox(fit: BoxFit.scaleDown, child: Text('${_two(seconds ~/ 60)}:${_two(seconds % 60)}',
          style: const TextStyle(fontSize: 56, fontWeight: FontWeight.w600))),
      LinearProgressIndicator(value: idle ? 0 : 1-ms/(s.minutes*60000), semanticsLabel: 'Kemajuan sesi'),
      const SizedBox(height: 16),
      if (idle) Wrap(spacing: 8, children: [
        for (final n in focusLengths) ChoiceChip(label: Text('$n menit'), showCheckmark: false, selected: minutes == n,
          onSelected: (_) => setState(() { minutes = n; })),
      ]),
      if (!finished) Padding(padding: const EdgeInsets.symmetric(vertical: 10),
        child: Text(idle && gap != null && minutes >= gap ? 'Ada agenda pukul ${plan?.nextTime}. Sesi ini bisa bertabrakan.' :
          idle ? 'Mimi mengingatkan di sini saat waktu habis.' :
          s.paused ? 'Waktu berhenti sampai kamu lanjutkan.' : 'Boleh tutup panel ini. Timer tetap berjalan.', textAlign: TextAlign.center)),
      Wrap(spacing: 10, children: [
        FilledButton(onPressed: saving ? null : () => act(s, action), child: Text(title)),
        if (!idle && !(finished && rest))
          OutlinedButton(onPressed: saving ? null : () => act(s, 'reset'), child: Text(finished ? 'Selesai' : 'Akhiri')),
      ]),
      if (failed) const Text('Timer belum tersimpan. Cek ruang penyimpanan, lalu coba lagi.'),
    ]);
  }
}

// Same small rose laptop as the web illustration. No animation loop.
class _Laptop extends CustomPainter {
  const _Laptop();

  @override
  void paint(Canvas canvas, Size size) {
    canvas.scale(size.width / 125, size.height / 90);
    final lid = Path()
      ..moveTo(11, 14)..quadraticBezierTo(10, 9, 15, 9)..lineTo(90, 9)
      ..quadraticBezierTo(95, 9, 96, 14)..lineTo(104, 74)..lineTo(21, 74)..close();
    final base = Path()..moveTo(20, 73)..lineTo(120, 73)..lineTo(117, 79)..lineTo(21, 79)..close();
    final heart = Path()..moveTo(55, 50)..cubicTo(30, 34, 50, 28, 55, 37)..cubicTo(62, 28, 77, 37, 55, 50)..close();
    final outline = Paint()..style = PaintingStyle.stroke..strokeWidth = 2..color = const Color(0xff955966);
    canvas.drawPath(lid, Paint()..color = const Color(0xffe7b7bb));
    canvas.drawPath(lid, outline);
    canvas.drawPath(base, Paint()..color = const Color(0xfff7d7c6));
    canvas.drawPath(base, outline);
    canvas.drawPath(heart, Paint()..color = const Color(0xfffff4e6));
  }

  @override
  bool shouldRepaint(_Laptop oldDelegate) => false;
}
