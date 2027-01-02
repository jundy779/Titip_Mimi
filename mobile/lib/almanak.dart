import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import 'almanak_data.dart';
import 'jurnal.dart';
import 'iqlima.dart' show dayKeyOf;

final _data = jsonDecode(almanakData) as Map;
final _years = Map<String,dynamic>.from(_data['years'] as Map);
final _starts = (_data['starts'] as List).cast<String>();
const _months = ['Muharam','Safar','Rabiulawal','Rabiulakhir','Jumadilawal','Jumadilakhir','Rajab','Syakban','Ramadan','Syawal','Zulkaidah','Zulhijah'];
const _cache = 'mimi-public-holidays-v1';
bool _busy = false;
bool knownYear(int year) => _years.containsKey('$year');
DateTime calendarOffset(DateTime d,int delta) => DateTime(d.year,d.month,d.day+delta);
String holiday(DateTime date) => _years['${date.year}']?[dayKeyOf(date).substring(5)] as String? ?? '';
String markedDay(DateTime date) => holiday(date).isNotEmpty ? holiday(date) : date.weekday==7 ? 'Minggu' : '';
bool leaveDay(DateTime date) => holiday(date).startsWith('Cuti bersama');
String calendarLabel(DateTime date) {
  final name=markedDay(date);
  return name.isEmpty || name=='Minggu' || leaveDay(date) ? name : 'Libur nasional · $name';
}

Map<String,dynamic> calendarPrefs(SharedPreferences prefs) {
  try {
    return jsonDecode(prefs.getString(profileField(prefs,calendarKey))??'{}') as Map<String,dynamic>;
  } catch (_) { return {}; }
}
bool _apply(Map data) {
  var changed=false;
  for (final entry in data.entries) {
    final days=entry.value;
    if (!RegExp(r'^20\d\d$').hasMatch(entry.key) || days is! Map || days.length<17 || days.length>50) continue;
    if (!['01-01','05-01','06-01','08-17','12-25'].every(days.containsKey)) continue;
    if (!days.entries.every((e)=>e.value is String && e.value.length<=110 &&
        RegExp(r'^\d\d-\d\d$').hasMatch(e.key) && dayKeyOf(DateTime.parse('${entry.key}-${e.key}'))=='${entry.key}-${e.key}')) continue;
    if (jsonEncode(_years[entry.key])!=jsonEncode(days)) {
      _years[entry.key]=days;
      changed=true;
    }
  }
  return changed;
}
void loadCalendar(SharedPreferences prefs) {
  try { _apply(jsonDecode(prefs.getString(_cache)??'{}') as Map); } catch (_) { /* bundled snapshot */ }
}
Future<bool> refreshCalendar(SharedPreferences prefs,String base) async {
  final key=dayKeyOf(DateTime.now());
  if (_busy || base.isEmpty || prefs.getString('$_cache-day')==key) return false;
  _busy=true;
  try {
    final response=await http.get(Uri.parse('$base/v1/almanak')).timeout(const Duration(seconds:8));
    if (response.statusCode!=200) return false;
    final next=jsonDecode(utf8.decode(response.bodyBytes))['years'] as Map;
    final changed=_apply(next);
    if (await prefs.setString(_cache,jsonEncode(_years))) await prefs.setString('$_cache-day',key);
    return changed;
  } catch (_) { return false; }
  finally { _busy=false; }
}

({int day,int month,String text})? hijriDay(DateTime date) {
  if (date.year!=2027) return null;
  final key=dayKeyOf(date);
  final i=_starts.lastIndexWhere((s)=>s.compareTo(key)<=0);
  final month=(6+i)%12+1, year=i<6?1448:1449;
  final day=DateTime.parse('${key}T00:00Z').difference(DateTime.parse('${_starts[i]}T00:00Z')).inDays+1;
  return (day:day, month:month, text:'$day ${_months[month-1]} $year H');
}
String fastDay(DateTime date) {
  final h=hijriDay(date);
  if (h==null || h.month==9 || (h.month==10 && h.day==1) ||
      (h.month==12 && h.day>=10 && h.day<=13)) return '';
  return [if(date.weekday==1)'Senin', if(date.weekday==4)'Kamis',
    if(h.day>=13&&h.day<=15)'Ayyamul Bidh'].join(' dan ');
}
String dayDescription(DateTime date,Map prefs) {
  final h=prefs['hijri']==true?hijriDay(date):null;
  return [if(markedDay(date).isNotEmpty)calendarLabel(date),
    if(h!=null)'Perkiraan ${h.text}', if(h?.month==9&&h?.day==1)'Awal Ramadan, ikuti penetapan Kemenag'].join(' · ');
}
({DateTime start,DateTime end,String text})? longWeekend(DateTime date) {
  bool off(DateTime d)=>d.weekday>=6||holiday(d).isNotEmpty;
  if (!off(date)) return null;
  var a=date,b=date,n=1;
  while(n<31&&off(calendarOffset(a,-1))){a=calendarOffset(a,-1);n++;}
  while(n<31&&off(calendarOffset(b,1))){b=calendarOffset(b,1);n++;}
  final dates=List.generate(n,(i)=>calendarOffset(a,i));
  if(n<3||!dates.any((d)=>d.weekday>=6))return null;
  return (start:a,end:b,text:'Akhir pekan panjang · $n hari${dates.any(leaveDay)?' termasuk cuti bersama':''}');
}
String calendarMessage(DateTime date,int hour,Map prefs) {
  final target=hour==19?calendarOffset(date,1):date;
  final when=hour==19?'Besok':'Hari ini';
  final parts=<String>[];
  if(prefs['alerts']==true) {
    if(holiday(target).isNotEmpty)parts.add('$when ${holiday(target)}, Qia.');
    final span=longWeekend(target);
    if(hour==19&&span!=null&&dayKeyOf(span.start)==dayKeyOf(target))parts.add('${span.text}. Mau bikin rencana bareng Jundy?');
  }
  if(prefs['hijri']==true&&dayKeyOf(target)=='2027-02-08')parts.add('$when perkiraan awal Ramadan. Ikuti keputusan Kemenag, ya.');
  if(hour==19&&prefs['fasting']==true&&fastDay(target).isNotEmpty)parts.add('Besok jadwal puasa ${fastDay(target)} jika Qia mau.');
  return parts.join(' ');
}
Map<String,({DateTime at,String label})> calendarAlarms(DateTime now,Map prefs) {
  final out=<String,({DateTime at,String label})>{};
  if(!['alerts','hijri','fasting'].any((k)=>prefs[k]==true))return out;
  for(var i=0;i<30;i++){
    for(final hour in [7,19]){
      final at=DateTime(now.year,now.month,now.day+i,hour);
      if(!at.isAfter(now))continue;
      final msg=calendarMessage(at,hour,prefs);
      if(msg.isNotEmpty)out['calendar:${dayKeyOf(at)}:$hour']=(at:at,label:'Kalender Mimi\n$msg');
    }
  }
  return out;
}
