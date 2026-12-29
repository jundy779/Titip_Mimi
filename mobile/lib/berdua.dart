// Surat dari Jundy dan rencana berdua, lewat akun Mimi (aturan dan API yang sama dengan web).
// Yang dibagi dengan pasangan hanya surat dan rencana. Koleksi, akun, dan catatan tetap milik Iqlima.
import 'dart:async';
import 'package:flutter/material.dart';
import 'sheet.dart';
import 'package:flutter/services.dart';
import 'entry.dart';
import 'iqlima.dart';
import 'server.dart';
import 'teman.dart' show openLink;

class Letter {
  const Letter({required this.id, required this.body, required this.sticker, required this.at, required this.read, this.openAt, this.locked = false, this.surprise = false});
  factory Letter.fromJson(Map<String, dynamic> j) => Letter(
    id: '${j['id']}', body: '${j['body'] ?? ''}', sticker: '${j['sticker'] ?? '♡'}',
    at: DateTime.tryParse('${j['at']}')?.toLocal() ?? DateTime.now(), read: j['read'] == true,
    openAt: j['openAt'] == null ? null : DateTime.tryParse('${j['openAt']}')?.toLocal(),
    locked: j['locked'] == true, surprise: j['surprise'] == true,
  );
  final String id, body, sticker;
  final DateTime at;
  final bool read;
  /// Kapsul waktu: isinya baru dikirim server setelah [openAt].
  final DateTime? openAt;
  final bool locked, surprise;
  bool get capsule => openAt != null && !surprise;
}

DateTime surpriseTime(DateTime day, TimeOfDay time) =>
    DateTime.utc(day.year, day.month, day.day, time.hour, time.minute).subtract(const Duration(hours: 7));

const _monthNames = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
String capsuleDate(DateTime d) => '${d.day} ${_monthNames[d.month - 1]} ${d.year}';

/// "besok", "hari ini", atau "12 hari lagi" sampai kapsul boleh dibuka.
String capsuleLeft(DateTime openAt, DateTime now) {
  final days = DateUtils.dateOnly(openAt).difference(DateUtils.dateOnly(now)).inDays;
  return days <= 0 ? 'hari ini' : days == 1 ? 'besok' : '$days hari lagi';
}

/// Jam buka kapsul: pukul 07.00 pada tanggal yang dipilih.
DateTime capsuleOpenAt(DateTime day) => DateTime(day.year, day.month, day.day, 7);

class Plan {
  const Plan({required this.id, required this.title, this.note = '', this.place = '', this.time = '', this.done = false, this.updatedAt = 0, this.byMe = true, this.by = ''});
  factory Plan.fromJson(Map<String, dynamic> j) => Plan(
    id: '${j['id']}', title: '${j['title'] ?? ''}', note: '${j['note'] ?? ''}', place: '${j['place'] ?? ''}', time: '${j['time'] ?? ''}',
    done: j['done'] == true, updatedAt: (j['updatedAt'] as num?)?.toInt() ?? 0, byMe: j['byMe'] == true, by: '${j['by'] ?? ''}',
  );
  final String id, title, note, place, time, by;
  final bool done, byMe;
  final int updatedAt;
  Map<String, dynamic> toJson() => {'id': id, 'title': title, 'note': note, 'place': place, 'time': time, 'done': done, 'updatedAt': updatedAt};
}

/// Agenda pribadi dari rencana berdua (dipakai tombol "Ke agendaku").
Entry planToEntry(Plan p, String partner) => Entry(
  id: '${DateTime.now().microsecondsSinceEpoch}',
  kind: 'Agenda',
  title: p.title,
  body: [if (p.note.isNotEmpty) p.note, 'Rencana berdua dengan $partner ♡'].join('\n'),
  time: parseLocalTime(p.time),
  extra: {if (p.place.isNotEmpty) 'place': p.place},
);

