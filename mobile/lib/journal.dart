import 'package:flutter/material.dart';

enum JournalStyle {
  home('welcome', 0xfffbd7d5, 0xff4e3046),
  note('write', 0xfff8e6ea, 0xff49303d),
  collection('letter', 0xfff8e6ea, 0xff49303d),
  agenda('planner', 0xffe7f1eb, 0xff293e37),
  account('privacy', 0xffefe9f6, 0xff3d3349),
  profile('welcome', 0xffefe9f6, 0xff3d3349);

  const JournalStyle(this.pose, this.light, this.dark);
  final String pose;
  final int light, dark;

  static JournalStyle forKind(String kind) => switch (kind) {
    'Agenda' => agenda,
    'Akun' => account,
    _ => note,
  };

  Color color(BuildContext context) =>
      Color(Theme.of(context).brightness == Brightness.dark ? dark : light);

  // Gambar sumber 512 px; didekode seukuran tampilan supaya hemat RAM di HP kecil.
  Widget sticker(double size) => Image.asset(
    'assets/mimi/v1/$pose.webp',
    width: size,
    height: size,
    cacheWidth: (size * 3).clamp(48, 512).round(),
    excludeFromSemantics: true,
  );
}

class JournalHeading extends StatelessWidget {
  const JournalHeading(this.title, this.style, {super.key});
  final String title;
  final JournalStyle style;

  @override
  Widget build(BuildContext context) => Container(
    margin: const EdgeInsets.only(bottom: 16),
    padding: const EdgeInsets.symmetric(horizontal: 2, vertical: 8),
    decoration: BoxDecoration(
      border: Border(bottom: BorderSide(color: Theme.of(context).colorScheme.outlineVariant)),
    ),
    child: Row(
      children: [
        style.sticker(MediaQuery.sizeOf(context).width <= 600 ? 40 : 52),
        const SizedBox(width: 12),
        Expanded(
          child: Text(
            title,
            style: Theme.of(
              context,
            ).textTheme.headlineSmall?.copyWith(
              fontFamily: 'serif',
              fontWeight: FontWeight.w700,
              fontSize: MediaQuery.sizeOf(context).width <= 600 ? 22 : null,
            ),
          ),
        ),
      ],
    ),
  );
}

class JournalPaper extends StatelessWidget {
  const JournalPaper({required this.child, super.key});
  final Widget child;

  @override
  Widget build(BuildContext context) => CustomPaint(
    painter: _GridPainter(Theme.of(context).colorScheme.outline.withAlpha(18)),
    child: child,
  );
}

class _GridPainter extends CustomPainter {
  const _GridPainter(this.color);
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final pen = Paint()..color = color;
    for (double x = 0; x < size.width; x += 23) {
      canvas.drawLine(Offset(x, 0), Offset(x, size.height), pen);
    }
    for (double y = 0; y < size.height; y += 23) {
      canvas.drawLine(Offset(0, y), Offset(size.width, y), pen);
    }
  }

  @override
  bool shouldRepaint(_GridPainter oldDelegate) => color != oldDelegate.color;
}

// Taman mengikuti sisi kanan kartu. Ruang teks di kiri tetap tenang.
class JournalGarden extends CustomPainter {
  const JournalGarden(this.dark);
  final bool dark;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint();
    final edge = size.width;
    final floor = size.height;
    canvas.drawCircle(Offset(edge - 38, 33), 22, paint..color = const Color(0x29fff9e0));
    canvas.drawCircle(Offset(edge - 38, 33), 15, paint..color = Color(dark ? 0xffffeac0 : 0xffffcf75));
    if (dark) {
      canvas.drawCircle(Offset(edge - 32, 29), 13, paint..color = const Color(0xff432c36));
    }
    canvas.save();
    canvas.translate(edge, floor);
    canvas.drawPath(Path()
      ..moveTo(-176, 0)
      ..quadraticBezierTo(-110, -90, 0, -77)
      ..lineTo(0, 0)..close(), paint..color = Color(dark ? 0xff485344 : 0xffc9daaf));
    canvas.drawPath(Path()
      ..moveTo(-148, 0)
      ..quadraticBezierTo(-78, -56, 0, -45)
      ..lineTo(0, 0)..close(), paint..color = Color(dark ? 0xff344338 : 0xff9fbe92));
    for (final pos in const [Offset(-122,-18), Offset(-105,-11), Offset(-24,-27), Offset(-12,-40)]) {
      canvas.save();
      canvas.translate(pos.dx, pos.dy);
      canvas.drawLine(Offset.zero, const Offset(-2, 20), paint..color = const Color(0xff628661)..strokeWidth = 1.3);
      paint.color = const Color(0xfffff7e2);
      for (var i = 0; i < 5; i++) {
        canvas.drawCircle(const Offset(0, -3), 2.2, paint);
        canvas.rotate(1.256637);
      }
      canvas.drawCircle(Offset.zero, 2, paint..color = const Color(0xffecac64));
      canvas.restore();
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(JournalGarden oldDelegate) => oldDelegate.dark != dark;
}
