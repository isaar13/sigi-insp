import {spawn} from 'node:child_process';
import {createReadStream,createWriteStream} from 'node:fs';
import {chmod,copyFile,cp,mkdtemp,mkdir,open,readFile,readdir,rm,stat,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {pipeline} from 'node:stream/promises';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const retentionWeeks=12;
const tags=['sigi-insp'];
const configFiles=['.env','compose.yaml','Dockerfile','package.json','package-lock.json','deploy/nginx.conf'];

function redacted(value,env){
 let result=value;
 for(const secret of [env.RESTIC_REPOSITORY,env.RESTIC_PASSWORD,env.RESTIC_PASSWORD_FILE,env.AWS_ACCESS_KEY_ID,env.AWS_SECRET_ACCESS_KEY,env.AWS_SESSION_TOKEN].filter(Boolean))result=result.replaceAll(secret,'[oculto]');
 return result;
}

export async function validateBackupConfig(env=process.env){
 const repository=env.RESTIC_REPOSITORY;
 if(!repository?.startsWith('s3:https://'))throw new Error('RESTIC_REPOSITORY deve indicar um destino S3 compatível por HTTPS.');
 let endpoint;
 try{endpoint=new URL(repository.slice(3));}catch{throw new Error('RESTIC_REPOSITORY não é um destino HTTPS válido.');}
 if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password||endpoint.search||endpoint.hash||endpoint.pathname.split('/').filter(Boolean).length<1)throw new Error('Destino S3 inválido; não inclua credenciais ou parâmetros na URL.');
 if(Object.hasOwn(env,'RESTIC_PASSWORD'))throw new Error('Use RESTIC_PASSWORD_FILE; não exponha a chave de cifra numa variável de ambiente.');
 const passwordFile=env.RESTIC_PASSWORD_FILE;
 if(!passwordFile||!path.isAbsolute(passwordFile))throw new Error('RESTIC_PASSWORD_FILE deve apontar para um ficheiro absoluto.');
 let info;
 try{info=await stat(passwordFile);}catch{throw new Error('O ficheiro de chave Restic não existe ou não pode ser lido.');}
 if(!info.isFile()||(info.mode&0o077)!==0||(typeof process.getuid==='function'&&info.uid!==process.getuid()))throw new Error('O ficheiro de chave Restic deve ser regular, pertencer ao utilizador do serviço e ter modo 0600.');
 if(info.size===0)throw new Error('O ficheiro de chave Restic está vazio.');
 return {repository,passwordFile};
}

function commandError(label,command,error,env){
 if(error?.code==='ENOENT')return new Error(`${label}: comando obrigatório não encontrado (${command}).`);
 return new Error(`${label}: ${redacted(error?.message||String(error),env)}`);
}

function run(command,args,{cwd=root,env=process.env,label=command}={}){
 return new Promise((resolve,reject)=>{
  const child=spawn(command,args,{cwd,env,stdio:['ignore','pipe','pipe']});
  const stdout=[],stderr=[];let stdoutSize=0,stderrSize=0;
  child.stdout.on('data',chunk=>{stdoutSize+=chunk.length;if(stdoutSize>8*1024*1024){child.kill();reject(new Error(`${label}: resposta excede o limite esperado.`));return;}stdout.push(chunk);});
  child.stderr.on('data',chunk=>{stderrSize+=chunk.length;if(stderrSize<256*1024)stderr.push(chunk);});
  child.on('error',error=>reject(commandError(label,command,error,env)));
  child.on('close',code=>{
   if(code!==0){const message=Buffer.concat(stderr).toString('utf8').trim();reject(new Error(`${label} falhou (código ${code??'desconhecido'}).${message?` ${redacted(message,env)}`:''}`));return;}
   resolve(Buffer.concat(stdout).toString('utf8'));
  });
 });
}

async function streamCommandToFile(command,args,destination,{cwd=root,env=process.env,label=command}={}){
 const child=spawn(command,args,{cwd,env,stdio:['ignore','pipe','pipe']});
 let stderr='';child.stderr.setEncoding('utf8');child.stderr.on('data',chunk=>{if(stderr.length<256*1024)stderr+=chunk;});
 const exit=new Promise((resolve,reject)=>{child.on('error',error=>reject(commandError(label,command,error,env)));child.on('close',code=>resolve(code));});
 try{
  await pipeline(child.stdout,createWriteStream(destination,{flags:'wx',mode:0o600}));
  const code=await exit;
  if(code!==0)throw new Error(`${label} falhou (código ${code??'desconhecido'}).${stderr.trim()?` ${redacted(stderr.trim(),env)}`:''}`);
 }catch(error){
  child.kill();
  await exit.catch(()=>{});
  throw error instanceof Error?error:commandError(label,command,error,env);
 }
}

async function streamFileToCommand(source,command,args,{cwd=root,env=process.env,label=command}={}){
 const child=spawn(command,args,{cwd,env,stdio:['pipe','ignore','pipe']});
 let stderr='';child.stderr.setEncoding('utf8');child.stderr.on('data',chunk=>{if(stderr.length<256*1024)stderr+=chunk;});
 const exit=new Promise((resolve,reject)=>{child.on('error',error=>reject(commandError(label,command,error,env)));child.on('close',code=>resolve(code));});
 try{
  await pipeline(createReadStream(source),child.stdin);
  const code=await exit;
  if(code!==0)throw new Error(`${label} falhou (código ${code??'desconhecido'}).${stderr.trim()?` ${redacted(stderr.trim(),env)}`:''}`);
 }catch(error){
  child.kill();
  await exit.catch(()=>{});
  throw error instanceof Error?error:commandError(label,command,error,env);
 }
}

