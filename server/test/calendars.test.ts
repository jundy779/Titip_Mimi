import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { createApp } from '../src/app';
import { loadConfig } from '../src/config';
import { openDatabase, Db } from '../src/db';
import { GoogleVerifier } from '../src/google';
import { Calendars, coverOf, FeedFetch, normalizeFeedUrl, parseIsolated, readFeed, shortTitle } from '../src/calendars';
import { MAX_OCCURRENCES } from '../src/ical-reader';
import { Push, PushSender } from '../src/push';
import { leadText, occurrencesOf } from '../src/telegram/reminders';

// Dua akun fiktif, penyedia kalender tiruan: tidak ada permintaan keluar sungguhan.
const people: Record<string, { sub: string; email: string; emailVerified: boolean; name: string }> = {
  'cred-a': { sub: 'g-111', email: 'iqlima.uji@contoh.id', emailVerified: true, name: 'Iqlima Uji' },
  'cred-b': { sub: 'g-222', email: 'jundy.uji@contoh.id', emailVerified: true, name: 'Jundy Uji' },
};
const google: GoogleVerifier = { async verify(c) { if (!people[c]) throw new Error('x'); return people[c]; } };
const FEED_A = 'https://api.luma.com/ics/get?entity=user&id=icssk-ujiA';
const FEED_B = 'https://api.luma.com/ics/get?entity=user&id=icssk-ujiB';
const GCAL = 'https://calendar.google.com/calendar/ical/iqlima.uji%40contoh.id/private-ujirahasia/basic.ics';
const wib = (hhmm: string, d = '2026-12-01') => Date.parse(`${d}T${hhmm}:00+07:00`);
const NOW = wib('09:00');

const z = (epoch: number) => new Date(epoch).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
interface Ev { uid: string; title: string; start: number; end?: number; place?: string; status?: string; desc?: string }
const ics = (events: Ev[]) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Luma uji//ID',
  ...events.flatMap(e => ['BEGIN:VEVENT', 'UID:' + e.uid, 'DTSTART:' + z(e.start), 'DTEND:' + z(e.end ?? e.start + 2 * 3600000),
    'SUMMARY:' + e.title, ...(e.place ? ['LOCATION:' + e.place.replace(/,/g, '\\,')] : []), 'STATUS:' + (e.status || 'TENTATIVE'),
    'DESCRIPTION:' + (e.desc ?? 'Info terbaru di https://luma.com/ujiacara\\nSampai jumpa'), 'END:VEVENT']),
  'END:VCALENDAR'].join('\r\n');

let feeds: Record<string, { status: number; text: string; location?: string }>;
let fetched: string[];
const fake: FeedFetch = async url => { fetched.push(url); const r = feeds[url]; if (!r) throw new Error('tidak terjangkau'); return r; };

let ctx: { app: INestApplication; db: Db; http: ReturnType<typeof request>; a: string; b: string; ids: Record<string, string>; cal: Calendars };
const sent: any[] = [];
const sender: PushSender = { async send(_s, payload) { sent.push(JSON.parse(payload)); return 201; } };
async function boot(db = openDatabase(':memory:')) {
  feeds = {}; fetched = []; sent.length = 0;
  const config = loadConfig({ ALLOWED_EMAILS: Object.values(people).map(p => p.email).join(','), STATIC_DIR: '' } as NodeJS.ProcessEnv);
  const app = await createApp(config, db, google, false, null, null, sender);
  await app.init();
  const http = request(app.getHttpServer());
  const ids: Record<string, string> = {};
  const login = async (cred: string) => { const r = await http.post('/v1/auth/google').set('X-Mimi', '1').set('X-Mimi-Client', 'token').send({ credential: cred }); ids[cred] = r.body.user.id; return r.body.token as string; };
  const cal = app.get(Calendars);
  cal.fetcher = fake;
  ctx = { app, db, http, a: await login('cred-a'), b: await login('cred-b'), ids, cal };
}
test.beforeEach(() => boot());
test.afterEach(async () => { await ctx.app.close(); });
const as = (t: string) => ({ Authorization: 'Bearer ' + t });
const items = async (token: string) => (await ctx.http.post('/v1/sync').set(as(token)).send({ changes: [], since: 0 })).body.items as any[];
const fromCalendars = async (token: string) => (await items(token)).filter(i => (i.source === 'luma' || i.source === 'calendar') && !i.deleted);

const kelas: Ev = { uid: 'evt-kelas@events.lu.ma', title: 'Kelas Desain UI', start: wib('19:00', '2026-12-05'), place: 'Kopi Senja, Depok' };
const meetup: Ev = { uid: 'evt-meetup@events.lu.ma', title: 'Meetup Flutter Jakarta', start: wib('13:00', '2026-12-10') };
const later = (ev: Ev, days: number): Ev => ({ ...ev, start: Date.now() + days * 86400000 });

