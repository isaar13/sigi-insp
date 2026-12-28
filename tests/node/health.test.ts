import 'dotenv/config';
import {test,before,beforeEach,after} from 'node:test';
import assert from 'node:assert/strict';
import type {FastifyInstance} from 'fastify';

const testUrl=process.env.TEST_DATABASE_URL;
if(!testUrl||!new URL(testUrl).pathname.endsWith('_test'))throw Error('Defina TEST_DATABASE_URL com uma base separada cujo nome termine em _test.');
process.env.DATABASE_URL=testUrl;
process.env.SEED_PASSWORD='INSP-Teste-2026!';
process.env.UPLOAD_DIR='instance/test-uploads/node-health';

const {pool}=await import('../../packages/database/index.js');
const {migrate,seed}=await import('../../packages/database/cli.js');
const {buildApp}=await import('../../apps/api/src/server.js');
const {schedule}=await import('../../apps/worker/src/index.js');

let app:FastifyInstance;

before(async()=>{await migrate();app=await buildApp();});
beforeEach(async()=>{
  await pool.query('TRUNCATE stock_items,stock_categories,stock_locations,departments,users,vehicles,drivers,settings,files,login_attempts,scheduled_events,email_outbox RESTART IDENTITY CASCADE');
  await pool.query('DELETE FROM health_checks');
  await pool.query('INSERT INTO settings(id) VALUES(true)');
  await seed();
});
after(async()=>{await app.close();await pool.end();});

test('/health retorna ok com base acessível',async()=>{
  const r=await app.inject({method:'GET',url:'/health'});
  assert.equal(r.statusCode,200,r.body);
  assert.equal(r.json().status,'ok');
});

test('/health/detail retorna estrutura completa',async()=>{
  const r=await app.inject({method:'GET',url:'/health/detail'});
  assert.equal(r.statusCode,200,r.body);
  const body=r.json();
  assert.ok('status' in body,'deve ter campo status');
  assert.ok('database' in body,'deve ter campo database');
  assert.ok('email_queue' in body,'deve ter campo email_queue');
  assert.ok('worker' in body,'deve ter campo worker');
  assert.equal(body.database.status,'ok');
  assert.ok(typeof body.database.latency_ms==='number','latência deve ser número');
  assert.ok(body.database.latency_ms>=0,'latência deve ser não-negativa');
  assert.ok(typeof body.email_queue.pending==='number','pending deve ser número');
});

test('/health/detail com fila vazia reporta status ok',async()=>{
  const r=await app.inject({method:'GET',url:'/health/detail'});
  assert.equal(r.statusCode,200,r.body);
  const body=r.json();
  assert.equal(body.status,'ok');
  assert.equal(body.email_queue.pending,0);
});

test('/health/detail com fila grande reporta warning',async()=>{
  // inserir 51 mensagens pendentes na fila
  for(let i=0;i<51;i++){
    await pool.query(
      "INSERT INTO email_outbox(user_id,module,recipient,subject,body,next_attempt_at) VALUES(1,NULL,'test@example.com','Assunto','Corpo',now())",
    );
  }
  const r=await app.inject({method:'GET',url:'/health/detail'});
  assert.equal(r.statusCode,200,r.body);
  const body=r.json();
  assert.equal(body.status,'warning');
  assert.ok(body.email_queue.pending>=51);
});

test('/health/detail sem execução do worker reporta last_run null',async()=>{
  const r=await app.inject({method:'GET',url:'/health/detail'});
  assert.equal(r.statusCode,200,r.body);
  const body=r.json();
  assert.equal(body.worker.last_run,null);
  assert.equal(body.worker.last_status,null);
});

test('worker regista execução em health_checks',async()=>{
  await schedule();
  const rows=(await pool.query("SELECT * FROM health_checks WHERE component='worker' ORDER BY checked_at DESC LIMIT 1")).rows;
  assert.equal(rows.length,1,'deve existir um registo após schedule()');
  assert.equal(rows[0].component,'worker');
  assert.ok(['ok','warning'].includes(rows[0].status));
});

test('/health/detail após worker reporta last_run preenchido',async()=>{
  await schedule();
  const r=await app.inject({method:'GET',url:'/health/detail'});
  assert.equal(r.statusCode,200,r.body);
  const body=r.json();
  assert.ok(body.worker.last_run!==null,'last_run deve estar preenchido após schedule()');
  assert.ok(['ok','warning'].includes(body.worker.last_status));
});

test('worker limpa health_checks com mais de 7 dias',async()=>{
  // inserir registo antigo
  await pool.query("INSERT INTO health_checks(component,status,checked_at) VALUES('worker','ok',now()-interval '8 days')");
  const before_count=(await pool.query('SELECT COUNT(*) n FROM health_checks')).rows[0].n;
  assert.equal(Number(before_count),1);
  await schedule();
  const after_rows=(await pool.query("SELECT checked_at FROM health_checks WHERE component='worker' ORDER BY checked_at")).rows;
  // o registo antigo deve ter sido removido; só deve existir o da execução atual
  assert.ok(after_rows.every((r:any)=>new Date(r.checked_at)>new Date(Date.now()-7*86400000-1000)),'registos com mais de 7 dias devem ser removidos');
});
