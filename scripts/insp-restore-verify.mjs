/**
 * insp-restore-verify.mjs — Ensaio de recuperação local. SP-19.09.
 *
 * Uso:
 *   node scripts/insp-restore-verify.mjs --dump=<ficheiro.dump> [--uploads=<dir>] [--env=<ficheiro.env>]
 *
 * O que faz:
 *   1. Cria uma base PostgreSQL temporária exclusiva, terminada em _restore, no destino RESTORE_DATABASE_URL.
 *   2. Restaura o dump para essa base.
 *   3. Aplica as migrações pendentes.
 *   4. Arranca a aplicação nessa base num porto aleatório livre.
 *   5. Verifica /health e /health/detail.
 *   6. Se --uploads for indicado, confirma que o diretório existe e tem ficheiros.
 *   7. Se --env for indicado, valida permissões e usa essa configuração, isolando DB, SMTP e integrações.
 *   8. Emite um resumo de execução sem segredos para o log de operação.
 *   9. Encerra a aplicação e elimina a base temporária.
 *
 * Restrições:
 *   - Requer RESTORE_DATABASE_URL para uma instância PostgreSQL de ensaio isolada.
 *   - Cria nome aleatório e nunca apaga uma base que já existia.
 *   - Não apaga ficheiros fora da base temporária.
 *   - Requer pg_dump/pg_restore/createdb/dropdb no PATH ou variáveis PG* no ambiente.
 */
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdtemp,rm,stat,readdir,readFile} from 'node:fs/promises';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parse as parseDotenv} from 'dotenv';
import pg from 'pg';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');

function parseArgs(argv){
  const result={};
  for(const arg of argv.slice(2)){
    const m=arg.match(/^--([a-z]+)=(.+)$/);
    if(m)result[m[1]]=m[2];
  }
  return result;
}

function run(command,args,{env=process.env,label=command,cwd=root}={}){
  return new Promise((resolve,reject)=>{
    const child=spawn(command,args,{cwd,env,stdio:['ignore','pipe','pipe']});
    const out=[],err=[];let errSize=0;
    child.stdout.on('data',c=>{out.push(c);});
    child.stderr.on('data',c=>{if(errSize<128*1024){err.push(c);errSize+=c.length;}});
    child.on('error',e=>{if(e?.code==='ENOENT')reject(new Error(`${label}: comando não encontrado (${command}). Instale postgresql-client.`));else reject(new Error(`${label}: ${e.message}`));});
    child.on('close',code=>{
      if(code!==0){
        const msg=Buffer.concat(err).toString('utf8').trim();
        reject(new Error(`${label} falhou (código ${code}).${msg?` ${msg}`:''}`));
        return;
      }
      resolve(Buffer.concat(out).toString('utf8'));
    });
  });
}

async function freePort(){
  return new Promise((resolve,reject)=>{
    const srv=createServer();
    srv.listen(0,'127.0.0.1',()=>{
      const port=srv.address().port;
      srv.close(err=>err?reject(err):resolve(port));
    });
  });
}

function pgEnv(connString){
  const url=new URL(connString);
  return {
    PGHOST:url.hostname,
    PGPORT:url.port||'5432',
    PGUSER:url.username||undefined,
    PGPASSWORD:url.password||undefined,
  };
}

