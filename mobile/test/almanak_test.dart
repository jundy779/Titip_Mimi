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
}
