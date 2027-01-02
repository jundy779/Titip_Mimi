const places = 'mimi-places-v1', options = 'mimi-nearby-local';
const skyNames = {clear:'Cerah',rain:'Hujan',cloud:'Berawan',snow:'Salju'};
const labels = {
  umbrella:'Ingatkan bawa payung', sky:'Suasana Kamar mengikuti cuaca',
  home:'Sambut saat pulang', agenda:'Ingatkan agenda di dekat sini',
};
const norm = s => typeof s === 'string' ? s.trim().toLowerCase() : '';
const precise = p => Number.isFinite(p?.accuracy) && p.accuracy >= 0 && p.accuracy <= 120;
export function metres(fix,pin) {
  const rad = Math.PI / 180, a = fix.lat*rad, b = pin.lat/1000*rad;
  const h = Math.sin((a-b)/2)**2 + Math.cos(a)*Math.cos(b)*Math.sin((fix.lng-pin.lng/1000)*rad/2)**2;
  return 12742000*Math.asin(Math.sqrt(Math.min(1,h)));
}
export function proximity(fix,pins,away) {
  const near = new Set();
  let welcome = false;
  if (precise(fix)) for (const pin of pins) {
    const distance = metres(fix,pin), name = norm(pin.name);
    if (distance <= 250) near.add(name);
    if (name !== 'rumah') continue;
    const tag = pin.lat+','+pin.lng;
    if (distance >= 500) away = tag;
    else if (distance <= 250) { welcome = away === tag; away = null; }
  }
  return {near,away,welcome};
}
export function nearbyAgenda(items,near,day,now) {
  return items.filter(e => (!e.kind || e.kind === 'agenda') && !e.done && e.time?.startsWith(day) &&
    !(e.snoozeUntil > now) && near.has(norm(e.place))).sort((a,b)=>a.time.localeCompare(b.time));
}
export function forecast(data) {
  const c = data?.current?.weather_code;
  const sky = [0,1].includes(c) ? 'clear' : [2,3,45,48].includes(c) ? 'cloud' :
    [51,53,55,56,57,61,63,65,66,67,80,81,82,95,96,99].includes(c) ? 'rain' :
    [71,73,75,77,85,86].includes(c) ? 'snow' : null;
  if (!sky) throw Error('Cuaca belum tersedia');
  const wet = sky === 'rain' || data.hourly.precipitation_probability.slice(0,4)
    .some(n=>Number.isFinite(n) && n >= 60 && n <= 100);
  return {sky,wet};
}
export function weatherUrl(p) {
  const params = new URLSearchParams({latitude:p.lat.toFixed(1),longitude:p.lng.toFixed(1),
    current:'weather_code',hourly:'precipitation_probability',forecast_hours:'4'});
  return 'https://api.open-meteo.com/v1/forecast?'+params;
}
function locate() {
  return new Promise(resolve=>{
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(({coords:p})=>resolve({lat:p.latitude,lng:p.longitude,accuracy:p.accuracy}),
      ()=>resolve(null), {enableHighAccuracy:true,timeout:15000,maximumAge:60000});
  });
}
function node(tag,text) {
  const n=document.createElement(tag);
  if (text) n.textContent=text;
  return n;
}
function button(text,fn) {
  const b=node('button',text);
  b.type='button'; b.onclick=fn;
  return b;
}

