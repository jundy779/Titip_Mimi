import test from 'node:test';
import assert from 'node:assert/strict';
import {advance,blank} from '../public/mimi-progress.js';
import {due,routine,sharedMood,stamp} from '../public/mimi-personal.js';

test('perubahan dan penghapusan lintas perangkat tidak mengubah hati atau membangkitkan tanggal yang dihapus',()=>{
  const web=blank(),hp=blank();
  const id='moment-00123',day='special-00123';
  const events=[
    {kind:'feed',id,at:1000},
    {kind:'pin',id:'pin-01',seed:{target:id,on:true},at:2000},
    {kind:'dayAdd',id:day,seed:{target:day,title:'Pertama'},at:3000},
    {kind:'dayEdit',id:'edit-01',seed:{target:day,title:'Kedua'},at:4000},
    {kind:'dayRemove',id:'remove-01',seed:{target:day},at:5000},
    {kind:'dayEdit',id:'late-01',seed:{target:day,title:'Offline'},at:3500}
  ];
  for(const e of events)advance(web,e);
  for(const e of events.slice(0,4))advance(hp,e);
  assert.equal(hp.days[0].title,'Kedua');
  for(const e of events.slice(4))advance(hp,e);
  assert.deepEqual(web,hp);
  assert.deepEqual(hp.days,[]);
  assert.equal(hp.album[0].pin,true);
  assert.equal(hp.hearts,1);
  assert.equal(hp.life.lastSeen,1000);
});

test('bintang tetap ada setelah 500 interaksi lain dan bisa dilepas dari web',()=>{
  const s=blank();
  advance(s,{kind:'chat',at:1,id:'old'});
  advance(s,{kind:'pin',seed:{target:'old',on:true}});
  for(let i=0;i<501;i++)advance(s,{id:'new'+i,at:10+i,kind:'pet'});
  assert.equal(s.album.length,501);
  assert.equal(s.album.at(-1).id,'old');
  advance(s,{kind:'pin',seed:{target:'old',on:false}});
  assert.equal(s.album.length,500);
});

test('kebiasaan berdasarkan hari WIB, bukan jumlah ketukan dalam sekali kunjungan',()=>{
  const now=Date.parse('2026-12-28T00:10:00+07:00');
  const pet=days=>({at:now-days*86400000,kind:'pet'});
  assert.equal(stamp(now).date,'2026-12-28');
  assert.equal(routine([pet(0),pet(0),pet(1),pet(28)],now),'');
  assert.match(routine([pet(0),pet(1),pet(27)],now),/3 hari/);
  assert.equal(sharedMood([pet(1),{kind:'done',at:now-500}],now),'Ikut bangga');
  assert.equal(sharedMood([{kind:'read',at:now-900000}],now),'');
  assert.equal(due({date:'2024-02-29',annual:true},'2026-02-28'),true);
  assert.equal(due({date:'2027-12-28',annual:true},'2026-12-28'),false);
});

test('cache sebelumnya tanpa ID dibangun ulang dari akun, antrean lama tidak hilang',async t=>{
  const {connectRoom}=await import('../public/mimi-progress.js');
  const pending={id:'test-pending-1',kind:'wash',at:20};
  const storage={
    'mimi-spaces-v1':JSON.stringify({active:'uji'}),
    'room-v2:uji:pending:test-pending-1':JSON.stringify(pending),
    'room-v2:uji:cache':JSON.stringify({cursor:99,state:{hearts:150}}),
    getItem(k){return this[k]??null},setItem(k,v){this[k]=v},removeItem(k){delete this[k]}
  };
  const status={},seen=[];
  const globals={
    location:{hash:'',search:''},localStorage:storage,addEventListener(){},setInterval(){},
    document:{getElementById:()=>status,addEventListener(){}},
    fetch:async(_,opts)=>{
      const req=JSON.parse(opts.body);seen.push(req);
      return Response.json({owner:'uji',personal:1,events:[{id:'test-remote-1',kind:'feed',at:12},...req.events],cursor:101});
    }
  };
  for(const [k,value] of Object.entries(globals)){
    const old=Object.getOwnPropertyDescriptor(globalThis,k);
    Object.defineProperty(globalThis,k,{value,configurable:true});
    t.after(()=>{if(old)Object.defineProperty(globalThis,k,old);else delete globalThis[k]});
  }
  const room=await connectRoom();await room.sync();
  assert.equal(seen[0].since,0);
  assert.equal(seen[0].personal,1);
  assert.deepEqual(seen[0].events,[pending]);
  assert.equal(room.view().hearts,2);
  assert.deepEqual(room.view().album.map(x=>x.id),['test-pending-1','test-remote-1']);
  assert.equal(storage['room-v2:uji:pending:test-pending-1'],undefined);
});
