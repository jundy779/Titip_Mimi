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
