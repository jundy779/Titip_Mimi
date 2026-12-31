// This bridge lives only in the local paired test. No ticket is written to disk or stdout.
import {createServer} from 'node:http';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';

export async function pairVault(browser, page, base, runPhone){
  const phrase=randomUUID();
  const service='Buku Latihan';
  const web=await browser.newPage({viewport:{width:390,height:844}});
  const app=await browser.newPage({viewport:{width:360,height:800},isMobile:true,hasTouch:true});
  const errors=[];
  for(const tab of [web,app]){
    tab.setDefaultTimeout(12000);
    tab.on('pageerror',e=>errors.push(e.name));
    await tab.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
  }
  const unlock=async p=>{await p.fill('#phrase',phrase);await p.click('#unlock');await p.locator('#add').waitFor()};
  const open=async(p,ticket)=>{
    await p.goto(base+'/brankas.html#ticket='+ticket+(p===app?'&app=1&theme=dark':''));
    await p.locator('#phrase').waitFor();
    assert.ok(new URL(p.url()).hash==='');
  };
  let used=false,completed=false,problem;
  const channel='/'+randomUUID();
  const helper=createServer(async(req,res)=>{
    if(used||req.method!=='POST'||req.url!==channel){res.writeHead(404).end();return}
    used=true;
    try{
      let ticket='';
      for await(const chunk of req){ticket+=chunk;if(ticket.length>64)throw Error('Ukuran tiket salah')}
      assert.ok(/^[0-9a-f]{64}$/.test(ticket));
      await open(app,ticket);
      await unlock(app);
      await app.getByRole('button',{name:service}).click();
      assert.ok(await app.inputValue('#password')===await web.inputValue('#password'));
      await app.fill('#service','Buku dari HP');
      await app.getByText('Simpan sandi',{exact:true}).click();
      await app.getByText('Buku dari HP').waitFor();
      await web.click('#cancel');
      await web.click('#refresh');
      await web.getByText('Buku dari HP').waitFor();
      for(const tab of [app,web]){
        await tab.getByRole('button',{name:'Buku dari HP'}).click();
        assert.equal((await tab.inputValue('#password')).length,24);
        await tab.click('#reveal');
        await tab.click('#lock');
        await tab.locator('#phrase').waitFor({state:'visible'});
        assert.ok(await tab.isHidden('#shelf'));
        assert.ok(await tab.isHidden('#editor'));
        assert.equal(await tab.locator('#list button').count(),0);
        for(const id of ['password','login','service','search','phrase']){
          assert.ok(await tab.inputValue('#'+id)==='');
        }
        assert.equal(await tab.getAttribute('#password','type'),'password');
      }
      assert.deepEqual(errors,[]);
      completed=true;
      res.writeHead(204).end();
    }catch(e){problem=e;res.writeHead(500).end()}
  });
  try{
    const ticket=await page.evaluate(async()=>{
      const r=await fetch('/v1/vault/ticket',{method:'POST',headers:{'X-Mimi':'1','Content-Type':'application/json'},body:'{}'});
      if(!r.ok)throw Error('Tiket web gagal');
      return (await r.json()).key;
    });
    await open(web,ticket);await web.fill('#repeat',phrase);await unlock(web);
    await web.click('#add');await web.fill('#service',service);
    await web.fill('#login','latihan@example.invalid');await web.click('#make');
    await web.getByText('Simpan sandi',{exact:true}).click();
    await web.getByRole('button',{name:service}).click();
    assert.equal((await web.inputValue('#password')).length,24);
    helper.listen(0,'127.0.0.1');await once(helper,'listening');
    const code=await runPhone('http://127.0.0.1:'+helper.address().port+channel);
    if(problem)throw problem;
    assert.equal(code,0);assert.ok(completed);
    console.log('OK brankas web ke tiket perangkat dan kembali, tampilan perangkat disimulasikan di Chromium');
  }finally{helper.close();helper.closeAllConnections();await web.close();await app.close()}
}
