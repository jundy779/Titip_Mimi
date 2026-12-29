import 'package:flutter/material.dart';
import 'server.dart';

class RecoveryPanel extends StatefulWidget {
  const RecoveryPanel({super.key, required this.sync});
  final MimiSync sync;
  @override
  State<RecoveryPanel> createState() => _RecoveryPanelState();
}

class _RecoveryPanelState extends State<RecoveryPanel> {
  Map<String, dynamic>? info;
  String message = '';
  bool busy = false;

  String describe(Map<String, dynamic> data) {
    if (data['id'] == null) return 'Belum ada cadangan pribadi.';
    final time = DateTime.fromMillisecondsSinceEpoch(data['at'] as int);
    final stamp = MaterialLocalizations.of(context).formatMediumDate(time);
    final hour = TimeOfDay.fromDateTime(time).format(context);
    return "${data['count']} titipan · $stamp, $hour. ${data['missing']} terhapus dari koleksi.";
  }

  Future<void> operate(String action) async {
    final sync = widget.sync;
    if (busy || !sync.ready) return;
    final owner = sync.user?['id'];
    bool active() => mounted && sync.ready && sync.user?['id'] == owner;
    bool healthy() => sync.syncChecked && sync.pendingItems == 0 && sync.status.isEmpty;
    setState(() { busy = true; message = ''; });
    try {
      if (action != 'read') {
        await sync.sync();
        if (!active()) return;
        if (!healthy()) { message = 'Selesaikan sinkronisasi dulu, lalu coba lagi.'; return; }
      }
      final data = await sync.call('/v1/recovery');
      if (!mounted || !active()) return;
      info = data;
      if (action == 'read' || (action == 'restore' && data['missing'] == 0) ||
          (action == 'remove' && data['id'] == null)) {
        return;
      }
      final label = action == 'restore' ? 'Pulihkan' : action == 'remove' ? 'Hapus cadangan'
          : data['id'] == null ? 'Buat cadangan' : 'Ganti cadangan';
      final detail = action == 'restore'
          ? "${data['missing']} titipan akan kembali di semua perangkat. Titipan yang masih ada tetap seperti sekarang."
          : action == 'remove' ? 'Hanya salinan pribadi yang dihapus. Koleksi tetap ada.'
          : data['id'] == null ? 'Simpan satu salinan titipan di akunmu?'
          : 'Salinan lama akan diganti dengan titipan yang sekarang ada di akun.';
      final confirmed = await showDialog<bool>(context: context, builder: (ctx) => AlertDialog(
        title: Text('$label?'),
        content: Text('${describe(data)}\n\n$detail'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Batal')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(label)),
        ],
      ));
      if (confirmed != true || !active()) return;
      if (!healthy()) { message = 'Ada perubahan baru. Coba lagi setelah sinkron.'; return; }
      final result = await sync.call('/v1/recovery', {'action': action, 'id': data['id'], 'rev': data['rev']});
      if (!active()) return;
      info = result;
      message = action == 'restore' ? "${result['restored']} titipan dipulihkan di akun."
          : action == 'remove' ? 'Cadangan dihapus.' : 'Cadangan disimpan.';
      if (action == 'restore') await sync.sync();
    } on ApiError catch (e) {
      message = e.status == 404 ? 'Server belum mendukung cadangan pribadi.' : e.message;
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final existing = info?['id'] != null;
    final missing = info?['missing'] as int? ?? 0;
    return ExpansionTile(
      tilePadding: EdgeInsets.zero,
      title: const Text('Cadangan titipan'),
      onExpansionChanged: (open) { if (open) operate('read'); },
      expandedCrossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text('Satu salinan di akun untuk catatan, kartu akun dan agenda pribadi. Tautan lampiran ikut disimpan. File, kalender terhubung, jurnal dan kenangan Mimi tidak disalin.'),
        const SizedBox(height: 8),
        if (busy) const LinearProgressIndicator(),
        if (message.isNotEmpty) Semantics(liveRegion: true, child: Text(message)),
        if (info != null) Text(describe(info!)),
        Wrap(spacing: 6, children: [
          TextButton(onPressed: busy ? null : () => operate('read'), child: const Text('Periksa lagi')),
          FilledButton.tonal(onPressed: busy || info == null ? null : () => operate('save'),
              child: Text(existing ? 'Ganti cadangan' : 'Buat cadangan')),
          if (missing > 0) FilledButton(onPressed: busy ? null : () => operate('restore'), child: Text('Pulihkan $missing titipan')),
          if (existing) TextButton(onPressed: busy ? null : () => operate('remove'), child: const Text('Hapus cadangan')),
        ]),
      ],
    );
  }
}
