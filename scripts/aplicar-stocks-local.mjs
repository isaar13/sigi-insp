import 'dotenv/config';
import assert from 'node:assert/strict';
import {mkdir,open,chmod} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {pool} from '../build/packages/database/index.js';
import {migrate} from '../build/packages/database/cli.js';
const url=new URL(process.env.DATABASE_URL);assert(url.pathname==='/insp_dev'&&['localhost','127.0.0.1'].includes(url.hostname),'Apenas insp_dev local.');
const tables=['vehicles','drivers','requests','assignments','trip_logs','request_events','vehicle_documents','vehicle_blocks','maintenance_records','fuel_records','files','settings','departments','task_units','task_grants','tasks','task_events','task_comments','task_attachments','user_roles'];
const fingerprint=rows=>createHash('sha256').update(JSON.stringify(rows)).digest('hex');
try{
 if((await pool.query("SELECT 1 FROM schema_migrations WHERE name='010_stocks.sql'")).rowCount){console.log('Migração de Stocks já aplicada.');}
 else{
  const before=new Map();for(const table of tables)before.set(table,fingerprint((await pool.query(`SELECT * FROM ${table} ORDER BY 1,2`)).rows));
  const users=(await pool.query('SELECT * FROM users ORDER BY id')).rows;
  const dir=`instance/backups/antes-stocks-${new Date().toISOString().replaceAll(':','-')}`;await mkdir(dir,{recursive:true,mode:0o700});
  const file=await open(`${dir}/database.dump`,'wx',0o600);try{execFileSync('/usr/lib/postgresql/16/bin/pg_dump',['--format=custom','--no-owner','--no-acl'],{env:{...process.env,PGHOST:url.hostname,PGPORT:url.port||'5432',PGUSER:decodeURIComponent(url.username),PGPASSWORD:decodeURIComponent(url.password),PGDATABASE:'insp_dev'},stdio:['ignore',file.fd,'pipe']});}finally{await file.close();}
  execFileSync('tar',['-czf',`${dir}/uploads.tar.gz`,'-C','instance','uploads']);await chmod(`${dir}/uploads.tar.gz`,0o600);
  await migrate();
  for(const table of tables)assert.equal(fingerprint((await pool.query(`SELECT * FROM ${table} ORDER BY 1,2`)).rows),before.get(table),`Dados alterados: ${table}`);
  const after=(await pool.query('SELECT * FROM users ORDER BY id')).rows;assert.equal(after.length,users.length);
  for(const prior of users){const next=after.find(u=>u.id===prior.id),{stock_role,modules,...same}=next;const {modules:oldModules,...old}=prior;assert.equal(fingerprint(same),fingerprint(old),`Conta alterada: ${prior.id}`);assert.equal(stock_role,'viewer');assert(oldModules.every(m=>modules.includes(m)));assert(modules.length===oldModules.length||modules.length===oldModules.length+1);}
  console.log(JSON.stringify({migration:'010_stocks.sql',backup:dir,protectedTables:tables.length,usersPreserved:users.length,stocksItems:0}));
 }
}finally{await pool.end();}