class Partner extends ChangeNotifier {
  Partner(this.sync) {
    sync.addListener(_signedChanged);
    _signedChanged();
    // Surat dan rencana dari pasangan diambil ulang tiap menit selama akun tersambung.
    _timer = Timer.periodic(const Duration(seconds: 60), (_) { if (sync.signedIn) unawaited(refresh()); });
  }
  final MimiSync sync;
  Timer? _timer;
  @override
  void dispose() {
    _timer?.cancel();
    sync.removeListener(_signedChanged);
    super.dispose();
  }
  bool paired = false, loaded = false;
  String partnerName = '', note = '';
  int unread = 0;
  List<Letter> letters = [];
  List<Plan> plans = [];
  bool _wasSignedIn = false;

  String get firstName => partnerName.isEmpty ? 'pasanganmu' : partnerName.split(' ').first;

  void _signedChanged() {
    if (sync.signedIn != _wasSignedIn) {
      _wasSignedIn = sync.signedIn;
      if (sync.signedIn) { unawaited(refresh()); } else { paired = false; loaded = false; letters = []; plans = []; unread = 0; notifyListeners(); }
    }
  }

  Future<void> refresh() async {
    if (!sync.signedIn) return;
    try {
      final s = await sync.call('/v1/partner');
      paired = s['paired'] == true;
      partnerName = paired ? '${(s['partner'] as Map?)?['name'] ?? ''}' : '';
      if (paired) {
        final l = await sync.call('/v1/partner/letters');
        letters = (l['received'] as List? ?? []).whereType<Map>().map((m) => Letter.fromJson(Map<String, dynamic>.from(m))).toList();
        unread = letters.where((x) => !x.read && !x.locked).length;
        final p = await sync.call('/v1/partner/plans');
        plans = (p['plans'] as List? ?? []).whereType<Map>().map((m) => Plan.fromJson(Map<String, dynamic>.from(m))).toList();
      } else {
        letters = [];
        plans = [];
        unread = 0;
      }
      loaded = true;
      note = '';
    } on ApiError catch (e) {
      note = e.message;
    }
    notifyListeners();
  }

  Future<String> invite() async => '${(await sync.call('/v1/partner/invite', {}))['code']}';
  Future<void> accept(String code) async { await sync.call('/v1/partner/accept', {'code': code}); await refresh(); }
  Future<void> leave() async { await sync.call('/v1/partner/leave', {}); await refresh(); }
  Future<void> send(String body, String sticker, {DateTime? openAt, bool surprise = false}) async {
    await sync.call(surprise ? '/v1/partner/letters/surprise' : '/v1/partner/letters', {'body': body, 'sticker': sticker, if (openAt != null) 'openAt': openAt.toUtc().toIso8601String()});
  }
  /// Kapsul yang masih terkunci tidak ikut ditandai dibaca.
  Future<void> markRead() async {
    for (final l in letters.where((l) => !l.read && !l.locked)) {
      try { await sync.call('/v1/partner/letters/${l.id}/read', {}); } on ApiError { /* dicoba lagi saat dibuka berikutnya */ }
    }
    await refresh();
  }
  Future<void> hide(Letter l) async { await sync.call('/v1/partner/letters/${l.id}/hide', {}); await refresh(); }
  Future<void> savePlan(Map<String, dynamic> body) async { await sync.call('/v1/partner/plans', body); await refresh(); }
  Future<void> removePlan(Plan p) async { await sync.call('/v1/partner/plans/${p.id}/remove', {}); await refresh(); }
}

void _say(BuildContext context, String text) => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));
String _when(BuildContext context, DateTime d) {
  final local = MaterialLocalizations.of(context);
  return '${local.formatShortMonthDay(d)} · ${local.formatTimeOfDay(TimeOfDay.fromDateTime(d), alwaysUse24HourFormat: true)}';
}

