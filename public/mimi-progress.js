import {collect,specialKinds} from './mimi-personal.js?v=3';
import { arrive, applyBond, readLife, lifeKey } from './mimi-life.js';

const read = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
};
const numeric = n => Number.isSafeInteger(n) && n >= 0 ? n : 0;
export function blank() {
  return { life:readLife(null), care:{lastMeal:0,bites:0,washed:0}, hearts:0, album:[], days:[], recent:[], sound:true };
}

// Rekonstruksi menurut urutan server yang sama di semua perangkat.
export function advance(state, event) {
  const {kind,at,seed} = event;
  const {care,life} = state;
  if(collect(state,event))return;
  if (kind==='import' && seed) {
    const old=readLife({getItem:()=>JSON.stringify(seed.life)});
    state.hearts=Math.max(state.hearts,numeric(seed.hearts));
    if (old.lastSeen>life.lastSeen) state.life=old;
    if (numeric(seed.care?.lastMeal)>care.lastMeal) {
      care.lastMeal=seed.care.lastMeal;
      care.bites=Math.min(3,numeric(seed.care.bites));
    }
    care.washed=Math.max(care.washed,numeric(seed.care?.washed));
    if (!state.soundAt && typeof seed.sound==='boolean') state.sound=seed.sound;
    return;
  }
  if (kind==='soundOn'||kind==='soundOff') {
    if (at >= (state.soundAt||0)) {state.sound=kind==='soundOn';state.soundAt=at;}
    return;
  }
  if (kind==='dark'||kind==='light') {
    if (at >= (state.themeAt||0)) {state.theme=kind;state.themeAt=at;}
    return;
  }
  if (kind==='feed' && at>=care.lastMeal) {
    care.bites=at-care.lastMeal>=1800000?1:Math.min(3,care.bites+1);
    care.lastMeal=at;
  }
  if (kind==='wash') care.washed=Math.max(care.washed,at);
  if (['play','feed','wash','chat'].includes(kind)) state.hearts++;
  const time=Math.max(life.lastSeen,at);
  state.life=arrive(life,time);
  applyBond(state.life,kind,time);
  state.recent.unshift({kind,at});
  state.recent.length=Math.min(20,state.recent.length);
}

async function post(path,data,token) {
  const headers={'Content-Type':'application/json','X-Mimi':'1'};
  if(token)headers.Authorization='Bearer '+token;
  const r=await fetch('/v1/room/'+path,{method:'POST',headers,body:JSON.stringify(data),
    credentials:path==='sync'?'same-origin':'omit',signal:AbortSignal.timeout(30000)});
  if(!r.ok)throw Error(String(r.status));
  return r.json();
}

