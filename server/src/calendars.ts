// Kalender tersambung: Luma, Google Kalender, Outlook, dan Apple (iCloud) lewat link iCal rahasia.
// Iqlima menempel link sekali; server mengambilnya tiap 30 menit dan menjadikan acaranya Agenda,
// jadi web dan HP selalu terbarui tanpa impor manual.
// Link itu seperti kunci: siapa pun yang memegangnya bisa membaca kalendernya. Jadi link hanya disimpan
// di server, tidak pernah dikirim balik ke browser atau HP, dan tidak pernah masuk log.
// Server hanya mau mengambil dari domain penyedia yang dikenal (termasuk saat dialihkan), supaya fitur ini
// tidak bisa dipakai untuk menyuruh server membuka alamat lain.
import { BadRequestException, Body, Controller, Get, HttpCode, Inject, Injectable, NotFoundException, OnModuleDestroy, Param, Post, Req, UseGuards } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import ICAL from 'ical.js';
import { DB, Db } from './db';
import { AuthGuard, AuthedRequest, tooMany } from './auth';
import { ItemData, Items } from './items';
import { stamp, toEpoch, validZone, wallNow } from './telegram/time';

// Seberapa sering tiap kalender diambil di latar: Luma 5 menit (pendaftaran acara cepat berubah), lainnya 15 menit.
// Selama web atau aplikasi HP terbuka, kalender juga dicek paling lama tiap 2 menit lewat refresh-stale.
export const FEED_EVERY_MS: Record<'luma' | 'other', number> = { luma: 5 * 60000, other: 15 * 60000 };
export const OPEN_GAP_MS = 2 * 60000;
const MAX_REDIRECTS = 3;
const MAX_FEEDS = 5;
const MAX_EVENTS = 300;
const MAX_EXPANSION = 5000;
const PAST_MS = 12 * 3600000;
const AHEAD_MS = 400 * 86400000;
const REPEAT_AHEAD_MS = 60 * 86400000;
const RECENT_MS = 30 * 86400000;
const REFRESH_GAP_MS = 60000;

export type FeedKind = 'luma' | 'google' | 'outlook' | 'apple';
export const kindNames: Record<FeedKind, string> = { luma: 'Luma', google: 'Google Kalender', outlook: 'Outlook', apple: 'Kalender Apple' };
const maxBytes: Record<FeedKind, number> = { luma: 2 * 1024 * 1024, google: 10 * 1024 * 1024, outlook: 10 * 1024 * 1024, apple: 10 * 1024 * 1024 };

const under = (h: string, root: string) => h === root || h.endsWith('.' + root);
// Domain tiap penyedia. Pengalihan hanya diikuti ke domain penyedia yang sama.
export function feedKind(host: string): FeedKind | null {
  const h = host.toLowerCase();
  if (under(h, 'lu.ma') || under(h, 'luma.com')) return 'luma';
  if (h === 'calendar.google.com' || h === 'www.google.com') return 'google';
  if (['outlook.office365.com', 'outlook.office.com', 'outlook.live.com'].includes(h)) return 'outlook';
  if (h.endsWith('.icloud.com')) return 'apple';
  return null;
}
const redirectOk = (kind: FeedKind, host: string) => {
  const h = host.toLowerCase();
  if (kind === 'google') return feedKind(h) === 'google' || under(h, 'googleusercontent.com');
  return feedKind(h) === kind;
};
export const lumaHost = (host: string) => feedKind(host) === 'luma';

