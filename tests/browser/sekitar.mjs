// Geolocation and Open-Meteo simulated. Use the local server's unconfigured static HTML.
import assert from 'node:assert/strict';
import {readFile, mkdir} from 'node:fs/promises';
export async function checkNearby(browser,base) {
    const html = await readFile('dist/index.html','utf8');
    await mkdir('focus-shots',{recursive:true});
    for (const width of [320,390,768,1440]) {
      const context=await browser.newContext({viewport:{width,height:740},timezoneId:'Asia/Jakarta'});
      const page=await context.newPage();
      page.setDefaultTimeout(9000);
      const errors=[];
      page.on('pageerror',e=>{errors.push(e.message);console.error(e)});
      let requests=0, offline=false;
      await page.route('**/*',route=>{
        const url=new URL(route.request().url());
        if (url.origin===base) {
          if (url.pathname==='/') return route.fulfill({contentType:'text/html',body:html});
          return route.continue();
        }
        if(url.hostname!=='api.open-meteo.com') return route.abort();
        assert.equal(url.searchParams.get('latitude'),'0.0');
        requests++;
        return offline ? route.abort() : route.fulfill({json:{current:{weather_code:61},hourly:{precipitation_probability:[20,10,10,0]}}});
      });
      await page.addInitScript(width=>{
        const day=new Date().toLocaleDateString('sv-SE');
        localStorage.setItem('titip-mimi-theme',width===320||width===768?'dark':'light');
        localStorage.setItem('titip-mimi-sync-v1',JSON.stringify({user:{id:'test',name:'Qia'},migrated:true}));
        localStorage.setItem('ruang-iqlima-demo-v1',JSON.stringify([{title:'Tes agenda',kind:'agenda',time:day+'T23:59',place:'Rumah',clientId:'demo',done:false}]));
        window.fixes=0;
        window.lat=0.00123;
        navigator.geolocation.getCurrentPosition=(ok,fail)=>{
          window.fixes++;
          if(window.deny) return fail();
          ok({coords:{latitude:window.lat,longitude:0.0003,accuracy:15}});
        };
      },width);
      await page.goto(base+'/');
      const q=s=>page.locator(s);
      const profile=async()=>{
        await q('[data-section="Profil"]').click();
        await q('[data-open-sheet="nearby"]').click();
      };
      try {
      await profile();
      assert.equal(await page.evaluate(()=>window.fixes),0);
      await page.evaluate(()=>window.deny=true);
      await q('[data-option=sky]').click();
      assert.equal(await q('[data-option=sky]').isChecked(),false);
      await page.evaluate(()=>window.deny=false);
      for(const key of ['home','agenda','sky','umbrella']) await q('[data-option='+key+']').check();
      await q('input[aria-label="Nama tempat"]').fill('Rumah');
      await q('[data-nearby-settings] button').first().click();
      await q('[aria-label="Hapus Rumah"]').waitFor();
      const sheet=q('dialog[data-sheet=nearby]');
      assert.ok(await sheet.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      {
        await sheet.evaluate(el=>el.scrollTop=0);
        await page.screenshot({path:'focus-shots/profil'+width+'.png'});
      }
      await sheet.locator('[data-close-sheet]').click();
      await page.evaluate(()=>window.lat=.02);
      await q('[data-section="Hari Ini"]').click();
      const card=q('[data-nearby-today]');
      await card.getByText(/bawa payung/).waitFor();
      assert.equal(requests,1);
      assert.doesNotMatch(await card.textContent(),/Tes agenda|Selamat pulang/);
      await page.evaluate(()=>window.lat=.00123);
      await card.getByText('Cek lagi').click();
      await card.getByText(/Selamat pulang/).waitFor();
      await card.getByText(/Tes agenda/).waitFor();
      assert.equal(await page.evaluate(()=>JSON.parse(localStorage['mimi-sky']).sky),'rain');
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await card.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
      await page.screenshot({path:'focus-shots/hari'+width+'.png'});
      const room=await context.newPage();
      await room.route('**/*',r=>new URL(r.request().url()).origin===base ? r.continue() : r.abort());
      await room.goto(base+'/kamar-mimi.html');
      await room.locator('.room[data-sky="rain"]').waitFor({state:'attached',timeout:12000});
      await room.close();
      await page.bringToFront();
      offline=true;
      await card.getByText('Cek lagi').click();
      await card.getByText(/Cuaca belum/).waitFor();
      assert.doesNotMatch(await card.textContent(),/Selamat pulang/);
      await card.getByText(/Tes agenda/).click();
      await q('dialog[open]').first().waitFor();
      await page.keyboard.press('Escape');
      await profile();
      await q('[aria-label="Hapus Rumah"]').click();
      assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage['mimi-places-v1']).pins),[]);
      for(const key of ['home','agenda','sky','umbrella']) await q('[data-option='+key+']').uncheck();
      assert.equal(await page.evaluate(()=>localStorage.getItem('mimi-sky')),null);
      assert.deepEqual(errors,[]);
      console.log(width,'lulus');
      } catch(error) {
        await page.screenshot({path:'focus-shots/sekitar-error.png'});
        console.log((await page.locator('body').innerText()).slice(0,1500));
        throw error;
      } finally { await context.close(); }
    }
}
