import type {FastifyInstance, FastifyRequest} from 'fastify';
import {z} from 'zod';
import ExcelJS from 'exceljs';
import {pool, transaction, audit, type DB} from '../../../packages/database/index.js';
import {sicifProductSchema, sicifProjectGrantSchema, sicifProjectSchema, type SicifAccessInfo} from '../../../packages/shared/sicif-projects.js';
import {requireUser, fail} from './security.js';
import {liveInstitutionalUnitsSql} from './institutional-access.js';
import {createLetterheadPdf, formatLongDatePt, INSP_NIF} from './pdf-letterhead.js';

const projectIdOf = (r: FastifyRequest) => z.string().trim().min(2).max(12).parse((r.params as {id: string}).id);
const numIdOf = (r: FastifyRequest) => z.coerce.number().int().positive().parse((r.params as {id: string}).id);
const csvCell = (s: unknown) => '"' + String(s ?? '').replace(/^[=+@-]/, "'").replaceAll('"', '""') + '"';
const fmtDate = (v: string | Date | null | undefined) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '—');
const fmtMoney = (v: number) => `${new Intl.NumberFormat('pt-CV', {maximumFractionDigits: 0}).format(Number(v || 0))} CVE`;

async function getSicifAccess(db: DB, user: {id: number; roles: string[]}): Promise<SicifAccessInfo> {
  if (user.roles.includes('admin')) {
    return {can_read: true, can_manage_grants: true, is_admin: true, can_write: true, departments: []};
  }
  const grants = (await db.query('SELECT role, department FROM sicif_project_grants WHERE user_id = $1', [user.id])).rows;
  if (grants.some(g => g.role === 'admin')) {
    return {can_read: true, can_manage_grants: true, is_admin: true, can_write: true, departments: []};
  }
  const coordDepts = [...new Set<string>(grants.filter(g => g.role === 'coordinator' && g.department).map(g => String(g.department)))];
  const isViewer = grants.some(g => g.role === 'viewer');
  if (isViewer) {
    return {can_read: true, can_manage_grants: false, is_admin: false, can_write: coordDepts.length > 0, departments: []};
  }
  if (coordDepts.length > 0) {
    return {can_read: true, can_manage_grants: false, is_admin: false, can_write: true, departments: coordDepts};
  }
  // Fallback de leitura para quem tem vínculo institucional vigente no SICIF
  const member = (
    await db.query(
      `${liveInstitutionalUnitsSql}
       SELECT 1 FROM institutional_memberships m
       JOIN live u ON u.id = m.unit_id
       JOIN institutional_workspaces w ON w.unit_id = u.id
       WHERE w.code = 'investigacao' AND m.user_id = $1
         AND m.revoked_at IS NULL AND m.valid_from <= CURRENT_DATE
         AND (m.valid_until IS NULL OR m.valid_until >= CURRENT_DATE)
       LIMIT 1`,
      [user.id],
    )
  ).rowCount;
  if (member) {
    return {can_read: true, can_manage_grants: false, is_admin: false, can_write: false, departments: []};
  }
  return {can_read: false, can_manage_grants: false, is_admin: false, can_write: false, departments: []};
}

async function requireSicifRead(db: DB, user: {id: number; roles: string[]}) {
  const access = await getSicifAccess(db, user);
  if (!access.can_read) fail(403, 'Sem acesso à Gestão de Projetos de Investigação (SICIF).');
  return access;
}

async function requireSicifWrite(db: DB, user: {id: number; roles: string[]}, department?: string | null) {
  const access = await getSicifAccess(db, user);
  if (!access.can_write) fail(403, 'O seu perfil é apenas de consulta (Colaborador).');
  if (!access.is_admin) {
    const allowed = (await db.query("SELECT department FROM sicif_project_grants WHERE user_id = $1 AND role = 'coordinator'", [user.id])).rows.map(r => r.department);
    if (!department || !allowed.includes(department)) {
      fail(403, 'Como Coordenador, só pode gerir projetos do seu próprio departamento.');
    }
  }
  return access;
}

