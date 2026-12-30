import type {FastifyInstance,FastifyRequest} from 'fastify';
import {mkdir,readFile,unlink,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {z} from 'zod';
import {pool,transaction,audit,type DB} from '../../../packages/database/index.js';
import {requireUser,fail,token} from './security.js';
import {uploadDir} from './fleet-routes.js';
import {documentMime} from './private-documents.js';

const idOf=(r:FastifyRequest)=>z.coerce.number().int().positive().parse((r.params as {id:string}).id);
const csvCell=(s:unknown)=>'"'+String(s??'').replace(/^[=+@-]/,"'").replaceAll('"','""')+'"';

async function appAccess(db:DB,userId:number,roles:string[]=[]){
  const isAdmin=roles.includes('admin');
  const gs=(await db.query("SELECT role,department_id FROM process_grants WHERE user_id=$1 AND role IN ('hr','hr_director') AND (expires_at IS NULL OR expires_at>now())",[userId])).rows;
  const global=isAdmin||gs.some(g=>g.department_id===null);
  return {ok:global,isAdmin};
}

const appStatusEnum=z.enum(['new','screening','shortlisted','interview','selected','rejected','talent_pool','archived']);
const optionalEmail=z.string().trim().max(160).default('').refine(v=>!v||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),{message:'Formato de email inválido.'});

const applicationV2Schema=z.object({
  year:z.number().int().min(2000).max(2200),
  full_name:z.string().trim().min(2).max(160),
  birth_date:z.string().date().nullable().default(null),
  nationality:z.string().trim().max(100).default('Cabo-verdiana'),
  locality:z.string().trim().max(120).default(''),
  email:optionalEmail,
  phone:z.string().trim().max(50).default(''),
  application_date:z.string().date(),
  education_level:z.string().trim().max(160).default(''),
  course:z.string().trim().max(160).default(''),
  institution:z.string().trim().max(200).default(''),
  training_area:z.string().trim().max(160).default(''),
  specialization:z.string().trim().max(160).default(''),
  completion_year:z.number().int().min(1950).max(2100).nullable().default(null),
  experience_summary:z.string().trim().max(2000).default(''),
  years_experience:z.number().min(0).max(70).nullable().default(null),
  skills:z.string().trim().max(1000).default(''),
  interest_area:z.string().trim().max(160).default(''),
  desired_position:z.string().trim().max(160).default(''),
  availability:z.string().trim().max(120).default(''),
  status:appStatusEnum.default('new'),
  notes:z.string().trim().max(2000).default(''),
  evaluation_notes:z.string().trim().max(2000).default(''),
  evaluation_score:z.number().min(0).max(20).nullable().default(null),
  decision_note:z.string().trim().max(1000).default(''),
  internal_notes:z.string().trim().max(2000).default(''),
  retention_until:z.string().date().nullable().default(null),
});

