import type {FastifyInstance} from 'fastify';
import {pool, transaction} from '../../../packages/database/index.js';
import type {CurrentUser} from '../../../packages/shared/index.js';
import {
  computeMissionReportDueDate,
  evaluateMissionDeadline,
  missionAckSchema,
  missionAuthorizeSchema,
  missionCancelSchema,
  missionCommunicateSchema,
  missionDraftSchema,
  missionReportSchema,
  missionReturnSchema,
  missionSendCabinetSchema,
  missionSettingsSchema,
  missionStatusLabels,
  type MissionCountingMode,
  type MissionReportVersion,
  type MissionSettings,
  type MissionStatus,
  type ServiceMissionSummary,
} from '../../../packages/shared/missions.js';
import {createLetterheadPdf, formatLongDatePt} from './pdf-letterhead.js';
import {fail, requireUser} from './security.js';

const fmtDatePt = (iso: string | null) => {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return d && m && y ? `${d}/${m}/${y}` : iso;
};

type MissionAccess = {
  isAdmin: boolean;
  isProtocol: boolean;
  isSupervisor: boolean;
  isAuthority: boolean;
  canViewDirectionPanel: boolean;
  supervisorDeptIds: number[];
};

async function getMissionAccess(db: typeof pool | any, user: CurrentUser): Promise<MissionAccess> {
  const isAdmin = user.roles.includes('admin');
  const isManagerRole = user.roles.includes('manager');
  const {rows} = await db.query(
    `SELECT role, department_id FROM process_grants
     WHERE user_id = $1 AND (expires_at IS NULL OR expires_at > now())`,
    [user.id],
  );
  const {rows: councilRows} = await db.query(
    `SELECT 1 FROM institutional_memberships im
     JOIN institutional_workspaces iw ON iw.unit_id = im.unit_id
     WHERE im.user_id = $1 AND iw.code = 'conselho'
       AND im.revoked_at IS NULL
       AND im.valid_from <= CURRENT_DATE
       AND (im.valid_until IS NULL OR im.valid_until >= CURRENT_DATE)
     LIMIT 1`,
    [user.id],
  );
  const roles = new Set<string>(rows.map((r: any) => r.role));
  const isProtocol = isAdmin || roles.has('protocol');
  const isAuthority = isAdmin || roles.has('authority') || councilRows.length > 0;
  const isSupervisor = isAdmin || isManagerRole || roles.has('manager') || roles.has('service_director') || isAuthority;
  const supervisorDeptIds = rows
    .filter((r: any) => (r.role === 'manager' || r.role === 'service_director') && r.department_id != null)
    .map((r: any) => Number(r.department_id));
  if (isManagerRole && user.department_id != null && !supervisorDeptIds.includes(user.department_id)) {
    supervisorDeptIds.push(user.department_id);
  }
  return {
    isAdmin,
    isProtocol,
    isSupervisor,
    isAuthority,
    canViewDirectionPanel: isAdmin || isProtocol || isSupervisor || isAuthority,
    supervisorDeptIds,
  };
}

function canManageDept(access: MissionAccess, deptId: number | null): boolean {
  if (access.isAdmin || access.isAuthority) return true;
  if (!access.isSupervisor) return false;
  if (access.supervisorDeptIds.length === 0) return true;
  return deptId != null && access.supervisorDeptIds.includes(deptId);
}

async function getMissionSettings(db: typeof pool | any): Promise<MissionSettings> {
  const {rows} = await db.query('SELECT report_deadline_days, counting_mode, block_overdue_missions, updated_at FROM mission_settings WHERE id = 1');
  if (!rows.length) {
    return {report_deadline_days: 5, counting_mode: 'calendar', block_overdue_missions: false};
  }
  return {
    report_deadline_days: Number(rows[0].report_deadline_days),
    counting_mode: rows[0].counting_mode as MissionCountingMode,
    block_overdue_missions: Boolean(rows[0].block_overdue_missions),
    updated_at: rows[0].updated_at,
  };
}

async function getHolidayDates(db: typeof pool | any): Promise<string[]> {
  const {rows} = await db.query('SELECT date FROM leave_holidays');
  return rows.map((r: any) => String(r.date).slice(0, 10));
}

async function getMissionTypeId(db: typeof pool | any): Promise<number> {
  const {rows} = await db.query("SELECT id FROM process_types WHERE key = 'mission' LIMIT 1");
  if (!rows.length) fail(500, 'Tipo de processo "mission" não encontrado.');
  return Number(rows[0].id);
}

async function logMissionTransition(
  db: typeof pool | any,
  processId: number,
  actorId: number,
  action: string,
  fromStatus: string,
  toStatus: string,
  note: string,
) {
  await db.query(
    'INSERT INTO process_events (process_id, actor_id, action, note) VALUES ($1, $2, $3, $4)',
    [processId, actorId, action, note],
  );
  await db.query(
    `INSERT INTO audit_logs (actor_id, action, entity, entity_id, module, data)
     VALUES ($1, $2, 'service_missions', $3, 'processes', $4)`,
    [actorId, action, processId, JSON.stringify({from: fromStatus, to: toStatus, note})],
  );
}

function formatCode(id: number, createdAt: string | Date): string {
  const yr = new Date(createdAt).getFullYear() || new Date().getFullYear();
  return `PRO-${yr}-${String(id).padStart(6, '0')}`;
}

function isoDateOrNull(val: unknown): string | null {
  if (!val) return null;
  return String(val).slice(0, 10);
}

