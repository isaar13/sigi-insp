import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {pool,type DB} from '../../../packages/database/index.js';
import type {AvailabilityCalendarEvent,AvailabilityCalendarRow,HrMissionRecord} from '../../../packages/shared/hr.js';
import {requireUser,fail} from './security.js';

export const AUTHORIZED_MISSION_STATUSES=[
  'authorized',
  'completed_mission',
  'report_submitted',
  'returned',
  'supervisor_acknowledged',
  'sent_to_cabinet',
] as const;

export const MISSION_STATUS_LABELS:Record<string,string>={
  draft:'Rascunho',
  communicated:'Comunicada ao Gabinete',
  authorized:'Autorizada',
  completed_mission:'Realizada',
  report_submitted:'Relatório submetido',
  returned:'Devolvida para correção',
  supervisor_acknowledged:'Conhecimento do superior',
  sent_to_cabinet:'Concluída (enviada ao Gabinete)',
  cancelled:'Cancelada',
};

function missionRef(processId:number,createdAt:Date|string){
  const y=new Date(createdAt).getUTCFullYear()||new Date().getUTCFullYear();
  return `MIS-${y}-${String(processId).padStart(6,'0')}`;
}

function monthBounds(year:number,month:number){
  const start=`${year}-${String(month).padStart(2,'0')}-01`;
  const lastDay=new Date(Date.UTC(year,month,0,12)).getUTCDate();
  const end=`${year}-${String(month).padStart(2,'0')}-${String(lastDay).padStart(2,'0')}`;
  return {start,end,lastDay};
}

function eachDay(start:string,end:string):string[]{
  const out:string[]=[];
  if(!start||!end||start>end)return out;
  const c=new Date(`${start}T12:00:00Z`),lim=new Date(`${end}T12:00:00Z`);
  while(c<=lim){
    out.push(c.toISOString().slice(0,10));
    c.setUTCDate(c.getUTCDate()+1);
  }
  return out;
}

async function hrScope(db:DB,userId:number,roles:string[]=[]){
  const isAdmin=roles.includes('admin');
  const gs=(await db.query(
    "SELECT role,department_id FROM process_grants WHERE user_id=$1 AND role IN ('hr','hr_director') AND (expires_at IS NULL OR expires_at>now())",
    [userId],
  )).rows;
  const isHr=isAdmin||gs.length>0;
  const global=isAdmin||gs.some(g=>g.department_id===null);
  const departmentIds=new Set<number>();
  for(const g of gs)if(g.department_id!==null)departmentIds.add(Number(g.department_id));
  return {isHr,global,departmentIds};
}

function canDept(scope:{global:boolean;departmentIds:Set<number>},deptId:number|null){
  return scope.global||(deptId!==null&&scope.departmentIds.has(Number(deptId)));
}

