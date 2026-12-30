import 'dart:convert';

// Salinan Dart dari src/scripts/iqlima.mjs (web): tumpahkan pikiran, minta tolong,
// jaga diri, ulang tahun, musim Leo, kontak Jundy. Semua fungsi murni.
// test/iqlima_test.dart membandingkan hasilnya dengan test/fixtures/iqlima_cases.json
// yang dibuat dari versi web (tool/make_fixtures.mjs), jadi web dan HP selalu sepakat.

String _pad(int n) => n.toString().padLeft(2, '0');
String stampOf(DateTime d) => '${d.year}-${_pad(d.month)}-${_pad(d.day)}T${_pad(d.hour)}:${_pad(d.minute)}';
String dayKeyOf(DateTime d) => '${d.year}-${_pad(d.month)}-${_pad(d.day)}';
DateTime _at(DateTime base, int days, int h, int m) => DateTime(base.year, base.month, base.day + days, h, m);
DateTime? parseLocalTime(String? time) {
  final m = RegExp(r'^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$').firstMatch(time ?? '');
  if (m == null) return null;
  int g(int i) => int.parse(m.group(i)!);
  return DateTime(g(1), g(2), g(3), g(4), g(5));
}

// ---------- Tumpahkan pikiran ----------
const _days = ['minggu', 'senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu'];
const _months = ['jan', 'feb', 'mar', 'apr', 'mei', 'jun', 'jul', 'agu', 'sep', 'okt', 'nov', 'des'];

class _Time { const _Time(this.h, this.min, this.match); final int h, min; final String match; }
class _Date { const _Date(this.date, this.match, [this.sameWeekday = false]); final DateTime date; final String match; final bool sameWeekday; }

_Time? _readTime(String text) {
  final t = text.toLowerCase();
  final m = RegExp(r'(?:jam|pukul|pkl\.?)\s*(\d{1,2})(?:[.:](\d{2}))?\s*(pagi|siang|sore|malam)?').firstMatch(t) ??
      RegExp(r'\b(\d{1,2})[.:](\d{2})\b\s*(pagi|siang|sore|malam)?').firstMatch(t);
  if (m == null) return null;
  var h = int.parse(m.group(1)!), min = int.parse(m.group(2) ?? '0');
  final part = m.group(3);
  if (part == 'siang' && h < 11) h += 12;
  if ((part == 'sore' || part == 'malam') && h < 12) h += 12;
  if (part == 'malam' && h == 24) h = 0;
  if (h > 23 || min > 59) return null;
  return _Time(h, min, m.group(0)!);
}

_Date? _readDate(String text, DateTime now) {
  final t = text.toLowerCase();
  final rules = <(RegExp, Object)>[
    (RegExp(r'\bhari ini\b|\bnanti\b'), 0),
    (RegExp(r'\bbesok\b'), 1),
    (RegExp(r'\blusa\b'), 2),
    (RegExp(r'\bminggu depan\b'), 7),
    (RegExp(r'\bbulan depan\b'), 'month'),
  ];
  for (final rule in rules) {
    final re = rule.$1;
    final v = rule.$2;
    final m = re.firstMatch(t);
    if (m != null) {
      return v == 'month' ? _Date(DateTime(now.year, now.month + 1, 1), m.group(0)!) : _Date(_at(now, v as int, 0, 0), m.group(0)!);
    }
  }
  var m = RegExp(r'\b(?:tgl\.?|tanggal)\s*(\d{1,2})(?:\s+([a-z]+))?').firstMatch(t) ??
      RegExp(r'\b(\d{1,2})\s+(jan\w*|feb\w*|mar\w*|apr\w*|mei|jun\w*|jul\w*|agu\w*|ags|sep\w*|okt\w*|nov\w*|des\w*)\b').firstMatch(t);
  if (m != null) {
    final day = int.parse(m.group(1)!);
    final word = m.group(2);
    final mi = word == null ? -1 : _months.indexWhere((p) => word.startsWith(p) || (p == 'agu' && word == 'ags'));
    if (day >= 1 && day <= 31) {
      var date = DateTime(now.year, mi >= 0 ? mi + 1 : now.month, day);
      if (date.isBefore(_at(now, 0, 0, 0))) {
        date = mi >= 0 ? DateTime(now.year + 1, mi + 1, day) : DateTime(now.year, now.month + 1, day);
      }
      return _Date(date, m.group(0)!);
    }
  }
  m = RegExp(r"\b(?:hari\s+)?(senin|selasa|rabu|kamis|jum'?at|sabtu|minggu)\b").firstMatch(t);
  if (m != null) {
    final target = _days.indexOf(m.group(1)!.replaceAll("'", ''));
    final diff = (target - (now.weekday % 7) + 7) % 7;
    return _Date(_at(now, diff, 0, 0), m.group(0)!, diff == 0);
  }
  return null;
}

