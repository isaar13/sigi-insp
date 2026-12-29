import type {FastifyInstance} from 'fastify';
import ExcelJS from 'exceljs';
import {pool} from '../../../packages/database/index.js';
import {
  cmincAttendanceSchema,
  cmincDeliberationSchema,
  cmincDutySchema,
  cmincIndicatorSchema,
  cmincMeetingSchema,
  computeDeliberationStatus,
  computeDutyCompliance,
  computeIndicatorState,
  computeMeetingMetrics,
  type CmincAttendanceRow,
  type CmincDeliberation,
  type CmincDutyRow,
  type CmincIndicator,
  type CmincInstitution,
  type CmincMeeting,
} from '../../../packages/shared/cminc.js';
import {createLetterheadPdf} from './pdf-letterhead.js';

const cellStr = (cell: ExcelJS.Cell): string => {
  const v = cell.value;
  if (v === null || v === undefined) return '';
  if (typeof v === 'object' && 'result' in v) return v.result == null ? '' : String(v.result).trim();
  if (typeof v === 'object' && 'richText' in v && Array.isArray(v.richText)) return v.richText.map(r => r.text).join('').trim();
  return String(cell.text || '').trim();
};

const toIsoDate = (val: unknown): string | null => {
  if (!val) return null;
  if (val instanceof Date && !Number.isNaN(val.getTime())) return val.toISOString().slice(0, 10);
  const s = String(val).trim();
  if (!s) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const pt = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (pt) return `${pt[3]}-${pt[2].padStart(2, '0')}-${pt[1].padStart(2, '0')}`;
  return null;
};

const cellDate = (cell: ExcelJS.Cell): string | null => {
  const v = cell.value;
  if (v instanceof Date) return toIsoDate(v);
  if (typeof v === 'object' && v && 'result' in v) return toIsoDate((v as {result: unknown}).result);
  return toIsoDate(cell.text);
};

const cellNum = (cell: ExcelJS.Cell): number | null => {
  const v = cell.value;
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'object' && v && 'result' in v) {
    const r = (v as {result: unknown}).result;
    return typeof r === 'number' && Number.isFinite(r) ? r : null;
  }
  const s = String(cell.text || '').trim().replace(',', '.');
  if (!s || s === '—' || s === '-') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

const cellBool = (cell: ExcelJS.Cell): boolean => {
  const v = cell.value;
  if (typeof v === 'boolean') return v;
  const s = cellStr(cell).toLowerCase();
  return s === 'true' || s === 'sim' || s === 's' || s === '1' || s === 'x';
};

function canWriteCminc(user: any): boolean {
  if (!user) return false;
  if (user.roles?.includes('admin') || user.roles?.includes('manager')) return true;
  return Boolean(user.workspace_codes?.includes('vigilancia') || user.workspace_codes?.includes('conselho'));
}

