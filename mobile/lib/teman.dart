// Teman harian Iqlima di HP, sama dengan web: Tumpahkan pikiran, Minta tolong Jundy,
// Jaga diri, ulang tahun, Kamar Mimi, akun Mimi, dan lampiran dari Telegram.
import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/foundation.dart' as platform;
import 'sheet.dart';
import 'sekitar.dart' show roomSky;
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';
import 'bantu.dart';
import 'harian.dart' show logWin;
import 'entry.dart';
import 'iqlima.dart';
import 'jurnal.dart' show profileField;
import 'server.dart';
import 'recovery.dart';

const careShownKey = 'care_shown';
const birthdayKey = 'birthday';
const jundyWaKey = 'jundy_wa';
const jundyIgKey = 'jundy_ig';

void _say(BuildContext context, String text) {
  ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));
}

/// Buka tautan di aplikasi lain (WhatsApp, Instagram, browser, telepon).
Future<void> openLink(BuildContext context, String url) async {
  var ok = false;
  try {
    ok = await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
  } on Exception {
    // PlatformException di HP, MissingPluginException di uji atau perangkat tanpa browser.
    ok = false;
  }
  if (!ok && context.mounted) _say(context, 'Belum bisa dibuka di HP ini.');
}

// ---------- Tumpahkan pikiran ----------
class DumpSheet extends StatefulWidget {
  const DumpSheet({super.key, required this.save});
  final Future<void> Function(List<Entry>) save;
  @override
  State<DumpSheet> createState() => _DumpSheetState();
}

class _DumpSheetState extends State<DumpSheet> {
  final text = TextEditingController();
  final skip = <int>{};
  bool saving = false, listening = false;
  @override
  void dispose() {
    if (listening) CaptureTools.instance.stop();
    text.dispose();
    super.dispose();
  }

  // Dikte: setiap sesi bicara jadi baris baru (satu baris satu titipan), sama dengan web.
  Future<void> dictate() async {
    if (listening) {
      await CaptureTools.instance.stop();
      if (mounted) setState(() => listening = false);
      return;
    }
    final base = text.text.trim().isEmpty ? '' : '${text.text.trimRight()}\n';
    final ok = await CaptureTools.instance.listen(
      onWords: (words) { if (mounted) setState(() { text.text = '$base$words'; skip.clear(); }); },
      onDone: () { if (mounted) setState(() => listening = false); },
    );
    if (!mounted) return;
    if (!ok) { _say(context, 'Dikte belum bisa dipakai. Cek izin mikrofon di pengaturan HP, ya.'); return; }
    setState(() => listening = true);
  }

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final rows = parseDump(text.text, now);
    final chosen = [for (var i = 0; i < rows.length; i++) if (!skip.contains(i)) rows[i]];
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 8, 20, 20 + MediaQuery.viewInsetsOf(context).bottom),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Tumpahkan pikiran', style: Theme.of(context).textTheme.titleLarge),
        const Text('Tulis semua yang lagi kepikiran, satu baris satu hal. Mimi yang rapikan jadi titipan.'),
        const SizedBox(height: 12),
        TextField(
          controller: text,
          autofocus: true,
          minLines: 3,
          maxLines: 8,
          decoration: InputDecoration(
            hintText: 'bayar kos besok\njemput adik jam 4 sore\nbeli kado ibu tgl 5',
            suffixIcon: IconButton(
              tooltip: listening ? 'Berhenti mendengarkan' : 'Dikte',
              isSelected: listening,
              icon: Icon(listening ? Icons.mic : Icons.mic_none),
              onPressed: dictate,
            ),
          ),
          onChanged: (_) => setState(skip.clear),
        ),
        if (rows.isNotEmpty) ...[
          const SizedBox(height: 8),
          Text('Mimi pecah jadi ${rows.length} titipan. Ketuk untuk melewatkan yang nggak perlu.'),
          ConstrainedBox(
            constraints: const BoxConstraints(maxHeight: 260),
            child: ListView(shrinkWrap: true, children: [
              for (var i = 0; i < rows.length; i++)
                CheckboxListTile(
                  value: !skip.contains(i),
                  onChanged: (on) => setState(() => on == true ? skip.remove(i) : skip.add(i)),
                  title: Text(rows[i].title),
                  subtitle: Text(rows[i].time.isEmpty ? 'Catatan' : 'Agenda ${longWhen(parseLocalTime(rows[i].time)!)}'),
                ),
            ]),
          ),
        ],
        const SizedBox(height: 8),
        Align(
          alignment: Alignment.centerRight,
          child: FilledButton(
            onPressed: chosen.isEmpty || saving ? null : () async {
              setState(() => saving = true);
              final base = DateTime.now().microsecondsSinceEpoch;
              final entries = [
                for (var i = 0; i < chosen.length; i++)
                  Entry(
                    id: '${base + i}',
                    kind: chosen[i].kind == 'agenda' ? 'Agenda' : 'Catatan',
                    title: chosen[i].title,
                    time: parseLocalTime(chosen[i].time),
                  ),
              ];
              try {
                await widget.save(entries);
                if (context.mounted) Navigator.pop(context);
              } catch (_) {
                if (mounted) setState(() => saving = false);
                if (context.mounted) _say(context, 'Belum tersimpan. Coba lagi, ya.');
              }
            },
            child: Text('Titip ${chosen.length} titipan'),
          ),
        ),
      ]),
    );
  }
}