String _tidy(String title, List<String?> parts) {
  var s = title;
  for (final p in parts) {
    if (p != null && p.isNotEmpty) s = s.replaceFirst(RegExp(RegExp.escape(p), caseSensitive: false), ' ');
  }
  s = s
      .replaceFirst(RegExp(r'\s+(pada|di|ke|untuk)\s*$', caseSensitive: false), '')
      .replaceFirst(RegExp(r'^\s*(jangan lupa|inget|ingat)\s+', caseSensitive: false), '')
      .replaceAll(RegExp(r'\s{2,}'), ' ')
      .trim();
  return s.isEmpty ? '' : s[0].toUpperCase() + s.substring(1);
}

class DumpRow {
  const DumpRow({required this.title, required this.kind, required this.time, required this.source});
  final String title, kind, time, source;
  Map<String, String> toJson() => {'title': title, 'kind': kind, 'time': time, 'source': source};
}

List<DumpRow> parseDump(String? text, DateTime now) {
  final lines = (text ?? '')
      .split(RegExp(r'\n|;'))
      .map((l) => l.replaceFirst(RegExp(r'^\s*(?:[-*•·]|\d+[.)])\s*'), '').trim())
      .where((l) => l.length > 1)
      .take(30);
  return [
    for (final line in lines)
      () {
        final time = _readTime(line), date = _readDate(line, now);
        DateTime? when;
        if (date != null) {
          when = DateTime(date.date.year, date.date.month, date.date.day, time?.h ?? 9, time?.min ?? 0);
          if (date.sameWeekday && !when.isAfter(now)) when = _at(when, 7, when.hour, when.minute);
        } else if (time != null) {
          when = _at(now, 0, time.h, time.min);
          if (!when.isAfter(now)) when = _at(now, 1, time.h, time.min);
        }
        var title = _tidy(line, [date?.match, time?.match]);
        if (title.isEmpty) title = line;
        if (title.length > 100) title = title.substring(0, 100);
        return DumpRow(title: title, kind: when != null ? 'agenda' : 'note', time: when == null ? '' : stampOf(when), source: line);
      }(),
  ];
}

// ---------- Ketik ala ngobrol (form titip) ----------
/// Hasil baca kalimat bebas: "besok jam 7 makan malam di rumah nenek".
class QuickRead {
  const QuickRead({required this.title, this.when, this.place});
  final String title;
  final DateTime? when;
  final String? place;
  bool get useful => when != null || place != null;
}

/// Membaca jadwal dan tempat dari judul. Semua di HP, tanpa internet.
/// Jam 1-6 tanpa keterangan dianggap sore/malam; "jam 7" di kalimat yang menyebut
/// malam/sore juga dianggap malam. Tempat hanya dibaca dari "di ..." di akhir kalimat.
QuickRead? readQuick(String? text, DateTime now) {
  final line = (text ?? '').trim();
  if (line.length < 4) return null;
  final lower = line.toLowerCase();
  var time = _readTime(line);
  if (time != null && !RegExp(r'\b(pagi|siang|sore|malam)\b').hasMatch(time.match)) {
    var h = time.h;
    if (h >= 1 && h <= 6) h += 12;
    if (h < 12 && h >= 7 && RegExp(r'\b(malam|sore)\b').hasMatch(lower)) h += 12;
    if (h != time.h && h <= 23) time = _Time(h, time.min, time.match);
  }
  final date = _readDate(line, now);
  DateTime? when;
  if (date != null) {
    when = DateTime(date.date.year, date.date.month, date.date.day, time?.h ?? 9, time?.min ?? 0);
    if (date.sameWeekday && !when.isAfter(now)) when = _at(when, 7, when.hour, when.minute);
  } else if (time != null) {
    when = _at(now, 0, time.h, time.min);
    if (!when.isAfter(now)) when = _at(now, 1, time.h, time.min);
  }
  // Buang jadwal dulu, baru cari "di <tempat>" di ujung kalimat.
  var rest = line;
  for (final p in [date?.match, time?.match]) {
    if (p != null && p.isNotEmpty) rest = rest.replaceFirst(RegExp(RegExp.escape(p), caseSensitive: false), ' ');
  }
  rest = rest.replaceAll(RegExp(r'\s{2,}'), ' ').trim();
  String? place;
  final at = RegExp(r'\s(?:di|ke)\s+([^,.;!?]{2,60})$', caseSensitive: false).firstMatch(rest);
  if (at != null && when != null) {
    place = at.group(1)!.trim();
    place = place[0].toUpperCase() + place.substring(1);
    rest = rest.substring(0, at.start);
  }
  if (when == null && place == null) return null;
  var title = _tidy(rest, const []);
  if (title.isEmpty) title = line;
  if (title.length > 100) title = title.substring(0, 100);
  return QuickRead(title: title, when: when, place: place);
}

