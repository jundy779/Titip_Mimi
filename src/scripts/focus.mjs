// Save only user actions. A sleeping device derives the same remaining time on wake.
export const focusKey = 'mimi-focus-v1';
export const lengths = [15, 25, 45];
export const idle = { mode: 'idle', minutes: 45, at: 0, left: 0, paused: false };

export function readFocus(raw) {
  try {
    const s = JSON.parse(raw);
    const valid = s?.mode === 'rest' ? s.minutes === 5 :
      ['focus', 'idle'].includes(s?.mode) && lengths.includes(s.minutes);
    if (valid && Number.isSafeInteger(s.at) && s.at > 0 && typeof s.paused === 'boolean' &&
        Number.isSafeInteger(s.left) && s.left >= 0 && s.left <= s.minutes * 60000 &&
        (s.mode === 'idle' ? !s.left && !s.paused : s.left > 0)) return s;
  } catch { /* An unreadable timer must not block the journal. */ }
  return idle;
}
export function remaining(s, now) {
  return s.paused ? s.left : Math.max(0, s.left - Math.max(0, now - s.at));
}
export function clock(ms) {
  const secs = Math.ceil(ms / 1000);
  return [Math.floor(secs / 60), secs % 60].map(v => String(v).padStart(2, '0')).join(':');
}
export function transition(s, action, minutes, now) {
  const left = remaining(s, now);
  if (action === 'reset') return { ...idle, at: now };
  if (action === 'toggle' && left) return { ...s, left, paused: !s.paused, at: now };
  if (left) return s;
  if (action === 'rest' && s.mode === 'focus') return { mode: 'rest', minutes: 5, left: 300000, paused: false, at: now };
  if (action === 'start' && lengths.includes(minutes)) return { mode: 'focus', minutes, left: minutes * 60000, paused: false, at: now };
  return s;
}

// Agenda has start times, not durations. Never promise that a gap is free.
export function planDay(entries, now, tomorrow = false) {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + Number(tomorrow));
  const rows = entries.filter(e => e.time && !e.done).map(e => ({
    date: new Date(e.time), title: e.title, allDay: Boolean(e.allDay),
  })).filter(e => e.date.toDateString() === day.toDateString() &&
      (tomorrow || e.allDay || e.date.getTime() >= now.getTime() - now.getSeconds()*1000 - now.getMilliseconds()))
    .sort((a,b) => Number(b.allDay) - Number(a.allDay) || a.date - b.date);
  const counts = new Map();
  for (const row of rows) {
    row.when = row.allDay ? 'Seharian' : [row.date.getHours(),row.date.getMinutes()].map(n => String(n).padStart(2,'0')).join('.');
    if (!row.allDay) counts.set(row.when, (counts.get(row.when) || 0) + 1);
  }
  for (const row of rows) row.clash = counts.get(row.when) > 1;
  const next = rows.find(e => !e.allDay);
  const gap = next ? Math.max(0, Math.floor((next.date - now) / 60000)) : null;
  const suggestion = !tomorrow && gap != null ? lengths.filter(n => n + 5 <= gap).at(-1) : null;
  return { rows, next, gap, suggestion };
}
