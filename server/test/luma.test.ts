import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { createApp } from '../src/app';
import { loadConfig } from '../src/config';
import { openDatabase, Db } from '../src/db';
import { GoogleVerifier } from '../src/google';
import { Luma, LumaFetch, normalizeFeedUrl, readFeed } from '../src/luma';
import { Push, PushSender } from '../src/push';
import { occurrencesOf } from '../src/telegram/reminders';

// Dua akun fiktif, Luma tiruan: tidak ada permintaan keluar sungguhan.
const people: Record<string, { sub: string; email: string; emailVerified: boolean; name: string }> = {
  'cred-a': { sub: 'g-111', email: 'iqlima.uji@contoh.id', emailVerified: true, name: 'Iqlima Uji' },
  'cred-b': { sub: 'g-222', email: 'jundy.uji@contoh.id', emailVerified: true, name: 'Jundy Uji' },
};
const google: GoogleVerifier = { async verify(c) { if (!people[c]) throw new Error('x'); return people[c]; } };
const FEED_A = 'https://api.lu.ma/ics/get?entity=user&id=usr-ujiA&token=rahasia-uji-a';
const FEED_B = 'https://api.lu.ma/ics/get?entity=user&id=usr-ujiB&token=rahasia-uji-b';
const wib = (hhmm: string, d = '2026-12-01') => Date.parse(`${d}T${hhmm}:00+07:00`);
const NOW = wib('09:00');

// Jam UTC dalam format iCal.
const z = (epoch: number) => new Date(epoch).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
interface Ev { uid: string; title: string; start: number; end?: number; place?: string; status?: string; desc?: string }
const ics = (events: Ev[]) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Luma uji//ID',
  ...events.flatMap(e => ['BEGIN:VEVENT', 'UID:' + e.uid, 'DTSTART:' + z(e.start), 'DTEND:' + z(e.end ?? e.start + 2 * 3600000),
    'SUMMARY:' + e.title, ...(e.place ? ['LOCATION:' + e.place] : []), ...(e.status ? ['STATUS:' + e.status] : []),
    'DESCRIPTION:' + (e.desc ?? 'Info terbaru di https://lu.ma/ujiacara\\nSampai jumpa'), 'END:VEVENT']),
  'END:VCALENDAR'].join('\r\n');

let feeds: Record<string, { status: number; text: string; location?: string }>;
let fetched: string[];
const fake: LumaFetch = async url => { fetched.push(url); const r = feeds[url]; if (!r) throw new Error('tidak terjangkau'); return r; };

let ctx: { app: INestApplication; db: Db; http: ReturnType<typeof request>; a: string; b: string; ids: Record<string, string>; luma: Luma };
const sent: any[] = [];
const sender: PushSender = { async send(_s, payload) { sent.push(JSON.parse(payload)); return 201; } };
test.beforeEach(async () => {
  feeds = {}; fetched = []; sent.length = 0;
  const config = loadConfig({ ALLOWED_EMAILS: Object.values(people).map(p => p.email).join(','), STATIC_DIR: '' } as NodeJS.ProcessEnv);
  const db = openDatabase(':memory:');
  const app = await createApp(config, db, google, false, null, null, sender);
  await app.init();
  const http = request(app.getHttpServer());
  const ids: Record<string, string> = {};
  const login = async (cred: string) => { const r = await http.post('/v1/auth/google').set('X-Mimi', '1').set('X-Mimi-Client', 'token').send({ credential: cred }); ids[cred] = r.body.user.id; return r.body.token as string; };
  const luma = app.get(Luma);
  luma.fetcher = fake;
  ctx = { app, db, http, a: await login('cred-a'), b: await login('cred-b'), ids, luma };
});
test.afterEach(async () => { await ctx.app.close(); });
const as = (t: string) => ({ Authorization: 'Bearer ' + t });
const items = async (token: string) => (await ctx.http.post('/v1/sync').set(as(token)).send({ changes: [], since: 0 })).body.items as any[];
const lumaItems = async (token: string) => (await items(token)).filter(i => i.source === 'luma' && !i.deleted);

