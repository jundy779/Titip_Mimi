// Sinkron catatan harian (dinding bangga, catatan lega, cek sebelum keluar, To-Do harian) lewat server.
// Kuncinya sama dengan penyimpanan lokal di web dan HP, jadi kedua aplikasi saling melihat isi yang sama.
// Sama dengan mobile/lib/jurnal.dart. Aturan gabung ada di server/src/journal.ts.
import { focusKey, readFocus } from './focus.mjs';
export const listIds = {
  'mimi-wins-v1': e => `${e.at}|${e.kind ?? ''}|${e.ref ?? ''}`,
  'mimi-lega-v1': e => String(e.at),
};
const calendarKey = 'mimi-almanak-v1';
const placesKey = 'mimi-places-v1';
const WHOLE = /^(mimi-almanak-v1|mimi-places-v1|mimi-focus-v1|mimi-theme-v1|mimi-birthday-v1|mimi-care-settings-v1|mimi-out-v1|mimi-daily-list:\d{4}-\d{2}-\d{2})$/;
export const isJournalKey = k => k in listIds || WHOLE.test(k);
const stateKey = 'mimi-journal-sync-v1';

/** Ringkasan isi untuk tahu apakah catatan berubah sejak sinkron terakhir. */
export function digest(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36) + ':' + text.length;
}

/** Gabung isi server dengan isi lokal yang belum pernah disinkronkan (pertama kali di perangkat ini). */
export function mergeDoc(server, local) {
  if (Array.isArray(server) && Array.isArray(local)) {
    const out = [...server];
    for (const v of local) {
      const id = v && typeof v === 'object' ? v.id : v;
      const at = out.findIndex(s => (s && typeof s === 'object' ? s.id : s) === id && id !== undefined);
      if (at >= 0) out[at] = v; else out.push(v);
    }
    return out;
  }
  if (server && local && typeof server === 'object' && typeof local === 'object' && !Array.isArray(server) && !Array.isArray(local)) {
    const out = { ...server };
    for (const [k, v] of Object.entries(local)) out[k] = k in server ? mergeDoc(server[k], v) : v;
    return out;
  }
  return local === '' || local == null ? server : local;
}

const keysIn = storage => {
  const out = new Set(Object.keys(listIds).concat('mimi-out-v1'));
  for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (k && WHOLE.test(k)) out.add(k); }
  return [...out];
};

/**
 * Satu putaran sinkron: tarik dulu (gabung bila perangkat ini belum pernah sinkron), lalu kirim yang berubah.
 * `call(path, body?)` adalah pemanggil API berotentikasi. Mengembalikan daftar kunci yang berubah di perangkat ini.
 */
