import type {FastifyInstance,FastifyRequest} from 'fastify';
import {z} from 'zod';
import {createLetterheadPdf} from './pdf-letterhead.js';
import {readFile} from 'node:fs/promises';
import {pool,transaction,audit,type DB} from '../../../packages/database/index.js';
import {stockItemSchema,stockLocationSchema,stockMovementSchema,stockMovementNoteSchema,stockKinds,stockLocationAncestors,stockLocationPath,stockLocationScope,stockLocationActive,stockLocationGrantSchema} from '../../../packages/shared/stocks.js';
import {stockScope,maskStockMovement} from './stock-access.js';
import {requireModule,requireRoles,requireUser,fail} from './security.js';

const idOf=(r:FastifyRequest)=>z.coerce.number().int().positive().parse((r.params as {id:string}).id);
async function managerLock(db:DB,r:FastifyRequest){
 const actor=requireModule(r,'stocks');
 if(!(await db.query("SELECT id FROM users WHERE id=$1 AND active AND deleted_at IS NULL AND NOT must_change_password AND 'stocks'=ANY(modules) FOR SHARE",[actor.id])).rowCount)fail(403,'As suas permissões de Stocks foram alteradas. Entre novamente.');
 if(!(await stockScope(db,actor)).canManage)fail(403,'Esta operação exige gestão de Stocks no local.');
 return actor;
}
const movementSelect=`SELECT m.*,coalesce(m.movement_date,(m.created_at AT TIME ZONE 'Atlantic/Cape_Verde')::date) movement_date,(m.movement_date IS NULL) date_from_registration,i.code,i.name item,i.unit,coalesce(m.source_location_path,s.name) source_location,coalesce(m.destination_location_path,d.name) destination_location,sb.location_id source_location_id,db.location_id destination_location_id,coalesce(sb.lot_number,db.lot_number,'') lot_number,coalesce(sb.expiry,db.expiry) expiry,u.name actor FROM stock_movements m JOIN stock_items i ON i.id=m.item_id JOIN users u ON u.id=m.actor_id LEFT JOIN stock_batches sb ON sb.id=m.source_batch_id LEFT JOIN stock_batches db ON db.id=m.destination_batch_id LEFT JOIN stock_locations s ON s.id=sb.location_id LEFT JOIN stock_locations d ON d.id=db.location_id`;
async function saveLocation(db:DB,actorId:number,id:number|null,input:z.infer<typeof stockLocationSchema>){
 const locations=(await db.query('SELECT * FROM stock_locations ORDER BY id')).rows;
 const old=id?(await db.query('SELECT * FROM stock_locations WHERE id=$1 FOR UPDATE',[id])).rows[0]:null;
 if(id&&!old)fail(404,'Localização inexistente.');
 const body={...input,parent_id:input.parent_id===undefined?old?.parent_id??null:input.parent_id,kind:input.kind??old?.kind??'location'};
 if(body.parent_id!==null){
  if(!locations.some(l=>l.id===body.parent_id))fail(400,'O local superior não existe.');
  if(id&&stockLocationScope(locations,id).has(body.parent_id))fail(400,'Um local não pode ficar dentro de si próprio nem de um dos seus sublocais.');
  if(body.active&&!stockLocationActive(locations,body.parent_id))fail(409,'Escolha um local superior ativo antes de ativar esta localização.');
  const parentDepartment=stockLocationAncestors(locations,body.parent_id).reverse().find(l=>l.department_id!==null)?.department_id??null;
  if(body.department_id!==null&&body.department_id!==parentDepartment)fail(400,'O sublocal herda o serviço do local superior. Altere a associação no local principal.');
  body.department_id=null;
 }
 if(id&&!body.active&&(await db.query('SELECT 1 FROM stock_batches WHERE location_id=ANY($1::int[]) AND quantity>0 LIMIT 1',[[...stockLocationScope(locations,id)]])).rowCount)fail(409,'Transfira ou esgote o stock deste local e dos seus sublocais antes de o inativar.');
 if((await db.query('SELECT 1 FROM stock_locations WHERE id<>coalesce($1,0) AND parent_id IS NOT DISTINCT FROM $2::int AND lower(btrim(name))=lower(btrim($3))',[id,body.parent_id,body.name])).rowCount)fail(409,'Já existe um local com esse nome dentro do mesmo local superior.');
 const fields=Object.keys(body);
 if(id)await db.query(`UPDATE stock_locations SET ${fields.map((k,i)=>`"${k}"=$${i+1}`).join(',')} WHERE id=$${fields.length+1}`,[...Object.values(body),id]);
 else id=(await db.query(`INSERT INTO stock_locations(${fields.map(k=>'"'+k+'"').join(',')}) VALUES(${fields.map((_,i)=>'$'+(i+1)).join(',')}) RETURNING id`,Object.values(body))).rows[0].id;
 await audit(db,actorId,old?'update':'create','stock_locations',id,{before:old,after:body});
 return {id,message:body.parent_id===null?'Local de armazenamento guardado.':'Sublocalização guardada.'};
}
async function workspace(r:FastifyRequest,allMovements=false){
 const actor=requireModule(r,'stocks');
 // Um único instantâneo evita apresentar saldos e histórico de momentos diferentes.
 return transaction(async db=>{await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
 const scope=await stockScope(db,actor);
 const categories=(await db.query('SELECT * FROM stock_categories ORDER BY name')).rows;
 const rawLocations=(await db.query('SELECT l.*,d.name department FROM stock_locations l LEFT JOIN departments d ON d.id=l.department_id ORDER BY l.name')).rows;
 const locations=rawLocations.map(l=>{const chain=stockLocationAncestors(rawLocations,l.id),department=[...chain].reverse().find(p=>p.department_id!==null)?.department??null;return {...l,department,path:stockLocationPath(rawLocations,l.id),depth:chain.length-1,effective_active:stockLocationActive(rawLocations,l.id),can_manage:scope.canManage&&(!scope.restricted||scope.manageLocationIds!.includes(l.id))};}).filter(l=>!scope.restricted||scope.locationIds!.includes(l.id)).sort((a,b)=>a.path.localeCompare(b.path,'pt'));
 const items=(await db.query(`SELECT i.*,c.name category,coalesce(sum(b.quantity),0) quantity,coalesce(sum(b.quantity) FILTER(WHERE b.expiry IS NULL OR b.expiry>=CURRENT_DATE),0) usable_quantity,coalesce(sum(b.quantity) FILTER(WHERE b.expiry<CURRENT_DATE),0) expired_quantity FROM stock_items i JOIN stock_categories c ON c.id=i.category_id LEFT JOIN stock_batches b ON b.item_id=i.id AND ($1::int[] IS NULL OR b.location_id=ANY($1)) GROUP BY i.id,c.name ORDER BY i.name`,[scope.locationIds])).rows;
 const batches=(await db.query('SELECT b.*,l.name location FROM stock_batches b JOIN stock_locations l ON l.id=b.location_id ORDER BY b.expiry NULLS LAST,l.name,b.id')).rows.map(b=>({...b,location:stockLocationPath(rawLocations,b.location_id)})).filter(b=>!scope.restricted||scope.locationIds!.includes(b.location_id));
 const scopedItemIds=new Set(batches.map(b=>b.item_id));
 const visibleItems=scope.restricted?items.filter(i=>scopedItemIds.has(i.id)):items;
 const movements=(await db.query(`${movementSelect}
  WHERE ($1::int[] IS NULL OR sb.location_id=ANY($1) OR db.location_id=ANY($1))
  ORDER BY coalesce(m.movement_date,(m.created_at AT TIME ZONE 'Atlantic/Cape_Verde')::date) DESC,m.created_at DESC,m.id DESC ${allMovements?'':'LIMIT 300'}`,[scope.locationIds])).rows.map(m=>maskStockMovement(scope,m));
 const today=(await db.query('SELECT CURRENT_DATE today')).rows[0].today;
 const canWriteoff=actor.roles.includes('admin')||Boolean((await db.query('SELECT can_writeoff_stock FROM users WHERE id=$1',[actor.id])).rows[0]?.can_writeoff_stock);
 return {categories:scope.restricted?categories.filter(c=>visibleItems.some(i=>i.category_id===c.id)):categories,locations,items:visibleItems,batches,movements,today,can_manage_catalog:scope.canManageCatalog,can_writeoff:canWriteoff,scope:{restricted:scope.restricted,can_manage:scope.canManage}};
 });
}