const kelas: Ev = { uid: 'evt-kelas@lu.ma', title: 'Kelas Desain UI', start: wib('19:00', '2026-12-05'), place: 'Kopi Senja, Depok' };
const meetup: Ev = { uid: 'evt-meetup@lu.ma', title: 'Meetup Flutter Jakarta', start: wib('13:00', '2026-12-10'), status: 'TENTATIVE' };
// Lewat HTTP server memakai jam sungguhan, jadi acaranya dibuat beberapa hari dari sekarang.
const later = (ev: Ev, days: number): Ev => ({ ...ev, start: Date.now() + days * 86400000 });

test('link hanya dari domain Luma; webcal diterima; selain itu ditolak', () => {
  assert.equal(normalizeFeedUrl('webcal://api.lu.ma/ics/get?id=1'), 'https://api.lu.ma/ics/get?id=1');
  assert.equal(normalizeFeedUrl('https://luma.com/ics/x'), 'https://luma.com/ics/x');
  for (const bad of ['http://api.lu.ma/ics', 'https://lu.ma.jahat.id/ics', 'https://jahatlu.ma/ics', 'https://127.0.0.1/ics',
    'https://u:p@api.lu.ma/ics', 'https://api.lu.ma:8443/ics', 'file:///etc/passwd', 'bukan link', 42, ''])
    assert.equal(normalizeFeedUrl(bad), null, String(bad));
});

test('sambungkan: acara jadi agenda milik Iqlima saja, link tidak pernah dikirim balik', async () => {
  feeds[FEED_A] = { status: 200, text: ics([kelas, meetup, { uid: 'evt-lama@lu.ma', title: 'Acara lama', start: wib('08:00', '2026-11-20') },
    { uid: 'evt-batal@lu.ma', title: 'Acara batal', start: wib('10:00', '2026-12-12'), status: 'CANCELLED' }]) };
  const warnings: string[] = []; const warn = console.warn; console.warn = (...a: unknown[]) => { warnings.push(a.join(' ')); };
  try {
    const r = await ctx.luma.connect(ctx.ids['cred-a'], FEED_A.replace('https://', 'webcal://'), NOW);
    assert.equal(r.connected, true); assert.equal((r as any).upcoming, 2);
    assert.equal(JSON.stringify(r).includes('rahasia'), false, 'link rahasia tidak dikirim balik');
    const status = await ctx.http.get('/v1/luma').set(as(ctx.a));
    assert.equal(status.body.host, 'api.lu.ma');
    assert.equal(JSON.stringify(status.body).includes('rahasia'), false);
  } finally { console.warn = warn; }
  assert.equal(warnings.some(w => w.includes('rahasia')), false, 'log tanpa link');
  const mine = await lumaItems(ctx.a);
  assert.deepEqual(mine.map(i => i.title).sort(), ['Kelas Desain UI', 'Meetup Flutter Jakarta']);
  const k = mine.find(i => i.title === 'Kelas Desain UI');
  assert.equal(k.kind, 'agenda'); assert.equal(k.time, '2026-12-05T19:00', 'jam UTC diubah ke WIB');
  assert.equal(k.place, 'Kopi Senja, Depok');
  assert.match(k.note, /Link Luma: https:\/\/lu\.ma\/ujiacara/);
  // Feed asli Luma menandai semua acara TENTATIVE, jadi tidak ditulis "belum pasti".
  assert.doesNotMatch(mine.find(i => i.title.startsWith('Meetup')).note, /belum pasti/);
  // Ringkasan di Profil: dua mendatang, satu yang baru lewat (20 Nov), tanpa catatan atau link.
  const seen = (await ctx.luma.status(ctx.ids['cred-a'], NOW) as any).events;
  assert.deepEqual(seen.map((e: any) => [e.title, e.time, e.past]), [
    ['Kelas Desain UI', '2026-12-05T19:00', false], ['Meetup Flutter Jakarta', '2026-12-10T13:00', false], ['Acara lama', '2026-11-20T08:00', true]]);
  assert.equal(JSON.stringify(seen).includes('lu.ma'), false);
  assert.deepEqual(await lumaItems(ctx.b), [], 'Jundy tidak ikut menerima');
  assert.equal((await ctx.http.get('/v1/luma').set(as(ctx.b))).body.connected, false);
});

