import test from 'node:test';
import assert from 'node:assert/strict';
import { forecast, weatherUrl, metres, proximity, nearbyAgenda } from '../src/scripts/sekitar.mjs';
import { syncJournal } from '../src/scripts/mimi-journal.mjs';
const pins = [{name:'Rumah',lat:0,lng:0}];
const fix = (lat,accuracy=12) => ({lat,lng:0,accuracy});
test('sambutan hanya ketika kembali dari luar zona dan cukup akurat',()=>{
  assert.ok(Math.abs(metres(fix(.001),pins[0])-111)<1);
  assert.equal(proximity(fix(0),pins,null).welcome,false);
  const away=proximity(fix(.01),pins,null).away;
  assert.ok(away);
  assert.equal(proximity(fix(.003),pins,away).away,away);
  assert.equal(proximity(fix(0,300),pins,away).welcome,false);
  const back=proximity(fix(.001),pins,away);
  assert.equal(back.welcome,true);
  assert.equal(proximity(fix(0),pins,back.away).welcome,false);
  assert.equal(proximity(fix(0),[{...pins[0],lat:1}],away).welcome,false);
});
test('hanya agenda aktif hari ini dengan tempat yang sama',()=>{
  const row={place:' Rumah ',kind:'agenda',time:'2027-01-02T08:00'};
  const items=[row,{...row,done:true},{...row,snoozeUntil:999},{...row,time:'2027-01-03'},{...row,kind:'account'},{...row,place:'Rumah lain'}];
  assert.deepEqual(nearbyAgenda(items,new Set(['rumah']),'2027-01-02',10),[row]);
});
test('prakiraan empat jam, ambang 60% dan pembulatan koordinat',()=>{
  const sample=(weather_code,n)=>forecast({current:{weather_code},hourly:{precipitation_probability:[0,2,4,n,100]}});
  assert.deepEqual(sample(1,59),{sky:'clear',wet:false});
  assert.deepEqual(sample(3,60),{sky:'cloud',wet:true});
  assert.deepEqual(sample(95,0),{sky:'rain',wet:true});
  assert.throws(()=>sample(null,0));
  const url=new URL(weatherUrl({lat:-6.32198,lng:106.88889}));
  assert.equal(url.searchParams.get('latitude'),'-6.3');
  assert.equal(url.searchParams.get('longitude'),'106.9');
});
test('jurnal menyinkronkan titik, menyimpan persetujuan di perangkat dan menangani server lama',async()=>{
  const key='mimi-places-v1', data={at:120,pins};
  const map=new Map([[key,JSON.stringify(data)],['mimi-nearby-local','{"home":true}'],['mimi-away','0,0']]);
  const store={get length(){return map.size},key:i=>[...map.keys()][i],getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
  let pending=false, sent=false;
  await syncJournal(async(_,body)=>{assert.equal(body,undefined);return {docs:[]}},store,'q',121,()=>pending=true);
  assert.equal(pending,true);
  await syncJournal(async(_,body)=>{
    if (!body) return {placesV1:true,docs:[]};
    sent=true;
    assert.deepEqual(body.changes,[{key,data,updatedAt:120}]);
    return {docs:body.changes};
  },store,'q',124);
  assert.equal(sent,true);
  await syncJournal(async()=>({placesV1:true,docs:[{key,data:{at:150,pins:[]}}]}),store,'q',152);
  assert.deepEqual(JSON.parse(map.get(key)).pins,[]);
});
