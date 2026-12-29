// Titik yang bisa dicapai di lantai teras. Properti besar berada di luar jalur.
export const spots=[
  {x:-1.92,z:-1.29,habit:'sniff',text:'Hmm… wangi mawar sampai ke kumis Mimi.'},
  {x:1.83,z:-.96,habit:'look',text:'Ada kupu-kupu di dekat lentera!'},
  {x:.25,z:.57,habit:'loaf',text:'Karpetnya hangat, Mimi istirahat di sini.'}
];
export const readingSpots=[
  {x:-1.73,z:-1.12,habit:'sniff',text:'Ada kelopak bunga di bawah rak buku.'},
  {x:1.91,z:-1.03,habit:'groom',text:'Sebentar, Mimi mau merapikan kumis.'},
  {x:.25,z:.57,habit:'sleep',text:'Kamu baca, Mimi tidur di sini, ya.'}
];
// x dan z untuk awalan di lantai. Setiap pijakan menyimpan tinggi relatif ke lantai.
export const locations={
  terrace:{title:'Teras mawar',spots,hint:'Dekati mawar, lentera, dan karpet.',hello:'Mau ke mana dulu?',back:-1.72},
  reading:{title:'Sudut baca',spots:readingSpots,hint:'Ajak Mimi ke rak buku, sofa, dan karpet.',hello:'Temani aku baca, yuk.',back:-1.12},
  bedroom:{title:'Kamar tidur',hint:'Ketuk kasur untuk tidur atau menara untuk memanjat.',hello:'Dari atas sana kelihatan apa, ya?',back:-.43,spots:[
    {x:1,z:-.38,habit:'look',text:'Tinggi juga! Mimi bisa lihat seluruh kamar.',steps:[
      {x:1.02,z:-1.9,h:.82},{x:2.52,z:-2.39,h:1.68}]},
    {x:-1.64,z:-.33,habit:'sleep',text:'Ssst… Mimi sudah meringkuk di kasur.',steps:[{x:-1.67,z:-1.93,h:.727}]},
    {x:.25,z:.57,habit:'stretch',text:'Huaaah… enak sekali menggeliat.'}
  ]},
  kitchen:{title:'Dapur',hint:'Ketuk mangkuk untuk makan sendiri atau suapi Mimi.',hello:'Wangi biskuit ikan sampai sini!',back:-.34,spots:[
    {x:-1.84,z:-.26,habit:'look',text:'Mimi menunggu di depan kulkas.'},
    {x:1.81,z:-.23,habit:'sniff',text:'Hmm… wangi buah di atas meja.'},
    {x:.25,z:.57,habit:'ask',text:'Biskuit ikannya boleh satu?'}
  ]},
  bath:{title:'Kamar mandi',hint:'Ketuk bak untuk berendam. Sentuh air untuk membuat riak.',hello:'Ada bebek kuning!',back:-.25,spots:[
    {x:-1.06,z:-.19,habit:'sniff',text:'Bebek ini wangi sabun.'},
    {x:1.87,z:-.21,habit:'groom',text:'Mimi mau merapikan bulu dulu.'},
    {x:.25,z:.57,habit:'loaf',text:'Menunggu handuk hangat.'}
  ]},
  sakura:{title:'Taman sakura',hint:'Ketuk pohon untuk mengitarinya atau kejar kupu-kupu.',hello:'Bunganya jatuh satu per satu.',back:-.94,spots:[
    {x:-2.1,z:-.92,habit:'sniff',text:'Kelopak ini menempel di hidung Mimi.'},
    {x:1.83,z:-.87,habit:'look',text:'Kupu-kupunya hinggap di bunga!'},
    {x:0,z:-.74,habit:'prone',text:'Mimi istirahat di dekat jembatan.'}
  ]}
};
// Pusat batang dan muka air mengikuti koordinat model Pipe setelah konversi ke Y atas.
export const sakuraTree={x:3.03,z:-.65,radius:1.2};
const soak={action:'soak',steps:[{x:0,z:-2.157,h:.117}]};
const limit=(n,a,b)=>Math.max(a,Math.min(n,b));
export function gardenWalk(s,arrive){
  Object.assign(s,{catZ:0,location:'terrace',platform:0,arc:0,gather:0});
  let speed=0,next=0,flight=null,pending=null;
  let orbit=null,action=null;
  Object.assign(s,{soaking:false,lap:0,flutter:null,swats:0});
  const ledges=[];
  const places=()=>locations[s.location].spots;
  function rest(){
    action=null;s.flutter=null;s.goal=null;s.roaming=false;s.running=false;s.gardenYaw=null;speed=0;
  }
  function stop(){
    if(orbit){orbit.stopped=true;return}
    if(action?.action==='return')return
    if(!flight)rest();
    else if(!flight.descend)flight.last=true;
  }
  function jump(to,spot,index,descend=false){
    const from={x:s.catX,z:s.catZ,h:s.platform};
    flight={from,to,spot,index,descend,time:0};
    s.goal=null;s.roaming=true;s.running=false;speed=0;
    s.gardenYaw=Math.atan2(to.x-from.x,to.z-from.z);
  }
  function descendOne(){
    s.soaking=false;
    jump(ledges.at(-1),null,0,true);
  }
  // Selesaikan lompatan dan turun sebelum menjalankan tujuan terbaru.
  function leave(run){
    if(orbit){pending=run;return}
    if(action?.action==='return'){action.run=run;return}
    if(!flight && !ledges.length){run();return}
    pending=run;
    if(!flight)descendOne();
  }
  function fly(dt){
    const f=flight;
    f.time+=dt;
    const wait=s.reduced ? .05 : .23;
    const u=limit((f.time-wait)/(s.reduced ? .25 : .58),0,1);
    const k=u*u*(3-2*u);
    const {from,to}=f;
    s.gather=f.time<wait?Math.sin(Math.PI*f.time/wait):0;
    s.catX=from.x+(to.x-from.x)*k;
    s.catZ=from.z+(to.z-from.z)*k;
    s.platform=from.h+(to.h-from.h)*u;
    s.arc=4*u*(1-u)*(s.reduced ? .22 : .57);
    if(u<1)return;
    s.catX=to.x;s.catZ=to.z;s.platform=to.h;s.impact=1;
    if(f.descend)ledges.pop();
    else if(!f.spot?.ground)ledges.push(from);
    flight=null;
    if(pending){
      if(ledges.length){descendOne();return}
      const run=pending;pending=null;rest();run();return;
    }
    const index=f.index+1;
    if(!f.last && f.spot?.steps[index]){
      jump(f.spot.steps[index],f.spot,index);return;
    }
    rest();
    if(f.spot===soak)s.soaking=true;
    if(f.spot?.action==='catch'&&!f.last)s.swats=(s.swats%3)+1;
    if((!f.last||s.soaking)&&f.spot)arrive(f.spot);
  }
  // Satu tujuan dapat meneruskan gerak ke pijakan, mangkuk atau lintasan melingkar.
  function interact(kind){
    if(s.mode!=='garden')return;
    const id=s.location;
    if(kind==='soak'&&id==='bath'){
      if(s.soaking)return;
      go(0,-.21,soak);
    }else if(kind==='eat'&&id==='kitchen'){
      go(.09,0,{action:'eat'});
    }else if((kind==='left'||kind==='right')&&id==='sakura'){
      const side=kind==='left'?-1:1;
      go(side*2.18,.55,{action:'approach',side});
    }else if(kind==='catch'&&(id==='sakura'||id==='terrace')){
      const side=s.catX>0?-1:1;
      const x=side*(1.3+.24*(s.swats%3)),z=[-.55,.48,-.19][s.swats%3];
      go(x-side*.86,z,{action:'catch',ground:true,steps:[{x,z,h:0}]});
    }
  }
  function circle(dt){
    const {side,stopped}=orbit;
    orbit.time+=dt;
    const u=Math.min(1,orbit.time/(s.reduced?4.8:3.7));
    // Percepat dan rem hanya di ujung agar kecepatan langkah tetap terjaga.
    const phase=u-Math.sin(2*Math.PI*u)*.063;
    const angle=phase*2*Math.PI;
    const {x,z,radius}=sakuraTree;
    s.catX=side*(x+radius*Math.sin(angle));
    s.catZ=z+radius*Math.cos(angle);
    s.gardenYaw=side*(Math.PI/2+angle);
    s.running=true;
    if(u<1)return;
    orbit=null;
    const run=pending;pending=null;
    // Kembali ke jalur depan sebelum menerima tujuan yang memotong batang.
    action={action:'return',run,stopped};
    s.goal={x:side*2.08,z:.55};
    speed=1.1;
  }
  function go(x,z,task=null){
    if(!Number.isFinite(x+z))return;
    leave(()=>{
      action=task;
      s.flutter=task?.action==='catch'?task.steps[0]:null;
      s.goal={x:limit(x,-2.25,2.25),z:limit(z,locations[s.location].back,1.16)};
      s.roaming=true;
    });
  }
  function relocate(id){
    // Dukungan pemanggil lama sebelum ada enam lokasi.
    const key=typeof id==='boolean'?(id?'reading':'terrace'):id;
    if(!Object.hasOwn(locations,key))throw Error('Lokasi tidak dikenal');
    leave(()=>{rest();next=0;s.swats=0;s.location=key;s.reading=key==='reading'});
  }
  function visit(index){
    const spot=places()[index];
    if(spot)go(spot.x,spot.z);
  }
  function tour(){visit(next++%places().length)}
  // Titik jelajah di lantai, jauh dari bak, pijakan dan target interaksi.
  function stroll(random=Math.random){
    const back=locations[s.location].back;
    for(let n=0;n<10;n++){
      const x=(random()-.5)*3.96, z=back+.13+random()*(.82-back);
      if(Math.hypot(x-s.catX,z-s.catZ)<.85 || places().some(p=>Math.hypot(x-p.x,z-p.z)<.46))continue;
      go(x,z,{action:'stroll',habit:random()<.5?'sniff':'look',text:'Mimi dengar sesuatu…'});
      return true;
    }
    return false;
  }
  function step(dt){
    if(flight){fly(dt);return}
    if(orbit){circle(dt);return}
    if(s.mode!=='garden'){
      s.catZ*=Math.exp(-dt*7);
      if(Math.abs(s.catZ)<.001)s.catZ=0;
      return;
    }
    if(!s.goal || s.motion==='land')return;
    if(s.gesture!=='idle'&&action?.action!=='return'){stop();return}
    const dx=s.goal.x-s.catX,dz=s.goal.z-s.catZ;
    const gap=Math.hypot(dx,dz);
    if(gap<=.018){
      s.catX=s.goal.x;s.catZ=s.goal.z;
      const task=action;
      if(task?.action==='approach'){
        action={action:'orbit',side:task.side};
        s.goal={x:task.side*sakuraTree.x,z:sakuraTree.z+sakuraTree.radius};
        return;
      }
      if(task?.action==='orbit'){
        orbit={side:task.side,time:0};
        s.goal=null;
        return;
      }
      const flutter=s.flutter;
      rest();
      if(task?.action==='return'){
        if(task.run)task.run();
        else if(!task.stopped){s.lap++;arrive({action:'lap'})}
        return;
      }
      if(task?.steps){s.flutter=flutter;jump(task.steps[0],task,0);return}
      if(task){arrive(task);return}
      const place=places().find(p=>Math.hypot(p.x-s.catX,p.z-s.catZ)<.4);
      if(place?.steps)jump(place.steps[0],place,0);
      else arrive(place);
      return;
    }
    const angle=Math.atan2(dx,dz);
    const old=s.gardenYaw??0;
    const delta=Math.atan2(Math.sin(angle-old),Math.cos(angle-old));
    s.gardenYaw=old+limit(delta,-dt*6.5,dt*6.5);
    const alignment=Math.max(0,Math.cos(delta));
    const walking=action?.action==='stroll';
    const target=Math.min(walking?1.04:1.62,Math.sqrt((walking?3.7:6)*gap))*alignment;
    speed+=limit(target-speed,-dt*(walking?3.6:6),dt*(walking?2.2:4.3));
    const d=Math.min(gap,speed*dt*alignment);
    s.catX+=dx*d/gap;s.catZ+=dz*d/gap;
    if(walking)s.strollLook=Math.sin(delta)*.72;
    s.running=d>.00005;
  }
  return {step,stop,go,tour,stroll,visit,relocate,leave,interact,get strolling(){return action?.action==='stroll'},get elevated(){return !!flight||!!ledges.length}};
}
