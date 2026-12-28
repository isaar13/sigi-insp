import 'dotenv/config';
import {test,before,beforeEach,after} from 'node:test';
import assert from 'node:assert/strict';
import type {FastifyInstance} from 'fastify';
const testUrl=process.env.TEST_DATABASE_URL;
if(!testUrl||!new URL(testUrl).pathname.endsWith('_test'))throw Error('Defina TEST_DATABASE_URL com uma base separada cujo nome termine em _test.');
process.env.DATABASE_URL=testUrl;
process.env.SEED_PASSWORD='INSP-Teste-2026!';
process.env.UPLOAD_DIR='instance/test-uploads/node';
const {pool}=await import('../../packages/database/index.js');
const {migrate,seed}=await import('../../packages/database/cli.js');
const {buildApp}=await import('../../apps/api/src/server.js');
const {schedule}=await import('../../apps/worker/src/index.js');
const {inspServices,organizationNameKey}=await import('../../packages/shared/organization.js');
let app:FastifyInstance;
class Browser{
 cookies=new Map<string,string>();csrf='';
 async send(method:'GET'|'POST'|'PATCH'|'DELETE',url:string,body?:unknown,extra:Record<string,string>={}){const response=await app.inject({method,url,headers:{cookie:[...this.cookies].map(([k,v])=>`${k}=${v}`).join(';'),'x-csrf-token':this.csrf,...extra},...(body===undefined?{}:{payload:body as any})});for(const c of response.cookies){if(c.maxAge===0)this.cookies.delete(c.name);else this.cookies.set(c.name,c.value);}if(url==='/api/state'&&response.statusCode===200)this.csrf=response.json().csrf;return response;}
 async state(){return(await this.send('GET','/api/state')).json();}
 async login(alias='admin',password='INSP-Teste-2026!'){await this.state();const r=await this.send('POST','/api/auth/login',{email:alias.includes('@')?alias:`${alias}@insp.test`,password});assert.equal(r.statusCode,200,r.body);await this.state();return this;}
}
const at=(hours:number)=>new Date(Date.now()+hours*3600000).toISOString();
const input=(overrides:Record<string,unknown>={})=>({start:at(150),end:at(153),destination:'Destino de teste',purpose:'Missão de teste do Instituto',passengers:3,needs_driver:true,vehicle_type:'',preferred_vehicle_id:null,notes:'',...overrides});
const create=async(browser:Browser,body:Record<string,unknown>=input())=>{const r=await browser.send('POST','/api/requests',body);assert.equal(r.statusCode,200,r.body);return r.json().id as number;};
before(async()=>{await migrate();app=await buildApp();});
beforeEach(async()=>{await pool.query('TRUNCATE stock_items,stock_categories,stock_locations,departments,users,vehicles,drivers,settings,files,login_attempts,scheduled_events,email_outbox RESTART IDENTITY CASCADE');await pool.query('INSERT INTO settings(id) VALUES(true)');await seed();});
after(async()=>{await app.close();await pool.end();});

test('cadastro e conclusão de manutenção dispensam a próxima revisão',async()=>{
 const manager=await new Browser().login('gestor');
 const today=(await pool.query('SELECT CURRENT_DATE AS date')).rows[0].date;
 const response=await manager.send('POST','/api/maintenance',{vehicle_id:5,date:today,type:'Sem próxima revisão',workshop:'Oficina',notes:'',block_start:at(-1),block_end:at(72)});
 assert.equal(response.statusCode,200,response.body);
 const record=(await manager.state()).maintenance.find((m:any)=>m.type==='Sem próxima revisão');
 assert.equal(record.next_revision,null);
 const complete=await manager.send('POST',`/api/maintenance/${record.id}/complete`,{completed_on:today,notes:'Concluída sem previsão futura'});
 assert.equal(complete.statusCode,200,complete.body);
 assert.equal((await manager.state()).vehicles.find((v:any)=>v.id===5).blocked,false);
});

const blockedMaintenance=async(manager:Browser,overrides:Record<string,unknown>={})=>{
 const body={vehicle_id:5,date:(await pool.query('SELECT CURRENT_DATE AS date')).rows[0].date,type:'Revisão em curso',workshop:'Oficina',next_revision:null,notes:'',block_start:at(-1),block_end:at(180),...overrides};
 const response=await manager.send('POST','/api/maintenance',body);assert.equal(response.statusCode,200,response.body);
 return (await manager.state()).maintenance.find((m:any)=>m.vehicle_id===body.vehicle_id&&m.type===body.type);
};
test('conclusão antecipada liberta a viatura, mantém o fim previsto e permite nova atribuição',async()=>{
 const manager=await new Browser().login('gestor'),employee=await new Browser().login('ana');
 const record=await blockedMaintenance(manager);
 const dates=(await pool.query('SELECT CURRENT_DATE AS today,CURRENT_DATE+1 AS tomorrow')).rows[0];
 const body={completed_on:dates.today,next_revision:null,notes:'Terminou antes do previsto'};
 assert.equal((await employee.send('POST',`/api/maintenance/${record.id}/complete`,body)).statusCode,403);
 assert.equal((await manager.send('POST',`/api/maintenance/${record.id}/complete`,{...body,completed_on:dates.tomorrow})).statusCode,400);
 const url=`/api/availability?${new URLSearchParams({start:at(150),end:at(153)})}`;
 assert.ok(!(await manager.send('GET',url)).json().vehicles.some((v:any)=>v.id===5));
 assert.equal((await manager.send('POST',`/api/maintenance/${record.id}/complete`,body)).statusCode,200);
 const state=await manager.state(),closed=state.maintenance.find((m:any)=>m.id===record.id);
 assert.equal(closed.completed_on,dates.today);
 assert.equal(closed.completion_notes,body.notes);
 assert.ok(closed.released_at);
 assert.equal(closed.block_end,record.block_end);
 assert.equal(state.vehicles.find((v:any)=>v.id===5).blocked,false);
 assert.ok((await manager.send('GET',url)).json().vehicles.some((v:any)=>v.id===5));
 assert.equal((await manager.send('POST',`/api/maintenance/${record.id}/complete`,body)).statusCode,409);
 const id=await create(employee);
 assert.equal((await manager.send('POST',`/api/requests/${id}/approve`,{vehicle_id:5,driver_id:4})).statusCode,200);
});
test('concluir uma manutenção preserva outros bloqueios e só retira o estado de manutenção após a última',async()=>{
 const manager=await new Browser().login('gestor');
 const first=await blockedMaintenance(manager),second=await blockedMaintenance(manager,{type:'Segunda intervenção'});
 await pool.query("UPDATE vehicles SET status='maintenance' WHERE id=5");
 const body={completed_on:(await pool.query('SELECT CURRENT_DATE AS date')).rows[0].date,next_revision:null};
 assert.equal((await manager.send('POST',`/api/maintenance/${first.id}/complete`,body)).statusCode,200);
 let vehicle=(await manager.state()).vehicles.find((v:any)=>v.id===5);
 assert.equal(vehicle.status,'maintenance');assert.equal(vehicle.blocked,true);
 assert.equal((await manager.send('POST',`/api/maintenance/${second.id}/complete`,body)).statusCode,200);
 vehicle=(await manager.state()).vehicles.find((v:any)=>v.id===5);
 assert.equal(vehicle.status,'available');assert.equal(vehicle.blocked,false);
});
test('conclusão antes do início previsto preserva a inatividade explícita e retira o bloqueio futuro',async()=>{
 const manager=await new Browser().login('gestor');
 const dates=(await pool.query('SELECT CURRENT_DATE AS today,CURRENT_DATE+4 AS planned')).rows[0];
 const record=await blockedMaintenance(manager,{date:dates.planned,block_start:at(100),block_end:at(180)});
 await pool.query("UPDATE vehicles SET status='inactive' WHERE id=5");
 const body={completed_on:(await pool.query('SELECT CURRENT_DATE AS date')).rows[0].date,next_revision:null};
 assert.equal((await manager.send('POST',`/api/maintenance/${record.id}/complete`,body)).statusCode,200);
 const state=await manager.state();assert.equal(state.vehicles.find((v:any)=>v.id===5).status,'inactive');
 assert.ok(!state.blocks.some((b:any)=>b.id===record.block_id));
 const report=(await manager.send('GET',`/api/reports?from=${dates.today}&to=${dates.today}&vehicle_id=5`)).json();
 assert.equal(report.total.maintenance_count,1);
});

test('manutenções sem custo podem antecipar ou ultrapassar a previsão e substituem o aviso anterior',async()=>{
 const manager=await new Browser().login('gestor');
 const dates=(await pool.query('SELECT CURRENT_DATE-10 AS first,CURRENT_DATE-5 AS planned,CURRENT_DATE-6 AS early,CURRENT_DATE-1 AS due,CURRENT_DATE AS today,CURRENT_DATE+120 AS future')).rows[0];
 const body={vehicle_id:5,type:'Revisão',workshop:'Oficina',notes:'',block_start:null,block_end:null};
 const createMaintenance=async(date:string,next_revision:string|null)=>{
  const result=await manager.send('POST','/api/maintenance',{...body,date,next_revision});
  assert.equal(result.statusCode,200,result.body);
 };
 await createMaintenance(dates.first,dates.planned);
 await createMaintenance(dates.early,dates.due);
 assert.ok((await manager.state()).alerts.some((a:any)=>a.kind==='maintenance'&&a.title.includes('ST-05-IN')));
 await createMaintenance(dates.today,dates.future);
 const state=await manager.state();
 assert.equal(state.maintenance.filter((m:any)=>m.vehicle_id===5).length,3);
 assert.ok(state.maintenance.filter((m:any)=>m.vehicle_id===5).every((m:any)=>m.cost===null));
 assert.ok(!state.alerts.some((a:any)=>a.kind==='maintenance'&&a.title.includes('ST-05-IN')));
 assert.equal(state.vehicles.find((v:any)=>v.id===5).status,'available');
 await schedule();
 const notices=(await pool.query("SELECT body FROM notifications WHERE title='Próxima revisão'")).rows;
 assert.ok(!notices.some((n:any)=>n.body.includes('ST-05-IN')));
 const report=(await manager.send('GET',`/api/reports?from=${dates.first}&to=${dates.today}&vehicle_id=5`)).json();
 assert.equal(report.total.maintenance_count,3);
 assert.equal(report.vehicles[0].maintenance_count,3);
 assert.equal(report.vehicles[0].maintenance_cost,undefined);
 const excel=await manager.send('GET',`/api/reports?from=${dates.first}&to=${dates.today}&vehicle_id=5&format=xlsx`);
 const ExcelJS=(await import('exceljs')).default;
 const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(excel.rawPayload as any);
 const headers=workbook.worksheets[0].getRow(1).values as any[];
 assert.ok(headers.includes('Manutenções'));
 assert.ok(!headers.includes('Manutenção (CVE)'));
});

test('só a gestão atribui viatura e motorista e a aprovação exige ambos',async()=>{
 const employee=await new Browser().login('ana'),manager=await new Browser().login('gestor');
 assert.equal((await employee.send('POST','/api/requests',input({preferred_vehicle_id:5}))).statusCode,400);
 assert.equal((await employee.send('POST','/api/requests',input({needs_driver:false}))).statusCode,400);
 assert.equal((await employee.send('POST','/api/requests',input({vehicle_type:'Pick-up'}))).statusCode,400);
 const {needs_driver,vehicle_type,preferred_vehicle_id,...details}=input();
 const id=await create(employee,{...details,vehicle_id:5,driver_id:4});
 const pending=(await employee.state()).requests.find((r:any)=>r.id===id);
 assert.equal(pending.needs_driver,true);
 assert.equal(pending.preferred_vehicle_id,null);
 assert.equal(pending.vehicle_id,null);
 assert.equal(pending.driver_id,null);
 assert.equal((await employee.send('POST',`/api/requests/${id}/approve`,{vehicle_id:5,driver_id:4})).statusCode,403);
 // Nem um pedido histórico que dispensava motorista permite uma aprovação sem atribuição.
 await pool.query('UPDATE requests SET needs_driver=false WHERE id=$1',[id]);
 for(const body of [{vehicle_id:5},{vehicle_id:5,driver_id:null},{driver_id:4}]){
  assert.equal((await manager.send('POST',`/api/requests/${id}/approve`,body)).statusCode,400);
 }
 assert.equal((await manager.send('POST',`/api/requests/${id}/approve`,{vehicle_id:5,driver_id:4})).statusCode,200);
 const approved=(await employee.state()).requests.find((r:any)=>r.id===id);
 assert.equal(approved.vehicle_id,5);
 assert.equal(approved.driver_id,4);
});

test('motorista pode aguardar dados da carta sem datas ou contactos fictícios',async()=>{
 const admin=await new Browser().login();
 const body={name:'Helder Tavares',phone:null,license_number:null,license_expiry:null,status:'inactive'};
 assert.equal((await admin.send('POST','/api/drivers',body)).statusCode,200);
 const state=await admin.state();
 const driver=state.drivers.find((d:any)=>d.name===body.name);
 assert.equal(driver.license_expiry,null);
 assert.equal(driver.license_number,null);
 assert.equal(driver.phone,null);
 assert.ok(!state.alerts.some((a:any)=>a.title.includes(body.name)));
 assert.equal((await admin.send('PATCH',`/api/drivers/${driver.id}`,{...body,status:'active'})).statusCode,400);
 await assert.rejects(pool.query("UPDATE drivers SET status='active' WHERE id=$1",[driver.id]),/drivers_pending_details_inactive/);
 const available=await admin.send('GET',`/api/availability?${new URLSearchParams({start:at(150),end:at(153)})}`);
 assert.ok(!available.json().drivers.some((d:any)=>d.id===driver.id));
 const complete={...body,license_number:'CARTA-HELDER',license_expiry:'2030-12-31',status:'active'};
 assert.equal((await admin.send('PATCH',`/api/drivers/${driver.id}`,complete)).statusCode,200);
 assert.equal((await admin.send('PATCH',`/api/drivers/${driver.id}`,{...complete,license_expiry:null})).statusCode,400);
});

test('viatura com dados pendentes permanece inativa até confirmar combustível e quilometragem',async()=>{
 const admin=await new Browser().login();
 const body={plate:'ST-22-UT',brand:'Toyota',model:'Hiace',type:'Carrinha',seats:18,fuel:'Por confirmar',odometer:null,status:'inactive'};
 assert.equal((await admin.send('POST','/api/vehicles',body)).statusCode,200);
 const vehicle=(await admin.state()).vehicles.find((v:any)=>v.plate===body.plate);
 assert.equal(vehicle.odometer,null);
 assert.equal((await admin.send('PATCH',`/api/vehicles/${vehicle.id}`,{...body,status:'available'})).statusCode,400);
 assert.equal((await admin.send('PATCH',`/api/vehicles/${vehicle.id}`,{...body,fuel:'Gasóleo',status:'available'})).statusCode,400);
 await assert.rejects(pool.query("UPDATE vehicles SET status='available' WHERE id=$1",[vehicle.id]),/vehicles_pending_details_inactive/);
 const available=await admin.send('GET',`/api/availability?${new URLSearchParams({start:at(150),end:at(153)})}`);
 assert.ok(!available.json().vehicles.some((v:any)=>v.id===vehicle.id));
 assert.equal((await admin.send('PATCH',`/api/vehicles/${vehicle.id}`,{...body,fuel:'Gasóleo',odometer:12345,status:'available'})).statusCode,200);
 assert.equal((await admin.send('PATCH',`/api/vehicles/${vehicle.id}`,body)).statusCode,400);
 assert.equal((await admin.state()).vehicles.find((v:any)=>v.id===vehicle.id).odometer,12345);
});

test('nova conta usa palavra-passe temporária, bloqueia os recursos e exige troca diferente',async()=>{
 const admin=await new Browser().login();
 const temporary='Temporaria-2026!';
 const personal='Minha-Nova-Passe-2026!';
 const email='primeiro-acesso@insp.test';
 assert.equal((await admin.send('POST','/api/users',{name:'Primeiro Acesso',email,password:temporary,department_id:1,roles:['employee']})).statusCode,200);
 const employee=await new Browser().login(email,temporary);
 const otherSession=await new Browser().login(email,temporary);
 const restricted=await employee.state();
 assert.equal(restricted.user.must_change_password,true);
 assert.equal(restricted.vehicles.length,0);
 assert.equal(restricted.requests.length,0);
 assert.equal((await employee.send('GET',`/api/availability?${new URLSearchParams({start:at(150),end:at(153)})}`)).statusCode,403);
 assert.equal((await employee.send('POST','/api/requests',input())).statusCode,403);
 assert.equal((await employee.send('GET','/api/reports')).statusCode,403);
 assert.equal((await employee.send('POST','/api/auth/password',{current:'Errada',password:personal})).statusCode,400);
 assert.equal((await employee.send('POST','/api/auth/password',{current:temporary,password:temporary})).statusCode,400);
 assert.equal((await employee.send('POST','/api/auth/password',{current:temporary,password:'Curta'})).statusCode,400);
 assert.equal((await employee.send('POST','/api/auth/password',{current:temporary,password:personal})).statusCode,200);
 assert.equal((await employee.state()).user.must_change_password,false);
 assert.equal((await employee.state()).vehicles.length,6);
 assert.equal((await otherSession.state()).user,null);
 const fresh=new Browser();await fresh.state();
 assert.equal((await fresh.send('POST','/api/auth/login',{email,password:temporary})).statusCode,401);
 await new Browser().login(email,personal);
 const audit=JSON.stringify((await admin.state()).audit);
 assert.ok(!audit.includes(temporary)&&!audit.includes(personal));
});

test('administrador redefine acesso temporário sem expor a palavra-passe e revoga os tokens antigos',async()=>{
 const admin=await new Browser().login(),ana=await new Browser().login('ana'),manager=await new Browser().login('gestor');
 const password='Temporaria-Nova-2026!';
 const id=(await ana.state()).user.id;
 assert.equal((await manager.send('POST',`/api/users/${id}/temporary-password`,{password})).statusCode,403);
 assert.equal((await admin.send('POST','/api/users/1/temporary-password',{password})).statusCode,400);
 await pool.query("INSERT INTO password_reset_tokens VALUES($1,$2,now()+interval '30 minutes')",['x'.repeat(64),id]);
 const response=await admin.send('POST',`/api/users/${id}/temporary-password`,{password});
 assert.equal(response.statusCode,200,response.body);
 assert.ok(!response.body.includes(password));
 assert.equal((await ana.state()).user,null);
 assert.equal((await pool.query('SELECT count(*)::int n FROM password_reset_tokens WHERE user_id=$1',[id])).rows[0].n,0);
 const temporary=await new Browser().login('ana',password);
 assert.equal((await temporary.state()).user.must_change_password,true);
 assert.ok((await admin.state()).users.find((user:any)=>user.id===id).must_change_password);
 await new Browser().login('joao');
 assert.ok(!JSON.stringify((await admin.state()).audit).includes(password));
});

test('eliminação de viatura preserva histórico, retira disponibilidade e bloqueia novas alterações',async()=>{
 const admin=await new Browser().login(),manager=await new Browser().login('gestor'),employee=await new Browser().login('ana');
 const id=5;
 assert.equal((await employee.send('DELETE',`/api/vehicles/${id}`,{})).statusCode,403);
 assert.equal((await admin.send('DELETE','/api/vehicles/1',{})).statusCode,409);
 await pool.query("UPDATE vehicle_documents SET expiry=CURRENT_DATE+5 WHERE vehicle_id=$1",[id]);
 assert.equal((await manager.send('POST','/api/fuel',{vehicle_id:id,date:'2026-10-21',litres:20,amount:2800,odometer:55010})).statusCode,200);
 const before=(await manager.state()).vehicles.find((vehicle:any)=>vehicle.id===id);
 assert.equal((await manager.send('DELETE',`/api/vehicles/${id}`,{})).statusCode,200);
 const state=await manager.state();
 assert.ok(!state.vehicles.some((vehicle:any)=>vehicle.id===id));
 assert.ok(!state.documents.some((document:any)=>document.vehicle_id===id));
 assert.ok(state.requests.some((booking:any)=>booking.preferred_vehicle_id===id));
 assert.ok(state.fuel.some((record:any)=>record.vehicle_id===id));
 assert.equal((await manager.send('PATCH',`/api/vehicles/${id}`,before)).statusCode,404);
 const available=await manager.send('GET',`/api/availability?${new URLSearchParams({start:at(150),end:at(153),passengers:'2'})}`);
 assert.ok(!available.json().vehicles.some((vehicle:any)=>vehicle.id===id));
 assert.equal((await employee.send('POST','/api/requests',input({preferred_vehicle_id:id}))).statusCode,400);
 assert.equal((await manager.send('POST','/api/documents',{vehicle_id:id,kind:'Seguro',expiry:'2027-10-21',file_id:null})).statusCode,404);
 const stored=(await pool.query('SELECT deleted_at,status FROM vehicles WHERE id=$1',[id])).rows[0];
 assert.ok(stored.deleted_at);assert.equal(stored.status,'inactive');
 await schedule();
 assert.ok(!(await manager.state()).notifications.some((notice:any)=>notice.body.includes('ST-05-IN')));
});

test('eliminação de utilizador exige resolver pedidos e preserva histórico e auditoria',async()=>{
 const admin=await new Browser().login(),employee=await new Browser().login('joao'),manager=await new Browser().login('gestor');
 const original=await employee.state(),id=original.user.id;
 assert.equal((await admin.send('DELETE','/api/users/1',{})).statusCode,400);
 assert.equal((await manager.send('DELETE',`/api/users/${id}`,{})).statusCode,403);
 assert.equal((await employee.send('DELETE',`/api/users/${id}`,{})).statusCode,403);
 assert.equal((await admin.send('DELETE',`/api/users/${id}`,{})).statusCode,409);
 for(const booking of original.requests.filter((booking:any)=>booking.status==='pending'))assert.equal((await admin.send('POST',`/api/requests/${booking.id}/cancel`,{})).statusCode,200);
 assert.equal((await admin.send('DELETE',`/api/users/${id}`,{})).statusCode,200);
 assert.equal((await employee.state()).user,null);
 const state=await admin.state();
 assert.ok(!state.users.some((user:any)=>user.id===id));
 assert.ok(state.requests.some((booking:any)=>booking.user_id===id&&booking.requester==='João Correia'));
 assert.ok(state.audit.some((event:any)=>event.entity==='users'&&event.entity_id===id&&event.action==='delete'));
 const fresh=new Browser();await fresh.state();
 assert.equal((await fresh.send('POST','/api/auth/login',{email:'joao@insp.test',password:'INSP-Teste-2026!'})).statusCode,401);
 assert.equal((await admin.send('POST',`/api/users/${id}/temporary-password`,{password:'Temporaria-2026!'})).statusCode,404);
});

test('eliminação e atribuição simultâneas nunca deixam uma viatura eliminada atribuída',async()=>{
 const admin=await new Browser().login();
 const id=await create(admin);
 const [removed,assigned]=await Promise.all([admin.send('DELETE','/api/vehicles/5',{}),admin.send('POST',`/api/requests/${id}/approve`,{vehicle_id:5,driver_id:4})]);
 if(removed.statusCode===200)assert.equal(assigned.statusCode,409,assigned.body);
 else{assert.equal(removed.statusCode,409,removed.body);assert.equal(assigned.statusCode,200,assigned.body);}
});

