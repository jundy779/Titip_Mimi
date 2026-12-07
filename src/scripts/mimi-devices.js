// Perangkat dan riwayat masuk di Profil web. Sama dengan menu di aplikasi HP (lib/perangkat.dart):
// perangkat yang sedang masuk, riwayat 180 hari, tombol Keluarkan, Laporkan, Hapus.
// Lokasi diambil sekali tepat setelah masuk, hanya bila pemilik menekan Izinkan. Pasangan tidak bisa melihat apa pun di sini.
import { icon } from './line-icons.mjs';

const toldKey = 'mimi-device-told';
const make = (tag, text = '', cls = '') => { const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; return n; };
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
export const methodNames = { google: 'Google', 'google-hp': 'Google (aplikasi HP)', telegram: 'Telegram', code: 'kode dari web', lama: 'sebelum riwayat dicatat' };

export function whenText(iso) {
  const d = new Date(iso);
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}, ${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`;
}
export function agoText(iso, now = new Date()) {
  const d = new Date(iso), m = Math.floor((now - d) / 60000);
  if (m < 2) return 'baru saja';
  if (m < 60) return `${m} menit lalu`;
  if (m < 1440) return `${Math.floor(m / 60)} jam lalu`;
  const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(now) - day(d)) / 86400000);
  return days === 1 ? 'kemarin' : `${days} hari lalu`;
}
const gb = mb => { const v = mb / 1024; return v >= 10 ? `${Math.round(v)} GB` : `${String(Math.round(v * 10) / 10).replace('.', ',')} GB`; };

/** Baris spesifikasi, sama urutannya dengan HP. */
export function specs(d) {
  if (!d) return [];
  const join = (xs, sep = ' ') => xs.filter(Boolean).join(sep);
  return [
    join([d.brand, d.model]),
    // Browser tanpa versi sistem: nama sistemnya sudah ada di judul kartu ("Chrome di Linux").
    d.kind === 'web' && !d.osVersion ? '' : join([d.os, d.osVersion]),
    join([d.ramMb && 'RAM ' + gb(d.ramMb), d.storageGb && `Penyimpanan ${d.storageGb} GB`, d.screen && 'Layar ' + d.screen.replace('x', ' x '), d.cpu && 'Prosesor ' + d.cpu], ' · '),
    join([d.app, d.appVersion]),
  ].filter(l => l.trim());
}
export const titleOf = x => x.device?.name || [x.device?.brand, x.device?.model].filter(Boolean).join(' ') || x.agent || 'Perangkat lama';
export function placeLabel(p) {
  if (!p) return '';
  return [p.place || `${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}`, p.accuracy != null ? `akurasi ${Math.round(p.accuracy)}\u00a0m` : ''].filter(Boolean).join(' · ');
}
const mapUrl = p => `https://www.google.com/maps?q=${p.lat},${p.lng}`;

/** Data browser ini. Tanpa izin apa pun: hanya yang memang dibagikan browser. */
export async function webDevice(nav = globalThis.navigator, scr = globalThis.screen) {
  const ua = nav?.userAgent || '';
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet'
    : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const version = (ua.match(/(?:Edg|OPR|SamsungBrowser|Firefox|Chrome|Version)\/([\d.]+)/) || [])[1]?.split('.')[0];
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : '';
  let model = '', osVersion = '';
  try {
    const hints = await nav.userAgentData?.getHighEntropyValues?.(['model', 'platformVersion']);
    model = hints?.model || '';
    const major = Number((hints?.platformVersion || '').split('.')[0]);
    // Windows memberi nomor versi platform, bukan nama: 13 ke atas berarti Windows 11, 1-10 berarti Windows 10.
    if (os === 'Windows') osVersion = major >= 13 ? '11' : major > 0 ? '10' : '';
    else if (major > 0) osVersion = String(major);
  } catch { /* browser tidak memberi */ }
  const dpr = globalThis.devicePixelRatio || 1;
  const w = Math.round((scr?.width || 0) * dpr), h = Math.round((scr?.height || 0) * dpr);
  const device = { kind: 'web', name: os ? `${browser} di ${os}${model ? ' (' + model + ')' : ''}` : browser, os, app: browser };
  if (model) device.model = model;
  if (osVersion) device.osVersion = osVersion;
  if (version) device.appVersion = version;
  if (w && h) device.screen = `${Math.min(w, h)}x${Math.max(w, h)}`;
  if (nav?.hardwareConcurrency) device.cpu = `${nav.hardwareConcurrency} inti`;
  for (const k of Object.keys(device)) if (!device[k]) delete device[k];
  return device;
}

/** Lokasi browser satu kali (paling lama 15 detik). null bila ditolak. */
export function locateOnce(geo = globalThis.navigator?.geolocation) {
  if (!geo) return Promise.resolve(null);
  return new Promise(resolve => geo.getCurrentPosition(
    p => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
    () => resolve(null),
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
  ));
}

export function ask(title, body, yes, { danger = false, no = 'Batal' } = {}) {
  return new Promise(resolve => {
    const box = make('dialog', '', 'day-sheet profile-sheet device-ask');
    box.append(make('h2', title), ...body.split('\n\n').map(t => make('p', t)));
    const row = make('div', '', 'agenda-actions');
    const cancel = make('button', no, 'quiet'); cancel.type = 'button';
    const ok = make('button', yes, danger ? 'danger' : 'primary'); ok.type = 'button';
    row.append(cancel, ok); box.append(row);
    const done = v => { box.close(); box.remove(); resolve(v); };
    cancel.onclick = () => done(false); ok.onclick = () => done(true);
    box.addEventListener('cancel', e => { e.preventDefault(); done(false); });
    document.body.append(box); box.showModal(); ok.focus();
  });
}

export function createDevices({ sync, notify }) {
  let box = null;

  // Setelah masuk: kirim data browser, tawarkan catat lokasi sekali. Saat dibuka: kirim ulang bila datanya berubah.
  async function report(fresh) {
    if (!sync.state.user) return;
    const device = await webDevice();
    const told = JSON.stringify(device);
    let stored = '';
    try { stored = localStorage.getItem(toldKey) || ''; } catch {}
    if (!fresh && stored === told) return;
    let location = null;
    if (fresh && navigator.geolocation && await ask('Catat lokasi saat masuk?',
      'Mimi menyimpan lokasi browser ini sekali saja, sekarang, ke riwayat masuk. Gunanya: kalau suatu hari ada yang masuk ke akunmu dari tempat asing, kamu langsung tahu.\n\nLokasi tidak dilacak terus. Yang bisa melihatnya hanya akunmu di Ruang Iqlima, pasangan tidak.',
      'Izinkan', { no: 'Lewati' })) {
      location = await locateOnce();
      if (!location) notify('Lokasi tidak diizinkan browser. Tidak apa-apa, riwayat tetap tercatat.');
    }
    try {
      await sync.call('/v1/devices/current', { device, ...(location ? { location } : {}) });
      try { localStorage.setItem(toldKey, told); } catch {}
    } catch { /* dicoba lagi saat web dibuka berikutnya */ }
    if (box?.isConnected) void load();
  }
  document.addEventListener('mimi-login', () => { void report(true); });
  if (sync.state.user) setTimeout(() => { void report(false); }, 1500);

  const line = (name, text, extra) => { const p = make('p', '', 'device-line'); p.append(icon(name, 'line-icon device-icon'), make('span', text)); if (extra) p.append(' ', extra); return p; };
  const mapLink = p => { const a = make('a', 'Lihat peta'); a.href = mapUrl(p); a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; };
  const button = (text, cls, onclick) => { const b = make('button', text, cls); b.type = 'button'; b.onclick = onclick; return b; };

  async function act(fn) {
    try { await fn(); } catch (e) { notify(e.message || 'Belum berhasil. Coba lagi, ya.'); }
    if (sync.state.user) await load();
  }
  async function signOut(d) {
    if (d.current) {
      if (await ask('Keluar dari browser ini?', 'Titipan di browser ini tetap ada. Untuk masuk lagi, pakai tombol Google di Akun dan sinkron.', 'Keluar')) { await sync.logout(); box.closest('dialog')?.close(); }
      return;
    }
    if (!await ask(`Keluarkan ${titleOf(d)}?`, 'Perangkat itu harus masuk lagi kalau mau membuka Ruang Iqlima.', 'Keluarkan')) return;
    await act(async () => { await sync.call(`/v1/devices/${d.id}/sign-out`, {}); notify(`${titleOf(d)} sudah dikeluarkan.`); });
  }
  async function report2(path, title, here) {
    if (!await ask('Bukan kamu yang masuk?', `${title} akan langsung dikeluarkan dan ditandai dilaporkan. Mimi juga mengabari lewat Telegram. Setelah itu, amankan akun Google atau Telegram-mu.${here ? '\n\nIni browser yang sedang kamu pakai, jadi browser ini ikut keluar.' : ''}`, 'Laporkan', { danger: true })) return;
    try {
      const r = await sync.call(path, {});
      if (r.signedOutHere) { await sync.logout(); box.closest('dialog')?.close(); return; }
      notify('Laporan diterima. Perangkat itu sudah dikeluarkan.');
    } catch (e) { notify(e.message || 'Belum berhasil. Coba lagi, ya.'); }
    await load();
  }
  async function forget(l) {
    if (!await ask('Hapus dari riwayat?', l.active ? 'Catatan ini hilang dari riwayat. Perangkatnya tetap masuk; keluarkan dari daftar perangkat kalau perlu.' : 'Catatan masuk ini dihapus dari server.', 'Hapus')) return;
    await act(async () => { await sync.call(`/v1/logins/${l.id}/remove`, {}); notify('Dihapus dari riwayat.'); });
  }

  function deviceCard(d) {
    const li = make('li', '', 'device' + (d.current ? ' current' : ''));
    const head = make('p', '', 'device-head');
    head.append(make('strong', titleOf(d)));
    if (d.current) head.append(make('span', 'Perangkat ini', 'device-badge strong'));
    li.append(head);
    for (const s of specs(d.device)) li.append(line('chip', s));
    li.append(line('login', `Masuk ${whenText(d.signedInAt)} lewat ${methodNames[d.method] || d.method}${d.ip ? ' · IP ' + d.ip : ''}`));
    li.append(line('clock', `Terakhir aktif ${d.current ? 'sekarang' : agoText(d.lastSeenAt)}`));
    li.append(d.location ? line('pin', 'Lokasi saat masuk: ' + placeLabel(d.location), mapLink(d.location)) : line('pin', 'Lokasi saat masuk tidak dicatat'));
    const row = make('div', '', 'device-actions');
    row.append(button('Laporkan', 'quiet danger-text', () => report2(`/v1/devices/${d.id}/report`, titleOf(d), d.current)),
      button(d.current ? 'Keluar dari browser ini' : 'Keluarkan', '', () => signOut(d)));
    li.append(row);
    return li;
  }
  function loginCard(l) {
    const li = make('li', '', 'device' + (l.reported ? ' reported' : ''));
    const head = make('p', '', 'device-head');
    const status = l.reported ? 'Dilaporkan' : l.current ? 'Perangkat ini' : l.active ? 'Masih masuk' : 'Sudah keluar';
    head.append(make('strong', titleOf(l)), make('span', status, 'device-badge' + (l.reported ? ' danger' : l.current ? ' strong' : '')));
    li.append(head, line('login', `${whenText(l.at)} lewat ${methodNames[l.method] || l.method}`));
    const sp = specs(l.device).slice(0, 2);
    if (sp.length) li.append(line('chip', sp.join(' · ')));
    const net = [l.agent, l.ip && 'IP ' + l.ip].filter(Boolean).join(' · ');
    if (net) li.append(line('globe', net));
    if (l.location) li.append(line('pin', placeLabel(l.location), mapLink(l.location)));
    const row = make('div', '', 'device-actions');
    if (!l.reported) row.append(button('Laporkan', 'quiet danger-text', () => report2(`/v1/logins/${l.id}/report`, titleOf(l), l.current)));
    row.append(button('Hapus', 'quiet', () => forget(l)));
    li.append(row);
    return li;
  }

  async function load() {
    if (!box?.isConnected) return;
    if (!sync.state.user) {
      box.replaceChildren(make('p', 'Masuk dulu di Akun dan sinkron. Setelah itu, semua HP dan browser yang masuk ke akunmu muncul di sini.'));
      return;
    }
    box.setAttribute('aria-busy', 'true');
    try {
      const [{ devices }, { logins }] = await Promise.all([sync.call('/v1/devices'), sync.call('/v1/logins')]);
      const others = devices.filter(d => !d.current).length;
      const list = make('ul', '', 'device-list'); list.append(...devices.map(deviceCard));
      const out = [make('h3', `Perangkat yang sedang masuk (${devices.length})`), make('p', 'Merek, spesifikasi, dan lokasi diambil saat perangkat itu masuk.', 'muted'), list];
      if (others) out.push(button(`Keluarkan ${others} perangkat lain`, '', async () => {
        if (!await ask('Keluarkan semua perangkat lain?', 'Semua HP dan browser selain yang ini harus masuk lagi.', 'Keluarkan semua')) return;
        await act(async () => { const r = await sync.call('/v1/devices/sign-out-others', {}); notify(`${r.signedOut || 0} perangkat dikeluarkan.`); });
      }));
      const history = make('ul', '', 'device-list'); history.append(...logins.map(loginCard));
      out.push(make('h3', 'Riwayat masuk'), make('p', logins.length ? 'Disimpan 180 hari. Laporkan yang bukan kamu; perangkatnya langsung dikeluarkan.' : 'Belum ada catatan.', 'muted'), history,
        make('p', 'Halaman ini hanya untuk akunmu. Pasangan tidak bisa melihat perangkat, lokasi, atau riwayat masukmu.', 'muted'));
      box.replaceChildren(...out);
    } catch (e) {
      const retry = button('Coba lagi', '', () => load());
      box.replaceChildren(make('p', e.message || 'Belum bisa memuat.'), retry);
    }
    box.removeAttribute('aria-busy');
  }

  function mountProfile(el, opener) {
    box = el;
    box.replaceChildren(make('p', 'Memuat…', 'muted'));
    if (opener) opener.addEventListener('click', () => { void load(); });
  }

  return { mountProfile, report, load };
}
