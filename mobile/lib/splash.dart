import 'dart:async';
import 'package:flutter/material.dart';

/// Layar pembuka di dalam aplikasi.
///
/// Splash bawaan Android hilang begitu Flutter menggambar bingkai pertama, dan di
/// HP yang cepat itu cuma sekejap. Layar ini menyambung splash bawaan dengan
/// warna dan gambar Mimi yang sama, menahannya sebentar, lalu memudar ke Hari Ini.
class MimiSplash extends StatefulWidget {
  const MimiSplash({
    super.key,
    required this.child,
    this.hold = const Duration(milliseconds: 1100),
  });

  final Widget child;
  final Duration hold;

  @override
  State<MimiSplash> createState() => _MimiSplashState();
}

class _MimiSplashState extends State<MimiSplash> {
  bool showing = true, gone = false;
  Timer? timer;

  @override
  void initState() {
    super.initState();
    timer = Timer(widget.hold, () {
      if (!mounted) return;
      final still = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
      setState(() {
        showing = false;
        // Tanpa animasi: langsung hilang, tidak menunggu pudar.
        if (still) gone = true;
      });
    });
  }

  @override
  void dispose() {
    timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (gone) return widget.child;
    return Stack(children: [
      ExcludeSemantics(excluding: showing, child: widget.child),
      Positioned.fill(
        child: IgnorePointer(
          ignoring: !showing,
          child: AnimatedOpacity(
            opacity: showing ? 1 : 0,
            duration: const Duration(milliseconds: 350),
            curve: Curves.easeOut,
            onEnd: () {
              if (mounted && !showing) setState(() => gone = true);
            },
            child: const SplashView(),
          ),
        ),
      ),
    ]);
  }
}

/// Tampilan layar pembuka: Mimi, nama ruang, dan garis muat kecil.
class SplashView extends StatelessWidget {
  const SplashView({super.key});

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final ink = Color(dark ? 0xfffaecf2 : 0xff402e39);
    final soft = Color(dark ? 0xffd7c2ce : 0xff705965);
    final accent = Color(dark ? 0xffffa9c8 : 0xff96395f);
    return Material(
      // Warna sama dengan splash bawaan Android supaya pergantiannya tidak kelihatan.
      color: Color(dark ? 0xff241c23 : 0xfffbf3f4),
      child: Semantics(
        container: true,
        label: 'Ruang Iqlima sedang dibuka',
        child: ExcludeSemantics(
          child: Center(
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              Image.asset('assets/mimi/v1/welcome.webp', width: 160, height: 160, cacheWidth: 480),
              const SizedBox(height: 18),
              Text(
                'Ruang Iqlima',
                style: TextStyle(fontFamily: 'serif', fontSize: 26, fontWeight: FontWeight.w700, color: ink),
              ),
              const SizedBox(height: 6),
              Text('Mimi lagi rapiin kamarmu ♡', style: TextStyle(fontSize: 15, color: soft)),
              const SizedBox(height: 22),
              SizedBox(
                width: 120,
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(99),
                  child: LinearProgressIndicator(
                    minHeight: 5,
                    color: accent,
                    backgroundColor: accent.withValues(alpha: 0.18),
                  ),
                ),
              ),
            ]),
          ),
        ),
      ),
    );
  }
}
