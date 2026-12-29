// Kamar Mimi, data fiktif, tidak memerlukan akun produksi.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {preview} from 'vite';
const args=process.env.MIMI_SWIFTSHADER==='1'?['--enable-unsafe-webgpu','--enable-features=Vulkan','--use-vulkan=swiftshader','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']:[];
const browser=await chromium.launch({args,executablePath:process.env.CHROMIUM_PATH||undefined});
const server=await preview({configFile:false,publicDir:false,build:{outDir:'dist'},preview:{host:'127.0.0.1',port:0}});
const base='http://127.0.0.1:'+server.httpServer.address().port;
try{
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,timezoneId:'UTC'});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
   localStorage.setItem('mimi-spaces-v1',JSON.stringify({active:'test',owners:['test']}));
 });
 const t=Date.parse('2026-12-29T09:00Z');
 await page.clock.setFixedTime(t);
 await page.route('**/v1/room/sync',route=>{
   const body=route.request().postDataJSON();
   const events=body.since?body.events:[...[1,2,3].map(i=>({kind:'chat',at:t-i*86400000,id:'chat-test-000'+i})),{kind:'visit',at:t-86400000,id:'visit-test-01',seed:{place:'sakura'}}];
   return route.fulfill({json:{owner:'test',cursor:body.since+events.length,events,personal:1,previousVisit:t-4*86400000}});
 });
 await page.goto(base+'/kamar-mimi.html?mimi-debug');
 await page.waitForFunction(()=>window.__kitten?.care&&document.querySelector('#room-status').textContent.includes('Tersinkron'));
 assert.match(await page.locator('#speech').innerText(),/ketemu|kangen/);
 assert.equal(await page.locator('#routine-play').innerText(),'Ngobrol');
 const shot=async id=>{if(process.env.MIMI_QA_DIR)await page.screenshot({path:process.env.MIMI_QA_DIR+'/'+id+'.png'})};
 for(const [hour,period] of [[9,'Sore'],[13,'Malam'],[0,'Pagi'],[5,'Siang']]){
   await page.clock.setFixedTime(Date.UTC(2026,11,29,hour));
   await page.waitForFunction(p=>document.querySelector('canvas').dataset.period===p,period);
   await shot(period);
 }
 await page.locator('#homecoming').click();
 assert.match(await page.locator('#speech').innerText(),/Selamat pulang/);
 await page.locator('#room-book summary').click();
 await page.locator('#memory-kind').selectOption('visit');
 assert.equal(await page.locator('#album li').count(),1);
 await page.locator('#memory-date').fill('2026-12-20');
 await page.locator('#memory-date').blur();
 await page.getByText('Tidak ada kenangan yang cocok.').waitFor();
 await page.locator('#memory-reset').click();
 await page.locator('#memory-kind').selectOption('visit');
 await page.locator('#album [aria-pressed]').click();
 await page.locator('#stars').check();
 await page.locator('#album [aria-pressed=true]').waitFor();
 await shot('Album');
 await page.locator('#album .revisit').focus();
 const status=await page.locator('#room-status').textContent();
 await page.clock.setFixedTime(Date.UTC(2026,11,29,5,1));
 await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await page.waitForFunction(old=>{
   const message=document.querySelector('#room-status').textContent;
   return message!==old&&message.includes('Tersinkron');
 },status);
 assert.equal(await page.locator('#album .revisit').evaluate(n=>n===document.activeElement),true);
 await page.locator('#album .revisit').click();
 await page.waitForFunction(()=>window.__kitten.location==='sakura');
 await page.waitForFunction(()=>window.__garden.strolling,null,{timeout:50000});
 await shot('Jelajah');
 await page.locator('#stroll').uncheck();
 assert.equal(await page.evaluate(()=>window.__garden.strolling),false);
 await page.locator('#meter summary').click();
 await page.locator('#power-save').check();
 await page.locator('canvas').scrollIntoViewIfNeeded();
 await page.waitForFunction(()=>window.__kitten.saver&&Number(document.querySelector('canvas').dataset.pixelRatio)<=1);
 if(await page.locator('canvas').getAttribute('data-renderer')==='webgpu'){
   await page.waitForFunction(()=>document.querySelector('canvas').dataset.samples==='1');
 }
 for(const width of [320,390,760,1280]){
   await page.setViewportSize({width,height:844});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'lebar '+width);
 }
 assert.deepEqual(errors,[]);
 console.log('OK 4 suasana WIB, sambutan, filter, favorit, kunjungi ulang, jalan sendiri, hemat daya');
}finally{await browser.close();server.httpServer.close()}
