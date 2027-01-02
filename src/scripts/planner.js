import { mountCalendar,calendarNote,decorateDate,dayInfo,conflict,refreshCalendar } from './almanak.js';
import { createNearby } from './sekitar.mjs';
import { mountFocus } from './focus-ui.js';
import { personal } from './mimi-space.mjs';
import { downloadAlarm } from './calendar-alarm.mjs';
import { mountSystemSettings, notifyDue, setWorkerApi } from './system-reminders.js';
import { createPush } from './mimi-push.js';
import { mountDailyList } from './daily-list.js';
import { accountCards } from './account-import.mjs';
import { calendarButton, readCalendar } from './calendar.js';
import { nextReminder } from './reminders.mjs';
import { localDay } from './day.ts';
import { mimiSay, floatHearts, manjaOn, hideBubble } from './mimi-bubble.js';
import { greeting, readState, visit, writeState } from './mimi-manja.mjs';
import { mergeInbox, inboxMessage } from './extension-inbox.mjs';
import { createSync } from './mimi-sync.js';
import { createPartner } from './mimi-partner.js';
import { createDevices } from './mimi-devices.js';
import { mountCalendars } from './mimi-calendars.js';
import { mountLockSettings, startLockGate } from './mimi-weblock.js';
import { openRapor, mountRaporBanner } from './mimi-rapor.js';
import { icon } from './line-icons.mjs';
import { mountToday, mountProfile as mountCare, openHelp, careTick, logWin, unlogWin, applySetupLink } from './iqlima-ui.js';
import { nextOccurrence, repeats, parseInvitation, vaults, looksSecret, billOf, billLine, billSummary, readQuick } from './iqlima.mjs';
import { readImageText, mountMic, isOff } from './capture-extras.js';
function addImport(card){
  const input=document.createElement('input');
  input.type='file';input.accept='.ics,text/calendar';input.hidden=true;
  const button=make('button','Pilih file .ics');
  const hint=make('p','Untuk file .ics yang dikirim teman atau hasil ekspor. Acaranya diambil sekali, tidak ikut berubah kalau kalendernya berubah.');
  card.append(hint,button,input);
  button.onclick=()=>input.click();
  input.onchange=async()=>{
    try {
      const {entries,skipped}=readCalendar(await input.files[0].text());
      const seen=new Set(items.map(x=>x.icsId));
      const fresh=entries.filter(x=>{if(seen.has(x.icsId))return false;seen.add(x.icsId);return true});
      if(fresh.length && !save([...fresh,...items]))return;
      render();
      el('notice').textContent=fresh.length+' agenda ditambahkan. '+(entries.length-fresh.length)+' sudah ada. '+skipped+' acara dilewati.';
    } catch {el('notice').textContent='File belum bisa dibaca. Pilih file .ics yang sudah dikeluarkan dari ZIP, ya.'}
    input.value='';
  };
}

const themeKey='mimi-theme-v1';
function restoreTheme(){
  try{
    const value=JSON.parse(personal.getItem(themeKey))?.mode;
    if(value)document.dispatchEvent(new CustomEvent('mimi-theme-received',{detail:value}));
  }catch{}
}
restoreTheme();
document.addEventListener('mimi-journal',event=>{
  if(event.detail?.includes(themeKey))restoreTheme();
});
document.addEventListener('change',event=>{
  if(!event.target.matches('[data-dark-switch]'))return;
  try{personal.setItem(themeKey,JSON.stringify({mode:event.target.checked?'dark':'light'}))}
  catch{el('notice').textContent='Tema hanya berlaku di perangkat ini.'}
});

const el=id=>document.getElementById(id);

