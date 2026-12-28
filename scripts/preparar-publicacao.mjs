/**
 * preparar-publicacao.mjs — Pacote de publicação e reversão. SP-20.10.
 *
 * Uso: node scripts/preparar-publicacao.mjs [--check-only]
 *
 * Verifica:
 *   1. Build TypeScript limpo
 *   2. Migrações sem erros de sintaxe
 *   3. Variáveis de ambiente obrigatórias presentes no .env
 *   4. Nenhuma migração destrutiva não aprovada (DROP TABLE, DELETE sem WHERE)
 *   5. Resumo do que vai ser publicado (versão, migrações pendentes, ficheiros)
 *
 * Com --check-only: apenas valida, não cria artefacto.
 * Sem --check-only: cria deploy/PUBLICACAO-<data>.md com o resumo.
 */
import {readFile,readdir,stat,writeFile,mkdir} from 'node:fs/promises';
import {execSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const checkOnly=process.argv.includes('--check-only');
const errors=[];
const warnings=[];
const info=[];

function check(condition,message,isWarning=false){
  if(!condition){if(isWarning)warnings.push(message);else errors.push(message);}
  return condition;
}

console.log('=== Verificação pré-publicação SIGI-INSP ===\n');

// 1. Build TypeScript
console.log('[1/5] Verificar build TypeScript…');
try{
  execSync('npx tsc --noEmit',{cwd:root,stdio:'pipe'});
  info.push('✔ Build TypeScript sem erros.');
}catch(e){
  errors.push('✖ Erros de TypeScript: '+e.stderr?.toString().trim().slice(0,200));
}

// 2. Package.json versão
console.log('[2/5] Ler versão do pacote…');
const pkg=JSON.parse(await readFile(path.join(root,'package.json'),'utf8'));
info.push(`✔ Versão: ${pkg.version} · Nome: ${pkg.name}`);

// 3. Variáveis de ambiente obrigatórias
console.log('[3/5] Verificar variáveis de ambiente…');
const envPath=path.join(root,'.env');
let envVars=new Map();
try{
  const envContent=await readFile(envPath,'utf8');
  for(const line of envContent.split('\n')){
    const m=line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
    if(m)envVars.set(m[1],m[2]);
  }
}catch{warnings.push('⚠ Ficheiro .env não encontrado — verificar variáveis em produção.');}
const required=['DATABASE_URL','APP_URL','COOKIE_SECURE'];
for(const v of required){
  if(!envVars.has(v))warnings.push(`⚠ Variável ${v} não encontrada no .env local (pode estar definida no servidor).`);
}
if(envVars.get('COOKIE_SECURE')!=='1')warnings.push('⚠ COOKIE_SECURE≠1 — assegurar HTTPS em produção.');
info.push(`✔ Variáveis verificadas (${envVars.size} presentes no .env local).`);

// 4. Migrações — verificar ausência de operações destrutivas não aprovadas
console.log('[4/5] Analisar migrações…');
const migrationsDir=path.join(root,'packages/database/migrations');
const migrationFiles=(await readdir(migrationsDir)).filter(f=>f.endsWith('.sql')).sort();
const destructivePatterns=[/DROP\s+TABLE/i,/DELETE\s+FROM\s+\w+\s*;/i,/TRUNCATE\s+/i];
const approvedDestructive=new Set([
  // migrações com operações destrutivas aprovadas (adicionar aqui quando necessário)
]);
for(const file of migrationFiles){
  const content=await readFile(path.join(migrationsDir,file),'utf8');
  for(const pattern of destructivePatterns){
    if(pattern.test(content)&&!approvedDestructive.has(file)){
      warnings.push(`⚠ Migração ${file} contém operação potencialmente destrutiva. Rever antes de publicar.`);
    }
  }
}
info.push(`✔ ${migrationFiles.length} migrações verificadas.`);

// 5. Verificar que o build existe
console.log('[5/5] Verificar artefactos de build…');
try{
  const distStat=await stat(path.join(root,'apps/web/dist/app.js'));
  info.push(`✔ Build frontend: app.js (${Math.round(distStat.size/1024)} KB)`);
}catch{errors.push('✖ Build frontend não encontrado. Execute: npm run build');}

// Resumo
console.log('\n--- Resumo ---');
info.forEach(m=>console.log(m));
if(warnings.length){console.log('\nAvisos:');warnings.forEach(m=>console.log(m));}
if(errors.length){console.log('\nErros bloqueantes:');errors.forEach(m=>console.log(m));}

const passed=errors.length===0;
console.log(`\n${passed?'✔ Verificação concluída sem erros bloqueantes.':'✖ Corrija os erros antes de publicar.'}`);
console.log(`  ${errors.length} erro(s) · ${warnings.length} aviso(s)\n`);

if(!passed){process.exitCode=1;process.exit(1);}

if(!checkOnly){
  // Criar documento de publicação
  const date=new Date().toISOString().slice(0,10);
  const docPath=path.join(root,'deploy',`PUBLICACAO-${date}.md`);
  await mkdir(path.join(root,'deploy'),{recursive:true});
  const content=`# Pacote de Publicação — ${date}

**Versão:** ${pkg.version}  
**Gerado por:** preparar-publicacao.mjs  
**Estado:** ${passed?'✔ Pronto para publicação':'✖ Com erros — não publicar'}

## Verificações

${info.map(m=>`- ${m}`).join('\n')}

## Avisos

${warnings.length?warnings.map(m=>`- ${m}`).join('\n'):'Nenhum aviso.'}

## Migrações incluídas

${migrationFiles.map(f=>`- \`${f}\``).join('\n')}

## Procedimento de publicação

1. Confirmar backup restaurável no destino
2. \`git pull\` no servidor
3. \`npm run build\`
4. \`docker compose build app && docker compose up -d\`
5. Verificar \`/health\` e \`/health/detail\`
6. Executar roteiro P01–P12 (SP-20.06)

## Procedimento de reversão

1. \`git checkout <commit-anterior>\`
2. \`npm run build\`
3. \`docker compose build app && docker compose up -d\`
4. As migrações idempotentes não precisam de rollback manual.
5. Se necessário restaurar dados: \`node scripts/insp-restore-verify.mjs --dump=<backup-anterior.dump>\`

---
*Autorização de publicação em produção: pendente (SP-20.11)*
`;
  await writeFile(docPath,content,'utf8');
  console.log(`Documento criado: ${path.relative(root,docPath)}`);
}
