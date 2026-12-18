// Model orisinal Mimi. Tiap penampang dari bawah ke atas memuat
// tinggi, setengah lebar, kedalaman dan pergeseran pusat ke depan.
import * as T from 'three';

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

export function kitten() {
  const model = new T.Group();
  const material = new T.MeshStandardMaterial({color:0xffe6ce});
  function add(name, geometry) {
    const m = new T.Mesh(geometry, material);
    m.name = name;
    model.add(m);
  }
  add('Head', sculpt([
    [-.548,.001,.001,.19],[-.535,.15,.19,.19],[-.49,.317,.34,.16],
    [-.415,.485,.431,.093],[-.342,.61,.485,.05],[-.28,.688,.501,.032],
    [-.215,.74,.518,.016],[-.16,.761,.528,.008],[-.1,.767,.534],
    [-.045,.763,.54],[.02,.754,.547],[.08,.739,.55],[.15,.721,.549],
    [.22,.695,.539],[.3,.65,.505],[.38,.58,.456],[.46,.474,.375],
    [.52,.35,.275],[.56,.218,.17],[.58,.001,.001]
  ], 80, (p, front) => {
    if (front <= 0) return;
    const x = Math.abs(p[0]), y = p[1];
    // Jembatan hidung, dua bantalan kumis dan cekungan mata.
    p[2] += front * ( .15 * bell(x,.14) * bell(y+.106,.195)
      + .123 * bell(x-.108,.146) * bell(y+.238,.125)
      - .046 * bell(x-.32,.16) * bell(y-.022,.15));
  }));
  add('Trunk', sculpt([
    [-.64,.001,.001,-.16],[-.59,.305,.383,-.14],[-.46,.438,.528,-.135],
    [-.32,.47,.56,-.132],[-.14,.443,.525,-.112],[.07,.398,.483,-.05],
    [.22,.409,.439,.01],[.38,.396,.394,.063],[.52,.342,.331,.095],
    [.65,.311,.304,.115],[.79,.304,.291,.123],[.86,.001,.001,.13]
  ], 40));
  add('Bib', sculpt([
    [-.06,.001,.001,.435],[.057,.134,.051,.443],[.19,.242,.095,.424],
    [.31,.316,.125,.395],[.43,.355,.147,.347],[.566,.347,.15,.317],
    [.68,.238,.1,.325],[.74,.001,.001,.31]
  ], 32, (p, f, a) => {p[1] += .034 * Math.cos(a * 9) * bell(p[1]-.14,.16);}));
  add('Haunch', sculpt([
    [-.305,.001,.001],[-.27,.147,.23],[-.186,.222,.31],[-.05,.247,.334],
    [.08,.23,.302],[.205,.189,.244,.037],[.298,.129,.165,.067],[.344,.001,.001,.07]
  ], 24));
  add('Ear', sculpt([
    [-.11,.247,.121],[0,.288,.147],[.105,.267,.128],[.23,.208,.091],
    [.35,.144,.064],[.471,.084,.043],[.535,.044,.029],[.55,.001,.001]
  ], 32, (p, f) => {
    if(f>0) p[2] -= .09 * f ** 5 * bell(p[1]-.185,.18);
  }));
  // Perpaduan bobot tulang membuat siluet siku tetap menyambung ketika tos.
  const leg = sculpt([
    [-.055,.003,.004],[0,.112,.115],[.09,.122,.124],[.22,.105,.105],
    [.36,.102,.107],[.49,.11,.114],[.64,.126,.134],[.79,.146,.157],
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
  bend.applyQuaternion(reverse.copy(limb.quaternion).invert());
  shoulder.position.set(0,length,0);
  elbow.position.set(bend.x,-length*.5,bend.z);
  wrist.position.set(-bend.x,-length*.5,-bend.z);
}
