// Model orisinal Mimi. Tiap penampang dari bawah ke atas memuat
// tinggi, setengah lebar, kedalaman dan pergeseran pusat ke depan.
import * as T from 'three';
import edits from './mimi-sculpt.json' with {type:'json'};

const bell = (x, r) => Math.exp(-((x / r) ** 2));
function sculpt(rows, slices, shape) {
  const points = [], uv = [], index = [];
  for (const [i, [y, w, d, z = 0]] of rows.entries()) {
    for (let j = 0; j <= slices; j++) {
      const a = (j / slices - .5) * Math.PI * 2;
      const x = w * Math.sin(a), front = Math.cos(a);
      const p = [x, y, z + d * front];
      shape?.(p, front, a);
      points.push(...p);
      uv.push(j / slices, i / (rows.length - 1));
      if (i && j) {
        const b = i * (slices + 1) + j, a = b - slices - 1;
        index.push(a - 1, a, b, a - 1, b, b - 1);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i += slices + 1) {
    const v = new T.Vector3().fromBufferAttribute(n, i)
      .add(new T.Vector3().fromBufferAttribute(n, i + slices)).normalize();
    for (const j of [i, i + slices]) n.setXYZ(j, v.x, v.y, v.z);
  }
  return g;
}

// Bobot antar ruas memakai tinggi lokal, sama untuk GLB dan fallback.
function chain(name, geo, material, levels, labels) {
  const indices = [], weights = [], pos = geo.attributes.position;
  for (let i=0; i<pos.count; i++) {
    const y = T.MathUtils.clamp(pos.getY(i), levels[0], levels.at(-1));
    const hi = levels.findIndex((v,j)=> j>0 && v>=y);
    const t = (y-levels[hi-1])/(levels[hi]-levels[hi-1]);
    indices.push(hi-1, hi, 0, 0);
    weights.push(1-t, t, 0, 0);
  }
  geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(indices,4));
  geo.setAttribute('skinWeight', new T.Float32BufferAttribute(weights,4));
  const mesh = new T.SkinnedMesh(geo,material);
  mesh.name=name;
  const bones=levels.map((y,i)=>{
    const b=new T.Bone();
    b.name=labels?.[i] ?? name+i;
    b.position.y=y-(levels[i-1]??0);
    return b;
  });
  bones.forEach((b,i)=>(bones[i-1]??mesh).add(b));
  mesh.bind(new T.Skeleton(bones));
  return mesh;
}

export const spineLevels=[-.64,-.32,.05,.38,.65,.88];
export const tailLevels=Array.from({length:15},(_,i)=>i/14);

export function kitten(refine=true) {
  const model = new T.Group();
  const material = new T.MeshStandardMaterial({color:0xffe6ce});
  function add(name, geometry) {
    const m = new T.Mesh(geometry, material);
    m.name = name;
    model.add(m);
  }
  const face = sculpt([
    [-.544,.001,.001,.29],[-.523,.163,.204,.296],[-.487,.308,.351,.201],
    [-.405,.465,.466,.122],[-.342,.581,.512,.08],[-.28,.674,.526,.052],
    [-.215,.697,.53,.032],[-.16,.719,.538,.015],[-.1,.726,.544],
    [-.045,.726,.55],[.02,.718,.556],[.08,.708,.56],[.15,.694,.563],
    [.22,.672,.54],[.3,.65,.505],[.38,.58,.456],[.46,.474,.375],
    [.52,.35,.275],[.56,.218,.17],[.58,.001,.001]
  ], 80, (p, front) => {
    if (front <= 0) return;
    const x = Math.abs(p[0]), y = p[1];
    // Jembatan hidung, dua bantalan kumis dan cekungan mata.
    p[2] += front * ( .164 * bell(x,.14) * bell(y+.106,.195)
      + .136 * bell(x-.118,.147) * bell(y+.238,.125)
      - .052 * bell(x-.32,.16) * bell(y-.022,.15));
  });
  // Rahang terbuka pada sumbu di bawah pipi. Hidung tetap di tempat.
  const jaw = face.attributes.position.clone();
  for(let i=0;i<jaw.count;i++){
    const t = T.MathUtils.smoothstep(-jaw.getY(i),.19,.47)
      * T.MathUtils.smoothstep(jaw.getZ(i),.06,.49);
    jaw.setY(i,jaw.getY(i)-t*.094);
    jaw.setZ(i,jaw.getZ(i)-t*.049);
  }
  jaw.name='JawOpen';
  face.morphAttributes.position=[jaw];
  add('Head',face);
  const torso = sculpt([
    [-.665,.001,.001,-.16],[-.61,.285,.33,-.14],[-.49,.39,.467,-.135],
    [-.32,.421,.506,-.132],[-.14,.354,.44,-.112],[.07,.331,.408,-.05],
    [.22,.367,.434,.01],[.38,.369,.401,.063],[.52,.321,.35,.095],
    [.65,.277,.299,.115],[.79,.237,.23,.123],[.88,.001,.001,.13]
  ], 48,(p,f,a)=>{
    // Omoplat kiri dan kanan di bawah kulit, lengkung di belakang rusuk.
    const shoulder=bell(p[1]-.39,.17)*bell(Math.abs(a)-1.91,.49);
    p[0]*=1+.091*shoulder;
    p[2]-=.036*shoulder;
    if(f>0)p[2]-=.036*f*f*bell(p[1]+.068,.154);
  });
  model.add(chain('Trunk',torso,material,spineLevels,
    ['Pelvis','Lumbar','Spine','Ribs','Withers','Neck']));
  const rings=Array.from({length:57},(_,i)=>{
    const f=i/56, r=(.132-.044*f+.014*bell(f-.65,.17))*Math.sqrt(1-f**25);
    return [f,Math.max(.001,r),Math.max(.001,r)];
  });
  model.add(chain('Tail',sculpt(rings,16),material,tailLevels));
  add('Foot', sculpt([
    [-.106,.001,.001,.018],[-.101,.104,.118,.014],[-.076,.135,.177,.02],
    [-.025,.149,.194,.017],[.04,.134,.18,.007],[.083,.113,.139,-.008],
    [.117,.093,.099,-.022],[.16,.001,.001,-.035]
  ],32,(p,front,a)=>{
    if(front>.5){
      const toes=bell(p[1]+.02,.068);
      p[2]+=.013*front*toes-.021*bell(Math.abs(a)-.34,.078)*toes;
      p[1]+=.009*bell(a,.26)*toes;
    }
  }));
  add('Ruff',sculpt([
    [-.15,.001,.001,.04],[-.114,.038,.052,.031],[-.038,.095,.135,.004],
    [.049,.14,.151,-.013],[.104,.107,.118,-.025],[.14,.001,.001,-.034]
  ],20,(p)=>{p[0]+=.176*((.14-p[1])/.29)**2;}));
  add('Bib', sculpt([
    [-.06,.001,.001,.435],[.057,.134,.051,.443],[.19,.242,.095,.424],
    [.31,.316,.125,.395],[.43,.355,.147,.347],[.566,.347,.15,.317],
    [.68,.238,.1,.325],[.74,.001,.001,.31]
  ], 32, (p, f, a) => {p[1] += .034 * Math.cos(a * 9) * bell(p[1]-.14,.16);}));
  add('Haunch', sculpt([
    [-.305,.001,.001],[-.27,.123,.195],[-.186,.187,.268],[-.05,.224,.317],
    [.08,.23,.302],[.205,.189,.244,.037],[.298,.129,.165,.067],[.344,.001,.001,.07]
  ], 24));
  add('Ear', sculpt([
    [-.11,.238,.144],[0,.288,.147],[.105,.267,.128],[.23,.208,.091],
    [.373,.151,.08],[.51,.087,.054],[.571,.042,.032],[.593,.001,.001]
  ], 32, (p, f) => {
    p[2]-=.091*p[1]+.032*bell(p[1]-.38,.16);
    if(f>0) p[2] -= .113 * f ** 5 * bell(p[1]-.185,.18);
  }));
  // Perpaduan bobot tulang membuat siluet siku tetap menyambung ketika tos.
  const leg = sculpt([
    [-.055,.003,.004],[0,.091,.097],[.09,.102,.107],[.22,.087,.091],
    [.36,.091,.101],[.49,.109,.115],[.64,.138,.147],[.79,.16,.174],
    [.92,.168,.18],[1,.149,.152],[1.08,.001,.001]
  ], 20);
  const joints = [], weights = [];
  for(let i=0;i<leg.attributes.position.count;i++){
    const u = T.MathUtils.clamp(leg.attributes.position.getY(i),0,1);
    joints.push(0,1,2,0);
    weights.push(u*u,2*u*(1-u),(1-u)**2,0);
  }
  leg.setAttribute('skinIndex',new T.Uint16BufferAttribute(joints,4));
  leg.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
  const limb = new T.SkinnedMesh(leg,material);
  limb.name = 'Foreleg';
  const bones = ['Shoulder','Elbow','Wrist'].map((name, i) => {
    const b = new T.Bone();
    b.name = name;
    b.position.y = i ? -.5 : 1;
    return b;
  });
  bones[0].add(bones[1]); bones[1].add(bones[2]);
  limb.add(bones[0]); limb.bind(new T.Skeleton(bones));
  model.add(limb);
  // Lutut maju sementara sendi tumit menekuk ke belakang.
  const rear = sculpt([
    [0,.083,.088],[.1,.084,.087],[.23,.071,.077],[.31,.078,.085],
    [.4,.092,.1],[.55,.111,.135],[.72,.143,.149],[.9,.17,.168],[1,.149,.147]
  ],20);
  model.add(chain('Hindleg',rear,material,[0,.31,.72,1],['Ankle','Hock','Knee','Hip']));
  if(refine) for(const [name,offset] of Object.entries(edits)){
    const geo=model.getObjectByName(name).geometry;
    if(geo.attributes.position.array.length!==offset.length)throw Error('Bake ulang '+name);
    for(const attr of [geo.attributes.position,...(geo.morphAttributes.position??[])]) {
      for(let i=0;i<offset.length;i++)attr.array[i]+=offset[i]/10000;
    }
    geo.computeVertexNormals();
  }
  return model;
}

// Putar seluruh sumbu kaki ke arah bahu. Tanpa rotasi, penampang
// terbalik ketika pergelangan naik melewati bahu pada gerakan tos.
const axis = new T.Vector3(), up = new T.Vector3(0,1,0);
const bend = new T.Vector3(), reverse = new T.Quaternion();
export function reach(limb, side, x, y, z, compress, raised, anchor, hind=false) {
  const [shoulder, elbow, wrist] = limb.skeleton.bones;
  if (anchor) axis.set(anchor.x-x,anchor.y-y,anchor.z-z);
  else axis.set(side * .231 - x, .889 - compress - y, .224 - z);
  const length = Math.max(.02, axis.length());
  limb.position.set(x,y,z);
  limb.quaternion.setFromUnitVectors(up,axis.normalize());
  // Tekukan siku tegak lurus sumbu kaki agar sendi tidak melipat ke dalam.
  bend.set(side * (.035 + raised * .12), -.24 * raised, -.159 + raised * .18);
  if (hind) bend.set(side*.034,.018,.21);
  // IK dua ruas. Batasi lipatan ekstrem saat Mimi mengangkat telapak.
  const lower=.40, upper=.43;
  const along=Math.min(.66*length,Math.max(.34*length,
    (length*length+lower*lower-upper*upper)/(2*length)));
  const radius=Math.min(.219,Math.sqrt(Math.max(0,lower*lower-along*along)));
  bend.addScaledVector(axis,-bend.dot(axis)).setLength(radius);
  bend.applyQuaternion(reverse.copy(limb.quaternion).invert());
  shoulder.position.set(0,length,0);
  elbow.position.set(bend.x,along-length,bend.z);
  wrist.position.set(-bend.x,-along,-bend.z);
}
