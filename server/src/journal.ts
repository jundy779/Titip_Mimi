import { BadRequestException, Body, Controller, Get, HttpCode, Inject, Injectable, Post, Query, Req, UseGuards } from '@nestjs/common';
import { DB, Db } from './db';
import { AuthGuard, AuthedRequest } from './auth';

// Sinkron catatan harian antara web dan HP. Kuncinya sama persis dengan kunci penyimpanan lokal
// di kedua aplikasi. Dua jenis dokumen:
// - daftar (dinding bangga, catatan lega): digabung per entri, entri yang dihapus diingat
//   supaya tidak muncul lagi dari perangkat yang belum tahu;
// - utuh (cek sebelum keluar, To-Do harian): yang terakhir diubah menang.
// Semua baris dikunci ke pemilik sesi. Pasangan tidak pernah membaca jurnal orang lain.
export const LIST_KEYS: Record<string, { cap: number; id: (e: Record<string, unknown>) => string }> = {
  'mimi-wins-v1': { cap: 500, id: e => `${e.at}|${e.kind ?? ''}|${e.ref ?? ''}` },
  'mimi-lega-v1': { cap: 300, id: e => String(e.at) },
};
const WHOLE = /^(mimi-almanak-v1|mimi-places-v1|mimi-focus-v1|mimi-theme-v1|mimi-birthday-v1|mimi-care-settings-v1|mimi-out-v1|mimi-daily-list:\d{4}-\d{2}-\d{2})$/;
export const journalKey = (k: unknown): k is string => typeof k === 'string' && (k in LIST_KEYS || WHOLE.test(k));
const MAX_BYTES = 200_000;
const MAX_DOCS = 3000;
const MAX_TOMBSTONES = 1000;

interface Change { key: string; data: unknown; updatedAt: number; removed?: unknown }
const bad = (message: string) => new BadRequestException({ code: 'bad_journal', message });

@Injectable()
export class Journal {
  constructor(@Inject(DB) private db: Db) {}

  pull(ownerId: string, since: number) {
    const rows = this.db.prepare('SELECT key, data, updated_at, seq FROM journal WHERE owner_id = ? AND seq > ? ORDER BY seq LIMIT 500')
      .all(ownerId, since) as { key: string; data: string; updated_at: number; seq: number }[];
    const cursor = rows.length ? rows[rows.length - 1].seq : since;
    return { almanakV1: true, placesV1: true, focusV1: true, profileV1: true, docs: rows.map(r => ({ key: r.key, data: JSON.parse(r.data), updatedAt: r.updated_at })), cursor, more: rows.length === 500 };
  }

