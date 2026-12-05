import test from 'node:test';
import assert from 'node:assert/strict';
import { parseInvitation, encodeShare, decodeShare, cleanLetter, vaults, looksSecret } from '../src/scripts/iqlima.mjs';

const now = new Date(2026, 10, 28, 21, 0);

test('undangan pernikahan: nama, tanggal, jam, dan tempat dari teks OCR yang berantakan', () => {
  const ocr = `THE WEDDING OF\n\nRaka & Salsa\n\nResepsi Pernikahan\nMinggu, 13 Desember 2026\nPukul 11.00 - 13.00 WIB\nBertempat di\nGedung Serbaguna Melati\nJl. Kenanga No. 5, Depok`;
  const r = parseInvitation(ocr, now);
  assert.equal(r.title, 'Resepsi pernikahan Raka & Salsa');
  assert.equal(r.time, '2026-12-13T11:00');
  assert.equal(r.place, 'Gedung Serbaguna Melati, Jl. Kenanga No. 5, Depok');
  assert.ok(r.dateFound && r.timeFound);
});

test('undangan tanpa tahun dan tanpa jam: tahun terdekat ke depan, jam 09.00 ditandai tebakan', () => {
  const r = parseInvitation('Undangan Syukuran\nAqiqah ananda Arsyila\nSabtu, 5 des\ntempat: kediaman Bpk. Hasan', now);
  assert.equal(r.kind, 'Aqiqah');
  assert.equal(r.title, 'Aqiqah ananda Arsyila');
  assert.equal(r.time, '2026-12-05T09:00');
  assert.equal(r.timeFound, false);
  assert.equal(r.place, 'kediaman Bpk. Hasan');
  const lewat = parseInvitation('Arisan RT\n3 Januari jam 16:00', new Date(2026, 1, 1));
  assert.equal(lewat.time, '2027-01-03T16:00');
});

test('tanggal angka dan teks tanpa acara tetap menghasilkan judul yang masuk akal', () => {
  const r = parseInvitation('Rapat Pengurus Kos\n12/12/2026\njam 19.30', now);
  assert.equal(r.title, 'Rapat Pengurus Kos');
  assert.equal(r.time, '2026-12-12T19:30');
  const kosong = parseInvitation('', now);
  assert.equal(kosong.time, ''); assert.equal(kosong.dateFound, false); assert.equal(kosong.title, 'Undangan');
});

