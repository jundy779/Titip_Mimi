# Titip Mimi untuk Android dan iOS

Aplikasi Flutter ini menyimpan catatan, petunjuk akun, agenda, dan pilihan tema di perangkat. Setelah disambungkan ke akun (Profil > Akun Titip Mimi, dengan kode dari Profil web), titipan tersinkron dengan web dan foto dari Telegram ikut tampil. Di Agenda, buka **Atur pengingat** untuk memberi izin dan menjadwalkan hingga 60 agenda terdekat pada perangkat. **Coba notifikasi** menjadwalkan tes sekitar satu menit kemudian. Android memakai alarm yang waktunya dapat bergeser ketika perangkat menghemat daya. Membuka aplikasi memperbarui daftar agenda yang dijadwalkan. Build dan pengujian layar terkunci pada Android serta iOS masih menunggu verifikasi. Tanpa akun, web dan mobile memiliki penyimpanan lokal masing-masing.

Fitur yang sama dengan web: Tumpahkan pikiran, Minta tolong Jundy (WhatsApp atau Instagram), Jaga diri (ikut dijadwalkan ke pengingat HP), ulang tahun dan musim Leo, Kamar Mimi (dibuka di browser dari server yang sama), surat dari Jundy dan rencana berdua (butuh akun yang sudah tersambung pasangan), baca undangan dari foto (ML Kit di HP, gambar tidak dikirim ke mana pun), dikte catatan (pengenal suara bawaan HP, bahasa Indonesia), serta pilihan pengelola sandi dan peringatan kata sandi di kartu akun. Juga rutinitas berulang (harian, mingguan, bulanan), jam tenang (di Profil; ikut ke Telegram dan notifikasi web bila akun tersambung), Cek sebelum keluar, Dinding bangga, Ruang lega (hanya di HP, tidak tersinkron), dan impor CSV kartu akun dari Chrome/Edge di Koleksi > Akun. Logika murninya di `lib/iqlima.dart`; `test/iqlima_test.dart` membandingkannya dengan `test/fixtures/iqlima_cases.json` yang dibuat dari web (`TZ=Asia/Jakarta node tool/make_fixtures.mjs`). Sinkron di `lib/server.dart` memakai aturan yang sama dengan web.

Mimi manja (sapaan sesuai jam, gelembung reaksi, elus Mimi) bisa dimatikan di Profil. Logikanya ada di `lib/mimi_manja.dart` dan memakai kalimat yang sama dengan web.

Gunakan Flutter 3.50.1 stable (versi yang dipakai CI). Android memakai Gradle 9.5.0, AGP 9.3.1, Kotlin 2.4.20, dan Java 17. `pubspec.lock` ter-commit; kalau menambah paket, commit juga lock-nya, karena CI gagal bila hasil `flutter pub get` berbeda. Jalankan dari direktori ini.

```sh
flutter pub get
flutter test
flutter run
```

GitHub Actions (`.github/workflows/ci.yml`) menjalankan analisis, tes, dan build APK debug di setiap push; APK-nya bisa diunduh dari halaman run. Build Android lokal memerlukan Android SDK. CI juga membangun iOS tanpa tanda tangan di macOS untuk memastikan kodenya terkompilasi. Memasang di iPhone tetap memerlukan Mac dengan Xcode dan Apple ID. Target minimal iOS 15.0 karena ML Kit. Untuk distribusi diperlukan identitas dan konfigurasi signing pemilik.

## Unduh APK dari GitHub Releases

Setiap push ke `main` yang lulus CI menerbitkan APK rilis di tab **Releases** dengan tag `hp-<nomor build>`. Tautan "latest" selalu menunjuk build terbaru.

Supaya APK baru bisa dipasang menimpa yang lama, tanda tangannya harus selalu sama. Buat kunci sekali di komputer sendiri, simpan cadangannya, lalu isi empat rahasia repo (Settings > Secrets and variables > Actions):

```sh
keytool -genkeypair -v -keystore mimi.jks -alias mimi -keyalg RSA -keysize 4096 -validity 10000
base64 -w0 mimi.jks   # tempel hasilnya ke MIMI_KEYSTORE_BASE64
```

| Rahasia | Isi |
|---|---|
| `MIMI_KEYSTORE_BASE64` | hasil base64 file `mimi.jks` |
| `MIMI_KEYSTORE_PASSWORD` | kata sandi keystore |
| `MIMI_KEY_ALIAS` | `mimi` |
| `MIMI_KEY_PASSWORD` | kata sandi kunci (boleh sama) |

Kunci yang hilang berarti aplikasi harus dihapus lalu dipasang ulang. Jangan commit `mimi.jks`. Tanpa rahasia ini APK tetap terbit, tapi ditandatangani kunci debug yang berganti tiap build.

## Fitur khusus Android

- **Bagikan ke Titip Mimi:** dari aplikasi lain pilih Bagikan > Titip Mimi. Teks dan tautan jadi titipan; foto, video, dan PDF (maks 5 file, 20 MB) diunggah ke Telegram pemilik bila akun dan Telegram tersambung.
- **Pintasan ikon:** tekan lama ikon untuk Titip catatan, Tumpahkan pikiran, Cek sebelum keluar.
- **Tombol notifikasi:** Selesai dan Tunda 10 menit pada pengingat agenda.
- **Kunci aplikasi:** Profil > Kunci aplikasi. Memakai sidik jari, wajah, atau kunci layar HP (androidx.biometric), terkunci lagi setelah ditinggal 30 detik.
- **Tombol Kembali:** di Koleksi, Agenda, dan Profil, Kembali pulang ke Hari Ini. Di Hari Ini, tekan Kembali dua kali dalam 2 detik untuk keluar. Bisa dimatikan di Profil > Tampilan dan Mimi manja.
- **Layar pembuka:** splash Android (warna dan gambar Mimi) disambung layar pembuka di dalam aplikasi sekitar 1 detik, lalu memudar. Dengan animasi dikurangi, langsung hilang tanpa pudar.

## Masuk dengan Google bawaan Android

Tombol **Masuk dengan Google** memunculkan lembar pilih akun Google; akun yang pernah dipakai di aplikasi ini langsung terpilih otomatis. Supaya Google mengizinkan, dua hal harus ada:

1. **Kunci tanda tangan tetap** di rahasia repo GitHub (Settings > Secrets and variables > Actions): `MIMI_KEYSTORE_BASE64`, `MIMI_KEYSTORE_PASSWORD`, `MIMI_KEY_ALIAS`, `MIMI_KEY_PASSWORD`. Tanpa ini setiap APK ditandatangani kunci debug acak dan tidak bisa dipasang menimpa versi sebelumnya.
2. **Klien OAuth tipe Android** di Google Cloud Console (proyek yang sama dengan client ID web): nama paket `id.fusionify.titip_mimi` dan sidik SHA-1 dari kunci di atas (`keytool -list -v -keystore <file> -alias mimi`).

Selama salah satunya belum ada, tombol yang sama otomatis memakai jalur browser (`/masuk-hp/`), jadi tetap bisa masuk.
