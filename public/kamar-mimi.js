import {mountPersonal,sharedMood,returnGreeting} from './mimi-personal.js?v=3';
import {gardenWalk,locations} from './mimi-garden.js?v=taman3';
import {careMotion} from './mimi-care.js?v=taman2';
import {connectRoom} from './mimi-progress.js?v=personal3';
import {makeScene} from './mimi-scene.js?v=mimi21';
import {yarnGame} from './mimi-yarn.js?v=taman2';
import {createLife,idleLines,moods} from './mimi-life.js?v=taman2';
import {makeVoice} from './mimi-sound.js?v=mimi19';
const el=id=>document.getElementById(id),canvas=document.querySelector('canvas');
const entryParams=new URLSearchParams(location.hash.slice(1));
let room;
try { room=await connectRoom(); }
catch {
  el('room-status').textContent='Koneksi akun terputus. Tutup kamar dan buka lagi dari Profil.';
  document.querySelector('.room').hidden=true;
  document.querySelector('.panel').hidden=true;
  throw Error('Kamar belum tersambung');
}
// Kamar cukup tahu kondisi langit. Tidak perlu akses GPS atau titik tersimpan.
function applySky() {
  let sky;
  try {
    if (entryParams.has('room')) sky=entryParams.get('sky');
    else if (!new URLSearchParams(location.search).has('app')) {
      const spaces=JSON.parse(localStorage.getItem('mimi-spaces-v1'));
      const index=spaces ? spaces.owners.indexOf(spaces.active) : 0;
      const prefix=index>0?'mimi-space:'+index+':':'';
      const read=k=>JSON.parse(localStorage.getItem(prefix+k));
      if (index>=0 && read('titip-mimi-sync-v1')?.user && read('mimi-nearby-local')?.sky) {
        const cache=read('mimi-sky'), age=Date.now()-cache?.at;
        if (age>=0 && age<1800000) sky=cache.sky;
      }
    }
  } catch {}
  const view=document.querySelector('.room');
  if (['cloud','rain','clear','snow'].includes(sky)) view.dataset.sky=sky;
  else delete view.dataset.sky;
  const source=el('sky-source');
  if (source) source.hidden=!view.dataset.sky;
}
applySky();
addEventListener('storage',applySky);
let storage=null;
if(!room){try{storage=globalThis.localStorage;}catch{}}
let scene;
try{scene=await makeScene(canvas)}catch(error){console.warn('Kamar Mimi',error)}
el('fallback').hidden=!!scene;
const s={gait:0,stridePhase:0,tailPhase:0,impact:0,lookX:0,lookY:0,mode:'feed',catX:0,face:0,ballX:.9,ballY:.32,progress:0,drag:null,running:false,biting:false};
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const moves=el('show-moves');
const lines={
 perch:'Mimi mau naik ke sofa.',wander:'Mimi mau jalan-jalan sebentar.',
 dash:'Kejar Mimi kalau bisa!', sniff:'Hmm… ada bau apa, ya?',
 scratch:'Sebentar, kuping Mimi gatal.',stretch:'Huaaah… enaknya menggeliat.',
 prone:'Mimi selonjoran di sini, ya.',loaf:'Kaki Mimi sembunyi semua, hihi.',
 roll:'Lihat perut Mimi!',sleep:idleLines.sleep,side:'Mimi tidur miring dulu, ya…',
 sit:'Mimi duduk manis di sini.',ask:idleLines.ask
};
const modes={
 garden:['Ketuk lantai atau gunakan tombol panah. Coba dekati mawar, lentera, dan karpet.','Ajak berkeliling','Mau ke mana dulu?'],
 feed:['Seret biskuit ikan dari mangkuk ke mulut Mimi.','Suapi Mimi','Mimi mencium aroma ikan…'],
 wash:['Usap gelembung di bulu Mimi sampai bersih.','Usap bulu','Gelembungnya geli, hihi.'],
 chat:['Pilih cerita yang ingin kamu bagi dengan Mimi.','Pilih cerita','Sini, telinga Mimi siap.'],
 play:['Pegang benangnya, tarik pelan, lalu kibaskan. Coba buat Mimi meleset!','Kibaskan benang','Kuping Mimi mengarah ke benang…']
};
let hearts=0;
try{hearts=Math.max(0,Number(storage?.getItem('mimi-room-hearts-v2'))||0)}catch{}
el('score').textContent=hearts;
const life=createLife(storage),voice=makeVoice(storage);
function bond(kind){
  life.bond(kind);
  if(room?.record(kind))refreshRoom(room.view());
}
function reward(words,kind){el('speech').textContent=words;hearts++;el('score').textContent=hearts;try{storage?.setItem('mimi-room-hearts-v2',String(hearts))}catch{}if(kind)bond(kind)}
const soundButton=el('sound');
function showSound(){soundButton.setAttribute('aria-pressed',String(voice.enabled));soundButton.textContent=voice.enabled?'Suara nyala':'Suara mati'}
soundButton.onclick=()=>{voice.setEnabled(!voice.enabled);room?.record(voice.enabled?"soundOn":"soundOff");showSound();if(voice.enabled)voice.meow('happy')};
showSound();
let shownMood='',moodCheck=0,activityMood='',moodHistory=[];
function showMood(){
 const base=life.mood();
 const now=Date.now();
 if(now>=moodCheck){activityMood=sharedMood(moodHistory,now);moodCheck=now+1000;}
 const label=activityMood && base!=='ngantuk' && base!=='kenyang'
   ?activityMood:moods[base].label;
 if(label===shownMood)return;
 shownMood=label;
 el('mood').textContent='♡ '+label;
}
const stories=[
 ['Hari ini capek','Mimi geser sedikit, sini rebahan bareng.','Mau dielus','Prrr… Mimi temenin di sini.'],
 ['Ada kabar baik','Wah! Mimi sampai tegak kupingnya.','Rayakan bareng','Tos kecil dari Mimi buat kamu!'],
 ['Kangen Mimi','Mimi juga kangen. Mau duduk dekat?','Duduk bareng','Sini, tempat sebelah Mimi hangat.']
];
function options(items){el('choices').replaceChildren();for(const [label,go] of items){const b=document.createElement('button');b.textContent=label;b.onclick=go;el('choices').append(b)}}
function talk(){s.talkUntil=clock+.8;options(stories.map(([label,reply,next,end])=>[label,()=>{s.talkUntil=clock+1.35;el('speech').textContent=reply;options([[next,()=>{s.talkUntil=clock+.65;reward(end,'chat');voice.meow('soft');options([]);el('action').hidden=false;el('action').focus()}]]);el('choices').firstChild.focus()}]));el('action').hidden=true}
const say=words=>el('speech').textContent=words;
const yarn=yarnGame(s,say,()=>{reward('Kena! Mimi mendekap benangnya ♡','play');voice.meow('happy')});
function bubbleBath(){
 if(!s.soaking){select('wash');return}
 if(!s.bubbleBath||!s.foam.size){
   s.bubbleBath=true;
   s.foam=new Set([0,1,2,3,4,5]);
   el('action').textContent='Usap bulu';
   say('Usap enam gelembung di bulu Mimi.');
 }
}
function splash(){
 if(!s.soaking||clock-(s.splashAt??-10)<.38)return;
 s.splashAt=clock;
 voice.splash();
 say('Byur! Bebeknya ikut bergoyang.');
}
const garden=gardenWalk(s,spot=>{
 switch(spot?.action){
   case 'soak': splash();say('Hangat sekali… Mimi mau berendam sebentar.');return;
   case 'lap': voice.chirp();say('Satu putaran lagi? Mimi sudah keliling '+s.lap+' kali.');return;
   case 'eat': feed();return;
   case 'catch':
     if(s.swats===3){
       reward('Tiga kali! Kupu-kupunya terbang lagi.','play');
       voice.sparkle();
     }else{
       say('Hampir kena! '+s.swats+' dari 3. Ayo kejar lagi.');
       voice.chirp();
     }
     return;
 }
 if(spot){
   life.force(spot.habit);
   say(spot.text);
 }else say('Mimi sampai. Ke mana lagi?');
});
const gardenButton=document.querySelector('[data-mode="garden"]');
gardenButton.hidden=!scene;
gardenButton.parentNode.classList.toggle('with-garden',Boolean(scene));
const care=careMotion();
let lastRub=null,activePointer=null,strokeStart=null,petEnd=0;
let gesture='idle',gestureEnd=0,petSide=0;
function gestureState(next,duration=0){
 if(next==='reveal'||next==='highfive')hopTime=0;
 gesture=next;gestureEnd=duration?performance.now()+duration:0;
 el('peek').textContent=next==='hide'?'Buka mata!':'Cilukba';
 el('five').textContent=next==='offer'?'Sambut tos!':'Tos Mimi';
}
function react(next,duration,words){
 if(s.mode==='play'&&s.motion!=='rest')yarn.reset();
 gestureState(next,duration);say(words);
}
let lastBond=-Infinity;
function stroke(side=0){
 if(performance.now()-lastBond>1500){lastBond=performance.now();bond('pet')}
 petSide=side;
 petEnd=performance.now()+1550;
 react('pet',1550,'Prrr… Mimi nyender ke tanganmu.');
}
el('pet').onclick=()=>stroke(.5);
el('peek').onclick=()=>{
 if(gesture==='hide'){react('reveal',1050,'Baaa! Ketemu Iqlima ♡');bond('peek');voice.meow('happy')}
 else react('hide',0,'Mimi tutup mata. Kamu sembunyi di mana?');
};
el('five').onclick=()=>{
 if(gesture==='offer'){react('highfive',850,'Plak! Tos kecil buat kamu.');bond('highfive');voice.chirp()}
 else react('offer',0,'Tos, yuk! Sentuh kaki depan Mimi.');
};
let pet={lastMeal:0,bites:0,washed:0};
try{const old=JSON.parse(storage?.getItem('mimi-care-v1')||'{}');for(const k of Object.keys(pet))if(Number.isFinite(old[k]))pet[k]=old[k]}catch{}
function savePet(){try{storage?.setItem('mimi-care-v1',JSON.stringify(pet))}catch{}}
let locationRequest=0,exploreIdle=0;
function activity(kind){
 if(s.mode!=='garden')return;
 poke();gestureState('idle');
 if(kind==='out'){garden.go(0,.48);say('Mimi turun dulu, ya.');return}
 if(kind==='soak'&&s.soaking){splash();return}
 if(kind==='eat'&&(s.biting||full())){
   if(full())say('Mimi masih kenyang. Yuk, main dulu!');
   return;
 }
 if(kind==='catch'&&s.flutter)return;
 garden.interact(kind);
 say(({eat:'Ikan untuk Mimi? Nyam!',soak:'Mimi mau coba airnya.',catch:'Hap! Tunggu, kupu-kupu!',left:'Ke pohon kiri!',right:'Ke pohon kanan!'})[kind]);
}
function place(id){
 const {title,hint,hello}=locations[id];
 for(const key of Object.keys(locations))el(key).setAttribute('aria-pressed',String(key===id));
 el('place-name').textContent=title;
 document.querySelector('.room').setAttribute('aria-label',title);
 garden.relocate(id);
 exploreIdle=0;
 if(s.mode!=='garden')return;
 canvas.setAttribute('aria-label',title+'. Ketuk lantai atau tekan panah untuk mengarahkan Mimi.');
 life.poke();gestureState('idle');
 el('hint').textContent='Ketuk lantai atau gunakan panah. '+hint;
 say(hello);
 const visit=index=>()=>{poke();gestureState('idle');garden.visit(index)};
 options(({
   bedroom:[['Naik menara',visit(0)],['Tidur di kasur',visit(1)],['Turun ke karpet',visit(2)]],
   kitchen:[['Makan sendiri',()=>activity('eat')],['Suapi Mimi',()=>select('feed')]],
   bath:[['Berendam',()=>activity('soak')],['Main air',()=>activity('soak')],['Keluar bak',()=>activity('out')],['Mandikan Mimi',bubbleBath]],
   terrace:[['Kejar kupu-kupu',()=>activity('catch')],['Main benang',()=>select('play',id)]],
   sakura:[['Pohon kiri',()=>activity('left')],['Pohon kanan',()=>activity('right')],
     ['Kejar kupu-kupu',()=>activity('catch')],['Main benang',()=>select('play',id)],['Ke jembatan',visit(2)]]
 })[id]??[]);
}
async function changePlace(id){
 if(s.mode!=='garden')return;
 const ticket=++locationRequest;
 const button=el(id),{title}=locations[id];
 button.setAttribute('aria-busy','true');
 try{
   if(id!=='terrace')await scene.loadRoom(id,title);
   if(ticket===locationRequest)garden.leave(()=>{
     if(ticket!==locationRequest)return;
     place(id);
     if(room?.record('visit',{place:id}))refreshRoom(room.view());
     // Hindari mengawali tur di dalam furnitur ruangan yang lebih sempit.
     if(s.catZ<locations[id].back)garden.go(s.catX,.12);
   });
 }catch{
   if(ticket===locationRequest)say(title+' belum terbuka. Coba lagi, ya.');
 }finally{
   button.removeAttribute('aria-busy');
 }
}
for(const key of Object.keys(locations))el(key).onclick=()=>changePlace(key);
function select(mode,outside=null){
 const ticket=++locationRequest;
 garden.leave(()=>{if(ticket===locationRequest)enter(mode,ticket,outside)});
}
function enter(mode,ticket,outside){
 garden.relocate('terrace');
 el('locations').hidden=mode!=='garden'||!scene;
 el('stroll-label').hidden=mode!=='garden'||!scene||reduced.matches;
 canvas.setAttribute('aria-label',mode==='garden'?
   'Teras mawar. Ketuk lantai atau tekan panah untuk mengarahkan Mimi.':
   'Kamar tiga dimensi Mimi. Gunakan panah kiri atau kanan untuk mengibaskan benang.');
 life.poke();
 moves.hidden=!scene||mode!=='play';
 moves.open=false;
 gestureState('idle');yarn.reset();activePointer=null;
 Object.assign(s,{mode,bubbleBath:false,face:0,progress:0,drag:null,running:false,biting:false,foam:new Set([0,1,2,3,4,5])});
 s.contact=null;lastRub=null;strokeStart=null;petEnd=0;care.reset();s.care=null;
 const [hint,act,words]=modes[mode];el('hint').textContent=hint;el('action').textContent=act;el('action').hidden=false;el('action').disabled=false;say(words);options([]);
 document.querySelectorAll('nav button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
 const destination=mode==='feed'?'kitchen':mode==='wash'?'bath':null;
 s.outdoorPlay=mode==='play'&&!!outside;
 place(outside||'terrace');
 if(s.outdoorPlay)options([['Kembali ke Jelajah',()=>select('garden',outside)]]);
 if(scene && destination){
   scene.loadRoom(destination,locations[destination].title).then(()=>{
     if(ticket===locationRequest)place(destination);
   }).catch(()=>{if(ticket===locationRequest)el('hint').textContent=hint+' Ruangan belum termuat. Mimi tetap bisa dirawat di sini.'});
 }
 if(mode==='chat')talk();
 if(mode==='wash'&&pet.washed&&Date.now()-pet.washed<3600000)say('Bulu Mimi masih wangi. Mau main busa lagi?');
 // Pindah menu dari posisi terakhir tanpa memindahkan Mimi seketika.
 if((reduced.matches||!scene)&&!yarn.landing)s.catX=0;
 else if(mode==='feed')life.force('supper');
 else if(mode!=='garden' && mode!=='wash' && Math.abs(s.catX)>.02)life.force('center');
 // Pertahankan tempat mandi yang dipilih, termasuk saat lompatan benang berakhir.
 if(mode==='wash')s.bathX=s.catX;
 if(mode==='feed'&&full())say('Perut Mimi masih kenyang. Main benang, yuk?');
}
function full(){return Date.now()-pet.lastMeal<1800000&&pet.bites>=3}
function feed(){
 const item=s.drag;s.drag=null;
 if(s.biting)return;
 if(full()){life.force('sniff');say('Mimi mengendus sebentar. Perutnya masih kenyang ♡');return}
 if(!care.offer(clock,item))return;
 s.biting=true;
 if(Date.now()-pet.lastMeal>=1800000)pet.bites=0;
 pet.lastMeal=Date.now();pet.bites++;savePet();
 reward(full()?'Nyam. Perut Mimi sudah kenyang ♡':'Kriuk! Kumis Mimi ikut bergerak.','feed');
 life.setFull(full());
}
function rub(id){
 if(!s.foam.delete(id))return;
 care.wash(clock,id,!s.foam.size);
 voice.wash(id);
 if(!s.foam.size){pet.washed=Date.now();savePet();reward('Bersih! Mimi menggoyangkan telinganya.','wash');voice.shake();el('action').textContent='Main busa lagi'}
 else say('Prrr… sisa '+s.foam.size+' gelembung.');
}
function washAt(p){
 for(const id of s.foam){const a=id*2.4;if(Math.hypot(p.x-s.catX-Math.cos(a)*.61,p.y-1.3-Math.sin(a)*.39)<.24){rub(id);break}}
}
el('action').onclick=()=>{
 if(s.bubbleBath&&s.soaking){
   if(s.foam.size)rub(s.foam.values().next().value);
   else bubbleBath();
   return;
 }
 if(s.mode==='garden'){life.poke();gestureState('idle');garden.tour()}
 if(s.mode==='feed')feed();
 if(s.mode==='wash'){if(s.foam.size)rub(s.foam.values().next().value);else select('wash')}
 if(s.mode==='chat'){talk();el('choices').firstChild.focus()}
 if(s.mode==='play')yarn.flick(s.ballX>0?-1:1);
};
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>select(b.dataset.mode));
moves.addEventListener('click',event=>{
 const button=event.target.closest('[data-habit]');
 if(!button)return;
 const name=button.dataset.habit;
 life.poke();
 gestureState('idle');yarn.reset();
 s.contact=null;s.face=0;
 moves.open=false;
 if(name!=='jump' && s.catX>.48)s.ballX=-.92;
 moves.querySelector('summary').focus({preventScroll:true});
 if(name==='jump') {
   s.ballX=s.catX>0?-.84:.84;
   yarn.flick(s.ballX>0?-1:1);
 }
 else {
   if(name!=='sit') life.force(name,s.catX>=0?-.95:.95);
   say(lines[name]);
 }
 if(canvas.getBoundingClientRect().top<0)canvas.scrollIntoView({block:'start',behavior:'instant'});
});
canvas.onpointerdown=e=>{
 if(!scene||activePointer!==null)return;
 activePointer=e.pointerId;canvas.setPointerCapture(e.pointerId);
 const head=scene.world(e,.5);
 const gardenTouch=s.mode==='garden'?scene.touchAt(e):null;
 const onKitten=s.mode==='garden'?!!gardenTouch:Math.abs(head.x-s.catX)<.85&&head.y>.24&&head.y<2.22;
 if(onKitten&&gesture==='offer'){el('five').click();return}
 if(onKitten&&gesture==='hide'){el('peek').click();return}
 if(s.mode==='play'){
   const p=scene.world(e,1);
   if(yarn.grab(p.x,p.y,e.timeStamp)){gestureState('idle');return}
   if(s.motion!=='rest')return;
 }
 if(s.mode==='feed'){
   if(s.biting)return;
   const p=scene.world(e,1.21);
   if(Math.hypot(p.x-.82,p.y-.42)<.52){s.drag=p;return}
 }
 if(s.mode==='wash'||s.bubbleBath){
   const p=scene.world(e,.64+(s.bubbleBath?s.catZ:0));
   const bubble=[...s.foam].some(id=>Math.hypot(p.x-s.catX-Math.cos(id*2.4)*.61,p.y-1.3-Math.sin(id*2.4)*.39)<.26);
   if(bubble){lastRub=p;return}
 }
 const touch=gardenTouch??(s.mode==='garden'?null:scene.touchAt(e));
 if(s.mode==='garden'){
   if(!touch){
     const point=scene.destination(e);
     if(point?.activity){activity(point.activity);return}
     if(point){gestureState('idle');if(Number.isInteger(point.visit))garden.visit(point.visit);else garden.go(point.x,point.z);say('Mimi ke sana, ya!')}
     return;
   }
   garden.stop();
 }
 if(touch?.zone==='tail'){
   s.flick=1;voice.chirp();say('Ekor Mimi geli. Elus pipi aja, yuk.');return;
 }
 if(touch?.zone==='paw'){
   react('offer',2400,'Mau tos sama Mimi?');return;
 }
 if(touch?.zone==='nose'){
   strokeStart=head;scene.boop();voice.chirp();say('Mrrp! Hidung Mimi geli…');return;
 }
 if(touch||onKitten){
   strokeStart=head;
   s.contact=touch;
   if(touch){
     stroke(touch.side*.55);
     if(touch.zone==='belly')say('Prrr… pelan-pelan ya, Iqlima.');
     if(touch.zone==='chin')say('Prrr… di bawah dagu lagi, dong.');
     if(touch.zone==='ear')say('Hehe, telinga Mimi geli!');
   }
 }
};
let cursor=null;
canvas.onpointermove=e=>{
 if(scene&&e.pointerType==='mouse'&&!e.buttons&&s.mode==='play'&&!reduced.matches&&
    s.gesture==='idle'&&s.motion==='rest'&&activePointer===null){
   const p=scene.world(e,.55);
   const dt=cursor?e.timeStamp-cursor.t:0;
   if(dt>0 && dt<120 && p.y<1.2 && Math.abs(p.x-s.catX)>.85 &&
      Math.abs(p.x-cursor.x)>dt*.003) {
     life.follow(Math.max(-1,Math.min(1,p.x-Math.sign(p.x-s.catX)*.56)));
   }
   cursor={x:p.x,t:e.timeStamp};
 }
 if(e.pointerId!==activePointer)return;
 if(s.mode==='play'){const p=scene.world(e,1);yarn.pull(p.x,p.y,e.timeStamp)}
 if(strokeStart){
   const p=scene.world(e,.5);
   const touch=scene.touchAt(e);
   if(!touch&&(Math.abs(p.x-s.catX)>.98||p.y<.15||p.y>2.35)){strokeStart=null;s.contact=null;}
   else if(Math.hypot(p.x-strokeStart.x,p.y-strokeStart.y)>.075){
     s.contact=touch;
     const side=touch?touch.side*.55:Math.tanh((p.x-s.catX)*2);
     if(gesture!=='pet')stroke(side);
     else {petSide=side;gestureEnd=petEnd=performance.now()+850}
     strokeStart=p;
   }
 }
 if(s.drag)s.drag=scene.world(e,1.21);
 if(lastRub){const p=scene.world(e,.64+(s.bubbleBath?s.catZ:0));if(Math.hypot(p.x-lastRub.x,p.y-lastRub.y)>.06){washAt(p);lastRub=p}}
};
function finish(e){
 if(e.pointerId!==activePointer)return;
 if(s.drag&&e.type==='pointerup'){const p=scene.world(e,.55);if(Math.hypot(p.x-s.catX,p.y-1.31)<.45)feed();else say('Dekatkan ikannya ke hidung Mimi, ya.')}
 s.contact=null;
 yarn.release(e.timeStamp);s.drag=null;lastRub=null;strokeStart=null;activePointer=null;
}
canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=finish;
canvas.onkeydown=e=>{
 if(s.mode==='garden'){
   const dir={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
   if(dir){
     e.preventDefault();gestureState('idle');
     garden.go((s.goal?.x??s.catX)+dir[0]*.68,(s.goal?.z??s.catZ)+dir[1]*.68);
   }
   return;
 }
 if(s.mode!=='play'||!['ArrowLeft','ArrowRight'].includes(e.key))return;
 e.preventDefault();yarn.flick(e.key==='ArrowLeft'?-1:1);
};
let lastFrame=null,clock=0,hopTime=1;
let visible=true,lastInput=performance.now();
const saver=el('power-save'),stroll=el('stroll');
let interacted=false;
try{stroll.checked=localStorage.getItem('mimi-wander')!=='off'}catch{}
stroll.onchange=()=>{
  try{localStorage.setItem('mimi-wander',stroll.checked?'on':'off')}catch{}
  if(!stroll.checked&&garden.strolling)garden.stop();
  exploreIdle=0;
};
try{saver.checked=localStorage.getItem('mimi-power-save')==='1'}catch{}
saver.onchange=()=>{
 try{localStorage.setItem('mimi-power-save',saver.checked?'1':'0')}catch{}
};
// Saat kanvas di luar layar, teruskan simulasi tanpa callback setiap frame layar.
let raf=0,offscreenTimer=0;
function scheduleTick(){
 cancelAnimationFrame(raf);
 clearTimeout(offscreenTimer);
 if(document.hidden)return;
 if(visible||frames)raf=requestAnimationFrame(tick);
 else offscreenTimer=setTimeout(()=>tick(performance.now()),100);
}
if('IntersectionObserver' in window){
 const view=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;scheduleTick()},{rootMargin:'70px'});
 view.observe(canvas);
}
document.addEventListener('visibilitychange',()=>{lastFrame=null;voice.pause(document.hidden);scheduleTick()});
document.addEventListener('pointerdown',voice.unlock,true);
document.addEventListener('keydown',voice.unlock,true);
let frames=null,deviceTrial=null,contextLost=false,loadingTrial=false;
function syncMeters(){
 el('trial-run').disabled=loadingTrial||contextLost||!!frames;
 el('measure').disabled=loadingTrial||contextLost||!!frames||!!deviceTrial?.active;
}
canvas.addEventListener('webglcontextlost',()=>{
 contextLost=true;
 frames=null;
 deviceTrial?.cancel();
 syncMeters();
 el('frames').textContent='Tampilan 3D terputus. Ulangi pengukuran setelah pulih.';
});
canvas.addEventListener('webglcontextrestored',()=>{
 contextLost=false;
 syncMeters();
 el('frames').textContent='Tampilan 3D kembali. Pengukuran bisa dimulai lagi.';
});
el('trial-run').onclick=async()=>{
 if(deviceTrial?.active){deviceTrial.cancel();return}
 if(contextLost||loadingTrial||frames)return;
 loadingTrial=true;syncMeters();
 try{
   const {startTrial}=await import('./mimi-device.mjs?v=1');
   if(!frames&&!contextLost)deviceTrial=startTrial(canvas,saver,el('measure'));
 }catch{el('trial-note').textContent='Uji belum bisa dibuka. Coba lagi saat tersambung.'}
 finally{loadingTrial=false;syncMeters()}
};
el('meter').hidden=!scene;
el('measure').onclick=()=>{
 if(deviceTrial?.active||contextLost||loadingTrial||frames)return;
 frames=[];scheduleTick();syncMeters();
 el('frames').textContent='Pengukuran berjalan…';
 canvas.scrollIntoView({block:'center'});
};
document.addEventListener('visibilitychange',()=>{
 if(document.hidden&&frames){
   frames=null;syncMeters();
   el('frames').textContent='Pengukuran terhenti. Biarkan halaman tetap terlihat.';
 }
});
function sample(now){
 if(canvas.dataset.renderer==='static'){
   frames=null;syncMeters();
   el('frames').textContent='Tampilan 3D tidak aktif.';
   return;
 }
 frames.push(now);
 const elapsed=now-frames[0];
 if(elapsed<15000)return;
 const times=frames.slice(1).map((t,i)=>t-frames[i]).sort((a,b)=>a-b);
 const fps=(times.length*1000/elapsed).toFixed(1);
 const p95=times[Math.ceil(times.length*.95)-1].toFixed(1);
 el('frames').textContent=canvas.dataset.renderer.toUpperCase()+' · '+fps+' FPS rata-rata · 95% frame dalam '+p95+' ms atau kurang.';
 frames=null;syncMeters();
}
function tick(now){
 scheduleTick();if(document.hidden)return;
 const idle=now-lastInput>12000&&activePointer===null&&gesture==='idle'&&!s.roaming&&!s.biting&&s.motion==='rest';
 const draw=visible||!!frames;
 const sleeping=s.habit==='sleep'||s.habit==='side'||s.doze;
 const fps=!draw?0:!frames&&idle&&sleeping?12:!frames&&idle?(saver.checked?15:24):saver.checked?30:0;
 if(fps&&lastFrame!==null&&now-lastFrame<1000/fps-1)return;
 s.throttled=!!fps;
 s.saver=saver.checked;
 const dt=lastFrame===null?0:Math.min((now-lastFrame)/1000,.1);
 lastFrame=now;clock+=dt;
 s.care=care.frame(clock,reduced.matches,voice);
 if(s.biting&&!s.care.eating&&full())voice.meow('soft');
 s.biting=s.care.eating;
 if(s.biting&&s.mode==='garden'&&s.location==='kitchen'&&!s.roaming){
   s.dining=Math.min(1,s.care.age*5,(1.32-s.care.age)*3);
 }else s.dining=0;
 s.served=Date.now()-pet.lastMeal<1800000?pet.bites:0;
 if(s.mode==='feed'&&el('action').disabled!==s.biting)el('action').disabled=s.biting;
 if(s.contact&&gesture==='pet')gestureEnd=petEnd=now+600;
 if(gestureEnd&&now>=gestureEnd)gestureState('idle');
 s.gesture=gesture;s.petted=gesture==='pet'&&now<petEnd;
 const followGesture=1-Math.exp(-14*dt);
 s.cover=(s.cover||0)+((gesture==='hide'?1:0)-(s.cover||0))*followGesture;
 s.wave=(s.wave||0)+((gesture==='offer'||gesture==='highfive'?1:0)-(s.wave||0))*followGesture;
 s.nuzzle=(s.nuzzle||0)+((s.petted?petSide:0)-(s.nuzzle||0))*followGesture;
 hopTime+=dt;
 const flight=Math.min(1,hopTime/.45);
 s.hop=reduced.matches?0:.88*flight*(1-flight);
 if(s.mode==='play'||yarn.landing){
   const steps=Math.ceil(dt*120);
   for(let i=0;i<steps;i++)yarn.step(dt/steps,now-(steps-1-i)*dt/steps*1000);
 }
 s.reduced=reduced.matches;
 s.flick=Math.max(0,(s.flick||0)-dt*1.4);
 const lastHabit=s.habit,wasDozing=s.doze;
 if(visible&&stroll.checked&&s.mode==='garden'&&!s.biting&&!s.reduced&&!garden.elevated&&!s.roaming&&s.gesture==='idle'&&activePointer===null){
   exploreIdle+=dt;
   if(exploreIdle>(s.saver?24:12)&&!s.habit&&!s.doze){
     exploreIdle=0;
     garden.stroll();
   }
 }else exploreIdle=0;
 garden.step(dt);
 if(s.bubbleBath&&!s.soaking){
   s.bubbleBath=false;lastRub=null;
   el('action').textContent=modes[s.mode][1];
 }
 life.update(dt,s,Date.now());
 if(!wasDozing&&s.doze)say(idleLines.sleep);
 if(life.started && lines[life.started])say(lines[life.started]);
 if(lastHabit && lastHabit!==s.habit && (el('speech').textContent===lines[lastHabit]||el('speech').textContent===idleLines.sleep))say(modes[s.mode][2]);
 if(life.started==='ask')voice.meow('ask');

 voice.purr(Boolean(s.soaking||s.petted||((s.habit==='sleep'||s.habit==='side'||s.doze)&&s.habitT>.05)));
 showMood();
 s.gait+=((s.running?1:0)-s.gait)*(1-Math.exp(-10*dt));
 s.stridePhase+=13*dt;s.tailPhase+=(1.7+2.3*s.gait)*dt;
 if(s.drag)s.face+=(Math.max(-.4,Math.min(.4,s.drag.x*.55))-s.face)*(1-Math.exp(-13*dt));
 const focus=s.flutter?{x:s.flutter.x,y:2.3}:s.drag||(s.biting?{x:s.catX,y:1.05}:null)||(s.mode==='play'?{x:s.ballX,y:s.ballY}:null);
 const aimX=garden.strolling?(s.strollLook||0):s.lookAt!=null?s.lookAt:focus?Math.tanh((focus.x-s.catX)*1.5):Math.sin(now*.0007)*.18;
 const aimY=s.habit==='ask'?.25:s.lookAt!=null?.05:focus?Math.tanh(focus.y-1.35):.05;
 const follow=1-Math.exp(-10*dt);
 s.lookX+=(aimX-s.lookX)*follow;s.lookY+=(aimY-s.lookY)*follow;
 s.impact*=Math.exp(-9*dt);
 if(draw)scene?.render(clock,s,voice);
 if(frames)sample(now);
 if(draw&&deviceTrial?.active)deviceTrial.frame(now);
}
// Sentuhan apa pun menghentikan kebiasaan Mimi; kalau sedang tidur, Mimi bangun dulu.
function poke(){interacted=true;lastInput=performance.now();exploreIdle=0;if(life.poke()==='wake'){say(idleLines.wake);voice.meow('sleepy')}}
document.addEventListener('pointerdown',poke,true);
document.addEventListener('keydown',poke,true);
life.setFull(full());
// Musim Leo (23 Juli–22 Agustus) atau ulang tahun Iqlima: Mimi memakai surai singa.
{const d=new Date(),md=(d.getMonth()+1)*100+d.getDate();let bday='';try{
 const index=JSON.parse(localStorage.getItem('mimi-spaces-v1')||'null');
 const slot=index?(index.active==null?index.owners.length:index.owners.indexOf(index.active)):0;
 if(!location.search.includes('app=1')&&slot>=0)bday=JSON.parse(localStorage.getItem((slot?'mimi-space:'+slot+':':'')+'mimi-iqlima-v1')||'{}').birthday||'';
 }catch{}
 const mmdd=String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
 s.leo=(md>=723&&md<=822)||bday===mmdd||location.search.includes('leo');s.birthday=bday===mmdd}
