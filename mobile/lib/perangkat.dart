// Perangkat dan riwayat masuk: HP atau browser mana saja yang sedang masuk ke akun Iqlima,
// merek dan spesifikasinya, lokasi saat masuk (sekali, atas izin), serta tombol Keluar, Laporkan, Hapus.
// Hanya pemilik akun yang bisa melihatnya; pasangan tidak.
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'server.dart';

const deviceChannel = MethodChannel('id.fusionify.titip_mimi/device');
const deviceToldKey = 'mimi_device_told';

/// Data HP ini dari Android. Di luar Android hanya sistemnya.
Future<Map<String, dynamic>> thisDevice({MethodChannel channel = deviceChannel}) async {
  try {
    final info = await channel.invokeMapMethod<String, dynamic>('info');
    if (info != null) return info..removeWhere((_, v) => v == null);
  } on Exception {
    // Bukan Android atau kanal belum ada (uji).
  }
  return {
    'kind': Platform.isIOS ? 'ios' : 'android',
    'os': Platform.isIOS ? 'iOS' : Platform.operatingSystem,
    'app': 'Ruang Iqlima',
  };
}

/// Lokasi satu kali. [ask] memunculkan izin Android bila belum diberi. null bila ditolak atau tidak ada.
Future<Map<String, dynamic>?> locateOnce({required bool ask, MethodChannel channel = deviceChannel}) async {
  try {
    return await channel.invokeMapMethod<String, dynamic>('locate', {'ask': ask});
  } on Exception {
    return null;
  }
}

/// Penjelasan sebelum izin lokasi Android muncul.
Future<bool> askLocation(BuildContext context) async =>
    await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        icon: const Icon(Icons.location_on_outlined),
        title: const Text('Catat lokasi saat masuk?'),
        content: const Text(
          'Mimi menyimpan lokasi HP ini sekali saja, sekarang, ke riwayat masuk. '
          'Gunanya: kalau suatu hari ada yang masuk ke akunmu dari tempat asing, kamu langsung tahu.\n\n'
          'Lokasi tidak dilacak terus. Yang bisa melihatnya hanya akunmu di Ruang Iqlima, pasangan tidak.',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Lewati')),
          FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Izinkan')),
        ],
      ),
    ) ??
    false;

/// Dipasang di main(): setelah masuk ([fresh]) kirim data HP dan lokasi; saat dibuka, kirim ulang bila data HP berubah.
Future<void> reportDevice(MimiSync sync, {required bool fresh, GlobalKey<NavigatorState>? nav, MethodChannel channel = deviceChannel}) async {
  if (!sync.signedIn) return;
  final device = await thisDevice(channel: channel);
  final told = jsonEncode(device);
  if (!fresh && sync.prefs.getString(deviceToldKey) == told) return;
  Map<String, dynamic>? location;
  if (fresh) {
    var allowed = false;
    try {
      allowed = await channel.invokeMethod<bool>('locationAllowed') ?? false;
    } on Exception {
      allowed = false;
    }
    var ask = false;
    final context = nav?.currentContext;
    // Izin sistem mungkin diberikan hanya untuk cuaca. Minta persetujuan login tersendiri.
    if (context != null && context.mounted) ask = await askLocation(context);
    if (ask) location = await locateOnce(ask: !allowed, channel: channel);
  }
  try {
    await sync.call('/v1/devices/current', {'device': device, if (location != null) 'location': location});
    await sync.prefs.setString(deviceToldKey, told);
  } on ApiError {
    // Dicoba lagi saat aplikasi dibuka berikutnya.
  }
}

class DeviceInfo {
  const DeviceInfo(this.raw);
  final Map<String, dynamic> raw;
  String? s(String k) => raw[k] is String && (raw[k] as String).isNotEmpty ? raw[k] as String : null;
  int? n(String k) => raw[k] is num ? (raw[k] as num).toInt() : null;
  String get kind => s('kind') ?? '';

  /// "Galaxy A54 Iqlima" atau "Samsung SM-A546E".
  String? get title => s('name') ?? [s('brand'), s('model')].whereType<String>().join(' ').trim().nullIfEmpty;

