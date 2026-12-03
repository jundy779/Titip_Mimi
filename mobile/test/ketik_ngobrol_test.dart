import 'package:flutter_test/flutter_test.dart';
import 'package:titip_mimi/iqlima.dart';

// Ketik ala ngobrol: jadwal dan tempat dibaca dari judul, di HP tanpa internet.
void main() {
  // Kamis, 3 Desember 2026 pukul 10.00.
  final now = DateTime(2026, 12, 3, 10);

  test('besok jam 7 makan malam di rumah nenek', () {
    final q = readQuick('besok jam 7 makan malam di rumah nenek', now)!;
    expect(q.title, 'Makan malam');
    expect(q.when, DateTime(2026, 12, 4, 19));
    expect(q.place, 'Rumah nenek');
  });

  test('jam pagi tetap pagi, jam 3 tanpa keterangan dianggap sore', () {
    expect(readQuick('rapat jam 9 pagi besok', now)!.when, DateTime(2026, 12, 4, 9));
    expect(readQuick('jemput adik jam 3', now)!.when, DateTime(2026, 12, 3, 15));
    expect(readQuick('kelas pilates sabtu 07.30', now)!.when, DateTime(2026, 12, 5, 7, 30));
  });

  test('tanggal dan bulan, nama hari', () {
    expect(readQuick('ulang tahun ibu 12 januari', now)!.when, DateTime(2027, 1, 12, 9));
    expect(readQuick('kondangan minggu jam 11 di gedung serbaguna', now)!.place, 'Gedung serbaguna');
  });

  test('tanpa jadwal: tidak ada saran, dan "di" tanpa jadwal bukan tempat', () {
    expect(readQuick('beli kado di toko buku', now), isNull);
    expect(readQuick('ide', now), isNull);
    expect(readQuick(null, now), isNull);
  });
}
