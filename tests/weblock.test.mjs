import test from 'node:test';
import assert from 'node:assert/strict';
import { b64url, fromB64url, LOCK_KEY, readLock, shouldRelock, verifiedUser, wipeLocal } from '../src/scripts/mimi-weblock.js';

const memory = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), clear: () => m.clear(), keys: () => [...m.keys()] };
};

test('bendera authenticatorData: harus disentuh dan pengguna terverifikasi', () => {
  const data = flags => { const b = new Uint8Array(37); b[32] = flags; return b.buffer; };
  assert.equal(verifiedUser(data(0x05)), true);
  assert.equal(verifiedUser(data(0x01)), false, 'tanpa verifikasi pengguna (misalnya hanya disentuh)');
  assert.equal(verifiedUser(data(0x04)), false);
  assert.equal(verifiedUser(new Uint8Array(10).buffer), false);
  assert.equal(verifiedUser(undefined), false);
});

test('base64url bolak-balik untuk id kunci', () => {
  const bytes = new Uint8Array([0, 251, 255, 62, 63, 1, 2, 3]);
  assert.deepEqual([...fromB64url(b64url(bytes))], [...bytes]);
  assert.doesNotMatch(b64url(bytes), /[+/=]/);
});

test('mengunci lagi setelah tab ditinggal 5 menit, tidak bila sebentar', () => {
  assert.equal(shouldRelock(null, 10), false);
  assert.equal(shouldRelock(0, 4 * 60000), false);
  assert.equal(shouldRelock(0, 5 * 60000), true);
});

test('data kunci dibaca hati-hati; keluar menghapus semua kecuali tema', () => {
  assert.equal(readLock(memory({ [LOCK_KEY]: 'rusak' })), null);
  assert.equal(readLock(memory({ [LOCK_KEY]: JSON.stringify({ id: 'pendek' }) })), null);
  assert.deepEqual(readLock(memory({ [LOCK_KEY]: JSON.stringify({ id: 'AbCdEf0123456789_-xyz', at: 1 }) })), { id: 'AbCdEf0123456789_-xyz', at: 1 });
  const local = memory({ 'titip-mimi-theme': 'dark', 'mimi-iqlima-v1': '[]', [LOCK_KEY]: '{}', 'titip-mimi-session': 'x' });
  const session = memory({ a: '1' });
  wipeLocal(local, session);
  assert.deepEqual(local.keys(), ['titip-mimi-theme']);
  assert.deepEqual(session.keys(), []);
});
