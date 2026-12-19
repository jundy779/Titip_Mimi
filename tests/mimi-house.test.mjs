import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'meshoptimizer/meshopt_decoder.module.js';
import {gardenWalk,locations} from '../public/mimi-garden.js';

for(const id of ['bedroom','kitchen','bath','sakura']){
  test('Model '+id+' lengkap dan muat dalam anggaran render',async()=>{
    const bytes=await readFile(new URL('../public/mimi-'+id+'.glb',import.meta.url));
    assert.ok(bytes.length<=240*1024);
    const {scene}=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
      .parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
    const group=scene.getObjectByName(locations[id].title.replaceAll(' ','_'));
    assert.ok(group.children.length>1 && group.children.length<=24);
    let triangles=0;
    for(const mesh of group.children){
      assert.equal(mesh.geometry.attributes.normal.count,mesh.geometry.attributes.position.count);
      assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
      triangles+=mesh.geometry.index.count/3;
    }
    assert.ok(triangles>0 && triangles<=20000);
    assert.equal(group.children.some(m=>m.name.startsWith('tub_')),id==='bath');
  });
}

function simulation(id,hz,reduced=false){
  const s={mode:'garden',catX:0,gesture:'idle',motion:'rest',reduced};
  const visits=[];
  const walk=gardenWalk(s,spot=>visits.push(spot));
  walk.relocate(id);
  function until(done){
    for(let i=0;i<hz*12&&!done();i++){
      const before=s.arc+s.platform;
      walk.step(1/hz);
      const height=s.arc+s.platform;
      assert.ok(Math.abs(height-before)<(reduced?7.5:6)/hz,'tinggi berubah secara kontinu');
      assert.ok(height>=0);
    }
    assert.ok(done(),'tujuan tercapai');
  }
  return {s,walk,visits,until};
}
for(const [id,{spots,back}] of Object.entries(locations)){
  test('Rute lengkap di '+id,()=>{
    const {s,walk,until,visits}=simulation(id,60);
    walk.go(0,-30);
    assert.equal(s.goal.z,back);
    for(const spot of spots){
      walk.tour();
      until(()=>!s.roaming);
      assert.equal(visits.at(-1),spot);
      assert.equal(s.platform,spot.steps?.at(-1).h??0);
    }
    assert.deepEqual(visits,spots);
    assert.ok(!walk.elevated);
  });
}
for(const hz of [30,60,120]){
  for(const reduced of [true,false]){
    test('Ganti aktivitas saat naik dan turun, '+hz+' Hz, reduced='+reduced,()=>{
      const {s,walk,until,visits}=simulation('bedroom',hz,reduced);
      walk.visit(0);
      until(()=>s.platform>1.12 && s.arc>.12);
      const height=s.arc+s.platform;
      walk.leave(()=>assert.fail('perintah lama dibatalkan'));
      assert.equal(s.arc+s.platform,height);
      until(()=>s.platform===1.68);
      until(()=>s.platform<1.4);
      walk.leave(()=>walk.relocate('kitchen'));
      until(()=>s.location==='kitchen');
      assert.equal(s.platform+s.arc,0);
      assert.ok(!s.roaming&&!walk.elevated);
      assert.deepEqual(visits,[]);
    });
  }
}

test('Makan sendiri terjadi sekali setelah mencapai mangkuk, bukan setelah membatalkan jalan',()=>{
  const {s,walk,until,visits}=simulation('kitchen',60);
  s.catX=-1.5;
  walk.interact('eat');
  walk.step(.04);walk.stop();
  assert.equal(visits.length,0);
  walk.interact('eat');
  until(()=>!s.roaming);
  assert.equal(s.catX,.09);
  assert.equal(s.catZ,0);
  assert.deepEqual(visits,[{action:'eat'}]);
  walk.interact('soak');
  assert.equal(s.roaming,false);
});
for(const reduced of [false,true]){
  test('Berendam, melompat keluar dan pindah lokasi, reduced='+reduced,()=>{
    const {s,walk,until,visits}=simulation('bath',60,reduced);
    walk.interact('soak');
    until(()=>s.soaking);
    assert.equal(s.catZ,-2.157);
    assert.equal(visits[0].action,'soak');
    assert.equal(s.platform,.117);
    walk.interact('soak');
    assert.equal(s.roaming,false);
    walk.relocate('sakura');
    assert.equal(s.soaking,false);
    assert.equal(s.location,'bath');
    until(()=>s.location==='sakura');
    assert.equal(s.platform,0);
    assert.ok(s.catZ>-.25);
  });
  test('Kejar kupu-kupu tiga kali dan batalkan sebelum mendarat, reduced='+reduced,()=>{
    const {s,walk,until,visits}=simulation('terrace',60,reduced);
    for(const count of [1,2,3]){
      walk.interact('catch');
      const {x,z}=s.flutter;
      until(()=>!s.roaming);
      assert.equal(s.catX,x);assert.equal(s.catZ,z);
      assert.equal(s.swats,count);
      assert.equal(walk.elevated,false);
    }
    walk.interact('catch');
    until(()=>s.arc>.1);
    walk.relocate('reading');
    until(()=>s.location==='reading');
    assert.equal(visits.length,3);
    assert.equal(s.flutter,null);
    assert.equal(s.swats,0);
  });
  for(const side of [-1,1])test('Mengitari seluruh batang '+side+', reduced='+reduced,()=>{
    const {s,walk,until,visits}=simulation('sakura',60,reduced);
    walk.interact(side<0?'left':'right');
    const sides=new Set();
    until(()=>{
      const dx=s.catX-3.03*side,dz=s.catZ+.65;
      assert.ok(Math.hypot(dx,dz)>=1.199);
      if(Math.abs(dx)>1.15)sides.add(Math.sign(dx));
      if(Math.abs(dz)>1.15)sides.add(2*Math.sign(dz));
      return !s.roaming;
    });
    assert.equal(sides.size,4);
    assert.equal(s.lap,1);
    assert.deepEqual(visits,[{action:'lap'}]);
    walk.interact('right');
    until(()=>s.catZ< -1.5);
    walk.leave(()=>assert.fail('pilihan lama harus dibatalkan'));
    walk.relocate('kitchen');
    until(()=>s.location==='kitchen');
    assert.equal(s.lap,1);
    assert.ok(!s.roaming);
  });
}
