# Skenario penerimaan

## 3 Januari 2027 | Pilot tahap 3, Kalender Indonesia

- Lulus bila **Agenda → Kalender Indonesia** membedakan Minggu, libur nasional dan cuti bersama. Pilih tanggal untuk melihat nama, rentang akhir pekan panjang dan agenda hari itu. Saat membuat agenda pada hari libur, tampilkan informasi tanpa menghalangi penyimpanan atau menggeser jadwal.
- Data bawaan mencakup 2026 dan 2027. Cocokkan dengan [SKB 2027 di Kemensetneg](https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2027) dan [Almanak BMKG](https://content.bmkg.go.id/wp-content/uploads/Almanak_2027.pdf) untuk perkiraan Hijriah 2027. Pastikan data tahun yang belum tersedia ditandai. API memeriksa daftar tahun ini dan berikutnya setiap hari. Bila format atau alamat sumber berubah, pertahankan data terakhir dan periksa pengurai.
- Uji tiga pilihan pengingat yang awalnya mati di akun uji. Setelah sinkron, periksa pilihan di perangkat lain. Aktifkan notifikasi di Profil tiap perangkat. Harapkan pengingat libur pukul 19.00 sehari sebelumnya dan 07.00 pada harinya. Puasa sunah hanya pada malam sebelumnya. Pastikan jam tenang dihormati. Coba ganti akun dan periksa alarm lama. Di HP, agenda dan jaga diri mendapat prioritas saat jadwal penuh.
- [CI 225](https://github.com/jundy779/Titip_Mimi/actions/runs/53330301489) lulus untuk web, API, Flutter, build APK dan kompilasi iOS. Chromium di Linux menguji lebar 320, 390, 768 dan 1440 piksel, libur Maret, peringatan bentrok, perkiraan Ramadan, pesan H-1 dan daftar libur publik saat muat ulang offline. Pengujian dengan API sementara mencakup sinkronisasi pilihan dua arah Chromium dan Flutter. Uji pengurai menolak daftar yang terpotong. [CI 226](https://github.com/jundy779/Titip_Mimi/actions/runs/53333597981) meluluskan 169 tes web, 136 tes server, uji widget Flutter 320 piksel serta sinkronisasi dua arah setelah penyesuaian header dan alarm. Pemeriksaan lokal atas 730 tanggal pada 2026 dan 2027 memastikan pesan H-1 dan hari H untuk semua 51 tanggal libur dan cuti. Data bawaan Flutter cocok dengan JSON sumber setelah dibuat ulang.
- Masih perlu uji notifikasi perangkat fisik saat terkunci, izin dan penghemat daya, serta pemeriksaan pembaruan dari situs pemerintah di server terpasang. Tinjauan API oleh Claude dan pemeriksaan menyeluruh oleh Cursor belum dilakukan. Belum ada uji pemakaian oleh Iqlima.

## 2 Januari 2027 | Pilot tahap 3, Di sekitar Qia

- Di Profil aktifkan pengingat payung, suasana Kamar, sambutan pulang dan agenda sekitar secara terpisah. Pengaturan awal mati di tiap perangkat. Dialog izin pencatatan saat masuk di Android tetap terpisah walau GPS sudah diizinkan. Uji penolakan, izin perkiraan, GPS mati, kunci aplikasi dan putus internet.
- Tandai Rumah dan satu nama tempat fiktif lewat **Tandai di sini**. Nama yang sama mengganti titik. Web dan Android mengirim hingga 12 nama beserta koordinat dalam seperseribu derajat ke jurnal privat akun. Daftar terbaru mengganti seluruh daftar. Tunggu sinkron sebelum menyunting dari perangkat lain. Hapus lewat Profil dan periksa di perangkat kedua setelah sinkron. Izin dan posisi saat pemeriksaan berkala tidak disinkronkan.
- Hari Ini memeriksa posisi di latar depan sekitar tiap lima menit. Dengan akurasi hingga 120 m, buka dari jarak minimal 500 m lalu kembali dalam radius 250 m. Tunggu pemeriksaan atau tekan **Cek lagi** bila tersedia. Harapkan satu sapaan. Pastikan hanya agenda hari ini di tempat senama yang muncul. Lewati yang sudah selesai dan yang masih ditunda. Sambutan memerlukan pembacaan sebelumnya di luar area rumah pada perangkat yang sama.
- Untuk pilot pribadi, cuaca memakai [Open-Meteo](https://open-meteo.com/) dengan koordinat satu angka desimal. Saat hujan atau peluang presipitasi minimal 60 persen pada salah satu dari empat jam prakiraan, periksa pesan payung. Buka Main dalam 30 menit untuk melihat suasana Kamar. Ketika web atau aplikasi ditutup tidak ada pemeriksaan berkala maupun notifikasi berbasis lokasi.
- CI 221 pada Linux meluluskan 169 tes web dan 132 tes server termasuk isolasi akun, validasi titik dan penghapusan. Build halaman dan JavaScript cocok dengan keluaran CI 220. Flutter analyze dan flutter test lulus. Uji Chromium 320 piksel tema gelap mencapai sapaan dan agenda lalu berhenti saat skrip uji membuka tab kedua. Perbaikan memakai satu konteks browser untuk kedua halaman. Ulangi lewat node tests/browser/paired.mjs --flutter setelah build sesuai CI. Uji memakai koordinat dan prakiraan simulasi.
- Sebelum rilis, cek hasil pekerjaan paired, flutter dan web-server pada revisi terakhir. Masih perlu uji GPS, cuaca aktual, pergantian izin dan daya di HP fisik. Uji Apple hanya kompilasi, fitur ini untuk web dan Android. Tinjauan API oleh Claude dan pemeriksaan menyeluruh oleh Cursor belum dilakukan.

## 1 Januari 2027 | Pilot pengingat Fokus di HP

- Saat pengingat HP diaktifkan, satu alarm lokal terpisah mengikuti waktu akhir fokus atau istirahat. Tidak menyimpan judul atau isi agenda. Pengaturan jam tenang berlaku pada waktu selesai. Pengingat tidak menggunakan layanan latar yang terus berjalan.
- Tes otomatis di CI meliputi pemilihan tenggat, pergantian akun, jeda web ketika sinkron sebagian, kegagalan kanal, mulai/jeda/lanjut/akhir di widget serta perintah terjadwal dari sesi web ke Flutter. Kanal native di tes ini disimulasikan. Lihat hasil CI pada commit yang hendak dipasang.
- Uji HP fisik masih diperlukan. Di Profil buka Pengingat dan jam tenang, aktifkan pengingat HP. Mulai 15 menit, tinggalkan aplikasi dan kunci layar. Harapkan satu pemberitahuan. Ketuk untuk membuka Fokus dan mulai istirahat 5 menit. Pastikan pemberitahuan istirahat berbeda dan tidak ada aksi agenda.
- Ulangi dengan jeda, akhiri, keluar akun, ubah jam tenang, dan matikan pengingat. Uji dengan sesi yang dibuat di web menggunakan akun uji yang sama. Tunggu sinkron di HP sebelum mengunci layar. Saat HP offline atau aplikasi tidak berjalan, perubahan web belum bisa menggantikan alarm terakhir. Waktu notifikasi tergantung izin dan pembatasan daya HP.
- Audit Brankas Sandi terpisah dan pengukuran Kamar di perangkat nyata tetap terbuka. Pengingat tidak mengubah data brankas, akses pasangan atau API.

## 1 Januari 2027 | Fokus bersama Mimi, Agenda pintar dan Persiapan besok

Dari Hari Ini buka Teman harian. Fokus memakai 15, 25 atau 45 menit, lalu menawarkan rehat 5 menit. Sesi berlanjut setelah panel ditutup. Pada APK #214 indikator selesai hanya ada di aplikasi. Pilihan menit sebelum mulai tetap lokal. Jam perangkat perlu akurat.

- Satu dokumen privat per pemilik, `mimi-focus-v1`, menyimpan mode, waktu tindakan, durasi, sisa waktu dan status jeda. Tanpa judul atau catatan. Hanya perubahan tindakan yang dikirim. Perangkat dengan tindakan lebih baru menang saat tersambung kembali. Server lama tanpa `focusV1` tetap menerima jurnal lain. Tidak ada migrasi basis data atau perubahan akses pasangan.
- Agenda pintar memakai agenda belum selesai yang mulai hari ini, termasuk acara seharian. Hanya jam mulai yang sama yang ditandai. Saran fokus memberi jarak minimal lima menit sebelum agenda berikutnya. Waktu akhir acara tidak tersedia. Besok membuka ringkasan hari berikutnya dan pintasan ke daftar barang bawaan.
- CI #207 lulus 165 tes web dan 131 tes server. CI #209 memeriksa 320, 390, 768 dan 1440 piksel di Chromium dengan tema terang dan gelap serta waktu simulasi. Pemeriksaan awal mengungkap tombol mulai perlu digulir pada 320 × 600. Revisi memperpendek area gambar dan menguji posisi tombol. Skrip lintas perangkat kembali ke Hari Ini sesudah menyimpan agenda. CI #210 lulus empat ukuran layar, tombol mulai terlihat penuh dan sesi 25 menit berpindah dari web ke Flutter untuk dijeda lalu dilanjutkan dan diakhiri di web. Pemeriksaan tampilan Flutter mengarah pada penyamaan ilustrasi laptop dan penggunaan jam agenda, misalnya pukul 23.30, untuk menggantikan hitung mundur yang panjang.
- Uji manual di HP dengan akun uji yang sama. Mulai di web, buka di HP setelah sinkron, jeda, lalu buka lagi di web. Lanjutkan dan akhiri dari web. Pastikan tidak muncul kembali setelah HP offline lalu online. Ulangi saat layar mati dan saat berganti akun. Periksa ukuran tulisan besar dan apakah Qia nyaman dengan tiga pintasan tambahan.
- Batas uji tetap mencakup HP fisik, audit terpisah oleh Claude, tinjauan Cursor, baterai dan FPS Kamar. Jangan mengisi Brankas Sandi dengan data asli.

## 31 Desember 2026 | Uji perangkat, lanjutan dari APK #203

Tujuan pilot ini adalah menguji pertukaran sandi fiktif lewat tiket Flutter, memastikan jendela Android menutup saat ditinggalkan dan mengukur Kamar di HP. Tidak ada perubahan database, hak pasangan atau cara masuk. APK #203 belum memiliki jendela khusus yang sedang diuji.

- Brankas Android sekarang dibuka lewat VaultActivity privat. Jendela menolak tangkapan layar dengan FLAG_SECURE dan ditutup saat onPause. Tiket satu kali diteruskan lewat memori aplikasi. Membuka lagi dari Koleksi memerlukan tiket baru. Perubahan yang belum disimpan akan hilang saat keluar. Tidak ada jaminan untuk kamera eksternal, papan klip atau keyboard pihak ketiga.
- Uji lokal di Linux, Node 24 dan SQLite sementara. Sebanyak 29 tes API dan migrasi, 3 tes penghitung FPS dan baterai, serta alur Chromium vault.mjs dan paired.mjs lulus. Alur paired tanpa Flutter memakai sesi perangkat tiruan. Mode --flutter meminta tiket sungguhan dari kelas MimiSync melalui server lokal dengan akun fiktif. UI setelah tiket dibuka tetap disimulasikan di Chromium. Pemeriksaan ini tidak menyalakan WebView Android.
- Untuk mengulangi setelah instalasi dependensi, jalankan build web, build server dan flutter pub get di mobile. Lalu jalankan `node tests/browser/paired.mjs --flutter`, `node tests/browser/vault.mjs` dan `node --test tests/mimi-device.test.mjs`. Paket uji hanya menggunakan 127.0.0.1. Jangan memasukkan tiket, isi brankas atau frasa ke laporan.
- Kamar diuji dengan Chromium SwiftShader WebGPU, lebar 320, 390, 768 dan 1440. Modul pengukuran panjang dimuat setelah dipilih. Mulai, batal, ubah mode, simulasi halaman disembunyikan dan pengukuran 15 detik diperiksa. Logika jendela 15 menit diuji dengan waktu sintetis. Pengukuran pada HP fisik belum dilakukan.

- CI #204 berhasil meminta tiket dari Flutter dengan akun lokal lalu memeriksa perubahan dua arah di Chromium. Ketiga APK terkompilasi memiliki VaultActivity non-ekspor dengan noHistory. Ini pemeriksaan paket, bukan bukti runtime di HP.
- Setelah masukan otomatis di PR #28, uji paired juga membuka detail fiktif di kedua halaman sebelum mengunci, lalu memeriksa formulir, daftar dan layar kunci. Jalankan `node tests/browser/mimi-device.mjs` setelah build untuk memeriksa dua tombol pengukuran dan simulasi event webglcontextlost. Uji lokal dengan MIMI_SWIFTSHADER=1 lulus, WebGPU mode hemat daya 29,0 FPS selama 15 detik, p95 33,4 ms. Event kehilangan konteks disimulasikan, bukan kegagalan fisik GPU. Periksa hasil CI pada revisi terakhir sebelum instalasi.

### Cara menguji di HP

1. Instal APK uji dari build cabang ini pada HP uji. Masuk di web dan APK memakai satu akun khusus uji tanpa rahasia asli. Dari Koleksi buka Brankas Sandi. Buat satu layanan fiktif di web, buka di HP, ubah nama di HP, lalu muat ulang web. Periksa hanya satu entri yang terlihat.
2. Tampilkan sandi fiktif lalu buka daftar aplikasi terkini. Pastikan tidak ada isi brankas terlihat dalam pratinjau. Buka kembali aplikasi, masuk lagi melalui Koleksi dan periksa bahwa frasa diperlukan. Uji tombol kembali, rotasi, keyboard, salin, koneksi terputus, kunci dua menit dan sesi habis. Hapus entri uji setelah selesai. Berhenti jika data terbaca setelah keluar.
3. Di Kamar Mimi, buka Hemat daya dan uji kelancaran, lalu Bandingkan baterai dan FPS. Cabut pengisi daya. Catat baterai awal, jalankan 15 menit dalam mode normal, gerakkan Mimi saat diminta, catat baterai akhir. Setelah suhu stabil, ulangi dengan Hemat daya. Gunakan ruangan, kecerahan, jaringan dan aktivitas sama. Kembalikan pilihan semula. Jika HP tidak memberikan pembacaan daya, catat angka manual. Jangan mengambil kesimpulan dari satu sesi atau selisih yang lebih kecil dari ketelitian indikator HP.
4. Catat versi APK, Android, WebView, mode, renderer, FPS, tiga sampel, baterai awal dan akhir serta hasil tiap pemeriksaan. Tidak ada pengiriman otomatis. Hindari tangkapan layar brankas.

Tinjauan keamanan terpisah oleh Claude dan tinjauan menyeluruh oleh Cursor masih diperlukan. Fokus pada lifecycle Android, tiket, navigasi WebView dan pembatasan data. Pengujian HP, FPS, baterai serta keputusan penggunaan data asli tetap terbuka.

## 30 Desember 2026 | Brankas Sandi dan tampilan harian, tahap uji

- Linux, Node 24, SQLite sementara. Build web, tujuh tes web terpilih dan 52 tes server terpilih lulus. Isolasi akun, tiket sekali pakai, pencabutan sesi, perubahan bersamaan, enkripsi di perangkat, generator dan pengabaian kolom sandi pada kartu biasa. Migrasi v16 ke v17 menjaga surat kejutan dan salinan privat yang bisa dipulihkan terpisah.
- Ulangi setelah build web dan server dengan `node tests/browser/vault.mjs` memakai Chromium Playwright. Dua sesi fiktif lokal lulus untuk pembuatan, pencarian, buka dengan frasa salah dan benar, edit dua arah menggunakan tiket aplikasi, penolakan versi tertinggal, penggantian frasa, kunci otomatis dua menit dan hapus. Uji tambahan mencakup putus sambung saat edit, perubahan otomatis dari perangkat kedua, penyamaran ulang, simulasi halaman tersembunyi, sesi berakhir dan header halaman. Nilai contoh tidak muncul sebagai teks terbaca di badan permintaan brankas atau localStorage dan sessionStorage web yang diperiksa. Ini simulasi protokol aplikasi.
- Beranda malam diperiksa pada lebar 320, 390, 768, 880 dan 1440 tanpa gulir horizontal. Uji browser paired dan surprise lulus dengan akun lokal. Uji Kamar di Chromium dengan SwiftShader lulus pada WebGPU dan WebGL, termasuk pengujian terpisah untuk empat suasana WIB, sambutan, favorit dan hemat daya. Kamar berhenti menjadwalkan frame pada tab tersembunyi dan memakai timer 100 ms saat kanvas di luar layar.
- GitHub Actions #200 mencatat 159 tes web, 130 tes server serta sinkronisasi profil dan Jaga Diri Chromium ke Flutter dan kembali lulus. Tangkapan layar Flutter menunjukkan simbol hati hilang pada pengingat dan tombol tambah menghalangi kartu akun. Pakai ikon Material pada pengingat dan pindahkan tombol tambah ke bilah atas Koleksi HP. Uji ulang keduanya setelah perubahan.
- Perbandingan Chromium lokal selama dua detik pada kanvas di luar layar menghitung 120 panggilan requestAnimationFrame untuk tick sebelumnya dan nol setelah perubahan. Simulasi tetap berjalan dengan timer. Saat kanvas kembali terlihat, animasi berlanjut. Beranda tidak meminta berkas brankas saat dibuka. Hasil ini tidak mengukur baterai perangkat.
- Belum untuk data asli. Uji di APK HP nyata untuk perilaku WebView saat ganti aplikasi, tombol kembali, keyboard, salin, sesi habis dan sambung ulang, lalu periksa konsumsi daya dan FPS. Pemeriksaan Claude untuk API, enkripsi dan migrasi serta tinjauan Cursor menyeluruh masih terbuka. Periksa cadangan produksi sebelum restart. Tidak ada rilis atau pengujian sandi asli dalam tahap ini.

## 30 Desember 2026 | Pemeriksaan sebelum rilis

- Uji lokal di Linux dengan Node 24 dan SQLite sementara. Build web dan server, 29 tes web dan 50 tes server terpilih lulus. Uji v15 ke v16 dengan WAL mencakup surat biasa, kapsul, salinan privat 0600 dan pemulihan terpisah ke v15. Cadangan produksi tetap perlu diperiksa di panel.
- Satu baris per akun menyimpan ID acak kunjungan terakhir serta waktu masuk saat ini dan sebelumnya. Permintaan ulang dengan ID terakhir memperoleh sambutan yang sama. Tidak ada data lokasi. Uji web ke sesi tiket aplikasi dan sebaliknya sudah memeriksa elusan dan favorit di Chromium dengan akun lokal.
- Uji notifikasi memakai Telegram tiruan. Tanggal mustahil ditolak. Jika pengiriman gagal sementara, API menjadwalkan maksimal empat percobaan ulang dengan jeda bertambah dan menghormati retry_after. Surat dapat dibuka sejak waktunya meskipun notifikasi terlambat. Web dan aplikasi biasanya mengecek setiap menit ketika aktif.
- Cek juga fokus keyboard pada tombol album saat menit berganti, permintaan pindah ruang saat turun dari tempat tinggi, serta arah cahaya WebGPU saat pagi dan sore. Pemeriksaan independen Claude dan Cursor, HP fisik serta verifikasi revisi produksi setelah restart masih terbuka.

## 29 Desember 2026 | Jelajah, sambutan dan surat kejutan

- ROOM-3. Di Chromium Linux dengan SwiftShader, tes Kamar Mimi lulus di WebGPU dan WebGL. Tes browser companion memeriksa empat suasana WIB dengan zona perangkat UTC, jalan sendiri, penghentian jalan, mode hemat daya dan lebar 320 hingga 1280 piksel. Tes gerakan meliputi enam lokasi. Periksa juga saat preferensi kurangi gerakan aktif.
- Rata-rata delapan pengukuran WebGPU simulasi pada 390 × 844 naik dari 14,45 FPS di a4c84ac ke 27,08 FPS saat pengembangan. Ulangi dengan tests/browser/mimi-rooms.mjs pada HP yang sama. Saat hemat daya atau resolusi adaptif di bawah 1, WebGPU menurunkan sampel per piksel dari empat ke satu. Periksa tepi bulu dan kumis. Suhu dan konsumsi baterai belum diukur di perangkat fisik.
- PERSONAL-2. Tiga hari berbeda pada periode waktu yang sama dalam 28 hari memunculkan ajakan. Coba filter kegiatan, tanggal WIB, favorit, kunjungi lagi, lalu buka perangkat kedua. Tes server memeriksa kunjungan web dan aplikasi per akun. Sambutan tidak memerlukan GPS. Sambutan otomatis setelah jeda 24 dan 72 jam, atau tekan Aku pulang. Sambutan saat masuk membutuhkan respons sinkronisasi.
- SURPRISE-1. Di dua akun lokal fiktif yang berpasangan, surat pukul 17.30 WIB disimpan sebagai 10.30 UTC dan tersembunyi sebelum waktunya. Formulir diperiksa pada lebar 320 dan 390 piksel. Tes server memeriksa waktu buka, jumlah belum dibaca dan pemberitahuan tanpa isi surat. Periksa jadwal di HP dan web saat online, termasuk saat berganti tanggal WIB. Setelah jatuh tempo muat kembali kotak masuk. Pemberitahuan mengikuti koneksi dan jam tenang. Tidak ada surat nyata yang dikirim.
- Bukti lokal Linux dengan Node 24 dan SQLite sementara. Build web, 29 tes web dan 48 tes server pada salinan lokal terpilih lulus. Sesudah build web dan kompilasi server, jalankan node tests/browser/companion.mjs dan node tests/browser/surprise.mjs. Untuk simulasi GPU gunakan MIMI_SWIFTSHADER=1. Pengujian browser ini terpisah dari CI.
- Sebelum rilis, minta tinjauan Claude atas API dan migrasi, pemeriksaan menyeluruh Cursor, serta uji HP fisik. Pastikan cadangan privat tersedia sebelum migrasi v16. Periksa salinan data/sebelum-v16-*/ dan uji pemulihan ke lokasi terpisah. Perbarui server sebelum memakai fitur surat kejutan di aplikasi. Jangan menjalankan server lama pada database v16 karena aturan penyembunyian surat memerlukan API baru.

## 29 Desember 2026 | Sebelum migrasi dan uji pemulihan

- Kandidat b726a95 lulus CI #193, 153 tes web dan 122 tes server, sinkronisasi Chromium dan Flutter, Android dan build iOS tanpa tanda tangan. Angka ini mendahului pengaman startup dan pengujian berikut.
- RESTORE-2. Pada Linux, Node 24 dan SQLite sementara, 46 tes server terpilih lulus. Database v14 dengan WAL aktif disalin sebelum migrasi. Uji mencakup pemulihan berkas terenkripsi dengan perintah restore ke lokasi berbeda, pemeriksaan titipan, ulang tahun, memori, perlindungan berkas tujuan dan direktori lama, serta pembukaan kedua tanpa salinan baru. Versi lebih baru dan relasi rusak menghentikan proses sebelum migrasi.
- Pada Pterodactyl, salinan sebelum migrasi berada di data/sebelum-v15-*/ dengan izin file 0600. Salinan ini berada di disk server, di luar rotasi harian. Jaga tetap privat dan hapus secara manual setelah penerapan dan pemulihan terverifikasi sesuai kebijakan penyimpanan. Tetap verifikasi cadangan terpisah di luar server. Jika verifikasi gagal, pertahankan DB asli dan periksa log sebelum mencoba lagi.
- SYNC-3. CI menguji respons lama sesudah logout dan siklus hapus serta pulihkan di Flutter dilanjutkan verifikasi di web. Setelah penerapan, cocokkan revision dengan commit yang digunakan. Uji perangkat dan tinjauan independen tetap terpisah.

## 29 Desember 2026 | Kandidat uji pemulihan dan Kamar Mimi

- SYNC-2. Dengan dua akun fiktif, simpan agenda di Chromium saat offline, sambungkan lagi, edit lewat klien kedua, buat cadangan dari Profil, hapus lalu pulihkan. Koleksi kembali berisi satu agenda, akun lain tetap kosong. Lulus di Linux, Chromium 390 × 844, Node 24, SQLite sementara dan klien HTTP. CI menjalankan ulang dengan Flutter. Profil di browser dengan API lama menunggu dukungan server.
- RESTORE-1. Satu salinan titipan aktif per akun pada basis data yang sama. Catatan, kartu akun dan agenda pribadi ikut disimpan beserta acuan lampiran. File asli, kalender eksternal, jurnal dan album berada di luar cakupan. Periksa dulu sebelum mengganti atau menghapus salinan. Uji API mencakup revisi usang, akun berbeda, perubahan setelah cadangan, pemulihan lewat delta dan penghapusan salinan. Lulus 44 tes server terpilih dan 25 tes Node web lokal. Tes migrasi v14 ke v15 mempertahankan titipan dan memori, dimulai dengan nol salinan dan menghapus salinan bersama akun. Cadangan operasional di luar server tetap diperlukan.
- ROOM-2. Build lulus. Chromium SwiftShader lulus alur WebGPU dan WebGL di tests/browser/mimi.mjs. Pada 390 × 844, WebGPU, delapan kunjungan ke enam tempat, 40 interval per kunjungan di tests/browser/mimi-rooms.mjs, rata-rata antar kunjungan berubah dari 13,34 ke 16,43 FPS setelah penyesuaian cahaya. Satu putaran tiap versi dengan resolusi adaptif, tanpa mode hemat daya. Angka ini khusus simulasi.
- Pemeriksaan tambahan. CI #192 meluluskan alur Chromium dan Flutter. Pemeriksaan server awalnya mendeteksi ekspektasi versi lama, lalu tes migrasi diperbarui dan diperluas. Penanda build fiktif di lokal terbaca saat proses dimulai dan tetap sama saat berkas berganti, penanda tidak valid menghasilkan null. Mode hemat daya bertahan setelah muat ulang dengan rasio piksel maksimal 1 pada layar simulasi 360 × 800 DPR 2.
- Privasi Android. Ketika opsi menyembunyikan isi sensitif dipilih di Android, periksa bahwa pratinjau pengingat dan hitung mundur hanya mengajak membuka kunci tanpa menampilkan judul atau nominal. Pastikan detail tetap ada sesudah membuka kunci. Perlu uji perangkat.
- Sebelum pilot, minta tinjauan backend dan migrasi oleh Claude serta pemeriksaan lintas platform oleh Cursor. Verifikasi salinan DB di luar server dan uji pemulihan terpisah. Setelah penerapan, cocokkan revision dari GET /v1/status dengan 12 karakter awal commit yang dibangun. Nilai null berarti identitas build tidak tersedia.
- Belum lulus perangkat nyata. Pakai akun uji di HP dan browser. Ubah agenda, tanggal khusus, Jaga Diri dan favorit Mimi di kedua arah, putus jaringan lalu sambungkan kembali. Cek widget Mimi hari ini saat agenda berubah dan selesai, uji pengingat saat layar terkunci dan sesudah reboot. Bandingkan FPS dan baterai dengan hemat daya aktif dan mati. Coba iOS di perangkat yang ditandatangani terpisah. Belum ada hasil penggunaan pribadi.

## 28 Desember 2026 | Pembaruan bertahap APK dan API

- MIG-1. APK membaca penanda `profileV1` dari API jurnal akun. Saat server masih versi lama, kirim jurnal biasa dan simpan perubahan profil di HP. Setelah pembaruan, kirim profil yang tertunda dan pastikan jumlah dokumen tidak bertambah saat diulang. Uji kedua menyimulasikan respons HTML 403 dan memeriksa antrean HP tetap ada.
- Pemeriksaan lokal di Linux, Node 24 dan SQLite sementara. Semua 19 tes server terpilih lulus. Tes Flutter tambahan di `mobile/test/jurnal_test.dart` dijalankan oleh CI. Uji HP fisik dan kondisi server produksi belum dikonfirmasi.
- Untuk penerapan, periksa cadangan terbaru, perbarui web dan API dari main, lalu pastikan perubahan ulang tahun dan pilihan Jaga Diri terbaca di kedua perangkat dan pengingat tetap mengikuti pilihan saluran. Periksa juga catatan sebelum dan sesudah masuk kembali.

## 28 Desember 2026 | Sinkronisasi profil dan Kamar Mimi di web dan APK

- Tahap integrasi AUTH-1 dan MIG-1. Kriteria uji dua sesi akun yang sama saling membaca progres, favorit, hari spesial, ulang tahun dan pilihan Jaga Diri. Saat tersambung kembali, antrean lama terkirim sekali. Akun lain tidak mendapatkan akses.
- Linux lokal, Node 24, NestJS dan SQLite di memori, akun fiktif dengan verifikasi Google tiruan. Pada salinan sumber yang diuji, build Astro berhasil. Sebanyak 22 tes web terpilih lulus (jurnal, mimi-life, mimi-progress, mimi-personal, tanpa-emoji) dengan TZ Asia/Jakarta dan 19 tes server terpilih lulus (journal, partner). Mencakup dua sesi, tiket HP, pengiriman ulang, pemisahan pemilik, 300 peristiwa, transaksi batal, jadwal pengingat dan kompatibilitas pembaca lama.
- WebKitGTK 388 × 840, WebGL perangkat lunak, aset lokal. Sesi web mencatat makan dan ucapan. Halaman melalui tiket APK menerima keduanya. Setelah favorit dan elusan, sesi web menerima masing-masing satu kali, tanpa luapan mendatar. Ini simulasi jalur WebView. APK terpasang dan perangkat fisik belum diuji.
- Uji rilis di perangkat nyata dengan server baru lebih dahulu. Masuk dengan akun uji yang sama dan selesaikan persetujuan pemindahan data. Ubah pengingat dan tanggal dari HP, cek di Profil web dan Kamar. Ulangi arah sebaliknya sambil menutup dan membuka ulang aplikasi dan memutus internet sementara. Periksa agenda, surat terkunci, tanda sudah dibaca, notifikasi, ganti akun, serta perilaku versi lama.
- Serah terima untuk Claude mencakup validasi peristiwa, sesi ruang, transaksi jurnal dan pengingat. Cursor meninjau integrasi dan regresi. Status pilot belum berubah. Kontak pribadi, izin dan riwayat notifikasi tetap di perangkat. HTML demo terpisah tidak diimpor otomatis.

## 28 Desember 2026 | Kamar Mimi, ekspresi dan suasana

- Build Astro dan 145 tes web lulus dengan TZ Asia/Jakarta. Uji baru mencakup arah telinga, kedipan sesudah elusan panjang, dan perpindahan beban saat berhenti pada simulasi 30, 60 dan 120 fps. Angka ini adalah langkah waktu pengujian.
- Chromium 390 × 800 dengan SwiftShader, `npm run test:game` lulus pada WebGPU dan WebGL. Ganti ke makan saat melompat, tunggu Mimi mendarat, lalu coba keliling pohon, makan sendiri dan berendam. Uji juga mencakup pemulihan setelah kehilangan perangkat WebGPU dan kegagalan memuat aset.
- Perbandingan tangkapan layar lokal pada lebar 460 piksel mencakup teras, taman sakura, dapur dan kamar mandi. Periksa garis pipi, pola dahi dan ujung ekor ketika kamera menjauh.
- Setelah build, `node tests/browser/mimi-audio.mjs` lulus. Chromium merender sinyal mono 48 kHz di memori. Meong, dengkur, langkah, pendaratan dan percikan menghasilkan sinyal di bawah batas kliping. Mode senyap dan jeda menghasilkan nol pada percobaan ini.
- Uji `tests/browser/mimi-rooms.mjs` di Chromium 390 × 844, WebGPU SwiftShader, delapan kunjungan di enam lokasi, 40 interval per kunjungan. Rata-rata dari delapan angka FPS adalah 12,75 pada 9944eb2, 11,08 pada revisi awal dan 12,76 setelah memisahkan shader wajah, material biasa dan latar. Waktu buka lokal terakhir 134–1.379 ms. Sampel terbatas ini belum menunjukkan peningkatan FPS atas versi lama. Saat preferensi kurangi gerakan diaktifkan di tengah berendam, uap berhenti.
- Masih perlu pemeriksaan di HP fisik untuk kelancaran, suhu, respons sentuhan dan hasil di speaker. Uji lokal tidak memeriksa versi yang sedang disajikan server. Belum ada tinjauan terpisah Claude atau Cursor untuk perubahan game ini.

## 28 Desember 2026 | Sinkron dan pengingat

- **AUTH-1 dan MIG-1.** Chromium 390 × 844, server NestJS sementara, SQLite di memori, verifikasi Google tiruan. Buat agenda saat offline, tunggu pengiriman gagal, pulihkan jaringan, tukar kode sekali pakai, ubah judul di klien kedua dan muat ulang. Periksa satu agenda di akun A, kode yang sudah dipakai ditolak dan Koleksi akun B kosong. Uji kontrak HTTP lokal lulus. Jalankan `node tests/browser/paired.mjs` dari akar repo setelah memasang dependensi web, browser Playwright dan membangun server. Opsi `--flutter` memakai MimiSync dan penyimpanan uji Flutter. Edit dari Flutter kembali ke web tanpa duplikat pada uji #181. Hasilnya ada di job `paired` di GitHub Actions.
- **OPS-1.** 116 tes server lulus, termasuk pemulihan salinan terenkripsi ke SQLite baru, pemeriksaan pemilik data dan penolakan sandi salah. 13 tes web terarah untuk sinkron dan pengingat lulus. Semuanya memakai data fiktif.
- **REM-1.** Di Android, tunda pukul 09.00 lalu buka aplikasi pukul 09.06. Target tetap 09.10. Ulangi dengan memulai ulang HP sebelum waktunya lalu buka kunci tanpa membuka aplikasi. Periksa tidak ada pengingat kedua setelah menekan Selesai. Tes widget di `hp_test.dart` memeriksa waktu tunda, penundaan yang sudah lewat dan agenda yang sudah dipindah. Pengiriman oleh sistem operasi masih perlu diuji di perangkat.
- **Kamar Mimi.** Chromium 390 × 844, WebGPU dengan SwiftShader. Delapan perpindahan di enam lokasi selesai. Waktu buka 123–1.375 ms, termasuk pemuatan awal. Laju 11,32–13,33 FPS ini berasal dari perender perangkat lunak dan tidak mewakili GPU atau daya HP.
- **MOB-1.** Masih perlu login Google sungguhan, sinkron dua perangkat, penerimaan notifikasi saat terkunci, izin alarm, dan pengukuran kelancaran serta konsumsi daya pada HP. Situs produksi mengembalikan HTTP 403 dari jaringan pengujian. Tidak ada perubahan pada data produksi.

## 21 Desember 2026 | Jurnal Ruang Iqlima

- Chromium lokal dengan Playwright, lebar 320, 360, 390, 768, 1024 dan 1366 px. Pada sampel tema terang dan gelap, tujuh hari tetap sejajar dan halaman tidak melebar. Buka rincian tanggal, simpan catatan dan agenda fiktif, muat ulang, cari judul di Koleksi, buka Agenda serta Profil dan cek tujuan tautan Main. Semua lulus.
- Build statis dan 142 tes Node lulus. Model, shader dan logika permainan tetap sama.
- Tes widget Flutter mencakup tujuh target tanggal di lebar 360 dp, simpan saat keyboard muncul, serta ubah pengulangan segera setelah agenda selesai. Lihat hasil dan gambar tema terang serta gelap pada CI. Pengujian ini belum mencakup perangkat fisik atau akun produksi.

Gunakan contoh fiktif “Ambil jahitan” dan “Canva Kampus”. Tulis tanggal, perangkat/browser, hasil aktual, serta bukti atau kendala untuk setiap pengujian. Tabel berikut adalah kriteria penerimaan.

| ID | Coba | Lulus bila |
|---|---|---|
| UI-1 | Buka Hari Ini pada ponsel sempit dan desktop, bandingkan dengan gambar acuan | Menu, Mimi, agenda, dan tombol utama terlihat; layar bisa dipakai tanpa gulir horizontal |
| WEB-1 | Titip catatan, tambah jadwal, muat ulang, cari judul lalu tandai selesai | Catatan tetap ada di browser yang sama dan status agenda berubah |
| CAL-1 | Impor file .ics yang sama dua kali, termasuk acara WIB, seharian dan berulang | Jam dan tanggal benar, UID yang sama tidak ganda, acara yang dilewati dilaporkan |
| CAL-2 | Buka draf kirim dan simpan di akun uji Google | Judul, catatan dan waktu benar; periksa hasil pada kalender tujuan |
| AUTH-1 | Masuk di HP dan laptop dengan akun A, lalu gunakan akun B | Titipan A sinkron di kedua perangkat; akun B tidak bisa melihat atau mengubahnya |
| MIG-1 | Pindahkan data lama, ganggu jaringan lalu coba lagi | Ada pilihan pengguna dan tidak ada titipan hilang atau ganda |
| AKUN-1 | Tambah Canva kampus dan pribadi | Kedua label dan metode masuk dapat dibedakan dalam pencarian |
| TG-1 | Tautkan bot, kirim media beserta caption, coba putus dan tautkan ulang | Koleksi berisi satu item per kiriman; akun yang dilepas tidak menerima pengingat |
| REM-1 | Jadwalkan nota, restart, tunda lalu selesaikan | Media yang benar terkirim, waktu tunda dipatuhi, agenda selesai tidak dijadwalkan ulang |
| MOB-1 | Coba alur inti di Android dan iPhone | Navigasi konsisten, bahasa mudah dipahami, jam tenang sesuai pilihan |
| OPS-1 | Pulihkan backup ke lingkungan uji | Titipan, kepemilikan, dan referensi lampiran dapat dibaca kembali |

**Bukti baseline.** Publikasi web berhasil. Uji kode kalender mencakup konversi WIB dan tanggal akhir acara seharian lintas tahun. Uji kalender menggunakan akun Google Iqlima, verifikasi visual di HP miliknya, dan penerimaan pengguna masih terbuka. Uji fitur tahap mendatang berstatus menunggu implementasi.

**Format temuan** • ID uji | tanggal dan perangkat | langkah | hasil aktual | hasil yang diinginkan | status setelah perbaikan.


### 22 November 2026 · migrasi pertama ke Astro

Node 24, Astro 6.4.8. Build statis berhasil. Pada hasil build, simulasi DOM dengan penyimpanan lama lulus untuk baca titipan, tambah, cari, tandai selesai, keempat menu, dan tautan draf kalender. Uji ini tidak mengukur tampilan atau interaksi layanan Google. Pemeriksaan visual pada HP/desktop dan review independen oleh Cursor masih terbuka.

Prototipe web, Koleksi bertipe. Build Astro lulus. Uji fungsi simpan dengan DOM simulasi membedakan dua kartu Canva, menyunting catatan tanpa duplikat, membaca hasil simpan, serta mengenali titipan lama. Uji visual perangkat asli, sinkronisasi lintas akun, dan pemeriksaan Cursor masih terbuka.

Pada frontend lokal, build Astro lulus. Di Chrome, pengingat Ambil jahitan tampil dan menghilang setelah ditunda. Uji logika waktu memeriksa batas 10 menit dan status selesai. Di Flutter 3.35.7, analisis Dart serta dua tes lulus untuk alur membuat, menyimpan dan membuka catatan serta penundaan tanpa mengubah waktu acara. Build APK menunggu platform dan build-tools Android SDK berlisensi. Build iOS menunggu macOS dengan Xcode. Uji perangkat nyata, notifikasi latar belakang dan sinkronisasi API tetap terbuka.

Beranda adaptif diuji di Chrome dengan viewport 390, 820, dan 1280 px. Keempat menu tersedia pada setiap ukuran dan dokumen tidak meluap secara horizontal. Menunda agenda menampilkan konfirmasi 10 menit. Build Astro dan tiga tes Flutter lulus, termasuk pergantian navigasi pada tiga lebar tersebut. Analisis Dart bersih. Pengujian ini menggunakan viewport dan widget simulasi. Perangkat Android dan iOS fisik belum diperiksa.

Koleksi diperiksa pada demo web publik melalui Chrome. Filter Akun menghasilkan nol hasil pada data contoh, Atur ulang mengembalikan daftar, dan pencarian kata "nota" menemukan detail Ambil jahitan. Build Astro, tiga tes Flutter, dan analisis Dart lulus. Tes pencarian Flutter memeriksa hasil kosong lalu pemulihan daftar. Belum diuji pada perangkat fisik.

Agenda web dan Flutter memakai tanggal lokal untuk grup Terlewat, Hari ini, Besok dan Berikutnya. Selesai dapat dilipat. Build Astro lulus. Uji DOM dengan jam simulasi memeriksa pintasan melewati tahun baru, simpan jadwal, konfirmasi waktu, buka nota, tunda sepuluh menit, pengingat muncul kembali dan selesai. Empat tes Flutter lulus, termasuk membuka grup Selesai dan menampilkan Besok. Analisis Dart bersih. Pengujian perangkat fisik dan pengiriman latar belakang belum tercakup.

Impor metadata akun tersedia di Koleksi > Akun pada web. Build Astro dan uji CSV fiktif lulus untuk BOM, CRLF, kolom berkutip, koma dan baris baru, fallback hostname, duplikat saat impor ulang, serta penolakan CSV rusak. Objek hasil uji hanya berisi petunjuk akun dan tidak memuat kata sandi, catatan bebas, atau query URL. Impor Flutter dan pengiriman ke brankas eksternal belum tersedia.

Navigasi web diperiksa di Chrome desktop. Hari Ini, Koleksi, Agenda dan Profil bisa dibuka bergantian. Keempat tombol memperbarui aria-current. Build Astro lulus. Tampilan perangkat fisik belum diuji pada revisi ini.

Revisi halaman planner diuji dengan Chrome desktop: buka Profil, pilih Gelap, buka Agenda, buka dan batalkan formulir, pindah ke Koleksi, buka detail catatan. Build Astro lulus. Belum ada verifikasi perangkat fisik atau pengukuran frame animasi.

Sakelar Mode gelap di Profil diuji di Chrome dengan klik dan tombol spasi. Pilihan gelap bertahan setelah muat ulang. Opsi Ikuti perangkat dapat diaktifkan kembali. Build Astro lulus.

Tema web dua pilihan diuji pada hasil build Astro. Tema awal dan preferensi lama system membuka tampilan terang, pilihan manual dipulihkan dan sakelar menyimpan perubahan.

Beranda berilustrasi diuji di Chrome desktop: ketiga pintasan membuka jenis formulir yang tepat dan bisa dibatalkan. Build Astro lulus. Perangkat fisik belum diuji untuk revisi ini.

Tampilan kertas petak, kartu pemandangan dan stiker beranda diperiksa pada Chrome desktop dalam mode terang. Build Astro lulus. Pemeriksaan ponsel fisik masih terbuka.

Jurnal Mimi v1.2: build Astro lulus. Di Chrome desktop, Koleksi, Agenda dan Profil bisa dibuka, sakelar Mode gelap bekerja dan kartu Koleksi tampil dalam tema gelap. Pemeriksaan visual ponsel fisik masih terbuka.

Flutter: formatter Dart berhasil membaca source yang berubah. Build perangkat dan widget test revisi ini belum terverifikasi.

Tipografi ringkas ponsel: build Astro lulus. Pemeriksaan pada perangkat fisik belum dilakukan.

## Alur agenda web pada 24 November 2026

Uji Chrome lulus pada lebar 320, 360, 390, 768, dan 1280 piksel. Keempat halaman utama muat tanpa gulir horizontal. Pada tiga lebar ponsel, judul beranda berukuran 18 piksel. Tema kunjungan pertama terang. Agenda jatuh tempo dapat dibuat, ditunda sepuluh menit, ditemukan lewat Koleksi, lalu diselesaikan. Waktu agenda asli, penundaan, dan status selesai bertahan setelah muat ulang sesuai langkah uji.

Untuk mengulang, jalankan `npm run build`, salin `tests/browser/planner.html` ke `dist/qa.html`, lalu jalankan `npm run preview` pada origin pengujian kosong. Buka `/qa.html` dan pilih **Mulai pengujian**. Jangan sertakan salinan halaman uji saat menerbitkan demo. Pengujian ini memakai viewport browser. Pengiriman saat aplikasi ditutup dan perilaku pada perangkat fisik perlu diuji terpisah.

To-Do List harian: build Astro lulus. Pada Chrome di demo yang diterbitkan, tugas fiktif ditambahkan dan dicentang. Setelah muat ulang, centang masih aktif. Kode Flutter untuk lembar harian sudah ditambahkan, tetapi build dan uji perangkat Android/iOS untuk perubahan ini belum dijalankan.

Revisi lembar ringkas diuji di Chrome pada demo publik. Centang lama terbaca, empat bagian tambahan awalnya tertutup. Pada tanggal lain, tugas baru dapat ditambah dan dicentang, Target dapat dibuka lalu diisi dengan Enter dan ringkasannya berubah menjadi 0/1. Build Astro lulus. Flutter belum diuji pada revisi ini.

Kamar Mimi, uji simulasi web 24 November 2026. Pengujian langkah waktu tetap memeriksa diam tanpa hadiah, gerakan menghindar saat Mimi menerkam, tangkapan setelah benang jatuh, satu hati per tangkapan dan lempar ulang. Build Astro berhasil. Pengujian sentuhan di perangkat Android dan iOS fisik masih terbuka.

Kamar Mimi, 24 November 2026. Build Astro berhasil. Uji simulasi memeriksa satu hadiah per tangkapan, transisi turun setelah menangkap benang dan kontak dengan lantai. Pengujian pada HP fisik masih terbuka.

Uji animasi Kamar Mimi di web. Simulasi jadwal frame 30, 60, 90 dan 120 Hz menghasilkan satu tangkapan untuk kibasan yang sama. Latar Canvas digunakan kembali setelah ukuran stabil. Build Astro lulus. Kecepatan frame di Android dan iOS fisik belum diukur.

Uji simulasi 30, 60 dan 120 Hz memastikan urutan mengintai, menerkam, memeluk lalu duduk, dengan satu hati per tangkapan. Build web berhasil. Pengujian laju bingkai pada perangkat fisik masih terbuka.

Uji handler memeriksa reaksi cilukba dua tahap, tos lewat sentuhan, elusan langsung dalam empat mode, tombol Elus Mimi dan akhir reaksi. Build web berhasil. Pengujian sentuh di perangkat fisik masih terbuka.

## Pilot pengingat perangkat, 24 November 2026

Build Astro dan tiga tes Node lulus. Jalankan `node --test tests/reminder-delivery.test.mjs`. Tes menyimulasikan izin ditolak, aktivasi, notifikasi contoh, pencegahan kirim ulang, penundaan, agenda selesai, dan ketukan menuju agenda yang sama. Ekspor kalender diuji dengan WIB, Unicode, judul multibaris, alarm saat acara mulai, serta tautan kembali. Web menjadwalkan selama halaman berjalan. Pengingat setelah web ditutup memakai salinan yang pengguna simpan di aplikasi kalender.

Android dan iOS mempunyai implementasi penjadwalan lokal. Build dan uji layar terkunci pada perangkat asli masih terbuka. Untuk penerimaan, buat dua agenda dengan nama sama dan jam berbeda, aktifkan izin, tutup aplikasi, kunci HP, dan ketuk pengingat pertama. Periksa detail yang terbuka, tunda sepuluh menit, kunci lagi, lalu selesaikan setelah pengingat kedua datang. Ulangi setelah ubah jadwal, matikan pengingat, tolak izin, dan pada Android setelah restart. Periksa keterlambatan mode hemat daya. REM-1 untuk pengiriman media Telegram menunggu integrasi backend.

25 November 2026, UI-1 Agenda web. Pada demo publik di Chrome desktop, dua baris tertutup masing-masing terukur 48 px, dengan tepi kiri yang sama dan pemisah 1 px. Atur pengingat terbuka lewat klik dan Selesai (1) lewat Enter. Menu menampilkan status izin dan detail agenda yang sesuai. Status agenda contoh dikembalikan setelah pemeriksaan. Build Astro dan tiga tes pengingat lulus. Revisi ini belum diuji pada HP fisik.

### 26 November 2026 · audit tampilan jurnal

Build Astro dan tiga tes pengingat Node lulus. Di Chrome, uji antarmuka dengan data terisolasi lulus pada viewport 320, 360, 390, 768 dan 1280 piksel untuk tema terang dan gelap. Pemeriksaan mencakup navigasi empat halaman, formulir catatan, akun dan agenda, pencarian, detail, penundaan, penyelesaian, tema Kamar Mimi, dan empat pilihan kegiatan. Pada tiga lebar ponsel kartu utama sama lebar dan judul sapaan 18 piksel. Pemeriksaan visual ponsel dan tablet mengungkap lebar kartu yang sempat berbeda, kemudian diperbaiki dan diuji ulang. Pasangan teks utama, teks sekunder dan tombol terhadap warna dasarnya memiliki rasio kontras minimum 5,8:1. Revisi tema Flutter belum dibangun atau diperiksa pada Android dan iPhone fisik.

### Pemeriksaan komponen web, 26 November 2026

Build yang diuji memakai kode aplikasi `b5e7405`. Pengujian tambahan memakai Chrome dengan viewport 390 px, file sintetis dan penyimpanan uji terpisah. Salin `tests/browser/components.html` ke direktori hasil build pada origin uji kosong untuk menjalankannya. Uji responsif lima lebar layar memakai `tests/browser/planner.html`.

| Bagian | Hasil yang diamati | Pemeriksaan yang masih terbuka |
|---|---|---|
| Hari Ini dan To-Do | Centang bertahan setelah urungkan. Batal dan setuju hapus permanen menghasilkan status yang tepat. Fokus kembali ke input. Ringkasan Target dan Rawat diri, memo, pengingat tertulis, prioritas dan pemisahan tanggal berfungsi. | Kemudahan penggunaan sehari-hari oleh Iqlima dan input sentuh dengan keyboard HP. |
| Koleksi, formulir dan kartu akun | Validasi kosong, tambah, edit, riwayat, pencatatan ganti sandi, batal di konfirmasi pertama dan kedua serta hapus final lulus. Pencarian kosong dapat diatur ulang. Impor CSV meminta pilihan, menyimpan metadata dan mengenali duplikat. | Uji ekspor asli lintas versi browser. Integrasi brankas otomatis merupakan pekerjaan terpisah. |
| Agenda dan pengingat | File kalender rusak menghasilkan pesan. Impor valid dan impor ulang menghasilkan tepat satu agenda. Draf Google membawa judul yang benar dan tombol alarm tersedia. Tiga tes Node pengingat lulus. | Simpan pada kalender tujuan dan periksa pengiriman pada layar terkunci di Android dan iOS. |
| Navigasi dan aksesibilitas | Enter membuka formulir catatan, Tab berpindah ke judul, Escape menutup dan mengembalikan fokus ke Tulis catatan. Sakelar tema, ukuran responsif dan pilihan kegiatan game tercakup dalam uji sebelumnya. | Pembaca layar, pembesaran teks sistem, seluruh urutan fokus, Safari dan Firefox. |
| Kamar Mimi dan aplikasi Flutter | Empat mode game web sudah diuji sebagai pilihan. Tema aplikasi Flutter ada di kode. | Kelancaran gerak, input sentuh dan perangkat grafis; build Android dan iOS serta uji HP fisik. |

### 28 November 2026 · Mimi manja dan extension Titip ke Mimi

| ID | Coba | Lulus bila |
|---|---|---|
| MANJA-1 | Buka Hari Ini pada pagi, siang, sore, malam, larut, dan setelah 2 hari tidak membuka. Elus Mimi, titip, selesaikan agenda, matikan sakelar | Sapaan dan pose sesuai jam, sambutan kembali gembira, gelembung muncul setelah aksi berhasil, mati total saat sakelar off, tidak ada kalimat menyalahkan |
| EXT-1 | Pasang extension, titip akun dari halaman daftar, lalu buka Titip Mimi di browser yang sama | Isian terisi dari halaman tanpa membaca sandi, peringatan bila isian mirip sandi, kartu masuk Koleksi tepat sekali, antrean bersih setelah dikonfirmasi |

**Hasil di lingkungan pengembangan (Chrome 153.0.8010.12 headless, Linux, preview Astro lokal).** Build Astro lulus. `node --test tests/*.test.mjs` lulus 19 tes, termasuk 6 tes Mimi manja, 5 tes penerima kartu extension, dan 5 tes logika extension. Uji browser dengan jam palsu 28 November 08.00 WIB pada 390, 1280 (gelap), dan 320 px lulus untuk sapaan pagi, elus, gelembung saved dan done, sakelar mati dan nyala, penerimaan kartu dari extension tanpa ganda, penolakan kartu tidak valid, dan tanpa gulir horizontal. Extension dimuat di Chrome headless: email terbaca dari halaman daftar fiktif, kolom sandi tidak terbaca, peringatan isian mirip sandi, dua kartu antre dengan lencana 2, kartu sampai di Koleksi, antrean bersih, titip ulang tidak ganda saat web terbuka.

**Belum teruji.** Flutter: kode Mimi manja dan tes `mobile/test/mimi_manja_test.dart` belum dikompilasi karena SDK Flutter tidak tersedia di lingkungan ini. Jalankan `flutter analyze` dan `flutter test` sebelum diterima. Extension belum dicoba di Edge, Chrome versi lama, dan situs login asli dengan iframe atau Shadow DOM. Impor CSV di Flutter belum dibuat karena butuh paket pemilih file. Penerimaan oleh Iqlima masih terbuka.

### 28 November 2026 · Kamar Mimi v2 (3D anime)

Chrome 153 headless dengan SwiftShader (render CPU), 390 × 844 dan 1280 × 860. Lulus: scene 3D aktif, main benang sampai tertangkap, elus lewat tombol dan usapan di kanvas, cilukba dua tahap, tos, suapi lewat tombol dan seret ikan ke mulut, mandi lewat tombol dan gosok gelembung di kanvas, pegang dan lempar benang, ngobrol sampai akhir, tanpa error maupun peringatan konsol. Tanpa WebGL, mode ilustrasi tampil dan tombol tetap bekerja. Laju frame 7 fps di render CPU tidak mewakili GPU HP. Belum teruji: laju frame dan panas di HP Android/iPhone nyata, Safari iOS, serta penilaian Iqlima.

### 28 November 2026 · Sifat Mimi

`node --test tests/*.test.mjs` lulus 27 tes, termasuk 8 tes sifat Mimi: mood per jam, sambutan setelah lama pergi, ingatan favorit, pemilihan kebiasaan, larangan kalimat menyalahkan, tidur lalu dibangunkan, dan jalan-jalan. Uji browser (Chrome 153 headless, SwiftShader, 390 px) lulus untuk label mood, sapaan, lima kebiasaan, bangun saat disentuh, kebiasaan muncul sendiri setelah dibiarkan, sakelar suara, dan ingatan favorit tanpa error konsol. Uji mode main dan seret diulang dan tetap lulus. Kualitas suara sintetis hanya diperiksa lewat tidak adanya error; dengarkan langsung di HP sebelum diterima. Parameter `?mimi-debug` hanya untuk uji.

### 28 November 2026 · AUTH-1 dan MIG-1 (lingkungan uji)

Server: `cd server && npm test` lulus 16 tes dengan verifier Google palsu dan akun fiktif iqlima.uji@contoh.id / jundy.uji@contoh.id. Tercakup: cookie HttpOnly dan token hanya atas permintaan, hash token, akun tidak diundang, email belum terverifikasi, Google tidak terjangkau, login dimatikan tanpa Client ID, CSRF, isolasi dua pemilik (baca, cari, tulis), migrasi diulang tanpa ganda, konflik terbaru-menang dan urutan seri yang konsisten, delapan sinkron paralel, tombstone, validasi dan pembuangan kolom kata sandi, logout dan sesi kedaluwarsa, pencarian dengan karakter khusus, batas 10 login per menit, backup yang dipulihkan.

Web (Chrome 153 headless, dua profil browser sebagai dua perangkat, server uji dengan web hasil build): 16 pemeriksaan lulus. Titipan lama diberi ID, tawaran pindah muncul dan tidak ada yang dikirim sebelum disetujui, dua titipan pindah, sesi lewat cookie tanpa token di localStorage, perangkat kedua menerima titipan tanpa ditanya, catatan baru dari perangkat dua muncul di perangkat satu, kartu akun tersinkron, hapus dengan dua konfirmasi menyebar, akun kedua terisolasi, keluar tetap menyimpan titipan lokal. Uji web lama (Mimi manja, extension) tetap lulus 22 cek.

**Belum teruji:** login Google sungguhan (butuh Client ID dari Jundy dan akses ke accounts.google.com), Dockerfile (daemon Docker tidak tersedia di lingkungan ini), deploy HTTPS, Safari, pemindahan dari demo lama lewat `PUBLIC_MIMI_API`, Flutter. Status AUTH-1 dan MIG-1: lulus dengan data uji, belum diterima Iqlima.

### 28 November 2026 · Teman harian Iqlima

Node: 35 tes web lulus, termasuk 8 tes baru untuk pengenalan tanggal dan jam bahasa sehari-hari, rutinitas (termasuk selesai lebih awal dan tanggal 31), hitungan mingguan, pesan dan tautan WhatsApp, deteksi kalimat mengkhawatirkan, jadwal jaga diri, musim Leo, dan ulang tahun. Server: 17 tes lulus, termasuk kolom rutinitas dan minta tolong.

Chrome 153 headless, jam palsu Sabtu 28 November 09.05 WIB, 390/1280/320 px: 24 pemeriksaan lulus. Pengingat minum muncul, tumpahkan pikiran menyimpan dua dari tiga baris dengan jadwal benar, cek sebelum keluar, kemenangan kecil, agenda bulanan membuat jadwal 30 Desember setelah selesai, pengaturan Profil tersimpan, pesan minta tolong dan tautan wa.me ke nomor Jundy, catatan sudah minta tolong, lencana ulang tahun, tanggapan ruang lega, ruang lega tidak masuk titipan, bantuan resmi untuk kalimat mengkhawatirkan, tanpa gulir horizontal, tanpa error konsol.

Belum: Flutter belum punya fitur ini, notifikasi jaga diri saat web ditutup, dan penilaian Iqlima.

28 November 2026 · Kontak Jundy. 36 tes Node lulus (termasuk pembersihan nomor dan username serta tautan atur sekali, dengan data fiktif). Uji Chrome: tautan atur sekali menyimpan kontak, membersihkan alamat, Profil menampilkan IG dan WA, dialog Minta tolong Jundy menawarkan Instagram dan WhatsApp, tanpa error. Uji fitur Iqlima diulang dan tetap lulus 24 cek. Repo diperiksa tidak memuat nomor atau username asli.

## Ukuran layar (28 Nov 2026)

Diuji di Chrome headless pada 12 ukuran: 280×653 (layar penutup HP lipat paling sempit), 320×568, 360×780, 375×667, 393×852, 440×956, 474×696 (perkiraan layar luar iPhone Fold), 852×393 (HP miring), 884×1104 (Galaxy Z Fold terbuka), 904×640 (perkiraan layar dalam iPhone Fold), 768×1024, dan 1114×720 dengan engsel 34px di x=540 (layar ganda gaya Surface Duo, lewat `Emulation.setDeviceMetricsOverride` + `displayFeature`).

Yang dicek per ukuran di Hari Ini, Koleksi, Agenda, Profil, Tumpahkan pikiran, Titip, dan Kamar Mimi: tidak ada gulir ke samping, tidak ada elemen keluar layar, target sentuh minimal 40px, teks minimal 12px, tombol utama dialog terlihat tanpa menggulir, dan di layar ganda tidak ada tombol, teks, atau gambar yang menyeberangi engsel.

Ukuran iPhone Fold masih perkiraan dari bocoran resolusi (dibagi skala 3), belum dicoba di perangkat asli. Tata letak dua panel di Flutter (`verticalHinge` di `mobile/lib/main.dart`) belum dikompilasi karena Flutter SDK tidak tersedia di lingkungan ini.

## TG-1 dan REM-1: bot Telegram dan pengingat (28 Nov 2026, malam)

**Lulus dengan data uji, belum diterima Iqlima.** Telegram dan Google diganti tiruan; akun fiktif iqlima.uji@contoh.id dan jundy.uji@contoh.id, pengguna Telegram fiktif 7001 dan 7002. Belum ada bot sungguhan yang dibuat.

- `cd server && npm test`: 37 lulus, 0 gagal. Termasuk 19 tes Telegram:
  - Webhook tanpa secret yang benar dijawab 404.
  - Tautan sekali pakai: ditolak kalau kedaluwarsa, sudah dipakai, atau Telegram-nya milik akun lain. Kode hanya tersimpan sebagai hash.
  - Grup dan pengguna yang belum tersambung tidak bisa menitip.
  - Teks jadi satu titipan. Jadwal baru aktif setelah dikonfirmasi, dan tombol milik akun lain tidak berpengaruh.
  - Update berulang tidak membuat titipan dobel (lewat handler maupun webhook).
  - Balasan berisi waktu mengonfirmasi jadwal; balasan tanpa waktu dijawab dengan contoh.
  - Album jadi satu titipan dan `file_id` tidak dikirim ke browser.
  - Foto pemilik lain dijawab 404, termasuk saat id lampirannya disalin lewat sinkron.
  - Dokumen HTML dipaksa unduh. File lebih dari 20 MB dijawab 413, dan Telegram mati dijawab 502.
  - Pengingat terkirim sekali dengan foto, dan bisa ditandai selesai serta ditunda dari Telegram. Titipan yang selesai atau dijadwal ulang sebelum terkirim dilewati, begitu juga yang terlambat lebih dari 6 jam.
  - Jam tenang menahan pengingat sampai 06.00 tanpa dihitung gagal.
  - Coba ulang dengan jeda 1 menit, menghormati `retry_after`, dan berhenti setelah 5 kali.
  - Bot diblokir: sambungan diputus otomatis.
  - Dua proses pengingat bersamaan hanya mengirim sekali.
  - Rutinitas harian maju ke jadwal berikutnya.
  - `/stop` dan Putuskan menghentikan pengingat yang menunggu.
  - `/cari` hanya mencari titipan sendiri.
  - Polling tidak dobel dengan webhook.
  - Pengurai waktu server sama dengan `iqlima.mjs`.
  - Upgrade database 1→2 berisi data.
- Uji browser (Chrome 153 headless, 390 dan 320 px, server asli + Telegram tiruan): 17 pemeriksaan lulus di tiap ukuran.
  - Profil meminta masuk Google dulu, lalu menampilkan Hubungkan Telegram dan membuat tautan t.me.
  - Setelah `/start`, status berubah sendiri menjadi tersambung.
  - Foto nota dengan caption "nota jahit jam 4 sore" ditawari jadwal 16.00, lalu dikonfirmasi lewat tombol.
  - Koleksi menampilkan "📎 1 lampiran · dari Telegram", dan foto terbuka di detail lewat `/v1/media`.
  - `file_id` tidak ada di halaman maupun localStorage.
  - Jam tenang dari Profil tersimpan, dan pengingat 16.00 terkirim sebagai foto dengan tombol selesai dan tunda.
  - Putuskan berhasil, tanpa error JavaScript.
- Regresi web: 36 tes Node, audit 12 ukuran layar, uji fitur Iqlima 25, dan uji web 22. Semua lulus.

**Risiko tersisa:**
- Belum dicoba dengan Bot API sungguhan: format balasan Telegram, batas laju, dan unduhan file di jaringan nyata.
- Video dan dokumen besar belum diuji di HP.
- Pengurai waktu memakai jam lokal proses Node. Jalankan server dengan `TZ=UTC` (bawaan image Docker) agar tidak ada lompatan musim panas.
- Satu lampiran pertama ikut di pengingat; lampiran lain lewat tombol "Semua lampiran".

## Pasang bot dari Profil, perintah baru, dan panduan Telegram (28 Nov 2026, malam)

**Lulus dengan data uji, belum diterima Iqlima.** Bot Telegram masih tiruan.

- `cd server && npm test`: 42 lulus, 0 gagal. Yang baru:
  - Token dengan bentuk salah ditolak (`bad_token`), dan token yang ditolak Telegram dijelaskan (`token_rejected`).
  - Lewat cookie tanpa `X-Mimi` dijawab 403.
  - Token tidak ada di respons.
  - Deskripsi pendek, deskripsi, dan menu dipasang otomatis.
  - Akun lain tidak bisa mengganti atau melepas bot (`not_bot_owner`).
  - Ganti ke bot lain menghapus sambungan.
  - Bot dari Profil tetap aktif setelah server dinyalakan ulang, dan lepas bot memanggil `deleteWebhook` serta mengosongkan `settings`.
  - Dengan `PUBLIC_URL` https, webhook terpasang dengan secret acak 32 karakter, dan tebakan secret dijawab 404.
  - Bot dari environment tidak bisa diganti dari Profil (`managed_by_server`).
  - `/id` jalan sebelum dan sesudah tersambung.
  - `/hariini` hanya merangkum agenda pemilik, dan `/besok` kosong dijawab ramah.
  - Upgrade database 1→3.
- Uji browser pasang bot (Chrome 153 headless, 390 dan 320 px, `FAKE_TELEGRAM=profil`): 17 pemeriksaan lulus di tiap ukuran.
  - Form token tampil sebagai kata sandi, dan tombol Lihat bisa menampilkannya.
  - Pesan untuk token kurang lengkap dan token ditolak tampil dengan jelas.
  - Setelah pasang, muncul "Bot Mimi: @…" dan tombol Hubungkan Telegram.
  - Token tidak ada di halaman maupun respons.
  - Ganti token dan Lepas bot berjalan.
  - Akun kedua langsung bisa Hubungkan, tetapi tidak bisa mengganti bot.
  - Tanpa error JavaScript.
- Uji ujung ke ujung Telegram sebelumnya diulang: 17 lulus.
- Halaman `/panduan-telegram` (390 dan 320 px):
  - Tanpa gulir samping, 11 langkah, dan semua gambar termuat.
  - Centang langkah tersimpan setelah muat ulang, dan kartu selamat muncul saat 11 dari 11 selesai.
  - `/#profil` membuka Profil, dan Profil menautkan ke panduan.
  - Satu catatan: tautan "langkah 8" di tengah kalimat tingginya 20 px (tautan sebaris).

**Risiko tersisa:**
- Teks balasan BotFather di panduan berupa terjemahan bebas; tampilan asli Telegram belum dicocokkan di HP.
- Token dari Profil disimpan apa adanya di database dan ikut ke backup.
- Pindah ke bot lain bisa membuat lampiran lama tidak terbuka dari web, karena `file_id` terikat ke bot penerimanya (belum diuji).

## Surat, rencana berdua, foto undangan, dikte, pengelola sandi (28 November, malam)

- Server: 50 tes lulus. Termasuk 8 tes baru di `partner.test.ts`:
  - Kode sekali pakai, kode sendiri, dan sudah berpasangan.
  - Surat hanya untuk pasangan, dibaca hanya oleh penerima, dan sembunyi per sisi.
  - Batas 50 surat sehari.
  - Rencana last-write-wins antar dua HP.
  - Orang ketiga tidak bisa membaca atau mengubah.
  - Putus lalu sambung lagi mengembalikan data.
  - Upgrade database 1→4.
- Web unit: 41 lulus, termasuk `iqlima-plus.test.mjs`:
  - Baca undangan dari teks OCR berantakan.
  - Tautan surat dan rencana bolak-balik, dengan tautan rusak ditolak.
  - Deteksi kata sandi.
- Uji browser `partner-e2e` (Chrome headless, 390 dan 320 px): 49 pemeriksaan lulus di tiap ukuran.
  - Dua akun fiktif tersambung lewat kode XXXX-XXXX. Kode sendiri ditolak, dan huruf kecil serta spasi diterima.
  - Surat dari Jundy muncul di Hari Ini Iqlima dengan stiker, lalu berhenti berstatus baru setelah dibaca.
  - Rencana dari Iqlima muncul di Agenda Jundy. Centang selesai dari Jundy terlihat di HP Iqlima, dan Ke agendaku membawa jam serta tempat.
  - Agenda pribadi Iqlima tidak sampai ke akun Jundy, baik di browser maupun lewat `/v1/items?q=`.
  - Putuskan butuh dua ketukan.
  - Tanpa akun: surat dan ajakan menjadi tautan WhatsApp. Penerima langsung melihat surat atau ajakan, hash dibersihkan, ajakan masuk agenda, dan tautan rusak diabaikan.
  - Foto undangan buatan sendiri dibaca tesseract lokal (bahasa Indonesia) dalam beberapa detik. Hasilnya: jenis agenda, judul "Pernikahan Rina & Bagas", 12 Desember 2026 10.00, dan tempat Gedung Serbaguna Melati.
  - Dikte (SpeechRecognition palsu) menambah di akhir catatan. Di Tumpahkan pikiran, tiap jeda menjadi satu baris, sehingga terbaca 2 titipan. Tanpa dukungan, tombol mikrofon tersembunyi.
  - Detail agenda punya tautan Google Maps. Kartu akun menampilkan "Buka Google Password Manager". Peringatan kata sandi muncul lalu hilang.
  - Tanpa error JavaScript.
- Regresi diulang:
  - `telegram-e2e` 17/17.
  - `botsetup-e2e` 17/17.
  - `sync-e2e` 16/16.
  - Audit ukuran 12 viewport plus layar lipat tanpa temuan. Input file tersembunyi dikecualikan karena area ketuknya adalah label 44 px.

**Risiko tersisa:**
- OCR baru diuji pada gambar rapi; undangan asli bisa salah baca, jadi form selalu meminta Iqlima mengecek sebelum simpan.
- Dikte belum diuji di HP nyata, dan Safari iOS belum dicoba sama sekali.
- Isi surat lewat tautan WhatsApp terbaca oleh siapa pun yang memegang tautannya.

## Notifikasi walau web ditutup dan aplikasi Flutter menyusul web (28 November, malam)

- Server: 60 tes lulus. Termasuk 10 tes baru di `push.test.ts`:
  - Langganan push hanya untuk layanan push resmi. http, IP, domain tiruan, port lain, dan kunci salah ditolak. Browser yang sama berpindah pemilik tanpa ganda.
  - Pengingat agenda hanya ke perangkat pemiliknya, sekali per kejadian, juga saat dua putaran berjalan bersamaan.
  - Jadwal berubah atau sudah selesai sebelum kirim: dilewati.
  - Jam tenang: agenda ditunda sampai 06.00, jaga diri dilewati.
  - Jaga diri mengikuti pilihan, jendela 45 menit, sekali sehari. Jadwalnya sama persis dengan web.
  - Layanan push gagal: 503 dicoba lagi bertahap, 410/404 menghapus perangkat, berhenti setelah 5 kali.
  - Tombol notifikasi: selesai (rutinitas membuat jadwal berikutnya) dan tunda lewat token. Token palsu, kedaluwarsa, atau kejadian lama ditolak. Tanpa `X-Mimi` ditolak.
  - Kunci VAPID tetap sama setelah server dinyalakan ulang. Pesan benar-benar terenkripsi (aes128gcm).
  - Kode sambung HP: sekali pakai walau ditukar bersamaan, kedaluwarsa 10 menit, kode baru membatalkan yang lama, tebakan beruntun dibatasi, token baru hanya melihat data pemiliknya.
  - Upgrade database 1→5.
- Web unit: 44 lulus. Termasuk service worker (push tampil dengan tombol, tidak dobel saat web dilihat, tombol mengirim token) dan berkas acuan Flutter yang harus selalu sama dengan logika web.
- Uji browser `push-e2e` (Chrome headless, layanan push palsu, 390 dan 320 px): 25 pemeriksaan lulus di tiap ukuran.
  - Aktifkan dari Profil, server mencatat perangkat dan pilihan jaga diri, ubah jaga diri ikut terkirim, dan tes sampai.
  - Agenda yang dibuat di web terkirim lewat push dengan tag yang sama dengan notifikasi halaman, tidak terkirim ulang.
  - Service worker menampilkan push tes. Saat web sedang dilihat (fokus), push agenda tidak menggandakan. Saat pindah tab, notifikasi agenda tampil dengan tombol Selesai dan Tunda.
  - Tombol Selesai dari konteks service worker menandai agenda selesai, dan web ikut berubah setelah sinkron.
  - Akun kedua tidak menerima pengingat akun pertama.
  - Sambungkan aplikasi HP: Profil menampilkan alamat server dan kode, kode ditukar jadi sesi, dan tidak bisa dipakai dua kali.
  - Keluar mencabut langganan di browser dan di server.
  - Tanpa error JavaScript.
- Regresi diulang:
  - `partner-e2e` 49.
  - `telegram-e2e` 17.
  - `botsetup-e2e` 17.
  - `sync-e2e` 16.
  - `iqlima` 25.
  - `web` 22.
  - Audit ukuran layar tanpa temuan.
- Flutter: **belum dikompilasi di sini.** SDK Flutter tidak bisa diunduh di lingkungan ini (storage.googleapis.com dan unduhan GitHub diblokir).
  - Tes baru sudah ditulis: `iqlima_test.dart` (paritas dengan web lewat berkas acuan), `server_test.dart` (pemetaan titipan, sinkron dua arah, offline, sesi habis, dua HP bersamaan dengan server palsu), dan `teman_test.dart` (tumpahkan pikiran, detail dengan peta, lampiran, minta tolong, Profil, ulang tahun, kartu jaga diri).
  - Semuanya pertama kali dijalankan oleh GitHub Actions (`.github/workflows/ci.yml`).

**Risiko tersisa:**
- Push sungguhan ke Google/Mozilla/Apple belum dicoba dari server online; uji memakai layanan palsu dan enkripsi lokal.
- iPhone butuh Ruang Iqlima di Layar Utama untuk Web Push.
- Kode Dart, Kotlin, dan Swift yang baru bisa gagal kompilasi sampai Actions hijau.
- Flutter belum punya surat dan rencana berdua, baca undangan dari foto, dikte, dan pengelola sandi. (Sudah menyusul, lihat bagian 29 November.)

## Flutter lengkap, pilihan "cukup lewat Telegram", dan CI hijau (29 November)

Semua angka di bawah dari GitHub Actions run `46260530412` (commit `dd400f2`), Flutter 3.50.1 stable, Java 17.

- Server: 61 tes lulus. Tes baru di `push.test.ts` untuk pilihan "cukup lewat Telegram":
  - Pilihan aktif tapi Telegram belum tertaut: push tetap terkirim, supaya pengingat tidak hilang.
  - Telegram tertaut: push agenda dilewati.
  - Menyimpan pilihan jaga diri tidak menghapus pilihan ini.
  - Pilihan dimatikan: push jalan lagi.
- Web unit: 44 lulus. Berkas acuan Flutter sekarang juga memuat undangan, peringatan kata sandi, stiker, dan pengelola sandi. Ini sempat menemukan dua bug di web yang lalu diperbaiki di web dan Dart:
  - "Walimatul Khitan" terbaca sebagai pernikahan.
  - Kata "pinjam" dianggap PIN.
- Flutter, pertama kali benar-benar dikompilasi:
  - `flutter analyze`: tanpa error dan warning. Ada 13 info, semuanya pemberitahuan bahwa `package:flutter/material.dart` akan dipindah ke `material_ui` di Flutter 3.50. Belum perlu diubah.
  - `flutter test`: 33 lulus, di antaranya:
    - `berdua_test.dart`: surat dari Jundy, balas, rencana berdua masuk agenda, status pasangan. Pakai server palsu dan respons UTF-8 berisi emoji.
    - `teman_test.dart`: form titipan dengan foto undangan dan dikte (alat kamera dan mikrofon diganti versi palsu), kartu akun dengan peringatan kata sandi dan pilihan pengelola sandi.
    - `iqlima_test.dart`: paritas dengan web untuk undangan, kata sandi, stiker, dan pengelola sandi.
  - `flutter build apk --debug` berhasil setelah Android dinaikkan ke Gradle 9.5.0, AGP 9.3.1, Kotlin 2.4.20, Java 17 (sesuai template Flutter 3.50.1). Gradle 8.12 sebelumnya ditolak dengan pesan batas minimum 9.3.1.
  - `pubspec.lock` sekarang ter-commit. CI gagal kalau hasil `flutter pub get` berbeda dari yang ter-commit, dan mencetak isi barunya di log.
- Masalah yang ketemu di run-run sebelumnya dan sudah dibereskan:
  - Status router tersisa dari tes sebelumnya.
  - Tombol simpan di luar layar.
  - `http.Response` palsu tidak bisa memuat emoji. Aplikasi kini juga selalu membaca respons server sebagai UTF-8.
  - Pemanggilan `localeId` yang usang di `speech_to_text`.

**Belum teruji / risiko tersisa:**
- APK belum dipasang di HP sungguhan. Kamera, OCR ML Kit, dan dikte bahasa Indonesia baru diuji lewat alat palsu.
- Build iOS belum dijalankan (butuh macOS). Target iOS dinaikkan ke 15.0 untuk ML Kit; syarat iOS lain dari paket `google_mlkit_text_recognition` belum dicek di Xcode.
- Push sungguhan dari server online belum dicoba.

## Enam fitur web yang menyusul ke aplikasi HP (29 November, malam)

Angka dari GitHub Actions run `46266954177`, Flutter 3.50.1.

- Fitur baru di Flutter: rutinitas berulang, jam tenang, Cek sebelum keluar, Dinding bangga, Ruang lega, dan impor CSV kartu akun.
- Paritas dengan web (`iqlima_test.dart`, acuan dari `tool/make_fixtures.mjs`):
  - Rutinitas: harian, mingguan, bulanan, selesai lebih awal, jadwal lama yang terlewat, tanggal 31 di Februari lalu kembali ke 31 di Maret, tahun kabisat.
  - Dinding bangga: hitungan minggu mulai Senin 00.00, kemenangan sesudah "sekarang" tidak dihitung, tiga sorotan terakhir, empat tingkat pujian.
  - Ruang lega: enam perasaan dan balasannya sama persis.
  - CSV: BOM, CRLF, koma dan baris baru di dalam kutip, kutip ganda, judul kolom huruf besar, nama kosong diganti host URL, dobel dan kartu yang sudah ada dilewati, header salah, jumlah kolom salah, kutip rusak, file kosong, kolom kembar.
  - Jam tenang: rentang lewat tengah malam dan kapan selesai.
- Tes layar baru (`harian_test.dart`, 5 tes):
  - Cek sebelum keluar: centang semua, tambah barang, tersimpan per hari.
  - Dinding bangga: catat kemenangan kecil, ringkasan berubah.
  - Ruang lega: balasan sesuai perasaan, kalimat mengkhawatirkan memunculkan Healing119, tidak masuk titipan yang tersinkron.
  - Rutinitas: Sudah selesai membuat jadwal minggu depan dengan catatan yang sama, yang lama jadi riwayat, Dinding bangga mencatatnya; ubah jadi bulanan menyimpan tanggal aslinya.
  - Jam tenang: diatur di Profil; notifikasi agenda jam 23.00 ditahan ke 06.00 tanpa mengubah waktu agendanya; jaga diri 22.30 dilewati.
  - Impor CSV: kata sandi dan catatan di file tidak tersimpan, kartu yang sudah ada dilewati, kartu impor bisa diubah, CSV rusak ditolak.
- Diperbaiki sekalian: form akun gagal dibuka kalau cara masuknya di luar daftar (misalnya kartu impor dari web dengan "Belum diisi").
- Hasil: analisis tanpa error dan warning (15 info, semuanya pemberitahuan pemindahan `material.dart`), 43 tes Flutter lulus, APK debug terbangun. Server 61 dan web 44 tetap lulus.

**Belum teruji / risiko tersisa:**
- Pemilih file CSV di HP sungguhan (Android dan iOS) belum dicoba. Sebagian HP Android memberi tipe file aneh untuk CSV; filter sudah memasukkan `text/plain`, tapi bisa saja masih ada yang tidak muncul.
- Jam tenang di HP mengikuti jam HP, sedangkan server memakai zona waktu akun. Kalau Iqlima bepergian ke zona lain, keduanya bisa beda.
- Dengan akun tersambung, jam tenang bawaan server (22.00 sampai 06.00) ikut dipakai HP setelah Profil dibuka.

## Build iOS pertama (29 November, malam)

- CI punya job `ios` di macOS: `flutter build ios --debug --no-codesign` berhasil (run `46272688029`, "Built build/ios/iphoneos/Runner.app"). Kode Swift, plugin ML Kit, kamera, mikrofon, dan target iOS 15.0 terbukti bisa dikompilasi.
- Belum: tanda tangan Apple, pemasangan di iPhone, dan Web Push di Safari iPhone. Untuk memasang di iPhone Iqlima perlu akun Apple Developer atau Xcode di Mac dengan Apple ID.

## Unggah foto dan file dari web dan HP (29 November, malam)

Run Actions `46277010573`: server 63, web 44, Flutter 45 tes lulus, build Android dan iOS berhasil.

- Server (`telegram.test.ts`, 2 tes baru):
  - Belum menautkan Telegram: `409 telegram_unlinked`.
  - Tanpa sesi `401`. Lewat cookie tanpa `X-Mimi`: `403`. File kosong: `400`.
  - Foto terkirim ke obrolan pemilik sendiri, tanpa bunyi, dengan keterangan judul titipan. `file_id` tidak dikirim balik.
  - Nama file dibersihkan dari garis miring, kutip, dan baris baru.
  - HTML tetap jadi dokumen dan diunduh sebagai file.
  - Lampiran unggahan hanya bisa dibuka pemiliknya.
  - Bot diblokir `409`, Telegram gangguan `502`, dan tidak ada yang tersimpan.
  - Lebih dari 20 MB `413` tanpa menghubungi Telegram. Unggahan beruntun dibatasi `429`.
- Uji browser `upload-e2e` (Chrome headless, Telegram palsu, 390 dan 320 px): 13 pemeriksaan lulus di tiap ukuran.
  - Tombol tidak ada sebelum masuk.
  - Pesan jelas bila Telegram belum tertaut.
  - Foto dan PDF terpasang ke titipan, foto tampil lagi di detail.
  - Lebih dari 20 MB ditolak di browser.
  - Koleksi menghitung 2 lampiran. Tanpa error JavaScript.
- Flutter (`harian_test.dart`): pilih dari galeri, header dan isi permintaan benar, lampiran terpasang, pesan dari server ditampilkan, 20 MB ditolak di HP, tebakan tipe file.

**Belum teruji:** Telegram sungguhan (batas ukuran dan kompresi foto oleh Telegram), kamera dan pemilih file di HP nyata, unggahan lewat jaringan seluler yang lambat.

## Satu layar per halaman dan demo dihapus (30 November)

Run Actions `46385984693`: web dan server hijau, Flutter 45 tes lulus (analisis tanpa error atau warning), build Android dan iOS berhasil.

- Tinggi halaman web (Chrome headless, akun uji masuk):
  - 390×844: Hari Ini 844, Koleksi 844, Agenda 878, Profil 844 piksel.
  - 320 lebar: Hari Ini 844, Koleksi 844, Agenda 951 (kartu Rencana berdua), Profil 844.
  - Sebelumnya Hari Ini 2546 dan Profil 2671 piksel di 390.
- Lembar Hari Ini dan Profil (`sheets`, `profsheets`): semua lembar terbuka, tertutup lewat Escape, × dan ketuk luar, fokus kembali ke ubin atau menu, tanpa error JavaScript, di 320 dan 1280.
- Agenda > Atur pengingat membuka Profil > Pengingat dengan status push yang sama.
- Uji browser lama diperbarui untuk membuka lembar lebih dulu, lalu lulus di 390 dan 320: `push-e2e` 26/26, `partner-e2e` 50/50, `telegram-e2e`, `upload-e2e`, `botsetup-e2e`, `sync-e2e` tanpa FAIL.
- Flutter: uji Hari Ini (ubin Cek keluar, Bangga, Surat), Profil menu (enam menu, halaman Akun, Pengingat, Kontak, Pasangan) dan jam tenang diperbarui.
- Artefak demo publik "Ruang Iqlima · Demo" dihapus. Titipan contoh dan gambar nota/undangan contoh tidak ada lagi di web.

**Risiko tersisa:**
- Kartu jaga diri (toast) di ponsel bisa menutup sebagian ubin bawah sampai ditutup.
- Lembar Pengingat di 320 lebih tinggi dari layar (872 piksel) sehingga digulir di dalam lembar.
- Tata letak Flutter belum dicek di HP sungguhan; ukuran teks besar bisa memotong label ubin.

## Backup harian otomatis (30 November)

- `npm test` server: 69 lulus, 0 gagal. Tes baru: enkripsi (sandi benar/salah/file asing), backup harian ke Telegram lalu pulih dengan kepemilikan dua akun uji sama, batas 3 salinan setelah 5 hari, tanpa sandi tidak keluar server, Telegram gagal tetap menyimpan salinan lokal, jadwal 03.00 WIB.
- Latihan pulih memakai salinan uji 50 titipan: `npm run restore` dengan sandi salah keluar kode 1; dengan sandi benar keluar kode 0, `integrity_check ok`, 50/50 titipan.
- Server dinyalakan dengan database baru: langsung membuat salinan pertama (`data/backup/mimi-…sqlite`), log `sent: skipped` karena sandi belum diisi.
- Salinan sekarang satu file mandiri (journal DELETE), tanpa `-wal`/`-shm` yang tertinggal.

**Belum teruji:** kirim sungguhan ke Telegram dan pemulihan di server Ptero. Itu baru terbukti setelah `BACKUP_PASSPHRASE` diisi dan satu file `.mimibak` dipulihkan di salinan uji.

## Fitur khusus HP Android (30 November)

Run Actions `46436086645`: analisis tanpa error atau warning, Flutter 57 tes lulus, APK debug dan rilis (R8) jadi, iOS tanpa tanda tangan jadi.

- **Bagikan ke Titip Mimi** (`hp_test.dart`): judul dari subjek, tautan ("Tautan dari shopee.co.id"), atau baris pertama; teks panjang tetap utuh di isi. Kiriman native dibaca aman: pintasan asing dan kiriman kosong diabaikan. File dibagikan diunggah ke Telegram pemilik dengan caption judul titipan; Telegram belum tersambung dan file hilang dijelaskan.
- Native: maksimal 5 file, 20 MB per file, nama file dibersihkan, disalin ke cache di luar thread layar.
- **Tombol notifikasi:** Selesai menandai agenda selesai, Tunda menjadwalkan ulang 10 menit; id yang tidak ada diabaikan.
- **Pintasan ikon:** Titip catatan membuka form; isi Bagikan membuka form terisi; diproses sekali.
- **Kunci aplikasi:** terkunci saat dibuka, gagal tetap tertutup, berhasil membuka isi; ditinggal 10 detik tidak terkunci, 31 detik terkunci; tanpa kunci layar HP pengaturan ditolak; di luar Android pemilik tidak terkurung.

**Belum teruji di HP sungguhan:** lembar Bagikan dari WhatsApp/Shopee/galeri, tombol di notifikasi, menu pintasan, dan sidik jari. Uji di HP Iqlima sebelum dianggap selesai.

## Aksesibilitas untuk pemakai (30 November)

- **Aplikasi HP** (`aksesibilitas_test.dart`, run Actions di bawah): Hari Ini, Koleksi, Agenda, Profil di layar 360×780 dengan huruf 1×, 1,3× dan 2×. Diperiksa: tidak meluber, area sentuh minimal 48 dp (pedoman Android), tombol berlabel untuk pembaca layar, kontras teks. Semua 12 kombinasi lulus. Tes kontrol memastikan pemeriksa memang menangkap tombol 20 dp tanpa label dan teks pucat.
- **Web** (axe-core 4.14.1, aturan WCAG 2.0/2.1/2.2 A–AA dan praktik baik): empat halaman, 4 lembar Hari Ini, 6 lembar Profil, mode gelap, di 390 dan 1280 piksel: 0 pelanggaran. Beberapa butir "tak tentu" (kontras di atas gambar) perlu dilihat manusia.
- Sebelumnya sudah ada: navigasi keyboard dan fokus kembali di lembar web, mengikuti "kurangi animasi" di web dan HP.

**Belum:** uji dengan TalkBack sungguhan di HP Iqlima.

## Tampilan Mimi di HP, ikon, layar pembuka, tanpa emoji, Live Updates (1 Desember)

- Laporan dari HP Iqlima (Redmi, mode gelap): isi lembar bawah tertutup bilah navigasi, ikon masih bawaan Flutter, tanpa layar pembuka, tampilan polos. Diperbaiki:
  - Semua lembar lewat `showMimiSheet` (SafeArea bawah); bilah status/navigasi ikut warna aplikasi.
  - Ikon Mimi (biasa, bulat, adaptif), layar pembuka Android ≤11 dan 12+ (terang/gelap), ikon web dan manifest. Dicek di APK hp-62 dengan androguard.
  - Hari Ini mengikuti web: kartu taman, pintasan dan ubin bergambar Mimi.
- Audit aksesibilitas menangkap judul meluber 58 px di huruf 1,3×; diperbaiki. Tes audit kini mengembalikan penangkap galat sebelum expect (sebelumnya macet 10 menit). CI memberi batas 2 menit per tes.
- Tanpa emoji di aplikasi HP: stiker surat tampil sebagai gambar Mimi; `tanpa_emoji_test.dart` menjaga aturan ini. ♡ (hati teks) tetap dipakai.
- Live Updates: hitung mundur 30 menit sebelum agenda; Android <16 QPR1 tampil sebagai notifikasi diam. Belum dilihat di HP sungguhan.
- Run Actions 46594717192: Flutter 73 tes lulus.

## 1 Desember 2026: tombol Kembali dan layar pembuka

- Kembali di Hari Ini: tekan pertama memunculkan "Tekan Kembali sekali lagi untuk keluar ♡", tekan kedua dalam 2 detik keluar. Halaman lain pulang ke Hari Ini. Lembar yang terbuka ditutup dulu.
- Layar pembuka Mimi di dalam aplikasi (sekitar 1,1 detik + pudar 0,35 detik), warnanya sama dengan splash Android. Hanya menyala dari `main()`, jadi tes yang memakai `MimiApp()` tidak terpengaruh.
- Tes: `keluar_splash_test.dart`. Belum dicoba di HP sungguhan.

## 1 Desember 2026: kerapian semua menu

- CI kini memotret 47 layar (terang dan gelap: empat halaman, enam lembar Hari Ini, form Catatan/Agenda/Akun, detail, tujuh pengaturan Profil, layar pembuka) lewat `test/layar_test.dart`, diterbitkan ke rilis pra-terbit `foto-layar`.
- Diperbaiki dari foto: label isian menimpa kotak di atasnya (jarak seragam 14), hitungan huruf 0/100 selalu tampil (kini hanya saat hampir penuh), garis tebal ExpansionTile di To-Do, prioritas To-Do jadi chip, detail titipan berikon, pengaturan Profil dalam kartu, stiker daftar beralas warna jenis, judul Surat.
- Catatan foto: ♡ tampil kotak dan bayangan tampil garis hitam hanya karena aturan uji Flutter, bukan di HP.

## 3 Desember 2026: widget, ketik ala ngobrol, cari tulisan di foto, rapor

- Halaman Akun dan Pasangan dirapikan (kepala kartu dengan Mimi, status, tombol sejajar; bagian Undang pasangan dan Punya kode dari pasangan).
- Ketik ala ngobrol: `readQuick` membaca hari, tanggal, jam (1-6 dianggap sore, "malam" di kalimat), dan "di <tempat>" di akhir kalimat; form menampilkan saran dan tombol Pakai. Tes `ketik_ngobrol_test.dart`.
- Widget "Mimi hari ini" (Android): data dari `homeWidgetData`, keadaan kelewat/berikutnya/santai/istirahat dihitung di widget, alarm ringan saat agenda berikutnya tiba. Belum dicoba di peluncur HP sungguhan.
- Cari tulisan di foto: HP membaca foto lampiran (maks 4 per buka), teks disimpan di lampiran foto (maks 2000 huruf), dicari di HP, web, server. Tes server dan `fitur_baru_test.dart`.
- Rapor mingguan: Senin sampai Minggu, pita di Hari Ini Minggu siang sampai Senin, menu Profil, bagikan sebagai gambar lewat FileProvider `cache/bagikan`.
- Hasil: server 76 tes, Flutter 95 tes lulus; foto layar CI diperiksa.

## 3 Desember 2026: pengingat langganan dan kapsul waktu

- Kartu akun bisa ditandai langganan berbayar (tiap bulan atau tiap tahun, tanggal, harga). Detail akun di HP dan web menampilkan tanggal tagih berikutnya; Koleksi menampilkan jumlah langganan dan perkiraan biaya per bulan. HP mengingatkan pukul 09.00 tiga hari sebelum dan pada harinya.
- Surat ke pasangan bisa dijadikan kapsul waktu: penerima melihat amplop terkunci dengan tanggal buka, isinya baru dikirim server di tanggal itu pukul 07.00, lalu Telegram mengabari.
- Hasil: server 78 tes, web 46 tes lulus; tes Flutter `langganan_kapsul_test.dart` di CI.

## 5 Desember 2026: perangkat dan riwayat masuk

- Profil > Perangkat dan riwayat masuk: daftar HP dan browser yang sedang masuk (merek, model, Android, RAM, penyimpanan, layar, prosesor, versi aplikasi, IP disamarkan, terakhir aktif, lokasi saat masuk dengan tombol Lihat peta), tombol Keluarkan, Laporkan, dan Keluarkan semua perangkat lain.
- Riwayat masuk 180 hari dengan status Perangkat ini, Masih masuk, Sudah keluar, Dilaporkan; tombol Laporkan dan Hapus.
- Lokasi hanya sekali setelah masuk, didahului penjelasan dan tombol Izinkan atau Lewati. Telegram mengabari setiap masuk baru dan setiap laporan.
- Hasil: server 85 tes; Flutter `perangkat_test.dart` di CI.

## 5 Desember 2026: web menyusul

- Profil web punya lembar Perangkat dan riwayat masuk (sama dengan HP): Keluarkan, Laporkan, Hapus, Keluarkan semua yang lain, tautan peta. Setelah masuk Google, web menawarkan catat lokasi sekali (Izinkan atau Lewati), lalu mengirim data browser (nama, model bila Chrome memberi, versi, layar, jumlah inti prosesor).
- Form kartu akun di web bisa mengisi langganan berbayar (tiap bulan atau tahun, tanggal, bulan, harga).
- Dicek di Chrome sungguhan terhadap server uji: izin lokasi, daftar perangkat, Laporkan mengeluarkan sesi lain (401), form langganan tersimpan dan tampil di detail. Web 47 tes lulus.

## 5 Desember 2026: web sejajar dengan HP

- Ketik ala ngobrol di form titip web (`readQuick` di `iqlima.mjs`, kasus uji sama dengan `ketik_ngobrol_test.dart`), kartu saran dan tombol Pakai.
- Rapor mingguan di web: menu Profil, pita Hari Ini Minggu siang sampai Senin, Bagikan sebagai gambar (lembar bagikan bila browser bisa, selain itu diunduh), Tutup rapor minggu ini.
- Ringkasan langganan di Koleksi web (Semua atau Akun, tanpa pencarian).
- Pengingat tagihan dari server lewat Web Push dan Telegram, 09.00 H-3 dan hari H. Server 89 tes, web 50 tes.
- Dicek di Chrome terhadap server uji dengan jam dipalsukan ke Minggu 6 Desember 13.00: saran ngobrol terisi ke agenda, ringkasan "2 langganan · sekitar Rp 64.990 per bulan", pita rapor muncul lalu hilang setelah ditutup, gambar rapor terunduh. Tidak ada error JavaScript.

## 5 Desember 2026: web tanpa emoji

- Semua emoji di web (menu Profil, Agenda, form titip, surat, perangkat, panduan Telegram, kamar Mimi) diganti ikon garis atau gambar Mimi; pesan Telegram, push, dan caption backup dari server tanpa emoji. ♡ tetap boleh.
- Dicek di Chrome: teks halaman Hari Ini, Agenda, Profil, Koleksi, Tulis surat, form titip, panduan Telegram, dan kamar Mimi tidak berisi emoji. Web 51 tes, server 90 tes.

## 5 Desember 2026: gulir lembar web

- Lembar (dialog) web: batang gulir tipis tanpa panah, tidak menabrak sudut bulat; judul dan tombol tutup menempel di atas saat digulir; gulir tidak tembus ke halaman di belakang.
- Kartu perangkat web: Windows 11 terbaca benar (sebelumnya "Windows 19"), baris sistem tanpa versi tidak diulang, lokasi ditulis "-6.3666, 106.8342 · akurasi 92 m".
- Dicek di Chrome (1400 px dan 400 px): Perangkat, Telegram, Surat, To-Do, Dinding bangga.
- Perbaikan: lembar modal ikut tergulir bersama halaman (judul dan tombol tutup hilang ke atas layar) karena `position:relative` menimpa posisi tetap bawaan dialog modal. Sekarang `.day-sheet:modal` tetap di layar dan halaman di belakang tidak bisa digulir selama lembar terbuka. Dicek: halaman digulir 179 px, lembar tetap di atas 38 px; gulir halaman kembali normal setelah lembar ditutup.

## 5 Desember 2026: catatan harian sinkron web dan HP

- Dinding bangga, catatan lega, cek sebelum keluar, dan To-Do harian kini ikut sinkron (migrasi 9, `/v1/journal`). Rapor mingguan di web dan HP menghitung dari data yang sama.
- Pertama kali tersambung, isi lokal digabung dengan isi server (tidak ada yang tertimpa). Kemenangan yang dihapus di satu perangkat tidak muncul lagi dari perangkat lain.
- Hasil: server 93 tes (termasuk dua pemilik dan batas kunci), web 54 tes, Flutter `jurnal_test.dart` di CI.

## 6 Desember 2026: saluran pengingat tanpa dobel

- Pilihan "Pengingat agenda dan tagihan lewat": HP, browser, dan Telegram (bawaan) / HP dan browser saja / Telegram saja. Disimpan di akun (`via` di `/v1/push`), jadi pilihan dari web berlaku di HP pada sinkron berikutnya, dan sebaliknya.
- Telegram saja: push browser dan alarm HP diam untuk agenda dan tagihan selama Telegram tertaut. Telegram terputus berarti HP dan browser kembali mengingatkan. Jaga diri tetap lewat HP dan browser karena Telegram tidak mengirimnya (sebelumnya pilihan lama ikut membungkam jaga diri).
- HP dan browser saja: Telegram melewati agenda dan tagihan.
- Hasil: server 95 tes (termasuk dua pemilik, data lama `telegramFirst`, nilai asing), web 54 tes, Flutter `saluran_test.dart` di CI.
- Dicek di Chrome terhadap server uji dengan Telegram tiruan tertaut: pilihan muncul di Profil > Pengingat dan jam tenang (1400 px dan 400 px), memilih Telegram saja tersimpan di server, sesi lain akun yang sama langsung menampilkan pilihan itu. Tidak ada error JavaScript.
- Perbaikan tes: dua tes server (kabar laporkan perangkat, kapsul waktu) gagal bila dijalankan antara 22.00 dan 06.00 WIB karena jam tenang bawaan ikut menahan kabar Telegram. Tes kini mematikan jam tenang lebih dulu.
- Belum dicek di HP sungguhan: alarm agenda benar-benar berhenti setelah memilih Telegram saja.

## 7 Desember 2026: acara Luma masuk Agenda

- Profil > Acara Luma (web dan HP): tempel link kalender pribadi dari Luma sekali. Server mengecek tiap 30 menit, acara yang didaftar jadi Agenda lengkap dengan tempat dan link Luma. Pengingat: malam sebelumnya 19.00 dan 2 jam sebelum mulai, lewat saluran yang dipilih.
- Link disimpan hanya di server, tidak dikirim balik, tidak masuk log. Hanya domain Luma yang dibuka, termasuk saat dialihkan.
- Hasil: server 105 tes (dua pemilik, link ditolak, pengalihan ke luar Luma, perubahan jam, acara hilang, agenda dihapus tidak muncul lagi, Luma error, jadwal 30 menit, putuskan, jam pengingat), web 55 tes, Flutter `luma_test.dart` di CI.
- Dicek di Chrome terhadap server uji dengan Luma tiruan (1400 px dan 400 px): link halaman acara ditolak dengan pesan jelas, link kalender tersambung, kolom link dikosongkan, status tidak memuat link, dua acara muncul di Agenda. Tidak ada error JavaScript.
- Belum dicek: link pribadi Luma yang asli (bentuk feed-nya belum pernah dilihat langsung), dan notifikasi Luma di HP sungguhan.

## 7 Desember 2026: feed Luma asli dan daftar acara terbaca

- Link pribadi Iqlima dibaca lewat alat baca web (server uji tidak bisa menjangkau Luma). Formatnya: jam UTC berakhiran Z, baris terlipat, UID `evt-…@events.lu.ma`, tanpa properti URL (link Luma ada di deskripsi), tanpa VTIMEZONE, dan semua acara `STATUS:TENTATIVE`. Isinya tiga acara, semuanya sudah lewat (11 Nov, 27 Nov, 2 Des 2026).
- Akibatnya: label "belum pasti" dihapus (semua acara Luma bertanda TENTATIVE), dan Profil > Acara Luma kini menampilkan acara yang terbaca, termasuk yang lewat dalam 30 hari terakhir (bertanda "sudah lewat", tidak masuk Agenda). Dengan feed Iqlima sekarang, Agenda kosong dan daftar menampilkan tiga acara lewat.
- Tes server baru dengan feed berformat sama (isi fiktif). Server 106 tes, web 56 tes. Dicek di Chrome (1400 px dan 400 px) dengan feed tiruan berformat Luma asli: dua acara mendatang masuk Agenda, satu acara lewat hanya di daftar. Tidak ada error JavaScript.

## 7 Desember 2026: kalender tersambung dan pengingat Luma 28 jam

- Tombol "Impor kalender" di Agenda web diganti "Sambungkan kalender": Luma, Google Kalender, Outlook, Kalender Apple lewat link iCal, dengan panduan tiga langkah per penyedia. Penyedia dikenali sendiri dari link-nya. Impor file .ics sekali tetap ada di bawah. Profil web dan HP: menu "Kalender tersambung".
- Pengingat acara Luma: 28 jam, 24 jam, 6 jam, 2 jam, 30 menit sebelum mulai. Yang jatuh di jam tenang dilewati, jadi 3 sampai 5 kali. Acara kalender lain tetap sekali pas jamnya.
- Hasil: server 108 tes (acara berulang Google dengan pengecualian dan zona Windows, dua penyedia dengan acara sama, batas 5 kalender, migrasi 12 dari data Luma lama, jam pengingat dan kalimatnya, push melewati jam tenang), web 57 tes, Flutter `luma_test.dart` di CI.
- Dicek di Chrome (1400 px dan 400 px) terhadap server uji dengan Luma dan Google tiruan: dua kalender tersambung, panduan Google tampil, daftar tidak memuat link, acara Luma dan kuliah mingguan muncul di Agenda. Tidak ada error JavaScript.
- Belum dicek dengan link Google, Outlook, dan Apple yang asli, dan notifikasi berseri di HP sungguhan.

## 7 Desember 2026: sampul acara Luma

- Dari web live (screenshot pengguna): acara Luma Iqlima sudah masuk Agenda dengan jam yang sama dengan luma.com, tapi tanpa gambar, dan judul panjang terpotong di tengah kata.
- Sekarang: sampul acara diambil sekali dari halaman acaranya dan tampil kecil di kanan judul Agenda (web dan HP) serta lebih besar di detail. Judul panjang dipotong di batas kata dengan elipsis, judul lengkap ada di catatan. Acara dari Google, Outlook, dan Apple tidak lagi punya tombol "Kirim ke Google Kalender".
- Hasil: server 110 tes (sampul diambil sekali, tidak menulis ulang agenda di putaran berikutnya, hanya CDN Luma, judul panjang), web 57 tes, Flutter `luma_test.dart` di CI. Dicek di Chrome (1400 px dan 400 px) dengan CDN Luma dicegat: dua sampul tampil di Agenda dan di detail, tidak ada error JavaScript.
- Belum dicek dengan halaman acara Luma yang asli dari server live.

## 7 Desember 2026: acara kalender lebih cepat masuk

- Laporan pengguna: acara Luma baru muncul setelah menekan Cek sekarang. Penyebab: server hanya mengambil tiap 30 menit.
- Sekarang: Luma diambil di latar tiap 5 menit, kalender lain tiap 15 menit. Selama web atau aplikasi HP terbuka, sebelum tiap sinkron (tiap menit dan saat dibuka kembali) server diminta mengecek kalender yang terakhir dicek lebih dari 2 menit lalu, jadi acara baru masuk dalam 1 sampai 3 menit tanpa tombol.
- Luma tidak punya pemberitahuan langsung untuk peserta, jadi "seketika" tidak mungkin; batasnya sekitar 2 menit saat dibuka dan 5 menit saat ditutup.
- Hasil: server 111 tes (jadwal 5 dan 15 menit, refresh-stale untuk pemilik sendiri saja, batas 2 menit).

## 7 Desember 2026: layar aman saat Kunci aplikasi menyala

- Kunci aplikasi menyala (Profil > Kunci aplikasi): Android memasang FLAG_SECURE, jadi screenshot dan rekaman layar ditolak dan cuplikan di daftar aplikasi terbuka kosong. Kunci mati: screenshot boleh lagi.
- Dipasang dua kali: di `MainActivity.onCreate` dari prefs (sebelum layar pertama) dan dari Flutter saat `LockGate` mulai serta saat sakelar diubah.
- Hasil: Flutter `hp_test.dart` (layar aman ikut kunci saat dibuka, menyala dan mati bersama sakelar) di CI.
- Belum dicek di HP sungguhan: screenshot ditolak dan cuplikan daftar aplikasi kosong. iOS tidak terdampak (Kunci aplikasi hanya Android).

## 7 Desember 2026: Kunci web

- Profil > Kunci web: menyalakan meminta sidik jari, wajah, Windows Hello, atau PIN perangkat (WebAuthn, autentikator bawaan, verifikasi pengguna wajib). Setelah itu web menampilkan layar "Ruang Iqlima terkunci" setiap dibuka dan setelah tab ditinggal 5 menit. Isi halaman disembunyikan sejak sebelum tergambar (skrip kecil di head).
- Mematikan juga butuh verifikasi. Jalan keluar bila tidak bisa membuka: "Keluar dari akun di browser ini" (sesi diakhiri, data web di browser itu dihapus kecuali tema, lalu masuk lagi dengan Google).
- Kunci hanya di browser itu dan tidak memakai server: ini kunci pintu untuk orang yang meminjam perangkat, sama seperti Kunci aplikasi di HP, bukan enkripsi.
- Hasil: web 61 tes (bendera verifikasi pengguna, base64url, kunci ulang 5 menit, data kunci rusak, hapus data). Dicek di Chrome dengan autentikator virtual (1400 px dan 400 px): nyalakan, buka ulang gagal verifikasi tetap terkunci dan isi tersembunyi, berhasil membuka, mematikan tanpa verifikasi ditolak, keluar dari layar kunci mengakhiri sesi (401) dan menghapus kunci. Tidak ada error JavaScript.
- Belum dicek dengan Windows Hello atau sidik jari HP sungguhan, dan di Safari.

## 8 Desember 2026: pembaca kalender tahan kalender besar

- Isi kalender tersambung sekarang dibaca di worker terpisah dengan batas waktu 20 detik dan memori sekitar 160 MB, satu per satu. Kalender yang melewati batas hanya ditandai "terlalu besar atau rumit" di daftarnya; agenda yang sudah ada tetap, server tetap melayani, kalender lain tetap jalan.
- Batas memori dijaga dua lapis: pengawas yang membaca heap worker tiap 100 ms (berhenti di 160 MB) dan `resourceLimits` V8 64 MB di atasnya sebagai cadangan (paling kecil 64 MB; CI membuktikan batas 1 MB membuat V8 gagal menyiapkan worker dan menjatuhkan seluruh proses dengan SIGTRAP), karena `NODE_OPTIONS=--max-old-space-size` menimpa `resourceLimits` (terbukti di sandbox: dengan flag itu worker tumbuh sampai 6 GB dan dimatikan sistem; tanpa flag worker berhenti dengan `ERR_WORKER_OUT_OF_MEMORY`).
- Acara berulang harian yang dimulai bertahun-tahun lalu sekarang tetap sampai ke minggu ini (dulu berhenti setelah 5000 kejadian pertama, jadi acara harian sejak sebelum 2013 tidak pernah muncul). Kejadian di luar 30 hari lalu sampai 60 hari ke depan hanya dihitung, tidak dirinci.
- Batas per kalender: 3000 acara, 400.000 langkah acara berulang. Pengecualian acara berulang dikelompokkan per UID sekali jalan.
- Hasil: server 113 tes, termasuk worker sama hasilnya dengan pembaca langsung, acara harian sejak 2005, batas 3000 acara, kalender 7 MB dengan batas memori kecil (ditandai `too_heavy`, agenda lama tetap, `GET /v1/calendars` menjawab selagi dibaca), batas waktu saat sambung (400 `feed_too_heavy`, link tidak dikirim balik), lalu pulih saat batas normal.
- Diukur di sandbox: feed 9,9 MB (19.000 acara) dibaca dalam sekitar 5 detik dengan puncak heap worker sekitar 68 MB; selama itu event loop server tetap berdetak tiap 10 ms.


## 17 Desember 2026: perbaikan bug mode Telegram dan tanda hapus

- **Bot Telegram dari environment.** Dulu `TELEGRAM_BOT_TOKEN` saja sudah memilih webhook. Tanpa `PUBLIC_URL` https, server mencoba `setWebhook` ke `/v1/telegram/webhook` tanpa domain, gagal, dan bot diam tanpa menerima pesan. Sekarang `TELEGRAM_MODE` yang diisi selalu dipakai; bila kosong, webhook hanya saat `PUBLIC_URL` https, selain itu polling. Server juga memberi peringatan saat `TELEGRAM_MODE=webhook` tanpa `PUBLIC_URL` https. Tes dan server e2e yang sengaja memakai webhook kini menulis `TELEGRAM_MODE: 'webhook'`.
- **Tanda hapus di batch penuh.** Sinkron web hanya mengulang putaran bila masih ada titipan tertunda. Bila satu batch berisi 500 titipan, tanda hapus di belakangnya menunggu sinkron berikutnya. Kini putaran diulang juga bila tanda hapus masih ada. Di pemakaian biasa dampaknya hanya terlambat, karena sinkron dipicu lagi saat tab aktif atau dialog ditutup.
- Hasil: server 114 lulus (tes baru: aturan mode Telegram), web 61 lulus, `npm run build` bersih. Chrome headless 390 px dengan server e2e: 72 tombol di empat menu diklik sebagai tamu dan sebagai akun tanpa error JavaScript; simpan, cari, muat ulang, pindahkan ke akun, sinkron ke perangkat kedua, dan akun kedua tidak melihat titipan akun pertama. Skenario 500 titipan plus satu tanda hapus berakhir dengan 500 titipan dan satu hapus di server, tanpa tanda tertunda.
- Belum teruji: bot dari environment di server online dengan mode polling.

### 17 Desember 2026 | Regresi sinkronisasi dan kartu akun

- Lokal, Node 24.24.0, TZ Asia/Jakarta. Build Astro berhasil. Semua 69 tes web lulus, termasuk delapan kasus baru di tests/sync-regression.test.mjs dengan data fiktif dan respons API simulasi.
- Chromium headless lokal, build dist. tests/browser/planner.html lulus pada 320, 360, 390, 768, dan 1280 piksel dalam tema terang dan gelap. tests/browser/components.html lulus untuk To-Do, kartu akun (termasuk hapus setelah mencatat ganti sandi), CSV dan kalender. Jalankan hanya di origin pengujian kosong.
- Ruang web pertama mempertahankan kunci lama. Setelah keluar, data lokal pemilik disimpan terpisah dan muncul lagi ketika masuk dengan akun yang sama. Data tamu yang dibuat ketika akun sudah punya ruang tetap di ruang tamu. Pemisahan ruang dalam satu browser tidak mengenkripsi penyimpanan. Data lama yang sudah tercampur sebelum pembaruan tidak dapat dipilah otomatis.
- Flutter memiliki tes 501 tanda hapus di mobile/test/server_test.dart. SDK Flutter tidak tersedia di mesin lokal. Verifikasi melalui CI serta dua perangkat uji sebelum rilis.
- Belum diuji dengan akun Google asli, Telegram produksi, Pterodactyl, atau HP Iqlima. Uji keluar saat offline, masuk akun kedua, kembali ke akun pertama, lalu cocokkan antrean, jurnal, dan isi server. Jangan hapus penyimpanan browser yang masih berisi perubahan lokal.
- Chromium lokal dengan Google dan API fiktif. Urutan A, keluar, B, keluar, A menghasilkan pasangan cursor dan jumlah perubahan (40, 1), (0, 0), (40, 1). Titipan A tidak terlihat di Koleksi B dan kembali di A. Daftar Cek keluar bawaan tidak disimpan sebelum dipakai agar akun baru tanpa data tidak mendapat tawaran migrasi.

### 17 Desember 2026 | Ekspresi Kamar Mimi
Build Astro dan 72 tes web lulus. Tiga tes baru memeriksa pegas pada interval 30/60/120 Hz, gerak mata sebelum kepala dan prioritas benang, serta pelepasan elusan dan pengurangan gerakan. Chromium lokal dengan SwiftShader pada 390 × 780 menampilkan scene WebGL dan terus merender selama Elus, Cilukba, Tos, Mandi, Ngobrol, Main dan Makan. Belum mengukur FPS di HP fisik. Cek juga gerakan saat disentuh pada layar HP Iqlima sebelum menyimpulkan kualitas perangkat.

### 17 Desember 2026 | Respons sentuhan Kamar Mimi
Build Astro dan 75 tes web lulus. Chromium lokal dengan WebGL SwiftShader 390 × 780 dan emulasi sentuh mengenali telinga, dagu, pipi, ubun-ubun dan hidung. Seret mouse dari pipi kiri ke kanan mengubah arah respons. Menangkap benang tetap mengaktifkan stalk tanpa elusan. Tidak ada galat halaman saat pengujian. Respons kursor cepat diuji dengan simulasi waktu. Rasa gerak dan latensi pada HP fisik masih perlu diuji.

### 18 Desember 2026 | Kamar Mimi lintas perangkat
- Build Astro, 79 tes web dan 115 tes server lulus. Migrasi SQLite 14 menambah riwayat permainan dan akses khusus kamar. Cadangkan database sebelum pembaruan, lalu perbarui server dan dist bersamaan dengan klien HP.
- Chromium dengan backend lokal, kredensial fiktif dan dua konteks terpisah. Web dengan fallback dan sesi game aplikasi dengan WebGL SwiftShader. Satu hati dari web, satu ketika offline, satu dari sesi HP tanpa cookie. Setelah online dan reload keduanya tiga hati. Akun kedua nol. Uji dua WebGL software bersamaan sebelumnya melampaui batas waktu. Belum ada uji HP fisik.
- Aplikasi membuka halaman HTTPS di dalam aplikasi dengan tiket sekali pakai 60 detik. Akses khusus game berlaku dua jam dan mengikuti pencabutan sesi. Buka kembali dari aplikasi untuk memperbaruinya. Koneksi diperlukan saat membuka kamar. Perubahan offline masuk antrean browser per pemilik. Kamar memeriksa pembaruan setiap 20 detik saat terlihat, saat online dan setelah interaksi.
- Riwayat server berupa peristiwa per akun, tanpa teks obrolan. Panel Hari-hari Mimi menampilkan 20 interaksi terakhir. Tema dan suara khusus kamar. Mood mengikuti progres serta waktu lokal. Progres lama browser digabung atas pilihan pengguna dengan mengambil hati tertinggi dan data perawatan terbaru. Data lama tetap pada browser asal.
- Uji di Android dan iPhone dengan dua akun uji sebelum distribusi lebih lanjut. Periksa tutup dan buka kembali saat offline, audio, tombol kembali dan penyimpanan WebView. Website produksi belum diverifikasi.

### 18 Desember 2026 · Pekan dan tampilan pribadi
- Chromium headless lokal, lebar 320, 360, 390, 768 dan 1280 px. Lulus uji navigasi, tujuh tanggal, pratinjau kosong, pencarian dan reset agenda. Uji komponen To-Do, akun dan kalender lulus.
- Node 24, TZ Asia/Jakarta. 80 tes web dan 116 tes server lulus. Termasuk pergantian tema dua arah dengan penyimpanan simulasi dan validasi API memakai basis data sementara. Build Astro dan TypeScript server lulus.
- Periksa manual di Android dan iOS dengan akun uji yang sama. Ganti tema di web, sinkronkan HP, ubah kembali dari HP dan periksa web. Coba agenda lintas bulan, font besar dan peralihan cahaya sore di Kamar Mimi.
- WebGL dinonaktifkan dalam uji browser ini. Perangkat fisik, pemulihan cadangan produksi, akun Google nyata dan rilis toko belum diuji.
- Uji tambahan dengan WebGL SwiftShader di Chromium 390 × 844, zona waktu UTC. Render siang pukul 12 dan malam pukul 22 memperlihatkan perbedaan cahaya serta latar. Ketukan Elus Mimi sempat melewati batas 5 detik pada perender perangkat lunak. Performa sentuhan perangkat fisik belum terukur.
- Chromium 320 px dengan agenda simulasi Kelas seni. Pertanyaan ketik “Mimi, ada apa besok?” menampilkan satu agenda pukul 11.00 sesuai pratinjau hari kedua. Pengenalan suara langsung belum diuji.

### 18 Desember 2026 · Elusan di Kamar Mimi
- Node 24, TZ Asia/Jakarta, 82 tes web lulus. Termasuk pergantian tumpuan kaki, gerakan dikurangi dan elusan setelah tidur atau berlari.
- Chromium WebGL SwiftShader, 390 × 844, tombol Elus Mimi dipicu berulang. Sampel posisi Y kedua kaki beralih dari 0,215 dan 0,151 ke 0,143 dan 0,256. WebGL aktif tanpa tampilan cadangan.
- Lebar 320, 360, 390, 768 dan 1280 px. Tidak ada luapan horizontal pada halaman atau empat tombol kegiatan. Belum mengukur latensi sentuhan di HP fisik atau memeriksa tampilan produksi.

### 18 Desember 2026 · Bulu dan tumpuan Mimi
- Chromium WebGL SwiftShader pada 480 × 940, skala 1,5. Tampilan cadangan tidak aktif. Dibandingkan dengan hp-149, terlihat tekstur bulu, bantalan menghadap lantai saat duduk dan bayangan kontak di bawah kaki.
- Build Astro dan 82 tes web lulus. Berkas adegan di public dan dist identik. Perbandingan visual lokal belum mengukur FPS perangkat fisik maupun memastikan deployment produksi.

### 18 Desember 2026 · Model anak kucing dan rig kaki depan
- Build Astro dan 84 tes web lulus (Node 24, TZ Asia/Jakarta). Tes baru membaca GLB, membandingkan geometri dengan model cadangan, lalu memeriksa 21 posisi pada masing-masing kaki dari duduk sampai tos.
- Chromium dengan WebGL SwiftShader pada 480 × 940. Perbandingan depan dengan hp-151, lalu sudut tiga perempat lewat mode debug. Klik mouse di telinga, pipi, hidung dan dagu memicu respons yang sesuai. Saat permintaan GLB sengaja diblokir, kedua kaki dan render 3D tetap tersedia.
- Pada 400 × 850, langkah animasi dikendalikan untuk memeriksa pose elus, tos dan lompatan benang. Perbaikan orientasi sumbu kaki menghilangkan warna gelap ketika pergelangan melampaui bahu.
- Belum diukur pada GPU HP fisik atau dipastikan aktif di situs produksi.

### 18 Desember 2026 · Gerak empat kaki dan istirahat Mimi
- Build Astro dan 92 tes web lulus dengan TZ Asia/Jakarta. Delapan tes gerak mencakup tumpuan kaki, langkah pada simulasi 30, 60 dan 120 fps, pergantian pose, gerak tulang kaki belakang, pergantian arah, naik sofa, tidur, bangun dan interupsi saat makan.
- Chromium lokal dengan WebGL SwiftShader. Panel Main > Ajak Mimi bergerak memuat 13 pilihan tanpa luapan horizontal di lebar 320, 360, 390, 768 dan 1280 piksel. Mimi berjalan menuju mangkuk, berhenti saat disuapi dan bangun dari tidur miring saat diklik.
- Periksa visual dari render WebGL dengan langkah waktu 50 ms. Ulangi di perangkat fisik untuk menilai kelancaran, elusan sambil bergerak dan respons sentuh. Rekaman lokal tidak mengukur performa perangkat atau membuktikan deployment produksi.

### 18 Desember 2026 · Mimi V2
- Build Astro dan 97 tes web lulus dengan Node 24, TZ Asia/Jakarta. Tes mencakup model GLB dan cadangannya, pergerakan rahang, bobot kulit, ruas ekor, posisi leher serta lutut dan tumit belakang. Saat menggaruk telinga, sumbu tulang mengikuti arah telapak supaya bagian dalam kaki tidak terlihat.
- Pemeriksaan visual lokal memakai Chromium dan WebGL SwiftShader. Bandingkan model dari hp-155 dengan bentuk baru saat duduk dan berjalan. Periksa juga telapak yang terangkat saat garuk telinga. Waktu render dikendalikan untuk melihat perubahan pose, bukan tolok ukur FPS perangkat.
- Saat publikasi, perbarui HTML, skrip dan GLB bersama-sama. Uji lagi kelancaran WebView serta area sentuh pada HP fisik.

### 18 Desember 2026 · Gerak dan suara Kamar Mimi
- Build Astro dan 103 tes web lulus. Cakupan baru meliputi tiga ketukan kunyah pada beberapa laju frame simulasi, penolakan suapan ganda, transisi dari mengendus, kibasan setelah busa terakhir, tombol senyap dan tangkapan benang.
- Chromium lokal dengan WebGL SwiftShader. Seret ikan ke mulut, periksa tombol saat mengunyah, lalu ganti mode dan usap gelembung. Uji tombol untuk tiga suapan, enam usapan, lempar benang, elus dan tos. Web Audio juga diuji dengan konteks audio luring pada 44,1 kHz.
- Ulangi di HP dengan speaker dan headset. Pastikan suara berhenti saat Kamar Mimi disembunyikan. Ukur kelancaran di perangkat asli dengan mode hemat baterai.

### Kamar Mimi dengan WebGPU

- Jalankan `npm ci`, `npm run build` dan `TZ=Asia/Jakarta node --test tests/*.test.mjs`. Uji pijakan memeriksa posisi dunia ketika tubuh bergeser, pelepasan telapak dan panjang ruas siku. Uji GLB membandingkan hasil dekompresi dengan model lokal.
- Pasang Chromium dengan `npx playwright install chromium` atau arahkan `CHROMIUM_PATH` ke Chromium yang tersedia. Jalankan `npm run test:game` di perangkat dengan WebGPU. Untuk simulasi perangkat lunak di Linux gunakan `MIMI_SWIFTSHADER=1 npm run test:game`.
- Periksa mode tidur, bangun lewat sentuhan, suapan dan busa. Simulasikan kehilangan perangkat GPU ketika masih ada lima gelembung, lalu pastikan WebGL2 tetap bisa melanjutkan. Ulangi dengan WebGL2 sejak awal dan unduhan GLB diblokir.
- Di HP fisik, buka Kamar Mimi dari aplikasi dan browser. Periksa respons jari, perpindahan orientasi dan kelancaran ketika aktif kembali. Hasil SwiftShader tidak mengukur FPS atau suhu HP.

### Transisi gerak Mimi

- Jalankan `node --test tests/mimi-posture.test.mjs tests/mimi-ik.test.mjs` untuk memeriksa akselerasi, kecepatan putar, telapak saat menyentuh lantai, napas dan perpindahan pose pada beberapa laju frame.
- Di Kamar Mimi, buka **Main > Ajak Mimi bergerak**. Pilih Jalan, Lari, Duduk, Menggeliat, Tengkurap dan Tidur melingkar. Periksa pengereman di dua ujung, jeda antara arah pandang dan arah badan, serta posisi wajah di tepi layar. Saat berlari, beralihlah ke makan lalu mandi untuk melihat apakah Mimi berjalan dari posisi sebelumnya.
- Jalankan juga dengan `?renderer=webgl` dan dengan opsi kurangi gerakan. Rekaman dengan waktu simulasi tetap membantu membandingkan animasi, tetapi tidak mengukur kemampuan GPU pada perangkat fisik.

### Teras mawar dan pendaratan

- Jalankan `node --test tests/mimi-garden.test.mjs` untuk memeriksa posisi saat lompatan dibatalkan, satu kali kontak dengan lantai, hadiah tangkapan, perubahan langkah, gerak tidur dan batas teras.
- Di **Main**, pilih **Terjang** lalu segera pilih **Makan** atau **Mandi** saat kaki Mimi terangkat. Ulangi sesudah benang tertangkap. Pastikan Mimi menyelesaikan lintasannya, menekuk kaki dan kembali tegak. Mengganti menu dua kali tidak boleh mengulangi hadiah.
- Pada **Jelajah**, ketuk lantai di depan dan di belakang Mimi. Ubah tujuan di tengah jalan. Fokuskan kanvas lalu uji keempat panah. Tekan **Ajak berkeliling** tiga kali, setiap kali setelah tiba. Periksa reaksi di mawar, kupu-kupu dekat lentera, dan karpet. Elus Mimi untuk menghentikan perjalanan. Saat kembali ke **Main** dari tepi teras, langsung lempar benang dan periksa posisi awal.
- Setelah `npm run build`, jalankan `npm run test:game`. Pengujian peramban memeriksa pendaratan lintas menu, tur, panah dan ketukan layar di WebGPU dan WebGL2. Menu Jelajah hanya tersedia dalam mode 3D.

### Rumah Mimi

- Jalankan `node --test tests/mimi-house.test.mjs` untuk memeriksa aset, urutan tur dan pembatalan lompatan pada 30, 60 dan 120 langkah simulasi per detik. Ulangi `npm run test:game` setelah build.
- Buka **Jelajah**, pilih **Kamar tidur**, lalu ketuk menara dan kasur bergantian. Coba juga tombol di bawah petunjuk. Pindah ke dapur saat Mimi berada di udara. Periksa kedua pijakan, pendaratan dan kamera.
- Pilih **Suapi Mimi** dari dapur dan **Mandikan Mimi** dari kamar mandi. Periksa bahwa suapan atau busa yang sudah hilang tetap tercatat saat model terlambat dimuat. Putuskan akses ke salah satu GLB dan coba lagi setelah tersambung.
- Di **Taman sakura**, ketuk lantai, ikuti kupu-kupu dan arahkan Mimi ke jembatan. Biarkan Mimi di lantai tanpa masukan selama sekitar 21 detik. Tur spontan menunggu sampai aktivitas selesai dan tidak aktif saat opsi kurangi gerakan menyala.
- Bandingkan waktu buka dan kinerja di Chromium dengan `node tests/browser/mimi-rooms.mjs`. Di perangkat fisik, buka **Uji kelancaran animasi**, lalu **Mulai pengukuran**. Gerakkan Mimi selama 15 detik tanpa menyembunyikan tab. Catat model perangkat, mode hemat daya, peramban atau WebView, renderer, FPS dan persentil ke-95 durasi frame. Angka ini mengukur interval callback animasi yang terlihat, bukan waktu GPU murni.

### Berendam, makan dan bermain di luar

- Ketuk bak dari **Jelajah > Kamar mandi**. Periksa awalan, lompatan, batas permukaan air, gerakan bebek dan riak saat menekan **Main air**. Pilih **Mandikan Mimi** saat masih berendam. Hilangkan busa sekali lewat usapan dan sekali lewat tombol. Keluar dari bak, lalu pilih ruangan lain saat Mimi masih melompat.
- Ketuk mangkuk dari **Dapur**. Batalkan sebelum Mimi sampai dan pastikan jumlah suapan tetap. Ulangi hingga porsi berkurang, lanjutkan lewat **Suapi Mimi**. Kedua cara berbagi batas tiga suapan per 30 menit. Periksa reaksi ketika kenyang.
- Ketuk kedua pohon **Taman sakura** bergantian. Pastikan Mimi mengitari batang dari depan ke belakang dan kembali ke jalur depan. Pindah ruangan saat Mimi berada di belakang batang. Pastikan tujuan terakhir berlaku dan tidak ada tambahan hitungan putaran untuk rute yang dibatalkan.
- Di taman dan teras, ketuk kupu-kupu atau pilih **Kejar kupu-kupu** tiga kali. Hati bertambah satu kali setelah lompatan ketiga selesai. Coba **Main benang**, kibaskan dengan tangan, lalu **Kembali ke Jelajah** di lokasi yang sama. Ulangi dengan opsi kurangi gerakan dan renderer WebGL.