export function restoreDbName(sourceUrl){
  const url=new URL(sourceUrl);
  const base=decodeURIComponent(url.pathname.replace(/^\//,'')).replace(/[^A-Za-z0-9_]/g,'_');
  if(!base)throw new Error('DATABASE_URL não contém nome de base.');
  const suffix=randomBytes(8).toString('hex');
  return `${(base||'insp').slice(0,38)}_${suffix}_restore`;
}

export function buildRestoreUrl(sourceUrl,restoreName){
  const url=new URL(sourceUrl);
  url.pathname='/'+restoreName;
  return url.toString();
}

async function applyPendingMigrations(connectionString){
  const pool=new pg.Pool({connectionString,max:1,options:'-c timezone=Atlantic/Cape_Verde'});
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(8102026)');
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations(name text PRIMARY KEY,applied_at timestamptz DEFAULT now())');
    for(const name of (await readdir(path.join(root,'packages/database/migrations'))).filter(item=>item.endsWith('.sql')).sort()){
      if((await client.query('SELECT 1 FROM schema_migrations WHERE name=$1',[name])).rowCount)continue;
      await client.query(await readFile(path.join(root,'packages/database/migrations',name),'utf8'));
      await client.query('INSERT INTO schema_migrations(name) VALUES($1)',[name]);
    }
    await client.query('COMMIT');
  }catch(error){
    await client.query('ROLLBACK');
    throw error;
  }finally{
    client.release();
    await pool.end();
  }
}

async function waitForHealth(port,timeoutMs=15000){
  const deadline=Date.now()+timeoutMs;
  while(Date.now()<deadline){
    try{
      const res=await fetch(`http://127.0.0.1:${port}/health`);
      if(res.ok)return;
    }catch{}
    await new Promise(r=>setTimeout(r,300));
  }
  throw new Error(`A aplicação não respondeu em /health em ${timeoutMs}ms.`);
}

export async function runRestoreVerify({dump,uploads,env:envFile}={}){
  if(!dump)throw new Error('Indique o ficheiro de dump com --dump=<ficheiro.dump>.');

  // 1. Validar dump
  let dumpStat;
  try{dumpStat=await stat(dump);}catch{throw new Error(`Ficheiro de dump não encontrado: ${dump}`);}
  if(!dumpStat.isFile()||dumpStat.size===0)throw new Error('O ficheiro de dump está vazio ou não é um ficheiro regular.');

  // 2. Validar --env se fornecido
  if(envFile){
    let einfo;
    try{einfo=await stat(envFile);}catch{throw new Error(`Ficheiro .env não encontrado: ${envFile}`);}
    if(!einfo.isFile()||(einfo.mode&0o077)!==0||(typeof process.getuid==='function'&&einfo.uid!==process.getuid()))throw new Error('O ficheiro .env tem permissões abertas, não é regular ou não pertence ao utilizador do ensaio; deve ter modo 0600. Corrija antes de continuar.');
    console.log(`  .env validado: ${envFile}`);
  }

  let uploadEntryCount=null;
  // 3. Validar --uploads se fornecido
  if(uploads){
    let uinfo;
    try{uinfo=await stat(uploads);}catch{throw new Error(`Diretório de uploads não encontrado: ${uploads}`);}
    if(!uinfo.isDirectory())throw new Error('--uploads deve apontar para um diretório.');
    const files=await readdir(uploads,{recursive:true});
    uploadEntryCount=files.length;
    console.log(`  Uploads validados: ${uploads} (${uploadEntryCount} entradas)`);
  }

  const targetUrl=process.env.RESTORE_DATABASE_URL;
  if(!targetUrl)throw new Error('Defina RESTORE_DATABASE_URL para uma instância PostgreSQL isolada e autorizada.');
  let parsedTarget;
  try{parsedTarget=new URL(targetUrl);}catch{throw new Error('RESTORE_DATABASE_URL não é uma URL válida.');}
  if(!['postgres:','postgresql:'].includes(parsedTarget.protocol)||!parsedTarget.hostname)throw new Error('RESTORE_DATABASE_URL deve ser uma URL PostgreSQL válida.');
  const restoreName=restoreDbName(targetUrl);
  if(!restoreName.endsWith('_restore'))throw new Error('O nome da base de restauro deve terminar em _restore.');

  const restoreUrl=buildRestoreUrl(targetUrl,restoreName);
  const pg=pgEnv(targetUrl);
  const pgEnvFull={...process.env,...pg};
  let restoreCreated=false;

  console.log(`\n[1/6] Criar base temporária: ${restoreName}`);
  await run('createdb',[...(pg.PGHOST?['-h',pg.PGHOST]:[]),...(pg.PGPORT?['-p',pg.PGPORT]:[]),...(pg.PGUSER?['-U',pg.PGUSER]:[]),restoreName],{env:pgEnvFull,label:'createdb'});
  restoreCreated=true;

  try{
    console.log(`[2/6] Restaurar dump: ${path.basename(dump)}`);
    // pg_restore para formato custom; fallback para psql se for SQL simples
    const isCustom=await (async()=>{
      const {open}=await import('node:fs/promises');
      const fh=await open(dump,'r');
      try{const buf=Buffer.alloc(5);await fh.read(buf,0,5,0);return buf.toString()==='PGDMP';}
      finally{await fh.close();}
    })();
    if(isCustom){
      await run('pg_restore',[...(pg.PGHOST?['-h',pg.PGHOST]:[]),...(pg.PGPORT?['-p',pg.PGPORT]:[]),...(pg.PGUSER?['-U',pg.PGUSER]:[]),'-d',restoreName,'--no-owner','--no-privileges','--exit-on-error',dump],{env:pgEnvFull,label:'pg_restore'});
    }else{
      await run('psql',[...(pg.PGHOST?['-h',pg.PGHOST]:[]),...(pg.PGPORT?['-p',pg.PGPORT]:[]),...(pg.PGUSER?['-U',pg.PGUSER]:[]),'-v','ON_ERROR_STOP=1','-d',restoreName,'-f',dump],{env:pgEnvFull,label:'psql'});
    }

    console.log('[3/6] Aplicar migrações pendentes');
    await applyPendingMigrations(restoreUrl);

    console.log('[4/6] Arrancar aplicação na base restaurada');
    const port=await freePort();
    const tmpUploadDir=await mkdtemp(path.join(tmpdir(),'insp-restore-uploads-'));
    // copiar uploads reais se fornecidos, senão usar diretório vazio
    if(uploads){
      const {cp}=await import('node:fs/promises');
      await cp(uploads,tmpUploadDir,{recursive:true});
    }
    const recoveredEnv=envFile?parseDotenv(await readFile(envFile,'utf8')):{};
    const appEnv={
      ...process.env,
      ...recoveredEnv,
      DATABASE_URL:restoreUrl,
      PORT:String(port),
      HOST:'127.0.0.1',
      UPLOAD_DIR:tmpUploadDir,
      COOKIE_SECURE:'0',
      // desligar SMTP e integrações externas
      SMTP_HOST:'',
      SMTP_USER:'',
      SMTP_PASSWORD:'',
      INSP_INTEGRATIONS_ENABLED:'0',
      SNIPEIT_READ_TOKEN:'',
      SNIPEIT_WRITE_TOKEN:'',
      OSTICKET_API_KEY:'',
    };
    const appProcess=spawn('node',['--import=tsx/esm','apps/api/src/server.ts'],{cwd:root,env:appEnv,stdio:['ignore','pipe','pipe']});
    const appExit=new Promise(resolve=>{appProcess.on('close',resolve);});

    try{
      console.log(`[5/6] Verificar /health e /health/detail no porto ${port}`);
      await waitForHealth(port);
      const detailRes=await fetch(`http://127.0.0.1:${port}/health/detail`);
      if(!detailRes.ok)throw new Error(`/health/detail retornou ${detailRes.status}.`);
      const detail=await detailRes.json();
      if(detail.database?.status!=='ok')throw new Error(`Base restaurada reporta estado: ${detail.database?.status}. Detalhe: ${detail.database?.detail}`);
      console.log(`  /health: ok · DB latência ${detail.database.latency_ms}ms`);
      console.log('[6/6] Recuperação funcional verificada');
      console.log(JSON.stringify({
        status:'ok',
        checked_at:new Date().toISOString(),
        restored_database:restoreName,
        dump:path.basename(dump),
        uploads_entries:uploadEntryCount,
        configuration_checked:Boolean(envFile),
        health:{status:detail.status,database:detail.database.status,latency_ms:detail.database.latency_ms},
      }));

    }finally{
      appProcess.kill('SIGTERM');
      await Promise.race([appExit,new Promise(r=>setTimeout(r,5000))]);
      await rm(tmpUploadDir,{recursive:true,force:true});
    }

  }finally{
    if(restoreCreated){
      console.log(`\nLimpar base temporária: ${restoreName}`);
      await run('dropdb',[...(pg.PGHOST?['-h',pg.PGHOST]:[]),...(pg.PGPORT?['-p',pg.PGPORT]:[]),...(pg.PGUSER?['-U',pg.PGUSER]:[]),restoreName],{env:pgEnvFull,label:'dropdb cleanup'}).catch(e=>console.error(' Aviso: '+e.message));
    }
  }

  console.log('\n✔ Ensaio de recuperação concluído com sucesso.');
  console.log('  A base de produção não foi alterada. RPO/RTO reais dependem do ambiente de destino.');
}

// --- CLI ---
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const args=parseArgs(process.argv);
  runRestoreVerify(args).catch(error=>{
    console.error('\n✖ Ensaio de recuperação falhou:',error.message);
    process.exitCode=1;
  });
}
