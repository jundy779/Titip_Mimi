// Server dan Kamar lokal. Kehilangan konteks disimulasikan melalui event.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { resolve } from 'node:path';
const port = Number(process.env.MIMI_QA_PORT || 4567);
const base = 'http://127.0.0.1:' + port;
const s = spawn(process.execPath, ['server/dist/test/e2e-server.js'], {
  env: { PORT: String(port), STATIC_DIR: resolve('dist') },
  stdio: ['ignore', 'pipe', 'inherit'],
});
let b;
try {
  await once(s.stdout, 'data', { signal: AbortSignal.timeout(20000) });
  s.stdout.resume();
  b = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args:
      process.env.MIMI_SWIFTSHADER === '1'
        ? [
            '--enable-unsafe-webgpu',
            '--enable-features=Vulkan',
            '--use-vulkan=swiftshader',
            '--use-gl=angle',
            '--use-angle=swiftshader',
            '--enable-unsafe-swiftshader',
          ]
        : [],
  });
  const p = await b.newPage({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });
  p.setDefaultTimeout(27000);
  let count = 0;
  const errors = [];
  p.on('pageerror', (e) => {
    errors.push(e.message);
    console.log(e.message.slice(0, 128));
  });
  p.on('request', (r) => {
    if (r.url().includes('mimi-device.mjs')) count++;
  });
  await p.route('**/*', (r) => (new URL(r.request().url()).origin === base ? r.continue() : r.abort()));
  await p.goto(base + '/kamar-mimi.html?mimi-debug');
  await p.waitForFunction(() => window.__kitten?.care && window.__mimi);
  console.log('renderer', await p.getAttribute('canvas', 'data-renderer'));
  assert.equal(count, 0);
  await p.click('#meter summary');
  await p.click('#trial summary');
  await p.locator('#trial-run').scrollIntoViewIfNeeded();
  for (const width of [320, 390, 768, 1440]) {
    await p.setViewportSize({ width, height: 800 });
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await p.click('#trial-run');
  await p.locator('#trial-clock').filter({ hasText: /Uji/ }).waitFor();
  assert.equal(count, 1);
  assert.ok(await p.isDisabled('#power-save'));
  assert.ok(await p.isDisabled('#measure'));

  await p.evaluate(() => {
    document.getElementById('trial-run').click();
  });
  assert.ok(await p.isEnabled('#power-save'));
  assert.ok(await p.isEnabled('#measure'));
  await p.check('#power-save');
  await p.click('#trial-run');
  await p
    .locator('#trial-clock')
    .filter({ hasText: /Hemat daya/ })
    .waitFor();
  await p.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  assert.ok(await p.isEnabled('#power-save'));
  assert.ok(await p.isHidden('#trial-clock'));

  await p.click('#trial-run');
  await p
    .locator('#trial-clock')
    .filter({ hasText: /Hemat daya/ })
    .waitFor();
  await p.dispatchEvent('canvas', 'webglcontextlost');
  assert.ok(await p.isHidden('#trial-clock'));
  assert.ok(await p.isDisabled('#measure'));
  assert.ok(await p.isDisabled('#trial-run'));
  assert.equal(await p.textContent('#trial-low'), '');
  await p.dispatchEvent('canvas', 'webglcontextrestored');
  assert.ok(await p.isEnabled('#trial-run'));
  await p.click('#measure');
  assert.ok(await p.isDisabled('#trial-run'));
  await p.dispatchEvent('canvas', 'webglcontextlost');
  await p.dispatchEvent('canvas', 'webglcontextrestored');
  assert.ok(await p.isEnabled('#measure'));
  await p.click('#measure');
  assert.ok(await p.isDisabled('#trial-run'));
  await p.locator('#frames').filter({ hasText: 'FPS rata-rata' }).waitFor();
  assert.ok(await p.isEnabled('#trial-run'));
  console.log(await p.textContent('#frames'));
  assert.deepEqual(errors, []);
  console.log('OK');
} finally {
  await b?.close();
  s.kill();
}