// ---------- Minta tolong Jundy ----------
const _weekdays = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
const _monthNames = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
/// "Selasa, 1 Desember pukul 16.00", sama dengan toLocaleString('id-ID') di web.
String longWhen(DateTime d) => '${_weekdays[d.weekday - 1]}, ${d.day} ${_monthNames[d.month - 1]} pukul ${_pad(d.hour)}.${_pad(d.minute)}';

String helpMessage({required String title, String time = '', String note = ''}) {
  final when = parseLocalTime(time);
  final lines = ['Jundy, aku minta tolong ya: $title${when == null ? '' : ' (${longWhen(when)})'}'];
  if (note.isNotEmpty) lines.add(note);
  lines.addAll(['', 'Dikirim dari Titip Mimi ♡']);
  return lines.join('\n');
}

String waLink(String? phone, String text) {
  var digits = (phone ?? '').replaceAll(RegExp(r'\D'), '');
  if (digits.startsWith('0')) digits = '62${digits.substring(1)}';
  return 'https://wa.me/${digits.length >= 9 ? digits : ''}?text=${Uri.encodeComponent(text)}';
}

String cleanIg(String? value) {
  final user = (value ?? '')
      .trim()
      .replaceFirst(RegExp(r'^@'), '')
      .replaceFirst(RegExp(r'^https?://(www\.)?instagram\.com/', caseSensitive: false), '')
      .replaceFirst(RegExp(r'/.*$'), '');
  return RegExp(r'^[A-Za-z0-9._]{1,30}$').hasMatch(user) ? user : '';
}
String igLink(String? user) { final u = cleanIg(user); return u.isEmpty ? '' : 'https://ig.me/m/$u'; }
String cleanPhone(String? value) {
  var d = (value ?? '').replaceAll(RegExp(r'\D'), '');
  if (d.startsWith('0')) d = '62${d.substring(1)}';
  return d.length >= 9 && d.length <= 15 ? d : '';
}

// ---------- Kalimat yang mengkhawatirkan ----------
final _crisis = RegExp(
  r'bunuh\s*diri|ingin\s+mati|pengen\s+mati|pingin\s+mati|mau\s+mati\s+aja|mengakhiri\s+hidup|akhiri\s+hidup|menyakiti\s+diri|nyakitin\s+diri|self[\s-]?harm|gak\s+mau\s+hidup|nggak\s+mau\s+hidup|tidak\s+ingin\s+hidup',
  caseSensitive: false,
);
bool needsSupport(String? text) => _crisis.hasMatch(text ?? '');
const supportText = 'Mimi khawatir sama kamu. Kamu nggak sendirian. Coba hubungi orang yang kamu percaya sekarang, atau bicara dengan konselor Healing119 Kemenkes lewat telepon 119 ekstensi 8 (24 jam) atau chat di healing119.id.';
const supportPhone = 'tel:119';
const supportChat = 'https://healing119.id';

