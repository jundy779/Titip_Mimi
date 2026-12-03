// Langganan berbayar di kartu akun (Netflix, Spotify, iCloud, ...): kapan ditagih, berapa,
// pengingat 3 hari sebelumnya dan pada harinya, plus ringkasan biaya per bulan.
// Disimpan di titipan akun sebagai billEvery, billDay, billMonth, billPrice (sama dengan server).
import 'package:flutter/material.dart';
import 'entry.dart';

class Bill {
  const Bill({required this.every, required this.day, this.month, this.price});
  final String every; // monthly | yearly
  final int day;
  final int? month;
  final int? price;
  bool get yearly => every == 'yearly';
  /// Biaya rata-rata per bulan (tahunan dibagi 12).
  int get monthly => price == null ? 0 : yearly ? (price! / 12).round() : price!;
}

Bill? billOf(Entry e) {
  if (e.kind != 'Akun') return null;
  final every = e.extra['billEvery'], day = e.extra['billDay'], month = e.extra['billMonth'], price = e.extra['billPrice'];
  if ((every != 'monthly' && every != 'yearly') || day is! num || day < 1 || day > 31) return null;
  if (every == 'yearly' && (month is! num || month < 1 || month > 12)) return null;
  return Bill(every: every as String, day: day.toInt(), month: every == 'yearly' ? (month as num).toInt() : null, price: price is num ? price.toInt() : null);
}

DateTime _on(int year, int month, int day) {
  final last = DateTime(year, month + 1, 0).day;
  return DateTime(year, month, day > last ? last : day);
}

/// Tanggal tagih berikutnya, hari ini termasuk. Tanggal 31 di bulan pendek jadi hari terakhir bulan itu.
DateTime nextBill(Bill b, DateTime now) {
  final today = DateTime(now.year, now.month, now.day);
  if (b.yearly) {
    final d = _on(now.year, b.month!, b.day);
    return d.isBefore(today) ? _on(now.year + 1, b.month!, b.day) : d;
  }
  final d = _on(now.year, now.month, b.day);
  return d.isBefore(today) ? _on(now.year, now.month + 1, b.day) : d;
}

String rupiah(int n) {
  final s = n.toString();
  final out = StringBuffer();
  for (var i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 == 0) out.write('.');
    out.write(s[i]);
  }
  return 'Rp $out';
}

const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
String shortDay(DateTime d) => '${d.day} ${_months[d.month - 1]}';

/// Kalimat untuk detail: "Ditagih tiap bulan tanggal 15 · berikutnya 15 Des · Rp 54.990".
String billLine(Bill b, DateTime now) {
  final next = nextBill(b, now);
  return [
    b.yearly ? 'Ditagih tiap tahun ${b.day} ${_months[b.month! - 1]}' : 'Ditagih tiap bulan tanggal ${b.day}',
    'berikutnya ${shortDay(next)}',
    if (b.price != null) rupiah(b.price!),
  ].join(' · ');
}

/// Pengingat di HP: 09.00 tiga hari sebelum tagihan dan 09.00 pada harinya.
/// Kunci "bill:<id>:3" dan "bill:<id>:0"; kalimatnya dikirim terpisah lewat [billLabels].
Map<String, DateTime> billReminders(List<Entry> entries, DateTime now) => {
      for (final e in entries)
        if (billOf(e) case final b?)
          for (final before in [3, 0])
            if (DateTime(nextBill(b, now).year, nextBill(b, now).month, nextBill(b, now).day - before, 9) case final at when at.isAfter(now))
              'bill:${e.id}:$before': at,
    };

Map<String, String> billLabels(List<Entry> entries, DateTime now) => {
      for (final e in entries)
        if (billOf(e) case final b?)
          for (final before in [3, 0])
            'bill:${e.id}:$before': '${e.title} ditagih ${before == 0 ? 'hari ini' : '$before hari lagi'}'
                '${b.price == null ? '' : ' (${rupiah(b.price!)})'}. Cek saldo atau berhenti langganan kalau sudah tidak dipakai.',
    };

/// Ringkasan di Koleksi: jumlah langganan, perkiraan per bulan, dan yang paling dekat.
class BillSummary extends StatelessWidget {
  const BillSummary({super.key, required this.entries, required this.now, required this.onOpen});
  final List<Entry> entries;
  final DateTime now;
  final void Function(Entry) onOpen;

  @override
  Widget build(BuildContext context) {
    final bills = [for (final e in entries) if (billOf(e) case final b?) (e, b, nextBill(b, now))]..sort((x, y) => x.$3.compareTo(y.$3));
    if (bills.isEmpty) return const SizedBox.shrink();
    final total = bills.fold<int>(0, (sum, x) => sum + x.$2.monthly);
    final soon = bills.first;
    final days = soon.$3.difference(DateTime(now.year, now.month, now.day)).inDays;
    final colors = Theme.of(context).colorScheme;
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: InkWell(
        borderRadius: BorderRadius.circular(20),
        onTap: () => onOpen(soon.$1),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Row(children: [
            Container(
              padding: const EdgeInsets.all(3),
              decoration: BoxDecoration(color: colors.tertiaryContainer, borderRadius: BorderRadius.circular(14)),
              child: Image.asset('assets/mimi/v1/privacy.webp', width: 40, height: 40, cacheWidth: 120, excludeFromSemantics: true),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('${bills.length} langganan${total > 0 ? ' · sekitar ${rupiah(total)} per bulan' : ''}', style: Theme.of(context).textTheme.titleSmall),
                Text(
                  'Berikutnya ${soon.$1.title}, ${days == 0 ? 'hari ini' : days == 1 ? 'besok' : '${shortDay(soon.$3)} ($days hari lagi)'}',
                  style: TextStyle(color: colors.onSurfaceVariant),
                ),
              ]),
            ),
          ]),
        ),
      ),
    );
  }
}