export async function connectRoom() {
  const ticket=new URLSearchParams(location.hash.slice(1)).get('room');
  const status=document.getElementById('room-status');
  const message=text=>{status.textContent=text;};
  const snapshot=localStorage.getItem('mimi-spaces-v1');
  let owner=read('mimi-spaces-v1',{})?.active;
  if(!snapshot)owner=read('titip-mimi-sync-v1',{})?.user?.id;
  let key;
  if(ticket){
    history.replaceState(null,'',location.pathname+'?app=1');
    sessionStorage.removeItem('room-pass');
    const session=await post('enter',{ticket});
    sessionStorage.setItem('room-pass',JSON.stringify(session));
  }
  const mobile=new URLSearchParams(location.search).has('app');
  if(mobile){
    ({owner,key}=JSON.parse(sessionStorage.getItem('room-pass')||'{}'));
    if(!owner||!key)throw Error('401');
    document.querySelector('header a').hidden=true;
  } else {
    addEventListener('storage',e=>{if(!e.key||e.key==='mimi-spaces-v1'||e.key==='titip-mimi-session')location.reload();});
  }
  if(!owner){message('Tersimpan di browser ini');return null;}
  const prefix='room-v2:'+owner+':', queue=prefix+'pending:';
  // Replay from the server once. Old checkpoints omitted event IDs. Keep unsent events.
  const extra=prefix+'personal-pending:', checkpointKey=prefix+'personal-cache-v1';
  const legacy=read('mimi-room-hearts-v2',0);
  const importButton=document.getElementById('room-import');
  importButton.hidden=Boolean(localStorage.getItem('room-imported-v2'))||
    !(legacy||read('mimi-care-v1',null)||read(lifeKey,null));
  const pending=()=>Object.keys(localStorage).filter(k=>k.startsWith(queue)||k.startsWith(extra))
    .map(k=>read(k,null)).filter(Boolean).sort((a,b)=>a.at-b.at);
  const entryId=crypto.randomUUID();
  let busy=false, changed=false, retry=false, apply, timer, entering=true, previousVisit;
  let cache=read(checkpointKey,{cursor:0,state:blank()});
  function view(){
    const state=structuredClone(cache.state);
    for(const event of pending())advance(state,event);
    state.lastActivity=state.life.lastSeen;
    state.life=arrive(state.life);
    return state;
  }
  function record(kind,seed){
    try {
      const event={id:crypto.randomUUID(),at:Date.now(),kind,seed};
      if(kind==='dayAdd')event.seed={...seed,target:event.id};
      localStorage.setItem((specialKinds.has(kind)?extra:queue)+event.id,JSON.stringify(event));
      message('Menyimpan…');
      changed=true;
      clearTimeout(timer);timer=setTimeout(sync,250);
      return true;
    }catch{message('Penyimpanan penuh. Progres belum tersimpan.');return false;}
  }
  function ack(event){
    localStorage.removeItem((specialKinds.has(event.kind)?extra:queue)+event.id);
  }
  async function sync(){
    if(busy){retry=true;return;}
    busy=true;
    let personal=false;
    try{
      do {
        changed=false;
        const events=pending().slice(0,50);
        if(!mobile&&snapshot!==localStorage.getItem('mimi-spaces-v1'))return;
        const res=await post(mobile?'mobile':'sync',{owner,key,events,since:cache.cursor,personal:1,entering,entryId:entering?entryId:undefined},
          mobile?null:localStorage.getItem('titip-mimi-session'));
        if(res.owner!==owner||!Array.isArray(res.events))throw Error('401');
        if(!mobile&&snapshot!==localStorage.getItem('mimi-spaces-v1'))return;
        if(!Number.isSafeInteger(res.cursor)||res.cursor<cache.cursor||(res.more&&res.cursor===cache.cursor))throw Error('cursor');
        personal=res.personal===1;
        if(entering){previousVisit=res.previousVisit||0;entering=false;}
        const next=structuredClone(cache.state);
        if(personal)next.birthday=res.birthday;
        for(const event of res.events)advance(next,event);
        // Simpan checkpoint lebih dulu. Replay setelah tab ditutup tidak menghitung dua kali.
        const checkpoint={cursor:res.cursor,state:next};
        localStorage.setItem(checkpointKey,JSON.stringify(checkpoint));
        cache=checkpoint;
        for(const event of res.events)ack(event);
        if(!res.more)for(const event of events)ack(event);
        changed=changed||res.more||pending().length>0;
      }while(changed);
      // pageshow bisa selesai sebelum renderer siap. Simpan sapaan untuk start().
      if(apply){apply(view(),previousVisit);previousVisit=undefined;}
      message(personal?'Tersinkron ke akun · '+new Date().toLocaleTimeString('id-ID'):'Progres dasar tersinkron. Server perlu diperbarui untuk fitur personal.');
    }catch(error){
      message(error.message==='401'?'Sesi berakhir. Buka lagi dari akunmu.':'Belum sinkron. Mimi akan mencoba lagi.');
    }finally{
      busy=false;
      if(retry){retry=false;setTimeout(sync,200);}
    }
  }
  importButton.onclick=()=>{
    if(localStorage.getItem('room-imported-v2')||!confirm('Gabungkan progres lama browser ini ke akun yang sedang masuk? Jumlah hati tertinggi dan perawatan terbaru akan dipakai.'))return;
    if(record('import',{life:readLife(localStorage),care:read('mimi-care-v1',{}),hearts:legacy,sound:localStorage.getItem('mimi-sound-v1')!=='off'})){
      localStorage.setItem('room-imported-v2','1');importButton.hidden=true;apply?.(view());
    }
  };
  addEventListener('online',sync);
  addEventListener('pageshow',sync);
  addEventListener('focus',sync);
  document.addEventListener('visibilitychange',sync);
  setInterval(()=>{if(!document.hidden)void sync();},20000);
  return {record,view,sync,start(fn){apply=fn;fn(view(),previousVisit);previousVisit=undefined;void sync();}};
}
