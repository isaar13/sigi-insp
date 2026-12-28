import 'dotenv/config';
import {test,before,beforeEach,after} from 'node:test';
import assert from 'node:assert/strict';
import type {FastifyInstance} from 'fastify';

const testUrl=process.env.TEST_DATABASE_URL;
if(!testUrl||!new URL(testUrl).pathname.endsWith('_test'))throw Error('Defina TEST_DATABASE_URL com uma base separada cujo nome termine em _test.');
process.env.DATABASE_URL=testUrl;
process.env.SEED_PASSWORD='INSP-Teste-2026!';
process.env.UPLOAD_DIR='instance/test-uploads/node-delegations';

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
const today=()=>new Date().toISOString().slice(0,10);
const future=(days=30)=>new Date(Date.now()+days*86400000).toISOString().slice(0,10);
const past=(days=1)=>new Date(Date.now()-days*86400000).toISOString().slice(0,10);

before(async()=>{await migrate();app=await buildApp();});
beforeEach(async()=>{
  await pool.query('TRUNCATE stock_items,stock_categories,stock_locations,departments,users,vehicles,drivers,settings,files,login_attempts,scheduled_events,email_outbox RESTART IDENTITY CASCADE');
  await pool.query('INSERT INTO settings(id) VALUES(true)');
  await seed();
  // dar módulo procurement a admin e ana para testes de delegação
  await setModules('admin',['transport','tasks','procurement']);
  await setModules('ana',['transport','tasks','procurement']);
  await setModules('joao',['transport','tasks']);
});
after(async()=>{await app.close();await pool.end();});

test('criar delegação válida',async()=>{
  const ana=await new Browser().login('ana');
  const joaoId=await userId('joao');
  const r=await ana.send('POST','/api/delegations',{
    delegator_user_id:(await ana.state()).user.id,
    delegate_user_id:joaoId,
    scope:'transport',
    scope_ref:null,
    valid_from:today(),
    valid_until:future(),
    reason:'Ausência para formação',
  });
  assert.equal(r.statusCode,200,r.body);
  assert.ok(r.json().id>0);
});

test('listar delegações próprias',async()=>{
  const ana=await new Browser().login('ana');
  const joaoId=await userId('joao');
  const anaId=(await ana.state()).user.id;
  await ana.send('POST','/api/delegations',{delegator_user_id:anaId,delegate_user_id:joaoId,scope:'transport',scope_ref:null,valid_from:today(),valid_until:future(),reason:'Teste'});
  const r=await ana.send('GET','/api/delegations');
  assert.equal(r.statusCode,200,r.body);
  const data=r.json();
  assert.ok(Array.isArray(data.as_delegator));
  assert.ok(Array.isArray(data.as_delegate));
  assert.equal(data.as_delegator.length,1);
  assert.equal(data.as_delegator[0].delegate_user_id,joaoId);
});

test('substituto vê delegação recebida',async()=>{
  const ana=await new Browser().login('ana');
  const joao=await new Browser().login('joao');
  const anaId=(await ana.state()).user.id;
  const joaoId=(await joao.state()).user.id;
  await ana.send('POST','/api/delegations',{delegator_user_id:anaId,delegate_user_id:joaoId,scope:'transport',scope_ref:null,valid_from:today(),valid_until:future(),reason:'Ausência'});
  const r=await joao.send('GET','/api/delegations');
  assert.equal(r.statusCode,200,r.body);
  assert.equal(r.json().as_delegate.length,1);
  assert.equal(r.json().as_delegate[0].delegator_user_id,anaId);
});

test('rejeitar delegação de âmbito que o titular não possui',async()=>{
  const ana=await new Browser().login('ana');
  const joaoId=await userId('joao');
  const anaId=(await ana.state()).user.id;
  // ana não tem o módulo 'processes'
  const r=await ana.send('POST','/api/delegations',{delegator_user_id:anaId,delegate_user_id:joaoId,scope:'processes',scope_ref:null,valid_from:today(),valid_until:future(),reason:'Sem módulo'});
  assert.equal(r.statusCode,403,r.body);
});

test('rejeitar delegação a si próprio',async()=>{
  const ana=await new Browser().login('ana');
  const anaId=(await ana.state()).user.id;
  const r=await ana.send('POST','/api/delegations',{delegator_user_id:anaId,delegate_user_id:anaId,scope:'transport',scope_ref:null,valid_from:today(),valid_until:future(),reason:'Ciclo'});
  assert.equal(r.statusCode,400,r.body);
});

