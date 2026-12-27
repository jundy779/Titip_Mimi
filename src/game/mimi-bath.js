import * as T from 'three';

// Bak dimodelkan dalam ruang kamar. Semua riak dan percikan ikut grup bak saat mandi.
export function bathWater(tub,canvasTexture){
  const pivot=new T.Group();
  pivot.position.set(-.91,.76,-1.56);
  tub.add(pivot);
  for(const mesh of [...tub.children]){
    if(!mesh.name.startsWith('tub_'))continue;
    mesh.geometry.computeBoundingBox();
    if(mesh.geometry.boundingBox.min.y>.6)pivot.attach(mesh);
  }
  const pool=new T.Group();
  pool.position.set(0,.54,-2.157);
  tub.add(pool);
  const map=canvasTexture(256,(g,n)=>{
    const gradient=g.createRadialGradient(135,113,0,128,128,128);
    gradient.addColorStop(0,'#79cbd2');
    gradient.addColorStop(.74,'#91e5dd');
    gradient.addColorStop(1,'#d9fff2');
    g.fillStyle=gradient;g.fillRect(0,0,n,n);
    g.strokeStyle='#f5ffffa6';g.lineWidth=2;
    for(let i=0;i<29;i++){
      g.beginPath();g.arc(128,128,40+i*3,i*2.4,i*2.4+.16+.14*Math.cos(i));g.stroke();
    }
  });
  const surface=new T.Mesh(new T.CircleGeometry(1.226,48),new T.MeshBasicMaterial({map}));
  surface.rotation.x=-Math.PI/2;
  surface.scale.y=.78;
  pool.add(surface);
  const rings=Array.from({length:3},()=>{
    const ring=new T.Mesh(new T.RingGeometry(.974,1,56),new T.MeshBasicMaterial({
      transparent:true,depthWrite:false,color:0xf4ffff
    }));
    ring.rotation.x=-Math.PI/2;
    ring.renderOrder=2;
    pool.add(ring);
    return ring;
  });
  const spray=new T.InstancedMesh(new T.SphereGeometry(1,8,5),new T.MeshBasicMaterial({color:0xc7ffff}),12);
  spray.frustumCulled=false;
  pool.add(spray);
  // Enam helai uap dalam satu draw call, menempel ke bak saat berganti mode.
  const mist=canvasTexture(64,(g,n)=>{
    const r=g.createRadialGradient(32,32,0,32,32,32);
    r.addColorStop(0,'#ffffff');r.addColorStop(1,'#ffffff00');
    g.fillStyle=r;g.fillRect(0,0,n,n);
  });
  const steam=new T.InstancedMesh(new T.PlaneGeometry(),new T.MeshBasicMaterial({
    map:mist,transparent:true,depthWrite:false,opacity:.23
  }),6);
  steam.name='Uap air';
  steam.frustumCulled=false;
  pool.add(steam);
  const bead=new T.Object3D();
  return (time,s,still)=>{
    const age=s.soaking?time-(s.splashAt??-10):10;
    const t=still?0:time;
    const impact=still?0:Math.max(0,1-age/1.5);
    pool.position.y=.54+.009*Math.sin(2.8*t)+.034*impact*Math.sin(age*14);
    pivot.position.y=pool.position.y+.225+.017*Math.sin(t*2.5);
    pivot.rotation.z=.053*Math.sin(2.8*t)+impact*.24*Math.sin(age*10);
    pivot.rotation.y=.1*Math.sin(t*1.9);
    rings.forEach((ring,i)=>{
      const u=impact>0?(age*1.36+i/3)%1:(t*.39+i/3)%1;
      const r=.22+.97*u;
      ring.scale.set(r,r*.78,1);
      ring.position.set((1-u)*.29,.008+i*.002,(1-u)*.53);
      ring.material.opacity=(.31+.64*impact)*Math.sin(u*Math.PI);
    });
    steam.visible=!still;
    if(steam.visible){
      for(let i=0;i<steam.count;i++){
        const u=(t*(.33+.043*(i%3))+i*.382)%1;
        const w=Math.sin(Math.PI*u);
        bead.position.set((i%2?1:-1)*(.49+.15*(i%3))+.12*Math.sin(4*u+i),.06+.76*u,-.24+.13*(i%3));
        bead.rotation.z=.19*Math.sin(5*u+i);
        bead.scale.set(.33*w,.56*w,1);
        bead.updateMatrix();
        steam.setMatrixAt(i,bead.matrix);
      }
      steam.instanceMatrix.needsUpdate=true;
      bead.rotation.z=0;
    }
    spray.visible=!still&&age>.14&&age<.94;
    if(!spray.visible)return;
    for(let i=0;i<spray.count;i++){
      const u=T.MathUtils.clamp((age-.14-(i%3)*.053)/.68,0,1);
      const a=i*2.4,span=.53*u,scale=.04*Math.sin(Math.PI*u);
      bead.position.set(.3+span*Math.cos(a),u*(1-u)*(1.42+i%5*.45),.49+span*.7*Math.sin(a));
      bead.scale.set(scale,scale*1.34,scale);bead.updateMatrix();
      spray.setMatrixAt(i,bead.matrix);
    }
    spray.instanceMatrix.needsUpdate=true;
  };
}
