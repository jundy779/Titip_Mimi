import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { createApp } from '../src/app';
import { loadConfig } from '../src/config';
import { openDatabase } from '../src/db';
import { GoogleVerifier } from '../src/google';

// Catatan harian lintas perangkat. Akun fiktif; "hp" dan "web" adalah dua sesi Iqlima.
const people: Record<string, { sub: string; email: string; emailVerified: boolean; name: string }> = {
  'cred-a': { sub: 'g-111', email: 'iqlima.uji@contoh.id', emailVerified: true, name: 'Iqlima Uji' },
  'cred-b': { sub: 'g-222', email: 'jundy.uji@contoh.id', emailVerified: true, name: 'Jundy Uji' },
};
const google: GoogleVerifier = { async verify(c) { if (!people[c]) throw new Error('x'); return people[c]; } };
let app: INestApplication, http: ReturnType<typeof request>;
const as = (t: string) => ({ Authorization: 'Bearer ' + t });
const login = async (cred: string) => (await http.post('/v1/auth/google').set('X-Mimi', '1').set('X-Mimi-Client', 'token').send({ credential: cred })).body.token as string;
const push = (t: string, changes: unknown[]) => http.post('/v1/journal').set(as(t)).send({ changes });
const win = (at: string, text: string, ref?: string) => ({ kind: 'win', text, at, ...(ref ? { ref } : {}) });

test.beforeEach(async () => {
  const config = loadConfig({ ALLOWED_EMAILS: Object.values(people).map(p => p.email).join(','), STATIC_DIR: '' } as NodeJS.ProcessEnv);
  app = await createApp(config, openDatabase(':memory:'), google, false);
  await app.init();
  http = request(app.getHttpServer());
});
test.afterEach(async () => { await app.close(); });

test('dinding bangga dari dua perangkat digabung, yang dihapus tidak muncul lagi', async () => {
  const hp = await login('cred-a'), web = await login('cred-a');
  await push(hp, [{ key: 'mimi-wins-v1', data: [win('2026-12-01T02:00:00.000Z', 'Presentasi lancar'), win('2026-12-02T02:00:00.000Z', 'Lari pagi')], updatedAt: 1 }]);
  // Web belum tahu isi HP, menambah satu kemenangan sendiri.
  const r = await push(web, [{ key: 'mimi-wins-v1', data: [win('2026-12-03T02:00:00.000Z', 'Laporan beres')], updatedAt: 2 }]);
  assert.deepEqual(r.body.docs[0].data.map((w: any) => w.text), ['Presentasi lancar', 'Lari pagi', 'Laporan beres']);
  // HP menghapus "Lari pagi"; web yang masih menyimpannya mengirim ulang, tetap tidak kembali.
  await push(hp, [{ key: 'mimi-wins-v1', data: [win('2026-12-01T02:00:00.000Z', 'Presentasi lancar')], removed: ['2026-12-02T02:00:00.000Z|win|'], updatedAt: 3 }]);
  const again = await push(web, [{ key: 'mimi-wins-v1', data: [win('2026-12-02T02:00:00.000Z', 'Lari pagi'), win('2026-12-03T02:00:00.000Z', 'Laporan beres')], updatedAt: 4 }]);
  assert.deepEqual(again.body.docs[0].data.map((w: any) => w.text), ['Presentasi lancar', 'Laporan beres']);
  // Kiriman ganda tidak membuat dobel.
  const twice = await push(web, [{ key: 'mimi-wins-v1', data: [win('2026-12-03T02:00:00.000Z', 'Laporan beres')], updatedAt: 5 }]);
  assert.equal(twice.body.docs[0].data.length, 2);
});

