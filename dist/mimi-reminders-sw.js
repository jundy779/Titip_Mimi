// Service worker Mimi: menampilkan notifikasi (dari halaman atau dari server lewat Web Push)
// dan menangani ketukan pada notifikasi.
const api = new URL(self.location.href).searchParams.get('api') || '';
const home = () => new URL('./', self.registration.scope);

async function windows() { return self.clients.matchAll({ type: 'window', includeUncontrolled: true }); }

self.addEventListener('push', event => {
  let msg = {};
  try { msg = event.data ? event.data.json() : {}; } catch { msg = { title: 'Mimi ♡', body: event.data ? event.data.text() : '' }; }
  event.waitUntil((async () => {
    // Ruang Iqlima sedang dibuka dan dilihat: halaman sudah menampilkan pengingatnya sendiri.
    if (msg.type !== 'test' && (await windows()).some(c => c.focused && c.visibilityState === 'visible')) return;
    const actions = Array.isArray(msg.actions) && msg.t ? msg.actions.slice(0, 2) : [];
    await self.registration.showNotification(String(msg.title || 'Mimi ♡').slice(0, 80), {
      body: String(msg.body || '').slice(0, 300),
      icon: './remind.webp',
      badge: './favicon.png',
      // Tag sama dengan notifikasi dari halaman, jadi yang datang dua kali saling menggantikan.
      tag: String(msg.tag || 'mimi'),
      renotify: msg.type === 'agenda',
      data: { id: msg.type === 'agenda' ? msg.id : msg.type === 'test' ? 'test' : '', type: msg.type || '', t: msg.t || '' },
      actions,
    });
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const data = event.notification.data || {};
  // Tombol Sudah selesai / Tunda: dikerjakan di server tanpa membuka web.
  if ((event.action === 'done' || event.action === 'snooze') && data.t) {
    event.waitUntil((async () => {
      let message = 'Belum berhasil. Buka Ruang Iqlima, ya.';
      try {
        const res = await fetch(api + '/v1/push/action', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Mimi': '1' }, body: JSON.stringify({ t: data.t, action: event.action }), credentials: 'omit' });
        const body = await res.json().catch(() => ({}));
        message = body.message || (res.ok ? 'Siap ♡' : message);
      } catch {}
      for (const c of await windows()) c.postMessage({ type: 'mimi-push-acted', message });
      if (!(await windows()).length) await self.registration.showNotification(message, { icon: './remind.webp', tag: 'mimi-ok', silent: true });
    })());
    return;
  }
  const id = typeof data.id === 'string' ? data.id : '';
  const url = home();
  if (id) url.searchParams.set('agenda', id);
  event.waitUntil((async () => {
    for (const client of await windows()) {
      const open = new URL(client.url);
      if (open.origin === url.origin && open.pathname === url.pathname) {
        await client.focus();
        if (id) client.postMessage({ type: 'mimi-open-agenda', id });
        return;
      }
    }
    await self.clients.openWindow(url.href);
  })());
});

// Browser mengganti langganan push (jarang): daftarkan ulang memakai sesi cookie bila ada.
self.addEventListener('pushsubscriptionchange', event => {
  const options = event.oldSubscription?.options;
  if (!options) return;
  event.waitUntil((async () => {
    try {
      const sub = await self.registration.pushManager.subscribe(options);
      await fetch(api + '/v1/push/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Mimi': '1' }, credentials: api ? 'omit' : 'same-origin', body: JSON.stringify({ subscription: sub.toJSON() }) });
    } catch {}
  })());
});

// Offline fallback for the public calendar only. Never cache account pages or API responses.
const calendarCache='mimi-calendar-public-v1';
self.addEventListener('message',event=>{
  if(event.data?.type!=='store-calendar' || event.origin!==self.location.origin)return;
  const json=JSON.stringify(event.data.years);
  if(json && json.length<100000)event.waitUntil(caches.open(calendarCache).then(c=>c.put('/calendar-snapshot',new Response(json))));
});
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.mode!=='navigate'||url.origin!==self.location.origin||url.pathname!==home().pathname||url.search)return;
  event.respondWith(fetch(event.request).catch(async()=>{
    const data=await (await caches.open(calendarCache)).match('/calendar-snapshot');
    if(!data)return Response.error();
    const years=await data.json();
    const rows=Object.keys(years).sort().reverse().map(year=>{
      if(!/^20\d\d$/.test(year))return '';
      return '<h2>'+year+'</h2>'+Object.entries(years[year]).sort().map(([date,title])=>{
        if(!/^\d\d-\d\d$/.test(date))return '';
        const day=new Date(year+'-'+date+'T00:00Z').toLocaleDateString('id-ID',{month:'long',day:'numeric',weekday:'short',timeZone:'UTC'});
        return '<p><b>'+day+'</b> · '+String(title).replaceAll('&','&amp;').replaceAll('<','&lt;')+'</p>';
      }).join('');
    }).join('');
    return new Response('<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kalender Mimi</title><style>body{font:16px/1.55 system-ui;background:#fff7f7;color:#43283a;max-width:38rem;margin:auto;padding:1rem}h2,a{color:#96395f}p{border-bottom:1px solid #ead9de;padding-bottom:.65rem}</style><h1>Kalender Mimi</h1>Offline · Jadwal terakhir yang tersimpan. <a href="/">Coba lagi</a>'+rows+'</html>',{headers:{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'"}});
  }));
});
