# Kontrak API Titip Mimi (v1)

Server NestJS di `server/` melayani web statis dan API di domain yang sama. Semua respons API memakai `Cache-Control: no-store`. Kesalahan berbentuk `{ "code": "...", "message": "kalimat untuk Iqlima" }`.

## Sesi

| Operasi | Permintaan | Respons |
|---|---|---|
| Masuk | `POST /v1/auth/google` body `{ "credential": "<ID token dari Google Identity Services>" }` | `200 { user: {id,name,email}, expiresAt }` + cookie `mimi_session` (HttpOnly, SameSite=Lax, Secure di produksi). Dengan header `X-Mimi-Client: token`, respons juga memuat `token` untuk aplikasi HP atau web di domain lain. |
| Siapa saya | `GET /v1/me` | `200 { id, name, email, timezone }` |
| Keluar | `POST /v1/auth/logout` | `204`, sesi dicabut dan cookie dihapus |

Identitas selalu diturunkan dari sesi yang diverifikasi server. Token sesi 256 bit; database hanya menyimpan hash SHA-256. Masa berlaku `SESSION_DAYS` (bawaan 30 hari).

| Status | `code` | Arti |
|---|---|---|
| 400 | `bad_credential` | Body tidak berisi credential |
| 401 | `google_rejected`, `email_unverified` | Token Google tidak valid, kedaluwarsa, Google tak terjangkau, atau email belum terverifikasi |
| 401 | `session_expired` | Sesi tidak ada, dicabut, atau kedaluwarsa. Klien meminta masuk lagi. |
| 403 | `not_invited` | Email tidak ada di `ALLOWED_EMAILS` |
| 403 | `missing_header` | Permintaan berbasis cookie tanpa header `X-Mimi: 1` (perlindungan CSRF) |
| 429 | `too_many` | Lebih dari 10 percobaan masuk per menit per alamat |
| 503 | `login_disabled` | `GOOGLE_CLIENT_ID` belum diatur |

## Sinkron titipan

`POST /v1/sync` body `{ "changes": [...], "since": <cursor> }`, maksimal 500 perubahan per permintaan.

Setiap perubahan adalah satu titipan lengkap seperti di localStorage web, ditambah `clientId` (8–64 karakter `[A-Za-z0-9_-]`) dan `updatedAt` (milidetik). Penghapusan dikirim sebagai `{ clientId, deleted: true, updatedAt }`.

Aturan penggabungan per titipan: **yang `updatedAt`-nya lebih baru menang** (last-write-wins). Seri diputus secara deterministik dari isi data sehingga semua perangkat berakhir sama. `updatedAt` lebih dari 5 menit di masa depan dipangkas. Mengirim ulang perubahan yang sama aman: hasilnya `stale` dan tidak menggandakan apa pun.

Respons:

```json
{
  "results": [{ "clientId": "nota-0001", "status": "saved" }, { "clientId": "x", "status": "invalid", "error": "clientId tidak valid" }],
  "items": [{ "clientId": "nota-0001", "kind": "agenda", "title": "Ambil jahitan", "note": "", "time": "2026-11-28T16:00", "done": false, "updatedAt": 1764316800000, "deleted": false, "seq": 12 }],
  "cursor": 12,
  "more": false
}
```

`items` berisi semua titipan pemilik dengan `seq > since`, termasuk yang baru disimpan. Simpan `cursor` untuk permintaan berikutnya. Bila `more` bernilai true, ulangi dengan cursor baru.

Validasi per titipan (gagal = `invalid`, titipan lain tetap diproses): judul 1–100 karakter, catatan ≤ 4000, `time` kosong atau `YYYY-MM-DDTHH:MM` (waktu lokal pengguna), kartu akun wajib `identity` ≤ 160. Opsional: `place` ≤ 160 (tempat acara) dan, khusus kartu akun, `vault` salah satu `google`, `apple`, `bitwarden`, `onepassword`, `samsung`, `browser`, `other` (di mana kata sandinya disimpan). Langganan berbayar (khusus kartu akun, semua ikut atau tidak sama sekali): `billEvery` `monthly`/`yearly`, `billDay` 1–31, `billMonth` 1–12 (wajib untuk `yearly`), `billPrice` bilangan bulat rupiah 0–1.000.000.000 (opsional). Tanggal 31 di bulan pendek dianggap hari terakhir bulan itu. Pengingat pukul 09.00 tiga hari sebelum dan pada harinya: HP membuat alarm sendiri, server mengirim lewat Web Push dan Telegram (satu kali per kejadian, jendela 45 menit, ditahan saat jam tenang, dicek ulang sebelum kirim; kunci `bill|<clientId>|<tanggal>|<3 atau 0>`). Kolom yang tidak dikenal, termasuk apa pun yang mirip kata sandi, dibuang.

## Cari

