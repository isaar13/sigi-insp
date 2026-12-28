/**
 * Revisão de hierarquia e âmbitos herdados. SP-01.08, SP-05.04, SP-05.05.
 *
 * GET /api/hierarchy/review — análise de impacto de mudanças na hierarquia
 *   Detecta âmbitos de tarefas que dependem de unidades pai, perfis board com acesso global,
 *   e unidades sem departamento associado.
 */
import type {FastifyInstance} from 'fastify';
import {pool} from '../../../packages/database/index.js';
import {requireRoles} from './security.js';

export async function hierarchyReviewRoutes(app:FastifyInstance){
  app.get('/api/hierarchy/review',async request=>{
    requireRoles(request,'admin');

    // SP-05.04: âmbitos de tarefas herdados por unidades pai
    const inheritedScopes=(await pool.query(`
      WITH RECURSIVE tree AS (
        SELECT id,name,parent_id,department_id,active,0 depth FROM task_units WHERE parent_id IS NULL
        UNION ALL
        SELECT u.id,u.name,u.parent_id,u.department_id,u.active,t.depth+1 FROM task_units u JOIN tree t ON u.parent_id=t.id
      )
      SELECT
        u.id,u.name,u.depth,u.active,
        u.department_id,d.name department,
        (SELECT COUNT(*)::int FROM tasks t WHERE t.unit_id=u.id AND t.status<>'done') open_tasks,
        (SELECT COUNT(*)::int FROM task_grants g WHERE g.unit_id=u.id) grants,
        (SELECT COUNT(*)::int FROM institutional_memberships m WHERE m.unit_id=u.id AND m.revoked_at IS NULL AND m.valid_from<=CURRENT_DATE AND (m.valid_until IS NULL OR m.valid_until>=CURRENT_DATE)) active_members
      FROM tree u
      LEFT JOIN departments d ON d.id=u.department_id
      ORDER BY u.depth,u.name
    `)).rows;

    // SP-05.05: contas com perfil board (acesso global em tarefas)
    const boardAccounts=(await pool.query(`
      SELECT u.id,u.name,u.email,u.active,
             (SELECT COUNT(*)::int FROM tasks t WHERE t.board_id=u.id AND t.status<>'done') supervised_tasks,
             g.created_at board_since
      FROM users u
      JOIN task_grants g ON g.user_id=u.id AND g.role='board'
      WHERE u.active AND u.deleted_at IS NULL
      ORDER BY u.name
    `)).rows;

    // SP-01.08: unidades sem departamento associado (impede encaminhamento de requisições)
    const unitsWithoutDept=(await pool.query(`
      SELECT u.id,u.name,u.active,
             (SELECT COUNT(*)::int FROM institutional_memberships m WHERE m.unit_id=u.id AND m.revoked_at IS NULL AND m.valid_from<=CURRENT_DATE AND (m.valid_until IS NULL OR m.valid_until>=CURRENT_DATE)) active_members,
             (SELECT COUNT(*)::int FROM institutional_workspaces w WHERE w.unit_id=u.id) is_workspace
      FROM task_units u
      WHERE u.department_id IS NULL AND u.active
      ORDER BY u.name
    `)).rows;

    // Nomes de unidades duplicados (risco de confusão)
    const duplicateNames=(await pool.query(`
      SELECT name,COUNT(*)::int n,array_agg(id ORDER BY id) ids
      FROM task_units
      WHERE active
      GROUP BY name HAVING COUNT(*)>1
      ORDER BY n DESC,name
    `)).rows;

    // Resumo de riscos
    const risks:string[]=[];
    if(boardAccounts.length>0)risks.push(`${boardAccounts.length} conta(s) com perfil board têm visibilidade global em Tarefas — rever antes de expandir o módulo.`);
    if(unitsWithoutDept.length>0)risks.push(`${unitsWithoutDept.length} unidade(s) ativa(s) sem departamento associado — requisições não podem ser encaminhadas.`);
    if(duplicateNames.length>0)risks.push(`${duplicateNames.length} nome(s) de unidade duplicado(s) — pode causar confusão em vínculos e requisições.`);

    return {
      generated_at:new Date().toISOString(),
      risks,
      hierarchy:inheritedScopes,
      board_accounts:boardAccounts,
      units_without_dept:unitsWithoutDept,
      duplicate_names:duplicateNames,
    };
  });
}