// ---------- Minta tolong Jundy ----------
class HelpSheet extends StatelessWidget {
  const HelpSheet({super.key, required this.entry, required this.prefs, required this.asked});
  final Entry entry;
  final SharedPreferences prefs;
  final Future<void> Function() asked;
  @override
  Widget build(BuildContext context) {
    final message = helpMessage(title: entry.title, time: entry.time == null ? '' : stampOf(entry.time!), note: entry.body);
    final wa = prefs.getString(jundyWaKey) ?? '', ig = prefs.getString(jundyIgKey) ?? '';
    Future<void> send(String url, {bool copy = false}) async {
      if (copy) await Clipboard.setData(ClipboardData(text: message));
      await asked();
      if (!context.mounted) return;
      await openLink(context, url);
      if (context.mounted) Navigator.pop(context);
    }
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Minta tolong Jundy', style: Theme.of(context).textTheme.titleLarge),
        const Text('Kamu nggak harus nanggung semuanya sendirian ♡'),
        const SizedBox(height: 12),
        Card(child: Padding(padding: const EdgeInsets.all(12), child: SelectableText(message))),
        Wrap(spacing: 8, runSpacing: 8, children: [
          FilledButton(onPressed: () => send(waLink(wa, message)), child: const Text('Kirim lewat WhatsApp')),
          if (igLink(ig).isNotEmpty)
            OutlinedButton(onPressed: () => send(igLink(ig), copy: true), child: const Text('Salin lalu buka Instagram')),
        ]),
        if (cleanPhone(wa).isEmpty)
          const Padding(
            padding: EdgeInsets.only(top: 8),
            child: Text('Nomor Jundy belum diisi, jadi WhatsApp akan minta pilih kontak. Isi di Profil supaya langsung ke Jundy.'),
          ),
      ]),
    );
  }
}

// ---------- Jaga diri ----------
Map<String, String> _shown(SharedPreferences p) {
  try { return Map<String, String>.from(jsonDecode(p.getString(careShownKey) ?? '{}') as Map); } on Object { return {}; }
}

class CareBanner extends StatelessWidget {
  const CareBanner({super.key, required this.prefs, required this.now, required this.changed});
  final SharedPreferences prefs;
  final DateTime now;
  final VoidCallback changed;
  @override
  Widget build(BuildContext context) {
    final shown = _shown(prefs);
    final due = dueCare(readCareSettings(prefs.getString(profileField(prefs, careSettingsKey))), now, shown);
    if (due == null) return const SizedBox.shrink();
    Future<void> close() async {
      await prefs.setString(careShownKey, jsonEncode({...shown, due.id: dayKeyOf(now)}));
      changed();
    }
    final pose = due.kind == 'sleep' ? 'sleep' : due.kind == 'rest' ? 'peek' : 'welcome';
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Image.asset('assets/mimi/v1/$pose.webp', width: 48, height: 48, cacheWidth: 144, excludeFromSemantics: true),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(due.label, style: Theme.of(context).textTheme.titleMedium),
                Text(due.text.replaceFirst(RegExp(r'\s*♡$'), '.')),
              ]),
            ),
          ]),
          Align(
            alignment: Alignment.centerRight,
            child: Wrap(spacing: 8, children: [
              TextButton(onPressed: close, child: const Text('Nanti')),
              FilledButton.icon(
                onPressed: () async { await logWin(prefs, 'care', due.label); await close(); },
                icon: const Icon(Icons.favorite_border_rounded, size: 17),
                label: const Text('Udah'),
              ),
            ]),
          ),
        ]),
      ),
    );
  }
}