const key='ruang-iqlima-demo-v1';
// Tautan langsung ke menu, misalnya dari panduan: /#profil, /#koleksi, /#agenda.
const jump={'#profil':'Profil','#koleksi':'Koleksi','#agenda':'Agenda'}[location.hash.toLowerCase()];
let tab=jump||'Hari Ini',items=[];
if(jump)history.replaceState(null,'',location.pathname+location.search);
let today=new Date(), day=localDay(today);
let visitState={enabled:true,lastVisit:'',pets:0};
try{visitState=visit(localStorage).state}catch{}
// Tanpa titipan contoh: ruang Iqlima mulai kosong. Contoh lama yang belum pernah diubah
// (masih bertanda demo) ikut dibersihkan; contoh yang sudah diubah sudah kehilangan tanda itu.
try{items=(JSON.parse(personal.getItem(key)||'[]')||[]).filter(item=>!item.demo)}catch{items=[]}
function make(tag,txt){const n=document.createElement(tag);n.textContent=txt;return n}
function identifyReminders(entries) {
  return entries.map(entry => entry.time && !entry.reminderId ?
    {...entry, reminderId: globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2)} : entry);
}
let sync=null;
function save(next){try{next=identifyReminders(next);const write=value=>personal.setItem(key,JSON.stringify(value));if(sync)next=sync.stamp(items,next,write);else write(next);items=next;sync?.schedule();return true}catch{alert('Titipannya belum tersimpan. Penyimpanan browser mungkin penuh atau dibatasi.');return false}}
if(items.some(item=>item.time && !item.reminderId))save(items);
let ready=false;
// Data dari server ditulis langsung tanpa ditandai sebagai perubahan lokal.
sync=createSync({
  getItems:()=>items,
  setItems:(next,quiet)=>{personal.setItem(key,JSON.stringify(next));items=next;if(!quiet&&ready&&!document.querySelector('dialog[open]'))render()},
  notify:text=>{el('notice').textContent=text},
});
setWorkerApi(sync.apiBase);
// Kunci web: layar kunci sebelum apa pun dipakai, bila menyala di browser ini.
startLockGate({logout:()=>sync.logout()});
// Notifikasi walau web ditutup (Web Push lewat server).
const push=createPush({sync,notify:text=>{el('notice').textContent=text}});
const kinds = {note:'Catatan',account:'Akun',agenda:'Agenda'};
const kindOf = item => item.kind || (item.time ? 'agenda' : 'note');
let selectedKind = '', search = '', editing = null;
function configureForm(){
  const kind = el('jenis').value;
  const account = kind === 'account';
  el('account-fields').hidden = !account;
  el('identity').required = account;
  el('judul').placeholder = account ? 'Misalnya, Google' : kind === 'agenda' ? 'Misalnya, ambil jahitan' : 'Misalnya, ide kado untuk Ibu';
  el('note-field').hidden = account;
  el('date-field').hidden = account;
  el('quick-days').hidden = account;
  el('place-field').hidden = account;
  el('ocr-row').hidden = account || Boolean(editing) || isOff('ocr');
  checkSecret();
  el('repeat-field').hidden = kind !== 'agenda';
  el('waktu').required = kind === 'agenda';
  el('title-label').textContent = account ? 'Nama layanan' : kind === 'agenda' ? 'Nama agenda' : 'Judul catatan';
  el('date-label').textContent = kind === 'agenda' ? 'Tanggal dan jam' : 'Masuk agenda kapan? (boleh kosong)';
}
function capture(kind, item = null){
  editing = item;
  el('form').reset();
  el('capture-title').textContent = item ? 'Ubah titipan' : 'Titip ke Mimi ♡';
  el('jenis').value = kind;
  el('jenis').disabled = Boolean(item);
  configureForm();
  el('judul').value = item?.title || '';
  el('isi').value = item?.note || '';
  el('identity').value = item?.identity || '';
  el('method').value = item?.method || 'Google';
  el('waktu').value = item?.time || '';
  el('ulang').value = item?.repeat || '';
  el('tempat').value = item?.place || '';
  el('vault').value = item?.vault || '';
  fillBill(item);
  el('ocr-status').textContent = '';
  configureForm();
  quick = null; el('quick-hint').hidden = true;
  conflict();
  el('box').showModal();
}
// Langganan berbayar di kartu akun: sama dengan form HP (lib/editor.dart).
const billMonthNames=['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
if(!el('bill-day').options.length){
  for(let d=1;d<=31;d++)el('bill-day').append(new Option(String(d),String(d)));
  billMonthNames.forEach((m,i)=>el('bill-month').append(new Option(m,String(i+1))));
}
function showBill(){el('bill-fields').hidden=!el('bill-on').checked;el('bill-month-field').hidden=el('bill-every').value!=='yearly'}
el('bill-on').onchange=showBill;el('bill-every').onchange=showBill;
function fillBill(item){
  const b=billOf(item);const today=new Date();
  el('bill-on').checked=Boolean(b);
  el('bill-every').value=b?.every||'monthly';
  el('bill-day').value=String(b?.day||today.getDate());
  el('bill-month').value=String(b?.month||today.getMonth()+1);
  el('bill-price').value=b?.price!==undefined?b.price.toLocaleString('id-ID'):'';
  showBill();
}
/** Nilai langganan dari form, atau null bila tidak dicentang. Harga boleh ditulis 54.990 atau Rp 54990. */
function readBill(){
  if(!el('bill-on').checked)return null;
  const every=el('bill-every').value,day=Number(el('bill-day').value),month=Number(el('bill-month').value);
  const digits=el('bill-price').value.replace(/[^0-9]/g,'');
  const bill={billEvery:every,billDay:day};
  if(every==='yearly')bill.billMonth=month;
  if(digits&&digits.length<=10&&Number(digits)<=1e9)bill.billPrice=Number(digits);
  return bill;
}
// Ingatkan (tidak memblokir) bila catatan atau label akun kelihatannya berisi kata sandi.
function checkSecret(){
  const account = el('jenis').value === 'account';
  el('secret-warning').hidden = !looksSecret(account ? el('identity').value : el('isi').value);
}
el('isi').addEventListener('input', checkSecret);
el('identity').addEventListener('input', checkSecret);
el('box').addEventListener('close', () => stopMic());
const stopMic = mountMic(el('isi-mic'), el('isi'), text => { el('notice').textContent = text; });
// Foto undangan: dibaca di HP ini, lalu Mimi isi judul, tanggal, jam, dan tempat. Iqlima tinggal cek.
el('ocr-file').onchange = async () => {
  const file = el('ocr-file').files?.[0];
  el('ocr-file').value = '';
  if (!file) return;
  const out = el('ocr-status');
  if (!file.type.startsWith('image/')) { out.textContent = 'Pilih foto, ya. Untuk PDF, screenshot dulu undangannya.'; return; }
  try {
    const text = await readImageText(file, msg => { out.textContent = msg; });
    if (!text.trim()) { out.textContent = 'Tulisannya belum kebaca. Coba foto lebih terang dan lurus, ya.'; return; }
    const got = parseInvitation(text);
    if (got.dateFound) { el('jenis').value = 'agenda'; configureForm(); el('waktu').value = got.time; conflict(); }
    el('judul').value = got.title;
    if (got.place) el('tempat').value = got.place;
    const excerpt = text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 600);
    el('isi').value = [el('isi').value.trim(), 'Dari foto undangan:\n' + excerpt].filter(Boolean).join('\n\n');
    checkSecret();
    out.textContent = !got.dateFound ? 'Tanggalnya belum ketemu. Isi sendiri tanggalnya, ya.' : !got.timeFound ? 'Sudah terbaca ♡ Jamnya belum ketemu, Mimi isi jam 09.00. Cek lagi, ya.' : 'Sudah terbaca ♡ Cek lagi judul, tanggal, dan tempatnya sebelum simpan.';
  } catch {
    out.textContent = navigator.onLine === false ? 'Pembaca foto butuh internet saat pertama dipakai. Coba lagi saat online.' : 'Fotonya belum bisa dibaca. Coba lagi, atau ketik manual dulu, ya.';
  }
};
el('waktu').addEventListener('input',conflict);
el('jenis').onchange = () => { configureForm(); conflict(); readQuickHint(); };
// Ketik ala ngobrol: jadwal dan tempat dibaca dari judul, sama dengan form di HP.
let quick = null;
function readQuickHint(){
  const kind = el('jenis').value;
  quick = editing || kind === 'account' ? null : readQuick(el('judul').value, new Date());
  el('quick-hint').hidden = !quick;
  if (!quick) return;
  el('quick-title').textContent = 'Mimi baca: ' + quick.title;
  el('quick-when').textContent = [quick.time ? 'Agenda · ' + new Date(quick.time).toLocaleString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '', quick.place ? 'di ' + quick.place : ''].filter(Boolean).join(' · ');
}
el('judul').addEventListener('input', readQuickHint);
el('quick-use').onclick = () => {
  if (!quick) return;
  if (quick.time) { el('jenis').value = 'agenda'; configureForm(); el('waktu').value = quick.time; conflict(); }
  if (quick.place) el('tempat').value = quick.place;
  el('judul').value = quick.title;
  quick = null; el('quick-hint').hidden = true; el('judul').focus();
};
function dateOffset(offset, now=new Date()){
  return new Date(now.getFullYear(),now.getMonth(),now.getDate()+offset);
}
Array.from(el('quick-days').children).forEach((button,offset)=>{
  button.onclick=()=>{
    const field=el('waktu');
    const clock=field.value.slice(11,16) || new Date().toTimeString().slice(0,5);
    field.value=localDay(dateOffset(offset))+'T'+clock;
    conflict();field.focus();
  };
});
// Sampul acara dari kalender tersambung (hanya CDN gambar Luma). Gagal dimuat: disembunyikan.
function coverImage(item,size){
  if(!/^https:\/\/images\.lumacdn\.com\//.test(item.image||''))return null;
  const img=new Image(size,size);img.src=item.image;img.alt='';img.loading='lazy';img.decoding='async';img.referrerPolicy='no-referrer';img.className='agenda-cover';
  img.onerror=()=>img.remove();
  return img;
}
function agendaList(target,rows){
  const now=new Date();
  const todayKey=localDay(now), tomorrowKey=localDay(dateOffset(1,now));
  const sections=new Map(['Terlewat','Hari ini','Besok','Berikutnya','Selesai'].map(name=>[name,[]]));
  for(const item of rows){
    const date=item.time.slice(0,10);
    let group='Berikutnya';
    if(item.done)group='Selesai';
    else if(date<todayKey)group='Terlewat';
    else if(date===todayKey)group='Hari ini';
    else if(date===tomorrowKey)group='Besok';
    sections.get(group).push(item);
  }
  if(!rows.length){
    const empty=make('div','');empty.className='collection-empty';
    const mascot=new Image(96,96);mascot.src='remind.webp';mascot.alt='';
    empty.append(mascot,make('h2','Belum ada agenda'),make('p','Pilih Tambah agenda untuk menentukan hari dan jamnya.'));
    target.append(empty);
  }
  for(const [name,entries] of sections){
    if(!entries.length)continue;
    const completed=name==='Selesai';
    const section=make(completed?'details':'section','');
    section.className='agenda-group';
    section.append(make(completed?'summary':'h3',completed?'Selesai ('+entries.length+')':name));
    for(const item of entries){
      const article=make('article','');article.className='entry';
      const at=new Date(item.time);
      const time=at.toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric'})+' · '+(item.allDay?'Seharian':at.toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'}))+(item.repeat?' · '+repeats[item.repeat]:'');
      const open=make('button',item.title);open.className='agenda-title';open.onclick=()=>detail(item);
      const toggle=make('button',item.done?'Batalkan selesai':'Tandai selesai');
      toggle.onclick=()=>{if(setDone(item,!item.done))render()};
      const actions=make('div','');actions.className='agenda-actions';
      // Acara dari Google, Outlook, atau Apple sudah ada di kalendernya, jadi tidak perlu dikirim ke Google lagi.
      actions.append(toggle,...(item.source==='calendar'?[]:[calendarButton(item)]));
      const cover=coverImage(item,72);
      if(cover){article.classList.add('has-cover');cover.classList.add('entry-cover')}
      article.append(make('small',time),open,actions,...(cover?[cover]:[]));
      section.append(article);
    }
    target.append(section);
  }
}
let stopAgendaMic, stopFocus;
function render(){
stopFocus?.();
stopFocus=null;
stopAgendaMic?.();
stopAgendaMic=null;
refreshReminder();document.body.dataset.page=tab;const nav=document.querySelector('nav');
for(const button of nav.children){
  const name=button.dataset.section;
  button.onclick=()=>{if(tab!==name){tab=name;el('notice').textContent='';render()}};
  const active=name===tab;
  button.classList.toggle('active',active);
  if(active)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
}
const p=el('page');p.replaceChildren();if(tab==='Profil'){
  p.append(el('profile-template').content.cloneNode(true));
  document.dispatchEvent(new Event('mimi-theme-mounted'));
  p.querySelector('[data-test-popup]').onclick=()=>{
    p.querySelector('dialog[open]')?.close();
    previewReminder=true;
    refreshReminder();
    el('due-close').focus();
  };
  p.querySelector('[data-open-agenda]').onclick=()=>{p.querySelector('dialog[open]')?.close();tab='Agenda';render()};
  mountSystemSettings(p.querySelector('[data-system-settings]'));
  mountSheets(p);
  sync.mountProfile(p.querySelector('[data-account]'));
  sync.mountTelegram(p.querySelector('[data-telegram]'));
  partner.mountProfile(p.querySelector('[data-partner]'));
  p.querySelector('[data-rapor-open]').onclick=()=>openRapor(items,text=>{el('notice').textContent=text});
  nearby.settings(p.querySelector('[data-nearby-settings]'));
  devices.mountProfile(p.querySelector('[data-devices]'),p.querySelector('[data-open-sheet="devices"]'));
  mountLockSettings(p.querySelector('[data-weblock]'),p.querySelector('[data-open-sheet="weblock"]'),{notify:text=>{el('notice').textContent=text}});
  mountCalendars(p.querySelector('[data-luma]'),p.querySelector('[data-open-sheet="luma"]'),{sync,notify:text=>{el('notice').textContent=text}});
  push.mount(p.querySelector('[data-push]'));
  mountCare(p,iqlimaApi);
  const manja=p.querySelector('[data-manja-switch]');
  manja.checked=readState(localStorage).enabled;
  manja.onchange=()=>{
    if(!writeState(localStorage,{...readState(localStorage),enabled:manja.checked})){manja.checked=!manja.checked;el('notice').textContent='Pilihan belum tersimpan. Coba lagi, ya.';return}
    el('notice').textContent=manja.checked?'Mimi manja nyala lagi ♡':'Mimi manja dimatikan. Mimi tetap ngabarin dengan kalimat biasa.';
    if(manja.checked)mimiSay('pet');else hideBubble();
  };
  return;
}
if(tab==='Hari Ini'){home(p);return}
if(tab==='Koleksi'){collection(p);return}
p.append(el('agenda-template').content.cloneNode(true));
mountSheets(p);
p.querySelector('[data-reminder-settings]').onclick=()=>openProfileSheet('remind');
addImport(p.querySelector('[data-calendar-import]'));
mountCalendars(p.querySelector('[data-calendars]'),p.querySelector('[data-open-sheet="import"]'),{sync,notify:text=>{el('notice').textContent=text}});
partner.mountAgenda(p.querySelector('[data-together]'));
p.querySelector('[data-add]').onclick=()=>capture('agenda');
const schedule=p.querySelector('[data-schedule]');
mountCalendar(schedule.parentElement,sync,()=>items,detail);
const rows=items.filter(item=>item.time).sort((a,b)=>a.time.localeCompare(b.time));
if(rows.length){
  const search=make('input','');
  search.type='search';
  search.placeholder='Cari judul, hari ini, atau besok';
  search.setAttribute('aria-label','Cari agenda');
  const field=make('div',''), mic=make('button',''), answer=make('p','');
  field.className='agenda-query';
  mic.type='button';
  mic.className='quiet';
  mic.setAttribute('aria-label','Dikte pertanyaan agenda');
  mic.title='Dikte memakai layanan suara browser';
  mic.append(icon('mic'));
  field.append(search,mic);
  answer.setAttribute('role','status');
  answer.hidden=true;
  schedule.before(field,answer);
  stopAgendaMic=mountMic(mic,search,text=>{el('notice').textContent=text});
  search.oninput=()=>{
    const query=search.value.trim().toLowerCase().replace(/[?.!]+$/,'');
    const when=/\b(besok|hari ini|lusa)\b/.exec(query);
    const key=when?localDay(dateOffset({'hari ini':0,besok:1,lusa:2}[when[0]])):'';
    const title=when?query.replace(when[0],'').trim()
      .replace(/^(?:mimi,? *)?(?:ada apa|ada agenda apa|apa saja agenda|apa agenda|jadwal apa|agenda apa|jadwal saya|agendaku|berapa agenda|jam berapa)\b/,'').trim():query;
    const result=rows.filter(row=>row.time.startsWith(key)&&row.title.toLowerCase().includes(title));
    const open=result.filter(x=>!x.done);
    answer.hidden=!when||!result.length;
    if(!answer.hidden){
      const first=open[0];
      answer.textContent=first?open.length+' agenda tersisa. '+first.title+' · '+(first.allDay?'Seharian':first.time.slice(11,16)):'Semua agenda yang cocok sudah selesai.';
    }
    schedule.replaceChildren();
    if(result.length)agendaList(schedule,result);
    else schedule.append(make('p','Tidak ada agenda yang cocok.'));
  };
}
agendaList(schedule,rows);
}