export async function syncJournal(call, storage, userId, now = Date.now(), onProfilePending = () => {}) {
  let st;
  try { st = JSON.parse(storage.getItem(stateKey) || 'null'); } catch { st = null; }
  if (!st || st.user !== userId) st = { user: userId, cursor: 0, seen: {} };
  // A pre-upgrade client may already have paged past these documents.
  if (!st.profileV1 || st.focusV1 == null || st.placesV1 == null || st.almanakV1 == null) { st.cursor=0; st.profileV1=true; }
  const profile = new Set(['mimi-birthday-v1','mimi-care-settings-v1']);
  let supported = false;
  const changedHere = new Set();
  const write = (key, data) => {
    const text = JSON.stringify(data);
    storage.setItem(key, text);
    st.seen[key] = { hash: digest(text), ...(listIds[key] ? { ids: data.filter(e => e && typeof e === 'object').map(listIds[key]) } : {}) };
    changedHere.add(key);
  };
  // 1. Tarik perubahan dari perangkat lain.
  for (let round = 0; round < 20; round++) {
    const res = await call('/v1/journal?since=' + st.cursor);
    supported = res.profileV1 === true;
    st.almanakV1 = res.almanakV1 === true;
    st.placesV1 = res.placesV1 === true;
    st.focusV1 = res.focusV1 === true;
    for (const doc of res.docs || []) {
      if (!isJournalKey(doc.key)) continue;
      const raw = storage.getItem(doc.key);
      if (doc.key === placesKey || doc.key === calendarKey) {
        let at = 0;
        try { at = JSON.parse(raw)?.at || 0; } catch {}
        if (at <= doc.data.at) write(doc.key, doc.data);
        continue;
      }
      if (doc.key === focusKey) {
        // Never merge timer fields. An offline pause older than a reset loses.
        if (readFocus(raw).at <= doc.data.at) write(doc.key, doc.data);
        continue;
      }
      const seen = st.seen[doc.key];
      if (raw == null || (!seen && profile.has(doc.key)) || (seen && seen.hash === digest(raw))) write(doc.key, doc.data);
      else if (!seen) {
        // Perangkat ini punya isi lokal yang belum pernah dikirim: gabungkan, lalu kirim hasilnya.
        let local; try { local = JSON.parse(raw); } catch { local = null; }
        const merged = listIds[doc.key] ? doc.data : mergeDoc(doc.data, local);
        if (!listIds[doc.key]) { storage.setItem(doc.key, JSON.stringify(merged)); changedHere.add(doc.key); }
        // Daftar: belum ada yang pernah disinkronkan dari sini, jadi tidak ada yang dianggap dihapus.
        st.seen[doc.key] = { hash: digest(JSON.stringify(doc.data)), ...(listIds[doc.key] ? { ids: [] } : {}) };
      }
      // Selain itu isi lokal sudah diubah sejak sinkron terakhir: dikirim di langkah 2, server yang menggabung.
    }
    st.cursor = res.cursor ?? st.cursor;
    if (!res.more) break;
  }
  // Only migrate the two allowed fields. Contacts and per-device notification history stay local.
  const legacy = k => { try { return JSON.parse(storage.getItem(k)) || {}; } catch { return {}; } };
  const md = legacy('mimi-iqlima-v1').birthday;
  if (storage.getItem('mimi-birthday-v1')==null && typeof md==='string' &&
      /^\d\d-\d\d$/.test(md) && Number.isFinite(Date.parse('2000-'+md)) &&
      new Date('2000-'+md).toISOString().startsWith('2000-'+md)) {
    storage.setItem('mimi-birthday-v1', JSON.stringify({md}));
  }
  const care = legacy('mimi-selfcare-v1').settings;
  if(storage.getItem('mimi-care-settings-v1')==null && care) {
    const data=Object.fromEntries(['meal','water','sleep','rest'].filter(k=>typeof care[k]==='boolean').map(k=>[k,care[k]]));
    if(Object.keys(data).length)storage.setItem('mimi-care-settings-v1', JSON.stringify(data));
  }
  // 2. Kirim catatan yang berubah di perangkat ini.
  const changes = [];
  for (const key of keysIn(storage)) {
    const raw = storage.getItem(key);
    if (raw == null || st.seen[key]?.hash === digest(raw)) continue;
    let data; try { data = JSON.parse(raw); } catch { continue; }
    if (profile.has(key) && !supported) { onProfilePending(); continue; }
    if (key === calendarKey && !st.almanakV1) { onProfilePending(); continue; }
    if (key === placesKey && !st.placesV1) { onProfilePending(); continue; }
    if (key === focusKey) {
      if (!st.focusV1) { onProfilePending(); continue; }
      if (!readFocus(raw).at) continue;
    }
    const change = { key, data, updatedAt: key === focusKey || key === placesKey || key === calendarKey ? data.at : now };
    if (listIds[key] && Array.isArray(data)) {
      const have = new Set(data.filter(e => e && typeof e === 'object').map(listIds[key]));
      change.removed = (st.seen[key]?.ids || []).filter(id => !have.has(id));
    }
    changes.push(change);
  }
  for (let i = 0; i < changes.length; i += 100) {
    const res = await call('/v1/journal', { changes: changes.slice(i, i + 100) });
    for (const doc of res.docs || []) {
      const sent = changes.find(c => c.key === doc.key);
      // Jangan timpa bila pengguna mengubah lagi selama permintaan berjalan.
      if (sent && storage.getItem(doc.key) === JSON.stringify(sent.data)) write(doc.key, doc.data);
      else if (JSON.stringify(doc.data) !== storage.getItem(doc.key)) changedHere.add(doc.key);
    }
  }
  if (!supported) st.profileV1 = false;
  storage.setItem(stateKey, JSON.stringify(st));
  return [...changedHere];
}
