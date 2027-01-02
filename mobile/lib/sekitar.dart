// Hanya pilihan titik tersimpan yang ikut jurnal. Posisi saat ini tidak ditulis ke disk.
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:url_launcher/url_launcher.dart';
import 'entry.dart';
import 'jurnal.dart';
import 'perangkat.dart' show deviceChannel;
import 'server.dart';

bool get supportsNearby => Platform.isAndroid;
typedef Data = Map<String, dynamic>;
const _labels = {
  'umbrella': 'Ingatkan bawa payung',
  'sky': 'Suasana Kamar mengikuti cuaca',
  'home': 'Sambut saat pulang',
  'agenda': 'Ingatkan agenda di dekat sini',
};
String _key(MimiSync sync, String name) => profileField(sync.prefs, name);
Data _read(MimiSync sync, String name) {
  try {
    return jsonDecode(sync.prefs.getString(_key(sync, name)) ?? '{}') as Data;
  } catch (_) {
    return {};
  }
}
const _options = 'mimi-nearby-local';
List<Data> _pins(MimiSync sync) => (_read(sync, placesKey)['pins'] as List? ?? []).whereType<Data>().toList();
String _norm(String? value) => (value ?? '').trim().toLowerCase();
bool _precise(Data fix) => fix['accuracy'] is num && fix['accuracy'] >= 0 && fix['accuracy'] <= 120;
Future<Data?> _locate(bool ask) async {
  try {
    final fix = await deviceChannel.invokeMapMethod<String,dynamic>('nearby', {'ask':ask});
    if (fix != null && fix['lat'] is num && fix['lng'] is num &&
        fix['lat'].abs() <= 90 && fix['lng'].abs() <= 180) return fix;
  } on Exception {
    return null;
  }
  return null;
}

double metres(Data fix, Data pin) {
  const rad = math.pi / 180;
  final a = fix['lat'] * rad, b = pin['lat'] / 1000 * rad;
  final h = math.pow(math.sin((a-b)/2), 2) +
      math.cos(a)*math.cos(b)*math.pow(math.sin((fix['lng']-pin['lng']/1000)*rad/2), 2);
  return 12742000 * math.asin(math.sqrt(h.clamp(0, 1)));
}

List<Entry> nearbyAgenda(List<Entry> entries, Set<String> near, DateTime now) =>
    entries.where((e) => e.kind == 'Agenda' && !e.done && e.time != null &&
        DateUtils.isSameDay(e.time!.toLocal(), now) && near.contains(_norm(e.place)) &&
        !(e.snooze?.isAfter(now) ?? false)).toList()
      ..sort((a,b) => a.time!.compareTo(b.time!));

String? weatherCode(Object? code) {
  if (code is! int) return null;
  if (code == 0 || code == 1) return 'clear';
  if ([2,3,45,48].contains(code)) return 'cloud';
  if ([51,53,55,56,57,61,63,65,66,67,80,81,82,95,96,99].contains(code)) return 'rain';
  if ([71,73,75,77,85,86].contains(code)) return 'snow';
  return null;
}
const _skyNames = {'clear':'Cerah', 'rain':'Hujan', 'cloud':'Berawan', 'snow':'Salju'};
String? roomSky(MimiSync sync) {
  if (!sync.ready || _read(sync,_options)['sky'] != true) return null;
  final cache = _read(sync,'mimi-sky');
  final age = DateTime.now().millisecondsSinceEpoch - (cache['at'] as int? ?? 0);
  return age >= 0 && age < 1800000 && _skyNames.containsKey(cache['sky']) ? cache['sky'] as String : null;
}

class NearbySettings extends StatefulWidget {
  const NearbySettings({super.key, required this.sync});
  final MimiSync sync;
  @override
  State<NearbySettings> createState() => _Settings();
}

class _Settings extends State<NearbySettings> {
  final name = TextEditingController();
  String note = '';
  bool busy = false;
  @override
  void dispose() { name.dispose(); super.dispose(); }