export function createNearby({storage,sync,items,day,detail}) {
  const read = key => { try { return JSON.parse(storage.getItem(key)) || {}; } catch { return {}; } };
  const ready = () => !!(sync.state.user && sync.state.migrated && storage);
  const allowed = () => ready() && !document.hidden && !document.documentElement.hasAttribute('data-locked');
  const scope = () => JSON.stringify([sync.state.user?.id,read(options),read(places).at]);
  let last = 0, turn, busy = false, note = '', weather = '', near = new Set();
  const box = () => document.querySelector('#page [data-nearby-today]');
  function render() {
    const root = box();
    if (!root) return;
    root.hidden=true;
    root.replaceChildren();
    if (!ready() || scope() !== turn) return;
    if (note) root.append(node('p',note));
    if (weather) {
      const p=node('p',weather+' '), a=node('a','Open-Meteo');
      a.href='https://open-meteo.com/'; a.target='_blank'; a.rel='noreferrer';
      p.append(a); root.append(p);
    }
    for (const item of nearbyAgenda(items(),near,day(),Date.now())) {
      root.append(button('Dekat '+item.place+' · '+item.title,()=>detail(item)));
    }
    if (busy) root.append(node('small','Mimi sedang cek sekitar…'));
    if (!root.childElementCount) return;
    root.hidden=false;
    if (!busy) root.append(button('Cek lagi',()=>check(true)));
  }
  async function check(force=false) {
    if (busy || !box() || !allowed() || document.querySelector('dialog[open]')) return;
    const opts=read(options);
    if (!Object.keys(labels).some(k=>opts[k]===true)) return;
    if (!force && scope()===turn && Date.now()-last<300000) { render(); return; }
    turn=scope(); last=Date.now(); busy=true; note=weather=''; near=new Set(); render();
    const valid = () => allowed() && box() && turn===scope();
    try {
      const fix=await locate();
      if (!valid()) return;
      if (!fix) { note='Lokasi belum terbaca. Cek izin lokasi browser.'; return; }
      if (opts.home || opts.agenda) {
        if (!precise(fix)) note='Lokasi masih terlalu luas untuk mengenali tempat.';
        else {
          const state=proximity(fix,read(places).pins||[],storage.getItem('mimi-away'));
          if (opts.agenda) near=state.near;
          if (opts.home) {
            if (state.away) storage.setItem('mimi-away',state.away);
            else storage.removeItem('mimi-away');
            if (state.welcome) note='Selamat pulang, Qia. Taruh tas dulu, Mimi temani istirahat, ya.';
          }
        }
      }
      if (opts.sky || opts.umbrella) {
        try {
          const res=await fetch(weatherUrl(fix),{credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',signal:AbortSignal.timeout(8000)});
          if (!res.ok) throw Error();
          const {sky,wet}=forecast(await res.json());
          if (!valid()) return;
          weather=skyNames[sky]+' di sekitarmu.';
          if (wet && opts.umbrella) weather+=' Kalau mau keluar, bawa payung ya, Qia.';
          if (opts.sky) storage.setItem('mimi-sky',JSON.stringify({sky,at:Date.now()}));
        } catch { weather='Cuaca belum tersedia. Coba lagi nanti.'; }
      }
    } catch { note='Lokasi belum tersedia. Coba lagi nanti.'; }
    finally { busy=false; if (!valid()) last=0; render(); }
  }
  function settings(root) {
    if (!ready()) { root.textContent='Masuk dan aktifkan sinkron di Profil dulu, ya.'; return; }
    const status=node('p'), name=node('input'), list=node('div');
    status.setAttribute('role','status');
    const pins=()=>read(places).pins||[];
    const perform=async fn=>{
      const controls=root.querySelectorAll('button,input');
      controls.forEach(n=>n.disabled=true);
      status.textContent='Sebentar, ya…';
      try { await fn(); last=0; }
      catch { status.textContent='Perubahan belum tersimpan. Coba lagi.'; }
      finally {
        controls.forEach(n=>n.disabled=false);
        for (const c of root.querySelectorAll('[data-option]')) c.checked=!!read(options)[c.dataset.option];
      }
    };
    root.append(node('p','Mimi cek lokasi saat kamu mengaktifkan fitur, menandai tempat dan membuka Hari Ini. Selama halaman itu terlihat, Mimi cek lagi tiap 5 menit. Cuaca memakai Open-Meteo dengan koordinat dibulatkan ke 0,1°. Pilihan ini khusus browser ini.'));
    for (const [key,text] of Object.entries(labels)) {
      const label=node('label'), field=node('input');
      field.type='checkbox'; field.checked=!!read(options)[key]; field.dataset.option=key;
      field.onchange=()=>perform(async()=>{
        const on=field.checked;
        if (on && !await locate()) { status.textContent='Periksa izin lokasi browser lalu coba lagi.'; return; }
        if (!allowed() || !root.closest('dialog[open]')) return;
        storage.setItem(options,JSON.stringify({...read(options),[key]:on}));
        if (key==='sky' && !on) storage.removeItem('mimi-sky');
        if (key==='home') storage.removeItem('mimi-away');
        status.textContent=on?'Aktif. Buka Hari Ini untuk melihat hasilnya.':'Dinonaktifkan di browser ini.';
      });
      label.append(field,text); root.append(label);
    }
    function showPins() {
      list.replaceChildren();
      for (const p of pins()) {
        const row=node('div'), remove=button('Hapus',()=>save(p.name,true));
        remove.setAttribute('aria-label','Hapus '+p.name);
        row.append(node('span',p.name),remove); list.append(row);
      }
    }
    function save(label,remove=false) {
      if (!label) { status.textContent='Isi nama tempat dulu.'; name.focus(); return; }
      return perform(async()=>{
        const fix=remove?null:await locate();
        if (!allowed() || !root.closest('dialog[open]')) return;
        const next=pins().filter(p=>norm(p.name)!==norm(label));
        if (!remove) {
          if (!precise(fix)) { status.textContent='Butuh lokasi akurat. Cek GPS dan izin browser.'; return; }
          if (next.length>=12) { status.textContent='Maksimal 12 tempat. Hapus satu dulu.'; return; }
          next.push({name:label,lat:Math.round(fix.lat*1000),lng:Math.round(fix.lng*1000)});
        }
        storage.setItem(places,JSON.stringify({at:Date.now(),pins:next}));
        if (norm(label)==='rumah') storage.removeItem('mimi-away');
        name.value=''; showPins(); sync.schedule();
        status.textContent=remove?'Dihapus di browser. Menunggu sinkron.':'Tersimpan di browser. Menunggu sinkron.';
      });
    }
    name.placeholder='Rumah atau Kantor'; name.maxLength=60; name.setAttribute('aria-label','Nama tempat');
    root.append(node('h3','Tempatku'),node('p','Tandai saat ada di sana. Pakai “Rumah” untuk sambutan atau nama yang sama dengan kolom Tempat di Agenda. Radius sekitar 250 m. Nama dan titik yang dibulatkan ke 0,001° ikut sinkron ke akunmu. Nama yang sama mengganti titik lama.'),
      name,button('Tandai di sini',()=>save(name.value.trim())),status,list);
    showPins();
    root.closest('dialog').addEventListener('focusin',()=>{ if (!list.contains(document.activeElement) && list.childElementCount!==pins().length) showPins(); });
  }
  document.addEventListener('visibilitychange',()=>{if(!document.hidden) void check()});
  document.addEventListener('mimi-unlocked',()=>void check());
  window.addEventListener('storage',()=>{if(box() && scope()!==turn){render();void check()}});
  setInterval(()=>{if(Date.now()-last>=300000) void check()},30000);
  return {settings,today:()=>{render();void check()}};
}
