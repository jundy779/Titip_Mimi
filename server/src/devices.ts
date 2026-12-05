import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DB, Db } from './db';
import { TelegramRuntime } from './telegram/runtime';
import { inQuiet } from './telegram/time';

// Perangkat yang sedang masuk dan riwayat masuk. Semua kueri dikunci ke user_id pemilik:
// pasangan atau akun lain tidak pernah melihat perangkat, lokasi, atau riwayat orang lain.
const LOCATE_WINDOW_MS = 15 * 60000;
const KINDS = ['android', 'ios', 'web', 'extension', 'windows'];
const str = (v: unknown, max: number) => typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '';
const int = (v: unknown, min: number, max: number) => Number.isSafeInteger(v) && (v as number) >= min && (v as number) <= max ? v as number : undefined;
const num = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : undefined;

export interface DeviceInfo {
  kind?: string; brand?: string; model?: string; name?: string; os?: string; osVersion?: string;
  app?: string; appVersion?: string; ramMb?: number; storageGb?: number; screen?: string; cpu?: string;
}
/** Data perangkat dari aplikasi: hanya kolom yang dikenal, teks dipotong, angka dibatasi. */
export function cleanDevice(raw: unknown): DeviceInfo {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const d: DeviceInfo = {};
  if (KINDS.includes(r.kind as string)) d.kind = r.kind as string;
  for (const k of ['brand', 'model', 'name', 'os', 'osVersion', 'app', 'appVersion', 'cpu'] as const) { const v = str(r[k], 60); if (v) d[k] = v; }
  const screen = str(r.screen, 20); if (/^\d{2,5}x\d{2,5}$/.test(screen)) d.screen = screen;
  const ram = int(r.ramMb, 1, 1_048_576); if (ram) d.ramMb = ram;
  const storage = int(r.storageGb, 1, 100_000); if (storage) d.storageGb = storage;
  return d;
}

interface LoginRow { id: string; session_id: string | null; at: number; method: string; ip: string; agent: string; device: string | null; place: string | null; lat: number | null; lng: number | null; accuracy: number | null; reported_at: number | null }
const view = (l: LoginRow) => ({
  method: l.method, ip: l.ip, agent: l.agent,
  device: l.device ? JSON.parse(l.device) as DeviceInfo : null,
  location: l.lat === null || l.lng === null ? null : { lat: l.lat, lng: l.lng, accuracy: l.accuracy, place: l.place || '' },
});
const methodName: Record<string, string> = { google: 'Google', 'google-hp': 'Google di aplikasi HP', telegram: 'Telegram', code: 'kode dari web' };
const when = (t: number, tz: string) => new Date(t).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: tz || 'Asia/Jakarta' });

@Injectable()
export class Devices {
  constructor(@Inject(DB) private db: Db, private rt: TelegramRuntime) {}

  list(userId: string, currentSession: string, now = Date.now()) {
    const rows = this.db.prepare(`
      SELECT s.id sid, s.created_at, s.expires_at, s.last_seen_at, l.*
      FROM sessions s LEFT JOIN logins l ON l.session_id = s.id
      WHERE s.user_id = ? AND s.expires_at >= ?
      ORDER BY (s.id = ?) DESC, COALESCE(s.last_seen_at, s.created_at) DESC`).all(userId, now, currentSession) as (LoginRow & { sid: string; created_at: number; expires_at: number; last_seen_at: number | null })[];
    return {
      devices: rows.map(r => ({
        id: r.sid, current: r.sid === currentSession, loginId: r.id ?? null,
        signedInAt: new Date(r.created_at).toISOString(), lastSeenAt: new Date(r.last_seen_at ?? r.created_at).toISOString(),
        expiresAt: new Date(r.expires_at).toISOString(),
        ...(r.id ? view(r) : { method: 'lama', ip: '', agent: '', device: null, location: null }),
      })),
    };
  }

  history(userId: string, currentSession: string, now = Date.now()) {
    const rows = this.db.prepare(`
      SELECT l.*, s.id active FROM logins l LEFT JOIN sessions s ON s.id = l.session_id AND s.expires_at >= ?
      WHERE l.user_id = ? AND l.hidden = 0 ORDER BY l.at DESC LIMIT 100`).all(now, userId) as (LoginRow & { active: string | null })[];
    return {
      logins: rows.map(r => ({
        id: r.id, at: new Date(r.at).toISOString(), ...view(r),
        active: !!r.active, current: r.session_id === currentSession,
        reported: r.reported_at !== null,
      })),
    };
  }

  /** Aplikasi mengirim data perangkatnya. Lokasi hanya diterima sekali, dalam 15 menit setelah masuk. */
  describe(userId: string, sessionId: string, body: { device?: unknown; location?: unknown }, now = Date.now()) {
    const find = () => this.db.prepare('SELECT id, at, lat FROM logins WHERE session_id = ? AND user_id = ?').get(sessionId, userId) as { id: string; at: number; lat: number | null } | undefined;
    let login = find();
    if (!login) {
      // Sesi dari sebelum riwayat dicatat (migrasi 8): buat catatannya sekarang, tanpa lokasi.
      const s = this.db.prepare('SELECT created_at FROM sessions WHERE id = ? AND user_id = ?').get(sessionId, userId) as { created_at: number } | undefined;
      if (!s) throw new NotFoundException({ code: 'not_found', message: 'Sesi ini tidak ditemukan.' });
      this.db.prepare("INSERT INTO logins (id, user_id, session_id, at, method) VALUES (?, ?, ?, ?, 'lama')").run(randomUUID(), userId, sessionId, s.created_at);
      login = find()!;
    }
    const device = cleanDevice(body?.device);
    this.db.prepare('UPDATE logins SET device = ? WHERE id = ?').run(JSON.stringify(device), login.id);
    const loc = (body?.location && typeof body.location === 'object' ? body.location : null) as Record<string, unknown> | null;
    const lat = num(loc?.lat, -90, 90), lng = num(loc?.lng, -180, 180);
    let located = false;
    if (loc && lat !== undefined && lng !== undefined && login.lat === null && now - login.at <= LOCATE_WINDOW_MS) {
      const round = (v: number) => Math.round(v * 1e5) / 1e5;
      this.db.prepare('UPDATE logins SET lat = ?, lng = ?, accuracy = ?, place = ? WHERE id = ? AND lat IS NULL')
        .run(round(lat), round(lng), num(loc.accuracy, 0, 100000) ?? null, str(loc.place, 120) || null, login.id);
      located = true;
    }
    return { device, located };
  }

