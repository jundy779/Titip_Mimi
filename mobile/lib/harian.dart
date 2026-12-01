// Teman harian yang tadinya hanya ada di web (src/scripts/iqlima-ui.js): Cek sebelum keluar,
// Dinding bangga, Ruang lega, jam tenang, dan impor kartu akun dari CSV. Kunci penyimpanan
// dan bentuk datanya sama dengan web supaya mudah dibandingkan. Semuanya hanya di HP ini,
// kecuali jam tenang yang ikut ke server bila akun tersambung.
import 'dart:convert';
import 'package:flutter/material.dart';
import 'sheet.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'bantu.dart';
import 'device_reminders.dart' show quietKey, readQuiet;
import 'entry.dart';
import 'iqlima.dart';
import 'server.dart';
import 'teman.dart' show jundyWaKey, jundyIgKey, openLink;

const outKey = 'mimi-out-v1';
const legaKey = 'mimi-lega-v1';

// ---------- Catatan kemenangan (dipakai Dinding bangga) ----------
List<Map<String, dynamic>> readWins(SharedPreferences prefs) {
  try {
    return (jsonDecode(prefs.getString(winsKey) ?? '[]') as List)
        .whereType<Map>()
        .map((w) => Map<String, dynamic>.from(w))
        .toList();
  } catch (_) {
    return [];
  }
}

/// Catat satu hal yang beres. [ref] mencegah dobel (agenda yang sama dicentang dua kali).
Future<void> logWin(SharedPreferences prefs, String kind, String text, {String? ref}) async {
  final wins = readWins(prefs);
  if (ref != null && wins.any((w) => w['ref'] == ref)) return;
  wins.add({'kind': kind, if (ref != null) 'ref': ref, 'text': text, 'at': DateTime.now().toUtc().toIso8601String()});
  await prefs.setString(winsKey, jsonEncode(wins.length > 500 ? wins.sublist(wins.length - 500) : wins));
}

Future<void> unlogWin(SharedPreferences prefs, String ref) async {
  final wins = readWins(prefs)..removeWhere((w) => w['ref'] == ref);
  await prefs.setString(winsKey, jsonEncode(wins));
}

// ---------- Cek sebelum keluar ----------
class OutCard extends StatefulWidget {
  const OutCard({super.key, required this.prefs, required this.onAllPacked});
  final SharedPreferences prefs;
  final VoidCallback onAllPacked;
  @override
  State<OutCard> createState() => _OutCardState();
}

class _OutCardState extends State<OutCard> {
  final field = TextEditingController();
  List<String> items = [...defaultOut];
  List<String> checked = [];
  String day = '';

  @override
  void initState() {
    super.initState();
    try {
      final m = jsonDecode(widget.prefs.getString(outKey) ?? '{}') as Map;
      if (m['items'] is List) items = (m['items'] as List).map((v) => '$v').toList();
      if (m['checked'] is List) checked = (m['checked'] as List).map((v) => '$v').toList();
      day = '${m['day'] ?? ''}';
    } catch (_) {}
    fresh();
  }

  // Centang berlaku untuk hari ini saja. Besok mulai dari kosong lagi.
  void fresh() {
    final today = dayKeyOf(DateTime.now());
    if (day != today) {
      day = today;
      checked = [];
      save();
    }
  }

  void save() => widget.prefs.setString(outKey, jsonEncode({'items': items, 'day': day, 'checked': checked}));

  @override
  void dispose() {
    field.dispose();
    super.dispose();
  }

  void add() {
    final name = field.text.trim();
    field.clear();
    if (name.isEmpty || items.contains(name) || items.length >= 20) return;
    setState(() => items = [...items, name.length > 40 ? name.substring(0, 40) : name]);
    save();
  }