// ---------- Jaga diri ----------
class CareKind {
  const CareKind(this.label, this.slots, this.lines);
  final String label;
  final List<String> slots, lines;
}
const careKinds = <String, CareKind>{
  'water': CareKind('Minum air', ['09:00', '11:00', '13:00', '15:00', '17:00', '19:00'], ['Minum dulu, yuk. Mimi juga lagi minum susu ♡', 'Segelas air buat kamu yang lagi sibuk ♡']),
  'meal': CareKind('Makan', ['07:30', '12:30', '19:00'], ['Udah waktunya makan. Kamu juga butuh diurus ♡', 'Isi perut dulu, kerjaannya bisa nunggu sebentar ♡']),
  'rest': CareKind('Istirahat sebentar', ['10:30', '15:30'], ['Regangkan badan sebentar, yuk. Mimi ikut menggeliat ♡', 'Lima menit buat diri sendiri dulu ♡']),
  'sleep': CareKind('Waktunya tidur', ['22:30'], ['Udah malam. Titip sisa pikiran ke Mimi, terus istirahat ya ♡']),
};
const defaultCare = {'water': true, 'meal': true, 'rest': true, 'sleep': true};
const careSettingsKey = 'care_settings';
/// Pengaturan jaga diri tersimpan sebagai JSON; yang belum pernah diatur ikut bawaan (nyala).
Map<String, bool> readCareSettings(String? json) {
  final out = {...defaultCare};
  if (json == null) return out;
  try {
    final m = jsonDecode(json);
    if (m is Map) {
      for (final k in defaultCare.keys) {
        if (m[k] is bool) out[k] = m[k] as bool;
      }
    }
  } on FormatException {
    // Rusak: kembali ke bawaan.
  }
  return out;
}

class CareDue {
  const CareDue(this.id, this.kind, this.label, this.text);
  final String id, kind, label, text;
  Map<String, String> toJson() => {'id': id, 'kind': kind, 'label': label, 'text': text};
}

/// Satu pengingat jaga diri yang sedang berlaku (jendela 45 menit) dan belum tampil hari ini.
CareDue? dueCare(Map<String, bool> settings, DateTime now, [Map<String, String> shown = const {}]) {
  final today = dayKeyOf(now);
  for (final kind in careKinds.keys) {
    final def = careKinds[kind]!;
    if (settings[kind] != true) continue;
    for (final slot in def.slots) {
      final p = slot.split(':').map(int.parse).toList();
      final start = _at(now, 0, p[0], p[1]), id = '$kind-$slot';
      final since = now.difference(start);
      if (!since.isNegative && since < const Duration(minutes: 45) && shown[id] != today) {
        return CareDue(id, kind, def.label, def.lines[(now.day + p[0]) % def.lines.length]);
      }
    }
  }
  return null;
}

/// Jadwal jaga diri berikutnya untuk pengingat HP (dititipkan ke sistem seperti agenda).
Map<String, DateTime> careSchedule(Map<String, bool> settings, DateTime now, {int days = 2}) {
  final out = <String, DateTime>{};
  for (var d = 0; d < days; d++) {
    for (final kind in careKinds.keys) {
      final def = careKinds[kind]!;
      if (settings[kind] != true) continue;
      for (final slot in def.slots) {
        final p = slot.split(':').map(int.parse).toList();
        final at = _at(now, d, p[0], p[1]);
        if (at.isAfter(now)) out['care:$kind-$slot:${dayKeyOf(at)}'] = at;
      }
    }
  }
  return out;
}

// ---------- Leo dan ulang tahun ----------
bool isLeoSeason(DateTime now) { final md = now.month * 100 + now.day; return md >= 723 && md <= 822; }
({bool today, int daysLeft})? birthdayInfo(String? mmdd, DateTime now) {
  final m = RegExp(r'^(\d{2})-(\d{2})$').firstMatch(mmdd ?? '');
  if (m == null) return null;
  final month = int.parse(m.group(1)!), day = int.parse(m.group(2)!);
  final start = DateTime(now.year, now.month, now.day);
  var next = DateTime(now.year, month, day);
  if (next.isBefore(start)) next = DateTime(now.year + 1, month, day);
  // Hari kalender, bukan 24 jam: aman saat ada pergantian jam musim panas.
  final daysLeft = DateTime.utc(next.year, next.month, next.day).difference(DateTime.utc(start.year, start.month, start.day)).inDays;
  return (today: daysLeft == 0, daysLeft: daysLeft);
}
/// Lencana di Hari Ini, urutannya sama dengan web: ulang tahun, musim Leo, lalu hitung mundur 7 hari.
String celebrateLine(String? birthday, DateTime now) {
  final b = birthdayInfo(birthday, now);
  if (b != null && b.today) return 'Selamat ulang tahun, Iqlima! Hari ini semua tentang kamu ♡';
  if (isLeoSeason(now)) return 'Musim Leo, musimnya kamu bersinar ♡';
  if (b != null && b.daysLeft <= 7) return '${b.daysLeft} hari lagi ulang tahunmu ♡';
  return '';
}

