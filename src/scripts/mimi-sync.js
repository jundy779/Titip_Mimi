// Sinkron Titip Mimi: login Google, pindahkan titipan browser atas persetujuan, lalu sinkron otomatis.
// Titipan tetap tersimpan di browser (bisa dipakai offline); server menjadi salinan bersama antarperangkat.
// Tanpa konfigurasi PUBLIC_GOOGLE_CLIENT_ID, semua fungsi ini diam dan web berjalan lokal seperti biasa.

import { setupRecovery } from './mimi-recovery.js';
import { space, personal } from './mimi-space.mjs';
import { syncJournal } from './mimi-journal.mjs';

const stateKey = 'titip-mimi-sync-v1';
const tokenKey = 'titip-mimi-session';
const apiBase = (import.meta.env?.PUBLIC_MIMI_API || '').replace(/\/$/, '');
// Client ID dari build, atau dari server yang mengisi <meta name="mimi-google"> saat halaman dikirim.
const googleClientId = import.meta.env?.PUBLIC_GOOGLE_CLIENT_ID || globalThis.document?.querySelector('meta[name="mimi-google"]')?.getAttribute('content') || '';
const crossOrigin = Boolean(apiBase) && new URL(apiBase, location.href).origin !== location.origin;
const uuid = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
const strip = ({ seq, deleted, ...item }) => item;

function readState() {
  try {
    const s = JSON.parse(personal.getItem(stateKey) || '{}');
    return { user: s.user && s.user.id === space.owner ? s.user : null, cursor: s.cursor || 0, migrated: Boolean(s.migrated), dirty: Array.isArray(s.dirty) ? s.dirty : [], tombstones: Array.isArray(s.tombstones) ? s.tombstones : [], lastSync: s.lastSync || 0 };
  } catch { return { user: null, cursor: 0, migrated: false, dirty: [], tombstones: [], lastSync: 0 }; }
}

