// Kunci web: sama dengan Kunci aplikasi di HP, tapi untuk satu browser.
// Saat menyala, Ruang Iqlima tertutup sampai pemiliknya membuka dengan sidik jari, wajah, Windows Hello,
// atau PIN perangkat (WebAuthn, autentikator bawaan perangkat, verifikasi pengguna wajib).
// Ini kunci pintu untuk orang yang meminjam laptop atau HP, bukan enkripsi: titipan tetap tersimpan
// di browser seperti biasa. Kalau perangkatnya tidak bisa membuka lagi, jalan keluarnya keluar dari akun
// di browser ini (titipan di browser ini dihapus) lalu masuk lagi dengan Google.
import { icon } from './line-icons.mjs';

export const LOCK_KEY = 'mimi-weblock-v1';
/** Setelah tab ditinggal selama ini, kunci menutup lagi. */
export const RELOCK_MS = 5 * 60000;
const KEEP_ON_WIPE = ['titip-mimi-theme'];

export const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const fromB64url = text => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

/** Bendera authenticatorData (byte ke-33): UP = disentuh, UV = pengguna terverifikasi. */
export function verifiedUser(authData) {
  const bytes = new Uint8Array(authData || []);
  return bytes.length >= 37 && (bytes[32] & 0x01) === 0x01 && (bytes[32] & 0x04) === 0x04;
}
export const shouldRelock = (hiddenAt, now, after = RELOCK_MS) => hiddenAt != null && now - hiddenAt >= after;

export function readLock(storage = localStorage) {
  try {
    const data = JSON.parse(storage.getItem(LOCK_KEY) || 'null');
    return data && typeof data.id === 'string' && /^[\w-]{16,400}$/.test(data.id) ? data : null;
  } catch { return null; }
}

export async function lockSupported() {
  try { return !!window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); }
  catch { return false; }
}

const random = n => crypto.getRandomValues(new Uint8Array(n));

