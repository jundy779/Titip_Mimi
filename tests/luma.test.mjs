import test from 'node:test';
import assert from 'node:assert/strict';
import { eventWhen, lastCheckText } from '../src/scripts/mimi-luma.js';

test('waktu cek terakhir Luma ditulis sama dengan HP', () => {
  const now = new Date(2026, 11, 3, 14, 5);
  assert.equal(lastCheckText(null, now), 'belum pernah');
  assert.equal(lastCheckText(+now - 20000, now), 'barusan');
  assert.equal(lastCheckText(+now - 12 * 60000, now), '12 menit lalu');
  assert.equal(lastCheckText(+new Date(2026, 11, 3, 9, 30), now), 'jam 09.30');
  assert.equal(lastCheckText(+new Date(2026, 11, 1, 9, 30), now), '1 Des, 09.30');
});

test('jam acara Luma ditulis sama dengan HP', () => {
  assert.equal(eventWhen('2026-12-05T19:00'), 'Sabtu, 5 Des, 19.00');
  assert.equal(eventWhen('2026-12-06T00:00', true), 'Minggu, 6 Des (seharian)');
  assert.equal(eventWhen(''), '');
});