test('link hanya dari Luma, Google, Outlook, dan Apple; webcal diterima; selain itu ditolak', () => {
  assert.deepEqual(normalizeFeedUrl('webcal://api.lu.ma/ics/get?id=1'), { url: 'https://api.lu.ma/ics/get?id=1', kind: 'luma' });
  assert.equal(normalizeFeedUrl(GCAL)?.kind, 'google');
  assert.equal(normalizeFeedUrl('https://outlook.office365.com/owa/calendar/abc@contoh.id/def/calendar.ics')?.kind, 'outlook');
  assert.equal(normalizeFeedUrl('https://outlook.live.com/owa/calendar/00000/abc/cid-1/calendar.ics')?.kind, 'outlook');
  assert.equal(normalizeFeedUrl('webcal://p52-caldav.icloud.com/published/2/MTIz')?.kind, 'apple');
  for (const bad of ['http://api.lu.ma/ics', 'https://lu.ma.jahat.id/ics', 'https://jahatlu.ma/ics', 'https://127.0.0.1/ics',
    'https://u:p@api.lu.ma/ics', 'https://api.lu.ma:8443/ics', 'https://icloud.com.jahat.id/x', 'https://calendar.google.com.jahat.id/x',
    'https://contoh.id/kalender.ics', 'file:///etc/passwd', 'bukan link', 42, ''])
    assert.equal(normalizeFeedUrl(bad), null, String(bad));
});

test('sambungkan Luma: acara jadi agenda milik Iqlima saja, link tidak pernah dikirim balik', async () => {
  feeds[FEED_A] = { status: 200, text: ics([kelas, meetup, { uid: 'evt-lama@events.lu.ma', title: 'Acara lama', start: wib('08:00', '2026-11-20') },
    { uid: 'evt-batal@events.lu.ma', title: 'Acara batal', start: wib('10:00', '2026-12-12'), status: 'CANCELLED' }]) };
  const warnings: string[] = []; const warn = console.warn; console.warn = (...a: unknown[]) => { warnings.push(a.join(' ')); };
  let feedId = '';
  try {
    const r = await ctx.cal.connect(ctx.ids['cred-a'], FEED_A.replace('https://', 'webcal://'), NOW);
    feedId = r.id;
    assert.equal(r.kind, 'luma'); assert.equal(r.provider, 'Luma'); assert.equal(r.upcoming, 2);
    assert.equal(JSON.stringify(r).includes('icssk'), false, 'link rahasia tidak dikirim balik');
    const list = await ctx.http.get('/v1/calendars').set(as(ctx.a));
    assert.equal(list.body.feeds[0].host, 'api.luma.com');
    assert.equal(JSON.stringify(list.body).includes('icssk'), false);
    // Ringkasan: dua mendatang, satu yang baru lewat, tanpa catatan atau link.
    assert.deepEqual(r.events.map((e: any) => [e.title, e.time, e.past]), [
      ['Kelas Desain UI', '2026-12-05T19:00', false], ['Meetup Flutter Jakarta', '2026-12-10T13:00', false], ['Acara lama', '2026-11-20T08:00', true]]);
  } finally { console.warn = warn; }
  assert.equal(warnings.some(w => w.includes('icssk')), false, 'log tanpa link');
  const mine = await fromCalendars(ctx.a);
  assert.deepEqual(mine.map(i => i.title).sort(), ['Kelas Desain UI', 'Meetup Flutter Jakarta']);
  const k = mine.find(i => i.title === 'Kelas Desain UI');
  assert.equal(k.source, 'luma'); assert.equal(k.time, '2026-12-05T19:00', 'jam UTC diubah ke WIB');
  assert.equal(k.place, 'Kopi Senja, Depok');
  assert.match(k.note, /Link Luma: https:\/\/luma\.com\/ujiacara/);
  assert.equal(k.note, 'Link Luma: https://luma.com/ujiacara\n\nSampai jumpa', 'baris berisi link dibuang utuh');
  assert.doesNotMatch(k.note, /belum pasti/, 'semua acara Luma bertanda TENTATIVE, jadi tidak ditulis belum pasti');
  assert.deepEqual(await fromCalendars(ctx.b), [], 'Jundy tidak ikut menerima');
  assert.deepEqual((await ctx.http.get('/v1/calendars').set(as(ctx.b))).body.feeds, []);
  // Pemilik lain tidak bisa mengecek atau memutus kalender Iqlima.
  assert.equal((await ctx.http.post(`/v1/calendars/${feedId}/refresh`).set(as(ctx.b))).status, 404);
  await ctx.http.post(`/v1/calendars/${feedId}/disconnect`).set(as(ctx.b));
  assert.equal((await ctx.http.get('/v1/calendars').set(as(ctx.a))).body.feeds.length, 1);
});

