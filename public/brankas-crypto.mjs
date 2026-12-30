// v1. Web Crypto only. The master phrase and the derived non-extractable key never enter sync.
const utf8=new TextEncoder();
function base64(bytes){
  let s='';
  for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(s);
}
const decode=value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
const random=n=>crypto.getRandomValues(new Uint8Array(n));
export const newSalt=()=>base64(random(16));
export async function derive(phrase,salt){
  const bytes=utf8.encode(phrase.normalize('NFC'));
  try{
    const seed=await crypto.subtle.importKey('raw',bytes,'PBKDF2',false,['deriveKey']);
    return await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt:decode(salt)},
      seed,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  }finally{bytes.fill(0)}
}
function params(owner,{revision,salt,iv}){
  return {name:'AES-GCM',iv:decode(iv),tagLength:128,
    additionalData:utf8.encode(JSON.stringify(['mimi-vault-v1',owner,revision,salt]))};
}
export async function seal(key,owner,revision,salt,rows){
  const env={revision,salt,iv:base64(random(12))};
  const plain=utf8.encode(JSON.stringify({version:1,rows}));
  try{
    if(plain.length>524272)throw new RangeError('full');
    const data=await crypto.subtle.encrypt(params(owner,env),key,plain);
    return {...env,box:base64(new Uint8Array(data))};
  }finally{plain.fill(0)}
}
export async function unseal(key,owner,env){
  const plain=new Uint8Array(await crypto.subtle.decrypt(params(owner,env),key,decode(env.box)));
  try{
    const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(plain));
    if(value.version!==1||!Array.isArray(value.rows)||!value.rows.every(x=>x&&['id','service','login','password'].every(k=>typeof x[k]==='string')))throw Error('format');
    return value.rows;
  }finally{plain.fill(0)}
}
export function generate(){
  const groups=['abcdefghijkmnopqrstuvwxyz','ABCDEFGHJKLMNPQRSTUVWXYZ','23456789','!@#$%&*-_+=?'];
  const alphabet=groups.join('');
  for(;;){
    let text='';
    while(text.length<24){
      for(const n of random(32)){
        if(n>=256-256%alphabet.length)continue;
        text+=alphabet[n%alphabet.length];
        if(text.length===24)break;
      }
    }
    if(groups.every(group=>[...text].some(c=>group.includes(c))))return text;
  }
}
