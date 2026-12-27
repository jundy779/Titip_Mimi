// Render sampel audio di memori tanpa bergantung pada speaker atau izin autoplay.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {preview} from 'vite';

const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
const server=await preview({configFile:false,publicDir:false,build:{outDir:'dist'},preview:{host:'127.0.0.1',port:0}});
try{
  const page=await browser.newPage();
  await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/mimi-sound.js');
  const results=await page.evaluate(async()=>{
    const {makeVoice}=await import('/mimi-sound.js');
    let context;
    window.AudioContext=class extends OfflineAudioContext{
      constructor(){super(1,48000,48000);context=this;}
      resume(){return Promise.resolve();}
    };
    async function render(play){
      const voice=makeVoice(null);
      voice.unlock();
      play(voice);
      const buf=await context.startRendering();
      const samples=buf.getChannelData(0);
      let peak=0, energy=0, late=0;
      for(let i=0;i<samples.length;i++){
        const v=Math.abs(samples[i]);
        peak=Math.max(peak,v);
        energy+=v*v;
        if(i>48000*.4)late+=v*v;
      }
      return {peak,energy,late};
    }
    return {
      meow:await render(v=>v.meow('ask')),
      purr:await render(v=>v.purr(true)),
      water:await render(v=>v.splash()),
      grass:await render(v=>v.step(1,'sakura')),
      tile:await render(v=>v.land('bath')),
      muted:await render(v=>{v.setEnabled(false);v.step(1,'kitchen');v.meow();v.splash()}),
      paused:await render(v=>{v.pause(true);v.purr(true);v.land('sakura')})
    };
  });
  for(const [name,r] of Object.entries(results)){
    if(name==='muted'||name==='paused')assert.equal(r.energy,0,name);
    else assert.ok(r.peak>0&&r.peak<1,name);
  }
  assert.ok(results.water.late>0&&results.purr.late>0&&results.grass.late===0);
  console.log('OK',results);
}finally{
  await browser.close();
  server.httpServer.close();
}
