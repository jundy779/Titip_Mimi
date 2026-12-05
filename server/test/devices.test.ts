import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { createApp } from '../src/app';
import { loadConfig } from '../src/config';
import { openDatabase, Db } from '../src/db';
import { GoogleVerifier } from '../src/google';
import { agentOf, maskIp } from '../src/sessions';
import { cleanDevice, Devices } from '../src/devices';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TelegramApi } from '../src/telegram/api';

// Perangkat dan riwayat masuk. Akun fiktif; Iqlima masuk dari dua perangkat, Jundy dari satu.
const people: Record<string, { sub: string; email: string; emailVerified: boolean; name: string }> = {
  'cred-a': { sub: 'g-111', email: 'iqlima.uji@contoh.id', emailVerified: true, name: 'Iqlima Uji' },
  'cred-b': { sub: 'g-222', email: 'jundy.uji@contoh.id', emailVerified: true, name: 'Jundy Uji' },
};
const google: GoogleVerifier = { async verify(c) { if (!people[c]) throw new Error('x'); return people[c]; } };
const sent: { method: string; params: any }[] = [];
const telegram: TelegramApi = { async call(method, params = {}) { sent.push({ method, params }); return { message_id: 1 } as any; }, async download() { throw new Error('no'); }, async upload() { throw new Error('no'); } };
const HP = 'Dart/3.5 (dart:io)';
const LAPTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

let ctx: { app: INestApplication; db: Db; http: ReturnType<typeof request>; ids: Record<string, string> };
const as = (t: string) => ({ Authorization: 'Bearer ' + t });
async function login(cred: string, ua: string) {
  const r = await ctx.http.post('/v1/auth/google').set('X-Mimi', '1').set('X-Mimi-Client', 'token').set('User-Agent', ua).send({ credential: cred });
  ctx.ids[cred] = r.body.user.id;
  return r.body.token as string;
}
test.beforeEach(async () => {
  sent.length = 0;
  const config = loadConfig({ ALLOWED_EMAILS: Object.values(people).map(p => p.email).join(','), STATIC_DIR: '', TELEGRAM_BOT_TOKEN: '1:uji', TELEGRAM_BOT_USERNAME: 'MimiUjiBot' } as NodeJS.ProcessEnv);
  const db = openDatabase(':memory:');
  const app = await createApp(config, db, google, false, telegram);
  await app.init();
  ctx = { app, db, http: request(app.getHttpServer()), ids: {} };
});
test.afterEach(async () => { await ctx.app.close(); });

const samsung = { kind: 'android', brand: 'samsung', model: 'SM-A546E', name: 'Galaxy A54 Iqlima', os: 'Android', osVersion: '14', app: 'Ruang Iqlima', appVersion: '0.1.0 (2095)', ramMb: 7820, storageGb: 128, screen: '1080x2340', cpu: 'arm64-v8a' };

test('IP disamarkan dan User-Agent diringkas sebelum disimpan', () => {
  assert.equal(maskIp('103.10.20.30'), '103.10.20.x');
  assert.equal(maskIp('::ffff:36.70.1.2'), '36.70.1.x');
  assert.equal(maskIp('2001:db8:85a3:0:0:8a2e:370:7334'), '2001:db8:85a3:…');
  assert.equal(maskIp(undefined), '');
  assert.equal(agentOf(LAPTOP), 'Chrome di Windows');
  assert.equal(agentOf(HP), 'Aplikasi HP');
  assert.equal(agentOf('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 SamsungBrowser/25.0 Chrome/121 Mobile Safari/537.36'), 'Samsung Internet di Android');
  assert.deepEqual(cleanDevice({ kind: 'kulkas', brand: '  samsung  ', ramMb: -1, screen: '<b>', extra: 'x', model: 'A'.repeat(100) }), { brand: 'samsung', model: 'A'.repeat(60) });
});

