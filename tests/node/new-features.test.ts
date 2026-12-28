/**
 * Testes das novas funcionalidades: auditor, executive, analytics, pilot, osTicket reply.
 */
import 'dotenv/config';
import {test,before,beforeEach,after} from 'node:test';
import assert from 'node:assert/strict';
import type {FastifyInstance} from 'fastify';

const testUrl=process.env.TEST_DATABASE_URL;
if(!testUrl||!new URL(testUrl).pathname.endsWith('_test'))throw Error('Defina TEST_DATABASE_URL com uma base separada cujo nome termine em _test.');
process.env.DATABASE_URL=testUrl;
process.env.SEED_PASSWORD='INSP-Teste-2026!';
process.env.UPLOAD_DIR='instance/test-uploads/node-new-features';

const {pool}=await import('../../packages/database/index.js');
const {migrate,seed}=await import('../../packages/database/cli.js');
const {buildApp}=await import('../../apps/api/src/server.js');

let app:FastifyInstance;

class Browser{
  cookies=new Map<string,string>();csrf='';
  async send(method:'GET'|'POST'|'PATCH'|'DELETE',url:string,body?:unknown){
    const r=await app.inject({method,url,headers:{cookie:[...this.cookies].map(([k,v])=>`${k}=${v}`).join(';'),'x-csrf-token':this.csrf},...(body===undefined?{}:{payload:body as any})});
    for(const c of r.cookies){if(c.maxAge===0)this.cookies.delete(c.name);else this.cookies.set(c.name,c.value);}
    if(url==='/api/state'&&r.statusCode===200)this.csrf=r.json().csrf;
    return r;
  }
  async state(){return(await this.send('GET','/api/state')).json();}
  async login(alias='admin',password='INSP-Teste-2026!'){await this.state();const r=await this.send('POST','/api/auth/login',{email:`${alias}@insp.test`,password});assert.equal(r.statusCode,200,r.body);await this.state();return this;}
}

before(async()=>{await migrate();app=await buildApp();});
beforeEach(async()=>{
  await pool.query('TRUNCATE stock_items,stock_categories,stock_locations,departments,users,vehicles,drivers,settings,files,login_attempts,scheduled_events,email_outbox RESTART IDENTITY CASCADE');
  // repor cenários do piloto sem apagar o checklist
  await pool.query('DELETE FROM pilot_focal_points');
  await pool.query(`UPDATE pilot_checklist SET status='pending',evidence='',notes='',executed_by=NULL,executed_at=NULL,updated_at=now()`);
  // garantir que os 12 cenários existem (inseridos pela migração, mas podem faltar se a base foi recriada)
  const scenarios=[
    ['P01','Autenticação e acesso por perfil'],['P02','Vínculo institucional e revogação'],
    ['P03','Delegação de função e acesso por substituto'],
    ['P04','Requisição de bens — fluxo completo Laboratórios → SAF → decisor → receção'],
    ['P05','Verificação de stock e movimento com origem em requisição'],
    ['P06','Expediente — processo com etapas e documentação'],
    ['P07','Férias e ausências — submissão e aprovação'],
    ['P08','Transporte — pedido, aprovação, saída e regresso'],
    ['P09','Registo de área — criar, editar, arquivar com versionamento'],
    ['P10','Painel executivo e analytics por área'],
    ['P11','Exportação de dados (CSV/JSON) e auditoria'],
    ['P12','Recuperação — aplicar backup e verificar dados anteriores'],
  ];
  for(const [id,desc] of scenarios){
    await pool.query(`INSERT INTO pilot_checklist(scenario_id,description) VALUES($1,$2) ON CONFLICT(scenario_id) DO NOTHING`,[id,desc]);
  }
  await pool.query('INSERT INTO settings(id) VALUES(true)');
  await seed();
});
after(async()=>{await app.close();await pool.end();});

// ─── SP-02.10 Perfil de auditor ───────────────────────────────────────────────

test('auditor pode consultar audit log',async()=>{
  const admin=await new Browser().login();
  // criar utilizador com role auditor
  const anaId=(await pool.query("SELECT id FROM users WHERE email='ana@insp.test'")).rows[0].id;
  await pool.query("INSERT INTO user_roles VALUES($1,'auditor')",[anaId]);
  const ana=await new Browser().login('ana');
  const r=await ana.send('GET','/api/audit?limit=10');
  assert.equal(r.statusCode,200,r.body);
  assert.ok(Array.isArray(r.json().entries));
});

test('employee sem auditor não pode consultar audit log',async()=>{
  const ana=await new Browser().login('ana');
  const r=await ana.send('GET','/api/audit?limit=10');
  assert.equal(r.statusCode,403,r.body);
});

test('admin pode consultar audit sensível',async()=>{
  const admin=await new Browser().login();
  const r=await admin.send('GET','/api/audit/sensitive');
  assert.equal(r.statusCode,200,r.body);
  assert.ok(Array.isArray(r.json().entries));
});

test('auditor não pode consultar audit sensível',async()=>{
  const anaId=(await pool.query("SELECT id FROM users WHERE email='ana@insp.test'")).rows[0].id;
  await pool.query("INSERT INTO user_roles VALUES($1,'auditor')",[anaId]);
  const ana=await new Browser().login('ana');
  const r=await ana.send('GET','/api/audit/sensitive');
  assert.equal(r.statusCode,403,r.body);
});

