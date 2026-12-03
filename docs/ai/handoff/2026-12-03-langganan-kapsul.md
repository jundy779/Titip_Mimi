# Handoff: pengingat langganan dan kapsul waktu (3 Desember 2026)

## Diff
- Server: `items.ts` menerima `billEvery`, `billDay`, `billMonth`, `billPrice` khusus kartu akun (semua lengkap atau dibuang). `partner.ts`: surat boleh membawa `openAt`; isi disembunyikan dari penerima sampai waktunya, `unread` (daftar surat dan status) tidak menghitung kapsul terkunci, `markRead` menolak kapsul terkunci, `openCapsules` dicek tiap menit dan mengabari lewat Telegram sekali (ditunda bila jam tenang).
- HP: `lib/langganan.dart` (tanggal tagih, rupiah, pengingat 09.00 H-3 dan hari H, ringkasan Koleksi), editor akun (Langganan berbayar), baris di detail akun, `device_reminders.dart` mengirim kalimat pengingat lewat metode `labels`, `MimiAlarm.kt` menampilkan "Tagihan langganan" tanpa tombol Selesai/Tunda. `berdua.dart`: kapsul waktu di surat (pilih tanggal, amplop terkunci, tidak ditandai dibaca).
- Web: baris langganan di detail akun (`billLine` di `iqlima.mjs`), kapsul waktu di surat (`mimi-partner.js`).

## Migrasi
Versi 7: `letters.open_at`, `letters.open_told`, indeks parsial `letters_open`. Satu transaksi, hanya menambah kolom bernilai bawaan. Bila gagal, versi tetap 6. Mundur ke rilis sebelumnya aman: kolom baru diabaikan, tetapi kapsul yang sudah dikirim akan langsung terbaca karena rilis lama tidak mengenal `open_at`.

## Bukti uji
- Server: 78 tes lulus (`npm test`), termasuk kapsul dua pemilik (isi tersembunyi untuk penerima, terlihat pengirim, 404 saat dibaca dini, `bad_open_at`, kabar tidak dobel) dan validasi langganan.
- Web: 46 tes `node --test tests/*.test.mjs`.
- HP: `test/langganan_kapsul_test.dart` (dijalankan di CI).

## Dampak privasi
Harga dan tanggal langganan tersimpan di titipan akun milik Iqlima saja; pasangan tidak bisa membacanya. Kabar Telegram kapsul tidak memuat isi surat. Log tidak memuat isi.

## Risiko tersisa
- Notifikasi tagihan dan kapsul belum dicoba di HP sungguhan.
- Pengingat tagihan dijadwalkan ulang saat aplikasi dibuka atau data berubah; HP yang lama tidak membuka aplikasi bisa melewatkan siklus berikutnya.
