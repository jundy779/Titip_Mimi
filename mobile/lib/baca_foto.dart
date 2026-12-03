// Cari tulisan di dalam foto lampiran: HP membaca teks foto nota atau undangan yang dikirim
// lewat Telegram (ML Kit, di HP saja), lalu menyimpan teksnya di lampiran supaya bisa dicari
// dari HP, web, dan bot. Fotonya sendiri tidak dikirim ke mana pun selain yang sudah ada.
import 'dart:io';
import 'package:google_mlkit_text_recognition/google_mlkit_text_recognition.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'entry.dart';
import 'server.dart';

const ocrTriedKey = 'ocr_tried';
const ocrMaxText = 2000;

/// Dibungkus supaya bisa diganti versi palsu di tes; ML Kit butuh HP sungguhan.
abstract class PhotoReader {
  static PhotoReader instance = DevicePhotoReader();
  Future<String> read(List<int> bytes);
}

class DevicePhotoReader implements PhotoReader {
  @override
  Future<String> read(List<int> bytes) async {
    final file = File('${Directory.systemTemp.path}/mimi-baca-${DateTime.now().microsecondsSinceEpoch}.jpg');
    await file.writeAsBytes(bytes, flush: true);
    final recognizer = TextRecognizer(script: TextRecognitionScript.latin);
    try {
      return (await recognizer.processImage(InputImage.fromFilePath(file.path))).text;
    } finally {
      await recognizer.close();
      if (await file.exists()) await file.delete();
    }
  }
}

bool _running = false;

/// Baca foto lampiran yang belum pernah dibaca, paling banyak [limit] foto sekali jalan supaya
/// ringan di HP kecil. Foto yang gagal diunduh dicoba lagi lain kali; foto yang sudah dibaca
/// (walau tanpa tulisan) tidak dibaca ulang. Mengembalikan jumlah foto yang dapat tulisan.
Future<int> readAttachmentPhotos({
  required List<Entry> entries,
  required MimiSync sync,
  required SharedPreferences prefs,
  required Future<void> Function(Entry updated) put,
  required Entry? Function(String id) fresh,
  int limit = 4,
}) async {
  // ML Kit hanya ada di HP; di uji dan perangkat lain dipakai pembaca palsu.
  if (_running || !sync.signedIn || (PhotoReader.instance is DevicePhotoReader && !(Platform.isAndroid || Platform.isIOS))) return 0;
  _running = true;
  var found = 0;
  try {
    final tried = (prefs.getStringList(ocrTriedKey) ?? const []).toList();
    var budget = limit;
    for (final e in entries) {
      for (final a in e.attachments) {
        final id = a['id'];
        if (budget == 0) break;
        if (a['kind'] != 'photo' || id is! String || a['text'] is String || tried.contains(id)) continue;
        budget--;
        final bytes = await sync.mediaBytes(id);
        if (bytes == null) continue; // internet putus atau server sibuk: coba lagi nanti
        var text = '';
        try {
          text = (await PhotoReader.instance.read(bytes)).replaceAll(RegExp(r'\s+'), ' ').trim();
        } on Exception {
          text = '';
        }
        tried.add(id);
        if (text.isEmpty) continue;
        if (text.length > ocrMaxText) text = text.substring(0, ocrMaxText);
        // Pakai versi titipan terbaru, karena bisa saja berubah selama foto dibaca.
        final current = fresh(e.id) ?? e;
        await put(Entry.fromJson({
          ...current.toJson(),
          'attachments': [
            for (final x in current.attachments) x['id'] == id ? {...x, 'text': text} : x,
          ],
        }));
        found++;
      }
    }
    await prefs.setStringList(ocrTriedKey, tried.length > 500 ? tried.sublist(tried.length - 500) : tried);
  } finally {
    _running = false;
  }
  return found;
}
