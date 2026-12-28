import 'dotenv/config';
import {test,before,beforeEach,after} from 'node:test';
import assert from 'node:assert/strict';
import type {FastifyInstance} from 'fastify';

const testUrl=process.env.TEST_DATABASE_URL;
if(!testUrl||!new URL(testUrl).pathname.endsWith('_test'))throw Error('Defina TEST_DATABASE_URL com uma base separada cujo nome termine em _test.');
process.env.DATABASE_URL=testUrl;
process.env.SEED_PASSWORD='INSP-Teste-2026!';
process.env.UPLOAD_DIR='instance/test-uploads/node-search';

const {pool}=await import('../../packages/database/index.js');
const {migrate,seed}=await import('../../packages/database/cli.js');
const {buildApp}=await import('../../apps/api/src/server.js');

let app:FastifyInstance;

class Browser{
  cookies=new Map<string,string>();csrf='';
  async send(method:'GET'|'POST'|'PATCH'|'DELETE',url:string,body?:unknown){
    const response=await app.inject({method,url,headers:{cookie:[...this.cookies].map(([k,v])=>`${k}=${v}`).join(';'),'x-csrf-token':this.csrf},...(body===undefined?{}:{payload:body as any})});
    for(const c of response.cookies){if(c.maxAge===0)this.cookies.delete(c.name);else this.cookies.set(c.name,c.value);}
    if(url==='/api/state'&&response.statusCode===200)this.csrf=response.json().csrf;
    return response;
  }
  async state(){return(await this.send('GET','/api/state')).json();}
  async login(alias='admin',password='INSP-Teste-2026!'){await this.state();const r=await this.send('POST','/api/auth/login',{email:`${alias}@insp.test`,password});assert.equal(r.statusCode,200,r.body);await this.state();return this;}
}

const setModules=async(alias:string,modules:string[])=>pool.query('UPDATE users SET modules=$1 WHERE email=$2',[modules,`${alias}@insp.test`]);
const userId=async(alias:string)=>(await pool.query('SELECT id FROM users WHERE email=$1',[`${alias}@insp.test`])).rows[0].id as number;

before(async()=>{await migrate();app=await buildApp();});
beforeEach(async()=>{
  await pool.query('TRUNCATE stock_items,stock_categories,stock_locations,departments,users,vehicles,drivers,settings,files,login_attempts,scheduled_events,email_outbox RESTART IDENTITY CASCADE');
  await pool.query('INSERT INTO settings(id) VALUES(true)');
  await seed();
  await setModules('ana',['transport','tasks','procurement','processes']);
  await setModules('joao',['transport','tasks']);
});
after(async()=>{await app.close();await pool.end();});

test('sem sessão retorna 401',async()=>{
  const anon=new Browser();await anon.state();
  const r=await anon.send('GET','/api/search?q=teste');
  assert.equal(r.statusCode,401);
});

test('termo vazio retorna 400',async()=>{
  const ana=await new Browser().login('ana');
  const r=await ana.send('GET','/api/search?q=');
  assert.equal(r.statusCode,400,r.body);
});

test('termo demasiado longo retorna 400',async()=>{
  const ana=await new Browser().login('ana');
  const r=await ana.send('GET','/api/search?q='+'x'.repeat(201));
  assert.equal(r.statusCode,400,r.body);
});

test('pesquisa sem resultados retorna estrutura vazia',async()=>{
  const ana=await new Browser().login('ana');
  const r=await ana.send('GET','/api/search?q=termoinexistentexyz123');
  assert.equal(r.statusCode,200,r.body);
  const body=r.json();
  assert.equal(body.total,0);
  assert.ok(Array.isArray(body.results));
  assert.deepEqual(body.results,[]);
  assert.ok(Array.isArray(body.excluded_modules));
  assert.ok(body.excluded_modules.includes('documents'));
});

test('pesquisa encontra requisição pelo título',async()=>{
  const ana=await new Browser().login('ana');
  const anaId=await userId('ana');
  const deptId=(await pool.query('SELECT department_id FROM users WHERE id=$1',[anaId])).rows[0].department_id;
  await pool.query(
    "INSERT INTO procurement_requisitions(request_type,requester_id,department_id,title,justification) VALUES('goods',$1,$2,'Reagentes para laboratório clínico','Necessário para análises')",
    [anaId,deptId],
  );
  const r=await ana.send('GET','/api/search?q=Reagentes&modules=requisitions');
  assert.equal(r.statusCode,200,r.body);
  const body=r.json();
  assert.ok(body.total>=1,'deve encontrar pelo menos uma requisição');
  assert.ok(body.results.some((x:any)=>x.kind==='requisition'&&x.title.includes('Reagentes')));
});

