import test from 'node:test';
import assert from 'node:assert/strict';
import {blank,advance} from '../public/mimi-progress.js';
const action=(s,kind,at)=>advance(s,{kind,at});
test('makan tiga kali, mandi, dan bermain menghasilkan status serta hati yang sama',()=>{
  const s=blank();
  for(const kind of ['feed','feed','feed','wash','play','chat','pet','peek','highfive']) action(s,kind,10000000+s.recent.length);
  assert.equal(s.hearts,6);
  assert.equal(s.care.bites,3);
  assert.equal(s.care.washed,10000003);
  assert.equal(s.life.counts.play,3);
  assert.equal(s.life.lastFed,10000002);
  assert.equal(s.recent.length,9);
  action(s,'feed',14000000);
  assert.equal(s.care.bites,1);
});
test('preferensi offline lama tidak menimpa pilihan lebih baru',()=>{
  const s=blank();
  action(s,'soundOff',300);action(s,'dark',301);
  action(s,'soundOn',200);action(s,'light',201);
  assert.equal(s.sound,false);assert.equal(s.theme,'dark');
  assert.equal(s.hearts,0);
});
test('impor ulang tidak menggandakan hati atau mengganti perawatan terbaru',()=>{
  const s=blank();
  const event={kind:'import',at:10,seed:{hearts:7,care:{washed:20,lastMeal:30,bites:2}}};
  advance(s,event);action(s,'wash',60);advance(s,event);
  assert.equal(s.hearts,8);assert.equal(s.care.washed,60);
  for(let i=0;i<21;i++)action(s,'pet',100+i);
  assert.equal(s.recent.length,20);
});

test('perangkat offline memutar ulang antrean tanpa menggandakan hati setelah respons hilang', async t=>{
  const {connectRoom}=await import('../public/mimi-progress.js');
  const storage={
    'mimi-spaces-v1':JSON.stringify({active:'uji'}),
    getItem(k){return this[k]??null;},setItem(k,v){this[k]=v;},removeItem(k){delete this[k];}
  };
  const handlers={},server=new Map(),status={};
  let online=false,drop=true,latest;
  const globals={
    location:{hash:'',search:''}, localStorage:storage,
    document:{getElementById:()=>status,addEventListener(){}},
    addEventListener:(k,f)=>{handlers[k]=f;},setInterval:()=>0,
    fetch:async(_,opts)=>{
      if(!online)throw Error('offline');
      const {events,since}=JSON.parse(opts.body);
      for(const e of events)server.set(e.id,e);
      if(drop){drop=false;throw Error('lost');}
      return Response.json({owner:'uji',events:[...server.values()].slice(since),cursor:server.size});
    }
  };
  for(const [k,value] of Object.entries(globals)){
    const old=Object.getOwnPropertyDescriptor(globalThis,k);
    Object.defineProperty(globalThis,k,{value,configurable:true});
    t.after(()=>{if(old)Object.defineProperty(globalThis,k,old);else delete globalThis[k];});
  }
  const room=await connectRoom();
  room.start(data=>{latest=data;});
  await new Promise(r=>setImmediate(r));
  room.record('feed');
  await new Promise(r=>setTimeout(r,300));
  assert.equal(room.view().hearts,1);
  server.set('another-device',{kind:'wash',at:Date.now(),id:'another-device'});
  online=true;
  await handlers.online();
  assert.equal(server.size,2);
  await handlers.online();
  assert.equal(latest.hearts,2);
  assert.equal(server.size,2);
  assert.equal(Object.keys(storage).filter(k=>k.includes(':pending:')).length,0);
});
