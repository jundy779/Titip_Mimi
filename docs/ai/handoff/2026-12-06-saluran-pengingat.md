# Handoff: saluran pengingat tanpa dobel (6 Desember 2026)

## Diff
- Server: `src/reminder-via.ts` (`ReminderVia`, `reminderVia`), `src/push.ts` (`via`, `saveOptions` menerima `via`, `saveCare` menjaga `via`, push agenda dan tagihan dilewati bila `telegram` dan tertaut; jaga diri tidak lagi ikut dilewati), `src/telegram/reminders.ts` (agenda dan tagihan dilewati bila `hp`).
- Web: `src/scripts/mimi-push.js` kotak centang diganti tiga pilihan radio; tampil bila Telegram tertaut, tidak lagi harus push aktif di perangkat itu. `public/planner.css` `.push-tg`, `.push-via`.
- HP: `lib/device_reminders.dart` (`reminderTimes(..., telegramOnly:)`, `storeReminderVia`, `telegramOnly`, `ReminderViaSettings`), `lib/server.dart` membaca `GET /v1/push` setiap sinkron dan menjadwal ulang alarm bila berubah, `lib/main.dart` kartu pilihan di Pengingat dan jam tenang.

## Contoh untuk frontend
```http
POST /v1/push/options
{ "via": "telegram" }

200
{ "publicKey": "…", "devices": 1, "care": null, "telegramFirst": true, "via": "telegram", "telegram": true }
```

## Migrasi
Tidak ada. `via` disimpan di JSON `care_settings.data` yang sudah ada. Data lama `{ "telegramFirst": true }` dibaca sebagai `telegram`; nilai lain jatuh ke `semua`. Rollback: rilis lama mengabaikan `via` dan tetap membaca `telegramFirst` yang selalu ditulis bersamaan.

## Dampak privasi
Tidak ada data pribadi baru. Hanya satu pilihan saluran per akun.

## Uji
- Server 95 tes: tiga pilihan, dua pemilik (pilihan Iqlima tidak berlaku untuk Jundy), jaga diri tetap terkirim, Telegram belum tertaut, data lama, nilai asing.
- Flutter `test/saluran_test.dart`: penyaringan alarm, simpan pilihan, widget memilih, Telegram belum tertaut.
- Chrome terhadap server uji: lihat `docs/QA.md` 6 Desember.

## Risiko tersisa
- HP baru mengikuti pilihan dari web pada sinkron berikutnya (buka aplikasi atau tarik untuk sinkron).
- Alarm HP di iOS dan Android sungguhan belum dicoba dengan pilihan ini.