test('To-Do harian: perubahan terakhir menang, yang lebih lama dikembalikan isi server', async () => {
  const hp = await login('cred-a'), web = await login('cred-a');
  const key = 'mimi-daily-list:2026-12-05';
  await push(hp, [{ key, data: { Tugasku: [{ id: 'a', title: 'Beli kado', done: false }] }, updatedAt: 2000 }]);
  const old = await push(web, [{ key, data: { Tugasku: [] }, updatedAt: 1000 }]);
  assert.deepEqual(old.body.docs[0].data, { Tugasku: [{ id: 'a', title: 'Beli kado', done: false }] });
  await push(web, [{ key, data: { Tugasku: [{ id: 'a', title: 'Beli kado', done: true }] }, updatedAt: 3000 }]);
  const pulled = (await http.get('/v1/journal').set(as(hp))).body;
  assert.equal(pulled.profileV1, true);
  assert.equal(pulled.docs.find((d: any) => d.key === key).data.Tugasku[0].done, true);
  // Tarik sejak kursor terakhir: tidak ada yang baru.
  assert.deepEqual((await http.get('/v1/journal?since=' + pulled.cursor).set(as(hp))).body.docs, []);
});

test('jurnal hanya milik sendiri dan kunci dibatasi', async () => {
  const iqlima = await login('cred-a'), jundy = await login('cred-b');
  await push(iqlima, [{ key: 'mimi-lega-v1', data: [{ at: '2026-12-05T10:00:00.000Z', text: 'Capek tapi lega' }], updatedAt: 1 }]);
  assert.deepEqual((await http.get('/v1/journal').set(as(jundy))).body.docs, [], 'Jundy tidak melihat catatan lega Iqlima');
  await push(jundy, [{ key: 'mimi-lega-v1', data: [{ at: '2026-12-05T11:00:00.000Z', text: 'punya Jundy' }], updatedAt: 1 }]);
  const mine = (await http.get('/v1/journal').set(as(iqlima))).body.docs.find((d: any) => d.key === 'mimi-lega-v1').data;
  assert.deepEqual(mine.map((e: any) => e.text), ['Capek tapi lega']);
  for (const key of ['titip-mimi-session', 'mimi-iqlima-v1', 'mimi-daily-list:kemarin', '__proto__']) {
    assert.equal((await push(iqlima, [{ key, data: {}, updatedAt: 1 }])).status, 400, key);
  }
  assert.equal((await push(iqlima, [{ key: 'mimi-out-v1', data: { items: ['x'.repeat(210_000)] }, updatedAt: 1 }])).status, 400, 'terlalu besar');
  assert.equal((await push(iqlima, [{ key: 'mimi-wins-v1', data: { bukan: 'daftar' }, updatedAt: 1 }])).status, 400);
  assert.equal((await http.get('/v1/journal')).status, 401);
});

test('Mimi: tiket sekali pakai, replay offline, isolasi akun dan pencabutan sesi', async () => {
  const a = await login('cred-a'), b = await login('cred-b');
  const ticket = (await http.post('/v1/room/ticket').set(as(a)).send({}).expect(200)).body.key;
  const enter = () => http.post('/v1/room/enter').set('X-Mimi','1').send({ticket});
  const {key,owner} = (await enter().expect(200)).body;
  await enter().expect(401);
  const event = {id:'activity-001',kind:'feed',at:12};
  const payload = {owner,since:0,events:[event]};
  const push = () => http.post('/v1/room/mobile').set('X-Mimi','1').send({...payload,key});
  await push().expect(200);
  await push().expect(200);
  const sync = (token:string) => http.post('/v1/room/sync').set(as(token)).send(payload);
  assert.deepEqual((await sync(a).expect(200)).body.events,[event]);
  await sync(b).expect(401);
  await sync(key).expect(401);
  await http.post('/v1/auth/logout').set(as(a)).send({}).expect(204);
  await push().expect(401);
});

test('tema hanya menerima mode terang atau gelap', async () => {
  const token = await login('cred-a');
  const save = (mode: string) => push(token, [{key:'mimi-theme-v1', data:{mode}, updatedAt:1}]);
  assert.equal((await save('dark')).body.docs[0].data.mode, 'dark');
  assert.equal((await save('invalid')).status, 400);
});

