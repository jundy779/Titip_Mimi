import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:titip_mimi/almanak_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:titip_mimi/almanak.dart';

void main(){
  test('Kalender Indonesia, hari libur beruntun dan puasa',(){
    expect(holiday(DateTime(2027,1,5)),'Isra Mikraj');
    expect(leaveDay(DateTime(2027,2,5)),true);
    expect(longWeekend(DateTime(2027,3,10))?.text,contains('10 hari'));
    expect(hijriDay(DateTime(2027,2,8))?.text,'1 Ramadan 1448 H');
    expect(fastDay(DateTime(2027,5,20)),isEmpty);
    expect(fastDay(DateTime(2027,1,21)),contains('Ayyamul Bidh'));
    final now=DateTime(2027,1,4,8);
    expect(calendarAlarms(now,{}),isEmpty);
    final rows=calendarAlarms(now,{'alerts':true});
    expect(rows['calendar:2027-01-04:19']?.label,contains('Besok Isra Mikraj'));
    expect(rows['calendar:2027-01-05:7']?.label,contains('Hari ini Isra Mikraj'));
  });
  testWidgets('Kalender layar sempit menyimpan pilihan tanpa menambah agenda', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final prefs=await SharedPreferences.getInstance();
    tester.view.physicalSize=const Size(320,740);
    tester.view.devicePixelRatio=1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    var updates=0;
    await tester.pumpWidget(MaterialApp(
      locale:const Locale('id'),supportedLocales:const [Locale('id')],
      localizationsDelegates:GlobalMaterialLocalizations.delegates,
      home:Scaffold(body:SingleChildScrollView(child:IndonesiaCalendar(
        prefs:prefs,entries:const [],onOpen:(_){},onChanged:(){updates++;},
      ))),
    ));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Kalender Indonesia'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Bulan berikutnya'));
    await tester.pumpAndSettle();
    final toggle=find.text('Tanggal Hijriah dan awal Ramadan');
    await tester.ensureVisible(toggle);
    await tester.pumpAndSettle();
    await tester.tap(toggle);
    await tester.pumpAndSettle();
    expect(calendarPrefs(prefs)['hijri'],true);
    expect(updates,1);
    expect(prefs.getString('entries'),isNull);
    expect(tester.takeException(),isNull);
  });
}