test('link halaman acara, link mati, dan pengalihan ke luar Luma ditolak dengan pesan jelas', async () => {
  feeds['https://lu.ma/ujiacara'] = { status: 200, text: '<!doctype html><title>Acara</title>' };
  const page = await ctx.http.post('/v1/luma/connect').set(as(ctx.a)).send({ url: 'https://lu.ma/ujiacara' });
  assert.equal(page.status, 400); assert.equal(page.body.code, 'feed_not_calendar'); assert.match(page.body.message, /Calendar Syncing/);
  feeds[FEED_A] = { status: 302, text: '', location: 'https://169.254.169.254/latest' };
  const hop = await ctx.http.post('/v1/luma/connect').set(as(ctx.a)).send({ url: FEED_A });
  assert.equal(hop.body.code, 'feed_bad_redirect');
  assert.deepEqual(fetched.filter(u => u.includes('169.254')), [], 'alamat di luar Luma tidak pernah dibuka');
  feeds[FEED_A] = { status: 404, text: '' };
  assert.equal((await ctx.http.post('/v1/luma/connect').set(as(ctx.a)).send({ url: FEED_A })).body.code, 'feed_not_found');
  assert.equal((await ctx.http.post('/v1/luma/connect').set(as(ctx.a)).send({ url: 'https://contoh.id/x.ics' })).body.code, 'bad_url');
  // Percobaan keenam dalam semenit ditolak; Jundy tidak ikut terkena batas Iqlima.
  assert.equal((await ctx.http.post('/v1/luma/connect').set(as(ctx.a)).send({ url: FEED_A })).body.code, 'feed_not_found', 'kelima masih boleh');
  assert.equal((await ctx.http.post('/v1/luma/connect').set(as(ctx.a)).send({ url: FEED_A })).status, 429);
  assert.equal((await ctx.http.post('/v1/luma/connect').set(as(ctx.b)).send({ url: 'https://contoh.id/x.ics' })).body.code, 'bad_url');
  assert.equal((await ctx.http.post('/v1/luma/connect').send({ url: FEED_A }).set('X-Mimi', '1')).status, 401);
  // Pengalihan di dalam Luma tetap diikuti.
  feeds[FEED_B] = { status: 301, text: '', location: 'https://api2.luma.com/ics/baru' };
  feeds['https://api2.luma.com/ics/baru'] = { status: 200, text: ics([later(kelas, 3)]) };
  assert.equal((await ctx.http.post('/v1/luma/connect').set(as(ctx.b)).send({ url: FEED_B })).body.upcoming, 1);
});

test('perubahan di Luma ikut: jam pindah, acara hilang, agenda yang dihapus Iqlima tidak muncul lagi', async () => {
  const owner = ctx.ids['cred-a'];
  feeds[FEED_A] = { status: 200, text: ics([kelas, meetup]) };
  await ctx.luma.connect(owner, FEED_A, NOW);
  const before = await lumaItems(ctx.a);
  const k = before.find(i => i.title === 'Kelas Desain UI');
  // Iqlima menandai selesai, lalu feed diambil lagi tanpa perubahan: tanda selesai tetap.
  await ctx.http.post('/v1/sync').set(as(ctx.a)).send({ changes: [{ ...k, done: true, updatedAt: Date.now() + 1000 }], since: 0 });
  await ctx.luma.refresh(owner, NOW + 60000);
  assert.equal((await lumaItems(ctx.a)).find(i => i.clientId === k.clientId).done, true);
  // Jam pindah: agenda ikut, tanda selesai dilepas supaya diingatkan lagi.
  feeds[FEED_A] = { status: 200, text: ics([{ ...kelas, start: wib('20:00', '2026-12-05') }, meetup]) };
  await ctx.luma.refresh(owner, NOW + 120000);
  const moved = (await lumaItems(ctx.a)).find(i => i.clientId === k.clientId);
  assert.equal(moved.time, '2026-12-05T20:00'); assert.equal(moved.done, false);
  // Iqlima menghapus meetup di HP.
  const m = before.find(i => i.title.startsWith('Meetup'));
  await ctx.http.post('/v1/sync').set(as(ctx.a)).send({ changes: [{ clientId: m.clientId, deleted: true, updatedAt: Date.now() + 2000 }], since: 0 });
  await ctx.luma.refresh(owner, NOW + 180000);
  assert.equal((await lumaItems(ctx.a)).some(i => i.clientId === m.clientId), false, 'tidak dimunculkan lagi');
  // Kelas hilang dari feed (keluar dari acara): agenda ikut terhapus di semua perangkat.
  feeds[FEED_A] = { status: 200, text: ics([meetup]) };
  await ctx.luma.refresh(owner, NOW + 240000);
  const all = await items(ctx.a);
  assert.equal(all.find(i => i.clientId === k.clientId).deleted, true);
  assert.equal((await ctx.luma.status(owner, NOW + 240000) as any).upcoming, 0);
});