// ---------- Hari Ini: Surat untukmu ----------
class LetterCard extends StatelessWidget {
  const LetterCard({super.key, required this.partner});
  final Partner partner;
  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: partner,
    builder: (context, _) {
      if (!partner.sync.signedIn || !partner.paired) return const SizedBox.shrink();
      final open = partner.letters.where((l) => !l.locked).toList();
      final latest = open.isEmpty ? null : open.first;
      final capsules = partner.letters.where((l) => l.locked).toList();
      return Card(
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('Surat untukmu', style: Theme.of(context).textTheme.titleMedium),
            Text(partner.unread > 0
                ? 'Ada ${partner.unread} surat baru untukmu ♡'
                : latest != null
                    ? 'Surat terakhir dari ${partner.firstName}, ${_when(context, latest.at)}.'
                    : capsules.isEmpty ? 'Belum ada surat. Mau kirim duluan?' : 'Belum ada surat yang bisa dibaca.'),
            if (capsules.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Row(children: [
                  const Icon(Icons.lock_clock_outlined, size: 18),
                  const SizedBox(width: 6),
                  Expanded(child: Text(capsules.length == 1
                      ? 'Ada kapsul waktu, boleh dibuka ${capsuleLeft(capsules.last.openAt!, DateTime.now())}.'
                      : 'Ada ${capsules.length} kapsul waktu. Yang terdekat boleh dibuka ${capsuleLeft(capsules.map((c) => c.openAt!).reduce((a, b) => a.isBefore(b) ? a : b), DateTime.now())}.')),
                ]),
              ),
            if (latest != null)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 6),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  letterSticker(latest.sticker),
                  const SizedBox(width: 8),
                  Expanded(child: Text(latest.body.length > 140 ? '${latest.body.substring(0, 140)}…' : latest.body, style: const TextStyle(fontStyle: FontStyle.italic))),
                ]),
              ),
            Wrap(spacing: 8, children: [
              if (partner.letters.isNotEmpty)
                FilledButton(onPressed: () => showLetters(context, partner), child: const Text('Baca semua')),
              OutlinedButton(onPressed: () => writeLetter(context, partner), child: const Text('Tulis surat')),
            ]),
          ]),
        ),
      );
    },
  );
}

Future<void> showLetters(BuildContext context, Partner partner) async {
  await showMimiSheet<void>(
    context: context,
    useSafeArea: true,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (sheet) => ListenableBuilder(
      listenable: partner,
      builder: (sheet, _) => Padding(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Surat untukmu ♡', style: Theme.of(sheet).textTheme.titleLarge),
          Flexible(
            child: ListView(shrinkWrap: true, children: [
              if (partner.letters.isEmpty) const Text('Belum ada surat.'),
              for (final l in partner.letters)
                Card(
                  child: ListTile(
                    leading: l.locked ? const Icon(Icons.lock_clock_outlined, size: 32) : letterSticker(l.sticker, size: 32),
                    title: Text(l.locked ? 'Kapsul waktu dari ${partner.firstName}' : '${partner.firstName} · ${_when(sheet, l.at)}'),
                    subtitle: l.locked
                        ? Text('Terkunci sampai ${capsuleDate(l.openAt!)} · ${capsuleLeft(l.openAt!, DateTime.now())}. Dikirim ${_when(sheet, l.at)}.')
                        : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            if (l.surprise) Text('Surat kejutan', style: Theme.of(sheet).textTheme.labelMedium),
                            if (l.capsule) Text('Kapsul waktu, dibuka ${capsuleDate(l.openAt!)}', style: Theme.of(sheet).textTheme.labelMedium),
                            SelectableText(l.body),
                          ]),
                    trailing: IconButton(
                      tooltip: 'Sembunyikan',
                      icon: const Icon(Icons.visibility_off_outlined),
                      onPressed: () async {
                        try { await partner.hide(l); } on ApiError catch (e) { if (sheet.mounted) _say(sheet, e.message); }
                      },
                    ),
                  ),
                ),
            ]),
          ),
          Align(
            alignment: Alignment.centerRight,
            child: FilledButton(
              onPressed: () { Navigator.pop(sheet); writeLetter(context, partner); },
              child: const Text('Balas surat'),
            ),
          ),
        ]),
      ),
    ),
  );
  // Ditandai dibaca setelah dibuka.
  await partner.markRead();
}