test('daftar perangkat: data HP, lokasi sekali saat masuk, dan hanya milik sendiri', async () => {
  const hp = await login('cred-a', HP);
  const laptop = await login('cred-a', LAPTOP);
  const jundy = await login('cred-b', HP);

  const d = await ctx.http.post('/v1/devices/current').set(as(hp)).send({ device: samsung, location: { lat: -6.4025123456, lng: 106.7942, accuracy: 18, place: 'Depok, Jawa Barat' } });
  assert.equal(d.status, 200, JSON.stringify(d.body));
  assert.equal(d.body.located, true);
  // Lokasi tidak bisa ditimpa: hanya saat masuk.
  const again = await ctx.http.post('/v1/devices/current').set(as(hp)).send({ device: samsung, location: { lat: 1, lng: 1 } });
  assert.equal(again.body.located, false);

  const list = (await ctx.http.get('/v1/devices').set(as(laptop))).body.devices;
  assert.equal(list.length, 2);
  assert.equal(list[0].current, true, 'perangkat yang sedang dipakai di urutan pertama');
  assert.equal(list[0].agent, 'Chrome di Windows');
  const phone = list.find((x: any) => !x.current);
  assert.equal(phone.device.model, 'SM-A546E');
  assert.equal(phone.device.ramMb, 7820);
  assert.equal(phone.method, 'google');
  assert.deepEqual(phone.location, { lat: -6.40251, lng: 106.7942, accuracy: 18, place: 'Depok, Jawa Barat' });
  assert.equal(phone.ip.endsWith('.x') || phone.ip.endsWith(':…') || phone.ip === '', true);
  assert.equal(JSON.stringify(list).includes(hp), false, 'token tidak pernah keluar di daftar');

  // Jundy tidak melihat perangkat Iqlima dan tidak bisa mengeluarkannya.
  const his = (await ctx.http.get('/v1/devices').set(as(jundy))).body.devices;
  assert.equal(his.length, 1);
  assert.equal((await ctx.http.post(`/v1/devices/${phone.id}/sign-out`).set(as(jundy))).status, 404);
  assert.equal((await ctx.http.post(`/v1/devices/${phone.id}/report`).set(as(jundy))).status, 404);
  const herLogins = (await ctx.http.get('/v1/logins').set(as(hp))).body.logins;
  assert.equal((await ctx.http.post(`/v1/logins/${herLogins[0].id}/remove`).set(as(jundy))).status, 404);
  assert.equal((await ctx.http.post(`/v1/logins/${herLogins[0].id}/report`).set(as(jundy))).status, 404);
  assert.equal((await ctx.http.get('/v1/me').set(as(hp))).status, 200, 'sesi Iqlima tetap aman');
});

test('lokasi ditolak bila dikirim lebih dari 15 menit setelah masuk', async () => {
  const hp = await login('cred-a', HP);
  ctx.db.prepare('UPDATE logins SET at = at - ?').run(16 * 60000);
  const r = await ctx.http.post('/v1/devices/current').set(as(hp)).send({ device: samsung, location: { lat: -6.4, lng: 106.8 } });
  assert.equal(r.body.located, false);
  assert.equal((await ctx.http.get('/v1/devices').set(as(hp))).body.devices[0].location, null);
});

test('keluar dari satu perangkat dan dari semua perangkat lain', async () => {
  const hp = await login('cred-a', HP);
  const laptop = await login('cred-a', LAPTOP);
  const tablet = await login('cred-a', HP);
  const list = (await ctx.http.get('/v1/devices').set(as(hp))).body.devices;
  const lap = list.find((x: any) => x.agent === 'Chrome di Windows');
  assert.equal((await ctx.http.post(`/v1/devices/${lap.id}/sign-out`).set(as(hp))).status, 204);
  assert.equal((await ctx.http.get('/v1/me').set(as(laptop))).status, 401);
  assert.equal((await ctx.http.post(`/v1/devices/${lap.id}/sign-out`).set(as(hp))).status, 404, 'kedua kali sudah tidak ada');
  const others = await ctx.http.post('/v1/devices/sign-out-others').set(as(hp));
  assert.equal(others.body.signedOut, 1);
  assert.equal((await ctx.http.get('/v1/me').set(as(tablet))).status, 401);
  assert.equal((await ctx.http.get('/v1/me').set(as(hp))).status, 200);
  // Riwayat tetap mencatat ketiganya, yang aktif tinggal satu.
  const logins = (await ctx.http.get('/v1/logins').set(as(hp))).body.logins;
  assert.equal(logins.length, 3);
  assert.deepEqual(logins.map((l: any) => l.active).sort(), [false, false, true]);
  assert.equal(logins.filter((l: any) => l.current).length, 1);
});

