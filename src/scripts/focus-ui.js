import { focusKey, lengths, readFocus, remaining, clock, transition, planDay } from './focus.mjs';
import './focus.css';

export function mountFocus(page, storage, entries, sync) {
  const sheet = page.querySelector('[data-sheet="focus"]');
  const el = q => sheet.querySelector(q);
  const tile = page.querySelector('[data-open-sheet="focus"]');
  const get = () => readFocus(storage?.getItem(focusKey));
  let minutes = 45, timer, view = '', renderedAt;
  const events = new AbortController();
  const options = { signal: events.signal };
  const error = el('[data-focus-error]');
  function paint() {
    clearTimeout(timer);
    if (document.hidden || !sheet.isConnected) return;
    let state;
    try { state = get(); } catch { return; }
    const now = Date.now(), left = remaining(state, now);
    const idle = state.mode === 'idle', rest = state.mode === 'rest';
    const finished = !idle && left === 0;
    const message = idle ? 'Mau fokus berapa lama, Qia?' : finished ?
      (rest ? 'Istirahat selesai. Lanjut kalau sudah siap, ya.' : 'Selesai, Qia! Yuk, regangkan badan sebentar.') :
      state.paused ? 'Mimi tunggu di sini, ya.' : rest ? 'Minum dulu, yuk. Mata juga perlu jeda.' : 'Qia fokus dulu, Mimi tidur di sini.';
    const label = idle ? 'Fokus' : finished ? (rest ? 'Selesai' : 'Rehat, yuk') : state.paused ? 'Dijeda' : rest ? 'Rehat' : 'Fokus';
    const tileText = left && !state.paused ? label+' · '+Math.ceil(left/60000)+' m' : label;
    if (tile.querySelector('span').textContent !== tileText) tile.querySelector('span').textContent = tileText;
    if (left && !state.paused) timer = setTimeout(paint, sheet.open ? (left % 1000 || 1000) : (left % 60000 || 60000));
    if (!sheet.open) return;
    if (idle) timer = setTimeout(paint, 60000);
    renderedAt = state.at;
    const ms = idle ? minutes*60000 : left;
    el('[data-focus-clock]').textContent = clock(ms);
    el('progress').value = idle ? 0 : 1 - left / (state.minutes*60000);
    const key = [state.at, message, minutes].join('|');
    if (key === view && !idle) return;
    view = key;
    const pose = finished ? 'done' : idle || state.paused || rest ? 'write' : 'sleep';
    for (const img of sheet.querySelectorAll('[data-pose]')) img.hidden = img.dataset.pose !== pose;
    el('[data-dream]').hidden = pose !== 'sleep';
    el('[data-focus-message]').textContent = message;
    el('[data-lengths]').hidden = !idle;
    for (const b of sheet.querySelectorAll('[data-minutes]')) b.setAttribute('aria-pressed', String(Number(b.dataset.minutes) === minutes));
    const main = el('[data-focus-main]');
    main.dataset.action = idle ? 'start' : finished ? (rest ? 'reset' : 'rest') : 'toggle';
    main.textContent = idle ? 'Mulai fokus' : finished ? (rest ? 'Pilih sesi baru' : 'Istirahat 5 menit') : state.paused ? 'Lanjutkan' : 'Jeda';
    el('[data-focus-reset]').hidden = idle || (finished && rest);
    el('[data-focus-reset]').textContent = finished ? 'Selesai' : 'Akhiri';
    const plan = planDay(entries(), new Date(now));
    el('[data-focus-note]').textContent = idle && plan.gap != null && minutes >= plan.gap ?
      'Ada agenda pukul '+plan.next.when+'. Sesi ini bisa bertabrakan.' :
      idle ? 'Mimi mengingatkan di sini saat waktu habis.' : finished ? '' :
      state.paused ? 'Waktu berhenti sampai kamu lanjutkan.' : 'Boleh tutup panel ini. Timer tetap berjalan.';
  }
  function act(action) {
    try {
      const s = get();
      if (s.at !== renderedAt) { paint(); return; }
      const next = transition(s, action, minutes, Date.now());
      if (next !== s) {
        storage.setItem(focusKey, JSON.stringify(next));
        sync.schedule(100);
        error.hidden = true;
      }
      paint();
      if (action === 'reset') el('[data-focus-main]').focus();
    } catch {
      error.hidden = false;
      error.textContent = 'Timer belum tersimpan. Cek ruang penyimpanan, lalu coba lagi.';
    }
  }
  for (const b of sheet.querySelectorAll('[data-minutes]')) b.onclick = () => {
    minutes = Number(b.dataset.minutes);
    paint();
  };
  el('[data-focus-main]').onclick = e => act(e.currentTarget.dataset.action);
  el('[data-focus-reset]').onclick = () => act('reset');
  tile.addEventListener('click', () => { view = ''; paint(); sync.schedule(100); });
  sheet.addEventListener('close', paint);
  for (const id of ['smart','tomorrow']) {
    const panel = page.querySelector('[data-sheet="'+id+'"]');
    page.querySelector('[data-open-sheet="'+id+'"]').addEventListener('click', () => {
      const tomorrow = id === 'tomorrow';
      const { rows, next, suggestion, gap } = planDay(entries(), new Date(), tomorrow);
      const summary = panel.querySelector('[data-summary]');
      summary.textContent = !rows.length ? (tomorrow ? 'Besok belum ada agenda. Waktunya santai, Qia.' : 'Tidak ada agenda lagi hari ini.') :
        tomorrow ? 'Besok ada '+rows.length+' agenda. Siapkan yang perlu dibawa dari sekarang, ya.' :
        !next ? 'Tinggal agenda seharian.' : gap === 0 ? 'Ada agenda yang mulai sekarang.' :
        'Agenda berikutnya pukul '+next.when+'.' + (suggestion ? ' Bisa fokus '+suggestion+' menit dan sisakan waktu untuk bersiap.' : '');
      const list = panel.querySelector('ul');
      list.replaceChildren();
      for (const row of rows) {
        const li = document.createElement('li');
        for (const [tag, text] of [['b',row.when],['span',row.title],['small',row.clash ? 'Jam mulai sama' : '']]) {
          if (text) { const node = document.createElement(tag); node.textContent = text; li.append(node); }
        }
        list.append(li);
      }
      const go = panel.querySelector('[data-plan-go]');
      go.textContent = tomorrow ? 'Cek barang bawaan' : 'Buka fokus';
      go.onclick = () => {
        panel.close();
        if (tomorrow) page.querySelector('[data-open-sheet="out"]').click();
        else { minutes = suggestion || lengths.at(-1); tile.click(); }
      };
    });
  }
  document.addEventListener('mimi-journal', paint, options);
  document.addEventListener('visibilitychange', paint, options);
  window.addEventListener('storage', paint, options);
  paint();
  return () => { events.abort(); clearTimeout(timer); };
}
