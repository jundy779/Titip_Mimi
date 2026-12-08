// Pembaca iCal untuk kalender tersambung (ical.js: acara berulang, pengecualian, dan zona waktu).
// Dipisah dari calendars.ts supaya bisa dijalankan di worker terpisah (calendar-worker.ts) tanpa memuat
// NestJS atau database: kalender yang besar atau rumit tidak boleh membuat server tersendat atau kehabisan memori.
import ICAL from 'ical.js';
import { toEpoch, validZone } from './telegram/time';

export type FeedKind = 'luma' | 'google' | 'outlook' | 'apple';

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
export const redirectOk = (kind: FeedKind, host: string) => {
  const h = host.toLowerCase();
  if (kind === 'google') return feedKind(h) === 'google' || under(h, 'googleusercontent.com');
  return feedKind(h) === kind;
};

export interface FeedEvent {
  uid: string; title: string; startAt: number | null; endAt: number | null; day?: string; endDay?: string;
  place?: string; url?: string; description?: string; status?: string;
}
export interface ParsedFeed { events: FeedEvent[]; uids: string[]; name: string; truncated: boolean }

const PAST_MS = 12 * 3600000;
const RECENT_MS = 30 * 86400000;
const SLACK_MS = 7 * 86400000;
export const REPEAT_AHEAD_MS = 60 * 86400000;
// Batas kerja satu kalender. Langkah = satu kejadian acara berulang yang dihitung (murah, tanpa rincian).
export const MAX_STEPS = 400000;
export const MAX_OCCURRENCES = 3000;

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

export function readFeed(source: string, tz: string, now = Date.now(), repeatAheadMs = REPEAT_AHEAD_MS): ParsedFeed | null {
  if (!/^BEGIN:VCALENDAR\s*$/m.test(source)) return null;
  let root: ICAL.Component;
  try { root = new ICAL.Component(ICAL.parse(source)); } catch { return null; }
  if (root.name !== 'vcalendar') return null;
  for (const zone of root.getAllSubcomponents('vtimezone')) { try { ICAL.TimezoneService.register(zone); } catch { /* zona rusak dilewati */ } }
  const name = String(root.getFirstPropertyValue('x-wr-calname') || '').trim().slice(0, 80);
  const text = (v: ICAL.Component, key: string) => String(v.getFirstPropertyValue(key) ?? '').trim();
  const all = root.getAllSubcomponents('vevent');
  // Pengecualian acara berulang dikelompokkan per UID sekali jalan (bukan dicari ulang untuk tiap acara).
  const exceptions = new Map<string, ICAL.Component[]>();
  for (const v of all) if (v.hasProperty('recurrence-id')) {
    const uid = text(v, 'uid');
    exceptions.set(uid, [...(exceptions.get(uid) || []), v]);
  }
  const events: FeedEvent[] = [];
  const uids = new Set<string>();
  let steps = 0, truncated = false;
  const from = now - PAST_MS - RECENT_MS, until = now + repeatAheadMs;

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
    const description = text(v, 'description').slice(0, 4000);
    if (description) ev.description = description;
    const links = [text(v, 'url'), ...(description.match(/https:\/\/[^\s<>"')]+/g) || [])];
    for (const link of links) {
      if (!link) continue;
      try { if (feedKind(new URL(link).hostname)) { ev.url = link.slice(0, 300); break; } } catch { /* bukan URL */ }
    }
    return ev;
  };

  for (const v of all) {
    if (events.length >= MAX_OCCURRENCES || steps >= MAX_STEPS) { truncated = true; break; }
    if (v.hasProperty('recurrence-id')) continue;
    const uid = text(v, 'uid');
    if (!uid || uid.length > 250 || !v.hasProperty('dtstart')) continue;
    uids.add(uid);
    let event: ICAL.Event;
    try { event = new ICAL.Event(v); } catch { continue; }
    for (const ex of exceptions.get(uid) || []) { try { event.relateException(ex); } catch { /* pengecualian rusak */ } }
    const startTz = v.getFirstProperty('dtstart')?.getParameter('tzid') as string | undefined;
    const endTz = v.getFirstProperty('dtend')?.getParameter('tzid') as string | undefined;
    if (!event.isRecurring()) {
      const ev = build(uid, event, event.startDate, event.endDate, startTz, endTz);
      if (ev) events.push(ev);
      continue;
    }
    // Acara berulang: hanya kejadian dari 30 hari lalu sampai 60 hari ke depan yang dirinci. Kejadian di luar itu
    // hanya dihitung (murah), jadi acara harian sejak bertahun-tahun lalu tetap sampai ke minggu ini.
    // Aturan per jam/menit/detik dilewati.
    const freq = String((v.getFirstPropertyValue('rrule') as ICAL.Recur | null)?.freq || '');
    if (['SECONDLY', 'MINUTELY', 'HOURLY'].includes(freq)) continue;
    try {
      const it = event.iterator();
      for (let t = it.next(); t; t = it.next()) {
        if (++steps >= MAX_STEPS || events.length >= MAX_OCCURRENCES) { truncated = true; break; }
        const rough = t.isDate ? toEpoch(dayOf(t) + 'T00:00', tz) : epochOf(t, startTz, tz);
        if (rough == null) continue;
        // Pengecualian bisa memindahkan kejadian beberapa hari, jadi jendela kasarnya dilebarkan seminggu.
        if (rough > until + SLACK_MS) break;
        if (rough < from - SLACK_MS) continue;
        const d = event.getOccurrenceDetails(t);
        const at = d.startDate.isDate ? toEpoch(dayOf(d.startDate) + 'T00:00', tz) : epochOf(d.startDate, startTz, tz);
        if (at == null || at > until || at < from) continue;
        const ev = build(`${uid}|${d.recurrenceId.toString()}`, d.item, d.startDate, d.endDate, startTz, endTz);
        if (ev) { events.push(ev); uids.add(ev.uid); }
      }
    } catch { /* aturan berulang yang tidak terbaca dilewati */ }
  }
  return { events, uids: [...uids], name, truncated };
}