test('laporkan: perangkat dikeluarkan, tanda dilaporkan, kabar Telegram, dan berulang tetap aman', async () => {
  const hp = await login('cred-a', HP);
  ctx.db.prepare('INSERT INTO telegram_links (owner_id, tg_user_id, chat_id, linked_at) VALUES (?, ?, ?, ?)').run(ctx.ids['cred-a'], 777, 777, Date.now());
  // Tes memakai jam sungguhan: matikan jam tenang supaya hasilnya tidak bergantung jam berapa tes dijalankan.
  ctx.db.prepare('UPDATE users SET quiet_start = NULL, quiet_end = NULL WHERE id = ?').run(ctx.ids['cred-a']);
  const stranger = await login('cred-a', LAPTOP);
  // Kabar masuk baru sampai ke Telegram pemilik, tanpa token.
  await new Promise(r => setTimeout(r, 10));
  const notice = sent.find(s => /baru masuk/.test(s.params.text));
  assert.ok(notice, 'ada kabar masuk baru');
  assert.match(notice!.params.text, /Chrome di Windows/);
  assert.equal(notice!.params.text.includes(stranger), false);

  const logins = (await ctx.http.get('/v1/logins').set(as(hp))).body.logins;
  const bad = logins.find((l: any) => l.agent === 'Chrome di Windows');
  const [r1, r2] = await Promise.all([
    ctx.http.post(`/v1/logins/${bad.id}/report`).set(as(hp)),
    ctx.http.post(`/v1/logins/${bad.id}/report`).set(as(hp)),
  ]);
  assert.deepEqual([r1.status, r2.status], [200, 200]);
  assert.equal(r1.body.signedOutHere, false);
  assert.equal((await ctx.http.get('/v1/me').set(as(stranger))).status, 401);
  const after = (await ctx.http.get('/v1/logins').set(as(hp))).body.logins.find((l: any) => l.id === bad.id);
  assert.equal(after.reported, true);
  assert.equal(after.active, false);
  assert.ok(sent.some(s => /Laporan diterima/.test(s.params.text)));

  // Melaporkan perangkat sendiri ikut mengeluarkan perangkat ini.
  const mine = (await ctx.http.get('/v1/devices').set(as(hp))).body.devices[0];
  const self = await ctx.http.post(`/v1/devices/${mine.id}/report`).set(as(hp));
  assert.equal(self.body.signedOutHere, true);
  assert.equal((await ctx.http.get('/v1/me').set(as(hp))).status, 401);
});

test('hapus dari riwayat: yang masih aktif disembunyikan, yang sudah keluar dibuang', async () => {
  const hp = await login('cred-a', HP);
  const laptop = await login('cred-a', LAPTOP);
  const logins = (await ctx.http.get('/v1/logins').set(as(hp))).body.logins;
  const lap = logins.find((l: any) => l.agent === 'Chrome di Windows');
  const me = logins.find((l: any) => l.current);
  assert.equal((await ctx.http.post(`/v1/logins/${me.id}/remove`).set(as(hp))).status, 204);
  assert.equal((ctx.db.prepare('SELECT hidden FROM logins WHERE id = ?').get(me.id) as any).hidden, 1, 'masih dipakai, jadi hanya disembunyikan');
  assert.equal((await ctx.http.get('/v1/devices').set(as(hp))).body.devices.length, 2, 'daftar perangkat tetap utuh');
  await ctx.http.post('/v1/auth/logout').set(as(laptop));
  assert.equal((await ctx.http.post(`/v1/logins/${lap.id}/remove`).set(as(hp))).status, 204);
  assert.equal(ctx.db.prepare('SELECT 1 FROM logins WHERE id = ?').get(lap.id), undefined, 'sudah keluar, jadi dibuang');
  assert.deepEqual((await ctx.http.get('/v1/logins').set(as(hp))).body.logins, []);
});

test('sesi lama dari sebelum migrasi 8 tetap muncul sebagai perangkat lama', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'mimi-dev-')), 'mimi.db');
  const old = openDatabase(path, 7);
  old.prepare("INSERT INTO users (id, google_sub, email, name, created_at) VALUES ('u1', 'g', 'iqlima.uji@contoh.id', 'Iqlima Uji', 0)").run();
  old.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES ('h', 'u1', 5, 9999999999999)").run();
  old.close();
  const db = openDatabase(path);
  const row = db.prepare('SELECT id, last_seen_at FROM sessions').get() as any;
  assert.match(row.id, /^[0-9a-f]{24}$/);
  assert.equal(row.last_seen_at, 5);
  const devices = new Devices(db, { api: null } as any).list('u1', 'lain', 10);
  assert.equal(devices.devices.length, 1);
  assert.equal(devices.devices[0].method, 'lama');
  // Begitu aplikasi lama mengirim data HP, catatannya dibuat tanpa lokasi (sudah lewat 15 menit).
  const sid = devices.devices[0].id;
  const got = new Devices(db, { api: null } as any).describe('u1', sid, { device: samsung, location: { lat: 1, lng: 1 } }, 10 ** 12);
  assert.equal(got.located, false);
  const after = new Devices(db, { api: null } as any).list('u1', sid, 10);
  assert.equal(after.devices[0].device?.model, 'SM-A546E');
  assert.equal(after.devices[0].method, 'lama');
  db.close();
});
