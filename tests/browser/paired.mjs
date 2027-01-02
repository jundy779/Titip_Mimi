import {checkCalendar} from "./almanak.mjs";
import {checkNearby} from './sekitar.mjs';
import {checkFocus} from './focus.mjs';
// Gunakan hanya server lokal sementara dari server/test/e2e-server.ts.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {resolve} from 'node:path';
import {pairVault} from './vault-paired.mjs';

const port = Number(process.env.MIMI_QA_PORT || 4459);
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
  await checkFocus(browser,base);
  await checkNearby(browser,base);
  await checkCalendar(browser,base);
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
  await page.locator('[data-app-code]').click();
  const code = (await page.locator('.app-code').innerText()).replace('-','');
  assert.equal(code.length,8);
  await page.keyboard.press('Escape');
  await go('Hari Ini');
  await page.context().setOffline(true);
  await page.locator('[data-capture-kind="agenda"]').click();
  await page.locator('#judul').fill('Ambil jahitan');
  await page.locator('#isi').fill('Bawa nota');
  await page.locator('#quick-days button').last().click();
  const failed = page.waitForEvent('requestfailed', r=>r.url()===base+'/v1/sync');
  await page.locator('#form button.primary').click();
  await page.locator('#box').waitFor({state:'hidden'});
  await failed;
  // Akun A menempati ruang pertama. Perubahan profil saat offline harus ikut sampai di Flutter.
  const flutter = process.argv.includes('--flutter');
  if (flutter) {
    await go('Hari Ini');
    await page.locator('[data-open-sheet="focus"]').click();
    await page.locator('[data-minutes="25"]').click();
    await page.locator('[data-focus-main]').click();
    assert.equal(await page.locator('[data-focus-main]').innerText(), 'Jeda');
    await page.keyboard.press('Escape');
  }
  if (flutter) await page.evaluate(()=>{
    localStorage.setItem('mimi-almanak-v1',JSON.stringify({at:Date.now()-5000,alerts:true,hijri:true,fasting:false}));
    localStorage.setItem('mimi-places-v1', JSON.stringify({at:Date.now()-5000,pins:[{name:'Rumah',lat:1,lng:2}]}));
    localStorage.setItem('mimi-birthday-v1',JSON.stringify({md:'02-29'}));
    localStorage.setItem('mimi-care-settings-v1',JSON.stringify({meal:true,water:false,rest:true,sleep:true}));
  });
  const journal = flutter && page.waitForResponse(r=>r.url()===base+'/v1/journal' && r.request().method()==='POST' && r.ok());
  const sync = page.waitForResponse(r=>r.url()===base+'/v1/sync' && r.ok());
  await page.context().setOffline(false);
  await sync;
  console.log('OK login uji, kode perangkat, simpan offline dan sambung kembali');
  const post = (path, body, token)=>fetch(base+'/v1/'+path,{method:'POST',headers:{
    'Content-Type':'application/json','X-Mimi':'1','X-Mimi-Client':'token',...(token?{Authorization:'Bearer '+token}:{})
  },body:JSON.stringify(body)});
  if (flutter) {
    await journal;
    await pairVault(browser,page,base,async bridge=>{
      const phone = spawn('flutter',['test','--no-pub','test/paired.dart'],{
        cwd:'mobile',stdio:'inherit',env:{...process.env,MIMI_QA_PORT:String(port),MIMI_QA_PAIR:code,MIMI_QA_VAULT:bridge},
      });
      return (await once(phone,'exit'))[0];
    });
  } else {
    // Uji kontrak HTTP tanpa SDK Flutter.
    const {token} = await (await post('auth/device-code/redeem',{code})).json();
    assert.ok(token);
    const {items,cursor} = await (await post('sync',{changes:[],since:0},token)).json();
    assert.equal(items.length,1);
    const [item] = items;
    assert.equal(item.title,'Ambil jahitan');
    assert.equal(item.note,'Bawa nota');
    const change = {...item,title:'Jahitan sudah diambil',updatedAt:item.updatedAt+1};
    await pairVault(browser,page,base,async bridge=>{
      const {key}=await (await post('vault/ticket',{},token)).json();
      return (await fetch(bridge,{method:'POST',body:key})).ok?0:1;
    });
    const pushed = await post('sync',{changes:[change],since:cursor},token);
    assert.ok(pushed.ok);
    assert.ok((await post('auth/logout',{},token)).ok);
    assert.equal((await post('sync',{changes:[],since:0},token)).status,401);
  }
  assert.equal((await post('auth/device-code/redeem',{code})).status,400);
  await page.reload();
  if (flutter) {
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('mimi-places-v1'))?.pins?.length===0);
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('mimi-almanak-v1'))?.fasting===true);
    console.log('OK titik web diterima di Flutter dan penghapusan dari Flutter kembali ke web');
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('mimi-birthday-v1'))?.md==='11-21'
      && JSON.parse(localStorage.getItem('mimi-care-settings-v1'))?.water===true);
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('mimi-focus-v1'))?.paused===true);
    await page.locator('[data-open-sheet="focus"]').click();
    assert.equal(await page.locator('[data-focus-main]').innerText(), 'Lanjutkan');
    await page.locator('[data-focus-main]').click();
    assert.equal(await page.locator('[data-focus-main]').innerText(), 'Jeda');
    await page.locator('[data-focus-reset]').click();
    await page.keyboard.press('Escape');
    console.log('OK fokus 25 menit web, jeda Flutter, lanjut dan akhiri di web');
    console.log('OK profil dan Jaga Diri web ke Flutter dan kembali');
  }
  await go('Koleksi');
  await page.locator('.collection-item').filter({hasText:'Jahitan sudah diambil'}).waitFor();
  assert.equal(await page.locator('.collection-item').count(),1);
  await profile();
  const backup=page.locator('[data-recovery]');
  await backup.locator('summary').click();
  await backup.getByText('Belum ada cadangan pribadi.').waitFor();
  await backup.locator('[data-op=save]').click();
  await page.locator('dialog.device-ask button.primary').click();
  await backup.getByText(/Cadangan disimpan.*1 titipan/).waitFor();
  assert.equal(await backup.locator('[data-op=restore]').isVisible(),false);
  // Simulasikan penghapusan dari sesi akun yang sama, lalu pulihkan via UI.
  await page.evaluate(async()=>{
    const sync=async changes=>(await fetch('/v1/sync',{method:'POST',
      headers:{'Content-Type':'application/json','X-Mimi':'1'},body:JSON.stringify({changes,since:0})})).json();
    const {items:[item]}=await sync([]);
    await sync([{...item,deleted:true,updatedAt:item.updatedAt+1}]);
  });
  await backup.locator('[data-op=read]').click();
  await backup.locator('[data-op=restore]').click();
  await page.locator('dialog.device-ask button.primary').click();
  await backup.getByText(/1 dipulihkan di akun/).waitFor();
  await page.keyboard.press('Escape');
  await go('Koleksi');
  await page.locator('.collection-item').filter({hasText:'Jahitan sudah diambil'}).waitFor();
  assert.equal(await page.locator('.collection-item').count(),1);
  await profile();
  console.log('OK pulihkan satu titipan lewat Profil tanpa duplikasi');
  const loggedOut = page.waitForEvent('load');
  await page.locator('[data-logout]').click();
  await loggedOut;
  await login('cred-b');
  await page.keyboard.press('Escape');
  await go('Koleksi');
  await page.locator('.collection-results').waitFor();
  assert.equal(await page.locator('.collection-item').count(),0);
  assert.deepEqual(errors,[]);
  console.log('OK perubahan kembali ke web tanpa duplikat, kode sekali pakai, isolasi akun B');
} finally {
  await browser?.close();
  server.kill();
}
