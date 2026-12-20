// Hanya dipakai saat mendesain ruangan. Aplikasi membaca GLB yang sudah dipadatkan.
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtemp, readFile, rm, writeFile, rename} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Group, Mesh, MeshStandardMaterial} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {mergeGeometries,mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';
import {packGlb} from '../../../src/game/pack-glb.mjs';

// Deteksi hanya bila diminta. Ekspor Bob yang gagal tidak boleh ditutupi oleh fallback.
const request=process.argv[2]||'bob';
const tool=request==='auto'
  ? (spawnSync(process.env.BOB||'bob',['version'],{timeout:5000}).error?.code==='ENOENT'?'sculta':'bob')
  : request;
const bin=tool==='bob'?process.env.BOB||'bob':tool==='sculta'?process.env.SCULTA||'sculta':null;
if(!bin)throw Error('Pilih bob, sculta atau auto');
const id=process.argv[3]||'reading';
const labels={reading:'Sudut baca',bedroom:'Kamar tidur',kitchen:'Dapur',bath:'Kamar mandi',sakura:'Taman sakura'};
if(id==='all'){
  for(const key of Object.keys(labels)){
    execFileSync(process.execPath,[fileURLToPath(import.meta.url),tool,key],{stdio:'inherit'});
  }
  process.exit(0);
}
if(!Object.hasOwn(labels,id))throw Error('Lokasi tidak dikenal');
const dir=await mkdtemp(join(tmpdir(),'mimi-room-'));
const dest=fileURLToPath(new URL(`../../../public/mimi-${id}.glb`,import.meta.url));
const source=fileURLToPath(new URL(`./${id}.pipe`,import.meta.url));
const raw=join(dir,'room.glb');
try {
  const report=JSON.parse(execFileSync(bin,['eval','--scene',tool==='bob'?'--full':'--json','--out',raw,source],{encoding:'utf8',timeout:60000}));
  if(!report.ok || report.boolean_approximate)throw Error('Ekspor ruangan tidak presisi');
  const names=new Set([...String(await readFile(source)).matchAll(/^(\w+) = /gm)].map(m=>m[1]));
  for(const name of names){
    const p=report.parts[name];
    if(!p?.watertight || p.components!==1 || p.boundary_edges!==0 || p.non_manifold_edges!==0 || !(p.volume>0))
      throw Error('Periksa bentuk '+name);
  }
  const data=await readFile(raw);
  const {scene}=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),'');
  const colors=new Map();
  scene.updateMatrixWorld(true);
  let count=0,triangles=0;
  scene.traverse(node=>{
    if(!node.isMesh)return;
    // Sculta memakai satu geometri untuk beberapa objek dengan posisi berbeda.
    const g=node.geometry.clone();
    if(!g.index || !g.attributes.normal)throw Error('Geometri tidak lengkap');
    g.applyMatrix4(node.matrixWorld);
    for(const name of Object.keys(g.attributes))if(!['position','normal'].includes(name))g.deleteAttribute(name);
    // Bulatkan posisi ke kisi 1/2048 m agar mantisa mudah dikompresi.
    const xyz=g.attributes.position.array;
    for(let i=0;i<xyz.length;i++)xyz[i]=Math.round(xyz[i]*2048)/2048;
    // Warna .pipe linier untuk Bob. Sculta 0.4.7 menafsirkan masukan sebagai sRGB.
    const tint=node.material.color.clone();
    if(tool==='sculta')tint.convertLinearToSRGB();
    const color=tint.getHex();
    const isTree=id==='sakura'&&/^(trunk|branch|crown|blossoms)_/.test(node.name);
    const key=(isTree?'tree_':node.name.startsWith('tub_')?'tub_':'palette_')+color.toString(16);
    if(!colors.has(key))colors.set(key,[]);
    // Bob mengulang simpul per segitiga. Pertahankan normal berbeda pada tepi tajam.
    colors.get(key).push(tool==='bob'?mergeVertices(g,1e-5):g);
    count++;
    triangles+=g.index.count/3;
  });
  if(count!==names.size || triangles>20000 || colors.size>24)throw Error('Periksa jumlah bagian, segitiga dan warna');
  const room=new Group();
  room.name=labels[id];
  for(const [key,parts] of colors){
    const color=parseInt(key.split('_')[1],16);
    const mesh=new Mesh(mergeGeometries(parts),new MeshStandardMaterial({color}));
    mesh.name=key;
    room.add(mesh);
  }
  globalThis.FileReader??=class {
    async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend()}
  };
  const packed=await packGlb(await new GLTFExporter().parseAsync(room,{binary:true}));
  if(packed.length>240*1024)throw Error('GLB melebihi 240 KiB');
  await writeFile(dest+'.tmp',packed);
  await rename(dest+'.tmp',dest);
  console.log({id,tool,count,triangles,meshes:colors.size,raw:data.length,packed:packed.length});
}finally{
  await rm(dir,{recursive:true,force:true});
}
