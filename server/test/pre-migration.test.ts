import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { beforeMigration } from '../src/pre-migration';
import { openDatabase, SCHEMA_VERSION } from '../src/db';
import { encryptBackup } from '../src/backup-job';

function temp() { return mkdtempSync(join(tmpdir(), 'mimi-pilot-')); }

test('salin v14 beserta WAL, pulihkan salinan terenkripsi terpisah, buka ulang tanpa membuat salinan kedua',async t=>{
  const dir=temp();
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const source=join(dir,'uji.sqlite');
  assert.equal(await beforeMigration(source),null);
  assert.equal(await beforeMigration(':memory:'),null);
  const old=openDatabase(source,14);
  old.pragma('wal_autocheckpoint = 0');
  old.exec(`INSERT INTO users (id,google_sub,email,created_at) VALUES ('uji','uji','u@example.test',1);
    INSERT INTO items (owner_id,client_id,kind,data,updated_at,seq) VALUES ('uji','id-uji-01','note','{"title":"Uji"}',20,1);
    INSERT INTO journal (owner_id,key,data,updated_at,seq) VALUES ('uji','mimi-birthday-v1','{"md":"02-29"}',25,1);
    INSERT INTO mimi_events (owner,event_id,data) VALUES ('uji','pet-01','{"kind":"pet"}');`);
  assert.ok(existsSync(source+'-wal'));
  const copy=await beforeMigration(source);
  assert.ok(copy);
  assert.equal(copy.from,14);
  assert.equal(copy.to,SCHEMA_VERSION);
  assert.equal(statSync(copy.target).mode & 0o077,0);
  assert.equal(existsSync(copy.target+'-wal'),false);
  assert.deepEqual(old.prepare('SELECT version FROM schema_version').get(),{version:14});
  old.close();
  const live=openDatabase(source);
  live.close();
  assert.equal(await beforeMigration(source),null);
  assert.equal(readdirSync(dir).filter(x=>x.startsWith('sebelum-v')).length,1);
  const encrypted=join(dir,'uji.mimibak'), restored=join(dir,'hasil.sqlite');
  const secret='khusus-pengujian';
  writeFileSync(encrypted,encryptBackup(readFileSync(copy.target),secret));
  mkdirSync(restored+'.cek');
  writeFileSync(join(restored+'.cek','catatan'),'tetap');
  const run=()=>spawnSync(process.execPath,[join(__dirname,'../src/backup-job.js'),encrypted,restored],
    {env:{...process.env,BACKUP_PASSPHRASE:secret},encoding:'utf8'});
  const result=run();
  assert.equal(result.status,0,result.stderr);
  assert.equal(JSON.parse(result.stdout).ok,true);
  assert.equal(readFileSync(join(restored+'.cek','catatan'),'utf8'),'tetap');
  assert.notEqual(run().status,0);
  const db=new Database(restored,{readonly:true});
  assert.deepEqual(db.prepare('SELECT version FROM schema_version').get(),{version:14});
  assert.deepEqual(db.prepare('SELECT data FROM items').get(),{data:'{"title":"Uji"}'});
  assert.deepEqual(db.prepare('SELECT data FROM journal').get(),{data:'{"md":"02-29"}'});
  assert.deepEqual(db.prepare('SELECT event_id FROM mimi_events').get(),{event_id:'pet-01'});
  db.close();
});

test('hentikan migrasi bila relasi rusak, skema asing atau lebih baru', async t=>{
  const dir=temp();
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const source=join(dir,'uji.sqlite');
  const db=openDatabase(source,14);
  db.pragma('foreign_keys = OFF');
  db.exec("INSERT INTO mimi_events(owner,event_id,data) VALUES ('hilang','uji','{}')");
  await assert.rejects(beforeMigration(source),/Relasi/);
  assert.deepEqual(db.prepare('SELECT version FROM schema_version').get(),{version:14});
  assert.equal(readdirSync(dir).some(x=>x.startsWith('sebelum-v')),false);
  db.exec('UPDATE schema_version SET version=999');
  await assert.rejects(beforeMigration(source),/Versi/);
  db.exec('DROP TABLE schema_version');
  await assert.rejects(beforeMigration(source),/tidak dikenal/);
  db.close();
});

