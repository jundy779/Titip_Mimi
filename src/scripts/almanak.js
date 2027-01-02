import {calendarKey,years,validYear,iso,dateAt,plus,label,isLeave,marked,named,longBreak,hijri,calendarMessage} from '../../server/src/almanak.ts';
import {personal} from './mimi-space.mjs';
import {localDay} from './day.ts';
import {worker} from './system-reminders.js';

const cacheKey='mimi-public-holidays-v1';
const make=(tag,text)=>{const n=document.createElement(tag); if(text)n.textContent=text;return n};
const button=(title,fn)=>{const b=make('button',title);b.type='button';b.onclick=fn;return b};
const fmt=(key,options)=>dateAt(key).toLocaleDateString('id-ID',{...options,timeZone:'UTC'});
const brief=k=>fmt(k,{day:'numeric',month:'short'});
const today=()=>localDay(new Date());
const defaults={alerts:false,hijri:false,fasting:false};
function preferences(){
  try {return JSON.parse(personal.getItem(calendarKey)) || defaults} catch{return defaults}
}
function apply(data){
  let changed=false;
  for(const [year,dates] of Object.entries(data||{})){
    if(validYear(year,dates) && JSON.stringify(years[year])!==JSON.stringify(dates)){
      years[year]=dates;
      changed=true;
    }
  }
  return changed;
}
try {apply(JSON.parse(localStorage.getItem(cacheKey))?.years)} catch {}
export async function refreshCalendar(api,render){
  try {
    const cached=JSON.parse(localStorage.getItem(cacheKey)||'{}');
    if(cached.day===today())return;
    const res=await fetch(api+'/v1/almanak',{credentials:'omit',signal:AbortSignal.timeout(8000)});
    if(!res.ok)return;
    const next=(await res.json()).years;
    if(!next)return;
    const changed=apply(next);
    localStorage.setItem(cacheKey,JSON.stringify({day:today(),years}));
    if(changed && !document.querySelector('dialog[open], details[open], input:focus'))render();
  }catch{ /* bundled calendar remains available */ }
}
export function decorateDate(b,k){
  const text=marked(k);
  if(text){
    b.dataset.holiday=isLeave(text)?'leave':'red';
    b.title=named(k);
    b.setAttribute('aria-label',(b.getAttribute('aria-label')||k)+', '+named(k));
  }
}
export function dayInfo(k,opts=preferences()){
  const h=opts.hijri?hijri(k):null;
  return [named(k),h?'Perkiraan '+h.text:'',h?.month===9&&h.day===1?'Awal Ramadan, ikuti penetapan Kemenag':''].filter(Boolean).join(' · ');
}
export function calendarNote(root,k){
  const opts=preferences();
  const message=[calendarMessage(k,7,opts),calendarMessage(k,19,opts)].filter(Boolean).join(' ');
  const body=message||dayInfo(k,opts);
  if(body && (body!=='Minggu')) {
    const line=make('p',body);
    line.className='calendar-note';
    root.prepend(line);
  }
}
export function conflict(){
  const k=document.getElementById('waktu').value.slice(0,10);
  const n=document.querySelector('[data-holiday-conflict]');
  const name=k&&document.getElementById('jenis').value==='agenda'&&marked(k);
  n.hidden=!name;
  n.textContent=name?'Qia, tanggal ini '+named(k)+'. Kamu bisa ganti tanggal atau tetap simpan.':'';
}
let selected;
export function mountCalendar(root,sync,items,detail){
  const main=make('details'), summary=make('summary'), panel=make('div');
  main.className='indo-calendar';
  main.append(summary,panel);root.prepend(main);
  const first=today();
  if(!selected)selected=first;
  const next=Object.keys(years).flatMap(y=>Object.keys(years[y]).map(k=>y+'-'+k)).sort().find(k=>k>=first);
  summary.append(make('strong','Kalender Indonesia'),make('small',next?brief(next)+' · '+label(next):'Lihat tanggal dan pengingat'));
  const view=make('div'), settings=make('fieldset'), status=make('small');
  status.setAttribute('role','status');
  panel.append(view,settings,status);
  settings.append(make('legend','Pengingat Mimi'),make('small','Pengingat jam 07.00 dan H-1 jam 19.00 mengikuti jam tenang. Aktifkan notifikasi di Profil untuk menerima saat aplikasi ditutup.'));
  for(const [key,text] of Object.entries({alerts:'Libur, cuti dan akhir pekan panjang',hijri:'Tanggal Hijriah dan awal Ramadan',fasting:'Puasa Senin, Kamis dan Ayyamul Bidh'})){
    const wrap=make('label'), input=make('input');
    input.type='checkbox'; input.checked=!!preferences()[key];input.dataset.calendarOption=key;
    input.onchange=()=>{
      try {
        const p=preferences();
        personal.setItem(calendarKey,JSON.stringify({...p,[key]:input.checked,at:Date.now()}));
        status.textContent=sync.state.user?'Tersimpan di browser, menunggu sinkron.':'Tersimpan di browser ini.';
        sync.schedule();draw(false);
      }catch{input.checked=!input.checked;status.textContent='Pilihan belum tersimpan. Coba lagi.'}
    };
    wrap.append(input,text);settings.append(wrap);
  }
  const info=make('small','Jadwal nasional mengikuti SKB. Cuti mengikuti tempat kerja. Perkiraan Hijriah 2027 dari BMKG. Ramadan dan hari raya mengikuti keputusan Kemenag.');
  panel.append(info);
  function draw(focus){
    const key=selected,year=Number(key.slice(0,4)),month=Number(key.slice(5,7))-1;
    const monthStart=key.slice(0,7)+'-01';
    const nav=make('div');nav.className='cal-nav';
    for(const offset of [-1,0,1]){
      const b=button(offset===0?fmt(key,{month:'long',year:'numeric'}):offset<0?'‹':'›',()=>{
        selected=offset?iso(new Date(Date.UTC(year,month+offset,1))):first;
        draw(true);
      });
      b.setAttribute('aria-label',offset===0?'Kembali ke hari ini':offset<0?'Bulan sebelumnya':'Bulan berikutnya');
      b.disabled=(year===2000&&month===0&&offset<0)||(year===2150&&month===11&&offset>0);
      nav.append(b);
    }
    const grid=make('div');grid.className='cal-grid';
    for(const n of ['Sen','Sel','Rab','Kam','Jum','Sab','Min'])grid.append(make('small',n));
    for(let i=0;i<(dateAt(monthStart).getUTCDay()+6)%7;i++)grid.append(make('span'));
    const length=new Date(Date.UTC(year,month+1,0)).getUTCDate();
    for(let i=0;i<length;i++){
      const k=plus(monthStart,i), b=button(String(i+1),()=>{selected=k;draw(true)});
      b.dataset.calendarDay=k;
      b.setAttribute('aria-label',fmt(k,{dateStyle:'full'}));
      b.setAttribute('aria-pressed',String(k===key));
      if(k===first)b.setAttribute('aria-current','date');
      decorateDate(b,k);grid.append(b);
    }
    const copy=make('div');copy.className='cal-copy';copy.setAttribute('aria-live','polite');
    copy.append(make('strong',fmt(key,{dateStyle:'full'})));
    const desc=dayInfo(key);
    if(desc)copy.append(make('p',desc));
    const span=longBreak(key);
    if(span)copy.append(make('p',span.text+' ('+brief(span.start)+' sampai '+brief(span.end)+').'));
    if(!years[year])copy.append(make('p','Data libur resmi tahun ini belum tersedia.'));
    for(const item of items().filter(x=>x.time?.startsWith(key)))copy.append(button((item.allDay?'Seharian':item.time.slice(11,16))+' · '+item.title,()=>detail(item)));
    view.replaceChildren(nav,grid,make('small','Merah untuk Minggu dan libur nasional. Lingkaran untuk cuti bersama.'),copy);
    for(const k of Object.keys(years[year]||{}).sort()){
      const d=year+'-'+k;
      if(d.startsWith(key.slice(0,7))){
        const b=button(brief(d)+' · '+label(d),()=>{selected=d;draw(true)});
        b.className='cal-row';view.append(b);
      }
    }
    if(focus)grid.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
  }
  main.ontoggle=()=>{if(main.open){draw(false); if('serviceWorker' in navigator)void worker().then(r=>r.active?.postMessage({type:'store-calendar',years})).catch(()=>{})}};
}