/** Buat kunci baru di perangkat ini. Mengembalikan data yang disimpan, atau melempar pesan yang bisa ditampilkan. */
export async function createLock(storage = localStorage) {
  let cred;
  try {
    cred = await navigator.credentials.create({ publicKey: {
      challenge: random(32),
      rp: { name: 'Ruang Iqlima' },
      user: { id: random(16), name: 'Kunci web Ruang Iqlima', displayName: 'Kunci web Ruang Iqlima' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60000,
      attestation: 'none',
    } });
  } catch (e) {
    throw new Error(e?.name === 'NotAllowedError' ? 'Dibatalkan. Coba lagi kalau sudah siap.' : 'Perangkat ini belum bisa membuat kunci.');
  }
  if (!cred?.rawId) throw new Error('Perangkat ini belum bisa membuat kunci.');
  const data = { id: b64url(cred.rawId), at: Date.now() };
  storage.setItem(LOCK_KEY, JSON.stringify(data));
  return data;
}

/** Minta sidik jari, wajah, atau PIN. true bila pemilik terverifikasi. */
export async function verifyLock(lock = readLock()) {
  if (!lock) return true;
  try {
    const res = await navigator.credentials.get({ publicKey: {
      challenge: random(32),
      allowCredentials: [{ type: 'public-key', id: fromB64url(lock.id), transports: ['internal'] }],
      userVerification: 'required',
      timeout: 60000,
    } });
    return !!res && b64url(res.rawId) === lock.id && verifiedUser(res.response.authenticatorData);
  } catch { return false; }
}

/** Hapus semua data web di browser ini kecuali tema. Dipakai saat keluar dari kunci yang tidak bisa dibuka. */
export function wipeLocal(storage = localStorage, session = sessionStorage) {
  const keep = Object.fromEntries(KEEP_ON_WIPE.map(k => [k, storage.getItem(k)]));
  storage.clear();
  for (const [k, v] of Object.entries(keep)) if (v != null) storage.setItem(k, v);
  try { session.clear(); } catch {}
}

const make = (tag, text = '', cls = '') => { const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; return n; };

/**
 * Layar kunci. Elemen `.web-lock` ada di halaman sejak awal; skrip kecil di <head> (mimi-lock-early.js)
 * sudah menandai <html data-locked> sebelum isi sempat terlihat.
 */
export function startLockGate({ logout }) {
  const root = document.documentElement;
  const screen = document.querySelector('[data-web-lock]');
  if (!screen) return { lock() {} };
  const status = screen.querySelector('[data-web-lock-note]');
  const open = screen.querySelector('[data-web-lock-open]');
  let busy = false, hiddenAt = null;

  const show = on => {
    if (on) root.dataset.locked = '1'; else delete root.dataset.locked;
    screen.hidden = !on;
    for (const d of document.querySelectorAll('dialog[open]')) if (on) d.close();
  };
  async function unlock() {
    if (busy) return;
    busy = true; open.disabled = true; status.textContent = '';
    const ok = await verifyLock();
    busy = false; open.disabled = false;
    if (ok) { show(false); document.dispatchEvent(new CustomEvent('mimi-unlocked')); }
    else status.textContent = 'Belum terbuka. Coba lagi, ya.';
  }
  open.onclick = () => void unlock();
  screen.querySelector('[data-web-lock-out]').onclick = async () => {
    if (!confirm('Keluar dari akun di browser ini? Titipan yang belum tersinkron di browser ini ikut terhapus. Yang sudah tersinkron tetap aman di akunmu, masuk lagi dengan Google untuk mengambilnya.')) return;
    try { await logout(); } catch {}
    wipeLocal();
    location.reload();
  };
  document.addEventListener('visibilitychange', () => {
    if (!readLock()) { hiddenAt = null; return; }
    if (document.hidden) { hiddenAt ??= Date.now(); return; }
    if (shouldRelock(hiddenAt, Date.now()) && root.dataset.locked !== '1') { show(true); void unlock(); }
    hiddenAt = null;
  });
  if (readLock()) { show(true); void unlock(); } else show(false);
  return { lock: () => { if (readLock()) { show(true); void unlock(); } } };
}

/** Lembar Kunci web di Profil. */
export function mountLockSettings(box, opener, { notify }) {
  async function render() {
    if (!box?.isConnected) return;
    const on = !!readLock();
    const supported = await lockSupported();
    const intro = make('p', 'Minta sidik jari, wajah, Windows Hello, atau PIN perangkat setiap Ruang Iqlima dibuka di browser ini, dan setelah tab ditinggal lebih dari 5 menit.');
    const card = make('div', '', 'device' + (on ? ' current' : ''));
    const head = make('p', '', 'device-head');
    head.append(icon('lock', 'line-icon device-icon'), make('strong', on ? 'Kunci web menyala di browser ini' : 'Kunci web mati di browser ini'));
    if (on) head.append(make('span', 'Aman', 'device-badge strong'));
    card.append(head);
    const actions = make('div', '', 'device-actions');
    const button = make('button', on ? 'Matikan' : 'Nyalakan', on ? 'quiet danger-text' : 'primary'); button.type = 'button';
    button.disabled = !on && !supported;
    button.onclick = async () => {
      button.disabled = true;
      try {
        if (on) {
          // Mematikan juga butuh pemiliknya, supaya orang yang meminjam tidak bisa mencabut kunci.
          if (!await verifyLock()) { notify('Belum terbuka, jadi kunci tetap menyala.'); return; }
          localStorage.removeItem(LOCK_KEY);
          notify('Kunci web dimatikan di browser ini.');
        } else {
          await createLock();
          notify('Kunci web menyala ♡ Mulai sekarang Ruang Iqlima minta dibuka dulu di browser ini.');
        }
      } catch (e) { notify(e.message || 'Belum berhasil. Coba lagi, ya.'); }
      finally { await render(); }
    };
    actions.append(button);
    card.append(actions);
    const notes = [
      make('p', 'Hanya berlaku di browser ini. Browser atau HP lain punya kuncinya sendiri.', 'muted'),
      make('p', 'Ini kunci pintu untuk orang yang meminjam perangkatmu, bukan pengganti sandi Google. Kalau suatu saat tidak bisa dibuka, pilih "Keluar dari akun di browser ini" di layar kunci, lalu masuk lagi dengan Google.', 'muted'),
    ];
    if (!supported && !on) notes.unshift(make('p', 'Browser atau perangkat ini belum punya sidik jari, Windows Hello, atau kunci layar yang bisa dipakai. Pasang dulu di pengaturan perangkat, ya.', 'danger-text'));
    box.replaceChildren(intro, card, ...notes);
  }
  box.replaceChildren(make('p', 'Memuat…', 'muted'));
  if (opener) opener.addEventListener('click', () => { void render(); });
  return { render };
}