`GET /v1/items?q=canva` → `{ items: [...] }`, maksimal 100 hasil milik pengguna aktif, tidak termasuk yang dihapus. Mencari judul, catatan, email/label, cara masuk, tempat, dan nama file lampiran.

## Contoh dua akun fiktif

```sh
# Akun A (iqlima.uji@contoh.id) menitip kartu Canva kampus
curl -X POST https://mimi.contoh.id/v1/sync -H "Authorization: Bearer $TOKEN_A" -H 'Content-Type: application/json' \
  -d '{"changes":[{"clientId":"canva-kampus-01","kind":"account","title":"Canva","identity":"akun kampus","method":"Google","note":"","time":"","done":false,"updatedAt":1764316800000}],"since":0}'
# Akun B (jundy.uji@contoh.id) menerima daftar kosong
curl -X POST https://mimi.contoh.id/v1/sync -H "Authorization: Bearer $TOKEN_B" -H 'Content-Type: application/json' -d '{"changes":[],"since":0}'
```

Untuk Flutter: gunakan `google_sign_in` untuk mendapat ID token dengan Client ID web yang sama (serverClientId), kirim ke `/v1/auth/google` dengan `X-Mimi-Client: token`, simpan token di penyimpanan aman perangkat, lalu panggil `/v1/sync` dengan header `Authorization: Bearer`.

## Telegram (TG-1, REM-1)

Bot opsional. Bot berasal dari `TELEGRAM_BOT_TOKEN` di server (diutamakan) atau dari token yang ditempel di Profil (`POST /v1/telegram/bot`). Tanpa keduanya, endpoint tautan dan lampiran menjawab `503 telegram_disabled`. Token bot hanya ada di server; browser tidak pernah menerima token atau `file_id`.

| Operasi | Permintaan | Respons |
|---|---|---|
| Status | `GET /v1/telegram` | `200 { enabled, bot: { username, source, mine, receiving, canInstall }, linked, username, linkedAt, timezone, quietStart, quietEnd }`. `bot.source` `env` atau `profil`; `mine` benar bila pengguna ini yang memasang; `receiving` `polling`, `webhook`, atau `null`; `canInstall` benar bila pengguna ini boleh memasang atau mengganti bot. `username` di luar `bot` adalah akun Telegram pengguna yang tersambung. Jam tenang dalam menit sejak 00.00 di zona pengguna; `null` berarti mati. Bawaan 1320 (22.00) sampai 360 (06.00). |
| Pasang bot | `POST /v1/telegram/bot` body `{ "token": "<token dari BotFather>" }` | `200` status terbaru. Server memanggil `getMe`, menyimpan token, username, secret webhook acak, dan pemasangnya, memasang deskripsi pendek, deskripsi, dan menu perintah, lalu mulai menerima pesan: webhook bila `PUBLIC_URL` https, selain itu polling. Mengganti ke bot lain menghapus semua sambungan Telegram (obrolannya berbeda). |
| Lepas bot | `POST /v1/telegram/bot/remove` | `204`. Token dihapus, webhook dilepas, semua sambungan dan pengingat yang menunggu dibatalkan. Titipan tetap ada. |
| Buat tautan | `POST /v1/telegram/link` body `{}` | `200 { url: "https://t.me/<bot>?start=<kode>", expiresAt }`. Kode acak 144 bit, sekali pakai, berlaku 10 menit, hanya hash-nya yang disimpan. Membuat tautan baru membatalkan kode lama milik pengguna yang sama. |
| Jam tenang | `POST /v1/telegram/settings` body `{ "quietStart": 1320, "quietEnd": 360 }` atau keduanya `null` | `200` status terbaru. `400 bad_quiet` bila di luar 0–1439 atau hanya satu yang `null`. |
| Putuskan | `POST /v1/telegram/unlink` | `204`. Pengingat yang menunggu dibatalkan (`skipped`). Titipan tetap ada. |
| Lampiran | `GET /v1/media/<id>` (`id` = `attachments[].id`) | Isi file. Gambar, mp4/webm, dan PDF tampil langsung; tipe lain dipaksa unduh (`application/octet-stream`, `attachment`). Selalu `Content-Security-Policy: sandbox` dan `Cache-Control: private, max-age=3600`. |
| Unggah lampiran | `POST /v1/media/upload`, badan = isi file mentah. Header: `Content-Type` tipe file, `X-File-Name` (encodeURIComponent), `X-Caption` opsional (judul titipan, maks 200). | `200 { "kind": "photo", "id": "AgADxyz", "name": "nota.jpg", "mime": "image/jpeg", "size": 182311 }`. File diteruskan bot ke obrolan Telegram pemilik tanpa bunyi, server tidak menyimpan isinya. Klien lalu menambahkan objek ini ke `attachments` titipan lewat `/v1/sync`. JPEG/PNG/WebP sampai 10 MB jadi foto, `video/mp4` jadi video, selain itu dokumen. Galat: `400 empty`, `409 telegram_unlinked` (belum tertaut atau bot diblokir), `413 too_big` (lebih dari 20 MB), `429 too_many` (lebih dari 20 per menit), `502 telegram_unavailable`, `503 telegram_disabled`. |
| Webhook | `POST /v1/telegram/webhook` (hanya untuk Telegram) | `200 {}`. Wajib header `X-Telegram-Bot-Api-Secret-Token` yang sama dengan `TELEGRAM_WEBHOOK_SECRET`; selain itu `404`. Tidak butuh `X-Mimi`. |

