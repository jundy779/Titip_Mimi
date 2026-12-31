// One opt-in foreground session. No cookies, network, account data or persistent storage.
const duration=900000;
export function trial(){
  const windows=[60000,300000,600000].map(start=>({start,count:0}));
  let first,last,count=0;
  return function frame(now){
    if(first===undefined)first=now;
    if(last!==undefined&&now-last>5000)return {error:'Animasi sempat berhenti. Ulangi saat HP siap.'};
    last=now;
    const elapsed=now-first;
    for(const w of windows)if(elapsed>=w.start&&elapsed<w.start+15000)w.count++;
    if(elapsed>=duration)return {fps:(count*1000/elapsed).toFixed(1),samples:windows.map(w=>(w.count/15).toFixed(1))};
    count++;
    return {remaining:Math.ceil((duration-elapsed)/1000)};
  };
}
function level(b){
  return b&&Number.isFinite(b.level)&&b.level>=0&&b.level<=1?Math.round(b.level*100):null;
}
export function batteryLabel(before,after,charging){
  if(charging)return 'Daya tersambung. Ulangi tanpa mengisi daya.';
  if(before===null||after===null)return 'Baterai tidak terbaca. Catat angka HP secara manual.';
  if(after>before)return 'Baterai naik. Ulangi pengukuran.';
  return 'Baterai HP '+before+'% ke '+after+'% ('+(before-after)+' poin).';
}
export function startTrial(canvas,saver,measure){
  const el=id=>document.getElementById(id);
  const run=el('trial-run'),notice=el('trial-note'),badge=el('trial-clock');
  const mode=saver.checked, label=mode?'Hemat daya':'Normal', renderer=canvas.dataset.renderer;
  if(document.hidden||!renderer||renderer==='static'){
    notice.textContent='Tunggu tampilan 3D siap dulu.';return null;
  }
  let active=true,battery=null,before=null,charging=false,lastSecond=-1,started=false,watchdog;
  const reading=trial();
  const plugged=()=>{if(battery?.charging!==false)charging=true};
  function stop(message){
    if(!active)return;
    active=false;
    clearTimeout(watchdog);
    battery?.removeEventListener('chargingchange',plugged);
    document.removeEventListener('visibilitychange',hide);
    window.removeEventListener('pagehide',cancel);
    observer?.disconnect();
    saver.disabled=measure.disabled=false;
    run.textContent='Mulai uji 15 menit';run.disabled=false;
    badge.hidden=true;
    notice.textContent=message;
    el('meter').open=true;
    if(!document.hidden)notice.scrollIntoView({block:'center'});
  }
  function hide(){if(document.hidden)cancel()}
  function cancel(){stop('Uji terhenti. Biarkan Kamar Mimi terlihat selama 15 menit penuh.')}
  const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(([entry])=>{
    if(started&&!entry.isIntersecting)cancel();
  }):null;
  function begin(b){
    if(!active||started)return;
    started=true;
    clearTimeout(watchdog);
    battery=b;before=level(b);
    if(b){plugged();b.addEventListener('chargingchange',plugged)}
    observer?.observe(canvas);
    watchdog=setTimeout(cancel,duration+10000);
  }
  saver.disabled=measure.disabled=true;
  run.disabled=false;run.textContent='Batalkan uji';
  badge.hidden=false;badge.textContent='Menyiapkan uji…';
  notice.textContent='Uji berjalan. Catat baterai HP jika tidak terbaca otomatis.';
  document.addEventListener('visibilitychange',hide);
  window.addEventListener('pagehide',cancel);
  canvas.scrollIntoView({block:'center',behavior:'instant'});
  watchdog=setTimeout(()=>begin(null),1800);
  if(navigator.getBattery)Promise.resolve().then(()=>navigator.getBattery()).then(begin,()=>begin(null));
  else begin(null);
  return {
    cancel,
    get active(){return active},
    frame(now){
      if(!active||!started)return;
      if(document.hidden||saver.checked!==mode||canvas.dataset.renderer!==renderer)return cancel();
      const value=reading(now);
      if(value.error)return stop(value.error);
      if(value.fps){
        if(battery)plugged();
        const summary=label+' · '+renderer.toUpperCase()+' · 15 menit · '+value.fps+' FPS rata-rata. Sampel 15 detik pada menit 1, 5, 10 (FPS) '+value.samples.join(' / ')+'. '+batteryLabel(before,level(battery),charging);
        el(mode?'trial-low':'trial-normal').textContent=summary;
        return stop('Selesai. Hasil terakhir setiap mode tersedia sampai halaman ditutup.');
      }
      if(value.remaining===lastSecond)return;
      lastSecond=value.remaining;
      const clock=Math.floor(lastSecond/60)+':'+String(lastSecond%60).padStart(2,'0');
      badge.textContent=(windowsActive(lastSecond)?'Gerakkan Mimi':'Uji '+label)+' · '+clock;
    }
  };
}
function windowsActive(left){return [840,600,300].some(start=>left<=start&&left>start-15)}
