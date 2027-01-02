import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'sheet.dart';
import 'fokus.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'entry.dart';
import 'device_reminders.dart';
import 'daily_list.dart';
import 'editor.dart';
import 'journal.dart';
import 'jurnal.dart' show journalRevision, profileField, focusKey;
import 'mimi_manja.dart';
import 'iqlima.dart';
import 'server.dart';
import 'teman.dart';
import 'berdua.dart';
import 'harian.dart';
import 'hp.dart';
import 'splash.dart';
import 'baca_foto.dart';
import 'rapor.dart';
import 'langganan.dart';
import 'luma.dart';
import 'perangkat.dart';
import 'sekitar.dart';
import 'almanak.dart';
import 'almanak_ui.dart';

final prefsProvider = Provider<SharedPreferences>(
  (ref) => throw StateError('Penyimpanan belum siap'),
);
final themeProvider = StateProvider<ThemeMode>((ref) {
  final prefs = ref.watch(prefsProvider);
  void refresh() => ref.invalidateSelf();
  journalRevision.addListener(refresh);
  ref.onDispose(() => journalRevision.removeListener(refresh));
  var key = prefs.getString('theme');
  try {
    final saved = jsonDecode(prefs.getString('mimi-theme-v1') ?? 'null');
    if (saved is Map && (saved['mode'] == 'light' || saved['mode'] == 'dark')) key = saved['mode'] as String;
  } on FormatException {
    // Pertahankan pilihan lokal pada perangkat lama.
  }
  return key == 'dark' ? ThemeMode.dark : ThemeMode.light;
});
final manjaProvider = StateProvider<bool>(
  (ref) => ref.watch(prefsProvider).getBool(manjaKey) ?? true,
);
// Dihitung sekali per peluncuran: berapa hari sejak kunjungan terakhir,
// lalu catat hari ini sebagai kunjungan terbaru.
final daysAwayProvider = Provider<int>((ref) {
  final prefs = ref.watch(prefsProvider);
  final now = DateTime.now();
  final away = mimiDaysAway(prefs.getString(manjaLastVisitKey), now);
  prefs.setString(manjaLastVisitKey, mimiDayKey(now));
  return away;
});
// Akun Mimi dan sinkron dengan web. Tanpa akun, semuanya tetap tersimpan di HP.
final syncProvider = Provider<MimiSync>((ref) {
  final sync = MimiSync(ref.watch(prefsProvider));
  ref.onDispose(sync.dispose);
  return sync;
});
// Surat dan rencana berdua (butuh akun dan pasangan yang tersambung).
final partnerProvider = Provider<Partner>((ref) {
  final partner = Partner(ref.watch(syncProvider));
  ref.onDispose(partner.dispose);
  return partner;
});
final entriesProvider = StateNotifierProvider<Entries, List<Entry>>((ref) {
  final entries = Entries(ref.watch(prefsProvider));
  final sync = ref.watch(syncProvider);
  entries.stamp = sync.stamp;
  entries.afterWrite = sync.schedule;
  sync.attach(read: () => entries.current, writeQuiet: entries.replaceQuiet);
  return entries;
});

class Entries extends StateNotifier<List<Entry>> {
  Entries(this.prefs) : super(readStored(prefs));
  static List<Entry> readStored(SharedPreferences prefs) =>
    (jsonDecode(prefs.getString('entries') ?? '[]') as List)
      .map((j) => Entry.fromJson(j)).toList();
  final SharedPreferences prefs;
  /// Diisi sinkron: memberi updatedAt pada yang berubah dan mencatat yang dihapus.
  List<Entry> Function(List<Entry> prev, List<Entry> next)? stamp;
  void Function()? afterWrite;
  List<Entry> get current => state;
  Future<void> _tail = Future.value();
  Future<void> put(Entry item) =>
      _write(() => [item, ...state.where((e) => e.id != item.id)]);
  Future<void> putAll(List<Entry> items) {
    final ids = items.map((e) => e.id).toSet();
    return _write(() => [...items, ...state.where((e) => !ids.contains(e.id))]);
  }
  Future<void> remove(String id) =>
      _write(() => state.where((e) => e.id != id).toList());
  /// Data dari server: disimpan tanpa ditandai sebagai perubahan di HP.
  Future<void> replaceQuiet(List<Entry> next) => _write(() => next, quiet: true);
  Future<void> _write(List<Entry> Function() change, {bool quiet = false}) {
    final operation = _tail.then((_) async {
      var next = change();
      if (!quiet && stamp != null) next = stamp!(state, next);
      if (!await prefs.setString(
        'entries',
        jsonEncode(next.map((e) => e.toJson()).toList()),
      )) {
        throw StateError('Gagal menyimpan');
      }
      state = next;
      if (!quiet) afterWrite?.call();
      if (prefs.getBool(reminderPreference) == true) await syncDeviceReminders(prefs, next);
      // Tidak ditunggu: widget layar utama tidak boleh menahan penyimpanan titipan.
      unawaited(updateHomeWidget(next));
    });
    _tail = operation.catchError((Object _) {});
    return operation;
  }
}

const pages = ['Hari Ini', 'Koleksi', 'Agenda', 'Profil'];
const paths = ['/', '/koleksi', '/agenda', '/profil'];
const icons = [
  Icons.wb_sunny_outlined,
  Icons.collections_bookmark_outlined,
  Icons.calendar_month_outlined,
  Icons.person_outline,
];
/// Kunci navigator utama: dipakai untuk dialog yang muncul di luar halaman (izin lokasi saat masuk).
final rootNavigatorKey = GlobalKey<NavigatorState>();
final router = GoRouter(
  navigatorKey: rootNavigatorKey,
  routes: [
    for (var i = 0; i < paths.length; i++)
      GoRoute(
        path: paths[i],
        pageBuilder: (context, state) => CustomTransitionPage<void>(
          key: state.pageKey,
          transitionDuration: MediaQuery.disableAnimationsOf(context)
              ? Duration.zero
              : const Duration(milliseconds: 180),
          reverseTransitionDuration: Duration.zero,
          transitionsBuilder: (context, animation, secondary, child) =>
              FadeTransition(opacity: animation, child: child),
          child: Room(index: paths.indexOf(state.uri.path),
              reminder: state.uri.queryParameters['reminder']),
        ),
      ),
  ],
);
Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final prefs = await SharedPreferences.getInstance();
  loadCalendar(prefs);
  MimiSync.deviceReporter = (sync, fresh) => reportDevice(sync, fresh: fresh, nav: rootNavigatorKey);
  Future<void> openPending() async {
    final id = await reminderChannel.invokeMethod<String>('take');
    if (id != null) router.go(Uri(path: id == focusNotificationId ? '/' : '/agenda', queryParameters: {'reminder': id}).toString());
  }
  reminderChannel.setMethodCallHandler((call) async {
    if (call.method == 'available') await openPending();
  });
  // Bagikan ke Titip Mimi dan pintasan ikon: diserahkan ke Hari Ini.
  Future<void> pullInbox() async {
    final inbox = await takeInbox();
    if (inbox == null) return;
    router.go('/');
    inboxNotifier.value = inbox;
  }
  inboxChannel.setMethodCallHandler((call) async {
    if (call.method == 'available') await pullInbox();
  });
  WidgetsBinding.instance.addPostFrameCallback((_) async {
    try { await openPending(); } on Exception { /* Unsupported host. */ }
    await pullInbox();
    if (prefs.getBool(reminderPreference) == true) {
      await syncFocusReminder(prefs);
      await syncDeviceReminders(prefs, Entries.readStored(prefs));
    } else {
      await syncFocusReminder(prefs, cancel: true);
    }
    unawaited(updateHomeWidget(Entries.readStored(prefs)));
  });
  runApp(
    ProviderScope(
      overrides: [prefsProvider.overrideWithValue(prefs)],
      child: const MimiApp(splash: true),
    ),
  );
}