function revisit(action){
  if(Object.hasOwn(locations,action)){
    if(!scene){say('Untuk mengunjungi tempat ini, buka kamar dalam mode 3D.');return;}
    const ticket=++locationRequest;
    garden.leave(()=>{
      if(ticket!==locationRequest)return;
      enter('garden',ticket,null);
      changePlace(action);
    });
  }else if(['pet','peek','five'].includes(action))el(action).click();
  else if(Object.hasOwn(modes,action))select(action);
  document.querySelector('.room').scrollIntoView({block:'start',behavior:reduced.matches?'instant':'smooth'});
  canvas.focus({preventScroll:true});
}
function greet(words){
  if(!words)return;
  if(!reduced.matches && s.motion==='rest'&&!s.roaming&&!s.biting&&!s.soaking&&!garden.elevated){
    react('reveal',1100,words);
    s.talkUntil=clock+1;
  }else say(words);
}
el('homecoming').onclick=()=>{
  greet(returnGreeting(0,Date.now(),moodHistory,true));
  voice.meow('happy');
  document.querySelector('.room').scrollIntoView({block:'nearest'});
};
const renderPersonal=room&&mountPersonal(room,({bday,hello})=>{
  const now=new Date(),md=(now.getMonth()+1)*100+now.getDate();
  s.birthday=bday;
  s.leo=bday||(md>=723&&md<=822)||location.search.includes('leo');
  if(hello&&!interacted)say(hello);
},revisit);
function refreshRoom(data,previousVisit){
  hearts=data.hearts;
  el('score').textContent=hearts;
  Object.assign(pet,data.care);
  Object.assign(life.life,data.life);
  life.setFull(full());
  if(voice.enabled!==data.sound)voice.setEnabled(data.sound);
  moodHistory=data.album;
  moodCheck=0;
  showSound();showMood();
  el('room-book').hidden=false;
  if(data.theme)document.documentElement.dataset.theme=data.theme;
  const when=t=>t?new Date(t).toLocaleString('id-ID',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'belum tercatat';
  el('room-stats').textContent='Energi '+Math.round(data.life.energy)+'% · Kedekatan '+Math.round(data.life.affection)+'%\nMakan terakhir '+when(pet.lastMeal)+' · Mandi terakhir '+when(pet.washed);
  renderPersonal(data);
  if(previousVisit!==undefined&&!interacted&&el('special-today').hidden){
    const last=Math.max(previousVisit,data.lastActivity||0,...data.album.filter(x=>x.kind==='visit').map(x=>x.at));
    greet(returnGreeting(last,Date.now(),data.album));
  }
}
el('room-theme').onclick=()=>{
  const theme=document.documentElement.dataset.theme==='dark'?'light':'dark';
  document.documentElement.dataset.theme=theme;
  room?.record(theme);
};
select('play');say(life.greeting());showMood();
if(s.birthday)say('Selamat ulang tahun, Iqlima! Mimi pakai surai singa khusus buat kamu ♡');
else if(s.leo)say('Rawr! Musim Leo, Mimi pakai surai singa biar kembaran sama kamu ♡');
if(!room&&life.mood()==='kangen'&&!s.birthday)setTimeout(()=>{if(!interacted)greet(life.greeting())},400);
room?.start(refreshRoom);
scheduleTick();
if(location.search.includes('mimi-debug'))Object.assign(globalThis,{__life:life,__kitten:s,__garden:garden});