  /// Baris spesifikasi untuk kartu perangkat.
  List<String> get specs => [
        [s('brand'), s('model')].whereType<String>().join(' '),
        [s('os'), s('osVersion')].whereType<String>().join(' '),
        [
          if (n('ramMb') != null) 'RAM ${gb(n('ramMb')! / 1024)}',
          if (n('storageGb') != null) 'Penyimpanan ${n('storageGb')} GB',
          if (s('screen') != null) 'Layar ${s('screen')!.replaceAll('x', ' x ')}',
          if (s('cpu') != null) 'Prosesor ${s('cpu')}',
        ].join(' · '),
        [s('app'), s('appVersion')].whereType<String>().join(' '),
      ].where((l) => l.trim().isNotEmpty).toList();
}

String gb(double v) => v >= 10 ? '${v.round()} GB' : '${(v * 10).round() / 10} GB'.replaceAll('.', ',');

extension on String {
  String? get nullIfEmpty => isEmpty ? null : this;
}

class Place {
  const Place(this.lat, this.lng, this.accuracy, this.name);
  factory Place.fromJson(Map j) => Place((j['lat'] as num).toDouble(), (j['lng'] as num).toDouble(), (j['accuracy'] as num?)?.toDouble(), '${j['place'] ?? ''}');
  final double lat, lng;
  final double? accuracy;
  final String name;
  String get label => [
        name.isEmpty ? '${lat.toStringAsFixed(5)}, ${lng.toStringAsFixed(5)}' : name,
        if (accuracy != null) '(kurang lebih ${accuracy!.round()} m)',
      ].join(' ');
}

const methodNames = {'google': 'Google', 'google-hp': 'Google (aplikasi HP)', 'telegram': 'Telegram', 'code': 'kode dari web', 'lama': 'sebelum riwayat dicatat'};

class SignedDevice {
  SignedDevice.fromJson(Map<String, dynamic> j)
      : id = '${j['id']}',
        current = j['current'] == true,
        method = '${j['method'] ?? ''}',
        ip = '${j['ip'] ?? ''}',
        agent = '${j['agent'] ?? ''}',
        device = j['device'] is Map ? DeviceInfo(Map<String, dynamic>.from(j['device'] as Map)) : null,
        place = j['location'] is Map ? Place.fromJson(j['location'] as Map) : null,
        signedInAt = DateTime.tryParse('${j['signedInAt']}')?.toLocal() ?? DateTime.now(),
        lastSeenAt = DateTime.tryParse('${j['lastSeenAt']}')?.toLocal() ?? DateTime.now();
  final String id, method, ip, agent;
  final bool current;
  final DeviceInfo? device;
  final Place? place;
  final DateTime signedInAt, lastSeenAt;
  String get title => device?.title ?? (agent.isNotEmpty ? agent : 'Perangkat lama');
}

class LoginEntry {
  LoginEntry.fromJson(Map<String, dynamic> j)
      : id = '${j['id']}',
        at = DateTime.tryParse('${j['at']}')?.toLocal() ?? DateTime.now(),
        method = '${j['method'] ?? ''}',
        ip = '${j['ip'] ?? ''}',
        agent = '${j['agent'] ?? ''}',
        device = j['device'] is Map ? DeviceInfo(Map<String, dynamic>.from(j['device'] as Map)) : null,
        place = j['location'] is Map ? Place.fromJson(j['location'] as Map) : null,
        active = j['active'] == true,
        current = j['current'] == true,
        reported = j['reported'] == true;
  final String id, method, ip, agent;
  final DateTime at;
  final DeviceInfo? device;
  final Place? place;
  final bool active, current, reported;
  String get title => device?.title ?? (agent.isNotEmpty ? agent : 'Perangkat tidak dikenal');
  String get status => reported ? 'Dilaporkan' : current ? 'Perangkat ini' : active ? 'Masih masuk' : 'Sudah keluar';
}

const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
String whenText(DateTime d) => '${d.day} ${_months[d.month - 1]} ${d.year}, ${d.hour.toString().padLeft(2, '0')}.${d.minute.toString().padLeft(2, '0')}';
String agoText(DateTime d, DateTime now) {
  final m = now.difference(d).inMinutes;
  if (m < 2) return 'baru saja';
  if (m < 60) return '$m menit lalu';
  if (m < 24 * 60) return '${m ~/ 60} jam lalu';
  final days = DateUtils.dateOnly(now).difference(DateUtils.dateOnly(d)).inDays;
  return days == 1 ? 'kemarin' : '$days hari lalu';
}