| Status | `code` | Arti dan cara mencoba ulang |
|---|---|---|
| 404 | `not_found` | Lampiran tidak ada atau milik orang lain (sengaja tidak dibedakan) |
| 413 | `too_big` | File lebih dari 20 MB, batas unduh Bot API. Buka dari Telegram; pengingat tetap membawa file lewat `file_id`. |
| 502 | `telegram_unavailable` | Telegram tidak terjangkau saat mengambil file. Aman dicoba lagi. |
| 400 | `bad_token` | Bentuk token salah (harus `angka:huruf`) |
| 400 | `token_rejected` | Telegram menolak token (sudah diganti atau bukan bot) |
| 403 | `not_bot_owner` | Bot dipasang dari akun lain; hanya pemasangnya yang boleh mengganti atau melepas |
| 409 | `managed_by_server` | Bot berasal dari `TELEGRAM_BOT_TOKEN`; diganti lewat server, bukan Profil |
| 503 | `telegram_disabled` | Belum ada bot |

**Bentuk titipan dari Telegram.** Sama dengan titipan web, ditambah dua kolom opsional yang ikut sinkron dan divalidasi server:

```json
{
  "clientId": "tg-Qm9rU2VuZGlyaQ", "kind": "note", "title": "Nota jahit", "note": "bawa uang 35rb",
  "time": "", "done": false, "source": "telegram",
  "attachments": [{ "kind": "photo", "id": "AQADb2xyZGVtbw", "mime": "image/jpeg", "size": 1737 }]
}
```

Klien boleh mengirim ulang `attachments` lewat `/v1/sync` (misalnya saat mengubah judul), tetapi `/v1/media` hanya melayani `id` yang tercatat dari Telegram milik pemilik itu. Menyalin `id` milik akun lain tidak membuka filenya.

**Alur di Telegram.** Satu kiriman (teks, foto, video, dokumen, atau satu album) menjadi satu titipan tanpa jadwal. Mimi membalas dengan tombol waktu: dari caption atau teks ("jumat jam 4 sore"), atau pilihan cepat "Nanti malam 19.00" dan "Besok pagi 08.00". Membalas pesan Mimi dengan waktu ("besok jam 9 pagi") juga mengonfirmasi. Jadwal baru aktif setelah dikonfirmasi. Perintah: `/hariini`, `/besok`, `/cari kata`, `/tenang 22-6` atau `/tenang mati`, `/id` (menampilkan ID dan username Telegram, juga sebelum tersambung; ID tidak perlu diisi di mana pun karena tercatat otomatis saat menautkan), `/bantuan`, `/stop`.

**Pengingat.** Saat jatuh tempo, Mimi mengirim judul, waktu dalam zona pengguna, catatan, dan lampiran pertama, dengan tombol **Sudah selesai**, **Tunda 10 menit**, **Tunda 1 jam**. Selesai dari Telegram sama dengan di web: rutinitas berulang menjadi riwayat dan jadwal berikutnya dibuat. Tunda mengisi `snoozeUntil`, sama dengan web.

## Pasangan, surat, dan rencana berdua

Semua di bawah `/v1/partner`, butuh sesi dan header `X-Mimi: 1` untuk POST. Identitas dan pasangan selalu diturunkan dari sesi; tidak ada parameter `userId`. Pasangan tidak pernah bisa membaca `items` milik yang lain.

