import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:titip_mimi/berdua.dart';

void main() {
  test('Jam kejutan adalah WIB dan tanggal UTC boleh berbeda', () {
    expect(surpriseTime(DateTime(2027, 1, 1), const TimeOfDay(hour: 0, minute: 5)),
        DateTime.utc(2026, 12, 31, 17, 5));
    final letter = Letter.fromJson({'id': 'test', 'surprise': true, 'openAt': '2026-12-31T17:05:00Z'});
    expect(letter.surprise, isTrue);
    expect(letter.capsule, isFalse);
  });
}
