# Handoff: perangkat dan riwayat masuk (5 Desember 2026)

## Diff
- Server: `sessions.ts` (id publik sesi, `last_seen_at`, catatan `logins` tiap masuk, `maskIp`, `agentOf`), `devices.ts` dan `devices.controller.ts` (7 endpoint), `auth.ts` dan `app-login.controller.ts` mencatat cara masuk dan mengabari Telegram.
- HP: `lib/perangkat.dart` (halaman Profil > Perangkat dan riwayat masuk, `reportDevice`), `MimiSync.deviceReporter` dipasang di `main()`, `MimiDevice.kt` (merek, model, nama HP, Android, RAM, penyimpanan, layar, prosesor, versi aplikasi; lokasi sekali dengan izin), izin `ACCESS_FINE_LOCATION` dan `ACCESS_COARSE_LOCATION` (tanpa latar belakang).

## Migrasi
Versi 8: kolom `sessions.id` (unik) dan `sessions.last_seen_at`, tabel `logins`. Satu transaksi. Sesi lama mendapat id acak dan muncul sebagai "sebelum riwayat dicatat"; begitu aplikasi lama mengirim data HP, catatannya dibuat tanpa lokasi. Bila gagal, versi tetap 7. Mundur ke rilis lama aman (kolom dan tabel baru diabaikan).

## Bukti uji
- Server: 85 tes (`npm test`), termasuk dua pemilik (Jundy tidak bisa melihat, mengeluarkan, melaporkan, atau menghapus milik Iqlima), lapor bersamaan, lokasi lewat 15 menit, keluar semua yang lain, upgrade dari versi 7.
- HP: `test/perangkat_test.dart` (CI), foto layar `*-48-perangkat-berisi`.

## Dampak privasi
Data baru: merek dan spesifikasi HP, ringkasan browser, IP disamarkan, dan lokasi GPS sekali saat masuk bila pemilik menekan Izinkan. Hanya pemilik akun yang melihatnya di aplikasi; pasangan tidak. Operator server (pemegang database) secara teknis bisa membaca tabel `logins`, sama seperti data lain. Disimpan 180 hari; Hapus membuang catatan. Log server tidak memuat isinya.

## Risiko tersisa
- Lokasi, nama tempat (Geocoder), dan izin Android belum dicoba di HP sungguhan.
- Web belum punya halaman ini; sesi web tetap tercatat dan bisa dikeluarkan dari HP.

## Tambahan: web
- `src/scripts/mimi-devices.js` (lembar Profil, `webDevice`, `locateOnce`, kirim data setelah event `mimi-login`), menu dan dialog di `PlannerPages.astro`, gaya `.device-*` di `public/planner.css`, `sync.logout` diekspor.
- Form akun web: langganan berbayar (`CaptureDialog.astro`, `fillBill`/`readBill` di `planner.js`).
- Web tidak punya nama tempat (tanpa layanan geocoding); yang tampil koordinat dan tautan Google Maps.
