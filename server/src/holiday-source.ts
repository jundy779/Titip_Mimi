import { Controller, Get } from '@nestjs/common';
import { readFile, writeFile, rename } from 'node:fs/promises';
import { years, validYear, isLeave, pad2, Year } from './almanak';

const months='januari februari maret april mei juni juli agustus september oktober november desember'.split(' ');
export const official = (year:number)=>'https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_'+year;

// Accept only complete annual lists whose counts match the government's summary.
export function parseOfficial(html:string,year:number):Year|null {
  const plain=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'')
    .replace(/<br\s*\/?>|<\/(?:li|p|div|h\d)>/gi,'\n').replace(/<[^>]*>/g,'')
    .replace(/&nbsp;|&#160;|\u00a0/g,' ').replace(/&(?:ndash|mdash);|&#821[12];|[–—]/g,'-')
    .replace(/[\u2060\u200b]/g,'').replace(/[ \t]+/g,' ');
  const counts=plain.match(/jumlah hari libur nasional (?:adalah )?(?:sebanyak )?(\d+) hari dan cuti bersama (?:sebanyak )?(\d+) hari/i);
  const national=plain.split(new RegExp('daftar lengkap hari libur nasional '+year+'\\s*:', 'i'))[1];
  if(!counts||!national) return null;
  const groups=national.split(new RegExp('daftar lengkap hari cuti bersama '+year+'[^:\\n]*:', 'i'));
  if(groups.length!==2) return null;
  const days:Year={};
  for(const [group,body] of groups.entries()) {
    for(const line of body.split('\n')) {
      const pair=line.trim().replace(/^\d+\.\s*/,'').split(':');
      if(pair.length!==2) continue;
      const month=months.findIndex(m=>new RegExp('\\b'+m+'\\b','i').test(pair[0]));
      if (month<0) continue;
      const part=pair[0].toLowerCase().split(months[month])[0];
      const nums=part.match(/\d+/g)?.map(Number)??[];
      if (!nums.length) return null;
      if (/\d\s*-\s*\d/.test(part)) {
        if(nums.length!==2||nums[1]<=nums[0]||nums[1]>31) return null;
        const end=nums[1]; nums.length=1;
        while(nums[nums.length-1]<end) nums.push(nums[nums.length-1]+1);
      }
      const title=pair[1].trim().replace(/[.;]+$/,'');
      if (!title || /[<>{}]/.test(title)) return null;
      for(const d of nums){
        const key=pad2(month+1)+'-'+pad2(d);
        if(days[key]) return null;
        days[key]=(group?'Cuti bersama · ':'')+title;
      }
    }
  }
  const leave=Object.values(days).filter(isLeave).length;
  if (leave!==Number(counts[2])||Object.keys(days).length-leave!==Number(counts[1])||!validYear(String(year),days)) return null;
  return days;
}
const signature=(data:Year)=>Object.keys(data).sort().map(k=>k+Number(isLeave(data[k]))).join(',');
export async function startAlmanak(file:string) {
  try {
    const saved=JSON.parse(await readFile(file,'utf8'));
    for(const k of Object.keys(saved)) if(validYear(k,saved[k])) years[k]=saved[k];
  } catch { /* startup without a cache */ }
  const update=async()=>{
    const year=new Date(Date.now()+7*3600000).getUTCFullYear();
    for(const y of [year,year+1]){
      try {
        const res=await fetch(official(y),{redirect:'error',signal:AbortSignal.timeout(12000)});
        if(!res.ok) continue;
        const html=await res.text();
        if (html.length>1500000) continue;
        const days=parseOfficial(html,y);
        if(!days || (years[y] && signature(years[y])===signature(days))) continue;
        years[y]=days;
        await writeFile(file+'.tmp',JSON.stringify(years));
        await rename(file+'.tmp',file);
      } catch { /* keep the previous verified list and retry tomorrow */ }
    }
  };
  void update();
  setInterval(()=>void update(),86400000).unref();
}

@Controller('v1')
export class AlmanakController {
  @Get('almanak') list() { return { years }; }
}