// ---------- Baca undangan dari foto ----------
// Sama dengan parseInvitation di web: teks hasil OCR yang berantakan disusun jadi usulan agenda.
const _monthWords = ['jan', 'feb', 'mar', 'apr', 'mei', 'jun', 'jul', 'agu', 'sep', 'okt', 'nov', 'des'];
final _eventKinds = <(RegExp, String)>[
  (RegExp(r'khitan\w*|sunatan'), 'Khitanan'),
  (RegExp(r'akad\s*nikah'), 'Akad nikah'), (RegExp(r'resepsi'), 'Resepsi pernikahan'),
  (RegExp(r'walimat\w*|pernikahan|wedding|ngunduh\s*mantu'), 'Pernikahan'),
  (RegExp(r'aqiqah|akikah'), 'Aqiqah'), (RegExp(r'ulang\s*tahun|birthday'), 'Ulang tahun'),
  (RegExp(r'wisuda'), 'Wisuda'), (RegExp(r'tasyakuran|syukuran'), 'Syukuran'), (RegExp(r'pengajian|tahlil'), 'Pengajian'),
  (RegExp(r'arisan'), 'Arisan'), (RegExp(r'reuni'), 'Reuni'), (RegExp(r'lamaran|tunangan|khitbah'), 'Lamaran'),
  (RegExp(r'seminar|webinar|workshop'), 'Seminar'), (RegExp(r'rapat|meeting'), 'Rapat'),
];
final _placeLead = RegExp(r'^(?:bertempat(?:\s+di)?|tempat|lokasi|alamat|venue|di\s+(?=gedung|masjid|hotel|aula|rumah|balai|ballroom|kediaman|restoran|cafe|kafe))\s*[:\-]?\s*', caseSensitive: false);
final _placeWords = RegExp(r'^(gedung|masjid|hotel|aula|balai|ballroom|kediaman|rumah|restoran|cafe|kafe|jl\.?|jalan)\b', caseSensitive: false);

class Invitation {
  const Invitation({required this.title, required this.kind, required this.time, required this.dateFound, required this.timeFound, required this.place});
  final String title, kind, time, place;
  final bool dateFound, timeFound;
  Map<String, Object> toJson() => {'title': title, 'kind': kind, 'time': time, 'dateFound': dateFound, 'timeFound': timeFound, 'place': place};
}