Future<void> writeLetter(BuildContext context, Partner partner) => showMimiSheet<void>(
  context: context,
  useSafeArea: true,
  isScrollControlled: true,
  showDragHandle: true,
  builder: (_) => _WriteLetter(partner: partner),
);

class _WriteLetter extends StatefulWidget {
  const _WriteLetter({required this.partner});
  final Partner partner;
  @override
  State<_WriteLetter> createState() => _WriteLetterState();
}

class _WriteLetterState extends State<_WriteLetter> {
  final text = TextEditingController();
  String sticker = stickers.first;
  bool sending = false, capsule = false;
  DateTime? openDay, surpriseDay;
  TimeOfDay surpriseHour = const TimeOfDay(hour: 19, minute: 0);
  Future<void> chooseSurprise() async {
    final now = DateTime.now().toUtc().add(const Duration(hours: 7));
    final today = DateTime(now.year, now.month, now.day);
    final day = await showDatePicker(context: context, helpText: 'Tanggal kejutan (WIB)',
      initialDate: surpriseDay ?? today.add(const Duration(days: 1)), firstDate: today,
      lastDate: DateTime(today.year + 5, today.month, today.day));
    if (day == null || !mounted) return;
    final hour = await showTimePicker(context: context, initialTime: surpriseHour, helpText: 'Jam kirim (WIB)');
    if (hour == null || !mounted) return;
    setState(() { surpriseDay = day; surpriseHour = hour; capsule = false; note = ''; });
  }
  String note = '';
  @override
  void dispose() { text.dispose(); super.dispose(); }
  @override
  Widget build(BuildContext context) => SingleChildScrollView(
    padding: EdgeInsets.fromLTRB(20, 0, 20, 20 + MediaQuery.viewInsetsOf(context).bottom),
    child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text('Surat untuk ${widget.partner.firstName} ♡', style: Theme.of(context).textTheme.titleLarge),
      TextField(
        controller: text,
        autofocus: true,
        minLines: 3,
        maxLines: 8,
        maxLength: 1000,
        decoration: const InputDecoration(labelText: 'Isi surat', hintText: 'Yang manis, yang lucu, atau sekadar "semangat ya".'),
      ),
      Wrap(spacing: 6, children: [
        for (final s in stickers)
          ChoiceChip(
            avatar: letterSticker(s, size: 22),
            label: Text(stickerNames[s] ?? 'Stiker'),
            selected: s == sticker,
            onSelected: (_) => setState(() => sticker = s),
          ),
      ]),
      SwitchListTile(
        contentPadding: EdgeInsets.zero,
        secondary: const Icon(Icons.mail_outline),
        title: const Text('Jadwalkan surat kejutan'),
        subtitle: Text(surpriseDay == null ? 'Mimi merahasiakan surat sampai waktunya tiba.'
            : '${capsuleDate(surpriseDay!)} · ${surpriseHour.format(context)} WIB'),
        value: surpriseDay != null,
        onChanged: sending ? null : (on) {
          if (on) { chooseSurprise(); } else { setState(() { surpriseDay = null; note = ''; }); }
        },
      ),
      if (surpriseDay != null)
        TextButton(onPressed: sending ? null : chooseSurprise, child: const Text('Ubah jadwal kejutan')),
      if (surpriseDay == null) SwitchListTile(
        contentPadding: EdgeInsets.zero,
        secondary: const Icon(Icons.lock_clock_outlined),
        title: const Text('Jadikan kapsul waktu'),
        subtitle: Text(capsule && openDay != null
            ? 'Baru bisa dibaca ${capsuleDate(openDay!)} pukul 07.00'
            : 'Isinya terkunci sampai tanggal yang kamu pilih'),
        value: capsule,
        onChanged: (v) async {
          if (!v) { setState(() => capsule = false); return; }
          final picked = await pickCapsuleDay(context, openDay);
          if (picked != null && mounted) setState(() { capsule = true; openDay = picked; });
        },
      ),
      if (capsule)
        Align(
          alignment: Alignment.centerLeft,
          child: TextButton.icon(
            icon: const Icon(Icons.event_outlined),
            label: const Text('Ganti tanggal buka'),
            onPressed: () async {
              final picked = await pickCapsuleDay(context, openDay);
              if (picked != null && mounted) setState(() => openDay = picked);
            },
          ),
        ),
      if (surpriseDay == null) Text(capsule
          ? '${widget.partner.firstName} langsung tahu ada kapsul darimu, tapi isinya baru terbuka di tanggal itu.'
          : 'Surat masuk ke Ruang Iqlima pasanganmu, dan dikabari lewat Telegram kalau Telegram-nya tersambung.'),
      if (note.isNotEmpty) Text(note),
      Align(
        alignment: Alignment.centerRight,
        child: FilledButton(
          onPressed: sending ? null : () async {
            if (text.text.trim().isEmpty) return;
            setState(() { sending = true; note = ''; });
            try {
              final scheduled = surpriseDay != null;
              final lock = scheduled ? surpriseTime(surpriseDay!, surpriseHour)
                  : capsule && openDay != null ? capsuleOpenAt(openDay!) : null;
              if (scheduled && lock!.isBefore(DateTime.now().add(const Duration(minutes: 1)))) {
                setState(() { sending = false; note = 'Pilih waktu setidaknya 1 menit lagi, ya.'; });
                return;
              }
              await widget.partner.send(text.text, sticker, openAt: lock, surprise: scheduled);
              if (!context.mounted) return;
              Navigator.pop(context);
              _say(context, scheduled ? 'Kejutan sudah dijadwalkan ♡' : lock == null
                  ? 'Surat terkirim ke ${widget.partner.firstName} ♡'
                  : 'Kapsul terkunci sampai ${capsuleDate(lock)} ♡');
            } on ApiError catch (e) {
              if (mounted) setState(() { sending = false; note = e.message; });
            }
          },
          child: Text(surpriseDay != null ? 'Jadwalkan kejutan' : capsule ? 'Kunci dan kirim' : 'Kirim surat'),
        ),
      ),
    ]),
  );
}

