// Dates from Kemensetneg's SKB lists. The month starts are BMKG Almanak 2027, Hisab.
import base from './almanak.json';
export type Year = Record<string,string>;
export const years: Record<string,Year> = structuredClone(base.years);
export const calendarKey = 'mimi-almanak-v1';
export const pad2 = (n:number) => String(n).padStart(2,'0');
export const iso = (d:Date) => d.toISOString().slice(0,10);
export const dateAt = (key:string, delta=0) => new Date(Date.parse(key+'T00:00:00Z')+delta*86400000);
export const plus = (key:string,n:number) => iso(dateAt(key,n));
export const label = (key:string) => years[key.slice(0,4)]?.[key.slice(5)] || '';
export const isLeave = (name:string) => name.startsWith('Cuti bersama');
export const marked = (key:string) => label(key) || (dateAt(key).getUTCDay()===0?'Minggu':'');
export const named = (key:string) => {
  const name=marked(key);
  return !name || name==='Minggu' || isLeave(name) ? name : 'Libur nasional · '+name;
};
const months=['Muharam','Safar','Rabiulawal','Rabiulakhir','Jumadilawal','Jumadilakhir','Rajab','Syakban','Ramadan','Syawal','Zulkaidah','Zulhijah'];
export function hijri(key:string) {
  if (!key.startsWith('2027-')) return null;
  let i=base.starts.length-1; while(i>0 && base.starts[i]>key) i--;
  const month=(6+i)%12+1, year=i<6?1448:1449;
  const day=(Date.parse(key)-Date.parse(base.starts[i]))/86400000+1;
  return {month,day,text:day+' '+months[month-1]+' '+year+' H'};
}
export function fast(key:string) {
  const h=hijri(key);
  if (!h || h.month===9 || (h.month===10 && h.day===1) ||
      (h.month===12 && h.day>=10 && h.day<=13)) return '';
  const dow=dateAt(key).getUTCDay();
  return [dow===1?'Senin':dow===4?'Kamis':'', h.day>=13&&h.day<=15?'Ayyamul Bidh':''].filter(Boolean).join(' dan ');
}
export function longBreak(key:string) {
  const off=(d:string)=>!!label(d) || [0,6].includes(dateAt(d).getUTCDay());
  if (!off(key)) return null;
  let a=key,b=key,n=1;
  while(n<31 && off(plus(a,-1))){a=plus(a,-1); n++;}
  while(n<31 && off(plus(b,1))){b=plus(b,1); n++;}
  if(n<3 || !Array.from({length:n},(_,i)=>dateAt(a,i).getUTCDay()).some(d=>d===0||d===6)) return null;
  const leave=Array.from({length:n},(_,i)=>label(plus(a,i))).some(isLeave);
  return {start:a,end:b,count:n,text:'Akhir pekan panjang · '+n+' hari'+(leave?' termasuk cuti bersama':'')};
}
export function calendarMessage(key:string,hour:number,prefs:Record<string,unknown>) {
  const target=hour===19?plus(key,1):key;
  const parts:string[]=[];
  const name=label(target);
  if (prefs.alerts && name) parts.push((hour===19?'Besok':'Hari ini')+' '+name+', Qia.');
  if (hour===19 && prefs.alerts) {
    const span=longBreak(target);
    if (span?.start===target) parts.push(span.text+'. Mau bikin rencana bareng Jundy?');
  }
  if (prefs.hijri && target==='2027-02-08') parts.push((hour===19?'Besok':'Hari ini')+' perkiraan awal Ramadan. Ikuti keputusan Kemenag, ya.');
  if (hour===19 && prefs.fasting && fast(target)) parts.push('Besok jadwal puasa '+fast(target)+' jika Qia mau.');
  return parts.join(' ');
}
export function validYear(year:string,days:Year) {
  return /^20\d\d$/.test(year) && days && Object.keys(days).length>=17 && Object.keys(days).length<=50 &&
    Object.entries(days).every(([k,v])=>/^\d\d-\d\d$/.test(k) && Number.isFinite(Date.parse(year+'-'+k)) &&
      iso(dateAt(year+'-'+k))===year+'-'+k && typeof v==='string' && v.length>0 && v.length<=110) &&
    ['01-01','05-01','06-01','08-17','12-25'].every(k=>days[k]&&!isLeave(days[k]));
}