  @override
  Widget build(BuildContext context) {
    fresh();
    final all = items.isNotEmpty && items.every(checked.contains);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Cek sebelum keluar', style: Theme.of(context).textTheme.titleMedium),
          Text(all ? 'Semua sudah dibawa. Hati-hati di jalan ♡' : '${checked.where(items.contains).length} dari ${items.length} sudah dibawa'),
          for (final name in items)
            Row(children: [
              Expanded(
                child: CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  controlAffinity: ListTileControlAffinity.leading,
                  title: Text(name),
                  value: checked.contains(name),
                  onChanged: (on) {
                    setState(() => checked = on == true ? {...checked, name}.toList() : checked.where((n) => n != name).toList());
                    save();
                    if (on == true && items.every(checked.contains)) widget.onAllPacked();
                  },
                ),
              ),
              IconButton(
                tooltip: 'Hapus $name dari daftar',
                icon: const Icon(Icons.close),
                onPressed: () {
                  setState(() {
                    items = items.where((n) => n != name).toList();
                    checked = checked.where((n) => n != name).toList();
                  });
                  save();
                },
              ),
            ]),
          Row(children: [
            Expanded(
              child: TextField(
                controller: field,
                maxLength: 40,
                decoration: const InputDecoration(labelText: 'Tambah barang', hintText: 'Misalnya, payung', counterText: ''),
                onSubmitted: (_) => add(),
              ),
            ),
            IconButton(tooltip: 'Tambah barang', onPressed: add, icon: const Icon(Icons.add)),
          ]),
        ]),
      ),
    );
  }
}

// ---------- Dinding bangga ----------
class ProudCard extends StatefulWidget {
  const ProudCard({super.key, required this.prefs, required this.onWin});
  final SharedPreferences prefs;
  final VoidCallback onWin;
  @override
  State<ProudCard> createState() => _ProudCardState();
}

class _ProudCardState extends State<ProudCard> {
  final field = TextEditingController();

  @override
  void dispose() {
    field.dispose();
    super.dispose();
  }

  Future<void> add() async {
    final text = field.text.trim();
    if (text.isEmpty) return;
    await logWin(widget.prefs, 'win', text.length > 120 ? text.substring(0, 120) : text);
    field.clear();
    if (!mounted) return;
    setState(() {});
    widget.onWin();
  }

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final s = weekStats(readWins(widget.prefs), now);
    final leo = isLeoSeason(now);
    return Card(
      color: leo ? Theme.of(context).colorScheme.tertiaryContainer : null,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(leo ? 'Dinding bangga · musim Leo' : 'Dinding bangga', style: Theme.of(context).textTheme.titleMedium),
          Text(weekLine(s)),
          Text(praise(s)),
          for (final h in s.highlights) Text('• $h'),
          Row(children: [
            Expanded(
              child: TextField(
                controller: field,
                maxLength: 120,
                decoration: const InputDecoration(labelText: 'Kemenangan kecil hari ini', hintText: 'Misalnya, berani bilang tidak', counterText: ''),
                onSubmitted: (_) => add(),
              ),
            ),
            IconButton(tooltip: 'Catat kemenangan', onPressed: add, icon: const Icon(Icons.add)),
          ]),
        ]),
      ),
    );
  }
}

// ---------- Ruang lega ----------
Future<void> openLega(BuildContext context, SharedPreferences prefs, void Function(String kind) say) =>
    showMimiSheet<void>(
      context: context,
      useSafeArea: true,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => LegaSheet(prefs: prefs, say: say),
    );

class LegaSheet extends StatefulWidget {
  const LegaSheet({super.key, required this.prefs, required this.say});
  final SharedPreferences prefs;
  final void Function(String kind) say;
  @override
  State<LegaSheet> createState() => _LegaSheetState();
}

class _LegaSheetState extends State<LegaSheet> {
  final area = TextEditingController();
  String feeling = '';
  ({String text, String feeling, bool urgent})? reply;

  List<Map<String, dynamic>> get past {
    try {
      return (jsonDecode(widget.prefs.getString(legaKey) ?? '[]') as List).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
    } catch (_) {
      return [];
    }
  }

