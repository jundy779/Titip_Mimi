import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gardenWalk,spots} from '../public/mimi-garden.js';
import {yarnGame} from '../public/mimi-yarn.js';
import {createLife} from '../public/mimi-life.js';
import {posture} from '../src/game/mimi-posture.mjs';

const kitten=()=>({mode:'play',catX:0,gesture:'idle',face:0,motion:'rest'});
const rates=[30,60,120];

test('ganti menu saat naik, di puncak, atau turun tetap menyelesaikan satu lompatan',()=>{
  for(const fps of rates)for(const when of [.4,.58,.77]){
    const s=kitten(),life=createLife(null),frame=posture();
    let rewards=0;
    const yarn=yarnGame(s,()=>{},()=>rewards++);
    yarn.flick(-1);
    for(let i=1;i<=Math.round(when*120);i++)yarn.step(1/120,1000*i/120);
    const before=[s.catX,s.lift,s.reach];
    assert.ok(s.lift>.15);
    assert.equal(rewards,when<.45?0:1);
    s.mode='feed';
    yarn.reset();
    life.force('supper');
    assert.deepEqual([s.catX,s.lift,s.reach],before);
    assert.ok(yarn.landing);
    let rebound=false,compressed=false,contacts=0;
    for(let i=0;i<fps;i++){
      const height=s.lift;
      if(i===1)yarn.reset();
      yarn.step(1/fps,1000*(when+i/fps));
      life.update(1/fps,s);
      if(yarn.landing)assert.equal(s.habit,null);
      if(height>0 && !s.lift)contacts++;
      if(i===0 && when===.4)assert.ok(s.lift>height);
      assert.ok(Math.abs(s.lift-height)<5.6/fps);
      s.impact=(s.impact||0)*Math.exp(-9/fps);
      const m=frame(1/fps,s);
      compressed ||= m.absorb>.4;
      rebound ||= compressed && m.absorb<-.06;
    }
    assert.equal(contacts,1);
    assert.ok(rebound && !yarn.landing);
    assert.equal(s.habit,'supper');
    assert.equal(rewards,when<.45?0:1);
    assert.equal(s.lift,0);
  }
});

test('lemparan berikutnya menunggu sampai kaki menapak',()=>{
  const s=kitten();
  const yarn=yarnGame(s,()=>{},()=>assert.fail('benang sudah dilepas'));
  yarn.flick(-1);
  for(let i=0;i<48;i++)yarn.step(1/120,i*1000/120);
  yarn.reset();
  yarn.flick(1);
  assert.equal(s.motion,'land');
  for(let i=48;i<106;i++)yarn.step(1/120,i*1000/120);
  assert.equal(s.motion,'stalk');
  assert.equal(s.lift,0);
});

test('tur melewati tiap tempat, tetap di lantai saat tujuan berubah dan bisa dibatalkan',()=>{
  for(const fps of rates){
    const s={...kitten(),mode:'garden'},visited=[];
    const garden=gardenWalk(s,p=>visited.push(p));
    for(const spot of spots){
      garden.tour();
      for(let i=0;i<5*fps && s.roaming;i++){
        const {catX,catZ}=s;
        garden.step(1/fps);
        assert.ok(Math.hypot(catX-s.catX,catZ-s.catZ)<=1.63/fps+.018);
      }
      assert.deepEqual([s.catX,s.catZ],[spot.x,spot.z]);
      assert.ok(!s.running && !s.roaming);
    }
    assert.deepEqual(visited,spots);
    garden.go(90,-90);
    assert.deepEqual(s.goal,{x:2.25,z:-1.72});
    for(let i=0;i<fps;i++)garden.step(1/fps);
    garden.go(-90,90);
    s.gesture='pet';
    garden.step(1/fps);
    assert.ok(!s.roaming && !s.running && !s.goal);
    assert.equal(visited.length,3);
  }
});

test('dari teras ke permainan benang, Mimi tidak bergeser langsung ke batas layar',()=>{
  const s={...kitten(),catX:2.25};
  const yarn=yarnGame(s,()=>{},()=>{});
  yarn.flick(-1);
  yarn.step(1/60,0);
  assert.ok(s.catX>2.24 && s.catX<2.25);
});

test('ritme langkah, kelenturan punggung, tumpuan duduk dan kedutan saat tidur',()=>{
  const s=kitten(),frame=posture();
  function sample(seconds,update=()=>{},still=false){
    return Array.from({length:seconds*60},(_,i)=>{
      update(i);
      return frame(1/60,s,still);
    });
  }
  const rest=sample(5);
  assert.ok(rest.some(m=>m.weight>.3) && rest.some(m=>m.weight<-.3));
  s.habit='wander';
  const walk=sample(2,i=>{s.habitT=i/120;s.catX+=.01});
  assert.ok(walk.some(m=>m.length>1.04) && walk.some(m=>m.length<.97));
  s.habit='dash';
  assert.ok(sample(1,()=>s.catX+=.04).some(m=>Math.abs(m.flex)>.8));
  s.habit='sleep';
  const nap=sample(16);
  assert.ok(nap[150].curl>.98 && nap[560].side>.75 && nap[940].curl>.95);
  for(const key of ['ear','toe'])assert.ok(nap.some(m=>Math.abs(m[key])>.7));
  assert.ok(sample(10,()=>{},true).every(m=>!m.ear && !m.toe && !m.flex));
});