class CareSettings extends StatefulWidget {
  const CareSettings({super.key, required this.prefs, required this.changed});
  final SharedPreferences prefs;
  final VoidCallback changed;
  @override
  State<CareSettings> createState() => _CareSettingsState();
}

class _CareSettingsState extends State<CareSettings> {
  @override
  Widget build(BuildContext context) {
    final care = readCareSettings(widget.prefs.getString(profileField(widget.prefs, careSettingsKey)));
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text('Jaga diri', style: Theme.of(context).textTheme.titleMedium),
      const Text('Mimi ingetin minum, makan, istirahat, dan tidur. Kalau pengingat HP aktif, tetap muncul walau aplikasi ditutup.'),
      for (final kind in careKinds.keys)
        SwitchListTile(
          title: Text(careKinds[kind]!.label),
          subtitle: Text(careKinds[kind]!.slots.map((s) => s.replaceAll(':', '.')).join(', ')),
          value: care[kind] == true,
          onChanged: (on) async {
            await widget.prefs.setString(profileField(widget.prefs, careSettingsKey), jsonEncode({...care, kind: on}));
            if (mounted) {
              setState(() {});
              widget.changed();
            }
          },
        ),
    ]);
  }
}

// ---------- Ulang tahun dan kontak Jundy ----------
class PersonalSettings extends StatefulWidget {
  const PersonalSettings({super.key, required this.prefs, this.changed});
  final VoidCallback? changed;
  final SharedPreferences prefs;
  @override
  State<PersonalSettings> createState() => _PersonalSettingsState();
}

class _PersonalSettingsState extends State<PersonalSettings> {
  late final wa = TextEditingController(text: widget.prefs.getString(jundyWaKey));
  late final ig = TextEditingController(text: widget.prefs.getString(jundyIgKey));
  @override
  void dispose() { wa.dispose(); ig.dispose(); super.dispose(); }

  @override
  Widget build(BuildContext context) {
    final bday = widget.prefs.getString(profileField(widget.prefs, birthdayKey));
    final parsed = bday == null ? null : RegExp(r'^(\d{2})-(\d{2})$').firstMatch(bday);
    const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      ListTile(
        contentPadding: EdgeInsets.zero,
        title: const Text('Ulang tahunmu'),
        subtitle: Text(parsed == null ? 'Belum diisi. Mimi mau ikut merayakan ♡' : '${int.parse(parsed.group(2)!)} ${months[int.parse(parsed.group(1)!) - 1]}'),
        trailing: TextButton(
          onPressed: () async {
            final now = DateTime.now();
            final picked = await showDatePicker(context: context, initialDate: DateTime(2000, now.month, now.day), firstDate: DateTime(2000), lastDate: DateTime(2000, 12, 31), helpText: 'Tanggal ulang tahun');
            if (picked == null) return;
            final mmdd = '${picked.month.toString().padLeft(2, '0')}-${picked.day.toString().padLeft(2, '0')}';
            await widget.prefs.setString(profileField(widget.prefs, birthdayKey), mmdd);
            if (mounted) {
              setState(() {});
              widget.changed?.call();
            }
          },
          child: const Text('Pilih'),
        ),
      ),
      Text('Kontak Jundy', style: Theme.of(context).textTheme.titleMedium),
      const Text('Hanya tersimpan di HP ini, dipakai tombol Minta tolong Jundy.'),
      const SizedBox(height: 8),
      TextField(controller: wa, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Nomor WhatsApp Jundy', hintText: '08…')),
      const SizedBox(height: 8),
      TextField(controller: ig, decoration: const InputDecoration(labelText: 'Username Instagram Jundy', hintText: '@…')),
      Align(
        alignment: Alignment.centerRight,
        child: TextButton(
          onPressed: () async {
            final phone = cleanPhone(wa.text), user = cleanIg(ig.text);
            if (wa.text.trim().isNotEmpty && phone.isEmpty) { _say(context, 'Nomornya belum dikenali. Coba tulis lengkap, misal 0812…'); return; }
            await widget.prefs.setString(jundyWaKey, phone);
            await widget.prefs.setString(jundyIgKey, user);
            if (context.mounted) _say(context, 'Kontak Jundy tersimpan di HP ini ♡');
          },
          child: const Text('Simpan kontak'),
        ),
      ),
    ]);
  }
}

