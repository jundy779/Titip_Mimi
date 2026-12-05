import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Aturan desain Ruang Iqlima: tidak ada emoji di tampilan web, extension, maupun HP. ♡ (hati teks) boleh.
// Ikon memakai garis (src/scripts/line-icons.mjs), stiker surat memakai gambar Mimi.
const emoji = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{2300}-\u{23FF}\u{2190}-\u{21FF}\u{FE0F}]/u;
const dataLines = ['export const stickers =', 'export const stickerPoses =', 'export const stickerNames ='];

test('tidak ada emoji di sumber web dan extension', () => {
  const found = [];
  const walk = dir => {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      if (f === 'node_modules') continue;
      if (statSync(p).isDirectory()) { walk(p); continue; }
      if (!/\.(astro|js|mjs|ts|css|html|json)$/.test(f)) continue;
      readFileSync(p, 'utf8').split('\n').forEach((line, i) => {
        if (dataLines.some(d => line.includes(d))) return;
        const hits = [...line].filter(c => c !== '♡' && emoji.test(c));
        if (hits.length) found.push(`${p}:${i + 1} ${[...new Set(hits)].join(' ')}`);
      });
    }
  };
  for (const root of ['src', 'public', 'extension']) walk(root);
  assert.deepEqual(found, []);
});
