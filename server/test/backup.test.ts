import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../src/db';
import { backup } from '../src/backup';

test('backup bisa dipulihkan dan isinya sama, termasuk kepemilikan', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mimi-'));
  const path = join(dir, 'mimi.sqlite');
  const db = openDatabase(path);
  db.prepare("INSERT INTO users (id, google_sub, email, created_at) VALUES ('u1','g1','a@contoh.id',1), ('u2','g2','b@contoh.id',1)").run();
  db.prepare("INSERT INTO items (owner_id, client_id, kind, data, updated_at, seq) VALUES ('u1','nota-0001','note','{\"title\":\"Ambil jahitan\"}',1,1), ('u2','nota-0002','note','{}',1,2)").run();
  const result = await backup(path, join(dir, 'backup'));
  assert.equal(result.ok, true, JSON.stringify(result));
  const restored = openDatabase(result.target);
  const rows = restored.prepare('SELECT owner_id, client_id FROM items ORDER BY seq').all();
  assert.deepEqual(rows, [{ owner_id: 'u1', client_id: 'nota-0001' }, { owner_id: 'u2', client_id: 'nota-0002' }]);
  restored.close(); db.close();
});

import { existsSync, readdirSync, writeFileSync as write } from 'node:fs';
import { BackupJob, decryptBackup, encryptBackup } from '../src/backup-job';
import type { TelegramApi } from '../src/telegram/api';

function seeded() {
  const dir = mkdtempSync(join(tmpdir(), 'mimi-job-'));
  const path = join(dir, 'mimi.sqlite');
  const db = openDatabase(path);
  db.prepare("INSERT INTO users (id, google_sub, email, created_at) VALUES ('u1','g1','iqlima.uji@contoh.id',1), ('u2','g2','jundy.uji@contoh.id',1)").run();
  db.prepare("INSERT INTO items (owner_id, client_id, kind, data, updated_at, seq) VALUES ('u1','nota-0001','note','{\"title\":\"Nota uji\"}',1,1), ('u2','nota-0002','note','{}',1,2)").run();
  return { dir, path, db };
}

function fakeTelegram(fail = false) {
  const sent: { method: string; params: any; file: { data: Buffer; name: string; type: string } }[] = [];
  const api: TelegramApi = {
    async call() { return {} as any; },
    async download() { throw new Error('tidak dipakai'); },
    async upload(method, params, _field, file) { if (fail) throw new Error('jaringan putus'); sent.push({ method, params, file }); return { message_id: 1 } as any; },
  };
  return { api, sent };
}

test('enkripsi backup: kata sandi benar memulihkan, salah ditolak, file asing ditolak', () => {
  const plain = Buffer.from('SQLite format 3\0isi uji');
  const sealed = encryptBackup(plain, 'sandi-uji');
  assert.ok(!sealed.includes(plain));
  assert.deepEqual(decryptBackup(sealed, 'sandi-uji'), plain);
  assert.throws(() => decryptBackup(sealed, 'salah'), /salah atau file rusak/);
  assert.throws(() => decryptBackup(plain, 'sandi-uji'), /Bukan file backup/);
});

