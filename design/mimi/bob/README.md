# Rumah Mimi

Teras dibuat saat berjalan di game. Lima lokasi lain dimuat sesuai kebutuhan dari GLB. Sumber Pipe memakai meter, sumbu Z ke atas dan lantai pada Z = 0,093. Bak mandi memiliki grup warna tersendiri agar posisi bak, air dan bebek bisa berubah bersama. Pijakan menara dan permukaan tempat tidur mengikuti koordinat di `public/mimi-garden.js`.

| Lokasi | ID | Bagian tertutup | Segitiga | Mesh | Byte GLB |
| --- | --- | ---: | ---: | ---: | ---: |
| Sudut baca | reading | 179 | 9.140 | 13 | 177.740 |
| Kamar tidur | bedroom | 102 | 6.300 | 14 | 123.324 |
| Dapur | kitchen | 131 | 8.232 | 16 | 140.624 |
| Kamar mandi | bath | 156 | 7.192 | 21 | 149.180 |
| Taman sakura | sakura | 263 | 9.020 | 18 | 240.040 |

## Membuat ulang aset

Jalankan dari akar proyek setelah `npm ci`. Pilih salah satu perintah sesuai alat yang tersedia.

```sh
# Bob, format perintah mengikuti kode sumber 67fc08d
BOB=/path/to/bob node design/mimi/bob/build.mjs bob all

# Jalur yang diuji untuk aset di repositori
SCULTA=/path/to/sculta node design/mimi/bob/build.mjs sculta all

# Pilih Bob jika tersedia dan ekspor satu lokasi
node design/mimi/bob/build.mjs auto sakura
```

[Bob](https://github.com/Bndrwe/bob/tree/67fc08dda2d29a46d517b280c741645b4ab4e802) membutuhkan kompiler Rattle dan Bazel untuk dibangun. Jalur Bob belum dijalankan di lingkungan pengembangan ini. GLB yang disertakan dibuat dengan [Sculta 0.4.7](https://github.com/wrong-nebula/sculta/releases/tag/v0.4.7) dari sumber Pipe yang sama. Pembacaan warna sRGB Sculta dikoreksi pada tahap ekspor. Periksa kembali warna, bentuk dan jumlah segitiga saat mengganti alat.

Mode `auto` memilih Sculta hanya jika perintah Bob tidak ditemukan. Kegagalan ekspor atau validasi Bob menghentikan proses. Mode `bob` mewajibkan Bob. Opsi `all` memproses kelima lokasi berurutan. Setiap GLB diganti setelah lolos validasi masing-masing.

Nama bagian `tub_*` menandai bak, sedangkan `trunk_*`, `branch_*`, `blossoms_*` dan `crown_*` menandai bagian pohon yang bisa diketuk. Jika batang dipindah, sesuaikan `sakuraTree` dan periksa putaran kiri dan kanan.

Skrip memeriksa laporan tiap bagian, menggabungkan geometri menurut warna dan memadatkan GLB dengan meshoptimizer. Batas per lokasi adalah 20.000 segitiga, 24 mesh dan 240 KiB. Setelah mengganti aset, perbarui versi URL di pemuat dan jalankan langkah berikut.

```sh
npm run build
node --test tests/*.test.mjs
npm run test:game
node tests/browser/mimi-rooms.mjs
```

Sertakan perubahan `dist/` saat merilis. Build web biasa menggunakan GLB yang sudah ada sehingga server dan HP tidak perlu memasang alat pemodelan.

## Pemeriksaan

- Di **Jelajah**, pilih **Sudut baca**. Ketuk lantai, lalu pilih **Ajak berkeliling** tiga kali setelah Mimi berhenti di tiap tujuan. Amati saat ia mengendus kelopak, merapikan bulu di dekat sofa, lalu tidur di karpet.
- Coba pindah ke Makan sambil memuat ruangan. Hasil unduhan yang terlambat tidak boleh mengubah menu. Jika unduhan gagal, teras tetap tersedia dan tombol bisa dicoba lagi.
- Untuk pengujian Chromium berbasis perangkat lunak, setel `MIMI_SWIFTSHADER=1` dan `CHROMIUM_PATH` bila diperlukan. Skrip pembanding mengukur enam lokasi dan kunjungan ulang ke teras serta sudut baca pada viewport 390 × 844. Waktu buka meliputi pergantian lokasi hingga frame berikutnya, dengan server lokal. Angka heap hanya mencakup heap JavaScript sesudah pengumpulan sampah. Lokasi yang dimuat tetap tersimpan setelah dibuka. Hasil SwiftShader tidak mewakili performa HP.
