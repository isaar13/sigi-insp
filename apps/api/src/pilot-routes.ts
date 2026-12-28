/**
 * Rotas do piloto institucional. SP-20.04–20.07.
 *
 * GET  /api/pilot/status          — estado do checklist P01–P12
 * GET  /api/pilot/focal-points    — pontos focais registados por área
 * POST /api/pilot/focal-points    — registar ponto focal
 * PATCH /api/pilot/checklist/:id  — actualizar estado de um cenário
 */
import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {pool,transaction,audit} from '../../../packages/database/index.js';
import {requireUser,requireRoles} from './security.js';
import {workspaceCodes} from '../../../packages/shared/institutional.js';

export async function pilotRoutes(app:FastifyInstance){
  /** GET /api/pilot/status */
  app.get('/api/pilot/status',async request=>{
    requireRoles(request,'admin','manager');
    const checklist=(await pool.query('SELECT * FROM pilot_checklist ORDER BY scenario_id')).rows;
    const focalPoints=(await pool.query(
      `SELECT pf.*,u.name person,u.email FROM pilot_focal_points pf JOIN users u ON u.id=pf.user_id ORDER BY workspace_code,pf.id`,
    )).rows;
    const summary={
      total:checklist.length,
      passed:checklist.filter(r=>r.status==='passed').length,
      failed:checklist.filter(r=>r.status==='failed').length,
      pending:checklist.filter(r=>r.status==='pending').length,
      in_progress:checklist.filter(r=>r.status==='in_progress').length,
    };
    return {summary,checklist,focal_points:focalPoints};
  });

  /** GET /api/pilot/focal-points */
  app.get('/api/pilot/focal-points',async request=>{
    requireRoles(request,'admin','manager');
    const rows=(await pool.query(
      `SELECT pf.*,u.name person,u.email,r.name registered_by_name
       FROM pilot_focal_points pf
       JOIN users u ON u.id=pf.user_id
       JOIN users r ON r.id=pf.registered_by
       ORDER BY pf.workspace_code,pf.id`,
    )).rows;
    return {focal_points:rows};
  });

  /** GET /api/pilot/environment — verificação do ambiente de piloto. SP-20.05. */
  app.get('/api/pilot/environment',async request=>{
    requireRoles(request,'admin');
    const checks:{item:string;status:'ok'|'warning'|'missing';detail:string}[]=[];

    // DB acessível
    try{await pool.query('SELECT 1');checks.push({item:'database',status:'ok',detail:'Base de dados acessível.'});}
    catch{checks.push({item:'database',status:'missing',detail:'Base de dados inacessível.'});}

    // Migrações aplicadas
    const migrations=(await pool.query('SELECT COUNT(*)::int n FROM schema_migrations')).rows[0].n;
    checks.push({item:'migrations',status:'ok',detail:`${migrations} migrações aplicadas.`});

    // Worker — última execução
    const lastWorker=(await pool.query("SELECT checked_at,status FROM health_checks WHERE component='worker' ORDER BY checked_at DESC LIMIT 1")).rows[0];
    if(!lastWorker)checks.push({item:'worker',status:'warning',detail:'Worker ainda não executou nenhum ciclo.'});
    else if(lastWorker.status!=='ok')checks.push({item:'worker',status:'warning',detail:`Último ciclo do worker: ${lastWorker.status}.`});
    else checks.push({item:'worker',status:'ok',detail:`Worker ok. Último ciclo: ${lastWorker.checked_at}.`});

    // SMTP configurado
    if(!process.env.SMTP_HOST)checks.push({item:'smtp',status:'warning',detail:'SMTP não configurado — notificações por email desactivadas.'});
    else checks.push({item:'smtp',status:'ok',detail:`SMTP configurado: ${process.env.SMTP_HOST}:${process.env.SMTP_PORT||587}.`});

    // Integrações externas
    if(process.env.INSP_INTEGRATIONS_ENABLED==='1'){
      if(!process.env.SNIPEIT_READ_TOKEN)checks.push({item:'snipeit',status:'warning',detail:'Token de leitura Snipe-IT não configurado.'});
      else checks.push({item:'snipeit',status:'ok',detail:'Snipe-IT configurado.'});
      if(!process.env.OSTICKET_API_KEY)checks.push({item:'osticket',status:'warning',detail:'Chave osTicket não configurada.'});
      else checks.push({item:'osticket',status:'ok',detail:'osTicket configurado.'});
    }else{
      checks.push({item:'integrations',status:'warning',detail:'Integrações externas desactivadas (INSP_INTEGRATIONS_ENABLED≠1).'});
    }

    // Pontos focais registados
    const focalCount=(await pool.query('SELECT COUNT(DISTINCT workspace_code)::int n FROM pilot_focal_points')).rows[0].n;
    if(focalCount<workspaceCodes.length)checks.push({item:'focal_points',status:'warning',detail:`Apenas ${focalCount} de ${workspaceCodes.length} áreas têm ponto focal registado.`});
    else checks.push({item:'focal_points',status:'ok',detail:`${focalCount} áreas com pontos focais registados.`});

    // MFA em contas admin
    const adminsWithoutMfa=(await pool.query(`
      SELECT COUNT(*)::int n FROM users u
      JOIN user_roles r ON r.user_id=u.id
      WHERE r.role='admin' AND u.active AND u.deleted_at IS NULL
        AND (u.totp_enabled IS NULL OR u.totp_enabled=false)
    `)).rows[0].n;
    if(adminsWithoutMfa>0)checks.push({item:'mfa',status:'warning',detail:`${adminsWithoutMfa} conta(s) admin sem MFA activado.`});
    else checks.push({item:'mfa',status:'ok',detail:'Todas as contas admin têm MFA activado.'});

    const overall=checks.some(c=>c.status==='missing')?'not_ready':checks.some(c=>c.status==='warning')?'warnings':'ready';
    return {overall,checks};
  });

  /** POST /api/pilot/focal-points — registar ponto focal */
  app.post('/api/pilot/focal-points',async request=>{
    const actor=requireRoles(request,'admin','manager');
    const body=z.object({
      workspace_code:z.enum(workspaceCodes),
      user_id:z.number().int().positive(),
      role:z.enum(['focal_point','validator','observer']).default('focal_point'),
      notes:z.string().trim().max(500).default(''),
    }).parse(request.body);
    await transaction(async db=>{
      if(!(await db.query('SELECT 1 FROM users WHERE id=$1 AND active AND deleted_at IS NULL',[body.user_id])).rowCount)
        throw Object.assign(new Error('Utilizador inexistente ou inativo.'),{statusCode:400});
      const row=(await db.query(
        `INSERT INTO pilot_focal_points(workspace_code,user_id,role,notes,registered_by)
         VALUES($1,$2,$3,$4,$5)
         ON CONFLICT(workspace_code,user_id) DO UPDATE SET role=excluded.role,notes=excluded.notes,registered_by=excluded.registered_by
         RETURNING *`,
        [body.workspace_code,body.user_id,body.role,body.notes,actor.id],
      )).rows[0];
      await audit(db,actor.id,'create','pilot_focal_points',row.id,body);
    });
    return {message:'Ponto focal registado.'};
  });

  /** PATCH /api/pilot/checklist/:id — actualizar cenário */
  app.patch('/api/pilot/checklist/:id',async request=>{
    const actor=requireRoles(request,'admin','manager');
    const scenarioId=z.string().min(1).max(10).parse((request.params as {id:string}).id);
    const body=z.object({
      status:z.enum(['pending','in_progress','passed','failed','skipped']),
      evidence:z.string().trim().max(2000).default(''),
      notes:z.string().trim().max(2000).default(''),
    }).parse(request.body);
    await transaction(async db=>{
      const row=(await db.query('SELECT * FROM pilot_checklist WHERE scenario_id=$1 FOR UPDATE',[scenarioId])).rows[0];
      if(!row)throw Object.assign(new Error('Cenário de piloto inexistente.'),{statusCode:404});
      await db.query(
        `UPDATE pilot_checklist SET status=$1,evidence=$2,notes=$3,executed_by=$4,executed_at=now(),updated_at=now() WHERE scenario_id=$5`,
        [body.status,body.evidence||row.evidence,body.notes||row.notes,actor.id,scenarioId],
      );
      await audit(db,actor.id,'update','pilot_checklist',row.id,{scenario_id:scenarioId,...body});
    });
    return {message:'Cenário actualizado.'};
  });
}
