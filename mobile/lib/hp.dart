// Fitur khusus HP Android: Bagikan ke Titip Mimi, pintasan ikon, tombol di notifikasi, dan Kunci aplikasi.
import 'dart:async';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'server.dart';

const inboxChannel = MethodChannel('id.fusionify.titip_mimi/inbox');
const lockKey = 'app_lock';
/// Setelah aplikasi ditinggal selama ini, Kunci aplikasi meminta buka lagi.
const lockAfter = Duration(seconds: 30);

class SharedFile {
  const SharedFile(this.path, this.name, this.type);
  final String path, name, type;
}

/// Kiriman dari luar aplikasi: pintasan ikon atau isi "Bagikan".
class Inbox {
  const Inbox({this.shortcut, this.text = '', this.subject = '', this.files = const [], this.skipped = 0});
  final String? shortcut;
  final String text, subject;
  final List<SharedFile> files;
  final int skipped;
}

Inbox? parseInbox(Object? raw) {
  if (raw is! Map) return null;
  final shortcut = raw['shortcut'];
  if (shortcut is String && const {'catatan', 'tumpahkan', 'keluar'}.contains(shortcut)) return Inbox(shortcut: shortcut);
  final files = [
    for (final f in (raw['files'] is List ? raw['files'] as List : const []))
      if (f is Map && f['path'] is String) SharedFile(f['path'] as String, (f['name'] ?? 'lampiran') as String, (f['type'] ?? 'application/octet-stream') as String),
  ];
  final text = raw['text'] is String ? (raw['text'] as String).trim() : '';
  final subject = raw['subject'] is String ? (raw['subject'] as String).trim() : '';
  final skipped = raw['skipped'] is num ? (raw['skipped'] as num).toInt() : 0;
  if (text.isEmpty && subject.isEmpty && files.isEmpty && skipped == 0) return null;
  return Inbox(text: text, subject: subject, files: files, skipped: skipped);
}

String _cut(String s, int max) => s.length <= max ? s : '${s.substring(0, max - 1).trimRight()}…';

/// Judul dan isi titipan dari teks yang dibagikan.
/// Subjek dipakai sebagai judul; tautan saja jadi "Tautan dari <situs>"; selain itu baris pertama.
({String title, String body}) shareDraft(String text, String subject, {int files = 0}) {
  text = text.trim();
  subject = subject.trim();
  if (subject.isNotEmpty) return (title: _cut(subject, 80), body: text);
  final lines = text.split(RegExp(r'\r?\n')).map((l) => l.trim()).where((l) => l.isNotEmpty).toList();
  if (lines.isEmpty) return (title: files > 1 ? '$files file dari HP' : files == 1 ? 'File dari HP' : 'Titipan dari HP', body: '');
  final first = lines.first;
  final link = Uri.tryParse(first);
  if (link != null && (link.scheme == 'http' || link.scheme == 'https') && link.host.isNotEmpty && !first.contains(' ')) {
    return (title: 'Tautan dari ${link.host.replaceFirst(RegExp(r'^www\.'), '')}', body: text);
  }
  final title = _cut(first, 80);
  final rest = lines.skip(1).join('\n');
  return (title: title, body: title == first ? rest : text);
}

/// Kiriman yang menunggu diproses Hari Ini.
final inboxNotifier = ValueNotifier<Inbox?>(null);

Future<Inbox?> takeInbox([MethodChannel channel = inboxChannel]) async {
  try {
    return parseInbox(await channel.invokeMethod<Object?>('take'));
  } on PlatformException {
    return null;
  } on MissingPluginException {
    return null;
  }
}

/// Tombol Selesai / Tunda yang ditekan di notifikasi selagi aplikasi tertutup.
Future<List<({String id, String action, DateTime? tappedAt})>> takeActions([MethodChannel channel = inboxChannel]) async {
  try {
    final raw = await channel.invokeMethod<List<Object?>>('actions') ?? const [];
    return [
      for (final a in raw)
        if (a is Map && a['id'] is String && (a['action'] == 'done' || a['action'] == 'snooze'))
          (
            id: a['id'] as String,
            action: a['action'] as String,
            tappedAt: a['at'] is int ? DateTime.fromMillisecondsSinceEpoch(a['at'] as int) : null,
          ),
    ];
  } on PlatformException {
    return const [];
  } on MissingPluginException {
    return const [];
  }
}

