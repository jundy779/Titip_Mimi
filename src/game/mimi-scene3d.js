import {posture, stride} from './mimi-posture.mjs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { kitten, reach } from './kitten.mjs';
import { expressions, contact } from './mimi-expression.mjs';
// Kamar Mimi 3D · gaya anime cel-shaded (toon + outline + rim light + bloom).
// Kontrak sama dengan versi lama: await makeScene(canvas) -> {render(t, s), world(event, z)}.
// Satuan ruang: x kanan, y atas (lantai ~0.1, kepala Mimi ~1.45), z ke arah pemain.
// Semua model dan tekstur dibuat prosedural di sini; tidak ada aset game lain yang dipakai.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const C = {
  cream: 0xffebd3, chest: 0xfffbf6, inner: 0xf69391, pad: 0xf29fb0, nose: 0xe88a99,
  bow: 0xee6d8b, bowDark: 0xcf4c6c, outline: 0x6a3a4e, whisker: 0x995d57,
  bowl: 0xd77f97, milk: 0xfbe9d7, fish: 0xeeb064, yarn: 0xc78ab0,
};

function canvasTexture(size, draw, srgb = true) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(c);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function heartPath(g, x, y, s) {
  g.beginPath();
  g.moveTo(x, y + s * .9);
  g.bezierCurveTo(x - s * 1.15, y + s * .15, x - s * 1.05, y - s * .9, x, y - s * .35);
  g.bezierCurveTo(x + s * 1.05, y - s * .9, x + s * 1.15, y + s * .15, x, y + s * .9);
  g.closePath();
}

async function loadKitten() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch('./mimi-kitten.glb', {signal:controller.signal});
    if (!res.ok) throw Error(String(res.status));
    const {scene} = await new GLTFLoader().parseAsync(await res.arrayBuffer(), '');
    if (!scene.getObjectByName('Foreleg')?.isSkinnedMesh) throw Error('Rig Mimi');
    return scene;
  } catch {
    // Bangun bentuk identik jika aset belum masuk cache saat koneksi terputus.
    return kitten();
  } finally { clearTimeout(timer); }
}

