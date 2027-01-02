import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarMessage, longBreak, hijri, fast, label, marked, years, isLeave, validYear } from '../src/almanak';
import { parseOfficial } from '../src/holiday-source';

test('SKB, hari Minggu dan akhir pekan panjang',()=>{
  for(const [year,count] of [['2026',25],['2027',26]] as const) {
    const d=years[year];
    assert.ok(validYear(year,d));
    assert.equal(Object.keys(d).length,count);
    assert.equal(Object.values(d).filter(isLeave).length,8);
  }
  assert.equal(marked('2027-01-03'),'Minggu');
  assert.equal(label('2027-01-05'),'Isra Mikraj');
  assert.equal(longBreak('2027-03-09')?.count,10);
  assert.equal(longBreak('2027-03-09')?.start,'2027-03-06');
  assert.equal(longBreak('2027-01-09'),null);
  assert.match(calendarMessage('2027-03-05',19,{alerts:true}),/10 hari/);
  assert.equal(calendarMessage('2027-01-04',19,{}),'');
});
test('Hisab BMKG dan pengecualian pengingat puasa',()=>{
  assert.equal(hijri('2027-01-01')?.day,23);
  assert.equal(hijri('2027-02-08')?.text,'1 Ramadan 1448 H');
  assert.equal(hijri('2027-06-06')?.text,'1 Muharam 1449 H');
  assert.equal(hijri('2027-12-31')?.text,'3 Syakban 1449 H');
  assert.equal(hijri('2028-01-01'),null);
  assert.match(fast('2027-01-21'),/Ayyamul Bidh/);
  for(const k of ['2027-02-08','2027-03-10','2027-05-17','2027-05-20'])assert.equal(fast(k),'');
  assert.match(calendarMessage('2027-02-07',19,{hijri:true}),/Ramadan/);
});
test('daftar resmi dipakai utuh atau ditolak',()=>{
  const items=(entries:[string,string][])=>entries.map(([k,v])=>{
    const month=['','Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'][Number(k.slice(0,2))];
    return '<li>Jumat, '+k.slice(3)+' '+month+' 2027: '+v.replace('Cuti bersama · ','')+';</li>';
  }).join('');
  const all=Object.entries(years['2027']);
  const html='Jumlah hari libur nasional adalah sebanyak 18 hari dan cuti bersama sebanyak 8 hari.<p>Berikut daftar lengkap hari libur nasional 2027:</p>'+
    items(all.filter(([k,v])=>!isLeave(v)&&!k.startsWith('03-1')))+'<li>Rabu-Kamis, 10–11 Maret 2027: Idulfitri</li>'+
    '<p>Sementara daftar lengkap hari cuti bersama 2027 yaitu:</p>'+items(all.filter(([k,v])=>isLeave(v)&&!['03-09','03-12','03-15'].includes(k)))+
    '<li>Selasa, Jumat dan Senin, 9, 12 dan 15 Maret: Idulfitri;</li>';
  assert.deepEqual(parseOfficial(html,2027),years['2027']);
  assert.equal(parseOfficial(html.replace('18 hari','17 hari'),2027),null);
  assert.equal(parseOfficial(html,2028),null);
});