test('APK dan web memakai satu album per akun, termasuk setelah kirim ulang dan pembaruan bertahap',async()=>{
  const hp=await login('cred-a'), web=await login('cred-a'), other=await login('cred-b');
  const ticket=(await http.post('/v1/room/ticket').set(as(hp)).send({}).expect(200)).body.key;
  const {owner,key}=(await http.post('/v1/room/enter').set('X-Mimi','1').send({ticket}).expect(200)).body;
  const mobile=(events:unknown[],since=0)=>http.post('/v1/room/mobile').set('X-Mimi','1').send({owner,key,since,events,personal:1});
  const browser=(events:unknown[],since=0)=>http.post('/v1/room/sync').set(as(web)).send({owner,since,events,personal:1});
  const now=Date.now();
  const meal={id:'mobile-feed-01',kind:'feed',at:now};
  const day={id:'anniversary-01',kind:'dayAdd',at:now,seed:{target:'anniversary-01',title:'Hari uji',date:'2026-12-28',annual:true,greeting:'Selamat hari uji!'}};
  const pin={id:'web-favorite-01',kind:'pin',at:now,seed:{target:meal.id,on:true}};
  const first=(await mobile([meal,day]).expect(200)).body;
  await mobile([meal,day]).expect(200);
  const second=(await browser([pin]).expect(200)).body;
  assert.deepEqual(second.events,[meal,day,pin]);
  assert.deepEqual((await mobile([],first.cursor)).body.events,[pin]);
  const legacy=(await http.post('/v1/room/sync').set(as(web)).send({owner,since:0,events:[]}).expect(200)).body;
  assert.deepEqual(legacy.events,[meal]);
  assert.equal(legacy.cursor,second.cursor);
  await http.post('/v1/room/sync').set(as(other)).send({owner,since:0,events:[pin],personal:1}).expect(401);
  await browser([{...meal,id:'rollback-1234'},{...day,id:'wrong-day-123',seed:{...day.seed,date:'2026-02-31'}}]).expect(400);
  assert.deepEqual((await mobile([],second.cursor)).body.events,[]);
  await mobile([{...meal,kind:'read',id:'fake-read-123'}]).expect(400);
  await push(web,[{key:'mimi-birthday-v1',data:{md:'02-29'},updatedAt:now}]).expect(200);
  assert.equal((await mobile([])).body.birthday,'02-29');
  for(const data of [{md:'12-32'},{md:'03-03',waPhone:'dummy'},{md:'02-30'}]){
    await push(web,[{key:'mimi-birthday-v1',data,updatedAt:now}]).expect(400);
  }
  await push(hp,[{key:'mimi-care-settings-v1',data:{water:false},updatedAt:now}]).expect(200);
  await push(hp,[{key:'mimi-care-settings-v1',data:{shown:{}},updatedAt:now}]).expect(400);
  const task={clientId:'agenda-111',title:'Judul privat',note:'Catatan privat',kind:'agenda',updatedAt:now-1000,done:false};
  const change=(token:string,item:unknown)=>http.post('/v1/sync').set(as(token)).send({changes:[item],since:0});
  await change(web,task).expect(200);
  await change(hp,{...task,done:true,updatedAt:now}).expect(200);
  await change(hp,{...task,done:true,updatedAt:now}).expect(200);
  const delta=(await browser([],second.cursor)).body.events;
  assert.equal(delta.length,1);
  assert.equal(delta[0].kind,'done');
  assert.deepEqual(Object.keys(delta[0]).sort(),['at','id','kind']);
});

