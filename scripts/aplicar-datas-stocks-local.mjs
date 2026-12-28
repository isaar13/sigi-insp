import 'dotenv/config';
import assert from 'node:assert/strict';
import {mkdir,open,chmod} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {pool} from '../build/packages/database/index.js';
import {migrate} from '../build/packages/database/cli.js';
const url=new URL(process.env.DATABASE_URL);assert(url.pathname==='/insp_dev'&&['localhost','127.0.0.1'].includes(url.hostname),'Apenas insp_dev local.');
const fingerprint=rows=>createHash('sha256').update(JSON.stringify(rows)).digest('hex');
const tables=['vehicles','drivers','requests','assignments','trip_logs','files','users','user_roles','task_units','task_grants','tasks','task_events','task_comments','task_attachments','stock_items','stock_batches','stock_categories','stock_locations'];
try{
 if((await pool.query("SELECT 1 FROM schema_migrations WHERE name='012_stock_movement_dates.sql'")).rowCount)console.log('Migração das datas de movimento já aplicada.');
 else{
  const before=new Map();for(const table of tables)before.set(table,fingerprint((await pool.query(`SELECT * FROM ${table} ORDER BY 1,2`)).rows));
  const movements=(await pool.query('SELECT * FROM stock_movements ORDER BY id')).rows;
  const dir=`instance/backups/antes-datas-stocks-${new Date().toISOString().replaceAll(':','-')}`;await mkdir(dir,{recursive:true,mode:0o700});
  const file=await open(`${dir}/database.dump`,'wx',0o600);try{execFileSync('/usr/lib/postgresql/16/bin/pg_dump',['--format=custom','--no-owner','--no-acl'],{env:{...process.env,PGHOST:url.hostname,PGPORT:url.port||'5432',PGUSER:decodeURIComponent(url.username),PGPASSWORD:decodeURIComponent(url.password),PGDATABASE:'insp_dev'},stdio:['ignore',file.fd,'pipe']});}finally{await file.close();}
  execFileSync('tar',['-czf',`${dir}/uploads.tar.gz`,'-C','instance','uploads']);await chmod(`${dir}/uploads.tar.gz`,0o600);
  await migrate();
  for(const table of tables)assert.equal(fingerprint((await pool.query(`SELECT * FROM ${table} ORDER BY 1,2`)).rows),before.get(table),`Dados alterados: ${table}`);
  const afterMovements=(await pool.query('SELECT * FROM stock_movements ORDER BY id')).rows;
  assert.equal(fingerprint(afterMovements.map(({movement_date,...m})=>{assert.equal(movement_date,null);return m;})),fingerprint(movements));
  console.log(JSON.stringify({migration:'012_stock_movement_dates.sql',backup:dir,protectedTables:tables.length,movementsPreserved:movements.length}));
 }
}finally{await pool.end();}