test('backup harian: salinan lokal, kirim terenkripsi ke Telegram, bisa dipulihkan dengan isi sama', async () => {
  const { dir, path, db } = seeded();
  const tg = fakeTelegram();
  const logs: any[] = [];
  const job = new BackupJob({ databasePath: path, folder: join(dir, 'backup'), keep: 7, hourWib: 3, passphrase: 'sandi-uji', chatId: () => 4242, telegram: () => tg.api, log: l => logs.push(l) });
  const status = await job.run();
  assert.equal(status.ok, true, JSON.stringify(status));
  assert.equal(status.sent, 'telegram');
  assert.equal(status.items, 2);
  assert.equal(tg.sent.length, 1);
  assert.equal(tg.sent[0].method, 'sendDocument');
  assert.equal(tg.sent[0].params.chat_id, 4242);
  assert.equal(tg.sent[0].params.disable_notification, true);
  assert.match(tg.sent[0].file.name, /\.mimibak$/);
  // Isi titipan tidak terbaca di file yang dikirim, dan tidak ada di log.
  assert.ok(!tg.sent[0].file.data.includes(Buffer.from('Nota uji')));
  assert.ok(!JSON.stringify(logs).includes('Nota uji') && !JSON.stringify(logs).includes('sandi-uji'));
  // Pulihkan dari salinan Telegram ke database baru, lalu cocokkan kepemilikan.
  const restoredPath = join(dir, 'pulih.sqlite');
  write(restoredPath, decryptBackup(tg.sent[0].file.data, 'sandi-uji'));
  const restored = openDatabase(restoredPath);
  assert.deepEqual(restored.prepare('SELECT owner_id, client_id FROM items ORDER BY seq').all(), [{ owner_id: 'u1', client_id: 'nota-0001' }, { owner_id: 'u2', client_id: 'nota-0002' }]);
  assert.deepEqual(restored.prepare('SELECT email FROM users ORDER BY id').all(), [{ email: 'iqlima.uji@contoh.id' }, { email: 'jundy.uji@contoh.id' }]);
  restored.close(); db.close();
});

test('backup harian: hanya menyimpan salinan terbaru sesuai batas', async () => {
  const { dir, path, db } = seeded();
  let t = Date.UTC(2026, 10, 1, 20);
  const job = new BackupJob({ databasePath: path, folder: join(dir, 'backup'), keep: 3, hourWib: 3, passphrase: '', chatId: () => null, telegram: () => null, now: () => new Date(t), log: () => {} });
  for (let i = 0; i < 5; i++) { const s = await job.run(); assert.equal(s.ok, true); t += 24 * 3600_000; }
  const left = readdirSync(join(dir, 'backup'));
  assert.equal(left.length, 3);
  assert.ok(left.every(n => n.startsWith('mimi-2026-11-0') && n.endsWith('.sqlite')));
  assert.ok(left.sort()[0].startsWith('mimi-2026-11-03'));
  db.close();
});

test('backup harian: tanpa kata sandi tidak keluar server, Telegram gagal tetap menyimpan salinan lokal', async () => {
  const { dir, path, db } = seeded();
  const tg = fakeTelegram();
  const local = await new BackupJob({ databasePath: path, folder: join(dir, 'a'), keep: 7, hourWib: 3, passphrase: '', chatId: () => 1, telegram: () => tg.api, log: () => {} }).run();
  assert.equal(local.ok, true);
  assert.equal(local.sent, 'skipped');
  assert.match(local.note || '', /BACKUP_PASSPHRASE/);
  assert.equal(tg.sent.length, 0);
  const broken = fakeTelegram(true);
  const failed = await new BackupJob({ databasePath: path, folder: join(dir, 'b'), keep: 7, hourWib: 3, passphrase: 'x', chatId: () => 1, telegram: () => broken.api, log: () => {} }).run();
  assert.equal(failed.ok, true);
  assert.equal(failed.sent, 'failed');
  assert.equal(readdirSync(join(dir, 'b')).length, 1);
  db.close();
});

test('jadwal backup jam 03.00 WIB', () => {
  const job = new BackupJob({ databasePath: '', folder: '', keep: 1, hourWib: 3, passphrase: '', chatId: () => null, telegram: () => null });
  // 30 Nov 19.00 WIB = 12.00 UTC; berikutnya 1 Des 03.00 WIB = 30 Nov 20.00 UTC → 8 jam.
  assert.equal(job.msUntilNext(new Date(Date.UTC(2026, 10, 30, 12))), 8 * 3600_000);
  // Tepat 03.00 WIB → besoknya.
  assert.equal(job.msUntilNext(new Date(Date.UTC(2026, 10, 30, 20))), 24 * 3600_000);
  assert.equal(existsSync(''), false);
});
