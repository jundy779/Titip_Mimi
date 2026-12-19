import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {preview} from 'vite';

const args=process.env.MIMI_SWIFTSHADER==='1'
  ? ['--enable-unsafe-webgpu','--enable-features=Vulkan','--use-vulkan=swiftshader',
     '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] : [];
const browser=await chromium.launch({args,executablePath:process.env.CHROMIUM_PATH||undefined});
const server=await preview({configFile:false,publicDir:false,build:{outDir:'dist'},preview:{host:'127.0.0.1',port:0}});
const url='http://127.0.0.1:'+server.httpServer.address().port+'/kamar-mimi.html?mimi-debug';
try {
  for(const backend of ['webgpu','webgl']){
    const page=await browser.newPage({viewport:{width:390,height:800},hasTouch:true});
    page.setDefaultTimeout(85000);
    const errors=[];
    let requests=0;
    await page.route('**/mimi-reading.glb*',route=>++requests===1?route.abort():route.continue());
    page.on('pageerror',e=>errors.push(e.message));
    if(backend==='webgl')await page.route('**/mimi-kitten.glb*',route=>route.abort());
    await page.addInitScript(()=>{
      if(window.GPUAdapter){
        const request=GPUAdapter.prototype.requestDevice;
        GPUAdapter.prototype.requestDevice=async function(...args){
          window.testDevice=await request.apply(this,args);
          return window.testDevice;
        };
      }
    });
    await page.goto(url+(backend==='webgl'?'&renderer=webgl':''));
    await page.waitForFunction(()=>window.__mimi && window.__kitten?.care);
    const active=()=>page.locator('canvas').first().getAttribute('data-renderer');
    assert.equal(await active(),backend);
    assert.equal(await page.locator('[data-habit]').count(),13);
    const canvas=page.locator('canvas').first();
    const before=await canvas.screenshot();
    assert.ok(before.length>8000,'canvas kosong');
    const move=habit=>page.locator('[data-habit="'+habit+'"]').evaluate(b=>b.click());
    await move('sleep');
    await page.waitForFunction(()=>window.__kitten.habit==='sleep');
    await page.waitForTimeout(550);
    assert.notDeepEqual(await canvas.screenshot(),before);
    const box=await canvas.boundingBox();
    await page.touchscreen.tap(box.x+box.width*.43,box.y+box.height*.58);
    await page.waitForFunction(()=>window.__kitten.habit!=='sleep');
    await move('jump');
    const airborne=await page.evaluate(()=>new Promise(resolve=>{
      function cancel(){
        const s=window.__kitten;
        if(s.lift>.25){
          const height=s.lift;
          document.querySelector('[data-mode="feed"]').click();
          resolve(height===s.lift && s.motion==='land' && s.mode==='feed');
        }else if(s.motion==='rest')resolve(false);
        else requestAnimationFrame(cancel);
      }
      cancel();
    }));
    assert.ok(airborne,'mengganti aktivitas tidak memotong lompatan');
    await page.waitForFunction(()=>window.__kitten.lift===0 && window.__kitten.habit==='supper');
    await page.locator('[data-mode="garden"]').click();
    await page.locator('#action').click();
    await page.waitForFunction(()=>window.__kitten.habit==='sniff' && window.__kitten.catZ< -1);
    assert.equal(await page.evaluate(()=>window.__mimi.scene.getObjectByName('Teras mawar').visible),true);
    await canvas.focus();
    await page.keyboard.press('ArrowDown');
    await page.waitForFunction(()=>!window.__kitten.roaming && window.__kitten.catZ>-.7);
    const target=await page.evaluate(()=>window.__mimi.project(0,.1,.7));
    await page.touchscreen.tap(target.x,target.y);
    await page.waitForFunction(()=>!window.__kitten.roaming && window.__kitten.catZ>.5);
    assert.ok(Math.abs(await page.evaluate(()=>window.__kitten.catX))<.15);
    const reading=page.locator('#reading');
    assert.equal(requests,0);
    await reading.tap();
    await page.waitForFunction(()=>document.querySelector('#speech').textContent.includes('Coba lagi'));
    assert.equal(await reading.getAttribute('aria-pressed'),'false');
    await reading.tap();
    await page.waitForFunction(()=>window.__mimi.scene.getObjectByName('Sudut baca')?.visible);
    assert.equal(await page.evaluate(()=>window.__mimi.scene.getObjectByName('Teras mawar').visible),false);
    await page.locator('#action').tap();
    await page.waitForFunction(()=>window.__kitten.habit==='sniff' && window.__kitten.catX< -1.7);
    await page.locator('#terrace').tap();
    await page.waitForFunction(()=>!window.__mimi.scene.getObjectByName('Sudut baca').visible);
    await reading.tap();
    await page.waitForFunction(()=>window.__kitten.reading);
    assert.equal(requests,2);
    for(const id of ['sakura','kitchen','bath','bedroom']){
      await page.locator('#'+id).tap();
      await page.waitForFunction(id=>{
        const button=document.getElementById(id);
        return window.__kitten.location===id && window.__mimi.scene.getObjectByName(button.textContent)?.visible;
      },id);
    }
    await page.getByText('Naik menara',{exact:true}).tap();
    await page.waitForFunction(()=>window.__kitten.platform>1.65&&!window.__kitten.roaming);
    await page.getByText('Tidur di kasur',{exact:true}).tap();
    await page.waitForFunction(()=>window.__kitten.platform>.7&&window.__kitten.habit==='sleep');
    await page.locator('#kitchen').tap();
    await page.waitForFunction(()=>window.__kitten.location==='kitchen'&&window.__kitten.platform===0);
    const choose=name=>page.getByText(name,{exact:true}).tap();
    await choose('Makan sendiri');
    await page.waitForFunction(()=>window.__kitten.biting&&window.__kitten.served===1);
    await page.waitForFunction(()=>!window.__kitten.biting);
    assert.equal(await page.evaluate(()=>window.__kitten.served),1);
    await page.locator('#bath').tap();
    await choose('Berendam');
    await page.waitForFunction(()=>window.__kitten.soaking);
    const firstSplash=await page.evaluate(()=>window.__kitten.splashAt);
    await page.evaluate(()=>new Promise(resolve=>{
      let frames=0;
      const advance=()=>++frames>=6?resolve():requestAnimationFrame(advance);
      requestAnimationFrame(advance);
    }));
    await page.waitForTimeout(450);
    await choose('Main air');
    await page.waitForFunction(t=>window.__kitten.splashAt>t,firstSplash);
    await choose('Mandikan Mimi');
    await page.locator('#action').tap();
    assert.ok(await page.evaluate(()=>window.__kitten.soaking&&window.__kitten.foam.size===5));
    await page.locator('#sakura').tap();
    await page.waitForFunction(()=>window.__kitten.location==='sakura'&&!window.__kitten.soaking);
    await choose('Pohon kanan');
    await page.waitForFunction(()=>window.__kitten.catX>3.4);
    await page.waitForFunction(()=>window.__kitten.lap===1);
    await choose('Kejar kupu-kupu');
    await page.waitForFunction(()=>window.__kitten.swats===1);
    await choose('Main benang');
    await page.waitForFunction(()=>window.__kitten.outdoorPlay&&window.__kitten.location==='sakura');
    await choose('Kembali ke Jelajah');
    await page.locator('#kitchen').tap();
    await choose('Suapi Mimi');
    await page.waitForFunction(()=>window.__kitten.location==='kitchen'&&window.__kitten.mode==='feed');
    assert.ok(await page.locator('#locations').isHidden());
    await page.locator('#action').click();
    await page.waitForFunction(()=>window.__kitten.biting);
    await page.locator('[data-mode="wash"]').click();
    await page.locator('#action').click();
    await page.waitForFunction(()=>window.__kitten.foam.size===5&&window.__kitten.location==='bath');
    assert.equal(await active(),backend);
    if(backend==='webgpu'){
      await page.evaluate(()=>window.testDevice.destroy());
      await page.waitForFunction(()=>document.querySelector('canvas').dataset.renderer==='webgl');
      assert.ok((await page.locator('canvas').last().screenshot()).length>8000);
      await page.locator('#action').click();
      assert.equal(await page.evaluate(()=>window.__kitten.foam.size),4);
    }
    assert.deepEqual(errors,[]);
    await page.close();
    console.log('OK',backend);
  }
} finally {
  await browser.close();
  server.httpServer.close();
}
