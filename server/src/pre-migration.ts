// Jalankan sebelum openDatabase mengubah skema. Salinan ini terpisah dari rotasi harian.
import Database from 'better-sqlite3';
import { chmodSync, existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { backup } from './backup';
import { SCHEMA_VERSION } from './db';

export async function beforeMigration(source: string) {
  if (source === ':memory:' || !existsSync(source) || statSync(source).size === 0) return null;
  const db = new Database(source, { readonly: true, fileMustExist: true });
  let version: number;
  try {
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='schema_version'").get()) {
      if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table'").get()) return null;
      throw new Error('Skema database tidak dikenal. Periksa DATABASE_PATH.');
    }
    const row = db.prepare('SELECT version FROM schema_version').get() as { version: number } | undefined;
    version = row?.version ?? 0;
    if (!Number.isSafeInteger(version) || version < 0 || version > SCHEMA_VERSION) {
      throw new Error('Versi database tidak sesuai dengan server.');
    }
    if (version === SCHEMA_VERSION) return null;
    if (version === 0 && !db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name!='schema_version'").get()) return null;
  } finally {
    db.close();
  }
  // Direktori privat baru, tanpa menimpa cadangan lama atau menunda backup harian.
  const folder = mkdtempSync(join(dirname(source), 'sebelum-v' + SCHEMA_VERSION + '-'));
  try {
    const copy = await backup(source, folder);
    chmodSync(copy.target, 0o600);
    if (!copy.ok) throw new Error('Cadangan sebelum migrasi gagal diverifikasi.');
    const check = new Database(copy.target, { readonly: true, fileMustExist: true });
    try {
      const saved = check.prepare('SELECT version FROM schema_version').get() as { version: number };
      if (saved.version !== version || check.prepare('PRAGMA foreign_key_check').get()) {
        throw new Error('Relasi atau versi cadangan tidak sesuai. Migrasi dibatalkan.');
      }
    } finally { check.close(); }
    return { from: version, to: SCHEMA_VERSION, target: copy.target };
  } catch (error) {
    rmSync(folder, { recursive: true, force: true });
    throw error;
  }
}
