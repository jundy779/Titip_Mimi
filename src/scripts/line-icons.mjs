// Ikon garis untuk web (gaya sama dengan ikon navigasi di index.astro). Pengganti emoji:
// aturan desain Ruang Iqlima melarang emoji di tampilan; yang boleh hanya ♡ teks.
export const iconPaths = {
  note: 'M5 3h10l4 4v14H5z M14 3v5h5 M9 12h6 M9 16h4',
  list: 'm3 7 2 2 4-5 M12 7h9 M3 16l2 2 4-5 M12 16h9',
  bag: 'M4 7h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z M9 7V4h6v3 M3 12q9 4 18 0 M12 13v3',
  star: 'm12 2 3 6.4 7 .9-5.1 5 1.2 7-6.1-3.4-6.1 3.4 1.2-7-5.1-5 7-.9z',
  breeze: 'M3 8h9a3 3 0 1 0-3-3 M3 12h15a3 3 0 1 0-2.8-4 M5 16h8a2.7 2.7 0 1 1-2.6 3',
  camera: 'M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z M12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  mic: 'M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3z M5 11a7 7 0 0 0 14 0 M12 18v3 M9 21h6',
  bell: 'M6 16v-5a6 6 0 1 1 12 0v5l2 2H4z M10 20a2 2 0 0 0 4 0',
  calendar: 'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z M7 3v4 M17 3v4 M3 10h18 M7 15h4',
  user: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0z M4 21a8 8 0 0 1 16 0',
  send: 'M21 3 3 10.5l7 2.5 2.5 7z M10 13 21 3',
  heart: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z',
  shield: 'M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z M9 12l2 2 4-4',
  chart: 'M4 20V10 M10 20V4 M16 20v-7 M3 20h18',
  palette: 'M12 3a9 9 0 1 0 0 18c1 0 1.5-.8 1.5-1.5 0-1-.8-1.5-.8-2.5 0-.8.7-1.5 1.5-1.5H17a4 4 0 0 0 4-4c0-4.4-4-8.5-9-8.5z M7.5 11.5h.01 M10 7.5h.01 M14.5 7.5h.01',
  phone: 'M5 4h3l2 5-2.5 1.5a11 11 0 0 0 6 6L15 14l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z',
  book: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z M4 21V5 M8 7h7',
  mail: 'M3 6h18v12H3z M3 7l9 6 9-6',
  lock: 'M6 11h12v9H6z M8 11V8a4 4 0 0 1 8 0v3',
  chip: 'M7 7h10v10H7z M10 3v4 M14 3v4 M10 17v4 M14 17v4 M3 10h4 M3 14h4 M17 10h4 M17 14h4',
  login: 'M14 4h5v16h-5 M3 12h11 M10 8l4 4-4 4',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 7v5l3 2',
  pin: 'M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z M12 11.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M3 12h18 M12 3c2.5 2.7 3.5 5.7 3.5 9s-1 6.3-3.5 9c-2.5-2.7-3.5-5.7-3.5-9s1-6.3 3.5-9z',
  clip: 'M20 11.5 12 19.5a5 5 0 0 1-7-7l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9',
  repeat: 'M17 2l3 3-3 3 M4 11V9a4 4 0 0 1 4-4h12 M7 22l-3-3 3-3 M20 13v2a4 4 0 0 1-4 4H4',
  key: 'M10.5 10.5a5.5 5.5 0 1 1 3 3L11 16H8v3H5v2H3v-3z M16.5 7.5h.01',
  pencil: 'M4 20h4L19 9l-4-4L4 16z M14 6l4 4',
  sound: 'M4 9h4l5-4v14l-5-4H4z M16 9a4 4 0 0 1 0 6 M19 6a8 8 0 0 1 0 12',
  mute: 'M4 9h4l5-4v14l-5-4H4z M17 9l5 6 M22 9l-5 6',
};
const NS = 'http://www.w3.org/2000/svg';
/** Ikon garis sebagai elemen SVG (dekoratif, disembunyikan dari pembaca layar). */
export function icon(name, cls = 'line-icon') {
  const svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: '20', height: '20', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.75', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: cls })) svg.setAttribute(k, v);
  const path = document.createElementNS(NS, 'path'); path.setAttribute('d', iconPaths[name] || ''); svg.append(path);
  return svg;
}
// Stiker surat disimpan sebagai kode (sama dengan HP dan server), tapi tampil sebagai gambar Mimi.
export const stickerPoses = { '♡': 'linked', '🌸': 'celebrate', '☕': 'write', '🌙': 'sleep', '🧸': 'welcome', '✨': 'done' };
export const stickerNames = { '♡': 'Sayang', '🌸': 'Bunga', '☕': 'Ngopi', '🌙': 'Malam', '🧸': 'Peluk', '✨': 'Semangat' };
export function stickerImage(code, size = 28) {
  const img = new Image(size, size);
  img.src = `/mimi/${stickerPoses[code] || 'linked'}.webp`;
  img.alt = 'Stiker ' + (stickerNames[code] || 'Sayang');
  img.className = 'sticker-img';
  return img;
}
