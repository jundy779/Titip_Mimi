import 'package:flutter/material.dart';
import 'sheet.dart';
import 'bantu.dart';
import 'entry.dart';
import 'almanak.dart';
import 'iqlima.dart';

class EntryEditor extends StatefulWidget {
  const EntryEditor({
    super.key,
    this.entry,
    this.draft,
    required this.initialKind,
    required this.save,
  });
  final Entry? entry;
  /// Isi awal untuk titipan baru (misalnya dari Bagikan ke Titip Mimi). Disimpan sebagai titipan baru.
  final Entry? draft;
  final String initialKind;
  final Future<void> Function(Entry) save;
  @override
  State<EntryEditor> createState() => _EditorState();
}

class _EditorState extends State<EntryEditor> {
  final form = GlobalKey<FormState>();
  late final title = TextEditingController(text: widget.entry?.title ?? widget.draft?.title);
  late final body = TextEditingController(text: widget.entry?.body ?? widget.draft?.body);
  late String kind = widget.entry?.kind ?? widget.initialKind;
  late String method = widget.entry?.method ?? 'Google';
  late DateTime? time = widget.entry?.time;
  late final place = TextEditingController(text: widget.entry?.place);
  late String vault = widget.entry?.extra['vault'] is String && vaults.containsKey(widget.entry!.extra['vault']) ? widget.entry!.extra['vault'] as String : '';
  // Langganan berbayar di kartu akun.
  late bool billOn = widget.entry?.extra['billEvery'] is String;
  late String billEvery = widget.entry?.extra['billEvery'] == 'yearly' ? 'yearly' : 'monthly';
  late int billDay = (widget.entry?.extra['billDay'] as num?)?.toInt() ?? DateTime.now().day;
  late int billMonth = (widget.entry?.extra['billMonth'] as num?)?.toInt() ?? DateTime.now().month;
  late final billPrice = TextEditingController(text: widget.entry?.extra['billPrice'] is num ? '${(widget.entry!.extra['billPrice'] as num).toInt()}' : '');
  late String repeat = repeats.containsKey(widget.entry?.extra['repeat']) ? widget.entry!.extra['repeat'] as String : '';
  String? error;
  String photoNote = '';
  bool saving = false, listening = false, reading = false;
  /// Saran dari judul yang diketik bebas ("besok jam 7 makan malam di rumah nenek").
  QuickRead? quick;
  String _readFor = '';

  @override
  void initState() {
    super.initState();
    if (widget.entry == null) title.addListener(_reread);
  }

  void _reread() {
    if (title.text == _readFor) return;
    _readFor = title.text;
    final next = kind == 'Akun' ? null : readQuick(title.text, DateTime.now());
    if (next?.title == quick?.title && next?.when == quick?.when && next?.place == quick?.place) return;
    setState(() => quick = next);
  }

  void useQuick(QuickRead q) {
    setState(() {
      if (q.when != null) {
        kind = 'Agenda';
        time = q.when;
      }
      if (q.place != null) place.text = q.place!;
      _readFor = q.title;
      title.text = q.title;
      title.selection = TextSelection.collapsed(offset: q.title.length);
      quick = null;
      error = null;
    });
  }

