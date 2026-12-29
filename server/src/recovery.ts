import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Inject, Post, Req, UseGuards } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AuthGuard, AuthedRequest } from './auth';
import { DB, Db } from './db';

function buildId() {
  try {
    const id = readFileSync(join(__dirname,'../../.built'),'utf8').trim();
    return /^[0-9a-f]{40}$/.test(id) ? id.slice(0,12) : null;
  } catch { return null; }
}
// Capture once. A later git pull must not change the running process's identity.
const revision = buildId();

@Controller('v1')
export class VersionController {
  @Get('status')
  status() { return {revision, profileV1:true, roomPersonal:true, recovery:1}; }
}

type Item = {client_id:string; data:string; kind:string; search:string};
type Snapshot = {id:string; at:number; entries:string};
const conflict = () => new ConflictException('Data sudah berubah. Muat ulang cadangan dulu, ya.');

@Controller('v1/recovery')
@UseGuards(AuthGuard)
export class RecoveryController {
  constructor(@Inject(DB) private db: Db) {}

  private current(owner:string) {
    const saved = this.db.prepare('SELECT id,at,entries FROM item_snapshots WHERE owner_id=?').get(owner) as Snapshot|undefined;
    const rev = (this.db.prepare('SELECT COALESCE(MAX(seq),0) AS seq FROM items WHERE owner_id=?').get(owner) as {seq:number}).seq;
    const entries:Item[] = saved ? JSON.parse(saved.entries) : [];
    const missing = this.db.prepare('SELECT 1 FROM items WHERE owner_id=? AND client_id=? AND deleted=1');
    const lost = entries.filter(row=>missing.get(owner,row.client_id));
    return {lost, summary:{id:saved?.id??null,at:saved?.at??null,count:entries.length,missing:lost.length,rev}};
  }

  @Get()
  read(@Req() req:AuthedRequest) { return this.current(req.user.id).summary; }

  @Post() @HttpCode(200)
  change(@Req() req:AuthedRequest, @Body() body:{id?:string|null;rev?:number;action?:string}) {
    const owner=req.user.id;
    return this.db.transaction(()=>{
      const {lost,summary}=this.current(owner);
      if(body?.id!==summary.id || body?.rev!==summary.rev)throw conflict();
      if(body.action==='save'){
        // Only a user's own active items. External calendar entries follow the source calendar.
        const where = "FROM items WHERE owner_id=? AND deleted=0 AND COALESCE(json_extract(data,'$.source'),'') NOT IN ('calendar','luma')";
        const {bytes}=this.db.prepare('SELECT COALESCE(SUM(length(CAST(data AS BLOB))+length(CAST(search AS BLOB))),0) AS bytes '+where)
          .get(owner) as {bytes:number};
        if(!bytes)throw new BadRequestException('Belum ada titipan yang bisa dicadangkan.');
        if(bytes>8*1024*1024)throw new BadRequestException('Ukuran titipan melebihi 8 MB. Cadangan sebelumnya tetap ada.');
        const rows=this.db.prepare('SELECT client_id,kind,search,data '+where).all(owner);
        this.db.prepare('INSERT INTO item_snapshots (owner_id,id,at,entries) VALUES (?,?,?,?) ON CONFLICT(owner_id) DO UPDATE SET id=excluded.id,at=excluded.at,entries=excluded.entries')
          .run(owner,randomUUID(),Date.now(),JSON.stringify(rows));
      }else if(body.action==='restore' && summary.id){
        const next=this.db.prepare("UPDATE counters SET value=value+1 WHERE name='seq' RETURNING value");
        const put=this.db.prepare('UPDATE items SET kind=?,data=?,search=?,deleted=0,updated_at=MAX(updated_at+1,?),seq=? WHERE owner_id=? AND client_id=? AND deleted=1');
        for(const row of lost){
          const seq=(next.get() as {value:number}).value;
          put.run(row.kind,row.data,row.search,Date.now(),seq,owner,row.client_id);
        }
      }else if(body.action==='remove' && summary.id){
        this.db.prepare('DELETE FROM item_snapshots WHERE owner_id=? AND id=?').run(owner,summary.id);
      }else throw new BadRequestException('Pilihan cadangan tidak dikenal.');
      return {...this.current(owner).summary,restored:body.action==='restore'?lost.length:0};
    })();
  }
}