// ---------- Akun Mimi (sinkron dengan web) ----------
class AccountCard extends StatefulWidget {
  const AccountCard({super.key, required this.sync, required this.localCount});
  final MimiSync sync;
  final int localCount;
  @override
  State<AccountCard> createState() => _AccountCardState();
}

class _AccountCardState extends State<AccountCard> {
  late final server = TextEditingController(text: widget.sync.server);
  final code = TextEditingController();
  bool busy = false, checking = false;
  String note = '';
  /// Permintaan masuk Google/Telegram yang sedang menunggu persetujuan.
  AppLogin? waiting;
  String method = '';
  Timer? ticker;
  /// Alamat server bawaan aplikasi rilis; kolom alamat hanya muncul bila kosong (build uji).
  late final bool askServer = widget.sync.server.isEmpty;

  @override
  void dispose() { ticker?.cancel(); server.dispose(); code.dispose(); super.dispose(); }

  Future<void> run(Future<void> Function() work) async {
    setState(() { busy = true; note = ''; });
    try { await work(); } on ApiError catch (e) { note = e.message; }
    if (mounted) setState(() => busy = false);
  }

  Future<void> begin(String how) async {
    setState(() { busy = true; note = ''; });
    if (how == 'google') {
      // Utamakan lembar pilih akun bawaan Android; browser hanya bila belum bisa di HP ini.
      try {
        final native = await widget.sync.signInWithGoogleNative(rawServer: server.text);
        if (native != null) {
          if (mounted) setState(() { busy = false; note = native ? 'Masuk ♡' : ''; });
          return;
        }
      } on ApiError catch (e) {
        if (mounted) setState(() { busy = false; note = e.message; });
        return;
      }
    }
    try {
      final login = await widget.sync.startLogin(how, rawServer: server.text);
      if (!mounted) return;
      setState(() { waiting = login; method = how; busy = false; });
      ticker?.cancel();
      ticker = Timer.periodic(const Duration(seconds: 2), (_) => check());
      await openLink(context, login.url);
    } on ApiError catch (e) {
      if (mounted) setState(() { busy = false; note = e.message; });
    }
  }

  Future<void> check() async {
    final login = waiting;
    if (login == null || checking) return;
    checking = true;
    try {
      if (DateTime.now().isAfter(login.expiresAt)) return stop('Waktunya habis. Coba masuk lagi, ya.');
      if (await widget.sync.pollLogin(login)) stop('Masuk ♡');
    } on ApiError catch (e) {
      // Internet putus sebentar: terus menunggu. Kedaluwarsa atau dibatalkan: berhenti.
      if (e.status != 0 && e.status != 429) stop(e.message);
    } finally {
      checking = false;
    }
  }

  void stop([String message = '']) {
    ticker?.cancel();
    ticker = null;
    if (mounted) setState(() { waiting = null; note = message; });
  }

