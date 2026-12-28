import 'dotenv/config';
import pg from 'pg';
import {mkdir,readFile,readdir,stat,writeFile} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';

const run=promisify(execFile);
const allowed=['024_institutional_workspaces.sql','025_procurement_origin_unit.sql','026_procurement_grant_lifecycle.sql','027_institutional_membership_lifecycle.sql','028_institutional_area_records.sql','029_institutional_record_version.sql','030_stock_location_grants.sql','031_stock_access_mode.sql'];
const quote=value=>'"'+value.replaceAll('"','""')+'"';
const migrationDirectory=path.resolve('packages/database/migrations');
async function pending(client){
 const applied=new Set((await client.query('SELECT name FROM schema_migrations')).rows.map(row=>row.name));
 return(await readdir(migrationDirectory)).filter(name=>name.endsWith('.sql')&&!applied.has(name)).sort();
}
async function fingerprints(client,columns){
 const result={};
 for(const [table,fields] of Object.entries(columns)){
  const row=(await client.query(`SELECT count(*)::text count,md5(coalesce(string_agg(row_to_json(t)::text,E'\n' ORDER BY row_to_json(t)::text),'')) checksum FROM (SELECT ${fields.map(quote).join(',')} FROM public.${quote(table)}) t`)).rows[0];
  result[table]=row;
 }
 return result;
}
async function applyAndVerify(client,names){
 await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
 try{
  await client.query('SELECT pg_advisory_xact_lock(8102026)');
  if(JSON.stringify(await pending(client))!==JSON.stringify(names))throw Error('As migrações pendentes mudaram. A atualização foi interrompida.');
  const columns={};
  const rows=(await client.query("SELECT c.table_name,c.column_name FROM information_schema.columns c JOIN information_schema.tables t ON t.table_schema=c.table_schema AND t.table_name=c.table_name WHERE c.table_schema='public' AND t.table_type='BASE TABLE' AND c.table_name<>'schema_migrations' ORDER BY c.table_name,c.ordinal_position")).rows;
  for(const row of rows)(columns[row.table_name]??=[]).push(row.column_name);
  const before=await fingerprints(client,columns);
  for(const name of names){
   await client.query(await readFile(path.join(migrationDirectory,name),'utf8'));
   await client.query('INSERT INTO schema_migrations(name) VALUES($1)',[name]);
  }
  const after=await fingerprints(client,columns);
  if(JSON.stringify(before)!==JSON.stringify(after))throw Error('A verificação dos dados anteriores falhou; as alterações serão revertidas.');
  await client.query('COMMIT');
  return {tables_checked:Object.keys(columns).length,rows_preserved:Object.values(before).reduce((sum,row)=>sum+Number(row.count),0),migrations:names};
 }catch(error){await client.query('ROLLBACK');throw error;}
}
async function main(){
 const source=new URL(process.env.DATABASE_URL||'');
 if(source.hostname!=='127.0.0.1'||source.port!=='55432'||source.pathname!=='/insp_dev')throw Error('Este procedimento destina-se exclusivamente à base local insp_dev em 127.0.0.1:55432.');
 const client=new pg.Client({connectionString:source.href,connectionTimeoutMillis:5000});
 await client.connect();
 let rehearsalName=null,rehearsal=null,rehearsalCreated=false;
 try{
  const names=await pending(client);
  if(!names.length){console.log('As migrações da base local já estão atualizadas.');return;}
  if(names.some(name=>!allowed.includes(name)))throw Error('Existem migrações pendentes fora de 024/025/026/027/028/029/030/031; requerem diagnóstico próprio.');
  const version=String(Math.floor(Number((await client.query('SHOW server_version_num')).rows[0].server_version_num)/10000));
  const binary=name=>`/usr/lib/postgresql/${version}/bin/${name}`;
  const stamp=new Date().toISOString().replace(/[:.]/g,'-');
  const directory=path.resolve('instance/backups',`estrutura-institucional-${stamp}`);
  await mkdir(directory,{recursive:true,mode:0o700});
  const archive=path.join(directory,'insp_dev.dump');
  const env={...process.env,PGHOST:source.hostname,PGPORT:source.port,PGDATABASE:source.pathname.slice(1),...(source.username?{PGUSER:decodeURIComponent(source.username)}:{}),...(source.password?{PGPASSWORD:decodeURIComponent(source.password)}:{})};
  await run(binary('pg_dump'),['--format=custom','--file',archive],{env,timeout:120000});
  if(!(await stat(archive)).size)throw Error('O backup ficou vazio. Não serão aplicadas migrações.');
  await run(binary('pg_restore'),['--list',archive],{env,timeout:30000});
  console.log('Backup criado:',archive);
  rehearsalName=`insp_institutional_rehearsal_${Date.now()}_test`;
  await client.query(`CREATE DATABASE ${quote(rehearsalName)}`);rehearsalCreated=true;
  await run(binary('pg_restore'),['--exit-on-error','--no-owner','--no-privileges','--dbname',rehearsalName,archive],{env,timeout:120000});
  const rehearsalUrl=new URL(source);rehearsalUrl.pathname='/'+rehearsalName;
  rehearsal=new pg.Client({connectionString:rehearsalUrl.href});await rehearsal.connect();
  const rehearsalResult=await applyAndVerify(rehearsal,names);
  console.log('Restauro e ensaio aprovados:',JSON.stringify(rehearsalResult));
  await rehearsal.end();rehearsal=null;
  const localResult=await applyAndVerify(client,names);
  await writeFile(path.join(directory,'verification.json'),JSON.stringify({completed_at:new Date().toISOString(),rehearsal:rehearsalResult,local:localResult},null,2)+'\n',{mode:0o600});
  console.log('Base local atualizada; dados anteriores preservados:',JSON.stringify(localResult));
 }finally{
  if(rehearsal)await rehearsal.end().catch(()=>{});
  if(rehearsalCreated){
   // Apenas a base temporária criada por este processo é removida.
   await client.query(`DROP DATABASE IF EXISTS ${quote(rehearsalName)}`).catch(()=>console.error('A base temporária de ensaio ficou disponível para inspeção.'));
  }
  await client.end();
 }
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
