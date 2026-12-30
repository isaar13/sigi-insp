import {institutionalWorkspaces} from './institutional-routes.js';
import {platformsForUser} from './integrations.js';
import {taskProfileSql} from './task-profile-query.js';
import type {FastifyInstance} from 'fastify';
import {pool} from '../../../packages/database/index.js';
import {hasModule} from '../../../packages/shared/index.js';
import {requireUser,canManage} from './security.js';
import {mandateDemoEnabled} from './mandate-demo.js';
export async function stateRoutes(app:FastifyInstance){
  app.get('/api/state',async request=>{
    if(!request.user)return {user:null,csrf:request.csrf};
    const transport=hasModule(request.user,'transport'),manager=canManage(request.user),admin=request.user.roles.includes('admin');
    const settings=transport&&!request.user.must_change_password?(await pool.query('SELECT lead_hours,lead_time_enforced,document_alert_days,reminder_hours FROM settings')).rows[0]:null;
    if(request.user.must_change_password)return {user:request.user,csrf:request.csrf,settings,vehicles:[],drivers:[],requests:[],agenda:[],blocks:[],departments:[],organization_units:[],users:[],notifications:[],documents:[],maintenance:[],fuel:[],audit:[],alerts:[]};
    const [vehicles,drivers,requests,agenda,blocks,departments,users,notifications,documents,maintenance,fuel,audit,organizationUnits]=await Promise.all([
      transport?pool.query(`SELECT v.*,EXISTS(SELECT 1 FROM assignments a JOIN requests r ON r.id=a.request_id WHERE a.vehicle_id=v.id AND r.status='in_progress') in_use,EXISTS(SELECT 1 FROM vehicle_blocks b WHERE b.vehicle_id=v.id AND b.released_at IS NULL AND b.start<=now() AND b."end">now()) blocked FROM vehicles v WHERE v.deleted_at IS NULL ORDER BY v.id`):Promise.resolve({rows:[]}),
      manager?pool.query('SELECT * FROM drivers ORDER BY name'):Promise.resolve({rows:[]}),
      transport?pool.query(`SELECT r.*,u.name requester,d.name department,a.vehicle_id,v.brand||' '||v.model||' · '||v.plate vehicle,a.driver_id,dr.name driver,t.km_start,t.km_end,t.fuel_start,t.fuel_end,t.condition_start,t.incidents,t.actual_start,t.actual_end FROM requests r JOIN users u ON u.id=r.user_id LEFT JOIN departments d ON d.id=r.department_id LEFT JOIN assignments a ON a.request_id=r.id LEFT JOIN vehicles v ON v.id=a.vehicle_id LEFT JOIN drivers dr ON dr.id=a.driver_id LEFT JOIN trip_logs t ON t.request_id=r.id ${manager?'':'WHERE r.user_id=$1'} ORDER BY r.created_at DESC LIMIT 500`,manager?[]:[request.user.id]):Promise.resolve({rows:[]}),
      transport?pool.query(`SELECT r.id,a.start,a."end",r.status,a.vehicle_id,v.brand||' '||v.model||' · '||v.plate vehicle,a.driver_id FROM assignments a JOIN requests r ON r.id=a.request_id JOIN vehicles v ON v.id=a.vehicle_id WHERE r.status IN ('approved','in_progress','completed') AND a.start>now()-interval '1 year' ORDER BY a.start`):Promise.resolve({rows:[]}),
      transport?pool.query('SELECT b.*,least(b."end",coalesce(b.released_at,b."end")) AS "end" FROM vehicle_blocks b JOIN vehicles v ON v.id=b.vehicle_id WHERE v.deleted_at IS NULL AND b.start<least(b."end",coalesce(b.released_at,b."end")) AND least(b."end",coalesce(b.released_at,b."end"))>now()-interval \'1 year\' ORDER BY start'):Promise.resolve({rows:[]}),
      pool.query('SELECT * FROM departments ORDER BY name'),
      admin?pool.query(`SELECT u.id,u.name,u.email,u.department_id,u.active,u.must_change_password,u.modules,u.stock_role,u.integration_role,u.avatar_updated_at,d.name department,EXISTS(SELECT 1 FROM task_grants g WHERE g.user_id=u.id AND g.role='board') task_board,${taskProfileSql} task_profile,array_agg(r.role) roles,coalesce((SELECT json_agg(json_build_object('role',g.role,'type_id',g.type_id,'department_id',g.department_id,'justification',g.justification,'expires_at',g.expires_at) ORDER BY g.id) FROM process_grants g WHERE g.user_id=u.id),'[]'::json) process_grants FROM users u LEFT JOIN departments d ON d.id=u.department_id JOIN user_roles r ON r.user_id=u.id WHERE u.deleted_at IS NULL GROUP BY u.id,d.name ORDER BY u.name`):Promise.resolve({rows:[]}),
      pool.query('SELECT * FROM notifications WHERE user_id=$1 AND (module IS NULL OR module=ANY($2::text[])) ORDER BY id DESC LIMIT 100',[request.user.id,request.user.modules]),
      manager?pool.query('SELECT d.*,v.plate FROM vehicle_documents d JOIN vehicles v ON v.id=d.vehicle_id WHERE v.deleted_at IS NULL ORDER BY d.expiry'):Promise.resolve({rows:[]}),
      manager?pool.query('SELECT m.*,v.plate,b.start AS block_start,b."end" AS block_end,b.released_at FROM maintenance_records m JOIN vehicles v ON v.id=m.vehicle_id LEFT JOIN vehicle_blocks b ON b.id=m.block_id ORDER BY coalesce(m.completed_on,m.date) DESC,m.id DESC LIMIT 300'):Promise.resolve({rows:[]}),
      manager?pool.query('SELECT f.*,v.plate FROM fuel_records f JOIN vehicles v ON v.id=f.vehicle_id ORDER BY f.date DESC,f.id DESC LIMIT 300'):Promise.resolve({rows:[]}),
      admin?pool.query(`SELECT a.*,u.name actor FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_id
        WHERE (a.module IS NULL AND a.entity IN ('users','departments'))
         OR (a.entity='settings' AND a.module=ANY($1::text[]))
        ORDER BY a.id DESC LIMIT 200`,[request.user.modules]):Promise.resolve({rows:[]}),
      admin?pool.query('SELECT id,name,parent_id,department_id,active FROM task_units ORDER BY name'):Promise.resolve({rows:[]})
    ]);
    const alerts=[];
    if(manager){const limit=Date.now()+settings.document_alert_days*86400000;for(const doc of documents.rows){if(new Date(doc.expiry).getTime()<=limit)alerts.push({kind:'document',title:`${doc.kind} · ${doc.plate}`,detail:`Validade: ${doc.expiry.split('-').reverse().join('/')}`});}
      for(const driver of drivers.rows)if(driver.license_expiry&&new Date(driver.license_expiry).getTime()<=limit)alerts.push({kind:'driver',title:`Carta · ${driver.name}`,detail:`Validade: ${driver.license_expiry.split('-').reverse().join('/')}`});
      for(const r of requests.rows)if(r.status==='in_progress'&&r.end<new Date())alerts.push({kind:'overdue',title:`Regresso em atraso · Pedido #${r.id}`,detail:`${r.vehicle}. Confirme o regresso antes de outra saída.`});
      const latestMaintenance=new Set<number>();for(const m of maintenance.rows){if(!m.completed_on||latestMaintenance.has(m.vehicle_id))continue;latestMaintenance.add(m.vehicle_id);if(vehicles.rows.some(v=>v.id===m.vehicle_id)&&m.next_revision&&new Date(m.next_revision).getTime()<=limit)alerts.push({kind:'maintenance',title:`Revisão prevista · ${m.plate}`,detail:`Previsão: ${m.next_revision.split('-').reverse().join('/')}. A manutenção pode ser antecipada ou adiada.`});}
    }
    const myProcessGrants=hasModule(request.user,'processes')?(await pool.query('SELECT role,type_id,department_id,justification,expires_at FROM process_grants WHERE user_id=$1 ORDER BY id',[request.user.id])).rows:[];
    const myAvatarRow=(await pool.query('SELECT avatar_updated_at FROM users WHERE id=$1',[request.user.id])).rows[0];
    return {institutional_workspaces:await institutionalWorkspaces(pool,request.user),integrations:platformsForUser(request.user),mandate_demo_enabled:mandateDemoEnabled(),user:{...request.user,avatar_updated_at:myAvatarRow?.avatar_updated_at??null,process_grants:myProcessGrants},csrf:request.csrf,vehicles:vehicles.rows,drivers:drivers.rows,requests:requests.rows,agenda:agenda.rows,blocks:blocks.rows,departments:departments.rows,organization_units:organizationUnits.rows,users:users.rows,notifications:notifications.rows,documents:documents.rows,maintenance:maintenance.rows,fuel:fuel.rows,audit:audit.rows,settings,alerts,now:new Date().toISOString()};
  });
  app.post('/api/notifications/read',async request=>{const user=requireUser(request);await pool.query('UPDATE notifications SET read_at=now() WHERE user_id=$1 AND read_at IS NULL AND (module IS NULL OR module=ANY($2::text[]))',[user.id,user.modules]);return {message:'Notificações marcadas como lidas.'};});
}