function mountVault(page){
  const button=page.querySelector('[data-vault]');
  const note=page.querySelector('[data-vault-note]');
  button.onclick=async()=>{
    note.hidden=false;
    if(!sync.state.user){note.textContent='Masuk dari Profil dulu untuk membuka brankas.';return}
    button.disabled=true;
    note.textContent='Membuka brankas…';
    const owner=sync.state.user.id;
    try{
      const target=new URL('/brankas.html',sync.apiBase||location.origin);
      if(target.protocol!=='https:'&&target.hostname!=='127.0.0.1'&&target.hostname!=='localhost')throw Error();
      const {key}=await sync.call('/v1/vault/ticket',{});
      if(!button.isConnected||sync.state.user?.id!==owner)return;
      if(!/^[0-9a-f]{64}$/.test(key))throw Error();
      target.hash=new URLSearchParams({ticket:key,theme:document.documentElement.dataset.theme||'light'});
      note.hidden=true;
      location.assign(target.href);
    }catch{note.textContent='Brankas belum terhubung. Periksa koneksi dan akun di Profil.'}
    finally{button.disabled=false}
  };
}
function collection(page){
  page.append(el('collection-template').content.cloneNode(true));
  mountVault(page);
  const field=page.querySelector('input');
  const filters=page.querySelector('.chips');
  const summary=page.querySelector('.collection-summary [role=status]');
  const reset=page.querySelector('[data-reset]');
  const results=page.querySelector('.collection-results');
  field.value=search;
  page.querySelector('[data-add]').onclick=()=>capture(selectedKind || 'note');
  for(const [kind,label] of Object.entries({'':'Semua',...kinds})){
    const chip=make('button',label);
    chip.className='chip';
    chip.dataset.kind=kind;
    chip.onclick=()=>{selectedKind=kind;refresh()};
    filters.append(chip);
  }
  const importer=page.querySelector('[data-import]');
  const picker=importer.querySelector('input');
  const preview=importer.querySelector('[data-preview]');
  const message=importer.querySelector('[data-import-message]');
  const confirm=importer.querySelector('[data-confirm]');
  let candidates=[], version=0;
  function clearPreview(){
    version++; candidates=[];picker.value='';preview.replaceChildren();message.textContent='';confirm.hidden=true;
  }
  importer.ontoggle=()=>{if(!importer.open)clearPreview()};
  picker.onchange=async()=>{
    const file=picker.files[0];
    clearPreview();
    const request=version;
    if(!file)return;
    if(file.size>5*1024*1024){message.textContent='Pilih CSV di bawah 5 MB, ya.';return}
    try{
      const cards=accountCards(await file.text(),items);
      if(request!==version || !importer.isConnected)return;
      candidates=cards;
      message.textContent=cards.length?'Centang akun yang mau dititipkan.':'Tidak ada kartu baru dengan nama layanan dan username.';
      cards.forEach((card,index)=>{
        const label=make('label','');
        const check=document.createElement('input');check.type='checkbox';check.value=String(index);
        label.append(check,document.createTextNode(card.title+' · '+card.identity));preview.append(label);
      });
      confirm.hidden=!cards.length;confirm.disabled=true;
    }catch{if(request===version)message.textContent='File belum bisa dibaca. Pilih CSV dengan kolom username dan name atau url.'}
  };
  preview.onchange=()=>{confirm.disabled=!preview.querySelector(':checked')};
  confirm.onclick=()=>{
    const chosen=Array.from(preview.querySelectorAll(':checked'),check=>candidates[Number(check.value)]);
    if(!chosen.length || !save([...chosen.map(card=>recordEvent(card,'Diimpor')),...items]))return;
    clearPreview();importer.open=false;field.value='';refresh();
    el('notice').textContent=chosen.length+' kartu akun sudah Mimi simpan.';
  };
  function refresh(){
    importer.hidden=selectedKind!=='account';
    if(importer.hidden && importer.open){importer.open=false;clearPreview()}
    search=field.value;
    const query=search.trim().toLocaleLowerCase('id');
    const rows=items.filter(item=>(!selectedKind || kindOf(item)===selectedKind)
      && [item.title,item.note,item.identity,item.method,item.place,...(item.attachments||[]).map(a=>a.text||'')].join(' ').toLocaleLowerCase('id').includes(query));
    for(const chip of filters.children)chip.setAttribute('aria-pressed',String(chip.dataset.kind===selectedKind));
    reset.hidden=!search && !selectedKind;
    summary.textContent=rows.length+' titipan';
    results.replaceChildren();
    // Ringkasan langganan di atas daftar (Semua atau Akun, tanpa pencarian), sama dengan HP.
    const bills=(!selectedKind||selectedKind==='account')&&!query?billSummary(items):null;
    if(bills){
      const card=make('button','');card.type='button';card.className='bill-summary';
      const art=new Image();art.src='/mimi/privacy.webp';art.alt='';art.width=40;art.height=40;
      const copy=make('div','');copy.append(make('b',bills.title),make('span',bills.line));
      card.append(art,copy);card.onclick=()=>detail(bills.soon);results.append(card);
    }
    if(!rows.length){
      const empty=make('div','');
      empty.className='collection-empty';
      const mimi=new Image();
      mimi.src='/mimi-search.webp';mimi.alt='';mimi.width=96;mimi.height=96;
      empty.append(mimi,make('p',items.length?'Belum ketemu. Coba kata lain atau pilih Semua.':'Koleksimu masih kosong. Mau titip sesuatu?'));
      results.append(empty);
    }
    for(const item of rows){
      const button=make('button','');
      button.className='collection-item';button.dataset.kind=kindOf(item);
      button.append(icon(({note:'note',agenda:'calendar',account:'key'})[kindOf(item)] || 'note','kind-icon'));
      const copy=make('div','');
      copy.append(make('small',kinds[kindOf(item)]+(item.attachments?.length?' · '+item.attachments.length+' lampiran':'')+(item.source==='telegram'?' · dari Telegram':'')),make('b',item.title));
      const preview=kindOf(item)==='account'?[item.identity,item.method].filter(Boolean).join(' · '):item.note;
      if(preview)copy.append(make('span',preview));
      if(item.time)copy.append(make('time',new Date(item.time).toLocaleString('id-ID',{dateStyle:'medium',timeStyle:item.allDay?undefined:'short'})));
      button.append(copy);
      button.onclick=()=>detail(item);
      results.append(button);
    }
  }
  field.oninput=refresh;
  reset.onclick=()=>{selectedKind='';field.value='';refresh();field.focus()};
  refresh();
}
function recordEvent(card, label){
  return {...card,history:[...(card.history || []),{label,at:new Date().toISOString()}]};
}
function cheer(next, item){
  const scheduled=next.filter(entry=>entry.time?.startsWith(day));
  const finishedToday=item.time?.startsWith(day) && scheduled.length>1 && scheduled.every(entry=>entry.done);
  mimiSay(finishedToday?'allDone':'done');
}
function setDone(item, done, patch={}){
  const ref=item.clientId||item.title+'|'+item.time;
  const following=done&&item.repeat?nextOccurrence(item):null;
  let next=items.map(x=>x===item?{...x,done,...patch,...(following?{repeat:undefined,repeatDay:undefined,repeated:item.repeat}:{})}:x);
  // Rutinitas: yang selesai jadi catatan riwayat, jadwal berikutnya dibuat otomatis.
  if(following)next=[{kind:'agenda',title:item.title,note:item.note||'',place:item.place||'',time:following.time,done:false,repeat:item.repeat,...(following.repeatDay?{repeatDay:following.repeatDay}:{})},...next];
  if(!save(next))return false;
  if(done){logWin({kind:'done',ref,text:item.title});cheer(next,item)}else unlogWin(ref);
  if(following)el('notice').textContent='Selesai ♡ Mimi sudah siapkan jadwal berikutnya: '+new Date(following.time).toLocaleString('id-ID',{dateStyle:'medium',timeStyle:'short'})+'.';
  return true;
}
function ask(title, description, action){
  return new Promise(resolve=>{
    const box=document.createElement('dialog');
    box.setAttribute('aria-label',title);
    const cancel=make('button','Batal');
    cancel.autofocus=true;
    cancel.onclick=()=>box.close();
    const accept=make('button',action);
    accept.onclick=()=>box.close('yes');
    box.append(make('h2',title),make('p',description),cancel,accept);
    document.body.append(box);
    box.onclose=()=>{box.remove();resolve(box.returnValue==='yes')};
    box.showModal();
  });
}
function accountActions(dlg,card){
  const history=card.history || [];
  dlg.append(make('h3','Riwayat akun'));
  if(!history.some(event=>['Ditambahkan','Diimpor'].includes(event.label))){
    dlg.append(make('p','Tanggal ditambahkan belum tercatat.'));
  }
  for(const event of history.slice().reverse()){
    const date=new Date(event.at).toLocaleString('id-ID',{dateStyle:'medium',timeStyle:'short'});
    dlg.append(make('p',event.label+' · '+date));
  }
  const identity=card.title+' · '+card.identity;
  const changed=make('button','Aku baru ganti sandi');
  changed.onclick=async()=>{
    if(!await ask('Catat perubahan sandi?',identity,'Catat'))return;
    const current=items.find(item=>card.clientId ? item.clientId===card.clientId : item===card);
    if(!current){dlg.close();render();return}
    const updated=recordEvent(current,'Ganti sandi dicatat');
    const index=items.indexOf(current);
    if(save(items.map(item=>item===current?updated:item))){
      dlg.close();render();detail(items[index]);mimiSay('password');
    }
  };
  const remove=make('button','Hapus kartu akun');
  remove.onclick=async()=>{
    if(!await ask('Hapus kartu akun ini?',identity,'Lanjutkan'))return;
    if(!await ask('Yakin hapus dari Mimi?',identity+'. Kartu dan riwayatnya akan dihapus. Akun di layanan asal tetap aktif.','Ya, hapus kartu'))return;
    if(save(items.filter(item=>card.clientId ? item.clientId!==card.clientId : item!==card))){dlg.close();render();el('notice').textContent='Kartu akun sudah dihapus dari Mimi.'}
  };
  dlg.append(changed,remove);
}
// Foto, video, dan dokumen yang dikirim lewat Telegram. Dimuat lewat server (token bot tidak pernah ke browser).
function attachmentsOf(x){
 const box=make('div','');box.className='attachments';
 for(const a of x.attachments){
  const slot=make('div','');slot.className='attachment attachment-'+a.kind;
  const wait=make('p',a.kind==='photo'?'Memuat foto…':a.kind==='video'?'Memuat video…':'Menyiapkan dokumen…');wait.className='muted';
  slot.append(wait);box.append(slot);
  sync.media(a.id).then(url=>{
   let node;
   if(a.kind==='photo'){node=new Image();node.src=url;node.alt='Foto: '+x.title;node.loading='lazy';node.className='full'}
   else if(a.kind==='video'){node=document.createElement('video');node.src=url;node.controls=true;node.preload='metadata';node.className='full'}
   else{node=document.createElement('a');node.href=url;node.replaceChildren(icon('clip'),document.createTextNode(' '+(a.name||'Buka dokumen')));node.className='button quiet';node.rel='noopener';if(url.startsWith('blob:'))node.download=a.name||'dokumen'}
   node.addEventListener('error',()=>{wait.textContent='Lampiran belum bisa dibuka. Coba lagi nanti, atau buka dari Telegram.';node.replaceWith(wait)});
   wait.replaceWith(node);
  }).catch(e=>{wait.textContent=e.message||'Lampiran ini ada di Telegram. Masuk dulu untuk membukanya.'});
 }
 return box;
}
function detail(x){
 const dlg=document.createElement('dialog');
 dlg.className='item-detail';dlg.dataset.kind=kindOf(x);
 const title=make('h2',x.title);
 const cover=coverImage(x,160);if(cover){cover.classList.add('detail-cover');dlg.append(cover)}
 dlg.append(title);
 dlg.setAttribute('aria-label',x.title);
 if(kindOf(x)==='account'){dlg.append(make('p',x.identity),make('p','Cara masuk: '+x.method));if(x.vault&&vaults[x.vault])dlg.append(vaultLine(x.vault));const bill=billOf(x);if(bill)dlg.append(make('p','Langganan: '+billLine(bill)));accountActions(dlg,x)}
 else {const note=make('p',x.note);note.className='note-body';dlg.append(note)}
 if(x.place)dlg.append(placeLine(x.place));
 if(x.attachments?.length)dlg.append(attachmentsOf(x));
 if(sync?.enabled&&sync.state.user&&!x.icsId&&(x.attachments?.length||0)<10)dlg.append(uploadLine(x,dlg));
 if(x.repeat){const r=make('p','');r.className='icon-line';r.append(icon('repeat'),document.createTextNode(' '+repeats[x.repeat]));dlg.append(r)}
 if(x.helpAskedAt)dlg.append(make('p','Udah minta tolong Jundy · '+new Date(x.helpAskedAt).toLocaleString('id-ID',{dateStyle:'medium',timeStyle:'short'})));
 if(!x.icsId){const edit=make('button','Ubah');edit.onclick=()=>{dlg.close();capture(kindOf(x),x)};dlg.append(edit)}
 if(kindOf(x)!=='account'){const help=make('button','Minta tolong Jundy');help.onclick=()=>{dlg.close();openHelp(x,()=>{if(save(items.map(i=>i===x?{...i,helpAskedAt:new Date().toISOString()}:i))){render();el('notice').textContent='Pesan untuk Jundy siap. Kamu nggak sendirian ♡'}})};dlg.append(help)}
 if(x.time){dlg.append(make('p',new Date(x.time).toLocaleString('id-ID')));
 const toggle=make('button',x.done?'Batalkan selesai':'Tandai selesai');
 toggle.onclick=()=>{if(setDone(x,!x.done)){dlg.close();render()}};dlg.append(toggle,calendarButton(x));
 if(!x.done && x.reminderId && (x.snoozeUntil || Date.parse(x.time))>Date.now()){
   const alarm=make('button','Ingatkan lewat kalender HP');
   alarm.onclick=()=>downloadAlarm(x);
   dlg.append(alarm,make('p','Buka file .ics di kalender HP, cek pengingatnya, lalu simpan. Kalau jadwal berubah, ubah juga di kalendermu.'));
 }
 if(!x.done && nextReminder([x])){const later=make('button','Tunda 10 menit');later.onclick=()=>{
   if(save(items.map(i=>i===x?{...i,snoozeUntil:Date.now()+600000}:i))){dlg.close();render();el('notice').textContent='Mimi ingetin lagi 10 menit dari sekarang.';mimiSay('snooze')}
 };dlg.append(later)}}
 const close=make('button','Tutup');close.className='quiet';close.onclick=()=>dlg.close();dlg.append(close);document.body.append(dlg);dlg.onclose=()=>dlg.remove();dlg.showModal()
}
// Tambah foto atau file: disimpan di Telegram pemilik lewat bot, lalu dipasang ke titipan ini.
function uploadLine(x,dlg){
 const wrap=make('div','');wrap.className='upload-line';
 const input=document.createElement('input');input.type='file';input.hidden=true;input.setAttribute('aria-label','Pilih foto atau file');
 const btn=make('button','');btn.append(icon('clip'),document.createTextNode(' Tambah foto atau file'));btn.type='button';btn.className='quiet';
 const status=make('small','');status.setAttribute('role','status');
 btn.onclick=()=>input.click();
 input.onchange=async()=>{
  const file=input.files[0];input.value='';if(!file)return;
  if(file.size>20*1024*1024){status.textContent='File maksimal 20 MB, ya.';return}
  btn.disabled=true;status.textContent='Mimi lagi simpan ke Telegram-mu…';
  try{
   const a=await sync.upload(file,x.title);
   const cur=items.find(i=>i.clientId&&i.clientId===x.clientId)||x;
   const next={...cur,attachments:[...(cur.attachments||[]),a].slice(0,10)};
   if(save(items.map(i=>i===cur?next:i))){dlg.close();render();el('notice').textContent='Lampiran tersimpan di Telegram-mu ♡';detail(next)}
   else btn.disabled=false;
  }catch(e){status.textContent=e.message||'Belum bisa mengunggah.';btn.disabled=false}
 };
 wrap.append(btn,input,status);return wrap;
}
// Tempat acara: satu ketukan ke Google Maps.
function placeLine(place){
  const p=make('p','');p.append(icon('pin'),document.createTextNode(' '+place+' '));p.className='place-line icon-line';
  const a=make('a','Buka peta');a.href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(place);a.target='_blank';a.rel='noopener';
  p.append(a);return p;
}
// Pengelola kata sandi: tunjukkan tempatnya dan, bila ada versi web, tautan untuk membukanya.
function vaultLine(id){
  const v=vaults[id];const p=make('p','');p.append(icon('key'),document.createTextNode(' Kata sandi di: '+v.label+' '));p.className='vault-line icon-line';
  if(id==='mimi'){
    const open=make('button','Buka brankas'),note=make('small','');
    open.type='button';open.dataset.vault='';note.dataset.vaultNote='';note.hidden=true;
    note.setAttribute('role','status');p.append(open,note);mountVault(p);
  }else if(v.url){const a=make('a','Buka '+v.label.replace(/ \(.*\)$/,''));a.href=v.url;a.target='_blank';a.rel='noopener noreferrer';p.append(a)}
  else if(v.hint)p.append(make('small',v.hint));
  return p;
}
const iqlimaApi={
  addItems:fresh=>{if(!save([...fresh,...items]))return false;render();return true},
  notice:text=>{el('notice').textContent=text},
  say:kind=>mimiSay(kind),
};
// Surat dan rencana berdua: lewat akun bila tersambung pasangan, atau lewat tautan WhatsApp.
const partner=createPartner({sync,notify:text=>{el('notice').textContent=text},addItems:iqlimaApi.addItems});
// Perangkat dan riwayat masuk: kirim data browser setelah masuk, menu di Profil.
// Catatan harian dari perangkat lain: gambar ulang halaman supaya dinding bangga dan rapor ikut terbaru.
document.addEventListener('mimi-journal',()=>{if(!document.querySelector('dialog[open]'))render()});
const nearby=createNearby({storage:personal,sync,items:()=>items,day:()=>day,detail});
const devices=createDevices({sync,notify:text=>{el('notice').textContent=text}});
function mountGreeting(p){
  const title=p.querySelector('.greeting h1'), line=p.querySelector('.mimi-line');
  const pet=p.querySelector('.welcome-pet'), status=p.querySelector('#pet-status');
  const now=new Date(),intro=p.querySelector('.intro');
  intro.dataset.hour=String(now.getHours());
  intro.classList.toggle('moonlit',now.getHours()<4||now.getHours()>=18);
  if(manjaOn()){
    const hello=greeting(now,visitState);
    title.textContent=hello.title;
    line.textContent=hello.line;line.hidden=false;
  }
  pet.onclick=()=>{
    const state=readState(localStorage);
    const pets=state.pets+1;
    writeState(localStorage,{...state,pets});
    if(!state.enabled){status.textContent='Mimi senang dielus.';return}
    pet.classList.remove('petted');void pet.offsetWidth;pet.classList.add('petted');
    floatHearts(pet);
    status.textContent=mimiSay('pet',pets)?.text||'';
  };
}
function home(p){
 p.replaceChildren(document.querySelector('#today-template').content.cloneNode(true));
 mountDailyList(p.querySelector('.mimi-list'), day);
 p.querySelector('.date').textContent=today.toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'long'});
 mountGreeting(p);
 mountVault(p);
 for(const button of p.querySelectorAll('[data-library]')){
   const kind=button.dataset.library;
   button.querySelector('span').textContent=items.filter(item=>kindOf(item)===kind).length;
   button.onclick=()=>{selectedKind=kind;search='';tab='Koleksi';render();p.querySelector('input')?.focus()};
 }
 mountToday(p,iqlimaApi);
 nearby.today();
 calendarNote(p.querySelector('.now-card .next').parentElement,day);
 mountRaporBanner(p,items,text=>{el('notice').textContent=text});
 partner.mountToday(p.querySelector('[data-letters]'));
 p.querySelector('.quick').onclick=()=>capture(tab==='Agenda'?'agenda':tab==='Koleksi'&&selectedKind?selectedKind:'note');
 for(const shortcut of p.querySelectorAll('[data-capture-kind]')){
   shortcut.onclick=()=>capture(shortcut.dataset.captureKind);
 }
 const scheduled=items.filter(item=>item.time?.startsWith(day));
 const progress=p.querySelector('.day-progress');
 if(scheduled.length){
   const completed=scheduled.filter(item=>item.done).length;
   progress.hidden=false;
   progress.querySelector('p').textContent=completed+' dari '+scheduled.length+' selesai';
   const bar=progress.querySelector('progress');
   bar.max=scheduled.length;bar.value=completed;
 }
 const strip=make('div',''), preview=make('div','');
 strip.className='week-preview';
 strip.setAttribute('role','group');
 strip.setAttribute('aria-label','Tujuh hari ke depan');
 preview.className='week-detail';
 preview.setAttribute('aria-live','polite');
 progress.before(strip,preview);
 for(let offset=0;offset<7;offset++){
   const date=dateOffset(offset,today), key=localDay(date);
   const rows=items.filter(x=>x.time?.startsWith(key)&&!x.done).sort((a,b)=>a.time.localeCompare(b.time));
   const label=date.toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'long'});
   const button=make('button','');
   button.append(make('small',label.slice(0,3)),make('strong',date.getDate()));
   button.setAttribute('aria-label',label+', '+rows.length+' agenda tersisa');
   button.setAttribute('aria-expanded','false');
   decorateDate(button,key);
   if(!offset)button.setAttribute('aria-current','date');
   if(rows.length)button.className='busy';
   button.onclick=()=>{
     const expand=button.getAttribute('aria-expanded')==='false';
     for(const sibling of strip.children)sibling.setAttribute('aria-expanded','false');
     preview.replaceChildren();
     if(!expand)return;
     button.setAttribute('aria-expanded','true');
     preview.append(make('p',label+(rows.length?'':' · Tidak ada agenda tersisa.')));
     if(dayInfo(key))preview.append(make('p',dayInfo(key)));
     for(const row of rows){
       const link=make('button',(row.allDay?'Seharian':row.time.slice(11,16))+' · '+row.title);
       link.onclick=()=>detail(row);
       preview.append(link);
     }
   };
   strip.append(button);
 }
 const first=scheduled.filter(x=>!x.done).sort((a,b)=>a.time.localeCompare(b.time))[0];
 const next=p.querySelector('.next');
 if(first){const info=make('div','');info.append(make('small',first.allDay?'Seharian':first.time.slice(11,16)),make('h3',first.title));next.append(info);
 const open=make('button','Lihat agenda');open.onclick=()=>detail(first);next.append(open)}else next.append(make('p',scheduled.length?'Semua agenda hari ini sudah beres ♡':'Belum ada agenda hari ini.'));
 mountSheets(p);
 stopFocus=mountFocus(p,personal,()=>items,sync);
}
// Lembar Hari Ini: dibuka dari pintasan, ditutup lewat ×, Escape, atau ketuk di luar lembar.
function mountSheets(p){
 for(const tile of p.querySelectorAll('[data-open-sheet]')){
   tile.onclick=()=>{const sheet=p.querySelector(`dialog[data-sheet="${tile.dataset.openSheet}"]`);if(sheet&&!sheet.open)sheet.showModal()};
 }
 for(const sheet of p.querySelectorAll('dialog.day-sheet')){
   sheet.querySelector('[data-close-sheet]').onclick=()=>sheet.close();
   sheet.addEventListener('click',event=>{if(event.target===sheet)sheet.close()});
   sheet.addEventListener('close',()=>p.querySelector(`[data-open-sheet="${sheet.dataset.sheet}"]`)?.focus());
 }
 const letter=p.querySelector('[data-now-letter]');
 if(letter)letter.onclick=()=>p.querySelector('dialog[data-sheet="letters"]')?.showModal();
}

