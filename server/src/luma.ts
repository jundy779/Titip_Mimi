// Acara Luma yang Iqlima daftar masuk ke Agenda otomatis.
// Luma memberi satu link iCal pribadi (Pengaturan > Calendar Syncing) berisi acara yang dia ikuti.
// Link itu seperti kunci: siapa pun yang memegangnya bisa melihat daftar acaranya. Jadi link hanya
// disimpan di server, tidak pernah dikirim balik ke browser atau HP, dan tidak pernah masuk log.
// Server hanya mau mengambil dari domain Luma (lu.ma, luma.com, dan subdomainnya), termasuk saat dialihkan,
// supaya fitur ini tidak bisa dipakai untuk menyuruh server membuka alamat lain.
import { BadRequestException, Body, Controller, Get, HttpCode, Inject, Injectable, OnModuleDestroy, Post, Req, UseGuards } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DB, Db } from './db';
import { AuthGuard, AuthedRequest, tooMany } from './auth';
import { ItemData, Items } from './items';
import { stamp, toEpoch, validZone, wallNow } from './telegram/time';

export const LUMA_EVERY_MS = 30 * 60000;
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_EVENTS = 300;
const MAX_REDIRECTS = 3;
const PAST_MS = 12 * 3600000;
const AHEAD_MS = 400 * 86400000;
const REFRESH_GAP_MS = 60000;
const RECENT_MS = 30 * 86400000;

export type LumaFetch = (url: string) => Promise<{ status: number; text: string; location?: string }>;

export function lumaHost(host: string) {
  const h = host.toLowerCase();
  return h === 'lu.ma' || h === 'luma.com' || h.endsWith('.lu.ma') || h.endsWith('.luma.com');
}

// Link yang ditempel Iqlima: https:// atau webcal:// ke domain Luma. Hasilnya alamat https yang siap diambil.
export function normalizeFeedUrl(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const raw = input.trim().replace(/^webcals?:\/\//i, 'https://');
  if (!raw || raw.length > 1000) return null;
  let url: URL;
  try { url = new URL(raw); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443') || !lumaHost(url.hostname)) return null;
  url.hash = '';
  return url.href;
}

export const realLumaFetch: LumaFetch = async url => {
  const res = await fetch(url, {
    redirect: 'manual',
    signal: AbortSignal.timeout(15000),
    headers: { Accept: 'text/calendar, text/plain;q=0.5', 'User-Agent': 'TitipMimi/1 (sinkron kalender pribadi)' },
  });
  if (res.status >= 300 && res.status < 400) return { status: res.status, text: '', location: res.headers.get('location') || undefined };
  const reader = res.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (reader) {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) { await reader.cancel(); throw new FeedError('too_big'); }
      chunks.push(value);
    }
  }
  return { status: res.status, text: Buffer.concat(chunks).toString('utf8') };
};

export class FeedError extends Error {
  constructor(public code: 'unreachable' | 'not_found' | 'http' | 'not_calendar' | 'too_big' | 'bad_redirect') { super(code); }
}

export const feedMessages: Record<string, string> = {
  unreachable: 'Luma belum bisa dihubungi. Mimi coba lagi nanti.',
  not_found: 'Link kalender ini sudah tidak berlaku. Salin ulang dari Luma, ya.',
  http: 'Luma sedang bermasalah. Mimi coba lagi nanti.',
  not_calendar: 'Ini bukan link kalender. Salin link dari Luma > Settings > Calendar Syncing, bukan link halaman acara.',
  too_big: 'Kalender ini terlalu besar untuk dibaca.',
  bad_redirect: 'Link ini mengarah ke luar Luma, jadi tidak dibuka.',
};

// ---------- Pembaca iCal (sama aturannya dengan src/scripts/calendar.js di web) ----------
export interface FeedEvent {
  uid: string; title: string; startAt: number | null; endAt: number | null; day?: string; endDay?: string;
  place?: string; url?: string; description?: string; status?: string;
}
const decode = (v: string) => v.replace(/\\([nN,;\\])/g, (_, c: string) => (c.toLowerCase() === 'n' ? '\n' : c));

function readStamp(key: string, value: string, tz: string): { at: number } | { day: string } | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(value.trim());
  if (!m) return null;
  const day = `${m[1]}-${m[2]}-${m[3]}`;
  if (!m[4]) return { day };
  if (m[7]) return { at: Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) };
  const zone = /;TZID="?([^";:]+)"?/i.exec(key)?.[1];
  const at = toEpoch(`${day}T${m[4]}:${m[5]}`, zone && validZone(zone) ? zone : tz);
  return at == null ? null : { at: at + Number(m[6]) * 1000 };
}

