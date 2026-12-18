import {MeshoptDecoder} from 'meshoptimizer/meshopt_decoder.module.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {kitten, reach} from '../src/game/kitten.mjs';

const file = await readFile(new URL('../public/mimi-kitten.glb',import.meta.url));
const {scene} = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength),'');

test('mesh GLB dan model cadangan memiliki penampang serta bobot tulang yang sama',()=>{
  const fallback = kitten();
  for(const name of ['Head','Ear','Trunk','Haunch','Bib','Foreleg','Foot','Ruff','Tail','Hindleg']){
    const geo = scene.getObjectByName(name).geometry;
    const local = fallback.getObjectByName(name).geometry;
    assert.deepEqual(geo.index.array, local.index.array);
    for(const key of Object.keys(local.attributes)){
      const attr = geo.attributes[key];
      assert.ok(attr.array.every(Number.isFinite));
      assert.deepEqual(attr.array,local.attributes[key].array);
    }
  }
});

test('pergelangan mencapai telapak tanpa membalik penampang saat melewati bahu',()=>{
  const leg = clone(scene.getObjectByName('Foreleg'));
  const [shoulder,,wrist] = leg.skeleton.bones;
  const origin = new Vector3(), tip = new Vector3(), a = new Vector3(), b = new Vector3();
  for(const side of [-1,1]) for(let i=0;i<=20;i++){
    const w=i/20, x=side*(.19+.445*w), y=.18+w*1.3, z=.46+.22*w;
    reach(leg,side,x,y,z,0,w);
    leg.updateMatrixWorld(true);
    shoulder.getWorldPosition(origin); wrist.getWorldPosition(tip);
    assert.ok(tip.distanceTo(new Vector3(x,y,z))<1e-5);
    assert.ok(origin.distanceTo(new Vector3(side*.231,.889,.224))<1e-5);
    leg.getVertexPosition(21,a);leg.getVertexPosition(21*9,b);
    leg.localToWorld(a);leg.localToWorld(b);
    assert.ok(b.sub(a).dot(origin.sub(tip))>0);
  }
});

test('rahang bergerak hanya di bawah moncong dan sama di kedua versi model',()=>{
  const face=scene.getObjectByName('Head');
  const rest=face.geometry.attributes.position;
  const jaw=face.geometry.morphAttributes.position[0];
  const other=kitten().getObjectByName('Head').geometry.morphAttributes.position[0];
  let travel=0;
  for(let i=0;i<rest.count;i++){
    // glTF menyimpan delta, generator menyimpan posisi absolut.
    const y=jaw.getY(i)+(face.geometry.morphTargetsRelative ? rest.getY(i) : 0);
    assert.ok(Math.abs(y-other.getY(i))<1e-6);
    if(rest.getY(i)>-.19)assert.ok(Math.abs(y-rest.getY(i))<1e-6);
    travel=Math.max(travel,rest.getY(i)-y);
  }
  assert.ok(travel>.08 && travel<.1);
});

test('jumlah bobot kulit tiap simpul tepat satu, tanpa indeks di luar rangka',()=>{
  for(const [name,n] of [['Tail',15],['Trunk',6],['Foreleg',3],['Hindleg',4]]){
    const mesh=scene.getObjectByName(name);
    assert.equal(mesh.skeleton.bones.length,n);
    const {skinWeight:w,skinIndex:index}=mesh.geometry.attributes;
    for(let i=0;i<w.count;i++){
      assert.ok(Math.abs(w.getX(i)+w.getY(i)+w.getZ(i)+w.getW(i)-1)<1e-6);
    }
    assert.ok(index.array.every(x=>x<n));
  }
});