export async function stockRoutes(app:FastifyInstance){
 app.get('/api/stocks/location-grants',async r=>{
  requireRoles(r,'admin');
  return transaction(async db=>{
   await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
   const grants=(await db.query(`SELECT g.*,u.name person,l.name location,
    CASE WHEN g.revoked_at IS NOT NULL THEN 'revoked'
     WHEN g.valid_until<CURRENT_DATE THEN 'expired'
     WHEN g.valid_from>CURRENT_DATE THEN 'scheduled'
     ELSE 'active' END state
    FROM stock_location_grants g JOIN users u ON u.id=g.user_id JOIN stock_locations l ON l.id=g.location_id ORDER BY g.id DESC`)).rows;
   const accounts=(await db.query(`SELECT id,name,stock_role,stock_access_mode mode,stock_access_version version
    FROM users WHERE active AND deleted_at IS NULL AND 'stocks'=ANY(modules) ORDER BY name`)).rows;
   const raw=(await db.query('SELECT * FROM stock_locations ORDER BY name')).rows;
   const locations=raw.map(l=>({id:l.id,path:stockLocationPath(raw,l.id),effective_active:stockLocationActive(raw,l.id)}));
   return {grants,accounts,locations};
  });
 });
 app.patch('/api/stocks/location-access/:id',async r=>{
  const actor=requireRoles(r,'admin'),id=idOf(r);
  const body=z.object({mode:z.enum(['legacy','scoped']),reason:z.string().trim().min(10).max(1000),expected_version:z.number().int().positive()}).strict().parse(r.body);
  await transaction(async db=>{
   const before=(await db.query("SELECT id,stock_access_mode,stock_access_version FROM users WHERE id=$1 AND active AND deleted_at IS NULL AND 'stocks'=ANY(modules) FOR UPDATE",[id])).rows[0];
   if(!before)fail(404,'Conta de Stocks inexistente.');
   if(before.stock_access_version!==body.expected_version)fail(409,'O acesso da conta foi alterado entretanto. Atualize a configuração.');
   if(before.stock_access_mode===body.mode)fail(409,'A conta já utiliza este modo de acesso.');
   const after=(await db.query('UPDATE users SET stock_access_mode=$2,stock_access_version=stock_access_version+1 WHERE id=$1 RETURNING id,stock_access_mode,stock_access_version',[id,body.mode])).rows[0];
   await audit(db,actor.id,'change_scope','stock_access',id,{before,after,reason:body.reason});
  });
  return {message:'Modo de acesso de Stocks atualizado. Os vínculos existentes foram preservados.'};
 });
 app.post('/api/stocks/location-grants',async r=>{
  const actor=requireRoles(r,'admin'),body=stockLocationGrantSchema.parse(r.body);
  await transaction(async db=>{
   await db.query('SELECT pg_advisory_xact_lock_shared(8102032)');
   const before=(await db.query("SELECT id,stock_access_mode,stock_access_version FROM users WHERE id=$1 AND active AND deleted_at IS NULL AND 'stocks'=ANY(modules) FOR UPDATE",[body.user_id])).rows[0];
   if(!before)fail(400,'Escolha uma conta ativa com o módulo Stocks.');
   const locations=(await db.query('SELECT * FROM stock_locations')).rows;
   if(!stockLocationActive(locations,body.location_id))fail(400,'Escolha um local ativo, incluindo os seus superiores.');
   const today=(await db.query('SELECT CURRENT_DATE today')).rows[0].today;
   if(body.valid_until&&body.valid_until<(body.valid_from||today))fail(400,'A data final deve ser igual ou posterior à inicial.');
   const row=(await db.query(`INSERT INTO stock_location_grants(user_id,location_id,role,justification,valid_from,valid_until,created_by)
    VALUES($1,$2,$3,$4,coalesce($5,CURRENT_DATE),$6,$7) RETURNING id`,
    [body.user_id,body.location_id,body.role,body.justification,body.valid_from,body.valid_until,actor.id])).rows[0];
   const after=(await db.query("UPDATE users SET stock_access_mode='scoped',stock_access_version=stock_access_version+1 WHERE id=$1 RETURNING id,stock_access_mode,stock_access_version",[body.user_id])).rows[0];
   await audit(db,actor.id,'grant','stock_location_grants',row.id,{...body,created_by:actor.id});
   await audit(db,actor.id,'change_scope','stock_access',body.user_id,{before,after,reason:body.justification});
  });
  return {message:'Acesso por locais ativado e atribuição registada. O acesso global deixou de se aplicar a esta conta.'};
 });
 app.delete('/api/stocks/location-grants/:id',async r=>{
  const actor=requireRoles(r,'admin'),id=idOf(r);
  const body=z.object({reason:z.string().trim().min(10).max(1000),expected_version:z.number().int().positive()}).strict().parse(r.body);
  await transaction(async db=>{
   const subject=(await db.query('SELECT user_id FROM stock_location_grants WHERE id=$1',[id])).rows[0];
   if(!subject)fail(404,'Atribuição inexistente.');
   await db.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[subject.user_id]);
   const before=(await db.query('SELECT * FROM stock_location_grants WHERE id=$1 FOR UPDATE',[id])).rows[0];
   if(before.revoked_at)fail(409,'Atribuição já revogada.');
   if(before.version!==body.expected_version)fail(409,'A atribuição foi alterada entretanto.');
   await db.query('UPDATE stock_location_grants SET revoked_by=$1,revoked_at=now(),revocation_reason=$2,version=version+1 WHERE id=$3',[actor.id,body.reason,id]);
   await db.query('UPDATE users SET stock_access_version=stock_access_version+1 WHERE id=$1',[subject.user_id]);
   await audit(db,actor.id,'revoke','stock_location_grants',id,{before,reason:body.reason});
  });
  return {message:'Acesso ao local revogado. O modo por locais foi preservado.'};
 });
 app.get('/api/stocks/workspace',async r=>{const actor=requireModule(r,'stocks');const w=await workspace(r);return {...w,can_manage:w.scope.can_manage};});
 app.get('/api/stocks/movements/:id/receipt.pdf',async(r,reply)=>{
  const actor=requireModule(r,'stocks'),id=idOf(r);
  const movement=await transaction(async db=>{
   await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
   const scope=await stockScope(db,actor);
   const row=(await db.query(`SELECT m.id,m.quantity,m.reason,m.reference,m.recipient,m.recipient_department,m.created_at,coalesce(m.movement_date,(m.created_at AT TIME ZONE 'Atlantic/Cape_Verde')::date) movement_date,sb.location_id source_location_id,i.code,i.name item,i.unit,coalesce(sb.lot_number,'') lot_number,sb.expiry,coalesce(m.source_location_path,l.name) source_location,u.name actor FROM stock_movements m JOIN stock_items i ON i.id=m.item_id JOIN users u ON u.id=m.actor_id LEFT JOIN stock_batches sb ON sb.id=m.source_batch_id LEFT JOIN stock_locations l ON l.id=sb.location_id WHERE m.id=$1 AND m.kind='exit'`,[id])).rows[0];
   if(!row||(scope.restricted&&!scope.locationIds!.includes(row.source_location_id)))fail(404,'Comprovativo de saída inexistente ou fora do seu âmbito.');
   return row;
  });
  const {doc,margin,finish}=createLetterheadPdf({
   serviceSubtitle:'Serviços de Gestão Administrativo, Financeiro e Patrimonial',
   margin:50,
  });
  const date=(value:string)=>value?.slice(0,10).split('-').reverse().join('/')||'Não indicada';
  const quantity=new Intl.NumberFormat('pt-CV',{maximumFractionDigits:3}).format(Number(movement.quantity));
  const contentWidth=doc.page.width-margin*2;
  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(12.5).text(`COMPROVATIVO DE ENTREGA · MOV-${String(movement.id).padStart(6,'0')}`,margin,doc.y,{width:contentWidth,align:'center',underline:true});
  doc.moveDown(1.2);
  doc.font('Helvetica').fontSize(10).text(`Data da entrega: ${date(movement.movement_date)}`);
  doc.text(`Registado em: ${new Intl.DateTimeFormat('pt-PT',{timeZone:'Atlantic/Cape_Verde',dateStyle:'short',timeStyle:'short'}).format(new Date(movement.created_at))}`);
  doc.moveDown().font('Helvetica-Bold').fontSize(11).text('Identificação da entrega');
  doc.moveDown(.3).font('Helvetica').fontSize(10).text(`Material: ${movement.item}`).text(`Código: ${movement.code}`).text(`Quantidade entregue: ${quantity} ${movement.unit}`).text(`Local de origem: ${movement.source_location||'Não indicado'}`).text(`Lote: ${movement.lot_number||'Não aplicável'}`).text(`Validade: ${movement.expiry?date(movement.expiry):'Não aplicável'}`);
  doc.moveDown().font('Helvetica-Bold').fontSize(11).text('Destinatário');
  doc.moveDown(.3).font('Helvetica').fontSize(10).text(`Nome: ${movement.recipient||'Não indicado'}`).text(`Serviço / unidade: ${movement.recipient_department||'Não indicado'}`);
  doc.moveDown().font('Helvetica-Bold').fontSize(11).text('Justificação');
  doc.moveDown(.3).font('Helvetica').fontSize(10).text(movement.reason);
  if(movement.reference)doc.moveDown(.3).text(`Referência: ${movement.reference}`);
  doc.moveDown().fontSize(9).fillColor('#475569').text('Declaro que recebi o material e a quantidade acima discriminados.');
  doc.moveDown(3);
  const signatureY=doc.y,signatureWidth=210;
  doc.moveTo(50,signatureY).lineTo(50+signatureWidth,signatureY).strokeColor('#64748b').stroke();
  doc.moveTo(335,signatureY).lineTo(335+signatureWidth,signatureY).strokeColor('#64748b').stroke();
  doc.fontSize(9).fillColor('#334155').text('Assinatura de quem recebe',50,signatureY+7,{width:signatureWidth,align:'center'});
  doc.text('Assinatura de quem entrega',335,signatureY+7,{width:signatureWidth,align:'center'});
  doc.fontSize(8).fillColor('#64748b').text(`Entregue por: ${movement.actor}`,50,signatureY+23,{width:signatureWidth,align:'center'});
  doc.text(`Recebido por: ${movement.recipient||'Não indicado'}`,335,signatureY+23,{width:signatureWidth,align:'center'});
  reply.type('application/pdf').header('Content-Disposition',`inline; filename="comprovativo-saida-MOV-${String(movement.id).padStart(6,'0')}.pdf"`);
  return reply.send(await finish());
 });
 app.post('/api/stocks/categories',async r=>{const body=z.object({name:z.string().trim().min(2).max(80)}).parse(r.body);return transaction(async db=>{const actor=await managerLock(db,r);const scope=await stockScope(db,actor);if(scope.restricted)fail(403,'Esta operação não está autorizada fora dos locais atribuídos.');const row=(await db.query('INSERT INTO stock_categories(name) VALUES($1) RETURNING id',[body.name])).rows[0];await audit(db,actor.id,'create','stock_categories',row.id,body);return {...row,message:'Categoria criada.'};});});
 for(const entity of ['items','locations'] as const)for(const method of ['POST','PATCH'] as const){
  app.route({method,url:`/api/stocks/${entity}${method==='PATCH'?'/:id':''}`,handler:async r=>{
   const body=entity==='items'?stockItemSchema.parse(r.body):stockLocationSchema.parse(r.body);
   return transaction(async db=>{if(entity==='locations')await db.query('SELECT pg_advisory_xact_lock(8102032)');const actor=await managerLock(db,r);const scope=await stockScope(db,actor);if(scope.restricted)fail(403,'Esta operação não está autorizada fora dos locais atribuídos.');const table=`stock_${entity}`;let id=method==='PATCH'?idOf(r):null;
    if(entity==='locations')return saveLocation(db,actor.id,id,stockLocationSchema.parse(r.body));
    if(id){const old=(await db.query(`SELECT * FROM ${table} WHERE id=$1 FOR UPDATE`,[id])).rows[0];if(!old)fail(404,'Registo inexistente.');
     if(!body.active&&(await db.query(`SELECT 1 FROM stock_batches WHERE ${entity==='items'?'item_id':'location_id'}=$1 AND quantity>0 LIMIT 1`,[id])).rowCount)fail(409,'Esgote ou transfira o stock antes de inativar este registo.');
     if(entity==='items'){const item=body as z.infer<typeof stockItemSchema>;if((old.unit!==item.unit||old.track_lots!==item.track_lots||old.expiry_required!==item.expiry_required)&&(await db.query('SELECT 1 FROM stock_movements WHERE item_id=$1 LIMIT 1',[id])).rowCount)fail(409,'A unidade e as regras de lote/validade não podem mudar depois de existirem movimentos. Crie outro material para regras diferentes.');}
     const fields=Object.keys(body);await db.query(`UPDATE ${table} SET ${fields.map((k,i)=>`"${k}"=$${i+1}`).join(',')} WHERE id=$${fields.length+1}`,[...Object.values(body),id]);await audit(db,actor.id,'update',table,id,{before:old,after:body});
    }else{const fields=Object.keys(body);id=(await db.query(`INSERT INTO ${table}(${fields.map(k=>'"'+k+'"').join(',')}) VALUES(${fields.map((_,i)=>'$'+(i+1)).join(',')}) RETURNING id`,Object.values(body))).rows[0].id;await audit(db,actor.id,'create',table,id,body);}
    return {id,message:entity==='items'?'Material guardado.':'Local de armazenamento guardado.'};
   });
  }});
 }
 /** GET /api/stocks/movements/by-requisition/:id — movimentos ligados a uma requisição */
 app.get('/api/stocks/movements/by-requisition/:id',async r=>{
  const actor=requireModule(r,'stocks');
  const reqId=z.coerce.number().int().positive().parse((r.params as {id:string}).id);
  const rows=(await pool.query(
   `SELECT m.id,m.kind,m.quantity,m.reason,m.reference,m.recipient,m.movement_date,m.created_at,
           i.code,i.name item,i.unit,
           u.name actor,
           sl.name source_location,dl.name dest_location
    FROM stock_movements m
    JOIN stock_items i ON i.id=m.item_id
    JOIN users u ON u.id=m.actor_id
    LEFT JOIN stock_batches sb ON sb.id=m.source_batch_id
    LEFT JOIN stock_locations sl ON sl.id=sb.location_id
    LEFT JOIN stock_batches db2 ON db2.id=m.destination_batch_id
    LEFT JOIN stock_locations dl ON dl.id=db2.location_id
    WHERE m.origin_requisition_id=$1
    ORDER BY m.created_at DESC`,
   [reqId],
  )).rows;
  return {requisition_id:reqId,movements:rows};
 });
 app.post('/api/stocks/movements',async r=>{
  const body=stockMovementSchema.parse(r.body),note=stockMovementNoteSchema.parse(r.body);
  return transaction(async db=>{
   await db.query('SELECT pg_advisory_xact_lock_shared(8102032)');const actor=await managerLock(db,r);const scope=await stockScope(db,actor);
   const initial=body.kind==='entry'?null:(await db.query('SELECT item_id FROM stock_batches WHERE id=$1',[body.batch_id])).rows[0];
   if(body.kind!=='entry'&&!initial)fail(404,'Lote ou saldo inexistente.');
   const itemId=body.kind==='entry'?body.item_id:initial.item_id;
   // O bloqueio por material serializa consumos e transferências, evitando saldos negativos e deadlocks entre locais.
   const item=(await db.query('SELECT * FROM stock_items WHERE id=$1 FOR UPDATE',[itemId])).rows[0];if(!item?.active)fail(409,'O material está inativo ou não existe.');
   const source=body.kind==='entry'?null:(await db.query('SELECT * FROM stock_batches WHERE id=$1 FOR UPDATE',[body.batch_id])).rows[0];
   const locationIds=[source?.location_id,...('location_id' in body?[body.location_id]:[])].filter((id):id is number=>id!==undefined);
   const locations=(await db.query('SELECT * FROM stock_locations ORDER BY id')).rows;
   if(locationIds.some(id=>!stockLocationActive(locations,id)))fail(409,'Escolha localizações ativas, incluindo todos os locais superiores.');
   if(scope.restricted&&locationIds.some(id=>!scope.manageLocationIds!.includes(id)))fail(403,'Esta operação não está autorizada neste local.');
   const today=(await db.query('SELECT CURRENT_DATE today')).rows[0].today;
   const movementDate=note.movement_date??today;if(movementDate>today)fail(400,'A data do movimento não pode ser futura. Registe apenas entradas e saídas já realizadas.');
   if(body.kind==='entry'){if(item.track_lots&&!body.lot_number)fail(400,'Este material exige um número de lote.');if(item.expiry_required&&!body.expiry)fail(400,'Este material exige uma data de validade.');}
   if(body.kind==='exit'&&!note.recipient)fail(400,'Indique o nome completo da pessoa que recebe o material.');
   if(body.kind==='exit'&&source.expiry&&source.expiry<today)fail(409,'O lote está expirado. Não é permitida a saída para consumo; utilize a ação Abater ou um acerto justificado.');
   if(body.kind==='writeoff'){
    const allowed=actor.roles.includes('admin')||Boolean((await db.query('SELECT can_writeoff_stock FROM users WHERE id=$1',[actor.id])).rows[0]?.can_writeoff_stock);
    if(!allowed)fail(403,'Não tem permissão para abater lotes expirados.');
    if(!source.expiry||source.expiry>=today)fail(409,'A ação Abater só está disponível para lotes expirados.');
    if(note.reason.trim().length<5)fail(400,'Indique um motivo detalhado (mínimo 5 caracteres) para o abate.');
   }
   if(body.kind==='transfer'&&source.location_id===body.location_id)fail(400,'O destino deve ser diferente do local de origem.');
   let sourceId:number|null=source?.id??null,destinationId:number|null=null,before:number|null=null,after:number|null=null,quantity:number;
   const destination=async(locationId:number,lot:string,expiry:string|null)=>{await db.query("INSERT INTO stock_batches(item_id,location_id,lot_number,expiry) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",[itemId,locationId,lot,expiry]);const row=(await db.query('SELECT id FROM stock_batches WHERE item_id=$1 AND location_id=$2 AND lot_number=$3 AND expiry IS NOT DISTINCT FROM $4::date FOR UPDATE',[itemId,locationId,lot,expiry])).rows[0];return row.id as number;};
   if(body.kind==='adjustment'){
    before=source.quantity;if(before!==body.expected_quantity)fail(409,'O saldo mudou entretanto. Atualize os dados e confirme novamente a contagem.');after=body.counted_quantity;quantity=Number(Math.abs(after!-before!).toFixed(3));if(!quantity)fail(400,'A contagem é igual ao saldo atual. Não há acerto a registar.');
    await db.query('UPDATE stock_batches SET quantity=$1 WHERE id=$2',[after,sourceId]);
   }else{
    quantity=body.quantity;
    if(body.kind!=='entry'){const deducted=await db.query('UPDATE stock_batches SET quantity=quantity-$1 WHERE id=$2 AND quantity>=$1 RETURNING quantity',[quantity,sourceId]);if(!deducted.rowCount)fail(409,'Stock insuficiente no lote e local selecionados.');}
    if(body.kind!=='exit'&&body.kind!=='writeoff'){destinationId=await destination(body.location_id,body.kind==='entry'?body.lot_number:source.lot_number,body.kind==='entry'?body.expiry:source.expiry);await db.query('UPDATE stock_batches SET quantity=quantity+$1 WHERE id=$2',[quantity,destinationId]);}
   }
   const id=(await db.query('INSERT INTO stock_movements(item_id,kind,quantity,source_batch_id,destination_batch_id,before_quantity,after_quantity,reference,recipient,recipient_department,reason,actor_id,source_location_path,destination_location_path,movement_date,origin_requisition_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id',[itemId,body.kind,quantity,sourceId,destinationId,before,after,note.reference,note.recipient,note.recipient_department,note.reason,actor.id,source?stockLocationPath(locations,source.location_id):null,destinationId&&'location_id' in body?stockLocationPath(locations,body.location_id):null,movementDate,note.origin_requisition_id??null])).rows[0].id;
   await audit(db,actor.id,'create','stock_movements',id,{kind:body.kind,item_id:itemId,quantity,source_batch_id:sourceId,destination_batch_id:destinationId,before,after,...note,movement_date:movementDate});
   return {id,message:`${stockKinds[body.kind]} ${body.kind==='adjustment'?'registado':'registada'}. O histórico foi preservado.`};
  });
 });
 app.get('/api/stocks/export',async(r,reply)=>{
  requireModule(r,'stocks');const filters=z.object({view:z.enum(['inventory','movements']).default('inventory'),search:z.string().max(160).default(''),location:z.coerce.number().int().positive().optional(),item:z.coerce.number().int().positive().optional(),category:z.coerce.number().int().positive().optional(),kind:z.enum(['entry','exit','transfer','adjustment','writeoff']).optional(),state:z.enum(['active','inactive','low','expiry']).optional()}).parse(r.query);
  const w=await workspace(r,true);if(filters.location&&!w.locations.some(l=>l.id===filters.location))fail(404,'Local fora do seu âmbito.');const items=w.items.filter(i=>(!filters.item||i.id===filters.item)&&(!filters.category||i.category_id===filters.category)&&(!filters.state||filters.state==='expiry'||(filters.state==='inactive'?!i.active:filters.state==='low'?i.active&&i.usable_quantity<=i.minimum:i.active))&&`${i.code} ${i.name} ${i.category}`.toLocaleLowerCase('pt').includes(filters.search.toLocaleLowerCase('pt'))),ids=new Set(items.map(i=>i.id));
  const locationScope=filters.location?stockLocationScope(w.locations,filters.location):null;
  const rows:unknown[][]=filters.view==='inventory'?[
   ['Código','Material','Categoria','Unidade','Local','Lote','Validade','Quantidade','Stock mínimo'],
   ...w.batches.filter(b=>ids.has(b.item_id)&&(filters.state!=='expiry'||(b.expiry&&b.expiry<=new Date(Date.parse(w.today+'T12:00:00Z')+30*86400000).toISOString().slice(0,10)))&&(!locationScope||locationScope.has(b.location_id))).map(b=>{const i=items.find(i=>i.id===b.item_id)!;return [i.code,i.name,i.category,i.unit,b.location,b.lot_number,b.expiry?.split('-').reverse().join('/')||'',b.quantity,i.minimum];}),
   ...items.filter(i=>!filters.location&&filters.state!=='expiry'&&!w.batches.some(b=>b.item_id===i.id)).map(i=>[i.code,i.name,i.category,i.unit,'','','',0,i.minimum])
  ]:[['Data do movimento','Data/hora do registo','Origem da data do movimento','Código','Material','Tipo','Quantidade','Unidade','Origem','Destino','Lote','Validade','Saldo anterior','Saldo contado','Referência','Destinatário','Serviço / unidade do destinatário','Motivo','Utilizador'],...w.movements.filter(m=>ids.has(m.item_id)&&(!filters.kind||m.kind===filters.kind)&&(!filters.location||w.batches.some(b=>(b.id===m.source_batch_id||b.id===m.destination_batch_id)&&locationScope!.has(b.location_id)))).map(m=>[m.movement_date.split('-').reverse().join('/'),new Intl.DateTimeFormat('pt-PT',{timeZone:'Atlantic/Cape_Verde',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(m.created_at),m.date_from_registration?'Data do registo (movimento antigo)':'Indicada no movimento',m.code,m.item,stockKinds[m.kind as keyof typeof stockKinds],m.quantity,m.unit,m.source_location,m.destination_location,m.lot_number,m.expiry?.split('-').reverse().join('/'),m.before_quantity,m.after_quantity,m.reference,m.recipient,m.recipient_department,m.reason,m.actor])];
  const cell=(v:unknown)=>{let s=String(v??'');if(/^[\s]*[=+@-]|^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
  return reply.type('text/csv; charset=utf-8').header('Content-Disposition',`attachment; filename="stocks-${filters.view}.csv"`).send('\uFEFF'+rows.map(row=>row.map(cell).join(';')).join('\r\n'));
 });
}
