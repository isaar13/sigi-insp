import 'dotenv/config';
import assert from 'node:assert/strict';
import {mkdir,open} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
const url=new URL(process.env.DATABASE_URL);
assert(url.pathname==='/insp_dev'&&['127.0.0.1','localhost'].includes(url.hostname),'Apenas insp_dev local.');
const {pool,transaction,audit}=await import('../build/packages/database/index.js');
const {migrate}=await import('../build/packages/database/cli.js');
try{
 const installed=(await pool.query("SELECT 1 FROM schema_migrations WHERE name='023_integration_access.sql'")).rowCount;
 if(!installed){
  const dir=`instance/backups/antes-acesso-ti-${new Date().toISOString().replaceAll(':','-')}`;await mkdir(dir,{recursive:true,mode:0o700});const file=await open(dir+'/database.dump','wx',0o600);
  try{execFileSync('/usr/lib/postgresql/16/bin/pg_dump',['--format=custom','--no-owner','--no-acl'],{env:{...process.env,PGHOST:url.hostname,PGPORT:url.port||'5432',PGUSER:decodeURIComponent(url.username),PGPASSWORD:decodeURIComponent(url.password),PGDATABASE:'insp_dev'},stdio:['ignore',file.fd,'pipe']});}finally{await file.close();}
  await migrate();console.log('Backup local: '+dir);
 }
 await transaction(async db=>{
  const admin=(await db.query("SELECT u.id,integration_role FROM users u WHERE u.email='admin@insp.test' AND u.active AND u.deleted_at IS NULL AND EXISTS(SELECT 1 FROM user_roles r WHERE r.user_id=u.id AND r.role='admin') FOR UPDATE")).rows[0];
  assert(admin,'Conta administrativa principal local não encontrada.');
  if(admin.integration_role!=='it_admin'){await db.query("UPDATE users SET integration_role='it_admin' WHERE id=$1",[admin.id]);await db.query('DELETE FROM sessions WHERE user_id=$1',[admin.id]);await audit(db,admin.id,'integration_access','users',admin.id,{from:admin.integration_role,to:'it_admin',reason:'Configuração local autorizada da administração de TI.'});}
 });
 console.log('Perfis de integração aplicados somente no portal local.');
}finally{await pool.end();}
