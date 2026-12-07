# Model data (migrasi 5)

SQLite dengan WAL, foreign key aktif, dan `busy_timeout` 5 detik. Migrasi berurutan di `server/src/db.ts`, masing-masing dalam transaksi, versinya di `schema_version`.

| Tabel | Isi dan aturan |
|---|---|
| users | `id` UUID, `google_sub` unik, email, nama, zona waktu (bawaan Asia/Jakarta), waktu dibuat. Migrasi 2: `quiet_start`, `quiet_end` (menit, bawaan 1320 dan 360, `NULL` berarti jam tenang mati) |
| sessions | `token_hash` (SHA-256, kunci utama), `user_id` → users, dibuat, kedaluwarsa. Sesi lama dibersihkan saat sesi baru dibuat. |
| items | Kunci `(owner_id, client_id)`. `kind` note/account/agenda, `search` (teks kecil untuk pencarian, termasuk nama file lampiran), `data` (JSON titipan yang sudah divalidasi), `deleted` (tombstone), `updated_at`, `seq` |
| counters | `seq` global yang naik setiap penulisan; dipakai sebagai cursor sinkron |
| telegram_links | Satu pemilik ↔ satu akun Telegram. Kunci `owner_id`, `tg_user_id` unik, `chat_id`, username, waktu tersambung |
| telegram_link_codes | `code_hash` (SHA-256 kode `/start`), pemilik, kedaluwarsa, `used_at`. Kode mentah tidak pernah disimpan. |
| telegram_updates | `update_id` yang sudah diproses (deduplikasi). Dibersihkan setelah 7 hari. |
| telegram_files | Kunci `(owner_id, unique_id)`, `file_id` Telegram, jenis, mime, nama, ukuran. Satu-satunya sumber untuk proksi `/v1/media`. |
| telegram_threads | Kunci `(owner_id, key)`: `msg:<id pesan Mimi>` → titipan (untuk balasan waktu) dan `group:<media_group_id>` → titipan (album) |
| settings | Migrasi 3. `key`, `value`, `updated_at`. Dipakai untuk bot dari Profil: `telegram.token`, `telegram.username`, `telegram.secret` (secret webhook acak), `telegram.owner` (pengguna yang memasang). Tidak pernah dikirim ke browser. |
| partners | Migrasi 4. Satu baris per arah: `user_id` (kunci utama), `partner_id`, `pair_id` (SHA-256 dua id yang diurutkan), `since`. Seseorang hanya punya satu pasangan. Putus = hapus dua baris dengan `pair_id` yang sama. |
| partner_codes | Migrasi 4. `code_hash` (SHA-256 kode 8 huruf), `owner_id`, kedaluwarsa (24 jam), `used_at`. Kode mentah tidak disimpan. Kode lama pemilik dihapus saat membuat yang baru. |
| letters | Migrasi 4. `id` UUID, `from_id`, `to_id`, `body` ≤ 1000, `sticker` dari daftar tetap, `created_at`, `read_at`, `hidden_from`, `hidden_to` (sembunyikan per sisi, bukan hapus). Indeks `(to_id, created_at)`. |
| plans | Migrasi 4. `id`, `pair_id`, `created_by`, `title` ≤ 100, `note` ≤ 500, `place` ≤ 160, `time`, `done`, `deleted`, `updated_at`, `updated_by`. Last-write-wins per rencana, sama dengan titipan. |
| push_subscriptions | Migrasi 5. Satu baris per browser: `id` (SHA-256 endpoint), `owner_id`, `endpoint`, kunci `p256dh` dan `auth`, label perangkat, `last_ok`, `failures`. Browser yang sama didaftarkan akun lain pindah pemilik. Maksimal 10 per pemilik. 404/410 dari layanan push menghapus barisnya. |
| care_settings | Migrasi 5. Pilihan jaga diri (minum, makan, istirahat, tidur) per pemilik, dikirim dari web saat notifikasi aktif. |
| push_deliveries | Migrasi 5. Kunci `(owner_id, key)`: `agenda\|<clientId>\|<occurrence>` atau `care\|<jenis-jam>\|<tanggal>`. Status, percobaan, `next_try`, sewa, sama dengan `reminder_deliveries`. |
| device_codes | Migrasi 5. Kode sekali pakai untuk menyambungkan aplikasi HP: hash kode, pemilik, kedaluwarsa 10 menit. Dihapus saat ditukar (`DELETE … RETURNING`) sehingga dua penukaran bersamaan tidak bisa sama-sama berhasil. |
| calendar_feeds | Migrasi 12 (menggantikan `luma_feeds` dari migrasi 10 dan 11). `id`, `owner_id`, `kind` (luma, google, outlook, apple), `url` (link iCal rahasia: tidak pernah dikirim balik ke klien dan tidak masuk log), `name` (X-WR-CALNAME), `last_ok_at`, `last_try_at`, `last_error` (kode saja), `created_at`, `summary` (JSON judul, jam, tempat; paling banyak 10 mendatang dan 5 dari 30 hari terakhir). Unik `(owner_id, url)`. Paling banyak 5 per pemilik. Baris Luma lama pindah dengan id `luma-<owner_id>`. |
| calendar_events | Migrasi 12 (menggantikan `luma_events`). Kunci `(feed_id, uid)`; `uid` acara, untuk acara berulang `<UID>\|<RECURRENCE-ID>`. `owner_id`, `client_id` agenda (Luma: `luma-` + 24 hex SHA-256 UID; lainnya `cal-` + 24 hex SHA-256 feed dan UID), `hash`, `dismissed`, `start_at`. Ikut terhapus saat kalendernya diputus. Migrasi 13: `image` (sampul acara Luma; NULL belum dicari, kosong berarti tidak ada). |
| reminder_deliveries | Kunci `(owner_id, client_id, occurrence)`; `occurrence` = `"<time>\|<snoozeUntil atau 0>"`. Status `pending`, `sending`, `sent`, `retry`, `failed`, `skipped`, jumlah percobaan, `next_try`, `lease_until`, id pesan terkirim, kode error terakhir |

