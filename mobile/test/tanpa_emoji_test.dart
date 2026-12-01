import 'dart:io';
import 'package:flutter_test/flutter_test.dart';

// Aturan desain: aplikasi HP tidak memakai emoji. Gambar Mimi menggantikannya.
// ♡ (hati teks) boleh. Kode stiker surat disimpan sama dengan web, tapi tidak pernah ditampilkan.
void main() {
  test('tidak ada emoji di sumber aplikasi', () {
    final emoji = RegExp('[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{2300}-\u{23FF}\u{2190}-\u{21FF}\u{FE0F}]', unicode: true);
    const allowed = {'♡'};
    final found = <String>[];
    for (final f in Directory('lib').listSync().whereType<File>().where((f) => f.path.endsWith('.dart'))) {
      final lines = f.readAsLinesSync();
      for (var i = 0; i < lines.length; i++) {
        final line = lines[i];
        if (line.trim().startsWith('//') || line.contains('const stickers =') || line.contains('const stickerPoses =') || line.contains('const stickerNames =')) continue;
        final hits = emoji.allMatches(line).map((m) => m.group(0)!).where((c) => !allowed.contains(c)).toSet();
        if (hits.isNotEmpty) found.add('${f.path}:${i + 1} ${hits.join(' ')}');
      }
    }
    expect(found, isEmpty, reason: found.join('\n'));
  });
}
