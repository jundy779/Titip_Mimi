// Pilihan saluran pengingat agenda dan tagihan, disimpan di care_settings.data (satu baris per pengguna).
export type ReminderVia = 'semua' | 'hp' | 'telegram';
export const VIAS: ReminderVia[] = ['semua', 'hp', 'telegram'];
export function reminderVia(raw: Record<string, unknown> | null | undefined): ReminderVia {
  if (raw && VIAS.includes(raw.via as ReminderVia)) return raw.via as ReminderVia;
  return raw?.telegramFirst === true ? 'telegram' : 'semua';
}
