import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:titip_mimi/main.dart';
import 'package:titip_mimi/entry.dart';

void main() {
  testWidgets('Titip, temukan, dan buka catatan', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    await tester.pumpWidget(
      ProviderScope(
        overrides: [prefsProvider.overrideWithValue(prefs)],
        child: const MimiApp(),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Titip sesuatu'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextFormField).first, 'Bawa buku');
    // Simpan tetap terjangkau di luar daftar isian, juga ketika keyboard terbuka.
    tester.view.viewInsets = const FakeViewPadding(bottom: 220);
    addTearDown(tester.view.resetViewInsets);
    await tester.pumpAndSettle();
    expect(find.text('Simpan titipan').hitTestable(), findsOneWidget);
    tester.view.resetViewInsets();
    await tester.pumpAndSettle();
    await tester.tap(find.text('Simpan titipan'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Koleksi'));
    await tester.pumpAndSettle();
    expect(find.text('Bawa buku'), findsOneWidget);
    await tester.enterText(find.byType(TextField), 'hilang');
    await tester.pumpAndSettle();
    expect(find.text('0 titipan'), findsOneWidget);
    await tester.tap(find.text('Atur ulang'));
    await tester.pumpAndSettle();
    expect(find.text('1 titipan'), findsOneWidget);
    await tester.tap(find.text('Bawa buku'));
    await tester.pumpAndSettle();
    expect(find.text('Ubah'), findsOneWidget);
    expect(Entries(prefs).state.single.title, 'Bawa buku');
    await tester.pumpWidget(const SizedBox());
  });
  testWidgets('Navigasi menyesuaikan lebar layar', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    addTearDown(() => tester.view.reset());
    tester.view.devicePixelRatio = 1;
    for (final width in [390.0, 820.0, 1280.0]) {
      tester.view.physicalSize = Size(width, 800);
      await tester.pumpWidget(
        ProviderScope(
          overrides: [prefsProvider.overrideWithValue(prefs)],
          child: const MimiApp(),
        ),
      );
      await tester.pumpAndSettle();
      expect(
        find.byType(width < 720 ? NavigationBar : NavigationRail),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    }
    await tester.pumpWidget(const SizedBox());
  });
  testWidgets('Agenda Besok dan arsip selesai', (tester) async {
    final now = DateTime.now();
    final tomorrow = DateTime(now.year, now.month, now.day + 1, 16);
    final entries = [
      Entry(id: '1', kind: 'Agenda', title: 'Ambil nota', time: tomorrow),
      Entry(
        id: '2',
        kind: 'Agenda',
        title: 'Nota lama',
        time: tomorrow,
        done: true,
      ),
    ];
    SharedPreferences.setMockInitialValues({
      'entries': jsonEncode(entries.map((e) => e.toJson()).toList()),
    });
    final prefs = await SharedPreferences.getInstance();
    await tester.pumpWidget(
      ProviderScope(
        overrides: [prefsProvider.overrideWithValue(prefs)],
        child: const MimiApp(),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byIcon(Icons.calendar_month_outlined).first);
    await tester.pumpAndSettle();
    expect(find.text('Besok'), findsOneWidget);
    expect(find.text('Nota lama'), findsNothing);
    await tester.tap(find.text('Selesai (1)'));
    await tester.pumpAndSettle();
    expect(find.text('Nota lama'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });
  test('Tunda tidak mengubah waktu agenda', () {
    final now = DateTime(2026, 11, 22, 16);
    final item = Entry(
      id: '1',
      kind: 'Agenda',
      title: 'Ambil nota',
      time: now,
      snooze: now.add(const Duration(minutes: 10)),
    );
    expect(item.isDue(now), false);
    expect(
      Entry.fromJson(item.toJson()).isDue(now.add(const Duration(minutes: 10))),
      true,
    );
    expect(item.time, now);
  });
}
