import type {FastifyInstance, FastifyRequest} from 'fastify';
import {z} from 'zod';
import {mkdir, readFile, writeFile, unlink} from 'node:fs/promises';
import path from 'node:path';
import {pool, transaction, audit, type DB} from '../../../packages/database/index.js';
import {
  spscrCategories,
  spscrMaterialSchema,
  spscrMovementSchema,
  spscrSubtypes,
  type SpscrCategory,
} from '../../../packages/shared/spscr.js';
import {requireUser, fail, token} from './security.js';
import {liveInstitutionalUnitsSql} from './institutional-access.js';
import {uploadDir} from './fleet-routes.js';
import {documentMime} from './private-documents.js';
import {createLetterheadPdf, formatLongDatePt, INSP_NIF} from './pdf-letterhead.js';

const idOf = (r: FastifyRequest) => z.coerce.number().int().positive().parse((r.params as {id: string}).id);
const csvCell = (s: unknown) => '"' + String(s ?? '').replace(/^[=+@-]/, "'").replaceAll('"', '""') + '"';
const fmtDate = (v: string | Date | null | undefined) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '—');

async function requireSpscrAccess(db: DB, user: {id: number; roles: string[]}) {
  if (user.roles.includes('admin')) return;
  const member = (
    await db.query(
      `${liveInstitutionalUnitsSql}
       SELECT 1 FROM institutional_memberships m
       JOIN live u ON u.id = m.unit_id
       JOIN institutional_workspaces w ON w.unit_id = u.id
       WHERE w.code = 'promocao' AND m.user_id = $1
         AND m.revoked_at IS NULL AND m.valid_from <= CURRENT_DATE
         AND (m.valid_until IS NULL OR m.valid_until >= CURRENT_DATE)
       LIMIT 1`,
      [user.id],
    )
  ).rowCount;
  if (!member) fail(403, 'Sem vínculo vigente no Serviço de Promoção da Saúde e Comunicação de Risco (SPSCR).');
}

function assertValidSubtype(category: SpscrCategory, subtype: string) {
  if (!spscrSubtypes[category].includes(subtype)) {
    fail(400, `Subtipo «${subtype}» inválido para a categoria ${spscrCategories[category]}.`);
  }
}