test('pesquisa encontra processo pelo assunto',async()=>{
  const ana=await new Browser().login('ana');
  const anaId=await userId('ana');
  const deptId=(await pool.query('SELECT department_id FROM users WHERE id=$1',[anaId])).rows[0].department_id;
  const typeId=(await pool.query("SELECT id FROM process_types LIMIT 1")).rows[0]?.id;
  if(!typeId){// sem tipos de processo no seed, saltar
    return;
  }
  await pool.query(
    "INSERT INTO administrative_processes(type_id,owner_id,registered_by,department_id,applicant_name,subject,confidentiality) VALUES($1,$2,$2,$3,'Ana Tavares','Pedido de licença especial','institutional')",
    [typeId,anaId,deptId],
  );
  const r=await ana.send('GET','/api/search?q=licença especial&modules=processes');
  assert.equal(r.statusCode,200,r.body);
  const body=r.json();
  assert.ok(body.total>=1,'deve encontrar o processo pelo assunto');
  assert.ok(body.results.some((x:any)=>x.kind==='process'&&x.title.includes('licença')));
});

test('pesquisa encontra tarefa pelo título',async()=>{
  const ana=await new Browser().login('ana');
  const anaId=await userId('ana');
  const unitId=(await pool.query('SELECT id FROM task_units LIMIT 1')).rows[0].id;
  await pool.query(
    "INSERT INTO tasks(title,description,unit_id,created_by,assignee_id,priority,due_date) VALUES('Revisão do protocolo de ensaio laboratorial','Detalhe da revisão',$1,$2,$2,'medium',CURRENT_DATE+5)",
    [unitId,anaId],
  );
  const r=await ana.send('GET','/api/search?q=protocolo&modules=tasks');
  assert.equal(r.statusCode,200,r.body);
  const body=r.json();
  assert.ok(body.total>=1,'deve encontrar a tarefa pelo título');
  assert.ok(body.results.some((x:any)=>x.kind==='task'&&x.title.includes('protocolo')));
});

test('não devolve requisições de outro utilizador',async()=>{
  const ana=await new Browser().login('ana');
  const joao=await new Browser().login('joao');
  const joaoId=await userId('joao');
  const deptId=(await pool.query('SELECT department_id FROM users WHERE id=$1',[joaoId])).rows[0].department_id;
  await pool.query(
    "INSERT INTO procurement_requisitions(request_type,requester_id,department_id,title) VALUES('goods',$1,$2,'Equipamento exclusivo do João')",
    [joaoId,deptId],
  );
  // joao não tem módulo procurement
  const rJoao=await joao.send('GET','/api/search?q=Equipamento exclusivo&modules=requisitions');
  assert.equal(rJoao.statusCode,200,rJoao.body);
  assert.equal(rJoao.json().total,0,'utilizador sem módulo não deve ver requisições');
  // ana tem procurement mas não é a requisitante
  await setModules('ana',['transport','tasks','procurement','processes']);
  const rAna=await ana.send('GET','/api/search?q=Equipamento exclusivo&modules=requisitions');
  assert.equal(rAna.statusCode,200,rAna.body);
  assert.equal(rAna.json().total,0,'ana não deve ver requisições de joao');
});

test('módulo sem acesso não devolve resultados',async()=>{
  const joao=await new Browser().login('joao');
  // joao tem tasks e transport, não tem procurement nem processes
  const r=await joao.send('GET','/api/search?q=teste&modules=requisitions,processes');
  assert.equal(r.statusCode,200,r.body);
  assert.equal(r.json().total,0,'utilizador sem módulos não deve ver resultados');
});

test('limite é respeitado',async()=>{
  const ana=await new Browser().login('ana');
  const anaId=await userId('ana');
  const unitId=(await pool.query('SELECT id FROM task_units LIMIT 1')).rows[0].id;
  // criar 10 tarefas com título pesquisável
  for(let i=0;i<10;i++){
    await pool.query(
      "INSERT INTO tasks(title,unit_id,created_by,assignee_id,priority,due_date) VALUES($1,$2,$3,$3,'medium',CURRENT_DATE+5)",
      [`Tarefa pesquisável número ${i}`,unitId,anaId],
    );
  }
  const r=await ana.send('GET','/api/search?q=pesquisável&modules=tasks&limit=3');
  assert.equal(r.statusCode,200,r.body);
  assert.ok(r.json().results.length<=3,'resultado deve respeitar o limite');
});

test('resposta inclui campos obrigatórios',async()=>{
  const ana=await new Browser().login('ana');
  const r=await ana.send('GET','/api/search?q=teste');
  assert.equal(r.statusCode,200,r.body);
  const body=r.json();
  assert.ok('query' in body);
  assert.ok('total' in body);
  assert.ok('results' in body);
  assert.ok('excluded_modules' in body);
  assert.equal(body.query,'teste');
});