test('Google Kalender: acara berulang, pengecualian, zona Windows dari VTIMEZONE, dan acara seharian', async () => {
  const text = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'X-WR-CALNAME:Kuliah Iqlima',
    'BEGIN:VTIMEZONE', 'TZID:SE Asia Standard Time', 'BEGIN:STANDARD', 'DTSTART:16010101T000000', 'TZOFFSETFROM:+0700', 'TZOFFSETTO:+0700', 'END:STANDARD', 'END:VTIMEZONE',
    'BEGIN:VEVENT', 'UID:kuliah-uji@google.com', 'DTSTART;TZID=SE Asia Standard Time:20261207T080000', 'DTEND;TZID=SE Asia Standard Time:20261207T100000',
    'RRULE:FREQ=WEEKLY;BYDAY=MO', 'EXDATE;TZID=SE Asia Standard Time:20261214T080000', 'SUMMARY:Kuliah Statistika', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:kuliah-uji@google.com', 'RECURRENCE-ID;TZID=SE Asia Standard Time:20261221T080000',
    'DTSTART;TZID=SE Asia Standard Time:20261221T130000', 'DTEND;TZID=SE Asia Standard Time:20261221T150000', 'SUMMARY:Kuliah Statistika (pindah siang)', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:libur-uji@google.com', 'DTSTART;VALUE=DATE:20261225', 'DTEND;VALUE=DATE:20261226', 'SUMMARY:Libur', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:tiapmenit@google.com', 'DTSTART:20261207T000000Z', 'RRULE:FREQ=MINUTELY', 'SUMMARY:Jangan', 'END:VEVENT',
    'END:VCALENDAR'].join('\r\n');
  feeds[GCAL] = { status: 200, text };
  const now = wib('09:00', '2026-12-06');
  const r = await ctx.cal.connect(ctx.ids['cred-a'], GCAL, now);
  assert.equal(r.kind, 'google'); assert.equal(r.name, 'Kuliah Iqlima');
  const mine = await fromCalendars(ctx.a);
  const kuliah = mine.filter(i => i.title.startsWith('Kuliah')).map(i => [i.time, i.title]).sort();
  // Senin 7, (14 dikecualikan), 21 pindah ke 13.00, 28, lalu Januari: sampai 60 hari ke depan.
  assert.deepEqual(kuliah.slice(0, 3), [['2026-12-07T08:00', 'Kuliah Statistika'], ['2026-12-21T13:00', 'Kuliah Statistika (pindah siang)'], ['2026-12-28T08:00', 'Kuliah Statistika']]);
  assert.equal(kuliah.every(([t]) => t < '2027-02-05'), true, 'acara berulang hanya 60 hari ke depan');
  assert.equal(mine.every(i => i.source === 'calendar'), true, 'pengingat biasa, bukan berseri Luma');
  const libur = mine.find(i => i.title === 'Libur');
  assert.equal(libur.allDay, true); assert.equal(libur.time, '2026-12-25T00:00');
  assert.equal(mine.some(i => i.title === 'Jangan'), false, 'aturan per menit dilewati');
});

test('link halaman, link mati, pengalihan ke luar penyedia ditolak; batas percobaan dan jumlah kalender', async () => {
  feeds['https://lu.ma/ujiacara'] = { status: 200, text: '<!doctype html><title>Acara</title>' };
  const page = await ctx.http.post('/v1/calendars/connect').set(as(ctx.a)).send({ url: 'https://lu.ma/ujiacara' });
  assert.equal(page.status, 400); assert.equal(page.body.code, 'feed_not_calendar'); assert.match(page.body.message, /iCal/);
  feeds[FEED_A] = { status: 302, text: '', location: 'https://169.254.169.254/latest' };
  assert.equal((await ctx.http.post('/v1/calendars/connect').set(as(ctx.a)).send({ url: FEED_A })).body.code, 'feed_bad_redirect');
  assert.deepEqual(fetched.filter(u => u.includes('169.254')), [], 'alamat di luar penyedia tidak pernah dibuka');
  // Google boleh dialihkan ke googleusercontent, tapi Luma tidak boleh dialihkan ke Google.
  feeds[FEED_A] = { status: 302, text: '', location: 'https://calendar.google.com/x.ics' };
  assert.equal((await ctx.http.post('/v1/calendars/connect').set(as(ctx.a)).send({ url: FEED_A })).body.code, 'feed_bad_redirect');
  feeds[FEED_A] = { status: 404, text: '' };
  assert.equal((await ctx.http.post('/v1/calendars/connect').set(as(ctx.a)).send({ url: FEED_A })).body.code, 'feed_not_found');
  assert.equal((await ctx.http.post('/v1/calendars/connect').set(as(ctx.a)).send({ url: 'https://contoh.id/x.ics' })).body.code, 'bad_url', 'kelima masih boleh');
  assert.equal((await ctx.http.post('/v1/calendars/connect').set(as(ctx.a)).send({ url: FEED_A })).status, 429, 'percobaan keenam dalam semenit');
  assert.equal((await ctx.http.post('/v1/calendars/connect').set('X-Mimi', '1').send({ url: FEED_A })).status, 401);
  // Paling banyak lima kalender per pemilik; Jundy tidak ikut terkena batas Iqlima.
  for (let i = 0; i < 5; i++) {
    const url = `https://api.luma.com/ics/get?entity=user&id=icssk-jundy${i}`;
    feeds[url] = { status: 200, text: ics([]) };
    await ctx.cal.connect(ctx.ids['cred-b'], url, NOW + i * 61000 * 0 + i * 13000);
  }
  feeds['https://api.luma.com/ics/get?entity=user&id=icssk-jundy5'] = { status: 200, text: ics([]) };
  const sixth = await ctx.http.post('/v1/calendars/connect').set(as(ctx.b)).send({ url: 'https://api.luma.com/ics/get?entity=user&id=icssk-jundy5' });
  assert.equal(sixth.body.code, 'too_many_feeds');
});