export async function spscrRoutes(app: FastifyInstance) {
  app.get('/api/spscr/materials', async r => {
    const actor = requireUser(r);
    await requireSpscrAccess(pool, actor);
    const q = z
      .object({
        category: z.enum(['graficos', 'sonoros', 'videos', 'digital']).optional(),
        subtype: z.string().trim().max(80).optional(),
        theme: z.string().trim().max(120).optional(),
        year: z.coerce.number().int().min(1990).max(2200).optional(),
        q: z.string().trim().max(160).optional(),
      })
      .parse(r.query);

    const rows = (
      await pool.query(
        `SELECT m.id, m.title, m.category, m.subtype, m.theme, m.production_year, m.edition,
                m.producer, m.notes, m.mockup_original_name, m.mockup_size, m.created_at, m.updated_at,
                coalesce(sum(mv.quantity) FILTER (WHERE mv.kind = 'entry'), 0)::int total_in,
                coalesce(sum(mv.quantity) FILTER (WHERE mv.kind = 'exit'), 0)::int total_out
         FROM spscr_materials m
         LEFT JOIN spscr_material_movements mv ON mv.material_id = m.id
         WHERE ($1::text IS NULL OR m.category = $1)
           AND ($2::text IS NULL OR m.subtype = $2)
           AND ($3::text IS NULL OR m.theme ILIKE '%' || $3 || '%')
           AND ($4::int IS NULL OR m.production_year = $4)
           AND ($5::text IS NULL OR (m.title ILIKE '%' || $5 || '%' OR m.theme ILIKE '%' || $5 || '%' OR m.producer ILIKE '%' || $5 || '%' OR m.subtype ILIKE '%' || $5 || '%'))
         GROUP BY m.id
         ORDER BY m.updated_at DESC, m.id DESC`,
        [q.category || null, q.subtype || null, q.theme || null, q.year ?? null, q.q || null],
      )
    ).rows.map(row => ({...row, remaining: Number(row.total_in) - Number(row.total_out)}));

    // Resumo de stock gráfico por tipo (conforme diagrama SPSCR)
    const summaryByType = (
      await pool.query(
        `SELECT m.subtype,
                coalesce(sum(mv.quantity) FILTER (WHERE mv.kind = 'entry'), 0)::int total_in,
                coalesce(sum(mv.quantity) FILTER (WHERE mv.kind = 'exit'), 0)::int total_out
         FROM spscr_materials m
         LEFT JOIN spscr_material_movements mv ON mv.material_id = m.id
         WHERE m.category = 'graficos'
         GROUP BY m.subtype
         ORDER BY m.subtype`,
      )
    ).rows.map(row => ({...row, remaining: Number(row.total_in) - Number(row.total_out)}));

    return {items: rows, summary_by_type: summaryByType};
  });

  app.post('/api/spscr/materials', async r => {
    const actor = requireUser(r);
    const b = spscrMaterialSchema.parse(r.body);
    assertValidSubtype(b.category, b.subtype);
    const id = await transaction(async db => {
      await requireSpscrAccess(db, actor);
      const row = (
        await db.query(
          `INSERT INTO spscr_materials(title, category, subtype, theme, production_year, edition, producer, notes, created_by, updated_by)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$9) RETURNING id`,
          [b.title, b.category, b.subtype, b.theme, b.production_year, b.edition, b.producer, b.notes, actor.id],
        )
      ).rows[0];
      await audit(db, actor.id, 'create', 'spscr_materials', row.id, {title: b.title, category: b.category, subtype: b.subtype, theme: b.theme});
      return row.id;
    });
    return {id, message: 'Material de promoção registado.'};
  });

  app.patch('/api/spscr/materials/:id', async r => {
    const actor = requireUser(r);
    const id = idOf(r);
    const b = spscrMaterialSchema.parse(r.body);
    assertValidSubtype(b.category, b.subtype);
    await transaction(async db => {
      await requireSpscrAccess(db, actor);
      const old = (await db.query('SELECT id, category FROM spscr_materials WHERE id = $1 FOR UPDATE', [id])).rows[0];
      if (!old) fail(404, 'Material inexistente.');
      if (old.category === 'graficos' && b.category !== 'graficos') {
        const hasMovements = (await db.query('SELECT 1 FROM spscr_material_movements WHERE material_id = $1 LIMIT 1', [id])).rowCount;
        if (hasMovements) fail(409, 'Este material gráfico já tem movimentos de stock e não pode mudar de categoria.');
      }
      await db.query(
        `UPDATE spscr_materials
         SET title=$1, category=$2, subtype=$3, theme=$4, production_year=$5, edition=$6, producer=$7, notes=$8, updated_by=$9, updated_at=now()
         WHERE id=$10`,
        [b.title, b.category, b.subtype, b.theme, b.production_year, b.edition, b.producer, b.notes, actor.id, id],
      );
      await audit(db, actor.id, 'update', 'spscr_materials', id, {title: b.title, category: b.category, subtype: b.subtype});
    });
    return {message: 'Material atualizado.'};
  });

  app.delete('/api/spscr/materials/:id', async r => {
    const actor = requireUser(r);
    const id = idOf(r);
    let stored: string | null = null;
    await transaction(async db => {
      await requireSpscrAccess(db, actor);
      const old = (await db.query('SELECT title, mockup_stored_name FROM spscr_materials WHERE id = $1 FOR UPDATE', [id])).rows[0];
      if (!old) fail(404, 'Material inexistente.');
      stored = old.mockup_stored_name;
      await db.query('DELETE FROM spscr_materials WHERE id = $1', [id]);
      await audit(db, actor.id, 'delete', 'spscr_materials', id, {title: old.title});
    });
    if (stored) await unlink(path.join(uploadDir(), 'spscr-mockups', stored)).catch(() => {});
    return {message: 'Material removido.'};
  });

  // Upload e download privado da maquete
  app.post('/api/spscr/materials/:id/mockup', async r => {
    const actor = requireUser(r);
    const id = idOf(r);
    await requireSpscrAccess(pool, actor);
    const part = await r.file();
    if (!part) fail(400, 'Selecione o ficheiro da maquete.');
    const bytes = await part.toBuffer();
    const mime = await documentMime(bytes);
    const name = path.basename(part.filename).slice(0, 180);
    const stored = token();
    const dir = path.join(uploadDir(), 'spscr-mockups');
    await mkdir(dir, {recursive: true, mode: 0o700});
    await writeFile(path.join(dir, stored), bytes, {flag: 'wx', mode: 0o600});
    let previous: string | null = null;
    try {
      await transaction(async db => {
        const old = (await db.query('SELECT mockup_stored_name FROM spscr_materials WHERE id = $1 FOR UPDATE', [id])).rows[0];
        if (!old) fail(404, 'Material inexistente.');
        previous = old.mockup_stored_name;
        await db.query(
          'UPDATE spscr_materials SET mockup_stored_name=$1, mockup_original_name=$2, mockup_mime=$3, mockup_size=$4, updated_by=$5, updated_at=now() WHERE id=$6',
          [stored, name, mime, bytes.length, actor.id, id],
        );
        await audit(db, actor.id, 'upload_mockup', 'spscr_materials', id, {name});
      });
    } catch (e) {
      await unlink(path.join(dir, stored)).catch(() => {});
      throw e;
    }
    if (previous) await unlink(path.join(dir, previous)).catch(() => {});
    return {message: 'Maquete anexada em armazenamento privado.'};
  });

  app.get('/api/spscr/materials/:id/mockup', async (r, reply) => {
    const actor = requireUser(r);
    const id = idOf(r);
    await requireSpscrAccess(pool, actor);
    const row = (await pool.query('SELECT mockup_stored_name, mockup_original_name, mockup_mime FROM spscr_materials WHERE id = $1', [id])).rows[0];
    if (!row || !row.mockup_stored_name) fail(404, 'Este material não tem maquete anexada.');
    await audit(pool, actor.id, 'download_mockup', 'spscr_materials', id, {});
    return reply
      .type(row.mockup_mime || 'application/octet-stream')
      .header('Content-Security-Policy', "default-src 'none'; sandbox")
      .header('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(row.mockup_original_name || 'maquete')}`)
      .send(await readFile(path.join(uploadDir(), 'spscr-mockups', row.mockup_stored_name)));
  });

  // Movimentos de stock (exclusivamente para materiais Gráficos)
  app.get('/api/spscr/materials/:id/movements', async r => {
    const actor = requireUser(r);
    const id = idOf(r);
    await requireSpscrAccess(pool, actor);
    const rows = (
      await pool.query(
        `SELECT mv.id, mv.material_id, mv.kind, mv.quantity, mv.movement_date, mv.recipient, mv.note, mv.created_at, u.name actor_name
         FROM spscr_material_movements mv
         JOIN users u ON u.id = mv.created_by
         WHERE mv.material_id = $1
         ORDER BY mv.movement_date DESC, mv.id DESC`,
        [id],
      )
    ).rows;
    return {items: rows};
  });

  app.post('/api/spscr/materials/:id/movements', async r => {
    const actor = requireUser(r);
    const id = idOf(r);
    const b = spscrMovementSchema.parse(r.body);
    const mvId = await transaction(async db => {
      await requireSpscrAccess(db, actor);
      const mat = (await db.query('SELECT id, category, title FROM spscr_materials WHERE id = $1 FOR UPDATE', [id])).rows[0];
      if (!mat) fail(404, 'Material inexistente.');
      if (mat.category !== 'graficos') {
        fail(400, 'A gestão de stock (entradas/saídas) aplica-se apenas a materiais Gráficos.');
      }
      if (b.kind === 'exit') {
        const balance = (
          await db.query(
            `SELECT coalesce(sum(quantity) FILTER (WHERE kind = 'entry'), 0)::int -
                    coalesce(sum(quantity) FILTER (WHERE kind = 'exit'), 0)::int AS rem
             FROM spscr_material_movements WHERE material_id = $1`,
            [id],
          )
        ).rows[0].rem as number;
        if (b.quantity > balance) {
          fail(409, `Stock insuficiente. Remanescente atual: ${balance}.`);
        }
      }
      const row = (
        await db.query(
          `INSERT INTO spscr_material_movements(material_id, kind, quantity, movement_date, recipient, note, created_by)
           VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
          [id, b.kind, b.quantity, b.movement_date, b.recipient, b.note, actor.id],
        )
      ).rows[0];
      await db.query('UPDATE spscr_materials SET updated_at = now(), updated_by = $1 WHERE id = $2', [actor.id, id]);
      await audit(db, actor.id, `stock_${b.kind}`, 'spscr_material_movements', row.id, {material_id: id, quantity: b.quantity, recipient: b.recipient});
      return row.id;
    });
    return {id: mvId, message: b.kind === 'entry' ? 'Entrada de stock registada.' : 'Saída de stock registada.'};
  });

  // Comprovativo de movimento em PDF com Papel Timbrado oficial INSP
  app.get('/api/spscr/materials/movements/:id/pdf', async (r, reply) => {
    const actor = requireUser(r);
    const id = idOf(r);
    await requireSpscrAccess(pool, actor);
    const row = (
      await pool.query(
        `SELECT mv.*, m.title, m.subtype, m.theme, m.edition, m.producer, m.production_year, u.name actor_name
         FROM spscr_material_movements mv
         JOIN spscr_materials m ON m.id = mv.material_id
         JOIN users u ON u.id = mv.created_by
         WHERE mv.id = $1`,
        [id],
      )
    ).rows[0];
    if (!row) fail(404, 'Movimento inexistente.');

    const {doc, margin, drawSignature, finish} = createLetterheadPdf({
      serviceSubtitle: 'Serviço de Promoção da Saúde e Comunicação de Risco (SPSCR)',
      margin: 54,
    });
    const contentWidth = doc.page.width - margin * 2;
    const isEntry = row.kind === 'entry';
    doc.font('Helvetica-Bold').fontSize(12.5).text(
      `COMPROVATIVO DE ${isEntry ? 'ENTRADA' : 'ENTREGA'} DE MATERIAL GRÁFICO · Nº ${String(row.id).padStart(4, '0')}`,
      margin, doc.y, {width: contentWidth, align: 'center', underline: true},
    );
    doc.moveDown(1.5).font('Helvetica-Bold').fontSize(10.5).text(`O Instituto Nacional de Saúde Pública, NIF ${INSP_NIF}, `, {width: contentWidth, align: 'justify', lineGap: 4, continued: true})
      .font('Helvetica').text(`regista a ${isEntry ? 'entrada em stock' : 'saída / entrega'} do seguinte material de promoção da saúde e comunicação de risco:`);

    doc.moveDown(1.2).font('Helvetica').fontSize(10);
    const details: [string, string][] = [
      ['Material', row.title],
      ['Tipo', row.subtype],
      ['Tema', row.theme || '—'],
      ['Edição / Ano', [row.edition, row.production_year].filter(Boolean).join(' · ') || '—'],
      ['Empresa produtora', row.producer || '—'],
      ['Quantidade', `${row.quantity} unidade(s)`],
      ['Data', fmtDate(row.movement_date)],
      [isEntry ? 'Origem / Observação' : 'Destinatário', row.recipient || row.note || '—'],
    ];
    for (const [k, v] of details) {
      doc.font('Helvetica-Bold').text(`${k}: `, {continued: true}).font('Helvetica').text(v).moveDown(0.35);
    }
    if (row.note && row.recipient) {
      doc.moveDown(0.4).font('Helvetica-Bold').text('Observações: ', {continued: true}).font('Helvetica').text(row.note);
    }
    doc.moveDown(1.8).font('Helvetica').fontSize(10.5).text(`Instituto Nacional de Saúde Pública na Praia, ${formatLongDatePt(row.movement_date)}.`, {width: contentWidth, align: 'left'});
    drawSignature('O(A) Responsável pelo SPSCR', row.actor_name, 'C/C: Gabinete do Presidente do INSP');
    return reply.type('application/pdf').header('Content-Disposition', `attachment; filename="spscr-movimento-${row.id}.pdf"`).send(await finish());
  });

  // Exportação CSV
  app.get('/api/spscr/materials/export', async (r, reply) => {
    const actor = requireUser(r);
    await requireSpscrAccess(pool, actor);
    const rows = (
      await pool.query(
        `SELECT m.id, m.title, m.category, m.subtype, m.theme, m.production_year, m.edition, m.producer,
                coalesce(sum(mv.quantity) FILTER (WHERE mv.kind = 'entry'), 0)::int total_in,
                coalesce(sum(mv.quantity) FILTER (WHERE mv.kind = 'exit'), 0)::int total_out
         FROM spscr_materials m
         LEFT JOIN spscr_material_movements mv ON mv.material_id = m.id
         GROUP BY m.id
         ORDER BY m.category, m.subtype, m.title`,
      )
    ).rows;
    const header = ['ID', 'Título', 'Categoria', 'Subtipo', 'Tema', 'Ano', 'Edição', 'Empresa Produtora', 'Entradas', 'Saídas', 'Remanescente'];
    const lines = rows.map(row => [
      row.id, row.title, spscrCategories[row.category as SpscrCategory], row.subtype, row.theme,
      row.production_year ?? '', row.edition, row.producer,
      row.category === 'graficos' ? row.total_in : 'N/A',
      row.category === 'graficos' ? row.total_out : 'N/A',
      row.category === 'graficos' ? Number(row.total_in) - Number(row.total_out) : 'N/A',
    ]);
    return reply.type('text/csv; charset=utf-8').header('Content-Disposition', 'attachment; filename="spscr-materiais-stock.csv"').send('\uFEFF' + [header, ...lines].map(l => l.map(csvCell).join(';')).join('\r\n'));
  });
}
