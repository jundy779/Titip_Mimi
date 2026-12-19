import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Matrix4,Vector3} from 'three';
import {pawPlant} from '../src/game/mimi-rig.mjs';
import {kitten,reach} from '../src/game/kitten.mjs';

test('telapak menapak pada titik yang sama ketika badan bergeser dan miring',()=>{
  const plant=pawPlant(), goal=new Vector3(.18,.11,.5);
  for(let i=0;i<10;i++){
    const m=new Matrix4().makeRotationZ(.005*i).setPosition(.014*i,.11,0);
    const paw=goal.clone();
    plant(paw,m,m.clone().invert(),{planted:true},true);
    assert.ok(paw.applyMatrix4(m).distanceTo(new Vector3(.18,.22,.5))<1e-6);
  }
});
test('kaki bebas saat mengayun, berbalik atau melompat',()=>{
  const m=new Matrix4();
  for(const release of [true,false]){
    const plant=pawPlant();
    plant(new Vector3(),m,m,{planted:true},true);
    const paw=new Vector3(.1,0,0);
    plant(paw,m,m,{planted:true},true);
    assert.equal(paw.x,0);
    plant(paw.set(.1,.2,0),m,m,{planted:!release,swing:.55},release);
    assert.deepEqual(paw.toArray(),[.1,.2,0]);
    plant(paw.set(.1,0,0),m,m,{planted:true},true);
    assert.equal(paw.x,.1);
  }
});
test('panjang ruas konstan dalam jangkauan, siku tetap stabil di luar jangkauan',()=>{
  const leg=kitten().getObjectByName('Foreleg');
  const [,elbow,wrist]=leg.skeleton.bones;
  for(const y of [.72,.75,.79,.82,.01,1.21]){
    reach(leg,1,0,0,0,0,0,{x:0,y,z:0});
    assert.ok([...elbow.position,...wrist.position].every(Number.isFinite));
    if(y>=.72 && y<.83){
      assert.ok(Math.abs(elbow.position.length()-.43)<1e-6);
      assert.ok(Math.abs(wrist.position.length()-.40)<1e-6);
    }
  }
});
