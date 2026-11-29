// Buat test/fixtures/iqlima_cases.json dari logika web (src/scripts/iqlima.mjs).
// Flutter (test/iqlima_test.dart) harus memberi hasil yang sama persis.
// Jalankan: node mobile/tool/make_fixtures.mjs   (tests/flutter-fixtures.test.mjs memastikan berkasnya tidak basi)
import { writeFileSync } from 'node:fs';
import * as web from '../../src/scripts/iqlima.mjs';
import { accountCards } from '../../src/scripts/account-import.mjs';

const at = s => { const [d, t] = s.split('T'); const [y, mo, da] = d.split('-').map(Number); const [h, mi] = t.split(':').map(Number); return new Date(y, mo - 1, da, h, mi); };
// Sabtu 28 November 2026 09.05, sama dengan uji web.
const now = '2026-11-28T09:05';
const dumps = [
  'bayar kos besok\njemput adik jam 4 sore\nbeli kado ibu tgl 5',
  '- jangan lupa telpon dokter senin jam 10 pagi',
  '1) rapat jumat 14:30; 2) setor tugas lusa',
  'kirim berkas 7 desember jam 8 malam',
  'makan siang jam 12 siang',
  'nonton bareng sabtu jam 7 malam',
  'arisan sabtu',
  'cuci baju nanti jam 9',
  'bayar listrik bulan depan',
  'beli obat tanggal 30',
  'servis motor minggu depan pukul 13.15',
  'jam 25 rusak',
  'a\n\n   \nhalo',
  'Bayar BPJS pada',
];
const cares = ['2026-11-28T09:00', '2026-11-28T09:44', '2026-11-28T09:45', '2026-11-28T12:40', '2026-11-28T22:30', '2026-11-28T07:29', '2026-11-29T10:31'];
const birthdays = [['08-15', '2026-11-28T10:00'], ['11-28', '2026-11-28T10:00'], ['12-03', '2026-11-28T10:00'], ['11-27', '2026-11-28T10:00'], ['02-29', '2026-03-01T10:00'], ['rusak', '2026-11-28T10:00']];
const out = {
  now,
  dumps: dumps.map(text => ({ text, rows: web.parseDump(text, at(now)).map(({ title, kind, time, source }) => ({ title, kind, time, source })) })),
  care: cares.map(t => ({ now: t, due: web.dueCare(web.defaultCare, at(t), {}) })),
  careShown: { now: '2026-11-28T09:10', shown: { 'water-09:00': '2026-11-28' }, due: web.dueCare(web.defaultCare, at('2026-11-28T09:10'), { 'water-09:00': '2026-11-28' }) },
  birthdays: birthdays.map(([mmdd, t]) => ({ mmdd, now: t, info: web.birthdayInfo(mmdd, at(t)) })),
  leo: ['2026-07-22T10:00', '2026-07-23T10:00', '2026-08-22T10:00', '2026-08-23T10:00'].map(t => ({ now: t, leo: web.isLeoSeason(at(t)) })),
  help: [
    { title: 'Ambil jahitan', time: '2026-12-01T16:00', note: 'bawa nota' },
    { title: 'Bayar kos', time: '', note: '' },
    { title: 'Jemput adik', time: '2026-12-06T09:05', note: '' },
  ].map(item => ({ ...item, text: web.helpMessage(item) })),
  phones: ['0812-3456-7890', '+62 812 3456 7890', '123', '62812345678901234'].map(v => ({ v, clean: web.cleanPhone(v), wa: web.waLink(v, 'halo ♡ & tolong') })),
  igs: ['@jundy.uji', 'https://www.instagram.com/jundy.uji/', 'nama dengan spasi', ''].map(v => ({ v, clean: web.cleanIg(v), link: web.igLink(v) })),
  crisis: ['aku capek banget', 'rasanya pengen mati aja', 'Self-harm lagi', 'mati lampu'].map(v => ({ v, support: web.needsSupport(v) })),
  careKinds: web.careKinds,
  invitations: [
    'UNDANGAN PERNIKAHAN\nRina & Bagas\nSabtu, 12 Desember 2026\nPukul 10.00 WIB\nBertempat di\nGedung Serbaguna Melati\nJl. Kenanga No. 5',
    'Walimatul Khitan\nAhmad\n05/01/2027 jam 09:30\nLokasi: Masjid Al Ikhlas',
    'Undangan Ulang Tahun ke-7\nTanggal 3 jan\nRumah Nenek',
    'Resepsi | Dinda dan Fajar ~ 20 ags\n19.00 WIT\nTempat : Ballroom Hotel Sejuk',
    'Halo semuanya, kumpul yuk',
    'Seminar Nasional 31 13 2026 pukul 25.00',
  ].map(text => ({ text, got: web.parseInvitation(text, at(now)) })),
  secrets: ['password: rahasia123', 'PIN 1234', 'otp=998877', 'kode pemulihan ABCD-EFGH', 'pakai Google', 'pinjam buku', 'sandi ok'].map(v => ({ v, secret: web.looksSecret(v) })),
  stickers: web.stickers,
  vaults: web.vaults,
  repeats: web.repeats,
  routines: [
    { time: '2026-11-28T07:00', repeat: 'daily' },
    { time: '2026-11-20T07:00', repeat: 'daily' },
    { time: '2026-11-28T10:00', repeat: 'weekly' },
    { time: '2026-10-01T18:30', repeat: 'weekly' },
    { time: '2027-01-31T09:00', repeat: 'monthly' },
    { time: '2027-02-28T09:00', repeat: 'monthly', repeatDay: 31 },
    { time: '2026-10-15T08:00', repeat: 'monthly' },
    { time: '2028-01-30T08:00', repeat: 'monthly', repeatDay: 30 },
    { time: '2026-11-28T07:00', repeat: 'yearly' },
    { time: '', repeat: 'daily' },
  ].map(item => ({ ...item, next: web.nextOccurrence(item, at(now)) ?? null })),
  weeks: [
    [],
    [
      { kind: 'done', at: '2026-11-22T23:59:00', text: 'minggu lalu' },
      { kind: 'done', at: '2026-11-23T00:00:00', text: 'Ambil jahitan' },
      { kind: 'task', at: '2026-11-24T10:00:00', text: 'Cuci baju' },
      { kind: 'win', at: '2026-11-25T10:00:00', text: 'Bangun pagi' },
      { kind: 'win', at: '2026-11-26T10:00:00', text: 'Berani bilang tidak' },
      { kind: 'win', at: '2026-11-27T08:00:00', text: 'Selesai skripsi bab 2' },
      { kind: 'care', at: '2026-11-27T10:00:00', text: 'Minum air' },
      { kind: 'win', at: '2026-11-28T09:00:00', text: 'Sarapan' },
      { kind: 'win', at: '2026-11-28T10:00:00', text: 'nanti' },
    ],
    Array.from({ length: 15 }, (_, i) => ({ kind: 'done', at: '2026-11-2' + (3 + (i % 5)) + 'T0' + (i % 9) + ':00:00', text: 'Tugas ' + i })),
    [{ kind: 'care', at: '2026-11-28T08:00:00', text: 'Makan' }],
  ].map(wins => { const stats = web.weekStats(wins, at(now)); return { wins, stats, praise: web.praise(stats) }; }),
  feelings: web.feelings,
  firstborn: web.firstbornLine,
  csv: [
    ['name,url,username,password,note\r\nGmail,https://accounts.google.com,iqlima.uji@contoh.id,rahasia,"catatan, dengan koma\nbaris baru"\r\n,https://www.netflix.com/login,iqlima.uji@contoh.id,x,\r\n', []],
    ['﻿url,username,password\nhttps://shopee.co.id,iqlima.uji,p1\nhttps://shopee.co.id,iqlima.uji,p2\nhttps://tokopedia.com,iqlima.uji,p3', [['shopee.co.id', 'iqlima.uji']]],
    ['name,username\n"Toko ""Mimi""",jundy.uji@contoh.id\n\n', []],
    ['NAME,UserName,Password\nKampus, iqlima.uji ,x\n', []],
    ['name,url,username\n,bukan alamat,orang\n', []],
    ['title,password\nA,b\n', []],
    ['name,username\nA\n', []],
    ['name,username\n"A,b\n', []],
    ['name,username\n"A"x,b\n', []],
    ['', []],
    ['name,name,username\n', []],
  ].map(([text, existing]) => {
    const items = existing.map(([title, identity]) => ({ kind: 'account', title, identity }));
    try { return { text, existing, cards: accountCards(text, items).map(({ title, identity }) => ({ title, identity })) }; }
    catch (e) { return { text, existing, error: e.message }; }
  }),
};
const path = new URL('../test/fixtures/iqlima_cases.json', import.meta.url);
const json = JSON.stringify(out, null, 1) + '\n';
if (process.argv.includes('--check')) process.stdout.write(json);
else { writeFileSync(path, json); console.log('ditulis', path.pathname); }
