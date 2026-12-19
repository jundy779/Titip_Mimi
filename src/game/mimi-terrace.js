import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// Satu batch per warna untuk pagar, pot dan rumpun bunga yang tidak bergerak.
export function terrace(scene,toon,canvasTexture,shade){
  const root=new T.Group();
  root.name='Teras mawar';
  scene.add(root);
  const batches=new Map();
  const rose=0xe88291, trim=0xffddac, wood=0xa96146, rail=0xffebcc;
  function fixed(shape,color,x,y,z,rx=0,ry=0,rz=0){
    if(!batches.has(color))batches.set(color,[]);
    const g=shape.index?shape.toNonIndexed():shape;
    g.rotateX(rx);g.rotateY(ry);g.rotateZ(rz);g.translate(x,y,z);
    batches.get(color).push(g);
  }
  function box(color,x,y,z,w,h,d){fixed(new T.BoxGeometry(w,h,d),color,x,y,z)}
  const orb=(a,b,c)=>new T.SphereGeometry(1,10,7).scale(a,b,c);
  function mesh(shape,material,x,y,z){
    const node=new T.Mesh(shape,material);
    node.position.set(x,y,z);root.add(node);
    return node;
  }
  function flat(geometry,material,x,y,z){
    const node=mesh(geometry,material,x,y,z);
    node.rotation.x=-Math.PI/2;return node;
  }
  const boards=canvasTexture(1024,(g,n)=>{
    for(let i=0;i<16;i++){
      const y=i*64;
      g.fillStyle=['#e6b294','#eeba94','#f1c19f','#eab89b'][i%4];
      g.fillRect(0,y,n,64);
      g.fillStyle='#ffddb5';g.fillRect(0,y,n,2);
      g.fillStyle='#c48f7a';g.fillRect(0,y+61,n,3);
      for(let j=0;j<23;j++){
        const x=(j*79+i*57)%1120-95;
        g.fillStyle=j%2?'#ffeccc44':'#a7564225';
        g.fillRect(x,y+4+(j*41+i*37)%54,48+(j*43)%117,1.5);
      }
      for(let j=0;j<4;j++)g.fillRect((i%3)*98+j*322,y,3,62);
    }
    const v=g.createRadialGradient(512,510,150,512,512,484);
    v.addColorStop(0,'#fff8dc28');v.addColorStop(1,'#94476748');
    g.fillStyle=v;g.fillRect(0,0,n,n);
  });
  const floor=flat(new T.PlaneGeometry(22,10),toon(0xffffff,{map:boards,rim:0}),0,.093,1.49);
  floor.receiveShadow=true;
  const weave=canvasTexture(512,(g,n)=>{
    g.fillStyle='#b9506b';g.fillRect(0,0,n,n);
    g.translate(n/2,n/2);
    for(const [radius,ink] of [[248,'#f7d19d'],[244,'#de8291'],[197,'#ffdeab'],[191,'#ba526d'],[186,'#e78991']]){
      g.fillStyle=ink;g.beginPath();g.arc(0,0,radius,0,2*Math.PI);g.fill();
    }
    for(let i=0;i<48;i++){
      g.rotate(Math.PI/24);
      g.fillStyle='#ffdfb7';g.beginPath();g.ellipse(219,0,12,6,.5,0,Math.PI*2);g.fill();
      g.fillStyle='#b75d74';g.fillRect(70,0,110,1);
    }
    for(let i=0;i<8;i++){
      g.rotate(Math.PI/4);g.fillStyle='#f6b49a';
      g.beginPath();g.ellipse(88,0,68,28,0,0,Math.PI*2);g.fill();
    }
  });
  const mat=flat(new T.CircleGeometry(1.09,64),toon(0xffffff,{map:weave,rim:0}),.25,.099,.57);
  mat.receiveShadow=true;
  function contact(x,z,w,h){
    const m=new T.MeshBasicMaterial({map:shade,transparent:true,opacity:.46,depthWrite:false});
    flat(new T.PlaneGeometry(w,h),m,x,.1004,z);
  }
  for(const x of [-5.6,-3.1,-1.5,1.5,3.1,5.6]){
    box(rail,x,.62,-2.91,.16,1.15,.16);
    box(trim,x,1.17,-2.91,.24,.09,.24);
    fixed(orb(.088,.14,.088),0xd7904b,x,1.32,-2.91);
  }
  for(let j=-18;j<=18;j++)box(rail,j*.32,.53,-2.92,.063,.87,.083);
  for(const y of [.22,1])box(trim,0,y,-2.91,13,.115,.2);
  box(wood,0,1.08,-2.91,13,.051,.22);
  for(const x of [-3.35,-2.19,3.55]){
    const z=-2.36;
    contact(x,z,1.88,1.12);
    fixed(new T.CylinderGeometry(.44,.31,.49,16),0xbb6a50,x,.38,z);
    fixed(new T.CylinderGeometry(.48,.48,.11,16),0xe6a06b,x,.61,z);
    for(let j=0;j<22;j++){
      const a=j*2.4, r=.43*Math.sqrt(j/22);
      const px=x+r*Math.sin(a),py=.99-r*.51+.085*Math.sin(j*4),pz=z+r*Math.cos(a);
      fixed(orb(.13,.23,.094),[0x568564,0x9bb973,0x538a7a][j%3],px,py-.09,pz,.44,a,a*.42);
      if(j%3===2)continue;
      for(let k=0;k<5;k++){
        const t=k*Math.PI*.4;
        fixed(orb(.076,.086,.08),[0xffbac4,rose,0xf26582,0xffe4cc][j%4],px+.074*Math.cos(t),py+.13+.045*Math.sin(t),pz+.06*Math.sin(t),t,a,t);
      }
      fixed(orb(.068,.065,.06),0xffcf6f,px,py+.165,pz+.04);
    }
  }
  const lampX=2.18;
  contact(lampX,-2.09,1.39,.82);
  for(const y of [.19,1.08])box(wood,lampX,y,-2.09,.65,.12,.65);
  for(const side of [-1,1])for(const back of [-1,1])
    box(wood,lampX+side*.235,.64,-2.09+back*.235,.056,.82,.056);
  fixed(new T.CylinderGeometry(.13,.56,.29,4),0x864c55,lampX,1.28,-2.09,0,Math.PI/4);
  fixed(orb(.086,.105,.086),0xd99456,lampX,1.46,-2.09);
  mesh(new T.BoxGeometry(.44,.84,.44),new T.MeshBasicMaterial({color:0xffdb8c}),lampX,.64,-2.09);
  const glow=flat(new T.PlaneGeometry(2,1.5),new T.MeshBasicMaterial({
    map:shade,transparent:true,depthWrite:false,blending:T.AdditiveBlending
  }),lampX,.101,-1.84);
  for(const [color,shapes] of batches){
    const batch=mesh(mergeGeometries(shapes),toon(color,{rim:.12}),0,0,0);
    batch.castShadow=true;
    for(const shape of shapes)shape.dispose();
  }
  const butterfly=new T.Group();
  butterfly.name='Kupu-kupu';
  scene.add(butterfly);
  const wings=[-1,1].map(side=>{
    const wing=new T.Group();
    butterfly.add(wing);
    for(const upper of [false,true]){
      const lobe=new T.Mesh(orb(upper ? .115:.084,upper ? .151:.078,.025),
        toon(upper?0x8c84f8:0xffbe72,{rim:.45}));
      lobe.position.set(side*.098,upper ? .094:-.056,0);
      lobe.rotation.z=-side*.58;wing.add(lobe);
    }
    return wing;
  });
  const ring=flat(new T.RingGeometry(.13,.16,32),new T.MeshBasicMaterial({
    color:0xfff6c9,transparent:true,depthWrite:false
  }),0,.108,0);
  const floors=new Map();
  function surface(id){
    if(!['bath','kitchen','sakura'].includes(id))return boards;
    if(!floors.has(id))floors.set(id,canvasTexture(1024,(g,n)=>{
      if(id==='sakura'){
        g.fillStyle='#bacc8e';g.fillRect(0,0,n,n);
        for(let i=0;i<7200;i++){
          const x=(i*731)%n,y=(i*37+19*Math.floor(i/23))%n;
          g.fillStyle=['#ecedac77','#76a47377','#92bd7f','#bee094'][i%4];
          g.fillRect(x,y,2,5);
        }
        for(let i=0;i<10;i++){
          g.beginPath();g.ellipse(512+Math.sin(i*1.6)*16,i*78+126,40,32,i*.21,0,Math.PI*2);
          g.fillStyle=i%2?'#e3c5a0':'#f5d6b1';g.fill();
        }
        for(let i=0;i<420;i++){
          g.beginPath();g.ellipse((i*731)%n,(i*113+i*i)%n,2.4,6,i,0,Math.PI*2);
          g.fillStyle=i%2?'#ffb4c3':'#fff3e7';g.fill();
        }
      }else{
        const wash=id==='bath',cols=wash?44:28,rows=wash?20:13;
        g.fillStyle='#fff5e9';g.fillRect(0,0,n,n);
        for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
          g.fillStyle=(wash?['#aae1d7','#c5ede1']:['#ffd8a6','#ffecce'])[(i+j)%2];
          g.fillRect(i*n/cols,j*n/rows,n/cols-1,n/rows-2);
        }
      }
    }));
    return floors.get(id);
  }
  const shared=new T.Group();
  shared.add(floor,mat,ring);
  scene.add(shared);
  return (s,t,still)=>{
    const id=s.location??'terrace';
    shared.visible=s.mode==='garden'||!!s.outdoorPlay||id!=='terrace';
    root.visible=shared.visible&&id==='terrace';
    butterfly.visible=root.visible||id==='sakura';
    mat.visible=id!=='sakura'&&id!=='bath'&&id!=='kitchen';
    if(shared.visible)floor.material.map=surface(id);
    if(!shared.visible)return;
    const time=still?0:t;
    if(butterfly.visible){
      const target=s.flutter;
      const x=target?target.x+Math.sign(target.x)*s.arc*.73:(id==='sakura'?1.34:1.9);
      const y=target?1.78-.87*s.arc:1.87;
      const z=target?.z??-1.12;
      const k=still||!butterfly.userData.ready?1:1-Math.exp(-9*(t-butterfly.userData.time));
      butterfly.position.x+=(x+.17*Math.sin(time*2)-butterfly.position.x)*k;
      butterfly.position.y+=(y+.14*Math.sin(3*time)-butterfly.position.y)*k;
      butterfly.position.z+=(z+.13*Math.cos(time)-butterfly.position.z)*k;
      butterfly.userData.ready=true;
      butterfly.userData.time=t;
      butterfly.scale.setScalar(target?1.48:1.27);
      wings.forEach((w,i)=>w.rotation.y=(i?1:-1)*(.45+.61*Math.sin(time*16)));
      glow.material.opacity=.38+.06*Math.sin(time*4.2);
    }
    ring.visible=!!s.goal;
    if(s.goal){
      ring.position.set(s.goal.x,.108,s.goal.z);
      ring.scale.setScalar(1.08+.18*Math.sin(time*6));
    }
  };
}
