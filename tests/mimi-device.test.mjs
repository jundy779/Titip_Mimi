import {test} from 'node:test';
import assert from 'node:assert/strict';
import {trial,batteryLabel} from '../public/mimi-device.mjs';

test('uji perangkat memakai frame yang dirender dan tiga sampel terpisah',()=>{
  const frame=trial();
  for(let t=0;t<900000;t+=40){
    const n=frame(t);
    assert.ok(n.remaining>0);
  }
  assert.deepEqual(frame(900000),{fps:'25.0',samples:['25.0','25.0','25.0']});
});
test('sampel bukan salinan FPS rata-rata, jeda panjang membatalkan sesi',()=>{
  const frame=trial();
  for(let t=0;t<900000;t+=100){
    frame(t);
    if(t>=300000&&t<315000)frame(t+50);
  }
  assert.deepEqual(frame(900000).samples,['10.0','20.0','10.0']);
  const stalled=trial();stalled(200);assert.match(stalled(6200).error,/berhenti/);
});
test('baterai tidak diketahui, naik, atau mengisi daya tidak dianggap penghematan',()=>{
  assert.match(batteryLabel(null,null,false),/manual/);
  assert.match(batteryLabel(45,46,false),/naik/);
  assert.match(batteryLabel(50,49,true),/tersambung/);
  assert.match(batteryLabel(71,68,false),/3 poin/);
  assert.match(batteryLabel(68,68,false),/0 poin/);
});