  Future<void> change(String field, bool value) async {
    final sync = widget.sync;
    final key = _key(sync, _options);
    setState(() { busy = true; note = ''; });
    try {
      if (value && await _locate(true) == null) {
        note = 'Lokasi belum tersedia. Periksa izin lokasi HP lalu coba lagi.';
        return;
      }
      if (!mounted || !sync.ready || key != _key(sync,_options)) return;
      final updated = {..._read(sync,_options),field:value};
      if (!await sync.prefs.setString(key,jsonEncode(updated))) throw StateError('save');
      if (field == 'sky' && !value) await sync.prefs.remove(_key(sync,'mimi-sky'));
      if (field == 'home') await sync.prefs.remove(_key(sync,'mimi-away'));
      note = value ? 'Aktif. Buka Hari Ini untuk melihat hasilnya.' : 'Dinonaktifkan di HP ini.';
    } catch (_) {
      note = 'Pilihan belum tersimpan. Coba lagi.';
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> save(String label, {bool remove = false}) async {
    final sync = widget.sync;
    final key = _key(sync, placesKey);
    if (label.isEmpty) { setState(() => note = 'Isi nama tempat dulu.'); return; }
    setState(() { busy = true; note = ''; });
    try {
      final fix = remove ? null : await _locate(true);
      if (!mounted || !sync.ready || key != _key(sync,placesKey)) return;
      final pins = _pins(sync)..removeWhere((p) => _norm(p['name']) == _norm(label));
      if (!remove) {
        if (fix == null || !_precise(fix)) { note = 'Butuh lokasi akurat. Cek GPS dan izin HP.'; return; }
        if (pins.length >= 12) { note = 'Maksimal 12 tempat. Hapus satu dulu.'; return; }
        pins.add({'name':label,'lat':(fix['lat']*1000).round(),'lng':(fix['lng']*1000).round()});
      }
      final at = DateTime.now().millisecondsSinceEpoch;
      if (!await sync.prefs.setString(key,jsonEncode({'at':at,'pins':pins}))) throw StateError('save');
      if (_norm(label) == 'rumah') await sync.prefs.remove(_key(sync,'mimi-away'));
      sync.schedule();
      note = remove ? 'Dihapus di HP. Menunggu sinkron.' : 'Tersimpan di HP. Menunggu sinkron.';
      if (mounted) name.clear();
    } catch (_) {
      note = 'Perubahan belum tersimpan. Coba lagi.';
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(listenable: widget.sync, builder: (context,_) {
    final sync = widget.sync;
    if (!sync.ready) return const Padding(padding: EdgeInsets.all(16),child: Text('Masuk dan aktifkan sinkron di Profil dulu, ya.'));
    final options = _read(sync,_options);
    return Column(crossAxisAlignment: CrossAxisAlignment.start,children:[
      const Padding(padding: EdgeInsets.all(16),child: Text(
        'Mimi cek lokasi saat kamu mengaktifkan fitur, menandai tempat dan membuka Hari Ini. Selama layar itu terlihat, Mimi cek lagi tiap 5 menit. '
        'Cuaca memakai Open-Meteo dengan koordinat dibulatkan ke 0,1°. Pilihan ini khusus HP ini.')),
      for (final field in _labels.entries)
        SwitchListTile(title: Text(field.value),value: options[field.key] == true,
          onChanged: busy ? null : (v) => change(field.key,v)),
      Padding(padding: const EdgeInsets.all(16),child: Column(crossAxisAlignment: CrossAxisAlignment.start,children:[
        Text('Tempatku',style: Theme.of(context).textTheme.titleMedium),
        const Text('Tandai saat ada di sana. Pakai “Rumah” untuk sambutan atau nama yang sama dengan kolom Tempat di Agenda. Radius sekitar 250 m. '
          'Nama dan titik yang dibulatkan ke 0,001° ikut sinkron ke akunmu. Nama yang sama mengganti titik lama.'),
        TextField(controller:name,enabled:!busy,maxLength:60,decoration: const InputDecoration(labelText:'Nama tempat',hintText:'Rumah atau Kantor')),
        FilledButton.tonalIcon(onPressed:busy ? null : () => save(name.text.trim()),icon: const Icon(Icons.add_location_alt_outlined),label: const Text('Tandai di sini')),
        if (busy) const LinearProgressIndicator(),
        if (note.isNotEmpty) Semantics(liveRegion:true,child:Text(note)),
        for (final pin in _pins(sync))
          ListTile(contentPadding:EdgeInsets.zero,title:Text(pin['name']),trailing:IconButton(
            tooltip:'Hapus ${pin['name']}',icon:const Icon(Icons.delete_outline),onPressed:busy ? null : () => save(pin['name'],remove:true))),
      ])),
    ]);
  });
}

class NearbyCard extends StatefulWidget {
  const NearbyCard({super.key, required this.sync, required this.entries, required this.onOpen});
  final MimiSync sync;
  final List<Entry> entries;
  final ValueChanged<Entry> onOpen;
  @override
  State<NearbyCard> createState() => _NearbyCardState();
}

class _NearbyCardState extends State<NearbyCard> {
  DateTime? last;
  String? scope;
  String weather = '', notice = '';
  Set<String> near = {};
  bool busy = false, enabled = false;
  late final AppLifecycleListener lifecycle;
  late final Timer timer;
  String get signature => jsonEncode([widget.sync.ready, _key(widget.sync,_options),
    _read(widget.sync,_options),_read(widget.sync,placesKey)['at']]);
  bool get visible => mounted && WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed &&
      TickerMode.of(context) && ModalRoute.of(context)?.isCurrent == true;

  @override
  void initState() {
    super.initState();
    lifecycle = AppLifecycleListener(onResume: queue);
    timer = Timer.periodic(const Duration(minutes:1), (_) => check());
    widget.sync.addListener(queue);
  }
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    TickerMode.of(context);
    ModalRoute.of(context);
    queue();
  }
  void queue() => WidgetsBinding.instance.addPostFrameCallback((_) { if (mounted) check(); });
  @override
  void dispose() {
    lifecycle.dispose();
    timer.cancel();
    widget.sync.removeListener(queue);
    super.dispose();
  }

  Future<void> check({bool force = false}) async {
    if (!visible || busy) return;
    final sync = widget.sync;
    final options = _read(sync,_options);
    final turn = signature;
    final now = DateTime.now();
    if (turn == scope && !force && last != null && now.difference(last!).inMinutes < 5) return;
    scope = turn;
    last = now;
    setState(() {
      enabled = sync.ready && _labels.keys.any((k) => options[k] == true);
      busy = enabled;
      notice = weather = '';
      near = {};
    });
    if (!enabled) return;
    bool valid() => visible && turn == signature;
    try {
      final fix = await _locate(false);
      if (!valid()) return;
      if (fix == null) { notice = 'Lokasi belum terbaca. Cek izin lokasi HP.'; return; }
      if (options['home'] == true || options['agenda'] == true) {
        if (!_precise(fix)) {
          notice = 'Lokasi masih terlalu luas untuk mengenali tempat.';
        } else {
          for (final pin in _pins(sync)) {
            final distance = metres(fix,pin);
            final label = _norm(pin['name']);
            if (distance <= 250 && options['agenda'] == true) near.add(label);
            if (label == 'rumah' && options['home'] == true) {
              final key = _key(sync,'mimi-away');
              final tag = '${pin['lat']},${pin['lng']}';
              if (distance >= 500) {
                await sync.prefs.setString(key,tag);
              } else if (distance <= 250 && sync.prefs.getString(key) == tag) {
                await sync.prefs.remove(key);
                notice = 'Selamat pulang, Qia. Taruh tas dulu, Mimi temani istirahat, ya.';
              }
            }
          }
        }
      }
      if (!valid() || (options['sky'] != true && options['umbrella'] != true)) return;
      final url = Uri.https('api.open-meteo.com','/v1/forecast',{
        'latitude':fix['lat'].toStringAsFixed(1),'longitude':fix['lng'].toStringAsFixed(1),
        'current':'weather_code','hourly':'precipitation_probability','forecast_hours':'4',
      });
      final response = await http.get(url).timeout(const Duration(seconds:8));
      if (!valid()) return;
      if (response.statusCode != 200) throw const FormatException();
      final data = jsonDecode(response.body);
      final sky = weatherCode(data['current']['weather_code']);
      if (sky == null) throw const FormatException();
      final wet = sky == 'rain' || (data['hourly']['precipitation_probability'] as List).whereType<num>().any((n) => n >= 60 && n <= 100);
      weather = '${_skyNames[sky]} di sekitarmu.';
      if (wet && options['umbrella'] == true) weather += ' Kalau mau keluar, bawa payung ya, Qia.';
      if (options['sky'] == true) {
        await sync.prefs.setString(_key(sync,'mimi-sky'),jsonEncode({'at':now.millisecondsSinceEpoch,'sky':sky}));
      }
    } catch (_) {
      if (valid()) weather = 'Cuaca belum tersedia. Coba lagi nanti.';
    } finally {
      if (mounted) {
        setState(() => busy = false);
        if (!valid()) { last = null; queue(); }
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    if (!enabled || scope != signature) return const SizedBox.shrink();
    final events = nearbyAgenda(widget.entries,near,DateTime.now());
    if (!busy && notice.isEmpty && weather.isEmpty && events.isEmpty) return const SizedBox.shrink();
    return Card(child:Padding(padding:const EdgeInsets.all(12),child:Column(
      crossAxisAlignment:CrossAxisAlignment.start,children:[
        if (busy) const LinearProgressIndicator(),
        if (notice.isNotEmpty) Text(notice),
        if (weather.isNotEmpty) Text(weather),
        for (final entry in events)
          ListTile(contentPadding:EdgeInsets.zero,title:Text(entry.title),subtitle:Text('Dekat ${entry.place}'),onTap:() => widget.onOpen(entry)),
        Wrap(children:[
          if (weather.isNotEmpty) TextButton(onPressed:() => launchUrl(Uri.https('open-meteo.com','/')),child:const Text('Open-Meteo')),
          TextButton(onPressed:busy ? null : () => check(force:true),child:const Text('Cek lagi')),
        ]),
      ])));
  }
}
