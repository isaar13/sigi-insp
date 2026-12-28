import 'dotenv/config';
import pg from 'pg';

const email=process.argv[2]?.trim().toLowerCase();
if(!email)throw Error('Indique o e-mail da vogal: node scripts/associar-vogal-conselho-local.mjs elisabete.lima@insp.gov.cv');
const url=new URL(process.env.DATABASE_URL||'');
if(process.platform!=='linux'||url.hostname!=='127.0.0.1'||url.port!=='55432'||url.pathname!=='/insp_dev'){
 throw Error('Este procedimento é exclusivo da base local de desenvolvimento insp_dev.');
}
const client=new pg.Client({connectionString:url.href});
await client.connect();
try{
 await client.query('BEGIN');
 await client.query('SELECT pg_advisory_xact_lock(8102028)');
 const actor=(await client.query(`SELECT u.id FROM users u JOIN user_roles r ON r.user_id=u.id
  WHERE u.email='admin@insp.test' AND r.role='admin' AND u.active AND u.deleted_at IS NULL FOR UPDATE OF u`)).rows[0];
 const user=(await client.query(`SELECT id,name,email,modules FROM users
  WHERE lower(email)=lower($1) AND active AND deleted_at IS NULL FOR UPDATE`,[email])).rows[0];
 if(!actor)throw Error('Administrador local admin@insp.test não encontrado.');
 if(!user)throw Error(`Conta ativa não encontrada para ${email}.`);
 const board=(await client.query(`SELECT unit_id FROM institutional_workspaces
  WHERE code='conselho' AND active`)).rows[0];
 if(!board)throw Error('Prepare primeiro o Conselho Diretivo.');
 const existing=(await client.query(`SELECT id FROM institutional_memberships
  WHERE user_id=$1 AND unit_id=$2 AND revoked_at IS NULL
  AND valid_from<=CURRENT_DATE AND (valid_until IS NULL OR valid_until>=CURRENT_DATE) FOR UPDATE`,
  [user.id,board.unit_id])).rows[0];
 let membershipId=existing?.id;
 if(!membershipId){
  membershipId=(await client.query(`INSERT INTO institutional_memberships
   (user_id,unit_id,responsibility,valid_from,valid_until,created_by,justification)
   VALUES($1,$2,'Vogal do Conselho Diretivo',CURRENT_DATE,NULL,$3,
   'Vínculo institucional atribuído à conta do Vogal para validação da plataforma.')
   RETURNING id`,[user.id,board.unit_id,actor.id])).rows[0].id;
 }
 if(!user.modules.includes('tasks')){
  await client.query(`UPDATE users SET modules=array_append(modules,'tasks') WHERE id=$1`,[user.id]);
 }
 const grant=(await client.query(`SELECT id FROM task_grants
  WHERE user_id=$1 AND role='board' AND unit_id IS NULL FOR UPDATE`,[user.id])).rows[0];
 let grantId=grant?.id;
 if(!grantId){
  grantId=(await client.query(`INSERT INTO task_grants(user_id,role,unit_id)
   VALUES($1,'board',NULL) RETURNING id`,[user.id])).rows[0].id;
 }
 await client.query(`INSERT INTO audit_logs(actor_id,action,entity,entity_id,data)
  VALUES($1,'grant','institutional_memberships',$2,$3)`,
  [actor.id,membershipId,JSON.stringify({workspace:'conselho',user_id:user.id,email,responsibility:'Vogal do Conselho Diretivo'})]);
 await client.query(`INSERT INTO audit_logs(actor_id,action,entity,entity_id,data)
  VALUES($1,'grant','task_grants',$2,$3)`,
  [actor.id,grantId,JSON.stringify({user_id:user.id,role:'board',unit_id:null,source:'institutional_board_assignment'})]);
 await client.query('COMMIT');
 console.log(`${user.name} vinculada ao Conselho Diretivo e com perfil Conselho Diretivo em Tarefas.`);
}catch(error){
 await client.query('ROLLBACK');
 throw error;
}finally{
 await client.end();
}