export async function importCmincWorkbook(wb: ExcelJS.Workbook, year: number, userId: number | null) {
  let institutionsCount = 0;
  let meetingsCount = 0;
  let indicatorsCount = 0;
  let deliberationsCount = 0;

  const instMap = new Map<string, number>();

  const assid = wb.getWorksheet('Assiduidade');
  if (assid) {
    for (let r = 3; r <= assid.rowCount; r++) {
      const name = cellStr(assid.getRow(r).getCell(1));
      if (!name || name.toLowerCase().startsWith('tipo de reunião') || name.toLowerCase().startsWith('legenda')) break;
      const rep = cellStr(assid.getRow(r).getCell(2));
      const {rows} = await pool.query(
        `INSERT INTO cminc_institutions (name, representative, sort_order)
         VALUES ($1, $2, $3)
         ON CONFLICT (name) DO UPDATE SET representative = CASE WHEN EXCLUDED.representative <> '' THEN EXCLUDED.representative ELSE cminc_institutions.representative END
         RETURNING id`,
        [name, rep, r - 2],
      );
      instMap.set(name, rows[0].id);
      institutionsCount++;
    }
  }

  const reun = wb.getWorksheet('Reuniões');
  if (reun) {
    for (let r = 2; r <= reun.rowCount; r++) {
      const row = reun.getRow(r);
      const code = cellStr(row.getCell(1));
      if (!code) continue;
      const mType = cellStr(row.getCell(2)) || 'Ordinária';
      const {rows} = await pool.query(
        `INSERT INTO cminc_meetings (
          year, code, meeting_type, planned_date, held_date, notice_sent_date,
          agenda_docs_sent, quorum_reached, deliberations_count, carried_over_count,
          draft_minutes_sent_date, minutes_approved_signed, minutes_archive_url, notes, updated_by, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,now())
        ON CONFLICT (year, code) DO UPDATE SET
          meeting_type=EXCLUDED.meeting_type, planned_date=EXCLUDED.planned_date, held_date=EXCLUDED.held_date,
          notice_sent_date=EXCLUDED.notice_sent_date, agenda_docs_sent=EXCLUDED.agenda_docs_sent,
          quorum_reached=EXCLUDED.quorum_reached, deliberations_count=EXCLUDED.deliberations_count,
          carried_over_count=EXCLUDED.carried_over_count, draft_minutes_sent_date=EXCLUDED.draft_minutes_sent_date,
          minutes_approved_signed=EXCLUDED.minutes_approved_signed, minutes_archive_url=EXCLUDED.minutes_archive_url,
          notes=EXCLUDED.notes, updated_by=EXCLUDED.updated_by, updated_at=now()
        RETURNING id`,
        [
          year, code, mType, cellDate(row.getCell(3)), cellDate(row.getCell(4)), cellDate(row.getCell(6)),
          cellBool(row.getCell(9)), cellBool(row.getCell(11)),
          Math.max(0, Math.round(cellNum(row.getCell(12)) || 0)),
          Math.max(0, Math.round(cellNum(row.getCell(13)) || 0)),
          cellDate(row.getCell(14)), cellBool(row.getCell(16)), cellStr(row.getCell(17)), cellStr(row.getCell(18)), userId,
        ],
      );
      meetingsCount++;
      void rows;
    }
  }

  const indSheet = wb.getWorksheet('Indicadores');
  if (indSheet) {
    for (let r = 2; r <= indSheet.rowCount; r++) {
      const row = indSheet.getRow(r);
      const code = cellStr(row.getCell(1));
      const title = cellStr(row.getCell(2));
      if (!code || !title) continue;
      await pool.query(
        `INSERT INTO cminc_indicators (
          year, code, title, target_value, current_value, dimension, article_ref,
          ind_type, calc_method, data_source, frequency, responsible, baseline, notes, updated_by, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,now())
        ON CONFLICT (year, code) DO UPDATE SET
          title=EXCLUDED.title, target_value=EXCLUDED.target_value, current_value=EXCLUDED.current_value,
          dimension=EXCLUDED.dimension, article_ref=EXCLUDED.article_ref, ind_type=EXCLUDED.ind_type,
          calc_method=EXCLUDED.calc_method, data_source=EXCLUDED.data_source, frequency=EXCLUDED.frequency,
          responsible=EXCLUDED.responsible, baseline=EXCLUDED.baseline, notes=EXCLUDED.notes,
          updated_by=EXCLUDED.updated_by, updated_at=now()`,
        [
          year, code, title, cellNum(row.getCell(3)), cellNum(row.getCell(4)),
          cellStr(row.getCell(6)), cellStr(row.getCell(7)), cellStr(row.getCell(8)) || 'Processo',
          cellStr(row.getCell(9)), cellStr(row.getCell(10)), cellStr(row.getCell(11)) || 'Trimestral',
          cellStr(row.getCell(12)), cellStr(row.getCell(13)), cellStr(row.getCell(14)), userId,
        ],
      );
      indicatorsCount++;
    }
  }

  const delibSheet = wb.getWorksheet('Deliberações');
  if (delibSheet) {
    for (let r = 2; r <= delibSheet.rowCount; r++) {
      const row = delibSheet.getRow(r);
      const code = cellStr(row.getCell(1));
      const desc = cellStr(row.getCell(3));
      if (!code || !desc) continue;
      await pool.query(
        `INSERT INTO cminc_deliberations (
          year, code, meeting_code, description, responsible, due_date, status, completion_date, article_ref, evidence, notes, updated_by, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,now())
        ON CONFLICT (year, code) DO UPDATE SET
          meeting_code=EXCLUDED.meeting_code, description=EXCLUDED.description, responsible=EXCLUDED.responsible,
          due_date=EXCLUDED.due_date, status=EXCLUDED.status, completion_date=EXCLUDED.completion_date,
          article_ref=EXCLUDED.article_ref, evidence=EXCLUDED.evidence, notes=EXCLUDED.notes,
          updated_by=EXCLUDED.updated_by, updated_at=now()`,
        [
          year, code, cellStr(row.getCell(2)), desc, cellStr(row.getCell(4)),
          cellDate(row.getCell(5)), cellStr(row.getCell(6)) || 'Não iniciada',
          cellDate(row.getCell(8)), cellStr(row.getCell(10)), cellStr(row.getCell(11)), cellStr(row.getCell(12)), userId,
        ],
      );
      deliberationsCount++;
    }
  }

  return {institutionsCount, meetingsCount, indicatorsCount, deliberationsCount};
}

