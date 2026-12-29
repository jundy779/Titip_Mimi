import { ask } from './mimi-devices.js';

export function setupRecovery(root, {api, sync, ready, state, healthy}) {
  const box=root.querySelector('[data-recovery]');
  if(!box)return;
  const status=box.querySelector('[role=status]');
  const buttons=[...box.querySelectorAll('button')];
  const save=box.querySelector('[data-op=save]');
  const restore=box.querySelector('[data-op=restore]');
  const remove=box.querySelector('[data-op=remove]');
  let busy=false;
  const date=t=>new Date(t).toLocaleString('id-ID',{dateStyle:'medium',timeStyle:'short'});
  function show(data, note=''){
    save.textContent=data.id?'Ganti cadangan':'Buat cadangan';
    restore.hidden=!data.missing;
    restore.textContent='Pulihkan '+data.missing+' titipan';
    remove.hidden=!data.id;
    status.textContent=note+(data.id?data.count+' titipan · '+date(data.at)+'. '+(data.missing?data.missing+' sudah dihapus dari koleksi.':'Semua masih ada di koleksi.'):'Belum ada cadangan pribadi.');
  }
  async function execute(action){
    if(busy||!ready())return;
    busy=true;
    const owner=state().user.id;
    const active=()=>ready()&&state().user.id===owner&&box.isConnected;
    buttons.forEach(b=>b.disabled=true);
    status.textContent='Memeriksa titipan di akun…';
    try{
      if(action!=='read'){
        await sync();
        if(!active())return;
        if(!healthy())throw Error('Selesaikan sinkronisasi dulu, lalu coba lagi.');
      }
      const info=await api('/v1/recovery');
      if(!active())return;
      show(info);
      if(action==='read'||(action==='restore'&&!info.missing)||(action==='remove'&&!info.id))return;
      const description={
        save:info.id?'Salinan '+date(info.at)+' akan diganti dengan titipan yang sekarang ada di akun.':'Simpan satu salinan pribadi di server untuk memulihkan titipan yang terhapus.',
        restore:info.missing+' titipan dari '+date(info.at)+' akan muncul lagi di semua perangkat. Titipan yang masih ada tetap seperti sekarang.',
        remove:'Salinan '+date(info.at)+' akan dihapus dari server. Koleksi tetap ada.'
      };
      const label=action==='save'?save.textContent:action==='restore'?restore.textContent:'Hapus cadangan';
      if(!await ask(label+'?',description[action],label,{danger:action==='remove'||(action==='save'&&!!info.id)}))return;
      if(!active())return;
      if(!healthy())throw Error('Ada perubahan baru. Sinkronkan lalu coba lagi.');
      const result=await api('/v1/recovery',{action,id:info.id,rev:info.rev});
      if(action==='restore')await sync();
      if(active())show(result,action==='restore'?result.restored+' dipulihkan di akun. ':action==='save'?'Cadangan disimpan. ':'Cadangan dihapus. ');
    }catch(e){
      status.textContent=e.status===404?'Server belum mendukung cadangan pribadi.':e.status===409?'Titipan berubah. Periksa lagi sebelum melanjutkan.':e.status||e.name==='TypeError'?'Cadangan belum bisa diperiksa. Coba lagi.':e.message;
    }finally{buttons.forEach(b=>b.disabled=false);busy=false;}
  }
  for(const button of buttons)button.onclick=()=>execute(button.dataset.op);
  box.ontoggle=()=>{if(box.open)execute('read')};
}