test('perubahan di kalender ikut: jam pindah, acara hilang, agenda yang dihapus Iqlima tidak muncul lagi', async () => {
  const owner = ctx.ids['cred-a'];
  feeds[FEED_A] = { status: 200, text: ics([kelas, meetup]) };
  const { id } = await ctx.cal.connect(owner, FEED_A, NOW);
  const before = await fromCalendars(ctx.a);
  const k = before.find(i => i.title === 'Kelas Desain UI');
  await ctx.http.post('/v1/sync').set(as(ctx.a)).send({ changes: [{ ...k, done: true, updatedAt: Date.now() + 1000 }], since: 0 });
  await ctx.cal.refresh(owner, id, NOW + 60000);
  assert.equal((await fromCalendars(ctx.a)).find(i => i.clientId === k.clientId).done, true, 'tanda selesai tetap bila tidak berubah');
  feeds[FEED_A] = { status: 200, text: ics([{ ...kelas, start: wib('20:00', '2026-12-05') }, meetup]) };
  await ctx.cal.refresh(owner, id, NOW + 120000);
  const moved = (await fromCalendars(ctx.a)).find(i => i.clientId === k.clientId);
  assert.equal(moved.time, '2026-12-05T20:00'); assert.equal(moved.done, false);
  const m = before.find(i => i.title.startsWith('Meetup'));
  await ctx.http.post('/v1/sync').set(as(ctx.a)).send({ changes: [{ clientId: m.clientId, deleted: true, updatedAt: Date.now() + 2000 }], since: 0 });
  await ctx.cal.refresh(owner, id, NOW + 180000);
  assert.equal((await fromCalendars(ctx.a)).some(i => i.clientId === m.clientId), false, 'tidak dimunculkan lagi');
  feeds[FEED_A] = { status: 200, text: ics([meetup]) };
  await ctx.cal.refresh(owner, id, NOW + 240000);
  assert.equal((await items(ctx.a)).find(i => i.clientId === k.clientId).deleted, true);
});

test('acara yang sama di Luma dan Google Kalender hanya dibuat sekali', async () => {
  const owner = ctx.ids['cred-a'];
  feeds[FEED_A] = { status: 200, text: ics([kelas]) };
  feeds[GCAL] = { status: 200, text: ics([kelas, { uid: 'rapat@google.com', title: 'Rapat organisasi', start: wib('15:00', '2026-12-03') }]) };
  await ctx.cal.connect(owner, FEED_A, NOW);
  await ctx.cal.connect(owner, GCAL, NOW);
  assert.deepEqual((await fromCalendars(ctx.a)).map(i => [i.title, i.source]).sort(), [['Kelas Desain UI', 'luma'], ['Rapat organisasi', 'calendar']]);
});

test('kalender gagal sementara: agenda tetap, status menjelaskan, cek sekarang dibatasi', async () => {
  const owner = ctx.ids['cred-a'];
  feeds[FEED_A] = { status: 200, text: ics([kelas]) };
  const { id } = await ctx.cal.connect(owner, FEED_A, NOW);
  feeds[FEED_A] = { status: 503, text: '' };
  const r = await ctx.cal.refresh(owner, id, NOW + 31 * 60000);
  assert.equal(r.error, 'http'); assert.match(r.message, /coba lagi/);
  assert.equal((await fromCalendars(ctx.a)).length, 1, 'agenda tidak hilang karena penyedia error');
  await ctx.http.post(`/v1/calendars/${id}/refresh`).set(as(ctx.a));
  assert.equal((await ctx.http.post(`/v1/calendars/${id}/refresh`).set(as(ctx.a))).status, 429);
});

