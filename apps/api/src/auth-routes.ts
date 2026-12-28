import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {pool,transaction,audit} from '../../../packages/database/index.js';
import {loginSchema,passwordSchema,userSchema,modulesSchema} from '../../../packages/shared/index.js';
import {fail,hash,token,passwordHash,verifyPassword,requireRoles,requireUser,requireModule} from './security.js';
import {verifyTotp} from './totp.js';
import {saveTaskBoard,saveTaskProfile} from './task-profile.js';

async function saveProcessGrants(db:any,actorId:number,userId:number,modules:string[],grants:{role:string;type_id:number|null;department_id:number|null;justification:string;expires_at:string|null}[]|undefined){
 if(grants===undefined)return;
 if(!modules.includes('processes'))fail(400,'Autorize o módulo Expediente e Processos antes de atribuir funções de tramitação.');
 await db.query('DELETE FROM process_grants WHERE user_id=$1',[userId]);
 for(const grant of grants){
  if(grant.role==='auditor'&&(!grant.expires_at||new Date(grant.expires_at)<=new Date()))fail(400,'A auditoria exige um prazo de acesso futuro.');
  const inserted=(await db.query('INSERT INTO process_grants(user_id,role,type_id,department_id,justification,expires_at) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',[userId,grant.role,grant.type_id,grant.department_id,grant.justification,grant.expires_at])).rows[0];
  await audit(db,actorId,'grant','process_grants',inserted.id,{user_id:userId,...grant,source:'user_form'});
 }
}