/// Tanggal buka kapsul: paling cepat besok, paling lama hampir 5 tahun lagi (batas server).
Future<DateTime?> pickCapsuleDay(BuildContext context, DateTime? current) {
  final today = DateUtils.dateOnly(DateTime.now());
  final first = today.add(const Duration(days: 1)), last = DateTime(today.year + 5, today.month, today.day).subtract(const Duration(days: 1));
  return showDatePicker(
    context: context,
    helpText: 'Kapsul boleh dibuka tanggal',
    initialDate: current ?? today.add(const Duration(days: 30)),
    firstDate: first,
    lastDate: last,
  );
}

// ---------- Agenda: Rencana berdua ----------
class TogetherSection extends StatelessWidget {
  const TogetherSection({super.key, required this.partner, required this.addEntry});
  final Partner partner;
  final Future<void> Function(Entry) addEntry;
  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: partner,
    builder: (context, _) {
      if (!partner.sync.signedIn) return const SizedBox.shrink();
      final open = partner.plans.where((p) => !p.done).toList(), done = partner.plans.where((p) => p.done).toList();
      return Card(
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('Rencana berdua ♡', style: Theme.of(context).textTheme.titleMedium),
            if (!partner.paired)
              const Text('Sambungkan pasangan di Profil supaya rencana kalian muncul di HP masing-masing.')
            else ...[
              Text(partner.plans.isEmpty
                  ? 'Belum ada rencana dengan ${partner.firstName}. Mulai dari yang kecil, misalnya jalan sore.'
                  : '${open.length} rencana menunggu${done.isEmpty ? '' : ', ${done.length} sudah terlaksana'} ♡'),
              for (final p in [...open, ...done])
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  controlAffinity: ListTileControlAffinity.leading,
                  value: p.done,
                  onChanged: (v) => partner.savePlan({...p.toJson(), 'done': v == true, 'updatedAt': DateTime.now().millisecondsSinceEpoch}),
                  title: Text(p.title, style: p.done ? const TextStyle(decoration: TextDecoration.lineThrough) : null),
                  subtitle: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text([
                      p.time.isEmpty ? 'Belum ada tanggal' : longWhen(parseLocalTime(p.time)!),
                      if (p.place.isNotEmpty) p.place,
                      p.byMe ? 'ajakanmu' : 'dari ${p.by.split(' ').first}',
                    ].join(' · ')),
                    if (p.note.isNotEmpty) Text(p.note),
                    Wrap(spacing: 4, children: [
                      if (p.time.isNotEmpty && !p.done)
                        TextButton(
                          onPressed: () async {
                            await addEntry(planToEntry(p, partner.firstName));
                            if (context.mounted) _say(context, 'Masuk agendamu. Mimi ingetin nanti ♡');
                          },
                          child: const Text('Ke agendaku'),
                        ),
                      if (p.place.isNotEmpty)
                        TextButton(
                          onPressed: () => openLink(context, 'https://www.google.com/maps/search/?api=1&query=${Uri.encodeComponent(p.place)}'),
                          child: const Text('Buka peta'),
                        ),
                      TextButton(onPressed: () => partner.removePlan(p), child: const Text('Hapus')),
                    ]),
                  ]),
                ),
              Align(
                alignment: Alignment.centerRight,
                child: FilledButton(onPressed: () => addPlan(context, partner), child: const Text('Ajak bikin rencana')),
              ),
            ],
          ]),
        ),
      );
    },
  );
}