test('seed inclui 6 viaturas, 4 motoristas e 10 contas',async()=>{const b=await new Browser().login();const s=await b.state();assert.equal(s.vehicles.length,6);assert.equal(s.drivers.length,4);assert.equal(s.users.length,10);assert.equal(s.requests.length,8);assert.equal(s.user.roles[0],'admin');assert.equal(s.user.password_hash,undefined);});
test('datas mostram ano completo e respeitam o fuso de Cabo Verde',async()=>{const {dateTime,localDate}=await import('../../apps/web/src/api.js');const value='2026-10-20T00:30:00Z';assert.match(dateTime(value),/19\/10\/2026/);assert.match(dateTime(value),/23:30/);assert.equal(localDate(new Date(value)),'2026-10-19');});
test('perfis e privacidade são aplicados no servidor',async()=>{const employee=await new Browser().login('ana');const s=await employee.state();assert.equal(s.users.length,0);assert.equal(s.audit.length,0);assert.equal(s.drivers.length,0);assert.ok(s.requests.every((r:any)=>r.user_id===s.user.id));assert.ok(s.agenda.every((r:any)=>!r.destination&&!r.purpose));assert.equal((await employee.send('POST','/api/users',{})).statusCode,403);assert.equal((await employee.send('GET','/api/reports?from=2026-01-01&to=2026-12-31')).statusCode,403);const manager=await new Browser().login('gestor');assert.equal((await manager.send('POST','/api/departments',{name:'Outro'})).statusCode,403);});
test('CSRF, origem e sessão são validados',async()=>{const b=await new Browser().login();assert.equal((await b.send('POST','/api/auth/logout',{}, {'x-csrf-token':'errado'})).statusCode,403);assert.equal((await b.send('POST','/api/auth/logout',{}, {origin:'https://outro.example'})).statusCode,403);assert.equal((await b.send('POST','/api/auth/logout',{})).statusCode,200);await b.state();assert.equal((await b.send('POST','/api/requests',input())).statusCode,401);});
test('antecedência de 24 horas e duração são obrigatórias',async()=>{const b=await new Browser().login('ana');assert.equal((await b.send('POST','/api/requests',input({start:at(23),end:at(25)}))).statusCode,400);assert.equal((await b.send('POST','/api/requests',input({end:at(149)}))).statusCode,400);assert.equal((await b.send('POST','/api/requests',input({start:at(25),end:at(27)}))).statusCode,200);});
test('modo de aviso permite antecipação curta, mantém a saída futura e respeita permissões',async()=>{
 const employee=await new Browser().login('ana');
 assert.equal((await employee.send('PATCH','/api/settings',{lead_hours:24,lead_time_enforced:false,document_alert_days:30,reminder_hours:2})).statusCode,403);
 const admin=await new Browser().login();
 const changed=await admin.send('PATCH','/api/settings',{lead_hours:24,lead_time_enforced:false,document_alert_days:30,reminder_hours:2});
 assert.equal(changed.statusCode,200,changed.body);
 assert.equal((await employee.state()).settings.lead_time_enforced,false);
 assert.equal((await employee.send('POST','/api/requests',input({start:at(2),end:at(4)}))).statusCode,200);
 assert.equal((await employee.send('POST','/api/requests',input({start:at(-1),end:at(4)}))).statusCode,400);
 // Clientes antigos não devem voltar a ativar a regra ao guardar as outras configurações.
 await admin.send('PATCH','/api/settings',{lead_hours:48,document_alert_days:30,reminder_hours:2});
 assert.equal((await employee.state()).settings.lead_time_enforced,false);
 await admin.send('PATCH','/api/settings',{lead_hours:48,lead_time_enforced:true,document_alert_days:30,reminder_hours:2});
 assert.equal((await employee.send('POST','/api/requests',input({start:at(25),end:at(27)}))).statusCode,400);
});
test('pedidos pendentes não bloqueiam viaturas',async()=>{const b=await new Browser().login('ana');const body=input();await create(b,body);await create(b,body);const r=await b.send('GET',`/api/availability?${new URLSearchParams({start:body.start,end:body.end,passengers:'3'})}`);assert.equal(r.statusCode,200,r.body);assert.ok(r.json().vehicles.some((v:any)=>v.id===5));});
test('aprovações simultâneas da mesma viatura têm um único vencedor',async()=>{const employee=await new Browser().login('ana');const body=input();const first=await create(employee,body),second=await create(employee,body);const m1=await new Browser().login('gestor'),m2=await new Browser().login('gestor2');const results=await Promise.all([m1.send('POST',`/api/requests/${first}/approve`,{vehicle_id:5,driver_id:4}),m2.send('POST',`/api/requests/${second}/approve`,{vehicle_id:5,driver_id:3})]);assert.deepEqual(results.map(r=>r.statusCode).sort(),[200,409]);});
test('um motorista não pode ter duas viaturas no mesmo período',async()=>{const b=await new Browser().login();const body=input();const first=await create(b,body),second=await create(b,body);assert.equal((await b.send('POST',`/api/requests/${first}/approve`,{vehicle_id:5,driver_id:4})).statusCode,200);assert.equal((await b.send('POST',`/api/requests/${second}/approve`,{vehicle_id:3,driver_id:4})).statusCode,409);});
test('cancelamento liberta recursos e preserva o histórico',async()=>{const b=await new Browser().login();const body=input();const first=await create(b,body),second=await create(b,body);await b.send('POST',`/api/requests/${first}/approve`,{vehicle_id:5,driver_id:4});assert.equal((await b.send('POST',`/api/requests/${first}/cancel`,{})).statusCode,200);assert.equal((await b.send('POST',`/api/requests/${second}/approve`,{vehicle_id:5,driver_id:4})).statusCode,200);const history=await b.send('GET',`/api/requests/${first}/history`);assert.deepEqual(history.json().map((e:any)=>e.status),['pending','approved','cancelled']);});
test('rejeição exige motivo e gera notificação',async()=>{const employee=await new Browser().login('ana');const id=await create(employee);const manager=await new Browser().login('gestor');assert.equal((await manager.send('POST',`/api/requests/${id}/reject`,{reason:''})).statusCode,400);assert.equal((await manager.send('POST',`/api/requests/${id}/reject`,{reason:'Missão reagendada.'})).statusCode,200);assert.ok((await employee.state()).notifications.some((n:any)=>n.body.includes('Missão reagendada.')));});
test('manutenção bloqueia a disponibilidade e a aprovação',async()=>{const b=await new Browser().login();const body=input();const id=await create(b,body);const result=await b.send('POST','/api/maintenance',{vehicle_id:5,date:'2026-10-19',type:'Revisão',cost:5000,workshop:'Oficina',next_revision:null,notes:'',block_start:body.start,block_end:body.end});assert.equal(result.statusCode,200,result.body);assert.equal((await b.send('POST',`/api/requests/${id}/approve`,{vehicle_id:5,driver_id:4})).statusCode,409);});
test('carta expirada e lotação insuficiente impedem aprovação',async()=>{const b=await new Browser().login();const id=await create(b,input({passengers:6}));assert.equal((await b.send('POST',`/api/requests/${id}/approve`,{vehicle_id:5,driver_id:4})).statusCode,409);await pool.query("UPDATE drivers SET license_expiry=CURRENT_DATE-1 WHERE id=4");const second=await create(b);assert.equal((await b.send('POST',`/api/requests/${second}/approve`,{vehicle_id:5,driver_id:4})).statusCode,409);});
test('saída, regresso, quilometragem e auditoria são consistentes',async()=>{const b=await new Browser().login();const id=await create(b);await b.send('POST',`/api/requests/${id}/approve`,{vehicle_id:5,driver_id:4});assert.equal((await b.send('POST',`/api/requests/${id}/depart`,{km_start:55000,fuel_start:80,condition_start:'Sem danos'})).statusCode,409);await pool.query('UPDATE requests SET start=$1,"end"=$2 WHERE id=$3',[at(-.5),at(2),id]);await pool.query('UPDATE assignments SET start=$1,"end"=$2 WHERE request_id=$3',[at(-.5),at(2),id]);const departure=await b.send('POST',`/api/requests/${id}/depart`,{km_start:55000,fuel_start:80,condition_start:'Sem danos'});assert.equal(departure.statusCode,200,departure.body);assert.equal((await b.send('POST',`/api/requests/${id}/return`,{km_end:54000,fuel_end:60,incidents:''})).statusCode,400);const result=await b.send('POST',`/api/requests/${id}/return`,{km_end:55125,fuel_end:60,incidents:'Sem ocorrências'});assert.equal(result.statusCode,200,result.body);const s=await b.state();const r=s.requests.find((r:any)=>r.id===id);assert.equal(r.status,'completed');assert.equal(r.km_end-r.km_start,125);assert.equal(s.vehicles.find((v:any)=>v.id===5).odometer,55125);const storedAudit=await pool.query("SELECT id FROM audit_logs WHERE action='return' AND entity='requests' AND entity_id=$1",[id]);assert.equal(storedAudit.rowCount,1);assert.ok(!s.audit.some((a:any)=>a.action==='return'&&a.entity_id===id));});
test('abastecimentos não podem fazer recuar a quilometragem',async()=>{const b=await new Browser().login('gestor');const body={vehicle_id:5,date:'2026-10-19',litres:20,amount:2800,odometer:54999};assert.equal((await b.send('POST','/api/fuel',body)).statusCode,400);assert.equal((await b.send('POST','/api/fuel',{...body,odometer:55100})).statusCode,200);assert.equal((await b.state()).vehicles.find((v:any)=>v.id===5).odometer,55100);});
test('recuperação de acesso usa token único e invalida sessões',async()=>{const employee=await new Browser().login('ana');const anon=new Browser();await anon.state();assert.equal((await anon.send('POST','/api/auth/forgot',{email:'ana@insp.test'})).statusCode,200);const email=(await pool.query("SELECT body FROM email_outbox WHERE subject='INSP · Recuperar acesso'")).rows[0];const reset=email.body.match(/token=([a-f0-9]{64})/)[1];const response=await anon.send('POST','/api/auth/reset',{token:reset,password:'Nova-Palavra-2026!'});assert.equal(response.statusCode,200,response.body);assert.equal((await employee.state()).user,null);assert.equal((await anon.send('POST','/api/auth/reset',{token:reset,password:'Outra-Palavra-2026!'})).statusCode,400);});
test('último administrador não pode perder o perfil',async()=>{const b=await new Browser().login();const user=(await b.state()).user;const response=await b.send('PATCH',`/api/users/${user.id}`,{name:user.name,email:user.email,department_id:user.department_id,roles:['employee'],active:true});assert.equal(response.statusCode,400);});
test('relatórios JSON, PDF e Excel são exportados',async()=>{const b=await new Browser().login();const from=new Date(Date.now()-7*86400000).toISOString().slice(0,10),to=new Date().toISOString().slice(0,10);const path=`/api/reports?from=${from}&to=${to}`;const report=await b.send('GET',path);assert.equal(report.statusCode,200,report.body);assert.equal(report.json().total.km,100);assert.equal(report.json().total.trips,1);const pdf=await b.send('GET',path+'&format=pdf');assert.equal(pdf.statusCode,200,pdf.body);assert.ok(pdf.rawPayload.subarray(0,4).toString().startsWith('%PDF'));const excel=await b.send('GET',path+'&format=xlsx');assert.equal(excel.statusCode,200);assert.equal(excel.rawPayload.subarray(0,2).toString(),'PK');});
test('tarefas automáticas não duplicam alertas',async()=>{await schedule();const first=(await pool.query('SELECT count(*)::int n FROM notifications')).rows[0].n;await schedule();const second=(await pool.query('SELECT count(*)::int n FROM notifications')).rows[0].n;assert.equal(first,second);assert.ok(first>1);});
test('carga de ficheiros exige perfil de gestão',async()=>{const b=await new Browser().login('ana');assert.equal((await b.send('POST','/api/files',{})).statusCode,403);assert.equal((await b.send('GET','/api/files/999')).statusCode,403);});
test('calendário e assets são servidos pela aplicação Node',async()=>{for(const path of ['/','/agenda','/pedidos','/assets/app.js','/assets/app.css','/logo-insp.png']){const response=await app.inject({url:path});assert.equal(response.statusCode,200,path);}assert.equal((await app.inject({url:'/assets/../.env'})).statusCode,404);});

