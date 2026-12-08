# Handoff: pembaca kalender di worker terpisah (8 Desember 2026)

## Diff
- `server/src/ical-reader.ts` (baru): `readFeed`, `feedKind`, `redirectOk`, tipe `FeedKind`, `FeedEvent`, `ParsedFeed`. Pengecualian acara berulang dikelompokkan per UID; kejadian acara berulang di luar jendela 30 hari lalu sampai 60 hari ke depan hanya dihitung; batas `MAX_STEPS` 400.000 dan `MAX_OCCURRENCES` 3000; hasil memuat `truncated`. Deskripsi dipotong 4000 karakter (catatan agenda tetap 1200).
- `server/src/calendar-worker.ts` (baru): entri `worker_threads`, menjalankan `readFeed` dan mengirim hasilnya.
- `server/src/calendars.ts`: `parseIsolated(limits)` (satu worker per pembacaan, antrean global, batas waktu 20 detik, pengawas heap tiap 100 ms di 160 MB, `resourceLimits` V8 di 224 MB sebagai cadangan, tidak pernah di bawah 64 MB karena V8 yang gagal menyiapkan worker menjatuhkan proses), `Calendars.parse` bisa diganti di tes, `FeedError('too_heavy')` dan pesannya, `connect` membalas 400 `feed_too_heavy`. Ekspor lama (`readFeed`, `feedKind`, `FeedKind`, `FeedEvent`) tetap dari `calendars.ts`.
- Tidak ada migrasi. Web dan HP tidak berubah: keduanya sudah menampilkan `message` dari server.

## Contoh untuk frontend
```http
GET /v1/calendars
200
{ "feeds": [{ "id": "a1b2c3", "kind": "google", "provider": "Google Kalender", "error": "too_heavy",
  "message": "Kalender ini terlalu besar atau rumit untuk dibaca. Coba sambungkan kalender yang lebih kecil, misalnya kalender khusus kuliah atau acara.", "upcoming": 4, "events": [ … ] }] }

POST /v1/calendars/connect { "url": "webcal://…" }
400 { "code": "feed_too_heavy", "message": "Kalender ini terlalu besar atau rumit untuk dibaca. …" }
```

## Bukti uji
- `cd server && npm test`: 113 lulus (2 tes baru di `test/calendars.test.ts`).
- Diukur: feed 9,9 MB dibaca sekitar 5 detik, puncak heap worker sekitar 68 MB, event loop utama tetap berdetak tiap 10 ms.
- Terbukti: `NODE_OPTIONS=--max-old-space-size=8192` membuat `resourceLimits` worker tidak berlaku (batas heap worker terbaca 8204 MB). Karena itu ada pengawas heap; tes memori memakai pengawas ini dan lulus di sandbox yang memasang flag tersebut.

## Dampak privasi
- Isi kalender berpindah ke worker lewat `workerData` di dalam proses yang sama; tidak ditulis ke disk atau log. Worker tidak mencetak apa pun dan output-nya tidak diteruskan.
- Log kegagalan tetap `{"calendar":"refresh","kind":"…","code":"too_heavy"}` tanpa link.

## Risiko tersisa
- Pengawas heap butuh `worker.getHeapStatistics` (Node 22.16 ke atas). Di Node lebih lama hanya `resourceLimits` dan batas waktu yang berlaku.
- `ICAL.parse` membaca seluruh feed sebelum batas acara berlaku; yang membatasi di tahap itu adalah ukuran unduhan (10 MB), batas memori, dan batas waktu.
- Satu worker per pembacaan menambah sekitar puluhan milidetik per pengambilan. Dengan 5 kalender tiap 5 sampai 15 menit, beban ini kecil.
- Risiko lama "TimezoneService ical.js global" kini terbatas pada satu pembacaan, karena tiap worker memuat ical.js sendiri.
