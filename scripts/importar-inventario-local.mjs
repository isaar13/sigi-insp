import 'dotenv/config';
import assert from 'node:assert/strict';
import {mkdir,open,writeFile,copyFile,chmod} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {readInventoryWorkbook} from './inventario-excel.mjs';

const source='/home/isaacr/Downloads/Atual Lista de inventário - INSP-2026.xlsx';
const expectedHash='816ed1e014c88d150dab2a91fcd878e725699d8b7ac64f296ae9e92d4607554b';
const marker='inventario-insp-2026-ana-barros-v1';
const fingerprint=rows=>createHash('sha256').update(JSON.stringify(rows)).digest('hex');
const protectedTables=['vehicles','drivers','requests','assignments','trip_logs','files','users','user_roles','departments','task_units','task_grants','tasks','task_events','task_comments','task_attachments'];

export async function importInventory(db,plan,actorId,movementDate){
 const {audit}=await import('../build/packages/database/index.js');
 const {stockItemSchema}=await import('../build/packages/shared/stocks.js');
 await db.query('SELECT pg_advisory_xact_lock(8102032)');
 const previous=(await db.query("SELECT id FROM audit_logs WHERE entity='stock_imports' AND data->>'marker'=$1",[marker])).rows[0];
 if(previous)return {alreadyImported:true,auditId:previous.id};
 const actor=(await db.query("SELECT id,email FROM users WHERE id=$1 AND active AND deleted_at IS NULL AND 'stocks'=ANY(modules) AND stock_role='manager' FOR SHARE",[actorId])).rows[0];
 assert(actor,'Conta gestora de Stocks indisponível.');
 assert.equal(actor.email.toLowerCase(),'ana.barros@insp.gov.cv','Conta diferente da indicada.');
 assert.equal((await db.query('SELECT 1 FROM stock_items WHERE code=ANY($1::text[])',[plan.records.map(r=>r.code)])).rowCount,0,'Existem códigos da importação sem marcador de conclusão; conferir antes de continuar.');
 const before=new Map();for(const table of protectedTables)before.set(table,fingerprint((await db.query(`SELECT * FROM ${table} ORDER BY 1,2`)).rows));
 const existing={};for(const table of ['stock_items','stock_batches','stock_locations','stock_movements','stock_categories'])existing[table]=(await db.query(`SELECT * FROM ${table} ORDER BY id`)).rows;
 const rootName='Inventário Excel 2026';
 assert.equal((await db.query('SELECT 1 FROM stock_locations WHERE parent_id IS NULL AND lower(name)=lower($1)',[rootName])).rowCount,0,'Já existe o grupo de locais da importação; conferir antes de continuar.');
 const root=(await db.query("INSERT INTO stock_locations(name,kind) VALUES($1,'other') RETURNING id",[rootName])).rows[0].id;
 await audit(db,actorId,'create','stock_locations',root,{name:rootName,marker,purpose:'Grupo de localizações transcritas do Excel; não identifica um novo armazém físico.'});
 const categories=new Map(existing.stock_categories.map(c=>[c.name,c.id])),locations=new Map(),imported=[];
 for(const record of plan.records){
  const input=stockItemSchema.parse({code:record.code,name:record.name,category_id:1,unit:record.unit,minimum:record.minimum,track_lots:false,expiry_required:false,notes:record.notes,active:record.active});
  if(!categories.has(record.category)){const id=(await db.query('INSERT INTO stock_categories(name) VALUES($1) RETURNING id',[record.category])).rows[0].id;categories.set(record.category,id);await audit(db,actorId,'create','stock_categories',id,{name:record.category,marker});}
  const id=(await db.query('INSERT INTO stock_items(code,name,category_id,unit,minimum,track_lots,expiry_required,notes,active) VALUES($1,$2,$3,$4,$5,false,false,$6,$7) RETURNING id',[input.code,input.name,categories.get(record.category),input.unit,input.minimum,input.notes,input.active])).rows[0].id;
  await audit(db,actorId,'create','stock_items',id,{marker,source:record.source,issue:record.issue,quantity_imported:record.quantity});
  let batchId=null,movementId=null,locationId=null;
  if(record.quantity>0){
   let locationName=record.location;
   if(locationName==='Localização por confirmar')locationName+=` — ${record.source.sheet}`;
   if(!locations.has(locationName)){const loc=(await db.query('INSERT INTO stock_locations(name,parent_id,kind) VALUES($1,$2,$3) RETURNING id',[locationName,root,/^Armário \d+$/.test(locationName)?'cabinet':locationName==='Copa'?'room':'other'])).rows[0].id;locations.set(locationName,loc);await audit(db,actorId,'create','stock_locations',loc,{marker,name:locationName,parent_id:root});}
   locationId=locations.get(locationName);
   batchId=(await db.query("INSERT INTO stock_batches(item_id,location_id,lot_number,expiry,quantity) VALUES($1,$2,'',$3,$4) RETURNING id",[id,locationId,record.expiry,record.quantity])).rows[0].id;
   const reason=`Saldo inicial importado do inventário Excel, folha «${record.source.sheet}», linha ${record.source.row}. Importação assistida atribuída à conta indicada; não representa uma nova entrega.`;
   movementId=(await db.query("INSERT INTO stock_movements(item_id,kind,quantity,destination_batch_id,reference,reason,actor_id,destination_location_path,movement_date) VALUES($1,'entry',$2,$3,$4,$5,$6,$7,$8) RETURNING id",[id,record.quantity,batchId,`INVENTARIO-2026:${record.source.sheet}:${record.source.row}`,reason,actorId,`${rootName} / ${locationName}`,movementDate])).rows[0].id;
   await audit(db,actorId,'create','stock_movements',movementId,{marker,kind:'entry',item_id:id,quantity:record.quantity,destination_batch_id:batchId,movement_date:movementDate,source:record.source});
  }
  imported.push({code:record.code,itemId:id,batchId,movementId,locationId,quantity:record.quantity,active:record.active});
 }
 // Conferência por material antes de confirmar a transação; não basta comparar o total.
 for(const row of imported){const q=(await db.query('SELECT coalesce(sum(quantity),0) quantity FROM stock_batches WHERE item_id=$1',[row.itemId])).rows[0].quantity;assert.equal(q,row.quantity??0,`Saldo divergente: ${row.code}`);}
 for(const table of protectedTables)assert.equal(fingerprint((await db.query(`SELECT * FROM ${table} ORDER BY 1,2`)).rows),before.get(table),`Alteração indevida em ${table}.`);
 for(const [table,rows] of Object.entries(existing)){const ids=rows.map(r=>r.id);const after=(await db.query(`SELECT * FROM ${table} WHERE id=ANY($1::int[]) ORDER BY id`,[ids])).rows;assert.equal(fingerprint(after),fingerprint(rows),`Registos anteriores alterados: ${table}.`);}
 const result={marker,sha256:plan.sha256,actorId,actorEmail:actor.email,movementDate,materials:imported.length,movements:imported.filter(r=>r.movementId).length,zero:imported.filter(r=>r.quantity===0).length,pending:imported.filter(r=>r.quantity===null).length,referenceRows:plan.references.length,locations:locations.size+1,protectedTables:protectedTables.length,imported};
 await audit(db,actorId,'import','stock_imports',root,{...result,summary:plan.summary});
 return result;
}

