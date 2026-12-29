import { BadRequestException, Body, Controller, HttpCode, Inject, Post, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { DB, Db } from './db';
import { AuthGuard, AuthedRequest } from './auth';

import { personalKinds, personalSeed } from './room-personal';

const digest = (v:string) => createHash('sha256').update(v).digest('hex');
const actions = new Set(['play','wash','feed','pet','peek','highfive','chat','soundOn','soundOff','light','dark','import']);

@Controller('v1/room')
export class RoomController {
  constructor(@Inject(DB) private db: Db) {}

  private issue(session: string, ticket: boolean) {
    const key = randomBytes(32).toString('hex');
    this.db.prepare('DELETE FROM mimi_pass WHERE expires<=?').run(Date.now());
    this.db.prepare('INSERT INTO mimi_pass VALUES (?,?,?,?)')
      .run(digest(key),session,Date.now()+(ticket ? 60000 : 7200000),Number(ticket));
    return { key };
  }

  private resolve(key: unknown, ticket: boolean) {
    if (typeof key !== 'string' || key.length !== 64) throw new UnauthorizedException();
    const row = this.db.prepare(`SELECT s.id, s.user_id FROM mimi_pass p JOIN sessions s ON s.id=p.session_id
      WHERE p.digest=? AND p.ticket=? AND p.expires>? AND s.expires_at>?`)
      .get(digest(key),Number(ticket),Date.now(),Date.now()) as {id:string;user_id:string}|undefined;
    if (!row) throw new UnauthorizedException();
    if (ticket) this.db.prepare('DELETE FROM mimi_pass WHERE digest=?').run(digest(key));
    return row;
  }

  @Post('ticket') @HttpCode(200) @UseGuards(AuthGuard)
  ticket(@Req() req: AuthedRequest) { return this.issue(req.sessionId,true); }

  @Post('enter') @HttpCode(200)
  enter(@Body() body: { ticket?: string }) {
    const row = this.resolve(body?.ticket,true);
    return { ...this.issue(row.id,false), owner:row.user_id };
  }

  @Post('mobile') @HttpCode(200)
  mobile(@Body() body: Batch & {key?:string}) {
    return this.apply(this.resolve(body?.key,false).user_id,body);
  }

  @Post('sync') @HttpCode(200) @UseGuards(AuthGuard)
  sync(@Req() req: AuthedRequest,@Body() body: Batch) { return this.apply(req.user.id,body); }

  private apply(owner:string, body:Batch) {
    if (owner !== body?.owner) throw new UnauthorizedException();
    const {events,since} = body;
    if (!Number.isSafeInteger(since) || since<0 || !Array.isArray(events) || events.length>50) throw new BadRequestException();
    return this.db.transaction(()=>{
      const insert = this.db.prepare('INSERT INTO mimi_events(owner,event_id,data) VALUES (?,?,?) ON CONFLICT(owner,event_id) DO NOTHING');
      for (const event of events) {
        if (!event || typeof event.id!=='string' || !/^[a-zA-Z0-9_-]{12,80}$/.test(event.id) ||
            (!actions.has(event.kind) && !(body.personal===1 && personalKinds.has(event.kind))) || !Number.isSafeInteger(event.at) || event.at<0) throw new BadRequestException();
        const seed = personalKinds.has(event.kind) ? personalSeed(event.kind,event.seed)
          : event.kind==='import' ? event.seed : undefined;
        const data = JSON.stringify({id:event.id,kind:event.kind,at:Math.min(event.at,Date.now()),seed});
        if (data.length>2048) throw new BadRequestException();
        insert.run(owner,event.id,data);
      }
      const rows = this.db.prepare('SELECT seq,data FROM mimi_events WHERE owner=? AND seq>? ORDER BY seq LIMIT 250')
        .all(owner,since) as {seq:number;data:string}[];
      // Advance over filtered records too. Previous apps treat unknown actions as pet interactions.
      const all = rows.map(r=>JSON.parse(r.data));
      const batch = {owner, cursor:rows.at(-1)?.seq ?? since, more:rows.length===250};
      if (body.personal!==1) return {...batch,events:all.filter(e=>!personalKinds.has(e.kind))};
      const profile = this.db.prepare("SELECT data FROM journal WHERE owner_id=? AND key='mimi-birthday-v1'")
        .get(owner) as {data:string}|undefined;
      // Satu baris per akun. Pengulangan setelah respons hilang memakai sapaan yang sama.
      let arrival = {};
      if (body.entering === true) {
        const id=body.entryId??null;
        if(id!==null && (typeof id!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(id)))throw new BadRequestException();
        const row=this.db.prepare('SELECT visited_at, entry_id, previous_at FROM room_last_visit WHERE owner_id=?')
          .get(owner) as {visited_at:number;entry_id:string|null;previous_at:number}|undefined;
        if(id && row?.entry_id===id){
          arrival={previousVisit:row.previous_at};
        }else{
          const prior=row?.visited_at??0;
          this.db.prepare('INSERT INTO room_last_visit(owner_id,visited_at,entry_id,previous_at) VALUES (?,?,?,?) ON CONFLICT(owner_id) DO UPDATE SET visited_at=excluded.visited_at,entry_id=excluded.entry_id,previous_at=excluded.previous_at')
            .run(owner,Date.now(),id,prior);
          arrival={previousVisit:prior};
        }
      }
      return {...batch,...arrival,events:all,personal:1,birthday:profile ? JSON.parse(profile.data).md : null};
    })();
  }
}
interface Batch { entryId?:string; entering?:boolean; personal?:number; owner:string; since:number; events:{id:string;kind:string;at:number;seed?:unknown}[] }
