import { Inject, Injectable } from '@nestjs/common';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { DB, Db } from './db';

const hash = (s: string) => createHash('sha256').update(s).digest('hex');
export const APP_LOGIN_MS = 10 * 60000;
export type AppLoginMethod = 'google' | 'telegram';
export const APP_LOGIN_ID = /^[\w-]{24}$/;

// Permintaan masuk dari aplikasi HP.
// 1. HP membuat permintaan dan menyimpan secret. id dibawa ke halaman web atau bot Telegram.
// 2. Pemilik membuktikan dirinya di sana (Google, atau Telegram yang sudah tersambung) dan menyetujui.
// 3. HP menukar id + secret menjadi sesi, sekali saja. PIN 4 angka tampil di HP dan di tempat
//    persetujuan supaya tautan kiriman orang lain tidak ikut disetujui.
@Injectable()
export class AppLogins {
  constructor(@Inject(DB) private db: Db) {}

  start(method: AppLoginMethod, now = Date.now()) {
    const id = randomBytes(18).toString('base64url');
    const secret = randomBytes(32).toString('base64url');
    const pin = String(randomInt(0, 10000)).padStart(4, '0');
    const expiresAt = now + APP_LOGIN_MS;
    this.db.transaction(() => {
      this.db.prepare('DELETE FROM app_logins WHERE expires_at < ?').run(now);
      this.db.prepare('INSERT INTO app_logins (id_hash, secret_hash, method, pin, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(hash(id), hash(secret), method, pin, now, expiresAt);
    })();
    return { id, secret, pin, expiresAt };
  }

  /** Untuk halaman persetujuan: hanya PIN dan status, tanpa siapa yang meminta. */
  peek(id: unknown, now = Date.now()) {
    if (typeof id !== 'string' || !APP_LOGIN_ID.test(id)) return null;
    const row = this.db.prepare('SELECT method, pin, user_id, expires_at FROM app_logins WHERE id_hash = ?').get(hash(id)) as
      { method: AppLoginMethod; pin: string; user_id: string | null; expires_at: number } | undefined;
    if (!row || row.expires_at < now) return null;
    return { method: row.method, pin: row.pin, approved: Boolean(row.user_id), expiresAt: row.expires_at };
  }

  /** Setujui sekali. Permintaan yang sudah disetujui tidak bisa dialihkan ke akun lain. */
  approve(id: unknown, userId: string, method: AppLoginMethod, now = Date.now()) {
    if (typeof id !== 'string' || !APP_LOGIN_ID.test(id)) return false;
    const done = this.db.prepare('UPDATE app_logins SET user_id = ? WHERE id_hash = ? AND method = ? AND user_id IS NULL AND expires_at >= ?')
      .run(userId, hash(id), method, now);
    return done.changes === 1;
  }

  /** Tolak dari bot: permintaan dihapus, HP berhenti menunggu. */
  cancel(id: unknown) {
    if (typeof id === 'string' && APP_LOGIN_ID.test(id)) this.db.prepare('DELETE FROM app_logins WHERE id_hash = ? AND user_id IS NULL').run(hash(id));
  }

  /** HP menanyakan hasil. Bila disetujui: baris dihapus dan userId dikembalikan (sekali pakai). */
  take(id: unknown, secret: unknown, now = Date.now()): { state: 'pending' } | { state: 'gone' } | { state: 'ok'; userId: string; method: AppLoginMethod } {
    if (typeof id !== 'string' || !APP_LOGIN_ID.test(id) || typeof secret !== 'string' || secret.length > 100) return { state: 'gone' };
    const row = this.db.prepare('SELECT secret_hash, user_id, expires_at FROM app_logins WHERE id_hash = ?').get(hash(id)) as
      { secret_hash: string; user_id: string | null; expires_at: number } | undefined;
    if (!row || row.secret_hash !== hash(secret)) return { state: 'gone' };
    if (!row.user_id) return row.expires_at < now ? { state: 'gone' } : { state: 'pending' };
    // Hapus dulu baru buat sesi: dua tanya bersamaan tidak bisa mendapat dua sesi.
    const taken = this.db.prepare('DELETE FROM app_logins WHERE id_hash = ? AND secret_hash = ? AND user_id IS NOT NULL RETURNING user_id, method').get(hash(id), hash(secret)) as { user_id: string; method: AppLoginMethod } | undefined;
    return taken ? { state: 'ok', userId: taken.user_id, method: taken.method } : { state: 'gone' };
  }
}
