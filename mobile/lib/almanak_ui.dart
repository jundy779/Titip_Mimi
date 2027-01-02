import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'almanak.dart';
import 'entry.dart';
import 'iqlima.dart' show dayKeyOf;
import 'jurnal.dart';

class CalendarNote extends StatelessWidget {
  const CalendarNote({super.key,required this.now,required this.prefs});
  final DateTime now;
  final SharedPreferences prefs;
  @override
  Widget build(BuildContext context)=>ListenableBuilder(listenable:journalRevision,builder:(context,child){
    final opts=calendarPrefs(prefs);
    final message=[calendarMessage(now,7,opts),calendarMessage(now,19,opts)].where((s)=>s.isNotEmpty).join(' ');
    final text=message.isEmpty?dayDescription(now,opts):message;
    return text.isEmpty||text=='Minggu'?const SizedBox.shrink():Card(
      child:Padding(padding:const EdgeInsets.all(14),child:Text(text)));
  });
}

class IndonesiaCalendar extends StatefulWidget {
  const IndonesiaCalendar({super.key,required this.prefs,required this.entries,required this.onOpen,required this.onChanged});
  final SharedPreferences prefs;
  final List<Entry> entries;
  final ValueChanged<Entry> onOpen;
  final VoidCallback onChanged;
  @override
  State<IndonesiaCalendar> createState()=>_IndonesiaCalendarState();
}

class _IndonesiaCalendarState extends State<IndonesiaCalendar> {
  DateTime selected=DateTime.now();
  bool open=false, busy=false;
  String status='';
  Future<void> change(String key,bool value) async {
    final prefs=widget.prefs;
    final old=calendarPrefs(prefs);
    setState(() {busy=true;status='';});
    try {
      final data=<String,dynamic>{'at':DateTime.now().millisecondsSinceEpoch,
        for(final k in ['alerts','hijri','fasting']) k:k==key?value:old[k]==true};
      if(!await prefs.setString(profileField(prefs,calendarKey),jsonEncode(data)))throw StateError('save');
      if(!mounted)return;
      widget.onChanged();
      status='Pilihan disimpan di HP.';
    } catch (_){status='Pilihan belum tersimpan. Coba lagi.';}
    finally{if(mounted)setState(()=>busy=false);}
  }
  @override
  Widget build(BuildContext context)=>ListenableBuilder(listenable:journalRevision,builder:(context,child){
    final l=MaterialLocalizations.of(context), now=DateTime.now();
    DateTime? next;
    for(int i=0;i<366;i++){
      final d=calendarOffset(now,i);
      if(holiday(d).isNotEmpty){next=d;break;}
    }
    return Card(child:Column(children:[
      ListTile(
        title:const Text('Kalender Indonesia'),
        subtitle:Text(next==null?'Lihat tanggal dan pengingat':'${l.formatShortMonthDay(next)} · ${holiday(next)}'),
        trailing:Icon(open?Icons.expand_less:Icons.expand_more),
        onTap:()=>setState(()=>open=!open),
      ),
      if(open)Padding(padding:const EdgeInsets.all(12),child:month(context)),
    ]));
  });
  Widget month(BuildContext context){
    final l=MaterialLocalizations.of(context),colors=Theme.of(context).colorScheme;
    final y=selected.year,m=selected.month, start=DateTime(y,m);
    final days=List.generate(DateTime(y,m+1,0).day,(i)=>DateTime(y,m,i+1));
    final opts=calendarPrefs(widget.prefs), span=longWeekend(selected);
    final desc=dayDescription(selected,opts);
    final dates=<Widget>[
      for(int i=1;i<start.weekday;i++) const SizedBox.shrink(),
      for(final d in days) Semantics(
        button:true,label:'${l.formatFullDate(d)} ${calendarLabel(d)}',
        selected:DateUtils.isSameDay(d,selected),
        child:ExcludeSemantics(child:InkWell(
          onTap:()=>setState(()=>selected=d),
          child:Container(alignment:Alignment.center,margin:const EdgeInsets.all(1),
            decoration:BoxDecoration(borderRadius:BorderRadius.circular(10),
              color:DateUtils.isSameDay(d,selected)?colors.primaryContainer:null,
              border:leaveDay(d)?Border.all(color:colors.primary):null),
            child:FittedBox(child:Text('${d.day}', style:TextStyle(
              fontWeight:markedDay(d).isEmpty?FontWeight.normal:FontWeight.bold,
              color:markedDay(d).isNotEmpty&&!leaveDay(d)?colors.error:null,
              decoration:DateUtils.isSameDay(d,DateTime.now())?TextDecoration.underline:null)))),
        )),
      ),
    ];
    while(dates.length%7!=0){dates.add(const SizedBox.shrink());}
    return Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
      Row(children:[
        IconButton(tooltip:'Bulan sebelumnya',onPressed:y==2000&&m==1?null:()=>setState(()=>selected=DateTime(y,m-1)),icon:const Icon(Icons.chevron_left)),
        Expanded(child:TextButton(onPressed:()=>setState(()=>selected=DateTime.now()),child:Text(l.formatMonthYear(selected),textAlign:TextAlign.center))),
        IconButton(tooltip:'Bulan berikutnya',onPressed:y==2150&&m==12?null:()=>setState(()=>selected=DateTime(y,m+1)),icon:const Icon(Icons.chevron_right)),
      ]),
      Row(children:[for(final name in ['Sen','Sel','Rab','Kam','Jum','Sab','Min'])Expanded(child:Center(child:FittedBox(child:Text(name))))]),
      for(int i=0;i<dates.length;i+=7) SizedBox(height:46,child:Row(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
        for(final d in dates.skip(i).take(7)) Expanded(child:d),
      ])),
      const Text('Merah untuk Minggu dan libur nasional. Lingkaran untuk cuti bersama.'),
      const Divider(),
      Text(l.formatFullDate(selected),style:Theme.of(context).textTheme.titleMedium),
      if(desc.isNotEmpty)Text(desc),
      if(span!=null)Text('${span.text} (${l.formatShortMonthDay(span.start)} sampai ${l.formatShortMonthDay(span.end)}).'),
      if(!knownYear(y))const Text('Data libur resmi tahun ini belum tersedia.'),
      for(final item in widget.entries.where((e)=>e.time!=null && dayKeyOf(e.time!)==dayKeyOf(selected)))
        TextButton(onPressed:()=>widget.onOpen(item),child:Text(item.title)),
      for(final d in days.where((d)=>holiday(d).isNotEmpty))
        TextButton(onPressed:()=>setState(()=>selected=d),child:Text('${l.formatShortMonthDay(d)} · ${holiday(d)}')),
      const Divider(),
      Text('Pengingat Mimi',style:Theme.of(context).textTheme.titleMedium),
      const Text('Pengingat jam 07.00 dan H-1 jam 19.00 mengikuti jam tenang. Aktifkan notifikasi HP di Profil.'),
      for(final option in const {'alerts':'Libur, cuti dan akhir pekan panjang','hijri':'Tanggal Hijriah dan awal Ramadan','fasting':'Puasa Senin, Kamis dan Ayyamul Bidh'}.entries)
        SwitchListTile(contentPadding:EdgeInsets.zero,title:Text(option.value),value:opts[option.key]==true,
          onChanged:busy?null:(v)=>change(option.key,v)),
      if(status.isNotEmpty)Text(status),
      const Text('Jadwal nasional mengikuti SKB. Cuti mengikuti tempat kerja. Perkiraan Hijriah 2027 dari BMKG. Ramadan dan hari raya mengikuti keputusan Kemenag.'),
    ]);
  }
}