el('cancel').onclick=()=>el('box').close();
el('form').onsubmit = event => {
  event.preventDefault();
  const title = el('judul').value.trim();
  if(!title){el('judul').focus();return}
  const kind = el('jenis').value;
  const account = kind === 'account';
  const identity = el('identity').value.trim();
  if(account && !identity){el('identity').focus();return}
  let entry = {...editing,kind,title,note:account?'':el('isi').value.trim(),
    time:account?'':el('waktu').value,done:editing?.done || false};
  if(editing && editing.time !== entry.time)delete entry.snoozeUntil;
  if(account)Object.assign(entry,{identity,method:el('method').value});
  delete entry.vault;delete entry.place;
  // Data langganan: hanya untuk kartu akun, ditulis ulang dari form.
  for(const k of ['billEvery','billDay','billMonth','billPrice'])delete entry[k];
  if(account)Object.assign(entry,readBill()||{});
  if(account&&el('vault').value)entry.vault=el('vault').value;
  if(!account&&el('tempat').value.trim())entry.place=el('tempat').value.trim().slice(0,160);
  delete entry.repeat;delete entry.repeatDay;
  if(kind==='agenda'&&el('ulang').value&&entry.time){entry.repeat=el('ulang').value;if(entry.repeat==='monthly')entry.repeatDay=Number(entry.time.slice(8,10))}
  if(account){
    if(!editing)entry=recordEvent(entry,'Ditambahkan');
    else if(['title','identity','method','vault','billEvery','billDay','billMonth','billPrice'].some(k=>entry[k]!==editing[k]))entry=recordEvent(entry,'Diedit');
  }
  if(!save(editing ? items.map(item=>item===editing?entry:item) : [entry,...items]))return;
  el('box').close();
  tab=kind==='agenda'?'Agenda':'Koleksi';selectedKind=kind;search='';render();
  el('notice').textContent=entry.time?'Udah Mimi catat buat '+new Date(entry.time).toLocaleString('id-ID',{dateStyle:'full',timeStyle:'short'})+' ♡':'Udah Mimi simpan di Koleksi ♡';
  mimiSay(account?'account':entry.time?'agenda':'saved');
};
let shown;
let previewReminder=false;
let floatingReminder=false;
function refreshReminder(){
  void notifyDue(items);
  const due=nextReminder(items);
  if(due!==shown){
    shown=due;
    floatingReminder=Boolean(due);
  }
  const floating=previewReminder || floatingReminder;
  el('reminder').classList.toggle('floating-reminder',floating);
  el('reminder').hidden=!due && !previewReminder;
  const title=previewReminder?'Contoh pengingat: waktunya istirahat sebentar.':due?.title || '';
  if(el('due-title').textContent!==title)el('due-title').textContent=title;
  el('due-actions').hidden=previewReminder;
  el('due-close').hidden=!floating;
}
function respond(patch){
  if(!shown)return;
  const ok=patch.done?setDone(shown,true,patch):save(items.map(item=>item===shown?{...item,...patch}:item));
  if(ok){
    render();
    el('notice').textContent=patch.done?'Agenda ditandai selesai.':'Mimi ingetin lagi 10 menit dari sekarang.';
    if(!patch.done)mimiSay('snooze');
  }
}
el('due-close').onclick=()=>{
  const wasPreview=previewReminder;
  previewReminder=false;
  floatingReminder=false;
  refreshReminder();
  if(wasPreview)document.querySelector('[data-test-popup]')?.focus();
  else el('due-open').focus();
};
el('due-open').onclick=()=>{if(shown)detail(shown)};
el('due-snooze').onclick=()=>respond({snoozeUntil:Date.now()+600000});
el('due-done').onclick=()=>respond({done:true,snoozeUntil:0});
function updateClock(){
  const now=new Date();
  if(localDay(now)!==day){
    today=now;day=localDay(now);
    void refreshCalendar(sync.apiBase,render);
    if(tab==='Hari Ini'||tab==='Agenda'){render();return}
  }
  refreshReminder();
  const intro=document.querySelector('#page .journal .intro');
  if(intro&&Number(intro.dataset.hour)!==now.getHours())mountGreeting(el('page'));
  careTick(iqlimaApi,now);
}
setInterval(updateClock,5000);
document.addEventListener('visibilitychange',updateClock);
render();ready=true;
void refreshCalendar(sync.apiBase,render);
applySetupLink(iqlimaApi);
partner.handleHash();

