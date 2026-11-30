# Memasang Titip Mimi di panel Pterodactyl

Hasil akhirnya: satu server "Titip Mimi" di panel, web dan API di `https://mimi.iqlimafasha.my.id`, data di folder `data/` server itu.

## 1. Impor egg (sekali)

1. Admin panel → **Nests** → pilih nest (atau buat baru, misalnya "Aplikasi") → **Import Egg**.
2. Pilih file [`egg-titip-mimi.json`](egg-titip-mimi.json) dari repo ini.

## 2. Buat server

1. Admin → **Servers** → **Create New**. Pilih egg **Titip Mimi**, image **Nodejs 22**.
2. Sumber daya: RAM 512 MB, disk 2 GB, CPU 50% sudah cukup untuk dua orang.
3. Isi variabel:
   - **Email yang boleh masuk**: email Google Iqlima dan Jundy, dipisah koma.
   - **Alamat publik**: `https://mimi.iqlimafasha.my.id`.
   - **Client ID Google**: boleh dikosongkan dulu, diisi di langkah 4.
4. Simpan. Instalasi meng-clone repo dan membangun server, beberapa menit.
5. Nyalakan. Panel menandai server menyala setelah log `{"started":true,...}` muncul.
6. Catat **port alokasi** server ini (tab Network), dipakai di langkah 3.

Setiap dinyalakan ulang, server mengambil versi terbaru dari GitHub (bisa dimatikan lewat variabel **Perbarui otomatis** = 0).

## 3. Alamat HTTPS

Tambah record DNS `mimi` di domain `iqlimafasha.my.id` yang mengarah ke VPS, lalu teruskan ke port alokasi dari langkah 2. Pakai cara yang sama dengan subdomain server lain di VPS ini:

- **nginx di VPS:** salin [`nginx-mimi.conf`](nginx-mimi.conf), ganti port, aktifkan, lalu `certbot --nginx -d mimi.iqlimafasha.my.id`.
- **Cloudflare Tunnel:** tambah *public hostname* `mimi.iqlimafasha.my.id` → `http://localhost:<port>` (domain harus ada di akun Cloudflare yang sama dengan tunnel).

Bila memakai proxy Cloudflare (awan oranye), set SSL/TLS ke **Full (strict)**.

Cek: buka `https://mimi.iqlimafasha.my.id`, halaman Ruang Iqlima muncul.

## 4. Login Google

Ikuti [runbook](../../docs/runbooks/README.md) bagian "Menyiapkan login Google" dengan origin `https://mimi.iqlimafasha.my.id`. Tempel Client ID ke variabel **Client ID Google**, lalu restart server. Web tidak perlu dibangun ulang: server mengisi Client ID ke halaman saat dikirim.

## 5. Bot Telegram

Buat bot di @BotFather, lalu tempel tokennya di Profil web (Profil → Telegram). Server memasang webhook sendiri karena alamat publiknya HTTPS.

## Cadangan

Yang perlu dicadangkan hanya folder `data/` server ini (atau pakai fitur Backups panel). Pulihkan dengan mematikan server, mengganti `data/mimi.sqlite`, lalu menyalakan lagi. Lihat juga [runbook](../../docs/runbooks/README.md).