export async function sicifProjectsRoutes(app: FastifyInstance) {
  // Perfil efetivo do utilizador autenticado
  app.get('/api/sicif/access', async r => getSicifAccess(pool, requireUser(r)));

  // Gestão de permissões (Admin / Coordenador / Colaborador)
  app.get('/api/sicif/grants', async r => {
    const actor = requireUser(r);
    const access = await getSicifAccess(pool, actor);
    if (!access.can_manage_grants) fail(403, 'Apenas administradores podem gerir permissões de projetos.');
    const rows = (
      await pool.query(
        `SELECT g.id, g.user_id, u.name AS user_name, u.email AS user_email, g.role, g.department, g.justification, g.created_at, a.name AS granted_by_name
         FROM sicif_project_grants g
         JOIN users u ON u.id = g.user_id
         JOIN users a ON a.id = g.granted_by
         ORDER BY u.name, g.role`,
      )
    ).rows;
    const people = (await pool.query('SELECT id, name, email FROM users WHERE active AND deleted_at IS NULL ORDER BY name')).rows;
    return {grants: rows, people};
  });

  app.post('/api/sicif/grants', async r => {
    const actor = requireUser(r);
    const b = sicifProjectGrantSchema.parse(r.body);
    const id = await transaction(async db => {
      const access = await getSicifAccess(db, actor);
      if (!access.can_manage_grants) fail(403, 'Apenas administradores podem atribuir permissões de projetos.');
      const dept = b.role === 'coordinator' ? b.department : null;
      const row = (
        await db.query(
          `INSERT INTO sicif_project_grants(user_id, role, department, justification, granted_by)
           VALUES($1, $2, $3, $4, $5) RETURNING id`,
          [b.user_id, b.role, dept, b.justification, actor.id],
        )
      ).rows[0];
      await audit(db, actor.id, 'grant', 'sicif_project_grants', row.id, {user_id: b.user_id, role: b.role, department: dept});
      return row.id;
    });
    return {id, message: 'Permissão atribuída.'};
  });

  app.delete('/api/sicif/grants/:id', async r => {
    const actor = requireUser(r);
    const id = numIdOf(r);
    await transaction(async db => {
      const access = await getSicifAccess(db, actor);
      if (!access.can_manage_grants) fail(403, 'Apenas administradores podem revogar permissões de projetos.');
      const res = await db.query('DELETE FROM sicif_project_grants WHERE id = $1', [id]);
      if (!res.rowCount) fail(404, 'Permissão inexistente.');
      await audit(db, actor.id, 'revoke', 'sicif_project_grants', id, {});
    });
    return {message: 'Permissão revogada.'};
  });

  app.get('/api/sicif/projects', async r => {
    const actor = requireUser(r);
    const access = await requireSicifRead(pool, actor);
    const q = z
      .object({
        estado: z.string().trim().optional(),
        pilar: z.string().trim().optional(),
        eixo: z.string().trim().optional(),
        q: z.string().trim().optional(),
      })
      .parse(r.query);
    const deptFilter = access.departments.length > 0 ? access.departments : null;
    const rows = (
      await pool.query(
        `SELECT p.*, coalesce(count(pr.id), 0)::int AS produtos_count
         FROM sicif_projects p
         LEFT JOIN sicif_project_products pr ON pr.project_id = p.id
         WHERE ($1::text IS NULL OR p.estado_execucao = $1)
           AND ($2::text IS NULL OR p.pilar_estrategico = $2)
           AND ($3::text IS NULL OR p.eixo_anis = $3)
           AND ($4::text IS NULL OR (p.id ILIKE '%'||$4||'%' OR p.nome ILIKE '%'||$4||'%' OR p.departamento ILIKE '%'||$4||'%' OR p.linha_investigacao_anis ILIKE '%'||$4||'%'))
           AND ($5::text[] IS NULL OR p.departamento = ANY($5))
         GROUP BY p.id
         ORDER BY p.updated_at DESC, p.id DESC`,
        [q.estado || null, q.pilar || null, q.eixo || null, q.q || null, deptFilter],
      )
    ).rows.map(row => ({...row, orcamento: Number(row.orcamento || 0)}));

    return {items: rows};
  });

  app.get('/api/sicif/products', async r => {
    const actor = requireUser(r);
    const access = await requireSicifRead(pool, actor);
    const deptFilter = access.departments.length > 0 ? access.departments : null;
    const rows = (
      await pool.query(
        `SELECT pr.*, p.nome AS project_nome, p.departamento AS project_department
         FROM sicif_project_products pr
         JOIN sicif_projects p ON p.id = pr.project_id
         WHERE ($1::text[] IS NULL OR p.departamento = ANY($1))
         ORDER BY pr.data_entrega ASC NULLS LAST, pr.id DESC`,
        [deptFilter],
      )
    ).rows;
    return {items: rows};
  });

  app.get('/api/sicif/projects/summary', async r => {
    const actor = requireUser(r);
    const access = await requireSicifRead(pool, actor);
    const deptFilter = access.departments.length > 0 ? access.departments : null;
    const stats = (
      await pool.query(
        `SELECT count(*)::int total,
                count(*) FILTER (WHERE estado_execucao = 'Em Andamento')::int active,
                count(*) FILTER (WHERE estado_execucao = 'Concluído')::int completed,
                count(*) FILTER (WHERE estado_execucao IN ('Não Iniciado','Iniciado'))::int pipeline,
                count(*) FILTER (WHERE estado_execucao = 'Suspenso')::int suspended,
                coalesce(sum(orcamento), 0)::numeric total_budget,
                coalesce(round(avg(percentagem_execucao_fisica)), 0)::int avg_physical,
                coalesce(round(avg(percentagem_execucao_financeira)), 0)::int avg_financial
         FROM sicif_projects WHERE ($1::text[] IS NULL OR departamento = ANY($1))`,
        [deptFilter],
      )
    ).rows[0];
    const products = (
      await pool.query(
        `SELECT count(*)::int total,
                count(*) FILTER (WHERE pr.estado_produto = 'Publicado/Entregue')::int delivered
         FROM sicif_project_products pr JOIN sicif_projects p ON p.id = pr.project_id
         WHERE ($1::text[] IS NULL OR p.departamento = ANY($1))`,
        [deptFilter],
      )
    ).rows[0];
    const partners = (
      await pool.query(
        `SELECT partner, count(*)::int projects_count
         FROM (SELECT unnest(parceiros) AS partner FROM sicif_projects WHERE ($1::text[] IS NULL OR departamento = ANY($1))) t
         WHERE trim(partner) <> ''
         GROUP BY partner ORDER BY projects_count DESC, partner ASC`,
        [deptFilter],
      )
    ).rows;
    const funders = (
      await pool.query(
        `SELECT funder, count(*)::int projects_count, coalesce(sum(orcamento), 0)::numeric total_budget
         FROM (SELECT unnest(fontes_financiamento) AS funder, orcamento FROM sicif_projects WHERE ($1::text[] IS NULL OR departamento = ANY($1))) t
         WHERE trim(funder) <> ''
         GROUP BY funder ORDER BY projects_count DESC, funder ASC`,
        [deptFilter],
      )
    ).rows.map(f => ({...f, total_budget: Number(f.total_budget)}));
    const byEstado = (await pool.query('SELECT estado_execucao AS label, count(*)::int AS count FROM sicif_projects WHERE ($1::text[] IS NULL OR departamento = ANY($1)) GROUP BY estado_execucao ORDER BY count DESC', [deptFilter])).rows;
    const byPilar = (await pool.query("SELECT coalesce(nullif(pilar_estrategico,''),'Sem pilar') AS label, count(*)::int AS count, coalesce(sum(orcamento),0)::numeric AS budget FROM sicif_projects WHERE ($1::text[] IS NULL OR departamento = ANY($1)) GROUP BY 1 ORDER BY count DESC", [deptFilter])).rows.map(x => ({...x, budget: Number(x.budget)}));
    const byEixo = (await pool.query("SELECT coalesce(nullif(eixo_anis,''),'Sem eixo') AS label, count(*)::int AS count FROM sicif_projects WHERE ($1::text[] IS NULL OR departamento = ANY($1)) GROUP BY 1 ORDER BY count DESC", [deptFilter])).rows;
    const byDept = (await pool.query("SELECT coalesce(nullif(departamento,''),'Sem departamento') AS label, count(*)::int AS count FROM sicif_projects WHERE ($1::text[] IS NULL OR departamento = ANY($1)) GROUP BY 1 ORDER BY count DESC", [deptFilter])).rows;

    return {
      ...stats,
      total_budget: Number(stats.total_budget || 0),
      products_total: products.total,
      products_delivered: products.delivered,
      partners,
      funders,
      by_estado: byEstado,
      by_pilar: byPilar,
      by_eixo: byEixo,
      by_dept: byDept,
    };
  });

  app.post('/api/sicif/projects', async r => {
    const actor = requireUser(r);
    const b = sicifProjectSchema.parse(r.body);
    const id = await transaction(async db => {
      await requireSicifWrite(db, actor, b.departamento);
      const next = (await db.query("SELECT nextval('sicif_project_id_seq') AS n")).rows[0].n;
      const code = `ID${String(next).padStart(3, '0')}`;
      await db.query(
        `INSERT INTO sicif_projects(
           id, nome, departamento, pilar_estrategico, linha_pesquisa_insp, eixo_anis, linha_investigacao_anis,
           investigadores_principais, localidade_implementacao, duracao_projeto, data_inicio, data_termino,
           parceiros, fontes_financiamento, orcamento, orcamento_por_fonte, estado_execucao, percentagem_execucao_fisica,
           percentagem_execucao_financeira, observacoes, created_by, updated_by
         ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$21)`,
        [
          code, b.nome, b.departamento, b.pilar_estrategico, b.linha_pesquisa_insp, b.eixo_anis, b.linha_investigacao_anis,
          b.investigadores_principais, b.localidade_implementacao, b.duracao_projeto, b.data_inicio, b.data_termino,
          b.parceiros, b.fontes_financiamento, b.orcamento, JSON.stringify(b.orcamento_por_fonte || {}), b.estado_execucao, b.percentagem_execucao_fisica,
          b.percentagem_execucao_financeira, b.observacoes, actor.id,
        ],
      );
      await audit(db, actor.id, 'create', 'sicif_projects', null, {id: code, nome: b.nome, estado: b.estado_execucao, departamento: b.departamento});
      return code;
    });
    return {id, message: `Projeto ${id} registado no SICIF.`};
  });

  app.patch('/api/sicif/projects/:id', async r => {
    const actor = requireUser(r);
    const id = projectIdOf(r);
    const b = sicifProjectSchema.parse(r.body);
    await transaction(async db => {
      const old = (await db.query('SELECT departamento FROM sicif_projects WHERE id = $1 FOR UPDATE', [id])).rows[0];
      if (!old) fail(404, 'Projeto inexistente.');
      await requireSicifWrite(db, actor, old.departamento);
      await requireSicifWrite(db, actor, b.departamento);
      await db.query(
        `UPDATE sicif_projects SET
           nome=$1, departamento=$2, pilar_estrategico=$3, linha_pesquisa_insp=$4, eixo_anis=$5, linha_investigacao_anis=$6,
           investigadores_principais=$7, localidade_implementacao=$8, duracao_projeto=$9, data_inicio=$10, data_termino=$11,
           parceiros=$12, fontes_financiamento=$13, orcamento=$14, orcamento_por_fonte=$15, estado_execucao=$16, percentagem_execucao_fisica=$17,
           percentagem_execucao_financeira=$18, observacoes=$19, updated_by=$20, updated_at=now()
         WHERE id=$21`,
        [
          b.nome, b.departamento, b.pilar_estrategico, b.linha_pesquisa_insp, b.eixo_anis, b.linha_investigacao_anis,
          b.investigadores_principais, b.localidade_implementacao, b.duracao_projeto, b.data_inicio, b.data_termino,
          b.parceiros, b.fontes_financiamento, b.orcamento, JSON.stringify(b.orcamento_por_fonte || {}), b.estado_execucao, b.percentagem_execucao_fisica,
          b.percentagem_execucao_financeira, b.observacoes, actor.id, id,
        ],
      );
      await audit(db, actor.id, 'update', 'sicif_projects', null, {id, nome: b.nome, estado: b.estado_execucao});
    });
    return {message: `Projeto ${id} atualizado.`};
  });

  app.delete('/api/sicif/projects/:id', async r => {
    const actor = requireUser(r);
    const id = projectIdOf(r);
    await transaction(async db => {
      const old = (await db.query('SELECT departamento FROM sicif_projects WHERE id = $1 FOR UPDATE', [id])).rows[0];
      if (!old) fail(404, 'Projeto inexistente.');
      await requireSicifWrite(db, actor, old.departamento);
      await db.query('DELETE FROM sicif_projects WHERE id = $1', [id]);
      await audit(db, actor.id, 'delete', 'sicif_projects', null, {id});
    });
    return {message: `Projeto ${id} removido.`};
  });

  app.get('/api/sicif/projects/:id/products', async r => {
    const actor = requireUser(r);
    const id = projectIdOf(r);
    await requireSicifRead(pool, actor);
    const rows = (await pool.query('SELECT * FROM sicif_project_products WHERE project_id = $1 ORDER BY data_entrega ASC NULLS LAST, id DESC', [id])).rows;
    return {items: rows};
  });

  app.post('/api/sicif/projects/:id/products', async r => {
    const actor = requireUser(r);
    const projectId = projectIdOf(r);
    const b = sicifProductSchema.parse(r.body);
    const id = await transaction(async db => {
      const proj = (await db.query('SELECT departamento FROM sicif_projects WHERE id = $1', [projectId])).rows[0];
      if (!proj) fail(404, 'Projeto inexistente.');
      await requireSicifWrite(db, actor, proj.departamento);
      const row = (
        await db.query(
          `INSERT INTO sicif_project_products(project_id, tipo_resultado, nome_produto, data_entrega, estado_produto, created_by)
           VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,
          [projectId, b.tipo_resultado, b.nome_produto, b.data_entrega, b.estado_produto, actor.id],
        )
      ).rows[0];
      await audit(db, actor.id, 'create', 'sicif_project_products', row.id, {project_id: projectId, nome_produto: b.nome_produto});
      return row.id;
    });
    return {id, message: 'Produto / output registado.'};
  });

  app.patch('/api/sicif/products/:id', async r => {
    const actor = requireUser(r);
    const id = numIdOf(r);
    const b = sicifProductSchema.parse(r.body);
    await transaction(async db => {
      const old = (await db.query('SELECT p.departamento FROM sicif_project_products pr JOIN sicif_projects p ON p.id = pr.project_id WHERE pr.id = $1', [id])).rows[0];
      if (!old) fail(404, 'Produto inexistente.');
      await requireSicifWrite(db, actor, old.departamento);
      await db.query(
        'UPDATE sicif_project_products SET tipo_resultado=$1, nome_produto=$2, data_entrega=$3, estado_produto=$4 WHERE id=$5',
        [b.tipo_resultado, b.nome_produto, b.data_entrega, b.estado_produto, id],
      );
      await audit(db, actor.id, 'update', 'sicif_project_products', id, {estado_produto: b.estado_produto});
    });
    return {message: 'Produto atualizado.'};
  });

  app.delete('/api/sicif/products/:id', async r => {
    const actor = requireUser(r);
    const id = numIdOf(r);
    await transaction(async db => {
      const old = (await db.query('SELECT p.departamento FROM sicif_project_products pr JOIN sicif_projects p ON p.id = pr.project_id WHERE pr.id = $1', [id])).rows[0];
      if (!old) fail(404, 'Produto inexistente.');
      await requireSicifWrite(db, actor, old.departamento);
      await db.query('DELETE FROM sicif_project_products WHERE id = $1', [id]);
      await audit(db, actor.id, 'delete', 'sicif_project_products', id, {});
    });
    return {message: 'Produto removido.'};
  });

  app.get('/api/sicif/projects/export.xlsx', async (r, reply) => {
    const actor = requireUser(r);
    const access = await requireSicifRead(pool, actor);
    const deptFilter = access.departments.length > 0 ? access.departments : null;
    const rows = (await pool.query('SELECT * FROM sicif_projects WHERE ($1::text[] IS NULL OR departamento = ANY($1)) ORDER BY id', [deptFilter])).rows;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Projetos SICIF');
    ws.columns = [
      {header: 'Código', key: 'id', width: 10}, {header: 'Nome', key: 'nome', width: 42}, {header: 'Departamento', key: 'departamento', width: 28},
      {header: 'Pilar Estratégico', key: 'pilar_estrategico', width: 32}, {header: 'Linha INSP', key: 'linha_pesquisa_insp', width: 26},
      {header: 'Eixo ANIS', key: 'eixo_anis', width: 30}, {header: 'Linha ANIS', key: 'linha_investigacao_anis', width: 26},
      {header: 'Investigadores', key: 'inv', width: 28}, {header: 'Localidade', key: 'localidade_implementacao', width: 18},
      {header: 'Início', key: 'ini', width: 13}, {header: 'Término', key: 'fim', width: 13}, {header: 'Parceiros', key: 'parc', width: 26},
      {header: 'Financiadores', key: 'fin', width: 26}, {header: 'Orçamento (CVE)', key: 'orc', width: 18},
      {header: 'Estado', key: 'estado_execucao', width: 16}, {header: 'Exec. Física (%)', key: 'percentagem_execucao_fisica', width: 15},
      {header: 'Exec. Financeira (%)', key: 'percentagem_execucao_financeira', width: 18},
    ];
    for (const p of rows) ws.addRow({...p, inv: (p.investigadores_principais || []).join(', '), ini: fmtDate(p.data_inicio), fim: fmtDate(p.data_termino), parc: (p.parceiros || []).join(', '), fin: (p.fontes_financiamento || []).join(', '), orc: Number(p.orcamento || 0)});
    ws.getRow(1).font = {bold: true, color: {argb: 'FFFFFFFF'}};
    ws.getRow(1).fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FF0E76BC'}};
    return reply.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').header('Content-Disposition', 'attachment; filename="sicif-projetos-insp.xlsx"').send(Buffer.from(await wb.xlsx.writeBuffer()));
  });

  app.get('/api/sicif/projects/export', async (r, reply) => {
    const actor = requireUser(r);
    const access = await requireSicifRead(pool, actor);
    const deptFilter = access.departments.length > 0 ? access.departments : null;
    const rows = (await pool.query('SELECT * FROM sicif_projects WHERE ($1::text[] IS NULL OR departamento = ANY($1)) ORDER BY id', [deptFilter])).rows;
    const header = ['Código', 'Nome', 'Departamento', 'Pilar Estratégico', 'Linha INSP', 'Eixo ANIS', 'Linha ANIS', 'Investigadores', 'Localidade', 'Início', 'Término', 'Parceiros', 'Financiadores', 'Orçamento (CVE)', 'Estado', 'Exec. Física (%)', 'Exec. Financeira (%)'];
    const lines = rows.map(p => [p.id, p.nome, p.departamento, p.pilar_estrategico, p.linha_pesquisa_insp, p.eixo_anis, p.linha_investigacao_anis, (p.investigadores_principais || []).join(', '), p.localidade_implementacao, fmtDate(p.data_inicio), fmtDate(p.data_termino), (p.parceiros || []).join(', '), (p.fontes_financiamento || []).join(', '), p.orcamento, p.estado_execucao, p.percentagem_execucao_fisica, p.percentagem_execucao_financeira]);
    return reply.type('text/csv; charset=utf-8').header('Content-Disposition', 'attachment; filename="sicif-projetos-insp.csv"').send('\uFEFF' + [header, ...lines].map(l => l.map(csvCell).join(';')).join('\r\n'));
  });

  app.get('/api/sicif/projects/report.pdf', async (r, reply) => {
    const actor = requireUser(r);
    const access = await requireSicifRead(pool, actor);
    const deptFilter = access.departments.length > 0 ? access.departments : null;
    const rows = (await pool.query('SELECT * FROM sicif_projects WHERE ($1::text[] IS NULL OR departamento = ANY($1)) ORDER BY estado_execucao, id', [deptFilter])).rows;
    const totalBudget = rows.reduce((s, p) => s + Number(p.orcamento || 0), 0);
    const {doc, margin, drawSignature, finish} = createLetterheadPdf({serviceSubtitle: 'Serviço de Investigação, Ciência, Inovação e Formação (SICIF)', margin: 54});
    const contentWidth = doc.page.width - margin * 2;
    doc.font('Helvetica-Bold').fontSize(12.5).text('RELATÓRIO DE PROJETOS DE INVESTIGAÇÃO', margin, doc.y, {width: contentWidth, align: 'center', underline: true});
    doc.moveDown(1.1).font('Helvetica').fontSize(10).text(`O Instituto Nacional de Saúde Pública, NIF ${INSP_NIF}, apresenta a síntese do portfólio de projetos de investigação registados no SICIF (${rows.length} projeto(s) · Orçamento total: ${fmtMoney(totalBudget)}).`, {width: contentWidth, align: 'justify', lineGap: 3});
    doc.moveDown(1);
    for (const p of rows) {
      if (doc.y > doc.page.height - 130) doc.addPage();
      doc.font('Helvetica-Bold').fontSize(10).fillColor('#0e4268').text(`${p.id} · ${p.nome}`);
      doc.font('Helvetica').fontSize(9).fillColor('#334155').text(`Estado: ${p.estado_execucao} · Física: ${p.percentagem_execucao_fisica}% · Financeira: ${p.percentagem_execucao_financeira}% · Orçamento: ${fmtMoney(Number(p.orcamento || 0))}`).text(`Pilar: ${p.pilar_estrategico || '—'} · Eixo ANIS: ${p.eixo_anis || '—'}`).text(`Período: ${fmtDate(p.data_inicio)} a ${fmtDate(p.data_termino)} · Departamento: ${p.departamento || '—'}`);
      doc.moveDown(0.6);
    }
    doc.moveDown(1).font('Helvetica').fontSize(10).fillColor('#0f172a').text(`Instituto Nacional de Saúde Pública na Praia, ${formatLongDatePt(new Date())}.`);
    drawSignature('O(A) Responsável pelo SICIF', actor.name, 'C/C: Gabinete do Presidente do INSP');
    return reply.type('application/pdf').header('Content-Disposition', 'attachment; filename="relatorio-projetos-sicif.pdf"').send(await finish());
  });
}