test('rejeitar ciclo A→B→A',async()=>{
  const ana=await new Browser().login('ana');
  const joao=await new Browser().login('joao');
  const anaId=(await ana.state()).user.id;
  const joaoId=(await joao.state()).user.id;
  // joao delega a ana em transport
  await joao.send('POST','/api/delegations',{delegator_user_id:joaoId,delegate_user_id:anaId,scope:'transport',scope_ref:null,valid_from:today(),valid_until:future(),reason:'Teste ciclo'});
  // ana tenta delegar a joao no mesmo âmbito → ciclo
  const r=await ana.send('POST','/api/delegations',{delegator_user_id:anaId,delegate_user_id:joaoId,scope:'transport',scope_ref:null,valid_from:today(),valid_until:future(),reason:'Ciclo inverso'});
  assert.equal(r.statusCode,409,r.body);
});

test('rejeitar sobreposição de delegação ativa',async()=>{
  const ana=await new Browser().login('ana');
  const joaoId=await userId('joao');
  const anaId=(await ana.state()).user.id;
  const body={delegator_user_id:anaId,delegate_user_id:joaoId,scope:'transport',scope_ref:null,valid_from:today(),valid_until:future(),reason:'Primeira'};
  assert.equal((await ana.send('POST','/api/delegations',body)).statusCode,200);
  const r=await ana.send('POST','/api/delegations',{...body,reason:'Duplicada'});
  assert.equal(r.statusCode,409,r.body);
});

test('revogar delegação preserva o registo',async()=>{
  const ana=await new Browser().login('ana');
  const joaoId=await userId('joao');
  const anaId=(await ana.state()).user.id;
  const created=await ana.send('POST','/api/delegations',{delegator_user_id:anaId,delegate_user_id:joaoId,scope:'transport',scope_ref:null,valid_from:today(),valid_until:future(),reason:'A revogar'});
  const id=created.json().id;
  const revoke=await ana.send('DELETE',`/api/delegations/${id}`,{reason:'Fim da ausência'});
  assert.equal(revoke.statusCode,200,revoke.body);
  // registo ainda aparece na listagem com revoked_at preenchido
  const list=await ana.send('GET','/api/delegations');
  const row=list.json().as_delegator.find((d:any)=>d.id===id);
  assert.ok(row,'registo deve aparecer após revogação');
  assert.ok(row.revoked_at,'revoked_at deve estar preenchido');
  assert.equal(row.revoked_reason,'Fim da ausência');
});

test('revogar duas vezes retorna 409',async()=>{
  const ana=await new Browser().login('ana');
  const joaoId=await userId('joao');
  const anaId=(await ana.state()).user.id;
  const created=await ana.send('POST','/api/delegations',{delegator_user_id:anaId,delegate_user_id:joaoId,scope:'transport',scope_ref:null,valid_from:today(),valid_until:future(),reason:'Teste'});
  const id=created.json().id;
  await ana.send('DELETE',`/api/delegations/${id}`,{reason:'Primeira revogação'});
  const r=await ana.send('DELETE',`/api/delegations/${id}`,{reason:'Segunda revogação'});
  assert.equal(r.statusCode,409,r.body);
});

test('admin pode revogar delegação de outro utilizador',async()=>{
  const ana=await new Browser().login('ana');
  const admin=await new Browser().login();
  const joaoId=await userId('joao');
  const anaId=(await ana.state()).user.id;
  const created=await ana.send('POST','/api/delegations',{delegator_user_id:anaId,delegate_user_id:joaoId,scope:'transport',scope_ref:null,valid_from:today(),valid_until:future(),reason:'Admin revoga'});
  const id=created.json().id;
  const r=await admin.send('DELETE',`/api/delegations/${id}`,{reason:'Revogada pelo admin'});
  assert.equal(r.statusCode,200,r.body);
});

test('não titular não-admin não pode revogar',async()=>{
  const ana=await new Browser().login('ana');
  const joao=await new Browser().login('joao');
  const joaoId=await userId('joao');
  const anaId=(await ana.state()).user.id;
  const created=await ana.send('POST','/api/delegations',{delegator_user_id:anaId,delegate_user_id:joaoId,scope:'transport',scope_ref:null,valid_from:today(),valid_until:future(),reason:'Só titular revoga'});
  const id=created.json().id;
  // joao é o substituto, não o titular
  const r=await joao.send('DELETE',`/api/delegations/${id}`,{reason:'Tentativa indevida'});
  assert.equal(r.statusCode,403,r.body);
});

test('delegação com valid_until no passado não aparece como ativa',async()=>{
  const ana=await new Browser().login('ana');
  const joaoId=await userId('joao');
  const anaId=(await ana.state()).user.id;
  // inserir diretamente com datas no passado
  await pool.query(
    'INSERT INTO delegations(delegator_user_id,delegate_user_id,scope,valid_from,valid_until,reason,created_by) VALUES($1,$2,$3,$4,$5,$6,$1)',
    [anaId,joaoId,'transport',past(5),past(1),'Expirada'],
  );
  const r=await ana.send('GET','/api/delegations');
  assert.equal(r.statusCode,200,r.body);
  const row=r.json().as_delegator[0];
  assert.ok(row,'registo expirado deve aparecer na listagem');
  assert.equal(row.valid_until,past(1));
});