test('penjadwal: Luma tiap 5 menit, kalender lain tiap 15 menit; pemilik lain tidak ikut', async () => {
  feeds[FEED_A] = { status: 200, text: ics([kelas]) };
  feeds[FEED_B] = { status: 200, text: ics([meetup]) };
  feeds[GCAL] = { status: 200, text: ics([{ uid: 'rapat@google.com', title: 'Rapat organisasi', start: wib('15:00', '2026-12-03') }]) };
  await ctx.cal.connect(ctx.ids['cred-a'], FEED_A, NOW);
  await ctx.cal.connect(ctx.ids['cred-a'], GCAL, NOW);
  await ctx.cal.connect(ctx.ids['cred-b'], FEED_B, NOW);
  fetched = [];
  assert.equal(await ctx.cal.tick(NOW + 4 * 60000), 0);
  assert.equal(await ctx.cal.tick(NOW + 6 * 60000), 2, 'dua link Luma');
  assert.deepEqual(fetched.sort(), [FEED_A, FEED_B].sort());
  fetched = [];
  assert.equal(await ctx.cal.tick(NOW + 16 * 60000), 3, 'Luma lagi, Google mulai');
  assert.ok(fetched.includes(GCAL));
  assert.deepEqual((await fromCalendars(ctx.b)).map(i => i.title), ['Meetup Flutter Jakarta']);
});

test('saat web atau HP dibuka: acara Luma yang baru didaftar langsung masuk, paling sering tiap 2 menit', async () => {
  const owner = ctx.ids['cred-a'];
  feeds[FEED_A] = { status: 200, text: ics([later(kelas, 3)]) };
  await ctx.cal.connect(owner, FEED_A);
  // Iqlima mendaftar acara baru di Luma.
  feeds[FEED_A] = { status: 200, text: ics([later(kelas, 3), later(meetup, 4)]) };
  fetched = [];
  assert.equal((await ctx.http.post('/v1/calendars/refresh-stale').set(as(ctx.a))).body.refreshed, 0, 'baru dicek, belum diambil lagi');
  ctx.db.prepare('UPDATE calendar_feeds SET last_try_at = ?').run(Date.now() - 3 * 60000);
  assert.equal((await ctx.http.post('/v1/calendars/refresh-stale').set(as(ctx.a))).body.refreshed, 1);
  assert.deepEqual((await fromCalendars(ctx.a)).map(i => i.title).sort(), ['Kelas Desain UI', 'Meetup Flutter Jakarta']);
  assert.equal(fetched[0], FEED_A, 'feed diambil; halaman acara baru dibuka untuk sampul');
  assert.equal((await ctx.http.post('/v1/calendars/refresh-stale').set(as(ctx.b))).body.refreshed, 0, 'Jundy tidak memicu kalender Iqlima');
  assert.equal((await ctx.http.post('/v1/calendars/refresh-stale').set('X-Mimi', '1')).status, 401);
});

test('putuskan: link dihapus, agenda yang belum lewat ikut dihapus; jalur /v1/luma lama tetap jalan', async () => {
  feeds[FEED_A] = { status: 200, text: ics([later(kelas, 3), later(meetup, 5)]) };
  const old = await ctx.http.post('/v1/luma/connect').set(as(ctx.a)).send({ url: FEED_A });
  assert.equal(old.body.connected, true); assert.equal(old.body.upcoming, 2);
  assert.equal((await ctx.http.get('/v1/luma').set(as(ctx.a))).body.connected, true);
  assert.equal((await ctx.http.post('/v1/luma/connect').set(as(ctx.a)).send({ url: GCAL })).body.code, 'bad_url', 'jalur lama hanya untuk Luma');
  const r = await ctx.http.post(`/v1/calendars/${old.body.id}/disconnect`).set(as(ctx.a));
  assert.deepEqual(r.body.feeds, []);
  assert.deepEqual(await fromCalendars(ctx.a), []);
  assert.equal((ctx.db.prepare('SELECT COUNT(*) AS n FROM calendar_events').get() as { n: number }).n, 0);
});

