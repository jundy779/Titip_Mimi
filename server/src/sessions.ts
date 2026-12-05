import { Inject, Injectable } from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { CONFIG, Config } from './config';
import { DB, Db } from './db';
import { GoogleIdentity } from './google';

export interface User { id: string; email: string; name: string; timezone: string }
const hash = (token: string) => createHash('sha256').update(token).digest('hex');
/** Cara masuk yang tercatat di riwayat. */
export type LoginMethod = 'google' | 'google-hp' | 'telegram' | 'code';
export interface LoginMeta { method: LoginMethod; ip?: string; agent?: string }
const KEEP_LOGINS_MS = 180 * 86400000;
const SEEN_EVERY_MS = 5 * 60000;

/** IP disamarkan sebelum disimpan: cukup untuk mengenali jaringan, tidak menunjuk satu rumah. */
export function maskIp(ip = ''): string {
  const v4 = ip.replace(/^::ffff:/, '').match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.\d{1,3}$/);
  if (v4) return `${v4[1]}.${v4[2]}.${v4[3]}.x`;
  if (ip.includes(':')) return ip.split(':').slice(0, 3).join(':') + ':…';
  return '';
}
/** Ringkasan User-Agent: hanya nama browser dan sistem, bukan string lengkap. */
export function agentOf(ua = ''): string {
  if (!ua) return '';
  if (/^Dart\//.test(ua) || /TitipMimi/i.test(ua)) return 'Aplikasi HP';
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet'
    : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
  return os ? `${browser} di ${os}` : browser;
}

// Token sesi acak 256 bit. Database hanya menyimpan hash-nya.
@Injectable()
export class Sessions {
  constructor(@Inject(DB) private db: Db, @Inject(CONFIG) private config: Config) {}

  upsertUser(id: GoogleIdentity, now = Date.now()): User {
    const existing = this.db.prepare('SELECT id FROM users WHERE google_sub = ?').get(id.sub) as { id: string } | undefined;
    if (existing) {
      this.db.prepare('UPDATE users SET email = ?, name = ? WHERE id = ?').run(id.email, id.name, existing.id);
      return this.user(existing.id)!;
    }
    const userId = randomUUID();
    this.db.prepare('INSERT INTO users (id, google_sub, email, name, created_at) VALUES (?, ?, ?, ?, ?)').run(userId, id.sub, id.email, id.name, now);
    return this.user(userId)!;
  }

  user(id: string): User | undefined {
    return this.db.prepare('SELECT id, email, name, timezone FROM users WHERE id = ?').get(id) as User | undefined;
  }

  create(userId: string, now = Date.now(), meta: LoginMeta = { method: 'google' }) {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = now + this.config.sessionDays * 86400000;
    const sessionId = randomBytes(12).toString('hex'), loginId = randomUUID();
    this.db.transaction(() => {
      this.db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at, id, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)').run(hash(token), userId, now, expiresAt, sessionId, now);
      this.db.prepare('INSERT INTO logins (id, user_id, session_id, at, method, ip, agent) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(loginId, userId, sessionId, now, meta.method, maskIp(meta.ip), agentOf(meta.agent).slice(0, 80));
      this.db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);
      // Riwayat disimpan 180 hari. Yang sudah dihapus pemiliknya ikut hilang begitu sesinya berakhir.
      this.db.prepare('DELETE FROM logins WHERE at < ? OR (hidden = 1 AND NOT EXISTS (SELECT 1 FROM sessions s WHERE s.id = logins.session_id))').run(now - KEEP_LOGINS_MS);
    })();
    return { token, expiresAt, sessionId, loginId };
  }

  find(token: string | undefined, now = Date.now()): User | undefined {
    return this.findSession(token, now)?.user;
  }

  /** Pengguna dan id publik sesinya. Waktu terakhir aktif diperbarui paling sering tiap 5 menit. */
  findSession(token: string | undefined, now = Date.now()): { user: User; sessionId: string } | undefined {
    if (!token || token.length > 100) return undefined;
    const row = this.db.prepare('SELECT user_id, expires_at, id, last_seen_at FROM sessions WHERE token_hash = ?').get(hash(token)) as
      { user_id: string; expires_at: number; id: string; last_seen_at: number | null } | undefined;
    if (!row || row.expires_at < now) return undefined;
    if (!row.last_seen_at || now - row.last_seen_at >= SEEN_EVERY_MS) this.db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?').run(now, row.id);
    const user = this.user(row.user_id);
    return user ? { user, sessionId: row.id } : undefined;
  }

  // Kode sekali pakai untuk menyambungkan aplikasi HP: dibuat di web yang sudah masuk,
  // diketik di HP, ditukar menjadi sesi baru. Berlaku 10 menit, hanya hash yang disimpan.
  createDeviceCode(userId: string, now = Date.now()) {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = randomBytes(8);
    const code = Array.from(bytes, b => alphabet[b % alphabet.length]).join('');
    const expiresAt = now + 10 * 60000;
    this.db.transaction(() => {
      this.db.prepare('DELETE FROM device_codes WHERE user_id = ? OR expires_at < ?').run(userId, now);
      this.db.prepare('INSERT INTO device_codes (code_hash, user_id, expires_at) VALUES (?, ?, ?)').run(hash(code), userId, expiresAt);
    })();
    return { code, expiresAt };
  }
  redeemDeviceCode(raw: unknown, now = Date.now(), meta: Omit<LoginMeta, 'method'> = {}) {
    const code = typeof raw === 'string' ? raw.toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
    if (code.length !== 8) return null;
    // Hapus dulu baru pakai: dua permintaan bersamaan tidak bisa menukar kode yang sama.
    const row = this.db.prepare('DELETE FROM device_codes WHERE code_hash = ? RETURNING user_id, expires_at').get(hash(code)) as { user_id: string; expires_at: number } | undefined;
    if (!row || row.expires_at < now) return null;
    const user = this.user(row.user_id);
    return user ? { user, ...this.create(user.id, now, { ...meta, method: 'code' }) } : null;
  }

  revoke(token: string | undefined) {
    if (token) this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash(token));
  }
}