IconData deviceIcon(DeviceInfo? d, String agent) => switch (d?.kind) {
      'android' || 'ios' => Icons.smartphone_outlined,
      'extension' => Icons.extension_outlined,
      'windows' => Icons.laptop_windows_outlined,
      _ => agent.contains('Android') || agent.contains('iOS') ? Icons.smartphone_outlined : agent.isEmpty ? Icons.devices_other_outlined : Icons.laptop_outlined,
    };

/// Halaman Profil > Perangkat dan riwayat masuk.
class DevicesPage extends StatefulWidget {
  const DevicesPage({super.key, required this.sync, this.channel = deviceChannel, this.clock});
  final MimiSync sync;
  final MethodChannel channel;
  final DateTime Function()? clock;
  @override
  State<DevicesPage> createState() => _DevicesPageState();
}

class _DevicesPageState extends State<DevicesPage> {
  List<SignedDevice> devices = [];
  List<LoginEntry> logins = [];
  bool loading = true;
  String error = '';
  DateTime get now => widget.clock?.call() ?? DateTime.now();

  @override
  void initState() {
    super.initState();
    unawaited(load());
  }

  Future<void> load() async {
    if (!widget.sync.signedIn) {
      setState(() => loading = false);
      return;
    }
    setState(() { loading = true; error = ''; });
    try {
      final d = await widget.sync.call('/v1/devices');
      final l = await widget.sync.call('/v1/logins');
      if (!mounted) return;
      setState(() {
        devices = (d['devices'] as List).whereType<Map>().map((j) => SignedDevice.fromJson(Map<String, dynamic>.from(j))).toList();
        logins = (l['logins'] as List).whereType<Map>().map((j) => LoginEntry.fromJson(Map<String, dynamic>.from(j))).toList();
        loading = false;
      });
    } on ApiError catch (e) {
      if (mounted) setState(() { loading = false; error = e.message; });
    }
  }