test('migrasi 12: link Luma lama pindah ke kalender tersambung tanpa agenda dobel', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mimi-kal-'));
  try {
    const path = join(dir, 'uji.db');
    const old = openDatabase(path, 11);
    old.prepare("INSERT INTO users (id, google_sub, email, name, created_at) VALUES ('u1', 'g-1', 'iqlima.uji@contoh.id', 'Iqlima', 1)").run();
    old.prepare("INSERT INTO luma_feeds (owner_id, url, last_ok_at, last_try_at, last_error, created_at, summary) VALUES ('u1', ?, 5, 5, NULL, 1, '[]')").run(FEED_A);
    old.prepare("INSERT INTO luma_events (owner_id, uid, client_id, hash, dismissed, start_at) VALUES ('u1', 'evt-kelas@events.lu.ma', 'luma-lama0000001', 'h', 0, 9)").run();
    old.close();
    const db = openDatabase(path);
    assert.deepEqual(db.prepare('SELECT id, kind, url FROM calendar_feeds').all(), [{ id: 'luma-u1', kind: 'luma', url: FEED_A }]);
    assert.deepEqual(db.prepare('SELECT feed_id, uid, client_id FROM calendar_events').all(), [{ feed_id: 'luma-u1', uid: 'evt-kelas@events.lu.ma', client_id: 'luma-lama0000001' }]);
    assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE name = 'luma_feeds'").get(), undefined);
    db.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('pengingat acara Luma: 28 jam, 24 jam, 6 jam, 2 jam, dan 30 menit sebelum mulai', () => {
  const tz = 'Asia/Jakarta';
  const at = (o: { dueAt: number }) => new Date(o.dueAt).toLocaleString('sv-SE', { timeZone: tz }).slice(0, 16);
  const ev = occurrencesOf({ time: '2026-12-05T19:00', source: 'luma' }, tz);
  assert.deepEqual(ev.map(o => [o.lead, at(o)]), [
    ['h28', '2026-12-04 15:00'], ['h24', '2026-12-04 19:00'], ['h6', '2026-12-05 13:00'], ['h2', '2026-12-05 17:00'], ['m30', '2026-12-05 18:30']]);
  assert.deepEqual(ev.map(o => leadText(o.lead, { time: '2026-12-05T19:00' }, o.dueAt, tz)), [
    'Besok jam 19.00 ada acara, jangan lupa ya ♡', 'Besok jam 19.00 ada acara, jangan lupa ya ♡', 'Nanti jam 19.00 ada acara, jangan lupa ya ♡',
    'Dua jam lagi acaranya mulai, siap-siap ya ♡', '30 menit lagi acaranya mulai, yuk berangkat ♡']);
  // Acara jam 03.00: 28 jam sebelumnya masih lusa dari sudut pandang pengingat.
  const dini = occurrencesOf({ time: '2026-12-05T03:00', source: 'luma' }, tz)[0];
  assert.equal(leadText(dini.lead, { time: '2026-12-05T03:00' }, dini.dueAt, tz), 'Lusa jam 03.00 ada acara, jangan lupa ya ♡');
  // Seharian: malam sebelumnya 19.00 dan pagi harinya 07.00.
  assert.deepEqual(occurrencesOf({ time: '2026-12-05T00:00', source: 'luma', allDay: true }, tz).map(o => [o.lead, at(o)]), [['eve', '2026-12-04 19:00'], ['morning', '2026-12-05 07:00']]);
  // Agenda biasa dan kalender Google tetap satu pengingat pas jamnya.
  assert.deepEqual(occurrencesOf({ time: '2026-12-05T19:00', source: 'calendar' }, tz).map(o => [o.lead, at(o)]), [['due', '2026-12-05 19:00']]);
});

test('push acara Luma: lima kali, yang jatuh di jam tenang dilewati, bukan ditunda', async () => {
  feeds[FEED_A] = { status: 200, text: ics([kelas]) };
  await ctx.cal.connect(ctx.ids['cred-a'], FEED_A, NOW);
  // Jam tenang 12.00 sampai 14.00: pengingat 6 jam sebelumnya (13.00) dilewati.
  await ctx.http.post('/v1/telegram/settings').set(as(ctx.a)).send({ quietStart: 12 * 60, quietEnd: 14 * 60 });
  const { createECDH, randomBytes } = await import('node:crypto');
  const ecdh = createECDH('prime256v1'); ecdh.generateKeys();
  await ctx.http.post('/v1/push/subscribe').set(as(ctx.a)).send({ subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/uji-luma', keys: { p256dh: ecdh.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url') } } });
  const push = ctx.app.get(Push);
  for (const [hm, d] of [['15:00', '2026-12-04'], ['19:00', '2026-12-04'], ['13:00', '2026-12-05'], ['14:00', '2026-12-05'], ['17:00', '2026-12-05'], ['18:30', '2026-12-05'], ['19:00', '2026-12-05']])
    await push.tick(wib(hm, d));
  const agenda = sent.filter(m => m.type === 'agenda');
  assert.deepEqual(agenda.map(m => m.title), ['Besok jam 19.00 ada acara, jangan lupa ya ♡', 'Besok jam 19.00 ada acara, jangan lupa ya ♡',
    'Dua jam lagi acaranya mulai, siap-siap ya ♡', '30 menit lagi acaranya mulai, yuk berangkat ♡']);
  assert.match(agenda[0].body, /Tempat: Kopi Senja, Depok/);
  assert.equal(agenda[0].actions[0].title, 'Tidak usah ingetin lagi');
});