test('delegação de outro utilizador não é criada como titular',async()=>{
  const ana=await new Browser().login('ana');
  const adminId=await userId('admin');
  const joaoId=await userId('joao');
  // ana tenta criar delegação em nome do admin
  const r=await ana.send('POST','/api/delegations',{delegator_user_id:adminId,delegate_user_id:joaoId,scope:'transport',scope_ref:null,valid_from:today(),valid_until:future(),reason:'Usurpação'});
  assert.equal(r.statusCode,403,r.body);
});

test('consulta administrativa lista todas as delegações (admin/manager)',async()=>{
  const ana=await new Browser().login('ana');
  const admin=await new Browser().login();
  const joaoId=await userId('joao');
  const anaId=(await ana.state()).user.id;
  await ana.send('POST','/api/delegations',{delegator_user_id:anaId,delegate_user_id:joaoId,scope:'transport',scope_ref:null,valid_from:today(),valid_until:future(),reason:'Para admin ver'});
  const r=await admin.send('GET','/api/delegations/admin');
  assert.equal(r.statusCode,200,r.body);
  assert.ok(r.json().delegations.length>=1);
});

test('utilizador comum não acede à consulta administrativa',async()=>{
  const joao=await new Browser().login('joao');
  const r=await joao.send('GET','/api/delegations/admin');
  assert.equal(r.statusCode,403,r.body);
});

test('sem sessão retorna 401',async()=>{
  const anon=new Browser();await anon.state();
  assert.equal((await anon.send('GET','/api/delegations')).statusCode,401);
  assert.equal((await anon.send('POST','/api/delegations',{})).statusCode,401);
});

// --- Acesso por delegação ativa ---

test('substituto acede ao módulo transport por delegação ativa',async()=>{
  const ana=await new Browser().login('ana');
  const joao=await new Browser().login('joao');
  const anaId=(await ana.state()).user.id;
  const joaoId=(await joao.state()).user.id;
  // remover transport de joao para garantir que só acede por delegação
  await setModules('joao',['tasks']);
  const start=new Date(Date.now()+3600000).toISOString();
  const end=new Date(Date.now()+7200000).toISOString();
  const url=`/api/availability?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`;
  // verificar que joao não tem acesso direto
  assert.equal((await joao.send('GET',url)).statusCode,403,'joao não deve ter acesso sem delegação');
  // ana delega transport a joao
  await ana.send('POST','/api/delegations',{delegator_user_id:anaId,delegate_user_id:joaoId,scope:'transport',scope_ref:null,valid_from:today(),valid_until:future(),reason:'Teste de acesso'});
  // joao deve agora conseguir aceder
  const r=await joao.send('GET',url);
  assert.equal(r.statusCode,200,'joao deve aceder via delegação');
});

test('acesso por delegação revogada é recusado',async()=>{
  const ana=await new Browser().login('ana');
  const joao=await new Browser().login('joao');
  const anaId=(await ana.state()).user.id;
  const joaoId=(await joao.state()).user.id;
  await setModules('joao',['tasks']);
  const start=new Date(Date.now()+3600000).toISOString();
  const end=new Date(Date.now()+7200000).toISOString();
  const url=`/api/availability?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`;
  const created=await ana.send('POST','/api/delegations',{delegator_user_id:anaId,delegate_user_id:joaoId,scope:'transport',scope_ref:null,valid_from:today(),valid_until:future(),reason:'A revogar'});
  const id=created.json().id;
  // confirmar acesso antes da revogação
  assert.equal((await joao.send('GET',url)).statusCode,200);
  // revogar
  await ana.send('DELETE',`/api/delegations/${id}`,{reason:'Revogada'});
  // depois da revogação, acesso deve ser negado
  assert.equal((await joao.send('GET',url)).statusCode,403,'acesso deve ser negado após revogação');
});

test('acesso por delegação expirada é recusado',async()=>{
  const joao=await new Browser().login('joao');
  const joaoId=(await joao.state()).user.id;
  const anaId=await userId('ana');
  await setModules('joao',['tasks']);
  // inserir delegação já expirada
  await pool.query(
    'INSERT INTO delegations(delegator_user_id,delegate_user_id,scope,valid_from,valid_until,reason,created_by) VALUES($1,$2,$3,$4,$5,$6,$1)',
    [anaId,joaoId,'transport',past(5),past(1),'Expirada'],
  );
  const start=new Date(Date.now()+3600000).toISOString();
  const end=new Date(Date.now()+7200000).toISOString();
  const url=`/api/availability?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`;
  assert.equal((await joao.send('GET',url)).statusCode,403,'delegação expirada não deve conceder acesso');
});
