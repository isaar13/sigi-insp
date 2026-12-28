import 'dotenv/config';
import {test,before,beforeEach,after} from 'node:test';
import assert from 'node:assert/strict';
import type {FastifyInstance} from 'fastify';

const testUrl=process.env.TEST_DATABASE_URL;
if(!testUrl||!new URL(testUrl).pathname.endsWith('_test'))throw Error('Defina TEST_DATABASE_URL com uma base separada cujo nome termine em _test.');
process.env.DATABASE_URL=testUrl;
process.env.SEED_PASSWORD='INSP-Teste-2026!';
process.env.UPLOAD_DIR='instance/test-uploads/node-stock-scopes';

const {pool}=await import('../../packages/database/index.js');
const {migrate,seed}=await import('../../packages/database/cli.js');
const {buildApp}=await import('../../apps/api/src/server.js');

let app:FastifyInstance;
class Browser{
 cookies=new Map<string,string>();csrf='';
 async send(method:'GET'|'POST'|'DELETE',url:string,body?:unknown){
  const response=await app.inject({method,url,headers:{cookie:[...this.cookies].map(([key,value])=>`${key}=${value}`).join(';'),'x-csrf-token':this.csrf},...(body===undefined?{}:{payload:body as any})});
  for(const cookie of response.cookies){if(cookie.maxAge===0)this.cookies.delete(cookie.name);else this.cookies.set(cookie.name,cookie.value);}
  if(url.includes('/api/state')&&response.statusCode===200)this.csrf=response.json().csrf;
  return response;
 }
 async login(alias='admin'){
  await this.send('GET','/api/state');
  const response=await this.send('POST','/api/auth/login',{email:`${alias}@insp.test`,password:'INSP-Teste-2026!'});
  assert.equal(response.statusCode,200,response.body);
  const state=await this.send('GET','/api/state');
  this.csrf=state.json().csrf;
  return this;
 }
}

before(async()=>{await migrate();app=await buildApp();});
beforeEach(async()=>{await pool.query('TRUNCATE stock_location_grants,stock_items,stock_categories,stock_locations,departments,users,vehicles,drivers,settings,files,login_attempts,scheduled_events,email_outbox RESTART IDENTITY CASCADE');await pool.query('INSERT INTO settings(id) VALUES(true)');await seed();});
after(async()=>{await app.close();await pool.end();});

test('grant ativo limita Stocks ao local e sublocais; revogação não reabre o comportamento histórico',async()=>{
 const admin=await new Browser().login(),employee=await new Browser().login('ana');
 const user=(await employee.send('GET','/api/state')).json().user;
 const adminUser=(await admin.send('GET','/api/state')).json().user;
 await pool.query("UPDATE users SET modules=array_append(modules,'stocks') WHERE id=ANY($1::int[]) AND NOT 'stocks'=ANY(modules)",[[user.id,adminUser.id]]);
 await admin.login();await employee.login('ana');
 const firstCreated=(await pool.query("INSERT INTO stock_locations(name,active) VALUES('Local autorizado do ensaio',true) RETURNING id")).rows[0];
 await pool.query("INSERT INTO stock_locations(name,active) VALUES('Local externo do ensaio',true)");
 const child=(await pool.query("INSERT INTO stock_locations(name,active,parent_id) VALUES('Sublocal autorizado do ensaio',true,$1) RETURNING id",[firstCreated.id])).rows[0];
 const locations=(await pool.query('SELECT id,name FROM stock_locations WHERE active ORDER BY id')).rows;
 assert.ok(locations.length>=2);
 const first=locations[0],today=(await pool.query('SELECT CURRENT_DATE today')).rows[0].today;
 const adminState=await admin.send('GET','/api/state');
 admin.csrf=adminState.json().csrf;
 const grant=await admin.send('POST','/api/stocks/location-grants',{user_id:user.id,location_id:first.id,role:'viewer',justification:'Atribuição técnica de ensaio por local de Stocks',valid_from:today,valid_until:null});
 assert.equal(grant.statusCode,200,grant.body);
 const restricted=await employee.send('GET','/api/stocks/workspace');
 assert.equal(restricted.statusCode,200,restricted.body);
 assert.equal(restricted.json().scope.restricted,true);
 assert.equal(restricted.json().scope.can_manage,false);
 const allLocations=(await pool.query('SELECT id,parent_id FROM stock_locations')).rows;
 const allowed=new Set<number>([first.id]);
 let expanded=true;
 while(expanded){expanded=false;for(const location of allLocations)if(location.parent_id!==null&&allowed.has(location.parent_id)&&!allowed.has(location.id)){allowed.add(location.id);expanded=true;}}
 assert.ok(restricted.json().locations.every((location:any)=>allowed.has(location.id)));
 assert.deepEqual(restricted.json().locations.map((location:any)=>location.id).sort((a:number,b:number)=>a-b),[first.id,child.id].sort((a,b)=>a-b));
 const category=await employee.send('POST','/api/stocks/categories',{name:'Não autorizado'});
 assert.equal(category.statusCode,403);
 const grants=await admin.send('GET','/api/stocks/location-grants');
 const row=grants.json().grants.find((item:any)=>item.user_id===user.id&&item.location_id===first.id&&item.revoked_at===null);
 assert.ok(row);
 const revoke=await admin.send('DELETE',`/api/stocks/location-grants/${row.id}`,{reason:'Fim do ensaio de escopo por local',expected_version:1});
 assert.equal(revoke.statusCode,200,revoke.body);
 const restored=await employee.send('GET','/api/stocks/workspace');
 assert.equal(restored.statusCode,200,restored.body);
 assert.equal(restored.json().scope.restricted,true);
 assert.deepEqual(restored.json().locations,[]);
 assert.deepEqual(restored.json().batches,[]);
 assert.deepEqual(restored.json().items,[]);
 assert.deepEqual(restored.json().movements,[]);
});
