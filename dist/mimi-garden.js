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
  kitchen:{title:'Dapur',hint:'Mimi suka mengendus buah di meja. Pilih Suapi untuk makan.',hello:'Wangi biskuit ikan sampai sini!',back:-.34,spots:[
    {x:-1.84,z:-.26,habit:'look',text:'Mimi menunggu di depan kulkas.'},
    {x:1.81,z:-.23,habit:'sniff',text:'Hmm… wangi buah di atas meja.'},
    {x:.25,z:.57,habit:'ask',text:'Biskuit ikannya boleh satu?'}
  ]},
  bath:{title:'Kamar mandi',hint:'Lihat bebek kecil di bak. Pilih Mandikan untuk bermain busa.',hello:'Ada bebek kuning!',back:-.25,spots:[
    {x:-1.06,z:-.19,habit:'sniff',text:'Bebek ini wangi sabun.'},
    {x:1.87,z:-.21,habit:'groom',text:'Mimi mau merapikan bulu dulu.'},
    {x:.25,z:.57,habit:'loaf',text:'Menunggu handuk hangat.'}
  ]},
  sakura:{title:'Taman sakura',hint:'Dekati pohon sakura, kupu-kupu, dan jembatan.',hello:'Bunganya jatuh satu per satu.',back:-.94,spots:[
    {x:-2.1,z:-.92,habit:'sniff',text:'Kelopak ini menempel di hidung Mimi.'},
    {x:1.83,z:-.87,habit:'look',text:'Kupu-kupunya hinggap di bunga!'},
    {x:0,z:-.74,habit:'prone',text:'Mimi istirahat di dekat jembatan.'}
  ]}
};
const limit=(n,a,b)=>Math.max(a,Math.min(n,b));
export function gardenWalk(s,arrive){
  Object.assign(s,{catZ:0,location:'terrace',platform:0,arc:0,gather:0});
  let speed=0,next=0,flight=null,pending=null;
  const ledges=[];
  const places=()=>locations[s.location].spots;
  function rest(){
    s.goal=null;s.roaming=false;s.running=false;s.gardenYaw=null;speed=0;
  }
  function stop(){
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
    jump(ledges.at(-1),null,0,true);
  }
  // Selesaikan lompatan dan turun sebelum menjalankan tujuan terbaru.
  function leave(run){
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
    if(f.descend)ledges.pop();else ledges.push(from);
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
    if(!f.last && f.spot)arrive(f.spot);
  }
  function go(x,z){
    if(!Number.isFinite(x+z))return;
    leave(()=>{
      s.goal={x:limit(x,-2.25,2.25),z:limit(z,locations[s.location].back,1.16)};
      s.roaming=true;
    });
  }
  function relocate(id){
    // Dukungan pemanggil lama sebelum ada enam lokasi.
    const key=typeof id==='boolean'?(id?'reading':'terrace'):id;
    if(!Object.hasOwn(locations,key))throw Error('Lokasi tidak dikenal');
    leave(()=>{rest();next=0;s.location=key;s.reading=key==='reading'});
  }
  function visit(index){
    const spot=places()[index];
    if(spot)go(spot.x,spot.z);
  }
  function tour(){visit(next++%places().length)}
  function step(dt){
    if(flight){fly(dt);return}
    if(s.mode!=='garden'){
      s.catZ*=Math.exp(-dt*7);
      if(Math.abs(s.catZ)<.001)s.catZ=0;
      return;
    }
    if(!s.goal || s.motion==='land')return;
    if(s.gesture!=='idle'){stop();return}
    const dx=s.goal.x-s.catX,dz=s.goal.z-s.catZ;
    const gap=Math.hypot(dx,dz);
    if(gap<=.018){
      s.catX=s.goal.x;s.catZ=s.goal.z;
      rest();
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
    const target=Math.min(1.62,Math.sqrt(6*gap))*alignment;
    speed+=limit(target-speed,-dt*6,dt*4.3);
    const d=Math.min(gap,speed*dt*alignment);
    s.catX+=dx*d/gap;s.catZ+=dz*d/gap;
    s.running=d>.00005;
  }
  return {step,stop,go,tour,visit,relocate,leave,get elevated(){return !!flight||!!ledges.length}};
}
