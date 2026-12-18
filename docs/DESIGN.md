# Acuan tampilan dan bahasa

| Acuan asli | Detail yang harus terbaca pada implementasi |
|---|---|
| [Web](referensi/web.webp) | Referensi awal untuk sapaan, agenda dan koleksi. Beranda terkini menggunakan kartu taman serta tiga pintasan. |
| [Android, iPhone, dan Telegram](referensi/ponsel.webp) | Mimi mengintip di atas agenda, tombol “Titip sesuatu” mudah dijangkau. Koleksi memakai pencarian dan kartu visual. Pengingat membawa lampiran. |
| [Karakter Mimi](referensi/mimi.webp) | Kucing krem, pita stroberi, tanda hati dekat mata. Pose membawa amplop untuk pesan dan tidur saat jam tenang. |

Pada kedua ponsel gunakan urutan **Hari Ini, Koleksi, Agenda, Profil**. Gambar ponsel menampilkan contoh halaman berbeda. Prioritaskan ruang baca, ukuran teks perangkat dan fokus keyboard ketika detail dekoratif perlu disesuaikan.

Gunakan latar blush (#FFF4F7), kertas krem (#FFFBF5), tombol rose (#AA3865), teks plum (#422738). Pertahankan garis jahitan, pita, dan tekstur kertas secukupnya. Tombol tindakan harus tetap terlihat ketika ilustrasi sedang dimuat.

| Situasi | Tulisan |
|---|---|
| Menambahkan sesuatu | Titip sesuatu |
| Mencari di koleksi | Cari titipan |
| Simpan berhasil | Udah Mimi simpan di Koleksi ♡ |
| Simpan gagal | Titipannya belum tersimpan. Coba lagi, ya. |
| Pengingat tiba | Waktunya ambil jahitan, Iqlima ♡ |
| Pilihan pengingat | Selesai · Ingatkan nanti |

Mimi menemani lewat pose dan respons singkat. Hindari sapaan yang membuat Iqlima merasa bersalah karena sibuk. Mintalah Iqlima mencoba satu tugas tanpa petunjuk lalu tanyakan bagian yang membingungkan. Simpan umpan balik dengan format layar, tindakan, apa yang terjadi, dan perubahan yang diinginkan.

Untuk layar dan keadaan baru, gunakan [koleksi Mimi v1](../assets/mimi/v1/README.md) beserta pemetaan pose yang sudah disiapkan.

## Sistem desain v1.2 · Jurnal Mimi

[Contoh komponen interaktif](https://mimi.iqlimafasha.my.id/panduan-desain/) memperlihatkan palet dan form titipan. Gunakan [token bersama](../design/tokens.json) sebagai sumber nilai warna, ukuran dan bentuk. Astro mengubah file ini menjadi variabel CSS melalui MimiTheme. Untuk warna baru, tentukan perannya dan cek pasangan teksnya sebelum menambah token.

### Hierarki dan tata letak

| Elemen | Aturan Titip Mimi |
|---|---|
| Sapaan dan judul | Serif mengikuti web. Pada ponsel hingga 600 px, sapaan dan judul halaman memakai 18 px pada ukuran teks bawaan. Judul bagian web memakai 16 px. Hati mengikuti nama Iqlima ketika teks membungkus. Pada layar lebih lebar, judul dapat membesar mengikuti ruang. |
| Isi, form dan aksi | Sans sistem, isi 16, label 14. Izinkan teks membesar dan membungkus. |
| Jarak | Satuan 4, 8, 12, 16, 24, 32. Gunakan 8 untuk elemen terkait, 16 untuk tepi HP, 24 untuk kelompok. |
| Bentuk | Kolom masukan radius 12, kartu 24, aksi utama berbentuk pil. Garis jahitan dan tekstur kertas untuk panel dekoratif. |
| Navigasi | Web menggunakan kapsul bawah hingga 600 px, menu atas pada 601–959 px, dan navigasi kiri mulai 960 px. Pada ponsel pertahankan label keempat tujuan dan ruang aman bawah. |
| Gerakan | Respons sentuh singkat dan lembut. Hormati preferensi kurangi gerakan. Suara dan animasi tambahan mengikuti pilihan pengguna. |

### Pemetaan komponen web dan Flutter

| Maksud pengguna | Web | Flutter dengan ThemeData(useMaterial3: true) |
|---|---|---|
| Menitipkan atau menyimpan | Satu tombol utama rose pada area tugas; tulisan memakai on-primary | FilledButton, primary / onPrimary |
| Membatalkan atau mengulang | Tombol tonal; label berupa kata kerja | FilledButton.tonal dengan warna container yang sama |
| Mencari atau menulis | Label terlihat, kolom dengan garis outline, nilai dipertahankan saat gagal | TextFormField dan InputDecorationTheme |
| Membuka titipan | Kartu berjudul dengan pratinjau; seluruh kartu menjadi satu sasaran | Card dan InkWell dengan semantics yang sesuai |
| Berpindah halaman | Nav aktif memiliki penanda visual dan aria-current | NavigationBar atau NavigationRail dengan selectedIndex |
| Mengonfirmasi hasil | Status singkat yang bisa diumumkan pembaca layar; tindakan lanjutan dekat pesan | SnackBar untuk konfirmasi singkat, errorText untuk koreksi input |
| Mengisi titipan | Dialog dengan judul, batal, simpan; fokus kembali ke pemicu | Dialog atau modal bottom sheet dengan SafeArea |

Lokasi status selalu dekat dengan tindakan terkait. Untuk alur simpan, bedakan kondisi awal, fokus, sedang menyimpan, berhasil, gagal dan nonaktif. Saat operasi asinkron berjalan, cegah kirim ulang dan tampilkan “Menyimpan…”. Setelah konfirmasi tampilkan Mimi saved; jika gagal gunakan retry dan pertahankan isian. Status penting selalu memiliki teks. Sasaran sentuh utama minimal 48 × 48 unit logis. Target kontras teks biasa 4,5:1 atau lebih.

### Pemeriksaan sebelum menerima layar baru

1. Bandingkan pada lebar 390 dan 1440 serta teks diperbesar. Pastikan konten, CTA dan navigasi terbaca.
2. Telusuri dengan keyboard atau pembaca layar. Periksa urutan fokus, nama aksi, status terpilih dan pengumuman hasil.
3. Periksa peran warna, bentuk, pose Mimi v1, kalimat sukses/gagal dan perubahan status. Uji kembali simpan-cari dengan data lokal lama.
4. Catat perbedaan yang disengaja antara Android, iOS dan web di handoff. Perubahan identitas dan navigasi mengikuti catatan keputusan.

Rujukan: [Peran warna Material 3](https://m3.material.io/styles/color/roles), [tema Flutter](https://docs.flutter.dev/cookbook/design/themes), [kontras teks](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html).

### Tema dan gerakan v1.1

Profil web, aplikasi Flutter, dan panduan komponen menyediakan satu sakelar Mode gelap. Tema awal terang. Simpan pilihan di perangkat. Gunakan warna dari color dan darkColor dengan nama peran yang sama. Aset Mimi mempertahankan warna ilustrasi.

Gunakan tombol filled untuk komitmen utama, tonal untuk aksi pendamping dan teks untuk navigasi ringan. Tampilkan outline saat fokus keyboard, lapisan warna saat hover/tekan, dan status disabled melalui atribut native. Efek tekan berlangsung 120 ms, masuk panel atau dialog 180 ms. Hormati pengaturan kurangi gerakan dengan tampilan langsung. Animasi maskot dan umpan balik untuk operasi jaringan tetap bergantung pada implementasi fitur masing-masing.

Di Koleksi, tombol Simpan dan Titip sesuatu memakai warna utama. Batal dan Tutup memakai tombol teks. Filter Semua, Catatan, Akun, dan Agenda memakai chip dengan status pilihan. Kartu akun menampilkan nama layanan dan email atau label agar dua akun dari layanan yang sama bisa dibedakan. Form akun hanya menerima petunjuk masuk.

Di beranda web, layar hingga 600 px menempatkan menu di bawah dan Mimi di samping sapaan. Pada 601–959 px, menu pindah ke atas dan agenda berdampingan dengan koleksi. Mulai 960 px, gunakan navigasi kiri. Pada Flutter, navigasi bawah berganti menjadi NavigationRail mulai 720 piksel logis. Batasi lebar formulir hingga 600 piksel logis. Gerak singkat menandai perpindahan halaman, interaksi kartu, atau kedatangan pengingat. Hormati preferensi pengurangan gerak perangkat.

Koleksi menggunakan daftar satu kolom pada web ponsel. Tampilkan judul dan hingga dua baris isi agar pengguna bisa membedakan titipan. Pada layar lebar, susun kartu sesuai ruang yang tersedia. Jika hasil kosong, tampilkan pose pencarian Mimi. Atur ulang mengosongkan kata pencarian dan memilih Semua. Detail pada web ponsel terbuka dari bawah dan mengikuti pilihan kurangi gerak.

Beranda web memakai sapaan Mimi dan tiga pintasan bergambar untuk membuka formulir catatan, agenda, atau akun. Progres harian dihitung dari agenda yang dijadwalkan hari ini.

### Penerapan per layar

Gunakan kertas petak sebagai latar halaman. Letakkan teks panjang dan kolom masukan di panel kertas agar garis petak tidak bersaing dengan isi. Kartu taman menjadi penanda beranda. Halaman tugas memakai kepala halaman yang lebih pendek agar konten utamanya segera terlihat.

| Permukaan | Pose dan aksen | Tindakan utama |
|---|---|---|
| Hari Ini | Mimi menyapa, kartu Sekarang, empat pintasan titip, ubin fitur | Titip sesuatu, buka ubin |
| Koleksi | Mimi membawa surat, panel rose | Cari, filter, buka titipan |
| Agenda | Mimi membawa planner, panel mint, daftar langsung tampil | Tambah agenda, tandai selesai, Atur pengingat |
| Profil | Mimi menyapa, panel lilac, daftar menu | Buka satu pengaturan |
| Form dan detail | Rose untuk catatan, mint untuk agenda, lilac untuk akun. Web memakai pita warna, Flutter memakai ilustrasi jenis titipan | Baca judul, ubah isian, simpan atau batal |
| Konfirmasi | Dialog ringkas berisi konsekuensi dan nama tindakan. Pada Flutter gunakan pose privasi untuk konfirmasi akun | Pilih batal atau konfirmasi |
| Pengingat dan hasil kosong | Gunakan pose pengingat atau pencarian dengan pesan singkat | Buka, tunda, selesaikan, atau atur ulang |

Pasangan warna terang dan gelap berada di token **journal-rose**, **journal-mint** dan **journal-lilac**. Label dan bentuk komponen tetap menyampaikan makna saat warna sulit dibedakan. Pertahankan kartu isi yang tenang dan tempatkan stiker di dekat judul atau aksi terkait.

Lembar To-Do List di Hari Ini memakai pita Mimi dan daftar per tanggal. Tugasku langsung terbuka dengan satu kolom tambah. Target, Rawat diri, Catatan dan Pengingat dapat dibuka sesuai kebutuhan. Di web, ringkasan menampilkan jumlah centang atau tanda Terisi. Di layar sempit bagian disusun vertikal. Pengingat di lembar ini adalah pesan tertulis, sedangkan agenda menangani jadwal dengan jam.

Di Kamar Mimi, model anak kucing krem memakai pita merah muda di telinga, pipi merah muda dan mata cokelat berkilau sesuai maskot. Kamar memiliki karpet, jendela dan rak pastel. Aktivitas dapat dimainkan dengan sentuhan atau tombol. Hati disimpan di browser perangkat ini.

Saat bermain, Iqlima memegang benang dan Mimi bergerak sendiri. Arah lompatan terkunci saat lepas landas agar pemain dapat mengelak. Posisi gelembung menentukan usapan yang berhasil. Setelah tiga suapan Mimi kenyang selama setengah jam.

Gerak Mimi mengikuti berat tubuh. Mata dan kepala mengikuti benang, telapak depan terangkat ketika meraih, lalu kaki menekuk ketika mendarat. Pita pink tetap menjadi ciri utamanya.

Model bermain memakai tanda hati di mata kiri dan pita stroberi di kanan dari sudut pandang pemain, serta iris plum mengikuti paket maskot v1. Langkah dan ayunan ekor bertransisi bertahap antara diam dan berlari.

Teras mawar memakai latar ilustrasi fantasi orisinal, model Mimi bergerak di atasnya, serta tekstur wajah dari pose welcome v1. Kelopak dekoratif berhenti saat pemain mengaktifkan pengurangan gerakan.

Pada tampilan utama, Mimi menggunakan ilustrasi karakter fantasi transparan dari acuan welcome. Animasi 2.5D membengkokkan tubuh mengikuti arah pandang, langkah, lompatan dan pendaratan. Model prosedural ditampilkan selama ilustrasi dimuat.

Mimi memakai enam pose yang dihubungkan dengan mekanik bermain. Saat santai ia merawat bulu dan mengedip, saat diterkam benang berada di antara kedua kaki depan. Usapan kepala saat santai memicu pose mata tertutup.

Di browser dengan WebGPU atau WebGL2, karakter utama kembali memakai tubuh 3D dengan gerak mata dan kaki depan terpisah. Perangkat tanpa keduanya memakai pose ilustrasi utuh agar sambungan segitiga tidak tampak. Usapan, cilukba, dan tos tersedia langsung dari teras.

### Satu layar per halaman (30 November)

Feminin dan manja boleh, tapi tetap rapi: tidak ada halaman yang memaksa Iqlima menggulir jauh untuk menemukan fitur. Ukuran acuan ponsel 390×844 dan 320 lebar.

- **Hari Ini** memuat sapaan Mimi, kartu **Sekarang** (agenda terdekat hari ini, jumlah selesai, tanda surat baru), empat pintasan titip, lalu ubin **To-Do, Cek keluar, Bangga, Surat, Ruang lega, Main**. Ubin membuka lembar bawah di ponsel atau jendela tengah di layar lebar. Lembar tertutup lewat ×, Escape, atau ketuk di luar, lalu fokus kembali ke ubin. Ubin Surat diberi titik saat ada surat baru.
- **Profil** berupa daftar menu: Akun dan sinkron, Pengingat dan jam tenang, Telegram, Pasangan, Tampilan dan Mimi manja, Kontak Jundy. Di web tiap menu membuka lembar, di aplikasi HP membuka halaman kecil dengan tombol kembali. Setelah masuk Google, Profil dipasang ulang dan lembar yang terbuka tetap terbuka.
- **Agenda** langsung menampilkan daftar. Notifikasi browser, push, dan pengingat HP pindah ke Profil > Pengingat; Agenda menyisakan tautan Atur pengingat dan Impor kalender di bawah daftar.
- Tinggi terukur web: Hari Ini, Koleksi, Profil 1 layar di 390 dan 320; Agenda 1 layar di 390, 1,1 layar di 320 saat ada kartu Rencana berdua.
- Tidak ada lagi titipan contoh. Browser dan HP baru mulai kosong.

### Jurnal Mimi v1.3

Gunakan kertas krem hangat, teks plum, tombol utama rose, dan aksen mint untuk Agenda serta lilac untuk akun dan Profil. Palet di `design/tokens.json` dipakai juga oleh Kamar Mimi. Sakelar di Profil menentukan kedua tampilan. Pertahankan ilustrasi dan pita Mimi yang sudah dikenali Iqlima.

Pada desktop, letakkan To-Do List di samping ringkasan Agenda, Kamar Mimi, dan Koleksi. Pada ponsel, susun kartu satu kolom dengan lebar yang sama. Judul halaman utama berukuran 18 piksel di ponsel. Pengingat memuat judul agenda dan tiga tindakan dalam panel ringkas. Formulir ponsel terbuka dari bawah dengan tombol Simpan di akhir. Kamar Mimi menampilkan pilihan kegiatan sebelum instruksi dan tindakan utamanya.

### Mimi manja v1.4

Mimi nempel dan sayang, tapi tidak menuntut. Ia senang ditemani, memuji usaha kecil, dan menyambut gembira kapan pun Iqlima kembali. Hindari kalimat yang menyalahkan, misalnya “kok lama”, “ke mana aja”, “ditinggal”, atau “kecewa”. Tes otomatis memeriksa daftar kata ini.

| Saat | Pose | Contoh suara |
|---|---|---|
| Pagi 04.00–10.59 | welcome | Selamat pagi, Iqlima ♡ · Sarapan dulu, ya. Titipanmu aman sama Mimi. |
| Siang 11.00–14.59 | peek | Siang, Iqlima ♡ · Jangan lupa makan siang, ya. |
| Sore 15.00–17.59 | planner | Sore, Iqlima ♡ · Sini duduk bentar sama Mimi. |
| Malam 18.00–21.59 | letter | Malam, Iqlima ♡ · Hari ini kamu udah hebat. |
| Larut 22.00–03.59 | sleep | Udah larut, Iqlima ♡ · Mimi temenin, tapi istirahat juga, ya. |
| Kembali setelah 2 hari atau lebih | celebrate | Yeay, kamu mampir lagi. Mimi seneng banget ♡ |

Kalimat sapaan tetap sepanjang hari yang sama agar tidak berganti tiap muat ulang. Web dan Flutter memakai urutan kalimat yang sama.

**Reaksi.** Setelah aksi berhasil, gelembung kecil berisi pose dan satu kalimat muncul di bawah selama sekitar 3,6 detik: titip catatan (saved), akun (privacy), agenda (planner), tandai selesai (done), semua agenda hari ini selesai (celebrate), tunda (snooze), catat ganti sandi (privacy), centang To-Do (done), kartu dari extension (linked). Gelembung tidak menangkap ketukan dan tidak menggantikan teks status. Pada ponsel web gelembung berada di atas kapsul menu. Animasi muncul mengikuti preferensi kurangi gerakan.

**Elus Mimi.** Ilustrasi Mimi di kartu Hari Ini adalah tombol “Elus Mimi”. Ketukan memunculkan hati kecil, Mimi bergoyang, dan kalimat sayang. Pembaca layar mendapat kalimat yang sama lewat status tersembunyi.

**Sakelar.** Profil memiliki sakelar Mimi manja, nyala secara bawaan. Saat dimatikan, sapaan kembali “Hai, Iqlima ♡”, gelembung berhenti, dan kabar simpan serta pengingat tetap tampil seperti biasa.

**Extension “Titip ke Mimi”.** Popup selebar 340 px dengan pose privacy, palet token v1.3, mengikuti mode gelap sistem. Urutan isian: Nama layanan, Email atau label akun, Cara masuk, lalu tombol utama Titip ke Mimi. Antrean tampil sebagai kartu rose dengan tombol batal per kartu dan tombol tonal Buka Titip Mimi. Teks selalu mengingatkan bahwa kata sandi tetap di pengelola sandi.

### Kamar Mimi v2 · 3D anime cel-shaded

Atas permintaan Jundy, Kamar Mimi memakai gaya 3D anime cel-shaded seperti game petualangan anime modern. Semua model, tekstur, dan efek dibuat sendiri untuk Mimi; tidak ada karakter, aset, logo, atau antarmuka dari game lain.

| Unsur | Aturan |
|---|---|
| Mimi | Anak kucing krem bercorak tabby madu dengan dagu meruncing, moncong menonjol, telinga tegak, dada putih, kaki depan bertulang dan ekor melengkung bergaris. Shading toon tiga tingkat, outline plum tipis, rim light hangat dari kiri. |
| Wajah | Mata almond beriris ambar, hidung segitiga merah muda, pita stroberi di telinga kanan dari sudut pandang pemain, kumis dan mulut “ω”. Ekspresi digambar pada permukaan mesh kepala. Saat dielus, cilukba, tos, atau memeluk benang, mata menjadi lengkung bahagia. |
| Suasana | Lukisan teras sebagai latar yang sedikit diburamkan, bayangan lembut di lantai, kelopak 3D, kilau, berkas cahaya, bloom lembut, gradasi warna, dan vinyet. Kamera bergeser pelan mengikuti pointer. |
| Reaksi | Hati beterbangan saat dielus, menangkap benang, makan, tos, dan cilukba. |
| Aksesibilitas dan performa | Kurangi gerakan mematikan kelopak, kilau, hati, dan gerak kamera. Resolusi turun otomatis dan bloom dimatikan bila frame lambat. Tanpa WebGPU maupun WebGL2, halaman memakai mode ilustrasi yang sudah ada. |

Three.js mengatur objek, tulang dan deteksi sentuhan di `src/game/mimi-scene3d.js`. Pada perangkat pendukung, `src/game/mimi-webgpu.js` mengirim perintah langsung ke WebGPU dengan gl-matrix dan shader `src/game/mimi.wgsl`. Jalur WebGL2 memakai Three.js dan pascaproses bloom. Atribut `data-renderer` pada canvas menunjukkan jalur aktif. Tambahkan `?renderer=webgl` untuk membandingkan.

Lihat [alur Blender](../design/mimi/README.md) untuk mengubah bentuk. Ubah penampang dan bobot tulang di `src/game/kitten.mjs`. Jalankan `npm run build:game` untuk membuat ulang `public/mimi-kitten.glb` dan `public/mimi-scene.js`. GLB memakai EXT_meshopt_compression untuk komponen dasar, tulang badan, kaki dan ekor serta bentuk rahang. Adegan merakit kedua sisi tubuh, ekspresi, material, kumis, pita, ekor, dan gerakan saat berjalan. Jika pengunduhan GLB gagal, bentuk yang sama dibangun secara lokal. Jalankan `npm run build` untuk memperbarui dist.

### Sifat Mimi v1

Mimi punya mood yang tampil sebagai label kecil di kanan atas Kamar Mimi. Mood dihitung dari jam perangkat, energi, kedekatan, dan status kenyang. Tidak ada mood sedih atau marah.

| Mood | Kapan | Kebiasaan yang sering muncul |
|---|---|---|
| ♡ Seneng kamu datang | 20 detik pertama setelah 24 jam lebih tidak dibuka | Melompat menyambut, minta dielus, jalan-jalan |
| ☾ Ngantuk | Pukul 22.00–04.59 atau energi rendah | Tidur melingkar dengan “zzz” dan dengkur, menguap |
| 🐟 Kenyang | Setelah tiga suapan dalam 30 menit | Jilat bulu, menguap |
| ♡ Lagi manja | Kedekatan di bawah 55 (turun pelan saat lama tidak dibuka) | Menatap Iqlima sambil memiringkan kepala dan meong pelan |
| 🧶 Semangat main | Energi tinggi dan 20 menit tanpa main | Jalan-jalan di teras, menggeliat |
| ☀ Ceria | Selain itu | Jilat bulu, lihat sekeliling, jalan-jalan |

Kebiasaan mulai setelah 5–9 detik tanpa sentuhan dan berhenti begitu Iqlima menyentuh layar atau tombol. Kalau Mimi sedang tidur, ia bangun dulu dengan kalimat “Mimi bangun, ngucek mata ♡”. Jalan-jalan hanya terjadi di mode Main agar sasaran makan dan mandi tidak bergeser.

**Mimi V2.** Pertahankan warna krem dan oranye, tanda putih di moncong, mata amber dan pita merah muda. Bentuk rahang dan kaki, ruas tulang belakang, ekor serta bobot kulit berasal dari `src/game/kitten.mjs`. Jalankan `npm run build` untuk memperbarui GLB, skrip dan salinan dist. Adegan merangkai model, menambahkan sendi kepala dan telinga, lalu menggambar corak bulu dari kurva di `mimi-coat.mjs`. File GLB hanya berisi komponen model. Gunakan halaman Kamar Mimi untuk menilai hasil akhir dengan material, ekspresi dan animasi.

Di Kamar Mimi 3D, buka **Main > Ajak Mimi bergerak** untuk memilih gerakan. Jarak tempuh menentukan irama langkah. Kaki belakang menyusul saat berjalan dan bergerak berpasangan diagonal saat lari. Gerakkan kursor cepat di dekat lantai agar Mimi mengikuti ketika sedang santai. Pilih Terjang untuk memancing lompatan ke benang.

Mimi bisa mengendus lantai, menggaruk telinga, tengkurap, melipat kaki seperti roti, berguling atau tidur miring dan melingkar. Pilihan Sofa jendela membuatnya melompat ke dudukan lalu tidur. Saat bangun sendiri ia menguap dan menggeliat. Membuka Makan membuat Mimi mendekati mangkuk. Preferensi pengurangan gerak menonaktifkan jalan spontan, mengikuti kursor, guling dan pendekatan awal ke mangkuk.

Mimi mengingat kegiatan yang paling sering dilakukan (minimal tiga kali) dan menyebutnya saat Kamar Mimi dibuka, misalnya “Mimi inget, kamu suka nyuapin Mimi ♡”.

**Perawatan dan bermain.** Gerak dan bunyi kunyah memakai waktu simulasi yang sama. Satu biskuit dihitung sekali. Selama tiga kunyahan, tombol suap dinonaktifkan. Gerakan mengusap mengikuti sisi gelembung dan usapan terakhir memicu kibasan berurutan dari kepala ke badan. Mode pengurangan gerak menahan kibasan, condong tubuh dan percikan. Setelah menerkam, Mimi menarik benang ke dada, mendarat dan melepaskannya. Benang memakai ulang buffer geometri selama permainan.

**Suara.** Meong, dengkur, langkah, pendaratan, gigitan, usapan, percikan air dan cicit tos disintesis dengan Web Audio tanpa file rekaman. Suara baru berbunyi setelah sentuhan pertama dan bisa dimatikan lewat tombol Suara. Pilihan disimpan di `mimi-sound-v1`. Data sifat disimpan di `mimi-life-v1`.

### Teman harian untuk Iqlima

Iqlima gampang lupa, anak pertama, berzodiak Leo, dan terbiasa menanggung semuanya sendiri. Fitur di bawah membantu mengingat, membagi beban, dan menghargai usahanya. Semua kalimat tetap lembut dan tidak menuntut.

| Fitur | Tempat | Perilaku |
|---|---|---|
| Tumpahkan pikiran | Pintasan keempat di Hari Ini | Satu baris satu hal. Mimi mengenali “besok”, “lusa”, “hari ini”, nama hari, “tgl 5”, “12 des”, “jam 4 sore”, “13.30”. Pratinjau bercentang sebelum disimpan. Tanpa waktu menjadi catatan. |
| Cek sebelum keluar | Ubin di Hari Ini | Dompet, HP, Kunci, Charger bisa ditambah atau dihapus. Centang kembali kosong setiap hari. |
| Rutinitas | Pilihan Ulangi di form agenda | Setiap hari, minggu, atau bulan. Saat ditandai selesai, jadwal berikutnya dibuat otomatis; tanggal 31 tetap mengikuti akhir bulan. |
| Minta tolong Jundy | Tombol di detail catatan dan agenda | Pesan bisa disunting lalu dikirim lewat WhatsApp, disalin, atau disalin otomatis lalu membuka DM Instagram (ig.me tidak mendukung isi pesan). Tidak ada yang terkirim otomatis. Kartu akun tidak bisa dibagikan dari sini. |
| Ruang lega | Ubin di Hari Ini | Pilih perasaan, tulis, Mimi menanggapi tanpa menilai. Hanya tersimpan di perangkat dan tidak ikut sinkron. Kalimat yang mengkhawatirkan memunculkan bantuan Healing119 Kemenkes (telepon 119 ekstensi 8, chat healing119.id). |
| Dinding bangga | Ubin Bangga di Hari Ini | Agenda selesai, To-Do dicentang, jaga diri, dan kemenangan kecil yang ditulis sendiri dihitung per minggu mulai Senin. |
| Jaga diri | Profil > Pengingat | Minum air, makan, istirahat sebentar, waktunya tidur. Muncul sekali per jadwal selama 45 menit saat web terbuka, bisa dimatikan satu per satu. |
| Leo dan ulang tahun | Hari Ini dan Kamar Mimi | 23 Juli–22 Agustus: lencana “Musim Leo” dan Mimi memakai surai singa. Ulang tahun (diisi di Profil): lencana, perayaan Mimi, dan surai singa. |

**Kontak Jundy hanya di perangkat.** Nomor WhatsApp dan username Instagram Jundy tidak boleh ditulis di repo atau hasil build karena repo dan web bersifat publik. Isi di Profil, atau buka tautan atur sekali `https://<alamat-web>/#atur?wa=62xxxxxxxxxx&ig=username` di HP Iqlima. Bagian setelah `#` tidak dikirim ke server web; Titip Mimi menyimpannya di perangkat lalu menghapusnya dari alamat. Bagikan tautan ini secara pribadi.

### Aplikasi HP tanpa emoji (1 Desember)

Aplikasi HP tidak memakai emoji. Ikon dan hiasan memakai gambar Mimi (`assets/mimi/v1`). Hati teks ♡ boleh untuk suara Mimi. Kode stiker surat disimpan sama dengan web, tapi di HP ditampilkan sebagai gambar Mimi bernama (Sayang, Bunga, Ngopi, Malam, Peluk, Semangat). `mobile/test/tanpa_emoji_test.dart` menggagalkan CI bila emoji masuk lagi.

### Web, extension, dan pesan server juga tanpa emoji (5 Desember)

Aturan yang sama berlaku untuk web, extension, dan semua teks yang dikirim server (Telegram, Web Push, caption backup). Ikon di web memakai ikon garis dari `src/scripts/line-icons.mjs` (komponen `LineIcon.astro` untuk markup), stiker surat tampil sebagai gambar Mimi lewat `stickerImage`. Pengganti teks: "Tips:", "Hati-hati:", "(ada lampiran)", "[selesai]". `tests/tanpa-emoji.test.mjs` (web dan extension) dan tes `tanpa emoji` di `server/test/api.test.ts` menggagalkan CI bila emoji masuk lagi.