// Setelah masuk, Profil dipasang ulang supaya Telegram, pasangan, dan push ikut tahu. Lembar yang terbuka tetap terbuka.
document.addEventListener('mimi-login',()=>{
  if(tab!=='Profil')return;
  const open=document.querySelector('#page dialog[open]')?.dataset.sheet;
  if(open)openProfileSheet(open);else render();
});
try {
  if (sync.state.user && sessionStorage.getItem('mimi-login-event') === String(sync.state.user.id)) {
    sessionStorage.removeItem('mimi-login-event');
    document.dispatchEvent(new Event('mimi-login'));
  }
} catch {}
function openProfileSheet(name){
  document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());
  tab='Profil';render();
  document.querySelector(`dialog[data-sheet="${name}"]`)?.showModal();
}
function openReminder(id) {
  el('box').open && el('box').close();
  if(id==='test'){openProfileSheet('remind');return}
  document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());
  tab='Agenda';render();
  const item=items.find(entry=>entry.reminderId===id);
  if(item)detail(item);
  else el('notice').textContent='Agenda ini sudah tidak ada di perangkat ini.';
}
navigator.serviceWorker?.addEventListener('message', event=>{
  if(event.data?.type==='mimi-open-agenda')openReminder(event.data.id);
});
const fromAlert=new URL(location.href);
if(fromAlert.searchParams.has('agenda')){
  openReminder(fromAlert.searchParams.get('agenda'));
  fromAlert.searchParams.delete('agenda');history.replaceState(null,'',fromAlert);
}

// Akun yang Iqlima titipkan lewat extension browser masuk ke sini.
window.addEventListener('message', event=>{
  if(event.source!==window || event.origin!==location.origin)return;
  const cards=inboxMessage(event.data);
  if(!cards)return;
  const {added,accepted,next}=mergeInbox(cards,items);
  if(added.length && !save(next))return;
  window.postMessage({type:'titip-mimi-inbox-ack',ids:accepted},location.origin);
  if(!added.length)return;
  render();
  el('notice').textContent=added.length+' kartu akun dari browser sudah Mimi simpan di Koleksi ♡';
  mimiSay('inbox');
});
window.postMessage({type:'titip-mimi-inbox-ready'},location.origin);
