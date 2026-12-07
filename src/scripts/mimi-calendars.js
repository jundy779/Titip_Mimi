// Kalender tersambung di web: Luma, Google Kalender, Outlook, Kalender Apple. Sama dengan HP (lib/luma.dart).
// Link iCal rahasia dikirim sekali ke server lalu kolomnya dikosongkan; server tidak pernah mengirimnya balik.
// Server mengambil tiap 30 menit dan menjadikan acaranya Agenda. Acara Luma diingatkan mulai 28 jam sebelumnya.
import { icon } from './line-icons.mjs';
import { ask } from './mimi-devices.js';

const make = (tag, text = '', cls = '') => { const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; return n; };
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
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

/** "Sabtu, 5 Des, 19.00" dari jam dinding "2026-12-05T19:00". Sama dengan HP. */
export function eventWhen(time, allDay = false) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(time || '');
  if (!m) return '';
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  const day = `${days[d.getDay()]}, ${d.getDate()} ${months[d.getMonth()]}`;
  return allDay ? day + ' (seharian)' : `${day}, ${m[4]}.${m[5]}`;
}

/** Cara mengambil link iCal di tiap penyedia. Sama dengan HP. */
export const providerGuides = {
  luma: { name: 'Luma', steps: ['Buka luma.com, lalu Pengaturan (Settings).', 'Cari Sinkronisasi Kalender, pilih Tambahkan Langganan iCal.', 'Salin link-nya, tempel di bawah.'],
    note: 'Acara yang kamu daftar diingatkan mulai 28 jam sebelumnya, sampai 5 kali.' },
  google: { name: 'Google Kalender', steps: ['Buka calendar.google.com di laptop atau browser HP (mode desktop).', 'Arahkan ke kalendermu, pilih titik tiga, lalu Setelan dan berbagi.', 'Di bagian Integrasikan kalender, salin Alamat rahasia dalam format iCal.'],
    note: 'Pakai alamat rahasia, bukan alamat publik. Kalau link-nya pernah tersebar, tekan Setel ulang di Google lalu tempel link barunya.' },
  outlook: { name: 'Outlook', steps: ['Buka outlook.com, lalu Setelan, Kalender, Kalender bersama.', 'Di Terbitkan kalender, pilih kalendermu dan Dapat melihat semua detail, lalu Terbitkan.', 'Salin link ICS, tempel di bawah.'],
    note: 'Kalender yang diterbitkan bisa dibaca siapa pun yang memegang link-nya. Jangan dibagikan.' },
  apple: { name: 'Kalender Apple', steps: ['Buka icloud.com/calendar atau app Kalender di iPhone.', 'Pilih info (i) di kalendermu, nyalakan Kalender Publik.', 'Salin link-nya (diawali webcal://), tempel di bawah.'],
    note: 'Kalender publik bisa dibaca siapa pun yang memegang link-nya. Jangan dibagikan.' },
};

/**
 * Pasang lembar kalender tersambung. `extra` (opsional) ditaruh di bawah, misalnya impor file .ics sekali.
 * Dimuat ulang setiap `opener` ditekan.
 */
