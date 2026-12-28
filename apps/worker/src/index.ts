import 'dotenv/config';
import nodemailer from 'nodemailer';
import type {Module} from '../../../packages/shared/index.js';
import {pool,transaction,notify} from '../../../packages/database/index.js';
export async function schedule(){await transaction(async db=>{
 await db.query('SELECT pg_advisory_xact_lock(8102027)');
 const settings=(await db.query('SELECT * FROM settings')).rows[0];
 const emit=async(key:string,user:number,title:string,body:string,module:Module='transport')=>{if(!(await db.query('SELECT 1 FROM users WHERE id=$1 AND active AND deleted_at IS NULL AND $2=ANY(modules)',[user,module])).rowCount)return;const created=await db.query('INSERT INTO scheduled_events(key) VALUES($1) ON CONFLICT DO NOTHING RETURNING key',[key]);if(created.rowCount)await notify(db,user,title,body,module);};
 const requests=await db.query("SELECT * FROM requests WHERE status='approved' AND start>now() AND start<=now()+($1::integer*interval '1 hour')",[settings.reminder_hours]);for(const r of requests.rows)await emit(`reminder:${r.id}`,r.user_id,'A sua viagem aproxima-se',`A saída do pedido #${r.id} está prevista para ${new Intl.DateTimeFormat('pt-PT',{timeZone:'Atlantic/Cape_Verde',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}).format(r.start)}.`);
 const managers=(await db.query("SELECT DISTINCT u.id FROM users u JOIN user_roles r ON u.id=r.user_id WHERE u.active AND u.deleted_at IS NULL AND 'transport'=ANY(u.modules) AND r.role IN ('admin','manager')")).rows;
 const docs=(await db.query('SELECT d.*,v.plate FROM vehicle_documents d JOIN vehicles v ON v.id=d.vehicle_id WHERE v.deleted_at IS NULL AND expiry<=CURRENT_DATE+$1::integer',[settings.document_alert_days])).rows;
 const drivers=(await db.query('SELECT * FROM drivers WHERE status=\'active\' AND license_expiry<=CURRENT_DATE+$1::integer',[settings.document_alert_days])).rows;
 const revisions=(await db.query('SELECT m.*,v.plate FROM (SELECT DISTINCT ON (vehicle_id) * FROM maintenance_records WHERE completed_on IS NOT NULL ORDER BY vehicle_id,completed_on DESC,id DESC) m JOIN vehicles v ON v.id=m.vehicle_id WHERE v.deleted_at IS NULL AND next_revision<=CURRENT_DATE+$1::integer',[settings.document_alert_days])).rows;
 for(const manager of managers){for(const d of docs)await emit(`doc:${d.id}:${d.expiry}:${manager.id}`,manager.id,'Validade de documento',`${d.kind} da viatura ${d.plate}: validade ${d.expiry.split('-').reverse().join('/')}.`);for(const d of drivers)await emit(`license:${d.id}:${d.license_expiry}:${manager.id}`,manager.id,'Validade de carta',`Carta de ${d.name}: validade ${d.license_expiry.split('-').reverse().join('/')}.`);for(const m of revisions)await emit(`revision:${m.id}:${m.next_revision}:${manager.id}`,manager.id,'Próxima revisão',`A revisão da viatura ${m.plate} está prevista para ${m.next_revision.split('-').reverse().join('/')}.`);}
 const taskDue=(await db.query("SELECT t.id,t.assignee_id,t.supervisor_id,t.board_id,t.due_date,t.due_date<CURRENT_DATE overdue,CURRENT_DATE today FROM tasks t WHERE t.status<>'done' AND t.due_date<=CURRENT_DATE+7")).rows;
 for(const t of taskDue)for(const user of new Set<number|null>([t.assignee_id,t.supervisor_id,t.board_id]))if(user&&(await db.query('SELECT 1 FROM users WHERE id=$1 AND active AND deleted_at IS NULL',[user])).rowCount)await emit(`task-due:${t.id}:${t.due_date}:${t.today}:${user}`,user,t.overdue?'Tarefas · Prazo ultrapassado':'Tarefas · Prazo a aproximar-se',`Tarefa T-${String(t.id).padStart(6,'0')}: prazo ${t.due_date.split('-').reverse().join('/')}. Consulte o módulo de Tarefas.`, 'tasks');
 const processDue=(await db.query("SELECT p.*,CURRENT_DATE today FROM administrative_processes p WHERE p.status IN ('submitted','analysis','returned','clarification') AND p.due_date<=CURRENT_DATE+2")).rows;
 for(const p of processDue){const step=p.workflow_snapshot[p.step];const people=(await db.query('SELECT DISTINCT user_id FROM process_grants WHERE (expires_at IS NULL OR expires_at>now()) AND (type_id IS NULL OR type_id=$1) AND (department_id IS NULL OR department_id=$2) AND role=$3',[p.type_id,step?.department_id??p.responsible_department_id??p.department_id,step?.role??null])).rows.map(r=>r.user_id);for(const user of new Set<number>([p.owner_id,...people]))await emit(`process-due:${p.id}:${p.due_date}:${p.today}:${user}`,user,'Processos · Prazo de resposta',`O processo PRO-${String(p.id).padStart(6,'0')} tem um prazo de resposta a acompanhar. Consulte a sua área reservada.`,'processes');}
 // Alertas de RH (DGRH): estágios a terminar (15 dias) e documentos de colaborador a expirar
 const endingInternships=(await db.query("SELECT i.id,i.full_name,i.department_id,i.end_date,CURRENT_DATE today FROM hr_internships i WHERE i.status='active' AND i.end_date<=CURRENT_DATE+15")).rows;
 for(const item of endingInternships){
  const hrs=(await db.query("SELECT DISTINCT user_id FROM process_grants WHERE role IN ('hr','hr_director') AND (expires_at IS NULL OR expires_at>now()) AND (department_id IS NULL OR department_id=$1)",[item.department_id])).rows.map(r=>r.user_id);
  const dateStr=String(item.end_date).slice(0,10).split('-').reverse().join('/');
  for(const user of hrs)await emit(`hr-intern-end:${item.id}:${item.end_date}:${item.today}:${user}`,user,'RH · Estágio a terminar',`O estágio de ${item.full_name} termina em ${dateStr}.`,'processes');
 }
 const expiringHrDocs=(await db.query("SELECT d.id,d.doc_type,d.expiry_date,u.name,u.department_id FROM hr_employee_documents d JOIN users u ON u.id=d.user_id WHERE u.active AND u.deleted_at IS NULL AND d.expiry_date IS NOT NULL AND d.expiry_date<=CURRENT_DATE+$1::integer",[settings.document_alert_days])).rows;
 for(const d of expiringHrDocs){
  const hrs=(await db.query("SELECT DISTINCT user_id FROM process_grants WHERE role IN ('hr','hr_director') AND (expires_at IS NULL OR expires_at>now()) AND (department_id IS NULL OR department_id=$1)",[d.department_id])).rows.map(r=>r.user_id);
  const dateStr=String(d.expiry_date).slice(0,10).split('-').reverse().join('/');
  for(const user of hrs)await emit(`hr-doc-exp:${d.id}:${d.expiry_date}:${user}`,user,'RH · Validade de documento',`Um documento (${d.doc_type}) de ${d.name} expira em ${dateStr}.`,'processes');
 }
 await db.query('DELETE FROM sessions WHERE expires_at<now()');await db.query('DELETE FROM password_reset_tokens WHERE expires_at<now()');await db.query("DELETE FROM login_attempts WHERE created_at<now()-interval '1 day'");
 await db.query('DELETE FROM mfa_challenges WHERE expires_at<now()');
 // SP-12.09: alertas de prazo nos registos de área
 const recordsDue=(await db.query(`
  SELECT r.id,r.workspace_code,r.title,r.record_type,r.end_date,r.responsible_id,
         r.end_date<CURRENT_DATE AS overdue, CURRENT_DATE AS today
  FROM institutional_area_records r
  WHERE r.deleted_at IS NULL
    AND r.end_date IS NOT NULL
    AND r.status IN ('active','scheduled')
    AND r.end_date<=CURRENT_DATE+7
    AND r.responsible_id IS NOT NULL`)).rows;
 for(const rec of recordsDue){
  const dateStr=(rec.end_date as Date|string).toString().slice(0,10).split('-').reverse().join('/');
  await emit(
   `record-due:${rec.id}:${rec.end_date}:${rec.today}:${rec.responsible_id}`,
   rec.responsible_id,
   rec.overdue?'Registos · Prazo ultrapassado':'Registos · Prazo a aproximar-se',
   `${rec.record_type} "${rec.title}" (${rec.workspace_code}): prazo ${dateStr}.`,
  );
 }
 await db.query("DELETE FROM health_checks WHERE checked_at<now()-interval '7 days'");
 // registar execução bem-sucedida do worker
 const queueDepth=(await db.query("SELECT COUNT(*) n FROM email_outbox WHERE sent_at IS NULL AND failed_at IS NULL AND next_attempt_at<=now()")).rows[0].n as string;
 const status=Number(queueDepth)>50?'warning':'ok';
 const detail=Number(queueDepth)>50?`Fila de email com ${queueDepth} mensagens pendentes`:null;
 await db.query("INSERT INTO health_checks(component,status,detail) VALUES('worker',$1,$2)",[status,detail]);
 // SP-19.08: alerta de disponibilidade via webhook se configurado
 if(status!=='ok'&&process.env.HEALTH_ALERT_WEBHOOK){
  const webhookUrl=process.env.HEALTH_ALERT_WEBHOOK;
  try{
   await fetch(webhookUrl,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({status,detail,checked_at:new Date().toISOString(),component:'worker'}),signal:AbortSignal.timeout(8000)});
  }catch{/* webhook opcional, falha silenciosa */}
 }
});}
export async function deliver(){if(!process.env.SMTP_HOST)return 0;const transport=nodemailer.createTransport({host:process.env.SMTP_HOST,port:Number(process.env.SMTP_PORT||587),secure:process.env.SMTP_SECURE==='1',auth:process.env.SMTP_USER?{user:process.env.SMTP_USER,pass:process.env.SMTP_PASSWORD}:undefined,connectionTimeout:10000,socketTimeout:15000});let count=0;for(let i=0;i<20;i++){const had=await transaction(async db=>{const row=(await db.query('SELECT * FROM email_outbox WHERE sent_at IS NULL AND failed_at IS NULL AND next_attempt_at<=now() ORDER BY id FOR UPDATE SKIP LOCKED LIMIT 1')).rows[0];if(!row)return false;if(row.module!==null&&!(await db.query('SELECT 1 FROM users WHERE id=$1 AND active AND deleted_at IS NULL AND $2=ANY(modules) AND email=$3',[row.user_id,row.module,row.recipient])).rowCount){await db.query('UPDATE email_outbox SET failed_at=now() WHERE id=$1',[row.id]);return true;}try{await transport.sendMail({from:process.env.SMTP_FROM||'INSP Transporte <transportes@insp.cv>',to:row.recipient,subject:row.subject,text:row.body});await db.query('UPDATE email_outbox SET sent_at=now(),attempts=attempts+1 WHERE id=$1',[row.id]);count++;}catch{await db.query("UPDATE email_outbox SET attempts=attempts+1,next_attempt_at=now()+((attempts+1)*interval '5 minutes'),failed_at=CASE WHEN attempts>=4 THEN now() ELSE NULL END WHERE id=$1",[row.id]);}return true;});if(!had)break;}transport.close();return count;}
if(process.argv[1]?.endsWith('/worker/src/index.ts')||process.argv[1]?.endsWith('/worker/src/index.js')){let running=false;const tick=async()=>{if(running)return;running=true;try{await schedule();await deliver();}catch(error){console.error('Falha nas tarefas automáticas:',error instanceof Error?error.message:'erro');}finally{running=false;}};await tick();const timer=setInterval(tick,60000);const stop=async()=>{clearInterval(timer);await pool.end();process.exit(0);};process.on('SIGTERM',stop);process.on('SIGINT',stop);console.log(process.env.SMTP_HOST?'Worker ativo.':'Worker ativo. SMTP não configurado; emails ficam em fila.');}