  void say(String text) => ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(content: Text(text)));

  Future<bool> confirm(String title, String body, String action, {bool danger = false}) async =>
      await showDialog<bool>(
        context: context,
        builder: (c) => AlertDialog(
          title: Text(title),
          content: Text(body),
          actions: [
            TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Batal')),
            FilledButton(
              style: danger ? FilledButton.styleFrom(backgroundColor: Theme.of(c).colorScheme.error, foregroundColor: Theme.of(c).colorScheme.onError) : null,
              onPressed: () => Navigator.pop(c, true),
              child: Text(action),
            ),
          ],
        ),
      ) ??
      false;

  Future<void> run(Future<void> Function() action) async {
    try {
      await action();
    } on ApiError catch (e) {
      say(e.message);
    }
    if (mounted && widget.sync.signedIn) await load();
  }

  Future<void> signOut(SignedDevice d) async {
    if (d.current) {
      if (!await confirm('Keluar dari HP ini?', 'Titipan di HP ini tetap ada. Untuk masuk lagi, pakai Google atau Telegram dari Akun dan sinkron.', 'Keluar')) return;
      await widget.sync.logout();
      if (mounted) Navigator.of(context).maybePop();
      return;
    }
    if (!await confirm('Keluarkan ${d.title}?', 'Perangkat itu harus masuk lagi kalau mau membuka Ruang Iqlima.', 'Keluarkan')) return;
    await run(() async {
      await widget.sync.call('/v1/devices/${d.id}/sign-out', {});
      say('${d.title} sudah dikeluarkan.');
    });
  }

  Future<void> report(String path, String title, bool here) async {
    if (!await confirm(
      'Bukan kamu yang masuk?',
      '$title akan langsung dikeluarkan dan ditandai dilaporkan. Mimi juga mengabari lewat Telegram. '
          'Setelah itu, amankan akun Google atau Telegram-mu.${here ? '\n\nIni perangkat yang sedang kamu pakai, jadi HP ini ikut keluar.' : ''}',
      'Laporkan',
      danger: true,
    )) {
      return;
    }
    try {
      final r = await widget.sync.call(path, {});
      if (r['signedOutHere'] == true) {
        await widget.sync.logout();
        if (mounted) Navigator.of(context).maybePop();
        return;
      }
      say('Laporan diterima. Perangkat itu sudah dikeluarkan.');
    } on ApiError catch (e) {
      say(e.message);
    }
    if (mounted) await load();
  }

  Future<void> forget(LoginEntry l) async {
    if (!await confirm('Hapus dari riwayat?', l.active
        ? 'Catatan ini hilang dari riwayat. Perangkatnya tetap masuk; keluarkan dari daftar perangkat kalau perlu.'
        : 'Catatan masuk ini dihapus dari server.', 'Hapus')) {
      return;
    }
    await run(() async {
      await widget.sync.call('/v1/logins/${l.id}/remove', {});
      say('Dihapus dari riwayat.');
    });
  }

  Future<void> signOutOthers() async {
    if (!await confirm('Keluarkan semua perangkat lain?', 'Semua HP dan browser selain yang ini harus masuk lagi.', 'Keluarkan semua')) return;
    await run(() async {
      final r = await widget.sync.call('/v1/devices/sign-out-others', {});
      say('${r['signedOut'] ?? 0} perangkat dikeluarkan.');
    });
  }

  Future<void> openMap(Place p) async {
    var opened = false;
    try {
      opened = await widget.channel.invokeMethod<bool>('openMap', {'lat': p.lat, 'lng': p.lng}) ?? false;
    } on Exception {
      opened = false;
    }
    if (!opened) {
      await Clipboard.setData(ClipboardData(text: '${p.lat}, ${p.lng}'));
      say('Belum ada aplikasi peta. Koordinatnya sudah disalin.');
    }
  }

  Widget section(String title, String? note, List<Widget> children) {
    final t = Theme.of(context).textTheme;
    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(title, style: t.titleMedium),
          if (note != null) Padding(padding: const EdgeInsets.only(top: 2), child: Text(note, style: t.bodySmall)),
          const SizedBox(height: 8),
          ...children,
        ]),
      ),
    );
  }

  Widget badge(String text, {bool strong = false, bool danger = false}) {
    final c = Theme.of(context).colorScheme;
    final bg = danger ? c.errorContainer : strong ? c.primaryContainer : c.surfaceContainerHighest;
    final fg = danger ? c.onErrorContainer : strong ? c.onPrimaryContainer : c.onSurfaceVariant;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(999)),
      child: Text(text, style: Theme.of(context).textTheme.labelSmall?.copyWith(color: fg)),
    );
  }

  Widget line(IconData icon, String text, {Widget? trailing}) => Padding(
        padding: const EdgeInsets.only(top: 4),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Padding(padding: const EdgeInsets.only(top: 2), child: Icon(icon, size: 16, color: Theme.of(context).colorScheme.onSurfaceVariant)),
          const SizedBox(width: 8),
          Expanded(child: Text(text, style: Theme.of(context).textTheme.bodySmall)),
          if (trailing != null) trailing,
        ]),
      );

  Widget deviceTile(SignedDevice d) {
    final c = Theme.of(context).colorScheme;
    return Container(
      margin: const EdgeInsets.only(top: 8),
      padding: const EdgeInsets.fromLTRB(12, 10, 12, 6),
      decoration: BoxDecoration(
        border: Border.all(color: d.current ? c.primary : c.outlineVariant),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Icon(deviceIcon(d.device, d.agent), color: c.primary),
          const SizedBox(width: 10),
          Expanded(child: Text(d.title, style: Theme.of(context).textTheme.titleSmall)),
          if (d.current) badge('Perangkat ini', strong: true),
        ]),
        for (final spec in d.device?.specs ?? const <String>[]) line(Icons.memory_outlined, spec),
        // Tanpa data HP, judul kartu sudah berupa ringkasan browser; tidak perlu diulang.
        line(Icons.login, 'Masuk ${whenText(d.signedInAt)} lewat ${methodNames[d.method] ?? d.method}${d.ip.isEmpty ? '' : ' · IP ${d.ip}'}'),
        line(Icons.schedule, 'Terakhir aktif ${d.current ? 'sekarang' : agoText(d.lastSeenAt, now)}'),
        if (d.place case final p?)
          line(Icons.location_on_outlined, 'Lokasi saat masuk: ${p.label}',
              trailing: TextButton(onPressed: () => openMap(p), child: const Text('Lihat peta')))
        else
          line(Icons.location_off_outlined, 'Lokasi saat masuk tidak dicatat'),
        Wrap(alignment: WrapAlignment.end, spacing: 4, children: [
          TextButton.icon(
            style: TextButton.styleFrom(foregroundColor: c.error),
            icon: const Icon(Icons.flag_outlined, size: 18),
            label: const Text('Laporkan'),
            onPressed: () => report('/v1/devices/${d.id}/report', d.title, d.current),
          ),
          OutlinedButton.icon(
            icon: const Icon(Icons.logout, size: 18),
            label: Text(d.current ? 'Keluar dari HP ini' : 'Keluarkan'),
            onPressed: () => signOut(d),
          ),
        ]),
      ]),
    );
  }

  Widget loginTile(LoginEntry l) {
    final c = Theme.of(context).colorScheme;
    return Container(
      margin: const EdgeInsets.only(top: 8),
      padding: const EdgeInsets.fromLTRB(12, 10, 12, 4),
      decoration: BoxDecoration(
        color: l.reported ? c.errorContainer.withValues(alpha: .35) : null,
        border: Border.all(color: l.reported ? c.error : c.outlineVariant),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Icon(deviceIcon(l.device, l.agent), size: 20, color: c.onSurfaceVariant),
          const SizedBox(width: 10),
          Expanded(child: Text(l.title, style: Theme.of(context).textTheme.titleSmall)),
          badge(l.status, strong: l.current, danger: l.reported),
        ]),
        line(Icons.login, '${whenText(l.at)} lewat ${methodNames[l.method] ?? l.method}'),
        if (l.device != null && l.device!.specs.isNotEmpty) line(Icons.memory_outlined, l.device!.specs.take(2).join(' · ')),
        if (l.agent.isNotEmpty || l.ip.isNotEmpty) line(Icons.public, [l.agent, if (l.ip.isNotEmpty) 'IP ${l.ip}'].where((x) => x.isNotEmpty).join(' · ')),
        if (l.place case final p?)
          line(Icons.location_on_outlined, p.label, trailing: TextButton(onPressed: () => openMap(p), child: const Text('Lihat peta'))),
        Wrap(alignment: WrapAlignment.end, spacing: 4, children: [
          if (!l.reported)
            TextButton.icon(
              style: TextButton.styleFrom(foregroundColor: c.error),
              icon: const Icon(Icons.flag_outlined, size: 18),
              label: const Text('Laporkan'),
              onPressed: () => report('/v1/logins/${l.id}/report', l.title, l.current),
            ),
          TextButton.icon(icon: const Icon(Icons.delete_outline, size: 18), label: const Text('Hapus'), onPressed: () => forget(l)),
        ]),
      ]),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (!widget.sync.signedIn) {
      return section('Belum ada akun', null, [
        const Text('Sambungkan akun dulu di Profil > Akun dan sinkron. Setelah itu, semua HP dan browser yang masuk ke akunmu muncul di sini.'),
      ]);
    }
    if (loading && devices.isEmpty && logins.isEmpty) {
      return const Padding(padding: EdgeInsets.all(32), child: Center(child: CircularProgressIndicator()));
    }
    if (error.isNotEmpty) {
      return section('Belum bisa memuat', error, [
        Align(alignment: Alignment.centerRight, child: FilledButton.tonal(onPressed: load, child: const Text('Coba lagi'))),
      ]);
    }
    final others = devices.where((d) => !d.current).length;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      section(
        'Perangkat yang sedang masuk (${devices.length})',
        'Merek, spesifikasi, dan lokasi diambil saat perangkat itu masuk.',
        [
          for (final d in devices) deviceTile(d),
          if (others > 0)
            Padding(
              padding: const EdgeInsets.only(top: 10),
              child: OutlinedButton.icon(
                icon: const Icon(Icons.phonelink_erase_outlined),
                label: Text('Keluarkan $others perangkat lain'),
                onPressed: signOutOthers,
              ),
            ),
        ],
      ),
      const SizedBox(height: 12),
      section(
        'Riwayat masuk',
        logins.isEmpty ? 'Belum ada catatan.' : 'Disimpan 180 hari. Laporkan yang bukan kamu; perangkatnya langsung dikeluarkan.',
        [for (final l in logins) loginTile(l)],
      ),
      const SizedBox(height: 12),
      Text(
        'Halaman ini hanya untuk akunmu. Pasangan tidak bisa melihat perangkat, lokasi, atau riwayat masukmu.',
        style: Theme.of(context).textTheme.bodySmall,
        textAlign: TextAlign.center,
      ),
    ]);
  }
}