test('lebih dari 250 aktivitas dari web dan HP tidak dilewatkan atau digandakan',async()=>{
  const token=await login('cred-a');
  const ticket=(await http.post('/v1/room/ticket').set(as(token)).send({})).body.key;
  const {owner,key}=(await http.post('/v1/room/enter').set('X-Mimi','1').send({ticket})).body;
  const payload={owner,personal:1,since:0,events:[]};
  for (let i=0;i<6;i++) {
    const events=Array.from({length:50},(_,j)=>({kind:'pet',id:'activity-batch-'+(i*50+j),at:i*50+j}));
    await http.post('/v1/room/sync').set(as(token)).send({...payload,events}).expect(200);
  }
  const pull=(since:number)=>http.post('/v1/room/mobile').set('X-Mimi','1').send({...payload,key,since});
  const first=(await pull(0)).body,last=(await pull(first.cursor)).body;
  assert.ok(first.more&&!last.more);
  assert.equal(new Set([...first.events,...last.events].map(e=>e.id)).size,300);
});

test('Jaga Diri dari APK memperbarui pengingat web dan mempertahankan pilihan saluran', async () => {
  const web=await login('cred-a'), hp=await login('cred-a');
  await http.post('/v1/push/options').set(as(web)).send({via:'hp'}).expect(200);
  await push(hp,[{key:'mimi-care-settings-v1',data:{water:false,meal:true,rest:false,sleep:true},updatedAt:200}]).expect(200);
  const status=async()=> (await http.get('/v1/push').set(as(web)).expect(200)).body;
  assert.deepEqual((await status()).care,{water:false,meal:true,rest:false,sleep:true});
  await http.post('/v1/push/care').set(as(web)).send({water:true}).expect(200);
  await push(web,[{key:'mimi-care-settings-v1',data:{water:true},updatedAt:100}]).expect(200);
  const result=await status();
  assert.equal(result.care.water,false);
  assert.equal(result.via,'hp');
  assert.equal(result.devices,0);
});

test('cadangan per akun, konflik pratinjau, pemulihan melalui delta tanpa menimpa data baru', async ()=>{
  const a=await login('cred-a'),b=await login('cred-b');
  const get=async(t:string)=>(await http.get('/v1/recovery').set(as(t)).expect(200)).body;
  const act=(t:string,action:string,meta:object)=>http.post('/v1/recovery').set(as(t)).send({...meta,action});
  const sync=async(changes:object[],since=0)=>(await http.post('/v1/sync').set(as(a)).send({changes,since}).expect(200)).body;
  await http.get('/v1/recovery').expect(401);
  const status=(await http.get('/v1/status').expect(200)).body;
  assert.equal(status.profileV1,true);
  assert.deepEqual(Object.keys(status).sort(),['profileV1','recovery','revision','roomPersonal']);
  const seed={clientId:'sample-agenda',kind:'agenda',title:'Agenda A',note:'Privat',time:'',done:false,updatedAt:100};
  const note={...seed,kind:'note',clientId:'sample-note',title:'Catatan'};
  await sync([seed,note,{...seed,clientId:'external-1',source:'calendar'}]);
  const saved=(await act(a,'save',await get(a)).expect(200)).body;
  assert.equal(saved.count,2);
  assert.ok(!JSON.stringify(saved).includes('Privat'));
  assert.equal((await get(b)).count,0);
  await act(b,'restore',saved).expect(409);
  const {cursor}=await sync([{...seed,deleted:true,updatedAt:200},{...note,title:'Baru',updatedAt:200}]);
  await act(a,'restore',saved).expect(409);
  const preview=await get(a);
  assert.equal(preview.missing,1);
  assert.equal((await act(a,'restore',preview).expect(200)).body.restored,1);
  await act(a,'restore',preview).expect(409);
  const delta=await sync([],cursor);
  assert.deepEqual(delta.items.map((x:any)=>x.title),['Agenda A']);
  assert.equal((await sync([])).items.find((x:any)=>x.clientId===note.clientId).title,'Baru');
  await act(a,'remove',await get(a)).expect(200);
  assert.equal((await get(a)).id,null);
  assert.equal((await sync([])).items.length,3);
});