Invitation parseInvitation(String? text, DateTime now) {
  var raw = (text ?? '').replaceAll('\r', '');
  if (raw.length > 6000) raw = raw.substring(0, 6000);
  final lines = raw
      .split('\n')
      .map((l) => l.replaceAll(RegExp(r'[|_~]+'), ' ').replaceAll(RegExp(r'\s+'), ' ').trim())
      .where((l) => l.isNotEmpty)
      .toList();
  final flat = lines.join('\n').toLowerCase();
  (RegExp, String)? found;
  for (final k in _eventKinds) {
    if (k.$1.hasMatch(flat)) { found = k; break; }
  }
  final kind = found?.$2 ?? '';
  String? kindLine;
  if (found != null) {
    for (final l in lines) {
      if (l.length <= 60 && found.$1.hasMatch(l.toLowerCase()) && !RegExp(r'^(undangan|the wedding of)$', caseSensitive: false).hasMatch(l)) { kindLine = l; break; }
    }
  }
  String? couple;
  for (final l in lines) {
    if (RegExp(r"^[A-Za-z][A-Za-z.'’ ]{1,28}\s(?:&|dan|and)\s[A-Za-z][A-Za-z.'’ ]{1,28}$").hasMatch(l) &&
        !RegExp(r'tanggal|pukul|jam|bapak|ibu|keluarga', caseSensitive: false).hasMatch(l)) { couple = l; break; }
  }
  int? d, mo, y;
  final named = RegExp('\\b(\\d{1,2})\\s*(${_monthWords.map((w) => '$w\\w*').join('|')}|ags)\\.?\\s*(\\d{4})?\\b').firstMatch(flat);
  if (named != null) {
    final word = named.group(2)!;
    d = int.parse(named.group(1)!);
    mo = _monthWords.indexWhere((w) => word.startsWith(w) || (w == 'agu' && word == 'ags'));
    y = named.group(3) == null ? null : int.parse(named.group(3)!);
  } else {
    final numeric = RegExp(r'\b(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})\b').firstMatch(flat);
    if (numeric != null) {
      d = int.parse(numeric.group(1)!);
      mo = int.parse(numeric.group(2)!) - 1;
      final yy = int.parse(numeric.group(3)!);
      y = yy < 100 ? 2000 + yy : yy;
    }
  }
  var dateFound = d != null;
  if (d != null && (d < 1 || d > 31 || mo! < 0 || mo > 11)) dateFound = false;
  final t = RegExp(r'(?:pukul|pkl\.?|jam)\s*(\d{1,2})\s*[.:]\s*(\d{2})').firstMatch(flat) ??
      RegExp(r'\b(\d{1,2})\s*[.:]\s*(\d{2})\s*(?:wib|wita|wit)\b').firstMatch(flat);
  final h = t == null ? null : int.parse(t.group(1)!), mi = t == null ? null : int.parse(t.group(2)!);
  final timeFound = h != null && h < 24 && mi! < 60;
  var time = '';
  if (dateFound) {
    final year = y ?? now.year;
    var when = DateTime(year, mo! + 1, d!, timeFound ? h : 9, timeFound ? mi : 0);
    if (y == null && when.isBefore(DateTime(now.year, now.month, now.day))) when = DateTime(year + 1, mo + 1, d, when.hour, when.minute);
    time = stampOf(when);
  }
  var place = '';
  for (var i = 0; i < lines.length && place.isEmpty; i++) {
    if (_placeLead.hasMatch(lines[i])) {
      final rest = lines[i].replaceFirst(_placeLead, '').trim();
      String at(int j) => j < lines.length ? lines[j] : '';
      final first = rest.isNotEmpty ? rest : at(i + 1);
      final second = rest.isNotEmpty
          ? (at(i + 1).isNotEmpty && _placeWords.hasMatch(at(i + 1)) ? at(i + 1) : '')
          : (at(i + 2).isNotEmpty && _placeWords.hasMatch(at(i + 2)) ? at(i + 2) : '');
      place = [first, second].where((s) => s.isNotEmpty).join(', ');
    }
  }
  if (place.isEmpty) place = lines.firstWhere((l) => _placeWords.hasMatch(l), orElse: () => '');
  final fallback = lines.firstWhere(
    (l) => l.length >= 6 && l.length <= 60 && RegExp('[a-z]', caseSensitive: false).hasMatch(l) && !RegExp(r'^(undangan|the wedding of|bismillah)', caseSensitive: false).hasMatch(l),
    orElse: () => 'Undangan',
  );
  var title = couple != null && kind.isNotEmpty
      ? '$kind ${couple.replaceFirst(RegExp(r'\s+(and|dan)\s+', caseSensitive: false), ' & ')}'
      : kindLine ?? (kind.isNotEmpty ? kind : fallback);
  if (title.length > 100) title = title.substring(0, 100);
  if (place.length > 160) place = place.substring(0, 160);
  return Invitation(title: title, kind: kind, time: time, dateFound: dateFound, timeFound: timeFound, place: place);
}

// ---------- Surat ----------
const stickers = ['♡', '🌸', '☕', '🌙', '🧸', '✨'];

// ---------- Pengelola kata sandi ----------
// Mimi hanya mencatat di mana kata sandinya disimpan, tidak pernah kata sandinya sendiri.
class Vault {
  const Vault(this.label, {this.url = '', this.hint = ''});
  final String label, url, hint;
}
const vaults = <String, Vault>{
  'mimi': Vault('Brankas Sandi'),
  'google': Vault('Google Password Manager', url: 'https://passwords.google.com'),
  'apple': Vault('Kata Sandi iPhone/Mac (iCloud)', hint: 'Buka pengelola kata sandi di iPhone atau Mac, lalu cari nama layanannya.'),
  'bitwarden': Vault('Bitwarden', url: 'https://vault.bitwarden.com'),
  'onepassword': Vault('1Password', url: 'https://my.1password.com'),
  'samsung': Vault('Samsung Pass', hint: 'Buka Samsung Pass di HP Samsung, lalu cari nama layanannya.'),
  'browser': Vault('Disimpan di browser', hint: 'Buka pengaturan kata sandi di browser yang biasa kamu pakai.'),
  'other': Vault('Tempat lain'),
};
/// Kalimat yang kelihatannya berisi kata sandi, PIN, atau kode. Untuk mengingatkan, bukan memblokir.
bool looksSecret(String? text) => RegExp(r'\b(pass(word)?|sandi|pin|otp|kode\s*(pemulihan|recovery|backup)|recovery\s*code)\b\s*[:=]?\s*\S{3,}', caseSensitive: false).hasMatch(text ?? '');

