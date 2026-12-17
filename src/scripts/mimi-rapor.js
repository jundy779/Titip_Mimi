import { personal } from './mimi-space.mjs';
// Rapor mingguan di web, sama dengan HP (mobile/lib/rapor.dart): Senin sampai Minggu,
// dihitung di browser dari dinding bangga dan agenda. Bisa dibagikan sebagai gambar.
import { weekReport, reportRange, reportTime } from './iqlima.mjs';

const winsKey = 'mimi-wins-v1';
const closedKey = 'mimi-rapor-tutup';
const read = (k, d) => { try { return JSON.parse(personal.getItem(k) || 'null') ?? d; } catch { return d; } };
const make = (tag, text = '', cls = '') => { const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; return n; };
const ink = '#402e39', soft = '#705965', accent = '#96395f';

export const currentReport = (items, now = new Date()) => weekReport(read(winsKey, []), items, now);
const closedFor = now => reportRange(now)[0].toISOString();
export const raporDue = (now = new Date()) => reportTime(now) && read(closedKey, '') !== closedFor(now);

/** Kartu rapor sebagai HTML. Warnanya tetap terang seperti di HP. */
export function raporCard(r) {
  const card = make('div', '', 'rapor-card');
  const head = make('div', '', 'rapor-head');
  const art = new Image(); art.src = r.total >= 5 ? '/mimi/celebrate.webp' : '/mimi/welcome.webp'; art.alt = ''; art.width = 64; art.height = 64;
  const titles = make('div'); titles.append(make('strong', 'Rapor Mimi'), make('span', r.range));
  head.append(art, titles);
  const stats = make('div', '', 'rapor-stats');
  for (const [n, label] of [[r.done, 'hal beres'], [r.small, 'kemenangan kecil'], [r.care, 'kali jaga diri']]) {
    const box = make('div'); box.append(make('b', String(n)), make('span', label)); stats.append(box);
  }
  card.append(head, stats);
  if (r.agenda) card.append(make('p', `Agenda: ${r.agendaDone} dari ${r.agenda} ditandai selesai`));
  if (r.busiest) card.append(make('p', `Hari tersibuk: ${r.busiest}`));
  if (r.highlights.length) {
    card.append(make('p', 'Yang paling dibanggakan', 'rapor-sub'));
    const list = make('ul'); for (const h of r.highlights) list.append(make('li', h)); card.append(list);
  }
  card.append(make('p', r.cheer, 'rapor-cheer'), make('p', 'Ruang Iqlima ♡', 'rapor-foot'));
  return card;
}

