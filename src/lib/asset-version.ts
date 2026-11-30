import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

// CSS di public/ tidak di-hash oleh Astro. Tambahkan sidik isi ke alamatnya supaya
// browser dan Cloudflare langsung mengambil versi baru setiap kali isinya berubah.
export function v(file: string, source = 'public/' + file): string {
  try {
    return '?v=' + createHash('sha1').update(readFileSync(source)).digest('hex').slice(0, 10);
  } catch {
    return '';
  }
}
