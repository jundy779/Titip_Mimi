import test from 'node:test';
import assert from 'node:assert/strict';
import {generate,derive,newSalt,seal,unseal} from '../public/brankas-crypto.mjs';

test('brankas mengikat data ke akun dan versi, memakai IV baru',async()=>{
  const rows=[{id:'uji',service:'Buku Uji',login:'a@example.invalid',password:'hanya-untuk-pengujian'}];
  const salt=newSalt(),key=await derive('contoh frasa utama uji',salt);
  assert.equal(key.extractable,false);
  const env=await seal(key,'a',1,salt,rows);
  assert.notEqual(env.iv,(await seal(key,'a',1,salt,rows)).iv);
  assert.deepEqual(await unseal(key,'a',env),rows);
  await assert.rejects(unseal(key,'b',env));
  await assert.rejects(unseal(key,'a',{...env,revision:2}));
  await assert.rejects(unseal(await derive('frasa yang berbeda',salt),'a',env));
  await assert.rejects(unseal(key,'a',{...env,box:(env.box[0]==='A'?'B':'A')+env.box.slice(1)}));
});
test('generator sandi menghasilkan 24 karakter dari empat kelompok',()=>{
  for(let i=0;i<100;i++){
    const p=generate();
    assert.equal(p.length,24);
    for(const pattern of [/[a-z]/,/[A-Z]/,/\d/,/[^a-zA-Z0-9]/])assert.match(p,pattern);
  }
});