  push(ownerId: string, changes: unknown, now = Date.now()) {
    if (!Array.isArray(changes) || changes.length > 100) throw bad('Kirim paling banyak 100 catatan sekaligus.');
    const out: { key: string; data: unknown; updatedAt: number }[] = [];
    this.db.transaction(() => {
      for (const raw of changes as Change[]) {
        if (!raw || !journalKey(raw.key)) throw bad('Kunci catatan tidak dikenal.');
        const text = JSON.stringify(raw.data ?? null);
        if (text.length > MAX_BYTES) throw bad('Catatan terlalu besar.');
        const at = Number.isSafeInteger(raw.updatedAt) && raw.updatedAt > 0 ? Math.min(raw.updatedAt, now + 60000) : now;
        const row = this.db.prepare('SELECT data, removed, updated_at FROM journal WHERE owner_id = ? AND key = ?').get(ownerId, raw.key) as { data: string; removed: string; updated_at: number } | undefined;
        if (!row && (this.db.prepare('SELECT COUNT(*) n FROM journal WHERE owner_id = ?').get(ownerId) as { n: number }).n >= MAX_DOCS) throw bad('Catatan harian sudah terlalu banyak.');
        let data: unknown, removed: string[] = row ? JSON.parse(row.removed) : [], updatedAt = row?.updated_at ?? 0;
        const list = LIST_KEYS[raw.key];
        if (list) {
          if (!Array.isArray(raw.data)) throw bad('Catatan ini harus berupa daftar.');
          const gone = new Set([...removed, ...(Array.isArray(raw.removed) ? raw.removed.filter((x): x is string => typeof x === 'string').slice(0, 500) : [])]);
          const byId = new Map<string, Record<string, unknown>>();
          for (const e of [...(row ? JSON.parse(row.data) as unknown[] : []), ...raw.data]) {
            if (!e || typeof e !== 'object' || typeof (e as Record<string, unknown>).at !== 'string') continue;
            const id = list.id(e as Record<string, unknown>);
            if (!gone.has(id) && !byId.has(id)) byId.set(id, e as Record<string, unknown>);
          }
          data = [...byId.values()].sort((a, b) => String(a.at).localeCompare(String(b.at))).slice(-list.cap);
          removed = [...gone].slice(-MAX_TOMBSTONES);
          updatedAt = Math.max(updatedAt, at);
        } else {
          if (!raw.data || typeof raw.data !== 'object' || Array.isArray(raw.data)) throw bad('Catatan ini harus berupa objek.');
          if (raw.key === 'mimi-almanak-v1') {
            const v=raw.data as Record<string,unknown>;
            if (Object.keys(v).length!==4 || v.at!==raw.updatedAt || v.at!==at ||
                !['hijri','alerts','fasting'].every(k=>typeof v[k]==='boolean')) throw bad('Pilihan kalender tidak valid.');
          }
          if (raw.key === 'mimi-places-v1') {
            const {at: stamp, pins} = raw.data as Record<string,unknown>;
            if (Object.keys(raw.data).length !== 2 || stamp !== raw.updatedAt || stamp !== at ||
                !Array.isArray(pins) || pins.length > 12) throw bad('Daftar tempat tidak valid.');
            const names = new Set<string>();
            for (const pin of pins) {
              if (!pin || typeof pin !== 'object' || Object.keys(pin).length !== 3 ||
                  typeof pin.name !== 'string' || !pin.name || pin.name !== pin.name.trim() ||
                  pin.name.length > 60 || names.has(pin.name.toLowerCase()) ||
                  !Number.isInteger(pin.lat) || Math.abs(pin.lat) > 90000 ||
                  !Number.isInteger(pin.lng) || Math.abs(pin.lng) > 180000) throw bad('Titik tempat tidak valid.');
              names.add(pin.name.toLowerCase());
            }
            if (row && row.updated_at >= at) {
              out.push({key:raw.key, data:JSON.parse(row.data), updatedAt:row.updated_at});
              continue;
            }
          }
          if (raw.key === 'mimi-focus-v1') {
            const {mode, minutes, at: stamp, left, paused} = raw.data as Record<string, unknown>;
            const durationOk = mode === 'rest' ? minutes === 5 :
              (mode === 'idle' || mode === 'focus') && typeof minutes === 'number' && [15,25,45].includes(minutes);
            if (Object.keys(raw.data).length !== 5 || !durationOk || typeof paused !== 'boolean' ||
                typeof stamp !== 'number' || !Number.isSafeInteger(stamp) || stamp <= 0 || stamp !== raw.updatedAt ||
                typeof left !== 'number' || !Number.isInteger(left) || left > Number(minutes) * 60000 ||
                (mode === 'idle' ? left !== 0 || paused : left <= 0)) throw bad('Sesi fokus tidak valid.');
          }
          if (raw.key === 'mimi-birthday-v1') {
            const {md} = raw.data as Record<string,unknown>;
            if (Object.keys(raw.data).length!==1 || typeof md!=='string' ||
                (md!=='' && (!/^\d\d-\d\d$/.test(md) || !Number.isFinite(Date.parse('2000-'+md)) ||
                 !new Date('2000-'+md).toISOString().startsWith('2000-'+md)))) throw bad('Tanggal ulang tahun tidak valid.');
          }
          if (raw.key === 'mimi-care-settings-v1') {
            if (!Object.entries(raw.data).every(([k,v])=>['water','meal','rest','sleep'].includes(k)&&typeof v==='boolean')) throw bad('Pilihan jaga diri tidak valid.');
          }
          if (raw.key === 'mimi-theme-v1') {
            const mode = (raw.data as Record<string, unknown>).mode;
            if ((mode !== 'light' && mode !== 'dark') || Object.keys(raw.data).length !== 1) throw bad('Tema tidak dikenal.');
          }
          if (row && row.updated_at > at) { out.push({ key: raw.key, data: JSON.parse(row.data), updatedAt: row.updated_at }); continue; }
          if (raw.key === 'mimi-care-settings-v1') {
            // Keep the scheduler in sync without changing channel, subscriptions or permission.
            const current = this.db.prepare('SELECT data FROM care_settings WHERE owner_id=?').get(ownerId) as {data:string}|undefined;
            const prefs = { ...(current ? JSON.parse(current.data) : {}), water:true, meal:true, rest:true, sleep:true, ...raw.data };
            this.db.prepare(`INSERT INTO care_settings (owner_id,data,updated_at) VALUES (?,?,?)
              ON CONFLICT(owner_id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at`)
              .run(ownerId,JSON.stringify(prefs),now);
          }
          data = raw.data; updatedAt = at;
        }
        const seq = ((this.db.prepare('SELECT MAX(seq) m FROM journal').get() as { m: number | null }).m ?? 0) + 1;
        this.db.prepare(`INSERT INTO journal (owner_id, key, data, removed, updated_at, seq) VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(owner_id, key) DO UPDATE SET data = excluded.data, removed = excluded.removed, updated_at = excluded.updated_at, seq = excluded.seq`)
          .run(ownerId, raw.key, JSON.stringify(data), JSON.stringify(removed), updatedAt, seq);
        out.push({ key: raw.key, data, updatedAt });
      }
    })();
    return { docs: out };
  }
}

@Controller('v1')
@UseGuards(AuthGuard)
export class JournalController {
  constructor(private journal: Journal) {}
  @Get('journal') pull(@Req() req: AuthedRequest, @Query('since') since?: string) {
    const n = Number(since);
    return this.journal.pull(req.user.id, Number.isSafeInteger(n) && n > 0 ? n : 0);
  }
  @Post('journal') @HttpCode(200) push(@Req() req: AuthedRequest, @Body() body: { changes?: unknown }) { return this.journal.push(req.user.id, body?.changes); }
}
