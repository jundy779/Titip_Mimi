import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'harian.dart';
import 'jurnal.dart';

class DailyList extends StatefulWidget {
  const DailyList({super.key, required this.prefs});
  final SharedPreferences prefs;

  @override
  State<DailyList> createState() => _DailyListState();
}

class _DailyListState extends State<DailyList> {
  static const groups = ['Tugasku', 'Target', 'Rawat diri'];
  final fields = {for (final key in [...groups, 'Catatan', 'Pengingat']) key: TextEditingController()};
  DateTime day = DateUtils.dateOnly(DateTime.now());
  Map<String, dynamic> data = {};
  String get key => 'mimi-daily-list:${day.toIso8601String().split('T').first}';
  Future<void> writes = Future.value();
  String message = '';

  @override
  void initState() {
    super.initState();
    load();
    journalRevision.addListener(_fromSync);
  }

  /// Isi dari web atau HP lain masuk lewat sinkron: muat ulang hari ini bila tidak sedang menyimpan.
  void _fromSync() {
    if (mounted && message.isEmpty) writes.then((_) { if (mounted) setState(load); });
  }


  void load() {
    data = jsonDecode(widget.prefs.getString(key) ?? '{}') as Map<String, dynamic>;
    for (final field in fields.entries) {
      field.value.text = data[field.key] is String ? data[field.key] as String : '';
    }
    message = '';
  }

  void save() {
    final recordKey = key;
    final snapshot = jsonEncode(data);
    writes = writes.then((_) async {
      try {
        if (!await widget.prefs.setString(recordKey, snapshot)) throw StateError('save');
        if (mounted && key == recordKey && message.isNotEmpty) setState(() => message = '');
      } catch (_) {
        if (mounted && key == recordKey) setState(() => message = 'Belum tersimpan. Coba lagi, ya.');
      }
    });
  }

  Future<void> chooseDay() async {
    final picked = await showDatePicker(context: context, initialDate: day,
        firstDate: DateTime(1900), lastDate: DateTime(2200));
    await writes;
    if (mounted && picked != null && picked != day && message.isEmpty) {
      setState(() { day = picked; load(); });
    }
  }

  void add(String group) {
    final title = fields[group]!.text.trim();
    if (title.isEmpty) return;
    setState(() {
      (data[group] ??= []).add({'id': '${DateTime.now().microsecondsSinceEpoch}', 'title': title, 'done': false});
      fields[group]!.clear();
    });
    save();
  }

  void removeRow(String group, dynamic row) {
    final rows = data[group] as List;
    final index = rows.indexOf(row);
    if (index < 0) return;
    setState(() {
      (data['deleted'] ??= {})[group] = {'index': index, 'item': rows.removeAt(index)};
    });
    save();
  }

  Future<void> purgeRemoved(String group) async {
    final removed = data['deleted']?[group];
    if (removed == null) return;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('Hapus “${removed['item']['title']}” secara permanen?'),
        content: const Text('Tugas ini tidak bisa dikembalikan.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Batal')),
          TextButton(onPressed: () => Navigator.pop(context, true), child: const Text('Hapus permanen')),
        ],
      ),
    );
    if (!mounted || confirmed != true || !identical(data['deleted']?[group], removed)) return;
    setState(() => data['deleted'].remove(group));
    save();
  }

  void undoRemove(String group) {
    final removed = data['deleted']?[group];
    if (removed == null) return;
    final rows = data[group] as List;
    setState(() {
      final index = removed['index'] as int;
      rows.insert(index > rows.length ? rows.length : index, removed['item']);
      data['deleted'].remove(group);
    });
    save();
  }

  @override
  void dispose() {
    journalRevision.removeListener(_fromSync);
    for (final field in fields.values) { field.dispose(); }
    super.dispose();
  }

  List<Widget> groupFields(String group) => [
        for (final row in data[group] ?? [])
          Row(children: [Expanded(child: CheckboxListTile(contentPadding: EdgeInsets.zero, controlAffinity: ListTileControlAffinity.leading,
            title: Text(row['title'] as String), value: row['done'] == true,
            onChanged: (checked) {
              setState(() => row['done'] = checked == true);
              save();
              // Sama dengan web: tugas yang dicentang masuk Dinding bangga, batal centang menghapusnya.
              final ref = 'todo-${row['id'] ?? '$key|$group|${row['title']}'}';
              if (checked == true) { logWin(widget.prefs, 'task', row['title'] as String, ref: ref); } else { unlogWin(widget.prefs, ref); }
            })),
            TextButton(onPressed: () => removeRow(group, row), child: const Text('Hapus')),
          ]),
        if (data['deleted']?[group] != null)
          Wrap(crossAxisAlignment: WrapCrossAlignment.center, children: [
            Text('“${data['deleted'][group]['item']['title']}” dihapus.'),
            TextButton(onPressed: () => undoRemove(group), child: const Text('Urungkan')),
            TextButton(onPressed: () => purgeRemoved(group), child: const Text('Hapus permanen')),
          ]),
        Row(children: [
          Expanded(child: TextField(controller: fields[group], maxLength: 240,
            decoration: InputDecoration(labelText: 'Tambah ke $group', counterText: ''),
            onSubmitted: (_) => add(group))),
          IconButton(tooltip: 'Tambah ke $group', onPressed: () => add(group), icon: const Icon(Icons.add)),
        ]),
        const SizedBox(height: 12),
  ];

  @override
  Widget build(BuildContext context) => Card(child: Padding(
    padding: const EdgeInsets.all(16),
    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Text('To-Do List', style: Theme.of(context).textTheme.titleLarge),
      const SizedBox(height: 8),
      Align(
        alignment: Alignment.centerLeft,
        child: ActionChip(
          avatar: const Icon(Icons.calendar_month_outlined, size: 18),
          label: Text(MaterialLocalizations.of(context).formatMediumDate(day)),
          onPressed: chooseDay,
        ),
      ),
      const SizedBox(height: 8),
      Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
        Text('Prioritas', style: Theme.of(context).textTheme.labelLarge),
        for (final p in ['Santai', 'Penting', 'Utama'])
          ChoiceChip(
            label: Text(p),
            selected: data['priority'] == p,
            onSelected: (on) { setState(() => data['priority'] = on ? p : null); save(); },
          ),
      ]),
      const SizedBox(height: 14),
      Text('Tugasku', style: Theme.of(context).textTheme.titleMedium),
      const SizedBox(height: 8),
      ...groupFields('Tugasku'),
      for (final group in groups.skip(1))
        ExpansionTile(title: Text(group), tilePadding: EdgeInsets.zero,
          children: groupFields(group)),
      for (final name in ['Catatan','Pengingat']) ExpansionTile(
        tilePadding: EdgeInsets.zero, title: Text(name), children: [Padding(
        padding: const EdgeInsets.only(top: 8),
        child: TextField(controller: fields[name], minLines: 1, maxLines: 3, maxLength: 2000,
          decoration: InputDecoration(labelText: name, counterText: ''),
          onChanged: (value) { data[name] = value; save(); }))]),
      if (message.isNotEmpty) TextButton(onPressed: save, child: Text(message)),
    ]),
  ));
}