test('feed berformat Luma asli: jam UTC, baris terlipat, link di deskripsi, semua TENTATIVE', () => {
  const text = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Luma//Luma//EN', 'X-WR-CALNAME:Luma', 'BEGIN:VEVENT',
    'DTSTART:20261111T050000Z', 'DTEND:20261111T090000Z', 'DTSTAMP:20261201T000000Z', 'ORGANIZER;CN="Komunitas Uji":MAILTO:calendar-invite@lu.ma',
    'UID:evt-UjiAbc123@events.lu.ma', 'SUMMARY:Zero to Hero: Belajar Seharian di Kantor Uji Kebayoran Baru Jakarta Sel', ' atan',
    'DESCRIPTION:Dapatkan info terbaru dan kelola pendaftaran di https://luma.com/', ' ujiacara1\\n\\nHadir bersama Komunitas Uji.',
    'LOCATION:Gedung Uji\\, Kebayoran Baru\\, Jakarta Selatan', 'GEO:-6.2;106.8', 'SEQUENCE:0', 'STATUS:TENTATIVE', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const r = readFeed(text, 'Asia/Jakarta', NOW)!;
  assert.equal(r.events.length, 1);
  const ev = r.events[0];
  assert.equal(ev.title, 'Zero to Hero: Belajar Seharian di Kantor Uji Kebayoran Baru Jakarta Selatan');
  assert.equal(ev.startAt, Date.parse('2026-11-11T12:00:00+07:00'));
  assert.equal(ev.place, 'Gedung Uji, Kebayoran Baru, Jakarta Selatan');
  assert.equal(ev.url, 'https://luma.com/ujiacara1');
  assert.equal(readFeed('<html></html>', 'Asia/Jakarta'), null);
  // TZID IANA tanpa VTIMEZONE memakai zona itu sendiri.
  const mks = readFeed(['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:a', 'DTSTART;TZID=Asia/Makassar:20261205T190000', 'SUMMARY:Makassar', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n'), 'Asia/Jakarta', NOW)!;
  assert.equal(mks.events[0].startAt, Date.parse('2026-12-05T19:00:00+08:00'));
});

test('sampul acara Luma diambil sekali dari halaman acaranya; judul panjang dipotong rapi', async () => {
  const owner = ctx.ids['cred-a'];
  const long = 'IDCloudHost National Youth Digitalk 2026 - Vibe Coding: Ketika Bahasa Manusia Menjadi Bahasa Pemrograman';
  feeds[FEED_A] = { status: 200, text: ics([{ ...kelas, title: long }, { ...meetup, desc: 'Tanpa link' }]) };
  feeds['https://luma.com/ujiacara'] = { status: 200, text: '<html><head><meta property="og:image" content="https://images.lumacdn.com/cdn-cgi/image/width=800/event-social/ab/sosial.png"></head><body><script>{"cover_url":"https://images.lumacdn.com/event-covers/ab/1234abcd-uji.png"}</script></body></html>' };
  const { id } = await ctx.cal.connect(owner, FEED_A, NOW);
  const mine = await fromCalendars(ctx.a);
  const k = mine.find(i => i.title.startsWith('IDCloudHost'));
  assert.equal(k.title, 'IDCloudHost National Youth Digitalk 2026 - Vibe Coding: Ketika Bahasa Manusia Menjadi Bahasa…');
  assert.ok(k.note.startsWith(long), 'judul lengkap ada di catatan');
  assert.equal(k.image, 'https://images.lumacdn.com/cdn-cgi/image/format=auto,fit=cover,dpr=2,quality=75,width=240,height=240/event-covers/ab/1234abcd-uji.png');
  assert.equal(mine.find(i => i.title.startsWith('Meetup')).image, undefined, 'tanpa link acara, tanpa sampul');
  // Putaran berikutnya tidak membuka halaman acara lagi dan tidak menulis ulang agenda.
  fetched = [];
  const seq = (ctx.db.prepare("SELECT value FROM counters WHERE name = 'seq'").get() as { value: number }).value;
  await ctx.cal.refresh(owner, id, NOW + 31 * 60000);
  assert.deepEqual(fetched, [FEED_A]);
  assert.equal((ctx.db.prepare("SELECT value FROM counters WHERE name = 'seq'").get() as { value: number }).value, seq);
  assert.equal((await fromCalendars(ctx.a)).find(i => i.clientId === k.clientId).image, k.image);
});

test('pembaca sampul: hanya CDN gambar Luma; judul pendek tidak diubah', () => {
  assert.equal(coverOf('<meta property="og:image" content="https://images.lumacdn.com/cdn-cgi/image/width=800/event-social/x/y.png">'), 'https://images.lumacdn.com/cdn-cgi/image/width=800/event-social/x/y.png');
  assert.equal(coverOf('<meta property="og:image" content="https://jahat.id/x.png">'), null);
  assert.equal(coverOf('<meta property="og:image" content="https://images.lumacdn.com/x.png&quot; onerror=alert(1)">'), null);
  assert.equal(coverOf('tidak ada gambar'), null);
  assert.equal(shortTitle('Kelas Desain UI'), 'Kelas Desain UI');
  assert.ok(shortTitle('a'.repeat(150)).length <= 100);
});

// Kalender raksasa buatan: banyak acara tunggal dengan judul panjang (sekitar 7 MB).
const raksasa = () => ['BEGIN:VCALENDAR', 'VERSION:2.0',
  ...Array.from({ length: 20000 }, (_, i) => ['BEGIN:VEVENT', 'UID:raksasa-' + i, 'DTSTART:' + z(wib('19:00', '2026-12-05')), 'SUMMARY:Acara ' + i + ' ' + 'x'.repeat(300), 'END:VEVENT']).flat(),
  'END:VCALENDAR'].join('\r\n');

test('pembaca di worker sama hasilnya dengan pembaca langsung; acara harian sejak lama tetap sampai ke minggu ini', async () => {
  const text = ics([kelas, meetup]);
  assert.deepEqual(await parseIsolated()(text, 'Asia/Jakarta', NOW), readFeed(text, 'Asia/Jakarta', NOW));
  assert.equal(await parseIsolated()('<html></html>', 'Asia/Jakarta', NOW), null);
  // Acara harian sejak 2005 (lebih dari 7.000 kejadian sebelum hari ini): kejadian minggu ini tetap terbaca.
  const harian = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:piket@contoh.id', 'DTSTART;TZID=Asia/Jakarta:20050101T070000', 'RRULE:FREQ=DAILY', 'SUMMARY:Piket pagi', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const r = readFeed(harian, 'Asia/Jakarta', NOW)!;
  assert.ok(r.events.some(ev => ev.startAt === wib('07:00', '2026-12-02')), 'kejadian besok ada');
  assert.ok(r.events.length >= 85 && r.events.length <= 95, 'hanya 30 hari lalu sampai 60 hari ke depan: ' + r.events.length);
  assert.equal(r.truncated, false);
  // Batas jumlah acara per kalender.
  const big = readFeed(['BEGIN:VCALENDAR', ...Array.from({ length: MAX_OCCURRENCES + 500 }, (_, i) => ['BEGIN:VEVENT', 'UID:b' + i, 'DTSTART:20261205T120000Z', 'SUMMARY:B', 'END:VEVENT']).flat(), 'END:VCALENDAR'].join('\r\n'), 'Asia/Jakarta', NOW)!;
  assert.equal(big.events.length, MAX_OCCURRENCES);
  assert.equal(big.truncated, true);
});

test('kalender terlalu berat: hanya kalender itu ditandai, agenda lama tetap, server tetap melayani', async () => {
  const owner = ctx.ids['cred-a'];
  feeds[FEED_A] = { status: 200, text: ics([later(kelas, 3)]) };
  const { id } = await ctx.cal.connect(owner, FEED_A, Date.now());
  assert.equal((await fromCalendars(ctx.a)).length, 1);
  // Batas memori kecil: worker dihentikan pengawas, thread utama tetap hidup.
  ctx.cal.parse = parseIsolated({ timeoutMs: 20000, memoryMb: 1 });
  feeds[FEED_A] = { status: 200, text: raksasa() };
  const pending = ctx.cal.refresh(owner, id, Date.now() + 31 * 60000);
  const list = await ctx.http.get('/v1/calendars').set(as(ctx.a));
  assert.equal(list.status, 200, 'server menjawab selagi kalender dibaca');
  const r = await pending;
  assert.equal(r.error, 'too_heavy');
  assert.match(r.message, /terlalu besar atau rumit/);
  assert.equal((await fromCalendars(ctx.a)).length, 1, 'agenda lama tidak hilang');
  // Batas waktu: hasilnya sama.
  ctx.cal.parse = parseIsolated({ timeoutMs: 1, memoryMb: 160 });
  feeds[FEED_B] = { status: 200, text: ics([meetup]) };
  const res = await ctx.http.post('/v1/calendars/connect').set(as(ctx.a)).send({ url: FEED_B });
  assert.equal(res.status, 400);
  assert.equal(res.body.code, 'feed_too_heavy');
  assert.ok(!JSON.stringify(res.body).includes('icssk-ujiB'), 'link tidak dikirim balik');
  // Batas normal: kalender kembali terbaca.
  ctx.cal.parse = parseIsolated();
  feeds[FEED_A] = { status: 200, text: ics([later(kelas, 3), later(meetup, 4)]) };
  const ok = await ctx.cal.refresh(owner, id, Date.now() + 62 * 60000);
  assert.equal(ok.error, null);
  assert.equal((await fromCalendars(ctx.a)).length, 2);
});