test('tautan surat dan ajakan: bolak-balik utuh, isi dibersihkan, tautan rusak ditolak', () => {
  const hash = encodeShare('surat', { from: 'Jundy', body: 'Semangat ujiannya ya, aku bangga ♡', sticker: '🌸', at: '2026-11-28T14:00:00.000Z' });
  assert.match(hash, /^#surat\?d=[A-Za-z0-9_-]+$/);
  assert.deepEqual(decodeShare(hash), { kind: 'surat', data: { from: 'Jundy', body: 'Semangat ujiannya ya, aku bangga ♡', sticker: '🌸', at: '2026-11-28T14:00:00.000Z' } });
  const plan = decodeShare(encodeShare('rencana', { from: 'Jundy', title: 'Nonton bareng', time: '2026-12-05T19:00', place: 'Margo City', note: 'aku jemput' }));
  assert.equal(plan.kind, 'rencana'); assert.equal(plan.data.time, '2026-12-05T19:00');
  assert.equal(decodeShare('#surat?d=@@@'), null);
  assert.equal(decodeShare('#surat?d=' + btoa('{"body":""}')), null);
  assert.equal(decodeShare('#lain?d=abcd'), null);
  assert.equal(cleanLetter({ body: 'x'.repeat(2000), sticker: '<script>' }).body.length, 1000);
  assert.equal(cleanLetter({ body: 'hai', sticker: '<script>' }).sticker, '♡');
  assert.equal(encodeShare('rencana', { title: '' }), '');
});

test('pengelola kata sandi dan pengingat jangan menulis kata sandi', () => {
  assert.equal(vaults.google.url, 'https://passwords.google.com');
  assert.equal(vaults.bitwarden.url, 'https://vault.bitwarden.com');
  assert.equal(vaults.onepassword.url, 'https://my.1password.com');
  assert.ok(Object.values(vaults).every(v => !v.url || v.url.startsWith('https://')));
  assert.ok(looksSecret('password: rahasia123'));
  assert.ok(looksSecret('pin 482913'));
  assert.ok(looksSecret('kode pemulihan ABCD-EFGH'));
  assert.ok(!looksSecret('ganti password tiap 3 bulan'.replace('password', 'kata kunci')));
  assert.ok(!looksSecret('masuk pakai Google'));
});

test('langganan di kartu akun: tanggal tagih berikutnya dan kalimat detail sama dengan HP', async () => {
  const { billOf, nextBill, billLine, rupiah } = await import('../src/scripts/iqlima.mjs');
  const now = new Date(2026, 11, 3, 10);
  const nf = billOf({ billEvery: 'monthly', billDay: 15, billPrice: 54990 });
  assert.equal(billLine(nf, now), 'Ditagih tiap bulan tanggal 15 · berikutnya 15 Des · Rp 54.990');
  assert.equal(billLine(billOf({ billEvery: 'yearly', billDay: 10, billMonth: 3 }), now), 'Ditagih tiap tahun 10 Mar · berikutnya 10 Mar');
  assert.deepEqual(nextBill({ every: 'monthly', day: 31 }, new Date(2027, 1, 5)), new Date(2027, 1, 28));
  assert.deepEqual(nextBill({ every: 'monthly', day: 2 }, now), new Date(2027, 0, 2));
  assert.deepEqual(nextBill({ every: 'monthly', day: 3 }, now), new Date(2026, 11, 3));
  assert.equal(billOf({ billEvery: 'yearly', billDay: 2 }), null);
  assert.equal(billOf({}), null);
  assert.equal(rupiah(1250000), 'Rp 1.250.000');
});

test('kapsul waktu: sisa hari dan jam buka 07.00', async () => {
  globalThis.location ??= { origin: 'https://contoh.id', pathname: '/' };
  const { capsuleLeft, capsuleOpenAt } = await import('../src/scripts/mimi-partner.js');
  const now = new Date(2026, 11, 3, 10);
  assert.equal(capsuleLeft(new Date(2026, 11, 3, 23).toISOString(), now), 'hari ini');
  assert.equal(capsuleLeft(new Date(2026, 11, 4, 7).toISOString(), now), 'besok');
  assert.equal(capsuleLeft(new Date(2027, 1, 14, 7).toISOString(), now), '73 hari lagi');
  assert.equal(new Date(capsuleOpenAt('2027-02-14')).getTime(), new Date(2027, 1, 14, 7).getTime());
});

test('perangkat web: data browser, spesifikasi, waktu, dan lokasi sekali', async () => {
  const { webDevice, specs, agoText, whenText, placeLabel, titleOf, locateOnce } = await import('../src/scripts/mimi-devices.js');
  const nav = {
    userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    hardwareConcurrency: 8,
    userAgentData: { async getHighEntropyValues() { return { model: 'SM-A546E', platformVersion: '14.0.0' }; } },
  };
  globalThis.devicePixelRatio = 2.625;
  const d = await webDevice(nav, { width: 412, height: 892 });
  assert.deepEqual(d, { kind: 'web', name: 'Chrome di Android (SM-A546E)', os: 'Android', app: 'Chrome', model: 'SM-A546E', osVersion: '14', appVersion: '131', screen: '1082x2342', cpu: '8 inti' });
  const win = await webDevice({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0' }, {});
  assert.equal(win.name, 'Edge di Windows');
  assert.deepEqual(specs({ brand: 'Samsung', model: 'SM-A546E', os: 'Android', osVersion: '14 (API 34)', ramMb: 7820, storageGb: 128, screen: '1080x2340', cpu: 'Exynos 1380', app: 'Ruang Iqlima', appVersion: '0.1.0 (2100)' }), [
    'Samsung SM-A546E', 'Android 14 (API 34)', 'RAM 7,6 GB · Penyimpanan 128 GB · Layar 1080 x 2340 · Prosesor Exynos 1380', 'Ruang Iqlima 0.1.0 (2100)',
  ]);
  assert.equal(titleOf({ device: null, agent: 'Chrome di Windows' }), 'Chrome di Windows');
  assert.equal(titleOf({ device: { name: 'Galaxy A54 Iqlima' } }), 'Galaxy A54 Iqlima');
  const now = new Date(2026, 11, 5, 14, 5);
  assert.equal(agoText(new Date(2026, 11, 5, 13, 53).toISOString(), now), '12 menit lalu');
  assert.equal(agoText(new Date(2026, 11, 4, 9).toISOString(), now), 'kemarin');
  assert.equal(whenText(new Date(2026, 11, 5, 9, 3).toISOString()), '5 Des 2026, 09.03');
  assert.equal(placeLabel({ lat: -6.40251, lng: 106.7942, accuracy: 18.4, place: '' }), '-6.4025, 106.7942 · akurasi 18\u00a0m');
  const win11 = await webDevice({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0 Safari/537.36', userAgentData: { async getHighEntropyValues() { return { model: '', platformVersion: '19.0.0' }; } } }, {});
  assert.equal(win11.osVersion, '11', 'platformVersion 19 di Windows berarti Windows 11, bukan "Windows 19"');
  const geo = { getCurrentPosition(ok) { ok({ coords: { latitude: -6.4, longitude: 106.8, accuracy: 30 } }); } };
  assert.deepEqual(await locateOnce(geo), { lat: -6.4, lng: 106.8, accuracy: 30 });
  assert.equal(await locateOnce({ getCurrentPosition(_ok, no) { no(new Error('ditolak')); } }), null);
  assert.equal(await locateOnce(undefined), null);
});

test('ketik ala ngobrol di web sama dengan HP (ketik_ngobrol_test.dart)', async () => {
  const { readQuick } = await import('../src/scripts/iqlima.mjs');
  const now = new Date(2026, 11, 3, 10);
  assert.deepEqual(readQuick('besok jam 7 makan malam di rumah nenek', now), { title: 'Makan malam', time: '2026-12-04T19:00', place: 'Rumah nenek' });
  assert.equal(readQuick('rapat jam 9 pagi besok', now).time, '2026-12-04T09:00');
  assert.equal(readQuick('jemput adik jam 3', now).time, '2026-12-03T15:00');
  assert.equal(readQuick('kelas pilates sabtu 07.30', now).time, '2026-12-05T07:30');
  assert.equal(readQuick('ulang tahun ibu 12 januari', now).time, '2027-01-12T09:00');
  assert.equal(readQuick('kondangan minggu jam 11 di gedung serbaguna', now).place, 'Gedung serbaguna');
  assert.equal(readQuick('beli kado di toko buku', now), null);
  assert.equal(readQuick('ide', now), null);
  assert.equal(readQuick(null, now), null);
});

test('rapor mingguan web: Senin sampai Minggu, Senin melihat minggu lalu', async () => {
  const { weekReport, reportRange, reportTime } = await import('../src/scripts/iqlima.mjs');
  const sunday = new Date(2026, 11, 6, 13);
  const wins = [
    { kind: 'done', at: new Date(2026, 11, 1, 9).toISOString() },
    { kind: 'task', at: new Date(2026, 11, 2, 9).toISOString() },
    { kind: 'win', text: 'Presentasi lancar', at: new Date(2026, 11, 2, 15).toISOString() },
    { kind: 'care', at: new Date(2026, 11, 2, 10).toISOString() },
    { kind: 'win', text: 'Minggu lalu', at: new Date(2026, 10, 29, 9).toISOString() },
  ];
  const items = [
    { kind: 'agenda', title: 'Kelas', time: '2026-12-02T08:00', done: true },
    { kind: 'agenda', title: 'Dokter', time: '2026-12-04T10:00', done: false },
    { kind: 'agenda', title: 'Depan', time: '2026-12-08T10:00', done: false },
  ];
  const r = weekReport(wins, items, sunday);
  assert.deepEqual([r.done, r.small, r.care, r.total, r.agenda, r.agendaDone, r.busiest], [2, 1, 1, 4, 2, 1, 'Rabu']);
  assert.deepEqual(r.highlights, ['Presentasi lancar']);
  assert.equal(r.range, '30 Nov – 6 Des 2026');
  assert.equal(r.cheer, 'Pelan-pelan juga tetap maju. Mimi lihat usahamu ♡');
  const [from] = reportRange(new Date(2026, 11, 7, 9));
  assert.deepEqual(from, new Date(2026, 10, 30), 'Senin melihat minggu yang baru lewat');
  assert.equal(reportTime(sunday), true);
  assert.equal(reportTime(new Date(2026, 11, 6, 11)), false);
  assert.equal(reportTime(new Date(2026, 11, 8, 9)), false);
});

test('ringkasan langganan di Koleksi web sama dengan HP', async () => {
  const { billSummary } = await import('../src/scripts/iqlima.mjs');
  const now = new Date(2026, 11, 3, 10);
  const s = billSummary([
    { kind: 'account', title: 'Netflix', billEvery: 'monthly', billDay: 15, billPrice: 54990 },
    { kind: 'account', title: 'iCloud', billEvery: 'yearly', billDay: 4, billMonth: 12, billPrice: 120000 },
    { kind: 'note', title: 'Belanja' },
  ], now);
  assert.equal(s.title, '2 langganan · sekitar Rp 64.990 per bulan');
  assert.equal(s.line, 'Berikutnya iCloud, besok');
  assert.equal(s.soon.title, 'iCloud');
  assert.equal(billSummary([{ kind: 'account', title: 'Gmail' }], now), null);
  assert.equal(billSummary([{ kind: 'account', title: 'Spotify', billEvery: 'monthly', billDay: 20 }], now).line, 'Berikutnya Spotify, 20 Des (17 hari lagi)');
});
