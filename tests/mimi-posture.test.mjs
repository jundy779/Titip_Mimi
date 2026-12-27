import {test} from 'node:test';
import assert from 'node:assert/strict';
import {posture,stride} from '../src/game/mimi-posture.mjs';
import {createLife,pickHabit} from '../public/mimi-life.js';
import {kitten,reach} from '../src/game/kitten.mjs';
import {Vector3} from 'three';

const state=()=>({gesture:'idle',motion:'rest',catX:0,face:0,mode:'play',ballX:.84});
const daytime = new Date(2026,11,18,12).getTime();
test('langkah menahan telapak di titik tumpu, kaki belakang menyusul dan lari diagonal',()=>{
  const a=stride(.03,1,false,0), b=stride(.24,1,false,0);
  assert.equal(a.lift+b.lift,0);
  assert.ok(Math.abs(a.forward-b.forward-.21*.72)<1e-8);
  assert.notEqual(stride(.52,1,true,0).lift,stride(.52,1,false,0).lift);
  for(const t of [.05,.22,.57,.87]){
    assert.deepEqual(stride(t,-1,false,1),stride(t,1,true,1));
  }
});
test('fase jalan mengikuti jarak pada 30, 60, 120 fps dan berhenti saat melompat',()=>{
  for(const fps of [30,60,120]){
    const frame=posture(), s=state();
    s.habit='wander';s.direction=1;
    let p=frame(0,s);
    for(let i=1;i<=fps;i++){s.catX=.6*i/fps;p=frame(1/fps,s)}
    assert.ok(Math.abs(p.phase-.6/.72)<1e-7);
    assert.ok(p.flat>.99 && p.yaw>1);
    Object.assign(s,{habit:null,motion:'pounce',lift:.67,catX:.71});
    const jump=frame(1/fps,s);
    assert.equal(jump.phase,p.phase);
    assert.equal(jump.leap,1);
  }
});
test('tengkurap, roti, dua posisi tidur dan guling dapat dibatalkan tanpa lompatan pose',()=>{
  for(const [name,key] of [['prone','down'],['loaf','loaf'],['roll','roll'],['sleep','curl'],['side','side']]){
    const frame=posture(), s={...state(),habit:name,habitT:.5};
    let pose;
    for(let i=0;i<90;i++)pose=frame(1/60,s);
    assert.ok(pose[key]>.95);
    s.habit=null;
    assert.ok(frame(1/60,s)[key]>.7);
    for(let i=0;i<90;i++)pose=frame(1/60,s);
    assert.ok(pose.down<.005 && pose[key]<.005);
  }
  assert.equal(posture()(.1,{...state(),habit:'roll',habitT:.53},true).roll,0);
});
test('lari berbalik arah, diam saat disentuh dan tidak dimulai di mode perawatan',()=>{
  const life=createLife(null,daytime),s=state();
  life.force('dash');
  let left=false,right=false;
  for(let i=0;i<65;i++){
    life.update(.02,s,daytime);
    left ||= s.direction<0;right ||= s.direction>0;
    assert.ok(Math.abs(s.catX)<=1);
  }
  assert.ok(left && right);
  life.poke(daytime);
  life.update(.02,s,daytime);
  assert.equal(s.running,false);
  for(let i=0;i<100;i++){
    assert.ok(!['dash','wander'].includes(pickHabit('semangat',{random:()=>i/100})));
  }
});
test('tidur miring bisa dibangunkan dan bangun alami diikuti menguap dan menggeliat',()=>{
  const s=state(),life=createLife(null,daytime);
  life.force('side');
  assert.equal(life.poke(daytime),'wake');
  life.force('side');
  const seen=new Set();
  for(let i=0;i<380;i++){life.update(.1,s,daytime);seen.add(s.habit)}
  assert.ok(seen.has('yawn') && seen.has('stretch'));
});
test('tulang kaki belakang mengikuti pinggul dan telapak tanpa terlepas',()=>{
  const leg=kitten().getObjectByName('Foreleg');
  const root={x:.28,y:.74,z:-.48};
  for(let i=0;i<=50;i++){
    const f=stride(i/50,1,true,1);
    reach(leg,1,.24,.15+f.lift,-.5+f.forward,0,0,root,true);
    leg.updateMatrixWorld(true);
    const origin=leg.skeleton.bones[0].getWorldPosition(new Vector3());
    assert.ok(origin.distanceTo(new Vector3(root.x,root.y,root.z))<1e-6);
  }
});

test('naik sofa, mendarat, tertidur dan turun saat terbangun',()=>{
  const s=state(), life=createLife(null,daytime), frame=posture();
  life.force('perch');
  let height=0, pose;
  for(let k=0;k<360;k++){
    life.update(1/60,s,daytime);
    pose=frame(1/60,s);
    height=Math.max(height,s.bound);
    assert.ok(Object.values(pose).every(Number.isFinite));
  }
  assert.ok(height>.99 && pose.seat>.99 && pose.curl>.99);
  assert.equal(s.catX,0);
  assert.equal(life.poke(daytime),'wake');
  for(let k=0;k<100;k++){
    life.update(1/60,s,daytime);
    pose=frame(1/60,s);
  }
  assert.ok(!s.doze && pose.seat<.001 && pose.curl<.01);
});