/// Unggah file yang dibagikan ke Telegram pemilik. Mengembalikan lampiran yang berhasil dan pesan bila ada yang gagal.
Future<({List<Map<String, dynamic>> added, String? problem})> uploadShared(MimiSync sync, List<SharedFile> files, String caption) async {
  final added = <Map<String, dynamic>>[];
  String? problem;
  for (final f in files) {
    try {
      final bytes = await File(f.path).readAsBytes();
      added.add(await sync.upload(bytes, name: f.name, type: f.type, caption: caption));
    } on ApiError catch (e) {
      problem = e.code == 'telegram_unlinked' ? 'Hubungkan Telegram dari Profil di web dulu, ya. File belum tersimpan.' : e.message;
      if (e.status == 401 || e.status == 409) break;
    } on FileSystemException {
      problem = 'Ada file yang belum bisa dibaca.';
    }
  }
  return (added: added, problem: problem);
}

/// Menutup aplikasi dengan sidik jari, wajah, atau kunci layar HP. Isi tetap terpasang di belakang,
/// tapi tidak terlihat dan tidak bisa disentuh sampai dibuka.
/// Layar aman: saat Kunci aplikasi menyala, Android menolak screenshot dan rekaman layar,
/// dan cuplikan di daftar aplikasi terbuka jadi kosong. Di luar Android tidak melakukan apa-apa.
Future<void> setSecureScreen(bool on, [MethodChannel channel = inboxChannel]) async {
  try {
    await channel.invokeMethod<bool>('secure', on);
  } on PlatformException {
    // HP menolak: kunci tetap jalan, hanya screenshot yang tidak dicegah.
  } on MissingPluginException {
    // Bukan Android.
  }
}

class LockGate extends StatefulWidget {
  const LockGate({super.key, required this.prefs, required this.child, this.channel = inboxChannel, this.clock});
  final SharedPreferences prefs;
  final Widget child;
  final MethodChannel channel;
  final DateTime Function()? clock;
  @override
  State<LockGate> createState() => _LockGateState();
}

class _LockGateState extends State<LockGate> with WidgetsBindingObserver {
  late bool locked = widget.prefs.getBool(lockKey) == true;
  DateTime? leftAt;
  bool busy = false;
  String note = '';
  DateTime now() => widget.clock?.call() ?? DateTime.now();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    unawaited(setSecureScreen(widget.prefs.getBool(lockKey) == true, widget.channel));
    if (locked) WidgetsBinding.instance.addPostFrameCallback((_) => unlock());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused || state == AppLifecycleState.hidden) {
      leftAt ??= now();
    } else if (state == AppLifecycleState.resumed) {
      final away = leftAt == null ? Duration.zero : now().difference(leftAt!);
      leftAt = null;
      if (!locked && widget.prefs.getBool(lockKey) == true && away >= lockAfter) {
        setState(() => locked = true);
        unlock();
      }
    }
  }

  Future<void> unlock() async {
    if (busy || !mounted) return;
    setState(() { busy = true; note = ''; });
    var ok = false;
    try {
      ok = await widget.channel.invokeMethod<bool>('unlock') ?? false;
    } on PlatformException {
      ok = false;
    } on MissingPluginException {
      // Bukan HP Android (misalnya iOS atau uji): kunci tidak didukung, jangan mengurung pemilik.
      ok = true;
    }
    if (!mounted) return;
    setState(() {
      busy = false;
      locked = !ok;
      if (!ok) note = 'Belum terbuka. Coba lagi, ya.';
    });
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Stack(children: [
      ExcludeSemantics(excluding: locked, child: TickerMode(enabled: !locked, child: widget.child)),
      if (locked)
        Positioned.fill(
          child: Material(
            color: scheme.surface,
            child: SafeArea(
              child: Center(
                child: Padding(
                  padding: const EdgeInsets.all(32),
                  child: Column(mainAxisSize: MainAxisSize.min, children: [
                    Image.asset('assets/mimi/v1/privacy.webp', width: 140, height: 140, excludeFromSemantics: true),
                    const SizedBox(height: 16),
                    Text('Ruang Iqlima terkunci', style: Theme.of(context).textTheme.titleLarge, textAlign: TextAlign.center),
                    const SizedBox(height: 8),
                    const Text('Mimi jagain titipanmu. Buka pakai sidik jari atau kunci layar HP ♡', textAlign: TextAlign.center),
                    const SizedBox(height: 20),
                    FilledButton.icon(
                      onPressed: busy ? null : unlock,
                      icon: const Icon(Icons.lock_open),
                      label: const Text('Buka'),
                    ),
                    if (note.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 12), child: Text(note, textAlign: TextAlign.center)),
                  ]),
                ),
              ),
            ),
          ),
        ),
    ]);
  }
}

/// Sakelar Kunci aplikasi di Profil.
class LockSettings extends StatefulWidget {
  const LockSettings({super.key, required this.prefs, this.channel = inboxChannel});
  final SharedPreferences prefs;
  final MethodChannel channel;
  @override
  State<LockSettings> createState() => _LockSettingsState();
}

class _LockSettingsState extends State<LockSettings> {
  late bool on = widget.prefs.getBool(lockKey) == true;
  String note = '';
  bool busy = false;