Satu perubahan sinkron diproses dalam satu transaksi. Tombstone dipertahankan agar perangkat lain tahu titipan sudah dihapus.

**Dari localStorage.** Web memberi setiap titipan `clientId` dan `updatedAt` (titipan lama diberi `updatedAt: 1` sehingga salinan server yang lebih baru menang). Contoh bawaan prototipe ditandai `demo: true` dan tidak dipindahkan. Pemindahan hanya berjalan setelah Iqlima menekan **Pindahkan titipan**, dan aman diulang karena `clientId` unik per pemilik.

**Migrasi 1 → 2.** Format lama: lima tabel di atas tanpa kolom jam tenang. Migrasi 2 hanya menambah dua kolom (`ALTER TABLE ... ADD COLUMN` dengan nilai bawaan) dan enam tabel baru dalam satu transaksi; tidak ada data lama yang diubah. Bila gagal di tengah, transaksi batal dan `schema_version` tetap 1. Server versi lama tetap bisa membuka database versi 2 (kolom dan tabel tambahan diabaikan), jadi rollback cukup menjalankan image lama dengan volume yang sama. Uji `database versi 1 berisi data naik ke versi 2 tanpa kehilangan apa pun` membuat database versi 1 berisi pengguna dan titipan, menaikkannya, lalu memeriksa isi, nilai bawaan, dan pembukaan ulang.

**Migrasi 2 → 3.** Hanya menambah tabel `settings` dalam satu transaksi. Server versi lama mengabaikannya; bot dari Profil berhenti sampai versi baru dipasang lagi.

**Migrasi 3 → 4.** Hanya menambah empat tabel di atas beserta indeksnya dalam satu transaksi; tabel lama tidak disentuh. Bila gagal, transaksi batal dan `schema_version` tetap 3. Server versi lama mengabaikan tabel baru, jadi rollback cukup menjalankan image lama dengan volume yang sama (fitur pasangan berhenti, surat dan rencana tetap tersimpan). Uji `database versi 1 berisi data naik ke versi terbaru tanpa kehilangan apa pun` di `api.test.ts` membuka database versi 1 berisi data lalu menaikkannya sampai versi 4.

**Migrasi 4 → 5.** Hanya menambah empat tabel di atas dalam satu transaksi. Bila gagal, `schema_version` tetap 4. Server versi lama mengabaikan tabel baru; rollback cukup menjalankan image lama dengan volume yang sama (notifikasi push dan sambung HP berhenti, data lain utuh). Kunci VAPID dan rahasia tombol notifikasi disimpan di `settings` (`push.vapid_public`, `push.vapid_private`, `push.action_secret`) dan ikut ke backup.

**Pasangan dan privasi.** Semua kueri surat dan rencana diturunkan dari `partners` milik pengguna yang sedang masuk, tidak dari id di permintaan. Tabel `items` tidak pernah di-join dengan `partners`, jadi tidak ada jalan dari pasangan ke koleksi. Setelah putus, surat dan rencana tetap ada di database dan muncul lagi hanya bila dua orang yang sama tersambung kembali (`pair_id` sama).

**Token di database.** Token bot dari Profil disimpan apa adanya di `settings`, jadi ikut ke dalam backup. Perlakukan file database dan backup sebagai rahasia. Kalau backup bocor, ganti token lewat `/token` di BotFather lalu Ganti token di Profil.

**Satu kali tepat.** Update Telegram dicatat di `telegram_updates` dalam transaksi yang sama dengan titipan yang dibuatnya, jadi pengiriman ulang dari Telegram tidak membuat dobel dan kegagalan di tengah membatalkan semuanya. Pengingat diklaim dengan `UPDATE ... RETURNING` atomik dengan sewa 2 menit, dan kunci `occurrence` mencegah satu kejadian terkirim dua kali.

**Backup.** `npm run backup -- <database> <folder>` membuat salinan konsisten lewat API backup SQLite, lalu membuka salinannya, menjalankan `integrity_check`, dan membandingkan jumlah pengguna serta titipan. Tes `backup.test.ts` memulihkan salinan dan memeriksa kepemilikan tetap sama. Backup menyalin seluruh database, termasuk tabel Telegram.
