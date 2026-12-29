import test from 'node:test';
import assert from 'node:assert/strict';
import { syncJournal, mergeDoc } from '../src/scripts/mimi-journal.mjs';

// Server tiruan dengan aturan gabung yang sama seperti server/src/journal.ts (dinding bangga digabung per entri).
function fakeServer() {
  const docs = new Map(); let seq = 0;
  const idOf = e => `${e.at}|${e.kind ?? ''}|${e.ref ?? ''}`;
  return {
    docs,
    async call(path, body) {
      if (!body) {
        const since = Number(new URL('http://x' + path).searchParams.get('since'));
        const out = [...docs.entries()].filter(([, d]) => d.seq > since).map(([key, d]) => ({ key, data: d.data, updatedAt: d.updatedAt }));
        return { profileV1: true, docs: out, cursor: seq, more: false };
      }
      const res = [];
      for (const c of body.changes) {
        const cur = docs.get(c.key);
        let data = c.data;
        if (c.key === 'mimi-wins-v1') {
          const gone = new Set([...(cur?.removed || []), ...(c.removed || [])]);
          const m = new Map();
          for (const e of [...(cur?.data || []), ...c.data]) if (!gone.has(idOf(e)) && !m.has(idOf(e))) m.set(idOf(e), e);
          data = [...m.values()].sort((a, b) => a.at.localeCompare(b.at));
          docs.set(c.key, { data, removed: [...gone], updatedAt: c.updatedAt, seq: ++seq });
        } else if (!cur || cur.updatedAt <= c.updatedAt) docs.set(c.key, { data, updatedAt: c.updatedAt, seq: ++seq });
        else data = cur.data;
        res.push({ key: c.key, data, updatedAt: docs.get(c.key).updatedAt });
      }
      return { docs: res };
    },
  };
}
class Store { constructor() { this.m = new Map(); } get length() { return this.m.size; } key(i) { return [...this.m.keys()][i]; } getItem(k) { return this.m.has(k) ? this.m.get(k) : null; } setItem(k, v) { this.m.set(k, String(v)); } }
const wins = s => JSON.parse(s.getItem('mimi-wins-v1') || '[]').map(w => w.text);
const W = (at, text) => ({ kind: 'win', text, at });

test('web dan HP: dinding bangga saling melihat, hapus ikut tersebar', async () => {
  const server = fakeServer(), hp = new Store(), web = new Store();
  hp.setItem('mimi-wins-v1', JSON.stringify([W('2026-12-01T01:00:00Z', 'Presentasi lancar')]));
  web.setItem('mimi-wins-v1', JSON.stringify([W('2026-12-02T01:00:00Z', 'Lari pagi')]));
  await syncJournal(server.call, hp, 'iqlima', 1000);
  await syncJournal(server.call, web, 'iqlima', 2000);
  await syncJournal(server.call, hp, 'iqlima', 3000);
  assert.deepEqual(wins(hp), ['Presentasi lancar', 'Lari pagi']);
  assert.deepEqual(wins(web), ['Presentasi lancar', 'Lari pagi']);
  // Hapus di web, sampai ke HP.
  web.setItem('mimi-wins-v1', JSON.stringify([W('2026-12-01T01:00:00Z', 'Presentasi lancar')]));
  await syncJournal(server.call, web, 'iqlima', 4000);
  await syncJournal(server.call, hp, 'iqlima', 5000);
  assert.deepEqual(wins(hp), ['Presentasi lancar']);
});

test('To-Do harian: isi lokal pertama kali digabung, setelah itu yang terakhir diubah menang', async () => {
  const server = fakeServer(), hp = new Store(), web = new Store();
  const key = 'mimi-daily-list:2026-12-05';
  hp.setItem(key, JSON.stringify({ Tugasku: [{ id: 'a', title: 'Beli kado', done: false }] }));
  web.setItem(key, JSON.stringify({ Tugasku: [{ id: 'b', title: 'Telepon ibu', done: true }], Catatan: 'jangan lupa makan' }));
  await syncJournal(server.call, hp, 'iqlima', 1000);
  const changed = await syncJournal(server.call, web, 'iqlima', 2000);
  assert.ok(changed.includes(key));
  const merged = JSON.parse(web.getItem(key));
  assert.deepEqual(merged.Tugasku.map(t => t.title), ['Beli kado', 'Telepon ibu']);
  assert.equal(merged.Catatan, 'jangan lupa makan');
  await syncJournal(server.call, hp, 'iqlima', 3000);
  assert.deepEqual(JSON.parse(hp.getItem(key)), merged);
  // Centang di HP, web ikut.
  merged.Tugasku[0].done = true;
  hp.setItem(key, JSON.stringify(merged));
  await syncJournal(server.call, hp, 'iqlima', 4000);
  await syncJournal(server.call, web, 'iqlima', 5000);
  assert.equal(JSON.parse(web.getItem(key)).Tugasku[0].done, true);
});

