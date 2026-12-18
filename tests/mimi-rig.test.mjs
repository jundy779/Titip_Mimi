import test from 'node:test';
import assert from 'node:assert/strict';
import {CatmullRomCurve3, Vector3} from 'three';
import {kitten,tailLevels} from '../src/game/kitten.mjs';
import {articulate,stepHind} from '../src/game/mimi-rig.mjs';

test('ekor mengikuti lengkungan dari pangkal hingga ujung tanpa pindah jangkar punggung',()=>{
  const model=kitten(), body=model.getObjectByName('Trunk'), tail=model.getObjectByName('Tail');
  const rig=articulate(body,tail);
  const curve=new CatmullRomCurve3([new Vector3(-.2,.3,-.5),new Vector3(-1,.2,0),new Vector3(-.8,1.1,.1)]);
  for(const swing of [-.2,0,.3]){
    curve.points[2].x=swing;
    rig.spine(swing,.09,.06);
    rig.tail(curve);
    model.updateMatrixWorld(true);
    for(const [i,b] of tail.skeleton.bones.entries()){
      const marker=b.getWorldPosition(new Vector3());
      assert.ok(marker.distanceTo(curve.getPointAt(tailLevels[i]))<1e-5);
      const edge=tail.getVertexPosition(17*4*i,new Vector3());
      assert.ok(edge.distanceTo(marker)<.15);
    }
    const neck=body.skeleton.bones.at(-1).getWorldPosition(new Vector3());
    assert.ok(neck.distanceTo(new Vector3(0,.88,0))<.005);
  }
});

test('tumpuan telapak kaki belakang tetap tersambung saat berlari dan dilipat',()=>{
  const leg=kitten().getObjectByName('Hindleg');
  const [ankle,hock,knee,hip]=leg.skeleton.bones;
  for(const side of [-1,1])for(let i=0;i<=20;i++) {
    const f=i/20;
    const start=new Vector3(side*.27,.1+.3*f,-.54+.12*f);
    const end=new Vector3(side*.21,.8,-.54);
    stepHind(leg,side,...start.toArray(),...end.toArray(),f);
    leg.updateMatrixWorld(true);
    assert.ok(hip.getWorldPosition(new Vector3()).distanceTo(end)<1e-6);
    assert.ok(ankle.getWorldPosition(new Vector3()).distanceTo(start)<1e-6);
    if(f>.5) assert.ok(hock.getWorldPosition(new Vector3()).z<knee.getWorldPosition(new Vector3()).z);
  }
});

test('normal telapak tidak terbalik saat menggaruk telinga',()=>{
  const leg=kitten().getObjectByName('Hindleg');
  for(let i=0;i<=20;i++){
    const t=i/20;
    stepHind(leg,1,.39+.3*t,.12+1.3*t,.14,.355,.34,-.14,0);
    leg.updateMatrixWorld(true);
    const bottom=leg.localToWorld(leg.getVertexPosition(0,new Vector3()));
    const top=leg.localToWorld(leg.getVertexPosition(21*8,new Vector3()));
    assert.ok(top.sub(bottom).dot(new Vector3(-.035-.3*t,.22-1.3*t,-.28))>0);
    const axis=new Vector3(-.035-.3*t,.22-1.3*t,-.28).normalize();
    assert.ok(new Vector3(0,1,0).applyQuaternion(leg.quaternion).dot(axis)>.999);
  }
});
