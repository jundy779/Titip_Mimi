// Gunakan hanya server lokal sementara dari server/test/e2e-server.ts.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {resolve} from 'node:path';

const port = Number(process.env.MIMI_QA_PORT || 4462);
const base = 'http://127.0.0.1:' + port;
const server = spawn(process.execPath, ['server/dist/test/e2e-server.js'], {
  env: {PORT:String(port), STATIC_DIR:resolve('dist')}, stdio:['ignore','pipe','inherit'],
});
let browser;
try {
  const [ready] = await once(server.stdout,'data',{signal:AbortSignal.timeout(20000)});
  assert.match(ready.toString(), /e2e server siap/);
  server.stdout.resume();
  browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined});
  const page = await browser.newPage({viewport:{width:390,height:844},timezoneId:'Asia/Jakarta'});
  page.setDefaultTimeout(10000);
  await page.addLocatorHandler(page.locator("dialog.device-ask button.quiet").filter({hasText:"Lewati"}), button=>button.click());
  const errors = [];
  page.on('pageerror', e=>errors.push(e.message));
  await page.route('**/*',r=>new URL(r.request().url()).origin===base ? r.continue() : r.abort());
  const go = name=>page.locator('nav [data-section="'+name+'"]').click();
  const profile = async()=>{
    await go('Profil');
    await page.locator('button').filter({hasText:'Akun dan sinkron'}).first().click();
  };
  async function login(credential) {
    await page.goto(base+'/?mimi-debug');
    const loaded = page.waitForEvent('load');
    await page.evaluate(c=>window.__mimiLogin(c),credential);
    await loaded;
    await profile();
    await page.locator('[data-app-code]').waitFor();
  }
  await login('cred-a');
 const {code}=await page.evaluate(async()=> (await fetch('/v1/partner/invite',{method:'POST',headers:{'Content-Type':'application/json','X-Mimi':'1'},body:'{}'})).json());
 assert.ok(code);
 const headers={'Content-Type':'application/json','X-Mimi':'1','X-Mimi-Client':'token'};
 const {token}=await (await fetch(base+'/v1/auth/google',{method:'POST',headers,body:JSON.stringify({credential:'cred-b'})})).json();
 assert.ok(token);
 headers.Authorization='Bearer '+token;
 const r=await fetch(base+'/v1/partner/accept',{method:'POST',headers,body:JSON.stringify({code})});assert.ok(r.ok);
 await page.reload();await go('Hari Ini');
 await page.locator('[data-open-sheet="letters"]').click();
 await page.locator('[data-letter-status]').filter({hasText:/Uji|surat/i}).waitFor({state:'visible'});
 await page.locator('[data-letter-write]').click();
 await page.locator('dialog.letter-write textarea').fill('surat fiktif');
 await page.getByLabel('Jadwalkan surat kejutan').check();
 const day=new Date(Date.now()+86400000).toISOString().slice(0,10);
 await page.getByLabel('Tanggal kejutan').fill(day);
 await page.getByLabel('Jam kirim (WIB)').fill('17:30');
 for (const width of [320,390]){
   await page.setViewportSize({width,height:740});
   assert.ok(await page.locator('dialog.letter-write').evaluate(el=>el.scrollWidth<=el.clientWidth));
 }
 const [x]=await Promise.all([page.waitForResponse(r=>r.url().endsWith('letters/surprise')),page.getByRole('button',{name:'Jadwalkan kejutan'}).click()]);
 assert.equal(x.status(),201);
 assert.equal(x.request().postDataJSON().openAt,day+'T10:30:00.000Z');
 const inbox=await (await fetch(base+'/v1/partner/letters',{headers})).json();
 assert.deepEqual(inbox.received,[]);assert.deepEqual(errors,[]);
 console.log('OK surat pukul 17.30 WIB tersembunyi di akun kedua, lebar 320 dan 390');
}finally{await browser?.close();server.kill()}