test('tidak ada perubahan berarti tidak ada kiriman; ganti akun mulai dari nol', async () => {
  const server = fakeServer(), web = new Store();
  let posts = 0;
  const call = (p, b) => { if (b) posts++; return server.call(p, b); };
  web.setItem('mimi-out-v1', JSON.stringify({ items: ['Kunci', 'Dompet'], day: '', checked: [] }));
  await syncJournal(call, web, 'iqlima', 1);
  await syncJournal(call, web, 'iqlima', 2);
  assert.equal(posts, 1);
  const other = fakeServer();
  await syncJournal((p, b) => { if (b) posts++; return other.call(p, b); }, web, 'akun-lain', 3);
  assert.equal(posts, 2, 'akun lain belum pernah menerima, jadi dikirim lagi');
  assert.deepEqual(mergeDoc({ a: ['x'], b: '' }, { a: ['y'], b: 'isi' }), { a: ['x', 'y'], b: 'isi' });
});

test('tema pilihan web diterima HP dan dapat diganti dari HP', async () => {
  const server = fakeServer(), hp = new Store(), web = new Store();
  const key = 'mimi-theme-v1';
  web.setItem(key, JSON.stringify({mode:'dark'}));
  await syncJournal(server.call,web,'iqlima',1000);
  await syncJournal(server.call,hp,'iqlima',2000);
  assert.equal(JSON.parse(hp.getItem(key)).mode,'dark');
  hp.setItem(key, JSON.stringify({mode:'light'}));
  await syncJournal(server.call,hp,'iqlima',3000);
  await syncJournal(server.call,web,'iqlima',4000);
  assert.equal(JSON.parse(web.getItem(key)).mode,'light');
});

test('ulang tahun dan Jaga Diri dua arah tanpa kontak atau waktu notifikasi lokal',async()=>{
  const server=fakeServer(),a=new Store(),b=new Store();
  a.setItem('mimi-iqlima-v1',JSON.stringify({birthday:'02-29',waPhone:'privat'}));
  a.setItem('mimi-selfcare-v1',JSON.stringify({settings:{water:false},shown:{private:true}}));
  await syncJournal(server.call,a,'uji',1);
  await syncJournal(server.call,b,'uji',2);
  assert.deepEqual(JSON.parse(b.getItem('mimi-birthday-v1')),{md:'02-29'});
  assert.deepEqual(JSON.parse(b.getItem('mimi-care-settings-v1')),{water:false});
  assert.equal(server.docs.size,2);
  b.setItem('mimi-birthday-v1',JSON.stringify({md:''}));
  await syncJournal(server.call,b,'uji',3);
  await syncJournal(server.call,a,'uji',4);
  assert.deepEqual(JSON.parse(a.getItem('mimi-birthday-v1')),{md:''});
});

test('server lama tetap menerima jurnal, profil lokal menyusul saat didukung',async()=>{
  const server=fakeServer(),a=new Store();
  const old=async (path,body)=>({...await server.call(path,body),profileV1:false});
  a.setItem('mimi-birthday-v1',JSON.stringify({md:'03-11'}));
  a.setItem('mimi-wins-v1',JSON.stringify([{at:'2026-11-20',kind:'baca'}]));
  let pending=false;
  await syncJournal(old,a,'uji',1,()=>{pending=true});
  assert.equal(pending,true);
  assert.equal(server.docs.has('mimi-wins-v1'),true);
  assert.equal(server.docs.has('mimi-birthday-v1'),false);
  await syncJournal(server.call,a,'uji',2);
  assert.deepEqual(server.docs.get('mimi-birthday-v1').data,{md:'03-11'});
});
