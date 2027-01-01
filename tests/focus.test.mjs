import test from 'node:test';
import assert from 'node:assert/strict';
import { focusKey, idle, clock, transition, remaining, planDay, readFocus } from '../src/scripts/focus.mjs';
import { syncJournal } from '../src/scripts/mimi-journal.mjs';

test('timer survives sleep, pause, reload, rest and reset', () => {
  const start = transition(idle, 'start', 45, 1000);
  assert.equal(clock(remaining(start,1001)),'45:00');
  const paused = transition(start, 'toggle', 45, 31000);
  assert.equal(clock(remaining(readFocus(JSON.stringify(paused)), 500000)), '44:30');
  const resumed = transition(paused,'toggle',45,500000);
  assert.equal(remaining(resumed,3170000),0);
  const rest = transition(resumed,'rest',45,3170000);
  assert.equal(clock(remaining(rest,3170000)),'05:00');
  assert.equal(transition(rest,'reset',45,3200000).mode,'idle');
  assert.equal(readFocus('{bad'),idle);
  assert.equal(transition(start,'rest',45,2000),start);
});

test('agenda groups matching start times only, including year boundary', () => {
  const now = new Date(2026,11,31,22);
  const time = new Date(2026,11,31,22,30);
  const entries = [{time},{time},{time, done:true},{time,allDay:true},{time:new Date(2027,0,1,8)}];
  const plan = planDay(entries,now);
  assert.equal(plan.gap,30);
  assert.equal(plan.suggestion,25);
  assert.deepEqual(plan.rows.map(r=>r.clash),[false,true,true]);
  assert.equal(planDay(entries,now,true).rows.length,1);
  assert.equal(planDay(entries,new Date(2026,11,31,22,15)).suggestion,undefined);
});

function device() {
  const m = new Map();
  return {get length(){return m.size}, key:i=>[...m.keys()][i], setItem:(k,v)=>m.set(k,v),getItem:k=>m.get(k)??null};
}

test('two sessions exchange actions, skip outdated offline edits and support old API',async()=>{
  const a=device(), b=device();
  let supported=false, doc;
  const call=async (_,body)=>{
    if(body) {
      assert.ok(supported);
      doc=body.changes[0];
      return {docs:[doc]};
    }
    return {profileV1:true,focusV1:supported,docs:doc?[doc]:[]};
  };
  const s=transition(idle,'start',15,1000);
  a.setItem(focusKey,JSON.stringify(s));
  await syncJournal(call,a,'owner');
  assert.equal(doc,undefined);
  supported=true;
  await syncJournal(call,a,'owner');
  assert.equal(doc.updatedAt,1000);
  await syncJournal(call,b,'owner');
  assert.deepEqual(readFocus(b.getItem(focusKey)),s);
  b.setItem(focusKey,JSON.stringify(transition(s,'toggle',15,2000)));
  await syncJournal(call,b,'owner');
  a.setItem(focusKey,JSON.stringify(transition(s,'reset',15,1500)));
  await syncJournal(call,a,'owner');
  assert.equal(readFocus(a.getItem(focusKey)).paused,true);
  assert.equal(doc.updatedAt,2000);
});