| Aksi | Permintaan | Respons |
|---|---|---|
| Status | `GET /v1/partner` | `{ "paired": true, "partner": { "name": "Uji B" }, "since": 1795870000000, "unread": 1, "me": { "name": "Uji A" } }`. Belum tersambung: `paired: false`, `partner: null`, `since: null`. |
| Buat kode | `POST /v1/partner/invite` `{}` | `{ "code": "K7MPQ2XA", "expiresAt": 1795956400000 }` (milidetik). 8 huruf tanpa 0/O/1/I, berlaku 24 jam, sekali pakai. Kode lama pemilik batal. |
| Pakai kode | `POST /v1/partner/accept` `{ "code": "k7mp-q2xa" }` | Status seperti di atas. Huruf kecil, spasi, dan tanda hubung diabaikan. |
| Putus | `POST /v1/partner/leave` `{}` | `204`. Aman diulang. |
| Surat | `GET /v1/partner/letters` | `{ "received": [{ "id", "body", "sticker", "at", "read", "openAt"?, "locked"? }], "sent": [...], "unread": 1, "from": "Uji B" }`. Kapsul waktu membawa `openAt` (ISO) dan `locked`. Selama terkunci, penerima mendapat `body: ""` dan surat itu tidak dihitung di `unread`; pengirim tetap melihat isinya. |
| Kirim surat | `POST /v1/partner/letters` `{ "body": "Semangat ya ♡", "sticker": "🌸", "openAt"?: "2027-02-14T00:00:00.000Z" }` | `201 { "id", "body", "sticker", "at", "read": false }` (kapsul: plus `openAt`, `locked: true`). Stiker di luar daftar `♡ 🌸 ☕ 🌙 🧸 ✨` menjadi `♡`. Pasangan dikabari lewat Telegram bila tersambung dan bukan jam tenang; untuk kapsul kabarnya tanpa isi, lalu dikabari lagi saat boleh dibuka (dicek tiap menit, ditunda bila jam tenang). |
| Tandai dibaca (kapsul) | sama seperti di bawah | Kapsul yang masih terkunci menjawab `404 not_found`. |
| Tandai dibaca | `POST /v1/partner/letters/<id>/read` | `204`. Hanya penerima. |
| Sembunyikan | `POST /v1/partner/letters/<id>/hide` | `204`. Hanya untuk sisi yang meminta. |
| Rencana | `GET /v1/partner/plans` | `{ "plans": [{ "id", "title", "note", "place", "time", "done", "updatedAt", "byMe", "by" }] }` |
| Simpan rencana | `POST /v1/partner/plans` `{ "id"?, "title", "time"?, "place"?, "note"?, "done"?, "updatedAt"? }` | `{ "plan": {...}, "status": "saved" }` atau `"stale"` bila versi server lebih baru (last-write-wins). Tanpa `id` = rencana baru, pasangan dikabari lewat Telegram. |
| Hapus rencana | `POST /v1/partner/plans/<id>/remove` | `204` |

| Status | `code` | Arti dan cara mencoba ulang |
|---|---|---|
| 400 | `bad_code` | Kode salah, kedaluwarsa, atau sudah dipakai. Minta kode baru. |
| 400 | `own_code` | Memasukkan kode sendiri |
| 409 | `already_paired` | Salah satu akun sudah punya pasangan. Putus dulu. |
| 409 | `not_paired` | Fitur surat atau rencana dipakai sebelum tersambung |
| 400 | `empty_letter`, `bad_plan` | Isi surat kosong atau rencana tanpa judul |
| 400 | `bad_open_at` | `openAt` bukan tanggal, kurang dari 1 menit lagi, atau lebih dari 5 tahun lagi |
| 404 | `not_found` | Surat atau rencana tidak ada atau bukan milik pasangan ini (sengaja tidak dibedakan) |
| 429 | `too_many` | Lebih dari 50 surat sehari. Coba besok. |

**Tanpa server.** Web juga bisa mengirim surat dan ajakan tanpa akun: isinya dikemas di bagian `#` alamat (`/#surat?d=<base64url JSON>` atau `/#rencana?d=...`), dikirim lewat WhatsApp, lalu disimpan di browser penerima. Bagian `#` tidak pernah sampai ke server web. Isi divalidasi ulang saat dibuka (panjang, stiker, format waktu); tautan rusak diabaikan.

Contoh dua akun fiktif: `iqlima.uji@contoh.id` membuat kode, `jundy.uji@contoh.id` memasukkannya, lalu keduanya melihat `GET /v1/partner` → `paired: true`.

## Notifikasi walau web ditutup (Web Push)

Butuh sesi. Endpoint langganan datang dari browser dan hanya diterima untuk layanan push resmi (`https://` tanpa port lain ke `fcm.googleapis.com`, `android.googleapis.com`, `*.push.services.mozilla.com`, `web.push.apple.com`, `*.push.apple.com`, `*.notify.windows.com`), supaya server tidak bisa disuruh menghubungi alamat sembarang.

