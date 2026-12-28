import 'dotenv/config';
import pg from 'pg';

const url=new URL(process.env.DATABASE_URL||'');
if(process.platform!=='linux'||url.hostname!=='127.0.0.1'||url.port!=='55432'||url.pathname!=='/insp_dev'){
 throw Error('Este procedimento é exclusivo da base local de desenvolvimento insp_dev.');
}

const client=new pg.Client({connectionString:url.href});
await client.connect();
try{
 await client.query('BEGIN');
 await client.query('SELECT pg_advisory_xact_lock(8102028)');
 const admin=(await client.query(`SELECT u.id FROM users u JOIN user_roles r ON r.user_id=u.id
  WHERE u.email='admin@insp.test' AND r.role='admin' AND u.active AND u.deleted_at IS NULL FOR UPDATE OF u`)).rows[0];
 if(!admin)throw Error('Administrador local admin@insp.test não encontrado.');
 let board=(await client.query(`SELECT w.unit_id FROM institutional_workspaces w
  WHERE w.code='conselho' AND w.active`)).rows[0];
 if(!board){
  board=(await client.query(`INSERT INTO task_units(name,kind,parent_id,active)
   VALUES('Conselho Diretivo','board',NULL,true) RETURNING id AS unit_id`)).rows[0];
  await client.query(`INSERT INTO institutional_workspaces(code,name,unit_id,active)
   VALUES('conselho','Conselho Diretivo',$1,true)`,[board.unit_id]);
 }
 const existing=(await client.query(`SELECT id FROM institutional_memberships
  WHERE user_id=$1 AND unit_id=$2 AND revoked_at IS NULL
  AND valid_from<=CURRENT_DATE AND (valid_until IS NULL OR valid_until>=CURRENT_DATE)
  FOR UPDATE`,[admin.id,board.unit_id])).rows[0];
 if(!existing){
  const membership=(await client.query(`INSERT INTO institutional_memberships
   (user_id,unit_id,responsibility,valid_from,valid_until,created_by,justification)
   VALUES($1,$2,'Membro institucional do Conselho Diretivo',CURRENT_DATE,NULL,$1,
   'Atribuição institucional autorizada para a administração e validação da plataforma.')
   RETURNING id`,[admin.id,board.unit_id])).rows[0];
  await client.query(`INSERT INTO audit_logs(actor_id,action,entity,entity_id,data)
   VALUES($1,'grant','institutional_memberships',$2,$3)`,
   [admin.id,membership.id,JSON.stringify({development_authorization:true,workspace:'conselho'})]);
 }
 await client.query('COMMIT');
 console.log(existing?'Administrador já está vinculado ao Conselho Diretivo.':'Administrador vinculado ao Conselho Diretivo.');
}catch(error){
 await client.query('ROLLBACK');
 throw error;
}finally{
 await client.end();
}