async function restic(args,env=process.env){return run('restic',args,{env,label:'Restic'});}

async function projectConfiguration(stage){
 const destination=path.join(stage,'configuration');
 await mkdir(destination,{mode:0o700});
 for(const file of configFiles){
  const source=path.join(root,file);
  const details=await stat(source).catch(()=>null);
  if(!details?.isFile())throw new Error(`Ficheiro de configuração obrigatório em falta: ${file}.`);
  if(file==='.env'&&(details.mode&0o077)!==0)throw new Error('Proteja o ficheiro .env com permissões 0600 antes do backup.');
  const target=path.join(destination,file);
  await mkdir(path.dirname(target),{recursive:true,mode:0o700});
  await copyFile(source,target);
  await chmod(target,0o600);
 }
 const migrations=path.join(root,'packages/database/migrations');
 await cp(migrations,path.join(destination,'packages/database/migrations'),{recursive:true});
}

async function findPath(start,name,expectDirectory=false){
 for(const entry of await readdir(start,{withFileTypes:true})){
  const candidate=path.join(start,entry.name);
  if(entry.name===name&&(expectDirectory?entry.isDirectory():entry.isFile()))return candidate;
  if(entry.isDirectory()){const result=await findPath(candidate,name,expectDirectory);if(result)return result;}
 }
 return null;
}

async function latestSnapshot(env){
 let snapshots;
 try{snapshots=JSON.parse(await restic(['snapshots','--json','--tag',...tags],env));}catch(error){throw new Error(`Não foi possível consultar os snapshots Restic. ${error.message}`);}
 if(!Array.isArray(snapshots))throw new Error('Resposta de snapshots Restic inválida.');
 const latest=snapshots.filter(item=>typeof item.id==='string'&&typeof item.time==='string').sort((a,b)=>Date.parse(b.time)-Date.parse(a.time))[0];
 if(!latest)throw new Error('O repositório ainda não tem snapshots SIGI-INSP.');
 return latest;
}

async function verifyLatest(env){
 await restic(['check'],env);
 const snapshot=await latestSnapshot(env),restoreRoot=await mkdtemp(path.join(tmpdir(),'insp-restore-'));
 try{
  await chmod(restoreRoot,0o700);
  await restic(['restore',snapshot.id,'--target',restoreRoot],env);
  const dump=await findPath(restoreRoot,'database.dump');
  if(!dump)throw new Error('O snapshot não contém o dump da base.');
  const dumpHandle=await open(dump,'r'),header=Buffer.alloc(5);
  try{await dumpHandle.read(header,0,header.length,0);}finally{await dumpHandle.close();}
  if(header.toString()!=='PGDMP')throw new Error('O dump restaurado não tem formato PostgreSQL custom válido.');
  await streamFileToCommand(dump,'docker',['compose','exec','-T','db','pg_restore','--list'],{label:'Verificação do dump PostgreSQL'});
  if(!await findPath(restoreRoot,'uploads',true))throw new Error('O snapshot não contém o diretório de uploads.');
  if(!await findPath(restoreRoot,'.env'))throw new Error('O snapshot não contém a configuração protegida.');
  if(!await findPath(restoreRoot,'compose.yaml'))throw new Error('O snapshot não contém compose.yaml.');
  return snapshot.id.slice(0,12);
 }finally{
  await rm(restoreRoot,{recursive:true,force:true});
 }
}

export async function backupWeekly(env=process.env){
 await validateBackupConfig(env);
 await restic(['snapshots','--json','--tag',...tags],env);
 const stage=await mkdtemp(path.join(tmpdir(),'insp-backup-'));
 try{
  await chmod(stage,0o700);
  await streamCommandToFile('docker',['compose','exec','-T','db','pg_dump','-U','insp','-d','insp','-Fc'],path.join(stage,'database.dump'),{env,label:'Exportação PostgreSQL'});
  await run('docker',['compose','cp','app:/app/instance/uploads',path.join(stage,'uploads')],{cwd:root,env,label:'Cópia dos uploads'});
  await projectConfiguration(stage);
  const packageInfo=JSON.parse(await readFile(path.join(root,'package.json'),'utf8'));
  await writeFile(path.join(stage,'manifest.json'),JSON.stringify({format:1,created_at:new Date().toISOString(),application:packageInfo.name,version:packageInfo.version,retention_weeks:retentionWeeks},null,2),{flag:'wx',mode:0o600});
  await restic(['backup','--tag',...tags,'--tag','weekly','--quiet',stage],env);
  await restic(['forget','--tag',...tags,'--keep-weekly',String(retentionWeeks),'--prune'],env);
  const snapshot=await verifyLatest(env);
  console.log(`Backup semanal cifrado e verificado. Snapshot ${snapshot}; retenção: ${retentionWeeks} semanas.`);
 }finally{
  await rm(stage,{recursive:true,force:true});
 }
}

export async function verifyBackup(env=process.env){
 await validateBackupConfig(env);
 const snapshot=await verifyLatest(env);
 console.log(`Restauro de verificação concluído para o snapshot ${snapshot}; base de produção não alterada.`);
}

async function main(){
 const action=process.argv[2];
 if(action==='check-config'){
  await validateBackupConfig();
  console.log('Configuração S3/Restic válida; nenhum backup foi executado.');
  return;
 }
 if(action==='backup'){await backupWeekly();return;}
 if(action==='verify'){await verifyBackup();return;}
 throw new Error('Uso: node scripts/insp-backup.mjs {check-config|backup|verify}.');
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 main().catch(error=>{console.error(error.message);process.exitCode=1;});
}
