// Acara Luma di Profil web. Sama dengan menu di aplikasi HP (lib/luma.dart).
// Link iCal pribadi dikirim sekali ke server lalu kolomnya dikosongkan; server tidak pernah mengirimnya balik.
// Server mengambilnya tiap 30 menit dan menjadikan acaranya Agenda, diingatkan malam sebelumnya 19.00 dan 2 jam sebelum mulai.
import { icon } from './line-icons.mjs';
import { ask } from './mimi-devices.js';

const make = (tag, text = '', cls = '') => { const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; return n; };
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const two = n => String(n).padStart(2, '0');

/** "barusan", "12 menit lalu", "jam 09.30", "5 Des, 09.30". Sama dengan HP. */
export function lastCheckText(millis, now = new Date()) {
  if (millis == null) return 'belum pernah';
  const t = new Date(millis), m = Math.floor((now - t) / 60000);
  if (m < 1) return 'barusan';
  if (m < 60) return `${m} menit lalu`;
  const sameDay = t.toDateString() === now.toDateString();
  return sameDay ? `jam ${two(t.getHours())}.${two(t.getMinutes())}` : `${t.getDate()} ${months[t.getMonth()]}, ${two(t.getHours())}.${two(t.getMinutes())}`;
}

const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
/** "Sabtu, 5 Des, 19.00" dari jam dinding "2026-12-05T19:00". Sama dengan HP. */
export function eventWhen(time, allDay = false) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(time || '');
  if (!m) return '';
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  const day = `${days[d.getDay()]}, ${d.getDate()} ${months[d.getMonth()]}`;
  return allDay ? day + ' (seharian)' : `${day}, ${m[4]}.${m[5]}`;
}

export function createLuma({ sync, notify }) {
  let box = null;
  const button = (text, cls, onclick) => { const b = make('button', text, cls); b.type = 'button'; b.onclick = onclick; return b; };
  const line = (name, text) => { const p = make('p', '', 'device-line'); p.append(icon(name, 'line-icon device-icon'), make('span', text)); return p; };

  async function run(fn, done = '') {
    let status = null;
    box.setAttribute('aria-busy', 'true');
    try {
      status = await fn();
      if (done) { notify(done); sync.sync?.(); }
    } catch (e) { notify(e.message || 'Belum berhasil. Coba lagi, ya.'); }
    box.removeAttribute('aria-busy');
    return status;
  }

  function form(connected) {
    const f = make('form', '', 'luma-form');
    const label = make('label', 'Link kalender Luma');
    const input = Object.assign(make('input'), { type: 'url', name: 'luma', placeholder: 'webcal://… atau https://…', autocomplete: 'off', spellcheck: false, required: true });
    input.setAttribute('inputmode', 'url');
    label.append(input);
    const submit = make('button', connected ? 'Ganti link' : 'Sambungkan', 'primary'); submit.type = 'submit';
    f.append(label, submit);
    f.onsubmit = async e => {
      e.preventDefault();
      const url = input.value.trim();
      if (!url) return;
      submit.disabled = true;
      const status = await run(() => sync.call('/v1/luma/connect', { url }), 'Tersambung ♡ Acara Luma-mu sudah masuk Agenda.');
      submit.disabled = false;
      if (status) { input.value = ''; render(status); }
    };
    return f;
  }

  function render(s) {
    if (!box?.isConnected) return;
    const intro = make('p', 'Acara yang kamu daftar di Luma otomatis masuk Agenda. Mimi ingetin malam sebelumnya jam 19.00 dan 2 jam sebelum mulai.');
    if (s.connected) {
      const card = make('div', '', 'device current');
      const head = make('p', '', 'device-head');
      head.append(icon('calendar', 'line-icon device-icon'), make('strong', 'Tersambung ke Luma'), make('span', `${s.upcoming || 0} acara mendatang`, 'device-badge strong'));
      card.append(head, line('clock', 'Dicek ' + lastCheckText(s.lastOkAt)));
      if (s.message) { const warn = line('bell', s.message); warn.classList.add('danger-text'); card.append(warn); }
      const actions = make('div', '', 'device-actions');
      actions.append(
        button('Cek sekarang', 'quiet', async () => { const next = await run(() => sync.call('/v1/luma/refresh', {}), 'Sudah dicek ♡'); if (next) render(next); }),
        button('Putuskan', 'quiet danger-text', async () => {
          if (!await ask('Putuskan Luma?', 'Link kalendernya dihapus dari server. Agenda dari Luma yang belum lewat ikut dihapus. Acara di Luma sendiri tidak berubah.', 'Putuskan', { danger: true })) return;
          const next = await run(() => sync.call('/v1/luma/disconnect', {}), 'Luma sudah diputus.');
          if (next) render(next);
        }));
      card.append(actions);
      const list = make('div', '', 'device-list'); list.append(card);
      const events = s.events || [];
      const seen = make('ul', '', 'luma-events');
      for (const e of events) {
        const li = make('li', '', e.past ? 'past' : '');
        const top = make('p', '', 'luma-event-head');
        top.append(make('strong', e.title));
        if (e.past) top.append(make('span', 'sudah lewat', 'device-badge'));
        li.append(top, line('clock', eventWhen(e.time, e.allDay)));
        if (e.place) li.append(line('pin', e.place));
        seen.append(li);
      }
      const heading = make('h3', 'Terbaca dari Luma');
      const empty = make('p', 'Belum ada acara di link ini dalam 30 hari terakhir atau yang akan datang.', 'muted');
      const pastNote = events.some(e => e.past) ? make('p', 'Acara yang sudah lewat hanya ditampilkan di sini, tidak dimasukkan ke Agenda.', 'muted') : null;
      box.replaceChildren(intro, list, heading, events.length ? seen : empty, ...(pastNote ? [pastNote] : []), make('p', 'Mau ganti link? Tempel link baru di bawah.', 'muted'), form(true));
      return;
    }
    const steps = make('ol', '', 'luma-steps');
    for (const t of ['Buka luma.com dan masuk.', 'Buka Settings, cari Calendar Syncing.', 'Pilih Add iCal Subscription, lalu salin link-nya.', 'Tempel di bawah.']) steps.append(make('li', t));
    box.replaceChildren(intro, make('h3', 'Cara ambil link-nya'), steps,
      make('p', 'Link ini seperti kunci daftar acaramu. Jangan dibagikan ke siapa pun. Mimi hanya menyimpannya di server dan tidak menampilkannya lagi.', 'muted'),
      form(false));
  }

  async function load() {
    if (!box?.isConnected) return;
    if (!sync.state.user) {
      box.replaceChildren(make('p', 'Masuk dulu di Akun dan sinkron. Link Luma disimpan di server supaya web dan HP sama-sama dapat acaranya.'));
      return;
    }
    box.replaceChildren(make('p', 'Memuat…', 'muted'));
    try { render(await sync.call('/v1/luma')); }
    catch (e) { box.replaceChildren(make('p', e.message || 'Belum tersambung ke server. Coba lagi, ya.')); }
  }

  function mountProfile(el, opener) {
    box = el;
    box.replaceChildren(make('p', 'Memuat…', 'muted'));
    if (opener) opener.addEventListener('click', () => { void load(); });
  }
  return { mountProfile, load };
}
