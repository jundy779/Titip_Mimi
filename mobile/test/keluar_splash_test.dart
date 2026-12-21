import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:titip_mimi/hp.dart';
import 'package:titip_mimi/main.dart';
import 'package:titip_mimi/splash.dart';

// Tombol Kembali HP dan layar pembuka Mimi.
void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  final messenger = TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
  var exits = 0;

  setUp(() {
    exits = 0;
    messenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
      if (call.method == 'SystemNavigator.pop') exits++;
      return null;
    });
  });
  tearDown(() => messenger.setMockMethodCallHandler(SystemChannels.platform, null));

  Future<void> boot(WidgetTester tester, {Map<String, Object> extra = const {}}) async {
    SharedPreferences.setMockInitialValues({...extra});
    final prefs = await SharedPreferences.getInstance();
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(420, 900);
    addTearDown(tester.view.reset);
    router.go('/');
    await tester.pumpWidget(ProviderScope(overrides: [prefsProvider.overrideWithValue(prefs)], child: const MimiApp()));
    await tester.pumpAndSettle();
  }

  Future<void> back(WidgetTester tester) async {
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
  }

  String where() => router.routerDelegate.currentConfiguration.uri.path;

  group('keluar aplikasi', () {
    testWidgets('di Hari Ini, Kembali pertama hanya memberi tahu, kedua baru keluar', (tester) async {
      await boot(tester);
      await back(tester);
      expect(find.text('Tekan Kembali sekali lagi untuk keluar ♡'), findsOneWidget);
      expect(exits, 0);
      await back(tester);
      expect(exits, 1);
    });

    testWidgets('jeda lebih dari 2 detik: dihitung tekan pertama lagi', (tester) async {
      await boot(tester);
      await back(tester);
      await tester.pump(const Duration(seconds: 3));
      await tester.pumpAndSettle();
      await back(tester);
      expect(exits, 0);
      expect(find.text('Tekan Kembali sekali lagi untuk keluar ♡'), findsOneWidget);
    });

    testWidgets('di halaman lain, Kembali pulang ke Hari Ini tanpa keluar', (tester) async {
      await boot(tester);
      for (final page in ['/koleksi', '/agenda', '/profil']) {
        router.go(page);
        await tester.pumpAndSettle();
        await back(tester);
        expect(where(), '/');
        expect(exits, 0);
      }
    });

    testWidgets('lembar yang terbuka ditutup dulu, aplikasi tidak keluar', (tester) async {
      await boot(tester);
      // Pintasan bisa berada di bawah pengingat yang muncul sesuai jam.
      final note = find.text('Catatan');
      await tester.dragUntilVisible(note, find.byType(ListView).first, const Offset(0, -140));
      await tester.pumpAndSettle();
      await tester.tap(note);
      await tester.pumpAndSettle();
      expect(find.text('Titip ke Mimi ♡'), findsOneWidget);
      await back(tester);
      expect(find.text('Titip ke Mimi ♡'), findsNothing);
      expect(find.text('Tekan Kembali sekali lagi untuk keluar ♡'), findsNothing);
      expect(exits, 0);
    });

    testWidgets('kalau dimatikan di Tampilan, sekali Kembali langsung keluar', (tester) async {
      await boot(tester, extra: {exitConfirmKey: false});
      await back(tester);
      expect(exits, 1);
      expect(find.text('Tekan Kembali sekali lagi untuk keluar ♡'), findsNothing);
    });

    testWidgets('sakelar di Tampilan menyimpan pilihan', (tester) async {
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      await tester.pumpWidget(MaterialApp(home: Scaffold(body: ExitSettings(prefs: prefs))));
      final toggle = find.widgetWithText(SwitchListTile, 'Tanya dulu sebelum keluar');
      expect(tester.widget<SwitchListTile>(toggle).value, isTrue);
      await tester.tap(toggle);
      await tester.pumpAndSettle();
      expect(prefs.getBool(exitConfirmKey), isFalse);
      expect(tester.widget<SwitchListTile>(toggle).value, isFalse);
    });
  });

  group('layar pembuka', () {
    Widget app({bool still = false}) => MaterialApp(
          home: Builder(
            builder: (context) => MediaQuery(
              data: MediaQuery.of(context).copyWith(disableAnimations: still),
              child: const MimiSplash(child: Scaffold(body: Text('Isi Hari Ini'))),
            ),
          ),
        );

    testWidgets('Mimi tampil dulu, lalu memudar ke isi aplikasi', (tester) async {
      await tester.pumpWidget(app());
      expect(find.text('Ruang Iqlima'), findsOneWidget);
      expect(find.text('Mimi lagi rapiin kamarmu ♡'), findsOneWidget);
      expect(find.bySemanticsLabel('Ruang Iqlima sedang dibuka'), findsOneWidget);
      // Isi di belakang tidak dibacakan pembaca layar selama layar pembuka tampil.
      expect(find.bySemanticsLabel('Isi Hari Ini'), findsNothing);
      await tester.pump(const Duration(milliseconds: 1100));
      await tester.pump(const Duration(milliseconds: 400));
      await tester.pump();
      expect(find.text('Ruang Iqlima'), findsNothing);
      expect(find.text('Isi Hari Ini'), findsOneWidget);
    });

    testWidgets('dengan animasi dikurangi, langsung hilang tanpa pudar', (tester) async {
      await tester.pumpWidget(app(still: true));
      expect(find.text('Ruang Iqlima'), findsOneWidget);
      await tester.pump(const Duration(milliseconds: 1100));
      await tester.pump();
      expect(find.text('Ruang Iqlima'), findsNothing);
    });

    testWidgets('aplikasi di uji tidak memakai layar pembuka', (tester) async {
      expect(const MimiApp().splash, isFalse);
    });
  });
}