| Aksi | Permintaan | Respons |
|---|---|---|
| Status | `GET /v1/push` | `{ "publicKey": "<VAPID base64url>", "devices": 1, "care": { "water": true, "meal": true, "rest": true, "sleep": true }, "telegramFirst": false, "via": "semua", "telegram": true }` (`care` `null` bila belum pernah dikirim; `telegram` = akun sudah menautkan Telegram; `via` = saluran pengingat agenda dan tagihan, lihat di bawah; `telegramFirst` tetap dikirim untuk klien lama dan sama dengan `via == "telegram"`) |
| Daftar | `POST /v1/push/subscribe` `{ "subscription": <PushSubscription.toJSON()>, "label": "Chrome di Android" }` | Status seperti di atas. Ulang aman. |
| Cabut | `POST /v1/push/unsubscribe` `{ "endpoint": "https://fcm.googleapis.com/…" }` | `204`. Hanya milik sendiri. |
| Jaga diri | `POST /v1/push/care` `{ "water": true, "meal": false, "rest": true, "sleep": true }` | Pilihan tersimpan (kolom lain dibuang, selain `true` = mati) |
| Saluran pengingat | `POST /v1/push/options` `{ "via": "semua" \| "hp" \| "telegram" }` | Status seperti di atas. Nilai lain jatuh ke `"semua"`. Klien lama yang mengirim `{ "telegramFirst": true }` dibaca sebagai `"telegram"`. Pilihan jaga diri tidak ikut berubah, dan mengubah jaga diri tidak menghapus pilihan ini. |
| Tes | `POST /v1/push/test` | `{ "ok": true, "devices": 1 }`, atau `404 no_device` |
| Tombol notifikasi | `POST /v1/push/action` `{ "t": "<token dari notifikasi>", "action": "done" \| "snooze" }` | `{ "ok": true, "message": "Selesai ♡ Mimi bangga" }`. Tanpa sesi: token HMAC berlaku 48 jam untuk satu titipan dan satu kejadian. Tetap butuh `X-Mimi: 1`. |

**Isi pesan push** (terenkripsi aes128gcm untuk browser tujuan):

```json
{ "type": "agenda", "title": "Mimi mau ingetin ♡", "body": "Ambil jahitan\n🗓 Selasa, 1 Des, 16.00", "tag": "mimi-<reminderId>", "id": "<reminderId>",
  "actions": [{ "action": "done", "title": "✓ Sudah selesai" }, { "action": "snooze", "title": "Tunda 10 menit" }], "t": "<token>" }
```

`type` juga `care` (tag `water-09:00`, sama dengan notifikasi dari halaman sehingga tidak dobel) dan `test`. Service worker tidak menampilkan agenda atau jaga diri kalau Ruang Iqlima sedang dibuka dan dilihat.

**Aturan kirim.** Sama dengan Telegram: periksa ulang pemilik, selesai, dan jadwal tepat sebelum kirim; satu kejadian sekali; jam tenang menunda agenda sampai jam tenang selesai, sedangkan jaga diri yang jatuh di jam tenang dilewati. Gagal sementara (5xx, 429, jaringan) dicoba lagi 1/5/15/60 menit, maksimal 5 kali. Saluran pengingat agenda dan tagihan (`via`, satu nilai per akun di `care_settings.data`, dipakai web, aplikasi HP, dan Telegram):

| `via` | Web Push | Telegram | Alarm aplikasi HP |
| --- | --- | --- | --- |
| `semua` (bawaan) | dikirim | dikirim | dititipkan |
| `hp` | dikirim | agenda dan tagihan dilewati (`status = 'skipped'`) | dititipkan |
| `telegram` | agenda dan tagihan dilewati selama Telegram tertaut (`error = 'telegram'`) | dikirim | agenda dan tagihan tidak dititipkan selama Telegram tertaut |

Jaga diri tidak punya jalur Telegram, jadi selalu lewat push dan alarm HP apa pun pilihannya. Kalau Telegram belum atau tidak lagi tertaut, pilihan `telegram` tidak berlaku dan push serta alarm HP kembali mengingatkan, supaya pengingat tidak hilang. Aplikasi HP membaca `GET /v1/push` setiap sinkron, jadi pilihan dari web ikut berlaku di HP pada sinkron berikutnya. Tes push selalu terkirim.

| Status | `code` | Arti |
|---|---|---|
| 400 | `bad_subscription` | Endpoint bukan layanan push resmi atau kunci tidak valid. Aktifkan ulang dari browser. |
| 404 | `no_device` | Tes tanpa perangkat terdaftar |
| 404 | `not_found`, `expired` | Token tombol palsu, kedaluwarsa, atau titipannya sudah tidak ada |

## Sambungkan aplikasi HP

| Aksi | Permintaan | Respons |
|---|---|---|
| Buat kode (web, butuh sesi) | `POST /v1/auth/device-code` `{}` | `{ "code": "K7MPQ2XA", "expiresAt": 1795880000000 }`. 10 menit, sekali pakai, kode lama pemilik batal. |
| Tukar kode (HP, tanpa sesi) | `POST /v1/auth/device-code/redeem` `{ "code": "k7mp-q2xa" }` | `{ "user": { "id", "name", "email" }, "token": "<Bearer>", "expiresAt": … }`. Huruf kecil dan tanda hubung diabaikan. |

`400 bad_code` untuk kode salah, dipakai, atau kedaluwarsa. `429 too_many` setelah 10 percobaan per menit dari alamat yang sama. Setelah itu HP memakai `Authorization: Bearer <token>` untuk `/v1/sync` dan `/v1/media/<id>`, sama seperti web di domain lain.

## Masuk dari aplikasi HP dengan Google atau Telegram