// ---------- Rutinitas berulang ----------
const repeats = {'daily': 'Setiap hari', 'weekly': 'Setiap minggu', 'monthly': 'Setiap bulan'};

/// Jadwal berikutnya setelah rutinitas diselesaikan. Selalu maju minimal satu periode
/// (selesai lebih awal), lalu lewati periode yang sudah lewat. Bulanan ingat tanggal aslinya:
/// tanggal 31 jatuh ke akhir bulan pendek, lalu kembali ke 31 bila bulannya cukup.
({DateTime time, int? repeatDay})? nextOccurrence(DateTime? start, String? repeat, int? repeatDay, DateTime now) {
  if (start == null || !repeats.containsKey(repeat)) return null;
  final want = (repeatDay ?? 0) > 0 ? repeatDay! : start.day;
  var next = start;
  for (var i = 0; i < 400 && (i == 0 || !next.isAfter(now)); i++) {
    if (repeat == 'daily') {
      next = _at(next, 1, next.hour, next.minute);
    } else if (repeat == 'weekly') {
      next = _at(next, 7, next.hour, next.minute);
    } else {
      final month = next.month + 1;
      final last = DateTime(next.year, month + 1, 0).day;
      next = DateTime(next.year, month, want < last ? want : last, next.hour, next.minute);
    }
  }
  if (!next.isAfter(now)) return null;
  return (time: next, repeatDay: repeat == 'monthly' ? want : null);
}

// ---------- Dinding bangga ----------
const winsKey = 'mimi-wins-v1';
DateTime weekStart(DateTime now) => _at(now, -(now.weekday - 1), 0, 0);

class WeekStats {
  const WeekStats(this.total, this.done, this.task, this.manual, this.care, this.highlights);
  final int total, done, task, manual, care;
  final List<String> highlights;
  Map<String, dynamic> toJson() => {'total': total, 'done': done, 'task': task, 'manual': manual, 'care': care, 'highlights': highlights};
}

WeekStats weekStats(List<Map<String, dynamic>> wins, DateTime now) {
  final from = weekStart(now);
  final week = wins.where((w) {
    final at = DateTime.tryParse('${w['at']}');
    return at != null && !at.isBefore(from) && !at.isAfter(now);
  }).toList();
  int count(String kind) => week.where((w) => w['kind'] == kind).length;
  final manual = week.where((w) => w['kind'] == 'win').map((w) => '${w['text']}').toList();
  return WeekStats(week.length, count('done'), count('task'), count('win'), count('care'),
      manual.sublist(manual.length > 3 ? manual.length - 3 : 0).reversed.toList());
}

String praise(WeekStats s) {
  if (s.total == 0) return 'Minggu ini baru mulai. Satu langkah kecil juga dihitung, ya ♡';
  if (s.total >= 15) return 'Kamu luar biasa minggu ini. Raja hutan pun bangga sama kamu ♡';
  if (s.total >= 5) return 'Lihat deh, udah banyak yang kamu selesaikan. Mimi bangga ♡';
  return 'Pelan-pelan juga tetap maju. Mimi lihat usahamu ♡';
}

/// Ringkasan di kartu Dinding bangga, sama dengan web.
String weekLine(WeekStats s) =>
    'Minggu ini: ${s.done + s.task} hal beres${s.manual > 0 ? ' · ${s.manual} kemenangan kecil' : ''}${s.care > 0 ? ' · ${s.care} kali jaga diri' : ''}';

// ---------- Ruang lega ----------
class Feeling {
  const Feeling(this.label, this.reply);
  final String label, reply;
  Map<String, String> toJson() => {'label': label, 'reply': reply};
}

const feelings = <String, Feeling>{
  'capek': Feeling('Capek', 'Kamu udah nanggung banyak hari ini. Boleh kok berhenti sebentar dan napas dulu ♡'),
  'sedih': Feeling('Sedih', 'Mimi duduk di sini nemenin. Kamu nggak harus kuat terus, apalagi sendirian ♡'),
  'kesal': Feeling('Kesal', 'Wajar banget kesal. Tulis aja semuanya di sini, Mimi dengerin tanpa nilai apa-apa ♡'),
  'cemas': Feeling('Cemas', 'Satu-satu, ya. Coba pilih satu hal kecil yang bisa dikerjakan sekarang, sisanya titip ke Mimi ♡'),
  'lega': Feeling('Lega', 'Seneng dengernya. Simpan rasa lega ini baik-baik ya ♡'),
  'senang': Feeling('Senang', 'Yeay! Mimi ikut loncat-loncat. Mau dicatat di Dinding bangga juga? ♡'),
};
const firstbornLine = 'Sebagai anak pertama kamu sering jadi tempat bersandar. Di sini, gantian kamu yang boleh bersandar ♡';

