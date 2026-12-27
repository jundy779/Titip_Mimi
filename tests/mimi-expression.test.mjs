import test from 'node:test';
import assert from 'node:assert/strict';
import { spring, expressions } from '../src/game/mimi-expression.mjs';

const idle = { mode:'play', motion:'rest', gait:0, lookX:0, lookY:0 };
test('pegas mencapai posisi yang sama pada 30, 60 dan 120 fps', () => {
  for (const fps of [30,60,120]) {
    const move = spring();
    let result;
    for (let i=0;i<fps/2;i++) result=move(1,8,1/fps);
    assert.ok(Math.abs(result-(1-5*Math.exp(-4)))<1e-10);
  }
});
test('mata mendahului kepala, lalu benang bergerak mengambil perhatian', () => {
  const e=expressions(()=>.2);
  e.notice(0,1,.3);
  const p=e.frame(.05,.05,idle,false,0);
  assert.ok(p.gx>p.hx && p.hx>0);
  const hunt={...idle,motion:'stalk',lookX:-1};
  assert.ok(e.frame(.15,.1,hunt,false,0).gx<0);
});
test('elusan mereda perlahan dan gerakan tambahan mengikuti preferensi pengguna', () => {
  const e=expressions(()=>.2);
  e.notice(0,1,1);
  const p=e.frame(.1,.1,{...idle,petted:true},true,0);
  const release=e.frame(.12,.02,idle,true,0);
  assert.ok(Math.abs(release.pet-p.pet)<.12);
  e.frame(.22,.1,idle,true,0);
  const q=e.frame(.32,.1,idle,true,0);
  assert.ok(q.pet>0 && q.pet<p.pet);
  assert.equal(q.gx,0);
  assert.equal(q.bow,0);
});

import { contact } from '../src/game/mimi-expression.mjs';
test('sentuhan relatif kepala membedakan hidung, dagu, ubun-ubun, pipi dan telinga', () => {
  assert.equal(contact(0,-.065).zone,'nose');
  assert.equal(contact(.08,-.39).zone,'chin');
  assert.equal(contact(.1,.5).zone,'crown');
  assert.deepEqual(contact(-.54,0),{zone:'cheek',side:-1});
  assert.deepEqual(contact(.52,.65),{zone:'ear',side:1});
  assert.equal(contact(1,1),null);
});
test('Mimi meraih kursor cepat, tidak saat benang aktif atau gerakan dikurangi', () => {
  const e=expressions(()=>.2);
  e.notice(0,-.3,0,true);
  e.notice(.06,.3,0,true);
  const s={...idle,gesture:'idle'};
  assert.ok(e.frame(.3,.03,s,false,0).paw>.95);
  assert.equal(e.frame(.3,.03,{...s,motion:'stalk'},false,0).paw,0);
  assert.equal(e.frame(.3,.03,s,true,0).paw,0);
  assert.equal(e.frame(1,.03,s,false,0).paw,0);
});
test('sentuh hidung lalu usap dagu dan lepaskan', () => {
  const e=expressions(()=>.2);
  e.boop(0);
  assert.ok(e.frame(.19,.1,idle,false,0).boop>.99);
  const p=e.frame(.5,.1,{...idle,contact:contact(0,-.4)},false,0);
  assert.ok(p.boop<.001 && p.liftChin>.4);
  assert.ok(e.frame(.6,.1,idle,false,0).liftChin<p.liftChin);
});

test('Mimi meremas bergantian saat dielus dan berhenti ketika bergerak', () => {
  const rig = expressions(() => .5);
  const pet = {...idle, petted:true, gesture:'pet'};
  const samples = Array.from({length:120}, (_,i)=>rig.frame(i/60,1/60,pet,false,0).shift);
  assert.ok(Math.max(...samples)>.8 && Math.min(...samples)<-.8);
  for (const override of [{gait:1},{gesture:'highfive'},{biting:true},{habit:'sleep'}])
    assert.equal(rig.frame(2,1/60,{...pet,...override},false,0).knead,0);
  assert.equal(rig.frame(2,1/60,pet,true,0).knead,0);
});

test('sisa transisi lari dan tidur tidak menghalangi elusan', () => {
  const rig = expressions();
  const state = {...idle, gait:.001, petted:true, gesture:'pet'};
  for(let i=0;i<60;i++) rig.frame(i/60,1/60,state,false,.002);
  assert.ok(rig.frame(1,1/60,state,false,.002).knead>.9);
});

test('telinga terdekat mendahului leher dan rileks ketika perhatian beralih',()=>{
  for(const direction of [-1,1]){
    const e=expressions(()=>.5);
    e.notice(0,direction,.1);
    const p=e.frame(.05,.05,idle,false,0);
    const near=direction<0?p.swivelL:p.swivelR;
    const far=direction<0?p.swivelR:p.swivelL;
    assert.ok(direction*near>direction*far && direction*far>0);
    assert.ok(Math.abs(near)>.34*Math.abs(p.hx));
    const still=e.frame(.1,.05,idle,true,0);
    assert.equal(still.swivelL,0);
    assert.equal(still.swivelR,0);
    const asleep=e.frame(.7,.6,idle,false,1);
    assert.ok(Math.abs(asleep.swivelL)+Math.abs(asleep.swivelR)<.001);
  }
});

test('elusan lama membuka mata pelan, sentuhan singkat dan kejar benang tidak tertunda',()=>{
  for(const fps of [30,60,120]){
    const e=expressions(()=>.5), pet={...idle,petted:true};
    const dt=1/fps;
    for(let i=0;i<fps/2;i++)e.frame(i*dt,dt,pet,false,0);
    assert.equal(e.frame(.5,dt,idle,false,0).lid,0);
    const mid=e.frame(.825,dt,idle,false,0);
    assert.ok(Math.abs(mid.lid-.5)<.01);
    assert.equal(e.frame(.9,dt,{...idle,motion:'stalk'},false,0).lid,1);
    e.frame(1,dt,pet,false,0);
    assert.equal(e.frame(1.05,dt,idle,false,0).lid,1);
  }
});