export async function hrMissionRoutes(app:FastifyInstance){
  // Lista só-leitura para o RH das missões autorizadas/concluídas vindas do Secretariado
  app.get('/api/hr/missions',async r=>{
    const actor=requireUser(r);
    const scope=await hrScope(pool,actor.id,actor.roles);
    if(!scope.isHr)fail(403,'Acesso reservado aos Recursos Humanos.');

    const q=z.object({
      year:z.coerce.number().int().min(2020).max(2100).optional(),
      month:z.coerce.number().int().min(1).max(12).optional(),
      status:z.string().trim().max(40).optional(),
      department_id:z.coerce.number().int().positive().optional(),
    }).parse(r.query||{});

    const params:unknown[]=[AUTHORIZED_MISSION_STATUSES];
    const conds:string[]=['sm.mission_status = ANY($1::text[])'];

    if(q.year&&q.month){
      const {start,end}=monthBounds(q.year,q.month);
      params.push(start,end);
      conds.push(`p.start_date <= $${params.length}::date AND p.end_date >= $${params.length-1}::date`);
    }else if(q.year){
      params.push(`${q.year}-01-01`,`${q.year}-12-31`);
      conds.push(`p.start_date <= $${params.length}::date AND p.end_date >= $${params.length-1}::date`);
    }
    if(q.status){
      params.push(q.status);
      conds.push(`sm.mission_status = $${params.length}`);
    }

    const {rows}=await pool.query(
      `WITH mission_people AS (
         SELECT sm.process_id, p.owner_id AS user_id, 'lead'::text AS role_in_mission
         FROM service_missions sm
         JOIN administrative_processes p ON p.id = sm.process_id
         UNION
         SELECT smp.process_id, smp.user_id, smp.role_in_mission
         FROM service_mission_participants smp
       )
       SELECT DISTINCT ON (sm.process_id, mp.user_id)
         sm.process_id,
         sm.mission_status,
         sm.location AS destination,
         p.subject AS purpose,
         p.start_date,
         p.end_date,
         p.created_at,
         mp.user_id,
         mp.role_in_mission,
         u.name AS employee_name,
         u.department_id,
         d.name AS department,
         ep.employee_number,
         (
           SELECT json_agg(json_build_object(
             'id', ap2.id,
             'subject', ap2.subject,
             'type_name', pt2.name,
             'start_date', ap2.start_date,
             'end_date', ap2.end_date
           ))
           FROM administrative_processes ap2
           JOIN process_types pt2 ON pt2.id = ap2.type_id
           WHERE ap2.owner_id = mp.user_id
             AND ap2.status = 'approved'
             AND pt2."group" IN ('leave','absence')
             AND ap2.start_date IS NOT NULL AND ap2.end_date IS NOT NULL
             AND ap2.start_date <= p.end_date
             AND ap2.end_date >= p.start_date
         ) AS overlaps
       FROM service_missions sm
       JOIN administrative_processes p ON p.id = sm.process_id
       JOIN mission_people mp ON mp.process_id = sm.process_id
       JOIN users u ON u.id = mp.user_id AND u.deleted_at IS NULL
       LEFT JOIN departments d ON d.id = u.department_id
       LEFT JOIN hr_employee_profiles ep ON ep.user_id = u.id
       WHERE ${conds.join(' AND ')}
         AND p.start_date IS NOT NULL AND p.end_date IS NOT NULL
       ORDER BY sm.process_id, mp.user_id, (mp.role_in_mission = 'lead') DESC`,
      params,
    );

    const items:HrMissionRecord[]=rows
      .filter(row=>canDept(scope,row.department_id))
      .filter(row=>!q.department_id||Number(row.department_id)===q.department_id)
      .map(row=>{
        const overlaps=Array.isArray(row.overlaps)?row.overlaps:[];
        const overlapDetail=overlaps.length
          ?overlaps.map((o:{type_name:string;start_date:string;end_date:string})=>`${o.type_name} (${String(o.start_date).slice(0,10)} a ${String(o.end_date).slice(0,10)})`).join('; ')
          :null;
        return {
          process_id:Number(row.process_id),
          reference:missionRef(Number(row.process_id),row.created_at),
          user_id:Number(row.user_id),
          employee_name:row.employee_name,
          employee_number:row.employee_number||null,
          department_id:row.department_id?Number(row.department_id):null,
          department:row.department||null,
          start_date:String(row.start_date).slice(0,10),
          end_date:String(row.end_date).slice(0,10),
          destination:row.destination||'',
          purpose:row.purpose||'',
          mission_status:row.mission_status,
          mission_status_label:MISSION_STATUS_LABELS[row.mission_status]||row.mission_status,
          role_in_mission:(row.role_in_mission==='lead'?'lead':'participant') as 'lead'|'participant',
          has_overlap:overlaps.length>0,
          overlap_detail:overlapDetail,
        };
      })
      .sort((a,b)=>b.start_date.localeCompare(a.start_date)||b.process_id-a.process_id);

    return {items,total:items.length};
  });

  // Calendário integrado de disponibilidade (férias, ausências, baixas médicas e missões autorizadas)
  app.get('/api/hr/availability-calendar',async r=>{
    const actor=requireUser(r);
    const scope=await hrScope(pool,actor.id,actor.roles);
    if(!scope.isHr)fail(403,'Acesso reservado aos Recursos Humanos.');

    const now=new Date();
    const q=z.object({
      year:z.coerce.number().int().min(2020).max(2100).default(now.getUTCFullYear()),
      month:z.coerce.number().int().min(1).max(12).default(now.getUTCMonth()+1),
      department_id:z.coerce.number().int().positive().optional(),
    }).parse(r.query||{});

    const {start,end,lastDay}=monthBounds(q.year,q.month);

    const people=(await pool.query(
      `SELECT u.id,u.name,u.department_id,d.name AS department,ep.employee_number
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       LEFT JOIN hr_employee_profiles ep ON ep.user_id = u.id
       WHERE u.active AND u.deleted_at IS NULL
       ORDER BY u.name`,
    )).rows
      .filter(u=>canDept(scope,u.department_id))
      .filter(u=>!q.department_id||Number(u.department_id)===q.department_id);

    const map=new Map<number,AvailabilityCalendarRow>();
    for(const u of people){
      map.set(Number(u.id),{
        user_id:Number(u.id),
        name:u.name,
        employee_number:u.employee_number||null,
        department_id:u.department_id?Number(u.department_id):null,
        department:u.department||null,
        events:[],
        overlap_dates:[],
      });
    }

    // Férias e ausências aprovadas
    const procs=(await pool.query(
      `SELECT p.id,p.owner_id,p.protocol,p.subject,p.start_date,p.end_date,p.status,t.key AS type_key,t.name AS type_name,t."group" AS type_group
       FROM administrative_processes p
       JOIN process_types t ON t.id = p.type_id
       WHERE p.status = 'approved'
         AND t."group" IN ('leave','absence')
         AND p.start_date IS NOT NULL AND p.end_date IS NOT NULL
         AND p.start_date <= $2::date AND p.end_date >= $1::date`,
      [start,end],
    )).rows;

    for(const p of procs){
      const row=map.get(Number(p.owner_id));
      if(!row)continue;
      const key=String(p.type_key||'').toLowerCase();
      const isSick=key.includes('medical')||key.includes('sick')||key.includes('atestado')||key.includes('baixa');
      const kind:AvailabilityCalendarEvent['kind']=p.type_group==='leave'?'leave':isSick?'sick_leave':'absence';
      row.events.push({
        kind,
        label:kind==='leave'?'Férias':kind==='sick_leave'?'Baixa médica':'Ausência',
        reference:p.protocol||`PRO-${p.id}`,
        start_date:String(p.start_date).slice(0,10),
        end_date:String(p.end_date).slice(0,10),
        status:p.status,
        detail:p.type_name||p.subject||'',
      });
    }

    // Missões autorizadas («Em missão»)
    const missions=(await pool.query(
      `WITH mission_people AS (
         SELECT sm.process_id, p.owner_id AS user_id
         FROM service_missions sm
         JOIN administrative_processes p ON p.id = sm.process_id
         UNION
         SELECT smp.process_id, smp.user_id
         FROM service_mission_participants smp
       )
       SELECT DISTINCT sm.process_id, mp.user_id, sm.location, sm.mission_status, p.start_date, p.end_date, p.created_at
       FROM service_missions sm
       JOIN administrative_processes p ON p.id = sm.process_id
       JOIN mission_people mp ON mp.process_id = sm.process_id
       WHERE sm.mission_status = ANY($3::text[])
         AND p.start_date IS NOT NULL AND p.end_date IS NOT NULL
         AND p.start_date <= $2::date AND p.end_date >= $1::date`,
      [start,end,AUTHORIZED_MISSION_STATUSES],
    )).rows;

    for(const m of missions){
      const row=map.get(Number(m.user_id));
      if(!row)continue;
      row.events.push({
        kind:'mission',
        label:'Em missão',
        reference:missionRef(Number(m.process_id),m.created_at),
        start_date:String(m.start_date).slice(0,10),
        end_date:String(m.end_date).slice(0,10),
        status:m.mission_status,
        detail:m.location?`Destino: ${m.location}`:'Missão de serviço autorizada',
      });
    }

    // Detetar datas com sobreposição (ex.: missão + férias/ausência no mesmo dia)
    for(const row of map.values()){
      const dayKinds=new Map<string,Set<string>>();
      for(const ev of row.events){
        const cs=ev.start_date>start?ev.start_date:start;
        const ce=ev.end_date<end?ev.end_date:end;
        for(const d of eachDay(cs,ce)){
          let s=dayKinds.get(d);
          if(!s){s=new Set();dayKinds.set(d,s);}
          s.add(ev.kind==='mission'?'mission':'away');
        }
      }
      row.overlap_dates=[...dayKinds.entries()]
        .filter(([,s])=>s.has('mission')&&s.has('away'))
        .map(([d])=>d)
        .sort();
    }

    return {
      year:q.year,
      month:q.month,
      days_in_month:lastDay,
      start_date:start,
      end_date:end,
      rows:[...map.values()],
    };
  });
}
