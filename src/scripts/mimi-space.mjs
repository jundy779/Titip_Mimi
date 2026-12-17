import { isJournalKey } from './mimi-journal.mjs';

// Ruang pertama tetap memakai kunci lama. Mengaitkan ruang tidak menyalin
// isinya, sehingga tetap bisa dilakukan saat kuota browser hampir penuh.
const indexKey = 'mimi-spaces-v1';
const stateKey = 'titip-mimi-sync-v1';

export function openSpace(storage, reload) {
  const snapshot = storage.getItem(indexKey);
  let index;
  if (snapshot) index = JSON.parse(snapshot);
  else {
    const old = JSON.parse(storage.getItem(stateKey) || '{}');
    const owner = old.user?.id ?? JSON.parse(storage.getItem('mimi-journal-sync-v1') || '{}').user;
    index = { active: old.user?.id ?? null, owners: owner == null ? [] : [owner] };
  }
  const slot = id => id == null ? index.owners.length : index.owners.indexOf(id);
  const prefix = n => n === 0 ? '' : 'mimi-space:' + n + ':';
  const current = slot(index.active);
  if (current < 0) throw Error('Ruang akun tidak ditemukan.');
  const check = () => {
    if (storage.getItem(indexKey) !== snapshot) throw Error('Akun berubah. Muat ulang halaman.');
  };
  const view = n => ({
    getItem(k) { check(); return storage.getItem(prefix(n) + k); },
    setItem(k, v) { check(); storage.setItem(prefix(n) + k, v); },
    removeItem(k) { check(); storage.removeItem(prefix(n) + k); },
    get length() { return storage.length; },
    key(i) {
      const k = storage.key(i);
      return k?.startsWith(prefix(n)) ? k.slice(prefix(n).length) : null;
    },
  });
  return {
    data: view(current), owner: index.active, check,
    enter(user, token) {
      check();
      const id = user?.id ?? null;
      const owners = [...index.owners];
      if (id != null) {
        const fresh = slot(id) < 0;
        if (fresh) owners.push(id);
        const target = view(owners.indexOf(id));
        const previous = JSON.parse(target.getItem(stateKey) || '{}');
        // Titipan tamu hanya dipindahkan lewat persetujuan di Profil.
        const items = JSON.parse(target.getItem('ruang-iqlima-demo-v1') || '[]');
        let hasJournal = false;
        if (fresh) {
          for (let i = 0; i < target.length; i++) {
            const key = target.key(i);
            if (key && isJournalKey(key)) { hasJournal = true; break; }
          }
        }
        const migrated = fresh ? !hasJournal && !items.some(i => !i.demo) : Boolean(previous.migrated);
        const next = fresh ? { cursor: 0, dirty: [], tombstones: [], lastSync: 0 } : previous;
        target.setItem(stateKey, JSON.stringify({ ...next, user, migrated }));
      }
      if (token) storage.setItem('titip-mimi-session', token);
      else storage.removeItem('titip-mimi-session');
      storage.setItem(indexKey, JSON.stringify({ active: id, owners }));
      reload(id);
    },
  };
}

export let space;
try {
  if (globalThis.localStorage) {
    space = openSpace(globalThis.localStorage, id => {
      try { if (id != null) sessionStorage.setItem('mimi-login-event', String(id)); } catch {}
      location.reload();
    });
    globalThis.addEventListener?.('storage', e => {
      if (e.key === indexKey || e.key === null) location.reload();
    });
  }
} catch { /* Penyimpanan dibatasi: jangan membuka ruang lain sebagai cadangan. */ }
export const personal = space?.data;