  Widget waitingCard(BuildContext context, AppLogin login) {
    final text = Theme.of(context).textTheme;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Text('Kode di HP ini', style: text.labelLarge, textAlign: TextAlign.center),
      Semantics(
        label: 'Kode ${login.pin.split('').join(' ')}',
        excludeSemantics: true,
        child: Text(login.pin, textAlign: TextAlign.center,
            style: text.displaySmall?.copyWith(letterSpacing: 10, fontWeight: FontWeight.w700, color: Theme.of(context).colorScheme.primary)),
      ),
      const SizedBox(height: 8),
      Text(
        method == 'google'
            ? 'Masuk dengan Google di browser yang terbuka. Pastikan kode di sana sama, lalu kembali ke sini.'
            : 'Di Telegram, tekan Mulai, cek kodenya sama, lalu tekan Ya, masuk. Setelah itu kembali ke sini.',
        textAlign: TextAlign.center,
      ),
      const SizedBox(height: 12),
      const LinearProgressIndicator(),
      const SizedBox(height: 4),
      Wrap(alignment: WrapAlignment.center, spacing: 8, children: [
        TextButton(onPressed: () => openLink(context, login.url), child: Text(method == 'google' ? 'Buka browser lagi' : 'Buka Telegram lagi')),
        TextButton(onPressed: () => stop(), child: const Text('Batal')),
      ]),
    ]);
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.sync,
    builder: (context, _) {
      final s = widget.sync;
      final when = s.lastSync == 0 ? '' : TimeOfDay.fromDateTime(DateTime.fromMillisecondsSinceEpoch(s.lastSync)).format(context);
      final soft = TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant);
      final colors = Theme.of(context).colorScheme;
      return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Image.asset('assets/mimi/v1/privacy.webp', width: 48, height: 48, cacheWidth: 144, excludeFromSemantics: true),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('Akun Titip Mimi', style: Theme.of(context).textTheme.titleMedium),
              Text(
                s.signedIn ? '${s.user?['email'] ?? ''}' : 'Belum masuk. Titipan baru tersimpan di HP ini.',
                style: soft,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
              ),
            ]),
          ),
        ]),
        const SizedBox(height: 14),
        if (!s.signedIn && waiting != null)
          waitingCard(context, waiting!)
        else if (!s.signedIn) ...[
          const Text('Masuk dengan akun yang sama seperti di web supaya titipan, foto nota dari Telegram, dan pengingat sama di semua perangkat.'),
          const SizedBox(height: 12),
          if (askServer) ...[
            TextField(controller: server, keyboardType: TextInputType.url, decoration: const InputDecoration(labelText: 'Alamat server', hintText: 'https://…')),
            const SizedBox(height: 12),
          ],
          SizedBox(
            width: double.infinity,
            child: FilledButton.icon(
              onPressed: busy ? null : () => begin('google'),
              icon: const Icon(Icons.account_circle_outlined),
              label: const Text('Masuk dengan Google'),
            ),
          ),
          const SizedBox(height: 8),
          SizedBox(
            width: double.infinity,
            child: OutlinedButton.icon(
              onPressed: busy ? null : () => begin('telegram'),
              icon: const Icon(Icons.send_outlined),
              label: const Text('Masuk dengan Telegram'),
            ),
          ),
          const SizedBox(height: 6),
          Text('Telegram bisa dipakai kalau akunnya sudah pernah dihubungkan ke Ruang Iqlima.', style: soft),
          ExpansionTile(
            tilePadding: EdgeInsets.zero,
            title: const Text('Pakai kode dari web'),
            children: [
              Text('Di web: Profil > Sambungkan aplikasi HP, lalu salin kodenya ke sini.', style: soft),
              const SizedBox(height: 8),
              TextField(controller: code, textCapitalization: TextCapitalization.characters, decoration: const InputDecoration(labelText: 'Kode dari web', hintText: 'ABCD-2345')),
              Align(
                alignment: Alignment.centerRight,
                child: TextButton(
                  onPressed: busy ? null : () => run(() async {
                    await s.connect(server.text, code.text);
                    code.clear();
                    note = 'Tersambung ♡';
                  }),
                  child: const Text('Sambungkan'),
                ),
              ),
            ],
          ),
        ] else ...[
          Row(children: [
            Icon(s.syncChecked && s.pendingItems == 0 ? Icons.cloud_done_outlined : Icons.cloud_upload_outlined, size: 20, color: colors.primary),
            const SizedBox(width: 8),
            Expanded(
              child: Text(s.migrated
                  ? (s.pendingItems > 0 ? '${s.pendingItems} perubahan titipan menunggu.'
                      : s.syncChecked ? 'Titipan dan jurnal tersinkron pukul $when.'
                      : when.isEmpty ? 'Menunggu pemeriksaan akun.' : 'Sinkron terakhir pukul $when.')
                  : 'Pindahkan ${widget.localCount} titipan dari HP ini ke akunmu? Titipan di HP tetap ada.'),
            ),
          ]),
          const SizedBox(height: 12),
          Wrap(spacing: 8, runSpacing: 8, children: [
            if (!s.migrated)
              FilledButton(onPressed: busy ? null : () => run(s.migrate), child: const Text('Pindahkan titipan'))
            else
              FilledButton.tonalIcon(
                onPressed: busy ? null : () => run(s.sync),
                icon: const Icon(Icons.sync, size: 18),
                label: const Text('Sinkron sekarang'),
              ),
            TextButton.icon(
              onPressed: busy ? null : () => run(s.logout),
              icon: const Icon(Icons.logout, size: 18),
              label: const Text('Keluar'),
            ),
          ]),
        ],
        if (s.ready) RecoveryPanel(key: ValueKey(s.user?['id']), sync: s),
        if (s.status.isNotEmpty || note.isNotEmpty) ...[
          const SizedBox(height: 8),
          Text(s.status.isNotEmpty ? s.status : note),
        ],
      ]);
    },
  );
}

