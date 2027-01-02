import 'package:flutter_test/flutter_test.dart';
import 'package:titip_mimi/entry.dart';
import 'package:titip_mimi/sekitar.dart';
import 'package:titip_mimi/jurnal.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  test('Jarak, kondisi langit dan agenda hari ini', () {
    expect(metres({'lat':0.001,'lng':0.0},{'lat':0,'lng':0}),closeTo(111,1));
    expect(weatherCode(95),'rain');
    expect(weatherCode(0),'clear');
    expect(weatherCode(null),isNull);
    final now = DateTime(2027,1,2,10);
    Entry task(String id, {bool done = false, DateTime? time}) => Entry(id:id,kind:'Agenda',title:id,done:done,time:time ?? now,extra:const {'place':' Kantor '});
    expect(nearbyAgenda([task('a'),task('b',done:true),task('c',time:now.add(const Duration(days:1)))],{'kantor'},now).single.id,'a');
  });

  test('Tempat mengikuti pemilik. Izin HP tidak dikirim.', () async {
    SharedPreferences.setMockInitialValues({'mimi-profile:a:mimi-nearby-local':'{"sky":true}'});
    final prefs = await SharedPreferences.getInstance();
    const pins = '{"at":123,"pins":[{"name":"Rumah","lat":12,"lng":32}]}';
    await prefs.setString('mimi-profile:a:$placesKey',pins);
    await syncJournal((path,[body]) async {
      if (body == null) return {'placesV1':true,'docs':[]};
      final changes = body['changes'] as List;
      expect(changes.single['key'],placesKey);
      expect(changes.single['updatedAt'],123);
      return {'docs':changes};
    },prefs,'a');
    await syncJournal((path,[body]) async {
      expect(body,isNull);
      return {'placesV1':true,'docs':[]};
    },prefs,'b');
    expect(prefs.getString('mimi-profile:b:$placesKey'),isNull);
  });
}
