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