// Portal e Tarefas usam a mesma sessão, com permissões próprias por unidade.
const taskFixture=async()=>{
 const admin=await new Browser().login(),manager=await new Browser().login('gestor'),employee=await new Browser().login('ana');
 const people=(await pool.query('SELECT id,email,department_id FROM users')).rows;
 const ana=people.find(p=>p.email==='ana@insp.test'),gestor=people.find(p=>p.email==='gestor@insp.test');
 const unit=(await pool.query('SELECT id FROM task_units WHERE department_id=$1',[ana.department_id])).rows[0].id;
 assert.equal((await admin.send('POST','/api/task-grants',{user_id:gestor.id,role:'service_manager',unit_id:unit})).statusCode,200);
 const body={title:'Preparar relatório institucional',description:'Consolidar a atividade',expected_result:'Relatório validado',unit_id:unit,assignee_id:ana.id,supervisor_id:gestor.id,board_id:null,priority:'high',due_date:'2026-12-20'};
 const response=await manager.send('POST','/api/tasks',body);assert.equal(response.statusCode,200,response.body);
 return {admin,manager,employee,people,ana,gestor,unit,body,id:response.json().id as number};
};
test('portal preserva rotas de Transportes e serve os dois módulos e ligações diretas',async()=>{
 for(const url of ['/','/transportes','/pedidos','/tarefas','/tarefas/minhas','/tarefas/configuracao'])assert.equal((await app.inject({url})).statusCode,200);
 assert.equal((await app.inject({url:'/api/tasks/workspace'})).statusCode,401);
 const manager=await new Browser().login('gestor');
 const w=(await manager.send('GET','/api/tasks/workspace')).json();assert.equal(w.managed_units.length,0);
 const ana=(await pool.query("SELECT * FROM users WHERE email='ana@insp.test'")).rows[0];
 const unit=(await pool.query('SELECT id FROM task_units WHERE department_id=$1',[ana.department_id])).rows[0].id;
 assert.equal((await manager.send('POST','/api/tasks',{title:'Sem autorização',description:'',expected_result:'Resultado',unit_id:unit,assignee_id:ana.id,supervisor_id:null,board_id:null,priority:'medium',due_date:'2026-12-01'})).statusCode,403);
});
test('gestor de frota e administrador técnico não herdam consulta nem gestão de Tarefas',async()=>{
 const {admin,manager,employee,id}=await taskFixture(),other=await new Browser().login('gestor2');
 assert.equal((await admin.send('GET',`/api/tasks/${id}`)).statusCode,404);
 assert.equal((await other.send('GET',`/api/tasks/${id}`)).statusCode,404);
 assert.equal((await admin.send('GET','/api/tasks/workspace')).json().tasks.length,0);
 assert.equal((await employee.send('GET','/api/tasks/workspace')).json().tasks.length,1);
 assert.equal((await other.send('POST',`/api/tasks/${id}/comments`,{body:'Indevido'})).statusCode,404);
 assert.equal((await manager.send('GET',`/api/tasks/${id}`)).json().task.can_manage,true);
 assert.equal((await employee.send('GET',`/api/tasks/${id}`)).json().task.can_manage,false);
});
test('execução conserva histórico, exige nota e reabertura por chefia com justificação',async()=>{
 const {employee,manager,id}=await taskFixture();
 assert.equal((await employee.send('POST',`/api/tasks/${id}/status`,{version:1,status:'in_progress'})).statusCode,200);
 assert.equal((await employee.send('POST',`/api/tasks/${id}/status`,{version:1,status:'done',note:'Feito'})).statusCode,409);
 assert.equal((await employee.send('POST',`/api/tasks/${id}/status`,{version:2,status:'done'})).statusCode,400);
 assert.equal((await employee.send('POST',`/api/tasks/${id}/status`,{version:2,status:'done',note:'Relatório entregue'})).statusCode,200);
 let detail=(await employee.send('GET',`/api/tasks/${id}`)).json();assert.equal(detail.task.status,'done');assert.ok(detail.task.completed_at);assert.equal(detail.task.completion_note,'Relatório entregue');
 assert.equal((await employee.send('POST',`/api/tasks/${id}/status`,{version:3,status:'todo',note:'Rever'})).statusCode,403);
 assert.equal((await manager.send('POST',`/api/tasks/${id}/status`,{version:3,status:'todo'})).statusCode,400);
 assert.equal((await manager.send('POST',`/api/tasks/${id}/status`,{version:3,status:'todo',note:'Completar indicadores'})).statusCode,200);
 detail=(await manager.send('GET',`/api/tasks/${id}`)).json();assert.equal(detail.task.completed_at,null);assert.equal(detail.events[0].action,'reopen');assert.ok(detail.events.some((e:any)=>e.detail.note==='Relatório entregue'));
});
test('colaborador não altera planeamento e edição concorrente não sobrescreve alterações',async()=>{
 const {employee,manager,id,body}=await taskFixture();
 assert.equal((await employee.send('PATCH',`/api/tasks/${id}`,{...body,title:'Alteração indevida',version:1})).statusCode,403);
 const edits=await Promise.all(['Primeira alteração','Segunda alteração'].map(title=>manager.send('PATCH',`/api/tasks/${id}`,{...body,title,version:1})));
 assert.deepEqual(edits.map(r=>r.statusCode).sort(),[200,409]);
 const d=(await manager.send('GET',`/api/tasks/${id}`)).json();assert.equal(d.task.version,2);assert.equal(d.events[0].detail.before.title,body.title);
 assert.equal((await employee.send('POST',`/api/tasks/${id}/comments`,{body:'A aguardar informação do serviço.'})).statusCode,200);
 assert.equal((await employee.send('GET',`/api/tasks/${id}`)).json().comments[0].body,'A aguardar informação do serviço.');
});
test('âmbito de chefia inclui subunidades mas não serviços externos e rejeita ciclos',async()=>{
 const {admin,manager,id,body,unit,ana}=await taskFixture();
 assert.equal((await admin.send('POST','/api/task-units',{name:'Subunidade de teste',parent_id:unit,department_id:null,active:true})).statusCode,200);
 const child=(await pool.query("SELECT id FROM task_units WHERE name='Subunidade de teste'")).rows[0].id;
 assert.equal((await manager.send('PATCH',`/api/tasks/${id}`,{...body,unit_id:child,version:1})).statusCode,200);
 const scopedExport=await manager.send('GET',`/api/tasks/export?unit=${unit}`);assert.ok(scopedExport.body.includes(body.title));assert.ok((await manager.send('GET',`/api/tasks/${id}`)).json().task.unit.includes('Subunidade de teste'));

 const outside=(await pool.query('SELECT id FROM task_units WHERE id<>$1 AND id<>$2 LIMIT 1',[unit,child])).rows[0].id;
 assert.equal((await manager.send('PATCH',`/api/tasks/${id}`,{...body,unit_id:outside,version:2})).statusCode,403);
 assert.equal((await manager.send('POST','/api/task-grants',{user_id:ana.id,role:'board',unit_id:null})).statusCode,403);
 assert.equal((await admin.send('PATCH',`/api/task-units/${unit}`,{name:'Ciclo',parent_id:child,department_id:ana.department_id,active:true})).statusCode,400);
 assert.equal((await admin.send('PATCH',`/api/task-units/${unit}`,{name:'Desativar',parent_id:null,department_id:ana.department_id,active:false})).statusCode,409);
});
test('Conselho Diretivo tem âmbito institucional em Tarefas sem ganhar gestão da frota',async()=>{
 const {admin,id,people}=await taskFixture(),board=await new Browser().login('joao');
 const joao=people.find(p=>p.email==='joao@insp.test');
 assert.equal((await admin.send('POST','/api/task-grants',{user_id:joao.id,role:'board',unit_id:null})).statusCode,200);
 assert.equal((await board.send('GET',`/api/tasks/${id}`)).statusCode,200);
 assert.equal((await board.send('GET','/api/tasks/workspace')).json().tasks.length,1);
 assert.equal((await board.send('POST','/api/vehicles',{plate:'CD-TEST',brand:'Teste',model:'Teste',type:'Ligeiro',seats:5,fuel:'Gasóleo',odometer:0,status:'available'})).statusCode,403);
 const grant=(await pool.query('SELECT id FROM task_grants WHERE user_id=$1',[joao.id])).rows[0].id;
 assert.equal((await admin.send('DELETE',`/api/task-grants/${grant}`,{})).statusCode,200);
 assert.equal((await board.send('GET',`/api/tasks/${id}`)).statusCode,404);
});
test('anexos usam autorização da tarefa mesmo para administradores e gestores de frota',async()=>{
 const {admin,employee,manager,id}=await taskFixture();
 const boundary='insp-task-test',body=Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="evidencia.pdf"\r\nContent-Type: application/pdf\r\n\r\n%PDF-1.4\nEvidência de teste\r\n--${boundary}--\r\n`);
 const uploaded=await app.inject({method:'POST',url:`/api/tasks/${id}/attachments`,headers:{cookie:[...employee.cookies].map(([k,v])=>`${k}=${v}`).join(';'),'x-csrf-token':employee.csrf,'content-type':`multipart/form-data; boundary=${boundary}`},payload:body});
 assert.equal(uploaded.statusCode,200,uploaded.body);
 const detail=(await employee.send('GET',`/api/tasks/${id}`)).json();const file=detail.attachments[0];assert.equal(file.original_name,'evidencia.pdf');
 assert.equal((await manager.send('GET',`/api/task-attachments/${file.id}`)).statusCode,200);
 assert.equal((await admin.send('GET',`/api/task-attachments/${file.id}`)).statusCode,404);
 const row=(await pool.query('SELECT stored_name FROM task_attachments WHERE id=$1',[file.id])).rows[0];await (await import('node:fs/promises')).unlink((await import('node:path')).default.resolve(process.env.UPLOAD_DIR||'instance/uploads','tasks',row.stored_name));
});
test('relatório CSV limita âmbito e neutraliza fórmulas; eliminação exige reatribuição de tarefas',async()=>{
 const {admin,employee,manager,id,body,ana}=await taskFixture();
 assert.equal((await manager.send('PATCH',`/api/tasks/${id}`,{...body,title:'=HYPERLINK("https://example.test")',version:1})).statusCode,200);
 const csv=await employee.send('GET','/api/tasks/export');assert.equal(csv.statusCode,200);assert.ok(csv.body.includes("'=HYPERLINK"));assert.ok(!csv.body.includes('password_hash'));
 const adminCsv=await admin.send('GET','/api/tasks/export');assert.ok(!adminCsv.body.includes('HYPERLINK'));
 // Retirar pedidos de demonstração da conta para isolar a proteção de tarefas.
 await pool.query("UPDATE requests SET status='cancelled' WHERE user_id=$1",[ana.id]);
 const removed=await admin.send('DELETE',`/api/users/${ana.id}`,{});assert.equal(removed.statusCode,409);assert.match(removed.body,/tarefas/);
});
test('palavra-passe temporária impede acesso às APIs de Tarefas',async()=>{
 const {employee,ana}=await taskFixture();await pool.query('UPDATE users SET must_change_password=true WHERE id=$1',[ana.id]);
 assert.equal((await employee.send('GET','/api/tasks/workspace')).statusCode,403);
 assert.equal((await employee.send('GET','/api/tasks/export')).statusCode,403);
});

test('filtros da exportação respeitam estado, responsável, período e âmbito',async()=>{
 const {manager,employee,id,body}=await taskFixture();
 const second=await manager.send('POST','/api/tasks',{...body,title:'Segunda tarefa noutro prazo',due_date:'2027-01-30',priority:'low'});assert.equal(second.statusCode,200);
 assert.equal((await employee.send('POST',`/api/tasks/${id}/status`,{version:1,status:'done',note:'Concluída para exportação'})).statusCode,200);
 const done=await employee.send('GET','/api/tasks/export?view=done&from=2026-12-01&to=2026-12-31');assert.equal(done.statusCode,200);assert.ok(done.body.includes(body.title));assert.ok(!done.body.includes('Segunda tarefa'));
 const pending=await employee.send('GET','/api/tasks/export?status=todo');assert.ok(pending.body.includes('Segunda tarefa'));assert.ok(!pending.body.includes(body.title));
 assert.equal((await employee.send('GET','/api/tasks/export?status=invalid')).statusCode,400);
});
test('Conselho Diretivo cria, atribui, edita, conclui e reabre tarefas de serviços diferentes',async()=>{
 const {admin,people,body,id}=await taskFixture(),board=await new Browser().login('joao'),joao=people.find(p=>p.email==='joao@insp.test'),dina=people.find(p=>p.email==='dina@insp.test');
 assert.equal((await admin.send('POST','/api/task-grants',{user_id:joao.id,role:'board',unit_id:null})).statusCode,200);
 const task=(await board.send('GET',`/api/tasks/${id}`)).json().task;assert.equal(task.can_manage,true);assert.equal(task.can_update,true);
 assert.equal((await board.send('PATCH',`/api/tasks/${id}`,{...body,title:'Planeamento revisto pelo Conselho',version:1})).statusCode,200);
 for(const [version,status,note] of [[2,'in_progress','Acompanhamento institucional'],[3,'done','Trabalho concluído e verificado'],[4,'todo','Completar informação do relatório']] as const)assert.equal((await board.send('POST',`/api/tasks/${id}/status`,{version,status,note})).statusCode,200);
 const other=(await pool.query('SELECT id FROM task_units WHERE department_id=$1',[dina.department_id])).rows[0].id;
 const created=await board.send('POST','/api/tasks',{...body,title:'Distribuição institucional noutro serviço',unit_id:other,assignee_id:dina.id,supervisor_id:joao.id,board_id:joao.id});assert.equal(created.statusCode,200,created.body);
 const detail=(await board.send('GET',`/api/tasks/${id}`)).json();assert.ok(detail.events.some((e:any)=>e.action==='reopen'));assert.ok(detail.events.some((e:any)=>e.detail.note==='Trabalho concluído e verificado'));
 const csv=await board.send('GET','/api/tasks/export');assert.ok(csv.body.includes('Planeamento revisto pelo Conselho'));assert.ok(csv.body.includes('Distribuição institucional noutro serviço'));
 assert.equal((await board.send('POST','/api/task-units',{name:'Não é administração técnica',parent_id:null,department_id:null,active:true})).statusCode,403);
 assert.equal((await board.send('POST','/api/task-grants',{user_id:joao.id,role:'service_manager',unit_id:other})).statusCode,403);
});
test('chefia de outra unidade não é interveniente válido e conta com tarefas abertas não é desativada',async()=>{
 const {admin,manager,people,ana,gestor,body}=await taskFixture();
 const joao=people.find(p=>p.email==='joao@insp.test');
 assert.equal((await manager.send('POST','/api/tasks',{...body,assignee_id:joao.id})).statusCode,400);
 assert.equal((await manager.send('POST','/api/tasks',{...body,supervisor_id:joao.id})).statusCode,400);
 assert.equal((await manager.send('POST','/api/tasks',{...body,board_id:gestor.id})).statusCode,400);
 assert.equal((await admin.send('PATCH',`/api/users/${ana.id}`,{name:'Ana Tavares',email:'ana@insp.test',department_id:ana.department_id,roles:['employee'],active:false})).statusCode,409);
});
test('lembretes de tarefas são diários, não duplicam e param após execução',async()=>{
 const {manager,employee,id,body,ana}=await taskFixture();
 const today=(await pool.query('SELECT CURRENT_DATE date')).rows[0].date;
 assert.equal((await manager.send('PATCH',`/api/tasks/${id}`,{...body,version:1,due_date:today})).statusCode,200);
 await schedule();await schedule();
 const reminders=()=>pool.query("SELECT count(*)::int n FROM notifications WHERE user_id=$1 AND title LIKE 'Tarefas · Prazo%'",[ana.id]);
 assert.equal((await reminders()).rows[0].n,1);
 assert.equal((await employee.send('POST',`/api/tasks/${id}/status`,{version:2,status:'done',note:'Concluída dentro do prazo'})).statusCode,200);
 await pool.query("DELETE FROM scheduled_events WHERE key LIKE 'task-due:%'");await schedule();assert.equal((await reminders()).rows[0].n,1);
});

test('atribuição simultânea com eliminação nunca deixa tarefa numa conta eliminada',async()=>{
 const {admin,manager,body}=await taskFixture();
 const email='concorrencia-tarefas@insp.test';
 assert.equal((await admin.send('POST','/api/users',{name:'Colaborador de teste',email,password:'Palavra-Temporaria-2026!',department_id:(await pool.query('SELECT department_id FROM task_units WHERE id=$1',[body.unit_id])).rows[0].department_id,roles:['employee']})).statusCode,200);
 const target=(await pool.query('SELECT id FROM users WHERE email=$1',[email])).rows[0].id;
 const results=await Promise.all([manager.send('POST','/api/tasks',{...body,assignee_id:target}),admin.send('DELETE',`/api/users/${target}`,{})]);
 assert.ok(results.every(r=>[200,400,409].includes(r.statusCode)),results.map(r=>r.body).join('\n'));
 const unsafe=await pool.query("SELECT 1 FROM tasks t JOIN users u ON u.id=t.assignee_id WHERE u.id=$1 AND (u.deleted_at IS NOT NULL OR NOT u.active) AND t.status<>'done'",[target]);assert.equal(unsafe.rowCount,0);
 assert.ok(results.some(r=>r.statusCode!==200));
});
test('desativação simultânea com criação não deixa tarefas abertas em unidade inativa',async()=>{
 const {admin,manager,unit,body}=await taskFixture();
 // A unidade exclusiva permite testar a concorrência sem a tarefa inicial.
 const child=(await pool.query("INSERT INTO task_units(name,parent_id) VALUES('Concorrência de unidade',$1) RETURNING id",[unit])).rows[0].id;
 const results=await Promise.all([manager.send('POST','/api/tasks',{...body,unit_id:child}),admin.send('PATCH',`/api/task-units/${child}`,{name:'Concorrência de unidade',parent_id:unit,department_id:null,active:false})]);
 assert.ok(results.every(r=>[200,403,409].includes(r.statusCode)),results.map(r=>r.body).join('\n'));
 assert.equal((await pool.query("SELECT 1 FROM tasks t JOIN task_units u ON u.id=t.unit_id WHERE u.id=$1 AND NOT u.active AND t.status<>'done'",[child])).rowCount,0);assert.ok(results.some(r=>r.statusCode!==200));
});

// Módulos autorizados limitam inclusive contas com funções administrativas.
const setModules=async(alias:string,modules:string[])=>pool.query('UPDATE users SET modules=$1 WHERE email=$2',[modules,`${alias}@insp.test`]);
const accountBody=(user:any,overrides:Record<string,unknown>={})=>({name:user.name,email:user.email,department_id:user.department_id,roles:user.roles,active:true,...overrides});
test('migração mantém os dois módulos nas contas existentes e novas contas recebem a seleção explícita',async()=>{
 const admin=await new Browser().login();const state=await admin.state();assert.deepEqual(state.user.modules,['transport','tasks']);assert.ok(state.users.every((u:any)=>u.modules.length===2));
 const base={name:'Utilizador por módulo',email:'apenas-tarefas@insp.test',password:'Temporaria-Modulos-2026!',department_id:null,roles:['employee']};
 for(const modules of [[],['outro'],['tasks',null]])assert.equal((await admin.send('POST','/api/users',{...base,modules})).statusCode,400);
 assert.equal((await admin.send('POST','/api/users',{...base,modules:['tasks']})).statusCode,200);
 const created=(await admin.state()).users.find((u:any)=>u.email===base.email);assert.deepEqual(created.modules,['tasks']);
 const user=await new Browser().login(base.email,base.password);assert.equal((await user.send('POST','/api/auth/password',{current:base.password,password:'Definitiva-Modulos-2026!'})).statusCode,200);
 assert.deepEqual((await user.state()).user.modules,['tasks']);assert.equal((await user.send('GET','/api/tasks/workspace')).statusCode,200);assert.equal((await user.send('GET','/api/reports')).statusCode,403);
 assert.equal((await admin.send('POST','/api/users',{...base,email:'padrao-modulos@insp.test'})).statusCode,200);
 assert.deepEqual((await admin.state()).users.find((u:any)=>u.email==='padrao-modulos@insp.test').modules,['transport']);
});
test('apenas Tarefas não recebe dados da frota no estado comum nem contorna o bloqueio com perfil admin',async()=>{
 const admin=await new Browser().login();await setModules('admin',['tasks']);
 const state=await admin.state();assert.deepEqual(state.user.modules,['tasks']);assert.equal(state.settings,null);
 for(const key of ['vehicles','drivers','requests','agenda','blocks','documents','maintenance','fuel','alerts'])assert.deepEqual(state[key],[],key);
 assert.ok(state.users.length>0);assert.ok(state.departments.length>0);assert.equal((await admin.send('GET','/api/tasks/workspace')).statusCode,200);
 const routes:[Parameters<Browser['send']>[0],string][]=[['GET','/api/availability'],['GET','/api/reports'],['GET','/api/reports?format=pdf'],['GET','/api/reports?format=xlsx'],['GET','/api/requests/1/history'],['GET','/api/files/1'],['POST','/api/files'],['POST','/api/requests'],['POST','/api/requests/1/approve'],['POST','/api/requests/1/reject'],['POST','/api/requests/1/cancel'],['POST','/api/requests/1/depart'],['POST','/api/requests/1/return'],['POST','/api/vehicles'],['PATCH','/api/vehicles/1'],['DELETE','/api/vehicles/1'],['POST','/api/vehicles/1/photo'],['POST','/api/drivers'],['PATCH','/api/drivers/1'],['POST','/api/documents'],['POST','/api/maintenance'],['POST','/api/maintenance/1/complete'],['POST','/api/fuel'],['PATCH','/api/settings']];
 for(const [method,url] of routes){const result=await admin.send(method,url,method==='GET'?undefined:{});assert.equal(result.statusCode,403,`${method} ${url}: ${result.body}`);}
 assert.equal((await pool.query('SELECT count(*)::int n FROM vehicles')).rows[0].n,6);
});
test('apenas Transportes bloqueia todas as APIs de Tarefas, mesmo para o administrador',async()=>{
 const admin=await new Browser().login();await setModules('admin',['transport']);assert.equal((await admin.state()).vehicles.length,6);
 const routes:[Parameters<Browser['send']>[0],string][]=[['GET','/api/tasks/workspace'],['GET','/api/tasks/export'],['GET','/api/tasks/1'],['POST','/api/tasks'],['PATCH','/api/tasks/1'],['POST','/api/tasks/1/status'],['POST','/api/tasks/1/comments'],['POST','/api/tasks/1/attachments'],['GET','/api/task-attachments/1'],['POST','/api/task-units'],['POST','/api/task-units/insp-structure'],['PATCH','/api/task-units/1'],['POST','/api/task-grants'],['DELETE','/api/task-grants/1']];
 for(const [method,url] of routes)assert.equal((await admin.send(method,url,method==='GET'?undefined:{})).statusCode,403,`${method} ${url}`);
});
test('auditoria técnica exclui eventos funcionais e mantém notificações limitadas aos módulos autorizados',async()=>{
 const admin=await new Browser().login();const user=(await admin.state()).user,employee=await new Browser().login('ana');
 await pool.query("INSERT INTO notifications(user_id,title,body,module) VALUES($1,'Privada frota','Segredo da frota','transport'),($1,'Privada tarefas','Segredo das tarefas','tasks'),($1,'Comum','Informação comum',NULL)",[user.id]);
 await pool.query("INSERT INTO audit_logs(actor_id,action,entity,data,module) VALUES($1,'test','vehicles','{\"private_fleet\":true}','transport'),($1,'test','tasks','{\"private_tasks\":true}','tasks'),($1,'test','users','{\"technical_user\":true}',NULL),($1,'test','departments','{\"technical_department\":true}',NULL),($1,'test','institutional_area_records','{\"functional_record\":true}',NULL),($1,'test','settings','{\"technical_settings\":true}','transport')",[user.id]);
 await setModules('admin',['tasks']);const state=await admin.state();assert.ok(!state.notifications.some((n:any)=>n.title==='Privada frota'));assert.ok(state.notifications.some((n:any)=>n.title==='Privada tarefas'));assert.ok(state.notifications.some((n:any)=>n.title==='Comum'));
 assert.deepEqual((await employee.state()).audit,[]);
 assert.ok(!state.audit.some((a:any)=>a.data.private_fleet||a.data.private_tasks||a.data.functional_record||a.data.technical_settings));
 assert.ok(state.audit.some((a:any)=>a.data.technical_user));assert.ok(state.audit.some((a:any)=>a.data.technical_department));
 assert.equal((await admin.send('POST','/api/notifications/read',{})).statusCode,200);
 const read=(await pool.query("SELECT title,read_at FROM notifications WHERE user_id=$1 AND title IN('Privada frota','Privada tarefas','Comum')",[user.id])).rows;assert.equal(read.find(n=>n.title==='Privada frota').read_at,null);assert.ok(read.find(n=>n.title==='Privada tarefas').read_at);assert.ok(read.find(n=>n.title==='Comum').read_at);
 await setModules('admin',['tasks','transport']);const transportState=await admin.state();assert.ok(transportState.audit.some((a:any)=>a.data.technical_settings));assert.ok(!transportState.audit.some((a:any)=>a.data.private_fleet));
});
test('alterar módulos exige resolver trabalho aberto, termina sessões e preserva alterações omitidas',async()=>{
 const {admin,employee,id,ana}=await taskFixture();let record=(await admin.state()).users.find((u:any)=>u.id===ana.id);
 await pool.query("UPDATE requests SET status='cancelled' WHERE user_id=$1",[ana.id]);
 assert.equal((await admin.send('PATCH',`/api/users/${ana.id}`,accountBody(record,{modules:['transport']}))).statusCode,409);
 assert.equal((await employee.send('POST',`/api/tasks/${id}/status`,{version:1,status:'done',note:'Concluída antes da alteração de acesso'})).statusCode,200);
 assert.equal((await admin.send('PATCH',`/api/users/${ana.id}`,accountBody(record,{modules:['transport']}))).statusCode,200);assert.equal((await employee.state()).user,null);
 const fresh=await new Browser().login('ana');assert.deepEqual((await fresh.state()).user.modules,['transport']);assert.equal((await fresh.send('GET',`/api/tasks/${id}`)).statusCode,403);
 record=(await admin.state()).users.find((u:any)=>u.id===ana.id);
 assert.equal((await admin.send('PATCH',`/api/users/${ana.id}`,accountBody(record,{name:'Ana com acesso preservado'}))).statusCode,200);assert.deepEqual((await admin.state()).users.find((u:any)=>u.id===ana.id).modules,['transport']);
 assert.equal((await admin.send('PATCH',`/api/users/${ana.id}`,accountBody(record,{modules:[]}))).statusCode,400);
});
test('retirar Transportes exige resolver pedidos e viagens em aberto',async()=>{
 const admin=await new Browser().login(),employee=await new Browser().login('ana');await create(employee);
 const user=(await admin.state()).users.find((u:any)=>u.email==='ana@insp.test');
 assert.equal((await admin.send('PATCH',`/api/users/${user.id}`,accountBody(user,{modules:['tasks']}))).statusCode,409);
 await pool.query("UPDATE requests SET status='cancelled' WHERE user_id=$1",[user.id]);
 assert.equal((await admin.send('PATCH',`/api/users/${user.id}`,accountBody(user,{modules:['tasks']}))).statusCode,200);
 const fresh=await new Browser().login('ana');assert.deepEqual((await fresh.state()).user.modules,['tasks']);assert.equal((await fresh.send('POST','/api/requests',input())).statusCode,403);
});
test('não é possível atribuir tarefas ou chefias a uma conta sem acesso a Tarefas',async()=>{
 const {admin,manager,body,people}=await taskFixture(),target=people.find(p=>p.email==='dina@insp.test');await setModules('dina',['transport']);
 assert.equal((await manager.send('POST','/api/tasks',{...body,assignee_id:target.id})).statusCode,400);
 assert.equal((await admin.send('POST','/api/task-grants',{user_id:target.id,role:'board',unit_id:null})).statusCode,400);
 assert.ok(!(await manager.send('GET','/api/tasks/workspace')).json().people.some((p:any)=>p.id===target.id));
});
test('worker e fila de emails não notificam contas fora do módulo autorizado',async()=>{
 const {admin,employee,ana,body,id}=await taskFixture();
 const {notify,transaction}=await import('../../packages/database/index.js');
 await transaction(async db=>{await notify(db,ana.id,'Frota privada','Mensagem da frota','transport');await notify(db,ana.id,'Tarefa privada','Mensagem de tarefa','tasks');});
 const before=(await pool.query('SELECT count(*)::int n FROM email_outbox WHERE user_id=$1 AND module=\'transport\' AND failed_at IS NULL',[ana.id])).rows[0].n;assert.ok(before>0);
 await pool.query("UPDATE requests SET status='cancelled' WHERE user_id=$1",[ana.id]);const user=(await admin.state()).users.find((u:any)=>u.id===ana.id);
 assert.equal((await admin.send('PATCH',`/api/users/${ana.id}`,accountBody(user,{modules:['tasks']}))).statusCode,200);
 assert.equal((await pool.query("SELECT count(*)::int n FROM email_outbox WHERE user_id=$1 AND module='transport' AND sent_at IS NULL AND failed_at IS NULL",[ana.id])).rows[0].n,0);
 await setModules('gestor',['tasks']);await schedule();const manager=(await admin.state()).users.find((u:any)=>u.email==='gestor@insp.test');
 assert.equal((await pool.query("SELECT count(*)::int n FROM notifications WHERE user_id=$1 AND module='transport' AND title IN('Validade de documento','Validade de carta','Próxima revisão')",[manager.id])).rows[0].n,0);
 const rowsBefore=(await pool.query("SELECT count(*)::int n FROM notifications WHERE user_id=$1 AND module='transport'",[ana.id])).rows[0].n;
 await transaction(db=>notify(db,ana.id,'Frota bloqueada','Não deve ser criada','transport'));
 assert.equal((await pool.query("SELECT count(*)::int n FROM notifications WHERE user_id=$1 AND module='transport'",[ana.id])).rows[0].n,rowsBefore);
});

test('retirar Transportes ao mesmo tempo que se cria um pedido não deixa trabalho sem acesso',async()=>{
 const admin=await new Browser().login(),employee=await new Browser().login('pedro');
 const user=(await admin.state()).users.find((u:any)=>u.email==='pedro@insp.test');await pool.query("UPDATE requests SET status='cancelled' WHERE user_id=$1",[user.id]);
 const responses=await Promise.all([employee.send('POST','/api/requests',input()),admin.send('PATCH',`/api/users/${user.id}`,accountBody(user,{modules:['tasks']}))]);
 assert.ok(responses.every(r=>[200,401,403,409].includes(r.statusCode)),responses.map(r=>r.body).join('\n'));
 assert.equal((await pool.query("SELECT 1 FROM requests r JOIN users u ON u.id=r.user_id WHERE u.id=$1 AND NOT('transport'=ANY(u.modules)) AND r.status='pending'",[user.id])).rowCount,0);assert.ok(responses.some(r=>r.statusCode!==200));
});
test('edições simultâneas não removem o último administrador ativo',async()=>{
 const admin=await new Browser().login();const first=(await admin.state()).user,other=(await admin.state()).users.find((u:any)=>u.email==='gestor2@insp.test');
 assert.equal((await admin.send('PATCH',`/api/users/${other.id}`,accountBody(other,{roles:['admin']}))).statusCode,200);
 const second=await new Browser().login('gestor2');const responses=await Promise.all([admin.send('PATCH',`/api/users/${first.id}`,accountBody(first,{roles:['employee']})),second.send('PATCH',`/api/users/${other.id}`,accountBody(other,{roles:['employee']}))]);
 assert.deepEqual(responses.map(r=>r.statusCode).sort(),[200,400]);
 assert.equal((await pool.query("SELECT count(*)::int n FROM users u JOIN user_roles r ON r.user_id=u.id WHERE u.active AND u.deleted_at IS NULL AND r.role='admin'")).rows[0].n,1);
});

test('exportação de tarefas filtra por acompanhamento CD e sem acompanhamento mantendo o âmbito',async()=>{
 const {admin,manager,employee,body,people}=await taskFixture(),joao=people.find(p=>p.email==='joao@insp.test');
 assert.equal((await admin.send('POST','/api/task-grants',{user_id:joao.id,role:'board',unit_id:null})).statusCode,200);
 assert.equal((await manager.send('POST','/api/tasks',{...body,title:'Acompanhamento específico do Conselho',board_id:joao.id})).statusCode,200);
 const selected=await employee.send('GET',`/api/tasks/export?board=${joao.id}`);assert.equal(selected.statusCode,200);assert.ok(selected.body.includes('Acompanhamento específico do Conselho'));assert.ok(!selected.body.includes(body.title));
 const none=await employee.send('GET','/api/tasks/export?board=none');assert.equal(none.statusCode,200);assert.ok(none.body.includes(body.title));assert.ok(!none.body.includes('Acompanhamento específico do Conselho'));
 assert.ok(!(await admin.send('GET',`/api/tasks/export?board=${joao.id}`)).body.includes('Acompanhamento específico do Conselho'));
 assert.equal((await employee.send('GET','/api/tasks/export?board=inválido')).statusCode,400);
});

test('estrutura do documento importa serviços e subunidades sem atribuir contas ou duplicar registos',async()=>{
 const admin=await new Browser().login(),employee=await new Browser().login('ana'),manager=await new Browser().login('gestor');
 for(const person of [employee,manager])assert.equal((await person.send('POST','/api/task-units/insp-structure',{})).statusCode,403);
 const counts=async()=>(await pool.query('SELECT (SELECT count(*)::int FROM users) users,(SELECT count(*)::int FROM departments) departments,(SELECT count(*)::int FROM vehicles) vehicles,(SELECT count(*)::int FROM requests) requests,(SELECT count(*)::int FROM task_grants) grants')).rows[0];
 const before=await counts(),existing=(await pool.query('SELECT * FROM task_units ORDER BY id')).rows;
 const response=await admin.send('POST','/api/task-units/insp-structure',{});assert.equal(response.statusCode,200,response.body);assert.equal(response.json().created,23);
 const units=(await admin.send('GET','/api/tasks/workspace')).json().units;
 for(const service of inspServices){
  const unit=units.find((u:any)=>u.name===service.name);assert.ok(unit);assert.equal(unit.parent_id,null);assert.ok(unit.department_id);assert.equal((await pool.query('SELECT name FROM departments WHERE id=$1',[unit.department_id])).rows[0].name,service.name);
  for(const name of service.children)assert.ok(units.some((u:any)=>u.name===name&&u.parent_id===unit.id));
 }
 assert.deepEqual(await counts(),{...before,departments:before.departments+23});assert.deepEqual((await pool.query('SELECT * FROM task_units WHERE id=ANY($1::int[]) ORDER BY id',[existing.map(u=>u.id)])).rows,existing);
 assert.equal((await admin.send('POST','/api/task-units/insp-structure',{})).json().created,0);
 assert.equal((await pool.query("SELECT count(*)::int n FROM audit_logs WHERE entity='task_units' AND data->>'source' LIKE 'Deliberação%' AND module='tasks'")).rows[0].n,23);
 assert.equal((await pool.query('SELECT count(*)::int n FROM task_units')).rows[0].n,existing.length+23);
});

test('importação institucional reutiliza nomes equivalentes e reverte tudo perante conflito de hierarquia',async()=>{
 const admin=await new Browser().login(),name=inspServices[0].name;
 const existing=(await pool.query('INSERT INTO task_units(name) VALUES($1) RETURNING id',[organizationNameKey(name)])).rows[0].id;
 assert.equal((await admin.send('POST','/api/task-units/insp-structure',{})).json().created,22);
 assert.equal((await pool.query('SELECT parent_id FROM task_units WHERE name=$1',[inspServices[0].children[0]])).rows[0].parent_id,existing);
 // Um conflito tardio deve reverter as unidades criadas na mesma transação.
 await pool.query('DELETE FROM task_units WHERE parent_id IS NOT NULL');
 await pool.query('DELETE FROM task_units WHERE department_id IS NULL AND id<>$1',[existing]);
 await pool.query('INSERT INTO task_units(name,parent_id) VALUES($1,$2)',[inspServices[4].name,existing]);
 const before=(await pool.query('SELECT * FROM task_units ORDER BY id')).rows;
 const auditBefore=(await pool.query('SELECT count(*)::int n FROM audit_logs')).rows[0].n;
 const response=await admin.send('POST','/api/task-units/insp-structure',{});assert.equal(response.statusCode,409,response.body);
 assert.deepEqual((await pool.query('SELECT * FROM task_units ORDER BY id')).rows,before);
 assert.equal((await pool.query('SELECT count(*)::int n FROM audit_logs')).rows[0].n,auditBefore);
});

test('importação não reativa serviços nem cria subunidades ativas sob serviço inativo',async()=>{
 const admin=await new Browser().login();
 await pool.query('INSERT INTO task_units(name,active) VALUES($1,false)',[inspServices[0].name]);
 const response=await admin.send('POST','/api/task-units/insp-structure',{});assert.equal(response.statusCode,409,response.body);
 assert.equal((await pool.query('SELECT active FROM task_units WHERE name=$1',[inspServices[0].name])).rows[0].active,false);
 assert.equal((await pool.query('SELECT count(*)::int n FROM task_units WHERE parent_id IS NOT NULL')).rows[0].n,0);
});

test('organograma já carregado prepara departamentos sem duplicar unidades nem mudar os utilizadores',async()=>{
 const admin=await new Browser().login(),users=(await pool.query('SELECT id,department_id FROM users ORDER BY id')).rows;
 const root=(await pool.query('INSERT INTO task_units(name) VALUES($1) RETURNING id',[inspServices[0].name])).rows[0].id;
 const child=(await pool.query('INSERT INTO task_units(name,parent_id) VALUES($1,$2) RETURNING id',[inspServices[0].children[0],root])).rows[0].id;
 const response=await admin.send('POST','/api/task-units/insp-structure',{});assert.equal(response.statusCode,200,response.body);assert.equal(response.json().created,21);assert.equal(response.json().linked,23);
 const state=await admin.state();assert.equal(state.organization_units.length,27);
 const unit=state.organization_units.find((u:any)=>u.id===child);assert.equal(unit.parent_id,root);assert.ok(unit.department_id);
 assert.ok(state.departments.some((d:any)=>d.id===unit.department_id&&d.name===inspServices[0].children[0]));
 assert.deepEqual((await pool.query('SELECT id,department_id FROM users ORDER BY id')).rows,users);
 const repeat=await admin.send('POST','/api/task-units/insp-structure',{});assert.equal(repeat.json().linked,0);assert.equal(repeat.json().created,0);
 // A estrutura institucional é metadado da administração comum, sem acesso ao conteúdo de Tarefas.
 await setModules('admin',['transport']);const limited=await admin.state();assert.ok(limited.organization_units.some((u:any)=>u.id===child));assert.equal((await admin.send('GET','/api/tasks/workspace')).statusCode,403);
 const employee=await new Browser().login('ana');assert.deepEqual((await employee.state()).organization_units,[]);
});

test('associar um utilizador a uma unidade conserva as tarefas e não lhe atribui chefia',async()=>{
 const admin=await new Browser().login();assert.equal((await admin.send('POST','/api/task-units/insp-structure',{})).statusCode,200);
 const state=await admin.state(),target=state.users.find((u:any)=>u.email==='rui@insp.test'),service=state.organization_units.find((u:any)=>u.name===inspServices[0].name),unit=state.organization_units.find((u:any)=>u.name===inspServices[0].children[0]);
 assert.equal((await admin.send('PATCH',`/api/users/${target.id}`,accountBody(target,{department_id:unit.department_id}))).statusCode,200);
 const employee=await new Browser().login('rui'),manager=await new Browser().login('gestor'),managerId=(await manager.state()).user.id;
 assert.equal((await admin.send('POST','/api/task-grants',{user_id:managerId,role:'service_manager',unit_id:service.id})).statusCode,200);
 const workspace=(await manager.send('GET','/api/tasks/workspace')).json();assert.ok(workspace.people.some((p:any)=>p.id===target.id));
 const body={title:'Tarefa na unidade do utilizador',description:'Enquadramento institucional',expected_result:'Trabalho concluído',unit_id:unit.id,assignee_id:target.id,supervisor_id:null,board_id:null,priority:'medium',due_date:'2027-01-15'};
 const created=await manager.send('POST','/api/tasks',body);assert.equal(created.statusCode,200,created.body);
 const own=(await employee.send('GET','/api/tasks/workspace')).json();assert.equal(own.tasks.length,1);assert.equal(own.tasks[0].id,created.json().id);assert.equal(own.tasks[0].can_update,true);assert.equal(own.tasks[0].can_manage,false);assert.deepEqual(own.managed_units,[]);
 assert.equal((await employee.send('POST','/api/tasks',body)).statusCode,403);
});

test('edição de utilizador atribui e revoga Conselho Diretivo de forma atómica e auditada',async()=>{
 const {admin,people,id}=await taskFixture(),joao=people.find(p=>p.email==='joao@insp.test');let person=(await admin.state()).users.find((u:any)=>u.id===joao.id);
 const before=await new Browser().login('joao');assert.equal((await before.send('GET',`/api/tasks/${id}`)).statusCode,404);
 assert.equal((await admin.send('PATCH',`/api/users/${joao.id}`,accountBody(person,{task_board:true}))).statusCode,200);assert.equal((await before.state()).user,null);
 const board=await new Browser().login('joao');assert.equal((await board.state()).user.task_board,true);assert.equal((await board.send('GET',`/api/tasks/${id}`)).json().task.can_manage,true);
 person=(await admin.state()).users.find((u:any)=>u.id===joao.id);assert.equal(person.task_board,true);
 // Um cliente anterior que não envia o novo campo conserva o perfil.
 assert.equal((await admin.send('PATCH',`/api/users/${joao.id}`,accountBody(person,{name:'João com perfil preservado'}))).statusCode,200);assert.equal((await admin.state()).users.find((u:any)=>u.id===joao.id).task_board,true);
 assert.equal((await admin.send('PATCH',`/api/users/${joao.id}`,accountBody(person,{task_board:false}))).statusCode,200);assert.equal((await admin.state()).users.find((u:any)=>u.id===joao.id).task_board,false);
 const fresh=await new Browser().login('joao');assert.equal((await fresh.send('GET',`/api/tasks/${id}`)).statusCode,404);
 const logs=(await pool.query("SELECT action FROM audit_logs WHERE entity='task_grants' AND data->>'source'='user_form' ORDER BY id")).rows.map(r=>r.action);assert.deepEqual(logs,['grant','revoke']);
});

test('perfil Conselho Diretivo na criação exige Tarefas e autorização para configurar o módulo',async()=>{
 const admin=await new Browser().login(),base={name:'Conta do Conselho',email:'conselho-novo@insp.test',password:'Inicial-Conselho-2026!',department_id:null,roles:['employee'],modules:['tasks'],task_board:true};
 assert.equal((await admin.send('POST','/api/users',{...base,modules:['transport']})).statusCode,400);assert.equal((await pool.query('SELECT 1 FROM users WHERE email=$1',[base.email])).rowCount,0);
 assert.equal((await admin.send('POST','/api/users',base)).statusCode,200);
 const person=(await admin.state()).users.find((u:any)=>u.email===base.email);assert.equal(person.task_board,true);assert.deepEqual(person.roles,['employee']);assert.deepEqual(person.modules,['tasks']);
 const created=await new Browser().login(base.email,base.password);assert.equal((await created.state()).user.must_change_password,true);assert.equal((await created.send('GET','/api/tasks/workspace')).statusCode,403);
 const denied={...base,email:'conselho-nao-autorizado@insp.test'};await setModules('admin',['transport']);
 assert.equal((await admin.send('POST','/api/users',denied)).statusCode,403);assert.equal((await pool.query('SELECT 1 FROM users WHERE email=$1',[denied.email])).rowCount,0);
});

test('perfil Conselho Diretivo não permite alterar contas nem ultrapassa módulos retirados',async()=>{
 const {admin,people,id}=await taskFixture(),joao=people.find(p=>p.email==='joao@insp.test');
 assert.equal((await admin.send('POST','/api/task-grants',{user_id:joao.id,role:'board',unit_id:null})).statusCode,200);
 const board=await new Browser().login('joao'),person=(await admin.state()).users.find((u:any)=>u.id===joao.id);
 assert.equal((await board.send('PATCH',`/api/users/${joao.id}`,accountBody(person,{roles:['admin']}))).statusCode,403);
 await setModules('joao',['transport']);assert.equal((await board.send('GET',`/api/tasks/${id}`)).statusCode,403);assert.equal((await board.send('GET','/api/tasks/workspace')).statusCode,403);
 const fleet=await board.state();assert.deepEqual(fleet.user.roles,['employee']);assert.equal(fleet.users.length,0);assert.deepEqual(fleet.organization_units,[]);
});

async function institutionalFixture(){
 const admin=await new Browser().login();assert.equal((await admin.send('POST','/api/task-units/insp-structure',{})).statusCode,200);
 const state=await admin.state();return {admin,state,target:state.users.find((u:any)=>u.email==='rui@insp.test'),root:state.organization_units.find((u:any)=>u.name==='Serviço de Laboratórios de Saúde Pública'),child:state.organization_units.find((u:any)=>u.name==='Laboratório de Virologia'),sibling:state.organization_units.find((u:any)=>u.name==='Laboratório de Parasitologia'),other:state.organization_units.find((u:any)=>u.name==='Serviço de Vigilância em Saúde')};
}
test('perfil Diretor é geral e a afetação do utilizador determina o serviço e subunidades',async()=>{
 const {admin,target,root,child,other}=await institutionalFixture();
 assert.equal((await admin.send('PATCH',`/api/users/${target.id}`,accountBody(target,{department_id:child.department_id,task_profile:'service_manager'}))).statusCode,200);
 const director=await new Browser().login('rui'),state=await director.state(),workspace=(await director.send('GET','/api/tasks/workspace')).json();assert.equal(state.user.task_profile,'service_manager');
 assert.ok(workspace.managed_units.includes(root.id));assert.ok(workspace.managed_units.includes(child.id));assert.ok(!workspace.managed_units.includes(other.id));
 const body={title:'Plano do serviço de laboratórios',description:'Coordenação institucional',expected_result:'Plano executado',unit_id:root.id,assignee_id:target.id,supervisor_id:null,board_id:null,priority:'medium',due_date:'2027-06-20'};
 assert.equal((await director.send('POST','/api/tasks',body)).statusCode,200);assert.equal((await director.send('POST','/api/tasks',{...body,unit_id:other.id})).statusCode,403);
 assert.deepEqual((await pool.query('SELECT role,unit_id FROM task_grants WHERE user_id=$1',[target.id])).rows,[{role:'service_manager',unit_id:root.id}]);
});
test('Coordenador usa a unidade atribuída ao utilizador e a transferência atualiza o âmbito',async()=>{
 const {admin,target,child,sibling,root}=await institutionalFixture();
 assert.equal((await admin.send('PATCH',`/api/users/${target.id}`,accountBody(target,{department_id:child.department_id,task_profile:'unit_manager'}))).statusCode,200);
 const coordinator=await new Browser().login('rui');assert.equal((await coordinator.state()).user.task_profile,'unit_manager');assert.deepEqual((await coordinator.send('GET','/api/tasks/workspace')).json().managed_units,[child.id]);
 const before=(await admin.state()).users.find((u:any)=>u.id===target.id);
 assert.equal((await admin.send('PATCH',`/api/users/${target.id}`,accountBody(before,{department_id:sibling.department_id,task_profile:'unit_manager'}))).statusCode,200);
 const fresh=await new Browser().login('rui');assert.deepEqual((await fresh.send('GET','/api/tasks/workspace')).json().managed_units,[sibling.id]);
 const current=(await admin.state()).users.find((u:any)=>u.id===target.id);
 assert.equal((await admin.send('PATCH',`/api/users/${target.id}`,accountBody(current,{department_id:root.department_id,task_profile:'unit_manager'}))).statusCode,200);
 const serviceCoordinator=await new Browser().login('rui');const managed=(await serviceCoordinator.send('GET','/api/tasks/workspace')).json().managed_units;assert.ok(managed.includes(root.id)&&managed.includes(child.id)&&managed.includes(sibling.id));
});
test('escolher Colaborador remove a chefia e escolher só uma afetação não cria um perfil de chefia',async()=>{
 const {admin,target,root}=await institutionalFixture();
 assert.equal((await admin.send('PATCH',`/api/users/${target.id}`,accountBody(target,{department_id:root.department_id,task_profile:'collaborator'}))).statusCode,200);
 assert.equal((await pool.query('SELECT 1 FROM task_grants WHERE user_id=$1',[target.id])).rowCount,0);
 let person=(await admin.state()).users.find((u:any)=>u.id===target.id);
 assert.equal((await admin.send('PATCH',`/api/users/${target.id}`,accountBody(person,{task_profile:'board'}))).statusCode,200);
 person=(await admin.state()).users.find((u:any)=>u.id===target.id);
 assert.equal((await admin.send('PATCH',`/api/users/${target.id}`,accountBody(person,{task_profile:'collaborator'}))).statusCode,200);
 const employee=await new Browser().login('rui');assert.equal((await employee.state()).user.task_profile,'collaborator');assert.deepEqual((await employee.send('GET','/api/tasks/workspace')).json().managed_units,[]);
});
test('perfis gerais validam a afetação, o módulo e a autoridade do administrador numa transação',async()=>{
 const {admin,target,child}=await institutionalFixture();
 for(const profile of ['service_manager','unit_manager'])assert.equal((await admin.send('PATCH',`/api/users/${target.id}`,accountBody(target,{name:'Não deve guardar',department_id:null,task_profile:profile}))).statusCode,400);
 assert.equal((await admin.state()).users.find((u:any)=>u.id===target.id).name,target.name);
 assert.equal((await admin.send('PATCH',`/api/users/${target.id}`,accountBody(target,{department_id:child.department_id,modules:['transport'],task_profile:'unit_manager'}))).statusCode,400);
 const employee=await new Browser().login('rui');assert.equal((await employee.send('PATCH',`/api/users/${target.id}`,accountBody(target,{task_profile:'board'}))).statusCode,403);
 assert.equal((await admin.send('PATCH',`/api/users/${target.id}`,accountBody(target,{task_profile:'collaborator',task_board:true}))).statusCode,400);
 await setModules('admin',['transport']);assert.equal((await admin.send('PATCH',`/api/users/${target.id}`,accountBody(target,{department_id:child.department_id,task_profile:'unit_manager'}))).statusCode,403);
 assert.equal((await pool.query('SELECT 1 FROM task_grants WHERE user_id=$1',[target.id])).rowCount,0);
});
test('edições sem mudança de perfil preservam permissões anteriores e a criação aceita os quatro perfis',async()=>{
 const {admin,target,root,child}=await institutionalFixture();
 for(const [index,profile,department] of [[1,'service_manager',root.department_id],[2,'unit_manager',child.department_id],[3,'board',null],[4,'collaborator',child.department_id]] as const){
  const response=await admin.send('POST','/api/users',{name:`Perfil geral ${index}`,email:`perfil-geral-${index}@insp.test`,password:'Inicial-Perfil-2026!',department_id:department,roles:['employee'],modules:['tasks'],task_profile:profile});assert.equal(response.statusCode,200,response.body);assert.equal((await admin.state()).users.find((u:any)=>u.email===`perfil-geral-${index}@insp.test`).task_profile,profile);
 }
 for(const unit of [root,child])assert.equal((await admin.send('POST','/api/task-grants',{user_id:target.id,role:'unit_manager',unit_id:unit.id})).statusCode,200);
 const before=(await pool.query('SELECT * FROM task_grants WHERE user_id=$1 ORDER BY id',[target.id])).rows;
 assert.equal((await admin.send('PATCH',`/api/users/${target.id}`,accountBody(target,{name:'Nome alterado sem mudar o perfil'}))).statusCode,200);
 assert.deepEqual((await pool.query('SELECT * FROM task_grants WHERE user_id=$1 ORDER BY id',[target.id])).rows,before);
});


test('hierarquia institucional permite Conselho → diretor → coordenador → colaborador e isola laboratórios',async()=>{
 const {admin,state,root,child,sibling,other}=await institutionalFixture();
 const person=(email:string)=>state.users.find((u:any)=>u.email===`${email}@insp.test`);
 const configure=async(email:string,profile:string,department:number|null)=>{const u=person(email);const r=await admin.send('PATCH',`/api/users/${u.id}`,accountBody(u,{department_id:department,task_profile:profile,modules:['transport','tasks']}));assert.equal(r.statusCode,200,r.body);return u;};
 const dir=await configure('rui','service_manager',root.department_id),coord=await configure('gestor','unit_manager',child.department_id),worker=await configure('ana','collaborator',child.department_id),outsideWorker=await configure('lucia','collaborator',sibling.department_id),peer=await configure('dina','unit_manager',sibling.department_id),external=await configure('pedro','service_manager',other.department_id),cd=await configure('joao','board',null);
 const director=await new Browser().login('rui'),coordinator=await new Browser().login('gestor'),board=await new Browser().login('joao'),siblingCoordinator=await new Browser().login('dina'),employee=await new Browser().login('ana');
 const body={title:'Coordenar o trabalho dos laboratórios',description:'Distribuição pela hierarquia',expected_result:'Resultados entregues',unit_id:root.id,assignee_id:dir.id,supervisor_id:null,board_id:cd.id,priority:'high',due_date:'2027-06-20'};
 const created=await board.send('POST','/api/tasks',body);assert.equal(created.statusCode,200,created.body);const id=created.json().id;
 assert.equal((await director.send('PATCH',`/api/tasks/${id}`,{...body,assignee_id:coord.id,version:1})).statusCode,200);
 // O coordenador recebe a tarefa no serviço superior e pode delegá-la explicitamente na sua unidade.
 assert.equal((await coordinator.send('GET',`/api/tasks/${id}`)).json().task.can_manage,true);
 const assigned={...body,unit_id:child.id,assignee_id:worker.id,supervisor_id:coord.id};
 const delegated=await coordinator.send('PATCH',`/api/tasks/${id}`,{...assigned,version:2});assert.equal(delegated.statusCode,200,delegated.body);
 const detail=(await employee.send('GET',`/api/tasks/${id}`)).json();assert.equal(detail.task.assignee_id,worker.id);assert.equal(detail.task.unit_id,child.id);assert.equal(detail.task.can_manage,false);assert.equal(detail.events.filter((e:any)=>e.action==='update').length,2);
 assert.equal((await siblingCoordinator.send('GET',`/api/tasks/${id}`)).statusCode,404);
 assert.equal((await director.send('GET',`/api/tasks/${id}`)).statusCode,200);
 for(const target of [cd,external])assert.equal((await director.send('POST','/api/tasks',{...body,assignee_id:target.id})).statusCode,400);
 for(const target of [dir,cd,peer,outsideWorker])assert.equal((await coordinator.send('POST','/api/tasks',{...assigned,assignee_id:target.id})).statusCode,400);
 assert.equal((await coordinator.send('POST','/api/tasks',{...assigned,unit_id:sibling.id,assignee_id:outsideWorker.id})).statusCode,403);
 assert.equal((await coordinator.send('POST','/api/tasks',{...assigned,unit_id:root.id})).statusCode,403);
 assert.equal((await employee.send('POST','/api/tasks',assigned)).statusCode,403);
 // O Conselho pode atribuir a qualquer utilizador ativo de Tarefas, mesmo de outro serviço.
 for(const target of [external,coord,worker,cd]){const r=await board.send('POST','/api/tasks',{...body,unit_id:other.id,assignee_id:target.id});assert.equal(r.statusCode,200,r.body);}
 const w=(await director.send('GET','/api/tasks/workspace')).json();assert.equal(w.people.find((p:any)=>p.id===coord.id).profile,'unit_manager');
 assert.ok(w.managed_units.includes(child.id)&&w.managed_units.includes(sibling.id)&&!w.managed_units.includes(other.id));
});


async function stockFixture(){
 let admin=await new Browser().login(),current=(await admin.state()).user;
 const enabled=await admin.send('PATCH',`/api/users/${current.id}`,accountBody(current,{modules:['transport','tasks','stocks']}));assert.equal(enabled.statusCode,200,enabled.body);admin=await new Browser().login();
 const w=(await admin.send('GET','/api/stocks/workspace')).json(),category=w.categories.find((c:any)=>c.name==='Laboratório');
 const itemBody={code:'LAB-001',name:'Reagente de teste',category_id:category.id,unit:'ml',minimum:5,track_lots:true,expiry_required:true,notes:'Conservar no local indicado',active:true};
 const itemResult=await admin.send('POST','/api/stocks/items',itemBody);assert.equal(itemResult.statusCode,200,itemResult.body);const itemId=itemResult.json().id;
 const locations=[];for(const name of ['Armazém central','Laboratório de teste']){const r=await admin.send('POST','/api/stocks/locations',{name,department_id:null,active:true});assert.equal(r.statusCode,200,r.body);locations.push(r.json().id);}
 const entry={kind:'entry',item_id:itemId,location_id:locations[0],lot_number:'LOTE-2026',expiry:'2090-12-31',quantity:10,reason:'Receção de material',reference:'Guia 001',recipient:''};
 const receive=await admin.send('POST','/api/stocks/movements',entry);assert.equal(receive.statusCode,200,receive.body);
 const workspace=async()=>(await admin.send('GET','/api/stocks/workspace')).json();
 const batch=(await workspace()).batches[0];return {admin,itemBody,itemId,locations,entry,batch,workspace};
}

test('Stocks exige módulo autorizado e perfil independente de Transportes e Tarefas',async()=>{
 const {admin}=await stockFixture(),fleet=await new Browser().login('gestor');
 assert.equal((await fleet.send('GET','/api/stocks/workspace')).statusCode,403);assert.equal((await fleet.send('GET','/api/stocks/movements/1/receipt.pdf')).statusCode,403);
 let people=(await admin.state()).users;const rui=people.find((u:any)=>u.email==='rui@insp.test');
 assert.equal((await admin.send('PATCH',`/api/users/${rui.id}`,accountBody(rui,{modules:['stocks'],stock_role:'viewer'}))).statusCode,200);
 let reader=await new Browser().login('rui');const state=await reader.state();assert.deepEqual(state.user.modules,['stocks']);assert.deepEqual(state.vehicles,[]);assert.deepEqual(state.requests,[]);assert.equal(state.settings,null);
 assert.equal((await reader.send('GET','/api/stocks/workspace')).json().can_manage,false);assert.equal((await reader.send('POST','/api/stocks/categories',{name:'Não autorizado'})).statusCode,403);assert.equal((await reader.send('GET','/api/tasks/workspace')).statusCode,403);assert.equal((await reader.send('GET','/api/files/1')).statusCode,403);
 assert.equal((await admin.send('PATCH',`/api/users/${rui.id}`,accountBody(rui,{modules:['stocks'],stock_role:'manager'}))).statusCode,200);assert.equal((await reader.state()).user,null);
 reader=await new Browser().login('rui');assert.equal((await reader.send('GET','/api/stocks/workspace')).json().can_manage,true);assert.equal((await reader.send('POST','/api/stocks/categories',{name:'Categoria gerida'})).statusCode,200);
 assert.equal((await reader.send('POST','/api/vehicles',{})).statusCode,403);
 await setModules('rui',['tasks']);assert.equal((await reader.send('GET','/api/stocks/workspace')).statusCode,403);assert.equal((await reader.send('GET','/api/stocks/export')).statusCode,403);
});

test('entradas e saídas mantêm saldos decimais e histórico auditado',async()=>{
 const {admin,batch,workspace,entry}=await stockFixture();
 const missingRecipient=await admin.send('POST','/api/stocks/movements',{kind:'exit',batch_id:batch.id,quantity:2.125,reason:'Utilização numa análise'});assert.equal(missingRecipient.statusCode,400);
 const outgoing=await admin.send('POST','/api/stocks/movements',{kind:'exit',batch_id:batch.id,quantity:2.125,reason:'Utilização numa análise',recipient:'Ana Barros',recipient_department:'Laboratório de Virologia',reference:'REQ-001'});assert.equal(outgoing.statusCode,200,outgoing.body);
 const receipt=await admin.send('GET',`/api/stocks/movements/${outgoing.json().id}/receipt.pdf`);assert.equal(receipt.statusCode,200,receipt.body);assert.match(receipt.headers['content-type']||'',/application\/pdf/);assert.ok(receipt.body.startsWith('%PDF-'));assert.ok(Buffer.from(receipt.body).includes(Buffer.from('/Subtype /Image')));
 const w=await workspace();assert.equal(w.items[0].quantity,7.875);assert.equal(w.items[0].usable_quantity,7.875);assert.equal(w.movements.length,2);assert.equal(w.movements[0].recipient,'Ana Barros');assert.equal(w.movements[0].recipient_department,'Laboratório de Virologia');assert.equal(w.movements[0].actor,'Administrador INSP');
 assert.equal((await admin.send('POST','/api/stocks/movements',{...entry,quantity:0.0001})).statusCode,400);assert.equal((await admin.send('POST','/api/stocks/movements',{...entry,quantity:-1})).statusCode,400);
 assert.equal((await pool.query("SELECT count(*)::int n FROM audit_logs WHERE entity='stock_movements' AND module='stocks'")).rows[0].n,2);
 assert.equal((await admin.send('PATCH',`/api/stocks/movements/${w.movements[0].id}`,{quantity:1})).statusCode,404);
});

test('saídas concorrentes não consomem mais do que o saldo disponível',async()=>{
 const {admin,batch,workspace}=await stockFixture(),body={kind:'exit',batch_id:batch.id,quantity:7,reason:'Entrega concorrente',recipient:'Pessoa de teste'};
 const responses=await Promise.all([admin.send('POST','/api/stocks/movements',body),admin.send('POST','/api/stocks/movements',body)]);assert.deepEqual(responses.map(r=>r.statusCode).sort(),[200,409]);const w=await workspace();assert.equal(w.batches[0].quantity,3);assert.equal(w.movements.length,2);
});

test('transferência mantém lote, validade e quantidade global e reverte uma saída inválida',async()=>{
 const {admin,batch,workspace,locations}=await stockFixture();
 const moved=await admin.send('POST','/api/stocks/movements',{kind:'transfer',batch_id:batch.id,location_id:locations[1],quantity:4,reason:'Abastecimento do laboratório'});assert.equal(moved.statusCode,200,moved.body);
 let w=await workspace();assert.equal(w.items[0].quantity,10);assert.equal(w.batches.find((b:any)=>b.location_id===locations[0]).quantity,6);const target=w.batches.find((b:any)=>b.location_id===locations[1]);assert.equal(target.quantity,4);assert.equal(target.lot_number,batch.lot_number);assert.equal(target.expiry,batch.expiry);assert.equal(w.movements[0].kind,'transfer');
 const bad=await admin.send('POST','/api/stocks/movements',{kind:'transfer',batch_id:batch.id,location_id:locations[0],quantity:1,reason:'Destino inválido'});assert.equal(bad.statusCode,400);w=await workspace();assert.equal(w.batches.find((b:any)=>b.id===batch.id).quantity,6);assert.equal(w.movements.length,2);
 assert.equal((await admin.send('POST','/api/stocks/movements',{kind:'exit',batch_id:target.id,quantity:5,reason:'Mais do que existe',recipient:'Pessoa de teste'})).statusCode,409);assert.equal((await workspace()).movements.length,2);
});

test('acerto exige motivo e contagem atual, e conserva os saldos anterior e contado',async()=>{
 const {admin,batch,workspace}=await stockFixture();
 const counted={kind:'adjustment',batch_id:batch.id,counted_quantity:3,expected_quantity:10,reason:'Contagem física após quebra de material'};
 assert.equal((await admin.send('POST','/api/stocks/movements',{...counted,reason:''})).statusCode,400);
 assert.equal((await admin.send('POST','/api/stocks/movements',counted)).statusCode,200);let w=await workspace();assert.equal(w.batches[0].quantity,3);assert.equal(w.movements[0].before_quantity,10);assert.equal(w.movements[0].after_quantity,3);assert.equal(w.movements[0].quantity,7);
 assert.equal((await admin.send('POST','/api/stocks/movements',{...counted,counted_quantity:2})).statusCode,409);assert.equal((await admin.send('POST','/api/stocks/movements',{...counted,counted_quantity:3,expected_quantity:3})).statusCode,400);assert.equal((await workspace()).movements.length,2);
});

test('materiais por lote exigem rastreabilidade e lotes expirados não saem para consumo',async()=>{
 const {admin,entry,workspace}=await stockFixture();
 for(const change of [{lot_number:''},{expiry:null}])assert.equal((await admin.send('POST','/api/stocks/movements',{...entry,...change})).statusCode,400);
 assert.equal((await admin.send('POST','/api/stocks/movements',{...entry,lot_number:'EXPIRADO',expiry:'2020-01-01',quantity:2})).statusCode,200);
 let w=await workspace(),expired=w.batches.find((b:any)=>b.lot_number==='EXPIRADO');assert.equal(w.items[0].quantity,12);assert.equal(w.items[0].usable_quantity,10);assert.equal(w.items[0].expired_quantity,2);
 assert.equal((await admin.send('POST','/api/stocks/movements',{kind:'exit',batch_id:expired.id,quantity:1,reason:'Consumo indevido',recipient:'Pessoa de teste'})).statusCode,409);
 assert.equal((await admin.send('POST','/api/stocks/movements',{kind:'adjustment',batch_id:expired.id,expected_quantity:2,counted_quantity:0,reason:'Retirada por validade expirada'})).statusCode,200);w=await workspace();assert.equal(w.items[0].expired_quantity,0);assert.equal(w.items[0].quantity,10);
});

test('material e local com saldo não podem ser inativados e regras históricas ficam protegidas',async()=>{
 const {admin,itemBody,itemId,locations,batch}=await stockFixture();
 assert.equal((await admin.send('PATCH',`/api/stocks/items/${itemId}`,{...itemBody,active:false})).statusCode,409);
 assert.equal((await admin.send('PATCH',`/api/stocks/items/${itemId}`,{...itemBody,unit:'caixa'})).statusCode,409);
 assert.equal((await admin.send('PATCH',`/api/stocks/items/${itemId}`,{...itemBody,track_lots:false})).statusCode,409);
 assert.equal((await admin.send('PATCH',`/api/stocks/locations/${locations[0]}`,{name:'Armazém central',department_id:null,active:false})).statusCode,409);
 assert.equal((await admin.send('POST','/api/stocks/movements',{kind:'exit',batch_id:batch.id,quantity:10,reason:'Entrega completa',recipient:'Pessoa de teste'})).statusCode,200);
 assert.equal((await admin.send('PATCH',`/api/stocks/items/${itemId}`,{...itemBody,active:false})).statusCode,200);
 assert.equal((await admin.send('POST','/api/stocks/movements',{kind:'entry',item_id:itemId,location_id:locations[0],lot_number:'NOVO',expiry:'2090-12-31',quantity:1,reason:'Material inativo'})).statusCode,409);
});

test('exportação de Stocks respeita filtros e neutraliza fórmulas',async()=>{
 const {admin,itemId,locations,entry,workspace}=await stockFixture();
 const note='=HYPERLINK("https://example.test")';assert.equal((await admin.send('POST','/api/stocks/movements',{...entry,quantity:1,reason:note})).statusCode,200);
 const inventory=await admin.send('GET',`/api/stocks/export?view=inventory&location=${locations[0]}`);assert.equal(inventory.statusCode,200);assert.ok(inventory.body.includes('LAB-001'));assert.ok(inventory.body.includes('11'));assert.ok(inventory.body.includes('31/12/2090'));
 const csv=await admin.send('GET',`/api/stocks/export?view=movements&item=${itemId}&kind=entry`);assert.equal(csv.statusCode,200);assert.ok(csv.body.includes("'=HYPERLINK"));assert.ok(!csv.body.includes('Saída'));
 const empty=await admin.send('GET','/api/stocks/export?search=inexistente');assert.equal(empty.body.split('\r\n').length,1);
 const w=await workspace();assert.equal((await admin.send('GET',`/api/stocks/export?category=${w.categories.find((c:any)=>c.name==='Escritório').id}`)).body.split('\r\n').length,1);
});

async function stockChild(admin:Browser,parent:number,name='Armário 1',kind='cabinet'){
 const r=await admin.send('POST','/api/stocks/locations',{name,parent_id:parent,kind,department_id:null,active:true});assert.equal(r.statusCode,200,r.body);return r.json().id as number;
}
test('sublocais distinguem nomes repetidos, herdam serviço e impedem ciclos',async()=>{
 const {admin,locations,workspace}=await stockFixture(),dept=(await admin.state()).departments[0];
 assert.equal((await admin.send('PATCH',`/api/stocks/locations/${locations[0]}`,{name:'Armazém central',department_id:dept.id,active:true,kind:'room'})).statusCode,200);
 const cabinet=await stockChild(admin,locations[0]),shelf=await stockChild(admin,cabinet,'Prateleira A','shelf');await stockChild(admin,locations[1]);
 const w=await workspace(),l=w.locations.find((l:any)=>l.id===shelf);assert.equal(l.path,'Armazém central / Armário 1 / Prateleira A');assert.equal(l.depth,2);assert.equal(l.kind,'shelf');assert.equal(l.department,dept.name);assert.equal(l.department_id,null);assert.equal(l.effective_active,true);
 assert.equal((await admin.send('POST','/api/stocks/locations',{name:' armário 1 ',parent_id:locations[0],kind:'cabinet',department_id:null,active:true})).statusCode,409);
 for(const [id,parent_id] of [[cabinet,cabinet],[locations[0],shelf]])assert.equal((await admin.send('PATCH',`/api/stocks/locations/${id}`,{name:'Ciclo inválido',parent_id,kind:'room',department_id:null,active:true})).statusCode,400);
 assert.equal((await admin.send('POST','/api/stocks/locations',{name:'Superior inexistente',parent_id:99999,department_id:null,active:true})).statusCode,400);
 const other=(await admin.state()).departments.find((d:any)=>d.id!==dept.id);assert.equal((await admin.send('POST','/api/stocks/locations',{name:'Associação incoerente',parent_id:cabinet,department_id:other.id,active:true})).statusCode,400);
});

test('transferências para prateleiras mantêm saldos e filtros de local incluem descendentes',async()=>{
 const {admin,locations,batch,workspace}=await stockFixture(),cabinet=await stockChild(admin,locations[0]),shelf=await stockChild(admin,cabinet,'Prateleira A','shelf');
 assert.equal((await admin.send('POST','/api/stocks/movements',{kind:'transfer',batch_id:batch.id,location_id:shelf,quantity:4,reason:'Guardar na prateleira'})).statusCode,200);
 const w=await workspace();assert.equal(w.items[0].quantity,10);assert.equal(w.batches.find((b:any)=>b.id===batch.id).quantity,6);assert.equal(w.batches.find((b:any)=>b.location_id===shelf).quantity,4);assert.equal(w.batches.find((b:any)=>b.location_id===shelf).location,'Armazém central / Armário 1 / Prateleira A');
 const csv=(await admin.send('GET',`/api/stocks/export?location=${locations[0]}`)).body;assert.equal(csv.split('\r\n').length,3);assert.ok(csv.includes('Armazém central / Armário 1 / Prateleira A'));
 assert.equal((await admin.send('GET',`/api/stocks/export?location=${cabinet}`)).body.split('\r\n').length,2);assert.equal((await admin.send('GET',`/api/stocks/export?location=${locations[1]}`)).body.split('\r\n').length,1);
 const moves=(await admin.send('GET',`/api/stocks/export?view=movements&location=${cabinet}`)).body;assert.equal(moves.split('\r\n').length,2);assert.ok(moves.includes('Transferência'));assert.ok(!moves.includes('"Entrada"'));
});

test('reorganizar ou renomear locais preserva os caminhos históricos dos movimentos',async()=>{
 const {admin,locations,batch,workspace,entry}=await stockFixture(),cabinet=await stockChild(admin,locations[0]),shelf=await stockChild(admin,cabinet,'Prateleira A','shelf');
 assert.equal((await admin.send('POST','/api/stocks/movements',{kind:'transfer',batch_id:batch.id,location_id:shelf,quantity:4,reason:'Guardar na prateleira'})).statusCode,200);
 // Um cliente antigo pode alterar o nome sem apagar o tipo nem o local superior.
 assert.equal((await admin.send('PATCH',`/api/stocks/locations/${shelf}`,{name:'Prateleira B',department_id:null,active:true})).statusCode,200);
 assert.equal((await admin.send('PATCH',`/api/stocks/locations/${cabinet}`,{name:'Armário 2',parent_id:locations[1],kind:'cabinet',department_id:null,active:true})).statusCode,200);
 let w=await workspace(),s=w.locations.find((l:any)=>l.id===shelf);assert.equal(s.parent_id,cabinet);assert.equal(s.kind,'shelf');assert.equal(s.path,'Laboratório de teste / Armário 2 / Prateleira B');assert.equal(w.items[0].quantity,10);
 assert.equal(w.movements[0].destination_location,'Armazém central / Armário 1 / Prateleira A');assert.equal(w.movements[1].destination_location,'Armazém central');
 assert.equal((await admin.send('POST','/api/stocks/movements',{...entry,location_id:shelf,quantity:1,reason:'Nova receção após reorganização'})).statusCode,200);w=await workspace();assert.equal(w.movements[0].destination_location,s.path);assert.equal(w.items[0].quantity,11);
 const csv=(await admin.send('GET','/api/stocks/export?view=movements')).body;assert.ok(csv.includes('Armazém central / Armário 1 / Prateleira A'));assert.ok(csv.includes(s.path));
});

test('inativação verifica todo o ramo e impede movimentos em sublocais de superiores inativos',async()=>{
 const {admin,locations,batch,workspace,entry}=await stockFixture(),cabinet=await stockChild(admin,locations[1]),shelf=await stockChild(admin,cabinet,'Prateleira A','shelf');
 const update=(active:boolean)=>admin.send('PATCH',`/api/stocks/locations/${locations[1]}`,{name:'Laboratório de teste',department_id:null,active});
 assert.equal((await update(false)).statusCode,200);let w=await workspace();assert.equal(w.locations.find((l:any)=>l.id===shelf).effective_active,false);assert.equal(w.locations.find((l:any)=>l.id===shelf).active,true);
 assert.equal((await admin.send('POST','/api/stocks/locations',{name:'Novo sublocal',parent_id:shelf,department_id:null,active:true})).statusCode,409);
 assert.equal((await admin.send('POST','/api/stocks/movements',{...entry,location_id:shelf})).statusCode,409);assert.equal((await admin.send('POST','/api/stocks/movements',{kind:'transfer',batch_id:batch.id,location_id:shelf,quantity:2,reason:'Local indisponível'})).statusCode,409);
 assert.equal((await update(true)).statusCode,200);assert.equal((await admin.send('POST','/api/stocks/movements',{kind:'transfer',batch_id:batch.id,location_id:shelf,quantity:2,reason:'Local reativado'})).statusCode,200);
 assert.equal((await update(false)).statusCode,409);assert.equal((await workspace()).items[0].quantity,10);
});

test('alterações simultâneas não podem criar um ciclo entre locais',async()=>{
 const {admin,locations,workspace}=await stockFixture();
 const r=await Promise.all(locations.map((id,i)=>admin.send('PATCH',`/api/stocks/locations/${id}`,{name:i?'Laboratório de teste':'Armazém central',parent_id:locations[1-i],department_id:null,kind:'room',active:true})));assert.deepEqual(r.map(r=>r.statusCode).sort(),[200,400]);
 const w=await workspace();assert.equal(w.locations.filter((l:any)=>l.parent_id===null).length,1);assert.ok(w.locations.every((l:any)=>l.effective_active));assert.equal(w.items[0].quantity,10);
});

test('datas efetivas de entrada e saída são independentes da data de registo e aparecem no CSV',async()=>{
 const {admin,entry,batch,workspace}=await stockFixture();
 const received=await admin.send('POST','/api/stocks/movements',{...entry,movement_date:'2024-02-29',quantity:5,reason:'Reposição de material recebida anteriormente'});assert.equal(received.statusCode,200,received.body);
 const issued=await admin.send('POST','/api/stocks/movements',{kind:'exit',batch_id:batch.id,quantity:2,movement_date:'2024-03-01',reason:'Entrega de material ao laboratório',recipient:'Pessoa de teste'});assert.equal(issued.statusCode,200,issued.body);
 const w=await workspace();assert.equal(w.items[0].quantity,13);assert.equal(w.batches.length,1);const incoming=w.movements.find((m:any)=>m.id===received.json().id),outgoing=w.movements.find((m:any)=>m.id===issued.json().id);
 assert.equal(incoming.movement_date,'2024-02-29');assert.equal(outgoing.movement_date,'2024-03-01');assert.equal(incoming.date_from_registration,false);assert.equal(outgoing.date_from_registration,false);assert.notEqual(incoming.created_at.slice(0,10),'2024-02-29');
 assert.equal(w.movements[0].id,1);assert.equal(w.movements[1].id,issued.json().id); // Data efetiva, com desempate pelo instante de registo.
 const csv=(await admin.send('GET','/api/stocks/export?view=movements')).body;assert.ok(csv.includes('"Data do movimento";"Data/hora do registo"'));assert.ok(csv.includes('"Destinatário";"Serviço / unidade do destinatário"'));assert.ok(csv.includes('29/02/2024'));assert.ok(csv.includes('01/03/2024'));assert.ok(csv.includes('Indicada no movimento'));
 const audit=(await pool.query("SELECT data FROM audit_logs WHERE entity='stock_movements' AND entity_id=$1",[received.json().id])).rows[0];assert.equal(audit.data.movement_date,'2024-02-29');
});

test('datas inválidas ou futuras são recusadas sem alterar saldos nem histórico',async()=>{
 const {admin,entry,batch,workspace}=await stockFixture();
 for(const movement_date of ['2025-02-29','2024-02-30','27/10/2026','','2090-12-31']){
  for(const body of [{...entry,movement_date},{kind:'exit',batch_id:batch.id,quantity:1,movement_date,reason:'Entrega inválida',recipient:'Pessoa de teste'}]){const r=await admin.send('POST','/api/stocks/movements',body);assert.equal(r.statusCode,400,r.body);}
 }
 const w=await workspace();assert.equal(w.items[0].quantity,10);assert.equal(w.movements.length,1);assert.equal(w.movements[0].movement_date,w.today);
});

test('reposição do mesmo lote soma ao saldo e lote ou validade diferente cria saldo separado',async()=>{
 const {admin,entry,workspace}=await stockFixture();
 for(const change of [{quantity:5},{quantity:2,lot_number:'NOVO-LOTE'},{quantity:3,expiry:'2090-11-30'}]){const r=await admin.send('POST','/api/stocks/movements',{...entry,...change,movement_date:'2024-10-01'});assert.equal(r.statusCode,200,r.body);}
 const w=await workspace();assert.equal(w.items[0].quantity,20);assert.equal(w.batches.length,3);assert.equal(w.batches.find((b:any)=>b.lot_number===entry.lot_number&&b.expiry===entry.expiry).quantity,15);assert.equal(w.movements.length,4);
});

test('movimentos antigos mostram a data de registo de Cabo Verde sem inventar data efetiva',async()=>{
 const {admin,workspace}=await stockFixture();
 // Representa um registo anterior à migração; UTC 00:30 corresponde ao dia anterior em Cabo Verde.
 await pool.query("UPDATE stock_movements SET movement_date=NULL,created_at='2025-01-01T00:30:00Z' WHERE id=1");
 const w=await workspace();assert.equal(w.movements[0].movement_date,'2024-12-31');assert.equal(w.movements[0].date_from_registration,true);assert.equal(w.items[0].quantity,10);
 const csv=(await admin.send('GET','/api/stocks/export?view=movements')).body;assert.ok(csv.includes('31/12/2024'));assert.ok(csv.includes('Data do registo (movimento antigo)'));
});

async function administrativeFixture(){
 let admin=await new Browser().login();let users=(await admin.state()).users;
 for(const alias of ['admin','ana','gestor','gestor2','rui']){const u=users.find((u:any)=>u.email===`${alias}@insp.test`);const r=await admin.send('PATCH',`/api/users/${u.id}`,accountBody(u,{modules:[...new Set([...u.modules,'procurement','processes'])]}));assert.equal(r.statusCode,200,r.body);if(alias==='admin')admin=await new Browser().login();}
 users=(await admin.state()).users;
 const employee=await new Browser().login('ana'),hr=await new Browser().login('gestor'),doctor=await new Browser().login('gestor2'),other=await new Browser().login('rui'),owner=(await employee.state()).user;
 const grant=async(browser:Browser,role:string,type_id:number|null=null,department_id:number|null=null)=>{const u=(await browser.state()).user;const r=await admin.send('POST','/api/processes/grants',{user_id:u.id,role,type_id,department_id,justification:'Autorização institucional de teste'});assert.equal(r.statusCode,200,r.body);};
 await grant(hr,'hr');await grant(doctor,'medical');
 const types=(await admin.send('GET','/api/processes/workspace')).json().types;
 const configure=async(key:string,role='hr',reference='Deliberação de teste')=>{const t=types.find((t:any)=>t.key===key);const r=await admin.send('PUT' as any,`/api/processes/types/${t.id}`,{name:t.name,group:t.group,confidentiality:t.confidentiality,workflow:[{label:'Conferência de teste',role,department_id:null}],validation_reference:reference,active:true,retention_days:null});assert.equal(r.statusCode,200,r.body);return t.id;};
 const createProcess=async(type_id:number,extra:any={},browser=employee)=>{const r=await browser.send('POST','/api/processes',{type_id,subject:'Processo de teste',description:'Observação reservada de teste',...extra});assert.equal(r.statusCode,200,r.body);return r.json().id;};
 const detail=async(id:number,browser=employee)=>(await browser.send('GET',`/api/processes/${id}`)).json();
 const submit=async(id:number,browser=employee)=>{const d=await detail(id,browser);const r=await browser.send('POST',`/api/processes/${id}/submit`,{version:d.process.version});assert.equal(r.statusCode,200,r.body);};
 const action=async(id:number,op:string,browser=hr,extra:any={})=>{const d=await detail(id,browser);return browser.send('POST',`/api/processes/${id}/action`,{version:d.process?.version??1,action:op,note:'Fundamento institucional de teste',...extra});};
 const account=async(entitlement=10)=>{const r=await hr.send('PUT' as any,'/api/processes/leave-accounts',{user_id:owner.id,year:2026,entitlement,counting:'calendar',workdays:[1,2,3,4,5],reference:'Regime validado de teste',version:0});assert.equal(r.statusCode,200,r.body);};
 return {admin,employee,hr,doctor,other,owner,types,grant,configure,createProcess,detail,submit,action,account};
}
async function processUpload(browser:Browser,id:number,text='%PDF-1.4\nComprovativo de teste',medical=false){
 const boundary='insp-process-private-test';return app.inject({method:'POST',url:`/api/processes/${id}/documents?medical=${medical}`,headers:{cookie:[...browser.cookies].map(([k,v])=>`${k}=${v}`).join(';'),'x-csrf-token':browser.csrf,'content-type':`multipart/form-data; boundary=${boundary}`},payload:Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="comprovativo-reservado.pdf"\r\nContent-Type: application/pdf\r\n\r\n${text}\r\n--${boundary}--\r\n`)});
}
test('saldo anual aceita referência omitida ou vazia e mantém autor, data e controlo de edição',async()=>{
 const f=await administrativeFixture(),hrId=(await f.hr.state()).user.id;
 const body={user_id:f.owner.id,year:2026,entitlement:22,counting:'working',workdays:[1,2,3,4,5],version:0};
 assert.equal((await f.employee.send('PUT' as any,'/api/processes/leave-accounts',body)).statusCode,403);
 for(const [version,reference] of [[0,undefined],[1,'   '],[2,''],[3,'A']] as const){
  const response=await f.hr.send('PUT' as any,'/api/processes/leave-accounts',{...body,version,...(reference===undefined?{}:{reference})});assert.equal(response.statusCode,200,response.body);
  const stored=(await pool.query('SELECT reference,validated_by,version FROM leave_accounts WHERE user_id=$1 AND year=2026',[f.owner.id])).rows[0];
  assert.equal(stored.reference,reference?.trim()??'');assert.equal(stored.validated_by,hrId);assert.equal(stored.version,version+1);
  const log=(await pool.query("SELECT actor_id,created_at,data FROM audit_logs WHERE entity='process_leave_accounts' AND entity_id=$1 AND action='validate_balance' ORDER BY id DESC LIMIT 1",[f.owner.id])).rows[0];assert.equal(log.actor_id,hrId);assert.ok(Number.isFinite(+new Date(log.created_at)));assert.equal(log.data.year,2026);
 }
 const tooLong=await f.hr.send('PUT' as any,'/api/processes/leave-accounts',{...body,version:4,reference:'a'.repeat(501)});assert.equal(tooLong.statusCode,400);
 assert.equal((await f.hr.send('PUT' as any,'/api/processes/leave-accounts',{...body,version:0})).statusCode,409);
 const stored=(await pool.query('SELECT reference,version FROM leave_accounts WHERE user_id=$1 AND year=2026',[f.owner.id])).rows[0];assert.equal(stored.reference,'A');assert.equal(stored.version,4);
});
test('processos reutilizam autenticação, isolam processos pessoais e exigem fluxo validado',async()=>{
 const f=await administrativeFixture(),type=await f.configure('general','hr','');const id=await f.createProcess(type);
 assert.equal((await f.admin.send('GET',`/api/processes/${id}`)).statusCode,404);assert.equal((await f.other.send('GET',`/api/processes/${id}`)).statusCode,404);
 assert.equal((await f.employee.send('POST',`/api/processes/${id}/submit`,{version:1})).statusCode,409);await f.configure('general');await f.submit(id);
 assert.equal((await f.hr.send('GET',`/api/processes/${id}`)).statusCode,200);assert.equal((await f.admin.send('GET','/api/processes/workspace')).json().processes.length,0);
 const transportOnly=await new Browser().login('joao');assert.equal((await transportOnly.send('GET','/api/processes/workspace')).statusCode,403);
 const r=await f.action(id,'return');assert.equal(r.statusCode,200,r.body);assert.equal((await f.action(id,'advance')).statusCode,403);assert.equal((await f.detail(id)).process.can_edit,true);await f.submit(id);assert.equal((await f.action(id,'reject')).statusCode,200);assert.equal((await f.action(id,'advance')).statusCode,403);assert.equal((await f.employee.send('PATCH',`/api/processes/${id}`,{type_id:type,subject:'Tentativa de edição',version:4})).statusCode,409);
});
test('documentos e notas médicas ficam reservados mesmo para RH e administrador técnico',async()=>{
 const f=await administrativeFixture(),type=await f.configure('medical_certificate'),id=await f.createProcess(type,{subject:'Assunto clínico confidencial',description:'Diagnóstico reservado XYZ',start_date:'2026-10-01',end_date:'2026-10-03'});
 assert.equal((await processUpload(f.employee,id)).statusCode,200);await f.submit(id);
 const owner=await f.detail(id),hr=await f.detail(id,f.hr);assert.equal(hr.process.description,'');assert.ok(!JSON.stringify(hr).includes('Diagnóstico'));assert.ok(!JSON.stringify(hr).includes('comprovativo-reservado'));assert.equal(hr.documents[0].can_download,false);
 const file=owner.documents[0].id;assert.equal((await f.hr.send('GET',`/api/processes/documents/${file}`)).statusCode,404);assert.equal((await f.admin.send('GET',`/api/processes/documents/${file}`)).statusCode,404);assert.equal((await f.other.send('GET',`/api/processes/documents/${file}`)).statusCode,404);
 assert.equal((await f.doctor.send('GET',`/api/processes/documents/${file}`)).statusCode,200);assert.equal((await f.employee.send('GET',`/api/processes/documents/${file}`)).statusCode,200);
 assert.equal((await f.action(id,'document_status',f.hr,{document_status:'checked'})).statusCode,403);assert.equal((await f.action(id,'document_status',f.hr,{document_status:'received'})).statusCode,200);
 const notifications=(await f.hr.state()).notifications;assert.ok(!JSON.stringify(notifications).includes('Diagnóstico'));assert.ok(!JSON.stringify(notifications).includes('Assunto clínico'));
 assert.equal((await pool.query("SELECT count(*)::int n FROM audit_logs WHERE entity='process_document_access'")).rows[0].n,2);
 const pdf=await f.hr.send('GET',`/api/processes/${id}/pdf`);assert.equal(pdf.statusCode,200);assert.match(pdf.headers['content-type'] as string,/pdf/);
 const currentType=f.types.find((t:any)=>t.id===type);assert.equal((await f.admin.send('PUT' as any,`/api/processes/types/${type}`,{...currentType,confidentiality:'institutional'})).statusCode,400);
});
test('férias só debitam após aprovação e a alteração substitui o período original atomicamente',async()=>{
 const f=await administrativeFixture(),type=await f.configure('leave');await f.account(10);
 const id=await f.createProcess(type,{start_date:'2026-11-01',end_date:'2026-11-04'});await f.submit(id);assert.equal((await f.employee.send('GET','/api/processes/workspace')).json().accounts[0].remaining,10);
 assert.equal((await f.action(id,'advance')).statusCode,200);assert.equal((await f.employee.send('GET','/api/processes/workspace')).json().accounts[0].remaining,6);
 const change=await f.createProcess(await f.configure('leave_change'),{start_date:'2026-11-02',end_date:'2026-11-03',amendment_of:id});await f.submit(change);assert.equal((await f.employee.send('GET','/api/processes/workspace')).json().accounts[0].remaining,6);assert.equal((await f.action(change,'advance')).statusCode,200);
 assert.equal((await f.detail(id)).process.status,'cancelled');assert.equal((await f.employee.send('GET','/api/processes/workspace')).json().accounts[0].remaining,8);
 const csv=await f.hr.send('GET','/api/processes/export/leave');assert.equal(csv.statusCode,200);assert.ok(csv.body.includes('02/11/2026'));assert.equal((await f.other.send('GET','/api/processes/export/leave')).statusCode,403);
});
test('submissão direta de férias usa 22 dias úteis e debita apenas após aprovação',async()=>{
 const f=await administrativeFixture(),type=await f.configure('leave'),hrId=(await f.hr.state()).user.id;
 const id=await f.createProcess(type,{start_date:'2026-04-27',end_date:'2026-05-01',submit:true,entitlement:9999});
 const pending=await f.detail(id);assert.equal(pending.process.status,'submitted');assert.equal(pending.process.version,2);assert.deepEqual(pending.process.leave_days,{'2026':3});assert.deepEqual(pending.events.map((e:any)=>e.action).sort(),['created','submitted']);
 assert.equal((await pool.query('SELECT count(*)::int n FROM leave_accounts WHERE user_id=$1',[f.owner.id])).rows[0].n,0);assert.equal((await pool.query('SELECT count(*)::int n FROM leave_records')).rows[0].n,0);
 assert.equal((await f.action(id,'advance',f.employee)).statusCode,403);
 assert.equal((await f.action(id,'advance')).statusCode,200);
 const balance=(await f.employee.send('GET','/api/processes/workspace')).json().accounts.find((a:any)=>a.user_id===f.owner.id&&a.year===2026);
 assert.equal(balance.entitlement,22);assert.equal(balance.used,3);assert.equal(balance.remaining,19);assert.equal(balance.counting,'working');assert.deepEqual(balance.workdays,[1,2,3,4,5]);
 const auditRow=(await pool.query("SELECT actor_id,data FROM audit_logs WHERE action='initialize_balance' AND entity='process_leave_accounts' AND entity_id=$1",[f.owner.id])).rows[0];assert.equal(auditRow.actor_id,hrId);assert.equal(auditRow.data.source,'automatic_base');
 const next=await f.createProcess(type,{start_date:'2026-06-01',end_date:'2026-06-05',submit:true});assert.deepEqual((await f.detail(next)).process.leave_days,{'2026':4});assert.equal((await f.action(next,'advance')).statusCode,200);
 const latest=(await f.employee.send('GET','/api/processes/workspace')).json().accounts[0];assert.equal(latest.entitlement,22);assert.equal(latest.used,7);assert.equal(latest.remaining,15);assert.equal(latest.version,1);
});
test('base automática cria um saldo por ano apenas na aprovação de um período entre anos',async()=>{
 const f=await administrativeFixture(),type=await f.configure('leave');
 const id=await f.createProcess(type,{start_date:'2026-12-31',end_date:'2027-01-04',submit:true});assert.deepEqual((await f.detail(id)).process.leave_days,{'2026':1,'2027':1});
 assert.equal((await f.action(id,'advance')).statusCode,200);
 const balances=(await f.employee.send('GET','/api/processes/workspace')).json().accounts;assert.equal(balances.length,2);for(const balance of balances){assert.equal(balance.entitlement,22);assert.equal(balance.used,1);assert.equal(balance.remaining,21);}
});
test('primeiras aprovações concorrentes respeitam a base de 22 dias sem duplicar o saldo',async()=>{
 const f=await administrativeFixture(),type=await f.configure('leave'),ids=[];
 for(const [start_date,end_date] of [['2026-11-02','2026-11-17'],['2026-11-18','2026-12-03']])ids.push(await f.createProcess(type,{start_date,end_date,submit:true}));
 for(const id of ids)assert.deepEqual((await f.detail(id)).process.leave_days,{'2026':12});
 const responses=await Promise.all(ids.map(id=>f.action(id,'advance')));assert.deepEqual(responses.map(r=>r.statusCode).sort(),[200,409]);
 const balances=(await f.employee.send('GET','/api/processes/workspace')).json().accounts;assert.equal(balances.length,1);assert.equal(balances[0].remaining,10);assert.equal(balances[0].used,12);
});
test('submissão direta sem fluxo validado é revertida e rascunhos continuam disponíveis',async()=>{
 const f=await administrativeFixture(),type=await f.configure('leave','hr','');
 const response=await f.employee.send('POST','/api/processes',{type_id:type,subject:'Férias sem fluxo aprovado',start_date:'2026-11-02',end_date:'2026-11-06',submit:true});assert.equal(response.statusCode,409);
 assert.equal((await pool.query('SELECT count(*)::int n FROM administrative_processes')).rows[0].n,0);assert.equal((await pool.query('SELECT count(*)::int n FROM process_events')).rows[0].n,0);assert.equal((await pool.query('SELECT count(*)::int n FROM leave_accounts')).rows[0].n,0);
 const draft=await f.createProcess(type,{start_date:'2026-11-02',end_date:'2026-11-06'});assert.equal((await f.detail(draft)).process.status,'draft');
});
test('API e aprovação excluem feriados oficiais da Praia e preservam datas institucionais e débitos anteriores',async()=>{
 const f=await administrativeFixture(),type=await f.configure('leave');await f.account(20);
 const configured=await f.hr.send('PUT' as any,'/api/processes/leave-accounts',{user_id:f.owner.id,year:2026,entitlement:20,counting:'working',workdays:[1,2,3,4,5],reference:'Regra fictícia do ambiente isolado',version:1});assert.equal(configured.statusCode,200,configured.body);
 const first=await f.createProcess(type,{start_date:'2026-04-27',end_date:'2026-05-01'});assert.deepEqual((await f.detail(first)).process.leave_days,{'2026':3});await f.submit(first);assert.equal((await f.action(first,'advance')).statusCode,200);
 assert.equal((await f.employee.send('GET','/api/processes/workspace')).json().accounts[0].remaining,17);
 assert.equal((await pool.query('SELECT count(*)::int n FROM leave_holidays')).rows[0].n,0,'O cálculo oficial não insere ou substitui dados manuais.');
 for(const [date,name] of [['2026-04-29','Comemoração institucional coincidente'],['2026-05-20','Data adicional fictícia confirmada']])assert.equal((await f.hr.send('PUT' as any,'/api/processes/holidays',{date,name})).statusCode,200);
 const second=await f.createProcess(type,{start_date:'2026-05-18',end_date:'2026-05-22'});assert.deepEqual((await f.detail(second)).process.leave_days,{'2026':3});await f.submit(second);assert.equal((await f.action(second,'advance')).statusCode,200);
 assert.deepEqual((await f.detail(first)).process.leave_days,{'2026':3});assert.equal((await f.employee.send('GET','/api/processes/workspace')).json().accounts[0].remaining,14);
 const friday=await f.createProcess(type,{start_date:'2026-04-02',end_date:'2026-04-06'});assert.deepEqual((await f.detail(friday)).process.leave_days,{'2026':2});
});
test('pedido de férias percorre Coordenador, Diretor de Serviço, RH e Presidente antes de debitar o saldo',async()=>{
 const f=await administrativeFixture(),type=f.types.find((t:any)=>t.key==='leave');assert.ok(type);
 const workflow=[{label:'Autorização do Coordenador de Serviço',role:'manager',department_id:null},{label:'Autorização do Diretor de Serviço',role:'service_director',department_id:null},{label:'Validação dos Recursos Humanos',role:'hr',department_id:null},{label:'Autorização do Presidente',role:'authority',department_id:null}];
 if(type.version===2)assert.deepEqual(type.workflow.map((s:any)=>s.role),['manager','service_director','hr','authority']);
 else {assert.ok(type.version>2,'A migração deve aplicar o fluxo inicial de férias antes de qualquer personalização.');const configured=await f.admin.send('PUT' as any,`/api/processes/types/${type.id}`,{name:type.name,group:type.group,confidentiality:type.confidentiality,workflow,validation_reference:type.validation_reference||'Fluxo institucional de teste',active:type.active,retention_days:type.retention_days});assert.equal(configured.statusCode,200,configured.body);}
 await f.account(10);
 await f.grant(f.other,'manager',type.id,f.owner.department_id);await f.grant(f.doctor,'service_director',type.id,f.owner.department_id);await f.grant(f.doctor,'authority',type.id);
 const id=await f.createProcess(type.id,{start_date:'2026-12-01',end_date:'2026-12-03'});await f.submit(id);
 assert.equal((await f.employee.send('GET','/api/processes/workspace')).json().accounts[0].remaining,10);
 assert.equal((await f.action(id,'advance',f.doctor)).statusCode,403);
 assert.equal((await f.action(id,'advance',f.other)).statusCode,200);
 assert.equal((await f.action(id,'advance',f.other)).statusCode,403);
 assert.equal((await f.action(id,'advance',f.doctor)).statusCode,200);
 assert.equal((await f.action(id,'advance',f.hr)).statusCode,200);
 assert.equal((await f.employee.send('GET','/api/processes/workspace')).json().accounts[0].remaining,10);
 assert.equal((await f.action(id,'advance',f.doctor)).statusCode,200);
 assert.equal((await f.employee.send('GET','/api/processes/workspace')).json().accounts[0].remaining,7);
});
test('aprovações concorrentes de férias não excedem saldo nem aprovam períodos sobrepostos',async()=>{
 const f=await administrativeFixture(),type=await f.configure('leave');await f.account(4);
 const ids=[await f.createProcess(type,{start_date:'2026-11-01',end_date:'2026-11-03'}),await f.createProcess(type,{start_date:'2026-11-02',end_date:'2026-11-04'})];for(const id of ids)await f.submit(id);
 const responses=await Promise.all(ids.map(id=>f.action(id,'advance')));assert.deepEqual(responses.map(r=>r.statusCode).sort(),[200,409]);assert.equal((await f.employee.send('GET','/api/processes/workspace')).json().accounts[0].remaining,1);
});
test('ausência médica segue conferência administrativa sem consumir férias',async()=>{
 const f=await administrativeFixture();await f.account(12);const id=await f.createProcess(await f.configure('sick_notice'),{start_date:'2026-10-01',end_date:'2026-10-10'});await f.submit(id);assert.equal((await f.action(id,'advance')).statusCode,200);assert.equal((await f.employee.send('GET','/api/processes/workspace')).json().accounts[0].remaining,12);
});
test('departamento autorizado anexa documentos clínicos na etapa atribuída sem acesso ao assunto reservado',async()=>{
 const f=await administrativeFixture(),type=await f.configure('medical_certificate','protocol'),current=f.types.find((t:any)=>t.id===type);
 const workflow=[
  {label:'Receção pela Secretaria',role:'protocol',department_id:null},
  {label:'Parecer do Coordenador',role:'manager',department_id:null},
  {label:'Tratamento técnico e junção pelo departamento',role:'process_staff',department_id:f.owner.department_id},
  {label:'Validação da Direção de RH',role:'hr_director',department_id:null},
  {label:'Autorização do Conselho',role:'authority',department_id:null}
 ];
 const configured=await f.admin.send('PUT' as any,`/api/processes/types/${type}`,{...current,workflow,validation_reference:'Fluxo institucional de teste'});assert.equal(configured.statusCode,200,configured.body);
 await f.grant(f.hr,'protocol',type);await f.grant(f.hr,'manager',type);await f.grant(f.hr,'authority',type);await f.grant(f.hr,'hr_director',type);await f.grant(f.other,'process_staff',type,f.owner.department_id);
 const id=await f.createProcess(type,{subject:'Assunto clínico confidencial',description:'Informação clínica reservada',start_date:'2026-10-01',end_date:'2026-10-02'});await f.submit(id);
 assert.equal((await f.action(id,'advance',f.hr)).statusCode,200);
 assert.equal((await f.action(id,'advance',f.hr)).statusCode,200);
 const departmentDetail=await f.detail(id,f.other);assert.equal(departmentDetail.process.can_private_content,false);assert.equal(departmentDetail.process.can_upload_documents,true);
 const uploaded=await processUpload(f.other,id,'%PDF-1.4\nAtestado reservado',true);assert.equal(uploaded.statusCode,200);
 const doc=(await f.detail(id,f.other)).documents[0];assert.equal(doc.can_download,true);
 assert.equal((await f.other.send('GET',`/api/processes/documents/${doc.id}`)).statusCode,200);
 assert.equal((await f.action(id,'advance',f.other)).statusCode,200);
 assert.equal((await f.action(id,'advance',f.hr)).statusCode,200);
 assert.equal((await f.action(id,'advance',f.hr)).statusCode,200);
 assert.equal((await f.detail(id,f.hr)).process.status,'approved');
});
test('utilizador não pode criar pedido em nome de outra pessoa',async()=>{
 const f=await administrativeFixture(),type=await f.configure('absence');
 const response=await f.hr.send('POST','/api/processes',{type_id:type,subject:'Justificação administrativa',description:'Teste de titularidade',applicant_id:f.owner.id,start_date:'2026-10-01',end_date:'2026-10-02'});
 assert.equal(response.statusCode,403,response.body);
 assert.match(response.body,/próprio nome/);
});
test('permissões de processo respeitam tipo, departamento, revogação e prazo de auditoria',async()=>{
 const f=await administrativeFixture(),type=await f.configure('general');const r=await f.admin.send('POST','/api/processes/grants',{user_id:(await f.other.state()).user.id,role:'auditor',justification:'Auditoria autorizada de teste'});assert.equal(r.statusCode,400);
 const otherDept=(await f.admin.state()).departments.find((d:any)=>d.id!==f.owner.department_id);await f.grant(f.other,'manager',type,otherDept.id);const id=await f.createProcess(type);await f.submit(id);assert.equal((await f.other.send('GET',`/api/processes/${id}`)).statusCode,404);
 const g=(await f.admin.send('GET','/api/processes/workspace')).json().grants.find((g:any)=>g.role==='hr');assert.equal((await f.admin.send('DELETE',`/api/processes/grants/${g.id}`)).statusCode,200);assert.equal((await f.action(id,'advance')).statusCode,404);
});
const expectedProcessGrant=(g:any)=>({user_id:g.user_id,role:g.role,type_id:g.type_id,department_id:g.department_id,justification:g.justification,expires_at:g.expires_at});
test('administrador edita funções de processos com auditoria e efeito imediato no âmbito',async()=>{
 const f=await administrativeFixture(),type=await f.configure('general'),id=await f.createProcess(type);await f.submit(id);
 const old=(await f.admin.send('GET','/api/processes/workspace')).json().grants.find((g:any)=>g.role==='hr');
 const otherDept=(await f.admin.state()).departments.find((d:any)=>d.id!==f.owner.department_id);
 const body={...expectedProcessGrant(old),role:'protocol',type_id:type,department_id:otherDept.id,justification:'Receção de expediente limitada ao serviço designado',expires_at:'2099-01-10T13:45:00.000Z',expected:expectedProcessGrant(old)};
 assert.equal((await f.hr.send('PATCH',`/api/processes/grants/${old.id}`,body)).statusCode,403);
 const response=await f.admin.send('PATCH',`/api/processes/grants/${old.id}`,body);assert.equal(response.statusCode,200,response.body);
 const current=(await f.admin.send('GET','/api/processes/workspace')).json().grants.find((g:any)=>g.id===old.id);
 assert.equal(current.role,'protocol');assert.equal(current.department_id,otherDept.id);assert.equal(current.type_id,type);assert.equal(current.expires_at,body.expires_at);assert.equal(current.justification,body.justification);
 assert.equal((await f.hr.send('GET',`/api/processes/${id}`)).statusCode,404);
 assert.equal((await f.admin.send('PATCH',`/api/processes/grants/${old.id}`,body)).statusCode,409);
 const audit=(await pool.query("SELECT * FROM audit_logs WHERE entity='process_grants' AND action='update' ORDER BY id DESC LIMIT 1")).rows[0];
 assert.equal(audit.data.grant_id,old.id);assert.equal(audit.data.before.role,'hr');assert.equal(audit.data.after.role,'protocol');
});
test('edição de funções impede duplicações, transferência de conta, auditoria sem prazo e gravações simultâneas',async()=>{
 const f=await administrativeFixture(),old=(await f.admin.send('GET','/api/processes/workspace')).json().grants.find((g:any)=>g.role==='hr');
 const body={...expectedProcessGrant(old),justification:'Responsabilidade administrativa revista',expected:expectedProcessGrant(old)};
 assert.equal((await f.admin.send('PATCH',`/api/processes/grants/${old.id}`,{...body,role:'auditor',expires_at:null})).statusCode,400);
 assert.equal((await f.admin.send('PATCH',`/api/processes/grants/${old.id}`,{...body,role:'auditor',expires_at:'2020-01-01T00:00:00.000Z'})).statusCode,400);
 assert.equal((await f.admin.send('PATCH',`/api/processes/grants/${old.id}`,{...body,user_id:f.owner.id})).statusCode,400);
 await f.grant(f.hr,'protocol');
 assert.equal((await f.admin.send('PATCH',`/api/processes/grants/${old.id}`,{...body,role:'protocol'})).statusCode,409);
 const results=await Promise.all(['service_director','process_staff'].map(role=>f.admin.send('PATCH',`/api/processes/grants/${old.id}`,{...body,role})));
 assert.deepEqual(results.map(r=>r.statusCode).sort(),[200,409]);
 assert.equal((await pool.query('SELECT count(*)::integer n FROM process_grants WHERE user_id=$1',[old.user_id])).rows[0].n,2);
});
test('retirar a função clínica por edição bloqueia o descarregamento do atestado',async()=>{
 const f=await administrativeFixture(),type=await f.configure('medical_certificate'),id=await f.createProcess(type,{start_date:'2026-10-01',end_date:'2026-10-02'});
 assert.equal((await processUpload(f.employee,id)).statusCode,200);await f.submit(id);
 const detail=await f.detail(id,f.doctor),url=`/api/processes/documents/${detail.documents[0].id}`;
 assert.equal((await f.doctor.send('GET',url)).statusCode,200);
 const old=(await f.admin.send('GET','/api/processes/workspace')).json().grants.find((g:any)=>g.role==='medical');
 const response=await f.admin.send('PATCH',`/api/processes/grants/${old.id}`,{...expectedProcessGrant(old),role:'hr',justification:'Acesso clínico retirado; mantém apenas acompanhamento administrativo',expected:expectedProcessGrant(old)});
 assert.equal(response.statusCode,200,response.body);assert.equal((await f.doctor.send('GET',url)).statusCode,404);
});
test('mesma versão de um processo só aceita uma decisão e protege o histórico concluído',async()=>{
 const f=await administrativeFixture(),id=await f.createProcess(await f.configure('general'));await f.submit(id);const d=await f.detail(id,f.hr),body={action:'advance',note:'Decisão fundamentada',version:d.process.version};const rr=await Promise.all([f.hr.send('POST',`/api/processes/${id}/action`,body),f.hr.send('POST',`/api/processes/${id}/action`,body)]);assert.deepEqual(rr.map(r=>r.statusCode).sort(),[200,409]);assert.equal((await processUpload(f.employee,id)).statusCode,403);assert.equal((await f.action(id,'archive')).statusCode,200);assert.equal((await f.action(id,'purge')).statusCode,403);
});