function wrap(ctx, text, max) {
  const words = String(text).split(/\s+/), lines = [];
  let line = '';
  for (const w of words) {
    const next = line ? line + ' ' + w : w;
    if (ctx.measureText(next).width > max && line) { lines.push(line); line = w; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}
const loadImage = src => new Promise(resolve => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => resolve(null); i.src = src; });

/** Gambar PNG rapor (1080 px lebar), digambar ulang di kanvas supaya sama di semua browser. */
export async function raporImage(r) {
  const s = 3, W = 360 * s, pad = 20 * s, inner = W - pad * 2;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const sans = n => `${n * s}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  const serif = (n, w = 700) => `${w} ${n * s}px Georgia, "Noto Serif", serif`;
  // Hitung tinggi dulu.
  ctx.font = sans(14.5);
  const body = [];
  if (r.agenda) body.push(...wrap(ctx, `Agenda: ${r.agendaDone} dari ${r.agenda} ditandai selesai`, inner));
  if (r.busiest) body.push(`Hari tersibuk: ${r.busiest}`);
  const highs = r.highlights.flatMap(h => wrap(ctx, '·  ' + h, inner).slice(0, 2));
  ctx.font = `italic ${sans(14.5)}`;
  const cheer = wrap(ctx, r.cheer, inner);
  const line = 20 * s;
  const H = pad + 64 * s + 16 * s + 72 * s + 14 * s + body.length * line + (highs.length ? 10 * s + line + highs.length * line : 0) + 12 * s + cheer.length * line + 10 * s + 18 * s + pad;
  canvas.width = W; canvas.height = Math.ceil(H);
  const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#fbe3ea'); g.addColorStop(1, '#fff1e3');
  ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(0, 0, W, H, 28 * s); ctx.fill();
  let y = pad;
  const art = await loadImage(r.total >= 5 ? '/mimi/celebrate.webp' : '/mimi/welcome.webp');
  if (art) ctx.drawImage(art, pad, y, 64 * s, 64 * s);
  ctx.fillStyle = ink; ctx.font = serif(24); ctx.textBaseline = 'top';
  ctx.fillText('Rapor Mimi', pad + 76 * s, y + 8 * s);
  ctx.fillStyle = soft; ctx.font = sans(14.5); ctx.fillText(r.range, pad + 76 * s, y + 40 * s);
  y += 64 * s + 16 * s;
  const gap = 8 * s, bw = (inner - gap * 2) / 3;
  [[r.done, 'hal beres'], [r.small, 'kemenangan kecil'], [r.care, 'kali jaga diri']].forEach(([n, label], i) => {
    const x = pad + i * (bw + gap);
    ctx.fillStyle = 'rgba(255,255,255,.72)'; ctx.beginPath(); ctx.roundRect(x, y, bw, 72 * s, 18 * s); ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = accent; ctx.font = serif(28); ctx.fillText(String(n), x + bw / 2, y + 10 * s);
    ctx.fillStyle = soft; ctx.font = sans(12.5);
    wrap(ctx, label, bw - 8 * s).slice(0, 2).forEach((l, j) => ctx.fillText(l, x + bw / 2, y + 44 * s + j * 14 * s));
    ctx.textAlign = 'left';
  });
  y += 72 * s + 14 * s;
  ctx.fillStyle = ink; ctx.font = sans(14.5);
  for (const l of body) { ctx.fillText(l, pad, y); y += line; }
  if (highs.length) {
    y += 10 * s; ctx.font = `700 ${sans(14.5)}`; ctx.fillText('Yang paling dibanggakan', pad, y); y += line;
    ctx.font = sans(14.5); for (const l of highs) { ctx.fillText(l, pad, y); y += line; }
  }
  y += 12 * s; ctx.fillStyle = accent; ctx.font = `italic ${sans(14.5)}`;
  for (const l of cheer) { ctx.fillText(l, pad, y); y += line; }
  y += 10 * s; ctx.fillStyle = soft; ctx.font = sans(12); ctx.textAlign = 'right'; ctx.fillText('Ruang Iqlima ♡', W - pad, y);
  return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
}

/** Lembar rapor: kartu, bagikan sebagai gambar, tutup rapor minggu ini. */
export function openRapor(items, notify = () => {}) {
  const r = currentReport(items);
  const box = make('dialog', '', 'day-sheet profile-sheet rapor-sheet');
  box.setAttribute('aria-label', 'Rapor mingguan');
  const close = make('button', '×', 'sheet-close'); close.type = 'button'; close.setAttribute('aria-label', 'Tutup');
  const share = make('button', 'Bagikan sebagai gambar', 'primary'); share.type = 'button';
  const done = make('button', 'Tutup rapor minggu ini', 'quiet'); done.type = 'button';
  const row = make('div', '', 'agenda-actions'); row.append(share, done);
  box.append(close, make('h2', 'Rapor mingguan'), raporCard(r), row);
  const finish = () => { box.close(); box.remove(); };
  close.onclick = finish;
  box.addEventListener('click', e => { if (e.target === box) finish(); });
  box.addEventListener('close', () => box.remove());
  done.onclick = () => { try { personal.setItem(closedKey, JSON.stringify(closedFor(new Date()))); } catch {} finish(); document.dispatchEvent(new Event('mimi-rapor-closed')); };
  share.onclick = async () => {
    share.disabled = true;
    try {
      const blob = await raporImage(r);
      const file = new File([blob], 'rapor-mimi.png', { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], text: `Rapor Mimi ${r.range} ♡` });
      else {
        const a = make('a'); a.href = URL.createObjectURL(blob); a.download = 'rapor-mimi.png'; document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        notify('Gambar rapor sudah diunduh ♡');
      }
    } catch (e) { if (e?.name !== 'AbortError') notify('Gambarnya belum bisa dibagikan. Coba lagi, ya.'); }
    share.disabled = false;
  };
  document.body.append(box); box.showModal();
}

/** Pita kecil di Hari Ini dari Minggu siang sampai akhir Senin. */
export function mountRaporBanner(page, items, notify) {
  page.querySelector('[data-rapor-banner]')?.remove();
  if (!raporDue()) return;
  const b = make('button', '', 'rapor-banner'); b.type = 'button'; b.dataset.raporBanner = '';
  const art = new Image(); art.src = '/mimi/celebrate.webp'; art.alt = ''; art.width = 40; art.height = 40;
  b.append(art, make('span', 'Rapor minggu ini sudah siap ♡'), make('span', '›', 'menu-go'));
  b.onclick = () => openRapor(items, notify);
  const anchor = page.querySelector('.now-card');
  if (anchor) anchor.after(b); else page.prepend(b);
  document.addEventListener('mimi-rapor-closed', () => b.remove(), { once: true });
}