async function fetchMissionRow(db: typeof pool | any, processId: number) {
  const {rows} = await db.query(
    `SELECT
       sm.*,
       p.id, p.owner_id, p.department_id, p.subject, p.description, p.start_date, p.end_date, p.created_at,
       u.name AS owner_name,
       d.name AS department_name,
       uc.name AS cabinet_comm_by_name,
       ur.name AS cabinet_response_by_name,
       ua.name AS supervisor_ack_by_name,
       us.name AS cabinet_sent_by_name,
       COALESCE((SELECT MAX(version_number) FROM mission_report_versions mv WHERE mv.process_id = sm.process_id), 0) AS latest_report_version
     FROM service_missions sm
     JOIN administrative_processes p ON p.id = sm.process_id
     JOIN users u ON u.id = p.owner_id
     LEFT JOIN departments d ON d.id = p.department_id
     LEFT JOIN users uc ON uc.id = sm.cabinet_comm_by
     LEFT JOIN users ur ON ur.id = sm.cabinet_response_by
     LEFT JOIN users ua ON ua.id = sm.supervisor_ack_by
     LEFT JOIN users us ON us.id = sm.cabinet_sent_by
     WHERE sm.process_id = $1`,
    [processId],
  );
  return rows[0] ?? null;
}

function toSummary(row: any, settings: MissionSettings, holidays: string[]): ServiceMissionSummary {
  const startDate = isoDateOrNull(row.start_date) || '';
  const endDate = isoDateOrNull(row.end_date) || '';
  const reportDueDate = isoDateOrNull(row.report_due_date);
  const status = row.mission_status as MissionStatus;
  return {
    process_id: Number(row.process_id),
    code: formatCode(Number(row.process_id), row.created_at),
    subject: row.subject,
    owner_id: Number(row.owner_id),
    owner_name: row.owner_name,
    department_id: row.department_id == null ? null : Number(row.department_id),
    department_name: row.department_name || null,
    start_date: startDate,
    end_date: endDate,
    mission_status: status,
    location: row.location,
    organizer_entity: row.organizer_entity,
    represented_institution: row.represented_institution,
    participants: row.participants,
    funding_context: row.funding_context,
    vehicle_request_id: row.vehicle_request_id == null ? null : Number(row.vehicle_request_id),
    report_due_date: reportDueDate,
    cabinet_comm_date: isoDateOrNull(row.cabinet_comm_date),
    cabinet_comm_by: row.cabinet_comm_by == null ? null : Number(row.cabinet_comm_by),
    cabinet_comm_by_name: row.cabinet_comm_by_name || null,
    cabinet_comm_document_id: row.cabinet_comm_document_id == null ? null : Number(row.cabinet_comm_document_id),
    cabinet_response_date: isoDateOrNull(row.cabinet_response_date),
    cabinet_response_by: row.cabinet_response_by == null ? null : Number(row.cabinet_response_by),
    cabinet_response_by_name: row.cabinet_response_by_name || null,
    cabinet_response_document_id: row.cabinet_response_document_id == null ? null : Number(row.cabinet_response_document_id),
    cabinet_response_note: row.cabinet_response_note || '',
    supervisor_ack_by: row.supervisor_ack_by == null ? null : Number(row.supervisor_ack_by),
    supervisor_ack_by_name: row.supervisor_ack_by_name || null,
    supervisor_ack_at: row.supervisor_ack_at ? String(row.supervisor_ack_at) : null,
    supervisor_ack_note: row.supervisor_ack_note || '',
    cabinet_sent_date: isoDateOrNull(row.cabinet_sent_date),
    cabinet_sent_by: row.cabinet_sent_by == null ? null : Number(row.cabinet_sent_by),
    cabinet_sent_by_name: row.cabinet_sent_by_name || null,
    cabinet_sent_document_id: row.cabinet_sent_document_id == null ? null : Number(row.cabinet_sent_document_id),
    cabinet_sent_reference: row.cabinet_sent_reference || '',
    return_reason: row.return_reason || '',
    cancel_reason: row.cancel_reason || '',
    latest_report_version: Number(row.latest_report_version || 0),
    deadline_info: evaluateMissionDeadline(
      {end_date: endDate, report_due_date: reportDueDate, mission_status: status},
      settings,
      holidays,
    ),
  };
}

async function validateDocBelongsToProcess(db: typeof pool | any, processId: number, docId: number) {
  const {rows} = await db.query(
    'SELECT id FROM process_documents WHERE id = $1 AND process_id = $2 AND deleted_at IS NULL',
    [docId, processId],
  );
  if (!rows.length) fail(400, 'O documento anexo indicado não pertence a esta missão ou foi removido.');
}