  @override
  void dispose() {
    area.dispose();
    super.dispose();
  }

  Future<void> save() async {
    final raw = area.text.trim();
    final text = raw.length > 4000 ? raw.substring(0, 4000) : raw;
    if (text.isEmpty && feeling.isEmpty) return;
    final all = [...past, {'at': DateTime.now().toUtc().toIso8601String(), 'feeling': feeling, 'text': text}];
    await widget.prefs.setString(legaKey, jsonEncode(all.length > 300 ? all.sublist(all.length - 300) : all));
    if (!mounted) return;
    setState(() {
      reply = (text: text, feeling: feeling, urgent: needsSupport(text));
      area.clear();
    });
    widget.say(feeling == 'senang' || feeling == 'lega' ? 'done' : 'pet');
  }

  Future<void> remove(Map<String, dynamic> entry) async {
    final sure = await showDialog<bool>(
      context: context,
      builder: (dialog) => AlertDialog(
        title: const Text('Hapus catatan ini dari HP?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(dialog, false), child: const Text('Batal')),
          TextButton(onPressed: () => Navigator.pop(dialog, true), child: const Text('Hapus')),
        ],
      ),
    );
    if (sure != true) return;
    await widget.prefs.setString(legaKey, jsonEncode(past.where((e) => e['at'] != entry['at']).toList()));
    if (mounted) setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final r = reply;
    final older = past.reversed.take(10).toList();
    final wa = widget.prefs.getString(jundyWaKey), ig = igLink(widget.prefs.getString(jundyIgKey));
    return SingleChildScrollView(
      padding: EdgeInsets.fromLTRB(24, 0, 24, 24 + MediaQuery.viewInsetsOf(context).bottom),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Ruang lega', style: Theme.of(context).textTheme.titleLarge),
        const Text(firstbornLine),
        const Text('Tulisan di sini hanya tersimpan di HP ini dan tidak ikut sinkron.'),
        const SizedBox(height: 8),
        Wrap(spacing: 6, runSpacing: 6, children: [
          for (final f in feelings.entries)
            ChoiceChip(label: Text(f.value.label), selected: feeling == f.key, onSelected: (_) => setState(() => feeling = f.key)),
        ]),
        TextField(
          controller: area,
          minLines: 3,
          maxLines: 8,
          decoration: const InputDecoration(labelText: 'Isi ruang lega', hintText: 'Lagi kepikiran apa? Tulis aja, ini cuma buat kamu.'),
        ),
        Align(
          alignment: Alignment.centerRight,
          child: Wrap(spacing: 8, children: [
            TextButton(onPressed: () => Navigator.pop(context), child: const Text('Tutup')),
            FilledButton(onPressed: save, child: const Text('Simpan untukku')),
          ]),
        ),
        if (r != null)
          Card(
            color: r.urgent ? Theme.of(context).colorScheme.errorContainer : null,
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(r.urgent ? supportText : (feelings[r.feeling] ?? feelings['lega']!).reply),
                if (r.urgent) ...[
                  TextButton(onPressed: () => openLink(context, supportPhone), child: const Text('Telepon 119 ekstensi 8')),
                  TextButton(onPressed: () => openLink(context, supportChat), child: const Text('Chat di healing119.id')),
                ],
                TextButton(
                  onPressed: () => openLink(context, waLink(wa, 'Jundy, aku lagi pengen cerita${r.text.isNotEmpty ? ':\n${r.text}' : '.'}')),
                  child: const Text('Ceritakan ke Jundy lewat WhatsApp'),
                ),
                if (ig.isNotEmpty)
                  TextButton(
                    onPressed: () async {
                      await Clipboard.setData(ClipboardData(text: r.text));
                      if (context.mounted) await openLink(context, ig);
                    },
                    child: const Text('Atau lewat DM Instagram'),
                  ),
              ]),
            ),
          ),
        if (older.isNotEmpty)
          ExpansionTile(
            tilePadding: EdgeInsets.zero,
            title: Text('Catatan sebelumnya (${past.length})'),
            children: [
              for (final e in older)
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text('${e['text'] ?? ''}'),
                  subtitle: Text([
                    if (DateTime.tryParse('${e['at']}') case final at?) MaterialLocalizations.of(context).formatMediumDate(at.toLocal()),
                    if (feelings[e['feeling']] case final f?) f.label,
                  ].join(' · ')),
                  trailing: TextButton(onPressed: () => remove(e), child: const Text('Hapus')),
                ),
            ],
          ),
      ]),
    );
  }
}

