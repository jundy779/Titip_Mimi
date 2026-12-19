// Bandingkan enam lokasi pada kanvas dan perangkat yang sama. Jalankan setelah npm run build.
import {chromium} from 'playwright';
import {preview} from 'vite';

const args=['--enable-precise-memory-info'];
if(process.env.MIMI_SWIFTSHADER==='1')args.push('--enable-unsafe-webgpu','--enable-features=Vulkan',
  '--use-vulkan=swiftshader','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader');
const browser=await chromium.launch({args,executablePath:process.env.CHROMIUM_PATH||undefined});
const server=await preview({configFile:false,publicDir:false,build:{outDir:'dist'},preview:{host:'127.0.0.1',port:0}});
const url='http://127.0.0.1:'+server.httpServer.address().port+'/kamar-mimi.html?mimi-debug';
try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,timezoneId:'Asia/Jakarta'});
  page.setDefaultTimeout(90000);
  await page.goto(url);
  await page.waitForFunction(()=>window.__mimi && window.__kitten?.care);
  const cdp=await page.context().newCDPSession(page);
  const rounds=[];
  for(const id of ['terrace','reading','bedroom','kitchen','bath','sakura','terrace','reading']){
    const open=await page.evaluate(async id=>{
      const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
      const start=performance.now();
      if(window.__kitten.mode!=='garden')document.querySelector('[data-mode="garden"]').click();
      else document.getElementById(id).click();
      const name=document.getElementById(id).textContent;
      while(!window.__mimi.scene.getObjectByName(name)?.visible){
        await frame();
        if(performance.now()-start>15000)throw Error('Gagal membuka '+name);
      }
      await frame();
      const elapsed=performance.now()-start;
      for(let i=0;i<8;i++)await frame();
      return Math.round(elapsed);
    },id);
    await cdp.send('HeapProfiler.collectGarbage');
    const heap=await cdp.send('Runtime.getHeapUsage');
    const result=await page.evaluate(async id=>{
      // Pakai gerak yang sama agar kebiasaan acak tidak mengubah pengukuran.
      window.__life.poke();
      window.__garden.go(window.__kitten.catX>=0?-1.45:1.45,0);
      const times=[];
      for(let i=0;i<41;i++)times.push(await new Promise(resolve=>requestAnimationFrame(resolve)));
      const delta=times.slice(1).map((t,i)=>t-times[i]).sort((a,b)=>a-b);
      const asset=performance.getEntriesByType('resource').find(e=>e.name.includes('mimi-'+id+'.glb'));
      return {renderer:document.querySelector('canvas').dataset.renderer,
        fps:+(40000/(times.at(-1)-times[0])).toFixed(2),p50:Math.round(delta[19]),p95:Math.round(delta[37]),
        glbBytes:asset?.decodedBodySize||0};
    },id);
    rounds.push({id,openMs:open,heapMiB:+(heap.usedSize/1048576).toFixed(2),...result});
    console.log(rounds.at(-1));
  }
}finally{
  await browser.close();
  server.httpServer.close();
}
