// Semua klien merekonstruksi album dari urutan akun yang sama, termasuk WebView APK.
export const labels = {
  play:'Main benang', feed:'Makan', wash:'Mandi', pet:'Dielus', chat:'Ngobrol',
  highfive:'Tos', peek:'Cilukba', done:'Titipan selesai', read:'Membaca surat', visit:'Jalan-jalan'
};
const places = {terrace:'Teras mawar',kitchen:'Dapur',bath:'Kamar mandi',bedroom:'Kamar tidur',reading:'Sudut baca',sakura:'Taman sakura'};
export const specialKinds = new Set(['visit','pin','dayAdd','dayEdit','dayRemove']);

// Return true for metadata and milestones. They never award hearts or affect feeding.
export function collect(state,{id,kind,at,seed}) {
  const {album,days}=state;
  if (kind==='pin') {
    const row=album.find(x=>x.id===seed.target);
    if(row)row.pin=seed.on;
    if(row && !row.pin){let n=0;state.album=album.filter(x=>x.pin||++n<=500)}
    return true;
  }
  if (kind==='dayAdd'||kind==='dayEdit'||kind==='dayRemove') {
    const i=days.findIndex(x=>x.target===seed.target);
    if(kind==='dayAdd' && i<0 && seed.target===id)days.push({...seed});
    if(kind==='dayEdit' && i>=0)days[i]={...seed};
    if(kind==='dayRemove' && i>=0)days.splice(i,1);
    return true;
  }
  if(Object.hasOwn(labels,kind)) {
    const row={id,kind,at};
    if(kind==='visit')row.place=seed.place;
    album.unshift(row);
    if(album.length>500){
      let unpinned=0;
      state.album=album.filter(x=>x.pin||++unpinned<=500);
    }
  }
  return ['visit','done','read'].includes(kind);
}

const zone=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'});
export function stamp(t){
  const p=Object.fromEntries(zone.formatToParts(t).map(x=>[x.type,x.value]));
  const hour=Number(p.hour);
  return {date:p.year+'-'+p.month+'-'+p.day,period:hour<5?'dini hari':hour<11?'pagi':hour<15?'siang':hour<18?'sore':'malam'};
}
const dayMs=86400000;
export function routine(rows,now){
  const today=stamp(now),cut=stamp(now-27*dayMs).date;
  const bins=new Map();
  for(const x of rows){
    if(x.at>now||now-x.at>28*dayMs||x.kind==='visit')continue;
    const {period,date}=stamp(x.at);
    if(date<cut)continue;
    const k=x.kind+period;
    if(!bins.has(k))bins.set(k,{kind:x.kind,period,days:new Set()});
    bins.get(k).days.add(date);
  }
  const top=[...bins.values()].filter(v=>v.days.size>=3).sort((a,b)=>
    Number(b.period===today.period)-Number(a.period===today.period)||b.days.size-a.days.size)[0];
  if(!top)return '';
  return labels[top.kind]+' · '+top.days.size+' hari di waktu '+top.period+' dalam 28 hari terakhir.';
}
export function due(x,today) {
  if(!x.annual)return x.date===today;
  const md=x.date.slice(5),year=Number(today.slice(0,4));
  const leap=new Date(Date.UTC(year,1,29)).getUTCMonth()===1;
  return today>=x.date && today.slice(5)===(md==='02-29'&&!leap?'02-28':md);
}
const moodMap={pet:'Nyaman',chat:'Nyaman',read:'Terharu',done:'Ikut bangga',wash:'Segar',feed:'Senang',play:'Riang',peek:'Riang',highfive:'Riang'};
export function sharedMood(rows,now){
  let last;
  for(const x of rows)if(moodMap[x.kind]&&x.at<=now&&(!last||x.at>last.at))last=x;
  if(last&&now-last.at<900000&&stamp(now).date===stamp(last.at).date)return moodMap[last.kind];
  // Setelah reaksi singkat, gabungkan beberapa jenis kegiatan sejak tengah malam WIB.
  const start=Math.floor((now+7*3600000)/dayMs)*dayMs-7*3600000;
  const today=new Set(rows.filter(x=>x.at>=start&&x.at<=now&&moodMap[x.kind]).map(x=>x.kind));
  if(today.has('done')&&today.has('read'))return 'Bangga dan terharu';
  if(today.has('play')&&today.has('feed')&&today.has('pet'))return 'Bahagia';
  if(today.has('wash')&&today.has('pet'))return 'Rileks';
  return '';
}

