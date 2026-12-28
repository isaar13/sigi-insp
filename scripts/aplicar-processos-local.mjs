import 'dotenv/config';
import assert from 'node:assert/strict';
import {mkdir,open,chmod} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {pool,transaction,audit} from '../build/packages/database/index.js';
import {migrate} from '../build/packages/database/cli.js';

const url=new URL(process.env.DATABASE_URL);assert(url.pathname==='/insp_dev'&&['localhost','127.0.0.1'].includes(url.hostname),'Apenas a base local insp_dev é autorizada.');
const fingerprint=rows=>createHash('sha256').update(JSON.stringify(rows)).digest('hex');
const tables=['vehicles','drivers','requests','assignments','trip_logs','files','users','user_roles','departments','task_units','task_grants','tasks','task_events','task_comments','task_attachments','stock_items','stock_batches','stock_categories','stock_locations'];
try{
 const before=new Map();for(const table of tables)before.set(table,fingerprint((await pool.query(`SELECT * FROM ${table} ORDER BY 1,2`)).rows));
 const movements=(await pool.query('SELECT * FROM stock_movements ORDER BY id')).rows;
 const exists=(await pool.query("SELECT 1 FROM schema_migrations WHERE name='015_administrative_processes.sql'")).rowCount;
 let backup=null;
 if(!exists){
  backup=`instance/backups/antes-processos-${new Date().toISOString().replaceAll(':','-')}`;await mkdir(backup,{recursive:true,mode:0o700});const dump=await open(`${backup}/database.dump`,'wx',0o600);
  try{execFileSync('/usr/lib/postgresql/16/bin/pg_dump',['--format=custom','--no-owner','--no-acl'],{env:{...process.env,PGHOST:url.hostname,PGPORT:url.port||'5432',PGUSER:decodeURIComponent(url.username),PGPASSWORD:decodeURIComponent(url.password),PGDATABASE:'insp_dev'},stdio:['ignore',dump.fd,'pipe']});}finally{await dump.close();}
  execFileSync('tar',['-czf',`${backup}/uploads.tar.gz`,'-C','instance','uploads']);await chmod(`${backup}/uploads.tar.gz`,0o600);
  await migrate();
 }
 for(const table of tables)assert.equal(fingerprint((await pool.query(`SELECT * FROM ${table} ORDER BY 1,2`)).rows),before.get(table),`Dados alterados na migração: ${table}`);
 const after=(await pool.query('SELECT * FROM stock_movements ORDER BY id')).rows;
 assert.equal(fingerprint(after.map(row=>Object.fromEntries(Object.keys(movements[0]||{}).map(k=>[k,row[k]])))),fingerprint(movements),'Os movimentos anteriores foram alterados.');
 const admin=(await pool.query("SELECT u.id,u.modules FROM users u JOIN user_roles r ON r.user_id=u.id AND r.role='admin' WHERE u.email='admin@insp.test' AND u.active AND u.deleted_at IS NULL")).rows[0];
 assert(admin,'Conta administrativa local não encontrada.');
 const modules=[...new Set([...admin.modules,'procurement','processes'])];
 if(modules.length!==admin.modules.length)await transaction(async db=>{await db.query('UPDATE users SET modules=$1 WHERE id=$2',[modules,admin.id]);await db.query('DELETE FROM sessions WHERE user_id=$1',[admin.id]);await audit(db,admin.id,'enable_modules','users',admin.id,{added:modules.filter(m=>!admin.modules.includes(m)),reason:'Preparação local de Requisições e Expediente; não concede funções de tramitação ou acesso clínico.'});});
 console.log(JSON.stringify({local:true,migrationAlreadyApplied:Boolean(exists),backup,protectedTables:tables.length,movementsPreserved:movements.length,adminModules:modules,technicalFunctionsOnly:true}));
}finally{await pool.end();}