test('requisições percorrem etapas, exigem referências e impedem alterações após conclusão',async()=>{
 const f=await administrativeFixture(),hrId=(await f.hr.state()).user.id;
 for(const role of ['department_manager','administrative','finance','authorizer','procurement','receiver']){const r=await f.admin.send('POST','/api/procurement/grants',{justification:'Atribuição funcional autorizada no ensaio',user_id:hrId,role,department_id:role==='department_manager'?f.owner.department_id:null});assert.equal(r.statusCode,200,r.body);}
 const draft={request_type:'goods',title:'Necessidade de teste',justification:'Análises institucionais',items:[{description:'Luvas de teste',quantity:2,unit:'caixa'}]};
 let r=await f.employee.send('POST','/api/procurement/requisitions',draft);assert.equal(r.statusCode,200,r.body);const id=r.json().id;
 assert.equal((await f.admin.send('GET',`/api/procurement/requisitions/${id}`)).statusCode,404);assert.equal((await f.other.send('GET',`/api/procurement/requisitions/${id}`)).statusCode,404);assert.equal((await f.admin.send('GET','/api/procurement/workspace')).json().requisitions.length,0);
 r=await f.employee.send('POST',`/api/procurement/requisitions/${id}/submit`,{version:1});assert.equal(r.statusCode,200,r.body);
 const req=async()=>(await f.hr.send('GET',`/api/procurement/requisitions/${id}`)).json().requisition;
 const transition=async(decision='advance')=>f.hr.send('POST',`/api/procurement/requisitions/${id}/transition`,{version:(await req()).version,decision,note:'Etapa fundamentada de teste'});
 assert.equal((await transition('return')).statusCode,200);assert.equal((await transition()).statusCode,403);const own=(await f.employee.send('GET',`/api/procurement/requisitions/${id}`)).json().requisition;assert.equal((await f.employee.send('POST',`/api/procurement/requisitions/${id}/submit`,{version:own.version})).statusCode,200);
 assert.equal((await transition()).statusCode,200);assert.equal((await transition()).statusCode,409);
 assert.equal((await f.hr.send('POST',`/api/procurement/requisitions/${id}/stock-check`,{version:(await req()).version,status:'unavailable',note:'Verificação no inventário de teste'})).statusCode,200);assert.equal((await transition()).statusCode,200);
 for(const field of ['budget_reference','authorization_reference']){assert.equal((await transition()).statusCode,409);assert.equal((await f.hr.send('POST',`/api/procurement/requisitions/${id}/record`,{field,value:'Referência de teste',version:(await req()).version})).statusCode,200);assert.equal((await transition()).statusCode,200);}
 assert.equal((await req()).status,'authorized');assert.equal((await transition()).statusCode,200);
 for(const field of ['procurement_reference','reception_note']){assert.equal((await transition()).statusCode,409);assert.equal((await f.hr.send('POST',`/api/procurement/requisitions/${id}/record`,{field,value:'Registo institucional de teste',version:(await req()).version})).statusCode,200);assert.equal((await transition()).statusCode,200);}
 assert.equal((await req()).status,'completed');assert.equal((await f.hr.send('POST',`/api/procurement/requisitions/${id}/record`,{field:'budget_reference',value:'Alteração tardia',version:(await req()).version})).statusCode,409);assert.equal((await f.employee.send('GET',`/api/procurement/requisitions/${id}/pdf`)).statusCode,200);
});

