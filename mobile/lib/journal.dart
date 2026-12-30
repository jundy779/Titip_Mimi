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
  const JournalGarden(this.dark, {this.night = false});
  final bool night;
  final bool dark;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint();
    final edge = size.width;
    final floor = size.height;
    canvas.drawCircle(Offset(edge - 38, 33), 22, paint..color = const Color(0x29fff9e0));
    final circle = Path()..addOval(Rect.fromCircle(center: Offset(edge - 38, 33), radius: 15));
    final mask = Path()..addOval(Rect.fromCircle(center: Offset(edge - 32, 29), radius: 13));
    canvas.drawPath(night ? Path.combine(PathOperation.difference, circle, mask) : circle,
        paint..color = Color(night ? 0xfffff6d8 : 0xffffcf75));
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
  bool shouldRepaint(JournalGarden oldDelegate) => oldDelegate.dark != dark || oldDelegate.night != night;
}

/// Gembok telinga Mimi, sama dengan ikon Koleksi di web.
class MimiVaultIcon extends CustomPainter {
  const MimiVaultIcon(this.color);
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    canvas.scale(size.width / 32, size.height / 32);
    final pen = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.7
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    canvas.drawPath(Path()
      ..moveTo(10, 14)..lineTo(10, 9)..arcToPoint(const Offset(22, 9), radius: const Radius.circular(6))
      ..lineTo(22, 14)..moveTo(5, 19)..lineTo(5, 11)..lineTo(11, 15)
      ..quadraticBezierTo(16, 14, 21, 15)..lineTo(27, 11)..lineTo(27, 19)
      ..cubicTo(30, 33, 2, 33, 5, 19)..close()
      ..moveTo(11, 20)..lineTo(11, 21)..moveTo(21, 20)..lineTo(21, 21)
      ..moveTo(15, 22)..lineTo(16, 23)..lineTo(17, 22)..moveTo(16, 23)..lineTo(16, 25)
      ..moveTo(3, 22)..lineTo(7, 23)..moveTo(25, 23)..lineTo(29, 22), pen);
    canvas.restore();
  }

  @override
  bool shouldRepaint(MimiVaultIcon oldDelegate) => color != oldDelegate.color;
}