test('mengikuti kursor berhenti saat makan dan tidak mengganggu tidur',()=>{
  const life=createLife(null,daytime), s=state();
  life.follow(.9);
  for(let i=0;i<10;i++)life.update(.05,s,daytime);
  assert.ok(s.catX>0 && s.running);
  s.biting=true;
  life.update(.05,s,daytime);
  assert.equal(s.habit,null);
  assert.ok(!s.running);
  life.force('sleep');
  life.follow(-.9);
  assert.equal(life.habit,'sleep');
});

test('lari mengerem sebelum dua putaran dan tiba di tujuan pada 30, 60 dan 120 fps',()=>{
  for(const fps of [30,60,120]){
    const life=createLife(null,daytime,()=>.8), s=state(), frame=posture();
    let x=0,velocity=0,peak=0,yaw=0,turns=0,last=1,banked=false;
    life.force('dash',.95);
    for(let i=0;i<4*fps;i++){
      life.update(1/fps,s,daytime);
      const m=frame(1/fps,s);
      const v=(s.catX-x)*fps;
      assert.ok(Math.abs(v-velocity)*fps<17,'akselerasi saat mengerem');
      assert.ok(Math.abs(m.yaw-yaw)*fps<8.25,'kecepatan putar');
      if(Math.abs(v)>.03 && Math.sign(v)!==last){
        assert.ok(Math.abs(velocity)<.15);
        last=Math.sign(v);turns++;
      }
      banked ||= Math.abs(m.bank)>.5 && m.pivot>.5;
      peak=Math.max(peak,Math.abs(v));
      velocity=v; x=s.catX; yaw=m.yaw;
    }
    assert.equal(turns,2);
    assert.ok(banked && peak>2.63);
    assert.equal(x,.95);
    assert.equal(s.habit,null);
  }
});

test('telapak menggulung lalu menapak dengan kecepatan yang kontinu',()=>{
  for(const run of [0,.5,1]){
    const at=t=>stride(t,1,false,run);
    const h=1e-6;
    for(const t of [.61-.18*run,1]){
      const before=at(t-h),now=at(t),after=at(t+h);
      for(const key of ['forward','lift','roll']){
        const acceleration=(after[key]-2*now[key]+before[key])/(h*h);
        assert.ok(Math.abs(acceleration)<200,key);
      }
    }
    const swing=at(.77);
    assert.ok(swing.lift>0 && swing.roll!==0);
  }
});

test('kepala mendahului pinggul, napas lanjut saat berganti pose',()=>{
  const s=state(),frame=posture(),dt=1/60;
  for(let i=0;i<900;i++)frame(dt,s);
  s.habit='wander';s.direction=1;
  const start=frame(dt,s);
  assert.ok(start.lead>0 && start.loft<start.stand);
  let prev=start;
  for(const habit of ['sleep','sit','dash','side',null]){
    s.habit=habit;
    for(let i=0;i<66;i++){
      const m=frame(dt,s);
      assert.ok(Math.abs(m.breath-prev.breath)<.0022);
      assert.ok(Math.abs(m.down-prev.down)<.08);
      assert.ok(Object.values(m).every(Number.isFinite));
      prev=m;
    }
  }
});

test('berganti mode mendekati tujuan dari posisi terakhir dan bisa dibatalkan',()=>{
  for(const habit of ['supper','center']){
    const life=createLife(null,daytime,()=>.5),s={...state(),catX:.93};
    life.force(habit);
    life.update(1/60,s,daytime);
    assert.equal(s.catX,.93);
    assert.equal(s.direction,-1);
    for(let i=0;i<30;i++)life.update(1/60,s,daytime);
    const x=s.catX;
    assert.ok(x<.93 && x>.09);
    life.poke(daytime);
    life.update(1/60,s,daytime);
    assert.equal(s.catX,x);
    life.force(habit);
    for(let i=0;i<100;i++)life.update(1/60,s,daytime);
    assert.ok(Math.abs(s.catX-(habit==='supper' ? .09 : 0))<1e-6);
  }
});

test('berhenti berlari memindahkan beban ke depan tanpa menggeser fase telapak',()=>{
  for(const fps of [30,60,120]){
    const frame=posture(), s={...state(),habit:'dash',direction:1};
    const dt=1/fps;
    let p=frame(0,s);
    for(let i=1;i<=fps;i++){s.catX=2.5*i*dt;p=frame(dt,s)}
    const phase=p.phase;
    s.habit=null;
    let peak=0;
    for(let i=0;i<fps*2;i++){
      p=frame(dt,s);
      peak=Math.max(peak,p.brake);
      assert.equal(p.phase,phase);
    }
    assert.ok(peak>.3&&peak<.8);
    assert.ok(p.brake<.002);
    assert.equal(frame(dt,s,true).brake,0);
  }
});