test('Luma gagal sementara: agenda tetap, status menjelaskan, cek sekarang dibatasi', async () => {
  const owner = ctx.ids['cred-a'];
  feeds[FEED_A] = { status: 200, text: ics([kelas]) };
  await ctx.luma.connect(owner, FEED_A, NOW);
  feeds[FEED_A] = { status: 503, text: '' };
  const r = await ctx.luma.refresh(owner, NOW + 31 * 60000) as any;
  assert.equal(r.error, 'http'); assert.match(r.message, /coba lagi/);
  assert.equal((await lumaItems(ctx.a)).length, 1, 'agenda tidak hilang karena Luma error');
  await ctx.http.post('/v1/luma/refresh').set(as(ctx.a));
  assert.equal((await ctx.http.post('/v1/luma/refresh').set(as(ctx.a))).status, 429);
});

test('penjadwal: tiap link paling sering 30 menit sekali, satu pemilik tidak mengambil link pemilik lain', async () => {
  feeds[FEED_A] = { status: 200, text: ics([kelas]) };
  feeds[FEED_B] = { status: 200, text: ics([meetup]) };
  await ctx.luma.connect(ctx.ids['cred-a'], FEED_A, NOW);
  await ctx.luma.connect(ctx.ids['cred-b'], FEED_B, NOW);
  fetched = [];
  assert.equal(await ctx.luma.tick(NOW + 10 * 60000), 0);
  assert.equal(await ctx.luma.tick(NOW + 31 * 60000), 2);
  assert.deepEqual(fetched.sort(), [FEED_A, FEED_B].sort());
  assert.deepEqual((await lumaItems(ctx.a)).map(i => i.title), ['Kelas Desain UI']);
  assert.deepEqual((await lumaItems(ctx.b)).map(i => i.title), ['Meetup Flutter Jakarta']);
});

test('putuskan: link dihapus, agenda Luma yang belum lewat ikut dihapus', async () => {
  feeds[FEED_A] = { status: 200, text: ics([later(kelas, 3), later(meetup, 5)]) };
  await ctx.luma.connect(ctx.ids['cred-a'], FEED_A);
  assert.equal((await lumaItems(ctx.a)).length, 2);
  const r = await ctx.http.post('/v1/luma/disconnect').set(as(ctx.a));
  assert.equal(r.body.connected, false);
  assert.deepEqual(await lumaItems(ctx.a), []);
  assert.equal((ctx.db.prepare('SELECT COUNT(*) AS n FROM luma_feeds').get() as { n: number }).n, 0);
});

test('jam pengingat acara Luma: malam sebelumnya 19.00 dan 2 jam sebelum mulai', () => {
  const tz = 'Asia/Jakarta';
  const at = (o: { dueAt: number }) => new Date(o.dueAt).toLocaleString('sv-SE', { timeZone: tz }).slice(0, 16);
  const ev = occurrencesOf({ time: '2026-12-05T19:00', source: 'luma' }, tz);
  assert.deepEqual(ev.map(o => [o.lead, at(o)]), [['eve', '2026-12-04 19:00'], ['2h', '2026-12-05 17:00']]);
  // Mulai lewat tengah malam: malam sebelumnya tetap lebih dulu.
  assert.deepEqual(occurrencesOf({ time: '2026-12-05T00:30', source: 'luma' }, tz).map(o => [o.lead, at(o)]), [['eve', '2026-12-04 19:00'], ['2h', '2026-12-04 22:30']]);
  // Mulai 20.30: dua jam sebelumnya 18.30, malam sebelumnya tetap hari kemarin.
  assert.deepEqual(occurrencesOf({ time: '2026-12-05T20:30', source: 'luma' }, tz).map(o => o.lead), ['eve', '2h']);
  // Seharian: hanya malam sebelumnya.
  assert.deepEqual(occurrencesOf({ time: '2026-12-05T00:00', source: 'luma', allDay: true }, tz).map(o => o.lead), ['eve']);
  // Agenda biasa tidak berubah: satu pengingat pas jamnya.
  assert.deepEqual(occurrencesOf({ time: '2026-12-05T19:00' }, tz).map(o => [o.lead, at(o)]), [['due', '2026-12-05 19:00']]);
});

