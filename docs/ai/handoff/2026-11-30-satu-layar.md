# Handoff: satu layar per halaman (30 November)

**Permintaan:** halaman jangan panjang ke bawah, tetap manja tapi profesional; hapus demo.

**Diff:**
- Web: `src/components/Today.astro` (kartu Sekarang, ubin, `<dialog class="day-sheet">`), `src/components/PlannerPages.astro` (Profil menu + lembar, Agenda tanpa panel pengingat), `src/scripts/planner.js` (`mountSheets`, `openProfileSheet`, remount Profil setelah `mimi-login`, titipan `demo` dibuang), `src/scripts/mimi-sync.js` (event `mimi-login`), `src/scripts/mimi-partner.js` (titik surat baru), `public/planner.css`.
- Flutter: `mobile/lib/main.dart` (`nowCard`, `dayTiles`, `openSheet`, `openSetting`, menu Profil), tes `harian`, `teman`, `berdua`.
- Dihapus: `public/receipt.webp`, `public/invite.webp`, artefak demo publik.

**Migrasi data:** tidak ada. Titipan lama berbendera `demo` diabaikan saat dimuat.

**API:** tidak berubah.

**Privasi:** tidak ada data baru. Demo publik yang memuat contoh tampilan sudah dihapus.

**Bukti uji:** lihat `docs/QA.md` bagian 30 November.

**Untuk Cursor/Codex:** pemilih CSS lama `.connections [data-push...]` dan `[data-system-settings]` di Agenda sudah tidak ada. Pakai `[data-sheet="remind"]` dan `[data-open-sheet="<nama>"]`.
