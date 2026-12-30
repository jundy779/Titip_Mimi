import { BadRequestException, Body, ConflictException, Controller, HttpCode, Inject, Post, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { AuthGuard, AuthedRequest, limiter, tooMany } from './auth';
import { DB, Db } from './db';

type Envelope = { revision:number; salt:string; iv:string; box:string };
type Grant = { session:string; expires:number; ticket:boolean };
const digest=(key:string)=>createHash('sha256').update(key).digest('hex');
function bytes(value:unknown, min:number, max=min){
  if(typeof value!=='string'||value.length>Math.ceil(max/3)*4)return false;
  const buf=Buffer.from(value,'base64');
  return buf.length>=min && buf.length<=max && buf.toString('base64')===value;
}

// Both clients enter the same isolated page. Grants never authorize ordinary API calls.
// A server restart drops pending tickets and grants, never the encrypted vault.
@Controller('v1/vault')
export class VaultController {
  private grants=new Map<string,Grant>();
  private limited=limiter();
  constructor(@Inject(DB) private db:Db){}
  private issue(session:string,ticket:boolean){
    const now=Date.now();
    for(const [id,g] of this.grants)if(g.expires<=now)this.grants.delete(id);
    if(this.grants.size>=5000)throw tooMany();
    const key=randomBytes(32).toString('hex');
    this.grants.set(digest(key),{session,ticket,expires:now+(ticket?45_000:900_000)});
    return {key};
  }
  private resolve(key:unknown,ticket=false){
    if(typeof key!=='string'||!/^[a-f0-9]{64}$/.test(key))throw new UnauthorizedException();
    const id=digest(key),g=this.grants.get(id);
    if(!g||g.ticket!==ticket||g.expires<=Date.now())throw new UnauthorizedException();
    const row=this.db.prepare('SELECT user_id FROM sessions WHERE id=? AND expires_at>?').get(g.session,Date.now()) as {user_id:string}|undefined;
    if(ticket||!row)this.grants.delete(id);
    if(!row)throw new UnauthorizedException();
    return {owner:row.user_id,session:g.session};
  }
  @Post('ticket') @UseGuards(AuthGuard) @HttpCode(200)
  ticket(@Req() req:AuthedRequest){
    if(this.limited(req.user.id,20))throw tooMany();
    return this.issue(req.sessionId,true);
  }
  @Post('enter') @HttpCode(200)
  enter(@Body() b:{ticket?:string}){
    const {owner,session}=this.resolve(b?.ticket,true);
    return {owner,...this.issue(session,false)};
  }
  @Post('read') @HttpCode(200)
  read(@Body() b:{key?:string}){
    const {owner}=this.resolve(b?.key);
    return {vault:this.db.prepare('SELECT revision,salt,iv,box FROM vaults WHERE owner=?').get(owner)??null};
  }
  @Post('write') @HttpCode(200)
  write(@Body() b:Envelope & {key:string}){
    const {owner}=this.resolve(b?.key);
    if(this.limited('save:'+owner,60))throw tooMany();
    if(Object.keys(b).some(k=>!['key','revision','salt','iv','box'].includes(k))||
      !Number.isSafeInteger(b.revision)||b.revision<1||!bytes(b.salt,16)||!bytes(b.iv,12)||!bytes(b.box,18,524288)){
      throw new BadRequestException();
    }
    // Compare-and-swap even for first use. Never replace a newer copy from another device.
    const changed=b.revision===1
      ?this.db.prepare('INSERT INTO vaults(owner,revision,salt,iv,box) VALUES(?,?,?,?,?) ON CONFLICT(owner) DO NOTHING')
        .run(owner,1,b.salt,b.iv,b.box)
      :this.db.prepare('UPDATE vaults SET revision=?,salt=?,iv=?,box=? WHERE owner=? AND revision=? AND iv<>?')
        .run(b.revision,b.salt,b.iv,b.box,owner,b.revision-1,b.iv);
    if(!changed.changes)throw new ConflictException({code:'vault_changed'});
    return {revision:b.revision};
  }
}