export function createSync({ getItems, setItems, notify = () => {} }) {
  let state = readState();
  let serverRevision = '', checked = false;
  let status = '', timer = 0, running = null, again = false, profile = null;
  const enabled = Boolean(googleClientId && space);
  const persist = (next = state) => {
    personal.setItem(stateKey, JSON.stringify(next));
    state = next;
  };
  const token = () => { try { return localStorage.getItem(tokenKey) || ''; } catch { return ''; } };

  async function api(path, body) {
    space.check();
    const headers = { 'Content-Type': 'application/json', 'X-Mimi': '1' };
    if (crossOrigin) { headers['X-Mimi-Client'] = 'token'; if (token()) headers.Authorization = 'Bearer ' + token(); }
    const res = await fetch(apiBase + path, {
      method: body === undefined ? 'GET' : 'POST', headers, credentials: crossOrigin ? 'omit' : 'same-origin',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = res.status === 204 ? {} : await res.json().catch(() => ({}));
    space.check();
    if (!res.ok) { const error = new Error(data.message || 'Gagal'); error.status = res.status; error.code = data.code; throw error; }
    return data;
  }

  // Dipanggil sebelum titipan disimpan di browser: beri ID, tandai yang berubah, catat yang dihapus.
  function stamp(prev, next, write) {
    const tombstones = [...state.tombstones];
    const now = Date.now();
    const before = new Map(prev.filter(i => i.clientId).map(i => [i.clientId, i]));
    const dirty = new Set(state.dirty);
    const out = next.map(item => {
      const id = item.clientId || uuid();
      const old = before.get(id);
      before.delete(id);
      const { updatedAt, ...rest } = item;
      if (old && JSON.stringify({ ...strip(old), updatedAt: 0 }) === JSON.stringify({ ...rest, clientId: id, updatedAt: 0 })) return { ...item, clientId: id };
      if (!old && item.demo) return { ...item, clientId: id };
      // Contoh bawaan yang diubah Iqlima menjadi titipan sungguhan.
      delete rest.demo;
      dirty.add(id);
      return { ...rest, clientId: id, updatedAt: now };
    });
    for (const [id, old] of before) {
      if (old.demo) continue;
      tombstones.push({ clientId: id, deleted: true, updatedAt: now });
      dirty.delete(id);
    }
    const previous = state;
    persist({ ...state, dirty: [...dirty], tombstones });
    try { write(out); }
    catch (error) { persist(previous); throw error; }
    return out;
  }

  function ready() { return enabled && state.user && state.migrated && !getItems().some(i => !i.clientId); }
  const realItems = () => getItems().filter(i => !i.demo);

  function schedule(delay = 800) {
    if (!ready()) return;
    clearTimeout(timer);
    timer = setTimeout(() => { void sync(); }, delay);
  }

  function setStatus(text) { status = text; renderProfile(); }

  // Gabungkan data server ke browser: versi yang lebih baru menang, sama seperti di server.
  function merge(remote, dirty, tombstones, rejected) {
    if (!remote.length) return;
    const local = getItems();
    const byId = new Map(local.map(item => [item.clientId, item]));
    const removed = new Map(tombstones.map(t => [t.clientId, t.updatedAt]));
    const added = [];
    let changed = byId.size !== local.length;
    for (const r of remote) {
      const id = r.clientId;
      const mine = byId.get(id);
      if (rejected.has(id) || (removed.get(id) || 0) >= r.updatedAt ||
          (mine && mine.updatedAt > r.updatedAt)) continue;
      dirty.delete(id);
      if (r.deleted) { if (byId.delete(id)) changed = true; continue; }
      const item = strip(r);
      if (mine && JSON.stringify(mine) === JSON.stringify(item)) continue;
      if (!mine) added.push(id);
      byId.set(id, item);
      changed = true;
    }
    if (changed) {
      const order = new Set([...added.reverse(), ...byId.keys()]);
      setItems([...order].map(id => byId.get(id)).filter(Boolean));
    }
  }

  // Kalender tersambung (Luma, Google, dan lain-lain): selama web terbuka, minta server mengecek yang sudah
  // lebih dari 2 menit, tepat sebelum menarik titipan, supaya acara yang baru didaftar langsung muncul.
  let calendarPoke = 0;
  async function pokeCalendars() {
    if (Date.now() - calendarPoke < 2 * 60000) return;
    calendarPoke = Date.now();
    try { await api('/v1/calendars/refresh-stale', {}); } catch (error) { if (error.status === 401) throw error; }
  }

  async function sync() {
    if (!ready()) return;
    if (running) { again = true; return running; }
    running = (async () => {
      checked = false;
      setStatus('Menyinkronkan…');
      try {
        await pokeCalendars();
        // Karantina penolakan hanya selama putaran ini. Perubahan tetap
        // tersimpan dan bisa dikirim lagi setelah pengguna memperbaikinya.
        const rejected = new Set();
        do {
          again = false;
          const dirty = new Set(state.dirty);
          const changes = [...getItems().filter(i => dirty.has(i.clientId)), ...state.tombstones]
            .filter(c => !rejected.has(c.clientId)).slice(0, 500);
          const sentAt = new Map(changes.map(c => [c.clientId, c.updatedAt]));
          const res = await api('/v1/sync', { changes, since: state.cursor });
          const done = new Set();
          for (const r of res.results) {
            if (r.status === 'invalid') rejected.add(r.clientId);
            else done.add(r.clientId);
          }
          const pending = new Set(state.dirty);
          for (const i of getItems()) {
            if (done.has(i.clientId) && i.updatedAt === sentAt.get(i.clientId)) pending.delete(i.clientId);
          }
          const tombstones = state.tombstones.filter(t => !(changes.includes(t) && done.has(t.clientId)));
          // Bila penulisan gagal, cursor lama tetap berlaku untuk percobaan berikutnya.
          merge(res.items, pending, tombstones, rejected);
          const advanced = res.cursor > state.cursor;
          persist({ ...state, dirty: [...pending], tombstones, cursor: res.cursor });
          if ((res.more && advanced) || (changes.length === 500 &&
              ([...pending].some(id => !rejected.has(id)) || tombstones.some(t => !rejected.has(t.clientId))) &&
              res.results.length)) again = true;
        } while (again);
        // Catatan harian (dinding bangga, lega, cek keluar, To-Do harian) ikut sinkron dengan HP.
        let profilePending=false;
        const changed = await syncJournal(api, personal, state.user.id, Date.now(), ()=>{profilePending=true});
        if (!profilePending && !rejected.size && !state.dirty.length && !state.tombstones.length && !again) {
          persist({...state,lastSync:Date.now()});
          checked=true;
        }
        if (changed.length) document.dispatchEvent(new CustomEvent('mimi-journal', { detail: changed }));
        setStatus(rejected.size ? rejected.size + ' perubahan belum diterima. Periksa isi titipan.' :
          profilePending ? 'Profil tersimpan di browser. Sinkron otomatis setelah server diperbarui.' : '');
      } catch (error) {
        if (error.name === 'QuotaExceededError') { setStatus('Penyimpanan browser penuh. Kosongkan ruang lalu coba lagi.'); return; }
        if (error.status === 401) { signedOut(); }
        else setStatus(navigator.onLine === false ? 'Sedang offline. Titipan aman di browser, nanti Mimi coba lagi.' : 'Belum bisa sinkron. Mimi coba lagi sebentar lagi.');
      } finally { running = null; if(again && ready()){again=false; schedule(500);}  }
    })();
    return running;
  }

  async function login(credential) {
    try {
      setStatus('Memeriksa akun Google…');
      const res = await api('/v1/auth/google', { credential });
      space.enter(res.user, res.token);
    } catch (error) {
      setStatus(error.message || 'Belum bisa masuk. Coba lagi, ya.');
    }
  }

  function signedOut() {
    clearTimeout(timer);
    state = { ...state, user: null };
    try { space.enter(null); }
    catch { setStatus('Gagal menutup ruang. Periksa penyimpanan browser.'); }
  }

  // Fitur lain bisa membereskan diri sebelum sesi berakhir (misalnya mencabut notifikasi perangkat ini).
  const logoutHooks = [];
  async function logout() {
    for (const fn of logoutHooks) { try { await fn(); } catch {} }
    try { await api('/v1/auth/logout', {}); } catch {}
    signedOut();
  }

  async function migrate() {
    const items = realItems();
    if (items.length !== getItems().length) setItems(items);
    try { persist({ ...state, dirty: [...new Set([...state.dirty, ...items.map(i => i.clientId)])], migrated: true }); }
    catch { setStatus('Penyimpanan browser penuh. Periksa ruang kosong.'); return; }
    setStatus('Memindahkan ' + items.length + ' titipan…');
    await sync();
    if (!status) notify('Titipan dan catatan harian sudah tersinkron ♡');
  }

  // ---------- Bagian Akun di Profil ----------
  let gisLoading = null;
  function loadGoogle() {
    if (globalThis.google?.accounts?.id) return Promise.resolve();
    gisLoading ||= new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true; script.onload = resolve; script.onerror = reject;
      document.head.append(script);
    });
    return gisLoading;
  }
  function renderProfile() {
    if (!profile?.isConnected) return;
    const $ = sel => profile.querySelector(sel);
    const text = $('[data-account-status]'), button = $('[data-google-button]'), ask = $('[data-migrate]'), out = $('[data-logout]');
    if (!enabled) {
      text.textContent = 'Login Google belum diaktifkan. Titipanmu tersimpan di browser ini.';
      button.hidden = ask.hidden = out.hidden = true;
      return;
    }
    const count = realItems().length;
    const when = state.lastSync ? new Date(state.lastSync).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '';
    text.textContent = status || (state.user
      ? (state.migrated ? 'Masuk sebagai ' + state.user.email + '.' + (when ? ' Sinkron terakhir ' + when + '.' : '') : 'Masuk sebagai ' + state.user.email + '.')
      : 'Masuk dengan Google supaya titipan muncul di HP dan laptop.');
    const tools=$('[data-account-tools]');
    if(tools){
      tools.hidden=!ready();
      const n=state.dirty.length+state.tombstones.length;
      $('[data-sync-detail]').textContent=(n?n+' perubahan titipan menunggu. ':checked?'Titipan dan jurnal sudah diperiksa. ':'Menunggu pemeriksaan akun. ')+serverRevision;
      $('[data-sync-now]').disabled=status==='Menyinkronkan…';
    }
    out.hidden = !state.user;
    $('[data-app-link]').hidden = !state.user;
    ask.hidden = !state.user || state.migrated;
    $('[data-migrate-text]').textContent = 'Sinkronkan ' + (count ? count + ' titipan dan ' : '') + 'catatan harian di browser ini dengan akunmu?';
    button.hidden = Boolean(state.user);
    if (tgBox?.isConnected && Boolean(tg) !== Boolean(state.user)) void refreshTelegram();
    if (!state.user && !button.dataset.ready) {
      button.dataset.ready = 'loading';
      loadGoogle().then(() => {
        google.accounts.id.initialize({ client_id: googleClientId, callback: r => login(r.credential), auto_select: false });
        google.accounts.id.renderButton(button, { theme: 'outline', shape: 'pill', text: 'signin_with', locale: 'id' });
        button.dataset.ready = 'yes';
      }).catch(() => { button.dataset.ready = ''; text.textContent = (status ? status + ' ' : '') + 'Tombol Google belum bisa dimuat. Cek koneksi atau pemblokir iklan, lalu buka Profil lagi.'; });
    }
  }
  function mountProfile(el) {
    profile = el;
    const now=el.querySelector('[data-sync-now]');
    if(now)now.onclick=()=>sync();
    setupRecovery(el,{api,sync,ready,state:()=>state,healthy:()=>checked&&!running&&!status&&!state.dirty.length&&!state.tombstones.length});
    if(now&&ready())api('/v1/status').then(res=>{
      serverRevision=res.revision?'Versi server '+res.revision+'.':'';
      if(profile===el)renderProfile();
    }).catch(()=>{});
    el.querySelector('[data-migrate-yes]').onclick = () => migrate();
    el.querySelector('[data-migrate-later]').onclick = () => { el.querySelector('[data-migrate]').hidden = true; notify('Oke, titipan tetap di browser ini dulu. Tawaran ini ada di Profil kapan saja.'); };
    el.querySelector('[data-logout]').onclick = () => logout();
    // Aplikasi HP masuk dengan kode sekali pakai dari sini, tanpa login Google di HP.
    el.querySelector('[data-app-code]').onclick = async () => {
      const box = el.querySelector('[data-app-out]');
      try {
        const { code } = await call('/v1/auth/device-code', {});
        const server = apiBase || location.origin;
        box.hidden = false;
        box.replaceChildren('Di aplikasi Titip Mimi, buka Profil lalu isi bagian Akun Titip Mimi:', document.createElement('br'),
          'Alamat server: ', Object.assign(document.createElement('b'), { textContent: server }), document.createElement('br'),
          'Kode: ', Object.assign(document.createElement('b'), { className: 'app-code', textContent: code.slice(0, 4) + '-' + code.slice(4) }), ' (10 menit, sekali pakai)');
      } catch (e) { notify(e.message || 'Kode belum bisa dibuat.'); }
    };
    renderProfile();
  }

  // ---------- Telegram di Profil ----------
  // Status diambil dari server. Tautan "Hubungkan" sekali pakai dan berlaku 10 menit.
  let tg = null, tgBox = null, tgNote = '', tgPoll = 0, tgReplacing = false;
  const clock = m => m == null ? '' : String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const minutes = v => { const m = /^(\d{2}):(\d{2})$/.exec(v || ''); return m ? +m[1] * 60 + +m[2] : null; };
  async function refreshTelegram() {
    if (!enabled || !state.user) { tg = null; renderTelegram(); return; }
    try { tg = await api('/v1/telegram'); } catch (error) { tg = null; tgNote = error.status === 503 || error.status === 404 ? '' : 'Status Telegram belum bisa dimuat.'; }
    renderTelegram();
  }
  function renderTelegram() {
    if (!tgBox?.isConnected) return;
    const $ = sel => tgBox.querySelector(sel);
    const text = $('[data-telegram-status]'), linkBtn = $('[data-telegram-link]'), quiet = $('[data-telegram-quiet]'), cut = $('[data-telegram-unlink]');
    const form = $('[data-bot-form]'), line = $('[data-bot-line]'), manage = $('[data-bot-manage]');
    linkBtn.hidden = quiet.hidden = cut.hidden = line.hidden = manage.hidden = true;
    form.hidden = !tgReplacing;
    if (!enabled || !state.user) { form.hidden = true; text.textContent = 'Masuk dengan akun Google dulu. Setelah itu Telegram bisa dihubungkan, dan foto nota yang kamu kirim ke Mimi muncul di sini.'; return; }
    if (!tg) { text.textContent = tgNote || 'Memuat status Telegram…'; return; }
    const bot = tg.bot || {};
    if (!tg.enabled) {
      form.hidden = !bot.canInstall;
      $('[data-bot-save]').textContent = 'Pasang bot';
      text.textContent = tgNote || (bot.canInstall ? 'Mimi belum punya bot Telegram. Bikin dulu di BotFather (sekitar 5 menit, ada panduannya di bawah), lalu tempel tokennya di sini.' : 'Bot Telegram belum dipasang. Minta yang punya akses server untuk memasangnya.');
      return;
    }
    if (bot.username) {
      line.hidden = false;
      line.replaceChildren('Bot Mimi: ', Object.assign(document.createElement('a'), { href: 'https://t.me/' + bot.username, textContent: '@' + bot.username, target: '_blank', rel: 'noopener' }));
    }
    manage.hidden = !(bot.mine && bot.source === 'profil');
    if (tgReplacing) $('[data-bot-save]').textContent = 'Simpan token baru';
    if (!tg.linked) {
      text.textContent = tgNote || 'Belum terhubung. Setelah terhubung, kirim teks, foto nota, video, atau dokumen ke Mimi di Telegram, dan pengingat datang lewat Telegram juga.';
      linkBtn.hidden = false;
      return;
    }
    clearInterval(tgPoll); tgNote = '';
    text.textContent = 'Tersambung' + (tg.username ? ' ke @' + tg.username : '') + ' ♡ Kirim apa saja ke Mimi di Telegram, nanti muncul di Koleksi.';
    quiet.hidden = cut.hidden = false;
    const off = tg.quietStart == null || tg.quietStart === tg.quietEnd;
    $('[data-quiet-off]').checked = off;
    $('[data-quiet-start]').value = clock(off ? 1320 : tg.quietStart);
    $('[data-quiet-end]').value = clock(off ? 360 : tg.quietEnd);
    $('[data-quiet-start]').disabled = $('[data-quiet-end]').disabled = off;
  }
  async function linkTelegram() {
    const pending = window.open('', '_blank');
    try {
      const { url } = await api('/v1/telegram/link', {});
      if (pending) pending.location.href = url; else location.href = url;
      tgNote = 'Telegram terbuka. Ketuk Mulai (Start) di sana, lalu kembali ke sini ♡';
      renderTelegram();
      clearInterval(tgPoll);
      const until = Date.now() + 10 * 60000;
      tgPoll = setInterval(() => { if (Date.now() > until || tg?.linked) clearInterval(tgPoll); else if (!document.hidden) void refreshTelegram(); }, 3000);
    } catch (error) {
      pending?.close();
      tgNote = error.message || 'Belum bisa membuat tautan Telegram.'; renderTelegram();
    }
  }
  async function saveQuiet() {
    const $ = sel => tgBox.querySelector(sel);
    const off = $('[data-quiet-off]').checked;
    const body = off ? { quietStart: null, quietEnd: null } : { quietStart: minutes($('[data-quiet-start]').value), quietEnd: minutes($('[data-quiet-end]').value) };
    if (!off && (body.quietStart == null || body.quietEnd == null)) return;
    try { tg = await api('/v1/telegram/settings', body); notify(off ? 'Jam tenang dimatikan.' : 'Jam tenang ' + clock(body.quietStart) + ' sampai ' + clock(body.quietEnd) + ' ♡'); }
    catch (error) { notify(error.message || 'Jam tenang belum tersimpan.'); }
    renderTelegram();
  }
  async function unlinkTelegram() {
    try { await api('/v1/telegram/unlink', {}); notify('Telegram sudah diputus. Titipanmu tetap aman.'); } catch (error) { notify(error.message || 'Belum bisa memutus Telegram.'); }
    await refreshTelegram();
  }
  async function installBot(event) {
    event.preventDefault();
    const input = tgBox.querySelector('[data-bot-token]'), save = tgBox.querySelector('[data-bot-save]');
    if (!input.value.trim()) { input.focus(); return; }
    save.disabled = true; tgNote = 'Mimi lagi kenalan sama botnya…'; renderTelegram();
    try {
      tg = await api('/v1/telegram/bot', { token: input.value });
      input.value = ''; tgReplacing = false; tgNote = '';
      notify('Bot @' + tg.bot.username + ' terpasang ♡ Sekarang tekan Hubungkan Telegram.');
    } catch (error) { tgNote = error.message || 'Bot belum bisa dipasang. Coba lagi, ya.'; }
    save.disabled = false;
    renderTelegram();
  }
  async function removeBot() {
    if (!confirm('Lepas bot @' + (tg?.bot?.username || '') + '? Sambungan Telegram diputus, titipan tetap aman.')) return;
    try { await api('/v1/telegram/bot/remove', {}); notify('Bot dilepas. Titipanmu tetap aman ♡'); } catch (error) { notify(error.message || 'Bot belum bisa dilepas.'); }
    tgReplacing = false; tgNote = '';
    await refreshTelegram();
  }
  function mountTelegram(el) {
    tgBox = el;
    el.querySelector('[data-bot-form]').onsubmit = installBot;
    el.querySelector('[data-bot-peek]').onclick = e => {
      const input = el.querySelector('[data-bot-token]'), show = input.type === 'password';
      input.type = show ? 'text' : 'password'; e.target.textContent = show ? 'Tutup' : 'Lihat'; e.target.setAttribute('aria-pressed', String(show));
    };
    el.querySelector('[data-bot-replace]').onclick = () => { tgReplacing = true; tgNote = 'Tempel token baru dari BotFather.'; renderTelegram(); el.querySelector('[data-bot-token]').focus(); };
    el.querySelector('[data-bot-remove]').onclick = () => removeBot();
    el.querySelector('[data-telegram-link]').onclick = () => linkTelegram();
    el.querySelector('[data-telegram-unlink]').onclick = () => unlinkTelegram();
    for (const sel of ['[data-quiet-start]', '[data-quiet-end]', '[data-quiet-off]']) el.querySelector(sel).onchange = () => saveQuiet();
    renderTelegram();
    void refreshTelegram();
  }

  // Lampiran dari Telegram. Satu domain: cookie sesi cukup. Beda domain: ambil dengan token lalu jadikan blob.
  const mediaCache = new Map();
  function media(id) {
    if (!enabled || !state.user || !/^[\w-]{1,100}$/.test(id)) return Promise.reject(new Error('Masuk dulu untuk membuka lampiran.'));
    if (!crossOrigin) return Promise.resolve(apiBase + '/v1/media/' + id);
    if (!mediaCache.has(id)) {
      mediaCache.set(id, fetch(apiBase + '/v1/media/' + id, { headers: token() ? { Authorization: 'Bearer ' + token() } : {} })
        .then(r => { if (!r.ok) throw new Error(r.status === 413 ? 'File ini lebih dari 20 MB. Buka dari Telegram, ya.' : 'Lampiran belum bisa dibuka.'); return r.blob(); })
        .then(b => URL.createObjectURL(b))
        .catch(e => { mediaCache.delete(id); throw e; }));
    }
    return mediaCache.get(id);
  }

  // Titipan lama belum punya ID sinkron: beri ID tanpa mengubah waktu perubahan.
  const items = getItems();
  if (items.some(i => !i.clientId)) {
    try { setItems(items.map(i => i.clientId ? i : { ...i, clientId: uuid(), updatedAt: i.updatedAt || 1 }), true); }
    catch { setStatus('Penyimpanan browser penuh. Kosongkan ruang lalu muat ulang.'); }
  }

  if (enabled) {
    setInterval(() => { if (!document.hidden) void sync(); }, 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void sync(); });
    addEventListener('online', () => void sync());
    document.addEventListener('mimi-care-changed', () => schedule(200));
    document.addEventListener('mimi-birthday-changed', () => schedule(200));
    // Catatan harian disimpan saat lembarnya dipakai; kirim begitu lembar ditutup.
    document.addEventListener('close', e => { if (e.target instanceof HTMLDialogElement) schedule(1200); }, true);
    if (ready()) void sync();
    if (location.search.includes('mimi-debug')) globalThis.__mimiLogin = login;
  }
  // Panggilan API untuk fitur lain (pasangan, surat, rencana). Sesi habis berarti keluar dengan rapi.
  async function call(path, body) {
    if (!enabled || !state.user) throw new Error('Masuk dulu, ya.');
    try { return await api(path, body); }
    catch (error) { if (error.status === 401) signedOut(); throw error; }
  }

  // Unggah lampiran: server meneruskannya ke Telegram pemilik dan mengembalikan penanda lampiran.
  async function upload(file, caption = '') {
    if (!enabled || !state.user) throw new Error('Masuk dulu, ya.');
    if (file.size > 20 * 1024 * 1024) throw new Error('File maksimal 20 MB, ya.');
    const headers = { 'Content-Type': file.type || 'application/octet-stream', 'X-Mimi': '1', 'X-File-Name': encodeURIComponent(file.name || 'lampiran'), 'X-Caption': encodeURIComponent(String(caption).slice(0, 200)) };
    if (crossOrigin) { headers['X-Mimi-Client'] = 'token'; if (token()) headers.Authorization = 'Bearer ' + token(); }
    let res;
    try { res = await fetch(apiBase + '/v1/media/upload', { method: 'POST', headers, credentials: crossOrigin ? 'omit' : 'same-origin', body: file }); }
    catch { throw new Error('Server Mimi belum terjangkau. Cek internet, ya.'); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401) signedOut();
      const error = new Error(data.message || (res.status === 413 ? 'File maksimal 20 MB, ya.' : 'Belum bisa mengunggah.'));
      error.status = res.status; error.code = data.code; throw error;
    }
    return data;
  }

  return { stamp, schedule, sync, call, upload, logout, apiBase, onLogout: fn => logoutHooks.push(fn), mountProfile, mountTelegram, media, get state() { return state; }, enabled };
}
