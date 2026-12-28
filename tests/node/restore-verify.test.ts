import 'dotenv/config';
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile,chmod,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';

// importar apenas as partes testáveis sem executar o ensaio completo
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore — script .mjs sem declarações de tipo
const {runRestoreVerify,restoreDbName}=await import('../../scripts/insp-restore-verify.mjs') as {
  runRestoreVerify:(args:Record<string,string|undefined>)=>Promise<void>;
  restoreDbName:(url:string)=>string;
};

let workDir='';
before(async()=>{workDir=await mkdtemp(path.join(tmpdir(),'insp-rv-test-'));});
after(async()=>{if(workDir)await rm(workDir,{recursive:true,force:true});});

const makeDump=async(name='test.dump',content='PGDMP_fake_content')=>{
  const p=path.join(workDir,name);
  await writeFile(p,content);
  return p;
};

test('rejeita sem argumento --dump',async()=>{
  await assert.rejects(()=>runRestoreVerify({}),/dump/i);
});

test('rejeita dump inexistente',async()=>{
  await assert.rejects(
    ()=>runRestoreVerify({dump:path.join(workDir,'nao-existe.dump')}),
    /não encontrado/i,
  );
});

test('rejeita dump vazio',async()=>{
  const p=path.join(workDir,'empty.dump');
  await writeFile(p,'');
  await assert.rejects(()=>runRestoreVerify({dump:p}),/vazio/i);
});

test('rejeita .env com permissões abertas',async()=>{
  const dumpPath=await makeDump();
  const envPath=path.join(workDir,'open.env');
  await writeFile(envPath,'DATABASE_URL=postgres://test');
  await chmod(envPath,0o644); // permissões abertas
  await assert.rejects(
    ()=>runRestoreVerify({dump:dumpPath,env:envPath}),
    /permissões abertas/i,
  );
});

test('rejeita --uploads que não é diretório',async()=>{
  const dumpPath=await makeDump();
  const notDir=path.join(workDir,'not-a-dir.txt');
  await writeFile(notDir,'x');
  await assert.rejects(
    ()=>runRestoreVerify({dump:dumpPath,uploads:notDir}),
    /diretório/i,
  );
});

test('rejeita --uploads inexistente',async()=>{
  const dumpPath=await makeDump();
  await assert.rejects(
    ()=>runRestoreVerify({dump:dumpPath,uploads:path.join(workDir,'nao-existe-dir')}),
    /não encontrado/i,
  );
});

test('exige base de destino de restauro explicitamente isolada',async()=>{
  const dumpPath=await makeDump('valid.dump','PGDMP_something');
  const original=process.env.RESTORE_DATABASE_URL;
  process.env.RESTORE_DATABASE_URL='postgres://user@host/';
  try{
    await assert.rejects(()=>runRestoreVerify({dump:dumpPath}),/base/i);
  }finally{
    if(original!==undefined)process.env.RESTORE_DATABASE_URL=original;
    else delete process.env.RESTORE_DATABASE_URL;
  }
});

test('gera um nome exclusivo de restauro sem ultrapassar o limite PostgreSQL',()=>{
  const first=restoreDbName('postgres://user@host/insp_dev');
  const second=restoreDbName('postgres://user@host/insp_dev');
  assert.match(first,/^[A-Za-z0-9_]+_restore$/);
  assert.equal(first.length<=63,true);
  assert.notEqual(first,second);
});

test('valida uploads com diretório existente',async()=>{
  const dumpPath=await makeDump();
  const uploadsDir=path.join(workDir,'uploads');
  await mkdir(uploadsDir);
  await writeFile(path.join(uploadsDir,'file1.pdf'),'fake-pdf-content');
  const original=process.env.RESTORE_DATABASE_URL;
  process.env.RESTORE_DATABASE_URL='postgres://user@host/';
  try{
    const err=await runRestoreVerify({dump:dumpPath,uploads:uploadsDir}).catch((e:Error)=>e);
    assert.ok(err instanceof Error,'deve interromper antes de contactar qualquer PostgreSQL');
    assert.ok(!/diretório|uploads não encontrado/i.test(err.message),'erro não deve ser sobre uploads');
  }finally{
    if(original!==undefined)process.env.RESTORE_DATABASE_URL=original;
    else delete process.env.RESTORE_DATABASE_URL;
  }
});