export function mountPersonal(room,notify){
  const el=id=>document.getElementById(id);
  const make=(type,text)=>{const n=document.createElement(type);n.textContent=text;return n};
  const form=el('day-form'), album=el('album'), days=el('days'), date=el('special-date');
  const fmt=new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Jakarta'});
  let latest,previous='',greeted='',editing='',limit=12;
  function change(kind,seed){
    if(!room.record(kind,seed))return false;
    render(room.view());return true;
  }
  function reset(){form.reset();editing='';el('cancel-day').hidden=true;el('day-save').textContent='Simpan hari spesial'}
  function render(state){
    latest=state;
    const today=stamp(Date.now()).date;
    const current=JSON.stringify([today,state.album,state.days,state.birthday,limit,el('stars').checked]);
    if(current===previous)return;
    previous=current;
    const text=routine(state.album,Date.now());
    el('routine').textContent=text||'Mimi mengingat kebiasaan setelah kegiatan yang sama di waktu serupa pada tiga hari berbeda.';
    const rows=state.album.filter(x=>!el('stars').checked||x.pin);
    rows.sort((a,b)=>b.at-a.at);
    album.replaceChildren();
    let previousDate='';
    for(const x of rows.slice(0,limit)){
      const row=make('li',''),label=labels[x.kind]+(x.place?' · '+places[x.place]:'');
      const star=make('button','');
      const ns='http://www.w3.org/2000/svg',icon=document.createElementNS(ns,'svg');
      icon.setAttribute('viewBox','0 0 24 24');
      icon.setAttribute('aria-hidden','true');
      const path=document.createElementNS(ns,'path');
      path.setAttribute('d','M12 3 15 9 21.5 10 16.8 14.6 18 21 12 18 6 21 7.2 14.6 2.5 10 9 9Z');
      icon.append(path);star.append(icon);
      star.setAttribute('aria-label','Favorit · '+label);
      star.setAttribute('aria-pressed',String(!!x.pin));
      star.onclick=()=>change('pin',{target:x.id,on:!x.pin});
      const desc=make('span',label);
      const date=stamp(x.at).date;
      if(date!==previousDate){
        const day=make('strong',date===today?'Hari ini':new Date(x.at).toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Jakarta'}));
        day.className='memory-day';
        desc.prepend(day);
        previousDate=date;
      }
      desc.append(make('small',fmt.format(x.at)+' WIB'));
      row.append(desc,star);album.append(row);
    }
    el('older').hidden=rows.length<=limit;
    if(!rows.length)album.append(make('li',el('stars').checked?'Belum ada favorit.':'Belum ada kenangan. Coba elus Mimi.'));
    days.replaceChildren();
    const messages=[];
    const bday=!!state.birthday&&due({date:'2000-'+state.birthday,annual:true},today);
    if(bday)messages.push('Selamat ulang tahun, Iqlima! Mimi ikut merayakan ♡');
    for(const x of state.days){
      if(due(x,today))messages.push(x.greeting);
      const row=make('li',''),desc=make('span',x.title);
      desc.append(make('small',x.date.split('-').reverse().join('/')+(x.annual?' · Tahunan':'')));
      const edit=make('button','Ubah'),del=make('button','Hapus');
      edit.onclick=()=>{
        editing=x.target;date.value=x.date;el('day-name').value=x.title;
        el('day-message').value=x.greeting;el('annual').checked=x.annual;
        el('cancel-day').hidden=false;el('day-save').textContent='Simpan perubahan';el('day-name').focus();
      };
      del.onclick=()=>{if(confirm('Hapus hari spesial ini di semua perangkat?')&&change('dayRemove',{target:x.target})&&editing===x.target)reset()};
      row.append(desc,edit,del);days.append(row);
    }
    el('special-today').textContent=messages.join('\n');
    el('special-today').hidden=!messages.length;
    const welcome=messages[0]||text;
    notify({bday,hello:welcome&&greeted!==today?welcome:''});
    if(welcome)greeted=today;
  }
  el('stars').onchange=()=>{limit=12;render(latest)};
  el('older').onclick=()=>{limit+=24;render(latest)};
  el('cancel-day').onclick=reset;
  form.onsubmit=e=>{
    e.preventDefault();
    const title=el('day-name').value.trim(),greeting=el('day-message').value.trim();
    if(!title||!greeting){el('day-error').textContent='Isi nama dan ucapan dulu, ya.';return}
    if(editing&&!latest.days.some(x=>x.target===editing)){
      el('day-error').textContent='Hari ini sudah dihapus di perangkat lain. Batalkan untuk membuat yang baru.';return;
    }
    if(change(editing?'dayEdit':'dayAdd',{target:editing,title,greeting,date:date.value,annual:el('annual').checked})){
      reset();el('day-error').textContent='';
    }
  };
  el('room-now').onclick=()=>room.sync();
  setInterval(()=>{if(latest&&!document.hidden)render(latest)},30000);
  return render;
}