  /** Keluarkan satu perangkat. */
  signOut(userId: string, sessionId: string) {
    if (this.db.prepare('DELETE FROM sessions WHERE id = ? AND user_id = ?').run(sessionId, userId).changes === 0) throw gone();
  }

  /** Keluarkan semua perangkat selain yang sedang dipakai. */
  signOutOthers(userId: string, currentSession: string) {
    return { signedOut: this.db.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').run(userId, currentSession).changes };
  }

  /** "Bukan aku": tandai dilaporkan, keluarkan perangkatnya, kabari pemilik lewat Telegram. */
  async report(userId: string, ref: { loginId?: string; sessionId?: string }, currentSession: string, now = Date.now()) {
    const row = (ref.loginId
      ? this.db.prepare('SELECT * FROM logins WHERE id = ? AND user_id = ?').get(ref.loginId, userId)
      : this.db.prepare('SELECT * FROM logins WHERE session_id = ? AND user_id = ?').get(ref.sessionId, userId)) as LoginRow | undefined;
    const sessionId = row?.session_id ?? ref.sessionId ?? null;
    const owned = sessionId ? this.db.prepare('SELECT 1 FROM sessions WHERE id = ? AND user_id = ?').get(sessionId, userId) : undefined;
    if (!row && !owned) throw gone();
    this.db.transaction(() => {
      if (row) this.db.prepare('UPDATE logins SET reported_at = COALESCE(reported_at, ?), hidden = 0 WHERE id = ?').run(now, row.id);
      if (sessionId) this.db.prepare('DELETE FROM sessions WHERE id = ? AND user_id = ?').run(sessionId, userId);
    })();
    const what = row ? `${methodName[row.method] ?? row.method}${row.agent ? ' · ' + row.agent : ''}${row.ip ? ' · IP ' + row.ip : ''}` : 'perangkat lama';
    await this.tell(userId, `🚩 Laporan diterima. Perangkat (${what}) sudah dikeluarkan dari Ruang Iqlima.\n\nKalau kamu tidak pernah masuk dari sana, amankan juga akun Google atau Telegram-mu, lalu cek Profil > Perangkat & riwayat masuk.`, now, true);
    return { signedOut: !!sessionId, signedOutHere: sessionId === currentSession };
  }

  /** Hapus dari riwayat. Selama perangkatnya masih masuk, datanya disimpan untuk daftar perangkat lalu ikut dibuang saat keluar. */
  forget(userId: string, loginId: string) {
    const row = this.db.prepare('SELECT session_id FROM logins WHERE id = ? AND user_id = ?').get(loginId, userId) as { session_id: string | null } | undefined;
    if (!row) throw gone();
    const active = row.session_id && this.db.prepare('SELECT 1 FROM sessions WHERE id = ?').get(row.session_id);
    if (active) this.db.prepare('UPDATE logins SET hidden = 1 WHERE id = ?').run(loginId);
    else this.db.prepare('DELETE FROM logins WHERE id = ?').run(loginId);
  }

  /** Kabar masuk baru ke Telegram pemilik. Gagal atau jam tenang tidak menghalangi masuk. */
  async tellNewLogin(userId: string, loginId: string, now = Date.now()) {
    const row = this.db.prepare('SELECT * FROM logins WHERE id = ?').get(loginId) as LoginRow | undefined;
    if (!row) return;
    const tz = (this.db.prepare('SELECT timezone FROM users WHERE id = ?').get(userId) as { timezone: string } | undefined)?.timezone ?? 'Asia/Jakarta';
    const parts = [`Lewat ${methodName[row.method] ?? row.method}`, row.agent, row.ip ? 'IP ' + row.ip : ''].filter(Boolean).join(' · ');
    await this.tell(userId, `🔐 Ada yang baru masuk ke Ruang Iqlima\n${parts}\n${when(row.at, tz)}\n\nKalau itu bukan kamu, buka Profil > Perangkat & riwayat masuk lalu tekan Laporkan.`, now, false);
  }

  private async tell(userId: string, text: string, now: number, always: boolean) {
    const api = this.rt.api;
    if (!api) return;
    const row = this.db.prepare('SELECT l.chat_id, u.timezone, u.quiet_start, u.quiet_end FROM telegram_links l JOIN users u ON u.id = l.owner_id WHERE l.owner_id = ?').get(userId) as { chat_id: number; timezone: string; quiet_start: number | null; quiet_end: number | null } | undefined;
    if (!row) return;
    // Balasan atas laporan pemilik sendiri tetap dikirim; kabar masuk menghormati jam tenang.
    if (!always && inQuiet(now, row.timezone, row.quiet_start, row.quiet_end)) return;
    try { await api.call('sendMessage', { chat_id: row.chat_id, text: text.slice(0, 4000) }); } catch { console.warn(JSON.stringify({ devices: 'tell', ok: false })); }
  }
}

const gone = () => new NotFoundException({ code: 'not_found', message: 'Perangkat atau catatan masuk ini tidak ditemukan.' });
