import assert from 'node:assert/strict';
import test from 'node:test';
import {gardenWalk,locations} from '../public/mimi-garden.js';
import {returnGreeting,suggestion} from '../public/mimi-personal.js';
import {surpriseTime} from '../src/scripts/mimi-partner.js';
const now=Date.parse('2026-12-29T11:05:00Z'), hour=3600000;
test('kejutan sesuai tanggal WIB meski zona perangkat berbeda',()=>{
  assert.equal(surpriseTime('2027-01-01','00:05'),'2026-12-31T17:05:00.000Z');
  assert.equal(surpriseTime('2027-02-29','08:45'),null);
  assert.equal(surpriseTime('2027-01-01','24:00'),null);
});
test('sambutan pulang, baru selesai, dan kunjungan panjang tanpa menyalahkan',()=>{
  assert.equal(returnGreeting(0,now),'');
  assert.equal(returnGreeting(now-hour,now,[{kind:'done',at:now}]),'');
  assert.match(returnGreeting(now-4*hour,now,[{kind:'done',at:now-hour}]),/bangga/);
  assert.match(returnGreeting(now-25*hour,now),/ketemu/);
  assert.match(returnGreeting(now-72*hour,now),/kangen/);
  assert.match(returnGreeting(0,now,[],true),/Selamat pulang/);
});
test('saran rutinitas perlu 3 hari berbeda, jam yang sesuai, dan jeda',()=>{
  const play=d=>({kind:'play',at:now-d*24*hour});
  const rows=[play(1),play(2),play(3)];
  assert.equal(suggestion([play(1),play(1),play(2)],now),null);
  assert.equal(suggestion(rows,now)[1],'play');
  assert.equal(suggestion(rows,now+11*hour),null);
  assert.equal(suggestion([play(0),...rows],now),null);
});
test('jalan bebas menapak di tiap lokasi, bisa dihentikan dan tidak memicu kegiatan lain',()=>{
  for(const place of Object.keys(locations)){
    const s={mode:'garden',gesture:'idle',catX:0,motion:'rest'};
    let reached;
    const garden=gardenWalk(s,spot=>reached=spot);
    garden.relocate(place);
    assert.equal(garden.stroll(()=>.9),true);
    assert.ok(s.goal.z>=locations[place].back&&s.goal.z<=1.16);
    const goal={...s.goal};
    for(let i=0;i<480&&s.roaming;i++){
      const x=s.catX,z=s.catZ;
      garden.step(1/60);
      assert.ok(Math.hypot(s.catX-x,s.catZ-z)<.02);
    }
    assert.equal(reached.action,'stroll');
    assert.equal(s.catX,goal.x);
    const path=[.25,.92,.6];
    assert.equal(garden.stroll(()=>path.shift()??.5),true);
    garden.stop();
    assert.equal(s.roaming,false);
    assert.equal(garden.elevated,false);
  }
});