class MimiApp extends ConsumerWidget {
  const MimiApp({super.key, this.splash = false});
  /// Layar pembuka Mimi; hanya dinyalakan saat aplikasi benar-benar dibuka di HP.
  final bool splash;
  ThemeData theme(Brightness b) {
    final dark = b == Brightness.dark;
    final colors =
        ColorScheme.fromSeed(
          seedColor: const Color(0xff96395f),
          brightness: b,
        ).copyWith(
          primary: Color(dark ? 0xffffa9c8 : 0xff96395f),
          surface: Color(dark ? 0xff302730 : 0xfffffcf8),
          onSurface: Color(dark ? 0xfffaecf2 : 0xff402e39),
          onSurfaceVariant: Color(dark ? 0xffd7c2ce : 0xff705965),
          outlineVariant: Color(dark ? 0xff574650 : 0xffe9d5da),
        );
    OutlineInputBorder field(Color color, [double width = 1]) => OutlineInputBorder(
      borderRadius: BorderRadius.circular(14),
      borderSide: BorderSide(color: color, width: width),
    );
    return ThemeData(
      useMaterial3: true,
      colorScheme: colors,
      scaffoldBackgroundColor: Color(dark ? 0xff241c23 : 0xfffbf3f4),
      cardTheme: CardThemeData(
        color: colors.surface,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(20),
          side: BorderSide(color: colors.outlineVariant),
        ),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: colors.surface,
        indicatorColor: Color(dark ? 0xff593348 : 0xfff8dfe8),
        elevation: 0,
      ),
      // Satu bentuk untuk semua chip: bulat seperti tombol.
      chipTheme: ChipThemeData(
        shape: StadiumBorder(side: BorderSide(color: colors.outlineVariant)),
      ),
      // Judul halaman serif seperti judul Ruang Iqlima di Hari Ini.
      appBarTheme: AppBarTheme(
        backgroundColor: Color(dark ? 0xff241c23 : 0xfffbf3f4),
        surfaceTintColor: Colors.transparent,
        titleTextStyle: TextStyle(fontFamily: 'serif', fontSize: 21, fontWeight: FontWeight.w700, color: colors.onSurface),
      ),
      // Tanpa garis atas-bawah saat dibuka: di HP garis itu menumpuk jadi garis tebal.
      expansionTileTheme: const ExpansionTileThemeData(shape: Border(), collapsedShape: Border()),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: colors.surface,
        border: field(colors.outlineVariant),
        enabledBorder: field(Color.alphaBlend(colors.onSurface.withAlpha(28), colors.outlineVariant)),
        focusedBorder: field(colors.primary, 2),
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
      ),
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) => MaterialApp.router(
    title: 'Titip Mimi',
    debugShowCheckedModeBanner: false,
    locale: const Locale('id'),
    supportedLocales: const [Locale('id')],
    localizationsDelegates: GlobalMaterialLocalizations.delegates,
    theme: theme(Brightness.light),
    darkTheme: theme(Brightness.dark),
    themeMode: ref.watch(themeProvider),
    routerConfig: router,
    // Bilah status dan navigasi HP ikut warna aplikasi (tidak abu-abu terang di mode gelap).
    builder: (context, child) {
      final dark = Theme.of(context).brightness == Brightness.dark;
      return AnnotatedRegion<SystemUiOverlayStyle>(
        value: SystemUiOverlayStyle(
          statusBarColor: Colors.transparent,
          statusBarIconBrightness: dark ? Brightness.light : Brightness.dark,
          statusBarBrightness: dark ? Brightness.dark : Brightness.light,
          systemNavigationBarColor: Color(dark ? 0xff241c23 : 0xfffbf3f4),
          systemNavigationBarIconBrightness: dark ? Brightness.light : Brightness.dark,
          systemNavigationBarContrastEnforced: false,
        ),
        child: LockGate(
          prefs: ref.read(prefsProvider),
          child: splash ? MimiSplash(child: child ?? const SizedBox.shrink()) : child ?? const SizedBox.shrink(),
        ),
      );
    },
  );
}

class Room extends ConsumerStatefulWidget {
  const Room({super.key, required this.index, this.reminder});
  final String? reminder;
  final int index;
  @override
  ConsumerState<Room> createState() => _RoomState();
}

class _RoomState extends ConsumerState<Room> {
  Timer? timer, bubbleTimer;
  MimiSaid? bubble;
  final searchField = TextEditingController();
  String agendaQuery = '';
  String query = '', filter = 'Semua';
  AppLifecycleListener? lifecycle;
  @override
  void initState() {
    super.initState();
    openReminder();
    unawaited(checkCalendar());
    // Jam di layar cukup diperbarui tiap 30 detik; lebih jarang berarti lebih hemat baterai di HP kecil.
    timer = Timer.periodic(const Duration(seconds: 30), (_) { if (mounted) setState(() {}); });
    inboxNotifier.addListener(handleInbox);
    lifecycle = AppLifecycleListener(onResume: () {
      unawaited(checkCalendar());
      applyActions();
      readPhotos();
    });
    WidgetsBinding.instance.addPostFrameCallback((_) {
      handleInbox();
      applyActions();
      readPhotos();
    });
  }

  Future<void> checkCalendar() async {
    final prefs=ref.read(prefsProvider);
    if(await refreshCalendar(prefs,ref.read(syncProvider).server) && mounted){
      journalRevision.value++;
      resyncReminders();
      setState(() {});
    }
  }

  // Baca tulisan di foto lampiran supaya nota bisa dicari dari isinya. Jalan pelan-pelan,
  // beberapa foto sekali buka, hanya saat sudah masuk akun.
  Future<void> readPhotos() async {
    if (widget.index != 0) return;
    await readAttachmentPhotos(
      entries: ref.read(entriesProvider),
      sync: ref.read(syncProvider),
      prefs: ref.read(prefsProvider),
      put: (e) => ref.read(entriesProvider.notifier).put(e),
      fresh: (id) => ref.read(entriesProvider).where((x) => x.id == id).firstOrNull,
    );
  }

  // Tombol Selesai / Tunda di notifikasi, ditekan saat aplikasi tertutup.
  Future<void> applyActions() async {
    final actions = await takeActions();
    for (final a in actions) {
      if (!mounted) return;
      final e = ref.read(entriesProvider).where((x) => x.id == a.id).firstOrNull;
      if (e == null || e.done) continue;
      // Jam Android dan Flutter harus sama meskipun aplikasi baru dibuka beberapa menit kemudian.
      // AlarmManager hanya menyimpan milidetik, sedangkan DateTime juga memuat mikrodetik.
      final dueMs = e.due?.millisecondsSinceEpoch;
      final tapMs = a.tappedAt?.millisecondsSinceEpoch;
      if (dueMs == null || (tapMs != null && dueMs > tapMs)) continue;
      await update(e, snooze: a.action == 'snooze', tappedAt: a.tappedAt);
    }
  }

  // Pintasan ikon dan Bagikan ke Titip Mimi. Hanya Hari Ini yang memproses, sekali saja.
  void handleInbox() {
    final inbox = inboxNotifier.value;
    if (inbox == null || widget.index != 0 || !mounted) return;
    inboxNotifier.value = null;
    switch (inbox.shortcut) {
      case 'catatan':
        edit(null, 'Catatan');
      case 'tumpahkan':
        dump();
      case 'keluar':
        openSheet(() => OutCard(prefs: ref.read(prefsProvider), onAllPacked: () => say('task')));
      default:
        shareIn(inbox);
    }
  }