async function processMissionAlerts(db: typeof pool | any, settings: MissionSettings, holidays: string[]) {
  const {rows} = await db.query(
    `SELECT sm.*, p.owner_id, p.department_id, p.subject, p.end_date, p.created_at
     FROM service_missions sm
     JOIN administrative_processes p ON p.id = sm.process_id
     WHERE sm.mission_status IN ('completed_mission', 'returned')`,
  );
  let sent = 0;
  for (const r of rows) {
    const info = evaluateMissionDeadline(
      {
        end_date: isoDateOrNull(r.end_date) || '',
        report_due_date: isoDateOrNull(r.report_due_date),
        mission_status: r.mission_status as MissionStatus,
      },
      settings,
      holidays,
    );
    const code = formatCode(Number(r.process_id), r.created_at);
    if (info.alert_level === 'day3' && !r.alert_day3_sent_at) {
      await db.query(
        `INSERT INTO notifications (user_id, title, body, module) VALUES ($1, $2, $3, 'processes')`,
        [r.owner_id, `Lembrete (3.º dia): relatório da missão ${code}`, `Faltam ${info.remaining_days} dia(s) para submeter o relatório da missão "${r.subject}".`],
      );
      await db.query('UPDATE service_missions SET alert_day3_sent_at = now() WHERE process_id = $1', [r.process_id]);
      sent++;
    } else if (info.alert_level === 'day5' && !r.alert_day5_sent_at) {
      await db.query(
        `INSERT INTO notifications (user_id, title, body, module) VALUES ($1, $2, $3, 'processes')`,
        [r.owner_id, `Último dia do prazo: relatório da missão ${code}`, `Hoje termina o prazo de ${settings.report_deadline_days} dias para submeter o relatório da missão "${r.subject}".`],
      );
      await db.query('UPDATE service_missions SET alert_day5_sent_at = now() WHERE process_id = $1', [r.process_id]);
      sent++;
    } else if (info.alert_level === 'overdue' && !r.alert_overdue_sent_at) {
      await db.query(
        `INSERT INTO notifications (user_id, title, body, module) VALUES ($1, $2, $3, 'processes')`,
        [r.owner_id, `Em atraso: relatório da missão ${code}`, `O relatório da missão "${r.subject}" está atrasado em ${info.overdue_days} dia(s).`],
      );
      const bosses = await db.query(
        `SELECT DISTINCT u.id FROM users u
         LEFT JOIN user_roles ur ON ur.user_id = u.id
         LEFT JOIN process_grants pg ON pg.user_id = u.id AND (pg.expires_at IS NULL OR pg.expires_at > now())
         WHERE u.active AND u.id <> $1
           AND (ur.role = 'admin' OR pg.role = 'authority' OR ((ur.role = 'manager' OR pg.role IN ('manager', 'service_director')) AND (pg.department_id = $2 OR u.department_id = $2)))`,
        [r.owner_id, r.department_id],
      );
      for (const b of bosses.rows) {
        await db.query(
          `INSERT INTO notifications (user_id, title, body, module) VALUES ($1, $2, $3, 'processes')`,
          [b.id, `Aviso à chefia — missão em atraso (${code})`, `O relatório da missão "${r.subject}" está em atraso há ${info.overdue_days} dia(s).`],
        );
      }
      await db.query('UPDATE service_missions SET alert_overdue_sent_at = now() WHERE process_id = $1', [r.process_id]);
      sent++;
    }
  }
  return sent;
}

function formatMissionCode(processId: number, createdAt: Date | string) {
  const y = new Date(createdAt).getUTCFullYear() || new Date().getUTCFullYear();
  return `MIS-${y}-${String(processId).padStart(6, '0')}`;
}

async function notifyHrMissionEvent(db: {query: (sql: string, params?: unknown[]) => Promise<{rows: any[]}>}, title: string, body: string) {
  const hrUsers = (await db.query(
    `SELECT DISTINCT u.id FROM users u
     JOIN process_grants pg ON pg.user_id = u.id
     WHERE u.active AND u.deleted_at IS NULL
       AND pg.role IN ('hr', 'hr_director')
       AND (pg.expires_at IS NULL OR pg.expires_at > now())`,
  )).rows;
  for (const h of hrUsers) {
    await db.query(
      `INSERT INTO notifications (user_id, title, body, module) VALUES ($1, $2, $3, 'processes')`,
      [h.id, title, body],
    );
  }
}

