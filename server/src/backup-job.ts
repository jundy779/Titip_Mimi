// Backup harian otomatis: salinan terverifikasi di disk server, beberapa salinan terakhir disimpan,
// dan satu salinan terenkripsi dikirim ke Telegram supaya tetap ada walau VPS rusak.
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { backup } from './backup';
import type { TelegramApi } from './telegram/api';

const MAGIC = Buffer.from('MIMIBAK1');
// Batas kirim dokumen bot Telegram 50 MB; sisakan ruang.
const TELEGRAM_LIMIT = 45 * 1024 * 1024;

export function encryptBackup(plain: Buffer, passphrase: string): Buffer {
  const salt = randomBytes(16), iv = randomBytes(12);
  const key = scryptSync(passphrase, salt, 32);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(gzipSync(plain)), cipher.final()]);
  return Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), body]);
}

export function decryptBackup(sealed: Buffer, passphrase: string): Buffer {
  if (!sealed.subarray(0, 8).equals(MAGIC)) throw new Error('Bukan file backup Mimi.');
  const salt = sealed.subarray(8, 24), iv = sealed.subarray(24, 36), tag = sealed.subarray(36, 52);
  const decipher = createDecipheriv('aes-256-gcm', scryptSync(passphrase, salt, 32), iv);
  decipher.setAuthTag(tag);
  try {
    return gunzipSync(Buffer.concat([decipher.update(sealed.subarray(52)), decipher.final()]));
  } catch {
    throw new Error('Kata sandi backup salah atau file rusak.');
  }
}

export interface BackupStatus { at: number; ok: boolean; file?: string; items?: number; sent?: 'telegram' | 'skipped' | 'failed'; note?: string }

export interface BackupJobOptions {
  databasePath: string;
  folder: string;
  keep: number;
  hourWib: number;              // jam backup harian, waktu Jakarta
  passphrase: string;           // kosong = tidak dikirim keluar server
  chatId: () => number | null;  // tujuan Telegram
  telegram: () => TelegramApi | null;
  now?: () => Date;
  log?: (line: Record<string, unknown>) => void;
}

export class BackupJob {
  last: BackupStatus | null = null;
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  constructor(private o: BackupJobOptions) {}

  private now() { return this.o.now ? this.o.now() : new Date(); }
  private log(line: Record<string, unknown>) { (this.o.log || (l => console.log(JSON.stringify(l))))({ backup: true, ...line }); }

  // Salinan lokal terbaru (nama file memuat waktu ISO, jadi urutan nama = urutan waktu).
  copies(): string[] {
    try {
      return readdirSync(this.o.folder).filter(n => /^mimi-.*\.sqlite$/.test(n)).sort();
    } catch {
      return [];
    }
  }

  // Milidetik sampai jam backup berikutnya (WIB = UTC+7, tanpa musim panas).
  msUntilNext(from = this.now()): number {
    const next = new Date(from);
    next.setUTCHours((this.o.hourWib - 7 + 24) % 24, 0, 0, 0);
    if (next.getTime() <= from.getTime()) next.setUTCDate(next.getUTCDate() + 1);
    return next.getTime() - from.getTime();
  }

  start() {
    // Bila belum ada salinan dalam 24 jam terakhir (server baru atau mati lama), buat sekarang.
    const latest = this.copies().at(-1);
    const age = latest ? this.now().getTime() - statSync(join(this.o.folder, latest)).mtimeMs : Infinity;
    if (age > 24 * 3600_000) void this.run();
    this.schedule();
  }

  stop() { if (this.timer) clearTimeout(this.timer); this.timer = null; }

  private schedule() {
    this.timer = setTimeout(() => { void this.run().finally(() => this.schedule()); }, this.msUntilNext());
    this.timer.unref?.();
  }

  async run(): Promise<BackupStatus> {
    if (this.running) return this.last || { at: Date.now(), ok: false, note: 'sedang berjalan' };
    this.running = true;
    const at = this.now().getTime();
    try {
      const r = await backup(this.o.databasePath, this.o.folder, this.now());
      if (!r.ok) {
        try { unlinkSync(r.target); } catch {}
        return this.finish({ at, ok: false, note: 'salinan tidak lolos pemeriksaan: ' + r.integrity });
      }
      this.prune();
      const status: BackupStatus = { at, ok: true, file: basename(r.target), items: r.original.live, sent: 'skipped' };
      const api = this.o.telegram(), chat = this.o.chatId();
      if (!this.o.passphrase) status.note = 'BACKUP_PASSPHRASE kosong: salinan hanya di server';
      else if (!api || !chat) status.note = 'Telegram belum siap: salinan hanya di server';
      else {
        const sealed = encryptBackup(readFileSync(r.target), this.o.passphrase);
        if (sealed.length > TELEGRAM_LIMIT) status.note = 'terlalu besar untuk Telegram';
        else {
          try {
            const day = new Date(at + 7 * 3600_000).toISOString().slice(0, 10);
            await api.upload('sendDocument', {
              chat_id: chat,
              caption: `Backup Ruang Iqlima ${day} · ${r.original.live} titipan · terenkripsi`,
              disable_notification: true,
            }, 'document', { data: sealed, name: r.target.split('/').pop()!.replace(/\.sqlite$/, '.mimibak'), type: 'application/octet-stream' });
            status.sent = 'telegram';
          } catch (error) {
            status.sent = 'failed';
            status.note = 'kirim ke Telegram gagal: ' + (error instanceof Error ? error.message : 'galat');
          }
        }
      }
      return this.finish(status);
    } catch (error) {
      return this.finish({ at, ok: false, note: error instanceof Error ? error.message : 'galat' });
    } finally {
      this.running = false;
    }
  }

  private prune() {
    const all = this.copies();
    for (const name of all.slice(0, Math.max(0, all.length - this.o.keep))) {
      try { unlinkSync(join(this.o.folder, name)); } catch {}
    }
  }

  private finish(status: BackupStatus) {
    this.last = status;
    // Hanya nama file dan jumlah; tidak ada isi titipan atau kata sandi di log.
    this.log({ ...status });
    return status;
  }
}

// Pulihkan: node dist/src/backup-job.js <file.mimibak|file.sqlite> <hasil.sqlite>
// Kata sandi dibaca dari BACKUP_PASSPHRASE. Hasil diperiksa dulu sebelum dipakai.
if (require.main === module) {
  const [input, output] = process.argv.slice(2);
  if (!input || !output) { console.error('Pakai: npm run restore -- <file.mimibak> <hasil.sqlite>'); process.exit(2); }
  let plain: Buffer;
  let scratch: string;
  try {
    const raw = readFileSync(input);
    plain = raw.subarray(0, 8).equals(MAGIC) ? decryptBackup(raw, process.env.BACKUP_PASSPHRASE || '') : raw;
    writeFileSync(output, plain, { flag: 'wx', mode: 0o600 });
    // Jangan memakai atau menghapus folder .cek milik pengguna.
    scratch = mkdtempSync(output + '.cek-');
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  }
  backup(output, scratch).then(r => {
    console.log(JSON.stringify({ restored: output, ok: r.ok, integrity: r.integrity, counts: r.original }));
    process.exitCode = r.ok ? 0 : 1;
  }).catch(e => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  }).finally(() => rmSync(scratch, { recursive: true, force: true }));
}
