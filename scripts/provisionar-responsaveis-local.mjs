// npm run build; node scripts/provisionar-responsaveis-local.mjs instance/access/responsaveis.json --apply
// Sem --apply, apresenta apenas o plano. Só permite a base de desenvolvimento local.
import 'dotenv/config';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdir,readFile,writeFile,open,chmod} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {pool} from '../build/packages/database/index.js';
import {inspServices,inspBoard,organizationNameKey} from '../build/packages/shared/organization.js';
import {verifyPassword} from '../build/apps/api/src/security.js';
import {buildApp} from '../build/apps/api/src/server.js';

const connection=new URL(process.env.DATABASE_URL);
assert(['127.0.0.1','localhost'].includes(connection.hostname)&&connection.pathname==='/insp_dev','Este script só permite a base local insp_dev.');
const manifest=process.argv[2];assert(manifest&&!manifest.startsWith('--'),'Indique o ficheiro JSON com os nomes e e-mails confirmados.');
const apply=process.argv.includes('--apply'),stamp=new Date().toISOString().replaceAll(':','-');
let app;
const cookies=new Map();let csrf='';
async function send(method,url,body){
 const response=await app.inject({method,url,headers:{cookie:[...cookies].map(([k,v])=>`${k}=${v}`).join(';'),'x-csrf-token':csrf},...(body===undefined?{}:{payload:body})});
 for(const c of response.cookies){if(c.maxAge===0)cookies.delete(c.name);else cookies.set(c.name,c.value);}
 assert.equal(response.statusCode,200,`${method} ${url}: ${response.body}`);
 const result=response.json();if(url==='/api/state')csrf=result.csrf;return result;
}
try{
 const input=JSON.parse(await readFile(manifest,'utf8'));assert(Array.isArray(input)&&input.length,'O manifesto deve conter uma lista.');
 const units=(await pool.query('SELECT * FROM task_units')).rows;
 const users=(await pool.query('SELECT * FROM users ORDER BY id')).rows;
 const roles=(await pool.query('SELECT * FROM user_roles')).rows;
 const grants=(await pool.query('SELECT * FROM task_grants')).rows;
 const seen=new Set(),emails=new Set();
 const plan=input.map(entry=>{
  const key=organizationNameKey(entry.name),service=inspServices.find(s=>s.head&&organizationNameKey(s.head)===key),board=inspBoard.find(b=>organizationNameKey(b.name)===key);
  assert(service||board,`Nome não identificado na lista de responsáveis: ${entry.name}`);
  const name=entry.display_name||entry.name,email=String(entry.email).trim().toLowerCase();
  assert(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'E-mail inválido.');assert(!seen.has(key)&&!emails.has(email),'Responsável ou e-mail repetido.');seen.add(key);emails.add(email);
  const unit=service?units.find(u=>u.parent_id===null&&organizationNameKey(u.name)===organizationNameKey(service.name)):null;
  assert(!service||(unit?.active&&unit.department_id),'Carregue primeiro a estrutura institucional e os departamentos.');
  const matches=users.filter(u=>u.email.toLowerCase()===email||organizationNameKey(u.name)===key||organizationNameKey(u.name)===organizationNameKey(name));
  assert(matches.length<=1,`Contas duplicadas ou e-mail de outra conta: ${name}`);
  const user=matches[0];assert(!user||(user.active&&!user.deleted_at),'Uma conta inativa exige revisão do administrador.');
  assert(!user||user.email.toLowerCase()===email,'Já existe uma conta com este nome e outro e-mail. Reveja-a antes de continuar.');
  assert(!user||[key,organizationNameKey(name)].includes(organizationNameKey(user.name)),'Este e-mail já pertence a outro utilizador.');
  const profile=board?'board':'service_manager',department_id=unit?.department_id??null;
  const assigned=user?grants.filter(g=>g.user_id===user.id):[];
  const correct=user&&user.department_id===department_id&&user.modules.includes('tasks')&&assigned.length===1&&assigned[0].role===profile&&assigned[0].unit_id===(board?null:unit.id);
  return {name,email,profile,department_id,service:unit?.name||'Conselho Diretivo',user,action:correct?'preservar':user?'associar':'criar'};
 });
 console.log(JSON.stringify({apply,plan:plan.map(({name,email,profile,service,action})=>({name,email,profile,service,action}))},null,2));
 if(apply&&plan.some(p=>p.action!=='preservar')){
  const admin=users.find(u=>u.email===process.env.SEED_ADMIN_EMAIL||u.email==='admin@insp.test');
  assert(admin?.active&&!admin.deleted_at&&!admin.must_change_password&&admin.modules.includes('tasks')&&roles.some(r=>r.user_id===admin.id&&r.role==='admin'),'Administrador local não disponível.');
  assert(await verifyPassword(process.env.LOCAL_ADMIN_PASSWORD||process.env.SEED_PASSWORD||'',admin.password_hash),'Configure LOCAL_ADMIN_PASSWORD com a palavra-passe atual do administrador.');
  const protectedTables=['vehicles','drivers','requests','tasks','assignments','maintenance_records','fuel_records','files','departments','task_units','email_outbox'];
  const counts=async()=>Object.fromEntries(await Promise.all(protectedTables.map(async t=>[t,(await pool.query(`SELECT count(*)::int n FROM ${t}`)).rows[0].n])));
  const before=await counts();
  await mkdir('instance/backups',{recursive:true,mode:0o700});await chmod('instance/backups',0o700);
  const backup=path.resolve(`instance/backups/antes-responsaveis-${stamp}.dump`),fd=await open(backup,'wx',0o600);
  try{const dump=spawnSync('/usr/lib/postgresql/16/bin/pg_dump',['--format=custom','--no-owner','--no-acl'],{env:{...process.env,PGHOST:connection.hostname,PGPORT:connection.port||'5432',PGUSER:decodeURIComponent(connection.username),PGPASSWORD:decodeURIComponent(connection.password),PGDATABASE:'insp_dev'},stdio:['ignore',fd.fd,'pipe']});assert.equal(dump.status,0,'Não foi possível criar a cópia de segurança.');}finally{await fd.close();}
  await mkdir('instance/access',{recursive:true,mode:0o700});await chmod('instance/access',0o700);
  const credentialFile=path.resolve(`instance/access/responsaveis-${stamp}.json`);
  const credentials=plan.filter(p=>p.action==='criar').map(p=>({name:p.name,email:p.email,profile:p.profile,service:p.service,password:`INSP-${randomBytes(15).toString('base64url')}!`,status:'por criar',must_change_password:true}));
  await writeFile(credentialFile,JSON.stringify(credentials,null,2)+'\n',{mode:0o600,flag:'wx'});
  app=await buildApp();await send('GET','/api/state');await send('POST','/api/auth/login',{email:admin.email,password:process.env.LOCAL_ADMIN_PASSWORD||process.env.SEED_PASSWORD});await send('GET','/api/state');
  try{
   for(const p of plan){
    if(p.action==='preservar')continue;
    const record=credentials.find(c=>c.email===p.email);
    const body={name:p.name,email:p.email,department_id:p.department_id,task_profile:p.profile,modules:p.user?[...new Set([...p.user.modules,'tasks'])]:['tasks'],roles:p.user?roles.filter(r=>r.user_id===p.user.id).map(r=>r.role):['employee'],...(p.user?{active:true}:{password:record.password})};
    await send(p.user?'PATCH':'POST',p.user?`/api/users/${p.user.id}`:'/api/users',body);
    if(record){record.status='criada';await writeFile(credentialFile,JSON.stringify(credentials,null,2)+'\n',{mode:0o600});}
   }
   assert.deepEqual(await counts(),before,'Verifique a cópia de segurança: os dados operacionais sofreram alterações inesperadas.');
   const state=await send('GET','/api/state');
   for(const p of plan){const u=state.users.find(u=>u.email===p.email);assert(u&&u.task_profile===p.profile&&u.department_id===p.department_id&&u.modules.includes('tasks'));if(!p.user)assert(u.must_change_password);}
   console.log(JSON.stringify({created:credentials.length,associated:plan.filter(p=>p.action==='associar').length,preserved:plan.filter(p=>p.action==='preservar').length,backup,credentialFile,operationalDataPreserved:true}));
  }finally{await send('POST','/api/auth/logout',{});}
 }
}finally{if(app)await app.close();await pool.end();}
