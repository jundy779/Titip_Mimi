import assert from 'node:assert/strict';

// Only the local e2e server, new browser context, fictional data.
export async function checkFocus(browser,base) {
 for (const [width,theme] of [[320,'light'],[390,'dark'],[768,'light'],[1440,'dark']]) {
  const page=await browser.newPage({viewport:{width,height:width===320?600:844}, timezoneId:'Asia/Jakarta',reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(10000);
  await page.route('**/*',r=>new URL(r.request().url()).origin===base ? r.continue() : r.abort());
  await page.clock.install({time:new Date('2027-01-01T08:00:00+07:00')});
  await page.goto(base);
  await page.evaluate(theme=>{
   localStorage.setItem('titip-mimi-theme',theme);
   localStorage.setItem('ruang-iqlima-demo-v1',JSON.stringify(['08:37','08:37','09:00'].map((h,i)=>({title:['Meeting','Bawa alat','Baca besok'][i],time:'2027-01-0'+(i===2?2:1)+'T'+h,kind:'agenda',done:false}))));
  },theme);
  await page.reload();
  assert.equal(await page.locator('html').getAttribute('data-theme'),theme);
  const click=s=>page.locator(s).click();
  const open=id=>click('[data-open-sheet="'+id+'"]');
  const close=()=>page.keyboard.press('Escape');
  const check=async()=>assert(await page.locator('dialog[open]').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  const main=()=>click('[data-focus-main]');
  await open('smart'); await check();
  assert.equal(await page.locator('dialog[open] small').count(),2);
  assert.match(await page.locator('dialog[open] [data-summary]').innerText(), /pukul 08[.]37/);
  await click('dialog[open] [data-plan-go]');
  assert.equal(await page.locator('[data-focus-clock]').textContent(),'25:00');
  assert.equal((await page.locator('[data-focus-note]').innerText()).includes('bertabrakan'),false);
  await page.clock.fastForward(13*60000);
  assert.match(await page.locator('[data-focus-note]').innerText(),/bertabrakan/);
  // Pilih sesi yang selesai sebelum pengingat agenda pukul 08.37.
  await click('[data-minutes="15"]');
  assert.equal((await page.locator('[data-focus-note]').innerText()).includes('bertabrakan'),false);
  await check();await main();
  await page.clock.fastForward(7000);
  await page.screenshot({path:'focus-shots/desk'+width+'.png'});
  await main();const paused=await page.locator('[data-focus-clock]').textContent();
  await close();await page.reload();await open('focus');
  assert.equal(await page.locator('[data-focus-clock]').textContent(),paused);
  await main();await page.clock.fastForward(901000);
  assert.equal(await page.locator('[data-focus-main]').textContent(),'Istirahat 5 menit');
  await main();await page.clock.fastForward(301000);
  assert.equal(await page.locator('[data-focus-main]').textContent(),'Pilih sesi baru');
  await main();await close();
  await open('tomorrow');await check();
  assert((await page.locator('dialog[open]').innerText()).includes('Baca besok'));
  await click('dialog[open] [data-plan-go]');
  assert(await page.locator('dialog[data-sheet="out"]').isVisible());
  await close();await open("focus");await check();
  const button = await page.locator('[data-focus-main]').boundingBox();
  assert(button.height >= 48 && button.y+button.height <= page.viewportSize().height);
  await page.screenshot({path:'focus-shots/start'+width+'.png'});
  assert.deepEqual(errors,[]);
  console.log('pass',width,theme,paused);await page.close();
 }
}