export async function cmincRoutes(app: FastifyInstance) {
  app.get('/api/cminc/dashboard', async (request, reply) => {
    const user = (request as any).user;
    if (!user) return reply.code(401).send({message: 'Sessão necessária.'});
    const year = Number((request.query as any)?.year || 2027);

    const [instRes, meetRes, attRes, delibRes, dutyRes, indRes] = await Promise.all([
      pool.query('SELECT * FROM cminc_institutions ORDER BY sort_order ASC, name ASC'),
      pool.query('SELECT * FROM cminc_meetings WHERE year=$1 ORDER BY code ASC', [year]),
      pool.query(
        `SELECT a.meeting_id, a.institution_id, a.status
         FROM cminc_attendance a
         JOIN cminc_meetings m ON m.id = a.meeting_id
         WHERE m.year=$1`,
        [year],
      ),
      pool.query('SELECT * FROM cminc_deliberations WHERE year=$1 ORDER BY code ASC', [year]),
      pool.query('SELECT * FROM cminc_duties WHERE year=$1', [year]),
      pool.query('SELECT * FROM cminc_indicators WHERE year=$1 ORDER BY code ASC', [year]),
    ]);

    const institutions = instRes.rows as CmincInstitution[];
    const meetings: CmincMeeting[] = meetRes.rows.map(r => ({
      ...r,
      planned_date: r.planned_date ? String(r.planned_date).slice(0, 10) : null,
      held_date: r.held_date ? String(r.held_date).slice(0, 10) : null,
      notice_sent_date: r.notice_sent_date ? String(r.notice_sent_date).slice(0, 10) : null,
      draft_minutes_sent_date: r.draft_minutes_sent_date ? String(r.draft_minutes_sent_date).slice(0, 10) : null,
    }));
    const attendance = attRes.rows as CmincAttendanceRow[];
    const deliberations: CmincDeliberation[] = delibRes.rows.map(r => ({
      ...r,
      due_date: r.due_date ? String(r.due_date).slice(0, 10) : null,
      completion_date: r.completion_date ? String(r.completion_date).slice(0, 10) : null,
    }));
    const duties = dutyRes.rows as CmincDutyRow[];
    const indicators: CmincIndicator[] = indRes.rows.map(r => ({
      ...r,
      target_value: r.target_value === null ? null : Number(r.target_value),
      current_value: r.current_value === null ? null : Number(r.current_value),
    }));

    const ordinaryMeetings = meetings.filter(m => m.meeting_type === 'Ordinária');
    const ordinaryHeld = ordinaryMeetings.filter(m => Boolean(m.held_date)).length;
    const compliances = meetings.map(m => computeMeetingMetrics(m).compliancePct).filter((v): v is number => v !== null);
    const avgCompliance = compliances.length ? Math.round(compliances.reduce((a, b) => a + b, 0) / compliances.length) : 0;

    const totalAtt = attendance.length;
    const presentCount = attendance.filter(a => a.status === 'P' || a.status === 'R').length;
    const avgPresencePct = totalAtt > 0 ? Math.round((presentCount / totalAtt) * 100) : 0;

    const overdueDeliberations = deliberations.filter(d => computeDeliberationStatus(d).situation === 'Em atraso').length;
    const indWithData = indicators.filter(i => computeIndicatorState(i) !== 'Sem dados');
    const indMet = indWithData.filter(i => computeIndicatorState(i) === 'Cumprido').length;
    const dutyPcts = duties.map(d => computeDutyCompliance(d).pct).filter((v): v is number => v !== null);
    const avgDutyPct = dutyPcts.length ? Math.round(dutyPcts.reduce((a, b) => a + b, 0) / dutyPcts.length) : 0;

    return {
      year,
      can_edit: canWriteCminc(user),
      kpis: {
        ordinary_held: ordinaryHeld,
        ordinary_planned: ordinaryMeetings.length || 6,
        avg_compliance_pct: avgCompliance,
        avg_presence_pct: avgPresencePct,
        overdue_deliberations: overdueDeliberations,
        indicators_met: indMet,
        indicators_with_data: indWithData.length,
        indicators_total: indicators.length,
        avg_duty_pct: avgDutyPct,
      },
      institutions,
      meetings,
      attendance,
      deliberations,
      duties,
      indicators,
    };
  });

  app.post('/api/cminc/meetings', async (request, reply) => {
    const user = (request as any).user;
    if (!canWriteCminc(user)) return reply.code(403).send({message: 'Sem permissão.'});
    const d = cmincMeetingSchema.parse(request.body);
    const {rows} = await pool.query(
      `INSERT INTO cminc_meetings (
        year, code, meeting_type, planned_date, held_date, notice_sent_date,
        agenda_docs_sent, quorum_reached, deliberations_count, carried_over_count,
        draft_minutes_sent_date, minutes_approved_signed, minutes_archive_url, notes, updated_by
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
      ON CONFLICT (year, code) DO UPDATE SET
        meeting_type=EXCLUDED.meeting_type, planned_date=EXCLUDED.planned_date, held_date=EXCLUDED.held_date,
        notice_sent_date=EXCLUDED.notice_sent_date, agenda_docs_sent=EXCLUDED.agenda_docs_sent,
        quorum_reached=EXCLUDED.quorum_reached, deliberations_count=EXCLUDED.deliberations_count,
        carried_over_count=EXCLUDED.carried_over_count, draft_minutes_sent_date=EXCLUDED.draft_minutes_sent_date,
        minutes_approved_signed=EXCLUDED.minutes_approved_signed, minutes_archive_url=EXCLUDED.minutes_archive_url,
        notes=EXCLUDED.notes, updated_by=EXCLUDED.updated_by, updated_at=now()
      RETURNING *`,
      [
        d.year, d.code, d.meeting_type, d.planned_date, d.held_date, d.notice_sent_date,
        d.agenda_docs_sent, d.quorum_reached, d.deliberations_count, d.carried_over_count,
        d.draft_minutes_sent_date, d.minutes_approved_signed, d.minutes_archive_url, d.notes, user.id,
      ],
    );
    return {meeting: rows[0], message: 'Reunião CMINC guardada.'};
  });

  app.put('/api/cminc/attendance', async (request, reply) => {
    const user = (request as any).user;
    if (!canWriteCminc(user)) return reply.code(403).send({message: 'Sem permissão.'});
    const d = cmincAttendanceSchema.parse(request.body);
    if (d.status === null) {
      await pool.query('DELETE FROM cminc_attendance WHERE meeting_id=$1 AND institution_id=$2', [d.meeting_id, d.institution_id]);
    } else {
      await pool.query(
        `INSERT INTO cminc_attendance (meeting_id, institution_id, status, updated_at)
         VALUES ($1,$2,$3,now())
         ON CONFLICT (meeting_id, institution_id) DO UPDATE SET status=EXCLUDED.status, updated_at=now()`,
        [d.meeting_id, d.institution_id, d.status],
      );
    }
    return {message: 'Presença atualizada.'};
  });

  app.post('/api/cminc/deliberations', async (request, reply) => {
    const user = (request as any).user;
    if (!canWriteCminc(user)) return reply.code(403).send({message: 'Sem permissão.'});
    const d = cmincDeliberationSchema.parse(request.body);
    const {rows} = await pool.query(
      `INSERT INTO cminc_deliberations (
        year, code, meeting_code, description, responsible, due_date, status, completion_date, article_ref, evidence, notes, updated_by
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
      ON CONFLICT (year, code) DO UPDATE SET
        meeting_code=EXCLUDED.meeting_code, description=EXCLUDED.description, responsible=EXCLUDED.responsible,
        due_date=EXCLUDED.due_date, status=EXCLUDED.status, completion_date=EXCLUDED.completion_date,
        article_ref=EXCLUDED.article_ref, evidence=EXCLUDED.evidence, notes=EXCLUDED.notes,
        updated_by=EXCLUDED.updated_by, updated_at=now()
      RETURNING *`,
      [d.year, d.code, d.meeting_code, d.description, d.responsible, d.due_date, d.status, d.completion_date, d.article_ref, d.evidence, d.notes, user.id],
    );
    return {deliberation: rows[0], message: 'Deliberação guardada.'};
  });

  app.delete('/api/cminc/deliberations/:id', async (request, reply) => {
    const user = (request as any).user;
    if (!canWriteCminc(user)) return reply.code(403).send({message: 'Sem permissão.'});
    await pool.query('DELETE FROM cminc_deliberations WHERE id=$1', [Number((request.params as any).id)]);
    return {message: 'Deliberação eliminada.'};
  });

  app.put('/api/cminc/duties', async (request, reply) => {
    const user = (request as any).user;
    if (!canWriteCminc(user)) return reply.code(403).send({message: 'Sem permissão.'});
    const d = cmincDutySchema.parse(request.body);
    const {rows} = await pool.query(
      `INSERT INTO cminc_duties (year, institution_id, d1,d2,d3,d4,d5,d6,d7,d8,d9,d10,d11, evidence, updated_by, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,now())
       ON CONFLICT (year, institution_id) DO UPDATE SET
         d1=EXCLUDED.d1,d2=EXCLUDED.d2,d3=EXCLUDED.d3,d4=EXCLUDED.d4,d5=EXCLUDED.d5,d6=EXCLUDED.d6,
         d7=EXCLUDED.d7,d8=EXCLUDED.d8,d9=EXCLUDED.d9,d10=EXCLUDED.d10,d11=EXCLUDED.d11,
         evidence=EXCLUDED.evidence, updated_by=EXCLUDED.updated_by, updated_at=now()
       RETURNING *`,
      [d.year, d.institution_id, d.d1, d.d2, d.d3, d.d4, d.d5, d.d6, d.d7, d.d8, d.d9, d.d10, d.d11, d.evidence, user.id],
    );
    return {duty: rows[0], message: 'Avaliação de deveres guardada.'};
  });

  app.patch('/api/cminc/indicators/:id', async (request, reply) => {
    const user = (request as any).user;
    if (!canWriteCminc(user)) return reply.code(403).send({message: 'Sem permissão.'});
    const id = Number((request.params as any).id);
    const d = cmincIndicatorSchema.partial().parse(request.body);
    const fields: string[] = [];
    const values: unknown[] = [];
    let idx = 1;
    for (const [k, v] of Object.entries(d)) {
      if (v === undefined) continue;
      fields.push(`${k}=$${idx++}`);
      values.push(v);
    }
    if (!fields.length) return {message: 'Sem alterações.'};
    fields.push(`updated_by=$${idx++}`, 'updated_at=now()');
    values.push(user.id, id);
    await pool.query(`UPDATE cminc_indicators SET ${fields.join(', ')} WHERE id=$${idx}`, values);
    return {message: 'Indicador CMINC atualizado.'};
  });

  app.post('/api/cminc/import-excel', async (request, reply) => {
    const user = (request as any).user;
    if (!canWriteCminc(user)) return reply.code(403).send({message: 'Sem permissão para importar.'});
    const year = Number((request.query as any)?.year || 2027);
    const file = await request.file();
    if (!file) return reply.code(400).send({message: 'Envie um ficheiro Excel (.xlsx).'});
    const buf = await file.toBuffer();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const res = await importCmincWorkbook(wb, year, user.id);
    return {
      ...res,
      message: `Importação CMINC concluída: ${res.institutionsCount} instituições, ${res.meetingsCount} reuniões, ${res.indicatorsCount} indicadores e ${res.deliberationsCount} deliberações.`,
    };
  });

  app.get('/api/cminc/report.pdf', async (request, reply) => {
    const user = (request as any).user;
    if (!user) return reply.code(401).send({message: 'Sessão necessária.'});
    const query = (request.query as Record<string, string>) || {};
    const year = Number(query.year || 2027);
    const inline = query.inline === '1';

    const [meetRes, indRes, delibRes] = await Promise.all([
      pool.query('SELECT * FROM cminc_meetings WHERE year=$1 ORDER BY code ASC', [year]),
      pool.query('SELECT * FROM cminc_indicators WHERE year=$1 ORDER BY code ASC', [year]),
      pool.query('SELECT * FROM cminc_deliberations WHERE year=$1 ORDER BY code ASC', [year]),
    ]);

    const {doc, margin: left, finish} = createLetterheadPdf({serviceSubtitle: 'Governação CMINC · Regulamento Interno'});
    const width = doc.page.width - left * 2;

    doc.font('Helvetica-Bold').fontSize(15).fillColor('#0F3A52')
      .text(`Relatório de Monitorização — CMINC ${year}`, left, doc.y, {width, align: 'center'});
    doc.moveDown(0.2);
    doc.font('Helvetica').fontSize(9).fillColor('#475569')
      .text(`Regulamento Interno da Comissão Multissetorial · Emitido em ${new Date().toLocaleDateString('pt-PT')}`, left, doc.y, {width, align: 'center'});
    doc.moveDown(0.9);

    const barY = doc.y;
    doc.rect(left, barY, width, 20).fill('#0F3A52');
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#ffffff').text(`Reuniões (${meetRes.rows.length})`, left + 8, barY + 5, {width: width - 16});
    doc.y = barY + 26;

    for (const r of meetRes.rows) {
      const m: CmincMeeting = {
        ...r,
        planned_date: r.planned_date ? String(r.planned_date).slice(0, 10) : null,
        held_date: r.held_date ? String(r.held_date).slice(0, 10) : null,
        notice_sent_date: r.notice_sent_date ? String(r.notice_sent_date).slice(0, 10) : null,
        draft_minutes_sent_date: r.draft_minutes_sent_date ? String(r.draft_minutes_sent_date).slice(0, 10) : null,
      };
      const met = computeMeetingMetrics(m);
      doc.font('Helvetica-Bold').fontSize(9).fillColor('#0f172a').text(`${m.code} (${m.meeting_type})`, left, doc.y, {width});
      doc.font('Helvetica').fontSize(8.5).fillColor('#475569').text(
        `Realizada: ${m.held_date || '—'} · Quórum: ${m.quorum_reached ? 'Sim' : 'Não'} · Conformidade: ${met.compliancePct !== null ? `${met.compliancePct}%` : '—'} · Ata assinada: ${m.minutes_approved_signed ? 'Sim' : 'Não'}`,
        left, doc.y, {width},
      );
      doc.moveDown(0.3);
    }

    doc.moveDown(0.6);
    const bar2Y = doc.y;
    doc.rect(left, bar2Y, width, 20).fill('#0F3A52');
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#ffffff').text(`Indicadores (${indRes.rows.length}) · Deliberações (${delibRes.rows.length})`, left + 8, bar2Y + 5, {width: width - 16});
    doc.y = bar2Y + 26;

    for (const r of indRes.rows) {
      if (doc.y > doc.page.height - 90) doc.addPage();
      const ind: CmincIndicator = {...r, target_value: r.target_value === null ? null : Number(r.target_value), current_value: r.current_value === null ? null : Number(r.current_value)};
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0f172a').text(`${ind.code} · ${ind.title}`, left, doc.y, {width});
      doc.font('Helvetica').fontSize(8).fillColor('#475569').text(
        `Dimensão: ${ind.dimension} · Meta: ${ind.target_value ?? '—'} · Atual: ${ind.current_value ?? '—'} · Estado: ${computeIndicatorState(ind)}`,
        left, doc.y, {width},
      );
      doc.moveDown(0.25);
    }

    const pdf = await finish();
    reply
      .type('application/pdf')
      .header('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="Relatorio-CMINC-${year}.pdf"`)
      .send(pdf);
  });

  app.get('/api/cminc/export.xlsx', async (request, reply) => {
    const user = (request as any).user;
    if (!user) return reply.code(401).send({message: 'Sessão necessária.'});
    const year = Number((request.query as any)?.year || 2027);
    const [instRes, meetRes, delibRes, indRes, dutyRes] = await Promise.all([
      pool.query('SELECT * FROM cminc_institutions ORDER BY sort_order ASC, name ASC'),
      pool.query('SELECT * FROM cminc_meetings WHERE year=$1 ORDER BY code ASC', [year]),
      pool.query('SELECT * FROM cminc_deliberations WHERE year=$1 ORDER BY code ASC', [year]),
      pool.query('SELECT * FROM cminc_indicators WHERE year=$1 ORDER BY code ASC', [year]),
      pool.query('SELECT * FROM cminc_duties WHERE year=$1', [year]),
    ]);
    const wb = new ExcelJS.Workbook();
    const wsM = wb.addWorksheet('Reuniões');
    wsM.addRow(['ID', 'Tipo', 'Prevista', 'Realizada', 'Convocatória', 'Quórum', 'Ata assinada', 'Conformidade %', 'Observações']);
    wsM.getRow(1).font = {bold: true};
    for (const r of meetRes.rows) {
      const m: CmincMeeting = {
        ...r,
        planned_date: r.planned_date ? String(r.planned_date).slice(0, 10) : null,
        held_date: r.held_date ? String(r.held_date).slice(0, 10) : null,
        notice_sent_date: r.notice_sent_date ? String(r.notice_sent_date).slice(0, 10) : null,
        draft_minutes_sent_date: r.draft_minutes_sent_date ? String(r.draft_minutes_sent_date).slice(0, 10) : null,
      };
      const met = computeMeetingMetrics(m);
      wsM.addRow([m.code, m.meeting_type, m.planned_date || '', m.held_date || '', m.notice_sent_date || '', m.quorum_reached ? 'Sim' : 'Não', m.minutes_approved_signed ? 'Sim' : 'Não', met.compliancePct ?? '', m.notes]);
    }
    const wsD = wb.addWorksheet('Deliberações');
    wsD.addRow(['ID', 'Reunião', 'Descrição', 'Responsável', 'Prazo', 'Estado', 'Situação', 'Dias atraso']);
    wsD.getRow(1).font = {bold: true};
    for (const r of delibRes.rows) {
      const d: CmincDeliberation = {...r, due_date: r.due_date ? String(r.due_date).slice(0, 10) : null, completion_date: r.completion_date ? String(r.completion_date).slice(0, 10) : null};
      const st = computeDeliberationStatus(d);
      wsD.addRow([d.code, d.meeting_code, d.description, d.responsible, d.due_date || '', d.status, st.situation, st.daysOverdue]);
    }
    const dutyMap = new Map<number, CmincDutyRow>();
    for (const d of dutyRes.rows) dutyMap.set(d.institution_id, d as CmincDutyRow);
    const wsDv = wb.addWorksheet('Deveres');
    wsDv.addRow(['Instituição', 'Representante', 'Cumprimento %', 'Classificação', 'Evidências']);
    wsDv.getRow(1).font = {bold: true};
    for (const inst of instRes.rows) {
      const row = dutyMap.get(inst.id);
      const c = computeDutyCompliance(row);
      wsDv.addRow([inst.name, inst.representative, c.pct ?? '', c.label, row?.evidence || '']);
    }
    const wsI = wb.addWorksheet('Indicadores');
    wsI.addRow(['Código', 'Indicador', 'Dimensão', 'Artigo(s)', 'Meta', 'Atual', 'Estado', 'Observações']);
    wsI.getRow(1).font = {bold: true};
    for (const r of indRes.rows) {
      const ind: CmincIndicator = {...r, target_value: r.target_value === null ? null : Number(r.target_value), current_value: r.current_value === null ? null : Number(r.current_value)};
      wsI.addRow([ind.code, ind.title, ind.dimension, ind.article_ref, ind.target_value ?? '', ind.current_value ?? '', computeIndicatorState(ind), ind.notes]);
    }
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    return reply
      .header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .header('Content-Disposition', `attachment; filename="Monitorizacao-CMINC-${year}.xlsx"`)
      .send(buf);
  });
}
