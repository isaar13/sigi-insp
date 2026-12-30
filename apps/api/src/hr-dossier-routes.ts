import type {FastifyInstance,FastifyRequest} from 'fastify';
import {mkdir,readFile,unlink,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {z} from 'zod';
import {pool,transaction,audit,type DB} from '../../../packages/database/index.js';
import {requireUser,requireRoles,fail,token} from './security.js';
import {uploadDir} from './fleet-routes.js';
import {documentMime} from './private-documents.js';

const idOf=(r:FastifyRequest)=>z.coerce.number().int().positive().parse((r.params as {id:string}).id);

async function hasHrAccess(db:DB,userId:number,roles:string[]=[]){
  const u=(await db.query('SELECT id FROM users WHERE id=$1 AND active AND deleted_at IS NULL',[userId])).rows[0];
  if(!u)return {ok:false,isAdmin:false,canSensitive:false};
  const isAdmin=roles.includes('admin');
  const gs=(await db.query("SELECT role,department_id FROM process_grants WHERE user_id=$1 AND (expires_at IS NULL OR expires_at>now())",[userId])).rows;
  const isHr=gs.some(g=>g.role==='hr'||g.role==='hr_director');
  const canSensitive=isAdmin||gs.some(g=>g.role==='hr_director'||g.role==='medical');
  return {ok:isAdmin||isHr,isAdmin,canSensitive};
}

export async function hrDossierRoutes(app:FastifyInstance){
  // ── 1) Leitura completa das Tabelas Auxiliares para seletores da Ficha ──
  app.get('/api/hr/aux',async r=>{
    const actor=requireUser(r);
    const access=await hasHrAccess(pool,actor.id,actor.roles);
    if(!access.ok)fail(403,'Acesso reservado aos Recursos Humanos.');
    const includeInactive=(r.query as {all?:string})?.all==='1'&&access.isAdmin;
    const w=includeInactive?'':'WHERE active=true';
    const [countries,islands,municipalities,parishes,lookups,docTypes,departments]=await Promise.all([
      pool.query(`SELECT id,code,name,nationality,active,sort_order FROM hr_countries ${w} ORDER BY sort_order,name`),
      pool.query(`SELECT id,country_id,name,active FROM hr_islands ${w} ORDER BY name`),
      pool.query(`SELECT id,island_id,name,active FROM hr_municipalities ${w} ORDER BY name`),
      pool.query(`SELECT id,municipality_id,name,active FROM hr_parishes ${w} ORDER BY name`),
      pool.query(`SELECT id,catalog,code,label,active,sort_order FROM hr_lookup_items ${w} ORDER BY catalog,sort_order,label`),
      pool.query(`SELECT id,category,code,name,requires_expiry,is_sensitive,link_to_contract,is_required,active,sort_order FROM hr_document_types ${w} ORDER BY sort_order,name`),
      pool.query('SELECT id,name FROM departments ORDER BY name'),
    ]);
    return {
      countries:countries.rows,
      islands:islands.rows,
      municipalities:municipalities.rows,
      parishes:parishes.rows,
      lookups:lookups.rows,
      document_types:docTypes.rows,
      departments:departments.rows,
      can_sensitive:access.canSensitive,
      is_admin:access.isAdmin,
    };
  });

  // ── 2) CRUD Admin — Tabelas Auxiliares genéricas ──
  app.post('/api/hr/aux/lookups',async r=>{
    const actor=requireRoles(r,'admin');
    const b=z.object({
      catalog:z.enum(['professions','job_titles','categories','staff_types','establishments','work_regimes','employee_statuses']),
      label:z.string().trim().min(2).max(140),
      code:z.string().trim().max(60).optional(),
      sort_order:z.number().int().min(0).max(9999).default(100),
    }).parse(r.body);
    const row=(await pool.query(
      'INSERT INTO hr_lookup_items(catalog,code,label,sort_order) VALUES($1,$2,$3,$4) RETURNING *',
      [b.catalog,b.code||null,b.label,b.sort_order],
    )).rows[0];
    await audit(pool,actor.id,'create','hr_lookup_items',row.id,b);
    return {item:row,message:'Item adicionado à tabela auxiliar.'};
  });

  app.patch('/api/hr/aux/lookups/:id',async r=>{
    const actor=requireRoles(r,'admin'),id=idOf(r);
    const b=z.object({label:z.string().trim().min(2).max(140).optional(),active:z.boolean().optional(),sort_order:z.number().int().min(0).max(9999).optional()}).parse(r.body);
    const old=(await pool.query('SELECT * FROM hr_lookup_items WHERE id=$1',[id])).rows[0];
    if(!old)fail(404,'Item inexistente.');
    const row=(await pool.query(
      'UPDATE hr_lookup_items SET label=$1,active=$2,sort_order=$3,updated_at=now() WHERE id=$4 RETURNING *',
      [b.label??old.label,b.active??old.active,b.sort_order??old.sort_order,id],
    )).rows[0];
    await audit(pool,actor.id,'update','hr_lookup_items',id,b);
    return {item:row,message:'Item atualizado.'};
  });

  app.post('/api/hr/aux/document-types',async r=>{
    const actor=requireRoles(r,'admin');
    const b=z.object({
      category:z.enum(['personal_id','academic','professional','contractual','occupational_health','other']),
      code:z.string().trim().min(2).max(60).regex(/^[a-z0-9_]+$/),
      name:z.string().trim().min(2).max(140),
      requires_expiry:z.boolean().default(false),
      is_sensitive:z.boolean().default(false),
      link_to_contract:z.boolean().default(false),
      is_required:z.boolean().default(false),
    }).parse(r.body);
    const row=(await pool.query(
      'INSERT INTO hr_document_types(category,code,name,requires_expiry,is_sensitive,link_to_contract,is_required) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *',
      [b.category,b.code,b.name,b.requires_expiry,b.is_sensitive,b.link_to_contract,b.is_required],
    )).rows[0];
    await audit(pool,actor.id,'create','hr_document_types',row.id,b);
    return {item:row,message:'Tipo de documento criado.'};
  });

  app.patch('/api/hr/aux/document-types/:id',async r=>{
    const actor=requireRoles(r,'admin'),id=idOf(r);
    const b=z.object({
      name:z.string().trim().min(2).max(140).optional(),
      requires_expiry:z.boolean().optional(),
      is_sensitive:z.boolean().optional(),
      link_to_contract:z.boolean().optional(),
      is_required:z.boolean().optional(),
      active:z.boolean().optional(),
    }).parse(r.body);
    const old=(await pool.query('SELECT * FROM hr_document_types WHERE id=$1',[id])).rows[0];
    if(!old)fail(404,'Tipo de documento inexistente.');
    const row=(await pool.query(
      'UPDATE hr_document_types SET name=$1,requires_expiry=$2,is_sensitive=$3,link_to_contract=$4,is_required=$5,active=$6 WHERE id=$7 RETURNING *',
      [b.name??old.name,b.requires_expiry??old.requires_expiry,b.is_sensitive??old.is_sensitive,b.link_to_contract??old.link_to_contract,b.is_required??old.is_required,b.active??old.active,id],
    )).rows[0];
    await audit(pool,actor.id,'update','hr_document_types',id,b);
    return {item:row,message:'Tipo de documento atualizado.'};
  });

  app.post('/api/hr/aux/countries',async r=>{
    const actor=requireRoles(r,'admin');
    const b=z.object({code:z.string().trim().min(2).max(10).toUpperCase(),name:z.string().trim().min(2).max(120),nationality:z.string().trim().max(120).default('')}).parse(r.body);
    const row=(await pool.query('INSERT INTO hr_countries(code,name,nationality) VALUES($1,$2,$3) RETURNING *',[b.code,b.name,b.nationality])).rows[0];
    await audit(pool,actor.id,'create','hr_countries',row.id,b);
    return {item:row,message:'País adicionado.'};
  });

  app.patch('/api/hr/aux/countries/:id',async r=>{
    const actor=requireRoles(r,'admin'),id=idOf(r);
    const b=z.object({name:z.string().trim().min(2).max(120).optional(),nationality:z.string().trim().max(120).optional(),active:z.boolean().optional()}).parse(r.body);
    const old=(await pool.query('SELECT * FROM hr_countries WHERE id=$1',[id])).rows[0];if(!old)fail(404,'País inexistente.');
    const row=(await pool.query('UPDATE hr_countries SET name=$1,nationality=$2,active=$3 WHERE id=$4 RETURNING *',[b.name??old.name,b.nationality??old.nationality,b.active??old.active,id])).rows[0];
    await audit(pool,actor.id,'update','hr_countries',id,b);
    return {item:row,message:'País atualizado.'};
  });

  app.post('/api/hr/aux/geo',async r=>{
    const actor=requireRoles(r,'admin');
    const b=z.object({level:z.enum(['island','municipality','parish']),parent_id:z.number().int().positive(),name:z.string().trim().min(2).max(120)}).parse(r.body);
    const sql=b.level==='island'
      ?'INSERT INTO hr_islands(country_id,name) VALUES($1,$2) RETURNING *'
      :b.level==='municipality'
        ?'INSERT INTO hr_municipalities(island_id,name) VALUES($1,$2) RETURNING *'
        :'INSERT INTO hr_parishes(municipality_id,name) VALUES($1,$2) RETURNING *';
    const row=(await pool.query(sql,[b.parent_id,b.name])).rows[0];
    await audit(pool,actor.id,'create',`hr_${b.level}s`,row.id,b);
    return {item:row,message:'Divisão administrativa adicionada.'};
  });

  // ── 3) Upload/pré-visualização/descarga de anexos privados em Ficha do Colaborador ──
  const attachmentTargets=[
    {path:'documents',table:'hr_employee_documents',folder:'hr-docs',sensitiveCol:true},
    {path:'contracts',table:'hr_employee_contracts',folder:'hr-contracts',sensitiveCol:false},
    {path:'career',table:'hr_employee_career_events',folder:'hr-career',sensitiveCol:false},
    {path:'qualifications',table:'hr_employee_qualifications',folder:'hr-qualifications',sensitiveCol:false},
  ] as const;

  for(const t of attachmentTargets){
    app.post(`/api/hr/employees/:userId/${t.path}/:id/file`,async r=>{
      const actor=requireUser(r),targetId=Number((r.params as {userId:string}).userId),id=idOf(r);
      const access=await hasHrAccess(pool,actor.id,actor.roles);if(!access.ok)fail(403,'Acesso reservado aos Recursos Humanos.');
      const part=await r.file();if(!part)fail(400,'Selecione um ficheiro PDF, JPG ou PNG.');
      const bytes=await part.toBuffer();if(bytes.length>8*1024*1024)fail(400,'O ficheiro não pode exceder 8 MB.');
      const mime=await documentMime(bytes);
      if(!['application/pdf','image/png','image/jpeg'].includes(mime))fail(400,'Apenas ficheiros PDF, JPG ou PNG são permitidos.');
      const name=path.basename(part.filename).slice(0,180),stored=token();
      const dir=path.join(uploadDir(),t.folder);
      await mkdir(dir,{recursive:true,mode:0o700});
      await writeFile(path.join(dir,stored),bytes,{flag:'wx',mode:0o600});
      let prev:string|null=null;
      try{
        await transaction(async db=>{
          const old=(await db.query(`SELECT * FROM ${t.table} WHERE id=$1 AND user_id=$2 FOR UPDATE`,[id,targetId])).rows[0];
          if(!old)fail(404,'Registo inexistente.');
          if(t.sensitiveCol&&old.is_sensitive&&!access.canSensitive)fail(403,'Sem permissão para alterar documentos sensíveis / saúde ocupacional.');
          prev=old.file_stored_name;
          if(t.path==='documents'){
            const nextVer=(old.version||1)+(prev?1:0);
            await db.query(
              'UPDATE hr_employee_documents SET file_stored_name=$1,file_original_name=$2,file_mime=$3,file_size=$4,version=$5,updated_by=$6,updated_at=now() WHERE id=$7',
              [stored,name,mime,bytes.length,nextVer,actor.id,id],
            );
            await db.query(
              'INSERT INTO hr_employee_document_history(document_id,action,version,doc_number,file_original_name,note,actor_id) VALUES($1,$2,$3,$4,$5,$6,$7)',
              [id,prev?'replaced':'uploaded',nextVer,old.doc_number||'',name,prev?'Documento substituído':'Ficheiro carregado',actor.id],
            );
          }else{
            await db.query(
              `UPDATE ${t.table} SET file_stored_name=$1,file_original_name=$2,file_mime=$3,file_size=$4 WHERE id=$5`,
              [stored,name,mime,bytes.length,id],
            );
          }
          await audit(db,actor.id,'upload_file',t.table,id,{user_id:targetId,name});
        });
      }catch(e){await unlink(path.join(dir,stored)).catch(()=>{});throw e;}
      if(prev)await unlink(path.join(dir,prev)).catch(()=>{});
      return {message:'Ficheiro carregado em armazenamento privado.'};
    });

    app.get(`/api/hr/employees/:userId/${t.path}/:id/file`,async(r,reply)=>{
      const actor=requireUser(r),targetId=Number((r.params as {userId:string}).userId),id=idOf(r);
      const access=await hasHrAccess(pool,actor.id,actor.roles);if(!access.ok)fail(403,'Acesso reservado aos Recursos Humanos.');
      const row=(await pool.query(`SELECT * FROM ${t.table} WHERE id=$1 AND user_id=$2`,[id,targetId])).rows[0];
      if(!row||!row.file_stored_name)fail(404,'Sem ficheiro anexado.');
      if(t.sensitiveCol&&row.is_sensitive&&!access.canSensitive)fail(403,'Documento sensível restrito à Direção de RH / Saúde Ocupacional.');
      const inline=(r.query as {inline?:string})?.inline==='1';
      const mime=row.file_mime||'application/octet-stream';
      const previewable=inline&&(mime==='application/pdf'||mime.startsWith('image/'));
      await audit(pool,actor.id,previewable?'preview_file':'download_file',t.table,id,{user_id:targetId});
      const csp=previewable?"default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; frame-ancestors 'self'":"default-src 'none'; sandbox";
      return reply.type(mime).header('Content-Security-Policy',csp).header('Content-Disposition',`${previewable?'inline':'attachment'}; filename*=UTF-8''${encodeURIComponent(row.file_original_name||'documento')}`).send(await readFile(path.join(uploadDir(),t.folder,row.file_stored_name)));
    });
  }

  // ── 4) Histórico de alterações de um documento ──
  app.get('/api/hr/employees/:userId/documents/:id/history',async r=>{
    const actor=requireUser(r),targetId=Number((r.params as {userId:string}).userId),id=idOf(r);
    const access=await hasHrAccess(pool,actor.id,actor.roles);if(!access.ok)fail(403,'Acesso reservado aos Recursos Humanos.');
    const doc=(await pool.query('SELECT is_sensitive FROM hr_employee_documents WHERE id=$1 AND user_id=$2',[id,targetId])).rows[0];
    if(!doc)fail(404,'Documento inexistente.');
    if(doc.is_sensitive&&!access.canSensitive)fail(403,'Sem permissão para aceder ao histórico deste documento sensível.');
    const rows=(await pool.query(
      'SELECT h.*,u.name actor_name FROM hr_employee_document_history h LEFT JOIN users u ON u.id=h.actor_id WHERE h.document_id=$1 ORDER BY h.created_at DESC,h.id DESC',
      [id],
    )).rows;
    return {items:rows};
  });
}
