// Bantuan mengisi titipan: baca undangan dari foto (ML Kit di HP, foto tidak dikirim ke server)
// dan dikte suara (pengenal suara bawaan HP). Dibungkus [CaptureTools] supaya bisa diganti
// versi palsu di tes, karena plugin aslinya butuh HP sungguhan.
import 'dart:convert';
import 'package:file_selector/file_selector.dart';
import 'package:google_mlkit_text_recognition/google_mlkit_text_recognition.dart';
import 'package:image_picker/image_picker.dart';
import 'package:speech_to_text/speech_recognition_result.dart';
import 'package:speech_to_text/speech_to_text.dart';

abstract class CaptureTools {
  static CaptureTools instance = DeviceCaptureTools();

  /// Teks dari foto undangan. null bila Iqlima batal memilih foto.
  Future<String?> readPhoto({required bool camera});

  /// Mulai dikte. [onWords] menerima seluruh kalimat sejauh ini. false bila tidak tersedia atau ditolak.
  Future<bool> listen({required void Function(String words) onWords, required void Function() onDone});
  Future<void> stop();

  /// Isi file CSV ekspor kata sandi dari Chrome/Edge. null bila batal. Melempar [CsvTooBig]
  /// bila lebih dari 5 MB. File dibaca di HP saja; isinya tidak disimpan utuh.
  Future<String?> pickCsv();
}

class CsvTooBig implements Exception { const CsvTooBig(); }

class DeviceCaptureTools implements CaptureTools {
  final _picker = ImagePicker();
  final _speech = SpeechToText();
  bool _ready = false;
  void Function()? _onDone;

  @override
  Future<String?> readPhoto({required bool camera}) async {
    final photo = await _picker.pickImage(source: camera ? ImageSource.camera : ImageSource.gallery, maxWidth: 2000, maxHeight: 2000);
    if (photo == null) return null;
    final recognizer = TextRecognizer(script: TextRecognitionScript.latin);
    try {
      final result = await recognizer.processImage(InputImage.fromFilePath(photo.path));
      return result.text;
    } finally {
      await recognizer.close();
    }
  }

  @override
  Future<bool> listen({required void Function(String words) onWords, required void Function() onDone}) async {
    _onDone = onDone;
    if (!_ready) {
      _ready = await _speech.initialize(
        onStatus: (status) { if (status == 'done' || status == 'notListening') _onDone?.call(); },
        onError: (_) => _onDone?.call(),
      );
    }
    if (!_ready) return false;
    await _speech.listen(
      onResult: (SpeechRecognitionResult r) => onWords(r.recognizedWords),
      listenOptions: SpeechListenOptions(localeId: 'id_ID', listenMode: ListenMode.dictation, partialResults: true),
    );
    return true;
  }

  @override
  Future<void> stop() async {
    if (_ready) await _speech.stop();
  }

  @override
  Future<String?> pickCsv() async {
    const csv = XTypeGroup(
      label: 'CSV',
      extensions: ['csv'],
      mimeTypes: ['text/csv', 'text/comma-separated-values', 'application/csv', 'text/plain'],
      uniformTypeIdentifiers: ['public.comma-separated-values-text'],
    );
    final file = await openFile(acceptedTypeGroups: const [csv]);
    if (file == null) return null;
    if (await file.length() > 5 * 1024 * 1024) throw const CsvTooBig();
    return utf8.decode(await file.readAsBytes(), allowMalformed: true);
  }
}