// Link yang ditempel: https:// atau webcal:// ke domain penyedia yang dikenal. Hasilnya alamat https dan jenisnya.
export function normalizeFeedUrl(input: unknown): { url: string; kind: FeedKind } | null {
  if (typeof input !== 'string') return null;
  const raw = input.trim().replace(/^webcals?:\/\//i, 'https://');
  if (!raw || raw.length > 1500) return null;
  let url: URL;
  try { url = new URL(raw); } catch { return null; }
  const kind = feedKind(url.hostname);
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443') || !kind) return null;
  url.hash = '';
  return { url: url.href, kind };
}

export type FeedFetch = (url: string, limit: number) => Promise<{ status: number; text: string; location?: string }>;

export const realFeedFetch: FeedFetch = async (url, limit) => {
  const res = await fetch(url, {
    redirect: 'manual',
    signal: AbortSignal.timeout(20000),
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
      if (size > limit) { await reader.cancel(); throw new FeedError('too_big'); }
      chunks.push(value);
    }
  }
  return { status: res.status, text: Buffer.concat(chunks).toString('utf8') };
};

export class FeedError extends Error {
  constructor(public code: 'unreachable' | 'not_found' | 'http' | 'not_calendar' | 'too_big' | 'bad_redirect') { super(code); }
}

export const feedMessages: Record<string, string> = {
  unreachable: 'Kalendernya belum bisa dihubungi. Mimi coba lagi nanti.',
  not_found: 'Link kalender ini sudah tidak berlaku atau dibuat ulang. Salin link yang baru, ya.',
  http: 'Penyedia kalender sedang bermasalah. Mimi coba lagi nanti.',
  not_calendar: 'Ini bukan link kalender. Salin link iCal (biasanya berakhiran .ics atau diawali webcal://), bukan link halaman.',
  too_big: 'Kalender ini terlalu besar untuk dibaca.',
  bad_redirect: 'Link ini mengarah ke luar penyedia kalender, jadi tidak dibuka.',
};

// ---------- Pembaca iCal (ical.js: acara berulang, pengecualian, dan zona waktu) ----------
export interface FeedEvent {
  uid: string; title: string; startAt: number | null; endAt: number | null; day?: string; endDay?: string;
  place?: string; url?: string; description?: string; status?: string;
}

// Jam dari ical.js ke epoch. Zona yang dikenal (UTC atau VTIMEZONE di feed) dihitung ical.js;
// jam tanpa zona atau dengan nama zona IANA tanpa VTIMEZONE dihitung dengan zona itu atau zona pemilik.
function epochOf(t: ICAL.Time, tzid: string | undefined, tz: string): number | null {
  const zone = t.zone?.tzid;
  if (zone && zone !== 'floating') return t.toUnixTime() * 1000;
  const p = (n: number) => String(n).padStart(2, '0');
  const at = toEpoch(`${t.year}-${p(t.month)}-${p(t.day)}T${p(t.hour)}:${p(t.minute)}`, tzid && validZone(tzid) ? tzid : tz);
  return at == null ? null : at + t.second * 1000;
}
const dayOf = (t: ICAL.Time) => `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`;

export function readFeed(source: string, tz: string, now = Date.now(), repeatAheadMs = REPEAT_AHEAD_MS): { events: FeedEvent[]; uids: Set<string>; name: string } | null {
  if (!/^BEGIN:VCALENDAR\s*$/m.test(source)) return null;
  let root: ICAL.Component;
  try { root = new ICAL.Component(ICAL.parse(source)); } catch { return null; }
  if (root.name !== 'vcalendar') return null;
  for (const zone of root.getAllSubcomponents('vtimezone')) { try { ICAL.TimezoneService.register(zone); } catch { /* zona rusak dilewati */ } }
  const name = String(root.getFirstPropertyValue('x-wr-calname') || '').trim().slice(0, 80);
  const all = root.getAllSubcomponents('vevent');
  const exceptions = all.filter(v => v.hasProperty('recurrence-id'));
  const events: FeedEvent[] = [];
  const uids = new Set<string>();
  const text = (v: ICAL.Component, key: string) => String(v.getFirstPropertyValue(key) ?? '').trim();

  const build = (uid: string, item: ICAL.Event, start: ICAL.Time, end: ICAL.Time | null, startTz?: string, endTz?: string): FeedEvent | null => {
    const v = item.component;
    const ev: FeedEvent = {
      uid,
      title: (text(v, 'summary') || 'Acara').replace(/\s+/g, ' ').slice(0, 300),
      startAt: null, endAt: null,
      status: text(v, 'status').toUpperCase() || undefined,
    };
    if (start.isDate) {
      ev.day = dayOf(start);
      ev.endDay = end?.isDate ? dayOf(end) : undefined;
    } else {
      ev.startAt = epochOf(start, startTz, tz);
      if (ev.startAt == null) return null;
      ev.endAt = end && !end.isDate ? epochOf(end, endTz ?? startTz, tz) : null;
    }
    const place = text(v, 'location').replace(/\s+/g, ' ');
    if (place) ev.place = place.slice(0, 160);
    const description = text(v, 'description');
    if (description) ev.description = description;
    const links = [text(v, 'url'), ...(description.match(/https:\/\/[^\s<>"')]+/g) || [])];
    for (const link of links) {
      if (!link) continue;
      try { if (feedKind(new URL(link).hostname)) { ev.url = link.slice(0, 300); break; } } catch { /* bukan URL */ }
    }
    return ev;
  };

  for (const v of all) {
    if (v.hasProperty('recurrence-id')) continue;
    const uid = text(v, 'uid');
    if (!uid || uid.length > 250 || !v.hasProperty('dtstart')) continue;
    uids.add(uid);
    let event: ICAL.Event;
    try { event = new ICAL.Event(v); } catch { continue; }
    for (const ex of exceptions) if (text(ex, 'uid') === uid) { try { event.relateException(ex); } catch { /* pengecualian rusak */ } }
    const startTz = v.getFirstProperty('dtstart')?.getParameter('tzid') as string | undefined;
    const endTz = v.getFirstProperty('dtend')?.getParameter('tzid') as string | undefined;
    if (!event.isRecurring()) {
      const ev = build(uid, event, event.startDate, event.endDate, startTz, endTz);
      if (ev) events.push(ev);
      continue;
    }
    // Acara berulang: hanya kejadian dari 12 jam lalu sampai 60 hari ke depan. Aturan per jam/menit/detik dilewati.
    const freq = String((v.getFirstPropertyValue('rrule') as ICAL.Recur | null)?.freq || '');
    if (['SECONDLY', 'MINUTELY', 'HOURLY'].includes(freq)) continue;
    try {
      const it = event.iterator();
      for (let n = 0, t = it.next(); t && n < MAX_EXPANSION; n++, t = it.next()) {
        const d = event.getOccurrenceDetails(t);
        const at = d.startDate.isDate ? toEpoch(dayOf(d.startDate) + 'T00:00', tz) : epochOf(d.startDate, startTz, tz);
        if (at == null) continue;
        if (at > now + repeatAheadMs) break;
        if (at < now - PAST_MS - RECENT_MS) continue;
        const ev = build(`${uid}|${d.recurrenceId.toString()}`, d.item, d.startDate, d.endDate, startTz, endTz);
        if (ev) { events.push(ev); uids.add(ev.uid); }
      }
    } catch { /* aturan berulang yang tidak terbaca dilewati */ }
  }
  return { events, uids, name };
}

// Bentuk titipan agenda dari satu acara. Acara Luma memakai source "luma" (pengingat berseri mulai 28 jam sebelumnya).
// Judul titipan paling panjang 100 karakter: dipotong di batas kata dengan elipsis; judul lengkap masuk catatan.
export function shortTitle(title: string) {
  if (title.length <= 100) return title;
  const cut = title.slice(0, 99);
  const space = cut.lastIndexOf(' ');
  return (space > 60 ? cut.slice(0, space) : cut).replace(/[\s:,;.-]+$/, '') + '…';
}

// Sampul acara Luma dari halaman acaranya: gambar sampul asli (event-covers), atau gambar bagikan (og:image).
// Dikecilkan lewat layanan gambar Luma supaya ringan di HP.
export function coverOf(html: string): string | null {
  const cover = /https:\/\/images\.lumacdn\.com\/(?:[\w-]+\/)*?(event-covers\/[\w-]+\/[\w-]+\.(?:png|jpe?g|webp|gif|avif))/i.exec(html);
  if (cover) return 'https://images.lumacdn.com/cdn-cgi/image/format=auto,fit=cover,dpr=2,quality=75,width=240,height=240/' + cover[1];
  const og = /<meta[^>]+property=["']og:image["'][^>]+content=["'](https:\/\/images\.lumacdn\.com\/[^"'<>\s]+)["']/i.exec(html)
    || /<meta[^>]+content=["'](https:\/\/images\.lumacdn\.com\/[^"'<>\s]+)["'][^>]+property=["']og:image["']/i.exec(html);
  const url = og?.[1].replace(/&amp;/g, '&');
  return url && url.length <= 500 && /^https:\/\/images\.lumacdn\.com\/[\w\-./=,%]+$/.test(url) ? url : null;
}

export function agendaOf(ev: FeedEvent, kind: FeedKind, tz: string): Omit<ItemData, 'clientId' | 'done'> | null {
  // Feed pribadi Luma menandai semua acara STATUS:TENTATIVE, termasuk yang sudah pasti, jadi status itu tidak ditampilkan.
  // Baris deskripsi yang memuat link acara dibuang utuh (link-nya sudah ditulis sendiri), supaya tidak tersisa kalimat menggantung.
  const rest = (ev.description || '').split('\n').filter(line => !ev.url || !line.includes(ev.url)).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  const title = shortTitle(ev.title);
  const note = [title !== ev.title ? ev.title : '', ev.url && kind === 'luma' ? 'Link Luma: ' + ev.url : ev.url ? 'Link: ' + ev.url : '', rest.slice(0, 1200)].filter(Boolean).join('\n\n').slice(0, 2000);
  const base = { kind: 'agenda' as const, title, note, source: kind === 'luma' ? 'luma' as const : 'calendar' as const, icsId: ev.uid.slice(0, 300), ...(ev.place ? { place: ev.place } : {}) };
  if (ev.day) {
    const tomorrow = new Date(Date.parse(ev.day + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
    return { ...base, time: ev.day + 'T00:00', allDay: true, endDay: (ev.endDay || tomorrow).replaceAll('-', '') };
  }
  if (ev.startAt == null) return null;
  const end = ev.endAt && ev.endAt > ev.startAt ? ev.endAt : ev.startAt + 3600000;
  return { ...base, time: stamp(wallNow(ev.startAt, tz)), startUTC: new Date(ev.startAt).toISOString(), endUTC: new Date(end).toISOString() };
}

// Paling banyak 10 acara mendatang dan 5 acara 30 hari terakhir, tanpa catatan atau link.
function summaryOf(events: FeedEvent[], kind: FeedKind, tz: string, now: number): string {
  const rows = events.filter(ev => ev.status !== 'CANCELLED').flatMap(ev => {
    const item = agendaOf(ev, kind, tz);
    const at = item ? toEpoch(item.time, tz) : null;
    return item && at != null && at >= now - RECENT_MS && at <= now + AHEAD_MS
      ? [{ at, row: { title: item.title, time: item.time, ...(item.place ? { place: item.place } : {}), ...(item.allDay ? { allDay: true } : {}) } }] : [];
  });
  const ahead = rows.filter(r => r.at >= now).sort((a, b) => a.at - b.at).slice(0, 10);
  const past = rows.filter(r => r.at < now).sort((a, b) => b.at - a.at).slice(0, 5);
  return JSON.stringify([...ahead, ...past].map(r => r.row));
}

// Luma memakai id lama (luma-<hash UID>) supaya agenda yang sudah ada tidak dobel.
const clientIdOf = (feedId: string, kind: FeedKind, uid: string) => kind === 'luma'
  ? 'luma-' + createHash('sha256').update(uid).digest('hex').slice(0, 24)
  : 'cal-' + createHash('sha256').update(feedId + '\n' + uid).digest('hex').slice(0, 24);
const hashOf = (a: object) => createHash('sha256').update(JSON.stringify(a)).digest('hex').slice(0, 32);

interface FeedRow { id: string; owner_id: string; kind: FeedKind; url: string; name: string; last_ok_at: number | null; last_try_at: number | null; last_error: string | null; created_at: number; summary: string }
interface EventRow { uid: string; client_id: string; hash: string; dismissed: number; start_at: number; image: string | null }
interface Seen { title: string; time: string; place?: string; allDay?: boolean }

@Injectable()
export class Calendars implements OnModuleDestroy {
  fetcher: FeedFetch = realFeedFetch;
  private timer?: NodeJS.Timeout;
  private running = false;
  // Tiap percobaan sambung membuat server membuka penyedia kalender: dibatasi 5 kali per menit per pemilik.
  private attempts = new Map<string, number[]>();
  constructor(@Inject(DB) private db: Db, private items: Items) {}

  private zone(owner: string) {
    const tz = (this.db.prepare('SELECT timezone FROM users WHERE id = ?').get(owner) as { timezone: string } | undefined)?.timezone;
    return tz && validZone(tz) ? tz : 'Asia/Jakarta';
  }
  private feed(owner: string, id: string) { return this.db.prepare('SELECT * FROM calendar_feeds WHERE owner_id = ? AND id = ?').get(owner, id) as FeedRow | undefined; }
  private feeds(owner: string) { return this.db.prepare('SELECT * FROM calendar_feeds WHERE owner_id = ? ORDER BY created_at').all(owner) as FeedRow[]; }
  lumaFeed(owner: string) { return this.db.prepare("SELECT * FROM calendar_feeds WHERE owner_id = ? AND kind = 'luma' ORDER BY created_at LIMIT 1").get(owner) as FeedRow | undefined; }

  describe(f: FeedRow, now = Date.now()) {
    const upcoming = (this.db.prepare(`SELECT COUNT(*) AS n FROM calendar_events e JOIN items i ON i.owner_id = e.owner_id AND i.client_id = e.client_id
      WHERE e.feed_id = ? AND e.dismissed = 0 AND i.deleted = 0 AND e.start_at >= ?`).get(f.id, now - PAST_MS) as { n: number }).n;
    const tz = this.zone(f.owner_id);
    return {
      id: f.id, kind: f.kind, provider: kindNames[f.kind], name: f.name, host: new URL(f.url).hostname,
      lastOkAt: f.last_ok_at, lastTryAt: f.last_try_at,
      error: f.last_error, message: f.last_error ? feedMessages[f.last_error] || feedMessages.http : '',
      upcoming,
      // Yang terbaca: mendatang (masuk Agenda) dan 30 hari terakhir (hanya ditampilkan).
      events: (JSON.parse(f.summary || '[]') as Seen[]).map(e => ({ ...e, past: (toEpoch(e.time, tz) ?? 0) < now })),
    };
  }
  list(owner: string, now = Date.now()) { return { feeds: this.feeds(owner).map(f => this.describe(f, now)) }; }

  async download(url: string, kind: FeedKind): Promise<string> {
    let current = url;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      let res;
      try { res = await this.fetcher(current, maxBytes[kind]); } catch (e) { throw e instanceof FeedError ? e : new FeedError('unreachable'); }
      if (res.status >= 300 && res.status < 400) {
        if (!res.location) throw new FeedError('http');
        let next: URL;
        try { next = new URL(res.location, current); } catch { throw new FeedError('bad_redirect'); }
        if (next.protocol !== 'https:' || !redirectOk(kind, next.hostname) || next.username || next.password) throw new FeedError('bad_redirect');
        current = next.href;
        continue;
      }
      if ([401, 403, 404, 410].includes(res.status)) throw new FeedError('not_found');
      if (res.status < 200 || res.status >= 300) throw new FeedError('http');
      return res.text;
    }
    throw new FeedError('bad_redirect');
  }

  // Ambil feed lalu samakan agenda. Kegagalan disimpan sebagai kode, tanpa isi link.
  async refresh(owner: string, id: string, now = Date.now()) {
    const f = this.feed(owner, id);
    if (!f) throw new NotFoundException({ code: 'not_found', message: 'Kalender ini sudah tidak tersambung.' });
    this.db.prepare('UPDATE calendar_feeds SET last_try_at = ? WHERE id = ?').run(now, f.id);
    try {
      const text = await this.download(f.url, f.kind);
      const tz = this.zone(owner);
      const parsed = readFeed(text, tz, now);
      if (!parsed) throw new FeedError('not_calendar');
      // Kalau link diganti atau diputus selagi menunggu, hasil ini dibuang.
      if (this.feed(owner, id)?.url !== f.url) return this.describe(this.feed(owner, id) || f, now);
      this.db.transaction(() => {
        this.apply(f, parsed.events, parsed.uids, tz, now);
        this.db.prepare('UPDATE calendar_feeds SET last_ok_at = ?, last_error = NULL, summary = ?, name = ? WHERE id = ?')
          .run(now, summaryOf(parsed.events, f.kind, tz, now), parsed.name || f.name, f.id);
      })();
      await this.covers(f, parsed.events, now);
    } catch (e) {
      const code = e instanceof FeedError ? e.code : 'unreachable';
      console.warn(JSON.stringify({ calendar: 'refresh', kind: f.kind, code }));
      this.db.prepare('UPDATE calendar_feeds SET last_error = ? WHERE id = ? AND url = ?').run(code, f.id, f.url);
    }
    return this.describe(this.feed(owner, id)!, now);
  }

  apply(f: FeedRow, events: FeedEvent[], uids: Set<string>, tz: string, now: number) {
    const owner = f.owner_id;
    const known = new Map((this.db.prepare('SELECT uid, client_id, hash, dismissed, start_at, image FROM calendar_events WHERE feed_id = ?').all(f.id) as EventRow[]).map(r => [r.uid, r]));
    // Acara yang sama di dua kalender tersambung (misalnya acara Luma juga ada di Google Kalender) hanya dibuat sekali.
    const elsewhere = this.db.prepare('SELECT 1 FROM calendar_events WHERE owner_id = ? AND uid = ? AND feed_id != ?');
    const wanted = events
      .filter(ev => ev.status !== 'CANCELLED')
      .map(ev => {
        const item = agendaOf(ev, f.kind, tz);
        const image = known.get(ev.uid)?.image;
        return { ev, item: item && image ? { ...item, image } : item };
      })
      .filter((x): x is { ev: FeedEvent; item: NonNullable<ReturnType<typeof agendaOf>> } => !!x.item)
      .map(x => ({ ...x, startAt: toEpoch(x.item.time, tz) ?? 0 }))
      .filter(x => x.startAt >= now - PAST_MS && x.startAt <= now + AHEAD_MS)
      .sort((a, b) => a.startAt - b.startAt)
      .slice(0, MAX_EVENTS);
    const upsert = this.db.prepare(`INSERT INTO calendar_events (feed_id, owner_id, uid, client_id, hash, dismissed, start_at) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(feed_id, uid) DO UPDATE SET hash = excluded.hash, dismissed = excluded.dismissed, start_at = excluded.start_at`);
    const drop = this.db.prepare('DELETE FROM calendar_events WHERE feed_id = ? AND uid = ?');
    this.db.transaction(() => {
      const kept = new Set<string>();
      for (const { ev, item, startAt } of wanted) {
        const row = known.get(ev.uid);
        if (!row && elsewhere.get(owner, ev.uid, f.id)) continue;
        kept.add(ev.uid);
        const clientId = row?.client_id || clientIdOf(f.id, f.kind, ev.uid);
        const hash = hashOf(item);
        // Agenda dari kalender yang dihapus Iqlima di perangkatnya tidak dimunculkan lagi.
        if (row && (row.dismissed || this.items.deleted(owner, clientId))) { upsert.run(f.id, owner, ev.uid, clientId, row.hash, 1, startAt); continue; }
        if (row && row.hash === hash && this.items.get(owner, clientId)) continue;
        const current = this.items.get(owner, clientId);
        // Jam berubah: tanda selesai dan tunda dilepas supaya pengingat jadwal baru tetap datang.
        const sameTime = current?.time === item.time;
        this.items.put(owner, { ...item, clientId, done: sameTime ? current?.done === true : false, ...(sameTime && current?.snoozeUntil ? { snoozeUntil: current.snoozeUntil } : {}) }, now);
        upsert.run(f.id, owner, ev.uid, clientId, hash, 0, startAt);
      }
      // Hilang dari feed (dibatalkan, keluar dari acara, dihapus di kalender) atau berstatus batal:
      // agenda yang belum lewat ikut dihapus.
      for (const [uid, row] of known) {
        if (kept.has(uid)) continue;
        const cancelled = events.some(ev => ev.uid === uid && ev.status === 'CANCELLED');
        if (!uids.has(uid) || cancelled) {
          if (row.start_at > now && !row.dismissed) this.items.remove(owner, row.client_id, now);
          drop.run(f.id, uid);
        } else if (row.start_at < now - PAST_MS) {
          // Sudah lewat jendela: agenda tetap ada sebagai riwayat, catatan sinkronnya dibuang.
          drop.run(f.id, uid);
        }
      }
    })();
  }

  // Sampul acara Luma: halaman acaranya dibuka sekali per acara (paling banyak 10 per putaran), hasilnya disimpan.
  // Gagal atau tidak ada sampul tidak mengganggu agenda.
  async covers(f: FeedRow, events: FeedEvent[], now: number) {
    if (f.kind !== 'luma') return;
    const pending = this.db.prepare('SELECT uid, client_id FROM calendar_events WHERE feed_id = ? AND image IS NULL AND dismissed = 0 AND start_at >= ? ORDER BY start_at LIMIT 10').all(f.id, now - PAST_MS) as { uid: string; client_id: string }[];
    const byUid = new Map(events.map(ev => [ev.uid, ev]));
    for (const row of pending) {
      const page = byUid.get(row.uid)?.url;
      let image = '';
      if (page) {
        try { image = coverOf(await this.download(page, 'luma')) || ''; } catch { image = ''; }
      }
      this.db.transaction(() => {
        const still = this.db.prepare('UPDATE calendar_events SET image = ? WHERE feed_id = ? AND uid = ? AND image IS NULL').run(image, f.id, row.uid).changes;
        const item = still && image ? this.items.get(f.owner_id, row.client_id) : undefined;
        if (item) {
          const { updatedAt, ...rest } = item;
          this.items.put(f.owner_id, { ...rest, image }, now);
          // Hash ikut diperbarui supaya putaran berikutnya tidak menulis ulang.
          const fresh = agendaOf(byUid.get(row.uid)!, f.kind, this.zone(f.owner_id));
          if (fresh) this.db.prepare('UPDATE calendar_events SET hash = ? WHERE feed_id = ? AND uid = ?').run(hashOf({ ...fresh, image }), f.id, row.uid);
        }
      })();
    }
  }

  async connect(owner: string, raw: unknown, now = Date.now()) {
    const recent = (this.attempts.get(owner) || []).filter(t => t > now - 60000);
    if (recent.length >= 5) throw tooMany();
    this.attempts.set(owner, [...recent, now]);
    const target = normalizeFeedUrl(raw);
    if (!target) throw new BadRequestException({ code: 'bad_url', message: 'Tempel link iCal dari Luma, Google Kalender, Outlook, atau Kalender Apple (diawali https:// atau webcal://).' });
    const existing = this.db.prepare('SELECT * FROM calendar_feeds WHERE owner_id = ? AND url = ?').get(owner, target.url) as FeedRow | undefined;
    if (!existing && this.feeds(owner).length >= MAX_FEEDS) throw new BadRequestException({ code: 'too_many_feeds', message: `Paling banyak ${MAX_FEEDS} kalender. Putuskan salah satu dulu, ya.` });
    let text: string;
    try { text = await this.download(target.url, target.kind); }
    catch (e) {
      const code = e instanceof FeedError ? e.code : 'unreachable';
      throw new BadRequestException({ code: 'feed_' + code, message: feedMessages[code] || feedMessages.http });
    }
    const tz = this.zone(owner);
    const parsed = readFeed(text, tz, now);
    if (!parsed) throw new BadRequestException({ code: 'feed_not_calendar', message: feedMessages.not_calendar });
    const id = existing?.id || randomBytes(9).toString('hex');
    this.db.transaction(() => {
      this.db.prepare(`INSERT INTO calendar_feeds (id, owner_id, kind, url, name, last_ok_at, last_try_at, last_error, created_at, summary) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
        ON CONFLICT(id) DO UPDATE SET name = excluded.name, last_ok_at = excluded.last_ok_at, last_try_at = excluded.last_try_at, last_error = NULL, summary = excluded.summary`)
        .run(id, owner, target.kind, target.url, parsed.name, now, now, existing?.created_at ?? now, summaryOf(parsed.events, target.kind, tz, now));
      this.apply(this.feed(owner, id)!, parsed.events, parsed.uids, tz, now);
    })();
    await this.covers(this.feed(owner, id)!, parsed.events, now);
    return this.describe(this.feed(owner, id)!, now);
  }

  async refreshNow(owner: string, id: string, now = Date.now()) {
    const f = this.feed(owner, id);
    if (f?.last_try_at && f.last_try_at > now - REFRESH_GAP_MS) throw tooMany();
    return this.refresh(owner, id, now);
  }

  // Putuskan: link dihapus, agenda dari kalender itu yang belum lewat dan belum selesai ikut dihapus.
  disconnect(owner: string, id: string, now = Date.now()) {
    const f = this.feed(owner, id);
    if (!f) return this.list(owner, now);
    this.db.transaction(() => {
      for (const r of this.db.prepare('SELECT client_id, start_at, dismissed FROM calendar_events WHERE feed_id = ?').all(f.id) as EventRow[]) {
        const item = this.items.get(owner, r.client_id);
        if (!r.dismissed && r.start_at > now && item && !item.done) this.items.remove(owner, r.client_id, now);
      }
      this.db.prepare('DELETE FROM calendar_feeds WHERE id = ?').run(f.id);
    })();
    return this.list(owner, now);
  }

  start(everyMs: number) {
    if (this.timer) return;
    this.timer = setInterval(() => { this.tick().catch(e => console.error('kalender gagal', e instanceof Error ? e.message : e)); }, everyMs);
    this.timer.unref?.();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  // Web atau aplikasi HP sedang dibuka: kalender pemilik yang terakhir dicek lebih dari 2 menit lalu diambil sekarang,
  // supaya acara yang baru didaftar langsung masuk Agenda pada sinkron berikutnya.
  async refreshStale(owner: string, now = Date.now()) {
    const stale = this.db.prepare('SELECT id FROM calendar_feeds WHERE owner_id = ? AND (last_try_at IS NULL OR last_try_at <= ?) ORDER BY last_try_at LIMIT 5').all(owner, now - OPEN_GAP_MS) as { id: string }[];
    for (const f of stale) await this.refresh(owner, f.id, now);
    return { refreshed: stale.length };
  }

  // Satu per satu supaya penyedia tidak dibanjiri; Luma paling sering 5 menit sekali, lainnya 15 menit.
  async tick(now = Date.now()) {
    if (this.running) return 0;
    this.running = true;
    try {
      const due = this.db.prepare(`SELECT owner_id, id FROM calendar_feeds
        WHERE last_try_at IS NULL OR last_try_at <= CASE kind WHEN 'luma' THEN ? ELSE ? END ORDER BY last_try_at LIMIT 20`)
        .all(now - FEED_EVERY_MS.luma, now - FEED_EVERY_MS.other) as { owner_id: string; id: string }[];
      for (const f of due) await this.refresh(f.owner_id, f.id, now);
      return due.length;
    } finally { this.running = false; }
  }
}

@Controller('v1/calendars')
@UseGuards(AuthGuard)
export class CalendarsController {
  constructor(private calendars: Calendars) {}

  @Get()
  list(@Req() req: AuthedRequest) { return this.calendars.list(req.user.id); }

  @Post('connect')
  @HttpCode(200)
  connect(@Req() req: AuthedRequest, @Body() body: { url?: unknown }) { return this.calendars.connect(req.user.id, body?.url); }

  // Dipanggil web dan HP sebelum sinkron titipan. Murah bila semua kalender baru saja dicek.
  @Post('refresh-stale')
  @HttpCode(200)
  refreshStale(@Req() req: AuthedRequest) { return this.calendars.refreshStale(req.user.id); }

  @Post(':id/refresh')
  @HttpCode(200)
  refresh(@Req() req: AuthedRequest, @Param('id') id: string) { return this.calendars.refreshNow(req.user.id, id); }

  @Post(':id/disconnect')
  @HttpCode(200)
  disconnect(@Req() req: AuthedRequest, @Param('id') id: string) { return this.calendars.disconnect(req.user.id, id); }
}

// Untuk aplikasi HP hp-118 sampai hp-120 yang masih memanggil /v1/luma.
@Controller('v1/luma')
@UseGuards(AuthGuard)
export class LumaController {
  constructor(private calendars: Calendars) {}

  @Get()
  status(@Req() req: AuthedRequest) {
    const f = this.calendars.lumaFeed(req.user.id);
    return f ? { connected: true, ...this.calendars.describe(f) } : { connected: false };
  }

  @Post('connect')
  @HttpCode(200)
  async connect(@Req() req: AuthedRequest, @Body() body: { url?: unknown }) {
    if (normalizeFeedUrl(body?.url)?.kind !== 'luma') throw new BadRequestException({ code: 'bad_url', message: 'Tempel link kalender dari Luma, ya.' });
    return { connected: true, ...(await this.calendars.connect(req.user.id, body?.url)) };
  }

  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() req: AuthedRequest) {
    const f = this.calendars.lumaFeed(req.user.id);
    return f ? { connected: true, ...(await this.calendars.refreshNow(req.user.id, f.id)) } : { connected: false };
  }

  @Post('disconnect')
  @HttpCode(200)
  disconnect(@Req() req: AuthedRequest) {
    const f = this.calendars.lumaFeed(req.user.id);
    if (f) this.calendars.disconnect(req.user.id, f.id);
    return { connected: false };
  }
}
