# Rencana pengembangan

Baseline 21 November 2026 • Web [Ruang Iqlima](https://mimi.iqlimafasha.my.id) (prototipe awal dulu di `*.chatgpt.site`) • Revisi sumber aplikasi c130eb1. Status terakhir: lihat pembaruan 17 Desember di bawah.

| Tahap | Hasil yang dituju | Syarat lanjut | Status |
|---|---|---|---|
| 0. Prototipe | Web pink dengan Mimi, koleksi, agenda lokal, cari, selesai, impor .ics terbatas dan draf Google Kalender | Periksa visual dan satu alur simpan-cari di HP Iqlima | Sudah tayang, penerimaan di HP masih terbuka |
| 1. Profil dan titipan tersimpan | Login Google, API per pengguna, simpan lokal ke akun atas pilihan pengguna, kartu akun digital | Titipan muncul di HP dan laptop dengan akun yang sama; akun uji kedua terisolasi; migrasi ulang tanpa ganda | Berikutnya |
| 2. Telegram dan pengingat | Tautkan dari Profil, terima teks/foto/video/dokumen, cari caption, jadwalkan pengingat beserta lampiran | Skenario nota selesai dari kirim sampai selesai/tunda, termasuk setelah restart | Direncanakan |
| 3. Aplikasi dan pilot | Klien Android/iOS dengan navigasi dan bahasa yang sama; koreksi dari pemakaian sehari-hari | Catat hasil uji perangkat nyata dan keputusan Iqlima soal versi pilot | Direncanakan |
| 4. Integrasi dan distribusi | Integrasi kalender langsung sesuai kebutuhan pilot; persiapan distribusi Google Play setelah keputusan Jundy dan Iqlima | Akun uji kalender berhasil; privasi dan pemulihan data ditinjau sebelum rilis publik | Bersyarat |

**Pekerjaan terdekat secara berurutan**

1. Jundy dan Iqlima mencoba “Titip sesuatu”, “Cari titipan”, lalu “Tandai selesai” di ponsel. Catat layar, perangkat, dan revisi visual.
2. Pengembang memindahkan web ke Astro + TypeScript, menguji tampilan serta data lokal lama, lalu menyiapkan konfigurasi Google untuk lingkungan uji, skema pemilik/titipan, migrasi database, serta sesi API.
3. Hubungkan satu alur simpan dan cari lintas perangkat. Uji dua akun, koneksi putus, dan data prototipe lama sebelum memperluas fitur.
4. Setelah tahap 1 lulus, bangun satu alur Telegram lengkap untuk foto nota, baru lanjut ke variasi media dan pengingat.

Urutan ini usulan pelaksanaan, bukan komitmen tanggal. Jika kalender otomatis menjadi kebutuhan utama setelah pilot, catat alasannya dan ubah prioritas di catatan keputusan.


**Pembaruan 22 November.** Halaman Hari Ini dan dialog titipan memakai Astro. Build serta uji fungsi lokal tercatat di [QA](QA.md). Berikutnya Codex/ChatGPT memeriksa visual, Claude mengerjakan kontrak login dan penyimpanan tahap 1, lalu Cursor melakukan review lintas komponen.

**Pembaruan 28 November.** Mimi manja hadir di web dan Flutter, dengan sakelar di Profil. Extension Chrome/Edge “Titip ke Mimi” tersedia untuk uji lokal. Berikutnya: jalankan `flutter test` di mesin dengan SDK Flutter, coba extension di laptop Iqlima, lalu lanjut ke tahap 1 (login Google dan sinkron) agar kartu dari extension ikut muncul di HP.

**Pembaruan 28 November (malam).** Tahap 1 terimplementasi di branch `claude/mimi-manja-extension`: server NestJS + SQLite, login Google, pindahkan titipan atas persetujuan, sinkron otomatis, backup teruji. Menunggu: Client ID Google dan pilihan hosting dari Jundy, lalu uji di HP dan laptop Iqlima. Setelah itu: Flutter memakai API yang sama, lalu Telegram (tahap 2).

**Pembaruan 28 November (malam, 2).** Tahap 2 terimplementasi dengan data uji: bot Telegram (tautkan dari Profil, terima teks/foto/video/dokumen, konfirmasi waktu, `/cari`, `/tenang`, `/stop`) dan pengingat lewat Telegram yang membawa lampiran, menghormati jam tenang, bisa ditunda dan diselesaikan. Bisa jalan dengan webhook (server HTTPS) atau polling (laptop). Menunggu: token bot dari @BotFather, server online, dan uji di HP Iqlima. Rincian di [QA](QA.md) dan [serah terima](ai/handoff/2026-11-28-telegram.md).

**Pembaruan 28 November (malam, 3).** Lima usulan dari PRD selesai dengan data uji: surat dari Jundy dan rencana berdua (lewat akun bila tersambung pasangan, atau tautan WhatsApp tanpa akun), baca undangan dari foto langsung di HP, dikte suara, dan pengelola kata sandi di kartu akun (plus tempat acara dengan tautan peta). Server naik ke migrasi 4. Rincian di [QA](QA.md) dan [serah terima](ai/handoff/2026-11-28-pasangan.md). Menunggu: uji di HP Iqlima, terutama kualitas baca foto undangan asli dan dikte di Chrome Android.

**Pembaruan 28 November (malam, 4).** Notifikasi web walau tab ditutup (Web Push, migrasi 5) selesai dengan data uji. Aplikasi Flutter dikejar: Tumpahkan pikiran, Minta tolong Jundy, Jaga diri (termasuk pengingat HP), ulang tahun dan musim Leo, Kamar Mimi (dibuka di browser), akun dan sinkron dengan web lewat kode sekali pakai, serta lampiran Telegram. Kode Dart belum pernah dikompilasi di lingkungan Claude; workflow GitHub Actions `CI` yang pertama kali menjalankan `flutter analyze`, `flutter test`, dan build APK. Menunggu: hasil Actions, server online, uji di HP Iqlima. Belum ada di Flutter: surat dan rencana berdua, baca undangan dari foto, dikte, pengelola sandi.

**Pembaruan 29 November.** Aplikasi Flutter kini punya surat dan rencana berdua, baca undangan dari foto, dikte, dan pengelola sandi. Untuk pertama kalinya kode Flutter benar-benar dikompilasi dan dites di GitHub Actions: analisis bersih, 33 tes lulus, APK debug terbangun. Notifikasi tidak lagi harus dobel: di Profil ada pilihan "cukup lewat Telegram" bila bot sudah tertaut. Menunggu: server online, Client ID Google, token bot, lalu pasang APK di HP Iqlima. Build iOS butuh Mac.

**Pembaruan 29 November (malam).** Enam fitur yang tadinya hanya di web kini ada di aplikasi HP: rutinitas berulang, jam tenang, Cek sebelum keluar, Dinding bangga, Ruang lega, dan impor CSV kartu akun. Yang tetap khusus web: extension browser dan notifikasi Web Push (HP memakai pengingat bawaan HP). Menunggu: server online, lalu uji APK di HP Iqlima.

**Pembaruan 5 sampai 8 Desember.** Web dan HP sejajar: perangkat dan riwayat masuk di Profil, catatan harian sinkron, ketik ala ngobrol, rapor mingguan, pengingat langganan di kartu akun, dan pilihan saluran pengingat supaya tidak dobel. Kalender tersambung: acara Luma, Google, Outlook, dan Apple masuk Agenda otomatis (Luma dicek tiap 5 menit, lainnya 15 menit), lengkap dengan sampul acara Luma dan pengingat mulai 28 jam sebelumnya. Kunci web dengan sidik jari, wajah, atau Windows Hello. Pembaca kalender pindah ke worker terpisah dengan batas waktu dan memori. Rincian dan bukti uji ada di [QA](QA.md).

**Pembaruan 17 Desember.** Web dan API dipasang di `https://mimi.iqlimafasha.my.id` lewat panel Pterodactyl ([panduan](../deploy/ptero/README.md)). Perbaikan bug: bot Telegram dari environment tanpa `PUBLIC_URL` https tidak lagi diam di mode webhook (kini polling, kecuali `TELEGRAM_MODE` diisi), dan sinkron web mengirim tanda hapus yang tertinggal di batch penuh. Server 114 tes dan web 61 tes lulus; alur simpan, cari, pindah ke akun, sinkron ke perangkat kedua, dan isolasi dua akun diuji di Chrome 390 px. Menunggu: uji penerimaan di HP Iqlima masih tercatat terbuka di tahap 0 sampai 2.