Future<void> addPlan(BuildContext context, Partner partner) => showMimiSheet<void>(
  context: context,
  useSafeArea: true,
  isScrollControlled: true,
  showDragHandle: true,
  builder: (_) => _PlanForm(partner: partner),
);

class _PlanForm extends StatefulWidget {
  const _PlanForm({required this.partner});
  final Partner partner;
  @override
  State<_PlanForm> createState() => _PlanFormState();
}

class _PlanFormState extends State<_PlanForm> {
  final title = TextEditingController(), place = TextEditingController(), note = TextEditingController();
  DateTime? when;
  bool saving = false;
  @override
  void dispose() { title.dispose(); place.dispose(); note.dispose(); super.dispose(); }
  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.fromLTRB(20, 0, 20, 20 + MediaQuery.viewInsetsOf(context).bottom),
    child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text('Rencana bareng ${widget.partner.firstName} ♡', style: Theme.of(context).textTheme.titleLarge),
      TextField(controller: title, maxLength: 100, autofocus: true, decoration: const InputDecoration(labelText: 'Mau ngapain?', hintText: 'Misalnya, jalan sore di taman')),
      OutlinedButton.icon(
        icon: const Icon(Icons.schedule),
        label: Text(when == null ? 'Pilih tanggal dan jam (boleh nanti)' : longWhen(when!)),
        onPressed: () async {
          final now = DateTime.now();
          final date = await showDatePicker(context: context, initialDate: now, firstDate: DateTime(now.year - 1), lastDate: DateTime(now.year + 5));
          if (date == null || !context.mounted) return;
          final hour = await showTimePicker(context: context, initialTime: const TimeOfDay(hour: 16, minute: 0));
          if (hour == null) return;
          setState(() => when = DateTime(date.year, date.month, date.day, hour.hour, hour.minute));
        },
      ),
      TextField(controller: place, maxLength: 160, decoration: const InputDecoration(labelText: 'Di mana (boleh kosong)')),
      TextField(controller: note, maxLength: 500, decoration: const InputDecoration(labelText: 'Catatan (boleh kosong)')),
      Align(
        alignment: Alignment.centerRight,
        child: FilledButton(
          onPressed: saving ? null : () async {
            if (title.text.trim().isEmpty) return;
            setState(() => saving = true);
            try {
              await widget.partner.savePlan({'title': title.text, 'time': when == null ? '' : stampOf(when!), 'place': place.text, 'note': note.text});
              if (!context.mounted) return;
              Navigator.pop(context);
              _say(context, 'Rencana tersimpan. ${widget.partner.firstName} bisa melihatnya ♡');
            } on ApiError catch (e) {
              if (mounted) setState(() => saving = false);
              if (context.mounted) _say(context, e.message);
            }
          },
          child: const Text('Simpan rencana'),
        ),
      ),
    ]),
  );
}