test('waktu berkunjung mengikuti akun web dan APK tanpa menambah kenangan palsu',async()=>{
  const a=await login('cred-a'), b=await login('cred-b');
  const open=async(token:string)=>{
    const {key:ticket}= (await http.post('/v1/room/ticket').set(as(token)).send({}).expect(200)).body;
    return (await http.post('/v1/room/enter').set('X-Mimi','1').send({ticket}).expect(200)).body;
  };
  const {key,owner}=await open(a), second=await open(b);
  const payload={owner,since:0,events:[],personal:1,entering:true,entryId:'visit-test-web'};
  const first=await http.post('/v1/room/sync').set(as(a)).send(payload).expect(200);
  assert.equal(first.body.previousVisit,0);
  const repeat=await http.post('/v1/room/sync').set(as(a)).send(payload).expect(200);
  assert.equal(repeat.body.previousVisit,0);
  const poll=await http.post('/v1/room/sync').set(as(a)).send({...payload,entering:false}).expect(200);
  assert.equal(poll.body.previousVisit,undefined);
  const mobile=await http.post('/v1/room/mobile').set('X-Mimi','1').send({...payload,key,entryId:'visit-test-mobile'}).expect(200);
  assert.ok(mobile.body.previousVisit>0);
  const again=await http.post('/v1/room/mobile').set('X-Mimi','1').send({...payload,key,entryId:'visit-test-mobile'}).expect(200);
  assert.equal(again.body.previousVisit,mobile.body.previousVisit);
  assert.deepEqual(mobile.body.events,[]);
  const other=await http.post('/v1/room/sync').set(as(b)).send({...payload,owner:second.owner}).expect(200);
  assert.equal(other.body.previousVisit,0);
});

test('timer fokus milik satu akun, aksi lama tidak membatalkan jeda', async () => {
  const phone = await login('cred-a'), web = await login('cred-a'), other = await login('cred-b');
  const key = 'mimi-focus-v1';
  const start = {mode:'focus', minutes:45, at:100, left:2700000, paused:false};
  const pause = {...start, at:101, left:2699999, paused:true};
  const send = (token:string, data:typeof start) => push(token,[{key,data,updatedAt:data.at}]);
  assert.equal((await send(web, start)).status,200);
  const res = (await http.get('/v1/journal').set(as(phone))).body;
  assert.equal(res.focusV1,true);
  assert.deepEqual(res.docs[0].data,start);
  await send(phone,pause);
  assert.deepEqual((await send(web,start)).body.docs[0].data,pause);
  assert.equal((await send(phone,{...pause,left:2700001})).status,400);
  assert.equal((await send(phone,{...pause,mode:'rest'})).status,400);
  assert.deepEqual((await http.get('/v1/journal').set(as(other))).body.docs,[]);
});

test('tempat pribadi dibulatkan dan penghapusan menang atas salinan lama', async () => {
  const hp = await login('cred-a'), web = await login('cred-a'), other = await login('cred-b');
  const pin = {name:'Rumah', lat:-6111, lng:106123};
  const change = (at:number, pins:unknown[]) => ({key:'mimi-places-v1', data:{at,pins}, updatedAt:at});
  await push(hp,[change(1,[pin])]).expect(200);
  const pull = (token:string) => http.get('/v1/journal?since=0').set(as(token));
  const got = (await pull(web)).body;
  assert.equal(got.placesV1,true);
  assert.deepEqual(got.docs[0].data.pins,[pin]);
  assert.deepEqual((await pull(other)).body.docs,[]);
  for (const pins of [[{...pin,lat:1.123}], [{...pin,lng:180001}], [pin,pin], [{...pin,trace:[]}], Array(13).fill(pin)]) {
    await push(web,[change(2,pins)]).expect(400);
  }
  await push(web,[change(3,[])]).expect(200);
  assert.deepEqual((await push(hp,[change(2,[pin])])).body.docs[0].data.pins,[]);
});
