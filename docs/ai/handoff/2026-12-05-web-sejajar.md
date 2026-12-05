# Handoff: web sejajar dengan HP (5 Desember 2026)

## Diff
- Web: `readQuick`, `weekReport`/`reportRange`/`reportTime`, `billSummary`/`billMonthly` di `src/scripts/iqlima.mjs`; `src/scripts/mimi-rapor.js` (kartu, gambar kanvas, pita); kartu saran di `CaptureDialog.astro`; menu Rapor di `PlannerPages.astro`; ringkasan langganan di Koleksi (`planner.js`); gaya di `public/planner.css`.
- Server: `src/bills.ts` (tanggal tagih, jatuh tempo 09.00 dalam 45 menit, teks), dipakai `push.ts` (jenis pesan `bill`) dan `telegram/reminders.ts` (kejadian `bill|<tanggal>|<hari>`).

## Migrasi
Tidak ada. Antrean memakai tabel `push_deliveries` dan `reminder_deliveries` yang sudah ada.

## Bukti uji
- Server 89 tes: pengingat tagihan push (sekali, hanya pemilik, H-2 tidak ada, lewat 45 menit tidak diantre, tanggal 31 di Februari), dibatalkan bila tanggal diganti, Telegram (sekali, jam tenang ditahan, Jundy tidak menerima), hitungan tanggal server sama dengan web 58 x 5 kasus.
- Web 50 tes, plus pemeriksaan di Chrome sungguhan (lihat docs/QA.md).

## Dampak privasi
Tidak ada data baru. Rapor dihitung di browser dari data yang sudah ada; gambar dibuat di browser.

## Risiko tersisa
- HP yang tersambung Telegram bisa menerima pengingat tagihan dua kali (alarm HP dan Telegram), sama seperti agenda.
- Lembar bagikan gambar bergantung pada browser; di desktop gambar diunduh.
