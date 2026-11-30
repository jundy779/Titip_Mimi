import 'package:flutter/material.dart';

/// Lembar bawah Mimi: seperti showModalBottomSheet, tapi isinya tidak pernah tertutup
/// bilah navigasi HP (tombol kembali/beranda) atau keyboard.
Future<T?> showMimiSheet<T>({
  required BuildContext context,
  required WidgetBuilder builder,
  bool isScrollControlled = false,
  bool useSafeArea = false,
  bool? showDragHandle,
  BoxConstraints? constraints,
}) =>
    showModalBottomSheet<T>(
      context: context,
      isScrollControlled: isScrollControlled,
      useSafeArea: useSafeArea,
      showDragHandle: showDragHandle,
      constraints: constraints,
      builder: (sheet) => SafeArea(top: false, child: builder(sheet)),
    );
