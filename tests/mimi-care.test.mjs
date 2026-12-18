import test from 'node:test';
import assert from 'node:assert/strict';
import {careMotion} from '../public/mimi-care.js';
import {yarnGame} from '../public/mimi-yarn.js';
import {makeVoice} from '../public/mimi-sound.js';

test('gerakan netral dan sesudah pergantian mode selalu punya sudut valid',()=>{
  const c=careMotion();
  for(let i=0;i<2;i++) {
    const p=c.frame(4,false);
    for(const v of Object.values(p))if(typeof v==='number')assert.ok(Number.isFinite(v));
    assert.equal(p.eating,false);
    assert.equal(p.rinse,0);
    assert.equal(p.rub,0);
    c.offer(5);
    c.wash(5,1,true);
    c.reset();
  }
});

test('satu biskuit, tiga suara kunyah, jilat bibir dan tidak ada suapan ganda',()=>{
  for(const fps of [20,30,60,120]){
    const c=careMotion(), sounds=[];
    const voice={crunch:i=>sounds.push(i)};
    assert.ok(c.offer(0,{x:.3,y:1}));
    assert.equal(c.offer(.25),false);
    let lick=false,low=0;
    for(let i=0;i<=fps*2;i++){
      const p=c.frame(i/fps,false,voice);
      lick ||= p.lick;
      low=Math.max(low,p.eatLean);
      assert.equal(p.origin.x,.3);
      assert.ok(p.biteSize+p.refill<=1);
    }
    assert.ok(lick&&low>.95);
    assert.deepEqual(sounds,[0,1,2]);
    assert.ok(c.offer(2));
    assert.equal(c.frame(2.3,true).eatLean,0);
  }
});

test('busa pecah di sisi usapan dan kibasan hanya setelah busa terakhir',()=>{
  const c=careMotion();
  c.wash(0,0,false);
  assert.ok(c.frame(.22,false).rub>.95);
  assert.equal(c.frame(.52,false).rinse,0);
  c.wash(1,1,true);
  assert.ok(c.frame(1.23,false).rub<-.95);
  assert.ok(c.frame(1.53,false).rinse>.9);
  assert.equal(Math.abs(c.frame(1.53,true).shake),0);
  assert.equal(c.frame(2.5,false).rinse,0);
});

test('benang jatuh ke pelukan, melambat lalu menggelinding tanpa melompat posisi',()=>{
  for(const fps of [30,60,120]){
    const s={catX:0,face:0};
    let score=0,peak=0,held=false;
    const game=yarnGame(s,()=>{},()=>score++);
    game.flick(-1);
    for(let i=0;i<fps*5;i++){
      const last=s.ballX,y=s.ballY;
      game.step(1/fps,1000*i/fps);
      if(held){
        assert.ok(Math.abs(s.ballX-last)<4/fps);
        assert.ok(Math.abs(s.ballY-y)<6/fps);
      }
      held=s.motion==='hug';
      peak=Math.max(peak,s.lift);
    }
    assert.ok(peak>.35);
    assert.equal(score,1);
    assert.equal(s.motion,'rest');
    assert.ok(Math.abs(s.ballY-.32)<1e-5);
  }
});

test('suara aman sebelum interaksi, saat dinonaktifkan dan tanpa Web Audio',()=>{
  const v=makeVoice(null);
  v.step(1);v.land();v.meow();v.wash(0);v.shake();v.crunch(1);v.purr(true);
  v.unlock();v.setEnabled(false);v.pause(true);v.pause(false);
  assert.equal(v.enabled,false);
});

test('kepala naik bertahap bila suapan memotong gerakan mengendus',async()=>{
  const {posture}=await import('../src/game/mimi-posture.mjs');
  const pose=posture();
  const s={catX:0,habit:'supper',habitT:.68,mode:'feed',motion:'rest'};
  for(let n=0;n<40;n++)pose(1/60,s);
  s.habit=null;
  assert.ok(pose(1/60,s).sniff>.75);
  for(let n=0;n<45;n++)pose(1/60,s);
  assert.ok(pose(1/60,s).sniff<.001);
});