test('perfis de integração persistem por conta e mudanças revogam sessões sem conceder administração geral',async()=>{
 const admin=await new Browser().login(),state=await admin.state(),ana=state.users.find((u:any)=>u.email==='ana@insp.test');
 const change=(integration_role?:string)=>admin.send('PATCH',`/api/users/${ana.id}`,{name:ana.name,email:ana.email,department_id:ana.department_id,roles:['employee'],active:true,modules:[...new Set([...ana.modules,'patrimonio','suporte'])],...(integration_role?{integration_role}:{})});
 assert.equal((await change('viewer')).statusCode,200);
 const employee=await new Browser().login('ana');assert.equal((await employee.state()).user.integration_role,'viewer');assert.equal((await employee.send('GET','/api/integrations')).json().canOpenPlatforms,false);
 assert.equal((await change('it_admin')).statusCode,200);assert.equal((await employee.send('GET','/api/integrations')).statusCode,401);
 await employee.login('ana');assert.deepEqual((await employee.state()).user.roles,['employee']);assert.equal((await employee.send('GET','/api/integrations')).json().canOpenPlatforms,true);
 assert.equal((await change()).statusCode,200);await employee.login('ana');assert.equal((await employee.state()).user.integration_role,'it_admin');
 assert.equal((await change('user')).statusCode,200);assert.equal((await employee.send('GET','/api/integrations')).statusCode,401);await employee.login('ana');assert.equal((await employee.send('GET','/api/integrations')).json().canOpenPlatforms,false);
});