// ---------- Lampiran dari Telegram ----------
class AttachmentList extends StatelessWidget {
  const AttachmentList({super.key, required this.entry, required this.sync});
  final Entry entry;
  final MimiSync sync;
  @override
  Widget build(BuildContext context) {
    if (entry.attachments.isEmpty) return const SizedBox.shrink();
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text('${entry.attachments.length} lampiran${entry.fromTelegram ? ' · dari Telegram' : ''}'),
      for (final a in entry.attachments) ...[
        if (a['kind'] == 'photo' && sync.signedIn && a['id'] is String)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(12),
              child: Image.network(
                sync.mediaUrl(a['id'] as String).toString(),
                headers: sync.authHeaders,
                fit: BoxFit.contain,
                semanticLabel: 'Foto lampiran ${entry.title}',
                errorBuilder: (_, __, ___) => const Text('Fotonya belum bisa dimuat. Cek internet, atau buka dari Telegram.'),
              ),
            ),
          )
        else
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: Icon(a['kind'] == 'video' ? Icons.movie_outlined : a['kind'] == 'photo' ? Icons.photo_outlined : Icons.description_outlined),
            title: Text('${a['name'] ?? (a['kind'] == 'video' ? 'Video' : a['kind'] == 'photo' ? 'Foto' : 'Dokumen')}'),
            subtitle: Text(sync.signedIn ? 'Buka dari Telegram atau web.' : 'Sambungkan akun di Profil untuk melihat lampiran.'),
          ),
        if (a['text'] case final String text when text.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(bottom: 6),
            child: Text(
              'Tulisan di foto: ${text.length > 120 ? '${text.substring(0, 119)}…' : text}',
              style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant),
            ),
          ),
      ],
    ]);
  }
}

/// Tambah foto atau file ke titipan. Filenya disimpan di Telegram pemilik lewat bot Mimi.
class AttachmentUpload extends StatefulWidget {
  const AttachmentUpload({super.key, required this.entry, required this.sync, required this.added});
  final Entry entry;
  final MimiSync sync;
  final Future<void> Function(Map<String, dynamic> attachment) added;
  @override
  State<AttachmentUpload> createState() => _AttachmentUploadState();
}

class _AttachmentUploadState extends State<AttachmentUpload> {
  bool busy = false;
  String note = '';

