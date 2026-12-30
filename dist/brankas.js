import {derive,generate,newSalt,seal,unseal} from './brankas-crypto.mjs';

const el=id=>document.getElementById(id);
const panels=['shelf','gate','editor','change'];
const say=text=>{el('status').textContent=text};
let owner='',grant='',master=null,envelope=null,rows=[],selected='',ready=false;
let generation=0,busy=false,idle,mask;
const sessions=new Set();
function view(panel,message=''){
  for(const name of panels)el(name).hidden=name!==panel;
  el('lock').hidden=!master;
  el('hint').textContent=master?'Hanya kamu yang bisa membuka isinya dengan frasa utama.':
    !ready?'Buka dari Koleksi di akun Ruang Iqlima.':
    envelope?'Gunakan frasa yang sama di web dan HP.':'Buat frasa utama khusus untuk brankasmu.';
  say(message);
}
function hide(){
  clearTimeout(mask);
  el('password').type='password';
  el('reveal').textContent='Lihat';
}
function clearForm(){
  hide();
  selected='';
  el('editor').reset();
  el('change').reset();
}
function lock(message='Brankas terkunci.'){
  generation++;
  for(const c of sessions)c.abort();
  clearTimeout(idle);
  busy=false;
  master=null;
  rows=[];
  el('list').replaceChildren();
  el('search').value='';
  clearForm();
  el('gate').reset();
  for(const input of document.querySelectorAll('input'))input.value='';
  for(const b of document.querySelectorAll('button,input'))b.disabled=false;
  el('setup').hidden=!!envelope;
  el('repeat').required=!envelope;
  el('unlock').textContent=envelope?'Buka brankas':'Buat brankas';
  view(ready?'gate':'',message);
}
function expired(){
  grant='';ready=false;
  lock('Sesi selesai. Kembali ke Koleksi dan buka Brankas Sandi lagi.');
}
function activity(){
  clearTimeout(idle);
  if(ready)idle=setTimeout(()=>lock('Terkunci setelah dua menit tanpa aktivitas.'),120000);
}
for(const event of ['pointerdown','keydown','input'])addEventListener(event,activity,{passive:true});
addEventListener('pagehide',expired);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&ready)lock();
});
el('lock').onclick=()=>lock();
async function api(action,body){
  const controller=new AbortController();
  sessions.add(controller);
  const timeout=setTimeout(()=>controller.abort(),15000);
  try{
    const response=await fetch('/v1/vault/'+action,{method:'POST',headers:{'Content-Type':'application/json','X-Mimi':'1'},
      credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal,body:JSON.stringify(body)});
    if(!response.ok)throw Object.assign(Error('api'),{status:response.status});
    return await response.json();
  }finally{clearTimeout(timeout);sessions.delete(controller)}
}
async function run(action){
  if(busy)return;
  busy=true;
  const turn=generation;
  const current=()=>turn===generation;
  for(const b of document.querySelectorAll('button:not(#lock),input'))b.disabled=true;
  say('Sebentar, ya…');
  try{await action(current)}
  catch(err){
    if(!current())return;
    if(err.status===401)expired();
    else if(err.status===409)say('Perubahanmu belum tersimpan. Perangkat lain lebih dulu menyimpan perubahan. Kunci lalu buka kembali untuk memuat versi terbaru.');
    else if(err.status===429)say('Tunggu sebentar sebelum mencoba lagi.');
    else if(err instanceof RangeError)say('Brankas penuh. Kurangi isi sebelum menyimpan lagi.');
    else if(err.name==='OperationError'||err.message==='format')say('Frasa tidak cocok atau data tidak dapat dibuka. Isi lama tetap tersimpan.');
    else say('Belum bisa terhubung. Periksa internet dan coba lagi. Jika baru menyimpan, periksa versi terbaru sebelum mengulang.');
  }finally{
    if(current()){
      busy=false;
      for(const b of document.querySelectorAll('button,input'))b.disabled=false;
    }
  }
}
function edit(row){
  clearForm();
  selected=row?.id||'';
  el('service').value=row?.service||'';
  el('login').value=row?.login||'';
  el('password').value=row?.password||'';
  el('remove').hidden=!row;
  el('editTitle').textContent=row?'Detail sandi':'Tambah sandi';
  el('make').textContent=row?'Ganti dengan sandi acak':'Buat acak';
  view('editor');
  el('service').focus();
}
function render(){
  const query=el('search').value.trim().toLocaleLowerCase('id');
  const list=el('list');
  list.replaceChildren();
  for(const row of rows.filter(x=>(x.service+' '+x.login).toLocaleLowerCase('id').includes(query))
    .sort((a,b)=>a.service.localeCompare(b.service,'id'))){
    const li=document.createElement('li'),button=document.createElement('button'),account=document.createElement('small');
    button.textContent=row.service;
    account.textContent=row.login;
    button.append(account);
    button.onclick=()=>edit(row);
    li.append(button);
    list.append(li);
  }
  el('empty').hidden=!!list.children.length;
  el('empty').textContent=rows.length?'Tidak ada akun yang cocok.':'Belum ada sandi. Simpan yang pertama di sini.';
}
function shelf(message=''){
  clearForm();
  el('search').value='';
  render();
  view('shelf',message);
  activity();
}
function valid(a,b){
  if(Array.from(a.trim()).length<16){say('Gunakan setidaknya 16 karakter untuk frasa utama.');return false}
  if(a!==b){say('Kedua frasa belum sama.');return false}
  return true;
}
async function save(current,next,message,key=master,salt=envelope.salt){
  const sealed=await seal(key,owner,(envelope?.revision||0)+1,salt,next);
  if(!current())return;
  const saved=await api('write',{key:grant,...sealed});
  if(!current())return;
  if(saved.revision!==sealed.revision)throw Error('save');
  envelope=sealed;
  rows=next;
  master=key;
  shelf(message);
}
el('gate').onsubmit=event=>{
  event.preventDefault();
  const phrase=el('phrase').value;
  if(!envelope&&!valid(phrase,el('repeat').value))return;
  el('gate').reset();
  run(async current=>{
    const {vault}=await api('read',{key:grant});
    if(!current())return;
    if(Boolean(vault)!==Boolean(envelope)){
      envelope=vault;lock('Status brankas berubah. Periksa kembali sebelum melanjutkan.');return;
    }
    const salt=vault?.salt||newSalt();
    const key=await derive(phrase,salt);
    if(!current())return;
    if(!vault){await save(current,[],'Brankas siap.',key,salt);return}
    const opened=await unseal(key,owner,vault);
    if(!current())return;
    envelope=vault;master=key;rows=opened;
    shelf();
  });
};
el('editor').onsubmit=event=>{
  event.preventDefault();
  const service=el('service').value.trim();
  if(!service){say('Isi nama layanan dulu.');return}
  const row={id:selected||crypto.randomUUID(),service,login:el('login').value.trim(),password:el('password').value};
  hide();
  run(current=>save(current,[...rows.filter(x=>x.id!==row.id),row],'Sandi tersimpan dan tersinkron.'));
};
el('search').oninput=render;
el('add').onclick=()=>edit();
el('abort').onclick=el('cancel').onclick=()=>shelf();
el('remove').onclick=()=>{
  if(selected&&confirm('Hapus sandi ini di semua perangkat? Tindakan ini tidak dapat diurungkan.')){
    run(current=>save(current,rows.filter(x=>x.id!==selected),'Sandi dihapus.'));
  }
};
el('reveal').onclick=()=>{
  if(el('password').type!=='password'){hide();return}
  el('password').type='text';
  el('reveal').textContent='Sembunyikan';
  mask=setTimeout(hide,12000);
};
el('make').onclick=()=>{
  if(el('password').value&&!confirm('Ganti isian dengan sandi acak? Sandi di situs asal tidak ikut berubah.'))return;
  hide();el('password').value=generate();say('Sandi acak 24 karakter sudah dibuat. Simpan setelah sandi di layanan asal cocok.');
};
el('copy').onclick=async()=>{
  const turn=generation;
  if(!el('password').value)return;
  try{
    await navigator.clipboard.writeText(el('password').value);
    if(turn===generation)say('Sandi disalin. Hapus riwayat papan klip setelah digunakan.');
  }catch{if(turn===generation)say('Perangkat tidak mengizinkan salin. Pilih Lihat untuk menyalin manual.')}
};
el('rotate').onclick=()=>{view('change');el('old').focus()};
el('change').onsubmit=event=>{
  event.preventDefault();
  const old=el('old').value,fresh=el('fresh').value;
  if(!valid(fresh,el('confirmNew').value))return;
  if(old.normalize()===fresh.normalize()){say('Pilih frasa baru yang berbeda.');return}
  el('change').reset();
  run(async current=>{
    const key=await derive(old,envelope.salt);
    if(!current())return;
    await unseal(key,owner,envelope);
    if(!current())return;
    const salt=newSalt(),updated=await derive(fresh,salt);
    if(current())await save(current,rows,'Frasa baru sudah berlaku. Kunci lalu buka kembali perangkat lain.',updated,salt);
  });
};
async function refresh(current){
  const {vault}=await api('read',{key:grant});
  if(!current())return;
  if(!vault||vault.salt!==envelope.salt){lock('Frasa berubah. Buka kembali dengan frasa terbaru.');return}
  const opened=await unseal(master,owner,vault);
  if(current()){envelope=vault;rows=opened;shelf('Versi terbaru sudah dimuat.')}
}
el('refresh').onclick=()=>run(refresh);
// Check other devices without re-saving data, losing drafts, or extending idle time.
setInterval(async()=>{
  if(!master||busy||document.hidden)return;
  const turn=generation,version=envelope.revision;
  try{
    const {vault}=await api('read',{key:grant});
    if(turn!==generation||busy||version!==envelope.revision||vault?.revision===version)return;
    if(!vault||vault.salt!==envelope.salt){lock('Frasa berubah. Buka kembali dengan frasa terbaru.');return}
    if(el('shelf').hidden){say('Perangkat lain sudah mengubah brankas. Muat ulang sebelum menyimpan.');return}
    const updated=await unseal(master,owner,vault);
    if(turn===generation&&!busy&&!el('shelf').hidden&&version===envelope.revision){
      envelope=vault;rows=updated;render();say('Perubahan dari perangkat lain sudah masuk.');
    }
  }catch(e){if(turn===generation&&e.status===401)expired()}
},30000);
async function start(){
  const hash=new URLSearchParams(location.hash.slice(1));
  history.replaceState(null,'',location.pathname);
  if(hash.get('app')==='1'){
    el('back').hidden=true;
    el('hint').textContent='Kembali ke aplikasi dengan tombol kembali di HP.';
  }
  if(['light','dark'].includes(hash.get('theme')))document.documentElement.dataset.theme=hash.get('theme');
  if(!isSecureContext||!crypto.subtle||!crypto.randomUUID||window.top!==window){say('Gunakan koneksi HTTPS dan buka dari Koleksi.');return}
  if(!hash.has('ticket')){expired();return}
  try{
    const session=await api('enter',{ticket:hash.get('ticket')});
    hash.delete('ticket');
    grant=session.key;owner=session.owner;
    setTimeout(expired,900000);
    const {vault}=await api('read',{key:grant});
    envelope=vault;ready=true;lock('');activity();
  }catch{expired()}
}
void start();
