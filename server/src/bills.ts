// Pengingat tagihan langganan dari kartu akun, untuk Web Push dan Telegram.
// Aturannya sama dengan HP (mobile/lib/langganan.dart) dan web (src/scripts/iqlima.mjs):
// pukul 09.00 tiga hari sebelum tagihan dan pada harinya. Tanggal 31 di bulan pendek jadi akhir bulan.
import type { ItemData } from './items';

export interface Bill { every: 'monthly' | 'yearly'; day: number; month?: number; price?: number }
export const BILL_HOUR = 9;
/** Pengingat masih dikirim bila server telat paling lama 45 menit dari 09.00. */
export const BILL_WINDOW_MS = 45 * 60000;

export function billOf(item: Partial<ItemData> | undefined): Bill | null {
  if (!item || item.kind !== 'account') return null;
  const { billEvery: every, billDay: day, billMonth: month, billPrice: price } = item;
  if ((every !== 'monthly' && every !== 'yearly') || !Number.isInteger(day) || day! < 1 || day! > 31) return null;
  if (every === 'yearly' && (!Number.isInteger(month) || month! < 1 || month! > 12)) return null;
  return { every, day: day!, ...(every === 'yearly' ? { month } : {}), ...(Number.isInteger(price) ? { price } : {}) };
}
const onDay = (y: number, m: number, d: number) => new Date(y, m, Math.min(d, new Date(y, m + 1, 0).getDate()));
/** Tanggal tagih berikutnya, hari ini termasuk. `today` memakai jam dinding pengguna. */
export function nextBill(b: Bill, today: Date): Date {
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (b.every === 'yearly') { const d = onDay(t.getFullYear(), b.month! - 1, b.day); return d < t ? onDay(t.getFullYear() + 1, b.month! - 1, b.day) : d; }
  const d = onDay(t.getFullYear(), t.getMonth(), b.day);
  return d < t ? onDay(t.getFullYear(), t.getMonth() + 1, b.day) : d;
}
export const rupiah = (n: number) => 'Rp ' + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const pad = (n: number) => String(n).padStart(2, '0');
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Pengingat yang jatuh tempo sekarang: `wall` adalah jam dinding pengguna. */
export function billsDue(item: Partial<ItemData>, wall: Date): { key: string; before: 0 | 3 }[] {
  const b = billOf(item);
  if (!b) return [];
  const nine = new Date(wall.getFullYear(), wall.getMonth(), wall.getDate(), BILL_HOUR);
  const since = wall.getTime() - nine.getTime();
  if (since < 0 || since >= BILL_WINDOW_MS) return [];
  const out: { key: string; before: 0 | 3 }[] = [];
  for (const before of [3, 0] as const) {
    const target = new Date(wall.getFullYear(), wall.getMonth(), wall.getDate() + before);
    if (dayKey(nextBill(b, target)) === dayKey(target)) out.push({ key: `${dayKey(target)}|${before}`, before });
  }
  return out;
}
/** Dipakai tepat sebelum mengirim: kartu masih akun berlangganan dengan tanggal yang sama. */
export function billStillDue(item: Partial<ItemData> | undefined, key: string): boolean {
  const b = billOf(item);
  const [day] = key.split('|');
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day || '');
  if (!b || !m) return false;
  const target = new Date(+m[1], +m[2] - 1, +m[3]);
  return dayKey(nextBill(b, target)) === day;
}
export function billText(item: Partial<ItemData>, before: number) {
  const b = billOf(item);
  return `${item.title} ditagih ${before === 0 ? 'hari ini' : `${before} hari lagi`}${b?.price !== undefined ? ` (${rupiah(b.price)})` : ''}. Cek saldo atau berhenti langganan kalau sudah tidak dipakai.`;
}