  Future<void> pick() async {
    final from = await showMimiSheet<String>(
      context: context,
      showDragHandle: true,
      builder: (sheet) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          ListTile(leading: const Icon(Icons.photo_camera_outlined), title: const Text('Foto pakai kamera'), onTap: () => Navigator.pop(sheet, 'camera')),
          ListTile(leading: const Icon(Icons.photo_library_outlined), title: const Text('Pilih dari galeri'), onTap: () => Navigator.pop(sheet, 'gallery')),
          ListTile(leading: const Icon(Icons.attach_file), title: const Text('Pilih file'), onTap: () => Navigator.pop(sheet, 'file')),
        ]),
      ),
    );
    if (from == null || !mounted) return;
    setState(() { busy = true; note = ''; });
    try {
      final file = await CaptureTools.instance.pickAttachment(from);
      if (file == null) { if (mounted) setState(() => busy = false); return; }
      if (file.bytes.length > 20 * 1024 * 1024) throw ApiError(413, 'File maksimal 20 MB, ya.');
      if (mounted) setState(() => note = 'Mimi lagi simpan ke Telegram-mu…');
      final a = await widget.sync.upload(file.bytes, name: file.name, type: file.type, caption: widget.entry.title);
      await widget.added(a);
    } on ApiError catch (e) {
      if (mounted) setState(() { busy = false; note = e.message; });
    } catch (_) {
      if (mounted) setState(() { busy = false; note = 'Filenya belum bisa dibaca. Coba lagi, ya.'; });
    }
  }

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        TextButton.icon(onPressed: busy ? null : pick, icon: const Icon(Icons.attach_file), label: const Text('Tambah foto atau file')),
        if (note.isNotEmpty) Text(note),
      ]);
}

/// Brankas memakai halaman terisolasi yang sama dengan web. Tidak membawa token akun.
Future<void> openVault(BuildContext context, MimiSync sync) async {
  if (!sync.signedIn || sync.server.isEmpty) {
    _say(context, 'Masuk dari Profil dulu untuk membuka brankas.');
    return;
  }
  try {
    final base = sync.webUrl('brankas.html');
    if (base.scheme != 'https') throw StateError('HTTPS diperlukan');
    final result = await sync.call('/v1/vault/ticket', {});
    if (!context.mounted) return;
    final ticket = result['key'] as String;
    if (!RegExp(r'^[0-9a-f]{64}$').hasMatch(ticket)) throw StateError('Tiket tidak valid');
    final tone = Theme.of(context).brightness.name;
    final url = base.replace(fragment: 'ticket=$ticket&app=1&theme=$tone');
    final opened = !platform.kIsWeb && platform.defaultTargetPlatform == platform.TargetPlatform.android
        ? await const MethodChannel('id.fusionify.titip_mimi/vault').invokeMethod<bool>('open', url.toString())
        : await launchUrl(url, mode: LaunchMode.inAppWebView);
    if (opened != true && context.mounted) _say(context, 'Brankas belum bisa dibuka.');
  } catch (_) {
    if (context.mounted) _say(context, 'Brankas belum terhubung. Periksa koneksi dan akun di Profil.');
  }
}

/// Kamar Mimi (3D) dibuka dari web yang sama dengan server.
Future<void> openKamar(BuildContext context, MimiSync sync) async {
  if (sync.server.isEmpty) {
    _say(context, 'Kamar Mimi ada di web. Sambungkan akun di Profil dulu supaya alamatnya diketahui.');
    return;
  }
  if (!sync.signedIn) {
    _say(context, 'Masuk dari Profil dulu supaya progres Mimi tersimpan di akunmu.');
    return;
  }
  try {
    final base = sync.webUrl('kamar-mimi.html');
    if (base.scheme != 'https') throw StateError('HTTPS diperlukan');
    final data = await sync.call('/v1/room/ticket', {});
    if (!context.mounted) return;
    final sky = roomSky(sync);
    final room = base.replace(fragment: 'room=${data['key'] as String}${sky == null ? '' : '&sky=$sky'}');
    final opened = await launchUrl(room, mode: LaunchMode.inAppWebView);
    if (!opened && context.mounted) _say(context, 'Kamar Mimi belum bisa dibuka.');
  } catch (_) {
    if (context.mounted) _say(context, 'Kamar Mimi belum tersambung. Periksa koneksi dan coba lagi.');
  }
}

/// Kalimat mengkhawatirkan di catatan: tawarkan bantuan, tanpa menghakimi.
Future<void> showSupport(BuildContext context) => showDialog<void>(
  context: context,
  builder: (dialog) => AlertDialog(
    title: const Text('Mimi di sini ♡'),
    content: const Text(supportText),
    actions: [
      TextButton(onPressed: () => openLink(context, supportPhone), child: const Text('Telepon 119')),
      TextButton(onPressed: () => openLink(context, supportChat), child: const Text('Chat Healing119')),
      FilledButton(onPressed: () => Navigator.pop(dialog), child: const Text('Tutup')),
    ],
  ),
);