export async function makeScene(canvas) {
  const model = await loadKitten();
  const shape = name => model.getObjectByName(name).geometry;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  } catch (error) {
    console.warn('Kamar Mimi: WebGL2 tidak tersedia', error);
    return null;
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const coarse = matchMedia('(pointer: coarse)').matches;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  canvas.parentElement?.classList.add('has-3d');

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, .1, 60);
  const lookTarget = new THREE.Vector3(0, 1.15, .2);

  // ---------- Latar lukisan teras (sedikit diburamkan untuk kesan kedalaman) ----------
  const backdrop = new Image();
  let bgTex = null, bgAspect = 1672 / 941;
  let lastTint = '';
  function tintTerrace(dusk, night) {
    if (!bgTex) return;
    const key = dusk + ':' + night;
    if (key === lastTint) return;
    lastTint = key;
    const c = bgTex.image, g = c.getContext('2d');
    g.filter = 'blur(1.6px) saturate(1.08)';
    g.drawImage(backdrop, -4, -4, c.width + 8, c.height + 8);
    g.filter = 'none';
    const shade = g.createLinearGradient(0, 0, 0, c.height);
    shade.addColorStop(0, 'rgba(247,124,99,' + dusk * .45 + ')');
    shade.addColorStop(1, 'rgba(234,136,70,' + dusk * .18 + ')');
    g.fillStyle = shade;
    g.fillRect(0, 0, c.width, c.height);
    const sky = g.createLinearGradient(0, 0, 0, c.height);
    sky.addColorStop(0, 'rgba(19,21,65,' + night * .94 + ')');
    sky.addColorStop(.6, 'rgba(53,47,104,' + night * .70 + ')');
    sky.addColorStop(1, 'rgba(88,55,87,' + night * .46 + ')');
    g.fillStyle = sky;
    g.fillRect(0, 0, c.width, c.height);
    bgTex.needsUpdate = true;
  }
  backdrop.onload = () => {
    bgAspect = backdrop.naturalWidth / backdrop.naturalHeight;
    const c = document.createElement('canvas');
    c.width = 1280; c.height = Math.round(1280 / bgAspect);
    bgTex = new THREE.CanvasTexture(c);
    lightMinute = -1;
    daylight();
    bgTex.colorSpace = THREE.SRGBColorSpace;
    scene.background = bgTex;
    lastSize = '';
  };
  backdrop.src = 'mimi-terrace.webp';
  scene.background = new THREE.Color(0xf3d6c8);

  // ---------- Cahaya: matahari hangat dari kiri atas, isi langit merah muda ----------
  const sun = new THREE.DirectionalLight(0xfff3e4, 2.05);
  sun.position.set(-3.2, 6.5, 4.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(coarse ? 1024 : 2048, coarse ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 4, bottom: -1.5, near: 1, far: 16 });
  sun.shadow.radius = 5;
  sun.shadow.bias = -.0008;
  sun.target.position.set(0, .8, 0);
  scene.add(sun, sun.target);
  scene.add(new THREE.HemisphereLight(0xfff6fa, 0xe3a9bb, 1.12));

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 10), new THREE.ShadowMaterial({ color: 0x7c3d5b, opacity: .26 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = .1;
  floor.receiveShadow = true;
  scene.add(floor);

  // ---------- Material toon dengan rim light dan outline inverted hull ----------
  const grad = new THREE.DataTexture(new Uint8Array([150, 215, 255]), 3, 1, THREE.RedFormat);
  grad.minFilter = grad.magFilter = THREE.NearestFilter;
  grad.needsUpdate = true;

  function toon(color, { rim = .55, ...opts } = {}) {
    const m = new THREE.MeshToonMaterial({ color, gradientMap: grad, ...opts });
    m.onBeforeCompile = sh => {
      sh.uniforms.rimStrength = { value: rim };
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float rimStrength;')
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
          {
            vec3 nv = normalize(normal);
            float f = 1.0 - abs(dot(nv, normalize(vViewPosition)));
            float side = 0.35 + 0.65 * smoothstep(-0.3, 0.5, -nv.x + nv.y * 0.4);
            gl_FragColor.rgb += vec3(1.0, 0.95, 0.9) * smoothstep(0.6, 0.7, f) * rimStrength * side;
          }`);
    };
    return m;
  }
  const outlineCache = new Map();
  function outlineMat(width) {
    if (outlineCache.has(width)) return outlineCache.get(width);
    const m = new THREE.MeshBasicMaterial({ color: C.outline, side: THREE.BackSide });
    m.onBeforeCompile = sh => {
      sh.uniforms.ow = { value: width };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float ow;')
        .replace('#include <begin_vertex>', 'vec3 transformed = position + normal * ow;');
    };
    outlineCache.set(width, m);
    return m;
  }
  const noRay = () => {};
  function part(geo, material, { outline = .016, cast = true } = {}) {
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = cast;
    if (outline) {
      const o = new THREE.Mesh(geo, outlineMat(outline));
      o.raycast = noRay;
      mesh.add(o);
    }
    return mesh;
  }
  const ellipsoid = (a, b, c, ws = 40, hs = 28) => new THREE.SphereGeometry(1, ws, hs).scale(a, b, c);

  // Serat pendek mengikuti arah UV. Satu tekstur tetap untuk seluruh bulu.
  const coat = canvasTexture(512, (g, size) => {
    g.fillStyle = '#fffaf6';
    g.fillRect(0, 0, size, size);
    let seed = 149;
    const rand = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
    for (let i = 0; i < 12500; i++) {
      const x = rand() * size, y = rand() * size;
      const dx = Math.sin(x * Math.PI * 4 / size) * 3 + rand() * 3 - 1.5;
      g.strokeStyle = i % 3 ? 'rgba(211,145,112,.105)' : 'rgba(255,255,255,.65)';
      g.lineWidth = .5 + rand();
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + dx * .3, y + 4, x + dx, y + 6 + rand() * 7);
      g.stroke();
    }
  });
  const mat = {
    cream: toon(C.cream, { map: coat }), chest: toon(C.chest, { map: coat, rim: .4 }), inner: toon(C.inner, { rim: .2 }),
    pad: toon(C.pad, { rim: .2 }), nose: toon(C.nose, { rim: .3 }),
  };

  // ---------- Mimi ----------
  const cat = new THREE.Group();
  scene.add(cat);
  // Bayangan kontak tetap di lantai ketika kaki dan tubuh terangkat.
  const shade = canvasTexture(128, (g, n) => {
    const fade = g.createRadialGradient(64,64,0,64,64,64);
    fade.addColorStop(0,'#51293c');
    fade.addColorStop(.5,'rgba(81,41,60,.6)');
    fade.addColorStop(1,'rgba(81,41,60,0)');
    g.fillStyle = fade;
    g.fillRect(0,0,n,n);
  });
  function shadow(width, depth) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width,depth),
      new THREE.MeshBasicMaterial({map:shade,transparent:true,depthWrite:false}));
    mesh.rotation.x = -Math.PI / 2;
    mesh.renderOrder = 1;
    scene.add(mesh);
    return mesh;
  }
  const underBody = shadow(1.95,1.42), underFeet = [shadow(.6,.65),shadow(.6,.65)];
  const bodyPivot = new THREE.Group();
  cat.add(bodyPivot);
  const body = part(shape('Trunk'), mat.cream, { outline: .014 });
  const chest = part(shape('Bib'), mat.chest, { outline: 0 });
  body.add(chest);
  bodyPivot.add(body);
  // Lengkungan tulang belakang menggerakkan dada dan punggung bersama.
  const sections = [body,chest].map(mesh=>({mesh,rest:mesh.geometry.attributes.position.array.slice()}));
  let previousBend=0,previousArch=0;
  function spine(bend, arch) {
    if(Math.abs(bend-previousBend)+Math.abs(arch-previousArch)<.0005)return;
    previousBend=bend;previousArch=arch;
    for(const {mesh,rest} of sections){
      const geo=mesh.geometry, p=geo.attributes.position;
      for(let i=0;i<p.count;i++){
        const u=rest[3*i+1], offset=Math.max(0,1-((u-.06)/.72)**2);
        p.setXYZ(i,rest[3*i]+bend*offset,u,rest[3*i+2]-arch*offset);
      }
      p.needsUpdate=true;
      geo.computeVertexNormals();
    }
  }
  const hind=[], rearShade=[shadow(.62,.72),shadow(.62,.72)];
  const haunch = [], feet = [], legs = [], paws = [];
  for (const side of [-1, 1]) {
    const h = part(shape('Haunch'), mat.cream);
    h.position.set(side * .355, .34, -.14);
    bodyPivot.add(h); haunch.push(h);
    const f = part(ellipsoid(.178, .122, .268), mat.cream);
    f.position.set(side * .39, .14, .18);
    bodyPivot.add(f); feet.push(f);
    for(const rear of [false,true]) {
    const leg = clone(model.getObjectByName('Foreleg'));
    leg.material = mat.cream;
    leg.castShadow = true;
    leg.frustumCulled = false;
    const edge = new THREE.SkinnedMesh(leg.geometry, outlineMat(.009));
    edge.bind(leg.skeleton, leg.bindMatrix);
    edge.frustumCulled = false;
    edge.raycast = noRay;
    leg.add(edge);
    bodyPivot.add(leg); (rear?hind:legs).push(leg);
    }
    const paw = part(ellipsoid(.175, .17, .135), mat.chest);
    const bean = part(ellipsoid(.075, .062, .03), mat.pad, { outline: 0, cast: false });
    bean.position.set(0, -.02, .119);
    paw.add(bean);
    for (let j = -1; j <= 1; j++) {
      const toe = part(ellipsoid(.034, .03, .016), mat.pad, { outline: 0, cast: false });
      toe.position.set(j * .055, .065, .116);
      paw.add(toe);
      // Tiga ujung jari membulat, ikut berputar bersama telapak.
      const tip = part(ellipsoid(.064,.073,.062,16,12), mat.chest, {outline:0,cast:false});
      tip.position.set(j * .082, .105 - Math.abs(j) * .018, .042);
      paw.add(tip);
    }
    bodyPivot.add(paw); paws.push(paw);
  }

  // Ekor: tabung meruncing dengan ujung mengembang, dibangun ulang tiap frame di buffer yang sama.
  const TS = 38, TR = 18;
  const tailGeo = new THREE.BufferGeometry();
  tailGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((TS + 1) * (TR + 1) * 3), 3));
  tailGeo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array((TS + 1) * (TR + 1) * 3), 3));
  {
    const idx = [];
    for (let i = 0; i < TS; i++) for (let j = 0; j < TR; j++) {
      const a = i * (TR + 1) + j, b = a + TR + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    tailGeo.setIndex(idx);
  }
  const tailUv = [];
  for (let i = 0; i <= TS; i++) for (let j = 0; j <= TR; j++) tailUv.push(j / TR, i / TS);
  tailGeo.setAttribute('uv', new THREE.Float32BufferAttribute(tailUv, 2));
  const bands = [];
  const honey = new THREE.Color(0xd99762), ivory = new THREE.Color(0xffffff);
  for (let i=0;i<=TS;i++){
    const f = i/TS;
    const tint = Math.max(...[.47,.642,.795].map(c=>Math.exp(-(((f-c)/.041)**4))));
    const color = ivory.clone().lerp(honey,tint * .67);
    for(let j=0;j<=TR;j++) bands.push(color.r,color.g,color.b);
  }
  tailGeo.setAttribute('color',new THREE.Float32BufferAttribute(bands,3));
  const tail = part(tailGeo, toon(C.cream,{map:coat,vertexColors:true,rim:.29}), { outline: .011 });
  tail.frustumCulled = false;
  tail.children[0].frustumCulled = false;
  cat.add(tail);
  const tailCurve = new THREE.CatmullRomCurve3(Array.from({ length: 9 }, () => new THREE.Vector3()));
  function updateTail(phase, gait, curl, flat, hip, flick, tuck) {
    for (let i = 0; i < 9; i++) {
      const f = i / 8, swing = Math.sin(phase - f * 1.6) * (1 + gait * .4) * (1 - curl * .8);
      const ux = -.235 - 1.01 * Math.sin(f * 2.18) + .116 * f * swing;
      const uy = .19 + .055 * (1 - f) + f ** 3 * (.83 + .172 * swing + gait * .27);
      const uz = -.46 + .61 * Math.sin(f * 2.7) + .13 * swing * f;
      // Saat tidur ekor melingkar di lantai, ujungnya ke depan kaki.
      const a = f * 2.75;
      const cx = lerp(.13+.53*Math.sin(a),-.14-.61*Math.sin(a),tuck);
      const cy = .17 + .09*(1-f)**3 + .025 * Math.sin(f * 3);
      const cz = -.59 + .655*(1-Math.cos(a)) + .05 * swing;
      const tip = f*f;
      const x = lerp(ux, -.12 + f*.21*swing, flat)+flick*tip;
      const y = lerp(uy, hip+.05 + f*(.78-.4*gait) + tip*.18*swing, flat);
      const z = lerp(uz, -.56 - f*(1.08+.12*gait) + tip*.14, flat);
      tailCurve.points[i].set(lerp(x,cx-.084,curl),lerp(y,cy,curl),lerp(z,cz,curl));
    }
    const frames = tailCurve.computeFrenetFrames(TS, false);
    const pos = tailGeo.attributes.position.array, nor = tailGeo.attributes.normal.array;
    const p = new THREE.Vector3(), n = new THREE.Vector3();
    for (let i = 0; i <= TS; i++) {
      const f = i / TS;
      tailCurve.getPointAt(f, p);
      let r = .145 - .022 * f + .036 * Math.exp(-(((f - .705) / .25) ** 2));
      r *= Math.sqrt(Math.max(0, 1 - f ** 14));
      for (let j = 0; j <= TR; j++) {
        const a = j / TR * Math.PI * 2;
        n.copy(frames.normals[i]).multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[i], Math.sin(a));
        const k = (i * (TR + 1) + j) * 3;
        pos[k] = p.x + n.x * r; pos[k + 1] = p.y + n.y * r; pos[k + 2] = p.z + n.z * r;
        nor[k] = n.x; nor[k + 1] = n.y; nor[k + 2] = n.z;
      }
    }
    tailGeo.attributes.position.needsUpdate = true;
    tailGeo.attributes.normal.needsUpdate = true;
    tailGeo.computeBoundingSphere();
  }

  // Kepala
  const head = new THREE.Group();
  cat.add(head);
  head.scale.setScalar(.861);
  const skull = part(shape('Head'), mat.cream, { outline: .014 });
  head.add(skull);
  // Ujung bulu pipi mengikuti lengkung rahang.
  for (const side of [-1, 1]) {
    for (let j=0;j<3;j++) {
      const tuft = part(new THREE.ConeGeometry(.083,.211,12),mat.cream,{outline:.008});
      tuft.scale.z = 1.55;
      tuft.position.set(side * (.719 - j * .042), -.104 - j * .084, .02);
      tuft.rotation.z = -side * (1.62 + j * .201);
      head.add(tuft);
    }
  }
  const ears = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * .462, .316, -.054);
    const outer = part(shape('Ear'), mat.cream, { outline: .014 });
    const innerEar = part(shape('Ear'), mat.inner, { outline: 0, cast: false });
    innerEar.scale.set(.715,.751,.48);
    innerEar.position.set(0,.038,.069);
    innerEar.rotation.y = -side * .16;
    outer.add(innerEar);
    for(let j=0;j<3;j++) {
      const tuft = part(new THREE.ConeGeometry(.044,.15 - j*.02,10),mat.chest,{outline:0});
      tuft.position.set(side * (.12 - j*.049), .129 - j*.018,.142);
      tuft.rotation.z = side * (.5 + j*.25);
      outer.add(tuft);
    }
    pivot.add(outer);
    head.add(pivot);
    ears.push(pivot);
  }
  const leather = new THREE.Shape();
  leather.moveTo(-.063,.019);
  leather.quadraticCurveTo(0,.042,.063,.019);
  leather.quadraticCurveTo(.056,-.007,0,-.05);
  leather.quadraticCurveTo(-.056,-.007,-.063,.019);
  const nose = part(new THREE.ExtrudeGeometry(leather, {depth:.015,bevelSize:.006,bevelThickness:.009,bevelSegments:3}),mat.nose,{outline:.005,cast:false});
  nose.position.set(0,-.13,.738);
  head.add(nose);
  const cheekFans = [];
  {
    for (const side of [-1, 1]) {
    const pts = [];
    for (let j = 0; j < 3; j++) {
      pts.push(new THREE.Vector3(side * .24, -.172 - j * .037, .574), new THREE.Vector3(side * (.986 - j * .04), -.125 - j * .122, .51));
    }
    const whiskers = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: C.whisker, transparent: true, opacity: .8 }));
    whiskers.geometry.translate(-side * .42, .145, -.45);
    whiskers.position.set(side * .42, -.145, .45);
    cheekFans.push({side, whiskers});
    head.add(whiskers);
    }
  }

  // Pita stroberi di telinga kanan (sudut pandang pemain).
  const seeds = canvasTexture(128, (g, s) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, s, s);
    g.fillStyle = 'rgba(255,240,200,.95)';
    for (let i = 0; i < 18; i++) {
      const x = (i * 37 % 128), y = (i * 61 % 128);
      g.beginPath(); g.ellipse(x, y, 3, 5, .4, 0, Math.PI * 2); g.fill();
    }
  });
  const bowMat = toon(C.bow, { map: seeds, rim: .4 });
  const bow = new THREE.Group();
  bow.position.set(.553, .365, .307);
  bow.scale.setScalar(.76);
  bow.rotation.z = -.25;
  for (const side of [-1, 1]) {
    const lobe = part(ellipsoid(.2, .14, .1), bowMat, { outline: .012 });
    lobe.position.set(side * .16, 0, 0);
    lobe.rotation.z = side * .42;
    bow.add(lobe);
    const ribbon = part(new THREE.BoxGeometry(.07, .2, .03), toon(C.bowDark, { rim: .3 }), { outline: .01 });
    ribbon.position.set(side * .06, -.15, .02);
    ribbon.rotation.z = side * .35;
    bow.add(ribbon);
  }
  const knot = part(ellipsoid(.085, .088, .075), toon(C.bowDark, { rim: .4 }), { outline: .012 });
  knot.position.z = .04;
  const leaf = part(new THREE.ConeGeometry(.06, .12, 5), toon(0x7fbf86, { rim: .3 }), { outline: .008, cast: false });
  leaf.position.set(0, .1, .02);
  bow.add(knot, leaf);
  head.add(bow);

  // Surai singa untuk musim Leo dan ulang tahun Iqlima: kelopak keemasan di belakang kepala.
  const mane = new THREE.Group();
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2;
    const tuft = part(new THREE.ConeGeometry(.17, .42, 8), toon(i % 2 ? 0xf2b24c : 0xe5892f, { rim: .5 }), { outline: .012 });
    tuft.position.set(Math.cos(a) * .78, Math.sin(a) * .66 - .02, -.18);
    tuft.rotation.z = a - Math.PI / 2;
    mane.add(tuft);
  }
  mane.visible = false;
  head.add(mane);

  // Wajah anime digambar di kanvas dan ditempel pada sisi depan kepala.
  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = faceCanvas.height = 768;
  const fg = faceCanvas.getContext('2d');
  const faceTex = new THREE.CanvasTexture(faceCanvas);
  faceTex.colorSpace = THREE.SRGBColorSpace;
  faceTex.anisotropy = 8;
  // Salin bagian depan persis dari mesh agar mulut tidak tenggelam di bawah hidung.
  const faceGeo = shape('Head').clone();
  {
    const {position:p, uv} = faceGeo.attributes;
    const front = [];
    for(let i=0;i<faceGeo.index.count;i+=3) {
      const a=faceGeo.index.getX(i), b=faceGeo.index.getX(i+1), c=faceGeo.index.getX(i+2);
      const u=(uv.getX(a)+uv.getX(b)+uv.getX(c))/3;
      if(u>.25 && u<.75) front.push(a,b,c);
    }
    faceGeo.setIndex(front);
    for (let i = 0; i < p.count; i++) {
      uv.setXY(i, p.getX(i) / 1.6 + .5, p.getY(i) / 1.36 + .5);
      p.setZ(i,p.getZ(i)+.003);
    }
  }
  const face = new THREE.Mesh(faceGeo, toon(0xffffff, { map: faceTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, rim: 0 }));
  face.renderOrder = 2;
  head.add(face);
  const P = (x, y) => [(x / 1.6 + .5) * 768, (.5 - y / 1.36) * 768];
  let faceKey = '';
  function drawEye(side, open, gx, gy, happy) {
    const [cx, cy] = P(side * .318, .038);
    const rx = 80, ry = 78;
    fg.save();
    if (happy || open < .28) {
      fg.strokeStyle = '#4a2438'; fg.lineWidth = 11; fg.lineCap = 'round';
      fg.beginPath();
      if (happy) fg.arc(cx, cy + 26, 46, Math.PI * 1.12, Math.PI * 1.88);
      else { fg.moveTo(cx - 52, cy + 6); fg.quadraticCurveTo(cx, cy + 24, cx + 52, cy + 6); }
      fg.stroke();
      fg.restore();
      return;
    }
    fg.translate(cx, cy);
    fg.scale(side, open);
    fg.rotate(-.062);
    // Siluet almond dengan sudut luar sedikit terangkat.
    fg.beginPath();
    fg.moveTo(-rx, 10);
    fg.bezierCurveTo(-75,-68,0,-100,rx,-34);
    fg.bezierCurveTo(68,87,-41,96,-rx,10);
    fg.closePath();
    fg.fillStyle='#452231'; fg.fill();
    fg.clip();
    const ix = gx * 16 * side, iy = -gy * 10;
    const iris = fg.createLinearGradient(0,-ry,0,ry);
    iris.addColorStop(0,'#291324'); iris.addColorStop(.36,'#955125');
    iris.addColorStop(.74,'#f5a638'); iris.addColorStop(1,'#ffed9f');
    fg.fillStyle=iris;
    fg.beginPath();fg.ellipse(ix,iy+1,70,71,0,0,Math.PI*2);fg.fill();
    fg.fillStyle='#281726';
    fg.beginPath();fg.ellipse(ix,iy-6,35,55,0,0,Math.PI*2);fg.fill();
    fg.fillStyle='rgba(44,18,42,.4)';
    fg.fillRect(-rx,-ry,rx*2,ry-22);
    fg.fillStyle='#fff';
    fg.beginPath();fg.ellipse(ix-side*28,iy-31,18,20,0,0,Math.PI*2);fg.fill();
    fg.beginPath();fg.arc(ix+side*35,iy+27,8,0,Math.PI*2);fg.fill();
    fg.restore();
    fg.save();fg.translate(cx,cy);fg.scale(side,open);fg.rotate(-.062);
    fg.lineCap='round';fg.strokeStyle='#402031';fg.lineWidth=10;
    fg.beginPath();fg.moveTo(-rx,10);fg.bezierCurveTo(-75,-68,0,-100,rx,-34);
    fg.lineTo(rx+11,-44);fg.stroke();
    fg.restore();
  }
  function drawFace(open, gx, gy, happy, mouth) {
    const key = [Math.round(open * 8), Math.round(gx * 14), Math.round(gy * 10), happy, mouth].join();
    if (key === faceKey) return;
    faceKey = key;
    fg.clearRect(0, 0, 768, 768);
    // Corak tabby madu pada dahi dan pipi.
    for (const side of [-1, 1]) {
      fg.save(); fg.translate(384,384); fg.scale(side,1);
      fg.fillStyle='rgba(199,121,60,.38)';
      for(const [x,y,w] of [[0,-130,22],[67,-163,20],[131,-186,14]]) {
        fg.beginPath();fg.moveTo(x,y);fg.quadraticCurveTo(x-w,-213,x-w,-340);
        fg.lineTo(x+w*2,-340);fg.quadraticCurveTo(x+w,-194,x,y);fg.fill();
      }
      for(let j=0;j<2;j++){
        fg.beginPath();fg.moveTo(221+j*7,66+j*39);
        fg.quadraticCurveTo(308,60+j*32,381,-7+j*52);
        fg.lineTo(381,44+j*52);fg.quadraticCurveTo(292,87+j*38,221+j*7,66+j*39);fg.fill();
      }
      const blush = fg.createRadialGradient(207,81,6,207,81,66);
      blush.addColorStop(0,'rgba(247,121,124,.48)');blush.addColorStop(1,'rgba(247,121,124,0)');
      fg.fillStyle=blush; fg.fillRect(135,17,143,130);
      fg.fillStyle='#fff7eb';
      fg.beginPath();fg.ellipse(54,132,60,54,.16,0,Math.PI*2);fg.fill();
      fg.fillStyle='#ac6958';
      for(const [x,y] of [[64,110],[80,128],[54,135]]) {
        fg.beginPath();fg.arc(x,y,3,0,Math.PI*2);fg.fill();
      }
      fg.restore();
      drawEye(side, open, gx, gy, happy);
    }
    const [mx, my] = P(0, -.28);
    fg.strokeStyle = '#6a3a4e'; fg.lineWidth = 6; fg.lineCap = 'round'; fg.lineJoin = 'round';
    fg.beginPath();fg.moveTo(mx,my-55);fg.lineTo(mx,my);fg.stroke();
    if (mouth === 'yawn') {
      fg.fillStyle = '#a93f5a';
      fg.beginPath(); fg.ellipse(mx, my + 30, 52, 66, 0, 0, Math.PI * 2); fg.fill(); fg.stroke();
      fg.fillStyle = '#f39aaa'; fg.beginPath(); fg.ellipse(mx, my + 66, 34, 22, 0, 0, Math.PI * 2); fg.fill();
      fg.fillStyle = '#ffffff';
      for (const side of [-1, 1]) { fg.beginPath(); fg.moveTo(mx + side * 34, my - 14); fg.lineTo(mx + side * 22, my + 10); fg.lineTo(mx + side * 12, my - 18); fg.fill(); }
    } else if (mouth === 'open') {
      fg.fillStyle = '#b9475f';
      fg.beginPath(); fg.moveTo(mx - 24, my); fg.quadraticCurveTo(mx, my + 44, mx + 24, my); fg.closePath(); fg.fill(); fg.stroke();
      fg.fillStyle = '#f39aaa'; fg.beginPath(); fg.ellipse(mx, my + 20, 12, 9, 0, 0, Math.PI * 2); fg.fill();
    } else {
      if (mouth === 'tongue') {
        fg.fillStyle = '#f08ca0'; fg.beginPath(); fg.ellipse(mx + 6, my + 14, 11, 14, .2, 0, Math.PI * 2); fg.fill();
      }
      fg.beginPath(); fg.moveTo(mx - 48, my - 9); fg.quadraticCurveTo(mx - 25, my + 23, mx, my); fg.quadraticCurveTo(mx + 25, my + 23, mx + 48, my - 9); fg.stroke();
    }
    faceTex.needsUpdate = true;
  }

  // ---------- Mainan ----------
  // Bangku jendela. Saat Mimi melompat, bantalan naik ke tinggi pendaratan.
  const seat = new THREE.Group(), windowSeat = new THREE.Group();
  scene.add(seat,windowSeat);
  const velvet = toon(0xe88b9f), pillow = toon(0xffd8d4), piping = toon(0xfff3ce);
  const cushion = part(new THREE.CylinderGeometry(1.08,1.02,.31,56),velvet,{outline:.011});
  cushion.scale.z=1.05;
  cushion.position.y=.16;
  seat.add(cushion);
  const linen = part(ellipsoid(1.1,.13,1.14),pillow,{outline:.008});
  linen.position.y=.30;
  seat.add(linen);
  const seam=part(new THREE.TorusGeometry(1.075,.018,8,56),piping,{outline:0});
  seam.rotation.x=Math.PI/2;
  seam.scale.y=1.05;
  seam.position.y=.26;
  seat.add(seam);
  const bolster=part(ellipsoid(1.05,.42,.236),velvet,{outline:.011});
  bolster.position.set(0,.57,-.81);
  seat.add(bolster);
  for(const side of [-1,1]){
    const arm=part(ellipsoid(.143,.245,.691),velvet,{outline:.01});
    arm.position.set(side*.99,.436,-.174);
    seat.add(arm);
    const post = part(new THREE.CylinderGeometry(.065,.073,1.7,12),piping,{outline:.006});
    post.position.set(side*1.81,.85,-1.45);
    windowSeat.add(post);
  }
  const rail=part(new THREE.BoxGeometry(4.6,.14,.4),piping,{outline:.009});
  rail.position.set(0,.47,-1.49);
  windowSeat.add(rail);
  const rim = part(new THREE.TorusGeometry(1.81,.069,10,48,Math.PI),piping,{outline:.008});
  rim.position.set(0,1.69,-1.45);
  windowSeat.add(rim);
  const toys = new THREE.Group();
  scene.add(toys);
  const yarnTex = canvasTexture(256, (g, s) => {
    g.fillStyle = '#c98bb2'; g.fillRect(0, 0, s, s);
    g.lineWidth = 5;
    for (let i = 0; i < 46; i++) {
      g.strokeStyle = i % 3 ? 'rgba(255,215,232,.55)' : 'rgba(120,55,95,.35)';
      g.beginPath();
      const y = (i * 23) % s, tilt = (i % 7) * 9 - 27;
      g.moveTo(-10, y); g.bezierCurveTo(s * .3, y + tilt, s * .7, y - tilt, s + 10, y + tilt * .5); g.stroke();
    }
  });
  const yarn = part(new THREE.SphereGeometry(.2, 36, 24), toon(0xffffff, { map: yarnTex, rim: .5 }), { outline: .012 });
  toys.add(yarn);
  const threadMat = toon(0xe2a9c6, { rim: .2 });
  let thread = null;
  function updateThread(x, y, t) {
    const pts = [new THREE.Vector3(x + .12, y - .12, 1.08)];
    for (let i = 1; i <= 6; i++) {
      const f = i / 6;
      pts.push(new THREE.Vector3(x + .12 + f * .55 + Math.sin(t * 2 + i) * .03, Math.max(.115, y - .12 - f * (y - .1) * 1.4), 1.1 + f * .3 + Math.sin(f * 7) * .06));
    }
    thread?.geometry.dispose();
    const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, .014, 6, false);
    if (!thread) { thread = new THREE.Mesh(geo, threadMat); thread.castShadow = true; toys.add(thread); }
    else thread.geometry = geo;
  }
  const bowl = new THREE.Group();
  {
    const profile = [[.0, .0], [.34, .0], [.4, .06], [.42, .2], [.38, .22], [.33, .1], [.0, .1]].map(([x, y]) => new THREE.Vector2(x, y));
    const dish = part(new THREE.LatheGeometry(profile, 40), toon(C.bowl, { rim: .45, side: THREE.DoubleSide }), { outline: .012 });
    const milk = part(new THREE.CircleGeometry(.36, 32).rotateX(-Math.PI / 2), toon(C.milk, { rim: 0 }), { outline: 0, cast: false });
    milk.position.y = .14;
    bowl.add(dish, milk);
    for (let i = 0; i < 3; i++) {
      const bite = part(ellipsoid(.09, .045, .05), toon(C.fish, { rim: .3 }), { outline: .008, cast: false });
      bite.position.set(-.12 + i * .12, .17, (i % 2) * .08 - .04);
      bite.rotation.y = i;
      bowl.add(bite);
    }
  }
  bowl.position.set(.82, .1, 1.15);
  bowl.scale.set(.95, .95, .8);
  toys.add(bowl);
  const fish = new THREE.Group();
  {
    const fbody = part(ellipsoid(.17, .09, .08), toon(C.fish, { rim: .45 }), { outline: .01 });
    const ftail = part(new THREE.ConeGeometry(.09, .14, 3).rotateZ(Math.PI / 2), toon(0xdd9858, { rim: .3 }), { outline: .01 });
    ftail.position.x = -.2;
    const feye = new THREE.Mesh(new THREE.SphereGeometry(.018, 10, 8), new THREE.MeshBasicMaterial({ color: 0x3b1d30 }));
    feye.position.set(.1, .025, .07);
    fish.add(fbody, ftail, feye);
  }
  toys.add(fish);
  // Gelembung busa: sprite bergambar (tepi pelangi + kilau), selalu menghadap kamera.
  const bubbleTex = canvasTexture(256, (g, n) => {
    const c = n / 2, r = n * .46;
    const fill = g.createRadialGradient(c, c, r * .2, c, c, r);
    fill.addColorStop(0, 'rgba(230,246,255,.10)'); fill.addColorStop(.72, 'rgba(210,236,255,.22)'); fill.addColorStop(1, 'rgba(200,230,255,.55)');
    g.fillStyle = fill; g.beginPath(); g.arc(c, c, r, 0, Math.PI * 2); g.fill();
    for (let k = 0; k < 36; k++) {
      g.strokeStyle = `hsla(${k * 10 + 180},85%,72%,.75)`; g.lineWidth = 7;
      g.beginPath(); g.arc(c, c, r - 4, k / 36 * Math.PI * 2, (k + 1.2) / 36 * Math.PI * 2); g.stroke();
    }
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 3;
    g.beginPath(); g.arc(c, c, r - 1, 0, Math.PI * 2); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.95)';
    g.beginPath(); g.ellipse(c - r * .42, c - r * .45, r * .2, r * .11, -.7, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(c + r * .4, c + r * .38, r * .06, 0, Math.PI * 2); g.fill();
  });
  const bubbleMat = new THREE.SpriteMaterial({ map: bubbleTex, transparent: true, depthWrite: false });
  const bubbles = Array.from({ length: 6 }, () => {
    const b = new THREE.Sprite(bubbleMat);
    b.renderOrder = 3;
    toys.add(b);
    return b;
  });

  // ---------- Suasana: kelopak 3D, kilau, berkas cahaya, hati ----------
  const petalCount = reduced.matches ? 0 : coarse ? 40 : 70;
  const petalShape = new THREE.Shape();
  petalShape.moveTo(0, -.05); petalShape.bezierCurveTo(.05, -.03, .045, .04, 0, .05); petalShape.bezierCurveTo(-.045, .04, -.05, -.03, 0, -.05);
  const petals = new THREE.InstancedMesh(new THREE.ShapeGeometry(petalShape, 6), new THREE.MeshBasicMaterial({ color: 0xffc3d3, side: THREE.DoubleSide, transparent: true, opacity: .92 }), Math.max(1, petalCount));
  petals.count = petalCount;
  petals.frustumCulled = false;
  const petalSeeds = Array.from({ length: petalCount }, (_, i) => ({
    x: (Math.random() - .5) * 7, y: Math.random() * 4.5, z: -2.5 + Math.random() * 6.5,
    v: .18 + Math.random() * .25, s: .7 + Math.random() * .9, p: Math.random() * 6.28, i,
  }));
  scene.add(petals);
  const sparkleTex = canvasTexture(64, (g, s) => {
    const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.25, 'rgba(255,240,220,.7)'); r.addColorStop(1, 'rgba(255,240,220,0)');
    g.fillStyle = r; g.fillRect(0, 0, s, s);
  });
  const sparkleGeo = new THREE.BufferGeometry();
  const sparkleN = reduced.matches ? 0 : 36;
  const sparklePos = new Float32Array(sparkleN * 3);
  for (let i = 0; i < sparkleN; i++) sparklePos.set([(Math.random() - .5) * 6, .2 + Math.random() * 3, -1.5 + Math.random() * 3.5], i * 3);
  sparkleGeo.setAttribute('position', new THREE.BufferAttribute(sparklePos, 3));
  const sparkles = new THREE.Points(sparkleGeo, new THREE.PointsMaterial({ map: sparkleTex, size: .09, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xfff1d6 }));
  scene.add(sparkles);
  const rayTex = canvasTexture(64, (g, s) => {
    const r = g.createLinearGradient(0, 0, 0, s);
    r.addColorStop(0, 'rgba(255,248,230,.9)'); r.addColorStop(1, 'rgba(255,248,230,0)');
    g.fillStyle = r; g.fillRect(0, 0, s, s);
    const h = g.createLinearGradient(0, 0, s, 0);
    h.addColorStop(0, 'rgba(0,0,0,1)'); h.addColorStop(.5, 'rgba(0,0,0,0)'); h.addColorStop(1, 'rgba(0,0,0,1)');
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = h; g.fillRect(0, 0, s, s);
  });
  const rays = [];
  for (let i = 0; i < 3; i++) {
    const ray = new THREE.Mesh(new THREE.PlaneGeometry(.9 + i * .3, 6), new THREE.MeshBasicMaterial({ map: rayTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: .1 }));
    ray.position.set(-2.4 + i * 1.1, 2.4, -2.2 + i * .2);
    ray.rotation.z = -.42;
    scene.add(ray); rays.push(ray);
  }
  const heartTex = canvasTexture(128, (g, s) => {
    heartPath(g, s / 2, s / 2, s * .36);
    const r = g.createLinearGradient(0, 0, 0, s);
    r.addColorStop(0, '#ffb3c7'); r.addColorStop(1, '#ee5f86');
    g.fillStyle = r; g.fill();
    g.lineWidth = 6; g.strokeStyle = '#ffffff'; g.stroke();
  });
  const hearts = [];
  function burst(n, x, y) {
    if (reduced.matches) return;
    for (let i = 0; i < n; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: heartTex, transparent: true, depthWrite: false }));
      sp.scale.setScalar(.22);
      sp.position.set(x + (Math.random() - .5) * .8, y + Math.random() * .3, .7);
      sp.userData = { born: clock, vx: (Math.random() - .5) * .4, life: 1.1 + Math.random() * .5 };
      scene.add(sp); hearts.push(sp);
    }
  }

  const zTex = canvasTexture(128, (g, n) => {
    g.font = 'bold 92px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 10; g.strokeStyle = '#ffffff'; g.strokeText('z', n / 2, n / 2);
    g.fillStyle = '#8a6fc4'; g.fillText('z', n / 2, n / 2);
  });
  let lastZ = -Infinity;
  function snore(x, y) {
    if (reduced.matches) return;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: zTex, transparent: true, depthWrite: false }));
    sp.scale.setScalar(.2);
    sp.position.set(x + .3, y, .6);
    sp.userData = { born: clock, vx: .25, life: 2.2 };
    scene.add(sp); hearts.push(sp);
  }
  const habitW = { sleep: 0, groom: 0, stretch: 0, yawn: 0, ask: 0 };
  const lerp = (a, b, w) => a + (b - a) * w;

  // ---------- Pascaproses: bloom lembut, gradasi warna, vinyet ----------
  const target = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .22, .5, .93);
  composer.addPass(bloom);
  composer.addPass(new ShaderPass({
    uniforms: { tDiffuse: { value: null } },
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform sampler2D tDiffuse;varying vec2 vUv;
      void main(){vec4 c=texture2D(tDiffuse,vUv);vec2 d=(vUv-.5)*vec2(1.,.85);
      float v=smoothstep(.9,.28,length(d));c.rgb*=mix(.8,1.,v);
      float l=dot(c.rgb,vec3(.299,.587,.114));c.rgb=mix(vec3(l),c.rgb,1.07);
      c.rgb*=vec3(1.02,.995,1.01);gl_FragColor=c;}`,
  }));
  composer.addPass(new OutputPass());

  // ---------- Kamera, ukuran, kualitas adaptif ----------
  let lastSize = '', quality = coarse ? 1.5 : 2, aspect = 1;
  const expression = expressions();
  function notice(e) {
    if (!e.isPrimary) return;
    const point = world(e, .55);
    expression.notice(clock, Math.tanh((point.x - cat.position.x) * 1.4), Math.tanh(point.y - 1.55),
      e.pointerType === 'mouse' && e.type === 'pointermove' && !e.buttons);
  }
  canvas.addEventListener('pointerdown', notice);
  const pointer = { x: 0, y: 0 }, sway = { x: 0, y: 0 };
  canvas.addEventListener('pointermove', e => {
    notice(e);
    const r = canvas.getBoundingClientRect();
    pointer.x = (e.clientX - r.left) / r.width * 2 - 1;
    pointer.y = (e.clientY - r.top) / r.height * 2 - 1;
  });
  canvas.addEventListener('pointerleave', () => { pointer.x = pointer.y = 0; });
  function resize() {
    const ratio = Math.min(devicePixelRatio || 1, quality);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const key = [w, h, ratio].join();
    if (key === lastSize || !w || !h) return;
    lastSize = key;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(ratio);
    composer.setSize(w, h);
    bloom.resolution.set(w * ratio / 2, h * ratio / 2);
    aspect = w / h;
    const dist = 6.4, V = Math.max(3.3, 3.8 / aspect);
    camera.fov = 2 * Math.atan(V / 2 / dist) * 180 / Math.PI;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    if (bgTex) {
      const rx = Math.min(1, aspect / bgAspect), ry = Math.min(1, bgAspect / aspect);
      bgTex.repeat.set(rx * .94, ry * .94);
      bgTex.offset.set((1 - rx * .94) / 2, (1 - ry * .94) / 2 - .02);
    }
  }
  let frames = 0, slowSince = 0, clock = 0;
  function adapt(dt) {
    if (dt > .034) { frames++; if (!slowSince) slowSince = clock; } else if (frames > 0) frames--;
    if (frames > 90 && quality > 1) {
      quality = Math.max(1, quality - .5);
      if (quality <= 1) { bloom.enabled = false; sun.shadow.mapSize.set(1024, 1024); sun.shadow.map?.dispose(); sun.shadow.map = null; }
      frames = 0; lastSize = '';
    }
  }

  // ---------- Animasi per frame ----------

  const motion = posture();
  let prev = { petted: false, motion: 'rest', biting: false, highfive: false, reveal: false };
  // Warna cahaya mengikuti waktu lokal, termasuk setelah kembali dari latar belakang.
  let lightMinute = -1;
  const dawn = new THREE.Color(0xffc69c), noon = new THREE.Color(0xfff3e4);
  const moon = new THREE.Color(0xb4caff);
  function daylight() {
    const minute = Math.floor(Date.now() / 60000);
    if (minute === lightMinute) return;
    lightMinute = minute;
    const now = new Date();
    const distance = Math.abs(now.getHours() + now.getMinutes() / 60 - 12);
    const night = THREE.MathUtils.smoothstep(distance, 6, 8);
    tintTerrace(THREE.MathUtils.smoothstep(distance, 4, 6) * (1 - night), night);
    sun.color.copy(noon).lerp(dawn, THREE.MathUtils.smoothstep(distance, 3, 6))
      .lerp(moon, THREE.MathUtils.smoothstep(distance, 6, 8));
    sun.intensity = 2.05 - .65 * THREE.MathUtils.smoothstep(distance, 5, 8);
  }
  let lastT = 0;
  function render(t, s) {
    const dt = Math.min(.1, Math.max(0, t - lastT)); lastT = t; clock = t;
    resize();
    adapt(dt);
    daylight();
    const still = reduced.matches;

    // Kamera bergeser pelan mengikuti pointer: kesan parallax 3D.
    const ease = 1 - Math.exp(-3 * dt);
    sway.x += ((still ? 0 : pointer.x * .32 + Math.sin(t * .23) * .06) - sway.x) * ease;
    sway.y += ((still ? 0 : -pointer.y * .14 + Math.sin(t * .31) * .03) - sway.y) * ease;
    camera.position.set(sway.x, 1.82 + sway.y, 6.6);
    const m = motion(dt,s,still);
    const follow = s.catX*.8;
    camera.position.x += follow;
    lookTarget.x=follow;
    lookTarget.y=1.15 - .21*m.down - .06*m.stand + .21*m.seat;
    camera.lookAt(lookTarget);
    if (bgTex) {
      const rx = bgTex.repeat.x;
      bgTex.offset.x = (1 - rx) / 2 + sway.x * .012;
    }

    // Kebiasaan Mimi dicampur halus: tidur, jilat bulu, menggeliat, menguap, minta dielus.
    for (const k of Object.keys(habitW)) habitW[k] += ((s.habit === k ? 1 : 0) - habitW[k]) * (1 - Math.exp(-(k === 'sleep' ? 2.5 : 6) * dt));
    const bell = Math.sin(Math.PI * Math.min(1, (s.habitT || 0) * 1.05));
    const sleepW = Math.min(1,m.side + m.curl), groomW = habitW.groom, stretchW = m.stretch, yawnW = habitW.yawn * bell, askW = habitW.ask;
    // Mimi: posisi, jongkok, lompat, dan napas.
    const pose = expression.frame(t, dt, s, still, sleepW);
    for (const {side, whiskers} of cheekFans) {
      const brush = Math.max(0, side * pose.rub);
      whiskers.rotation.y = side * (brush * .42 - pose.hunt * .25);
      whiskers.rotation.z = side * (pose.liftChin * .16 - brush * .2);
    }
    const {flat,stand,down,loaf,side:lying,roll,leap,curl,stalk,sniff,scratch,gait} = m;
    const step = Math.sin(m.phase*2*Math.PI)*gait;
    const breath = Math.sin(t * (2.35 - 1.2 * sleepW)) * (.019 + .018 * sleepW);
    const compress = m.crouch;
    const height=.424*m.seat;
    const jump=(s.bound||0)*.51;
    seat.visible=m.seat>.01;
    seat.position.y=.1;
    seat.scale.y=Math.max(.01,m.seat);
    windowSeat.visible=m.window>.01;
    windowSeat.position.z= -6*(1-m.window);
    const base = .11 + (s.lift || 0) + (s.hop || 0) + height + jump;
    cat.position.set(s.catX, base, 0);
    cat.rotation.y = m.yaw;
    const cos = Math.cos(m.yaw), sin = Math.sin(m.yaw);
    underBody.position.set(s.catX,.101+height,0);
    underBody.rotation.z=m.yaw;
    underBody.scale.set(1-.23*flat,1+.72*flat,1);
    const grounded = Math.exp(-Math.max(0, base - .11 - height) * 3);
    underBody.material.opacity = (.42+.12*down) * grounded;
    const recline = 1.37*lying + 2.49*roll;
    const centre = .64 + .217*stand - .19*down + m.bob - compress - .15*sniff - .06*stretchW;
    const hip = .34 + .475*stand + .042*down - compress*.67 + m.bob + .175*stretchW;
    const shoulderY=.889-.02*stand-.48*down-.31*stretchW-.25*sniff-compress+m.bob;
    const shoulderZ=.224+.24*flat;
    const tilt=1.31*flat + .2*down + .48*stretchW + .18*sniff;
    const swayBody=-(pose.hx*.02+step*.039) - pose.pet*.05 + pose.shift*.045;
    bodyPivot.rotation.z = swayBody + recline;
    bodyPivot.position.set(.45*Math.sin(recline),.45*(1-Math.cos(recline)),0);
    body.position.set(0,centre,-.06-.056*flat);
    body.rotation.x=tilt;
    body.scale.set(1-.133*stand+.075*down,1+.08*leap-.11*curl-.075*stalk,1-.16*flat+breath*.4-.12*down);
    spine(.27*curl+step*.034,.068*gait*Math.sin(4*Math.PI*m.phase)+.086*stalk);
    const shadowAt = (patch,x,y,z) => {
      patch.position.set(s.catX+x*cos+z*sin,.102+height,z*cos-x*sin);
      patch.material.opacity=.53*grounded*Math.exp(-Math.max(0,y-.16)*9)*Math.max(0,1-recline);
    };
    for (let i = 0; i < 2; i++) {
      const side=i ? 1:-1;
      const front=stride(m.phase,side,false,m.run);
      const back=stride(m.phase,side,true,m.run);
      const beat = scratch * (side===1 ? 1 : 0);
      const rearZ = -.14-.4*flat;
      const rearX = side*(.355-.124*stand-.068*down);
      const knee = back.forward*gait;
      haunch[i].position.set(rearX,hip-.094*stand+beat*.13,rearZ+knee*.42+beat*.245);
      haunch[i].rotation.x = -.24*stand+knee-.61*beat;
      haunch[i].scale.set(1-.23*stand,1+.11*stand,1-.17*stand);
      const hindX = rearX+side*.035 +beat*.34;
      const hindY = .14 + back.lift*gait + .145*leap + beat*(1.395 + Math.sin(t*21)*.087) + .105*roll;
      const hindZ = .18-.739*stand-.32*down+knee-.29*leap+.064*roll+.018*beat;
      feet[i].position.set(hindX,hindY,hindZ);
      feet[i].rotation.x = -.44*leap-.65*beat;
      hind[i].visible = flat>.05 || beat>.02;
      if(hind[i].visible) reach(hind[i],side,hindX,hindY+.01,hindZ-.058,0,0,
        {x:rearX,y:hip,z:rearZ},true);
      shadowAt(rearShade[i],hindX,hindY,hindZ);
      const raise = Math.max(s.cover || 0, side === 1 ? (s.wave || 0) : 0);
      const pawY = .148 + raise * 1.3 + front.lift*gait + (s.reach || 0)*.235;
      const pawX = side * (.191 + (s.reach || 0) * .06 + (side === 1 ? .446 * (s.wave || 0) : 0));
      const pawZ = .497 + front.forward*gait + (s.bound||0)*.43 + (s.reach || 0)*.65 + raise * .22;
      let px = pawX, py = pawY, pz = pawZ;
      px = lerp(px,side*.211,down);
      py = lerp(py,.135-.23*roll,down);
      pz = lerp(pz,1.08,down);
      pz = lerp(pz,.351,Math.min(1,loaf+curl+roll+lying));
      py += .078*loaf;
      py = lerp(py, .13, stretchW); pz = lerp(pz, 1.19, stretchW);
      if (side === 1) { px = lerp(px, .16, groomW); py = lerp(py, 1.2 + Math.sin(t * 9) * .05, groomW); pz = lerp(pz, .66, groomW); }
      const swipe = Math.max(0, side * pose.paw);
      const lift = Math.max(0, side * pose.shift);
      const press = Math.max(0, -side * pose.shift);
      py += lift * .105 - press * .018;
      pz += pose.knead * .055 + lift * .055;
      paws[i].scale.set(1 + press * .07, 1 - press * .09, 1);
      px += side * swipe * .24;
      py += swipe * .83;
      pz += swipe * .34;
      paws[i].position.set(px, py, pz);
      // Bantalan menghadap lantai saat duduk, terlihat saat tos.
      const showPads = Math.min(1, Math.max(swipe, raise, side === 1 ? groomW : 0));
      paws[i].rotation.x = 1.25 * (1 - showPads) - lift * .35;
      shadowAt(underFeet[i],px,py,pz);
      reach(legs[i],side,px,py+.036,pz-.035,compress,showPads,
        {x:side*.231,y:shoulderY,z:shoulderZ});
    }
    updateTail(s.tailPhase || t*1.7,gait,down,flat,hip,Math.sin(t*6)*stalk*.31+Math.sin(t*22)*(s.flick||0)*.43,curl);

    // Kepala: menoleh, mengangguk, miring manja saat dielus.
    const nod = breath - compress + (-.085 * pose.bite * Math.abs(Math.sin(t * 12)));
    const lick = groomW * Math.sin(t * 9) * .04;
    const neck=1.515-.269*stand-.65*down-.44*stretchW-.48*sniff-.236*stalk
      -.352*curl-.28*lying-.23*roll-.1*leap;
    const sniffBeat=sniff*Math.sin(t*14);
    head.position.set(.08*pose.hx+.085*pose.rub+.12*(s.nuzzle||0)+groomW*.06
        -.276*curl+.044*lying+.116*scratch+.058*Math.sin(recline),
      neck+nod+.085*pose.liftChin-.06*pose.press+.045*pose.pet+lick+m.bob+.025*sniffBeat+askW*Math.abs(Math.sin(t*3))*.03,
      .14+.61*flat-.214*curl-.1*loaf+.066*sniff-pose.boop*.14+pose.rub**2*.06);
    head.rotation.set(
      -pose.hy*.22-pose.liftChin*.29+pose.press*.15-pose.boop*.16+pose.bite*.1+
        sleepW*.226+groomW*.3-yawnW*.35+sniff*.72+.046*sniffBeat+.208*stretchW,
      pose.hx*.33+.28*(s.nuzzle||0)-groomW*.25-.34*m.yaw-1.01*curl+.18*lying+.28*roll,
      -(s.nuzzle||0)*.22+pose.pet*.12+pose.lean-pose.rub*.16+Math.sin(t*.9)*.02+
        .29*curl+1.13*lying+recline*.83*roll-groomW*.15-yawnW*.35-scratch*.47+askW*.28,'YXZ');
    bow.rotation.z = -.25 + pose.bow - Math.max(0, pose.fold) * .25;
    mane.visible = Boolean(s.leo);
    if (mane.visible) mane.rotation.z = Math.sin(t * 1.3) * .04;
    const spread = .259 + pose.pet * .22 + sleepW * .25 - askW * .08;
    ears[0].rotation.z = spread + Math.max(0, -pose.fold) * .38 + pose.left - pose.hx * .08;
    ears[1].rotation.z = -spread - Math.max(0, pose.fold) * .38 - pose.right - pose.hx * .08;
    ears[0].rotation.x = ears[1].rotation.x = -.25 * pose.hunt;

    const blink = (1 - Math.min(1, pose.boop * 1.8)) * pose.lid * (1 - Math.min(1, Math.max(sleepW * 1.4, stretchW * 2, yawnW * 2, pose.pet * 1.3)));
    const happy = sleepW < .5 && Boolean(pose.pet > .6 || (s.cover || 0) > .5 || s.gesture === 'highfive' || s.motion === 'hug' || groomW > .5);
    const mouth = yawnW > .25 ? 'yawn' : groomW > .5 ? 'tongue'
      : ((s.biting && Math.sin(t * 24) > 0) || (s.mode === 'chat' && t < s.talkUntil && Math.sin(t * 16) > -.25) || s.gesture === 'reveal' || s.motion === 'pounce' || (askW > .5 && Math.sin(t * 3) > .3)) ? 'open' : 'smile';
    drawFace(blink, pose.gx, pose.gy, happy, mouth);
    if (sleepW > .8 && clock - lastZ > 1.4) { lastZ = clock; snore(s.catX+cos*head.position.x+sin*head.position.z, head.position.y+.67+height); }

    // Mainan sesuai mode.
    yarn.visible = s.mode === 'play' && m.window<.05;
    if (thread) thread.visible = yarn.visible;
    if (yarn.visible) {
      yarn.position.set(s.ballX, s.ballY, 1);
      yarn.rotation.z -= dt * (s.ballX - (yarn.userData.px ?? s.ballX)) / Math.max(dt, .001) * 2.5;
      yarn.userData.px = s.ballX;
      updateThread(s.ballX, s.ballY, t);
    }
    bowl.visible = fish.visible = s.mode === 'feed';
    if (fish.visible) {
      const x = s.drag?.x ?? .82, y = s.drag?.y ?? .44;
      fish.position.set(x, y, 1.21);
      fish.rotation.z = Math.sin(t * 3) * .12;
    }
    const foam = s.mode === 'wash' && s.foam ? [...s.foam] : [];
    bubbles.forEach((b, i) => {
      const id = foam[i];
      b.visible = id !== undefined;
      if (!b.visible) return;
      const a = id * 2.4;
      b.position.set(s.catX + Math.cos(a) * .61, 1.3 + Math.sin(a) * .39 + Math.sin(t * 2 + id) * .02, .64);
      b.scale.setScalar(.27 * (1 + Math.sin(t * 3 + id) * .05));
      b.material.rotation = Math.sin(t + id) * .3;
    });

    // Hati beterbangan saat dielus, menangkap benang, atau makan.
    const highfive = s.gesture === 'highfive', reveal = s.gesture === 'reveal';
    if (s.petted && !prev.petted) burst(4, s.catX, 2.2);
    if (s.motion === 'hug' && prev.motion !== 'hug') burst(6, s.catX, 1.9 + (s.lift || 0));
    if (s.biting && !prev.biting) burst(3, s.catX, 1.8);
    if (highfive && !prev.highfive) burst(5, s.catX + .4, 1.9);
    if (reveal && !prev.reveal) burst(3, s.catX, 2.1);
    prev = { petted: Boolean(s.petted), motion: s.motion, biting: Boolean(s.biting), highfive, reveal };
    for (let i = hearts.length - 1; i >= 0; i--) {
      const h = hearts[i], age = (clock - h.userData.born) / h.userData.life;
      if (age >= 1) { scene.remove(h); h.material.dispose(); hearts.splice(i, 1); continue; }
      h.position.y += dt * .9;
      h.position.x += h.userData.vx * dt;
      h.material.opacity = 1 - age * age;
      h.scale.setScalar(.16 + .1 * Math.sin(Math.min(1, age * 3) * Math.PI / 2));
    }

    // Kelopak berguguran, kilau, dan berkas cahaya bernapas.
    if (petalCount) {
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p = new THREE.Vector3();
      for (const seed of petalSeeds) {
        seed.y -= seed.v * dt;
        if (seed.y < 0) { seed.y = 4.3 + Math.random() * .6; seed.x = (Math.random() - .5) * 7; }
        p.set(seed.x + Math.sin(t * .8 + seed.p) * .35 - (4.3 - seed.y) * .12, seed.y, seed.z);
        e.set(t * 1.3 + seed.p, t * .9 + seed.p * 2, t * .7);
        q.setFromEuler(e);
        sc.setScalar(seed.s);
        petals.setMatrixAt(seed.i, m.compose(p, q, sc));
      }
      petals.instanceMatrix.needsUpdate = true;
    }
    if (sparkleN) sparkles.material.opacity = .55 + .35 * Math.sin(t * 2.1);
    rays.forEach((r, i) => { r.material.opacity = still ? .09 : .07 + .045 * Math.sin(t * .6 + i * 1.7); });

    composer.render(dt);
  }

  const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), hit = new THREE.Vector3();
  function world(event, z = 0) {
    const r = canvas.getBoundingClientRect();
    ndc.set((event.clientX - r.left) / r.width * 2 - 1, -((event.clientY - r.top) / r.height * 2 - 1));
    raycaster.setFromCamera(ndc, camera);
    plane.constant = -z;
    return raycaster.ray.intersectPlane(plane, hit) ? { x: hit.x, y: hit.y } : { x: 0, y: 0 };
  }

  if (location.search.includes('mimi-debug')) globalThis.__mimi = {
    bloom, scene, renderer, head, paws, legs, feet, hind, body,
    project(x, y, z) {
      const v = new THREE.Vector3(x, y, z).project(camera), r = canvas.getBoundingClientRect();
      return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height };
    },
  };
  canvas.addEventListener('webglcontextlost', e => e.preventDefault());
  // Raycast pada permukaan aktual, termasuk ketika kepala berputar dan telinga melipat.
  const earMeshes = ears.map(ear => ear.children[0]);
  const targets = [skull,nose,...earMeshes,body,chest,tail,...paws,...feet];
  function touchAt(e) {
    world(e);
    const nearest = raycaster.intersectObjects(targets, false)[0];
    if (!nearest) return null;
    if (nearest.object === tail) return {zone:'tail',side:0};
    if (nearest.object === body || nearest.object === chest) return {zone:'belly',side:0};
    if (paws.includes(nearest.object)||feet.includes(nearest.object)) return {zone:'paw',side:0};
    if (nearest.object === nose) return {zone:'nose',side:0};
    const point = head.worldToLocal(nearest.point);
    if (nearest.object !== skull) return {zone:'ear',side:Math.sign(point.x)};
    return contact(point.x, point.y);
  }
  return { render, world, touchAt, boop: () => expression.boop(clock) };
}