// ---------- Profil: Pasangan ----------
class PartnerSettings extends StatefulWidget {
  const PartnerSettings({super.key, required this.partner});
  final Partner partner;
  @override
  State<PartnerSettings> createState() => _PartnerSettingsState();
}

class _PartnerSettingsState extends State<PartnerSettings> {
  final code = TextEditingController();
  String made = '', note = '';
  bool busy = false;
  @override
  void dispose() { code.dispose(); super.dispose(); }

  Future<void> run(Future<void> Function() work) async {
    setState(() { busy = true; note = ''; });
    try { await work(); } on ApiError catch (e) { note = e.message; }
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.partner,
    builder: (context, _) {
      final p = widget.partner;
      final text = Theme.of(context).textTheme;
      final colors = Theme.of(context).colorScheme;
      final soft = TextStyle(color: colors.onSurfaceVariant);
      final shown = made.length == 8 ? '${made.substring(0, 4)}-${made.substring(4)}' : '';
      return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Image.asset('assets/mimi/v1/linked.webp', width: 48, height: 48, cacheWidth: 144, excludeFromSemantics: true),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('Surat dan rencana berdua', style: text.titleMedium),
              Text(
                !p.sync.signedIn ? 'Masuk ke akun dulu' : p.paired ? 'Tersambung dengan ${p.partnerName} ♡' : 'Belum tersambung',
                style: soft,
              ),
            ]),
          ),
        ]),
        const SizedBox(height: 14),
        if (!p.sync.signedIn)
          const Text('Masuk ke akun Titip Mimi dulu di Profil > Akun dan sinkron. Setelah itu kamu dan Jundy bisa saling kirim surat dan menyusun rencana berdua.')
        else if (p.paired) ...[
          const Text('Kalian bisa saling kirim surat dan menyusun rencana berdua dari Hari Ini.'),
          const SizedBox(height: 6),
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton(
              onPressed: busy ? null : () async {
                final yes = await showDialog<bool>(
                  context: context,
                  builder: (d) => AlertDialog(
                    title: const Text('Putuskan pasangan?'),
                    content: const Text('Surat dan rencana tetap disimpan, dan muncul lagi kalau kalian tersambung lagi.'),
                    actions: [
                      TextButton(onPressed: () => Navigator.pop(d, false), child: const Text('Batal')),
                      FilledButton(onPressed: () => Navigator.pop(d, true), child: const Text('Putuskan')),
                    ],
                  ),
                );
                if (yes == true) await run(p.leave);
              },
              child: const Text('Putuskan pasangan'),
            ),
          ),
        ] else ...[
          Text('Undang pasangan', style: text.titleSmall),
          const SizedBox(height: 4),
          const Text('Buat kode, lalu kirim ke pasanganmu. Kodenya dimasukkan di Profil > Pasangan di HP dia.'),
          const SizedBox(height: 10),
          if (shown.isEmpty)
            OutlinedButton.icon(
              onPressed: busy ? null : () => run(() async { made = await p.invite(); }),
              icon: const Icon(Icons.add_link),
              label: const Text('Buat kode pasangan'),
            )
          else
            Container(
              padding: const EdgeInsets.fromLTRB(12, 14, 12, 6),
              decoration: BoxDecoration(color: colors.secondaryContainer, borderRadius: BorderRadius.circular(18)),
              child: Column(children: [
                Semantics(
                  label: 'Kode pasangan ${shown.split('').join(' ')}',
                  excludeSemantics: true,
                  child: SelectableText(shown, textAlign: TextAlign.center,
                      style: text.headlineMedium?.copyWith(letterSpacing: 4, fontWeight: FontWeight.w700, color: colors.onSecondaryContainer)),
                ),
                Wrap(alignment: WrapAlignment.center, spacing: 4, children: [
                  TextButton.icon(
                    onPressed: () {
                      Clipboard.setData(ClipboardData(text: made));
                      setState(() => note = 'Kode disalin ♡');
                    },
                    icon: const Icon(Icons.copy, size: 18),
                    label: const Text('Salin kode'),
                  ),
                  TextButton.icon(
                    onPressed: () => openLink(context, waLink('', 'Kode pasangan Ruang Iqlima: $shown. Buka Profil > Pasangan, lalu masukkan kodenya ♡')),
                    icon: const Icon(Icons.send_outlined, size: 18),
                    label: const Text('Kirim lewat WhatsApp'),
                  ),
                ]),
              ]),
            ),
          const SizedBox(height: 18),
          Row(children: [
            const Expanded(child: Divider()),
            Padding(padding: const EdgeInsets.symmetric(horizontal: 10), child: Text('atau', style: soft)),
            const Expanded(child: Divider()),
          ]),
          const SizedBox(height: 14),
          Text('Punya kode dari pasangan?', style: text.titleSmall),
          const SizedBox(height: 8),
          TextField(controller: code, textCapitalization: TextCapitalization.characters, decoration: const InputDecoration(labelText: 'Kode dari pasangan', hintText: 'ABCD-2345')),
          const SizedBox(height: 10),
          FilledButton(
            onPressed: busy ? null : () => run(() async { await p.accept(code.text); code.clear(); }),
            child: const Text('Sambungkan pasangan'),
          ),
        ],
        if (note.isNotEmpty || p.note.isNotEmpty) ...[
          const SizedBox(height: 8),
          Text(note.isNotEmpty ? note : p.note),
        ],
        const SizedBox(height: 16),
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(Icons.lock_outline, size: 18, color: colors.onSurfaceVariant),
          const SizedBox(width: 8),
          Expanded(child: Text('Yang terbagi hanya surat dan rencana berdua. Koleksi, akun, dan catatanmu tetap milikmu sendiri.', style: soft)),
        ]),
      ]);
    },
  );
}


// Stiker surat tetap disimpan sebagai kode yang sama dengan web, tapi di HP ditampilkan
// sebagai gambar Mimi, bukan emoji.
const stickerPoses = {'♡': 'linked', '🌸': 'celebrate', '☕': 'write', '🌙': 'sleep', '🧸': 'welcome', '✨': 'done'};
const stickerNames = {'♡': 'Sayang', '🌸': 'Bunga', '☕': 'Ngopi', '🌙': 'Malam', '🧸': 'Peluk', '✨': 'Semangat'};

Widget letterSticker(String code, {double size = 24}) => Semantics(
      label: 'Stiker ${stickerNames[code] ?? 'Sayang'}',
      child: Image.asset('assets/mimi/v1/${stickerPoses[code] ?? 'linked'}.webp',
          width: size, height: size, cacheWidth: (size * 3).round(), excludeFromSemantics: true),
    );
