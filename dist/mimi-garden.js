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
const limit=(n,a,b)=>Math.max(a,Math.min(n,b));
export function gardenWalk(s,arrive){
  s.catZ=0;
  let speed=0, next=0;
  function stop(){
    s.goal=null;s.roaming=false;s.running=false;s.gardenYaw=null;speed=0;
  }
  function go(x,z){
    if(!Number.isFinite(x+z))return;
    s.goal={x:limit(x,-2.25,2.25),z:limit(z,s.reading?-1.12:-1.72,1.16)};
    s.roaming=true;
  }
  const places=()=>s.reading?readingSpots:spots;
  function relocate(reading){
    stop();next=0;s.reading=reading;
  }
  function tour(){
    const list=places();
    const spot=list[next++%list.length];
    go(spot.x,spot.z);
  }
  function step(dt){
    if(s.mode!=='garden'){
      s.catZ*=Math.exp(-dt*7);
      if(Math.abs(s.catZ)<.001)s.catZ=0;
      return;
    }
    if(!s.goal || s.motion==='land')return;
    if(s.gesture!=='idle'){stop();return;}
    const dx=s.goal.x-s.catX, dz=s.goal.z-s.catZ;
    const gap=Math.hypot(dx,dz);
    if(gap<=.018){
      s.catX=s.goal.x;s.catZ=s.goal.z;
      stop();
      const place=places().find(p=>Math.hypot(p.x-s.catX,p.z-s.catZ)<.47);
      arrive(place);
      return;
    }
    const angle=Math.atan2(dx,dz);
    const old=s.gardenYaw??0;
    const delta=Math.atan2(Math.sin(angle-old),Math.cos(angle-old));
    s.gardenYaw=old+limit(delta,-dt*6.5,dt*6.5);
    const target=Math.min(1.62,Math.sqrt(6*gap))*Math.max(0,Math.cos(delta));
    speed+=limit(target-speed,-dt*6,dt*4.3);
    const d=Math.min(gap,speed*dt*Math.max(0,Math.cos(delta)));
    s.catX+=dx*d/gap;s.catZ+=dz*d/gap;
    s.running=d>.00005;
  }
  return {step,stop,go,tour,relocate};
}