export async function hrApplicationsRoutes(app:FastifyInstance){
  app.get('/api/hr/applications-v2',async r=>{
    const actor=requireUser(r),acc=await appAccess(pool,actor.id,actor.roles);
    if(!acc.ok)fail(403,'As candidaturas voluntárias exigem âmbito global de Recursos Humanos.');
    const q=z.object({
      year:z.coerce.number().int().min(2000).max(2200).optional(),
      status:z.string().optional(),
      talent_pool:z.enum(['true','false']).optional(),
      q:z.string().trim().max(120).optional(),
    }).parse(r.query);
    const rows=(await pool.query(
      `SELECT a.*,
              (SELECT count(*)::int FROM hr_application_documents d WHERE d.application_id=a.id) doc_count,
              (SELECT count(*)::int FROM hr_application_interviews iv WHERE iv.application_id=a.id) interview_count
       FROM hr_voluntary_applications a
       WHERE ($1::int IS NULL OR a.year=$1)
         AND ($2::text IS NULL OR a.status=$2)
         AND ($3::boolean IS NOT TRUE OR a.status='talent_pool')
       ORDER BY a.application_date DESC,a.id DESC`,
      [q.year??null,q.status||null,q.talent_pool==='true'],
    )).rows;
    const needle=(q.q||'').toLowerCase();
    const items=needle
      ?rows.filter(x=>`${x.full_name} ${x.email||''} ${x.phone||''} ${x.education_level||''} ${x.course||''} ${x.training_area||''} ${x.skills||''} ${x.interest_area||''} ${x.desired_position||''}`.toLowerCase().includes(needle))
      :rows;
    return {items};
  });

  app.get('/api/hr/applications-v2/:id',async r=>{
    const actor=requireUser(r),id=idOf(r),acc=await appAccess(pool,actor.id,actor.roles);
    if(!acc.ok)fail(403,'Sem permissão global de Recursos Humanos.');
    const appRow=(await pool.query('SELECT * FROM hr_voluntary_applications WHERE id=$1',[id])).rows[0];
    if(!appRow)fail(404,'Candidatura inexistente.');
    const [documents,interviews,history]=await Promise.all([
      pool.query('SELECT d.*,u.name uploaded_by_name FROM hr_application_documents d LEFT JOIN users u ON u.id=d.uploaded_by WHERE d.application_id=$1 ORDER BY d.created_at DESC,d.id DESC',[id]),
      pool.query('SELECT iv.*,u.name created_by_name FROM hr_application_interviews iv LEFT JOIN users u ON u.id=iv.created_by WHERE iv.application_id=$1 ORDER BY iv.scheduled_at DESC,iv.id DESC',[id]),
      pool.query('SELECT h.*,u.name actor_name FROM hr_application_history h LEFT JOIN users u ON u.id=h.actor_id WHERE h.application_id=$1 ORDER BY h.created_at DESC,h.id DESC',[id]),
    ]);
    return {application:appRow,documents:documents.rows,interviews:interviews.rows,history:history.rows};
  });

  app.post('/api/hr/applications-v2',async r=>{
    const actor=requireUser(r),b=applicationV2Schema.parse(r.body);
    const id=await transaction(async db=>{
      const acc=await appAccess(db,actor.id,actor.roles);if(!acc.ok)fail(403,'Sem permissão global de Recursos Humanos.');
      if(b.email){
        const dup=(await db.query('SELECT id FROM hr_voluntary_applications WHERE lower(email)=lower($1) AND year=$2',[b.email,b.year])).rows[0];
        if(dup)fail(409,`Já existe uma candidatura com o e-mail «${b.email}» registada em ${b.year}.`);
      }
      const row=(await db.query(
        `INSERT INTO hr_voluntary_applications(
           year,full_name,birth_date,nationality,locality,email,phone,application_date,
           education_level,course,institution,training_area,specialization,completion_year,
           experience_summary,years_experience,skills,interest_area,desired_position,availability,
           status,notes,evaluation_notes,evaluation_score,decision_note,internal_notes,retention_until,
           created_by,updated_by
         ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$28) RETURNING id`,
        [
          b.year,b.full_name,b.birth_date,b.nationality,b.locality,b.email,b.phone,b.application_date,
          b.education_level,b.course,b.institution,b.training_area,b.specialization,b.completion_year,
          b.experience_summary,b.years_experience,b.skills,b.interest_area,b.desired_position,b.availability,
          b.status,b.notes,b.evaluation_notes,b.evaluation_score,b.decision_note,b.internal_notes,b.retention_until,
          actor.id,
        ],
      )).rows[0];
      await db.query('INSERT INTO hr_application_history(application_id,action,to_status,note,actor_id) VALUES($1,$2,$3,$4,$5)',[row.id,'created',b.status,'Candidatura registada',actor.id]);
      await audit(db,actor.id,'create','hr_voluntary_applications',row.id,{full_name:b.full_name,status:b.status});
      return row.id;
    });
    return {id,message:'Candidatura registada com sucesso.'};
  });

  app.patch('/api/hr/applications-v2/:id',async r=>{
    const actor=requireUser(r),id=idOf(r),b=applicationV2Schema.parse(r.body);
    await transaction(async db=>{
      const acc=await appAccess(db,actor.id,actor.roles);if(!acc.ok)fail(403,'Sem permissão global de Recursos Humanos.');
      const old=(await db.query('SELECT * FROM hr_voluntary_applications WHERE id=$1 FOR UPDATE',[id])).rows[0];
      if(!old)fail(404,'Candidatura inexistente.');
      await db.query(
        `UPDATE hr_voluntary_applications SET
           year=$1,full_name=$2,birth_date=$3,nationality=$4,locality=$5,email=$6,phone=$7,application_date=$8,
           education_level=$9,course=$10,institution=$11,training_area=$12,specialization=$13,completion_year=$14,
           experience_summary=$15,years_experience=$16,skills=$17,interest_area=$18,desired_position=$19,availability=$20,
           status=$21,notes=$22,evaluation_notes=$23,evaluation_score=$24,decision_note=$25,internal_notes=$26,retention_until=$27,
           updated_by=$28,updated_at=now()
         WHERE id=$29`,
        [
          b.year,b.full_name,b.birth_date,b.nationality,b.locality,b.email,b.phone,b.application_date,
          b.education_level,b.course,b.institution,b.training_area,b.specialization,b.completion_year,
          b.experience_summary,b.years_experience,b.skills,b.interest_area,b.desired_position,b.availability,
          b.status,b.notes,b.evaluation_notes,b.evaluation_score,b.decision_note,b.internal_notes,b.retention_until,
          actor.id,id,
        ],
      );
      if(old.status!==b.status){
        await db.query('INSERT INTO hr_application_history(application_id,action,from_status,to_status,note,actor_id) VALUES($1,$2,$3,$4,$5,$6)',[id,'status_changed',old.status,b.status,b.decision_note||'Estado alterado',actor.id]);
      }else{
        await db.query('INSERT INTO hr_application_history(application_id,action,to_status,note,actor_id) VALUES($1,$2,$3,$4,$5)',[id,'updated',b.status,'Ficha atualizada',actor.id]);
      }
      await audit(db,actor.id,'update','hr_voluntary_applications',id,{full_name:b.full_name,from_status:old.status,to_status:b.status});
    });
    return {message:'Candidatura atualizada com sucesso.'};
  });

  app.post('/api/hr/applications-v2/:id/status',async r=>{
    const actor=requireUser(r),id=idOf(r);
    const b=z.object({status:appStatusEnum,note:z.string().trim().max(1000).default('')}).parse(r.body);
    await transaction(async db=>{
      const acc=await appAccess(db,actor.id,actor.roles);if(!acc.ok)fail(403,'Sem permissão global de Recursos Humanos.');
      const old=(await db.query('SELECT status FROM hr_voluntary_applications WHERE id=$1 FOR UPDATE',[id])).rows[0];
      if(!old)fail(404,'Candidatura inexistente.');
      await db.query('UPDATE hr_voluntary_applications SET status=$1,decision_note=CASE WHEN $2<>\'\' THEN $2 ELSE decision_note END,updated_by=$3,updated_at=now() WHERE id=$4',[b.status,b.note,actor.id,id]);
      await db.query('INSERT INTO hr_application_history(application_id,action,from_status,to_status,note,actor_id) VALUES($1,$2,$3,$4,$5,$6)',[id,'status_changed',old.status,b.status,b.note||'Alteração de estado',actor.id]);
      await audit(db,actor.id,'status_change','hr_voluntary_applications',id,{from:old.status,to:b.status});
    });
    return {message:'Estado da candidatura atualizado.'};
  });

  // Documentos da candidatura
  app.post('/api/hr/applications-v2/:id/documents',async r=>{
    const actor=requireUser(r),id=idOf(r);
    const acc=await appAccess(pool,actor.id,actor.roles);if(!acc.ok)fail(403,'Sem permissão global de Recursos Humanos.');
    const q=z.object({doc_type:z.enum(['cv','hab_cert','training_cert','cover_letter','other']).default('other'),title:z.string().trim().max(160).default('')}).parse(r.query);
    const part=await r.file();if(!part)fail(400,'Selecione um ficheiro PDF, JPG ou PNG.');
    const bytes=await part.toBuffer();if(bytes.length>8*1024*1024)fail(400,'O ficheiro não pode exceder 8 MB.');
    const mime=await documentMime(bytes);
    if(!['application/pdf','image/png','image/jpeg'].includes(mime))fail(400,'Apenas PDF, JPG ou PNG são permitidos.');
    const name=path.basename(part.filename).slice(0,180),stored=token();
    const dir=path.join(uploadDir(),'hr-applications');
    await mkdir(dir,{recursive:true,mode:0o700});
    await writeFile(path.join(dir,stored),bytes,{flag:'wx',mode:0o600});
    try{
      await transaction(async db=>{
        if(!(await db.query('SELECT 1 FROM hr_voluntary_applications WHERE id=$1',[id])).rowCount)fail(404,'Candidatura inexistente.');
        await db.query('INSERT INTO hr_application_documents(application_id,doc_type,title,file_stored_name,file_original_name,file_mime,file_size,uploaded_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[id,q.doc_type,q.title,stored,name,mime,bytes.length,actor.id]);
        await db.query('INSERT INTO hr_application_history(application_id,action,note,actor_id) VALUES($1,$2,$3,$4)',[id,'doc_uploaded',`${q.doc_type}: ${name}`,actor.id]);
      });
    }catch(e){await unlink(path.join(dir,stored)).catch(()=>{});throw e;}
    return {message:'Documento anexado em armazenamento privado.'};
  });

  app.get('/api/hr/applications-v2/:id/documents/:docId/file',async(r,reply)=>{
    const actor=requireUser(r),id=idOf(r),docId=z.coerce.number().int().positive().parse((r.params as {docId:string}).docId);
    const acc=await appAccess(pool,actor.id,actor.roles);if(!acc.ok)fail(403,'Sem permissão global de Recursos Humanos.');
    const row=(await pool.query('SELECT * FROM hr_application_documents WHERE id=$1 AND application_id=$2',[docId,id])).rows[0];
    if(!row)fail(404,'Documento inexistente.');
    const inline=(r.query as {inline?:string})?.inline==='1';
    const previewable=inline&&(row.file_mime==='application/pdf'||row.file_mime.startsWith('image/'));
    const csp=previewable?"default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; frame-ancestors 'self'":"default-src 'none'; sandbox";
    return reply.type(row.file_mime).header('Content-Security-Policy',csp).header('Content-Disposition',`${previewable?'inline':'attachment'}; filename*=UTF-8''${encodeURIComponent(row.file_original_name)}`).send(await readFile(path.join(uploadDir(),'hr-applications',row.file_stored_name)));
  });

  app.delete('/api/hr/applications-v2/:id/documents/:docId',async r=>{
    const actor=requireUser(r),id=idOf(r),docId=z.coerce.number().int().positive().parse((r.params as {docId:string}).docId);
    let stored:string|null=null;
    await transaction(async db=>{
      const acc=await appAccess(db,actor.id,actor.roles);if(!acc.ok)fail(403,'Sem permissão global de Recursos Humanos.');
      const old=(await db.query('SELECT * FROM hr_application_documents WHERE id=$1 AND application_id=$2 FOR UPDATE',[docId,id])).rows[0];
      if(!old)fail(404,'Documento inexistente.');
      stored=old.file_stored_name;
      await db.query('DELETE FROM hr_application_documents WHERE id=$1',[docId]);
    });
    if(stored)await unlink(path.join(uploadDir(),'hr-applications',stored)).catch(()=>{});
    return {message:'Documento removido.'};
  });

  // Gestão de entrevistas
  app.post('/api/hr/applications-v2/:id/interviews',async r=>{
    const actor=requireUser(r),id=idOf(r);
    const b=z.object({
      scheduled_at:z.string().min(10),
      interviewers:z.string().trim().max(250).default(''),
      modality:z.enum(['presencial','online','telefone']).default('presencial'),
      notes:z.string().trim().max(1000).default(''),
      result:z.string().trim().max(500).default(''),
      status:z.enum(['pending','completed','cancelled']).default('pending'),
    }).parse(r.body);
    await transaction(async db=>{
      const acc=await appAccess(db,actor.id,actor.roles);if(!acc.ok)fail(403,'Sem permissão global de Recursos Humanos.');
      if(!(await db.query('SELECT 1 FROM hr_voluntary_applications WHERE id=$1',[id])).rowCount)fail(404,'Candidatura inexistente.');
      await db.query('INSERT INTO hr_application_interviews(application_id,scheduled_at,interviewers,modality,notes,result,status,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[id,b.scheduled_at,b.interviewers,b.modality,b.notes,b.result,b.status,actor.id]);
      await db.query("UPDATE hr_voluntary_applications SET status=CASE WHEN status IN ('new','screening','shortlisted') THEN 'interview' ELSE status END,updated_at=now() WHERE id=$1",[id]);
      await db.query('INSERT INTO hr_application_history(application_id,action,note,actor_id) VALUES($1,$2,$3,$4)',[id,'interview_scheduled',`Entrevista (${b.modality}): ${b.scheduled_at}`,actor.id]);
    });
    return {message:'Entrevista agendada.'};
  });

  app.delete('/api/hr/applications-v2/:id/interviews/:ivId',async r=>{
    const actor=requireUser(r),id=idOf(r),ivId=z.coerce.number().int().positive().parse((r.params as {ivId:string}).ivId);
    const acc=await appAccess(pool,actor.id,actor.roles);if(!acc.ok)fail(403,'Sem permissão global de Recursos Humanos.');
    await pool.query('DELETE FROM hr_application_interviews WHERE id=$1 AND application_id=$2',[ivId,id]);
    return {message:'Entrevista removida.'};
  });

  // Exportação CSV
  app.get('/api/hr/applications-v2/export.csv',async(r,reply)=>{
    const actor=requireUser(r),acc=await appAccess(pool,actor.id,actor.roles);
    if(!acc.ok)fail(403,'Sem permissão global de Recursos Humanos.');
    const q=z.object({year:z.coerce.number().int().min(2000).max(2200).optional(),talent_pool:z.enum(['true','false']).optional()}).parse(r.query);
    const rows=(await pool.query(
      "SELECT full_name,email,phone,nationality,application_date,education_level,course,interest_area,desired_position,years_experience,status,evaluation_score FROM hr_voluntary_applications WHERE ($1::int IS NULL OR year=$1) AND ($2::boolean IS NOT TRUE OR status='talent_pool') ORDER BY application_date DESC",
      [q.year??null,q.talent_pool==='true'],
    )).rows;
    const csv='\uFEFF'+[['Nome','Email','Telefone','Nacionalidade','Data','Habilitação','Curso','Área Interesse','Vaga','Anos Exp.','Estado','Nota'],...rows.map(x=>[x.full_name,x.email,x.phone,x.nationality,String(x.application_date||'').slice(0,10),x.education_level,x.course,x.interest_area,x.desired_position,x.years_experience??'',x.status,x.evaluation_score??''])].map(row=>row.map(csvCell).join(';')).join('\r\n');
    return reply.type('text/csv; charset=utf-8').header('Content-Disposition',`attachment; filename="candidaturas${q.talent_pool==='true'?'-banco-talentos':''}.csv"`).send(csv);
  });
}
