import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { DB, Db } from '../db';
import { ItemData, Items } from '../items';
import { TelegramError } from './api';
import { TelegramRuntime } from './runtime';
import { TelegramBot } from './bot';
import { humanTime, inQuiet, parseLocal, quietEnds, stamp, toEpoch, wallNow } from './time';
import { billsDue, billStillDue, billText } from '../bills';
import { reminderVia } from '../reminder-via';

// Pengingat terlambat lebih dari ini (misalnya server mati semalaman) tidak dikirim lagi,
// supaya Iqlima tidak diserbu pengingat lama sekaligus.
const CATCH_UP_MS = 6 * 3600000;
const LEASE_MS = 2 * 60000;
const BACKOFF = [60000, 5 * 60000, 15 * 60000, 60 * 60000];
const MAX_ATTEMPTS = 5;

// Satu kejadian = jadwal + tunda. Mengubah jam atau menunda membuat kejadian baru;
// kejadian yang sama tidak pernah dikirim dua kali (kunci utama di reminder_deliveries).
export function occurrenceOf(item: Pick<ItemData, 'time' | 'snoozeUntil'>, tz: string) {
  const at = toEpoch(item.time, tz);
  if (at == null) return null;
  const snooze = item.snoozeUntil && item.snoozeUntil > at ? item.snoozeUntil : 0;
  return { key: `${item.time}|${snooze}`, dueAt: snooze || at };
}