test('v15 menyimpan surat dan kapsul lama beserta cadangan yang dapat dibuka terpisah',async t=>{
  const dir=temp();
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,'uji.sqlite');
  const old=openDatabase(file,15);
  old.exec(`INSERT INTO users(id,google_sub,email,created_at) VALUES
        ('a','a','a@test.invalid',1),('b','b','b@test.invalid',1);
    INSERT INTO partners VALUES ('a','b','p',1),('b','a','p',1);
    INSERT INTO letters(id,from_id,to_id,body,created_at,open_at) VALUES
        ('old','a','b','biasa',20,NULL),('capsule','a','b','isi kapsul',30,300000);
    INSERT INTO mimi_events(owner,event_id,data) VALUES ('a','pet-01','{"kind":"pet"}');`);
  const copy=await beforeMigration(file);
  old.close();
  assert.ok(copy);
  assert.equal(copy.from,15);
  assert.equal(copy.to,SCHEMA_VERSION);
  assert.equal(statSync(copy.target).mode&0o777,0o600);
  const live=openDatabase(file);
  assert.deepEqual(live.pragma('foreign_key_check'),[]);
  assert.deepEqual(live.prepare('SELECT body,open_at,surprise,open_attempts,open_retry_at FROM letters ORDER BY created_at').all(),[
    {body:'biasa',open_at:null,surprise:0,open_attempts:0,open_retry_at:0},
    {body:'isi kapsul',open_at:300000,surprise:0,open_attempts:0,open_retry_at:0}
  ]);
  assert.equal(await beforeMigration(file),null);
  live.close();
  const target=join(dir,'hasil.sqlite');
  writeFileSync(target,readFileSync(copy.target));
  const restored=new Database(target,{readonly:true});
  assert.equal(restored.pragma('integrity_check',{simple:true}),'ok');
  assert.deepEqual(restored.prepare('SELECT version FROM schema_version').get(),{version:15});
  assert.deepEqual(restored.prepare('SELECT COUNT(*) AS n FROM letters').get(),{n:2});
  assert.deepEqual(restored.prepare('SELECT event_id FROM mimi_events').get(),{event_id:'pet-01'});
  restored.close();
});

test('v16 ke v17 menjaga surat kejutan dan memulai brankas kosong',async t=>{
  const dir=temp();
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,'uji.sqlite');
  const old=openDatabase(file,16);
  old.exec(`INSERT INTO users(id,google_sub,email,created_at) VALUES
        ('a','a','a@test.invalid',1),('b','b','b@test.invalid',1);
    INSERT INTO partners VALUES ('a','b','p',1),('b','a','p',1);
    INSERT INTO letters(id,from_id,to_id,body,created_at,open_at,surprise) VALUES
        ('surprise','a','b','surat uji',30,300000,1);`);
  const copy=await beforeMigration(file);
  old.close();
  assert.ok(copy);
  assert.equal(copy.from,16);
  assert.equal(statSync(copy.target).mode&0o777,0o600);
  const live=openDatabase(file);
  const query="SELECT body,open_at,surprise FROM letters WHERE id='surprise'";
  const letter={body:'surat uji',open_at:300000,surprise:1};
  assert.deepEqual(live.prepare(query).get(),letter);
  assert.deepEqual(live.prepare('SELECT * FROM vaults').all(),[]);
  assert.deepEqual(live.pragma('foreign_key_check'),[]);
  live.close();
  const target=join(dir,'pulih.sqlite');
  writeFileSync(target,readFileSync(copy.target));
  const restored=new Database(target,{readonly:true});
  assert.equal(restored.pragma('integrity_check',{simple:true}),'ok');
  assert.deepEqual(restored.prepare('SELECT version FROM schema_version').get(),{version:16});
  assert.deepEqual(restored.prepare(query).get(),letter);
  restored.close();
});