  Future<void> change(bool enable) async {
    setState(() { busy = true; note = ''; });
    try {
      if (enable) {
        if (await widget.channel.invokeMethod<bool>('lockAvailable') != true) {
          setState(() { busy = false; note = 'Pasang kunci layar (PIN, pola, atau sidik jari) di pengaturan HP dulu, ya.'; });
          return;
        }
        // Coba buka sekali supaya yakin caranya jalan sebelum aplikasi benar-benar dikunci.
        if (await widget.channel.invokeMethod<bool>('unlock') != true) {
          setState(() { busy = false; note = 'Belum jadi dikunci. Coba lagi kalau sudah siap.'; });
          return;
        }
      }
      await widget.prefs.setBool(lockKey, enable);
      await setSecureScreen(enable, widget.channel);
      setState(() {
        busy = false;
        on = enable;
        note = enable ? 'Terkunci tiap aplikasi ditinggal lebih dari 30 detik, dan layarnya tidak bisa di-screenshot ♡' : '';
      });
    } on PlatformException {
      setState(() { busy = false; note = 'Kunci aplikasi belum bisa dipakai di HP ini.'; });
    } on MissingPluginException {
      setState(() { busy = false; note = 'Kunci aplikasi hanya ada di HP Android.'; });
    }
  }

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        SwitchListTile(
          title: const Text('Kunci aplikasi'),
          subtitle: const Text('Minta sidik jari, wajah, atau kunci layar HP saat Titip Mimi dibuka. Selama menyala, layar tidak bisa di-screenshot atau direkam, dan isinya tersembunyi di daftar aplikasi terbuka.'),
          value: on,
          onChanged: busy ? null : change,
        ),
        if (note.isNotEmpty) Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 8), child: Text(note)),
      ]);
}

const exitConfirmKey = 'exit_confirm';
/// Jarak waktu tekan Kembali kedua supaya aplikasi benar-benar keluar.
const exitWindow = Duration(seconds: 2);

/// Tombol Kembali HP di halaman utama.
///
/// Di Koleksi, Agenda, atau Profil, Kembali pulang ke Hari Ini. Di Hari Ini,
/// tekan pertama hanya memberi tahu; tekan kedua dalam 2 detik baru keluar.
/// Bisa dimatikan dari Tampilan, tapi bawaannya menyala.
class ExitGuard extends StatefulWidget {
  const ExitGuard({
    super.key,
    required this.prefs,
    required this.home,
    required this.goHome,
    required this.child,
    this.leave = SystemNavigator.pop,
  });
  final SharedPreferences prefs;
  final bool home;
  final VoidCallback goHome;
  final Widget child;
  final Future<void> Function({bool? animated}) leave;
  @override
  State<ExitGuard> createState() => _ExitGuardState();
}

class _ExitGuardState extends State<ExitGuard> {
  /// Menyala selama 2 detik setelah tekan Kembali pertama di Hari Ini.
  Timer? armed;

  @override
  void dispose() {
    armed?.cancel();
    super.dispose();
  }

  void back() {
    if (!widget.home) {
      widget.goHome();
      return;
    }
    final messenger = ScaffoldMessenger.maybeOf(context);
    final again = armed?.isActive ?? false;
    if (widget.prefs.getBool(exitConfirmKey) == false || again) {
      armed?.cancel();
      messenger?.hideCurrentSnackBar();
      widget.leave();
      return;
    }
    armed = Timer(exitWindow, () {});
    messenger
      ?..hideCurrentSnackBar()
      ..showSnackBar(const SnackBar(
        content: Text('Tekan Kembali sekali lagi untuk keluar ♡'),
        duration: exitWindow,
        behavior: SnackBarBehavior.floating,
      ));
  }

  @override
  Widget build(BuildContext context) => PopScope(
        canPop: false,
        onPopInvokedWithResult: (didPop, _) {
          if (!didPop) back();
        },
        child: widget.child,
      );
}

/// Sakelar konfirmasi keluar di Tampilan.
class ExitSettings extends StatefulWidget {
  const ExitSettings({super.key, required this.prefs});
  final SharedPreferences prefs;
  @override
  State<ExitSettings> createState() => _ExitSettingsState();
}

class _ExitSettingsState extends State<ExitSettings> {
  late bool on = widget.prefs.getBool(exitConfirmKey) != false;
  @override
  Widget build(BuildContext context) => SwitchListTile(
        title: const Text('Tanya dulu sebelum keluar'),
        subtitle: const Text('Di Hari Ini, tekan Kembali dua kali untuk keluar supaya tidak tertutup karena kepencet.'),
        value: on,
        onChanged: (enable) async {
          await widget.prefs.setBool(exitConfirmKey, enable);
          if (mounted) setState(() => on = enable);
        },
      );
}