// Acara yang didaftar di Luma diingatkan berkali-kali mulai 28 jam sebelumnya supaya tidak lupa:
// 28 jam, 24 jam, 6 jam, 2 jam, dan 30 menit sebelum mulai. Yang jatuh di jam tenang dilewati (bukan ditunda),
// jadi dalam praktiknya 3 sampai 5 kali. Acara seharian: malam sebelumnya 19.00 dan pagi harinya 07.00.
export const LUMA_SERIES: { lead: Lead; before: number }[] = [
  { lead: 'h28', before: 28 * 3600000 }, { lead: 'h24', before: 24 * 3600000 }, { lead: 'h6', before: 6 * 3600000 },
  { lead: 'h2', before: 2 * 3600000 }, { lead: 'm30', before: 30 * 60000 },
];
export type Lead = 'h28' | 'h24' | 'h6' | 'h2' | 'm30' | 'eve' | 'morning' | 'snooze' | 'due';
export const seriesLead = (lead: Lead | undefined) => !!lead && lead !== 'snooze' && lead !== 'due';
export function occurrencesOf(item: Pick<ItemData, 'time' | 'snoozeUntil' | 'source' | 'allDay'>, tz: string): { key: string; dueAt: number; lead: Lead }[] {
  if (item.source !== 'luma') {
    const occ = occurrenceOf(item, tz);
    return occ ? [{ ...occ, lead: item.snoozeUntil && occ.dueAt === item.snoozeUntil ? 'snooze' : 'due' }] : [];
  }
  const start = toEpoch(item.time, tz), wall = parseLocal(item.time);
  if (start == null || !wall) return [];
  const at = (days: number, hour: number) => toEpoch(stamp(new Date(wall.getFullYear(), wall.getMonth(), wall.getDate() + days, hour, 0)), tz);
  const out: { key: string; dueAt: number; lead: Lead }[] = item.allDay
    ? ([['eve', at(-1, 19)], ['morning', at(0, 7)]] as [Lead, number | null][]).flatMap(([lead, dueAt]) => dueAt == null ? [] : [{ key: `${item.time}|${lead}`, dueAt, lead }])
    : LUMA_SERIES.map(s => ({ key: `${item.time}|${s.lead}`, dueAt: start - s.before, lead: s.lead }));
  if (item.snoozeUntil && item.snoozeUntil < start + 3600000) out.push({ key: `${item.time}|s${item.snoozeUntil}`, dueAt: item.snoozeUntil, lead: 'snooze' });
  return out;
}
const two = (n: number) => String(n).padStart(2, '0');
// Kalimat pembuka sesuai jarak ke acara, dihitung di zona pemilik ("Besok jam 19.00 ada acara").
export function leadText(lead: Lead | undefined, item?: Pick<ItemData, 'time' | 'allDay'>, dueAt?: number, tz?: string) {
  if (!seriesLead(lead) || !item || dueAt == null || !tz) return 'Mimi mau ingetin ♡';
  if (lead === 'h2') return 'Dua jam lagi acaranya mulai, siap-siap ya ♡';
  if (lead === 'm30') return '30 menit lagi acaranya mulai, yuk berangkat ♡';
  const ev = parseLocal(item.time), now = wallNow(dueAt, tz);
  if (!ev) return 'Mimi mau ingetin ♡';
  const days = Math.round((new Date(ev.getFullYear(), ev.getMonth(), ev.getDate()).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86400000);
  const when = days <= 0 ? 'Nanti' : days === 1 ? 'Besok' : days === 2 ? 'Lusa' : `${days} hari lagi`;
  return item.allDay ? `${when} ada acara seharian, jangan lupa ya ♡` : `${when} jam ${two(ev.getHours())}.${two(ev.getMinutes())} ada acara, jangan lupa ya ♡`;
}

interface Claimed { owner_id: string; client_id: string; occurrence: string; attempts: number }

@Injectable()
export class Reminders implements OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running = false;
  constructor(
    @Inject(DB) private db: Db,
    private items: Items,
    private bot: TelegramBot,
    private rt: TelegramRuntime,
  ) {}
  private get api() { return this.rt.api; }

  // Pengatur waktu selalu jalan; putaran tanpa bot aktif langsung selesai.
  start(everyMs: number) {
    if (this.timer) return;
    this.timer = setInterval(() => { this.tick().catch(e => console.error('pengingat gagal', e instanceof Error ? e.message : e)); }, everyMs);
    this.timer.unref?.();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  async tick(now = Date.now()) {
    if (!this.api || this.running) return { queued: 0, sent: 0, deferred: 0, skipped: 0, retry: 0, failed: 0 };
    this.running = true;
    try { const queued = this.queue(now); return { queued, ...(await this.deliver(now)) }; }
    finally { this.running = false; }
  }

  // Catat kejadian yang sudah jatuh tempo. INSERT OR IGNORE membuatnya aman dijalankan berulang.
  queue(now: number) {
    const rows = this.db.prepare(`SELECT i.owner_id, i.client_id, i.data, u.timezone FROM items i
      JOIN telegram_links l ON l.owner_id = i.owner_id JOIN users u ON u.id = i.owner_id
      WHERE i.kind = 'agenda' AND i.deleted = 0`).all() as { owner_id: string; client_id: string; data: string; timezone: string }[];
    const insert = this.db.prepare("INSERT OR IGNORE INTO reminder_deliveries (owner_id, client_id, occurrence, status, next_try) VALUES (?, ?, ?, 'pending', ?)");
    // Tagihan langganan dari kartu akun. Kejadiannya "bill|<tanggal>|<hari sebelum>".
    const accounts = this.db.prepare(`SELECT i.owner_id, i.client_id, i.data, u.timezone FROM items i
      JOIN telegram_links l ON l.owner_id = i.owner_id JOIN users u ON u.id = i.owner_id
      WHERE i.kind = 'account' AND i.deleted = 0`).all() as { owner_id: string; client_id: string; data: string; timezone: string }[];
    let queued = 0;
    this.db.transaction(() => {
      for (const r of accounts) {
        for (const due of billsDue(JSON.parse(r.data) as ItemData, wallNow(now, r.timezone))) queued += insert.run(r.owner_id, r.client_id, 'bill|' + due.key, now).changes;
      }
      for (const r of rows) {
        const item = JSON.parse(r.data) as ItemData;
        if (item.done || !item.time) continue;
        for (const occ of occurrencesOf(item, r.timezone)) {
          if (occ.dueAt > now || occ.dueAt < now - CATCH_UP_MS) continue;
          queued += insert.run(r.owner_id, r.client_id, occ.key, occ.dueAt).changes;
        }
      }
    })();
    return queued;
  }

  async deliver(now: number) {
    const tally = { sent: 0, deferred: 0, skipped: 0, retry: 0, failed: 0 };
    // Klaim atomik: dua putaran (atau dua proses) tidak bisa mengambil kejadian yang sama.
    const claimed = this.db.prepare(`UPDATE reminder_deliveries SET status = 'sending', lease_until = ?, attempts = attempts + 1
      WHERE (status IN ('pending','retry') AND next_try <= ?) OR (status = 'sending' AND lease_until < ?)
      RETURNING owner_id, client_id, occurrence, attempts`).all(now + LEASE_MS, now, now) as Claimed[];
    const set = (c: Claimed, fields: string, ...values: unknown[]) =>
      this.db.prepare(`UPDATE reminder_deliveries SET ${fields} WHERE owner_id = ? AND client_id = ? AND occurrence = ?`).run(...values, c.owner_id, c.client_id, c.occurrence);

    for (const c of claimed) {
      // Periksa ulang tepat sebelum mengirim: sambungan, pemilik, status selesai, jadwal, jam tenang.
      const link = this.db.prepare('SELECT chat_id FROM telegram_links WHERE owner_id = ?').get(c.owner_id) as { chat_id: number } | undefined;
      const user = this.db.prepare('SELECT timezone, quiet_start, quiet_end FROM users WHERE id = ?').get(c.owner_id) as { timezone: string; quiet_start: number | null; quiet_end: number | null } | undefined;
      const item = this.items.get(c.owner_id, c.client_id);
      const bill = c.occurrence.startsWith('bill|');
      const occ = item && user && !bill ? occurrencesOf(item, user.timezone).find(o => o.key === c.occurrence) : undefined;
      const valid = bill ? billStillDue(item, c.occurrence.slice(5)) : !!item && !item.done && item.kind === 'agenda' && !!occ;
      // "HP dan browser saja": pengingat agenda dan tagihan tidak dikirim lewat Telegram.
      const care = this.db.prepare('SELECT data FROM care_settings WHERE owner_id = ?').get(c.owner_id) as { data: string } | undefined;
      const hpOnly = reminderVia(care ? JSON.parse(care.data) : null) === 'hp';
      if (!link || !user || !item || !valid || hpOnly) {
        set(c, "status = 'skipped'"); tally.skipped++; continue;
      }
      if (inQuiet(now, user.timezone, user.quiet_start, user.quiet_end)) {
        // Pengingat berseri (acara Luma) masih punya pengingat lain, jadi yang jatuh di jam tenang dilewati.
        if (seriesLead(occ?.lead)) { set(c, "status = 'skipped', error = 'quiet'"); tally.skipped++; continue; }
        set(c, "status = 'pending', next_try = ?, attempts = attempts - 1", quietEnds(now, user.timezone, user.quiet_end!)); tally.deferred++; continue;
      }
      try {
        const messageId = bill
          ? (await this.api!.call<{ message_id?: number }>('sendMessage', { chat_id: link.chat_id, text: 'Tagihan langganan\n' + billText(item, Number(c.occurrence.split('|')[2])) }))?.message_id ?? null
          : await this.send(c.owner_id, link.chat_id, item, leadText(occ?.lead, item, occ?.dueAt, user.timezone));
        set(c, "status = 'sent', sent_at = ?, message_id = ?, error = ''", now, messageId); tally.sent++;
      } catch (error) {
        const e = error instanceof TelegramError ? error : new TelegramError(0, 'unknown');
        console.warn(JSON.stringify({ reminder: 'send', code: e.code, attempt: c.attempts }));
        if (e.gone) { this.bot.unlink(c.owner_id); set(c, "status = 'failed', error = 'gone'"); tally.failed++; }
        else if (c.attempts >= MAX_ATTEMPTS) { set(c, "status = 'failed', error = ?", String(e.code)); tally.failed++; }
        else {
          const wait = e.retryAfter ? e.retryAfter * 1000 : BACKOFF[Math.min(c.attempts - 1, BACKOFF.length - 1)];
          set(c, "status = 'retry', next_try = ?, error = ?", now + wait, String(e.code)); tally.retry++;
        }
      }
    }
    return tally;
  }

  // Satu panggilan API per pengingat (atomik): lampiran pertama ikut sebagai foto/video/dokumen.
  private async send(owner: string, chat: number, item: ItemData, lead = 'Mimi mau ingetin ♡'): Promise<number | null> {
    const where = item.place ? 'Tempat: ' + item.place : '';
    const text = [lead, item.title, humanTime(item.time), where, item.note ? '\n' + item.note.slice(0, 500) : ''].filter(Boolean).join('\n');
    const rows = [
      [{ text: item.source === 'luma' ? 'Tidak usah ingetin lagi' : 'Sudah selesai', callback_data: 'd:' + item.clientId }],
      [{ text: 'Tunda 10 menit', callback_data: `s:${item.clientId}:10` }, { text: 'Tunda 1 jam', callback_data: `s:${item.clientId}:60` }],
      ...((item.attachments?.length || 0) > 1 ? [[{ text: `Semua lampiran (${item.attachments!.length})`, callback_data: 'f:' + item.clientId }]] : []),
    ];
    const markup = { reply_markup: { inline_keyboard: rows } };
    const first = item.attachments?.length ? this.bot.resend(owner, chat, { ...item, attachments: item.attachments.slice(0, 1) }, text, markup)[0] : undefined;
    const call = first || { method: 'sendMessage', params: { chat_id: chat, text, ...markup } };
    const result = await this.api!.call<{ message_id?: number }>(call.method, call.params);
    return result?.message_id ?? null;
  }
}
