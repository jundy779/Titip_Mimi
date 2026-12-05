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
  assert.equal(placeLabel({ lat: -6.40251, lng: 106.7942, accuracy: 18.4, place: '' }), '-6.40251, 106.79420 (kurang lebih 18 m)');
  const geo = { getCurrentPosition(ok) { ok({ coords: { latitude: -6.4, longitude: 106.8, accuracy: 30 } }); } };
  assert.deepEqual(await locateOnce(geo), { lat: -6.4, lng: 106.8, accuracy: 30 });
  assert.equal(await locateOnce({ getCurrentPosition(_ok, no) { no(new Error('ditolak')); } }), null);
  assert.equal(await locateOnce(undefined), null);
});
