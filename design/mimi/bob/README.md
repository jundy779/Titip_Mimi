# Sudut baca Mimi

Lokasi tambahan di **Jelajah** ini memakai `reading.pipe` untuk geometri statis. Ukuran dalam meter, sumbu Z ke atas, dan lantai di Z = 0,093. Ruangan punya rak, sofa, jendela bundar, bunga, lampu, bingkai dan bintang. Karpet, lantai, pencahayaan serta gerak Mimi tetap dikendalikan game. Teras menjadi lokasi awal. Berkas tambahan baru diminta saat pengguna memilih **Sudut baca**.

## Membuat ulang aset

Jalankan dari akar proyek setelah `npm ci`. Pilih salah satu perintah sesuai alat yang tersedia.

```sh
# Bob, format perintah mengikuti kode sumber 05ad343
BOB=/path/to/bob node design/mimi/bob/build.mjs bob

# Jalur yang diuji untuk aset di repositori
SCULTA=/path/to/sculta node design/mimi/bob/build.mjs sculta
```

[Bob](https://github.com/Bndrwe/bob/tree/05ad343f6241bc3533fc1c696c31ecfd5e895051) membutuhkan kompiler Rattle dan Bazel untuk dibangun. Jalur Bob belum dijalankan di lingkungan pengembangan ini. GLB yang disertakan dibuat dengan [Sculta 0.4.7](https://github.com/wrong-nebula/sculta/releases/tag/v0.4.7) dari sumber Pipe yang sama. Pembacaan warna sRGB Sculta dikoreksi pada tahap ekspor. Periksa kembali warna, bentuk dan jumlah segitiga saat mengganti alat.

Skrip memeriksa laporan tiap bagian, menggabungkan geometri berdasarkan warna, memadatkan GLB dengan meshoptimizer dan mengganti `public/mimi-reading.glb` setelah pemeriksaan. Hasil Sculta memiliki 179 bagian tertutup, 9.140 segitiga dan 13 mesh. Ukuran turun dari 279.804 ke 177.740 byte. Setelah mengganti aset, perbarui versi URL di pemuat dan jalankan langkah berikut.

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
- Untuk pengujian Chromium berbasis perangkat lunak, setel `MIMI_SWIFTSHADER=1` dan `CHROMIUM_PATH` bila diperlukan. Skrip pembanding mengukur dua kunjungan ke tiap lokasi pada viewport 390 × 844. Waktu buka meliputi pergantian lokasi hingga frame berikutnya, dengan server lokal. Angka heap hanya mencakup heap JavaScript sesudah pengumpulan sampah. Kedua lokasi tetap tersimpan setelah dibuka. Hasil SwiftShader tidak mewakili performa HP.