// ---------- Cek sebelum keluar ----------
const defaultOut = ['Dompet', 'HP', 'Kunci', 'Charger'];

// ---------- Jam tenang ----------
// Menit sejak 00.00 waktu HP. Sama dengan server (server/src/telegram/time.ts): mulai == selesai
// atau salah satunya kosong berarti mati; rentang boleh melewati tengah malam.
bool inQuiet(DateTime t, int? start, int? end) {
  if (start == null || end == null || start == end) return false;
  final m = t.hour * 60 + t.minute;
  return start < end ? m >= start && m < end : m >= start || m < end;
}

/// Kapan jam tenang yang sedang berlangsung selesai (selalu sesudah [t]).
DateTime quietEnds(DateTime t, int end) {
  var target = DateTime(t.year, t.month, t.day, end ~/ 60, end % 60);
  if (!target.isAfter(t)) target = _at(target, 1, target.hour, target.minute);
  return target;
}

// ---------- Impor kartu akun dari CSV (Chrome/Edge) ----------
// Salinan account-import.mjs: hanya kolom name, url, dan username yang dibaca. Kolom lain,
// termasuk password dan note, dilewati karakter demi karakter tanpa pernah disimpan.
class CsvError implements Exception {
  const CsvError(this.reason);
  final String reason;
  @override
  String toString() => 'CsvError($reason)';
}

List<({String title, String identity})> accountCards(String source, [Iterable<(String, String)> existing = const []]) {
  final csv = source.startsWith('﻿') ? source.substring(1) : source;
  final cards = <({String title, String identity})>[];
  String key(String title, String identity) => jsonEncode([title.trim().toLowerCase(), identity.trim()]);
  final seen = {for (final (t, i) in existing) key(t, i)};
  const wanted = {'name', 'url', 'username'};
  List<String>? header;
  var values = <int, String>{};
  var field = StringBuffer();
  var column = 0;
  var quoted = false, closed = false, keep = true, started = false;
  void finishField() {
    if (keep) values[column] = field.toString().trim();
    column++;
    field = StringBuffer();
    closed = false;
    started = false;
    keep = header == null || (column < header!.length && wanted.contains(header![column]));
  }
  void finishRow() {
    finishField();
    if (header == null) {
      final h = [for (var i = 0; i < column; i++) (values[i] ?? '').toLowerCase()];
      if (!h.contains('username') || !h.any((v) => v == 'name' || v == 'url') || h.toSet().length != h.length) {
        throw const CsvError('header');
      }
      header = h;
    } else {
      final h = header!;
      if (column != h.length) throw const CsvError('row');
      var title = h.contains('name') ? values[h.indexOf('name')] ?? '' : '';
      if (title.isEmpty && h.contains('url')) {
        final uri = Uri.tryParse(values[h.indexOf('url')] ?? '');
        title = uri != null && uri.hasScheme && uri.host.isNotEmpty ? uri.host : '';
      }
      final identity = values[h.indexOf('username')] ?? '';
      if (title.isNotEmpty && identity.isNotEmpty && seen.add(key(title, identity))) {
        cards.add((title: title, identity: identity));
      }
    }
    values = {};
    column = 0;
    keep = wanted.contains(header![0]);
  }
  for (var i = 0; i < csv.length; i++) {
    final c = csv[i];
    if (quoted) {
      if (c == '"' && i + 1 < csv.length && csv[i + 1] == '"') {
        if (keep) field.write('"');
        i++;
      } else if (c == '"') {
        quoted = false;
        closed = true;
      } else if (keep) {
        field.write(c);
      }
    } else if (c == ',') {
      finishField();
    } else if (c == '\r' || c == '\n') {
      if (started || column > 0) finishRow();
      if (c == '\r' && i + 1 < csv.length && csv[i + 1] == '\n') i++;
    } else if (closed || (started && c == '"')) {
      throw const CsvError('csv');
    } else if (c == '"') {
      quoted = true;
      started = true;
    } else {
      started = true;
      if (keep) field.write(c);
    }
  }
  if (quoted) throw const CsvError('csv');
  if (column > 0 || started) finishRow();
  if (header == null) throw const CsvError('header');
  return cards;
}