  Widget quickCard(QuickRead q) {
    final colors = Theme.of(context).colorScheme;
    final parts = [
      if (q.when != null) 'Agenda · ${stamp(context, q.when!)}',
      if (q.place != null) 'di ${q.place}',
    ];
    return Semantics(
      container: true,
      liveRegion: true,
      child: Card(
        margin: EdgeInsets.zero,
        color: colors.secondaryContainer,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(14, 10, 8, 10),
          child: Row(children: [
            Image.asset('assets/mimi/v1/planner.webp', width: 36, height: 36, cacheWidth: 108, excludeFromSemantics: true),
            const SizedBox(width: 10),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('Mimi baca: ${q.title}', style: Theme.of(context).textTheme.titleSmall, maxLines: 2, overflow: TextOverflow.ellipsis),
                Text(parts.join(' · '), style: TextStyle(color: colors.onSecondaryContainer)),
              ]),
            ),
            TextButton(onPressed: () => useQuick(q), child: const Text('Pakai')),
          ]),
        ),
      ),
    );
  }

  @override
  void dispose() {
    if (listening) CaptureTools.instance.stop();
    title.dispose();
    body.dispose();
    place.dispose();
    billPrice.dispose();
    super.dispose();
  }

  // Foto undangan: dibaca di HP ini, lalu judul, tanggal, jam, dan tempat diisikan. Iqlima tinggal cek.
  Future<void> readPhoto() async {
    final camera = await showMimiSheet<bool>(
      context: context,
      showDragHandle: true,
      builder: (sheet) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          ListTile(leading: const Icon(Icons.photo_camera_outlined), title: const Text('Foto pakai kamera'), onTap: () => Navigator.pop(sheet, true)),
          ListTile(leading: const Icon(Icons.photo_library_outlined), title: const Text('Pilih dari galeri'), onTap: () => Navigator.pop(sheet, false)),
        ]),
      ),
    );
    if (camera == null || !mounted) return;
    setState(() { reading = true; photoNote = 'Mimi lagi baca undangannya…'; });
    try {
      final text = await CaptureTools.instance.readPhoto(camera: camera);
      if (!mounted) return;
      if (text == null) { setState(() { reading = false; photoNote = ''; }); return; }
      if (text.trim().isEmpty) {
        setState(() { reading = false; photoNote = 'Tulisannya belum kebaca. Coba foto lebih terang dan lurus, ya.'; });
        return;
      }
      final got = parseInvitation(text, DateTime.now());
      setState(() {
        reading = false;
        if (got.dateFound) { kind = 'Agenda'; time = parseLocalTime(got.time); }
        title.text = got.title;
        if (got.place.isNotEmpty) place.text = got.place;
        var excerpt = text.replaceAll(RegExp(r'[ \t]+'), ' ').replaceAll(RegExp(r'\n{3,}'), '\n\n').trim();
        if (excerpt.length > 600) excerpt = excerpt.substring(0, 600);
        body.text = [body.text.trim(), 'Dari foto undangan:\n$excerpt'].where((s) => s.isNotEmpty).join('\n\n');
        photoNote = !got.dateFound
            ? 'Tanggalnya belum ketemu. Isi sendiri tanggalnya, ya.'
            : !got.timeFound
                ? 'Sudah terbaca ♡ Jamnya belum ketemu, Mimi isi jam 09.00. Cek lagi, ya.'
                : 'Sudah terbaca ♡ Cek lagi judul, tanggal, dan tempatnya sebelum simpan.';
        error = null;
      });
    } catch (_) {
      if (mounted) setState(() { reading = false; photoNote = 'Fotonya belum bisa dibaca. Coba lagi, atau ketik manual dulu, ya.'; });
    }
  }

  // Dikte: kata-kata ditambahkan di akhir catatan, tidak menimpa.
  Future<void> dictate() async {
    if (listening) {
      await CaptureTools.instance.stop();
      if (mounted) setState(() => listening = false);
      return;
    }
    final base = body.text.isEmpty ? '' : '${body.text.trimRight()} ';
    final ok = await CaptureTools.instance.listen(
      onWords: (words) { if (mounted) setState(() => body.text = '$base$words'); },
      onDone: () { if (mounted) setState(() => listening = false); },
    );
    if (!mounted) return;
    if (!ok) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Dikte belum bisa dipakai. Cek izin mikrofon di pengaturan HP, ya.')));
      return;
    }
    setState(() => listening = true);
  }

  Future<void> selectTime([DateTime? shortcut]) async {
    final initial = time ?? DateTime.now();
    final date =
        shortcut ??
        await showDatePicker(
          context: context,
          initialDate: initial,
          firstDate: DateTime(2000),
          lastDate: DateTime(2150),
        );
    if (date == null || !mounted) return;
    final hour = await showTimePicker(
      context: context,
      initialTime: TimeOfDay.fromDateTime(initial),
    );
    if (hour != null && mounted) {
      setState(() {
        time = DateTime(
          date.year,
          date.month,
          date.day,
          hour.hour,
          hour.minute,
        );
        error = null;
      });
    }
  }

  Future<void> submit() async {
    if (!form.currentState!.validate()) return;
    if (kind == 'Agenda' && time == null) {
      setState(() => error = 'Pilih tanggal dan jam dulu, ya.');
      return;
    }
    setState(() {
      saving = true;
      error = null;
    });
    final old = widget.entry;
    try {
      var entry = Entry(
        id: old?.id ?? DateTime.now().microsecondsSinceEpoch.toString(),
        kind: kind,
        title: title.text.trim(),
        body: body.text.trim(),
        method: method,
        time: kind == 'Akun' ? null : time,
        snooze: old?.time == time ? old?.snooze : null,
        done: old?.done ?? false,
        history: old?.history ?? const [],
        // Lampiran Telegram dan kolom dari web ikut terbawa saat diubah di HP.
        attachments: old?.attachments ?? const [],
        extra: {
          for (final e in (old?.extra ?? const <String, dynamic>{}).entries)
            if (!const {'place', 'vault', 'repeat', 'repeatDay', 'billEvery', 'billDay', 'billMonth', 'billPrice'}.contains(e.key)) e.key: e.value,
          if (kind != 'Akun' && place.text.trim().isNotEmpty) 'place': place.text.trim(),
          // Rutinitas, sama dengan web: bulanan mengingat tanggal aslinya.
          if (kind == 'Agenda' && repeat.isNotEmpty && time != null) 'repeat': repeat,
          if (kind == 'Agenda' && repeat == 'monthly' && time != null) 'repeatDay': time!.day,
          if (kind == 'Akun' && vault.isNotEmpty) 'vault': vault,
          if (kind == 'Akun' && billOn) ...{
            'billEvery': billEvery,
            'billDay': billDay,
            if (billEvery == 'yearly') 'billMonth': billMonth,
            if (int.tryParse(billPrice.text.replaceAll(RegExp(r'[^0-9]'), '')) case final p? when p <= 1000000000) 'billPrice': p,
          },
        },
      );
      if (kind == 'Akun') {
        if (old == null) {
          entry = entry.record('Ditambahkan');
        } else if (old.title != entry.title ||
            old.body != entry.body ||
            old.method != entry.method ||
            old.extra['vault'] != entry.extra['vault']) {
          entry = entry.record('Diedit');
        }
      }
      await widget.save(entry);
      if (mounted) {
        if (time != null && kind != 'Akun') {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text('Udah Mimi catat buat ${stamp(context, time!)} ♡'),
            ),
          );
        }
        Navigator.pop(context);
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          saving = false;
          error = 'Belum tersimpan. Coba lagi, ya.';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: Text(widget.entry == null ? 'Titip ke Mimi ♡' : 'Ubah titipan'),
    ),
    body: SafeArea(
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 600),
          child: Form(
            key: form,
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Expanded(child: ListView(
              padding: const EdgeInsets.fromLTRB(20, 20, 20, 12),
              children: spaced([
                DropdownButtonFormField<String>(
                  borderRadius: BorderRadius.circular(16),
                  // Foto undangan bisa mengubah jenis jadi Agenda: kunci baru supaya pilihan ikut berganti.
                  key: ValueKey(kind),
                  initialValue: kind,
                  decoration: const InputDecoration(labelText: 'Jenis titipan'),
                  items: ['Catatan', 'Akun', 'Agenda']
                      .map((k) => DropdownMenuItem(value: k, child: Text(k)))
                      .toList(),
                  onChanged: widget.entry != null
                      ? null
                      : (k) => setState(() {
                          kind = k!;
                          error = null;
                          body.clear();
                        }),
                ),
                if (widget.entry == null && kind != 'Akun') ...[
                  OutlinedButton.icon(
                    onPressed: reading ? null : readPhoto,
                    icon: const Icon(Icons.photo_camera_outlined),
                    label: const Text('Baca dari foto undangan'),
                  ),
                  if (photoNote.isNotEmpty) Text(photoNote),
                ],
                TextFormField(
                  controller: title,
                  maxLength: 100,
                  buildCounter: nearLimit,
                  decoration: InputDecoration(
                    labelText: kind == 'Akun'
                        ? 'Nama layanan'
                        : 'Judul titipan',
                  ),
                  validator: (v) =>
                      (v ?? '').trim().isEmpty ? 'Isi judul dulu, ya.' : null,
                ),
                if (quick != null && kind != 'Akun') quickCard(quick!),
                TextFormField(
                  controller: body,
                  minLines: 1,
                  maxLines: kind == 'Akun' ? 1 : 5,
                  onChanged: (_) => setState(() {}),
                  decoration: InputDecoration(
                    labelText: kind == 'Akun'
                        ? 'Email atau label akun'
                        : 'Catatan',
                    suffixIcon: kind == 'Akun'
                        ? null
                        : IconButton(
                            tooltip: listening ? 'Berhenti mendengarkan' : 'Dikte catatan',
                            isSelected: listening,
                            icon: Icon(listening ? Icons.mic : Icons.mic_none),
                            onPressed: dictate,
                          ),
                  ),
                  validator: (v) => kind == 'Akun' && (v ?? '').trim().isEmpty
                      ? 'Isi email atau label akun.'
                      : null,
                ),
                if (looksSecret(body.text))
                  const Padding(
                    padding: EdgeInsets.symmetric(vertical: 8),
                    child: Text('Sepertinya ada kata sandi atau kode di sini. Lebih aman simpan di pengelola kata sandi, lalu tulis di sini cukup petunjuknya, ya.'),
                  ),
                if (kind != 'Akun')
                  TextFormField(
                    controller: place,
                    maxLength: 160,
                    buildCounter: nearLimit,
                    decoration: const InputDecoration(labelText: 'Tempat (boleh kosong)', hintText: 'Misalnya, Gedung Serbaguna Melati'),
                  ),
                if (kind == 'Akun') ...[
                  DropdownButtonFormField<String>(
                    initialValue: method,
                    borderRadius: BorderRadius.circular(16),
                    decoration: const InputDecoration(labelText: 'Cara masuk'),
                    // Kartu dari web atau impor CSV bisa punya cara masuk lain (misalnya "Belum diisi").
                    items:
                        {
                              'Google',
                              'Email dan kata sandi',
                              'Apple',
                              'Nomor HP',
                              'Lainnya',
                              method,
                            }
                            .map(
                              (m) => DropdownMenuItem(value: m, child: Text(m)),
                            )
                            .toList(),
                    onChanged: (m) => setState(() => method = m!),
                  ),
                  DropdownButtonFormField<String>(
                    initialValue: vault,
                    borderRadius: BorderRadius.circular(16),
                    decoration: const InputDecoration(labelText: 'Kata sandinya disimpan di'),
                    items: [
                      const DropdownMenuItem(value: '', child: Text('Belum dipilih')),
                      for (final e in vaults.entries) DropdownMenuItem(value: e.key, child: Text(e.value.label)),
                    ],
                    onChanged: (v) => setState(() => vault = v ?? ''),
                  ),
                  const Text(
                    'Mimi cuma mencatat petunjuknya. Kata sandi, PIN, dan kode pemulihan tetap di pengelola kata sandimu.',
                  ),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: const Text('Langganan berbayar'),
                    subtitle: const Text('Mimi ingatkan 3 hari sebelum ditagih dan pada harinya.'),
                    value: billOn,
                    onChanged: (v) => setState(() => billOn = v),
                  ),
                  if (billOn) ...[
                    SegmentedButton<String>(
                      segments: const [
                        ButtonSegment(value: 'monthly', label: Text('Tiap bulan')),
                        ButtonSegment(value: 'yearly', label: Text('Tiap tahun')),
                      ],
                      selected: {billEvery},
                      onSelectionChanged: (v) => setState(() => billEvery = v.first),
                    ),
                    Row(children: [
                      Expanded(
                        child: DropdownButtonFormField<int>(
                          initialValue: billDay,
                          borderRadius: BorderRadius.circular(16),
                          menuMaxHeight: 320,
                          decoration: const InputDecoration(labelText: 'Tanggal tagih'),
                          items: [for (var d = 1; d <= 31; d++) DropdownMenuItem(value: d, child: Text('$d'))],
                          onChanged: (v) => setState(() => billDay = v ?? billDay),
                        ),
                      ),
                      if (billEvery == 'yearly') ...[
                        const SizedBox(width: 12),
                        Expanded(
                          child: DropdownButtonFormField<int>(
                            initialValue: billMonth,
                            borderRadius: BorderRadius.circular(16),
                            menuMaxHeight: 320,
                            decoration: const InputDecoration(labelText: 'Bulan'),
                            items: [
                              for (final (i, m) in const ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'].indexed)
                                DropdownMenuItem(value: i + 1, child: Text(m)),
                            ],
                            onChanged: (v) => setState(() => billMonth = v ?? billMonth),
                          ),
                        ),
                      ],
                    ]),
                    TextFormField(
                      controller: billPrice,
                      keyboardType: TextInputType.number,
                      decoration: const InputDecoration(labelText: 'Harga (boleh kosong)', prefixText: 'Rp '),
                    ),
                  ],
                ] else ...[
                  Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(
                    kind == 'Agenda' ? 'Kapan?' : 'Jadwal (boleh kosong)',
                    style: Theme.of(context).textTheme.titleSmall,
                  ),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 8,
                    children: [
                      for (final offset in [0, 1])
                        ActionChip(
                          label: Text(offset == 0 ? 'Hari ini' : 'Besok'),
                          onPressed: () {
                            final now = DateTime.now();
                            selectTime(
                              DateTime(now.year, now.month, now.day + offset),
                            );
                          },
                        ),
                    ],
                  ),
                  ]),
                  OutlinedButton.icon(
                    onPressed: () => selectTime(),
                    icon: const Icon(Icons.schedule),
                    label: Text(
                      time == null
                          ? 'Pilih tanggal dan jam'
                          : stamp(context, time!),
                    ),
                  ),
                  if (kind=='Agenda' && time!=null && markedDay(time!).isNotEmpty)
                    Text('Qia, tanggal ini ${calendarLabel(time!)}. Kamu bisa ganti tanggal atau tetap simpan.',
                        style: TextStyle(color:Theme.of(context).colorScheme.error)),
                  if (kind == 'Agenda')
                    DropdownButtonFormField<String>(
                      initialValue: repeat,
                      borderRadius: BorderRadius.circular(16),
                      decoration: const InputDecoration(labelText: 'Ulangi'),
                      items: [
                        const DropdownMenuItem(value: '', child: Text('Tidak')),
                        for (final r in repeats.entries) DropdownMenuItem(value: r.key, child: Text(r.value)),
                      ],
                      onChanged: (v) => setState(() => repeat = v ?? ''),
                    ),
                  if (time != null && kind == 'Catatan')
                    TextButton(
                      onPressed: () => setState(() => time = null),
                      child: const Text('Lepas jadwal'),
                    ),
                ],
              ]),
              )),
              if (error != null)
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 20),
                  child: Text(error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
                ),
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 10, 20, 14),
                child: FilledButton(
                  style: FilledButton.styleFrom(minimumSize: const Size(0, 50)),
                  onPressed: saving ? null : submit,
                  child: const Text('Simpan titipan'),
                ),
              ),
            ]),
          ),
        ),
      ),
    ),
  );
}

String stamp(BuildContext context, DateTime date) {
  final local = MaterialLocalizations.of(context);
  return '${local.formatMediumDate(date)} · ${local.formatTimeOfDay(TimeOfDay.fromDateTime(date), alwaysUse24HourFormat: true)}';
}

String historyStamp(BuildContext context, DateTime date) {
  final local = MaterialLocalizations.of(context);
  return '${local.formatFullDate(date)} · ${local.formatTimeOfDay(TimeOfDay.fromDateTime(date), alwaysUse24HourFormat: true)}';
}

/// Jarak yang sama di antara isian form, supaya label yang mengambang tidak
/// menimpa kotak di atasnya.
List<Widget> spaced(List<Widget> items, [double gap = 14]) => [
      for (final (i, w) in items.indexed) ...[if (i > 0) SizedBox(height: gap), w],
    ];

/// Hitungan huruf baru muncul saat isian hampir penuh.
Widget? nearLimit(BuildContext context, {required int currentLength, required bool isFocused, required int? maxLength}) =>
    maxLength != null && currentLength >= maxLength * .8 ? Text('$currentLength/$maxLength') : null;