test('push acara Luma datang dua kali dengan kalimat yang pas', async () => {
  feeds[FEED_A] = { status: 200, text: ics([kelas]) };
  await ctx.luma.connect(ctx.ids['cred-a'], FEED_A, NOW);
  const ecdh = (await import('node:crypto')).createECDH('prime256v1'); ecdh.generateKeys();
  await ctx.http.post('/v1/push/subscribe').set(as(ctx.a)).send({ subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/uji-luma', keys: { p256dh: ecdh.getPublicKey().toString('base64url'), auth: (await import('node:crypto')).randomBytes(16).toString('base64url') } } });
  const push = ctx.app.get(Push);
  await push.tick(wib('19:00', '2026-12-04'));
  await push.tick(wib('17:00', '2026-12-05'));
  await push.tick(wib('19:00', '2026-12-05'));
  const agenda = sent.filter(m => m.type === 'agenda');
  assert.deepEqual(agenda.map(m => m.title), ['Besok ada acara, jangan lupa ya ♡', 'Dua jam lagi acaranya mulai, siap-siap ya ♡']);
  assert.match(agenda[0].body, /Tempat: Kopi Senja, Depok/);
  assert.equal(agenda[0].actions[0].title, 'Tidak usah ingetin lagi');
});

test('pembaca iCal: TZID, baris terlipat, dan acara berulang dilewati', () => {
  const text = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:a', 'DTSTART;TZID=Asia/Makassar:20261205T190000', 'SUMMARY:Acara di Ma', ' kassar', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:b', 'DTSTART:20261206T020000Z', 'RRULE:FREQ=WEEKLY', 'SUMMARY:Rutin', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const r = readFeed(text, 'Asia/Jakarta')!;
  assert.equal(r.events.length, 1); assert.deepEqual([...r.uids].sort(), ['a', 'b']);
  assert.equal(r.events[0].title, 'Acara di Makassar');
  assert.equal(r.events[0].startAt, Date.parse('2026-12-05T19:00:00+08:00'));
  assert.equal(readFeed('<html></html>', 'Asia/Jakarta'), null);
});

test('feed berformat Luma asli: jam UTC, baris terlipat, link di deskripsi, semua TENTATIVE', () => {
  // Bentuk mengikuti feed pribadi Luma (UID evt-…@events.lu.ma, ORGANIZER;CN, GEO, SEQUENCE, tanpa URL dan VTIMEZONE). Isinya fiktif.
  const text = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Luma//Luma//EN', 'X-WR-CALNAME:Luma', 'BEGIN:VEVENT',
    'DTSTART:20261111T050000Z', 'DTEND:20261111T090000Z', 'DTSTAMP:20261201T000000Z', 'ORGANIZER;CN="Komunitas Uji":MAILTO:calendar-invite@lu.ma',
    'UID:evt-UjiAbc123@events.lu.ma', 'SUMMARY:Zero to Hero: Belajar Seharian di Kantor Uji Kebayoran Baru Jakarta Sel', ' atan',
    'DESCRIPTION:Dapatkan info terbaru dan kelola pendaftaran di https://luma.com/', ' ujiacara1\n\nHadir bersama Komunitas Uji.',
    'LOCATION:Gedung Uji\, Kebayoran Baru\, Jakarta Selatan', 'GEO:-6.2;106.8', 'SEQUENCE:0', 'STATUS:TENTATIVE', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const r = readFeed(text, 'Asia/Jakarta')!;
  assert.equal(r.events.length, 1);
  const ev = r.events[0];
  assert.equal(ev.title, 'Zero to Hero: Belajar Seharian di Kantor Uji Kebayoran Baru Jakarta Selatan');
  assert.equal(ev.startAt, Date.parse('2026-11-11T12:00:00+07:00'));
  assert.equal(ev.place, 'Gedung Uji, Kebayoran Baru, Jakarta Selatan');
  assert.equal(ev.url, 'https://luma.com/ujiacara1');
});