// ---------- Jam tenang ----------
String clockOf(int minutes) => '${(minutes ~/ 60).toString().padLeft(2, '0')}.${(minutes % 60).toString().padLeft(2, '0')}';

class QuietSettings extends StatefulWidget {
  const QuietSettings({super.key, required this.prefs, required this.sync, required this.changed});
  final SharedPreferences prefs;
  final MimiSync sync;
  final VoidCallback changed;
  @override
  State<QuietSettings> createState() => _QuietSettingsState();
}

class _QuietSettingsState extends State<QuietSettings> {
  String note = '';
  bool busy = false;

  @override
  void initState() {
    super.initState();
    if (widget.sync.signedIn) pull();
  }

  // Dengan akun, server yang menentukan (Telegram dan Web Push memakai nilai yang sama).
  Future<void> pull() async {
    try {
      final s = await widget.sync.call('/v1/telegram');
      final start = s['quietStart'], end = s['quietEnd'];
      final ({int? start, int? end}) q = start is int && end is int && start != end ? (start: start, end: end) : (start: null, end: null);
      await store(q);
    } on ApiError {
      // Tetap pakai yang tersimpan di HP.
    }
  }

  Future<void> store(({int? start, int? end}) q) async {
    await widget.prefs.setString(quietKey, jsonEncode({if (q.start != null) 'start': q.start, if (q.end != null) 'end': q.end}));
    widget.changed();
    if (mounted) setState(() {});
  }

  Future<void> change(({int? start, int? end}) q) async {
    setState(() { busy = true; note = ''; });
    await store(q);
    final on = q.start != null;
    note = on ? 'Jam tenang ${clockOf(q.start!)} sampai ${clockOf(q.end!)} ♡' : 'Jam tenang dimatikan.';
    if (widget.sync.signedIn) {
      try {
        await widget.sync.call('/v1/telegram/settings', {'quietStart': q.start, 'quietEnd': q.end});
      } on ApiError {
        note = '$note Di HP sudah berlaku, tapi belum tersimpan ke akun. Coba lagi nanti, ya.';
      }
    }
    if (mounted) setState(() => busy = false);
  }

  Future<void> pick(bool start, ({int? start, int? end}) q) async {
    final current = (start ? q.start : q.end)!;
    final t = await showTimePicker(context: context, initialTime: TimeOfDay(hour: current ~/ 60, minute: current % 60));
    if (t == null || !mounted) return;
    final m = t.hour * 60 + t.minute;
    final ({int? start, int? end}) next = start ? (start: m, end: q.end) : (start: q.start, end: m);
    if (next.start == next.end) {
      setState(() => note = 'Jam mulai dan selesai jangan sama, ya.');
      return;
    }
    await change(next);
  }

  @override
  Widget build(BuildContext context) {
    final q = readQuiet(widget.prefs.getString(quietKey));
    final on = q.start != null;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      SwitchListTile(
        contentPadding: EdgeInsets.zero,
        title: const Text('Jam tenang'),
        subtitle: Text(on
            ? 'Pengingat agenda di jam ${clockOf(q.start!)} sampai ${clockOf(q.end!)} ditahan sampai jam tenang selesai. Pengingat jaga diri di jam itu dilewati.'
            : 'Mati. Pengingat datang kapan pun waktunya.'),
        value: on,
        onChanged: busy ? null : (v) => change(v ? (start: 1320, end: 360) : (start: null, end: null)),
      ),
      if (on)
        Wrap(spacing: 8, children: [
          OutlinedButton(onPressed: busy ? null : () => pick(true, q), child: Text('Mulai ${clockOf(q.start!)}')),
          OutlinedButton(onPressed: busy ? null : () => pick(false, q), child: Text('Sampai ${clockOf(q.end!)}')),
        ]),
      if (widget.sync.signedIn) const Text('Ikut berlaku untuk Telegram dan notifikasi web.'),
      if (note.isNotEmpty) Text(note),
    ]);
  }
}