async function main(){
 const plan=await readInventoryWorkbook(source);assert.equal(plan.sha256,expectedHash,'O ficheiro mudou; rever o plano de importação.');
 const dir=`instance/imports/${marker}`;await mkdir(dir,{recursive:true,mode:0o700});
 await writeFile(`${dir}/plano.json`,JSON.stringify(plan,null,2),{mode:0o600});
 const overview={summary:plan.summary,materials:plan.records.length,withStock:plan.records.filter(r=>r.quantity>0).length,pending:plan.warnings.length,references:plan.references.length};
 if(!process.argv.includes('--apply')){console.log(JSON.stringify({preview:true,...overview,report:`${dir}/plano.json`}));return;}
 const url=new URL(process.env.DATABASE_URL);assert(url.pathname==='/insp_dev'&&['127.0.0.1','localhost'].includes(url.hostname),'Apenas a base local insp_dev é autorizada.');
 const {pool,transaction}=await import('../build/packages/database/index.js');
 try{
  const prior=(await pool.query("SELECT id FROM audit_logs WHERE entity='stock_imports' AND data->>'marker'=$1",[marker])).rows[0];if(prior){console.log(JSON.stringify({alreadyImported:true,auditId:prior.id}));return;}
  const actor=(await pool.query("SELECT id,name FROM users WHERE lower(email)='ana.barros@insp.gov.cv' AND active AND deleted_at IS NULL")).rows;assert.equal(actor.length,1,'É necessária uma única conta ativa de Ana Barros.');
  const backup=`instance/backups/antes-inventario-excel-${new Date().toISOString().replaceAll(':','-')}`;await mkdir(backup,{recursive:true,mode:0o700});
  const file=await open(`${backup}/database.dump`,'wx',0o600);try{execFileSync('/usr/lib/postgresql/16/bin/pg_dump',['--format=custom','--no-owner','--no-acl'],{env:{...process.env,PGHOST:url.hostname,PGPORT:url.port||'5432',PGUSER:decodeURIComponent(url.username),PGPASSWORD:decodeURIComponent(url.password),PGDATABASE:'insp_dev'},stdio:['ignore',file.fd,'pipe']});}finally{await file.close();}
  await copyFile(source,`${dir}/origem.xlsx`);await chmod(`${dir}/origem.xlsx`,0o600);
  // Data da incorporação, no fuso do Instituto; as aquisições originais ficam nas notas.
  const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Atlantic/Cape_Verde',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const result=await transaction(db=>importInventory(db,plan,actor[0].id,date));
  await writeFile(`${dir}/resultado.json`,JSON.stringify({backup,...result},null,2),{mode:0o600});
  const lines=['# Importação do inventário INSP 2026','',`Conta: ana.barros@insp.gov.cv. Data de incorporação: ${date}.`, '',`Materiais: ${result.materials}; entradas de saldo inicial: ${result.movements}; saldo zero confirmado: ${result.zero}; pendentes de confirmação (inativos, sem saldo): ${result.pending}.`, '', 'Os IEC de ambas as folhas são identificados separadamente pela edição. Os códigos X26 identificam folha e linha; os códigos originais, quando existentes, constam das observações. Os armários estão agrupados em «Inventário Excel 2026»; a localização ausente fica explicitamente por confirmar. Não foram inventados lotes, datas de compra, quantidades, serviços ou conversões de embalagem.', '', 'As folhas Farmácia HUAN, Em falta e Folha1 foram preservadas como referência no plano e na cópia original, sem somar novamente as suas quantidades ao stock.', '', '## Pendências', '',...plan.warnings.map(w=>`- ${w.code} — ${w.description} (${w.sheet}, linha ${w.row}): ${w.issue}`)];
  await writeFile(`${dir}/RELATORIO.md`,lines.join('\n')+'\n',{mode:0o600});
  console.log(JSON.stringify({...overview,applied:true,actor:actor[0],backup,result:{materials:result.materials,movements:result.movements,zero:result.zero,pending:result.pending,locations:result.locations},report:`${dir}/RELATORIO.md`}));
 }finally{await pool.end();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main();
