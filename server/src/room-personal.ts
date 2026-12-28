import { BadRequestException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Db } from './db';

// Only the authenticated room can set these. Never accept a title, letter body
// or agenda reference from a completed task as part of a memory.
const places = new Set(['terrace','kitchen','reading','bath','sakura','bedroom']);
export const personalKinds = new Set(['pin','visit','dayAdd','dayEdit','dayRemove','done','read']);
const ref = (value: unknown) => typeof value === 'string' && /^[a-zA-Z0-9_-]{12,80}$/.test(value);
const invalid = (): never => { throw new BadRequestException('Data kenangan tidak valid.'); };

export function personalSeed(kind: string, raw: unknown) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return invalid();
  const {target, on, place, date, annual, title, greeting} = raw as Record<string, unknown>;
  if (kind === 'visit' && typeof place === 'string' && places.has(place)) return {place};
  if (!ref(target)) return invalid();
  if (kind === 'pin' && typeof on === 'boolean') return {target, on};
  if (kind === 'dayRemove') return {target};
  if ((kind === 'dayAdd' || kind === 'dayEdit') &&
      typeof date === 'string' && /^[1-9]\d{3}-\d\d-\d\d$/.test(date) &&
      Number.isFinite(Date.parse(date)) && new Date(date).toISOString().startsWith(date) &&
      typeof annual === 'boolean' && typeof title === 'string' && title.trim() && title.length<=60 &&
      typeof greeting === 'string' && greeting.trim() && greeting.length<=280) {
    return {target, date, annual, title:title.trim(), greeting:greeting.trim()};
  }
  return invalid();
}

// Called in the original transaction, once per actual transition.
export function rememberActivity(db: Db, owner: string, kind: 'read'|'done', at: number) {
  const id = randomUUID();
  db.prepare('INSERT INTO mimi_events(owner,event_id,data) VALUES (?,?,?)')
    .run(owner,id,JSON.stringify({id,kind,at}));
}
