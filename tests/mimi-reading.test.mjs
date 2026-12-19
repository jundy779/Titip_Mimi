import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Box3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'meshoptimizer/meshopt_decoder.module.js';
import {gardenWalk,readingSpots,spots} from '../public/mimi-garden.js';

test('GLB sudut baca dapat dibuka oleh pemuat game dan muat di latar',async()=>{
  const bytes=await readFile(new URL('../public/mimi-reading.glb',import.meta.url));
  assert.ok(bytes.length<=192*1024);
  const {scene}=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
  const room=scene.getObjectByName('Sudut_baca');
  assert.ok(room && room.children.length>1 && room.children.length<=20);
  const bounds=new Box3().setFromObject(room);
  assert.ok(bounds.min.x<-5 && bounds.max.x>5 && bounds.min.z<-3 && bounds.max.z<0);
  let tris=0;
  for(const node of room.children){
    const g=node.geometry;
    assert.equal(g.attributes.normal.count,g.attributes.position.count);
    assert.ok(g.attributes.position.array.every(Number.isFinite));
    assert.ok(g.index.array.every(i=>i<g.attributes.position.count));
    tris+=g.index.count/3;
  }
  assert.ok(tris>0 && tris<=20000);
});

test('pindah ruangan membatalkan rute lama, tujuan tur ikut berganti',()=>{
  const s={mode:'garden',catX:0,gesture:'idle',motion:'rest'};
  const visits=[];
  const walk=gardenWalk(s,p=>visits.push(p));
  walk.tour();walk.step(.05);
  walk.relocate(true);
  assert.ok(!s.goal && !s.roaming);
  walk.go(2,-5);
  assert.equal(s.goal.z,-1.12);
  for(const spot of readingSpots){
    walk.tour();
    for(let i=0;i<300 && s.roaming;i++)walk.step(1/60);
    assert.equal(visits.at(-1),spot);
  }
  assert.deepEqual(visits,readingSpots);
  walk.relocate(false);
  walk.tour();
  assert.deepEqual(s.goal,{x:spots[0].x,z:spots[0].z});
});