test('áreas institucionais reutilizam unidades e a inicialização é idempotente e auditada',async()=>{
 const admin=await new Browser().login();
 assert.equal((await admin.send('POST','/api/institutional/initialize',{})).statusCode,200);
 const first=(await admin.send('GET','/api/institutional/configuration')).json();
 assert.equal(first.workspaces.length,12);
 const observatory=first.units.find((u:any)=>u.name==='Observatório Nacional de Saúde');
 assert.equal(first.units.find((u:any)=>u.id===observatory.parent_id).name,'Serviço de Vigilância em Saúde');
 const cooperation=first.units.find((u:any)=>u.name==='Gabinete de Cooperação e Desenvolvimento Institucional');
 assert.equal(cooperation.kind,'office');
 await pool.query("UPDATE task_units SET name='Gabinete de Cooperação (designação validada)' WHERE id=$1",[cooperation.id]);
 assert.equal((await admin.send('POST','/api/institutional/initialize',{})).statusCode,200);
 const next=(await admin.send('GET','/api/institutional/configuration')).json();
 assert.equal(next.units.length,first.units.length);
 assert.equal(next.memberships.length,0);
 assert.equal((await admin.send('GET','/api/institutional/workspaces/conselho')).statusCode,404);
 assert.ok((await pool.query("SELECT 1 FROM audit_logs WHERE entity='institutional_workspaces' AND action='initialize'")).rowCount);
});

test('áreas institucionais gerem registos específicos com vínculo em vigor e auditoria',async()=>{
 const admin=await new Browser().login(),employee=await new Browser().login('ana'),anonymous=new Browser();
 await admin.send('POST','/api/institutional/initialize',{});
 const config=(await admin.send('GET','/api/institutional/configuration')).json();
 const laboratorios=config.workspaces.find((w:any)=>w.code==='laboratorios');
 const user=(await employee.state()).user,today=(await pool.query('SELECT CURRENT_DATE today')).rows[0].today;
 assert.equal((await anonymous.send('GET','/api/institutional/workspaces/laboratorios/records')).statusCode,401);
 assert.equal((await employee.send('GET','/api/institutional/workspaces/laboratorios/records')).statusCode,404);
 assert.equal((await admin.send('POST','/api/institutional/memberships',{user_id:user.id,unit_id:laboratorios.unit_id,responsibility:'Colaborador do laboratório',justification:'Vínculo de ensaio para registos institucionais',valid_from:today,valid_until:null})).statusCode,200);
 assert.equal((await employee.send('POST','/api/institutional/workspaces/laboratorios/records',{record_type:'tipo inexistente',title:'Registo inválido'})).statusCode,400);
 const created=await employee.send('POST','/api/institutional/workspaces/laboratorios/records',{record_type:'equipamento',title:'Analisador hematológico',description:'Equipamento do ensaio laboratorial',status:'active',responsible_id:user.id,unit_id:laboratorios.unit_id,start_date:today,end_date:null,metadata:{serie:'LAB-TEST-028'}});
 assert.equal(created.statusCode,200,created.body);
 const id=created.json().id;
 const records=await employee.send('GET','/api/institutional/workspaces/laboratorios/records');
 assert.equal(records.statusCode,200);assert.equal(records.json().records.length,1);
 assert.equal(records.json().total,1);
 assert.equal(records.json().page,1);
 assert.equal(records.json().pageSize,12);
 assert.equal(records.json().pageCount,1);
 assert.equal((await employee.send('GET','/api/institutional/workspaces/laboratorios/records?page=999&pageSize=24')).json().page,1);
 assert.equal((await employee.send('GET','/api/institutional/workspaces/laboratorios/records?pageSize=100')).statusCode,400);
 assert.equal(records.json().records[0].metadata.serie,'LAB-TEST-028');
 assert.equal((await employee.send('GET','/api/institutional/workspaces/laboratorios/records?status=active&q=Analisador')).json().records.length,1);
 assert.equal((await employee.send('GET','/api/institutional/workspaces/laboratorios/records?status=completed&q=Analisador')).json().records.length,0);
 const csv=await employee.send('GET','/api/institutional/workspaces/laboratorios/records/export?format=csv&type=equipamento&status=active&q=Analisador');
 assert.equal(csv.statusCode,200,csv.body);
 assert.match(String(csv.headers['content-type']),/^text\/csv/);
 assert.match(csv.body,/Analisador hematológico/);
 const exported=await employee.send('GET','/api/institutional/workspaces/laboratorios/records/export?format=json&type=equipamento');
 assert.equal(exported.statusCode,200,exported.body);
 assert.equal(exported.json().records.length,1);
 assert.equal(exported.json().records[0].title,'Analisador hematológico');
 assert.equal(exported.json().total,1);
 assert.equal(exported.json().returned,1);
 assert.equal(exported.json().truncated,false);
 assert.equal(exported.json().limit,5000);
 const limited=await employee.send('GET','/api/institutional/workspaces/laboratorios/records/export?format=json&limit=1');
 assert.equal(limited.statusCode,200,limited.body);
 assert.equal(limited.json().returned,1);
 assert.equal(limited.headers['x-export-limit'],'1');
 assert.equal((await employee.send('PATCH',`/api/institutional/workspaces/laboratorios/records/${id}`,{status:'completed',expected_version:1})).statusCode,200);
 assert.equal((await employee.send('DELETE',`/api/institutional/workspaces/laboratorios/records/${id}`,{expected_version:2})).statusCode,200);
 assert.equal((await employee.send('GET','/api/institutional/workspaces/laboratorios/records')).json().records.length,0);
 assert.ok((await pool.query("SELECT 1 FROM audit_logs WHERE entity='institutional_area_records' AND entity_id=$1",[id])).rowCount);
});

test('revisão técnica de privilégios é administrativa e não altera poderes existentes',async()=>{
 const admin=await new Browser().login(),employee=await new Browser().login('ana'),anonymous=new Browser();
 for(const suffix of ['', '?download=1']){
  assert.equal((await anonymous.send('GET','/api/institutional/privilege-review'+suffix)).statusCode,401);
  assert.equal((await employee.send('GET','/api/institutional/privilege-review'+suffix)).statusCode,403);
 }
 const snapshot=async()=>JSON.stringify((await pool.query(`SELECT
  (SELECT jsonb_agg(to_jsonb(u) ORDER BY id) FROM users u) users,
  (SELECT jsonb_agg(to_jsonb(r) ORDER BY r.user_id,r.role) FROM user_roles r) roles,
  (SELECT jsonb_agg(to_jsonb(g) ORDER BY id) FROM task_grants g) task_grants,
  (SELECT jsonb_agg(to_jsonb(g) ORDER BY id) FROM procurement_grants g) procurement_grants,
  (SELECT jsonb_agg(to_jsonb(g) ORDER BY id) FROM process_grants g) process_grants,
  (SELECT jsonb_agg(to_jsonb(m) ORDER BY id) FROM institutional_memberships m) memberships`)).rows);
 const before=await snapshot();
 const response=await admin.send('GET','/api/institutional/privilege-review');
 assert.equal(response.statusCode,200,response.body);
 assert.ok(response.json().accounts.length>=1);
 assert.ok(response.json().summary.admins>=1);
 assert.ok(response.json().accounts.every((account:any)=>Array.isArray(account.risks)&&Array.isArray(account.modules)));
 const exported=await admin.send('GET','/api/institutional/privilege-review?download=1');
 assert.equal(exported.statusCode,200);
 assert.match(String(exported.headers['content-disposition']),/^attachment; filename="revisao-permissoes-\d{4}-\d{2}-\d{2}\.json"$/);
 assert.equal(await snapshot(),before);
});

test('revisão institucional é administrativa, exportável e não altera o cadastro ou permissões',async()=>{
 const admin=await new Browser().login(),employee=await new Browser().login('ana'),anonymous=new Browser();
 for(const suffix of ['', '?download=1']){
  assert.equal((await anonymous.send('GET','/api/institutional/review'+suffix)).statusCode,401);
  assert.equal((await employee.send('GET','/api/institutional/review'+suffix)).statusCode,403);
 }
 const snapshot=async()=>JSON.stringify((await pool.query(`SELECT
  (SELECT jsonb_agg(to_jsonb(u) ORDER BY id) FROM task_units u) units,
  (SELECT jsonb_agg(to_jsonb(w) ORDER BY code) FROM institutional_workspaces w) areas,
  (SELECT jsonb_agg(to_jsonb(m) ORDER BY id) FROM institutional_memberships m) members,
  (SELECT jsonb_agg(to_jsonb(g) ORDER BY id) FROM task_grants g) grants,
  (SELECT count(*) FROM audit_logs) audits`)).rows);
 const before=await snapshot(),response=await admin.send('GET','/api/institutional/review');
 assert.equal(response.statusCode,200,response.body);
 const report=response.json();assert.equal(report.areas.length,12);assert.ok(report.areas.every((a:any)=>a.status==='missing'&&a.members===0));
 assert.equal(report.findings.filter((f:any)=>f.code==='area_missing').length,12);
 assert.equal(report.today,(await pool.query('SELECT CURRENT_DATE today')).rows[0].today);
 const exported=await admin.send('GET','/api/institutional/review?download=1');assert.equal(exported.statusCode,200);
 assert.match(String(exported.headers['content-disposition']),/^attachment; filename="revisao-institucional-\d{4}-\d{2}-\d{2}\.json"$/);
 assert.deepEqual(exported.json().units,report.units);
 assert.equal((await admin.send('GET','/api/institutional/review?download=other')).statusCode,400);
 assert.equal(await snapshot(),before);
});

test('revisão não concede consulta global de tarefas nem indicadores de módulos não autorizados',async()=>{
 const admin=await new Browser().login(),employee=await new Browser().login('ana');
 const actor=(await admin.state()).user,owner=(await employee.state()).user;
 const unit=(await pool.query('SELECT id FROM task_units ORDER BY id LIMIT 1')).rows[0].id;
 await pool.query("INSERT INTO task_grants(user_id,role,unit_id) VALUES($1,'unit_manager',$2)",[owner.id,unit]);
 const task=(await pool.query("INSERT INTO tasks(title,unit_id,created_by,assignee_id,priority,due_date) VALUES('Tarefa reservada do ensaio',$1,$2,$2,'medium',CURRENT_DATE+1) RETURNING id",[unit,owner.id])).rows[0].id;
 let report=(await admin.send('GET','/api/institutional/review')).json();
 assert.equal(report.units.find((u:any)=>u.id===unit).open_tasks,0);
 assert.ok(report.units.find((u:any)=>u.id===unit).task_grants>=1);
 await pool.query('UPDATE tasks SET supervisor_id=$1 WHERE id=$2',[actor.id,task]);
 report=(await admin.send('GET','/api/institutional/review')).json();assert.equal(report.units.find((u:any)=>u.id===unit).open_tasks,1);
 await pool.query("UPDATE users SET modules=array_remove(modules,'tasks') WHERE id=$1",[actor.id]);
 const exported=await admin.send('GET','/api/institutional/review?download=1');assert.equal(exported.statusCode,200);
 assert.ok(exported.json().units.every((u:any)=>u.open_tasks===null&&u.task_grants===null));
 assert.equal((await pool.query('SELECT supervisor_id FROM tasks WHERE id=$1',[task])).rows[0].supervisor_id,actor.id);
});

test('revisão institucional conta pessoas únicas e respeita os mesmos limites de área da autorização',async()=>{
 const admin=await new Browser().login(),employee=await new Browser().login('ana');await admin.send('POST','/api/institutional/initialize',{});
 const config=(await admin.send('GET','/api/institutional/configuration')).json(),owner=(await employee.state()).user;
 const dates=(await pool.query('SELECT CURRENT_DATE today,CURRENT_DATE+1 tomorrow,CURRENT_DATE-1 yesterday')).rows[0];
 const area=(code:string)=>config.workspaces.find((w:any)=>w.code===code);
 const add=async(unit:number,from=dates.today,until:string|null=null)=>{
  const response=await admin.send('POST','/api/institutional/memberships',{user_id:owner.id,unit_id:unit,responsibility:'Colaborador para revisão',justification:'Atribuição de teste para reconciliação institucional',valid_from:from,valid_until:until});assert.equal(response.statusCode,200,response.body);
 };
 await add(area('conselho').unit_id);await add(area('laboratorios').unit_id,dates.today,dates.today);await add(area('laboratorios').unit_id);
 await add(area('saf').unit_id,dates.tomorrow);await add(area('cooperacao').unit_id,dates.yesterday,dates.yesterday);
 let report=(await admin.send('GET','/api/institutional/review')).json();
 const visible=(await employee.send('GET','/api/institutional/workspaces')).json().map((w:any)=>w.code).sort();
 assert.deepEqual(report.areas.filter((a:any)=>a.members>0).map((a:any)=>a.code).sort(),visible);
 assert.equal(report.areas.find((a:any)=>a.code==='laboratorios').members,1);
 assert.equal(report.memberships.filter((m:any)=>m.state==='active').length,3);
 assert.equal(report.memberships.find((m:any)=>m.unit_id===area('saf').unit_id).state,'scheduled');
 assert.equal(report.memberships.find((m:any)=>m.unit_id===area('cooperacao').unit_id).state,'expired');
 await pool.query('UPDATE task_units SET active=false WHERE id=$1',[area('conselho').unit_id]);
 report=(await admin.send('GET','/api/institutional/review')).json();
 for(const a of report.areas)assert.equal(a.members,0);
 assert.equal(report.memberships.filter((m:any)=>m.state==='unavailable').length,3);
 assert.deepEqual((await employee.send('GET','/api/institutional/workspaces')).json(),[]);
});

test('revisão distingue suspensão de conta, revogação e enquadramentos a reconciliar',async()=>{
 const admin=await new Browser().login(),employee=await new Browser().login('ana');await admin.send('POST','/api/institutional/initialize',{});
 const user=(await employee.state()).user,today=(await pool.query('SELECT CURRENT_DATE today')).rows[0].today;
 const root=(await pool.query("INSERT INTO task_units(name) VALUES('Unidade isolada de revisão') RETURNING id")).rows[0].id;
 const duplicate=(await pool.query("INSERT INTO task_units(name,parent_id) VALUES('Unidade isolada de revisão',$1) RETURNING id",[root])).rows[0].id;
 for(const id of [root,duplicate])assert.equal((await admin.send('POST','/api/institutional/memberships',{user_id:user.id,unit_id:id,responsibility:'Vínculo de revisão',justification:'Registo de teste sem atribuição de competência',valid_from:today,valid_until:null})).statusCode,200);
 let report=(await admin.send('GET','/api/institutional/review')).json();
 assert.ok(report.findings.some((f:any)=>f.code==='unit_without_department'&&f.unit_id===root));
 assert.ok(report.findings.some((f:any)=>f.code==='unit_outside_area'&&f.unit_id===root));
 assert.equal(report.findings.filter((f:any)=>f.code==='duplicate_name'&&[root,duplicate].includes(f.unit_id)).length,2);
 assert.equal(report.memberships.filter((m:any)=>m.state==='active'&&m.area_codes.length===0).length,2);
 const id=report.memberships.find((m:any)=>m.unit_id===root).id;
 assert.equal((await admin.send('POST',`/api/institutional/memberships/${id}/revoke`,{reason:'Revogação de teste para revisão administrativa'})).statusCode,200);
 await pool.query('UPDATE users SET active=false WHERE id=$1',[user.id]);
 report=(await admin.send('GET','/api/institutional/review')).json();
 assert.equal(report.memberships.find((m:any)=>m.id===id).state,'revoked');
 const suspended=report.memberships.find((m:any)=>m.unit_id===duplicate);assert.equal(suspended.state,'unavailable');assert.match(suspended.reason,/conta está inativa/);
});