  void shareIn(Inbox inbox) {
    final sync = ref.read(syncProvider);
    final draft = shareDraft(inbox.text, inbox.subject, files: inbox.files.length);
    final notes = [
      if (inbox.files.isNotEmpty && !sync.signedIn) 'Foto dan file disimpan lewat akun dan Telegram. Sambungkan di Profil dulu, ya. Teksnya tetap Mimi catat.',
      if (inbox.skipped > 0) '${inbox.skipped} file dilewati (lebih dari 20 MB, lebih dari 5 file, atau tidak terbaca).',
    ];
    if (notes.isNotEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(notes.join(' '))));
    }
    Navigator.push(
      context,
      MaterialPageRoute<void>(
        builder: (_) => EntryEditor(
          draft: Entry(id: '', kind: 'Catatan', title: draft.title, body: draft.body),
          initialKind: 'Catatan',
          save: (entry) async {
            final store = ref.read(entriesProvider.notifier);
            await store.put(entry);
            say(entry.time != null ? 'agenda' : 'saved');
            if (inbox.files.isEmpty || !sync.signedIn) return;
            final result = await uploadShared(sync, inbox.files, entry.title);
            if (result.added.isNotEmpty) {
              final current = ref.read(entriesProvider).where((x) => x.id == entry.id).firstOrNull ?? entry;
              await store.put(Entry.fromJson({...current.toJson(), 'attachments': [...current.attachments, ...result.added]}));
            }
            if (!mounted) return;
            ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(result.problem ??
                '${result.added.length} file tersimpan di Telegram-mu dan menempel di titipan ini ♡')));
          },
        ),
      ),
    );
  }

  @override
  void didUpdateWidget(Room oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.reminder != oldWidget.reminder) openReminder();
  }

  void openReminder() {
    final id = widget.reminder;
    if (id == null) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (id == focusNotificationId) {
        router.go('/');
        unawaited(focus());
        return;
      }
      if (id.startsWith('care:') || id.startsWith('calendar:')) {
        // Notifikasi jaga diri: kembali ke Hari Ini, kartunya ada di sana.
        router.go('/');
        return;
      }
      // Acara Luma ("luma:<id>:eve" atau ":2h") membuka agendanya.
      final entryId = id.startsWith('luma:') ? id.substring(5, id.lastIndexOf(':')) : id;
      final matches = ref.read(entriesProvider).where((e) => e.id == entryId);
      router.go('/agenda');
      if (matches.isNotEmpty) {
        detail(matches.first);
      } else {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:
          Text(id == '__test__' ? 'Tes pengingat Mimi sampai ♡' : 'Agenda ini sudah tidak ada.')));
      }
    });
  }

  @override
  void dispose() {
    inboxNotifier.removeListener(handleInbox);
    lifecycle?.dispose();
    searchField.dispose();
    timer?.cancel();
    bubbleTimer?.cancel();
    super.dispose();
  }

  // Gelembung Mimi manja. Pemanis saja: kabar penting tetap lewat teks lain.
  void say(String kind, [int salt = 0]) {
    if (!mounted || !ref.read(manjaProvider)) return;
    bubbleTimer?.cancel();
    setState(() => bubble = mimiReaction(kind, DateTime.now(), salt));
    bubbleTimer = Timer(const Duration(milliseconds: 3600), () {
      if (mounted) setState(() => bubble = null);
    });
  }

  void cheer(Entry finished) {
    final now = DateTime.now();
    final today = ref
        .read(entriesProvider)
        .where((e) => e.time != null && DateUtils.isSameDay(e.time, now))
        .toList();
    final allDone = DateUtils.isSameDay(finished.time, now) &&
        today.length > 1 &&
        today.every((e) => e.done);
    say(allDone ? 'allDone' : 'done');
  }

  Future<void> pet() async {
    final prefs = ref.read(prefsProvider);
    final pets = (prefs.getInt(manjaPetsKey) ?? 0) + 1;
    await prefs.setInt(manjaPetsKey, pets);
    if (!mounted) return;
    if (ref.read(manjaProvider)) {
      say('pet', pets);
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Mimi senang dielus.')),
      );
    }
  }

  void edit([Entry? e, String? kind]) {
    // Pesan dari halaman sebelumnya bisa menutupi tombol simpan di editor.
    ScaffoldMessenger.of(context).clearSnackBars();
    Navigator.push(
      context,
      MaterialPageRoute<void>(
        builder: (_) => EntryEditor(
          entry: e,
          initialKind: kind ?? (widget.index == 2 ? 'Agenda' : 'Catatan'),
          save: (entry) async {
            await ref.read(entriesProvider.notifier).put(entry);
            if (needsSupport('${entry.title} ${entry.body}') && mounted) {
              WidgetsBinding.instance.addPostFrameCallback((_) { if (mounted) showSupport(context); });
            }
            say(entry.kind == 'Akun'
                ? 'account'
                : entry.time != null
                ? 'agenda'
                : 'saved');
          },
        ),
      ),
    );
  }

  Future<void> update(Entry e, {bool snooze = false, DateTime? tappedAt}) async {
    final data = e.toJson();
    final done = snooze ? false : !e.done;
    data['done'] = done;
    data['snooze'] = snooze
        ? (tappedAt ?? DateTime.now()).add(const Duration(minutes: 10)).toIso8601String()
        : null;
    // Rutinitas, sama dengan web: yang selesai jadi riwayat, jadwal berikutnya dibuat otomatis.
    final repeat = e.extra['repeat'] is String ? e.extra['repeat'] as String : null;
    final repeatDay = e.extra['repeatDay'] is num ? (e.extra['repeatDay'] as num).toInt() : null;
    final following = done ? nextOccurrence(e.time, repeat, repeatDay, DateTime.now()) : null;
    if (following != null) {
      data['extra'] = {
        for (final x in e.extra.entries) if (x.key != 'repeat' && x.key != 'repeatDay') x.key: x.value,
        'repeated': repeat,
      };
    }
    final prefs = ref.read(prefsProvider);
    try {
      final next = Entry.fromJson(data);
      final store = ref.read(entriesProvider.notifier);
      if (following != null) {
        await store.putAll([
          Entry(
            id: '${DateTime.now().microsecondsSinceEpoch}',
            kind: 'Agenda',
            title: e.title,
            body: e.body,
            time: following.time,
            extra: {'repeat': repeat, if (e.place != null) 'place': e.place, if (following.repeatDay != null) 'repeatDay': following.repeatDay},
          ),
          next,
        ]);
      } else {
        await store.put(next);
      }
      if (snooze) {
        say('snooze');
      } else if (next.done) {
        await logWin(prefs, 'done', e.title, ref: e.id);
        cheer(next);
        if (following != null && mounted) {
          ScaffoldMessenger.of(context).showSnackBar(SnackBar(
            content: Text('Selesai ♡ Mimi sudah siapkan jadwal berikutnya: ${stamp(context, following.time)}.'),
          ));
        }
      } else {
        await unlogWin(prefs, e.id);
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Perubahan belum tersimpan. Coba lagi, ya.'),
          ),
        );
      }
    }
  }

  Future<bool> confirmAccount(String title, String body, String action) async {
    return await showDialog<bool>(
          context: context,
          builder: (dialog) => AlertDialog(
            icon: JournalStyle.account.sticker(40),
            title: Text(title),
            content: Text(body),
            actions: [
              TextButton(
                autofocus: true,
                onPressed: () => Navigator.pop(dialog, false),
                child: const Text('Batal'),
              ),
              TextButton(
                onPressed: () => Navigator.pop(dialog, true),
                child: Text(action),
              ),
            ],
          ),
        ) ??
        false;
  }

  Future<void> accountAction(
    BuildContext sheet,
    Entry entry, {
    required bool remove,
  }) async {
    final identity = '${entry.title} · ${entry.body}';
    if (!await confirmAccount(
          remove ? 'Hapus kartu akun ini?' : 'Catat perubahan sandi?',
          identity,
          remove ? 'Lanjutkan' : 'Catat',
        ) ||
        !mounted ||
        !sheet.mounted) {
      return;
    }
    if (remove &&
        !await confirmAccount(
          'Yakin hapus dari Mimi?',
          '$identity. Kartu dan riwayatnya akan dihapus. Akun di layanan asal tetap aktif.',
          'Ya, hapus kartu',
        )) {
      return;
    }
    if (!mounted || !sheet.mounted) return;
    final store = ref.read(entriesProvider.notifier);
    final updated = remove ? null : entry.record('Ganti sandi dicatat');
    try {
      if (updated == null) {
        await store.remove(entry.id);
      } else {
        await store.put(updated);
      }
      if (!mounted || !sheet.mounted) return;
      Navigator.pop(sheet);
      if (updated != null) {
        detail(updated);
        say('password');
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Kartu akun sudah dihapus dari Mimi.')),
        );
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Perubahan belum tersimpan. Coba lagi, ya.'),
          ),
        );
      }
    }
  }

  void dump() {
    showMimiSheet<void>(
      context: context,
      useSafeArea: true,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => DumpSheet(save: (fresh) async {
        await ref.read(entriesProvider.notifier).putAll(fresh);
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('${fresh.length} titipan sudah Mimi simpan. Pikiranmu boleh lebih ringan sekarang ♡')));
        say('saved');
      }),
    );
  }

  void help(Entry e) {
    showMimiSheet<void>(
      context: context,
      useSafeArea: true,
      showDragHandle: true,
      builder: (_) => HelpSheet(
        entry: e,
        prefs: ref.read(prefsProvider),
        // Sama dengan web: catat bahwa Iqlima sudah minta tolong.
        asked: () => ref.read(entriesProvider.notifier).put(
          Entry.fromJson({...e.toJson(), 'extra': {...e.extra, 'helpAskedAt': DateTime.now().toUtc().toIso8601String()}}),
        ),
      ),
    );
  }

  void detail(Entry e) {
    showMimiSheet<void>(
      context: context,
      useSafeArea: true,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (sheet) {
        final text = Theme.of(context).textTheme;
        final soft = Theme.of(context).colorScheme.onSurfaceVariant;
        // Satu baris keterangan: ikon kecil di kiri, isi di kanan.
        Widget info(IconData icon, List<Widget> children) => Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Padding(padding: const EdgeInsets.only(top: 2), child: Icon(icon, size: 20, color: soft)),
              const SizedBox(width: 10),
              Expanded(child: Wrap(crossAxisAlignment: WrapCrossAlignment.center, spacing: 4, children: children)),
            ]);
        Widget link(String label, VoidCallback onTap) => TextButton(
              style: TextButton.styleFrom(visualDensity: VisualDensity.compact, padding: const EdgeInsets.symmetric(horizontal: 8)),
              onPressed: onTap,
              child: Text(label),
            );
        return SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(24, 0, 24, 24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: spaced([
              JournalHeading(e.kind, JournalStyle.forKind(e.kind)),
              if (coverImage(e, 160) case final cover?) Align(alignment: Alignment.centerLeft, child: cover),
              Text(e.title, style: text.headlineSmall),
              if (e.body.isNotEmpty && e.kind == 'Akun')
                info(Icons.alternate_email, [SelectableText(e.body)])
              else if (e.body.isNotEmpty)
                SelectableText(e.body, style: text.bodyLarge),
              if (e.time != null)
                info(Icons.schedule, [
                  Text(stamp(context, e.time!)),
                  if (repeats[e.extra['repeat']] case final r?) ...[const Text('·'), Text('Diulang ${r.toLowerCase()}')],
                ]),
              if (e.place != null)
                info(Icons.place_outlined, [
                  Text('Tempat: ${e.place}'),
                  link('Buka peta', () => openLink(context, 'https://www.google.com/maps/search/?api=1&query=${Uri.encodeComponent(e.place!)}')),
                ]),
              if (e.kind == 'Akun') info(Icons.login, [Text('Cara masuk: ${e.method}')]),
              if (billOf(e) case final b?) info(Icons.event_repeat, [Text(billLine(b, DateTime.now()))]),
              if (e.kind == 'Akun')
                if (vaults[e.extra['vault']] case final v?)
                  info(Icons.key_outlined, [
                    Text('Kata sandi di: ${v.label}'),
                    if (e.extra['vault'] == 'mimi')
                      link('Buka brankas', () => openVault(context, ref.read(syncProvider)))
                    else if (v.url.isNotEmpty)
                      link('Buka ${v.label}', () => openLink(context, v.url))
                    else if (v.hint.isNotEmpty)
                      Text(v.hint, style: TextStyle(color: soft)),
                  ]),
              if (e.extra['helpAskedAt'] is String)
                info(Icons.favorite_border, [
                  Text('Udah minta tolong Jundy · ${historyStamp(context, DateTime.parse(e.extra['helpAskedAt'] as String).toLocal())}'),
                ]),
              if (e.attachments.isNotEmpty || ref.read(syncProvider).signedIn)
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  AttachmentList(entry: e, sync: ref.read(syncProvider)),
                  if (ref.read(syncProvider).signedIn && e.attachments.length < 10)
                    AttachmentUpload(
                      entry: e,
                      sync: ref.read(syncProvider),
                      added: (a) async {
                        final current = ref.read(entriesProvider).where((x) => x.id == e.id).firstOrNull ?? e;
                        final next = Entry.fromJson({...current.toJson(), 'attachments': [...current.attachments, a]});
                        await ref.read(entriesProvider.notifier).put(next);
                        if (!mounted || !sheet.mounted) return;
                        Navigator.pop(sheet);
                        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Lampiran tersimpan di Telegram-mu ♡')));
                        detail(next);
                      },
                    ),
                ]),
              if (e.kind == 'Akun')
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('Riwayat akun', style: text.titleMedium),
                  const SizedBox(height: 6),
                  if (!e.history.any((event) => ['Ditambahkan', 'Diimpor'].contains(event['label'])))
                    Text('Tanggal ditambahkan belum tercatat.', style: TextStyle(color: soft)),
                  for (final event in e.history.reversed)
                    Text("${event['label']} · ${historyStamp(context, DateTime.parse(event['at']!).toLocal())}"),
                ]),
              const Divider(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  FilledButton.tonal(
                    onPressed: () {
                      Navigator.pop(sheet);
                      edit(e);
                    },
                    child: const Text('Ubah'),
                  ),
                  if (e.kind == 'Akun') ...[
                    OutlinedButton(
                      onPressed: () => accountAction(sheet, e, remove: false),
                      child: const Text('Aku baru ganti sandi'),
                    ),
                    TextButton(
                      onPressed: () => accountAction(sheet, e, remove: true),
                      child: const Text('Hapus kartu akun'),
                    ),
                  ],
                  if (e.kind != 'Akun')
                    OutlinedButton(onPressed: () {
                      Navigator.pop(sheet);
                      help(e);
                    }, child: const Text('Minta tolong Jundy')),
                  if (e.isDue(DateTime.now()))
                    TextButton(onPressed: () {
                      Navigator.pop(sheet);
                      update(e, snooze: true);
                    }, child: const Text('Tunda 10 menit')),
                  if (e.time != null)
                    TextButton(
                      onPressed: () {
                        Navigator.pop(sheet);
                        update(e);
                      },
                      child: Text(e.done ? 'Batalkan selesai' : 'Sudah selesai'),
                    ),
                ],
              ),
            ], 12),
          ),
        );
      },
    );
  }

  Widget row(Entry e) => Material(
    color: Theme.of(context).colorScheme.surface,
    child: ListTile(
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
      horizontalTitleGap: 12,
      titleTextStyle: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w600),
      leading: e.done
          ? const Icon(Icons.check_circle_outline)
          : Container(
              width: 40, height: 40,
              decoration: BoxDecoration(color: JournalStyle.forKind(e.kind).color(context), borderRadius: BorderRadius.circular(12)),
              child: Icon(switch (e.kind) {
                'Akun' => Icons.key_outlined,
                'Agenda' => Icons.event_outlined,
                _ => Icons.description_outlined,
              }, size: 21, color: Theme.of(context).colorScheme.onSurface),
            ),
      title: Text(e.title),
      trailing: coverImage(e, 52),
      subtitle: Text(
        [
          e.kind,
          if (e.kind == 'Akun' || (widget.index == 1 && e.body.isNotEmpty))
            e.body,
          if (e.time != null) stamp(context, e.time!),
          if (repeats[e.extra['repeat']] case final r?) 'Diulang ${r.toLowerCase()}',
          if (e.attachments.isNotEmpty) '${e.attachments.length} lampiran${e.fromTelegram ? ' · dari Telegram' : ''}',
          if (e.done) 'Selesai',
        ].join(' · '),
        maxLines: 2,
        overflow: TextOverflow.ellipsis,
      ),
      onTap: () => detail(e),
    ),
  );
  Iterable<Widget> agendaSections(Iterable<Entry> entries, DateTime now) sync* {
    final today = DateUtils.dateOnly(now);
    final tomorrow = DateTime(now.year, now.month, now.day + 1);
    final groups = {
      for (final name in [
        'Terlewat',
        'Hari ini',
        'Besok',
        'Berikutnya',
        'Selesai',
      ])
        name: <Entry>[],
    };
    for (final entry in entries) {
      final date = DateUtils.dateOnly(entry.time!);
      final name = entry.done
          ? 'Selesai'
          : date.isBefore(today)
          ? 'Terlewat'
          : date == today
          ? 'Hari ini'
          : date == tomorrow
          ? 'Besok'
          : 'Berikutnya';
      groups[name]!.add(entry);
    }
    for (final group in groups.entries) {
      if (group.value.isEmpty) continue;
      if (group.key == 'Selesai') {
        yield ExpansionTile(
          title: Text('Selesai (${group.value.length})'),
          children: group.value.map(row).toList(),
        );
      } else {
        yield Padding(
          padding: const EdgeInsets.fromLTRB(4, 16, 4, 8),
          child: Text(
            group.key,
            style: Theme.of(context).textTheme.titleMedium,
          ),
        );
        yield* group.value.map(row);
      }
    }
  }

  // Lembar bawah untuk fitur Hari Ini: layar utama cukup satu layar, isinya dibuka saat perlu.
  Future<void> openSheet(Widget Function() body) => showMimiSheet<void>(
        context: context,
        isScrollControlled: true,
        useSafeArea: true,
        showDragHandle: true,
        builder: (sheet) => ConstrainedBox(
          constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(sheet).height * .88),
          child: SingleChildScrollView(
            padding: EdgeInsets.fromLTRB(18, 0, 18, 24 + MediaQuery.viewInsetsOf(sheet).bottom),
            child: body(),
          ),
        ),
      );

  // Halaman kecil untuk tiap pengaturan Profil. Isi memakai ref milik halaman itu supaya ikut berubah.
  void openSetting(String title, Widget Function(WidgetRef r) body, {bool card = true}) => Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => Scaffold(
            appBar: AppBar(title: Text(title)),
            body: JournalPaper(
              child: Consumer(
                builder: (ctx, r, child) => Center(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 800),
                    child: ListView(
                      padding: const EdgeInsets.fromLTRB(18, 8, 18, 32),
                      children: [card ? settingCard(body(r)) : body(r)],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      );

  void resyncReminders() {
    final prefs = ref.read(prefsProvider);
    if (prefs.getBool(reminderPreference) == true) syncDeviceReminders(prefs, ref.read(entriesProvider));
  }

  void openReminders() => openSetting(
        'Pengingat dan jam tenang',
        card: false,
        (r) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          DeviceReminderSettings(prefs: r.read(prefsProvider), entries: r.watch(entriesProvider)),
          if (r.read(syncProvider).signedIn) ...[
            const SizedBox(height: 12),
            settingCard(ReminderViaSettings(prefs: r.read(prefsProvider), call: r.read(syncProvider).call,
                signedIn: true, changed: resyncReminders)),
          ],
          const SizedBox(height: 12),
          settingCard(CareSettings(prefs: r.read(prefsProvider), changed: () {
            resyncReminders();
            r.read(syncProvider).schedule();
          })),
          const SizedBox(height: 12),
          settingCard(QuietSettings(prefs: r.read(prefsProvider), sync: r.read(syncProvider), changed: () {
            final prefs = r.read(prefsProvider);
            if (prefs.getBool(reminderPreference) == true) {
              unawaited(syncFocusReminder(prefs));
            }
            resyncReminders();
          })),
        ]),
      );

  List<(IconData, String, String, VoidCallback)> get settings => [
        (Icons.account_circle_outlined, 'Akun dan sinkron', 'Sambungkan akun, samakan dengan web', () => openSetting(
              'Akun dan sinkron',
              (r) => AccountCard(sync: r.read(syncProvider), localCount: r.watch(entriesProvider).length),
            )),
        (Icons.notifications_none, 'Pengingat dan jam tenang', 'Notifikasi HP, jaga diri, jam tenang', openReminders),
        (Icons.favorite_border, 'Pasangan', 'Surat dan rencana berdua', () => openSetting('Pasangan', (r) => PartnerSettings(partner: r.read(partnerProvider)))),
        (Icons.palette_outlined, 'Tampilan dan Mimi manja', 'Mode gelap, sapaan Mimi, cara keluar', () => openSetting(
              'Tampilan dan Mimi manja',
              (r) => Column(children: [
                SwitchListTile(
                  title: const Text('Mode gelap'),
                  value: r.watch(themeProvider) == ThemeMode.dark,
                  onChanged: (enabled) async {
                    final mode = enabled ? ThemeMode.dark : ThemeMode.light;
                    final prefs = r.read(prefsProvider);
                    if (await prefs.setString('mimi-theme-v1', jsonEncode({'mode': mode.name})) && mounted) {
                      ref.read(themeProvider.notifier).state = mode;
                    }
                  },
                ),
                SwitchListTile(
                  title: const Text('Mimi manja'),
                  subtitle: const Text(
                    'Mimi nyapa sesuai jam, ikut seneng, dan minta dielus. Kalau dimatikan, kabar simpan dan pengingat tetap ada.',
                  ),
                  value: r.watch(manjaProvider),
                  onChanged: (enabled) async {
                    if (await r.read(prefsProvider).setBool(manjaKey, enabled) && mounted) {
                      r.read(manjaProvider.notifier).state = enabled;
                      if (enabled) {
                        say('pet');
                      } else {
                        bubbleTimer?.cancel();
                        setState(() => bubble = null);
                      }
                    }
                  },
                ),
                ExitSettings(prefs: r.read(prefsProvider)),
              ]),
            )),
        (Icons.insights_outlined, 'Rapor mingguan', 'Ringkasan minggu ini, bisa dibagikan', () => openRapor(context, ref.read(prefsProvider), ref.read(entriesProvider))),
        (Icons.lock_outline, 'Kunci aplikasi', 'Sidik jari atau kunci layar HP', () => openSetting('Kunci aplikasi', (r) => LockSettings(prefs: r.read(prefsProvider)))),
        if (supportsNearby)
          (Icons.location_on_outlined, 'Di sekitar Qia', 'Cuaca, sambutan pulang dan tempat agenda', () => openSetting(
            'Di sekitar Qia', (r) => NearbySettings(sync: r.read(syncProvider)),
          )),
        (Icons.devices_outlined, 'Perangkat dan riwayat masuk', 'HP dan browser yang masuk, lokasi saat masuk', () => openSetting(
              'Perangkat dan riwayat masuk',
              card: false,
              (r) => DevicesPage(sync: r.read(syncProvider)),
            )),
        (Icons.event_available_outlined, 'Kalender tersambung', 'Luma, Google, Outlook, Apple masuk Agenda otomatis', () => openSetting('Kalender tersambung', (r) => CalendarSettings(sync: r.read(syncProvider)))),
        (Icons.contact_phone_outlined, 'Kontak dan ulang tahun', 'WhatsApp Jundy, ulang tahunmu', () => openSetting('Kontak dan ulang tahun', (r) => PersonalSettings(prefs: r.read(prefsProvider), changed: r.read(syncProvider).schedule))),
        (Icons.send_outlined, 'Telegram dan kalender', 'Yang diatur dari web', () => openSetting(
              'Telegram dan kalender',
              (_) => const Column(children: [
                ListTile(
                  title: Text('Telegram'),
                  subtitle: Text('Hubungkan dari Profil di web. Setelah akun tersambung di sini, foto nota dan pesan yang kamu kirim ke Mimi di Telegram ikut muncul di Koleksi.'),
                ),
                ListTile(
                  title: Text('Google Kalender, Outlook, Apple, Luma'),
                  subtitle: Text('Sambungkan dari Profil > Kalender tersambung. Acaranya masuk Agenda sendiri dan terbarui tiap 30 menit.'),
                ),
              ]),
            )),
      ];

  Widget profile() => Card(
        child: Column(children: [
          for (final (icon, title, hint, open) in settings)
            ListTile(
              leading: Icon(icon),
              title: Text(title),
              subtitle: Text(hint, maxLines: 1, overflow: TextOverflow.ellipsis),
              trailing: const Icon(Icons.chevron_right),
              onTap: open,
            ),
        ]),
      );

  // Kartu Sekarang: agenda terdekat hari ini dan kemajuannya.
  Widget weekPreview(List<Entry> agenda, DateTime now) {
    const days = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
    final colors = Theme.of(context).colorScheme;
    final dates = List.generate(7, (offset) {
      final date = DateTime(now.year, now.month, now.day + offset);
      final pending = agenda.where((e) => !e.done && DateUtils.isSameDay(e.time, date)).toList();
      final label = MaterialLocalizations.of(context).formatFullDate(date);
      return Semantics(
        key: ValueKey('week-$offset'),
        button: true,
        label: '$label, ${pending.length} agenda tersisa${markedDay(date).isEmpty?'':', ${calendarLabel(date)}'}',
        child: Material(
          color: offset == 0 ? colors.primaryContainer : leaveDay(date) ? colors.secondaryContainer : Colors.transparent,
          borderRadius: BorderRadius.circular(12),
          child: InkWell(
            borderRadius: BorderRadius.circular(12),
            onTap: () => openSheet(() => Column(children: [
              Text(label, style: Theme.of(context).textTheme.titleMedium),
              if (dayDescription(date,calendarPrefs(ref.read(prefsProvider))).isNotEmpty)
                Text(dayDescription(date,calendarPrefs(ref.read(prefsProvider)))),
              if (pending.isEmpty) const Text('Tidak ada agenda tersisa.'),
              for (final entry in pending)
                ListTile(
                  title: Text(entry.title),
                  subtitle: Text(stamp(context, entry.time!)),
                  onTap: () {
                    Navigator.of(context).pop();
                    detail(entry);
                  },
                ),
            ])),
            child: ExcludeSemantics(child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 7),
              child: Column(children: [
                FittedBox(child: Text(days[date.weekday - 1], style: Theme.of(context).textTheme.labelSmall)),
                FittedBox(child: Text('${date.day}', style: Theme.of(context).textTheme.titleMedium?.copyWith(color:markedDay(date).isNotEmpty && !leaveDay(date) ? colors.error : null))),
                Icon(Icons.circle, size: 5, color: pending.isEmpty ? Colors.transparent : colors.primary),
              ]),
            )),
          ),
        ),
      );
    });
    return LayoutBuilder(builder: (context, constraints) {
      // Pertahankan bidang sentuh 48 dp. Hanya geser bila tujuh hari tidak muat.
      final minimum = MediaQuery.textScalerOf(context).scale(26).clamp(kMinInteractiveDimension, 96.0).toDouble();
      if (constraints.maxWidth >= dates.length * minimum) {
        return Row(children: [for (final date in dates) Expanded(child: date)]);
      }
      return SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: Row(children: [for (final date in dates) SizedBox(width: minimum, child: date)]),
      );
    });
  }

  Widget nowCard(List<Entry> agenda, DateTime now) {
    final today = agenda.where((e) => DateUtils.isSameDay(e.time, now)).toList();
    final open = today.where((e) => !e.done).toList();
    final done = today.length - open.length;
    final text = Theme.of(context).textTheme;
    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Text('Sekarang', style: text.titleMedium?.copyWith(
              fontFamily: 'serif', fontWeight: FontWeight.bold, color: Theme.of(context).colorScheme.primary)),
          ),
          if (open.isEmpty)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 4, 16, 10),
              child: Text(today.isEmpty ? 'Belum ada agenda hari ini.' : 'Semua agenda hari ini sudah beres ♡'),
            )
          else
            ListTile(
              contentPadding: const EdgeInsets.symmetric(horizontal: 16),
              title: Text(open.first.title, style: text.titleMedium),
              subtitle: Text([stamp(context, open.first.time!), if (open.length > 1) '+${open.length - 1} agenda lain'].join(' · ')),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => detail(open.first),
            ),
          weekPreview(agenda, now),
          if (today.isNotEmpty)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
              child: Row(children: [
                Expanded(child: LinearProgressIndicator(value: done / today.length, borderRadius: BorderRadius.circular(4))),
                const SizedBox(width: 12),
                Text('$done dari ${today.length} selesai', style: text.labelMedium),
              ]),
            ),
        ]),
      ),
    );
  }

  // Empat jenis titipan memakai ikon yang sama dengan daftar Koleksi.
  Widget quickActions() {
    final dark = Theme.of(context).brightness == Brightness.dark;
    Widget action(IconData symbol, String label, Color wash, String hint, VoidCallback onTap) => Expanded(
          child: Semantics(
            button: true,
            label: hint,
            excludeSemantics: true,
            child: Material(
              color: Colors.transparent,
              borderRadius: BorderRadius.circular(12),
              clipBehavior: Clip.antiAlias,
              child: InkWell(
                onTap: onTap,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(4, 8, 4, 8),
                  child: Column(children: [
                    Container(
                      width: 44, height: 44,
                      decoration: BoxDecoration(color: wash, borderRadius: BorderRadius.circular(15)),
                      child: Icon(symbol, size: 23, color: Theme.of(context).colorScheme.onSurface),
                    ),
                    const SizedBox(height: 4),
                    Text(label, textAlign: TextAlign.center, maxLines: 2, overflow: TextOverflow.ellipsis, style: Theme.of(context).textTheme.labelLarge),
                  ]),
                ),
              ),
            ),
          ),
        );
    final items = <Widget>[
      action(Icons.description_outlined, 'Catatan', JournalStyle.note.color(context), 'Titip catatan', () => edit(null, 'Catatan')),
      action(Icons.event_outlined, 'Agenda', JournalStyle.agenda.color(context), 'Titip agenda', () => edit(null, 'Agenda')),
      action(Icons.key_outlined, 'Akun', JournalStyle.account.color(context), 'Titip akun', () => edit(null, 'Akun')),
      action(Icons.edit_outlined, 'Tumpahkan', Color(dark ? 0xff4a3f2a : 0xfff7e3b5), 'Tumpahkan pikiran', dump),
    ];
    return LayoutBuilder(builder: (context, box) {
      if (box.maxWidth >= MediaQuery.textScalerOf(context).scale(320)) {
        return Row(crossAxisAlignment: CrossAxisAlignment.start, children: items);
      }
      return Column(children: [Row(children: items.take(2).toList()), Row(children: items.skip(2).toList())]);
    });
  }

  Widget tile(Widget icon, String label, VoidCallback onTap) => Material(
        color: Colors.transparent,
        borderRadius: BorderRadius.circular(12),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 10),
            child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
              icon,
              const SizedBox(height: 4),
              Text(label, textAlign: TextAlign.center, maxLines: MediaQuery.textScalerOf(context).scale(20) > 24 ? 2 : 1, overflow: TextOverflow.ellipsis, style: Theme.of(context).textTheme.labelLarge),
            ]),
          ),
        ),
      );

  bool focusOpen = false;
  Future<void> focus([int initial = 45]) async {
    if (focusOpen) return;
    focusOpen = true;
    try {
      final sync = ref.read(syncProvider);
      final prefs = ref.read(prefsProvider);
      await openSheet(() => FocusCard(prefs: prefs, entries: ref.read(entriesProvider), initial: initial,
        sync: () => sync.schedule(const Duration(milliseconds: 100))));
    } finally {
      focusOpen = false;
      if (mounted) setState(() {});
    }
  }

  Widget dayTiles() {
    final prefs = ref.read(prefsProvider), partner = ref.read(partnerProvider);
    Widget symbol(IconData icon) => Icon(icon, color: Theme.of(context).colorScheme.primary, size: 23);
    Future<void> plan(bool tomorrow) async {
      final data = DayPlan(ref.read(entriesProvider), DateTime.now(), tomorrow);
      var proceed = false;
      await openSheet(() => PlanCard(plan: data, tomorrow: tomorrow, go: () {
        proceed = true;
        Navigator.of(context).pop();
      }));
      if (!mounted || !proceed) return;
      if (tomorrow) {
        await openSheet(() => OutCard(prefs: prefs, onAllPacked: () => say('task')));
      } else {
        focus(data.suggestion ?? 45);
      }
    }
    // Beri dua baris untuk teks besar dan jaga ukuran sasaran sentuh.
    final label = MediaQuery.textScalerOf(context).scale(20);
    return GridView(
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: 3,
        mainAxisSpacing: 8,
        crossAxisSpacing: 8,
        mainAxisExtent: 56 + label * (label > 24 ? 2 : 1),
      ),
      children: [
        tile(symbol(Icons.checklist_rounded), 'To-Do', () => openSheet(() => DailyList(prefs: prefs))),
        tile(symbol(Icons.work_outline_rounded), 'Cek keluar', () => openSheet(() => OutCard(prefs: prefs, onAllPacked: () => say('task')))),
        tile(symbol(Icons.star_border_rounded), 'Bangga', () => openSheet(() => ProudCard(prefs: prefs, onWin: () => say('allDone')))),
        tile(
          ListenableBuilder(
            listenable: partner,
            builder: (ctx, child) => Badge(isLabelVisible: partner.unread > 0, child: symbol(Icons.mail_outline_rounded)),
          ),
          'Surat',
          () => openSheet(() => ListenableBuilder(
                listenable: partner,
                builder: (ctx, child) => partner.sync.signedIn && partner.paired
                    ? LetterCard(partner: partner)
                    : Padding(
                        padding: const EdgeInsets.all(8),
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text('Surat untukmu', style: Theme.of(ctx).textTheme.titleLarge),
                          const SizedBox(height: 6),
                          const Text('Sambungkan pasangan di Profil > Pasangan dulu, nanti surat dari Jundy muncul di sini ♡'),
                        ]),
                      ),
              )),
        ),
        tile(symbol(Icons.air_rounded), 'Ruang lega', () => openLega(context, prefs, say)),
        tile(Image.asset('assets/mimi/v1/welcome.webp', width: 30, height: 30, cacheWidth: 90, excludeFromSemantics: true), 'Main', () => openKamar(context, ref.read(syncProvider))),
        ListenableBuilder(listenable: journalRevision, builder: (context, child) {
          final t = MimiTimer.read(prefs.getString(profileField(prefs, focusKey)));
          final left = t.remaining(DateTime.now().millisecondsSinceEpoch);
          final label = t.mode == 'idle' ? 'Fokus' : left == 0 ? (t.mode == 'rest' ? 'Selesai' : 'Rehat, yuk') :
              t.paused ? 'Dijeda' : t.mode == 'rest' ? 'Rehat' : 'Fokus';
          final active = left > 0 && !t.paused;
          return tile(symbol(Icons.timer_outlined), active ? '$label · ${(left / 60000).ceil()} m' : label, () => focus());
        }),
        tile(symbol(Icons.event_available_outlined), 'Agenda pintar', () => plan(false)),
        tile(symbol(Icons.wb_twilight_outlined), 'Besok', () => plan(true)),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final entries = ref.watch(entriesProvider), now = DateTime.now();
    final due = entries.where((e) => e.isDue(now)).toList()
      ..sort((a, b) => a.due!.compareTo(b.due!));
    final agenda = entries.where((e) => e.time != null).toList()
      ..sort((a, b) => a.time!.compareTo(b.time!));
    final phrase = agendaQuery.toLowerCase().trim().replaceFirst(RegExp(r'[?.!]+$'), '');
    final when = RegExp(r'\b(besok|hari ini|lusa)\b').firstMatch(phrase)?.group(0);
    final offset = const {'hari ini': 0, 'besok': 1, 'lusa': 2}[when];
    final date = offset == null ? null : DateTime(now.year, now.month, now.day + offset);
    final term = when == null ? phrase : phrase.replaceFirst(when, '').trim()
        .replaceFirst(RegExp(r'^(?:mimi,? *)?(?:ada apa|ada agenda apa|apa saja agenda|apa agenda|jadwal apa|agenda apa|jadwal saya|agendaku|berapa agenda|jam berapa)\b'), '').trim();
    final rows = switch (widget.index) {
      0 => const <Entry>[],
      1 => entries.where(
        (e) =>
            (filter == 'Semua' || filter == e.kind) &&
            [
              e.title,
              e.body,
              e.method,
              e.place ?? '',
              // Tulisan di foto lampiran (dibaca HP), supaya nota bisa dicari dari isinya.
              for (final a in e.attachments) '${a['text'] ?? ''}',
            ].join(' ').toLowerCase().contains(query.trim().toLowerCase()),
      ),
      _ => agenda.where((e) => (date == null || DateUtils.isSameDay(e.time, date)) && e.title.toLowerCase().contains(term)),
    };
    final width = MediaQuery.sizeOf(context).width;
    final hinge = verticalHinge(context);
    final wide = width >= 720 || hinge != null;
    Widget rail(bool extended) => NavigationRail(
          selectedIndex: widget.index,
          extended: extended,
          labelType: extended
              ? NavigationRailLabelType.none
              : NavigationRailLabelType.all,
          onDestinationSelected: (i) => context.go(paths[i]),
          destinations: [
            for (var i = 0; i < pages.length; i++)
              NavigationRailDestination(
                icon: Icon(icons[i]),
                label: Text(pages[i]),
              ),
          ],
        );
    final manja = ref.watch(manjaProvider);
    final hello = mimiGreeting(now, daysAway: ref.watch(daysAwayProvider));
    final celebrate = celebrateLine(ref.read(prefsProvider).getString(profileField(ref.read(prefsProvider), birthdayKey)), now);
    return ExitGuard(
      prefs: ref.read(prefsProvider),
      home: widget.index == 0,
      goHome: () => context.go(paths[0]),
      child: Scaffold(
      appBar: AppBar(
        backgroundColor: Theme.of(context).scaffoldBackgroundColor,
        surfaceTintColor: Colors.transparent,
        titleSpacing: 16,
        actions: [
          if (widget.index == 1 && !wide)
            Padding(
              padding: const EdgeInsets.only(right: 12),
              child: IconButton.filled(
                tooltip: 'Titip sesuatu',
                style: IconButton.styleFrom(backgroundColor: Theme.of(context).colorScheme.primary),
                icon: Icon(Icons.add, color: Theme.of(context).colorScheme.onPrimary),
                onPressed: () => edit(null, filter == 'Semua' ? null : filter),
              ),
            ),
        ],
        title: Row(mainAxisSize: MainAxisSize.min, children: [
          Image.asset('assets/mimi/v1/bow.webp', height: 26, cacheHeight: 78, excludeFromSemantics: true),
          const SizedBox(width: 10),
          Flexible(
            child: Text('Ruang Iqlima', maxLines: 1, overflow: TextOverflow.ellipsis,
                style: Theme.of(context).textTheme.titleLarge?.copyWith(fontFamily: 'serif', fontWeight: FontWeight.w700)),
          ),
        ]),
      ),
      bottomNavigationBar: wide
          ? null
          : SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(8, 0, 8, 6),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(26),
                  child: NavigationBar(
                    selectedIndex: widget.index,
                    onDestinationSelected: (i) => context.go(paths[i]),
                    destinations: [
                      for (var i = 0; i < pages.length; i++)
                        NavigationDestination(
                          icon: Icon(icons[i]),
                          label: pages[i],
                        ),
                    ],
                  ),
                ),
              ),
            ),
      floatingActionButton: widget.index == 3 || widget.index == 0 || (widget.index == 1 && !wide)
          ? null
          : FloatingActionButton.extended(
              elevation: 0,
              backgroundColor: Theme.of(context).colorScheme.primary,
              foregroundColor: Theme.of(context).colorScheme.onPrimary,
              onPressed: () => edit(null, widget.index == 1 && filter != 'Semua' ? filter : null),
              icon: const Icon(Icons.add),
              label: Text(widget.index == 2 ? 'Tambah agenda' : 'Titip sesuatu'),
            ),
      body: Stack(
        children: [
          Positioned.fill(child: JournalPaper(
        child: SafeArea(
          child: Row(
            children: [
              // Layar ganda (engsel di tengah): menu dan Mimi di layar kiri,
              // isi di layar kanan, tidak ada yang jatuh tepat di engsel.
              if (hinge != null) ...[
                SizedBox(
                  width: hinge.left - MediaQuery.paddingOf(context).left,
                  child: Column(
                    children: [
                      Expanded(child: rail(true)),
                      Padding(
                        padding: const EdgeInsets.all(24),
                        child: ClipRRect(
                          borderRadius: BorderRadius.circular(28),
                          child: Image.asset(
                            'assets/mimi/v1/welcome.webp',
                            height: 180,
                            semanticLabel: 'Mimi melambai',
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                SizedBox(width: hinge.width),
              ] else if (wide) ...[
                rail(width >= 1100),
                const VerticalDivider(width: 1),
              ],
              Expanded(
                child: Center(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 800),
                    child: ListView(
                      padding: EdgeInsets.fromLTRB(width < 376 ? 12 : 18, 8, width < 376 ? 12 : 18, 100),
                      children: [
                        if (widget.index == 0)
                          HomeHero(
                            now: now,
                            title: manja ? hello.title : 'Hai, Iqlima\u00a0♡',
                            line: manja ? hello.line : 'Titip apa saja ke Mimi, nanti Mimi ingetin ♡',
                            pose: manja ? hello.pose : 'welcome',
                            onPet: pet,
                            onAdd: () => edit(),
                          )
                        else
                        JournalHeading(
                          [
                            manja ? hello.title : 'Hai, Iqlima\u00a0♡',
                            'Koleksi',
                            'Agenda',
                            'Profil Iqlima',
                          ][widget.index],
                          [
                            JournalStyle.home,
                            JournalStyle.collection,
                            JournalStyle.agenda,
                            JournalStyle.profile,
                          ][widget.index],
                        ),
                        if (widget.index == 0 && supportsNearby)
                          NearbyCard(sync: ref.read(syncProvider), entries: entries, onOpen: detail),
                        if (widget.index == 0 && celebrate.isNotEmpty)
                          Card(child: Padding(padding: const EdgeInsets.all(14), child: Text(celebrate))),
                        if (widget.index == 0)
                          CareBanner(prefs: ref.read(prefsProvider), now: now, changed: () => setState(() {})),
                        if (widget.index == 0)
                          RaporBanner(
                            prefs: ref.read(prefsProvider),
                            now: now,
                            onOpen: () => openRapor(context, ref.read(prefsProvider), ref.read(entriesProvider)).then((_) {
                              if (mounted) setState(() {});
                            }),
                          ),
                        if (widget.index == 2)
                          TogetherSection(partner: ref.read(partnerProvider), addEntry: ref.read(entriesProvider.notifier).put),
                        if (due.isNotEmpty)
                          Card(
                            child: Padding(
                              padding: const EdgeInsets.all(16),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  const Text('Mimi mau ingetin ♡'),
                                  Text(
                                    due.first.title,
                                    style: Theme.of(
                                      context,
                                    ).textTheme.titleLarge,
                                  ),
                                  Wrap(
                                    spacing: 8,
                                    children: [
                                      TextButton(
                                        onPressed: () => detail(due.first),
                                        child: const Text('Lihat titipan'),
                                      ),
                                      OutlinedButton(
                                        onPressed: () =>
                                            update(due.first, snooze: true),
                                        child: const Text('Tunda 10 menit'),
                                      ),
                                      FilledButton(
                                        onPressed: () => update(due.first),
                                        child: const Text('Sudah selesai'),
                                      ),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          ),
                        if (widget.index == 3)
                          profile()
                        else ...[
                          if (widget.index == 0) ...[
                            CalendarNote(now:now,prefs:ref.read(prefsProvider)),
                            nowCard(agenda, now),
                            const SizedBox(height: 8),
                            quickActions(),
                            const SizedBox(height: 10),
                            Row(children: [
                              Text('Teman harian', style: Theme.of(context).textTheme.titleMedium?.copyWith(
                                fontFamily: 'serif', fontWeight: FontWeight.bold)),
                              const SizedBox(width: 14),
                              const Expanded(child: Divider()),
                            ]),
                            dayTiles(),
                          ],
                          if (widget.index == 1) ...[
                            TextField(
                              controller: searchField,
                              decoration: const InputDecoration(
                                labelText: 'Cari titipan',
                                hintText: 'Judul, catatan, atau akun',
                                prefixIcon: Icon(Icons.search),
                              ),
                              onChanged: (v) => setState(() => query = v),
                            ),
                            Wrap(
                              spacing: 6,
                              children: [
                                for (final k in [
                                  'Semua',
                                  'Catatan',
                                  'Akun',
                                  'Agenda',
                                ])
                                  ChoiceChip(
                                    label: Text(k),
                                    selected: filter == k,
                                    onSelected: (_) =>
                                        setState(() => filter = k),
                                  ),
                              ],
                            ),
                          ],
                          if (widget.index == 1 && (filter == 'Akun' || filter == 'Semua'))
                            Card(
                              margin: const EdgeInsets.symmetric(vertical: 10),
                              clipBehavior: Clip.antiAlias,
                              child: ListTile(
                                leading: CustomPaint(size: const Size.square(38), painter: MimiVaultIcon(Theme.of(context).colorScheme.primary)),
                                title: const Text('Brankas Sandi'),
                                subtitle: const Text('Disimpan terpisah dengan frasa utama'),
                                trailing: const Icon(Icons.chevron_right),
                                onTap: () => openVault(context, ref.read(syncProvider)),
                              ),
                            ),
                          if (widget.index == 1 && (filter == 'Akun' || filter == 'Semua'))
                            BillSummary(entries: entries, now: now, onOpen: detail),
                          if (widget.index == 1 && filter == 'Akun')
                            AccountImport(existing: entries, save: ref.read(entriesProvider.notifier).putAll),
                          if (widget.index == 1)
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Text(
                                  '${rows.length} titipan',
                                  style: Theme.of(context).textTheme.labelLarge,
                                ),
                                if (query.isNotEmpty || filter != 'Semua')
                                  TextButton(
                                    onPressed: () {
                                      searchField.clear();
                                      setState(() {
                                        query = '';
                                        filter = 'Semua';
                                      });
                                    },
                                    child: const Text('Atur ulang'),
                                  ),
                              ],
                            ),
                          if (widget.index == 1 && rows.isEmpty)
                            Image.asset(
                              'assets/mimi/v1/search.webp',
                              height: 96,
                              excludeFromSemantics: true,
                            ),
                          if (widget.index == 2)
                            IndonesiaCalendar(prefs:ref.read(prefsProvider),entries:agenda,onOpen:detail,onChanged:(){
                              ref.read(syncProvider).schedule();
                              journalRevision.value++;
                              resyncReminders();
                            }),
                          if (widget.index == 2 && agenda.isNotEmpty)
                            TextFormField(
                              initialValue: agendaQuery,
                              decoration: const InputDecoration(
                                labelText: 'Cari agenda',
                                hintText: 'Cari judul, hari ini, atau besok',
                                prefixIcon: Icon(Icons.search),
                              ),
                              onChanged: (value) => setState(() => agendaQuery = value),
                            ),
                          if (widget.index == 2)
                            Align(
                              alignment: Alignment.centerLeft,
                              child: TextButton.icon(
                                onPressed: openReminders,
                                icon: const Icon(Icons.notifications_none),
                                label: const Text('Atur pengingat'),
                              ),
                            ),
                          if (rows.isEmpty && widget.index != 0)
                            Padding(
                              padding: const EdgeInsets.symmetric(vertical: 24),
                              child: Text(
                                widget.index == 1
                                    ? entries.isEmpty
                                          ? 'Koleksimu masih kosong. Mau titip sesuatu?'
                                          : 'Belum ketemu. Coba kata lain atau pilih Semua.'
                                    : agenda.isEmpty ? 'Belum ada agenda di sini ♡' : 'Tidak ada agenda yang cocok.',
                              ),
                            ),
                          if (widget.index == 2)
                            ...agendaSections(rows, now)
                          else if (rows.isNotEmpty)
                            Card(
                              margin: const EdgeInsets.only(top: 8),
                              clipBehavior: Clip.antiAlias,
                              child: Column(children: [
                                for (final (i, entry) in rows.indexed) ...[
                                  if (i > 0) const Divider(height: 1, indent: 66, endIndent: 16),
                                  row(entry),
                                ],
                              ]),
                            ),
                        ],
                      ],
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      )),
          if (bubble != null)
            Positioned(
              left: 16,
              right: 16,
              bottom: widget.index == 3 ? 16 : 88,
              child: IgnorePointer(child: MimiBubble(said: bubble!)),
            ),
        ],
      ),
    ),
    );
  }
}

class MimiHello extends StatelessWidget {
  const MimiHello({required this.line, required this.pose, required this.onPet, super.key});
  final String? line;
  final String pose;
  final VoidCallback onPet;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 16),
    child: Row(
      children: [
        Semantics(
          button: true,
          label: 'Elus Mimi',
          child: InkResponse(
            onTap: onPet,
            radius: 40,
            child: Padding(
              padding: const EdgeInsets.all(4),
              child: Image.asset(
                'assets/mimi/v1/$pose.webp',
                width: 64,
                height: 64,
                excludeFromSemantics: true,
              ),
            ),
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Text(
            line ?? 'Ketuk Mimi kalau mau elus.',
            style: Theme.of(context).textTheme.bodyLarge,
          ),
        ),
      ],
    ),
  );
}

class MimiBubble extends StatelessWidget {
  const MimiBubble({required this.said, super.key});
  final MimiSaid said;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Semantics(
      liveRegion: true,
      child: Material(
        color: colors.primaryContainer,
        elevation: 3,
        borderRadius: BorderRadius.circular(999),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(6, 6, 16, 6),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              CircleAvatar(
                radius: 24,
                backgroundColor: colors.surface,
                child: Image.asset(
                  'assets/mimi/v1/${said.pose}.webp',
                  width: 44,
                  height: 44,
                  excludeFromSemantics: true,
                ),
              ),
              const SizedBox(width: 10),
              Flexible(
                child: Text(
                  said.text,
                  style: TextStyle(
                    color: colors.onPrimaryContainer,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Engsel tegak yang benar-benar memisahkan dua layar (misalnya Surface Duo).
/// Lipatan mulus seperti Galaxy Z Fold atau iPhone Fold lebarnya nol, jadi
/// layarnya tetap dianggap satu dan tata letak biasa yang dipakai.
Rect? verticalHinge(BuildContext context) {
  final height = MediaQuery.sizeOf(context).height;
  for (final feature in MediaQuery.displayFeaturesOf(context)) {
    final b = feature.bounds;
    if (b.width > 0 && b.left > 0 && b.height >= height * .9) return b;
  }
  return null;
}


/// Sapaan Hari Ini seperti di web: kartu taman berwarna lembut, tanggal, sapaan, Mimi, dan tombol titip.
class HomeHero extends StatelessWidget {
  const HomeHero({required this.now, required this.title, required this.line, required this.pose, required this.onPet, required this.onAdd, super.key});
  final DateTime now;
  final String title, line, pose;
  final VoidCallback onPet, onAdd;
  static const _days = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
  static const _months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final text = Theme.of(context).textTheme;
    final ink = Color(dark ? 0xfffaecf2 : 0xff4a2b3b);
    final night = now.hour < 4 || now.hour >= 18;
    final heading = text.headlineSmall?.copyWith(fontFamily: 'serif', fontWeight: FontWeight.w700, color: ink);
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(28),
        border: Border.all(color: Theme.of(context).colorScheme.outlineVariant),
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: dark ? const [Color(0xff4a2c3e), Color(0xff3b2b2c)] : night
              ? const [Color(0xfffae0e7), Color(0xffd9d5f3)]
              : const [Color(0xfff9d6df), Color(0xfffde6cf)],
        ),
      ),
      child: Stack(children: [
        Positioned.fill(child: IgnorePointer(child: RepaintBoundary(child: CustomPaint(painter: JournalGarden(dark, night: night))))),
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 18, 12, 18),
          child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('${_days[now.weekday - 1]}, ${now.day} ${_months[now.month - 1]}', style: text.labelLarge?.copyWith(color: ink.withAlpha(200))),
                const SizedBox(height: 4),
                Text.rich(TextSpan(children: [
                  TextSpan(text: title.replaceFirst(RegExp(r'\s*♡$'), '')),
                  if (title.endsWith('♡'))
                    WidgetSpan(alignment: PlaceholderAlignment.middle, child: Padding(
                      padding: const EdgeInsets.only(left: 5),
                      child: Icon(Icons.favorite_border_rounded, size: 21, color: ink),
                    )),
                ]), style: heading, semanticsLabel: title),
                const SizedBox(height: 6),
                Text(line, style: text.bodyMedium?.copyWith(color: ink.withAlpha(220))),
                const SizedBox(height: 14),
                FilledButton.icon(onPressed: onAdd, icon: const Icon(Icons.add), label: const Text('Titip sesuatu')),
              ]),
            ),
            Semantics(
              button: true,
              label: 'Elus Mimi',
              child: InkResponse(
                onTap: onPet,
                radius: 56,
                child: Image.asset('assets/mimi/v1/$pose.webp', width: MediaQuery.sizeOf(context).width < 355 ? 80 : 114, height: 114, cacheWidth: 342, excludeFromSemantics: true),
              ),
            ),
          ]),
        ),
      ]),
    );
  }

}

/// Kartu isi halaman pengaturan Profil: tulisan dan sakelar sejajar di satu tepi.
Widget settingCard(Widget child) => Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
        child: ListTileTheme.merge(contentPadding: EdgeInsets.zero, child: child),
      ),
    );
