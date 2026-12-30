import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

// Migrasi berurutan. Setiap langkah berjalan dalam transaksi dan dicatat di schema_version.
const migrations: string[] = [
  `CREATE TABLE users (
     id TEXT PRIMARY KEY,
     google_sub TEXT NOT NULL UNIQUE,
     email TEXT NOT NULL,
     name TEXT NOT NULL DEFAULT '',
     timezone TEXT NOT NULL DEFAULT 'Asia/Jakarta',
     created_at INTEGER NOT NULL
   );
   CREATE TABLE sessions (
     token_hash TEXT PRIMARY KEY,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     created_at INTEGER NOT NULL,
     expires_at INTEGER NOT NULL
   );
   CREATE INDEX sessions_user ON sessions(user_id);
   CREATE TABLE items (
     owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     client_id TEXT NOT NULL,
     kind TEXT NOT NULL CHECK (kind IN ('note','account','agenda')),
     search TEXT NOT NULL DEFAULT '',
     data TEXT NOT NULL,
     deleted INTEGER NOT NULL DEFAULT 0,
     updated_at INTEGER NOT NULL,
     seq INTEGER NOT NULL,
     PRIMARY KEY (owner_id, client_id)
   );
   CREATE INDEX items_owner_seq ON items(owner_id, seq);
   CREATE TABLE counters (name TEXT PRIMARY KEY, value INTEGER NOT NULL);
   INSERT INTO counters VALUES ('seq', 0);`,
  // 2: Telegram. Tautan satu Telegram ke satu pemilik, kode tautan sekali pakai (hash saja),
  // deduplikasi update, file milik pemilik, peta pesan/album ke titipan, dan catatan pengiriman.
  `ALTER TABLE users ADD COLUMN quiet_start INTEGER DEFAULT 1320;
   ALTER TABLE users ADD COLUMN quiet_end INTEGER DEFAULT 360;
   CREATE TABLE telegram_links (
     owner_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
     tg_user_id INTEGER NOT NULL UNIQUE,
     chat_id INTEGER NOT NULL,
     username TEXT NOT NULL DEFAULT '',
     linked_at INTEGER NOT NULL
   );
   CREATE TABLE telegram_link_codes (
     code_hash TEXT PRIMARY KEY,
     owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     expires_at INTEGER NOT NULL,
     used_at INTEGER
   );
   CREATE INDEX telegram_link_codes_owner ON telegram_link_codes(owner_id);
   CREATE TABLE telegram_updates (update_id INTEGER PRIMARY KEY, received_at INTEGER NOT NULL);
   CREATE TABLE telegram_files (
     owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     unique_id TEXT NOT NULL,
     file_id TEXT NOT NULL,
     kind TEXT NOT NULL CHECK (kind IN ('photo','video','document')),
     mime TEXT NOT NULL DEFAULT '',
     name TEXT NOT NULL DEFAULT '',
     size INTEGER NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL,
     PRIMARY KEY (owner_id, unique_id)
   );
   CREATE TABLE telegram_threads (
     owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     key TEXT NOT NULL,
     client_id TEXT NOT NULL,
     created_at INTEGER NOT NULL,
     PRIMARY KEY (owner_id, key)
   );
   CREATE TABLE reminder_deliveries (
     owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     client_id TEXT NOT NULL,
     occurrence TEXT NOT NULL,
     status TEXT NOT NULL CHECK (status IN ('pending','sending','sent','retry','failed','skipped')),
     attempts INTEGER NOT NULL DEFAULT 0,
     next_try INTEGER NOT NULL,
     lease_until INTEGER NOT NULL DEFAULT 0,
     sent_at INTEGER,
     message_id INTEGER,
     error TEXT NOT NULL DEFAULT '',
     PRIMARY KEY (owner_id, client_id, occurrence)
   );
   CREATE INDEX reminder_due ON reminder_deliveries(status, next_try);`,
  // 3: pengaturan server yang bisa diubah dari Profil (token bot Telegram). Tidak pernah dikirim ke browser.
  `CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL);`,
  // 4: pasangan. Dua baris per pasangan (satu per orang), kode undangan sekali pakai (hash saja),
  // surat antarpasangan, dan rencana berdua yang terikat ke pasangan (pair_id = hash dua id terurut).
  `CREATE TABLE partners (
     user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
     partner_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
     pair_id TEXT NOT NULL,
     since INTEGER NOT NULL
   );
   CREATE TABLE partner_codes (
     code_hash TEXT PRIMARY KEY,
     owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     expires_at INTEGER NOT NULL
   );
   CREATE TABLE letters (
     id TEXT PRIMARY KEY,
     from_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     to_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     body TEXT NOT NULL,
     sticker TEXT NOT NULL DEFAULT '',
     created_at INTEGER NOT NULL,
     read_at INTEGER,
     hidden_from INTEGER NOT NULL DEFAULT 0,
     hidden_to INTEGER NOT NULL DEFAULT 0
   );
   CREATE INDEX letters_to ON letters(to_id, created_at);
   CREATE INDEX letters_from ON letters(from_id, created_at);
   CREATE TABLE plans (
     id TEXT PRIMARY KEY,
     pair_id TEXT NOT NULL,
     created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     title TEXT NOT NULL,
     note TEXT NOT NULL DEFAULT '',
     place TEXT NOT NULL DEFAULT '',
     time TEXT NOT NULL DEFAULT '',
     done INTEGER NOT NULL DEFAULT 0,
     deleted INTEGER NOT NULL DEFAULT 0,
     updated_at INTEGER NOT NULL,
     updated_by TEXT NOT NULL
   );
   CREATE INDEX plans_pair ON plans(pair_id, updated_at);`,
  // 5: notifikasi walau web ditutup (Web Push) dan pengaturan jaga diri di server.
  `CREATE TABLE push_subscriptions (
     id TEXT PRIMARY KEY,
     owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     endpoint TEXT NOT NULL,
     p256dh TEXT NOT NULL,
     auth TEXT NOT NULL,
     label TEXT NOT NULL DEFAULT '',
     created_at INTEGER NOT NULL,
     last_ok INTEGER,
     failures INTEGER NOT NULL DEFAULT 0
   );
   CREATE INDEX push_subscriptions_owner ON push_subscriptions(owner_id);
   CREATE TABLE care_settings (
     owner_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
     data TEXT NOT NULL,
     updated_at INTEGER NOT NULL
   );
   CREATE TABLE push_deliveries (
     owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     key TEXT NOT NULL,
     status TEXT NOT NULL,
     attempts INTEGER NOT NULL DEFAULT 0,
     next_try INTEGER NOT NULL,
     lease_until INTEGER,
     sent_at INTEGER,
     error TEXT NOT NULL DEFAULT '',
     PRIMARY KEY (owner_id, key)
   );
   CREATE INDEX push_deliveries_due ON push_deliveries(status, next_try);
   CREATE TABLE device_codes (
     code_hash TEXT PRIMARY KEY,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     expires_at INTEGER NOT NULL
   );`,
  // Masuk dari aplikasi HP lewat Google (halaman web) atau Telegram (tombol di bot).
  // HP memegang secret; yang menyetujui hanya tahu id. Hanya hash yang disimpan.
  `CREATE TABLE app_logins (
     id_hash TEXT PRIMARY KEY,
     secret_hash TEXT NOT NULL,
     method TEXT NOT NULL CHECK (method IN ('google','telegram')),
     pin TEXT NOT NULL,
     user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
     created_at INTEGER NOT NULL,
     expires_at INTEGER NOT NULL
   );
   CREATE INDEX app_logins_expiry ON app_logins(expires_at);`,
  // Kapsul waktu: surat terkunci sampai open_at. Isinya tidak dikirim ke penerima sebelum waktunya.
  `ALTER TABLE letters ADD COLUMN open_at INTEGER;
   ALTER TABLE letters ADD COLUMN open_told INTEGER NOT NULL DEFAULT 0;
   CREATE INDEX letters_open ON letters(open_at) WHERE open_at IS NOT NULL AND open_told = 0;`,
  // Perangkat dan riwayat masuk: tiap sesi punya id publik (bukan token) dan satu baris riwayat.
  // Lokasi GPS hanya diisi aplikasi sekali saat masuk dan hanya bila pemilik mengizinkan.
  `ALTER TABLE sessions ADD COLUMN id TEXT;
   ALTER TABLE sessions ADD COLUMN last_seen_at INTEGER;
   UPDATE sessions SET id = lower(hex(randomblob(12))), last_seen_at = created_at;
   CREATE UNIQUE INDEX sessions_id ON sessions(id);
   CREATE TABLE logins (
     id TEXT PRIMARY KEY,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     session_id TEXT,
     at INTEGER NOT NULL,
     method TEXT NOT NULL,
     ip TEXT NOT NULL DEFAULT '',
     agent TEXT NOT NULL DEFAULT '',
     device TEXT,
     place TEXT,
     lat REAL,
     lng REAL,
     accuracy REAL,
     reported_at INTEGER,
     hidden INTEGER NOT NULL DEFAULT 0
   );
   CREATE INDEX logins_user ON logins(user_id, at);
   CREATE INDEX logins_session ON logins(session_id);`,
  // Catatan harian yang dulu hanya di perangkat: dinding bangga, catatan lega, cek sebelum keluar, To-Do harian.
  // Satu baris per kunci localStorage/SharedPreferences yang sama di web dan HP. `seq` untuk tarik perubahan.
  `CREATE TABLE journal (
     owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     key TEXT NOT NULL,
     data TEXT NOT NULL,
     removed TEXT NOT NULL DEFAULT '[]',
     updated_at INTEGER NOT NULL,
     seq INTEGER NOT NULL,
     PRIMARY KEY (owner_id, key)
   );
   CREATE INDEX journal_seq ON journal(owner_id, seq);`,
  // Link iCal pribadi Luma (rahasia, tidak pernah dikirim balik ke klien) dan acara yang sudah dijadikan agenda.
  `CREATE TABLE luma_feeds (
     owner_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
     url TEXT NOT NULL,
     last_ok_at INTEGER,
     last_try_at INTEGER,
     last_error TEXT,
     created_at INTEGER NOT NULL
   );
   CREATE TABLE luma_events (
     owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     uid TEXT NOT NULL,
     client_id TEXT NOT NULL,
     hash TEXT NOT NULL,
     dismissed INTEGER NOT NULL DEFAULT 0,
     start_at INTEGER NOT NULL,
     PRIMARY KEY (owner_id, uid)
   );`,
  // Ringkasan acara yang terbaca dari feed Luma (judul, jam, tempat), termasuk yang baru lewat,
  // supaya Iqlima bisa melihat link-nya bekerja walau belum ada acara mendatang.
  `ALTER TABLE luma_feeds ADD COLUMN summary TEXT NOT NULL DEFAULT '[]';`,
  // Kalender tersambung (Luma, Google, Outlook, Apple), beberapa per pemilik. Link Luma lama dipindah ke sini
  // dengan id "luma-<pemilik>" dan acaranya tetap memakai client_id lama, jadi agenda tidak dobel.
  `CREATE TABLE calendar_feeds (
     id TEXT PRIMARY KEY,
     owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     kind TEXT NOT NULL,
     url TEXT NOT NULL,
     name TEXT NOT NULL DEFAULT '',
     last_ok_at INTEGER,
     last_try_at INTEGER,
     last_error TEXT,
     created_at INTEGER NOT NULL,
     summary TEXT NOT NULL DEFAULT '[]'
   );
   CREATE UNIQUE INDEX calendar_feeds_url ON calendar_feeds(owner_id, url);
   CREATE TABLE calendar_events (
     feed_id TEXT NOT NULL REFERENCES calendar_feeds(id) ON DELETE CASCADE,
     owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     uid TEXT NOT NULL,
     client_id TEXT NOT NULL,
     hash TEXT NOT NULL,
     dismissed INTEGER NOT NULL DEFAULT 0,
     start_at INTEGER NOT NULL,
     PRIMARY KEY (feed_id, uid)
   );
   CREATE INDEX calendar_events_owner ON calendar_events(owner_id, uid);
   INSERT INTO calendar_feeds (id, owner_id, kind, url, name, last_ok_at, last_try_at, last_error, created_at, summary)
     SELECT 'luma-' || owner_id, owner_id, 'luma', url, '', last_ok_at, last_try_at, last_error, created_at, summary FROM luma_feeds;
   INSERT INTO calendar_events (feed_id, owner_id, uid, client_id, hash, dismissed, start_at)
     SELECT 'luma-' || owner_id, owner_id, uid, client_id, hash, dismissed, start_at FROM luma_events;
   DROP TABLE luma_events;
   DROP TABLE luma_feeds;`,
  // Gambar sampul acara Luma (dari halaman acaranya). NULL = belum dicari, '' = tidak ada.
  `ALTER TABLE calendar_events ADD COLUMN image TEXT;`,
  `CREATE TABLE mimi_events (seq INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, event_id TEXT NOT NULL, data TEXT NOT NULL, UNIQUE(owner,event_id));
   CREATE INDEX mimi_events_owner ON mimi_events(owner,seq);
   CREATE TABLE mimi_pass (digest TEXT PRIMARY KEY, session_id TEXT NOT NULL, expires INTEGER NOT NULL, ticket INTEGER NOT NULL);`,
  `CREATE TABLE item_snapshots (
    owner_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    id TEXT NOT NULL, at INTEGER NOT NULL, entries TEXT NOT NULL
  );`,
  // Kapsul lama tetap terlihat. Surat kejutan belum muncul di kotak masuk sebelum open_at.
  `ALTER TABLE letters ADD COLUMN surprise INTEGER NOT NULL DEFAULT 0 CHECK(surprise IN (0,1));
   ALTER TABLE letters ADD COLUMN open_retry_at INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE letters ADD COLUMN open_attempts INTEGER NOT NULL DEFAULT 0;
   CREATE TABLE room_last_visit (
     owner_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
     visited_at INTEGER NOT NULL, entry_id TEXT, previous_at INTEGER NOT NULL DEFAULT 0
   );`,
  // Seluruh isi brankas termasuk nama layanan dienkripsi di perangkat.
  `CREATE TABLE vaults (
    owner TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    revision INTEGER NOT NULL CHECK(revision>0),
    salt TEXT NOT NULL, iv TEXT NOT NULL, box TEXT NOT NULL
  );`,
];

export type Db = Database.Database;

export const SCHEMA_VERSION = migrations.length;

// upTo hanya untuk uji: membuka database pada versi lama untuk menguji jalur upgrade.
export function openDatabase(path: string, upTo = migrations.length): Db {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  db.exec('CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL)');
  const row = db.prepare('SELECT version FROM schema_version').get() as { version: number } | undefined;
  let version = row?.version ?? 0;
  if (!row) db.prepare('INSERT INTO schema_version VALUES (0)').run();
  for (; version < upTo; version++) {
    db.transaction(() => {
      db.exec(migrations[version]);
      db.prepare('UPDATE schema_version SET version = ?').run(version + 1);
    })();
  }
  return db;
}

export const DB = Symbol('DB');
