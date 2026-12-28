import type {DB} from '../../../packages/database/index.js';
import type {InstitutionalOriginUnit} from '../../../packages/shared/institutional.js';
import {fail} from './security.js';

/** Um ascendente inativo ou fora de vigência também suspende a unidade. */
export const liveInstitutionalUnitsSql=`WITH RECURSIVE live AS (
 SELECT id,parent_id,department_id FROM task_units WHERE parent_id IS NULL AND active AND (valid_from IS NULL OR valid_from<=CURRENT_DATE) AND (valid_until IS NULL OR valid_until>=CURRENT_DATE)
 UNION ALL SELECT u.id,u.parent_id,u.department_id FROM task_units u JOIN live p ON u.parent_id=p.id WHERE u.active AND (u.valid_from IS NULL OR u.valid_from<=CURRENT_DATE) AND (u.valid_until IS NULL OR u.valid_until>=CURRENT_DATE)
)`;

export async function institutionalOriginUnits(db:DB,userId:number):Promise<InstitutionalOriginUnit[]>{
 return (await db.query<InstitutionalOriginUnit>(`${liveInstitutionalUnitsSql}
  SELECT u.id,u.name,u.department_id FROM task_units u JOIN live l ON l.id=u.id
  WHERE EXISTS(SELECT 1 FROM institutional_memberships m WHERE m.unit_id=u.id AND m.user_id=$1 AND m.revoked_at IS NULL AND m.valid_from<=CURRENT_DATE AND (m.valid_until IS NULL OR m.valid_until>=CURRENT_DATE)) ORDER BY u.name`,[userId])).rows;
}

/** Chamar sob o mesmo bloqueio transacional usado na edição de unidades/revogação. */
export async function requireOriginUnit(db:DB,userId:number,unitId:number,routingRequired=true){
 const unit=(await institutionalOriginUnits(db,userId)).find(u=>u.id===unitId);
 if(!unit)fail(403,'Não tem um vínculo vigente nesta unidade de origem.');
 if(routingRequired&&unit.department_id===null)fail(409,'A unidade ainda não tem departamento associado para encaminhar a requisição. Solicite a revisão do cadastro.');
 return unit;
}
