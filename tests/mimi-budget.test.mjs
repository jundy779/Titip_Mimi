import test from 'node:test';
import assert from 'node:assert/strict';
import {pixelLimit} from '../src/game/mimi-budget.mjs';
import {sharedMood} from '../public/mimi-personal.js';
test('Turunkan resolusi bertahap dan lindungi layar 1x saat cukup cepat',()=>{
  assert.equal(pixelLimit(2,3,60),2);
  assert.equal(pixelLimit(2,3,35),1.5);
  assert.equal(pixelLimit(1.5,2,20),1);
  assert.equal(pixelLimit(1,1,24),1);
  assert.equal(pixelLimit(1.5,1,17),.75);
  assert.equal(pixelLimit(.75,3,12),.75);
});
test('Mood gabungan berubah pada tengah malam WIB dan mengutamakan reaksi baru',()=>{
  const at=Date.parse('2026-12-28T16:00Z');
  const events=['feed','pet','play'].map(kind=>({kind,at}));
  assert.equal(sharedMood(events,at+1800000),'Bahagia');
  assert.equal(sharedMood(events,at+3600000),'');
  assert.equal(sharedMood([...events,{kind:'wash',at:at+1800000}],at+1800100),'Segar');
});