export function mountCalendars(box, opener, { sync, notify, extra = null }) {
  let guide = 'luma';
  const button = (text, cls, onclick) => { const b = make('button', text, cls); b.type = 'button'; b.onclick = onclick; return b; };
  const line = (name, text) => { const p = make('p', '', 'device-line'); p.append(icon(name, 'line-icon device-icon'), make('span', text)); return p; };

  async function run(fn, done = '') {
    let result = null;
    box.setAttribute('aria-busy', 'true');
    try {
      result = await fn();
      if (done) { notify(done); sync.sync?.(); }
    } catch (e) { notify(e.message || 'Belum berhasil. Coba lagi, ya.'); }
    box.removeAttribute('aria-busy');
    return result;
  }

  function feedCard(f) {
    const card = make('li', '', 'device current calendar-feed');
    const head = make('p', '', 'device-head');
    head.append(icon('calendar', 'line-icon device-icon'), make('strong', f.name && f.name !== f.provider ? `${f.provider} · ${f.name}` : f.provider), make('span', `${f.upcoming || 0} acara mendatang`, 'device-badge strong'));
    card.append(head, line('clock', 'Dicek ' + lastCheckText(f.lastOkAt)));
    if (f.message) { const warn = line('bell', f.message); warn.classList.add('danger-text'); card.append(warn); }
    const events = f.events || [];
    if (events.length) {
      const more = make('details', '', 'calendar-events');
      more.append(make('summary', `Lihat acara yang terbaca (${events.length})`));
      const list = make('ul', '', 'luma-events');
      for (const e of events) {
        const li = make('li', '', e.past ? 'past' : '');
        const top = make('p', '', 'luma-event-head');
        top.append(make('strong', e.title));
        if (e.past) top.append(make('span', 'sudah lewat', 'device-badge'));
        li.append(top, line('clock', eventWhen(e.time, e.allDay)));
        if (e.place) li.append(line('pin', e.place));
        list.append(li);
      }
      more.append(list);
      if (events.some(e => e.past)) more.append(make('p', 'Acara yang sudah lewat hanya ditampilkan di sini, tidak dimasukkan ke Agenda.', 'muted'));
      card.append(more);
    } else card.append(make('p', 'Belum ada acara 30 hari terakhir atau yang akan datang.', 'muted'));
    const actions = make('div', '', 'device-actions');
    actions.append(
      button('Cek sekarang', 'quiet', async () => { if (await run(() => sync.call(`/v1/calendars/${f.id}/refresh`, {}), 'Sudah dicek ♡')) await load(); }),
      button('Putuskan', 'quiet danger-text', async () => {
        if (!await ask(`Putuskan ${f.provider}?`, 'Link kalendernya dihapus dari server. Agenda dari kalender ini yang belum lewat ikut dihapus. Kalender aslinya tidak berubah.', 'Putuskan', { danger: true })) return;
        if (await run(() => sync.call(`/v1/calendars/${f.id}/disconnect`, {}), 'Kalender sudah diputus.')) await load();
      }));
    card.append(actions);
    return card;
  }

  function connectForm() {
    const wrap = make('div', '', 'calendar-connect');
    const tabs = make('div', '', 'calendar-tabs');
    tabs.setAttribute('role', 'tablist');
    const steps = make('ol', '', 'luma-steps');
    const note = make('p', '', 'muted');
    const show = kind => {
      guide = kind;
      for (const t of tabs.children) t.setAttribute('aria-selected', String(t.dataset.kind === kind));
      steps.replaceChildren(...providerGuides[kind].steps.map(s => make('li', s)));
      note.textContent = providerGuides[kind].note;
    };
    for (const [kind, g] of Object.entries(providerGuides)) {
      const t = button(g.name, 'calendar-tab', () => show(kind));
      t.dataset.kind = kind; t.setAttribute('role', 'tab');
      tabs.append(t);
    }
    const f = make('form', '', 'luma-form');
    const label = make('label', 'Link kalender');
    const input = Object.assign(make('input'), { type: 'url', name: 'calendar', placeholder: 'webcal://… atau https://…', autocomplete: 'off', spellcheck: false, required: true });
    input.setAttribute('inputmode', 'url');
    label.append(input);
    const submit = make('button', 'Sambungkan', 'primary'); submit.type = 'submit';
    f.append(label, submit);
    f.onsubmit = async e => {
      e.preventDefault();
      const url = input.value.trim();
      if (!url) return;
      submit.disabled = true;
      const feed = await run(() => sync.call('/v1/calendars/connect', { url }), 'Tersambung ♡ Acaranya sudah masuk Agenda.');
      submit.disabled = false;
      if (feed) { input.value = ''; await load(); }
    };
    wrap.append(make('h3', 'Sambungkan kalender'), tabs, steps, note, f,
      make('p', 'Link ini seperti kunci kalendermu. Mimi hanya menyimpannya di server, tidak menampilkannya lagi, dan mengecek tiap 30 menit. Mimi tahu sendiri link-nya dari mana.', 'muted'));
    show(guide);
    return wrap;
  }

  async function load() {
    if (!box?.isConnected) return;
    const intro = make('p', 'Sambungkan sekali, acaranya masuk Agenda sendiri dan selalu terbarui. Acara kalender biasa diingatkan pas jamnya; acara Luma mulai 28 jam sebelumnya.');
    if (!sync.state.user) {
      box.replaceChildren(intro, make('p', 'Masuk dulu di Akun dan sinkron. Link kalender disimpan di server supaya web dan HP sama-sama dapat acaranya.'), ...(extra ? [extra] : []));
      return;
    }
    box.replaceChildren(make('p', 'Memuat…', 'muted'));
    let feeds = [];
    try { feeds = (await sync.call('/v1/calendars')).feeds || []; }
    catch (e) { box.replaceChildren(make('p', e.message || 'Belum tersambung ke server. Coba lagi, ya.'), ...(extra ? [extra] : [])); return; }
    const list = make('ul', '', 'device-list');
    list.append(...feeds.map(feedCard));
    box.replaceChildren(intro, ...(feeds.length ? [list] : []), connectForm(), ...(extra ? [extra] : []));
  }

  box.replaceChildren(make('p', 'Memuat…', 'muted'));
  if (opener) opener.addEventListener('click', () => { void load(); });
  return { load };
}