test('vínculos múltiplos não ampliam permissões de módulo, nem acesso reservado ou de outras áreas',async()=>{
 const admin=await new Browser().login(),employee=await new Browser().login('ana');
 assert.equal((await employee.send('GET','/api/institutional/configuration')).statusCode,403);
 assert.equal((await employee.send('POST','/api/institutional/initialize',{})).statusCode,403);
 await admin.send('POST','/api/institutional/initialize',{});
 const config=(await admin.send('GET','/api/institutional/configuration')).json();
 const user=(await employee.state()).user,modules=[...user.modules];
 const today=(await pool.query('SELECT CURRENT_DATE date')).rows[0].date;
 for(const code of ['laboratorios','cooperacao']){
  const w=config.workspaces.find((w:any)=>w.code===code);
  const r=await admin.send('POST','/api/institutional/memberships',{user_id:user.id,unit_id:w.unit_id,responsibility:'Colaborador institucional',justification:'Atribuição de teste autorizada',valid_from:today,valid_until:null});
  assert.equal(r.statusCode,200,r.body);
 }
 const areas=(await employee.send('GET','/api/institutional/workspaces')).json();
 assert.deepEqual(areas.map((w:any)=>w.code).sort(),['cooperacao','laboratorios']);
 assert.deepEqual((await employee.state()).user.modules,modules);
 assert.equal((await employee.send('GET','/api/institutional/workspaces/saf')).statusCode,404);
 const panel=await employee.send('GET','/api/institutional/workspaces/laboratorios');
 assert.equal(panel.statusCode,200,panel.body);assert.deepEqual(panel.json().counts,{tasks:0,requisitions:0,stocks:0,processes:0,transport:0,records:0,active_records:0,scheduled_records:0,completed_records:0});
 assert.equal(panel.json().workspace.modules.includes('stocks'),false);
 assert.equal((await employee.send('GET','/api/stocks/workspace')).statusCode,403);
 assert.equal((await employee.send('GET','/api/processes/workspace')).statusCode,403);
});

test('Conselho Diretivo não herda áreas subordinadas e vínculos revogados deixam de autorizar chamadas diretas',async()=>{
 const admin=await new Browser().login(),employee=await new Browser().login('ana');await admin.send('POST','/api/institutional/initialize',{});
 const config=(await admin.send('GET','/api/institutional/configuration')).json(),user=(await employee.state()).user;
 const dates=(await pool.query('SELECT CURRENT_DATE today,CURRENT_DATE-2 past,CURRENT_DATE-1 yesterday,CURRENT_DATE+2 future')).rows[0];
 for(const [code,from,to] of [['conselho',dates.today,null],['saf',dates.past,dates.yesterday],['laboratorios',dates.future,null]]){
  const w=config.workspaces.find((w:any)=>w.code===code);
  const r=await admin.send('POST','/api/institutional/memberships',{user_id:user.id,unit_id:w.unit_id,responsibility:'Membro institucional',justification:'Atribuição com vigência de teste',valid_from:from,valid_until:to});assert.equal(r.statusCode,200,r.body);
 }
 assert.deepEqual((await employee.send('GET','/api/institutional/workspaces')).json().map((w:any)=>w.code),['conselho']);
 const memberships=(await admin.send('GET','/api/institutional/configuration')).json().memberships;
 const id=memberships.find((m:any)=>m.unit_id===config.workspaces.find((w:any)=>w.code==='conselho').unit_id).id;
 assert.equal((await employee.send('POST',`/api/institutional/memberships/${id}/revoke`,{})).statusCode,403);
 assert.equal((await admin.send('POST',`/api/institutional/memberships/${id}/revoke`,{})).statusCode,400);
 assert.equal((await admin.send('POST',`/api/institutional/memberships/${id}/revoke`,{reason:'Fim da atribuição institucional no ensaio'})).statusCode,200);
 const revoked=(await pool.query('SELECT revoked_by,revocation_reason FROM institutional_memberships WHERE id=$1',[id])).rows[0];assert.ok(revoked.revoked_by);assert.equal(revoked.revocation_reason,'Fim da atribuição institucional no ensaio');
 assert.equal((await employee.send('GET','/api/institutional/workspaces/conselho')).statusCode,404);
 assert.equal((await pool.query('SELECT revoked_at FROM institutional_memberships WHERE id=$1',[id])).rows[0].revoked_at!==null,true);
});

test('cadastro institucional impede ciclos e vigências inválidas e audita alterações',async()=>{
 const admin=await new Browser().login();await admin.send('POST','/api/institutional/initialize',{});
 const config=(await admin.send('GET','/api/institutional/configuration')).json();
 const board=config.units.find((u:any)=>u.name==='Conselho Diretivo'),saf=config.units.find((u:any)=>u.id===config.workspaces.find((w:any)=>w.code==='saf').unit_id);
 const body={name:board.name,kind:board.kind,parent_id:saf.id,department_id:null,active:true,valid_from:null,valid_until:null};
 assert.equal((await admin.send('PATCH',`/api/institutional/units/${board.id}`,body)).statusCode,400);
 assert.equal((await admin.send('PATCH',`/api/institutional/units/${board.id}`,{...body,parent_id:null,valid_from:'2026-11-18',valid_until:'2026-11-17'})).statusCode,400);
 assert.equal((await admin.send('PATCH',`/api/institutional/units/${board.id}`,{...body,parent_id:null})).statusCode,200);
 assert.ok((await pool.query("SELECT 1 FROM audit_logs WHERE entity='institutional_units' AND action='update' AND entity_id=$1",[board.id])).rowCount);
});

test('unidades expiradas e inativas bloqueiam painéis e preparação preserva pais de unidades existentes',async()=>{
 const admin=await new Browser().login(),employee=await new Browser().login('ana');
 const original=(await pool.query("INSERT INTO task_units(name) VALUES('Serviço de Administração e Finanças') RETURNING *")).rows[0];
 await admin.send('POST','/api/institutional/initialize',{});
 assert.equal((await pool.query('SELECT parent_id FROM task_units WHERE id=$1',[original.id])).rows[0].parent_id,null);
 const config=(await admin.send('GET','/api/institutional/configuration')).json(),lab=config.workspaces.find((w:any)=>w.code==='laboratorios');
 const user=(await employee.state()).user,today=(await pool.query('SELECT CURRENT_DATE date')).rows[0].date;
 await admin.send('POST','/api/institutional/memberships',{user_id:user.id,unit_id:lab.unit_id,responsibility:'Colaborador',justification:'Atribuição para teste de acesso',valid_from:today,valid_until:today});
 assert.equal((await employee.send('GET','/api/institutional/workspaces/laboratorios')).statusCode,200);
 const surveillance=config.units.find((u:any)=>u.name==='Serviço de Vigilância em Saúde');
 await admin.send('POST','/api/institutional/memberships',{user_id:user.id,unit_id:surveillance.id,responsibility:'Colaborador',justification:'Vigilância não confere acesso ao Conselho',valid_from:today,valid_until:null});
 assert.deepEqual((await employee.send('GET','/api/institutional/workspaces')).json().map((w:any)=>w.code),['laboratorios','vigilancia']);
 await pool.query('UPDATE task_units SET valid_until=CURRENT_DATE-1 WHERE id=$1',[lab.unit_id]);
 assert.equal((await employee.send('GET','/api/institutional/workspaces/laboratorios')).statusCode,404);
 await pool.query('UPDATE task_units SET valid_until=NULL,active=false WHERE id=$1',[lab.unit_id]);
 assert.equal((await employee.send('GET','/api/institutional/workspaces/laboratorios')).statusCode,404);
});

test('indicadores das áreas contam apenas participações próprias da área e excluem requisições concluídas',async()=>{
 const admin=await new Browser().login(),employee=await new Browser().login('ana');await admin.send('POST','/api/institutional/initialize',{});
 const config=(await admin.send('GET','/api/institutional/configuration')).json(),lab=config.workspaces.find((w:any)=>w.code==='laboratorios'),saf=config.workspaces.find((w:any)=>w.code==='saf');
 const user=(await employee.state()).user,other=(await pool.query("SELECT id FROM users WHERE email='joao@insp.test'")).rows[0];
 await pool.query("UPDATE users SET modules=ARRAY['tasks','procurement','transport'] WHERE id=$1",[user.id]);
 await pool.query('UPDATE task_units SET department_id=NULL WHERE department_id=$1',[user.department_id]);
 await pool.query('UPDATE task_units SET department_id=$1 WHERE id=$2',[user.department_id,lab.unit_id]);
 const today=(await pool.query('SELECT CURRENT_DATE date')).rows[0].date;
 await admin.send('POST','/api/institutional/memberships',{user_id:user.id,unit_id:lab.unit_id,responsibility:'Colaborador',justification:'Teste de indicadores restritos',valid_from:today,valid_until:null});
 for(const [unit,person] of [[lab.unit_id,user.id],[lab.unit_id,other.id],[saf.unit_id,user.id]])await pool.query("INSERT INTO tasks(title,expected_result,unit_id,created_by,assignee_id,priority,due_date) VALUES('Tarefa de teste','Resultado esperado',$1,$2,$2,'medium',CURRENT_DATE+2)",[unit,person]);
 for(const [person,status] of [[user.id,'draft'],[user.id,'completed'],[other.id,'draft']])await pool.query("INSERT INTO procurement_requisitions(request_type,requester_id,department_id,title,status) VALUES('goods',$1,$2,'Requisição de teste',$3)",[person,user.department_id,status]);
 const transportBefore=(await pool.query("SELECT count(*)::int n FROM requests r JOIN users u ON u.id=r.user_id WHERE r.user_id=$1 AND r.department_id=$2 AND r.status NOT IN ('completed','rejected','cancelled')",[user.id,user.department_id])).rows[0].n;
 for(const [person,status] of [[user.id,'pending'],[user.id,'completed'],[other.id,'pending']])await pool.query(`INSERT INTO requests(user_id,department_id,start,"end",destination,purpose,passengers,needs_driver,status) VALUES($1,$2,now()+interval '2 days',now()+interval '3 days','Destino de teste','Missão institucional',1,false,$3)`,[person,user.department_id,status]);
 const result=await employee.send('GET','/api/institutional/workspaces/laboratorios');assert.equal(result.statusCode,200,result.body);assert.deepEqual(result.json().counts,{tasks:1,requisitions:1,stocks:0,processes:0,transport:transportBefore+1,records:0,active_records:0,scheduled_records:0,completed_records:0});
});

async function institutionalProcurementFixture(){
 const admin=await new Browser().login();
 await pool.query("UPDATE users SET modules=array_append(modules,'procurement') WHERE NOT 'procurement'=ANY(modules)");
 assert.equal((await admin.send('POST','/api/institutional/initialize',{})).statusCode,200);
 const config=(await admin.send('GET','/api/institutional/configuration')).json();
 const lab=config.workspaces.find((w:any)=>w.code==='laboratorios'),coop=config.workspaces.find((w:any)=>w.code==='cooperacao');
 for(const area of [lab,coop]){
  const department=(await pool.query('INSERT INTO departments(name) VALUES($1) RETURNING id',[`Departamento de teste ${area.code}`])).rows[0];
  await pool.query('UPDATE task_units SET department_id=$1 WHERE id=$2',[department.id,area.unit_id]);area.department_id=department.id;
 }
 const employee=await new Browser().login('ana'),chief=await new Browser().login('gestor'),saf=await new Browser().login('gestor2'),authority=await new Browser().login('joao'),executor=await new Browser().login('lucia'),receiver=await new Browser().login('pedro'),outsider=await new Browser().login('rui');
 const owner=(await employee.state()).user,today=(await pool.query('SELECT CURRENT_DATE date')).rows[0].date;
 for(const area of [lab,coop])assert.equal((await admin.send('POST','/api/institutional/memberships',{user_id:owner.id,unit_id:area.unit_id,responsibility:'Colaborador de teste',justification:'Vínculo institucional para ensaio de requisições',valid_from:today,valid_until:null})).statusCode,200);
 const grant=async(browser:Browser,role:string,department_id:number|null=null)=>{
  const user=(await browser.state()).user;
  const response=await admin.send('POST','/api/procurement/grants',{user_id:user.id,role,department_id,justification:'Atribuição funcional autorizada no ensaio'});assert.equal(response.statusCode,200,response.body);
 };
 await grant(chief,'department_manager',lab.department_id);await grant(saf,'administrative');await grant(saf,'finance');await grant(authority,'authorizer');await grant(executor,'procurement');await grant(receiver,'receiver');
 await grant(outsider,'department_manager',coop.department_id);
 const draft={origin_unit_id:lab.unit_id,request_type:'goods',title:'Reagentes para atividade institucional',justification:'Necessidade técnica de teste',items:[{description:'Reagente de teste',quantity:2,unit:'frasco'}]};
 const createDraft=async(extra:any={})=>{const response=await employee.send('POST','/api/procurement/requisitions',{...draft,...extra});assert.equal(response.statusCode,200,response.body);return response.json().id as number;};
 const detail=async(id:number,browser=employee)=>{const response=await browser.send('GET',`/api/procurement/requisitions/${id}`);assert.equal(response.statusCode,200,response.body);return response.json();};
 const action=async(id:number,browser:Browser,decision='advance')=>{const req=(await detail(id,browser)).requisition;return browser.send('POST',`/api/procurement/requisitions/${id}/transition`,{version:req.version,decision,note:'Fundamento da etapa no ensaio institucional'});};
 const submit=async(id:number)=>{const req=(await detail(id)).requisition;return employee.send('POST',`/api/procurement/requisitions/${id}/submit`,{version:req.version});};
 return {admin,employee,chief,saf,authority,executor,receiver,outsider,owner,lab,coop,draft,grant,createDraft,detail,action,submit};
}

test('origem institucional exige vínculo próprio vigente e encaminhamento configurado, sem inferir poderes de administrador',async()=>{
 const f=await institutionalProcurementFixture();
 const units=(await f.employee.send('GET','/api/institutional/my-units')).json();assert.deepEqual(units.map((u:any)=>u.id).sort(),[f.lab.unit_id,f.coop.unit_id].sort());
 assert.equal((await f.admin.send('POST','/api/procurement/requisitions',f.draft)).statusCode,403);
 assert.equal((await f.outsider.send('POST','/api/procurement/requisitions',f.draft)).statusCode,403);
 const id=await f.createDraft(),req=(await f.detail(id)).requisition;
 assert.equal(req.origin_unit_id,f.lab.unit_id);assert.equal(req.department_id,f.lab.department_id);assert.notEqual(req.department_id,f.owner.department_id);
 const event=(await f.detail(id)).events.find((e:any)=>e.action==='created');assert.equal(event.data.origin_unit_id,f.lab.unit_id);
 await pool.query('UPDATE task_units SET department_id=NULL WHERE id=$1',[f.coop.unit_id]);
 assert.equal((await f.employee.send('POST','/api/procurement/requisitions',{...f.draft,origin_unit_id:f.coop.unit_id})).statusCode,409);
 await pool.query('UPDATE institutional_memberships SET valid_from=CURRENT_DATE+2 WHERE user_id=$1',[f.owner.id]);
 assert.equal((await f.employee.send('POST','/api/procurement/requisitions',f.draft)).statusCode,403);
 assert.equal((await f.submit(id)).statusCode,403);
 assert.equal((await f.employee.send('GET',`/api/procurement/requisitions/${id}`)).statusCode,200);
});

test('origem pode mudar no rascunho mas mantém-se na devolução e clientes antigos preservam a origem ao omitir o campo',async()=>{
 const f=await institutionalProcurementFixture(),id=await f.createDraft();let req=(await f.detail(id)).requisition;
 let response=await f.employee.send('PATCH',`/api/procurement/requisitions/${id}`,{...f.draft,origin_unit_id:f.coop.unit_id,version:req.version});assert.equal(response.statusCode,200,response.body);
 req=(await f.detail(id)).requisition;assert.equal(req.department_id,f.coop.department_id);
 response=await f.employee.send('PATCH',`/api/procurement/requisitions/${id}`,{...f.draft,version:req.version});assert.equal(response.statusCode,200,response.body);
 assert.equal((await f.submit(id)).statusCode,200);
 assert.equal((await f.action(id,f.chief,'return')).statusCode,200);
 req=(await f.detail(id)).requisition;const code=req.code;
 assert.equal((await f.employee.send('PATCH',`/api/procurement/requisitions/${id}`,{...f.draft,origin_unit_id:f.coop.unit_id,version:req.version})).statusCode,409);
 assert.equal((await f.employee.send('PATCH',`/api/procurement/requisitions/${id}`,{...f.draft,origin_unit_id:null,version:req.version})).statusCode,409);
 const {origin_unit_id,...legacyBody}=f.draft;
 response=await f.employee.send('PATCH',`/api/procurement/requisitions/${id}`,{...legacyBody,title:'Reagentes com especificação corrigida',version:req.version});assert.equal(response.statusCode,200,response.body);
 assert.equal((await f.submit(id)).statusCode,200);
 req=(await f.detail(id)).requisition;assert.equal(req.code,code);assert.equal(req.origin_unit_id,f.lab.unit_id);assert.equal(req.department_id,f.lab.department_id);
 const legacy=await f.createDraft({origin_unit_id:null});const old=(await f.detail(legacy)).requisition;assert.equal(old.origin_unit_id,null);assert.equal(old.origin_unit_name,null);assert.equal(old.department_id,f.owner.department_id);
 await pool.query('UPDATE users SET department_id=$1 WHERE id=$2',[f.coop.department_id,f.owner.id]);
 assert.equal((await f.employee.send('PATCH',`/api/procurement/requisitions/${legacy}`,{...legacyBody,origin_unit_id:null,version:old.version})).statusCode,200);assert.equal((await f.detail(legacy)).requisition.department_id,f.owner.department_id);
});

test('requisição institucional percorre Laboratórios, chefia, SAF, autoridade e execução com um código e histórico único',async()=>{
 const f=await institutionalProcurementFixture(),id=await f.createDraft(),initial=(await f.detail(id)).requisition;
 assert.equal((await f.submit(id)).statusCode,200);
 assert.equal((await f.admin.send('GET',`/api/procurement/requisitions/${id}`)).statusCode,404);
 assert.equal((await f.outsider.send('GET',`/api/procurement/requisitions/${id}`)).statusCode,404);
 assert.equal((await f.action(id,f.employee)).statusCode,403);
 // Renomear o cadastro não reescreve o nome de origem guardado no processo.
 await pool.query("UPDATE task_units SET name='Laboratório — designação de teste posterior' WHERE id=$1",[f.lab.unit_id]);
 const advance=async(browser:Browser,status:string)=>{const req=(await f.detail(id,browser)).requisition;assert.equal(req.code,initial.code);assert.equal(req.origin_unit_id,f.lab.unit_id);assert.equal(req.origin_unit_name,initial.origin_unit_name);assert.equal(req.status,status);const r=await f.action(id,browser);assert.equal(r.statusCode,200,r.body);};
 const record=async(browser:Browser,field:string)=>{const req=(await f.detail(id,browser)).requisition;const r=await browser.send('POST',`/api/procurement/requisitions/${id}/record`,{version:req.version,field,value:'Referência documental do ensaio'});assert.equal(r.statusCode,200,r.body);};
 await advance(f.chief,'validation');
 let req=(await f.detail(id,f.saf)).requisition;
 assert.equal((await f.saf.send('POST',`/api/procurement/requisitions/${id}/stock-check`,{version:req.version,status:'unavailable',note:'Consulta de stock no ensaio'})).statusCode,200);
 await advance(f.saf,'administrative_review');await record(f.saf,'budget_reference');await advance(f.saf,'financial_review');
 assert.equal((await f.action(id,f.saf)).statusCode,403);
 await record(f.authority,'authorization_reference');await advance(f.authority,'awaiting_authorization');
 assert.equal((await f.action(id,f.authority)).statusCode,403);
 await advance(f.executor,'authorized');await record(f.executor,'procurement_reference');await advance(f.executor,'in_acquisition');
 await record(f.receiver,'reception_note');await advance(f.receiver,'in_reception');
 const done=await f.detail(id);assert.equal(done.requisition.status,'completed');assert.equal(done.requisition.code,initial.code);
 const decisions=done.events.filter((e:any)=>e.action==='advance').reverse();assert.deepEqual(decisions.map((e:any)=>e.from_status),['validation','administrative_review','financial_review','awaiting_authorization','authorized','in_acquisition','in_reception']);
 assert.equal(new Set(decisions.map((e:any)=>e.actor_id)).size,5);
 assert.equal((await pool.query('SELECT count(*)::int n FROM procurement_requisitions WHERE id=$1',[id])).rows[0].n,1);
 assert.equal((await f.employee.send('GET',`/api/procurement/requisitions/${id}/pdf`)).statusCode,200);
 const notifications=(await pool.query("SELECT body FROM notifications WHERE user_id=$1 AND module='procurement'",[f.owner.id])).rows;assert.ok(notifications.length);assert.ok(notifications.every((n:any)=>!n.body.includes(f.draft.title)));
});

test('revogar vínculo bloqueia gravação e submissão explícitas e indicadores seguem a origem mesmo após alterar o departamento',async()=>{
 const f=await institutionalProcurementFixture(),id=await f.createDraft(),other=await f.createDraft({origin_unit_id:f.coop.unit_id});
 const department=(await pool.query("INSERT INTO departments(name) VALUES('Novo enquadramento de teste') RETURNING id")).rows[0];
 await pool.query('UPDATE task_units SET department_id=$1 WHERE id=$2',[department.id,f.lab.unit_id]);
 assert.equal((await f.submit(id)).statusCode,409);
 let panel=(await f.employee.send('GET','/api/institutional/workspaces/laboratorios')).json();assert.equal(panel.counts.requisitions,1);
 panel=(await f.employee.send('GET','/api/institutional/workspaces/cooperacao')).json();assert.equal(panel.counts.requisitions,1);
 const req=(await f.detail(id)).requisition;
 const r=await f.employee.send('PATCH',`/api/procurement/requisitions/${id}`,{...f.draft,version:req.version});assert.equal(r.statusCode,200,r.body);
 assert.equal((await f.detail(id)).requisition.department_id,department.id);
 const memberships=(await f.admin.send('GET','/api/institutional/configuration')).json().memberships;
 const membership=memberships.find((m:any)=>m.user_id===f.owner.id&&m.unit_id===f.lab.unit_id);
 assert.equal((await f.admin.send('POST',`/api/institutional/memberships/${membership.id}/revoke`,{reason:'Fim da atribuição institucional no ensaio'})).statusCode,200);
 assert.equal((await f.submit(id)).statusCode,403);
 assert.equal((await f.employee.send('PATCH',`/api/procurement/requisitions/${id}`,{...f.draft,version:(await f.detail(id)).requisition.version})).statusCode,403);
 assert.equal((await f.employee.send('GET','/api/institutional/workspaces/laboratorios')).statusCode,404);
 assert.equal((await f.detail(other)).requisition.origin_unit_id,f.coop.unit_id);
});

const grantPeriodBody=(g:any,extra:any={})=>({expected_version:g.version,justification:'Autorização funcional de teste com âmbito preservado',valid_from:g.valid_from,valid_until:g.valid_until,...extra});
const procurementGrants=async(admin:Browser)=>(await admin.send('GET','/api/procurement/workspace')).json().grants;

