// Copia Transportes do piloto para insp_dev; nunca escreve no servidor.
// Sem --apply só guarda o instantâneo privado e apresenta o plano.
import 'dotenv/config';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile,chmod,open,unlink} from 'node:fs/promises';
import path from 'node:path';
import {pool,audit} from '../build/packages/database/index.js';
import {organizationNameKey as key} from '../build/packages/shared/organization.js';

const connection=new URL(process.env.DATABASE_URL);
assert(connection.pathname==='/insp_dev'&&['localhost','127.0.0.1'].includes(connection.hostname),'Destino permitido: apenas insp_dev local.');
const source='inspadmin@10.72.48.52',apply=process.argv.includes('--apply');
const tables=['vehicles','drivers','vehicle_documents','vehicle_blocks','maintenance_records','fuel_records','requests','assignments','trip_logs','request_events','files'];
const stamp=new Date().toISOString().replaceAll(':','-');
const digest=buffer=>createHash('sha256').update(buffer).digest('hex');
const exportCode=`
import pg from 'pg';import {readFile} from 'node:fs/promises';import path from 'node:path';
pg.types.setTypeParser(1082,value=>value);pg.types.setTypeParser(1700,value=>Number(value));
const db=new pg.Client({connectionString:process.env.DATABASE_URL});await db.connect();
try{await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');const result={};
for(const table of ${JSON.stringify(tables)})result[table]=(await db.query('SELECT * FROM '+table+' ORDER BY id')).rows;
result.users=(await db.query('SELECT id,name,email FROM users ORDER BY id')).rows;
result.departments=(await db.query('SELECT id,name FROM departments ORDER BY id')).rows;
result.uploads=[];for(const f of result.files){if(path.basename(f.stored_name)!==f.stored_name)throw Error('Nome de ficheiro inválido');const data=await readFile(path.join(process.env.UPLOAD_DIR||'/app/instance/uploads',f.stored_name));if(data.length!==Number(f.size))throw Error('Tamanho de ficheiro divergente');result.uploads.push({id:f.id,base64:data.toString('base64')});}
await db.query('COMMIT');process.stdout.write(JSON.stringify(result));}finally{await db.end();}
`;
let db;const createdFiles=[];
try{
 const raw=execFileSync('ssh',['-o','BatchMode=yes','-o','ConnectTimeout=8','-o','StrictHostKeyChecking=yes','-o','HostKeyAlias=10.72.48.198',source,'cd /home/inspadmin/insp-transporte-piloto && sh deploy/piloto.sh exec -T app node --input-type=module'],{input:exportCode,maxBuffer:64*1024*1024});
 const remote=JSON.parse(raw),sourceHash=digest(raw);
 await mkdir('instance/imports',{recursive:true,mode:0o700});await chmod('instance/imports',0o700);
 const snapshot=path.resolve(`instance/imports/transportes-servidor-${stamp}.json`);await writeFile(snapshot,raw,{mode:0o600,flag:'wx'});
 assert.deepEqual(remote.vehicles.filter(v=>!v.deleted_at).map(v=>v.plate).sort(),['ST-22-MA','ST-22-UT','ST-68-RF']);
 assert.deepEqual(remote.drivers.map(d=>key(d.name)).sort(),['Edmilson Lima','Helder Tavares','Wilson Vaz'].map(key).sort());
 const already=(await pool.query("SELECT id FROM audit_logs WHERE action='sync_transport_from_server' AND data->>'source_hash'=$1",[sourceHash])).rowCount;
 if(already){console.log(JSON.stringify({alreadyImported:true,snapshot,sourceHash}));process.exitCode=0;}
 else{
  const users=(await pool.query('SELECT * FROM users ORDER BY id')).rows;
  const admin=users.find(u=>u.email==='admin@insp.test'&&u.active&&!u.deleted_at);assert(admin,'Mantenha o administrador local.');
  const fakeNames={gestor:'Maria Andrade',gestor2:'Carlos Silva',ana:'Ana Tavares',joao:'João Correia',lucia:'Lúcia Monteiro',pedro:'Pedro Fernandes',sofia:'Sofia Lopes',rui:'Rui Santos',dina:'Dina Gomes'};
  const fakeUsers=users.filter(u=>{const alias=u.email.split('@')[0];return u.email===`${alias}@insp.test`&&fakeNames[alias]&&key(u.name)===key(fakeNames[alias])&&!u.deleted_at;});
  const demo=(await pool.query("SELECT r.* FROM requests r WHERE r.purpose='Missão institucional de demonstração' AND EXISTS(SELECT 1 FROM request_events e WHERE e.request_id=r.id AND e.reason='Dados fictícios de demonstração') ORDER BY id")).rows;
  const demoIds=demo.map(r=>r.id),fakeIds=fakeUsers.map(u=>u.id);
  const preservedRequests=(await pool.query('SELECT * FROM requests WHERE NOT(id=ANY($1::int[])) ORDER BY id',[demoIds])).rows;
  assert(!(await pool.query("SELECT 1 FROM requests WHERE NOT(id=ANY($1::int[])) AND user_id=ANY($2::int[]) AND (status IN('pending','in_progress') OR(status='approved' AND \"end\">now()))",[demoIds,fakeIds])).rowCount,'Há trabalho real pendente numa conta fictícia; reatribua-o primeiro.');
  assert(!(await pool.query("SELECT 1 FROM tasks WHERE status<>'done' AND (assignee_id=ANY($1::int[]) OR supervisor_id=ANY($1::int[]) OR board_id=ANY($1::int[]))",[fakeIds])).rowCount,'Há tarefas abertas numa conta fictícia; reatribua-as primeiro.');
  const demoVehicles=(await pool.query("SELECT * FROM vehicles WHERE plate=ANY($1::text[]) AND deleted_at IS NULL",[['ST-01-IN','ST-02-IN','ST-03-IN','ST-04-IN','ST-05-IN','ST-06-IN']])).rows;
  assert(!(await pool.query("SELECT 1 FROM assignments a JOIN requests r ON r.id=a.request_id WHERE a.vehicle_id=ANY($1::int[]) AND NOT(r.id=ANY($2::int[])) AND (r.status='in_progress' OR(r.status='approved' AND r.\"end\">now()))",[demoVehicles.map(v=>v.id),demoIds])).rowCount,'Uma viatura de demonstração está associada a uma viagem real por concluir.');
  const taskTables=['tasks','task_units','task_grants','task_events','task_comments','task_attachments'];
  const protectedData=Object.fromEntries(await Promise.all(taskTables.map(async t=>[t,(await pool.query(`SELECT * FROM ${t} ORDER BY id`)).rows])));
  const realUsers=users.filter(u=>!fakeIds.includes(u.id));
  const sourceUsers=new Map();for(const u of remote.users){const local=users.find(p=>p.email.toLowerCase()===u.email.toLowerCase());if(local)sourceUsers.set(u.id,local.id);}
  const mapUser=id=>{if(id==null)return null;assert(sourceUsers.has(id),'Falta a conta de um interveniente do histórico.');return sourceUsers.get(id);};
  const departments=(await pool.query('SELECT * FROM departments')).rows;
  const departmentMap=new Map(remote.departments.map(d=>{const target=departments.find(t=>key(t.name)===key(d.name));assert(target,'Departamento do histórico por associar.');return [d.id,target.id];}));
  console.log(JSON.stringify({apply,source,sourceHash,snapshot,sourceCounts:Object.fromEntries(tables.map(t=>[t,remote[t].length])),fakeUsers:fakeUsers.map(u=>u.email),demoRequests:demoIds,preservedLocalRequests:preservedRequests.map(r=>r.id),archiveDemoVehicles:demoVehicles.map(v=>v.plate)}));
  if(apply){
   const backupDir=path.resolve(`instance/backups/antes-sincronizacao-transportes-${stamp}`);await mkdir(backupDir,{recursive:true,mode:0o700});
   const backup=await open(path.join(backupDir,'database.dump'),'wx',0o600);
   try{execFileSync('/usr/lib/postgresql/16/bin/pg_dump',['--format=custom','--no-owner','--no-acl'],{env:{...process.env,PGHOST:connection.hostname,PGPORT:connection.port||'5432',PGUSER:decodeURIComponent(connection.username),PGPASSWORD:decodeURIComponent(connection.password),PGDATABASE:'insp_dev'},stdio:['ignore',backup.fd,'pipe']});}finally{await backup.close();}
   execFileSync('tar',['-czf',path.join(backupDir,'uploads.tar.gz'),'-C','instance','uploads']);await chmod(path.join(backupDir,'uploads.tar.gz'),0o600);
   db=await pool.connect();await db.query('BEGIN');await db.query('SELECT pg_advisory_xact_lock(8102031)');
   await db.query('LOCK TABLE users,requests,vehicles,drivers,files,task_grants IN SHARE ROW EXCLUSIVE MODE');
   // Só são retiradas simulações com finalidade e evento de origem exatos; dados reais ficam intactos.
   for(const table of ['request_events','trip_logs','assignments'])await db.query(`DELETE FROM ${table} WHERE request_id=ANY($1::int[])`,[demoIds]);
   await db.query('DELETE FROM requests WHERE id=ANY($1::int[])',[demoIds]);
   for(const r of demo)await audit(db,admin.id,'remove_confirmed_demo','requests',r.id,{before:r,backup:backupDir});
   for(const u of fakeUsers){
    const removed=(await db.query('DELETE FROM task_grants WHERE user_id=$1 RETURNING *',[u.id])).rows;
    for(const g of removed)await audit(db,admin.id,'revoke','task_grants',g.id,{...g,source:'remove_confirmed_demo'});
    await db.query('UPDATE users SET active=false,deleted_at=now() WHERE id=$1',[u.id]);
    await db.query('DELETE FROM sessions WHERE user_id=$1',[u.id]);await db.query('DELETE FROM password_reset_tokens WHERE user_id=$1',[u.id]);
    await db.query('UPDATE email_outbox SET failed_at=now() WHERE user_id=$1 AND sent_at IS NULL AND failed_at IS NULL',[u.id]);
    await audit(db,admin.id,'delete','users',u.id,{email:u.email,source:'remove_confirmed_demo',history_preserved:true});
   }
   // Não deixar custos e bloqueios de demonstração misturados com a frota real.
   await db.query("DELETE FROM maintenance_records WHERE vehicle_id=ANY($1::int[]) AND workshop='Oficina de demonstração' AND type='Revisão periódica'",[demoVehicles.map(v=>v.id)]);
   await db.query('DELETE FROM fuel_records WHERE vehicle_id=ANY($1::int[]) AND ((litres=35 AND amount=4900 AND odometer=44900) OR(litres=25 AND amount=3500 AND odometer=45000))',[demoVehicles.map(v=>v.id)]);
   await db.query("DELETE FROM vehicle_blocks WHERE vehicle_id=ANY($1::int[]) AND reason='Revisão de demonstração'",[demoVehicles.map(v=>v.id)]);
   for(const v of demoVehicles){await db.query("UPDATE vehicles SET status='inactive',deleted_at=now() WHERE id=$1",[v.id]);await audit(db,admin.id,'delete','vehicles',v.id,{plate:v.plate,source:'remove_confirmed_demo',history_preserved:true});}
   const maps=Object.fromEntries(tables.map(t=>[t,new Map()]));
   const insert=async(table,row)=>{const fields=Object.keys(row).filter(k=>k!=='id');assert(fields.every(k=>/^[a-z_]+$/.test(k)));const sql=`INSERT INTO ${table}(${fields.map(k=>'"'+k+'"').join(',')}) VALUES(${fields.map((_,i)=>'$'+(i+1)).join(',')}) RETURNING id`;const id=(await db.query(sql,fields.map(k=>row[k]))).rows[0].id;maps[table].set(row.id,id);return id;};
   for(const f of remote.files){
    const upload=remote.uploads.find(u=>u.id===f.id),buffer=Buffer.from(upload.base64,'base64');assert.equal(buffer.length,Number(f.size));
    const stored=`servidor-${f.id}-${digest(buffer)}`,target=path.resolve(process.env.UPLOAD_DIR||'instance/uploads',stored);
    try{const existing=await readFile(target);assert.equal(digest(existing),digest(buffer));}catch(e){if(e.code!=='ENOENT')throw e;await writeFile(target,buffer,{mode:0o600,flag:'wx'});createdFiles.push(target);}
    const existing=(await db.query('SELECT id FROM files WHERE stored_name=$1',[stored])).rows[0];
    if(existing)maps.files.set(f.id,existing.id);else await insert('files',{...f,stored_name:stored,uploaded_by:mapUser(f.uploaded_by)});
   }
   for(const v of remote.vehicles){assert(!(await db.query('SELECT 1 FROM vehicles WHERE plate=$1',[v.plate])).rowCount,'A matrícula real já existe no destino; reveja o cadastro antes de sobrescrever.');await insert('vehicles',{...v,photo_id:v.photo_id==null?null:maps.files.get(v.photo_id)});}
   for(const d of remote.drivers){
    const existing=(await db.query('SELECT * FROM drivers WHERE lower(name)=lower($1) FOR UPDATE',[d.name])).rows;assert(existing.length<=1,'Condutor duplicado no destino.');
    if(existing.length){const old=existing[0];assert(old.license_number===d.license_number||/^CV-INSP-[1-4]$/.test(old.license_number||''),'O condutor local já tem dados diferentes: reveja antes de substituir.');await db.query('UPDATE drivers SET name=$1,phone=$2,license_number=$3,license_expiry=$4,status=$5 WHERE id=$6',[d.name,d.phone,d.license_number,d.license_expiry,d.status,old.id]);maps.drivers.set(d.id,old.id);await audit(db,admin.id,'import','drivers',old.id,{source,source_id:d.id,previous:old});}
    else await insert('drivers',d);
   }
   // Condutores fictícios conhecidos e sem referências reais podem ser retirados.
   const oldDrivers=(await db.query("SELECT * FROM drivers WHERE license_number=ANY($1::text[])",[['CV-INSP-1','CV-INSP-2','CV-INSP-3','CV-INSP-4']])).rows;
   for(const d of oldDrivers){assert(['António Varela','José Mendes','Mário Pires','Paulo Semedo'].map(key).includes(key(d.name)),'Condutor local alterado: limpeza cancelada.');assert(!(await db.query('SELECT 1 FROM assignments WHERE driver_id=$1',[d.id])).rowCount,'Condutor fictício ainda referido num pedido real.');await db.query('DELETE FROM drivers WHERE id=$1',[d.id]);await audit(db,admin.id,'remove_confirmed_demo','drivers',d.id,{before:d,backup:backupDir});}
   for(const t of ['vehicle_documents','vehicle_blocks','maintenance_records','fuel_records','requests','assignments','trip_logs','request_events'])for(const original of remote[t]){
    const row={...original};
    for(const [field,table] of Object.entries({vehicle_id:'vehicles',preferred_vehicle_id:'vehicles',driver_id:'drivers',file_id:'files',block_id:'vehicle_blocks',request_id:'requests'}))if(row[field]!=null){assert(maps[table].has(row[field]),`Referência ${field} sem correspondência.`);row[field]=maps[table].get(row[field]);}
    for(const field of ['user_id','actor_id','completed_by'])if(row[field]!=null)row[field]=mapUser(row[field]);
    if(row.department_id!=null){assert(departmentMap.has(row.department_id));row.department_id=departmentMap.get(row.department_id);}
    await insert(t,row);
   }
   assert.deepEqual((await db.query('SELECT * FROM requests WHERE id=ANY($1::int[]) ORDER BY id',[preservedRequests.map(r=>r.id)])).rows,preservedRequests,'Pedido local real alterado.');
   assert.deepEqual((await db.query('SELECT * FROM users WHERE id=ANY($1::int[]) ORDER BY id',[realUsers.map(u=>u.id)])).rows,realUsers,'Conta real ou administrador alterado.');
   for(const t of taskTables){const expected=t==='task_grants'?protectedData[t].filter(g=>!fakeIds.includes(g.user_id)):protectedData[t];assert.deepEqual((await db.query(`SELECT * FROM ${t} ORDER BY id`)).rows,expected,`Dados de Tarefas alterados: ${t}`);}
   const visible=(await db.query('SELECT plate FROM vehicles WHERE deleted_at IS NULL ORDER BY plate')).rows.map(v=>v.plate);assert.deepEqual(visible,['ST-22-MA','ST-22-UT','ST-68-RF']);assert.equal((await db.query('SELECT count(*)::int n FROM drivers')).rows[0].n,3);
   const mappings=Object.fromEntries(Object.entries(maps).map(([t,m])=>[t,Object.fromEntries(m)]));
   await audit(db,admin.id,'sync_transport_from_server','system',null,{source,source_hash:sourceHash,snapshot,backup:backupDir,mappings,fake_users_removed:fakeIds,confirmed_demo_requests_removed:demoIds,preserved_local_requests:preservedRequests.map(r=>r.id)});
   await db.query('COMMIT');createdFiles.length=0;
   console.log(JSON.stringify({completed:true,vehicles:visible,drivers:3,usersRemoved:fakeUsers.length,localRequestsPreserved:preservedRequests.map(r=>r.id),serverRequestsCopied:remote.requests.length,backup:backupDir,snapshot,serverUnchanged:true}));
  }
 }
}catch(error){if(db)await db.query('ROLLBACK');for(const file of createdFiles)await unlink(file).catch(()=>{});throw error;}
finally{if(db)db.release();await pool.end();}
