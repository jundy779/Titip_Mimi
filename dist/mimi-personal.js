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
function pattern(rows,now){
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
  return top;
}
export function routine(rows,now){
  const top=pattern(rows,now);
  if(!top)return '';
  return labels[top.kind]+' · '+top.days.size+' hari di waktu '+top.period+' dalam 28 hari terakhir.';
}
const suggestions={
  pet:['Elus Mimi','pet','Biasanya jam segini kamu suka elus pipi Mimi.'],
  chat:['Ngobrol','chat','Jam segini biasanya kita ngobrol. Ada cerita apa?'],
  feed:['Ke dapur','feed','Biasanya kita mampir ke dapur jam segini.'],
  wash:['Mandi','wash','Biasanya kita main busa jam segini.'],
  play:['Main benang','play','Benangnya sudah Mimi siapkan. Main lagi, yuk?'],
  highfive:['Tos Mimi','five','Waktunya tos seperti biasa?'],
  peek:['Cilukba','peek','Mau main cilukba seperti biasanya?']
};
export function suggestion(rows,now){
  const best=pattern(rows.filter(x=>Object.hasOwn(suggestions,x.kind)),now);
  if(!best||best.period!==stamp(now).period)return null;
  if(rows.some(x=>x.kind===best.kind&&x.at<=now&&now-x.at<3600000))return null;
  return suggestions[best.kind];
}
export function returnGreeting(last,now,rows=[],home=false){
  const hours=last>0?(now-last)/3600000:0;
  if(!home&&hours>=72)return 'Iqlima! Mimi kangen. Sini, pipi Mimi sudah siap dielus ♡';
  if(!home&&hours>=24)return 'Senang ketemu lagi, Iqlima! Tos kecil dulu, yuk.';
  const done=rows.some(x=>x.kind==='done'&&x.at<=now&&now-x.at<3*3600000);
  if((home||hours>=2)&&done)return 'Selamat datang, Iqlima. Tadi ada yang kamu selesaikan. Mimi ikut bangga ♡';
  if(!home)return '';
  return ['malam','dini hari'].includes(stamp(now).period)?
    'Selamat pulang, Iqlima. Taruh tas dulu, ya. Mimi temani sampai ngantuk.':
    'Selamat pulang, Iqlima! Minum dulu, yuk. Mimi geser sedikit buat kamu ♡';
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

export function mountPersonal(room,notify,revisit){
  const el=id=>document.getElementById(id);
  const make=(type,text)=>{const n=document.createElement(type);n.textContent=text;return n};
  const form=el('day-form'), album=el('album'), days=el('days'), date=el('special-date');
  const filter=el('memory-kind'), dateFilter=el('memory-date');
  for(const [key,label] of Object.entries(labels)){
    const option=make('option',label);option.value=key;filter.append(option);
  }
  const fmt=new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Jakarta'});
  let latest,previous='',minute=-1,greeted='',editing='',limit=12;
  function change(kind,seed){
    if(!room.record(kind,seed))return false;
    render(room.view());return true;
  }
  function reset(){form.reset();editing='';el('cancel-day').hidden=true;el('day-save').textContent='Simpan hari spesial'}
  function render(state){
    latest=state;
    const today=stamp(Date.now()).date;
    const now=Date.now(),tick=Math.floor(now/60000);
    const current=JSON.stringify([today,state.album,state.days,state.birthday,limit,el('stars').checked,filter.value,dateFilter.value]);
    if(current===previous&&minute===tick)return;
    minute=tick;
    const text=routine(state.album,Date.now());
    el('routine').textContent=text||'Mimi mengingat kebiasaan setelah kegiatan yang sama di waktu serupa pada tiga hari berbeda.';
    const offer=suggestion(state.album,Date.now());
    const invite=el('routine-play');
    invite.hidden=!offer;
    if(offer){invite.textContent=offer[0];invite.onclick=()=>revisit(offer[1]);}
    // Saat ajakan berubah, jaga fokus tombol album dan hari spesial.
    if(current===previous){
      if(offer&&greeted!==today&&el('special-today').hidden){
        notify({bday:false,hello:offer[2]});greeted=today;
      }
      return;
    }
    previous=current;
    const rows=state.album.filter(x=>(!el('stars').checked||x.pin)&&(!filter.value||x.kind===filter.value)&&(!dateFilter.value||stamp(x.at).date===dateFilter.value));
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
      row.append(desc);
      const action=x.place||suggestions[x.kind]?.[1];
      if(action){
        const again=make('button',x.place?'Kunjungi':'Ulangi');
        again.className='revisit';
        again.setAttribute('aria-label',again.textContent+' · '+label);
        again.onclick=()=>revisit(action);
        row.append(again);
      }
      row.append(star);album.append(row);
    }
    el('older').hidden=rows.length<=limit;
    el('memory-count').textContent=rows.length+' kenangan';
    if(!rows.length)album.append(make('li',filter.value||dateFilter.value?'Tidak ada kenangan yang cocok.':el('stars').checked?'Belum ada favorit.':'Belum ada kenangan. Coba elus Mimi.'));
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
    const welcome=messages[0]||(offer?offer[2]:'');
    notify({bday,hello:welcome&&greeted!==today?welcome:''});
    if(welcome)greeted=today;
  }
  el('memory-reset').onclick=()=>{filter.value=dateFilter.value='';el('stars').checked=false;limit=12;render(latest)};
  filter.onchange=dateFilter.onchange=el('stars').onchange=()=>{limit=12;render(latest)};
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