HP tidak memegang client ID Google sendiri. HP membuat permintaan, pemilik menyetujuinya di halaman web (Google) atau di bot (Telegram yang sudah tersambung), lalu HP menukar permintaan itu jadi sesi. Semua permintaan memakai header `X-Mimi: 1`.

| Aksi | Permintaan | Respons |
|---|---|---|
| Mulai (HP) | `POST /v1/auth/app-login` `{ "method": "google" }` atau `"telegram"` | `{ "id": "<24 karakter>", "secret": "<rahasia HP>", "pin": "4821", "method", "url", "expiresAt" }`. Google: `url` = `/masuk-hp/#<id>` (gabung dengan alamat server). Telegram: `https://t.me/<bot>?start=login_<id>`. 10 menit. |
| Lihat (halaman web) | `GET /v1/auth/app-login/<id>` | `{ "method", "pin", "approved", "expiresAt" }`, tanpa secret dan tanpa pemilik. |
| Setujui Google (halaman web) | `POST /v1/auth/app-login/google` `{ "id", "credential": "<ID token Google>" }` | `{ "ok": true, "name" }`. Aturan sama dengan `/v1/auth/google` (email terverifikasi, `ALLOWED_EMAILS`). Tidak pernah mengembalikan token. |
| Setujui Telegram (bot) | Pemilik membuka tautan bot, bot menampilkan PIN dan tombol **Ya, masuk** / **Bukan aku** | Hanya Telegram yang sudah tersambung ke akun. Permintaan metode Google tidak bisa disetujui bot. |
| Tanya hasil (HP, tiap 2 detik) | `POST /v1/auth/app-login/poll` `{ "id", "secret" }` | `{ "status": "pending" }`, atau sekali saja `{ "status": "ok", "user", "token", "expiresAt" }`. |

Galat: `400 bad_method`, `503 login_disabled` (tanpa `GOOGLE_CLIENT_ID`), `503 telegram_off` (bot belum aktif), `410 login_gone` (kedaluwarsa, dibatalkan, sudah dipakai, secret salah), `401/403` dari Google seperti login web, `429 too_many` (mulai 10/menit, tanya 60/menit per alamat). Basis data hanya menyimpan hash id dan secret. Permintaan yang sudah disetujui tidak bisa dialihkan ke akun lain, dan dua tanya bersamaan hanya menghasilkan satu sesi. PIN di HP harus sama dengan PIN di halaman atau bot, supaya tautan kiriman orang lain tidak ikut disetujui.

Contoh (akun fiktif `iqlima.uji@contoh.id`):

```http
POST /v1/auth/app-login            {"method":"google"}
→ 200 {"id":"q9X…","secret":"Zk1…","pin":"4821","url":"/masuk-hp/#q9X…","expiresAt":1796000000000}
POST /v1/auth/app-login/poll       {"id":"q9X…","secret":"Zk1…"}
→ 200 {"status":"pending"}
… disetujui di halaman …
→ 200 {"status":"ok","user":{"id":"u-1","name":"Uji A","email":"iqlima.uji@contoh.id"},"token":"<Bearer>","expiresAt":1798000000000}
```

### Masuk dengan Google bawaan Android

`GET /v1/auth/google/client` → `{ "clientId": "<client ID web>" | null }` (bukan rahasia). Aplikasi HP memakai client ID ini sebagai `serverClientId` di Credential Manager, lalu mengirim ID token ke `POST /v1/auth/google` dengan header `X-Mimi-Client: token` seperti login web. Bila Credential Manager belum bisa dipakai (tidak ada Play Services, klien OAuth Android belum dibuat, atau tanda tangan APK belum cocok), aplikasi otomatis memakai alur `/v1/auth/app-login` lewat browser.

## Perangkat dan riwayat masuk

Semua endpoint butuh sesi dan hanya membaca atau mengubah milik pemilik sesi. Pasangan dan akun lain mendapat `404 not_found`. Token tidak pernah muncul; perangkat dikenali dengan `id` publik sesi.

