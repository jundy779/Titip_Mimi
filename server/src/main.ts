import { startAlmanak } from './holiday-source';
import { dirname, join } from 'node:path';
import { beforeMigration } from './pre-migration';
import { BackupJob } from './backup-job';
import { loadConfig } from './config';
import { openDatabase } from './db';
import { OAuthGoogleVerifier } from './google';
import { createApp } from './app';
import { Push } from './push';
import { Calendars } from './calendars';
import { HttpTelegramApi } from './telegram/api';
import { TelegramRuntime } from './telegram/runtime';
import { TelegramService } from './telegram/service';

async function main() {
  const config = loadConfig();
  const saved = await beforeMigration(config.databasePath);
  if (saved) console.log(JSON.stringify({ preMigration: true, from: saved.from, to: saved.to, verified: true }));
  const db = openDatabase(config.databasePath);
  if (!config.googleClientIds.length) console.warn('GOOGLE_CLIENT_ID belum diatur: login Google dimatikan.');
  if (!config.allowedEmails.length) console.warn('ALLOWED_EMAILS kosong: semua akun Google terverifikasi bisa mendaftar.');
  const tg = config.telegram;
  const telegram = tg.token ? new HttpTelegramApi(tg.token) : null;
  if (telegram && tg.mode === 'webhook' && !/^https:\/\//.test(tg.publicUrl)) console.warn('TELEGRAM_MODE=webhook tapi PUBLIC_URL bukan https: server tidak bisa memasang webhook sendiri. Isi PUBLIC_URL, atau pakai TELEGRAM_MODE=polling.');
  if (telegram && tg.mode === 'webhook' && !tg.webhookSecret) console.warn('TELEGRAM_WEBHOOK_SECRET kosong: webhook menolak semua kiriman. Isi, atau pakai TELEGRAM_MODE=polling.');
  const app = await createApp(config, db, new OAuthGoogleVerifier(config.googleClientIds), true, telegram);
  app.enableShutdownHooks();
  await app.listen(config.port);
  // Bot dari environment atau dari Profil (tersimpan di database). Tanpa keduanya, bot menunggu dipasang dari Profil.
  await app.get(TelegramService).boot();
  // Notifikasi walau web ditutup: jalan untuk siapa pun yang mendaftarkan perangkat di Profil.
  if (config.databasePath !== ':memory:') void startAlmanak(join(dirname(config.databasePath), 'almanak.json'));
  app.get(Push).start(config.push.everyMs);
  // Kalender tersambung: tiap menit dicek link mana yang sudah waktunya diambil (Luma 5 menit, lainnya 15 menit).
  app.get(Calendars).start(60000);
  const rt = app.get(TelegramRuntime);
  // Backup harian: di disk server, dan terenkripsi ke Telegram bila BACKUP_PASSPHRASE diisi.
  const b = config.backup;
  if (b.enabled && config.databasePath !== ':memory:') {
    const ownerChat = () => {
      if (!rt.owner) return null;
      const row = db.prepare('SELECT chat_id FROM telegram_links WHERE owner_id = ?').get(rt.owner) as { chat_id: number } | undefined;
      return row?.chat_id ?? null;
    };
    new BackupJob({
      databasePath: config.databasePath,
      folder: b.folder || join(dirname(config.databasePath), 'backup'),
      keep: b.keep,
      hourWib: b.hourWib,
      passphrase: b.passphrase,
      chatId: () => b.telegramChatId ?? ownerChat(),
      telegram: () => rt.api,
    }).start();
    if (!b.passphrase) console.warn('BACKUP_PASSPHRASE kosong: backup harian hanya disimpan di server, tidak dikirim ke Telegram.');
  }
  console.log(JSON.stringify({ started: true, port: config.port, telegram: rt.source ? { source: rt.source, bot: rt.username, receiving: rt.receiving } : 'menunggu dipasang dari Profil' }));
}
main().catch(error => { console.error('Gagal menyalakan server', error instanceof Error ? error.message : error); process.exit(1); });
