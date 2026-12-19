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