| Aksi | Request | Response |
|---|---|---|
| Daftar perangkat | `GET /v1/devices` | `{ "devices": [{ "id", "current", "method", "ip", "agent", "device", "location", "signedInAt", "lastSeenAt", "expiresAt", "loginId" }] }`. Perangkat yang sedang dipakai di urutan pertama. `method`: `google`, `google-hp`, `telegram`, `code`, atau `lama` (sesi dari sebelum riwayat dicatat). |
| Data perangkat ini | `POST /v1/devices/current` `{ "device": { "kind": "android", "brand": "Samsung", "model": "SM-A546E", "name": "Galaxy A54 Uji", "os": "Android", "osVersion": "14 (API 34)", "app": "Ruang Iqlima", "appVersion": "0.1.0 (2097)", "ramMb": 7820, "storageGb": 128, "screen": "1080x2340", "cpu": "Exynos 1380" }, "location"?: { "lat": -6.40251, "lng": 106.7942, "accuracy": 18, "place": "Beji, Depok, Jawa Barat" } }` | `200 { "device", "located": true }`. Kolom lain dibuang. Lokasi hanya diterima sekali, paling lama 15 menit setelah masuk, dibulatkan 5 angka desimal; selain itu `located: false`. |
| Keluarkan satu | `POST /v1/devices/:id/sign-out` | `204`; `404` bila bukan milikmu atau sudah keluar |
| Keluarkan yang lain | `POST /v1/devices/sign-out-others` | `{ "signedOut": 2 }` |
| Laporkan perangkat | `POST /v1/devices/:id/report` | `{ "signedOut": true, "signedOutHere": false }`. Perangkat dikeluarkan, catatannya ditandai dilaporkan, pemilik dikabari lewat Telegram (juga saat jam tenang). Aman diulang. |
| Riwayat masuk | `GET /v1/logins` | `{ "logins": [{ "id", "at", "method", "ip", "agent", "device", "location", "active", "current", "reported" }] }`, terbaru dulu, maks 100, disimpan 180 hari |
| Laporkan catatan | `POST /v1/logins/:id/report` | sama dengan Laporkan perangkat |
| Hapus catatan | `POST /v1/logins/:id/remove` | `204`. Bila perangkatnya masih masuk, catatan disembunyikan dan dibuang saat perangkat keluar. |

`ip` disamarkan sebelum disimpan (`103.10.20.x`, IPv6 tiga blok pertama). `agent` hanya ringkasan seperti `Chrome di Windows` atau `Aplikasi HP`. Setiap masuk baru dikabarkan ke Telegram pemilik (menghormati jam tenang), tanpa token.


## Catatan harian (jurnal)

Dinding bangga, catatan lega, cek sebelum keluar, dan To-Do harian disinkronkan antara web dan HP memakai kunci yang sama dengan penyimpanan lokal: `mimi-wins-v1`, `mimi-lega-v1`, `mimi-out-v1`, `mimi-daily-list:YYYY-MM-DD`. Kunci lain ditolak `400 bad_journal`. Hanya pemilik sesi yang bisa membaca atau mengubah.

| Aksi | Request | Response |
|---|---|---|
| Tarik | `GET /v1/journal?since=0` | `{ "docs": [{ "key", "data", "updatedAt" }], "cursor": 12, "more": false }` (maks 500 per halaman) |
| Kirim | `POST /v1/journal` `{ "changes": [{ "key": "mimi-wins-v1", "data": [{ "kind": "win", "text": "Presentasi lancar", "at": "2026-12-05T02:00:00.000Z" }], "removed": ["2026-12-02T02:00:00.000Z|win|"], "updatedAt": 1764900000000 }] }` | `{ "docs": [{ "key", "data", "updatedAt" }] }` berisi hasil gabungan yang harus disimpan klien |

Aturan gabung: daftar (`mimi-wins-v1` per `at|kind|ref`, `mimi-lega-v1` per `at`) digabung per entri; entri di `removed` diingat server supaya tidak kembali dari perangkat lain. Dokumen utuh (`mimi-out-v1`, `mimi-daily-list:*`) memakai yang terakhir diubah; kiriman yang lebih lama mendapat isi server. Maks 100 perubahan per kiriman, 200 KB per dokumen, 3000 dokumen per akun. Klien: `src/scripts/mimi-journal.mjs` dan `mobile/lib/jurnal.dart` (dipanggil setelah sinkron titipan).

## Kalender tersambung (Luma, Google Kalender, Outlook, Kalender Apple)

Iqlima menempel link iCal rahasia sekali (paling banyak 5 kalender). Server mengenali penyedia dari domainnya, mengambil di latar tiap 5 menit untuk Luma dan 15 menit untuk lainnya, ditambah tiap 2 menit selama web atau aplikasi HP terbuka (`refresh-stale`), dan menjadikan acaranya agenda biasa (`kind: "agenda"`, `icsId` = UID acara, `place`, catatan berisi deskripsi dan link). Acara Luma memakai `source: "luma"`, kalender lain `source: "calendar"`. Web dan HP menerimanya lewat `POST /v1/sync` seperti titipan lain.

| Aksi | Request | Response |
| --- | --- | --- |
| Daftar | `GET /v1/calendars` | `{ "feeds": [{ "id": "a1b2c3", "kind": "google", "provider": "Google Kalender", "name": "Kuliah Iqlima", "host": "calendar.google.com", "lastOkAt": 1796609872705, "lastTryAt": 1796609872705, "error": null, "message": "", "upcoming": 9, "events": [{ "title": "Kuliah Statistika", "time": "2026-12-07T08:00", "place": "Gedung C", "past": false }] }] }` |
| Sambungkan | `POST /v1/calendars/connect` `{ "url": "webcal://…" }` | Satu kalender seperti di atas. Feed langsung diambil; gagal berarti link tidak disimpan. Link yang sama menyegarkan kalender yang sudah ada. |
| Cek yang lama | `POST /v1/calendars/refresh-stale` `{}` | `{ "refreshed": 1 }`. Mengambil kalender pemilik yang terakhir dicek lebih dari 2 menit lalu (paling banyak 5). Web dan HP memanggilnya sebelum sinkron titipan, paling sering tiap 2 menit. |
| Cek sekarang | `POST /v1/calendars/:id/refresh` `{}` | Satu kalender. Paling sering sekali per menit (429 `too_many`). 404 bila bukan milik pemilik sesi. |
| Putuskan | `POST /v1/calendars/:id/disconnect` `{}` | `{ "feeds": [...] }`. Agenda dari kalender itu yang belum lewat dan belum selesai ikut dihapus. |

