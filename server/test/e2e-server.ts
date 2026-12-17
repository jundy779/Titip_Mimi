// Server uji untuk tes browser: verifier Google palsu, Telegram palsu, dan database sementara.
// Jangan dipakai di produksi.
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import type { Express } from 'express';
import { createApp } from '../src/app';
import { loadConfig } from '../src/config';
import { openDatabase } from '../src/db';
import { TelegramApi, TelegramError } from '../src/telegram/api';
import { Reminders } from '../src/telegram/reminders';
import { Push, PushSender } from '../src/push';
import { Calendars } from '../src/calendars';

const people: Record<string, { sub: string; email: string; emailVerified: boolean; name: string }> = {
  'cred-a': { sub: 'g-111', email: 'iqlima.uji@contoh.id', emailVerified: true, name: 'Uji A' },
  'cred-b': { sub: 'g-222', email: 'jundy.uji@contoh.id', emailVerified: true, name: 'Uji B' },
};
const calls: { method: string; params: unknown }[] = [];
let id = 900;
const photo = process.env.FAKE_PHOTO ? readFileSync(process.env.FAKE_PHOTO) : Buffer.from('JPG');
const telegram: TelegramApi = {
  async call(method, params = {}) {
    calls.push({ method, params });
    if (method === 'getFile') return { file_path: 'photos/uji.jpg', file_size: photo.length } as any;
    return { message_id: id++ } as any;
  },
  async download() { return { body: Readable.toWeb(Readable.from([photo])) as any, type: 'image/jpeg', length: photo.length }; },
  // Unggahan dari web: Telegram palsu membalas seperti pesan berisi file yang diterima.
  async upload(method, params, field, file) {
    calls.push({ method, params: { ...params, [field]: file.name, size: file.data.length } });
    const n = id++;
    const f = { file_id: 'up-file-' + n, file_unique_id: 'up' + n, file_size: file.data.length };
    return { message_id: n, ...(field === 'photo' ? { photo: [{ ...f, width: 800, height: 600 }] } : { [field]: { ...f, file_name: file.name, mime_type: file.type } }) } as any;
  },
};
// Layanan push palsu: mencatat pesan (sudah berupa JSON) tanpa mengirim ke internet.
const pushes: { endpoint: string; msg: unknown }[] = [];
const pushSender: PushSender = { async send(sub, payload) { pushes.push({ endpoint: sub.endpoint, msg: JSON.parse(payload) }); return 201; } };
(async () => {
  const withTelegram = process.env.FAKE_TELEGRAM === '1';
  // FAKE_TELEGRAM=profil: tanpa token di server, bot dipasang dari Profil dengan token uji di bawah.
  const fromProfile = process.env.FAKE_TELEGRAM === 'profil';
  const GOOD = '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw';
  const factory = (token: string): TelegramApi => ({
    async call(method, params = {}) {
      if (method === 'getMe') { if (token !== GOOD) throw new TelegramError(401, 'Unauthorized'); return { id: 1, is_bot: true, username: 'MimiIqlimaUjiBot' } as any; }
      return telegram.call(method, params);
    },
    download: telegram.download,
    upload: telegram.upload,
  });
  const config = loadConfig({
    STATIC_DIR: process.env.STATIC_DIR, GOOGLE_CLIENT_ID: 'uji-e2e', ALLOWED_EMAILS: 'iqlima.uji@contoh.id,jundy.uji@contoh.id',
    ...(withTelegram ? { TELEGRAM_BOT_TOKEN: '1:uji', TELEGRAM_BOT_USERNAME: 'TitipMimiUjiBot', TELEGRAM_WEBHOOK_SECRET: 'rahasia-e2e-0123456789', TELEGRAM_MODE: 'webhook' } : {}),
  } as NodeJS.ProcessEnv);
  const app = await createApp(config, openDatabase(':memory:'), { async verify(c) { if (!people[c]) throw new Error('x'); return people[c]; } }, false, withTelegram ? telegram : null, fromProfile ? factory : null, pushSender);
  if (withTelegram || fromProfile) {
    const server = app.getHttpAdapter().getInstance() as Express;
    server.get('/__uji/telegram', (_req, res) => { res.json(calls); });
    server.post('/__uji/tick', async (req, res) => { res.json(await app.get(Reminders).tick(Number(req.query.now) || Date.now())); });
  }
  {
    const server = app.getHttpAdapter().getInstance() as Express;
    server.get('/__uji/push', (_req, res) => { res.json(pushes); });
    server.post('/__uji/push-tick', async (req, res) => { res.json(await app.get(Push).tick(Number(req.query.now) || Date.now())); });
  }
  // Luma tiruan berformat feed pribadi Luma asli (jam UTC, baris terlipat, link di deskripsi, STATUS:TENTATIVE, tanpa URL).
  // Link yang mengandung "uji" membalas satu acara yang baru lewat dan dua yang akan datang; selain itu halaman biasa.
  app.get(Calendars).fetcher = async url => {
    if (!url.includes('uji')) return { status: 200, text: '<!doctype html><title>Acara</title>' };
    if (url.startsWith('https://luma.com/')) {
      // Halaman acara tiruan dengan sampul di CDN gambar Luma (tes browser mencegatnya).
      return { status: 200, text: `<html><head><meta property="og:image" content="https://images.lumacdn.com/event-social/uji/sosial.png"></head><body><script>{"cover_url":"https://images.lumacdn.com/event-covers/uji/${url.split('/').pop()}.png"}</script></body></html>` };
    }
    if (url.startsWith('https://calendar.google.com/')) {
      // Google tiruan: kuliah tiap Senin 08.00 WIB dengan VTIMEZONE.
      return { status: 200, text: ['BEGIN:VCALENDAR', 'VERSION:2.0', 'X-WR-CALNAME:Kuliah Iqlima', 'BEGIN:VTIMEZONE', 'TZID:Asia/Jakarta', 'BEGIN:STANDARD', 'DTSTART:19700101T000000',
        'TZOFFSETFROM:+0700', 'TZOFFSETTO:+0700', 'END:STANDARD', 'END:VTIMEZONE', 'BEGIN:VEVENT', 'UID:kuliah-uji@google.com',
        'DTSTART;TZID=Asia/Jakarta:20261207T080000', 'DTEND;TZID=Asia/Jakarta:20261207T100000', 'RRULE:FREQ=WEEKLY;BYDAY=MO', 'SUMMARY:Kuliah Statistika',
        'LOCATION:Gedung C\\, Kampus Uji', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n') };
    }
    const z = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const day = 86400000, at = Date.now();
    const ev = (uid: string, title: string, start: number, place: string) => ['BEGIN:VEVENT', 'DTSTART:' + z(start), 'DTEND:' + z(start + 2 * 3600000), 'DTSTAMP:' + z(at),
      'ORGANIZER;CN="Komunitas Uji":MAILTO:calendar-invite@lu.ma', `UID:${uid}@events.lu.ma`, 'SUMMARY:' + title,
      'DESCRIPTION:Dapatkan info terbaru dan kelola pendaftaran di https://luma.com/', ' ' + uid.toLowerCase() + '\\n\\nSampai jumpa.',
      'LOCATION:' + place.replace(/,/g, '\\,'), 'GEO:-6.2;106.8', 'SEQUENCE:0', 'STATUS:TENTATIVE', 'END:VEVENT'];
    return { status: 200, text: ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Luma//Luma//EN',
      ...ev('evt-UjiLalu1', 'Talk Karier Data', at - 5 * day, 'Daring'),
      ...ev('evt-UjiKelas2', 'Kelas Desain UI', at + 2 * day, 'Kopi Senja, Depok'),
      ...ev('evt-UjiMeetup3', 'Meetup Flutter Jakarta', at + 5 * day, 'GoWork Senayan, Jakarta'), 'END:VCALENDAR'].join('\r\n') };
  };
  await app.listen(Number(process.env.PORT) || 4400, '127.0.0.1');
  console.log('e2e server siap');
})();
