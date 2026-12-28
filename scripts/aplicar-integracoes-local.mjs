import 'dotenv/config';
import assert from 'node:assert/strict';
import {mkdir,open} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {pool} from '../build/packages/database/index.js';
import {migrate} from '../build/packages/database/cli.js';
const url=new URL(process.env.DATABASE_URL);
assert(url.pathname==='/insp_dev'&&['127.0.0.1','localhost'].includes(url.hostname),'Apenas insp_dev local.');
try {
 const applied=(await pool.query('SELECT name FROM schema_migrations')).rows.map(r=>r.name);
 assert(applied.includes('021_validate_absence_process_types.sql'),'Aplique primeiro as migrações locais anteriores.');
 if(!applied.includes('022_external_platforms.sql')){
  const backup=`instance/backups/antes-integracoes-${new Date().toISOString().replaceAll(':','-')}`;
  await mkdir(backup,{recursive:true,mode:0o700});const file=await open(backup+'/database.dump','wx',0o600);
  try{execFileSync('/usr/lib/postgresql/16/bin/pg_dump',['--format=custom','--no-owner','--no-acl'],{env:{...process.env,PGHOST:url.hostname,PGPORT:url.port||'5432',PGUSER:decodeURIComponent(url.username),PGPASSWORD:decodeURIComponent(url.password),PGDATABASE:'insp_dev'},stdio:['ignore',file.fd,'pipe']});}finally{await file.close();}
  await migrate();console.log('Cópia de segurança local: '+backup);
 }
 console.log('Módulos Património e Suporte Técnico preparados em insp_dev.');
}finally{await pool.end();}