Domain yang diterima: Luma (lu.ma, luma.com, dan subdomainnya), Google (calendar.google.com, www.google.com; pengalihan ke googleusercontent.com diikuti), Outlook (outlook.office365.com, outlook.office.com, outlook.live.com), Apple (subdomain icloud.com). Pengalihan hanya diikuti ke domain penyedia yang sama. Error `connect` (400): `bad_url`, `too_many_feeds`, `feed_not_calendar`, `feed_not_found` (401/403/404/410, misalnya link di-reset), `feed_bad_redirect`, `feed_unreachable`, `feed_http`, `feed_too_big` (Luma 2 MB, lainnya 10 MB), `feed_too_heavy` (pembacaan melewati batas waktu 20 detik atau memori, lihat di bawah). Percobaan sambung dibatasi 5 per menit per pemilik.

Isi kalender dibaca di worker terpisah, satu per satu untuk seluruh server, dengan batas waktu 20 detik dan memori sekitar 160 MB. Per kalender paling banyak 3000 acara dibaca dan 400.000 kejadian acara berulang dihitung; yang dirinci hanya kejadian 30 hari lalu sampai 60 hari ke depan. Bila batas waktu atau memori terlewati, hanya kalender itu yang ditandai: `error: "too_heavy"` di daftar dengan `message` yang menjelaskan, agenda yang sudah ada tetap, dan kalender lain tetap diambil seperti biasa.

Link tidak pernah dikirim balik (daftar hanya memuat nama host) dan tidak masuk log (`{"calendar":"refresh","kind":"…","code":"…"}`).

Aturan sinkron: acara berulang dibaca dengan ical.js (RRULE, EXDATE, RECURRENCE-ID, VTIMEZONE termasuk nama zona Windows dari Outlook) untuk 60 hari ke depan; aturan per jam/menit/detik dilewati. Acara satu kali sampai 400 hari ke depan, paling banyak 300 acara per kalender. `STATUS:CANCELLED` atau acara yang hilang dari feed dihapus dari agenda bila belum lewat. Jam berubah membuat tanda selesai dan tunda dilepas. Agenda yang dihapus pemilik tidak dimunculkan lagi. Acara dengan UID sama di dua kalender (misalnya Luma dan Google) hanya dibuat sekali. `events` berisi paling banyak 10 acara mendatang dan 5 dari 30 hari terakhir.

Pengingat (Web Push, Telegram, dan alarm HP, mengikuti saluran pengingat): agenda dari kalender biasa diingatkan pas jamnya seperti agenda lain. Acara Luma diingatkan 28 jam, 24 jam, 6 jam, 2 jam, dan 30 menit sebelum mulai (kunci kejadian `<time>|h28`, `|h24`, `|h6`, `|h2`, `|m30`); yang jatuh di jam tenang dilewati, bukan ditunda. Acara Luma seharian: malam sebelumnya 19.00 (`|eve`) dan pagi 07.00 (`|morning`). Judul menyesuaikan jarak: "Besok jam 19.00 ada acara", "Nanti jam 19.00 ada acara", "Dua jam lagi acaranya mulai", "30 menit lagi acaranya mulai". Di HP, kunci alarmnya `luma:<clientId>:<h28|h24|h6|h2|m30|eve|morning>`.

Sampul acara Luma: halaman acaranya (link di deskripsi) dibuka sekali per acara, paling banyak 10 per putaran, dan gambar sampul (`event-covers`, atau `og:image` bila tidak ada) disimpan di titipan sebagai `image`: `https://images.lumacdn.com/cdn-cgi/image/format=auto,fit=cover,dpr=2,quality=75,width=240,height=240/event-covers/…`. Server hanya menerima `image` dari `https://images.lumacdn.com/`. Web dan HP memuat gambar langsung dari CDN Luma (web tanpa referrer). Judul lebih dari 100 karakter dipotong di batas kata dengan elipsis; judul lengkap ditaruh di baris pertama catatan. Baris deskripsi yang memuat link acara dibuang utuh.

`GET/POST /v1/luma`, `/v1/luma/connect|refresh|disconnect` tetap ada untuk aplikasi hp-118 sampai hp-120 dan hanya bekerja untuk link Luma.