// ---------- Impor kartu akun dari CSV ----------
class AccountImport extends StatefulWidget {
  const AccountImport({super.key, required this.existing, required this.save});
  final List<Entry> existing;
  final Future<void> Function(List<Entry>) save;
  @override
  State<AccountImport> createState() => _AccountImportState();
}

class _AccountImportState extends State<AccountImport> {
  List<({String title, String identity})> cards = [];
  final chosen = <int>{};
  String message = '';
  bool busy = false;

  Future<void> pick() async {
    setState(() { cards = []; chosen.clear(); message = ''; });
    try {
      final text = await CaptureTools.instance.pickCsv();
      if (text == null || !mounted) return;
      final found = accountCards(text, [for (final e in widget.existing) if (e.kind == 'Akun') (e.title, e.body)]);
      setState(() {
        cards = found;
        message = found.isEmpty ? 'Tidak ada kartu baru dengan nama layanan dan username.' : 'Centang akun yang mau dititipkan.';
      });
    } on CsvTooBig {
      if (mounted) setState(() => message = 'Pilih CSV di bawah 5 MB, ya.');
    } catch (_) {
      if (mounted) setState(() => message = 'File belum bisa dibaca. Pilih CSV dengan kolom username dan name atau url.');
    }
  }

  Future<void> confirm() async {
    final now = DateTime.now();
    final at = now.toUtc().toIso8601String();
    final picked = [for (final i in chosen.toList()..sort()) cards[i]];
    final fresh = [
      for (var i = 0; i < picked.length; i++)
        Entry(
          id: '${now.microsecondsSinceEpoch}$i',
          kind: 'Akun',
          title: picked[i].title,
          body: picked[i].identity,
          method: 'Belum diisi',
          history: [{'label': 'Diimpor', 'at': at}],
        ),
    ];
    setState(() => busy = true);
    try {
      await widget.save(fresh);
      if (!mounted) return;
      setState(() { cards = []; chosen.clear(); busy = false; message = ''; });
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('${fresh.length} kartu akun sudah Mimi simpan.')));
    } catch (_) {
      if (mounted) setState(() { busy = false; message = 'Belum tersimpan. Coba lagi, ya.'; });
    }
  }

  @override
  Widget build(BuildContext context) => Card(
        child: ExpansionTile(
          title: const Text('Impor kartu akun'),
          childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
          expandedCrossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Pilih CSV ekspor kata sandi dari Chrome atau Edge. Mimi membaca file di HP ini dan hanya menyimpan nama layanan serta username yang kamu pilih. Setelah selesai, hapus file ekspornya karena bisa berisi kata sandi.'),
            TextButton.icon(onPressed: busy ? null : pick, icon: const Icon(Icons.upload_file), label: const Text('Pilih file CSV')),
            if (message.isNotEmpty) Text(message),
            for (var i = 0; i < cards.length; i++)
              CheckboxListTile(
                contentPadding: EdgeInsets.zero,
                controlAffinity: ListTileControlAffinity.leading,
                title: Text('${cards[i].title} · ${cards[i].identity}'),
                value: chosen.contains(i),
                onChanged: (on) => setState(() => on == true ? chosen.add(i) : chosen.remove(i)),
              ),
            if (cards.isNotEmpty)
              FilledButton(onPressed: busy || chosen.isEmpty ? null : confirm, child: const Text('Simpan pilihan')),
          ],
        ),
      );
}