export async function authRoutes(app:FastifyInstance){
  app.post('/api/auth/login',async(request,reply)=>{
    const body=loginSchema.parse(request.body);const key=hash(`${request.ip}:${body.email}`);
    const attempts=await pool.query("SELECT count(*)::int count FROM login_attempts WHERE key_hash=$1 AND created_at>now()-interval '15 minutes'",[key]);
    if(attempts.rows[0].count>=10)fail(429,'Demasiadas tentativas. Tente novamente dentro de 15 minutos.');
    const result=await pool.query('SELECT * FROM users WHERE email=$1 AND active AND deleted_at IS NULL',[body.email]);
    const user=result.rows[0];const dummy='scrypt:43876be1d79954fcd028bd93d8981c21:4d3a2f9868236fcddcb48aab530461e329684413f1518b66674e3196e38414e221ee6f71c67fa80d0033faf17554514bd06f5c4b3492c2a02ca3d9fe1a8c765a';
    const valid=await verifyPassword(body.password,user?.password_hash||dummy);
    if(!user||!valid){await pool.query('INSERT INTO login_attempts(key_hash) VALUES($1)',[key]);fail(401,'E-mail ou palavra-passe incorretos.');}
    // MFA: se activado, emitir desafio intermédio em vez de sessão
    if(user.totp_enabled){
      const challenge=token();
      await transaction(async db=>{
        await db.query('DELETE FROM mfa_challenges WHERE user_id=$1',[user.id]);
        await db.query('INSERT INTO mfa_challenges(token_hash,user_id) VALUES($1,$2)',[hash(challenge),user.id]);
        await db.query('DELETE FROM login_attempts WHERE key_hash=$1',[key]);
      });
      return {mfa_required:true,mfa_token:challenge};
    }
    const raw=token();const csrf=token();await transaction(async db=>{if(request.sessionHash)await db.query('DELETE FROM sessions WHERE token_hash=$1',[request.sessionHash]);await db.query("INSERT INTO sessions VALUES($1,$2,$3,now()+interval '8 hours')",[hash(raw),user.id,csrf]);await db.query('DELETE FROM login_attempts WHERE key_hash=$1',[key]);await audit(db,user.id,'login','users',user.id);});
    reply.setCookie('insp_session',raw,{path:'/',httpOnly:true,sameSite:'strict',secure:process.env.COOKIE_SECURE==='1',maxAge:8*3600});reply.clearCookie('insp_csrf',{path:'/'});return {message:'Sessão iniciada.'};
  });
  app.post('/api/auth/logout',async(request,reply)=>{if(request.sessionHash)await pool.query('DELETE FROM sessions WHERE token_hash=$1',[request.sessionHash]);reply.clearCookie('insp_session',{path:'/'});return {message:'Sessão terminada.'};});
  /** POST /api/auth/mfa — completar login MFA com código TOTP */
  app.post('/api/auth/mfa',async(request,reply)=>{
    const {mfa_token,token:totpToken}=z.object({mfa_token:z.string().length(64),token:z.string().length(6).regex(/^\d+$/)}).parse(request.body);
    const raw=token();const csrf=token();
    await transaction(async db=>{
      const challenge=(await db.query('SELECT user_id FROM mfa_challenges WHERE token_hash=$1 AND expires_at>now() FOR UPDATE',[hash(mfa_token)])).rows[0];
      if(!challenge)fail(401,'Desafio MFA inválido ou expirado. Inicie sessão novamente.');
      const user=(await db.query('SELECT totp_secret,totp_enabled FROM users WHERE id=$1 AND active AND deleted_at IS NULL',[challenge.user_id])).rows[0];
      if(!user?.totp_enabled||!user.totp_secret)fail(401,'MFA não está configurado nesta conta.');
      if(!verifyTotp(user.totp_secret,totpToken))fail(401,'Código MFA inválido. Tente novamente.');
      await db.query('DELETE FROM mfa_challenges WHERE token_hash=$1',[hash(mfa_token)]);
      if(request.sessionHash)await db.query('DELETE FROM sessions WHERE token_hash=$1',[request.sessionHash]);
      await db.query("INSERT INTO sessions VALUES($1,$2,$3,now()+interval '8 hours')",[hash(raw),challenge.user_id,csrf]);
      await audit(db,challenge.user_id,'login.mfa','users',challenge.user_id,{});
    });
    reply.setCookie('insp_session',raw,{path:'/',httpOnly:true,sameSite:'strict',secure:process.env.COOKIE_SECURE==='1',maxAge:8*3600});reply.clearCookie('insp_csrf',{path:'/'});return {message:'Sessão iniciada.'};
  });
  app.post('/api/auth/forgot',async request=>{const {email}=z.object({email:z.string().email().transform(s=>s.toLowerCase())}).parse(request.body);const key=hash(`reset:${request.ip}`);await transaction(async db=>{await db.query('SELECT pg_advisory_xact_lock(hashtext($1))',[key]);const attempts=await db.query("SELECT count(*)::int n FROM login_attempts WHERE key_hash=$1 AND created_at>now()-interval '1 hour'",[key]);if(attempts.rows[0].n>=5)fail(429,'Demasiados pedidos. Tente novamente mais tarde.');await db.query('INSERT INTO login_attempts(key_hash) VALUES($1)',[key]);const user=(await db.query('SELECT id,email FROM users WHERE email=$1 AND active AND deleted_at IS NULL',[email])).rows[0];if(user){const raw=token();await db.query('DELETE FROM password_reset_tokens WHERE user_id=$1',[user.id]);await db.query("INSERT INTO password_reset_tokens VALUES($1,$2,now()+interval '30 minutes')",[hash(raw),user.id]);const link=`${process.env.APP_URL||'http://127.0.0.1:8001'}/recuperar?token=${raw}`;await db.query('INSERT INTO email_outbox(recipient,subject,body) VALUES($1,$2,$3)',[user.email,'INSP · Recuperar acesso',`Para definir uma nova palavra-passe, abra a ligação (válida durante 30 minutos):\n${link}\n\nSe não pediu esta alteração, ignore esta mensagem.`]);}});return {message:'Se o e-mail estiver registado, receberá uma ligação de recuperação.'};});
  app.post('/api/auth/reset',async request=>{
    const body=z.object({token:z.string().length(64),password:passwordSchema}).parse(request.body);
    const digest=await passwordHash(body.password);
    await transaction(async db=>{
      const tokenHash=hash(body.token);
      const tokenUser=(await db.query('SELECT user_id FROM password_reset_tokens WHERE token_hash=$1 AND expires_at>now()',[tokenHash])).rows[0];
      if(!tokenUser)fail(400,'A ligação é inválida ou expirou. Solicite uma nova.');
      const user=(await db.query('SELECT id FROM users WHERE id=$1 AND active AND deleted_at IS NULL FOR UPDATE',[tokenUser.user_id])).rows[0];
      if(!user||!(await db.query('DELETE FROM password_reset_tokens WHERE token_hash=$1 AND expires_at>now() RETURNING user_id',[tokenHash])).rowCount)fail(400,'A ligação é inválida ou expirou. Solicite uma nova.');
      await db.query('UPDATE users SET password_hash=$1,must_change_password=false WHERE id=$2',[digest,user.id]);
      await db.query('DELETE FROM sessions WHERE user_id=$1',[user.id]);
      await db.query('DELETE FROM password_reset_tokens WHERE user_id=$1',[user.id]);
      await audit(db,user.id,'password_reset','users',user.id);
    });
    return {message:'Palavra-passe atualizada. Entre com a nova palavra-passe.'};
  });
  app.post('/api/auth/password',async request=>{
    const user=requireUser(request);
    const body=z.object({current:z.string().max(200),password:passwordSchema}).parse(request.body);
    await transaction(async db=>{
      const stored=(await db.query('SELECT password_hash,must_change_password FROM users WHERE id=$1 AND active AND deleted_at IS NULL FOR UPDATE',[user.id])).rows[0];
      if(!stored||!(await db.query('SELECT 1 FROM sessions WHERE token_hash=$1 AND user_id=$2',[request.sessionHash,user.id])).rowCount)fail(401,'A sessão terminou. Entre novamente.');
      if(!await verifyPassword(body.current,stored.password_hash))fail(400,'A palavra-passe atual está incorreta.');
      if(stored.must_change_password&&body.current===body.password)fail(400,'Escolha uma palavra-passe diferente da temporária.');
      await db.query('UPDATE users SET password_hash=$1,must_change_password=false WHERE id=$2',[await passwordHash(body.password),user.id]);
      await db.query('DELETE FROM sessions WHERE user_id=$1 AND token_hash<>$2',[user.id,request.sessionHash]);
      await db.query('DELETE FROM password_reset_tokens WHERE user_id=$1',[user.id]);
      await audit(db,user.id,'password_change','users',user.id);
    });
    return {message:'Palavra-passe alterada. As outras sessões foram terminadas.'};
  });
  app.post('/api/users',async request=>{
    const actor=requireRoles(request,'admin'),body=userSchema.parse(request.body),digest=await passwordHash(body.password);
    if(body.stock_role==='manager'){requireModule(request,'stocks');if(!body.modules.includes('stocks'))fail(400,'Autorize Gestão de Stocks antes de atribuir o perfil de gestor.');}
    await transaction(async db=>{if(body.task_profile!==undefined)await db.query('SELECT pg_advisory_xact_lock_shared(8102028)');const id=(await db.query('INSERT INTO users(name,email,password_hash,department_id,must_change_password,modules,stock_role,integration_role) VALUES($1,$2,$3,$4,true,$5,$6,$7) RETURNING id',[body.name,body.email,digest,body.department_id,body.modules,body.stock_role??'viewer',body.integration_role??'user'])).rows[0].id;
      for(const role of [...new Set(body.roles)])await db.query('INSERT INTO user_roles VALUES($1,$2)',[id,role]);
      if(body.task_profile!==undefined){if(body.task_board!==undefined&&body.task_board!==(body.task_profile==='board'))fail(400,'As indicações de perfil de Tarefas são incompatíveis.');await saveTaskProfile(db,request,id,body.task_profile,body.department_id,body.modules);}else await saveTaskBoard(db,request,id,body.task_board,body.modules);
      await saveProcessGrants(db,actor.id,id,body.modules,body.process_grants);
      await audit(db,actor.id,'create','users',id,{name:body.name,email:body.email,roles:body.roles,modules:body.modules});
    });return {message:'Utilizador criado. Deve alterar a palavra-passe no primeiro acesso.'};
  });
  app.patch('/api/users/:id',async request=>{
    const actor=requireRoles(request,'admin'),id=z.coerce.number().int().positive().parse((request.params as any).id);
    // Clientes anteriores que omitem modules preservam os acessos existentes.
    const body=userSchema.omit({password:true}).extend({active:z.boolean(),modules:modulesSchema.optional()}).parse(request.body);
    await transaction(async db=>{
      if(body.task_profile!==undefined)await db.query('SELECT pg_advisory_xact_lock_shared(8102028)');
      await db.query('SELECT pg_advisory_xact_lock(8102029)');
      if(id===actor.id&&!body.active)fail(400,'Não pode desativar a sua própria conta.');
      const target=(await db.query('SELECT id,modules,stock_role,integration_role FROM users WHERE id=$1 AND deleted_at IS NULL FOR UPDATE',[id])).rows[0];
      if(!target)fail(404,'Utilizador inexistente.');const nextModules=body.modules??target.modules;
      if(body.stock_role!==undefined&&body.stock_role!==target.stock_role){requireModule(request,'stocks');if(body.stock_role==='manager'&&!nextModules.includes('stocks'))fail(400,'Autorize Gestão de Stocks antes de atribuir o perfil de gestor.');}
      if((!body.active||(target.modules.includes('tasks')&&!nextModules.includes('tasks')))&&(await db.query("SELECT 1 FROM tasks WHERE status<>'done' AND $1 IN(assignee_id,supervisor_id,board_id) LIMIT 1",[id])).rowCount)fail(409,'Reatribua as tarefas por concluir antes de desativar a conta ou retirar o acesso a Tarefas.');
      if(target.modules.includes('transport')&&!nextModules.includes('transport')&&(await db.query("SELECT 1 FROM requests WHERE user_id=$1 AND (status IN('pending','in_progress') OR (status='approved' AND \"end\">now())) LIMIT 1",[id])).rowCount)fail(409,'Resolva os pedidos pendentes e as viagens por concluir antes de retirar o acesso a Transportes.');
      const admins=await db.query("SELECT count(*)::int n FROM users u JOIN user_roles r ON u.id=r.user_id WHERE r.role='admin' AND u.active AND u.deleted_at IS NULL AND u.id<>$1",[id]);
      if((!body.roles.includes('admin')||!body.active)&&admins.rows[0].n===0)fail(400,'É necessário manter pelo menos um administrador ativo.');
      await db.query('UPDATE users SET name=$1,email=$2,department_id=$3,active=$4,modules=$5,stock_role=COALESCE($7,stock_role),integration_role=COALESCE($8,integration_role) WHERE id=$6',[body.name,body.email,body.department_id,body.active,nextModules,id,body.stock_role??null,body.integration_role??null]);
      if(body.task_profile!==undefined){if(body.task_board!==undefined&&body.task_board!==(body.task_profile==='board'))fail(400,'As indicações de perfil de Tarefas são incompatíveis.');await saveTaskProfile(db,request,id,body.task_profile,body.department_id,nextModules);}else await saveTaskBoard(db,request,id,body.task_board,nextModules);
      await saveProcessGrants(db,actor.id,id,nextModules,body.process_grants);
      await db.query('DELETE FROM user_roles WHERE user_id=$1',[id]);for(const role of [...new Set(body.roles)])await db.query('INSERT INTO user_roles VALUES($1,$2)',[id,role]);
      await db.query('DELETE FROM sessions WHERE user_id=$1',[id]);
      await db.query('UPDATE email_outbox SET failed_at=now() WHERE user_id=$1 AND sent_at IS NULL AND failed_at IS NULL AND (NOT $2::boolean OR recipient<>$3 OR (module IS NOT NULL AND NOT(module=ANY($4::text[]))))',[id,body.active,body.email,nextModules]);
      await audit(db,actor.id,'update','users',id,{...body,modules:nextModules,previous_modules:target.modules});
    });return {message:'Utilizador atualizado. Os acessos serão aplicados no próximo início de sessão.'};
  });
  app.post('/api/departments',async request=>{const actor=requireRoles(request,'admin');const body=z.object({name:z.string().trim().min(2).max(100)}).parse(request.body);await transaction(async db=>{const id=(await db.query('INSERT INTO departments(name) VALUES($1) RETURNING id',[body.name])).rows[0].id;await db.query('INSERT INTO task_units(name,department_id) VALUES($1,$2)',[body.name,id]);await audit(db,actor.id,'create','departments',id,body);});return {message:'Departamento criado.'};});
  app.patch('/api/settings',async request=>{requireModule(request,'transport');const actor=requireRoles(request,'admin');const body=z.object({lead_hours:z.number().int().min(24).max(720),lead_time_enforced:z.boolean().optional(),document_alert_days:z.number().int().min(1).max(365),reminder_hours:z.number().int().min(1).max(72)}).parse(request.body);await transaction(async db=>{await db.query('UPDATE settings SET lead_hours=$1,document_alert_days=$2,reminder_hours=$3,lead_time_enforced=COALESCE($4,lead_time_enforced) WHERE id=true',[body.lead_hours,body.document_alert_days,body.reminder_hours,body.lead_time_enforced]);await audit(db,actor.id,'update','settings',null,body);});return {message:'Configurações atualizadas.'};});
}
