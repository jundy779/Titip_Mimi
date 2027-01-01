import 'dart:convert';

const focusLengths = [15, 25, 45];

class MimiTimer {
  const MimiTimer({this.mode = 'idle', this.minutes = 45, this.at = 0, this.left = 0, this.paused = false});
  final String mode;
  final int minutes, at, left;
  final bool paused;

  static MimiTimer read(String? raw) {
    try {
      final s = jsonDecode(raw ?? 'null');
      if (s is Map && s['minutes'] is int && s['at'] is int && s['left'] is int && s['paused'] is bool &&
          (s['mode'] == 'rest' ? s['minutes'] == 5 : ['idle', 'focus'].contains(s['mode']) && focusLengths.contains(s['minutes'])) &&
          s['at'] > 0 && s['left'] <= s['minutes'] * 60000 &&
          (s['mode'] == 'idle' ? s['left'] == 0 && !s['paused'] : s['left'] > 0)) {
        return MimiTimer(mode: s['mode'], minutes: s['minutes'], at: s['at'], left: s['left'], paused: s['paused']);
      }
    } on FormatException {
      // Do not block the dashboard on unreadable local data.
    }
    return const MimiTimer();
  }

  String encode() => jsonEncode({'mode': mode, 'minutes': minutes, 'at': at, 'left': left, 'paused': paused});
  int remaining(int now) => paused ? left : (left - (now - at)).clamp(0, left).toInt();

  MimiTimer act(String action, int length, int now) {
    final ms = remaining(now);
    if (action == 'reset') return MimiTimer(at: now);
    if (action == 'toggle' && ms > 0) return MimiTimer(mode: mode, minutes: minutes, at: now, left: ms, paused: !paused);
    if (ms > 0) return this;
    if (action == 'rest' && mode == 'focus') return MimiTimer(mode: 'rest', minutes: 5, at: now, left: 300000);
    if (action == 'start' && focusLengths.contains(length)) return MimiTimer(mode: 'focus', minutes: length, at: now, left: length * 60000);
    return this;
  }
}
