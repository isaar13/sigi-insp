/**
 * Endpoints de proposta institucional para testes e recolha de feedback:
 * - Regras de alçada e segregação de funções em Requisições (SP-04.07)
 * - Reservas de stock ligadas a requisições (SP-04.09 / SP-08.06)
 * - Política de retenção documental e validação de fluxos de ensaio (SP-06.05 / SP-06.06)
 * - Mandatos funcionais de auditoria e fiscalização (SP-11.05)
 */
import type {FastifyInstance,FastifyRequest} from 'fastify';
import {z} from 'zod';
import {pool,transaction,audit,type DB} from '../../../packages/database/index.js';
import {requireUser,requireRoles,requireModule,requireModuleOrDelegation,fail} from './security.js';
import {stockScope} from './stock-access.js';
import {stockLocationPath} from '../../../packages/shared/stocks.js';
import {workspaceCodes} from '../../../packages/shared/institutional.js';

const idOf=(r:FastifyRequest)=>z.coerce.number().int().positive().parse((r.params as {id:string}).id);

async function isConselhoMember(db:DB,userId:number){
  return Boolean((await db.query(
    `SELECT 1 FROM institutional_memberships m
     JOIN institutional_workspaces w ON w.unit_id=m.unit_id
     WHERE w.code='conselho' AND m.user_id=$1
       AND m.revoked_at IS NULL AND m.valid_from<=CURRENT_DATE
       AND (m.valid_until IS NULL OR m.valid_until>=CURRENT_DATE)
     LIMIT 1`,
    [userId],
  )).rowCount);
}

