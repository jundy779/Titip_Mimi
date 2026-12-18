# Menyunting bentuk Mimi

`Mimi.blend` (Blender 4.3) memuat komponen tubuh terpisah, tulang dan bentuk rahang. Posisi objek di meja kerja memudahkan penyuntingan. Game merakit kedua sisi, pita, wajah, material dan animasi di `src/game/mimi-scene3d.js`.

1. Jalankan `npm ci` dengan Node.js 22.12 atau lebih baru.
2. Edit posisi titik mesh di Blender. Pertahankan jumlah dan urutan titik, atribut `mimi_basis` serta properti `mimi_part`. Hindari remesh dan perubahan transform objek. Simpan file.
3. Jalankan `npm run bake:mimi` dengan Blender di PATH untuk menulis perubahan posisi ke `src/game/mimi-sculpt.json`. Proses ini hanya membaca posisi dasar. Bobot tulang dan gerakan rahang bersumber dari `src/game/kitten.mjs`.
4. Jalankan `npm run build` dan `node --test tests/mimi-*.test.mjs`. Simpan sumber Blender, hasil bake dan keluaran web bersama.

Gunakan `npm run sculpt:mimi` hanya untuk membangun ulang komponen dari geometri awal dan fungsi bentuk di `sculpt.py`. Perintah ini **menimpa Mimi.blend dan hasil bake**, termasuk suntingan manual. Build web biasa memakai JSON yang sudah disimpan dan tidak perlu memasang Blender.