export function readFeed(source: string, tz: string): { events: FeedEvent[]; uids: Set<string> } | null {
  const unfolded = source.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '');
  if (!/^BEGIN:VCALENDAR$/m.test(unfolded)) return null;
  const events: FeedEvent[] = [];
  const uids = new Set<string>();
  for (const match of unfolded.matchAll(/^BEGIN:VEVENT\n([\s\S]*?)^END:VEVENT$/gm)) {
    const fields: Record<string, { key: string; value: string }> = {};
    for (const line of match[1].replace(/^BEGIN:VALARM\n[\s\S]*?^END:VALARM$/gm, '').split('\n')) {
      const colon = line.indexOf(':');
      if (colon < 1) continue;
      const key = line.slice(0, colon);
      fields[key.split(';')[0].toUpperCase()] = { key, value: line.slice(colon + 1) };
    }
    const uid = fields.UID?.value?.trim();
    if (!uid || uid.length > 300) continue;
    uids.add(uid);
    // Acara berulang dan pengecualiannya tidak dipakai Luma untuk tiket peserta; dilewati daripada salah jam.
    if (fields.RRULE || fields.RDATE || fields['RECURRENCE-ID'] || !fields.DTSTART) continue;
    const start = readStamp(fields.DTSTART.key, fields.DTSTART.value, tz);
    if (!start) continue;
    const end = fields.DTEND ? readStamp(fields.DTEND.key, fields.DTEND.value, tz) : null;
    const ev: FeedEvent = {
      uid,
      title: decode(fields.SUMMARY?.value || 'Acara Luma').trim().slice(0, 100) || 'Acara Luma',
      startAt: 'at' in start ? start.at : null,
      endAt: end && 'at' in end ? end.at : null,
      status: fields.STATUS?.value?.trim().toUpperCase(),
    };
    if ('day' in start) {
      ev.day = start.day;
      ev.endDay = end && 'day' in end ? end.day : undefined;
    }
    const place = decode(fields.LOCATION?.value || '').replace(/\s+/g, ' ').trim();
    if (place) ev.place = place.slice(0, 160);
    const description = decode(fields.DESCRIPTION?.value || '').trim();
    if (description) ev.description = description;
    const links = [fields.URL?.value?.trim(), ...(description.match(/https:\/\/[^\s<>"')]+/g) || [])];
    for (const link of links) {
      if (!link) continue;
      try { if (lumaHost(new URL(link).hostname)) { ev.url = link.slice(0, 300); break; } } catch { /* bukan URL */ }
    }
    events.push(ev);
  }
  return { events, uids };
}

// Bentuk titipan agenda dari satu acara. Catatan memuat status (bila belum pasti), link Luma, dan sebagian deskripsi.
export function agendaOf(ev: FeedEvent, tz: string): Omit<ItemData, 'clientId' | 'done'> | null {
  const kind = 'agenda' as const;
  // Feed pribadi Luma menandai semua acara STATUS:TENTATIVE, termasuk yang sudah pasti, jadi status itu tidak ditampilkan.
  const rest = (ev.description || '').replace(ev.url || '\u0000', '').replace(/\n{3,}/g, '\n\n').trim();
  const note = [ev.url ? 'Link Luma: ' + ev.url : '', rest.slice(0, 1200)].filter(Boolean).join('\n\n').slice(0, 2000);
  const base = { kind, title: ev.title, note, source: 'luma' as const, icsId: ev.uid, ...(ev.place ? { place: ev.place } : {}) };
  if (ev.day) {
    const tomorrow = new Date(Date.parse(ev.day + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
    return { ...base, time: ev.day + 'T00:00', allDay: true, endDay: (ev.endDay || tomorrow).replaceAll('-', '') };
  }
  if (ev.startAt == null) return null;
  const end = ev.endAt && ev.endAt > ev.startAt ? ev.endAt : ev.startAt + 3600000;
  return { ...base, time: stamp(wallNow(ev.startAt, tz)), startUTC: new Date(ev.startAt).toISOString(), endUTC: new Date(end).toISOString() };
}

// Paling banyak 10 acara mendatang dan 5 acara 30 hari terakhir, tanpa catatan atau link.
function summaryOf(events: FeedEvent[], tz: string, now: number): string {
  const rows = events.filter(ev => ev.status !== 'CANCELLED').flatMap(ev => {
    const item = agendaOf(ev, tz);
    const at = item ? toEpoch(item.time, tz) : null;
    return item && at != null && at >= now - RECENT_MS && at <= now + AHEAD_MS
      ? [{ at, row: { title: item.title, time: item.time, ...(item.place ? { place: item.place } : {}), ...(item.allDay ? { allDay: true } : {}) } }] : [];
  });
  const ahead = rows.filter(r => r.at >= now).sort((a, b) => a.at - b.at).slice(0, 10);
  const past = rows.filter(r => r.at < now).sort((a, b) => b.at - a.at).slice(0, 5);
  return JSON.stringify([...ahead, ...past].map(r => r.row));
}

const clientIdOf = (uid: string) => 'luma-' + createHash('sha256').update(uid).digest('hex').slice(0, 24);
const hashOf = (a: object) => createHash('sha256').update(JSON.stringify(a)).digest('hex').slice(0, 32);

interface FeedRow { owner_id: string; url: string; last_ok_at: number | null; last_try_at: number | null; last_error: string | null; created_at: number; summary: string }
interface Seen { title: string; time: string; place?: string; allDay?: boolean }
interface EventRow { uid: string; client_id: string; hash: string; dismissed: number; start_at: number }

@Injectable()
export class Luma implements OnModuleDestroy {
  fetcher: LumaFetch = realLumaFetch;
  private timer?: NodeJS.Timeout;
  private running = false;
  // Tiap percobaan sambung membuat server membuka Luma: dibatasi 5 kali per menit per pemilik.
  private attempts = new Map<string, number[]>();
  constructor(@Inject(DB) private db: Db, private items: Items) {}

  private zone(owner: string) {
    const tz = (this.db.prepare('SELECT timezone FROM users WHERE id = ?').get(owner) as { timezone: string } | undefined)?.timezone;
    return tz && validZone(tz) ? tz : 'Asia/Jakarta';
  }
  private feed(owner: string) { return this.db.prepare('SELECT * FROM luma_feeds WHERE owner_id = ?').get(owner) as FeedRow | undefined; }

  status(owner: string, now = Date.now()) {
    const f = this.feed(owner);
    if (!f) return { connected: false };
    const upcoming = (this.db.prepare(`SELECT COUNT(*) AS n FROM luma_events e JOIN items i ON i.owner_id = e.owner_id AND i.client_id = e.client_id
      WHERE e.owner_id = ? AND e.dismissed = 0 AND i.deleted = 0 AND e.start_at >= ?`).get(owner, now - PAST_MS) as { n: number }).n;
    return {
      connected: true,
      host: new URL(f.url).hostname,
      lastOkAt: f.last_ok_at, lastTryAt: f.last_try_at,
      error: f.last_error, message: f.last_error ? feedMessages[f.last_error] || feedMessages.http : '',
      upcoming,
      // Yang terbaca dari Luma: mendatang (masuk Agenda) dan 30 hari terakhir (hanya ditampilkan di sini).
      events: (JSON.parse(f.summary || '[]') as Seen[]).map(e => ({ ...e, past: (toEpoch(e.time, this.zone(owner)) ?? 0) < now })),
    };
  }

  async download(url: string): Promise<string> {
    let current = url;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      let res;
      try { res = await this.fetcher(current); } catch (e) { throw e instanceof FeedError ? e : new FeedError('unreachable'); }
      if (res.status >= 300 && res.status < 400) {
        if (!res.location) throw new FeedError('http');
        let next: URL;
        try { next = new URL(res.location, current); } catch { throw new FeedError('bad_redirect'); }
        if (next.protocol !== 'https:' || !lumaHost(next.hostname) || next.username || next.password) throw new FeedError('bad_redirect');
        current = next.href;
        continue;
      }
      if (res.status === 404 || res.status === 410 || res.status === 401 || res.status === 403) throw new FeedError('not_found');
      if (res.status < 200 || res.status >= 300) throw new FeedError('http');
      return res.text;
    }
    throw new FeedError('bad_redirect');
  }

  // Ambil feed lalu samakan agenda. Kegagalan disimpan sebagai kode, tanpa isi link.
  async refresh(owner: string, now = Date.now()) {
    const f = this.feed(owner);
    if (!f) return this.status(owner, now);
    this.db.prepare('UPDATE luma_feeds SET last_try_at = ? WHERE owner_id = ?').run(now, owner);
    try {
      const text = await this.download(f.url);
      const tz = this.zone(owner);
      const parsed = readFeed(text, tz);
      if (!parsed) throw new FeedError('not_calendar');
      // Kalau link diganti atau diputus selagi menunggu Luma, hasil ini dibuang.
      if (this.feed(owner)?.url !== f.url) return this.status(owner, now);
      this.apply(owner, parsed.events, parsed.uids, tz, now);
      this.db.prepare('UPDATE luma_feeds SET last_ok_at = ?, last_error = NULL, summary = ? WHERE owner_id = ?').run(now, summaryOf(parsed.events, tz, now), owner);
    } catch (e) {
      const code = e instanceof FeedError ? e.code : 'unreachable';
      console.warn(JSON.stringify({ luma: 'refresh', code }));
      this.db.prepare('UPDATE luma_feeds SET last_error = ? WHERE owner_id = ? AND url = ?').run(code, owner, f.url);
    }
    return this.status(owner, now);
  }

  apply(owner: string, events: FeedEvent[], uids: Set<string>, tz: string, now: number) {
    const known = new Map((this.db.prepare('SELECT uid, client_id, hash, dismissed, start_at FROM luma_events WHERE owner_id = ?').all(owner) as EventRow[]).map(r => [r.uid, r]));
    const wanted = events
      .filter(ev => ev.status !== 'CANCELLED')
      .map(ev => ({ ev, item: agendaOf(ev, tz) }))
      .filter((x): x is { ev: FeedEvent; item: NonNullable<ReturnType<typeof agendaOf>> } => !!x.item)
      .map(x => ({ ...x, startAt: toEpoch(x.item.time, tz) ?? 0 }))
      .filter(x => x.startAt >= now - PAST_MS && x.startAt <= now + AHEAD_MS)
      .sort((a, b) => a.startAt - b.startAt)
      .slice(0, MAX_EVENTS);
    const upsert = this.db.prepare(`INSERT INTO luma_events (owner_id, uid, client_id, hash, dismissed, start_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(owner_id, uid) DO UPDATE SET hash = excluded.hash, dismissed = excluded.dismissed, start_at = excluded.start_at`);
    this.db.transaction(() => {
      const kept = new Set<string>();
      for (const { ev, item, startAt } of wanted) {
        kept.add(ev.uid);
        const row = known.get(ev.uid);
        const clientId = row?.client_id || clientIdOf(ev.uid);
        const hash = hashOf(item);
        // Agenda Luma yang dihapus Iqlima di perangkatnya tidak dimunculkan lagi.
        if (row && (row.dismissed || this.items.deleted(owner, clientId))) { upsert.run(owner, ev.uid, clientId, row.hash, 1, startAt); continue; }
        if (row && row.hash === hash && this.items.get(owner, clientId)) continue;
        const current = this.items.get(owner, clientId);
        // Jam berubah: tanda selesai dan tunda dilepas supaya pengingat jadwal baru tetap datang.
        const sameTime = current?.time === item.time;
        this.items.put(owner, { ...item, clientId, done: sameTime ? current?.done === true : false, ...(sameTime && current?.snoozeUntil ? { snoozeUntil: current.snoozeUntil } : {}) }, now);
        upsert.run(owner, ev.uid, clientId, hash, 0, startAt);
      }
      // Hilang dari feed (dibatalkan, keluar dari acara) atau berstatus batal: agenda yang belum lewat ikut dihapus.
      for (const [uid, row] of known) {
        if (kept.has(uid)) continue;
        const cancelled = events.some(ev => ev.uid === uid && ev.status === 'CANCELLED');
        if (!uids.has(uid) || cancelled) {
          if (row.start_at > now && !row.dismissed) this.items.remove(owner, row.client_id, now);
          this.db.prepare('DELETE FROM luma_events WHERE owner_id = ? AND uid = ?').run(owner, uid);
        } else if (row.start_at < now - PAST_MS) {
          // Sudah lewat jendela: agenda tetap ada sebagai riwayat, catatan sinkronnya dibuang.
          this.db.prepare('DELETE FROM luma_events WHERE owner_id = ? AND uid = ?').run(owner, uid);
        }
      }
    })();
  }

  async connect(owner: string, raw: unknown, now = Date.now()) {
    const recent = (this.attempts.get(owner) || []).filter(t => t > now - 60000);
    if (recent.length >= 5) throw tooMany();
    this.attempts.set(owner, [...recent, now]);
    const url = normalizeFeedUrl(raw);
    if (!url) throw new BadRequestException({ code: 'bad_url', message: 'Tempel link kalender dari Luma (diawali https:// atau webcal:// dan berasal dari lu.ma atau luma.com).' });
    let text: string;
    try { text = await this.download(url); }
    catch (e) {
      const code = e instanceof FeedError ? e.code : 'unreachable';
      throw new BadRequestException({ code: 'feed_' + code, message: feedMessages[code] || feedMessages.http });
    }
    const tz = this.zone(owner);
    const parsed = readFeed(text, tz);
    if (!parsed) throw new BadRequestException({ code: 'feed_not_calendar', message: feedMessages.not_calendar });
    const old = this.feed(owner);
    this.db.transaction(() => {
      // Ganti link: agenda dari link lama tetap dicocokkan lewat UID acara, jadi tidak dobel.
      this.db.prepare(`INSERT INTO luma_feeds (owner_id, url, last_ok_at, last_try_at, last_error, created_at, summary) VALUES (?, ?, ?, ?, NULL, ?, ?)
        ON CONFLICT(owner_id) DO UPDATE SET url = excluded.url, last_ok_at = excluded.last_ok_at, last_try_at = excluded.last_try_at, last_error = NULL, summary = excluded.summary`)
        .run(owner, url, now, now, old?.created_at ?? now, summaryOf(parsed.events, tz, now));
      this.apply(owner, parsed.events, parsed.uids, tz, now);
    })();
    return this.status(owner, now);
  }

  async refreshNow(owner: string, now = Date.now()) {
    const f = this.feed(owner);
    if (f?.last_try_at && f.last_try_at > now - REFRESH_GAP_MS) throw tooMany();
    return this.refresh(owner, now);
  }

  // Putuskan: link dihapus, agenda Luma yang belum lewat dan belum selesai ikut dihapus.
  disconnect(owner: string, now = Date.now()) {
    this.db.transaction(() => {
      const rows = this.db.prepare('SELECT client_id, start_at, dismissed FROM luma_events WHERE owner_id = ?').all(owner) as EventRow[];
      for (const r of rows) {
        const item = this.items.get(owner, r.client_id);
        if (!r.dismissed && r.start_at > now && item && !item.done) this.items.remove(owner, r.client_id, now);
      }
      this.db.prepare('DELETE FROM luma_events WHERE owner_id = ?').run(owner);
      this.db.prepare('DELETE FROM luma_feeds WHERE owner_id = ?').run(owner);
    })();
    return { connected: false };
  }

  start(everyMs: number) {
    if (this.timer) return;
    this.timer = setInterval(() => { this.tick().catch(e => console.error('luma gagal', e instanceof Error ? e.message : e)); }, everyMs);
    this.timer.unref?.();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  // Satu per satu supaya Luma tidak dibanjiri; tiap link paling sering 30 menit sekali.
  async tick(now = Date.now()) {
    if (this.running) return 0;
    this.running = true;
    try {
      const due = this.db.prepare('SELECT owner_id FROM luma_feeds WHERE last_try_at IS NULL OR last_try_at <= ? ORDER BY last_try_at LIMIT 20').all(now - LUMA_EVERY_MS) as { owner_id: string }[];
      for (const f of due) await this.refresh(f.owner_id, now);
      return due.length;
    } finally { this.running = false; }
  }
}

@Controller('v1/luma')
@UseGuards(AuthGuard)
export class LumaController {
  constructor(private luma: Luma) {}

  @Get()
  status(@Req() req: AuthedRequest) { return this.luma.status(req.user.id); }

  @Post('connect')
  @HttpCode(200)
  connect(@Req() req: AuthedRequest, @Body() body: { url?: unknown }) { return this.luma.connect(req.user.id, body?.url); }

  @Post('refresh')
  @HttpCode(200)
  refresh(@Req() req: AuthedRequest) { return this.luma.refreshNow(req.user.id); }

  @Post('disconnect')
  @HttpCode(200)
  disconnect(@Req() req: AuthedRequest) { return this.luma.disconnect(req.user.id); }
}
