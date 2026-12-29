import {pixelLimit} from './mimi-budget.mjs';
import {bathWater} from './mimi-bath.js';
import {terrace} from './mimi-terrace.js';
import {nativeScene} from './mimi-webgpu.js';
import {MeshoptDecoder} from 'meshoptimizer/meshopt_decoder.module.js';
import {articulate, skin, joint, pawPlant, stepHind} from './mimi-rig.mjs';
import {paintCoat} from './mimi-coat.mjs';
import {posture, stride} from './mimi-posture.mjs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { kitten, reach } from './kitten.mjs';
import { expressions, contact, spring } from './mimi-expression.mjs';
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
  cream: 0xffebd3, chest: 0xfffbf6, inner: 0xe87c70, pad: 0xf29fb0, nose: 0xc45766,
  bow: 0xe94473, bowDark: 0xa6234a, outline: 0x743d37, whisker: 0x995d57,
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
    const res = await fetch('./mimi-kitten.glb?v=studio4', {signal:controller.signal});
    if (!res.ok) throw Error(String(res.status));
    const {scene} = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(await res.arrayBuffer(), '');
    if (!['Foreleg','Hindleg','Trunk','Tail'].every(k=>scene.getObjectByName(k)?.isSkinnedMesh)) throw Error('Rig Mimi');
    return scene;
  } catch {
    // Bangun bentuk identik jika aset belum masuk cache saat koneksi terputus.
    return kitten();
  } finally { clearTimeout(timer); }
}

