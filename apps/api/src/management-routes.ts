import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {transaction,audit} from '../../../packages/database/index.js';
import {passwordSchema} from '../../../packages/shared/index.js';
import {fail,passwordHash,requireRoles,requireModule} from './security.js';

const idOf=(request:{params:unknown})=>z.coerce.number().int().positive().parse((request.params as {id:string}).id);

export async function managementRoutes(app:FastifyInstance){
  app.delete('/api/vehicles/:id',async request=>{
    requireModule(request,'transport');const actor=requireRoles(request,'manager','admin'),id=idOf(request);
    await transaction(async db=>{
      const vehicle=(await db.query('SELECT id,plate FROM vehicles WHERE id=$1 AND deleted_at IS NULL FOR UPDATE',[id])).rows[0];
      if(!vehicle)fail(404,'Viatura inexistente.');
      const assigned=await db.query(`SELECT 1 FROM assignments a JOIN requests r ON r.id=a.request_id WHERE a.vehicle_id=$1 AND a.active AND (r.status='in_progress' OR (r.status='approved' AND r."end">now())) LIMIT 1`,[id]);
      if(assigned.rowCount)fail(409,'A viatura tem viagens atribuídas ou em curso. Cancele ou conclua essas viagens antes de a eliminar.');
      const pending=await db.query("SELECT 1 FROM requests WHERE preferred_vehicle_id=$1 AND status='pending' LIMIT 1",[id]);
      if(pending.rowCount)fail(409,'Existem pedidos pendentes que indicam esta viatura. Resolva esses pedidos antes de a eliminar.');
      await db.query("UPDATE vehicles SET deleted_at=now(),status='inactive' WHERE id=$1",[id]);
      await audit(db,actor.id,'delete','vehicles',id,{plate:vehicle.plate,history_preserved:true});
    });
    return {message:'Viatura eliminada da lista. O histórico foi preservado.'};
  });

  app.delete('/api/users/:id',async request=>{
    const actor=requireRoles(request,'admin'),id=idOf(request);
    await transaction(async db=>{
      // O mesmo bloqueio da edição serializa alterações e protege o último administrador.
      await db.query('SELECT pg_advisory_xact_lock(8102029)');
      const user=(await db.query('SELECT id,email,active FROM users WHERE id=$1 AND deleted_at IS NULL FOR UPDATE',[id])).rows[0];
      if(!user)fail(404,'Utilizador inexistente.');
      if(id===actor.id)fail(400,'Não pode eliminar a sua própria conta.');
      const admins=await db.query("SELECT count(*)::int n FROM users u JOIN user_roles r ON r.user_id=u.id WHERE u.active AND u.deleted_at IS NULL AND r.role='admin' AND u.id<>$1",[id]);
      if(admins.rows[0].n===0)fail(400,'É necessário manter pelo menos um administrador ativo.');
      const pending=await db.query("SELECT 1 FROM requests WHERE user_id=$1 AND (status IN ('pending','in_progress') OR (status='approved' AND \"end\">now())) LIMIT 1",[id]);
      if(pending.rowCount)fail(409,'O utilizador tem pedidos pendentes ou viagens por concluir. Resolva-os antes de eliminar a conta.');
      if((await db.query("SELECT 1 FROM tasks WHERE status<>'done' AND $1 IN(assignee_id,supervisor_id,board_id) LIMIT 1",[id])).rowCount)fail(409,'O utilizador tem tarefas por concluir. Reatribua-as antes de eliminar a conta.');
      await db.query('UPDATE users SET active=false,deleted_at=now() WHERE id=$1',[id]);
      await db.query('DELETE FROM sessions WHERE user_id=$1',[id]);
      await db.query('DELETE FROM password_reset_tokens WHERE user_id=$1',[id]);
      await audit(db,actor.id,'delete','users',id,{email:user.email,history_preserved:true});
    });
    return {message:'Utilizador eliminado da lista e acesso terminado. O histórico foi preservado.'};
  });

  app.post('/api/users/:id/temporary-password',async request=>{
    const actor=requireRoles(request,'admin'),id=idOf(request);
    if(id===actor.id)fail(400,'Para alterar a sua palavra-passe, use “A minha conta”.');
    const {password}=z.object({password:passwordSchema}).parse(request.body);
    const digest=await passwordHash(password);
    await transaction(async db=>{
      const target=(await db.query('SELECT id,active FROM users WHERE id=$1 AND deleted_at IS NULL FOR UPDATE',[id])).rows[0];
      if(!target)fail(404,'Utilizador inexistente.');
      if(!target.active)fail(409,'Ative a conta antes de definir uma palavra-passe temporária.');
      await db.query('UPDATE users SET password_hash=$1,must_change_password=true WHERE id=$2',[digest,id]);
      await db.query('DELETE FROM sessions WHERE user_id=$1',[id]);
      await db.query('DELETE FROM password_reset_tokens WHERE user_id=$1',[id]);
      await audit(db,actor.id,'temporary_password','users',id,{must_change_password:true});
    });
    return {message:'Palavra-passe temporária definida. O utilizador deve alterá-la no próximo acesso.'};
  });
}
