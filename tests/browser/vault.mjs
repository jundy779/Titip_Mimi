// Gunakan hanya server lokal sementara dari server/test/e2e-server.ts.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {resolve} from 'node:path';

const port = Number(process.env.MIMI_QA_PORT || 4466);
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
  page.setDefaultTimeout(15000);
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
  const snap=async(p,name)=>{if(process.env.MIMI_QA_DIR)await p.screenshot({path:process.env.MIMI_QA_DIR+'/'+name+'.png'})};
  const trace=[];
  function inspect(p){
    p.on('request',r=>{if(r.url().includes('/v1/vault/'))trace.push(r.postData()||'')});
  }
  inspect(page);
  await page.keyboard.press('Escape');
  await go('Hari Ini');
  await page.setViewportSize({width:1440,height:900});
  await page.clock.install();
  await page.clock.setFixedTime(new Date('2026-12-30T13:00:00Z'));
  await page.reload();
  await page.locator('.moonlit').waitFor();
  await page.waitForTimeout(350);
  await snap(page,'home');
  for(const width of [320,390,768,880,1440]){
    await page.setViewportSize({width,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow '+width);
    if(width===390)await snap(page,'today');
  }
  await go('Koleksi');
  await page.setViewportSize({width:390,height:844});
  await page.locator('[data-vault]').click();
  await page.locator('#repeat').waitFor();
  assert.equal(new URL(page.url()).hash,'');
  const phrase='contoh uji brankas fiktif',service='Layanan Uji Fiktif',loginId='contoh@qa.invalid';
  const unlock=async(p,v)=>{await p.fill('#phrase',v);await p.click('#unlock')};
  await snap(page,'setup');
  await page.fill('#repeat',phrase);
  await unlock(page,phrase);
  await page.click('#add');
  await page.fill('#service',service);await page.fill('#login',loginId);
  await page.click('#make');
  const password=await page.inputValue('#password');
  assert.equal(password.length,24);
  await snap(page,'edit');
  await page.getByText('Simpan sandi',{exact:true}).click();
  await page.locator('#list button').waitFor();
  await page.locator('#list button').click();
  await page.click('#reveal');
  await page.clock.fastForward(13000);
  assert.equal(await page.getAttribute('#password','type'),'password');
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{configurable:true,value:true});
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
  });
  await page.locator('#phrase').waitFor();
  assert.equal(await page.inputValue('#password'),'');
  await unlock(page,'frasa salah untuk uji');
  await page.locator('#status').filter({hasText:'tidak cocok'}).waitFor();
  await unlock(page,phrase);
  await page.locator('#list button').waitFor();
  const headers={'Content-Type':'application/json','X-Mimi':'1','X-Mimi-Client':'token'};
  const {token}=await (await fetch(base+'/v1/auth/google',{method:'POST',headers,body:JSON.stringify({credential:'cred-a'})})).json();
  headers.Authorization='Bearer '+token;
  const {key}=await (await fetch(base+'/v1/vault/ticket',{method:'POST',headers,body:'{}'})).json();
  const app=await browser.newPage({viewport:{width:320,height:780}});
  inspect(app);app.on('pageerror',e=>errors.push(e.message));
  await app.route('**/*',r=>new URL(r.request().url()).origin===base ? r.continue() : r.abort());
  await app.clock.install();
  await app.goto(base+'/brankas.html#ticket='+key+'&app=1&theme=dark');
  await unlock(app,phrase);
  await app.locator('#list button').waitFor();
  await snap(app,'shelf');
  await app.locator('#list button').click();
  assert.equal(await app.inputValue('#password'),password);
  await app.click('#reveal');
  assert.equal(await app.getAttribute('#password','type'),'text');
  await page.locator('#list button').click();
  await page.fill('#service',service+' web');
  await app.fill('#service',service+' mobile');
  await app.context().setOffline(true);
  await app.getByText('Simpan sandi',{exact:true}).click();
  await app.locator('#status').filter({hasText:'Periksa internet'}).waitFor();
  assert.equal(await app.inputValue('#service'),service+' mobile');
  await app.context().setOffline(false);
  await app.getByText('Simpan sandi',{exact:true}).click();
  await app.locator('#list button').waitFor();
  await page.getByText('Simpan sandi',{exact:true}).click();
  await page.locator('#status').filter({hasText:'belum tersimpan'}).waitFor();
  await page.click('#lock');
  await unlock(page,phrase);
  await page.getByText(service+' mobile').waitFor();
  await page.fill('#search','Tidak ketemu');
  await page.locator('#empty').waitFor();
  await page.fill('#search','@qa.invalid');
  await page.locator('#list button').waitFor();
  await page.click('#rotate');
  const changed=phrase+' baru';
  for(const [sel,v] of [['old',phrase],['fresh',changed],['confirmNew',changed]])await page.fill('#'+sel,v);
  await page.getByText('Simpan frasa baru',{exact:true}).click();
  await page.locator('#list button').waitFor();
  await app.click('#refresh');
  await app.locator('#phrase').waitFor();
  await unlock(app,changed);
  await app.locator('#list button').click();
  assert.equal(await app.inputValue('#password'),password);
  await app.clock.fastForward(121000);
  await app.locator('#phrase').waitFor();
  for(const field of ['password','service','login','phrase'])assert.equal(await app.inputValue('#'+field),'');
  await unlock(app,changed);
  await app.locator('#list button').click();
  app.once('dialog',d=>d.accept());await app.click('#remove');
  await app.locator('#empty').waitFor();
  await page.clock.fastForward(31000);
  await page.locator('#empty').waitFor();
  await page.clock.fastForward(901000);
  await page.locator('#status').filter({hasText:'Sesi selesai'}).waitFor();
  assert.equal(await page.isVisible('#shelf'),false);
  const res=await fetch(base+'/brankas.html');
  for(const [key,v] of [['cache-control','no-store'],['x-frame-options','DENY'],['referrer-policy','no-referrer']])assert.equal(res.headers.get(key),v);
  assert.ok(res.headers.get('content-security-policy').includes("frame-ancestors 'none'"));
  const persisted=await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]));
  for(const text of [phrase,password,service,loginId]){
    assert.ok(!trace.join('').includes(text)&&!persisted.includes(text),'data terbaca di luar brankas');
  }
  assert.ok(trace.length>9);
  assert.deepEqual(errors,[]);
  console.log('OK web dan tiket aplikasi, buat, kunci, sandi salah, sinkron dua arah, rotasi, hapus, periksa payload dan storage');
} finally {await browser?.close();server.kill()}
