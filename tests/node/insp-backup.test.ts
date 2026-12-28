import assert from 'node:assert/strict';
import {mkdtemp,writeFile,chmod,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {test} from 'node:test';

const root=process.cwd();

async function checkConfig(repository:string,mode=0o600){
 const directory=await mkdtemp(path.join(tmpdir(),'insp-backup-test-'));
 try{
  const passwordFile=path.join(directory,'restic-password');
  await writeFile(passwordFile,'test-only-secret',{mode:0o600});await chmod(passwordFile,mode);
  const env:NodeJS.ProcessEnv={...process.env,RESTIC_REPOSITORY:repository,RESTIC_PASSWORD_FILE:passwordFile};
  delete env.RESTIC_PASSWORD;
  const result=spawnSync(process.execPath,['scripts/insp-backup.mjs','check-config'],{cwd:root,encoding:'utf8',env});
  return {result,passwordFile};
 }finally{await rm(directory,{recursive:true,force:true});}
}

test('backup exige repositório S3 por HTTPS e chave local protegida',async()=>{
 const valid=await checkConfig('s3:https://objects.example.test/bucket/insp');
 assert.equal(valid.result.status,0,valid.result.stderr);
 assert.match(valid.result.stdout,/Configuração S3\/Restic válida/);
 for(const repository of ['file:///tmp/backup','s3:http://objects.example.test/bucket/insp','s3:https://user:password@objects.example.test/bucket/insp']){
  const invalid=await checkConfig(repository);
  assert.notEqual(invalid.result.status,0);
  assert.ok(!invalid.result.stderr.includes('test-only-secret'));
  assert.ok(!invalid.result.stderr.includes('password@'));
 }
});

test('backup recusa chave de cifra com permissões para grupo ou outros',async()=>{
 const invalid=await checkConfig('s3:https://objects.example.test/bucket/insp',0o644);
 assert.notEqual(invalid.result.status,0);
 assert.match(invalid.result.stderr,/modo 0600/);
});