export async function proposalRoutes(app:FastifyInstance){
  // ─── SP-04.07: Governança de Requisições (alçadas e segregação) ─────────────
  app.get('/api/procurement/governance',async request=>{
    await requireModuleOrDelegation(request,'procurement');
    const row=(await pool.query('SELECT * FROM procurement_governance_rules WHERE id=true')).rows[0];
    return row??{
      enforce_segregation:false,
      department_manager_limit:100000,
      authorizer_limit:500000,
      board_escalation_threshold:500000,
      require_stock_check_for_goods:true,
      allow_same_user_override_in_test:false,
      proposal_reference:'Proposta técnica para validação institucional',
    };
  });

  app.put('/api/procurement/governance',async request=>{
    const actor=requireRoles(request,'admin');
    const body=z.object({
      enforce_segregation:z.boolean(),
      department_manager_limit:z.number().nonnegative().nullable(),
      authorizer_limit:z.number().nonnegative().nullable(),
      board_escalation_threshold:z.number().nonnegative().nullable(),
      require_stock_check_for_goods:z.boolean(),
      allow_same_user_override_in_test:z.boolean().default(false),
      proposal_reference:z.string().trim().min(3).max(240),
    }).strict().parse(request.body);
    const updated=await transaction(async db=>{
      const row=(await db.query(
        `INSERT INTO procurement_governance_rules(
           id,enforce_segregation,department_manager_limit,authorizer_limit,
           board_escalation_threshold,require_stock_check_for_goods,
           allow_same_user_override_in_test,proposal_reference,updated_by,updated_at
         ) VALUES(true,$1,$2,$3,$4,$5,$6,$7,$8,now())
         ON CONFLICT(id) DO UPDATE SET
           enforce_segregation=excluded.enforce_segregation,
           department_manager_limit=excluded.department_manager_limit,
           authorizer_limit=excluded.authorizer_limit,
           board_escalation_threshold=excluded.board_escalation_threshold,
           require_stock_check_for_goods=excluded.require_stock_check_for_goods,
           allow_same_user_override_in_test=excluded.allow_same_user_override_in_test,
           proposal_reference=excluded.proposal_reference,
           updated_by=excluded.updated_by,
           updated_at=now()
         RETURNING *`,
        [
          body.enforce_segregation,
          body.department_manager_limit,
          body.authorizer_limit,
          body.board_escalation_threshold,
          body.require_stock_check_for_goods,
          body.allow_same_user_override_in_test,
          body.proposal_reference,
          actor.id,
        ],
      )).rows[0];
      await audit(db,actor.id,'configure_governance','procurement_governance_rules',1,body);
      return row;
    });
    return {rules:updated,message:'Regras de alçada e segregação atualizadas para ensaio.'};
  });

  // ─── SP-04.09 / SP-08.06: Reservas de stock ligadas a requisições ───────────
  app.get('/api/procurement/requisitions/:id/stock-reservations',async request=>{
    const actor=await requireModuleOrDelegation(request,'procurement');
    const reqId=idOf(request);
    const req=(await pool.query('SELECT id,requester_id,department_id,status FROM procurement_requisitions WHERE id=$1',[reqId])).rows[0];
    if(!req)fail(404,'Requisição inexistente.');
    const canSee=req.requester_id===actor.id
      ||actor.modules.includes('stocks')
      ||Boolean((await pool.query(`SELECT 1 FROM procurement_grants g WHERE g.user_id=$1 AND g.revoked_at IS NULL AND (g.valid_from IS NULL OR g.valid_from<=CURRENT_DATE) AND (g.valid_until IS NULL OR g.valid_until>=CURRENT_DATE) AND (g.department_id IS NULL OR g.department_id=$2) LIMIT 1`,[actor.id,req.department_id])).rowCount);
    if(!canSee)fail(403,'Sem acesso às reservas desta requisição.');

    const reservations=(await pool.query(
      `SELECT sr.*,b.lot_number,b.expiry,b.location_id,i.code item_code,i.name item_name,i.unit,
              l.name location_name,u.name created_by_name
       FROM stock_reservations sr
       JOIN stock_batches b ON b.id=sr.batch_id
       JOIN stock_items i ON i.id=b.item_id
       JOIN stock_locations l ON l.id=b.location_id
       JOIN users u ON u.id=sr.created_by
       WHERE sr.requisition_id=$1
       ORDER BY sr.id DESC`,
      [reqId],
    )).rows;

    let available_batches:unknown[]=[];
    if(actor.modules.includes('stocks')){
      const scope=await stockScope(pool,actor);
      const rawLocs=(await pool.query('SELECT * FROM stock_locations')).rows;
      available_batches=(await pool.query(
        `SELECT b.id,b.item_id,b.location_id,b.lot_number,b.expiry,b.quantity,
                i.code item_code,i.name item_name,i.unit,
                coalesce((SELECT sum(sr.quantity) FROM stock_reservations sr WHERE sr.batch_id=b.id AND sr.status='reserved'),0) reserved_quantity
         FROM stock_batches b
         JOIN stock_items i ON i.id=b.item_id
         WHERE i.active AND b.quantity>0 AND (b.expiry IS NULL OR b.expiry>=CURRENT_DATE)
           AND ($1::int[] IS NULL OR b.location_id=ANY($1))
         ORDER BY i.name,b.expiry NULLS LAST,b.id`,
        [scope.locationIds],
      )).rows.map(b=>({
        ...b,
        location_path:stockLocationPath(rawLocs,b.location_id),
        available_quantity:Number((Number(b.quantity)-Number(b.reserved_quantity)).toFixed(3)),
      })).filter(b=>b.available_quantity>0);
    }
    return {requisition_id:reqId,reservations,available_batches};
  });

  app.post('/api/procurement/requisitions/:id/stock-reservations',async request=>{
    const actor=requireUser(request);
    const reqId=idOf(request);
    const body=z.object({
      batch_id:z.number().int().positive(),
      quantity:z.number().positive().max(999999),
      notes:z.string().trim().max(500).default(''),
    }).strict().parse(request.body);

    const reservation=await transaction(async db=>{
      const req=(await db.query('SELECT * FROM procurement_requisitions WHERE id=$1 FOR SHARE',[reqId])).rows[0];
      if(!req)fail(404,'Requisição inexistente.');
      if(['rejected','cancelled','completed'].includes(req.status))fail(409,'Não é possível reservar stock para uma requisição encerrada.');
      const hasStockRole=actor.modules.includes('stocks')&&(await stockScope(db,actor)).canManage;
      const hasProcAdmin=actor.modules.includes('procurement')&&Boolean((await db.query(
        `SELECT 1 FROM procurement_grants g WHERE g.user_id=$1 AND g.role IN ('administrative','procurement') AND g.revoked_at IS NULL AND (g.valid_from IS NULL OR g.valid_from<=CURRENT_DATE) AND (g.valid_until IS NULL OR g.valid_until>=CURRENT_DATE) LIMIT 1`,
        [actor.id],
      )).rowCount);
      if(!hasStockRole&&!hasProcAdmin)fail(403,'A reserva de stock exige gestão de Stocks ou Serviços Administrativos/Aquisições.');

      const batch=(await db.query('SELECT b.*,i.active item_active FROM stock_batches b JOIN stock_items i ON i.id=b.item_id WHERE b.id=$1 FOR UPDATE OF b',[body.batch_id])).rows[0];
      if(!batch||!batch.item_active)fail(404,'Lote ou material inexistente/inativo.');
      if(batch.expiry&&batch.expiry<((await db.query('SELECT CURRENT_DATE d')).rows[0].d))fail(409,'O lote está expirado e não pode ser reservado.');
      if(hasStockRole){
        const scope=await stockScope(db,actor);
        if(scope.restricted&&!scope.manageLocationIds!.includes(batch.location_id))fail(403,'Sem permissão de gestão no local deste lote.');
      }

      const reserved=(await db.query("SELECT coalesce(sum(quantity),0)::numeric n FROM stock_reservations WHERE batch_id=$1 AND status='reserved'",[body.batch_id])).rows[0].n;
      const available=Number(batch.quantity)-Number(reserved);
      if(body.quantity>available)fail(409,`Saldo disponível insuficiente para reserva (disponível: ${available}).`);

      const row=(await db.query(
        `INSERT INTO stock_reservations(requisition_id,batch_id,quantity,notes,created_by)
         VALUES($1,$2,$3,$4,$5) RETURNING *`,
        [reqId,body.batch_id,body.quantity,body.notes,actor.id],
      )).rows[0];
      await audit(db,actor.id,'reserve','stock_reservations',row.id,{requisition_id:reqId,batch_id:body.batch_id,quantity:body.quantity});
      return row;
    });
    return {reservation,message:'Reserva de stock registada para a requisição.'};
  });

  app.post('/api/stock-reservations/:id/consume',async request=>{
    const actor=requireModule(request,'stocks');
    const id=idOf(request);
    const body=z.object({recipient:z.string().trim().min(2).max(160),reason:z.string().trim().min(3).max(1000).default('Atendimento de requisição aprovada')}).strict().parse(request.body);
    const movementId=await transaction(async db=>{
      const scope=await stockScope(db,actor);
      if(!scope.canManage)fail(403,'Esta operação exige perfil de gestão de Stocks.');
      const res=(await db.query('SELECT * FROM stock_reservations WHERE id=$1 FOR UPDATE',[id])).rows[0];
      if(!res)fail(404,'Reserva inexistente.');
      if(res.status!=='reserved')fail(409,'Esta reserva já foi consumida ou libertada.');
      const batch=(await db.query('SELECT b.*,i.name item_name FROM stock_batches b JOIN stock_items i ON i.id=b.item_id WHERE b.id=$1 FOR UPDATE OF b',[res.batch_id])).rows[0];
      if(!batch)fail(404,'Lote associado inexistente.');
      if(scope.restricted&&!scope.manageLocationIds!.includes(batch.location_id))fail(403,'Sem permissão de gestão no local deste lote.');
      if(Number(batch.quantity)<Number(res.quantity))fail(409,'Saldo do lote insuficiente para efetivar a saída.');

      const req=(await db.query("SELECT r.id, 'REQ-'||to_char(r.created_at AT TIME ZONE 'Atlantic/Cape_Verde','YYYY')||'-'||lpad(r.id::text,greatest(6,length(r.id::text)),'0') code, COALESCE(r.origin_unit_name,d.name) origin_name FROM procurement_requisitions r LEFT JOIN departments d ON d.id=r.department_id WHERE r.id=$1",[res.requisition_id])).rows[0];
      const locations=(await db.query('SELECT * FROM stock_locations')).rows;
      const sourcePath=stockLocationPath(locations,batch.location_id);
      await db.query('UPDATE stock_batches SET quantity=quantity-$1 WHERE id=$2',[res.quantity,batch.id]);
      const mov=(await db.query(
        `INSERT INTO stock_movements(item_id,kind,quantity,source_batch_id,reference,recipient,recipient_department,reason,actor_id,source_location_path,movement_date,origin_requisition_id)
         VALUES($1,'exit',$2,$3,$4,$5,$6,$7,$8,$9,CURRENT_DATE,$10) RETURNING id`,
        [batch.item_id,res.quantity,batch.id,req?.code||'',body.recipient,req?.origin_name||'',body.reason,actor.id,sourcePath,res.requisition_id],
      )).rows[0];
      await db.query("UPDATE stock_reservations SET status='consumed',updated_by=$1,updated_at=now() WHERE id=$2",[actor.id,id]);
      await audit(db,actor.id,'consume','stock_reservations',id,{movement_id:mov.id,requisition_id:res.requisition_id,quantity:res.quantity});
      return mov.id as number;
    });
    return {movement_id:movementId,message:'Saída de stock registada e ligada à requisição.'};
  });

  app.post('/api/stock-reservations/:id/release',async request=>{
    const actor=requireUser(request);
    const id=idOf(request);
    await transaction(async db=>{
      const res=(await db.query('SELECT * FROM stock_reservations WHERE id=$1 FOR UPDATE',[id])).rows[0];
      if(!res)fail(404,'Reserva inexistente.');
      if(res.status!=='reserved')fail(409,'Apenas reservas ativas podem ser libertadas.');
      const canRelease=actor.roles.includes('admin')
        ||(actor.modules.includes('stocks')&&(await stockScope(db,actor)).canManage)
        ||res.created_by===actor.id;
      if(!canRelease)fail(403,'Sem permissão para libertar esta reserva.');
      await db.query("UPDATE stock_reservations SET status='released',updated_by=$1,updated_at=now() WHERE id=$2",[actor.id,id]);
      await audit(db,actor.id,'release','stock_reservations',id,{requisition_id:res.requisition_id});
    });
    return {message:'Reserva libertada para o saldo disponível.'};
  });

  // ─── SP-06.05 / SP-06.06: Política de retenção e validação de ensaio ────────
  app.get('/api/processes/retention-policies',async request=>{
    await requireModuleOrDelegation(request,'processes');
    const rows=(await pool.query(
      `SELECT p.*,t.name process_type_name
       FROM document_retention_policy p
       LEFT JOIN process_types t ON t.id=p.process_type_id
       ORDER BY p.process_type_id NULLS FIRST,p.classification`,
    )).rows;
    return {policies:rows};
  });

  app.put('/api/processes/retention-policies/:id',async request=>{
    const actor=requireRoles(request,'admin');
    const id=idOf(request);
    const body=z.object({
      retention_years:z.number().int().min(1).max(100),
      legal_basis:z.string().trim().min(3).max(500),
      notes:z.string().trim().max(1000).default(''),
    }).strict().parse(request.body);
    const updated=await transaction(async db=>{
      const before=(await db.query('SELECT * FROM document_retention_policy WHERE id=$1 FOR UPDATE',[id])).rows[0];
      if(!before)fail(404,'Política de retenção inexistente.');
      const after=(await db.query(
        `UPDATE document_retention_policy
         SET retention_years=$1,legal_basis=$2,notes=$3,updated_at=now()
         WHERE id=$4 RETURNING *`,
        [body.retention_years,body.legal_basis,body.notes,id],
      )).rows[0];
      await audit(db,actor.id,'update','document_retention_policy',id,{before,after});
      return after;
    });
    return {policy:updated,message:'Política de retenção atualizada.'};
  });

  app.post('/api/processes/types/validate-proposals',async request=>{
    const actor=requireRoles(request,'admin');
    const body=z.object({reference:z.string().trim().min(3).max(120).default('PROPOSTA-ENSAIO-2026')}).parse(request.body??{});
    const count=await transaction(async db=>{
      const updated=await db.query(
        `UPDATE process_types SET validation_reference=$1,version=version+1
         WHERE active AND trim(validation_reference)=''`,
        [body.reference],
      );
      await audit(db,actor.id,'validate_proposals','process_types',null,{reference:body.reference,updated:updated.rowCount});
      return updated.rowCount??0;
    });
    return {updated:count,message:count?`${count} tipo(s) de processo validados para ensaio.`:'Todos os tipos ativos já têm referência registada.'};
  });

  // ─── SP-11.05: Mandatos funcionais de consulta e auditoria ──────────────────
  app.get('/api/institutional/mandates',async request=>{
    const actor=requireUser(request);
    const isElevated=actor.roles.includes('admin')||actor.roles.includes('auditor')||await isConselhoMember(pool,actor.id);
    const rows=(await pool.query(
      `SELECT m.*,u.name user_name,u.email user_email,g.name granted_by_name,r.name revoked_by_name,
              CASE WHEN m.revoked_at IS NOT NULL THEN 'revoked'
                   WHEN m.valid_until<CURRENT_DATE THEN 'expired'
                   WHEN m.valid_from>CURRENT_DATE THEN 'scheduled'
                   ELSE 'active' END state
       FROM institutional_mandates m
       JOIN users u ON u.id=m.user_id
       JOIN users g ON g.id=m.granted_by
       LEFT JOIN users r ON r.id=m.revoked_by
       WHERE ($1::boolean OR m.user_id=$2)
       ORDER BY m.id DESC`,
      [isElevated,actor.id],
    )).rows;
    return {mandates:rows,can_manage:actor.roles.includes('admin')||await isConselhoMember(pool,actor.id)};
  });

  app.post('/api/institutional/mandates',async request=>{
    const actor=requireUser(request);
    const canGrant=actor.roles.includes('admin')||await isConselhoMember(pool,actor.id);
    if(!canGrant)fail(403,'A concessão de mandatos exige Conselho Diretivo ou administração.');
    const body=z.object({
      user_id:z.number().int().positive(),
      mandate_type:z.enum(['auditoria_funcional','consulta_conselho','fiscal_unico','supervisao_area']),
      scope_code:z.enum(workspaceCodes).nullable().default(null),
      justification:z.string().trim().min(10).max(1000),
      valid_from:z.string().date(),
      valid_until:z.string().date().nullable().default(null),
    }).strict().refine(v=>!v.valid_until||v.valid_until>=v.valid_from,{message:'A vigência final deve ser igual ou posterior à inicial.',path:['valid_until']}).parse(request.body);

    const row=await transaction(async db=>{
      if(!(await db.query('SELECT 1 FROM users WHERE id=$1 AND active AND deleted_at IS NULL',[body.user_id])).rowCount)fail(400,'Utilizador inexistente ou inativo.');
      const created=(await db.query(
        `INSERT INTO institutional_mandates(user_id,mandate_type,scope_code,justification,valid_from,valid_until,granted_by)
         VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [body.user_id,body.mandate_type,body.scope_code,body.justification,body.valid_from,body.valid_until,actor.id],
      )).rows[0];
      await audit(db,actor.id,'grant','institutional_mandates',created.id,body);
      return created;
    });
    return {mandate:row,message:'Mandato funcional registado e auditado.'};
  });

  app.post('/api/institutional/mandates/:id/revoke',async request=>{
    const actor=requireUser(request);
    const canManage=actor.roles.includes('admin')||await isConselhoMember(pool,actor.id);
    if(!canManage)fail(403,'Sem permissão para revogar mandatos.');
    const id=idOf(request);
    const {reason}=z.object({reason:z.string().trim().min(10).max(1000)}).strict().parse(request.body);
    await transaction(async db=>{
      const before=(await db.query('SELECT * FROM institutional_mandates WHERE id=$1 FOR UPDATE',[id])).rows[0];
      if(!before)fail(404,'Mandato inexistente.');
      if(before.revoked_at)fail(409,'Mandato já revogado.');
      await db.query('UPDATE institutional_mandates SET revoked_at=now(),revoked_by=$1,revocation_reason=$2 WHERE id=$3',[actor.id,reason,id]);
      await audit(db,actor.id,'revoke','institutional_mandates',id,{reason});
    });
    return {message:'Mandato revogado com histórico preservado.'};
  });
}