export async function missionRoutes(app: FastifyInstance) {
  app.get('/api/missions/workspace', async request => {
    const user = requireUser(request);
    const access = await getMissionAccess(pool, user);
    const settings = await getMissionSettings(pool);
    const holidays = await getHolidayDates(pool);

    const {rows} = await pool.query(
      `SELECT
         sm.*,
         p.id, p.owner_id, p.department_id, p.subject, p.description, p.start_date, p.end_date, p.created_at,
         u.name AS owner_name,
         d.name AS department_name,
         uc.name AS cabinet_comm_by_name,
         ur.name AS cabinet_response_by_name,
         ua.name AS supervisor_ack_by_name,
         us.name AS cabinet_sent_by_name,
         COALESCE((SELECT MAX(version_number) FROM mission_report_versions mv WHERE mv.process_id = sm.process_id), 0) AS latest_report_version
       FROM service_missions sm
       JOIN administrative_processes p ON p.id = sm.process_id
       JOIN users u ON u.id = p.owner_id
       LEFT JOIN departments d ON d.id = p.department_id
       LEFT JOIN users uc ON uc.id = sm.cabinet_comm_by
       LEFT JOIN users ur ON ur.id = sm.cabinet_response_by
       LEFT JOIN users ua ON ua.id = sm.supervisor_ack_by
       LEFT JOIN users us ON us.id = sm.cabinet_sent_by
       ORDER BY p.id DESC`,
    );

    const all = rows.map(r => toSummary(r, settings, holidays));
    const visible = all.filter(m => {
      if (m.owner_id === user.id) return true;
      if (access.isAdmin || access.isAuthority || access.isProtocol) return true;
      return canManageDept(access, m.department_id);
    });

    const vehicleReqRes = await pool.query(
      `SELECT id, destination, start, status FROM requests WHERE user_id = $1 ORDER BY id DESC LIMIT 30`,
      [user.id],
    );

    return {
      settings,
      access,
      missions: visible,
      my_missions: visible.filter(m => m.owner_id === user.id),
      direction_kpis: {
        to_communicate: visible.filter(m => m.mission_status === 'draft').length,
        pending_report: visible.filter(m => ['completed_mission', 'returned'].includes(m.mission_status)).length,
        overdue: visible.filter(m => m.deadline_info.is_overdue).length,
        pending_ack: visible.filter(m => m.mission_status === 'report_submitted').length,
        pending_send: visible.filter(m => m.mission_status === 'supervisor_acknowledged').length,
        completed: visible.filter(m => m.mission_status === 'sent_to_cabinet').length,
      },
      vehicle_requests: vehicleReqRes.rows,
    };
  });

  app.get('/api/missions/settings', async request => {
    requireUser(request);
    return {settings: await getMissionSettings(pool)};
  });

  app.patch('/api/missions/settings', async request => {
    const user = requireUser(request);
    const access = await getMissionAccess(pool, user);
    if (!access.isAdmin && !access.isAuthority) {
      fail(403, 'Apenas a Direção ou administradores podem alterar a configuração de prazos.');
    }
    const b = missionSettingsSchema.parse(request.body);
    const {rows} = await pool.query(
      `UPDATE mission_settings
       SET report_deadline_days = $1, counting_mode = $2, block_overdue_missions = $3, updated_by = $4, updated_at = now()
       WHERE id = 1
       RETURNING report_deadline_days, counting_mode, block_overdue_missions, updated_at`,
      [b.report_deadline_days, b.counting_mode, b.block_overdue_missions, user.id],
    );
    await pool.query(
      `INSERT INTO audit_logs (actor_id, action, entity, entity_id, module, data)
       VALUES ($1, 'mission_settings_updated', 'mission_settings', 1, 'processes', $2)`,
      [user.id, JSON.stringify(b)],
    );
    return {settings: rows[0], message: 'Configuração de missões atualizada.'};
  });

  app.post('/api/missions/run-alerts', async request => {
    const user = requireUser(request);
    const access = await getMissionAccess(pool, user);
    if (!access.canViewDirectionPanel) fail(403, 'Sem permissão para disparar alertas.');
    const settings = await getMissionSettings(pool);
    const holidays = await getHolidayDates(pool);
    const sent = await transaction(async db => processMissionAlerts(db, settings, holidays));
    return {sent, message: `${sent} alerta(s) de prazo processado(s).`};
  });

  app.post('/api/missions', async request => {
    const user = requireUser(request);
    const b = missionDraftSchema.parse(request.body);
    const created = await transaction(async db => {
      const settings = await getMissionSettings(db);
      if (settings.block_overdue_missions) {
        const holidays = await getHolidayDates(db);
        const existing = await db.query(
          `SELECT sm.mission_status, sm.report_due_date, p.end_date
           FROM service_missions sm JOIN administrative_processes p ON p.id = sm.process_id
           WHERE p.owner_id = $1 AND sm.mission_status IN ('completed_mission', 'returned')`,
          [user.id],
        );
        const hasOverdue = existing.rows.some((r: any) =>
          evaluateMissionDeadline(
            {end_date: isoDateOrNull(r.end_date) || '', report_due_date: isoDateOrNull(r.report_due_date), mission_status: r.mission_status},
            settings,
            holidays,
          ).is_overdue,
        );
        if (hasOverdue) fail(409, 'Existem relatórios de missão em atraso pendentes de entrega.');
      }

      const typeId = await getMissionTypeId(db);
      const proc = (await db.query(
        `INSERT INTO administrative_processes (
           type_id, owner_id, registered_by, department_id, responsible_department_id,
           applicant_name, subject, description, confidentiality, status, start_date, end_date
         ) VALUES ($1, $2, $2, $3, $3, $4, $5, $6, 'personal', 'draft', $7, $8)
         RETURNING id, created_at`,
        [typeId, user.id, user.department_id, user.name, b.subject, b.description, b.start_date, b.end_date],
      )).rows[0];

      await db.query(
        `INSERT INTO service_missions (
           process_id, mission_status, location, organizer_entity, represented_institution,
           participants, funding_context, vehicle_request_id
         ) VALUES ($1, 'draft', $2, $3, $4, $5, $6, $7)`,
        [proc.id, b.location, b.organizer_entity, b.represented_institution, b.participants, b.funding_context, b.vehicle_request_id],
      );

      // Associação estruturada de participantes (sem duplicar colaboradores)
      await db.query(
        `INSERT INTO service_mission_participants (process_id, user_id, role_in_mission)
         VALUES ($1, $2, 'lead')
         ON CONFLICT (process_id, user_id) DO NOTHING`,
        [proc.id, user.id],
      );
      const rawParticipantIds = Array.isArray((request.body as any)?.participant_ids) ? (request.body as any).participant_ids : [];
      for (const pid of rawParticipantIds) {
        const uid = Number(pid);
        if (Number.isInteger(uid) && uid > 0 && uid !== user.id) {
          const exists = await db.query('SELECT 1 FROM users WHERE id = $1 AND active AND deleted_at IS NULL', [uid]);
          if (exists.rowCount) {
            await db.query(
              `INSERT INTO service_mission_participants (process_id, user_id, role_in_mission)
               VALUES ($1, $2, 'participant')
               ON CONFLICT (process_id, user_id) DO NOTHING`,
              [proc.id, uid],
            );
          }
        }
      }

      await logMissionTransition(db, proc.id, user.id, 'mission_created', '', 'draft', `Missão registada: ${b.subject}`);
      return proc;
    });

    return {process_id: created.id, message: 'Missão de serviço criada em rascunho.'};
  });

  app.get('/api/missions/:id', async request => {
    const user = requireUser(request);
    const processId = Number((request.params as any).id);
    const access = await getMissionAccess(pool, user);
    const settings = await getMissionSettings(pool);
    const holidays = await getHolidayDates(pool);
    const row = await fetchMissionRow(pool, processId);
    if (!row) fail(404, 'Missão de serviço não encontrada.');
    if (row.owner_id !== user.id && !access.isAdmin && !access.isAuthority && !access.isProtocol && !canManageDept(access, row.department_id)) {
      fail(403, 'Sem permissão para consultar esta missão.');
    }

    const [eventsRes, docsRes, versionsRes] = await Promise.all([
      pool.query(
        `SELECT e.id, e.action, e.note, e.created_at, u.name AS actor
         FROM process_events e JOIN users u ON u.id = e.actor_id
         WHERE e.process_id = $1 ORDER BY e.id ASC`,
        [processId],
      ),
      pool.query(
        `SELECT id, original_name, mime, size, version, created_at
         FROM process_documents WHERE process_id = $1 AND deleted_at IS NULL ORDER BY id DESC`,
        [processId],
      ),
      pool.query(
        `SELECT mv.*, u.name AS created_by_name
         FROM mission_report_versions mv JOIN users u ON u.id = mv.created_by
         WHERE mv.process_id = $1 ORDER BY mv.version_number DESC`,
        [processId],
      ),
    ]);

    const mission = toSummary(row, settings, holidays);
    return {
      mission,
      settings,
      access,
      events: eventsRes.rows,
      documents: docsRes.rows,
      report_versions: versionsRes.rows as MissionReportVersion[],
      permissions: {
        can_edit_draft: (mission.owner_id === user.id || access.isProtocol || canManageDept(access, mission.department_id)) && ['draft', 'returned'].includes(mission.mission_status),
        can_communicate: (mission.owner_id === user.id || access.isProtocol || canManageDept(access, mission.department_id)) && mission.mission_status === 'draft',
        can_authorize: (access.isProtocol || canManageDept(access, mission.department_id)) && mission.mission_status === 'communicated',
        can_mark_completed: (mission.owner_id === user.id || access.isProtocol || canManageDept(access, mission.department_id)) && mission.mission_status === 'authorized',
        can_write_report: mission.owner_id === user.id && ['completed_mission', 'returned'].includes(mission.mission_status),
        can_return: (access.isAuthority || (mission.mission_status === 'communicated' && canManageDept(access, mission.department_id))) && ['communicated', 'report_submitted'].includes(mission.mission_status),
        can_acknowledge: access.isAuthority && mission.owner_id !== user.id && mission.mission_status === 'report_submitted',
        can_send_cabinet: (access.isProtocol || canManageDept(access, mission.department_id)) && mission.mission_status === 'supervisor_acknowledged',
        can_cancel: (mission.owner_id === user.id || canManageDept(access, mission.department_id)) && !['sent_to_cabinet', 'cancelled'].includes(mission.mission_status),
      },
    };
  });

  app.post('/api/missions/:id/communicate', async request => {
    const user = requireUser(request);
    const processId = Number((request.params as any).id);
    const b = missionCommunicateSchema.parse(request.body);
    await transaction(async db => {
      const row = await fetchMissionRow(db, processId);
      if (!row) fail(404, 'Missão não encontrada.');
      const access = await getMissionAccess(db, user);
      if (row.owner_id !== user.id && !access.isProtocol && !canManageDept(access, row.department_id)) {
        fail(403, 'Sem permissão para registar a comunicação prévia.');
      }
      if (row.mission_status !== 'draft') {
        fail(409, `Transição inválida a partir de "${missionStatusLabels[row.mission_status as MissionStatus]}".`);
      }
      await validateDocBelongsToProcess(db, processId, b.cabinet_comm_document_id);
      await db.query(
        `UPDATE service_missions
         SET mission_status = 'communicated', cabinet_comm_date = $1, cabinet_comm_by = $2, cabinet_comm_document_id = $3, updated_at = now()
         WHERE process_id = $4`,
        [b.cabinet_comm_date, user.id, b.cabinet_comm_document_id, processId],
      );
      await db.query(`UPDATE administrative_processes SET status = 'submitted', submitted_at = now(), version = version + 1 WHERE id = $1`, [processId]);
      await logMissionTransition(db, processId, user.id, 'mission_communicated', 'draft', 'communicated', b.note || `Comunicação prévia registada em ${fmtDatePt(b.cabinet_comm_date)}.`);
    });
    return {message: 'Comunicação prévia ao Gabinete registada.'};
  });

  app.post('/api/missions/:id/authorize', async request => {
    const user = requireUser(request);
    const processId = Number((request.params as any).id);
    const b = missionAuthorizeSchema.parse(request.body);
    await transaction(async db => {
      const row = await fetchMissionRow(db, processId);
      if (!row) fail(404, 'Missão não encontrada.');
      const access = await getMissionAccess(db, user);
      if (!access.isProtocol && !canManageDept(access, row.department_id)) {
        fail(403, 'Sem permissão para registar a autorização do Gabinete.');
      }
      if (row.mission_status !== 'communicated') {
        fail(409, 'A missão só pode ser autorizada após comunicação prévia ao Gabinete.');
      }
      if (!row.cabinet_comm_date || !row.cabinet_comm_document_id) {
        fail(400, 'Falta o registo/anexo da comunicação prévia ao Gabinete.');
      }
      await validateDocBelongsToProcess(db, processId, b.cabinet_response_document_id);

      // Evitar sobreposição indevida com férias ou ausências aprovadas para qualquer participante
      const mStart = isoDateOrNull(row.start_date);
      const mEnd = isoDateOrNull(row.end_date);
      if (mStart && mEnd) {
        const conflicts = (await db.query(
          `WITH mission_people AS (
             SELECT $1::int AS user_id
             UNION
             SELECT user_id FROM service_mission_participants WHERE process_id = $2
           )
           SELECT u.name AS employee_name, pt.name AS type_name, ap.start_date, ap.end_date
           FROM mission_people mp
           JOIN users u ON u.id = mp.user_id
           JOIN administrative_processes ap ON ap.owner_id = mp.user_id
           JOIN process_types pt ON pt.id = ap.type_id
           WHERE ap.status = 'approved'
             AND pt."group" IN ('leave', 'absence')
             AND ap.start_date IS NOT NULL AND ap.end_date IS NOT NULL
             AND ap.start_date <= $4::date AND ap.end_date >= $3::date
           LIMIT 3`,
          [row.owner_id, processId, mStart, mEnd],
        )).rows;
        if (conflicts.length > 0) {
          const c = conflicts[0];
          fail(
            409,
            `Não é possível autorizar a missão: ${c.employee_name} já tem "${c.type_name}" aprovado(a) entre ${fmtDatePt(isoDateOrNull(c.start_date) || '')} e ${fmtDatePt(isoDateOrNull(c.end_date) || '')}. Regularize a sobreposição antes de autorizar.`,
          );
        }
      }

      await db.query(
        `UPDATE service_missions
         SET mission_status = 'authorized', cabinet_response_date = $1, cabinet_response_by = $2,
             cabinet_response_document_id = $3, cabinet_response_note = $4, updated_at = now()
         WHERE process_id = $5`,
        [b.cabinet_response_date, user.id, b.cabinet_response_document_id, b.cabinet_response_note, processId],
      );
      await db.query(`UPDATE administrative_processes SET status = 'analysis', version = version + 1 WHERE id = $1`, [processId]);
      await logMissionTransition(db, processId, user.id, 'mission_authorized', 'communicated', 'authorized', b.cabinet_response_note || `Autorizada com resposta do Gabinete de ${fmtDatePt(b.cabinet_response_date)}.`);
      await notifyHrMissionEvent(
        db,
        `Missão autorizada (${formatMissionCode(processId, row.created_at)})`,
        `A missão de ${row.owner_name} (${row.location || 'destino indicado'}, ${fmtDatePt(mStart || '')} a ${fmtDatePt(mEnd || '')}) foi autorizada e está refletida como «Em missão» na Efetividade.`,
      );
    });
    return {message: 'Missão concertada / autorizada com sucesso.'};
  });

  app.post('/api/missions/:id/complete', async request => {
    const user = requireUser(request);
    const processId = Number((request.params as any).id);
    const due = await transaction(async db => {
      const row = await fetchMissionRow(db, processId);
      if (!row) fail(404, 'Missão não encontrada.');
      const access = await getMissionAccess(db, user);
      if (row.owner_id !== user.id && !access.isProtocol && !canManageDept(access, row.department_id)) {
        fail(403, 'Sem permissão para marcar a missão como realizada.');
      }
      if (row.mission_status !== 'authorized') {
        fail(409, 'A missão só pode ser marcada como realizada depois de autorizada.');
      }
      const settings = await getMissionSettings(db);
      const holidays = await getHolidayDates(db);
      const dueDate = computeMissionReportDueDate(isoDateOrNull(row.end_date) || '', settings.report_deadline_days, settings.counting_mode, holidays);
      await db.query(
        `UPDATE service_missions SET mission_status = 'completed_mission', completed_at = now(), report_due_date = $1, updated_at = now() WHERE process_id = $2`,
        [dueDate, processId],
      );
      await logMissionTransition(db, processId, user.id, 'mission_completed', 'authorized', 'completed_mission', `Missão marcada como realizada. Prazo do relatório: ${fmtDatePt(dueDate)}.`);
      return dueDate;
    });
    return {report_due_date: due, message: `Missão marcada como realizada. Prazo do relatório: ${fmtDatePt(due)}.`};
  });

  app.post('/api/missions/:id/report', async request => {
    const user = requireUser(request);
    const processId = Number((request.params as any).id);
    const b = missionReportSchema.parse(request.body);
    const result = await transaction(async db => {
      const row = await fetchMissionRow(db, processId);
      if (!row) fail(404, 'Missão não encontrada.');
      if (row.owner_id !== user.id) {
        fail(403, 'Apenas o titular da missão pode redigir ou submeter o relatório.');
      }
      if (!['completed_mission', 'returned'].includes(row.mission_status)) {
        fail(409, 'Não é possível submeter ou editar o relatório no estado atual da missão.');
      }

      const latest = (await db.query(
        'SELECT * FROM mission_report_versions WHERE process_id = $1 ORDER BY version_number DESC LIMIT 1',
        [processId],
      )).rows[0];

      let savedVersion: any;
      if (latest && !latest.is_submitted) {
        savedVersion = (await db.query(
          `UPDATE mission_report_versions
           SET context_text=$1, objective_text=$2, activities_text=$3, results_text=$4,
               constraints_text=$5, recommendations_text=$6, next_steps_text=$7, observations_text=$8,
               is_submitted=$9, submitted_at=CASE WHEN $9 THEN now() ELSE NULL END
           WHERE id=$10 RETURNING *`,
          [b.context_text, b.objective_text, b.activities_text, b.results_text, b.constraints_text, b.recommendations_text, b.next_steps_text, b.observations_text, b.submit, latest.id],
        )).rows[0];
      } else {
        const nextVer = latest ? Number(latest.version_number) + 1 : 1;
        savedVersion = (await db.query(
          `INSERT INTO mission_report_versions (
             process_id, version_number, is_submitted, context_text, objective_text, activities_text,
             results_text, constraints_text, recommendations_text, next_steps_text, observations_text,
             created_by, submitted_at
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,CASE WHEN $3 THEN now() ELSE NULL END)
           RETURNING *`,
          [processId, nextVer, b.submit, b.context_text, b.objective_text, b.activities_text, b.results_text, b.constraints_text, b.recommendations_text, b.next_steps_text, b.observations_text, user.id],
        )).rows[0];
      }

      if (b.submit) {
        await db.query(
          `UPDATE service_missions SET mission_status = 'report_submitted', return_reason = '', updated_at = now() WHERE process_id = $1`,
          [processId],
        );
        await logMissionTransition(db, processId, user.id, 'mission_report_submitted', row.mission_status, 'report_submitted', `Relatório versão v${savedVersion.version_number} submetido.`);
      }
      return savedVersion;
    });

    return {
      version: result,
      message: b.submit
        ? `Relatório v${result.version_number} submetido com sucesso (versão imutável).`
        : `Rascunho do relatório v${result.version_number} guardado.`,
    };
  });

  app.post('/api/missions/:id/return', async request => {
    const user = requireUser(request);
    const processId = Number((request.params as any).id);
    const b = missionReturnSchema.parse(request.body);
    await transaction(async db => {
      const row = await fetchMissionRow(db, processId);
      if (!row) fail(404, 'Missão não encontrada.');
      const access = await getMissionAccess(db, user);
      if (!access.isAuthority && !(row.mission_status === 'communicated' && canManageDept(access, row.department_id))) {
        fail(403, 'Apenas o Conselho Diretivo pode devolver um relatório submetido para correção.');
      }
      if (!['communicated', 'report_submitted'].includes(row.mission_status)) {
        fail(409, 'Apenas missões comunicadas ou com relatório submetido podem ser devolvidas.');
      }
      await db.query(
        `UPDATE service_missions SET mission_status = 'returned', return_reason = $1, updated_at = now() WHERE process_id = $2`,
        [b.reason, processId],
      );
      await db.query(`UPDATE administrative_processes SET status = 'returned', version = version + 1 WHERE id = $1`, [processId]);
      await logMissionTransition(db, processId, user.id, 'mission_returned', row.mission_status, 'returned', b.reason);
      await db.query(
        `INSERT INTO notifications (user_id, title, body, module) VALUES ($1, $2, $3, 'processes')`,
        [row.owner_id, `Missão devolvida para correção (${formatCode(processId, row.created_at)})`, b.reason],
      );
    });
    return {message: 'Missão devolvida para correção. O titular poderá criar uma nova versão do relatório.'};
  });

  app.post('/api/missions/:id/acknowledge', async request => {
    const user = requireUser(request);
    const processId = Number((request.params as any).id);
    const b = missionAckSchema.parse(request.body);
    await transaction(async db => {
      const row = await fetchMissionRow(db, processId);
      if (!row) fail(404, 'Missão não encontrada.');
      if (Number(row.owner_id) === user.id) {
        fail(403, 'O próprio titular da missão não pode registar o conhecimento do superior hierárquico.');
      }
      const access = await getMissionAccess(db, user);
      if (!access.isAuthority) {
        fail(403, 'Apenas o Conselho Diretivo (ou autoridade designada) pode aprovar e registar conhecimento do relatório.');
      }
      if (row.mission_status !== 'report_submitted') {
        fail(409, 'A aprovação do Conselho Diretivo exige que o relatório esteja submetido.');
      }
      await db.query(
        `UPDATE service_missions
         SET mission_status = 'supervisor_acknowledged', supervisor_ack_by = $1, supervisor_ack_at = now(), supervisor_ack_note = $2, updated_at = now()
         WHERE process_id = $3`,
        [user.id, b.note, processId],
      );
      await logMissionTransition(db, processId, user.id, 'mission_supervisor_acknowledged', 'report_submitted', 'supervisor_acknowledged', b.note || 'Relatório aprovado / conhecimento registado pelo Conselho Diretivo.');
    });
    return {message: 'Relatório aprovado pelo Conselho Diretivo.'};
  });

  app.post('/api/missions/:id/send-cabinet', async request => {
    const user = requireUser(request);
    const processId = Number((request.params as any).id);
    const b = missionSendCabinetSchema.parse(request.body);
    await transaction(async db => {
      const row = await fetchMissionRow(db, processId);
      if (!row) fail(404, 'Missão não encontrada.');
      const access = await getMissionAccess(db, user);
      if (!access.isProtocol && !canManageDept(access, row.department_id)) {
        fail(403, 'Sem permissão para registar o envio ao Gabinete.');
      }
      if (row.mission_status !== 'supervisor_acknowledged') {
        fail(409, 'A missão só pode ser concluída após o conhecimento do superior hierárquico.');
      }
      await validateDocBelongsToProcess(db, processId, b.cabinet_sent_document_id);
      await db.query(
        `UPDATE service_missions
         SET mission_status = 'sent_to_cabinet', cabinet_sent_date = $1, cabinet_sent_by = $2,
             cabinet_sent_document_id = $3, cabinet_sent_reference = $4, updated_at = now()
         WHERE process_id = $5`,
        [b.cabinet_sent_date, user.id, b.cabinet_sent_document_id, b.cabinet_sent_reference, processId],
      );
      await db.query(`UPDATE administrative_processes SET status = 'approved', closed_at = now(), version = version + 1 WHERE id = $1`, [processId]);
      await logMissionTransition(db, processId, user.id, 'mission_sent_to_cabinet', 'supervisor_acknowledged', 'sent_to_cabinet', b.cabinet_sent_reference || `Enviado ao Gabinete em ${fmtDatePt(b.cabinet_sent_date)}.`);
      await notifyHrMissionEvent(
        db,
        `Missão concluída (${formatMissionCode(processId, row.created_at)})`,
        `A missão de ${row.owner_name} foi encerrada e enviada ao Gabinete. A situação na Efetividade foi atualizada automaticamente.`,
      );
    });
    return {message: 'Missão concluída e envio ao Gabinete registado.'};
  });

  app.post('/api/missions/:id/cancel', async request => {
    const user = requireUser(request);
    const processId = Number((request.params as any).id);
    const b = missionCancelSchema.parse(request.body);
    await transaction(async db => {
      const row = await fetchMissionRow(db, processId);
      if (!row) fail(404, 'Missão não encontrada.');
      const access = await getMissionAccess(db, user);
      if (row.owner_id !== user.id && !canManageDept(access, row.department_id)) {
        fail(403, 'Sem permissão para cancelar esta missão.');
      }
      if (['sent_to_cabinet', 'cancelled'].includes(row.mission_status)) {
        fail(409, 'Esta missão já não pode ser cancelada.');
      }
      await db.query(
        `UPDATE service_missions SET mission_status = 'cancelled', cancel_reason = $1, updated_at = now() WHERE process_id = $2`,
        [b.reason, processId],
      );
      await db.query(`UPDATE administrative_processes SET status = 'cancelled', closed_at = now(), version = version + 1 WHERE id = $1`, [processId]);
      await logMissionTransition(db, processId, user.id, 'mission_cancelled', row.mission_status, 'cancelled', b.reason);
      if (['authorized', 'completed_mission', 'report_submitted', 'returned', 'supervisor_acknowledged'].includes(row.mission_status)) {
        await notifyHrMissionEvent(
          db,
          `Missão cancelada (${formatMissionCode(processId, row.created_at)})`,
          `A missão de ${row.owner_name} foi cancelada e removida da situação «Em missão» na Efetividade. Motivo: ${b.reason}`,
        );
      }
    });
    return {message: 'Missão cancelada.'};
  });

  // PDF oficial — Relatório de Missão de Serviço (estrutura da minuta do INSP)
  app.get('/api/missions/:id/report.pdf', async (request, reply) => {
    const user = requireUser(request);
    const processId = Number((request.params as any).id);
    const inline = (request.query as any)?.inline === '1';
    const access = await getMissionAccess(pool, user);
    const row = await fetchMissionRow(pool, processId);
    if (!row) fail(404, 'Missão não encontrada.');
    if (row.owner_id !== user.id && !access.isAdmin && !access.isAuthority && !access.isProtocol && !canManageDept(access, row.department_id)) {
      fail(403, 'Sem permissão para gerar este relatório.');
    }

    const report = (await pool.query(
      'SELECT * FROM mission_report_versions WHERE process_id = $1 ORDER BY version_number DESC LIMIT 1',
      [processId],
    )).rows[0] as MissionReportVersion | undefined;

    const code = formatCode(processId, row.created_at);
    const startPt = fmtDatePt(isoDateOrNull(row.start_date));
    const endPt = fmtDatePt(isoDateOrNull(row.end_date));

    const {doc, margin: left, drawDualSignature, finish} = createLetterheadPdf({
      serviceSubtitle: row.department_name || 'Instituto Nacional de Saúde Pública',
    });
    const width = doc.page.width - left * 2;

    doc.font('Helvetica-Bold').fontSize(15).fillColor('#0F3A52')
      .text('RELATÓRIO DE MISSÃO DE SERVIÇO', left, doc.y, {width, align: 'center'});
    doc.moveDown(0.25);
    doc.font('Helvetica').fontSize(10).fillColor('#475569')
      .text(`${row.subject} – ${startPt} a ${endPt} (${code}${report ? ` · v${report.version_number}` : ''})`, left, doc.y, {width, align: 'center'});
    doc.moveDown(0.9);

    // Tabela de identificação (igual à minuta do INSP)
    const idRows: Array<[string, string]> = [
      ['Missão', row.subject],
      ['Data(s)', `${startPt} a ${endPt}`],
      ['Local', row.location || '—'],
      ['Entidade organizadora', row.organizer_entity || '—'],
      ['Instituição representada', row.represented_institution || 'Instituto Nacional de Saúde Pública (INSP)'],
      ['Participante(s)', row.participants || row.owner_name],
      ['Serviço / Direção', row.department_name || '—'],
      ['Enquadramento / financiamento', row.funding_context || '—'],
    ];

    const col1W = 165;
    const col2W = width - col1W;
    for (const [label, value] of idRows) {
      const textH = Math.max(18, doc.heightOfString(value, {width: col2W - 14, lineGap: 1.5}) + 8);
      const y = doc.y;
      if (y + textH > doc.page.height - 80) doc.addPage();
      const rowY = doc.y;
      doc.rect(left, rowY, col1W, textH).fillAndStroke('#eef4f9', '#cbd5e1');
      doc.rect(left + col1W, rowY, col2W, textH).fillAndStroke('#ffffff', '#cbd5e1');
      doc.font('Helvetica-Bold').fontSize(9).fillColor('#0F3A52').text(label, left + 7, rowY + 5, {width: col1W - 14});
      doc.font('Helvetica').fontSize(9).fillColor('#0f172a').text(value, left + col1W + 7, rowY + 5, {width: col2W - 14});
      doc.y = rowY + textH;
    }
    doc.moveDown(0.8);

    const drawSection = (title: string, body: string) => {
      if (doc.y > doc.page.height - 110) doc.addPage();
      doc.font('Helvetica-Bold').fontSize(11).fillColor('#0F3A52').text(title, left, doc.y, {width});
      const lineY = doc.y + 2;
      doc.moveTo(left, lineY).lineTo(left + width, lineY).strokeColor('#0F3A52').lineWidth(0.9).stroke();
      doc.y = lineY + 8;
      doc.font('Helvetica').fontSize(9.5).fillColor('#1e293b').text(body?.trim() || '—', left, doc.y, {width, lineGap: 2});
      doc.moveDown(0.8);
    };

    drawSection('1. Enquadramento', report?.context_text || row.description || '');
    drawSection('2. Objetivos da missão', report?.objective_text || '');
    drawSection('3. Atividades desenvolvidas', report?.activities_text || '');
    drawSection('4. Principais assuntos abordados e resultados alcançados', report?.results_text || '');
    drawSection('5. Constrangimentos', report?.constraints_text || '');
    drawSection('6. Conclusões e recomendações', report?.recommendations_text || '');
    drawSection('7. Próximos passos e observações', [report?.next_steps_text, report?.observations_text].filter(Boolean).join('\n\n'));

    doc.moveDown(0.6);
    doc.font('Helvetica').fontSize(9.5).fillColor('#334155').text(`Praia, ${formatLongDatePt()}`, left, doc.y);

    drawDualSignature(
      'O(A) Técnico(a)',
      row.owner_name,
      'Visto / Despacho da Direção',
      row.supervisor_ack_by_name || '',
    );

    const pdf = await finish();
    return reply
      .type('application/pdf')
      .header('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="Relatorio-Missao-${code}.pdf"`)
      .send(pdf);
  });
}