test('vigência de funções de Requisições é aplicada na consulta, decisão, PDF e listas do servidor',async()=>{
 const f=await institutionalProcurementFixture(),id=await f.createDraft();
 const boundary='insp-grant-document-test',upload=await app.inject({method:'POST',url:`/api/procurement/requisitions/${id}/attachments`,headers:{cookie:[...f.employee.cookies].map(([k,v])=>`${k}=${v}`).join(';'),'x-csrf-token':f.employee.csrf,'content-type':`multipart/form-data; boundary=${boundary}`},payload:Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="documento-de-teste.pdf"\r\nContent-Type: application/pdf\r\n\r\n%PDF-1.4\nAnexo de teste\r\n--${boundary}--\r\n`)});assert.equal(upload.statusCode,200,upload.body);
 const attachment=(await f.detail(id)).attachments[0].id;
 assert.equal((await f.submit(id)).statusCode,200);
 assert.equal((await f.chief.send('GET',`/api/procurement/attachments/${attachment}`)).statusCode,200);
 const chiefId=(await f.chief.state()).user.id,grant=(await procurementGrants(f.admin)).find((g:any)=>g.user_id===chiefId&&g.role==='department_manager');
 const dates=(await pool.query('SELECT CURRENT_DATE today,CURRENT_DATE+1 tomorrow,CURRENT_DATE+2 future')).rows[0];
 let r=await f.admin.send('PATCH',`/api/procurement/grants/${grant.id}`,grantPeriodBody(grant,{valid_from:dates.tomorrow,valid_until:dates.future}));assert.equal(r.statusCode,200,r.body);
 assert.equal((await f.chief.send('GET',`/api/procurement/requisitions/${id}`)).statusCode,404);
 assert.equal((await f.chief.send('GET',`/api/procurement/requisitions/${id}/pdf`)).statusCode,404);
 assert.equal((await f.chief.send('GET',`/api/procurement/attachments/${attachment}`)).statusCode,404);
 assert.equal((await f.chief.send('POST',`/api/procurement/requisitions/${id}/transition`,{version:2,decision:'advance',note:'Tentativa antes do início da vigência'})).statusCode,404);
 let workspace=(await f.chief.send('GET','/api/procurement/workspace')).json();assert.equal(workspace.requisitions.length,0);assert.equal(workspace.my_grants.length,0);
 let current=(await procurementGrants(f.admin)).find((g:any)=>g.id===grant.id);assert.equal(current.state,'scheduled');
 r=await f.admin.send('PATCH',`/api/procurement/grants/${grant.id}`,grantPeriodBody(current,{valid_from:dates.today,valid_until:dates.today}));assert.equal(r.statusCode,200,r.body);
 assert.equal((await f.chief.send('GET',`/api/procurement/requisitions/${id}`)).statusCode,200);
 current=(await procurementGrants(f.admin)).find((g:any)=>g.id===grant.id);assert.equal(current.state,'active');
 await pool.query('UPDATE procurement_grants SET valid_from=NULL,valid_until=CURRENT_DATE-1 WHERE id=$1',[grant.id]);
 assert.equal((await f.chief.send('GET',`/api/procurement/requisitions/${id}`)).statusCode,404);
 workspace=(await f.chief.send('GET','/api/procurement/workspace')).json();assert.equal(workspace.my_grants.length,0);
 assert.equal((await procurementGrants(f.admin)).find((g:any)=>g.id===grant.id).state,'expired');
 assert.equal((await f.employee.send('GET',`/api/procurement/requisitions/${id}`)).statusCode,200);
});

test('revogação fundamentada de Requisições conserva atribuição e auditoria, permite nova atribuição e retira acesso imediato',async()=>{
 const f=await institutionalProcurementFixture(),id=await f.createDraft();await f.submit(id);
 const chiefId=(await f.chief.state()).user.id,grant=(await procurementGrants(f.admin)).find((g:any)=>g.user_id===chiefId&&g.role==='department_manager');
 const url=`/api/procurement/grants/${grant.id}`;
 assert.equal((await f.chief.send('DELETE',url,{expected_version:grant.version,reason:'Pedido sem competência administrativa'})).statusCode,403);
 assert.equal((await f.admin.send('DELETE',url,{expected_version:grant.version,reason:'curto'})).statusCode,400);
 const r=await f.admin.send('DELETE',url,{expected_version:grant.version,reason:'Designação funcional terminada por decisão de teste'});assert.equal(r.statusCode,200,r.body);
 const revoked=(await procurementGrants(f.admin)).find((g:any)=>g.id===grant.id);assert.equal(revoked.state,'revoked');assert.ok(revoked.revoked_at);assert.ok(revoked.revoked_by);assert.equal(revoked.version,grant.version+1);
 assert.equal((await f.chief.send('GET',`/api/procurement/requisitions/${id}`)).statusCode,404);
 assert.equal((await f.admin.send('PATCH',url,grantPeriodBody(revoked))).statusCode,409);
 assert.equal((await f.admin.send('DELETE',url,{expected_version:revoked.version,reason:'Segunda tentativa de revogação do registo'})).statusCode,409);
 const audit=(await pool.query("SELECT data FROM audit_logs WHERE entity='procurement_grants' AND action='revoke' ORDER BY id DESC LIMIT 1")).rows[0].data;assert.equal(audit.grant_id,grant.id);assert.equal(audit.before.revoked_at,null);assert.ok(audit.after.revoked_at);
 await f.grant(f.chief,'department_manager',f.lab.department_id);
 assert.equal((await pool.query('SELECT count(*)::int n FROM procurement_grants WHERE user_id=$1 AND role=$2',[chiefId,'department_manager'])).rows[0].n,2);
 assert.equal((await f.chief.send('GET',`/api/procurement/requisitions/${id}`)).statusCode,200);
});

test('alterar vigência de Requisições exige fundamento e versão atual, sem mudar conta, função ou departamento',async()=>{
 const f=await institutionalProcurementFixture(),chiefId=(await f.chief.state()).user.id,grant=(await procurementGrants(f.admin)).find((g:any)=>g.user_id===chiefId&&g.role==='department_manager');
 const url=`/api/procurement/grants/${grant.id}`,body=grantPeriodBody(grant);
 assert.equal((await f.chief.send('PATCH',url,body)).statusCode,403);
 for(const extra of [{role:'authorizer'},{user_id:f.owner.id},{department_id:f.coop.department_id},{justification:'curto'},{valid_from:'2030-02-02',valid_until:'2030-02-01'},{valid_until:'2000-01-01'}])assert.equal((await f.admin.send('PATCH',url,{...body,...extra})).statusCode,400);
 const r=await Promise.all(['Primeira revisão de vigência autorizada','Segunda revisão de vigência autorizada'].map(justification=>f.admin.send('PATCH',url,{...body,justification})));
 assert.deepEqual(r.map(r=>r.statusCode).sort(),[200,409]);
 const current=(await procurementGrants(f.admin)).find((g:any)=>g.id===grant.id);assert.equal(current.user_id,chiefId);assert.equal(current.role,grant.role);assert.equal(current.department_id,grant.department_id);assert.equal(current.version,2);
 const audits=(await pool.query("SELECT data FROM audit_logs WHERE entity='procurement_grants' AND action='update' AND data->>'grant_id'=$1",[String(grant.id)])).rows;assert.equal(audits.length,1);assert.equal(audits[0].data.before.version,1);assert.equal(audits[0].data.after.version,2);
 assert.equal((await f.admin.send('POST','/api/procurement/grants',{user_id:chiefId,role:'receiver'})).statusCode,400);
 assert.equal((await f.admin.send('POST','/api/procurement/grants',{user_id:chiefId,role:'receiver',justification:'Atribuição com datas invertidas',valid_from:'2030-02-02',valid_until:'2030-02-01'})).statusCode,400);
});

test('notificações de Requisições só seguem para funções vigentes e atribuições anteriores mantêm acesso sem fundamento inventado',async()=>{
 const f=await institutionalProcurementFixture(),chiefId=(await f.chief.state()).user.id,grant=(await procurementGrants(f.admin)).find((g:any)=>g.user_id===chiefId&&g.role==='department_manager');
 await pool.query('UPDATE procurement_grants SET valid_from=CURRENT_DATE+1 WHERE id=$1',[grant.id]);
 const first=await f.createDraft();await f.submit(first);
 assert.equal((await pool.query("SELECT count(*)::int n FROM notifications WHERE user_id=$1 AND module='procurement'",[chiefId])).rows[0].n,0);
 // Representa uma atribuição anterior à migração, sem metadados históricos fabricados.
 await pool.query('UPDATE procurement_grants SET valid_from=NULL,justification=NULL,created_at=NULL,created_by=NULL WHERE id=$1',[grant.id]);
 const legacy=(await procurementGrants(f.admin)).find((g:any)=>g.id===grant.id);assert.equal(legacy.state,'active');assert.equal(legacy.justification,null);assert.equal(legacy.created_at,null);assert.equal(legacy.created_by,null);
 assert.equal((await f.chief.send('GET',`/api/procurement/requisitions/${first}`)).statusCode,200);
 const second=await f.createDraft();await f.submit(second);
 const notices=(await pool.query("SELECT body FROM notifications WHERE user_id=$1 AND module='procurement'",[chiefId])).rows;assert.equal(notices.length,1);assert.ok(!notices[0].body.includes(f.draft.title));
});


test('detalhe e histórico dos registos ficam limitados à área autorizada',async()=>{
 const admin=await new Browser().login(),employee=await new Browser().login('ana'),anonymous=new Browser();
 await admin.send('POST','/api/institutional/initialize',{});
 const config=(await admin.send('GET','/api/institutional/configuration')).json();
 const laboratorios=config.workspaces.find((w:any)=>w.code==='laboratorios');
 const saf=config.workspaces.find((w:any)=>w.code==='saf');
 const user=(await employee.state()).user,today=(await pool.query('SELECT CURRENT_DATE today')).rows[0].today;
 await admin.send('POST','/api/institutional/memberships',{user_id:user.id,unit_id:laboratorios.unit_id,responsibility:'Responsável pelo detalhe de ensaio',justification:'Vínculo técnico para validar detalhe e histórico',valid_from:today,valid_until:null});
 const created=await employee.send('POST','/api/institutional/workspaces/laboratorios/records',{record_type:'equipamento',title:'Equipamento histórico',description:'Detalhe protegido pela área',metadata:{serie:'HIST-1207'}});
 assert.equal(created.statusCode,200,created.body);
 const id=created.json().id;
 await employee.send('PATCH',`/api/institutional/workspaces/laboratorios/records/${id}`,{expected_version:1,status:'completed'});
 const detail=await employee.send('GET',`/api/institutional/workspaces/laboratorios/records/${id}`);
 assert.equal(detail.statusCode,200,detail.body);
 assert.equal(detail.json().record.title,'Equipamento histórico');
 assert.equal(detail.json().record.metadata.serie,'HIST-1207');
 assert.ok(detail.json().record.created_by_name);
 assert.ok(detail.json().record.updated_by_name);
 assert.ok(detail.json().history.length>=2);
 assert.deepEqual(detail.json().history.map((event:any)=>event.action).sort(),['create','update'].sort());
 assert.equal((await employee.send('GET','/api/institutional/workspaces/laboratorios/records/999999')).statusCode,404);
 assert.equal((await employee.send('GET',`/api/institutional/workspaces/saf/records/${id}`)).statusCode,404);
 assert.equal((await anonymous.send('GET',`/api/institutional/workspaces/laboratorios/records/${id}`)).statusCode,401);
 assert.equal((await employee.send('GET',`/api/institutional/workspaces/laboratorios/records/${id}?download=1`)).statusCode,400);
});

test('versões dos registos impedem edição e arquivo concorrentes sem alterar dados ou auditoria em conflitos',async()=>{
 const admin=await new Browser().login(),employee=await new Browser().login('ana');
 await admin.send('POST','/api/institutional/initialize',{});
 const config=(await admin.send('GET','/api/institutional/configuration')).json();
 const unit=config.workspaces.find((workspace:any)=>workspace.code==='laboratorios').unit_id;
 const user=(await employee.state()).user;
 const today=(await pool.query('SELECT CURRENT_DATE today')).rows[0].today;
 assert.equal((await admin.send('POST','/api/institutional/memberships',{user_id:user.id,unit_id:unit,responsibility:'Colaborador de ensaio',justification:'Ensaio de versões concorrentes dos registos',valid_from:today,valid_until:null})).statusCode,200);
 const base='/api/institutional/workspaces/laboratorios/records';
 const created=await employee.send('POST',base,{record_type:'equipamento',title:'Registo concorrente',metadata:{serie:'PRESERVAR-029'}});
 assert.equal(created.statusCode,200,created.body);
 const id=created.json().id,url=`${base}/${id}`;
 assert.equal(created.json().version,1);
 const snapshot=async()=>({row:(await pool.query('SELECT * FROM institutional_area_records WHERE id=$1',[id])).rows[0],events:(await pool.query("SELECT * FROM audit_logs WHERE entity='institutional_area_records' AND entity_id=$1 ORDER BY id",[id])).rows});
 const initial=await snapshot();
 for(const expected_version of [undefined,0,-1,1.5,'1',2147483648]){
  const body=expected_version===undefined?{}:{expected_version};
  assert.equal((await employee.send('PATCH',url,{...body,title:'Não guardar'})).statusCode,400);
  assert.equal((await employee.send('DELETE',url,body)).statusCode,400);
 }
 assert.deepEqual(await snapshot(),initial);
 const concurrent=await Promise.all(['Primeira alteração','Segunda alteração'].map(title=>employee.send('PATCH',url,{expected_version:1,title})));
 assert.deepEqual(concurrent.map(response=>response.statusCode).sort(),[200,409]);
 const winner=concurrent.find(response=>response.statusCode===200)!.json();
 assert.equal(winner.version,2);
 assert.equal(winner.metadata.serie,'PRESERVAR-029');
 const afterUpdate=await snapshot();
 assert.equal(afterUpdate.events.length,initial.events.length+1);
 assert.equal((await employee.send('DELETE',url,{expected_version:1})).statusCode,409);
 assert.equal((await employee.send('PATCH',url,{expected_version:1,title:'Edição antiga'})).statusCode,409);
 assert.deepEqual(await snapshot(),afterUpdate);
 assert.equal((await employee.send('PATCH',`/api/institutional/workspaces/saf/records/${id}`,{expected_version:2,title:'Outra área'})).statusCode,404);
 assert.equal((await new Browser().send('DELETE',url,{expected_version:2})).statusCode,403);
 const mixed=await Promise.all([
  employee.send('PATCH',url,{expected_version:2,description:'Descrição concorrente'}),
  employee.send('DELETE',url,{expected_version:2})
 ]);
 assert.deepEqual(mixed.map(response=>response.statusCode).sort(),[200,409]);
 let state=await snapshot();assert.equal(state.row.version,3);
 assert.equal(state.events.length,afterUpdate.events.length+1);
 if(!state.row.deleted_at){
  assert.equal((await employee.send('DELETE',url,{expected_version:3})).statusCode,200);
  state=await snapshot();assert.equal(state.row.version,4);
 }
 const archived=await snapshot();
 assert.ok(archived.row.deleted_at);assert.equal(archived.row.metadata.serie,'PRESERVAR-029');
 assert.equal((await employee.send('PATCH',url,{expected_version:archived.row.version,title:'Não reativar'})).statusCode,409);
 assert.equal((await employee.send('DELETE',url,{expected_version:archived.row.version})).statusCode,409);
 assert.deepEqual(await snapshot(),archived);
 assert.equal((await employee.send('GET',base)).json().records.length,0);
 const event=archived.events.find((event:any)=>event.action==='archive');
 assert.ok(event);
});


async function scopedStockFixture(){
 const f=await stockFixture();await setModules('rui',['stocks']);
 await pool.query("UPDATE users SET stock_role='manager' WHERE email='rui@insp.test'");
 const reader=await new Browser().login('rui'),user=(await reader.state()).user;
 const dates=(await pool.query('SELECT CURRENT_DATE today,CURRENT_DATE+2 future,CURRENT_DATE-2 past,CURRENT_DATE-1 yesterday')).rows[0];
 const grant=async(location_id:number,role='viewer',extra:any={})=>{
  const response=await f.admin.send('POST','/api/stocks/location-grants',{user_id:user.id,location_id,role,justification:'Atribuição explícita de ensaio por local',valid_from:dates.today,valid_until:null,...extra});
  assert.equal(response.statusCode,200,response.body);
  return (await f.admin.send('GET','/api/stocks/location-grants')).json().grants.find((g:any)=>g.user_id===user.id&&g.location_id===location_id&&g.role===role&&!g.revoked_at);
 };
 const read=async()=>(await reader.send('GET','/api/stocks/workspace')).json();
 return {...f,reader,user,dates,grant,read};
}

test('Stocks por local limita totais, CSV, comprovativos e revogação sem repor âmbito global',async()=>{
 const f=await scopedStockFixture();
 assert.equal((await f.read()).scope.restricted,false);
 assert.equal((await f.admin.send('POST','/api/stocks/movements',{...f.entry,location_id:f.locations[1],quantity:70,reason:'Entrada externa reservada'})).statusCode,200);
 let all=await f.workspace();const external=all.batches.find((b:any)=>b.location_id===f.locations[1]);
 const receipt=await f.admin.send('POST','/api/stocks/movements',{kind:'exit',batch_id:external.id,quantity:1,recipient:'Destinatário externo',reason:'Saída externa reservada'});
 assert.equal(receipt.statusCode,200,receipt.body);
 const grant=await f.grant(f.locations[0]);
 const w=await f.read();assert.equal(w.scope.restricted,true);assert.equal(w.can_manage,false);assert.equal(w.can_manage_catalog,false);
 assert.equal(w.items[0].quantity,10);assert.equal(w.items[0].usable_quantity,10);
 assert.deepEqual(w.locations.map((l:any)=>l.id),[f.locations[0]]);
 assert.ok(w.batches.every((b:any)=>b.location_id===f.locations[0]));
 assert.ok(!JSON.stringify(w.movements).includes('externa reservada'));
 assert.equal((await f.reader.send('GET',`/api/stocks/movements/${receipt.json().id}/receipt.pdf`)).statusCode,404);
 const csv=await f.reader.send('GET','/api/stocks/export?view=movements');
 assert.equal(csv.statusCode,200);assert.ok(!csv.body.includes('externa reservada'));
 const inventory=await f.reader.send('GET','/api/stocks/export?view=inventory');assert.equal(inventory.statusCode,200);assert.ok(!inventory.body.includes('Laboratório de teste'));
 assert.equal((await f.reader.send('GET',`/api/stocks/export?location=${f.locations[1]}`)).statusCode,404);
 const before=(await pool.query('SELECT * FROM stock_batches ORDER BY id')).rows;
 assert.equal((await f.reader.send('POST','/api/stocks/movements',{...f.entry,quantity:1})).statusCode,403);
 assert.deepEqual((await pool.query('SELECT * FROM stock_batches ORDER BY id')).rows,before);
 assert.equal((await f.reader.send('GET','/api/stocks/location-grants')).statusCode,403);
 assert.equal((await f.reader.send('PATCH',`/api/stocks/location-access/${f.user.id}`,{mode:'legacy',reason:'Não permitir autoelevação',expected_version:2})).statusCode,403);
 assert.equal((await f.admin.send('DELETE',`/api/stocks/location-grants/${grant.id}`,{reason:'Fim do acesso de ensaio ao local',expected_version:grant.version})).statusCode,200);
 const revoked=await f.read();assert.equal(revoked.scope.restricted,true);assert.equal(revoked.can_manage,false);assert.deepEqual(revoked.batches,[]);assert.deepEqual(revoked.items,[]);assert.deepEqual(revoked.locations,[]);assert.deepEqual(revoked.movements,[]);
 assert.equal((await f.reader.send('GET','/api/stocks/export?view=movements')).body.split('\r\n').length,1);
 const config=(await f.admin.send('GET','/api/stocks/location-grants')).json(),account=config.accounts.find((a:any)=>a.id===f.user.id);
 assert.equal(account.mode,'scoped');assert.equal(config.grants.find((g:any)=>g.id===grant.id).state,'revoked');
 assert.equal((await f.admin.send('PATCH',`/api/stocks/location-access/${f.user.id}`,{mode:'legacy',reason:'Reposição autorizada de ensaio',expected_version:1})).statusCode,409);
 assert.equal((await f.admin.send('PATCH',`/api/stocks/location-access/${f.user.id}`,{mode:'legacy',reason:'Reposição autorizada de ensaio',expected_version:account.version})).statusCode,200);
 assert.equal((await f.read()).scope.restricted,false);
 assert.equal((await f.read()).items[0].quantity,79);
 assert.ok((await pool.query("SELECT 1 FROM audit_logs WHERE entity='stock_access' AND entity_id=$1",[f.user.id])).rowCount);
});

test('Stocks por local distingue gestão de consulta e protege transferências, catálogo e caminhos externos',async()=>{
 const f=await scopedStockFixture();
 const third=(await f.admin.send('POST','/api/stocks/locations',{name:'Armazém não autorizado',department_id:null,active:true})).json().id;
 assert.equal((await f.admin.send('POST','/api/stocks/movements',{...f.entry,location_id:f.locations[1],quantity:7})).statusCode,200);
 const child=(await f.admin.send('POST','/api/stocks/locations',{name:'Armário autorizado',parent_id:f.locations[0],department_id:null,active:true})).json().id;
 await f.grant(f.locations[0],'manager');await f.grant(f.locations[1],'viewer');
 let w=await f.read();assert.equal(w.can_manage,true);assert.equal(w.can_manage_catalog,false);
 assert.equal(w.locations.find((l:any)=>l.id===child).can_manage,true);assert.equal(w.locations.find((l:any)=>l.id===f.locations[1]).can_manage,false);
 const external=w.batches.find((b:any)=>b.location_id===f.locations[1]);
 for(const body of [{...f.entry,location_id:f.locations[1],quantity:1},{kind:'exit',batch_id:external.id,quantity:1,recipient:'Teste',reason:'Não permitir escrita'},{kind:'transfer',batch_id:f.batch.id,location_id:f.locations[1],quantity:1,reason:'Não permitir destino de consulta'},{kind:'adjustment',batch_id:external.id,counted_quantity:6,expected_quantity:7,reason:'Não permitir acerto'}]){
  assert.equal((await f.reader.send('POST','/api/stocks/movements',body)).statusCode,403);
 }
 assert.equal((await f.reader.send('POST','/api/stocks/categories',{name:'Não criar catálogo global'})).statusCode,403);
 assert.equal((await f.reader.send('PATCH',`/api/stocks/items/${f.itemId}`,f.itemBody)).statusCode,403);
 assert.equal((await f.reader.send('POST','/api/stocks/locations',{name:'Não criar local',department_id:null,active:true})).statusCode,403);
 assert.equal((await f.reader.send('POST','/api/stocks/movements',{kind:'transfer',batch_id:f.batch.id,location_id:child,quantity:2,reason:'Transferência no âmbito de gestão'})).statusCode,200);
 const outgoing=await f.reader.send('POST','/api/stocks/movements',{kind:'exit',batch_id:f.batch.id,quantity:1,recipient:'Pessoa autorizada',reason:'Entrega no âmbito autorizado'});
 assert.equal(outgoing.statusCode,200,outgoing.body);assert.equal((await f.reader.send('GET',`/api/stocks/movements/${outgoing.json().id}/receipt.pdf`)).statusCode,200);
 const cross=await f.admin.send('POST','/api/stocks/movements',{kind:'transfer',batch_id:f.batch.id,location_id:third,quantity:1,reason:'Transferência executada pela gestão global'});
 assert.equal(cross.statusCode,200,cross.body);
 w=await f.read();const event=w.movements.find((m:any)=>m.id===cross.json().id);
 assert.equal(event.destination_location,'Local fora do âmbito');assert.equal(event.destination_location_path,null);assert.equal(event.destination_batch_id,null);assert.equal(event.destination_location_id,null);
 assert.ok(!JSON.stringify(w).includes('Armazém não autorizado'));
 const csv=await f.reader.send('GET','/api/stocks/export?view=movements');assert.ok(!csv.body.includes('Armazém não autorizado'));assert.ok(csv.body.includes('Local fora do âmbito'));
 assert.equal((await f.reader.send('POST','/api/stocks/movements',{...f.entry,location_id:third,quantity:1})).statusCode,403);
});

test('Stocks mantém modo por locais com grants futuros, expirados, superiores inativos e admin sem exceção implícita',async()=>{
 const f=await scopedStockFixture();
 const future=await f.grant(f.locations[0],'manager',{valid_from:f.dates.future});
 assert.equal((await f.read()).scope.restricted,true);assert.deepEqual((await f.read()).locations,[]);
 assert.equal((await f.admin.send('DELETE',`/api/stocks/location-grants/${future.id}`,{reason:'Fim do ensaio de acesso programado',expected_version:future.version})).statusCode,200);
 await f.grant(f.locations[0],'manager',{valid_from:f.dates.past,valid_until:f.dates.yesterday});
 assert.deepEqual((await f.read()).batches,[]);
 const child=(await f.admin.send('POST','/api/stocks/locations',{name:'Filho condicionado',parent_id:f.locations[1],department_id:null,active:true})).json().id;
 await f.grant(child,'viewer');assert.ok((await f.read()).locations.some((l:any)=>l.id===child));
 await pool.query('UPDATE stock_locations SET active=false WHERE id=$1',[f.locations[1]]);
 assert.deepEqual((await f.read()).locations,[]);
 assert.equal((await f.admin.send('POST','/api/stocks/location-grants',{user_id:f.user.id,location_id:child,role:'manager',justification:'Não atribuir sob superior inativo'})).statusCode,400);
 const adminUser=(await f.admin.state()).user;
 const grant=await f.admin.send('POST','/api/stocks/location-grants',{user_id:adminUser.id,location_id:f.locations[0],role:'viewer',justification:'Migração explícita da própria conta administrativa'});
 assert.equal(grant.statusCode,200,grant.body);
 const scoped=(await f.admin.send('GET','/api/stocks/workspace')).json();
 assert.equal(scoped.scope.restricted,true);assert.equal(scoped.can_manage,false);assert.equal(scoped.items[0].quantity,10);
 assert.equal((await f.admin.send('POST','/api/stocks/movements',{...f.entry,quantity:1})).statusCode,403);
 assert.equal((await f.admin.send('GET','/api/stocks/location-grants')).statusCode,200);
});

test('Stocks serializa revogação e movimentos e limita indicadores institucionais ao mesmo âmbito',async()=>{
 const f=await scopedStockFixture();const grant=await f.grant(f.locations[0],'manager');
 await f.admin.send('POST','/api/institutional/initialize',{});
 const config=(await f.admin.send('GET','/api/institutional/configuration')).json(),lab=config.workspaces.find((w:any)=>w.code==='laboratorios');
 const dept=(await pool.query('INSERT INTO departments(name) VALUES($1) RETURNING id',['Departamento do ensaio Stocks'])).rows[0].id;
 await pool.query('UPDATE task_units SET department_id=$1 WHERE id=$2',[dept,lab.unit_id]);
 await pool.query('UPDATE stock_locations SET department_id=$1 WHERE id=ANY($2::int[])',[dept,f.locations]);
 await f.admin.send('POST','/api/institutional/memberships',{user_id:f.user.id,unit_id:lab.unit_id,responsibility:'Colaborador de Stocks',justification:'Ensaio de indicador institucional restrito',valid_from:f.dates.today,valid_until:null});
 await f.admin.send('POST','/api/stocks/movements',{...f.entry,location_id:f.locations[1],quantity:6});
 const child=(await f.admin.send('POST','/api/stocks/locations',{name:'Sublocal do indicador',parent_id:f.locations[0],department_id:null,active:true})).json().id;
 assert.equal((await f.admin.send('POST','/api/stocks/movements',{...f.entry,location_id:child,quantity:2})).statusCode,200);
 assert.equal((await f.reader.send('GET','/api/institutional/workspaces/laboratorios')).json().counts.stocks,2);
 const results=await Promise.all([
  f.reader.send('POST','/api/stocks/movements',{...f.entry,quantity:1}),
  f.admin.send('DELETE',`/api/stocks/location-grants/${grant.id}`,{reason:'Revogação concorrente autorizada no ensaio',expected_version:grant.version})
 ]);
 assert.equal(results[1].statusCode,200,results[1].body);assert.ok([200,403].includes(results[0].statusCode),results[0].body);
 const before=(await pool.query('SELECT * FROM stock_batches ORDER BY id')).rows;
 assert.equal((await f.reader.send('POST','/api/stocks/movements',{...f.entry,quantity:1})).statusCode,403);
 assert.deepEqual((await pool.query('SELECT * FROM stock_batches ORDER BY id')).rows,before);
 assert.equal((await f.reader.send('GET','/api/institutional/workspaces/laboratorios')).json().counts.stocks,0);
 assert.deepEqual((await f.read()).movements,[]);
});


test('migração de Stocks preserva contas sem grants e restringe contas com qualquer histórico de atribuição',async()=>{
 const db=await pool.connect();
 try{
  await db.query('BEGIN');
  await db.query('CREATE TEMP TABLE users(id integer PRIMARY KEY,name text) ON COMMIT DROP');
  await db.query('CREATE TEMP TABLE stock_location_grants(user_id integer,revoked_at timestamptz,valid_until date) ON COMMIT DROP');
  await db.query("INSERT INTO users VALUES(1,'Histórica'),(2,'Revogada'),(3,'Expirada'),(4,'Vigente')");
  await db.query("INSERT INTO stock_location_grants VALUES(2,now(),NULL),(3,NULL,CURRENT_DATE-1),(4,NULL,NULL)");
  const {readFile}=await import('node:fs/promises');
  await db.query(await readFile('packages/database/migrations/031_stock_access_mode.sql','utf8'));
  const rows=(await db.query('SELECT id,name,stock_access_mode,stock_access_version FROM users ORDER BY id')).rows;
  assert.deepEqual(rows.map(row=>row.stock_access_mode),['legacy','scoped','scoped','scoped']);
  assert.deepEqual(rows.map(row=>row.stock_access_version),[1,1,1,1]);
  assert.deepEqual(rows.map(row=>row.name),['Histórica','Revogada','Expirada','Vigente']);
 }finally{await db.query('ROLLBACK');db.release();}
});

test('histórico e CSV de Stocks filtram o âmbito antes do limite e a exportação inclui os movimentos autorizados antigos',async()=>{
 const f=await scopedStockFixture();
 await f.admin.send('POST','/api/stocks/movements',{...f.entry,location_id:f.locations[1],quantity:5});
 const outside=(await f.workspace()).batches.find((batch:any)=>batch.location_id===f.locations[1]);
 await pool.query(`INSERT INTO stock_movements(item_id,kind,quantity,destination_batch_id,reason,actor_id,destination_location_path)
  SELECT $1,'entry',0.001,$2,'Ensaio autorizado de histórico '||n,$3,'Armazém central' FROM generate_series(1,305) n`,[f.itemId,f.batch.id,f.user.id]);
 await pool.query(`INSERT INTO stock_movements(item_id,kind,quantity,destination_batch_id,reason,actor_id,destination_location_path)
  SELECT $1,'entry',0.001,$2,'HISTÓRICO-EXTERNO-'||n,$3,'Laboratório de teste' FROM generate_series(1,305) n`,[f.itemId,outside.id,f.user.id]);
 await f.grant(f.locations[0]);
 const w=await f.read();assert.equal(w.movements.length,300);assert.ok(!JSON.stringify(w.movements).includes('HISTÓRICO-EXTERNO-'));
 const csv=await f.reader.send('GET','/api/stocks/export?view=movements');assert.equal(csv.statusCode,200);
 assert.equal(csv.body.split('\r\n').length,307);assert.ok(!csv.body.includes('HISTÓRICO-EXTERNO-'));
});
