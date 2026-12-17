import test from 'node:test';
import assert from 'node:assert/strict';

class Store extends Map {
  getItem(k) { return this.get(k) ?? null; }
  setItem(k, v) { this.set(k, v); }
  removeItem(k) { this.delete(k); }
  get length() { return this.size; }
  key(i) { return [...this.keys()][i] ?? null; }
}
const stateKey = 'titip-mimi-sync-v1';
const itemsKey = 'ruang-iqlima-demo-v1';
const store = new Store();
const initial = { user: { id: 'A' }, migrated: true, cursor: 40 };
store.setItem(stateKey, JSON.stringify(initial));
Object.defineProperty(globalThis, 'localStorage', { value: store, configurable: true });
globalThis.document = { querySelector: () => ({ getAttribute: () => 'test' }), addEventListener() {} };
globalThis.location = { search: '' };
globalThis.addEventListener = () => {};
globalThis.setInterval = () => {};
const { openSpace } = await import('../src/scripts/mimi-space.mjs');
const { createSync } = await import('../src/scripts/mimi-sync.js');

test('keluar, masuk akun lain, lalu kembali memulihkan antrean dan jurnal pemilik', () => {
  const storage = new Store();
  const open = () => openSpace(storage, () => {});
  const first = open();
  const saved = JSON.stringify({ ...initial, dirty: ['offline'], tombstones: [{clientId:'old'}] });
  storage.setItem(stateKey, saved);
  storage.setItem(itemsKey, '[{"title":"A"}]');
  storage.setItem('mimi-daily-list:2026-12-17', '["A"]');
  first.enter({id:'A'});
  const a = open();
  a.data.setItem(stateKey, saved);
  a.enter(null);
  assert.throws(() => a.data.setItem(itemsKey, '[]'));
  assert.equal(open().data.getItem(itemsKey), null);
  open().enter({id:'B'});
  const b = open();
  assert.equal(b.data.getItem(itemsKey), null);
  assert.equal(b.data.getItem('mimi-daily-list:2026-12-17'), null);
  const state = JSON.parse(b.data.getItem(stateKey));
  assert.equal(state.cursor, 0);
  assert.deepEqual(state.dirty, []);
  assert.deepEqual(state.tombstones, []);
  b.enter(null);
  open().enter({id:'A'});
  assert.equal(open().data.getItem(stateKey), saved);
  assert.equal(open().data.getItem(itemsKey), '[{"title":"A"}]');
  assert.equal(open().data.getItem('mimi-daily-list:2026-12-17'), '["A"]');
});

async function run(items, respond, state = {}, fail = false) {
  store.setItem(stateKey, JSON.stringify({...initial, ...state}));
  let calls = 0;
  globalThis.fetch = async (url, options) => {
    if (url !== '/v1/sync') return Response.json({});
    if (++calls > 5) throw Error('putaran tidak berhenti');
    return Response.json({results: [], items: [], cursor: 42, ...respond(JSON.parse(options.body))});
  };
  const sync = createSync({getItems: () => items, setItems(next) {
    if (fail) throw new DOMException('penuh', 'QuotaExceededError');
    items = next;
  }});
  // createSync memulai sinkronisasi pertama saat ruang dibuka.
  await new Promise(resolve => setImmediate(resolve));
  return {items, calls, state: sync.state, sync};
}
const note = (clientId, updatedAt) => ({clientId, updatedAt, title:clientId});
test('sisipan di depan tidak menggeser sasaran pembaruan atau hapus', async () => {
  const result = await run([note('a',1),note('c',1)], () => ({
    items: [note('b',2),note('a',3),{clientId:'c',deleted:true,updatedAt:4}]
  }));
  assert.deepEqual(result.items, [note('b',2), note('a',3)]);
  assert.equal(result.state.cursor,42);
});
test('kuota penuh tidak memajukan cursor atau membuang antrean', async () => {
  const result = await run([note('a',1)], () => ({
    items: [note('b',2)], results:[{clientId:'a',status:'saved'}]
  }), {dirty:['a']}, true);
  assert.equal(result.state.cursor,40);
  assert.deepEqual(result.state.dirty,['a']);
  assert.equal(JSON.parse(store.getItem(stateKey)).cursor,40);
});
test('500 penolakan tidak berputar dan tidak menghalangi perubahan ke-501', async () => {
  const items = Array.from({length:501},(_,i)=>note('item-'+i,1));
  const result = await run(items, ({changes})=>({
    results:changes.map(({clientId})=>({clientId,status:clientId==='item-500'?'saved':'invalid'}))
  }),{dirty:items.map(i=>i.clientId)});
  assert.equal(result.calls,2);
  assert.equal(result.state.dirty.length,500);
  assert.ok(!result.state.dirty.includes('item-500'));
});
test('501 tanda hapus terkirim dalam dua batch', async () => {
  const tombstones = Array.from({length:501},(_,i)=>({clientId:'item-'+i,updatedAt:1,deleted:true}));
  const result = await run([],({changes})=>({results:changes.map(({clientId})=>({clientId,status:'saved'}))}),{tombstones});
  assert.equal(result.calls,2);
  assert.deepEqual(result.state.tombstones,[]);
});
test('gagal menyimpan penghapusan lokal tidak menjadwalkan hapus di server', async () => {
  const result = await run([note('a',1)],()=>({}));
  assert.throws(()=>result.sync.stamp(result.items,[],()=>{throw Error('penuh')}));
  assert.deepEqual(result.sync.state.tombstones,[]);
});

test('jurnal tamu tanpa kartu tetap memerlukan persetujuan migrasi', () => {
  const storage = new Store();
  storage.setItem('mimi-wins-v1','[{"at":2}]');
  openSpace(storage,()=>{}).enter({id:'A'});
  assert.equal(JSON.parse(storage.getItem(stateKey)).migrated,false);
});

test('akun lama yang masih masuk tetap mendapat titipan dan cursor sebelum pembaruan', () => {
  const storage = new Store();
  storage.setItem(stateKey, JSON.stringify(initial));
  storage.setItem(itemsKey, '[{"title":"lama"}]');
  const open = () => openSpace(storage,()=>{});
  open().enter(null);
  open().enter({id:'B'});
  assert.equal(open().data.getItem(itemsKey), null);
  open().enter(null);
  open().enter({id:'A'});
  assert.equal(JSON.parse(open().data.getItem(stateKey)).cursor,40);
  assert.equal(open().data.getItem(itemsKey),'[{"title":"lama"}]');
});
