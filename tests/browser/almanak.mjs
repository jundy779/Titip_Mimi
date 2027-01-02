import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';

export async function checkCalendar(browser,base){
  await mkdir('focus-shots',{recursive:true});
  for (const width of [320,390,768,1440]){
    const c=await browser.newContext({viewport:{width,height:820},timezoneId:'Asia/Jakarta'});
    const p=await c.newPage();
    p.setDefaultTimeout(8000);
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.clock.setFixedTime(new Date('2027-01-04T08:00:00+07:00'));
    await p.addInitScript(w=>localStorage.setItem('titip-mimi-theme',w===320||w===768?'dark':'light'),width);
    try{
      await p.goto(base+'/#agenda');
      const el=s=>p.locator(s);
      await el('.indo-calendar summary').click();
      const day=k=>el('[data-calendar-day="'+k+'"]');
      assert.equal(await day('2027-01-03').getAttribute('data-holiday'),'red');
      await day('2027-01-05').click();
      assert.match(await el('.cal-copy').innerText(),/Isra Mikraj/);
      await el('[data-calendar-option=alerts]').check();
      await el('[data-calendar-option=hijri]').check();
      await el('[aria-label="Bulan berikutnya"]').click();
      assert.equal(await day('2027-02-05').getAttribute('data-holiday'),'leave');
      await day('2027-02-08').click();
      assert.match(await el('.cal-copy').innerText(),/1 Ramadan 1448/);
      await el('[aria-label="Bulan berikutnya"]').click();
      await day('2027-03-09').click();
      assert.match(await el('.cal-copy').innerText(),/10 hari/);
      await el('.indo-calendar').evaluate(e=>e.scrollIntoView({behavior:'instant',block:'start'}));
      await p.screenshot({path:'focus-shots/kalender-'+width+'.png'});
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await el('[data-add]').first().click();
      await el('#judul').fill('Tes libur');
      await el('#waktu').fill('2027-03-10T09:00');
      assert.match(await el('[data-holiday-conflict]').innerText(),/Idulfitri/);
      await el('#form button.primary').click();
      await el('#box').waitFor({state:'hidden'});
      await el('[data-section="Hari Ini"]').click();
      await el('#page .calendar-note').getByText(/Besok Isra Mikraj/).or(el('#page .calendar-note').filter({hasText:/Besok Isra Mikraj/})).first().waitFor();
      assert.equal(await p.evaluate(()=>JSON.parse(localStorage['ruang-iqlima-demo-v1']).length),1);
      await p.waitForFunction(async()=>!!(await caches.match('/calendar-snapshot')));
      await c.setOffline(true);
      await p.reload({waitUntil:'domcontentloaded'});
      await p.getByRole('heading',{name:'Kalender Mimi'}).waitFor();
      assert.deepEqual(errors,[]);
      console.log('Kalender, bentrok, pengingat dan offline lulus',width);
    } catch (err) {
      await p.screenshot({path:'focus-shots/kalender-error.png'});
      console.log((await p.locator('body').innerText()).slice(0,1150),errors);
      throw err;
    } finally {await c.close();}
  }
}