export async function makeScene(canvas) {
  const model = await loadKitten();
  const shape = name => model.getObjectByName(name).geometry;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const coarse = matchMedia('(pointer: coarse)').matches;
  let renderer, composer, bloom, fault;
  function startGL(surface) {
    renderer = new THREE.WebGLRenderer({canvas:surface,antialias:false,alpha:false,powerPreference:'high-performance'});
    renderer.outputColorSpace=THREE.SRGBColorSpace;
    renderer.toneMapping=THREE.NoToneMapping;
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=THREE.PCFShadowMap;
    canvas.dataset.renderer='webgl';
  }
  let gpu;
  try {
    gpu=await nativeScene(canvas,error=>{fault=error;});
  } catch(error){ console.warn('WebGPU Mimi',error); }
  if(gpu){
    renderer=gpu;
    canvas.dataset.renderer='webgpu';
  } else {
    try { startGL(canvas); }
    catch(error){ console.warn('Kamar Mimi: WebGL2 tidak tersedia',error); return null; }
  }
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
    daylight(lightRoom);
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
  scene.add(new THREE.HemisphereLight(0xfff6fa, 0xe3a9bb, .99));

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 10), new THREE.ShadowMaterial({ color: 0x7c3d5b, opacity: .26 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = .1;
  floor.receiveShadow = true;
  scene.add(floor);

  // ---------- Material toon dengan rim light dan outline inverted hull ----------
  const grad = new THREE.DataTexture(new Uint8Array([106, 141, 204, 231, 255]), 5, 1, THREE.RedFormat);
  grad.minFilter = grad.magFilter = THREE.NearestFilter;
  grad.needsUpdate = true;

  function toon(color, { rim = .27, ...opts } = {}) {
    const m = new THREE.MeshToonMaterial({ color, gradientMap: grad, ...opts });
    m.onBeforeCompile = sh => {
      sh.uniforms.rimStrength = { value: rim };
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float rimStrength;')
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
          {
            vec3 nv = normalize(normal);
            float f = 1.0 - abs(dot(nv, normalize(vViewPosition)));
            float light = dot(nv,normalize(vec3(-0.54,0.75,0.39)));
            float band = smoothstep(-0.12,0.08,light);
            gl_FragColor.rgb *= mix(vec3(.91,.80,.88),vec3(1.),band);
            gl_FragColor.rgb += vec3(.068,.043,.013)*smoothstep(.83,.98,light)*rimStrength;
            float side = 0.35 + 0.65 * smoothstep(-0.3, 0.5, -nv.x + nv.y * 0.4);
            gl_FragColor.rgb += vec3(1.0, 0.95, 0.9) * smoothstep(0.44, 0.86, f) * rimStrength * side;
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
    m.userData.outline=width;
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
  coat.userData.coat=true;
  const mat = {
    cream: toon(C.cream, { map: coat }), chest: toon(C.chest, { map: coat, rim: .4 }), inner: toon(C.inner, { rim: .2 }),
    pad: toon(C.pad, { rim: .2 }), nose: toon(C.nose, { rim: .3 }),
  };

  const fur = kind => {
    const m=toon(0xffffff,{map:canvasTexture(kind==='head'?768:512,(g,n)=>paintCoat(g,n,kind)),rim:.29});
    m.map.userData.coat=true;
    m.userData.fur=true;
    return m;
  };
  const sleeves = fur('leg'), mantle = fur('body'), breeches = fur('rear');
  const ginger = toon(0xf7b56b,{map:coat,rim:.16});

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
  let gardenView,windowLight,tub,animateWater,butterfly;
  const rooms=new Map(),loading=new Map();
  const patches={
    reading:[[-2.57,-2.62,3.32,1.74],[2.51,-2.54,4.2,2.3],[-4.38,-2.57,1.32,1],[4.38,-2.57,1.32,1]],
    bedroom:[[-1.67,-1.93,3.62,2.9],[1.82,-2.15,3.53,2.22]],
    kitchen:[[-3.06,-2.3,2.1,2.2],[0,-2.72,4.6,1.9],[2.71,-1.79,3.6,3.21]],
    bath:[[-3,-2.56,2.2,2.1],[3,-2.56,2.2,2.1]],
    sakura:[[-3.03,-.65,4.15,2.95],[3.03,-.65,4.15,2.95],[0,-2.19,4.5,2.41]]
  };
  async function loadRoom(id,title){
    if(rooms.has(id))return;
    if(loading.has(id))return loading.get(id);
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),12000);
    const task=(async()=>{
      const res=await fetch(`./mimi-${id}.glb?v=bob018`,{signal:controller.signal});
      if(!res.ok)throw Error('HTTP '+res.status);
      const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
      const {scene:room}=await loader.parseAsync(await res.arrayBuffer(),'');
      if(!room.getObjectByName(title.replaceAll(' ','_')) || !room.getObjectByProperty('isMesh',true))
        throw Error('Model tidak lengkap');
      room.name=title;
      room.visible=false;
      const movable=[];
      room.traverse(o=>{
        if(!o.isMesh)return;
        const old=o.material;
        o.material=toon(old.color,{rim:.065});
        o.castShadow=true;
        old.dispose();
        if(o.name.startsWith('tub_'))movable.push(o);
      });
      if(id==='bath'){
        if(!movable.length)throw Error('Bak mandi tidak ditemukan');
        tub=new THREE.Group();
        room.add(tub);
        for(const mesh of movable)tub.attach(mesh);
        const patch=shadow(3.9,2.31);
        patch.position.set(0,.101,-2.157);
        tub.add(patch);
        animateWater=bathWater(tub,canvasTexture);
      }
      for(const [x,z,w,d] of [...patches[id],[0,-3.29,20,1.32]]){
        const patch=shadow(w,d);
        patch.position.set(x,.101,z);
        patch.material.opacity=.52;
        room.add(patch);
      }
      if((id==='reading'||id==='bedroom')&&!windowLight){
        // Kisi jendela tampak pada cahaya yang jatuh ke lantai.
        const light=canvasTexture(256,(g,n)=>{
          g.fillStyle='#fff2bc';
          g.beginPath();g.arc(n/2,n/2,121,0,Math.PI*2);g.fill();
          for(const x of [45,207])g.clearRect(x,0,5,n);
          for(const y of [74,178])g.clearRect(0,y,n,5);
        });
        windowLight=new THREE.Mesh(new THREE.PlaneGeometry(3.62,4.65),
          new THREE.MeshBasicMaterial({map:light,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}));
        windowLight.rotation.set(-Math.PI/2,0,-.27);
        windowLight.position.set(.52,.096,-.33);
      }
      if(id==='reading'||id==='bedroom')room.add(windowLight.clone());
      rooms.set(id,room);
      scene.add(room);
    })();
    loading.set(id,task);
    try{await task}finally{clearTimeout(timer);loading.delete(id)}
  }
  const sunset=shadow(2.31,1.32);
  const underBody = shadow(1.95,1.42), underFeet = [shadow(.6,.65),shadow(.6,.65)];
  const bodyPivot = new THREE.Group();
  cat.add(bodyPivot);
  const plants=Array.from({length:4},pawPlant), toBody=new THREE.Matrix4();
  const body = skin(model.getObjectByName('Trunk'), mantle,outlineMat(.009));
  const chest = part(shape('Bib'), mat.chest, { outline: 0 });
  body.add(chest);
  bodyPivot.add(body);
  const hind=[], rearShade=[shadow(.62,.72),shadow(.62,.72)];
  const haunch = [], feet = [], legs = [], paws = [];
  for (const side of [-1, 1]) {
    const h = part(shape('Haunch'), breeches,{outline:.003});
    h.position.set(side * .355, .34, -.14);
    bodyPivot.add(h); haunch.push(h);
    const f = part(shape('Foot'), mat.chest,{outline:.007});
    f.position.set(side * .39, .14, .18);
    bodyPivot.add(f); feet.push(f);
    const pad=part(ellipsoid(.065,.016,.069,16,10),mat.pad,{outline:0,cast:false});
    pad.position.set(0,-.098,-.009);
    f.add(pad);
    for(const toe of [-1,0,1]){
      const bean=part(ellipsoid(.029,.015,.032,12,8),mat.pad,{outline:0,cast:false});
      bean.position.set(toe*.063,-.092,.105-.018*Math.abs(toe));
      f.add(bean);
    }
    for(const rear of [false,true]) {
      const leg=skin(clone(model.getObjectByName(rear?'Hindleg':'Foreleg')),sleeves,outlineMat(.005));
      bodyPivot.add(leg);
      (rear?hind:legs).push(leg);
    }
    const paw = part(shape('Foot').clone().rotateX(-Math.PI/2), mat.chest,{outline:.007});
    const bean = part(ellipsoid(.075, .062, .03), mat.pad, { outline: 0, cast: false });
    bean.position.set(0, -.02, .094);
    paw.add(bean);
    for (let j = -1; j <= 1; j++) {
      const toe = part(ellipsoid(.034, .03, .016), mat.pad, { outline: 0, cast: false });
      toe.position.set(j * .055, .077, .094);
      paw.add(toe);
      // Tiga ujung jari membulat, ikut berputar bersama telapak.
      const tip = part(ellipsoid(.051,.057,.046,16,12), mat.chest, {outline:0,cast:false});
      tip.position.set(j * .069, .157 - Math.abs(j) * .021, .011);
      paw.add(tip);
    }
    bodyPivot.add(paw); paws.push(paw);
  }

  const tail=skin(model.getObjectByName('Tail'),fur('tail'),outlineMat(.008));
  cat.add(tail);
  const rig=articulate(body,tail);
  const tailCurve = new THREE.CatmullRomCurve3(Array.from({ length: 9 }, () => new THREE.Vector3()));
  tailCurve.arcLengthDivisions=64;
  function updateTail(phase, gait, curl, flat, hip, flick, tuck, trail) {
    for (let i = 0; i < 9; i++) {
      const f = i / 8, swing = Math.sin(phase - f * 1.6) * (1 + gait * .4) * (1 - curl * .8);
      const ux = -.189 - .97*Math.sin(f*2.37) + .15*f*swing;
      const uy = .142+.18*(1-f)**3+f**3*(1.04+.17*swing+gait*.27);
      const uz = -.46 + .61 * Math.sin(f * 2.7) + .13 * swing * f;
      // Saat tidur ekor melingkar di lantai, ujungnya ke depan kaki.
      const a = f * 2.75;
      const cx = lerp(.13+.53*Math.sin(a),-.14-.61*Math.sin(a),tuck);
      const cy = .17 + .09*(1-f)**3 + .025 * Math.sin(f * 3);
      const cz = -.59 + .655*(1-Math.cos(a)) + .05 * swing;
      const tip = f*f;
      const x = lerp(ux, -.064 + f*.28*swing, flat)+flick*tip+.52*trail*tip;
      const y = lerp(uy, hip+.067 + (1.02-.48*gait)*Math.sin(f*1.88) + tip*.206*swing + .15*Math.sin(f*5.9)*f, flat);
      const z = lerp(uz, -.63 - f*(1.31+.13*gait) + tip*.23 + .18*Math.sin(f*6.28)*f + f**7*.31*(1-gait*.75), flat);
      tailCurve.points[i].set(lerp(x,cx-.084,curl),lerp(y,cy,curl),lerp(z,cz,curl));
    }
    rig.tail(tailCurve);
  }

  const head = joint(cat,'HeadPivot');
  head.scale.set(.724,.734,.732);
  const skull = part(shape('Head'), fur('head'), {outline:.011});
  head.add(skull);
  // Bulu pipi meruncing ke belakang dan membingkai rahang.
  for (const side of [-1,1]) {
    for(let j=0;j<3;j++) {
      const tuft=part(shape('Ruff'),j===0?ginger:mat.chest,{outline:.002});
      tuft.scale.set(side*(.87-j*.105),.81-j*.09,1.18);
      tuft.position.set(side*(.625-.052*j),-.139-.077*j,-.034);
      tuft.rotation.z=side*(.39-.15*j);
      tuft.rotation.y=side*.86;
      head.add(tuft);
    }
  }
  const ears = [];
  for (const side of [-1, 1]) {
    const pivot = joint(head,side>0?'EarR':'EarL');
    pivot.position.set(side * .439, .292, -.025);
    const outer = part(shape('Ear'), ginger, { outline: .011 });
    const innerEar = part(shape('Ear'), mat.inner, { outline: 0, cast: false });
    innerEar.scale.set(.742,.79,.49);
    innerEar.position.set(0,.051,.071);
    innerEar.rotation.y = -side * .16;
    outer.add(innerEar);
    for(let j=0;j<3;j++) {
      const tuft = part(new THREE.ConeGeometry(.051,.191 - j*.017,10),mat.chest,{outline:0});
      tuft.position.set(side * (.12 - j*.049), .19 - j*.022,.148);
      tuft.rotation.z = side * (.5 + j*.25);
      outer.add(tuft);
    }
    pivot.add(outer);

    ears.push(pivot);
  }
  const leather = new THREE.Shape();
  leather.moveTo(-.063,.019);
  leather.quadraticCurveTo(0,.042,.063,.019);
  leather.quadraticCurveTo(.056,-.007,0,-.05);
  leather.quadraticCurveTo(-.056,-.007,-.063,.019);
  const nose = part(new THREE.ExtrudeGeometry(leather, {depth:.015,bevelSize:.006,bevelThickness:.009,bevelSegments:3}),mat.nose,{outline:.005,cast:false});
  nose.position.set(0,-.143,.766);
  head.add(nose);
  const cheekFans = [];
  {
    for (const side of [-1, 1]) {
    const pts = [];
    for (let j = 0; j < 3; j++) {
      const arc=new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(side*.19,-.178-j*.037,.662),
        new THREE.Vector3(side*.54,-.102-j*.086,.664),
        new THREE.Vector3(side*(.962-j*.044),-.158-j*.135,.48));
      for(let k=0;k<10;k++)pts.push(arc.getPoint(k/10),arc.getPoint((k+1)/10));
    }
    const whiskers = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: C.whisker, transparent: true, opacity: .64 }));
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
  bow.position.set(.573, .35, .33);
  bow.scale.setScalar(.805);
  bow.rotation.z = -.25;
  for (const side of [-1, 1]) {
    const lobe = part(ellipsoid(.197, .124, .073), bowMat, { outline: .012 });
    lobe.position.set(side * .16, .019, 0);
    lobe.rotation.z = side * .42;
    bow.add(lobe);
    const ribbon = part(new THREE.BoxGeometry(.07, .2, .03), toon(C.bowDark, { rim: .3 }), { outline: .01 });
    ribbon.position.set(side * .06, -.15, .02);
    ribbon.rotation.z = side * .35;
    bow.add(ribbon);
  }
  const knot = part(ellipsoid(.071, .079, .066), toon(0xffbf43, { rim: .4 }), { outline: .012 });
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
  face.material.userData.face=true;
  head.add(face);
  const P = (x, y) => [(x / 1.6 + .5) * 768, (.5 - y / 1.36) * 768];
  let shine=0, alert=0, squint=0;
  let faceKey = '', dilation=0, jawOpen=0;
  function drawEye(side, open, gx, gy, happy) {
    const [cx, cy] = P(side * .318, .038);
    const rx = 84, ry = 82;
    open=Math.min(1.13,open*(1+.115*alert-.19*squint));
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
    fg.scale(side*.978, open*1.044);
    fg.rotate(-.062);
    // Siluet almond dengan sudut luar sedikit terangkat.
    fg.beginPath();
    fg.moveTo(-rx, 10);
    fg.bezierCurveTo(-78,-73,8,-104,rx,-32);
    fg.bezierCurveTo(68,87,-41,96,-rx,10);
    fg.closePath();
    fg.fillStyle='#452231'; fg.fill();
    fg.clip();
    const ix = gx * 16 * side, iy = -gy * 10;
    const iris = fg.createLinearGradient(0,-ry,0,ry);
    iris.addColorStop(0,'#382238'); iris.addColorStop(.37,'#a25626');
    iris.addColorStop(.62,'#e59623'); iris.addColorStop(.88,'#ffe352'); iris.addColorStop(1,'#ffffb8');
    fg.fillStyle=iris;
    fg.beginPath();fg.ellipse(ix,iy+1,73,74,0,0,Math.PI*2);fg.fill();
    for(let k=0;k<17;k++){
      const a=.22+k*.169;
      fg.strokeStyle='rgba(255,247,166,.55)'; fg.lineWidth=2.4;
      fg.beginPath();fg.moveTo(ix+Math.cos(a)*49,iy+Math.sin(a)*45);
      fg.lineTo(ix+Math.cos(a)*63,iy+Math.sin(a)*61);fg.stroke();
    }
    fg.fillStyle='#251827';
    fg.beginPath();fg.ellipse(ix,iy-6,26+15*dilation,57,0,0,Math.PI*2);fg.fill();
    fg.fillStyle='rgba(44,18,42,.4)';
    fg.fillRect(-rx,-ry,rx*2,ry-18);
    fg.fillStyle='rgba(165,184,230,.32)';
    fg.beginPath();fg.ellipse(ix,iy-38,51,14,-.12,0,Math.PI*2);fg.fill();
    // Refleksi langit dan cahaya kecil bergeser ketika kepala berputar.
    const glint=ix-side*(27+shine*13);
    // Pantulan lengkung pada kornea ikut arah tatapan.
    fg.fillStyle='rgba(231,243,255,.36)';
    fg.beginPath();fg.ellipse(glint+side*13,iy-38,27,6,-.34*side,0,Math.PI*2);fg.fill();
    const glow=fg.createRadialGradient(glint,iy-32,3,glint,iy-32,38);
    glow.addColorStop(0,'#fffef2d4');glow.addColorStop(1,'#ffe7c400');
    fg.fillStyle=glow;fg.fillRect(glint-39,iy-71,78,78);
    fg.fillStyle='#ffffff';
    fg.beginPath();fg.ellipse(glint,iy-29+gy*9,14+alert*3,17+alert*3,-.3,0,Math.PI*2);fg.fill();
    fg.fillStyle='#fff5c5';
    fg.beginPath();fg.ellipse(ix+6,iy+47,21,6,-.12,0,Math.PI*2);fg.fill();
    fg.fillStyle='#ffffff';
    fg.beginPath();fg.arc(ix+side*35,iy+23,7,0,Math.PI*2);fg.fill();
    fg.beginPath();fg.arc(ix-side*6,iy-42,6,0,Math.PI*2);fg.fill();
    fg.restore();
    fg.save();fg.translate(cx,cy);fg.scale(side*.954,open*1.016);fg.rotate(-.062);
    fg.lineCap='round';fg.strokeStyle='#402031';fg.lineWidth=11;
    fg.beginPath();fg.moveTo(-rx,10);fg.bezierCurveTo(-78,-73,8,-104,rx,-32);
    fg.lineTo(rx+11,-44);fg.stroke();
    fg.restore();
  }
  function drawFace(open, gx, gy, happy, mouth, lean) {
    const key = [Math.round(lean*6), Math.round(open * 17), Math.round(gx * 14), Math.round(gy * 10), happy, mouth, Math.round(dilation*5),Math.round(shine*6),Math.round(alert*6),Math.round(squint*6)].join();
    if (key === faceKey) return;
    faceKey = key;
    fg.clearRect(0, 0, 768, 768);
    for (const side of [-1, 1]) {
      fg.save(); fg.translate(384,384); fg.scale(side,1);
      fg.fillStyle='rgba(255,243,209,.91)';
      fg.beginPath();fg.moveTo(87,-94);fg.quadraticCurveTo(148,-141,214,-106);
      fg.quadraticCurveTo(148,-109,87,-94);fg.fill();
      const blush = fg.createRadialGradient(207,81,6,207,81,66);
      blush.addColorStop(0,'rgba(247,121,124,.48)');blush.addColorStop(1,'rgba(247,121,124,0)');
      fg.fillStyle=blush; fg.fillRect(135,17,143,130);
      
      fg.fillStyle='#ac6958';
      for(const [x,y] of [[64,110],[80,128],[54,135]]) {
        fg.beginPath();fg.arc(x,y,3,0,Math.PI*2);fg.fill();
      }
      fg.restore();
      drawEye(side, open*(1-.45*Math.max(0,lean*side)), gx, gy, happy);
    }
    const [mx, my] = P(0, -.28);
    fg.strokeStyle = '#642b39'; fg.lineWidth = 8; fg.lineCap = 'round'; fg.lineJoin = 'round';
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
  // Anyam ulang posisi benang pada buffer yang sama tanpa alokasi geometri
  // dan upload indeks baru pada setiap frame.
  const threadGeo=new THREE.PlaneGeometry(1,1,28,1);
  const thread=new THREE.Mesh(threadGeo,threadMat);
  threadMat.side=THREE.DoubleSide;
  thread.frustumCulled=false;
  thread.castShadow=true;
  toys.add(thread);
  let trail=1;
  function updateThread(x,y,t,dt) {
    const points=threadGeo.attributes.position;
    trail+=((x>.8?-1:x<-.8?1:trail)-trail)*(1-Math.exp(-dt*9));
    for(let i=0;i<=28;i++) {
      const f=i/28;
      const px=x+trail*(.12+.55*f)+Math.sin(t*2+f*7)*.037;
      const py=Math.max(.122,y-.12-f*(y-.1)*1.34);
      const pz=1.08+.33*f+Math.sin(f*7)*.06;
      points.setXYZ(i,px,py+.011,pz-.014);
      points.setXYZ(i+29,px,py-.011,pz+.014);
    }
    points.needsUpdate=true;
    threadGeo.computeVertexNormals();
  }
  const bowl = new THREE.Group(), portions=[];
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
      bowl.add(bite);portions.push(bite);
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
    const b = new THREE.Sprite(bubbleMat.clone());
    b.renderOrder = 3;
    toys.add(b);
    return b;
  });

  const drops=new THREE.InstancedMesh(ellipsoid(.021,.035,.021,8,6),
    new THREE.MeshBasicMaterial({color:0xb4eaff,transparent:true,opacity:.82,depthWrite:false}),48);
  drops.frustumCulled=false;
  toys.add(drops);
  const droplet=new THREE.Object3D();
  const muzzle=new THREE.Vector3();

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
  const sparkleHome=sparklePos.slice();
  sparkles.frustumCulled=false;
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
  function effects() {
    const target = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: coarse ? 0 : 4 });
    composer = new EffectComposer(renderer, target);
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .22, .5, .93);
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
  
  }
  if(!gpu)effects();

  // Canvas yang sudah memakai WebGPU tidak bisa pindah konteks. Pertahankan
  // lapisan input supaya pointer aktif dan progres tidak hilang.
  function recover() {
    console.warn('Kamar Mimi beralih ke WebGL',fault);
    gpu.dispose();
    gpu=null;
    const view=document.createElement('canvas');
    view.setAttribute('aria-hidden','true');
    view.style.cssText='position:absolute;inset:0;pointer-events:none';
    try {
      startGL(view);
      effects();
      canvas.after(view);
      lastSize='';
    } catch(error) {
      console.warn('Kamar Mimi',error);
      canvas.dataset.renderer='static';
      document.getElementById('fallback').hidden=false;
      document.getElementById('show-moves').hidden=true;
    }
  }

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
  function resize(saver) {
    const ratio = Math.min(devicePixelRatio || 1, quality, saver ? 1 : Infinity);
    const light=gpu && (saver || quality<1);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const key = [w, h, ratio, light].join();
    if (key === lastSize || !w || !h) return;
    lastSize = key;
    canvas.dataset.pixelRatio=String(ratio);
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, !!light);
    if(!gpu) {
      composer.setPixelRatio(ratio);
      composer.setSize(w, h);
      bloom.resolution.set(w * ratio / 2, h * ratio / 2);
    }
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
  let elapsed=0, frames=0, clock=0;
  function adapt(dt) {
    // Nilai jendela waktu alih-alih menunggu 90 frame lambat berturut-turut.
    if(dt<=0 || quality<=.75)return;
    elapsed+=dt; frames++;
    if(elapsed<1.2)return;
    if(frames/elapsed<43){
      quality=pixelLimit(quality,devicePixelRatio||1,frames/elapsed);
      if(!gpu){
        bloom.enabled=false;
        if(sun.shadow.mapSize.x>1024){
          sun.shadow.mapSize.set(1024,1024);
          sun.shadow.map?.dispose(); sun.shadow.map=null;
        }
      }
    }
    elapsed=frames=0;
  }

  // ---------- Animasi per frame ----------

  const motion = posture();
  const indoor=spring(),zoomOut=spring(), whiskDrift=spring(),bowDrift=spring(),earDrift=spring();
  const immersion=spring(),pan=spring(),cheekTouch=spring();
  let lightWarmth=0;
  const trackX=spring(), trackY=spring(), turnTail=spring();
  const petalTransform = new THREE.Object3D();
  let prev = { petted: false, motion: 'rest', biting: false, highfive: false, reveal: false };
  // Warna cahaya mengikuti waktu lokal, termasuk setelah kembali dari latar belakang.
  let lightMinute = -1;
  const dawn = new THREE.Color(0xffc69c), noon = new THREE.Color(0xfff3e4);
  const moon = new THREE.Color(0xb4caff);
  let lightRoom;
  // Pantulan ruangan memakai sumber cahaya yang sama pada kedua renderer.
  const bounce={
    reading:new THREE.Color(0xffe4b9), bedroom:new THREE.Color(0xffd8d4),
    kitchen:new THREE.Color(0xffedca), bath:new THREE.Color(0xd3f9ff)
  };
  const blossom=new THREE.Color(0xffd2e4),evening=new THREE.Color(0xffab7a);
  const tintWindow=new THREE.Color(0xffdb9d);
  function daylight(room) {
    const minute = Math.floor(Date.now() / 60000);
    if (minute === lightMinute && room===lightRoom) return;
    lightRoom=room;
    lightMinute = minute;
    // Waktu Jakarta sama di HP dan web. Matahari bergerak perlahan sepanjang hari.
    const hour = ((minute+7*60)%1440)/60;
    const period = hour<5 || hour>=19 ? 'Malam' : hour<11 ? 'Pagi' : hour<15 ? 'Siang' : 'Sore';
    canvas.dataset.period=period;
    const label=document.getElementById('sky-time');
    if(label)label.textContent=period;
    const night=1-THREE.MathUtils.smoothstep(hour,4.75,6.5)+THREE.MathUtils.smoothstep(hour,17.5,19.25);
    const warm=(1-THREE.MathUtils.smoothstep(hour,6,10)+THREE.MathUtils.smoothstep(hour,14.75,17.8))*(1-night);
    const turn=THREE.MathUtils.smoothstep(hour,6,18);
    sun.position.set(-3.6+7.2*turn,6.7-2.1*warm,4.5);
    const distance = Math.abs(hour-12);
    lightWarmth=1-night;
    sunset.material.color.setHex(night>.5 ? 0x7778aa : 0xbd828b);
    tintTerrace(THREE.MathUtils.smoothstep(distance, 4, 6) * (1 - night), night);
    sun.color.copy(noon).lerp(hour<12?dawn:evening,warm).lerp(moon,night);
    sun.intensity = 2.05 - .77*night - .23*warm;
    if(bounce[room]){
      sun.color.lerp(bounce[room],.3+.41*night);
      sun.intensity+=(room==='bedroom'?.14:.33)*night;
      if(windowLight)windowLight.material.color.copy(noon).lerp(tintWindow,warm).lerp(moon,night);
    }else if(room==='sakura'){
      sun.color.lerp(blossom,.19*(1-night));
    }
  }
  let lastT = 0;
  let lastPhase=0, landed=false,wasJumping=false;
  function render(t, s, voice) {
    if(gpu&&fault)recover();
    if(!gpu&&!composer)return;
    const care=s.care;
    const {shake,bodyShake,rub,eatLean,chew,rinse}=care;
    const dt = Math.min(.1, Math.max(0, t - lastT)); lastT = t; clock = t;
    resize(s.saver);
    if(!s.throttled)adapt(dt);
    else elapsed=frames=0;
    daylight(s.location);
    const still = reduced.matches;

    // Kamera bergeser pelan mengikuti pointer: kesan parallax 3D.
    const ease = 1 - Math.exp(-3 * dt);
    sway.x += ((still ? 0 : pointer.x * .32 + Math.sin(t * .23) * .06) - sway.x) * ease;
    sway.y += ((still ? 0 : -pointer.y * .14 + Math.sin(t * .31) * .03) - sway.y) * ease;
    camera.position.set(sway.x, 1.82 + sway.y, 6.6);
    const m = motion(dt,s,still);
    const exploring=s.mode==='garden';
    const id=s.location??'terrace';
    const outdoors=id==='terrace'||id==='sakura';
    const inRoom=exploring||s.outdoorPlay||rooms.has(id);
    if(inRoom && !gardenView)gardenView=terrace(scene,toon,canvasTexture,shade);
    gardenView?.(s,t,still);
    if(gardenView&&!butterfly)butterfly=scene.getObjectByName("Kupu-kupu");
    for(const [key,room] of rooms)room.visible=key===id;
    if(windowLight)windowLight.material.opacity=.035+.12*lightWarmth;
    const washing=id==='bath'&&s.mode==='wash';
    if(tub)tub.position.set(washing?s.bathX:0,0,washing?2.157:0);
    if(id==='bath')animateWater?.(t,s,still);
    const soak=immersion(s.soaking?1:0,9,dt);
    const splash=s.soaking&&!still?Math.sin(Math.min(1,(t-(s.splashAt??-10))/.55)*Math.PI):0;
    petals.visible=outdoors&&!still;
    sparkles.visible=!still&&id!=='bath';
    if(exploring && outdoors && s.habit==='look'){
      s.lookX=.64+.27*Math.sin(still?0:t*2);
      s.lookY=.78+.15*Math.sin(still?0:t*3);
    }
    const targetWidth=exploring?1-.28*soak:inRoom?.41:0;
    const wide=still?targetWidth:zoomOut(targetWidth,10,dt);
    const roomFocus=(still?Number(!outdoors):indoor(Number(!outdoors),8,dt))*THREE.MathUtils.smoothstep(aspect,.85,1.3);
    const platform=s.platform||0;
    const depth=s.catZ||0;
    camera.position.y+=wide*3.57+.77*platform;
    camera.position.z+=wide*(Math.max(2.26,4.3-1.55*aspect))+.44*depth+.45*roomFocus;
    const jumping=s.arc>.01||s.bound>.01||s.lift>.01;
    if((wasJumping&&!jumping)||(s.impact>.44&&!landed&&!wasJumping))voice?.land(id);
    else if(m.gait>.5&&!jumping&&Math.floor(m.phase*2)!==Math.floor(lastPhase*2))voice?.step(m.run,id);
    wasJumping=jumping;
    landed=s.impact>.44;
    lastPhase=m.phase;
    const follow = still ? s.catX*.8 : s.catX*.52+trackX(s.catX*.26,13,dt);
    const followTree=pan(id==='sakura'?1:0,8,dt);
    const track=follow*(1-.36*wide+.52*followTree*wide);
    // Pertahankan kedua batang di layar ponsel saat kembali ke tengah taman.
    camera.position.z+=followTree*wide*Math.max(0,1.13-aspect)*4.7;
    camera.position.x+=track;
    lookTarget.x=track;
    lookTarget.z=.2+depth*(.49+.42*soak)-.39*wide;
    lookTarget.y=1.15+.75*platform-.34*wide+.32*roomFocus+trackY(-.21*m.down-.06*m.stand+.21*m.seat,10,dt);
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
    const inertia=still?0:m.bank-m.trail+.65*m.pitch+.36*m.flex+.26*m.absorb+.48*m.brake;
    const fan=whiskDrift(inertia,24,dt), ribbon=bowDrift(inertia,11,dt), pinna=earDrift(inertia,16,dt);
    // Leher, telinga dan kumis menyusul arah kepala dengan jeda berbeda.
    const listen=still?0:Math.max(0,1-((t+1.25)%8.1)/.48);
    const twitch=Math.sin(listen*Math.PI*2)*listen*(1-sleepW*.55);
    const noseBreath=still?0:Math.sin(3.1*t)*.028+Math.sin(t*17)*m.sniff*.095;
    const touch=s.contact;
    const lean=cheekTouch(!still && (touch?.zone==='ear'||touch?.zone==='cheek')?touch.side:0,15,dt);
    for (const {side, whiskers} of cheekFans) {
      const brush = Math.min(1, Math.max(0, side * (pose.rub+.42*lean)));
      whiskers.rotation.y = fan*.18+side * (brush * .42 - pose.hunt * .25);
      whiskers.rotation.z = -.11*fan+side * (noseBreath+pose.liftChin * .16 - brush * .2);
    }
    const {flat,stand,down,loaf,side:lying,roll,leap,curl,stalk,sniff,scratch,gait} = m;
    const step = Math.sin(m.phase*2*Math.PI)*gait;
    const breath = m.breath;
    const compress = m.crouch;
    const height=.424*m.seat+platform+(washing?.14:0);
    const jump=(s.bound||0)*.51+(s.arc||0)+soak*(.014*Math.sin(2.8*t)-.065);
    const reachAmount=(s.reach||0)+(s.arc||0)*(s.flutter?1.32:.74);
    seat.visible=m.seat>.01;
    seat.position.y=.1;
    seat.scale.y=Math.max(.01,m.seat);
    windowSeat.visible=m.window>.01;
    windowSeat.position.z= -6*(1-m.window);
    const base = .11 + (s.lift || 0) + (s.hop || 0) + height + jump;
    cat.position.set(s.catX, base, depth);
    cat.rotation.y = m.yaw;
    const cos = Math.cos(m.yaw), sin = Math.sin(m.yaw);
    underBody.position.set(s.catX,.101+height,depth);
    underBody.rotation.z=m.yaw;
    underBody.scale.set(1-.23*flat,1+.72*flat,1);
    const grounded = Math.exp(-Math.max(0, base - .11 - height) * 3);
    underBody.material.opacity = (.42+.12*down) * grounded;
    sunset.position.set(s.catX+.19+.18*lightWarmth,.1007+height,depth-.19);
    sunset.rotation.z=m.yaw-.39;
    sunset.scale.set(1-.28*flat,1+.79*flat,1);
    sunset.material.opacity=(.21+.1*lightWarmth)*grounded;
    const recline = 1.37*lying + 2.49*roll;
    const centre = .64 + .217*stand - .19*down + m.bob - compress - .15*sniff - .06*stretchW;
    const hip = .34 + .475*m.loft + .042*down - compress*.67 + m.pelvis + .175*stretchW;
    const shoulderY=.889+.022*stand-.48*down-.31*stretchW-.25*sniff-compress+m.bob;
    const shoulderZ=.224+.24*flat;
    const tilt=1.31*flat + .2*down + .48*stretchW + .18*sniff;
    const swayBody=-.049*m.weight-(pose.hx*.02+step*.037+.085*m.bank) - pose.pet*.05 + pose.shift*.045;
    bodyPivot.rotation.z = swayBody + recline + .092*bodyShake - .047*rub;
    bodyPivot.position.set(.45*Math.sin(recline),.45*(1-Math.cos(recline)),0);
    body.position.set(.037*m.weight+.029*m.spine,centre+.22*(m.pelvis-m.bob),-.06-.056*flat);
    body.rotation.y=.041*m.spine+.065*m.bank;
    body.rotation.x=tilt+.061*m.flex+.31*m.pitch;
    body.scale.set(1-.133*stand+.075*down,1+.085*stand+.08*leap-.055*m.flex-.11*curl-.075*stalk,1-.16*flat+breath*.4-.12*down);
    rig.spine(.22*curl+m.spine*.051+.092*m.bank,
      (.032+.109*m.run)*gait*Math.sin(4*Math.PI*m.phase-.65)+.09*stalk+.075*stretchW+.1*m.brake,
      step*(.093+.061*m.run)+.29*m.lead);
    chest.position.set(.055*curl+step*.015,.026*flat,.012-.063*flat);
    chest.scale.set(1-.16*flat+breath*.68,1-.27*flat+breath*.55,1-.21*flat+breath*.91);
    body.boundingSphere=null;
    const walking=stand>.75 && gait>.1 && down<.08 && !leap && scratch<.01 &&
      stretchW<.01 && m.seat<.01 && !(s.hop>0);
    const support=walking ? THREE.MathUtils.smoothstep(gait,.1,.81)*
      (1-THREE.MathUtils.smoothstep(Math.abs(m.bank),.06,.48)) : 0;
    if(walking) {
      bodyPivot.updateWorldMatrix(true,false);
      toBody.copy(bodyPivot.matrixWorld).invert();
    }
    const shadowAt = (patch,x,y,z) => {
      patch.position.set(s.catX+x*cos+z*sin,.102+height,depth+z*cos-x*sin);
      patch.material.opacity=.53*grounded*Math.exp(-Math.max(0,y-.16)*9)*Math.max(0,1-recline);
    };
    for (let i = 0; i < 2; i++) {
      const side=i ? 1:-1;
      const front=stride(m.phase,side,false,m.run,m.length);
      const back=stride(m.phase,side,true,m.run,m.length);
      // Petakan dua langkah kecil ke sudut putar, bukan ke waktu layar.
      const turnPhase=(1.23+m.yaw)*Math.PI/1.23;
      const pivotStep=m.pivot*Math.sin(turnPhase)**2;
      const inner=Math.max(0,side*Math.sin(turnPhase));
      const pivotFront=.132*pivotStep*inner, pivotBack=.104*pivotStep*(1-inner);
      const beat = scratch * (side===1 ? 1 : 0);
      const rearZ = -.14-.4*flat+.056*m.flex;
      const rearX = side*(.355-.124*stand-.068*down)-.037*m.spine-.047*m.bank+.026*m.weight;
      const knee = back.forward*gait;
      haunch[i].position.set(rearX,hip-.067*stand+beat*.13,rearZ+knee*.42+beat*.245);
      haunch[i].rotation.x = -.24*stand+knee-.61*beat;
      haunch[i].scale.set(1-.23*stand,1+.11*stand,1-.17*stand);
      let hindX = rearX+side*.035 +beat*.298;
      let hindY = .111 + pivotBack + back.lift*gait + .145*leap + beat*(1.287 + Math.sin(t*21)*.079) + .105*roll;
      let hindZ = .04*side*m.toe+.18-.739*stand-.32*down+knee-.29*leap+.064*roll+.018*beat;
      feet[i].position.set(hindX,hindY,hindZ);
      plants[i+2](feet[i].position,bodyPivot.matrixWorld,toBody,back,support);
      ({x:hindX,y:hindY,z:hindZ}=feet[i].position);
      feet[i].rotation.x = -.44*leap-.65*beat+back.roll*gait+.98*pivotBack;
      hind[i].visible = flat>.05 || beat>.02;
      if(hind[i].visible) stepHind(hind[i],side,hindX,hindY+.01,hindZ-.042,
        rearX,hip,rearZ,stand*(1-leap));
      shadowAt(rearShade[i],hindX,hindY,hindZ);
      const raise = Math.max(s.cover || 0, side === 1 ? (s.wave || 0) : 0);
      const pawY = .114 + pivotFront + raise * 1.3 + front.lift*gait + reachAmount*.235;
      const pawX = side * (.191 + reachAmount * .06 + (side === 1 ? .446 * (s.wave || 0) : 0));
      const pawZ = .497 + front.forward*gait + (s.bound||0)*.43 + reachAmount*.65 + raise * .22;
      let px = pawX, py = pawY, pz = pawZ;
      if(side===1){
        if(s.flutter)py+=(s.arc||0)*.71;
        py+=.56*splash;
        px+=.14*splash;
        pz+=.19*splash;
      }
      px = lerp(px,side*.211,down);
      py = lerp(py,.116-.205*roll,down);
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
      paws[i].scale.set(1.075 + press * .07, 1 - press * .09, .99);
      px += side * swipe * .24;
      py += swipe * .83;
      pz += swipe * .34;
      px-=.017*m.weight;
      py+=.012*side*m.weight+.049*Math.max(0,side*m.toe);
      pz+=.061*side*m.toe;
      paws[i].position.set(px, py, pz);
      plants[i](paws[i].position,bodyPivot.matrixWorld,toBody,front,
        swipe<.01 && !raise && !s.reach && groomW<.01 ? support : 0);
      ({x:px,y:py,z:pz}=paws[i].position);
      // Bantalan menghadap lantai saat duduk, terlihat saat tos.
      const showPads = Math.min(1, Math.max(swipe, raise, side === 1 ? groomW : 0));
      paws[i].rotation.x = 1.51 * (1 - showPads) - lift * .35 + front.roll*gait + pivotFront+.28*side*m.toe;
      shadowAt(underFeet[i],px,py,pz);
      reach(legs[i],side,px,py+.036,pz-.035,compress,showPads,
        {x:side*(.231-.039*stand),y:shoulderY+.048*side*step+front.lift*gait*.26,z:shoulderZ+front.forward*gait*.55});
    }
    updateTail(s.tailPhase || t*1.7,gait,down,flat,hip,Math.sin(t*6)*stalk*.31+Math.sin(t*22)*(s.flick||0)*.43,curl,turnTail(m.trail,12,dt));

    // Kepala: menoleh, mengangguk, miring manja saat dielus.
    const nod = breath - .074*m.brake - compress - .084*soak + .046*splash - .169*eatLean - .032*chew - .074*rinse;
    const lick = groomW * Math.sin(t * 9) * .04;
    const neck=1.504-.194*stand-.712*down-.44*stretchW-.48*sniff-.236*stalk
      -.302*curl-.237*lying-.23*roll-.1*leap;
    const sniffBeat=sniff*Math.sin(t*14);
    head.position.set(.068*m.weight+.08*pose.hx+.085*pose.rub+.12*(s.nuzzle||0)+groomW*.06
        +.034*m.spine+.065*m.bank-.276*curl+.044*lying+.116*scratch+.058*Math.sin(recline)+.053*shake+.068*rub,
      neck+nod-.023*m.absorb+.085*pose.liftChin-.06*pose.press+.045*pose.pet+lick+m.chin+.025*sniffBeat+askW*Math.abs(Math.sin(t*3))*.03,
      .183+.09*m.brake+.092*eatLean+.657*flat-.277*curl-.1*loaf+.066*sniff-pose.boop*.14+pose.rub**2*.06);
    head.rotation.set(
      .212*eatLean-.068*chew-pose.hy*.22-pose.liftChin*.29+pose.press*.15-pose.boop*.16+pose.bite*.1+
        sleepW*.226+.024*step+.23*m.pitch+.31*(m.bob-m.chin)+groomW*.3-yawnW*.35+sniff*(s.dining ? .58 : .72)+.046*sniffBeat+.208*stretchW,
      .32*shake+.09*rub+pose.hx*.33+m.lead+.28*(s.nuzzle||0)-groomW*.25+m.glance-1.01*curl+.18*lying+.28*roll,
      .21*shake-.18*rub-(s.nuzzle||0)*.22+pose.pet*.12+pose.lean-pose.rub*.16+Math.sin(t*.9)*.02+
        .29*curl-.039*m.weight-.071*m.bank-.018*m.spine+1.13*lying+recline*.83*roll-groomW*.15-yawnW*.35-scratch*.47+askW*.28,'YXZ');
    bow.rotation.z = -.25 + pose.bow - Math.max(0, pose.fold) * .25;
    mane.visible = Boolean(s.leo);
    if (mane.visible) mane.rotation.z = Math.sin(t * 1.3) * .04;
    const spread = .19*rinse+.124*Math.abs(rub)+.322 + pose.pet * .22 + sleepW * .25 - askW * .08;
    ears[0].rotation.y = pose.swivelL+.22*twitch-.12*lean;
    ears[1].rotation.y = pose.swivelR-.09*twitch-.12*lean;
    ears[0].rotation.z = spread + Math.max(0, -pose.fold) * .38 + pose.left - pose.hx * .08;
    ears[1].rotation.z = -spread - Math.max(0, pose.fold) * .38 - pose.right - pose.hx * .08;
    ears[0].rotation.x = ears[1].rotation.x = -.25*pose.hunt+.29*rinse-.18*bodyShake;
    bow.rotation.x=.21*ribbon;
    bow.rotation.z+=.14*ribbon+bodyShake*.15+.083*(m.bank-m.trail)+.042*step;
    ears[0].rotation.x+=.14*pinna+.24*m.ear+.067*(m.bank-m.trail)+.036*step;
    ears[1].rotation.x+=.12*pinna-.067*(m.bank-m.trail)+.036*step;


    const blink = (1-(still?0:.12*Math.max(0,twitch)))*(1-.31*soak-.45*splash)*(1-.95*rinse-.5*Math.abs(rub)-.22*chew)*(1 - Math.min(1, pose.boop * 1.8)) * pose.lid * (1 - Math.min(1, Math.max(sleepW * 1.4, stretchW * 2, yawnW * 2, pose.pet * 1.3)));
    const happy = sleepW < .5 && Boolean(pose.pet > .6 || (s.cover || 0) > .5 || s.gesture === 'highfive' || s.motion === 'hug' || groomW > .5);
    const mouth = care.lick ? 'tongue' : yawnW > .25 ? 'yawn' : groomW > .5 ? 'tongue'
      : ((s.biting && chew>.32) || (s.mode === 'chat' && t < s.talkUntil && Math.sin(t * 16) > -.25) || s.gesture === 'reveal' || s.motion === 'pounce' || (askW > .5 && Math.sin(t * 3) > .3)) ? 'open' : 'smile';
    dilation += (Math.max(pose.hunt,pose.pet*.7,.22+.54*(1-lightWarmth)+.24*pose.paw**2)-dilation)*(1-Math.exp(-9*dt));
    const targetJaw = s.biting ? .72*chew : mouth === 'yawn' ? 1 : mouth === 'open' ? .45 : 0;
    jawOpen += (targetJaw-jawOpen)*(1-Math.exp(-19*dt));
    skull.morphTargetInfluences[0]=face.morphTargetInfluences[0]=skull.children[0].morphTargetInfluences[0]=jawOpen;
    shine=Math.sin(head.rotation.y+m.yaw)*.68+pose.gx*.23+lightWarmth*.09;
    alert+=((Math.max(pose.hunt,pose.boop,askW,leap))-alert)*(1-Math.exp(-15*dt));
    squint+=((Math.max(sniff,groomW,pose.press,pose.liftChin))-squint)*(1-Math.exp(-11*dt));
    drawFace(blink, pose.gx, pose.gy, happy, mouth, lean);
    if (sleepW > .8 && clock - lastZ > 1.4) { lastZ = clock; snore(s.catX+cos*head.position.x+sin*head.position.z, head.position.y+.67+height); }

    // Mainan sesuai mode.
    yarn.visible = s.mode === 'play' && m.window<.05;
    thread.visible = yarn.visible;
    if (yarn.visible) {
      yarn.position.set(s.ballX, s.ballY, 1);
      yarn.rotation.z -= dt * (s.ballX - (yarn.userData.px ?? s.ballX)) / Math.max(dt, .001) * 2.5;
      yarn.userData.px = s.ballX;
      updateThread(s.ballX, s.ballY, t,dt);
    }
    bowl.visible=fish.visible=s.mode==='feed'||(id==='kitchen'&&exploring);
    if (fish.visible) {
      const item=care.eating?care.origin:s.drag;
      const size=care.eating?care.biteSize+care.refill:1;
      const pickup=THREE.MathUtils.smoothstep(care.age,.22,.35);
      const journey=care.eating&&care.age<1 ? (s.dining?pickup:care.travel) : 0;
      const origin=journey>0||s.drag?item:null;
      // Gerakan suapan mengikuti titik mulut aktual setelah gerak leher.
      head.localToWorld(muzzle.set(0,-.285,.79));
      fish.position.set(origin?.x??.82,origin?.y??.44,1.21).lerp(muzzle,journey);
      if(!s.dining)fish.position.y+=.107*Math.sin(journey*Math.PI);
      fish.rotation.z=Math.sin(t*3)*.07+.25*journey;
      fish.scale.setScalar(size);
      fish.visible=size>.005&&(s.served<3||(care.eating&&care.age<.5));
      portions.forEach((item,i)=>{item.visible=i>=s.served;});
    }
    const bathDepth=s.bubbleBath?depth:0;
    let count=0;
    function water(x,y,age,seed,speed) {
      if(still||age<0||age>.49)return;
      const angle=seed*2.39996;
      const k=1-age/.49;
      droplet.position.set(x+age*Math.cos(angle)*speed,
        y+age*(1.16+Math.sin(angle)*speed*.68)-5.4*age*age,bathDepth+.83+.16*Math.cos(seed)+age*.73);
      droplet.rotation.z=-Math.cos(angle)*1.25;
      droplet.scale.setScalar(k*(.75+.37*Math.cos(seed*17)));
      droplet.updateMatrix();
      drops.setMatrixAt(count++,droplet.matrix);
    }
    bubbles.forEach((b,id)=>{
      const age=t-care.foamAt[id];
      const intact=(s.mode==='wash'||s.bubbleBath)&&s.foam.has(id);
      b.visible=intact||age<.16;
      const a=id*2.4;
      const x=s.catX+Math.cos(a)*.61, y=1.3+Math.sin(a)*.39+Math.sin(t*2+id)*.02;
      if(b.visible) {
        b.position.set(x,y,bathDepth+.64);
        const pop=intact?0:age/.16;
        b.scale.setScalar(.28*(1+Math.sin(t*3+id)*.063+.61*pop));
        b.material.opacity=1-pop;
        b.material.rotation=Math.sin(t+id)*.3;
      }
      if(!intact&&age<.49)for(let j=0;j<4;j++)water(x,y,age,id*4+j,.94);
    });
    if(care.shakeAge<1.28)for(let i=0;i<24;i++) {
      water(s.catX+.36*Math.sin(i*8),1.57+.22*Math.cos(i),care.shakeAge-.23-i*.021,i,2.12);
    }
    drops.count=count;
    drops.visible=count>0;
    if(count)drops.instanceMatrix.needsUpdate=true;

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
    if (petalCount && petals.visible) {
      const {matrix:m,position:p,rotation:e,scale:sc,quaternion:q}=petalTransform;
      for (const seed of petalSeeds) {
        seed.y -= seed.v * dt;
        if (seed.y < 0) { seed.y = 4.3 + Math.random() * .6; seed.x = (Math.random() - .5) * 7; }
        p.set(seed.x + Math.sin(t * .8 + seed.p) * .35 - (4.3 - seed.y) * .12, seed.y, seed.z);
        e.set(t * 1.3 + seed.p, t * .9 + seed.p * 2, t * .7);
        sc.setScalar(seed.s);
        petals.setMatrixAt(seed.i, m.compose(p, q, sc));
      }
      petals.instanceMatrix.needsUpdate = true;
    }
    if (sparkleN && sparkles.visible) {
      // Di kebun selepas senja, titik cahaya berkumpul dekat rerumputan.
      const dusk=outdoors ? 1-lightWarmth : 0;
      sparkles.material.color.setHex(dusk>.5?0xffdc72:0xfff1d6);
      sparkles.material.size=.084+.081*dusk;
      sparkles.material.opacity=(outdoors?.53:.32)+.19*Math.sin(t*1.37)+.21*dusk;
      for(let j=0;j<sparkleN;j++){
        const k=j*3, a=t*(.39+.06*(j%5))+j*2.4;
        sparklePos[k]=sparkleHome[k]+(.13+.36*dusk)*Math.sin(a);
        sparklePos[k+1]=sparkleHome[k+1]*(1-.61*dusk)+.16+.14*Math.cos(a*1.7);
        sparklePos[k+2]=sparkleHome[k+2]+.25*Math.sin(a*.71);
      }
      sparkleGeo.attributes.position.needsUpdate=true;
    }
    rays.forEach((r, i) => { r.material.opacity = still ? .09 : .07 + .045 * Math.sin(t * .6 + i * 1.7); });

    if(gpu) {
      try { gpu.render(scene,camera,sun); }
      catch(error) { fault=error; }
    } else composer.render(dt);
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
  const deck=new THREE.Plane(new THREE.Vector3(0,1,0),-.1);
  function destination(event){
    world(event);
    if(tub&&rooms.get('bath').visible&&raycaster.intersectObject(tub,true).length)return {activity:'soak'};
    if(bowl.visible&&(raycaster.intersectObject(bowl,true).length||
       (fish.visible&&raycaster.intersectObject(fish,true).length)))return {activity:'eat'};
    if(butterfly?.visible&&raycaster.ray.distanceToPoint(butterfly.position)<.39)return {activity:'catch'};
    const park=rooms.get('sakura');
    if(park?.visible){
      const tree=raycaster.intersectObject(park,true).find(hit=>hit.object.name.startsWith('tree_'));
      if(tree)return {activity:tree.point.x<0?'left':'right'};
    }
    const bedroom=rooms.get('bedroom');
    if(bedroom?.visible){
      const p=raycaster.intersectObject(bedroom,true)[0]?.point;
      if(p&&p.y>.17&&p.z>-3.1){
        if(p.x>.23&&p.x<3.32)return {visit:0};
        if(p.x<-.25&&p.x>-3.21)return {visit:1};
      }
    }
    if(!raycaster.ray.intersectPlane(deck,hit))return null;
    return {x:hit.x,z:hit.z};
  }
  return { render, loadRoom, world, destination, touchAt, boop: () => expression.boop(clock) };
}