test('audit export disponível para admin',async()=>{
  const admin=await new Browser().login();
  const r=await admin.send('GET','/api/audit/export?limit=10');
  assert.equal(r.statusCode,200,r.body);
  assert.ok(r.headers['content-type']?.includes('csv'));
});

// ─── SP-13.05 Painel executivo ────────────────────────────────────────────────

test('admin acede ao painel executivo',async()=>{
  const admin=await new Browser().login();
  const r=await admin.send('GET','/api/executive/summary');
  assert.equal(r.statusCode,200,r.body);
  const body=r.json();
  assert.ok('requisitions' in body);
  assert.ok('processes' in body);
  assert.ok('tasks' in body);
  assert.ok('generated_at' in body);
});

test('employee sem vínculo ao conselho não acede ao painel executivo',async()=>{
  const ana=await new Browser().login('ana');
  const r=await ana.send('GET','/api/executive/summary');
  assert.equal(r.statusCode,403,r.body);
});

// ─── Analytics por área ───────────────────────────────────────────────────────

test('analytics de área retorna estrutura correcta para admin',async()=>{
  const admin=await new Browser().login();
  await admin.send('POST','/api/institutional/initialize',{});
  const r=await admin.send('GET','/api/institutional/workspaces/saf/analytics');
  assert.equal(r.statusCode,200,r.body);
  const body=r.json();
  assert.equal(body.workspace_code,'saf');
  assert.ok('counts' in body);
  assert.ok('by_type' in body);
  assert.ok('financial' in body);
  assert.ok('contracts' in body);
});

test('analytics de laboratorios inclui métricas de equipamento',async()=>{
  const admin=await new Browser().login();
  await admin.send('POST','/api/institutional/initialize',{});
  const r=await admin.send('GET','/api/institutional/workspaces/laboratorios/analytics');
  assert.equal(r.statusCode,200,r.body);
  assert.ok('equipment' in r.json());
});

test('analytics sem vínculo retorna 403',async()=>{
  const admin=await new Browser().login();
  await admin.send('POST','/api/institutional/initialize',{});
  const ana=await new Browser().login('ana');
  const r=await ana.send('GET','/api/institutional/workspaces/saf/analytics');
  assert.equal(r.statusCode,403,r.body);
});

// ─── SP-20.04–07 Piloto ──────────────────────────────────────────────────────

test('admin consulta status do piloto',async()=>{
  const admin=await new Browser().login();
  const r=await admin.send('GET','/api/pilot/status');
  assert.equal(r.statusCode,200,r.body);
  const body=r.json();
  assert.ok('checklist' in body);
  assert.ok('summary' in body);
  assert.equal(body.checklist.length,12,'deve ter 12 cenários P01–P12');
});

test('admin regista ponto focal',async()=>{
  const admin=await new Browser().login();
  await admin.send('POST','/api/institutional/initialize',{});
  const anaId=(await pool.query("SELECT id FROM users WHERE email='ana@insp.test'")).rows[0].id;
  const r=await admin.send('POST','/api/pilot/focal-points',{workspace_code:'saf',user_id:anaId,role:'focal_point',notes:'Ponto focal do SAF para piloto'});
  assert.equal(r.statusCode,200,r.body);
});

test('admin actualiza cenário do piloto',async()=>{
  const admin=await new Browser().login();
  const r=await admin.send('PATCH','/api/pilot/checklist/P01',{status:'passed',evidence:'Login testado com 3 contas distintas.',notes:'Sem anomalias.'});
  assert.equal(r.statusCode,200,r.body);
  const status=await admin.send('GET','/api/pilot/status');
  const p01=status.json().checklist.find((c:any)=>c.scenario_id==='P01');
  assert.equal(p01.status,'passed');
});

test('employee não acede ao piloto',async()=>{
  const ana=await new Browser().login('ana');
  const r=await ana.send('GET','/api/pilot/status');
  assert.equal(r.statusCode,403,r.body);
});

// ─── SP-10.04 Circuito osTicket ──────────────────────────────────────────────

test('reply a ticket retorna 404 se integração não activa',async()=>{
  // sem INSP_INTEGRATIONS_ENABLED
  const original=process.env.INSP_INTEGRATIONS_ENABLED;
  process.env.INSP_INTEGRATIONS_ENABLED='0';
  try{
    await pool.query("UPDATE users SET modules=array_append(modules,'suporte') WHERE email='ana@insp.test'");
    const ana=await new Browser().login('ana');
    const r=await ana.send('POST','/api/integrations/tickets/1/reply',{message:'Teste',type:'reply'});
    assert.equal(r.statusCode,404,r.body);
  }finally{
    if(original!==undefined)process.env.INSP_INTEGRATIONS_ENABLED=original;
  }
});

// ─── SP-08.06 Ligação stock ↔ requisição ─────────────────────────────────────

test('movimentos por requisição retorna lista vazia para requisição inexistente',async()=>{
  await pool.query("UPDATE users SET modules=array_append(modules,'stocks') WHERE email='admin@insp.test'");
  const admin=await new Browser().login();
  const r=await admin.send('GET','/api/stocks/movements/by-requisition/9999');
  assert.equal(r.statusCode,200,r.body);
  assert.deepEqual(r.json().movements,[]);
});
