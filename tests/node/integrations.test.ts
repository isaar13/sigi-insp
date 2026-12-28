import {test} from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import {ZodError} from 'zod';
import {assignedEquipment,externalPlatforms} from '../../apps/api/src/integrations.js';
import {integrationRoutes} from '../../apps/api/src/integration-routes.js';
const env={INSP_INTEGRATIONS_ENABLED:'1',SNIPEIT_URL:'http://inventory.test:8000',OSTICKET_URL:'http://support.test:8080',SNIPEIT_READ_TOKEN:'test-secret',OSTICKET_API_KEY:'test-support-key'};
const asset=(id=1,user=7,type='user')=>({id,asset_tag:'TAB-INSP-01',name:'Tablet',assigned_to:{id:user,type},model:{name:'Samsung'},category:{name:'Tablets'},status_label:{name:'Atribuído'},notes:'private',custom_fields:{IMEI:'private'}});
function fake(users:any[],pages:any[][]=[[asset()]]){
 const calls:{url:URL;options:RequestInit}[]=[];
 const fetcher=(async(input:any,options:any)=>{const url=new URL(String(input));calls.push({url,options});const userRequest=url.pathname.endsWith('/users');const rows=userRequest?users:pages[Number(url.searchParams.get('offset'))/100];return new Response(JSON.stringify({rows,total:userRequest?users.length:pages.flat().length}),{status:200,headers:{'Content-Type':'application/json'}});}) as typeof fetch;
 return {calls,fetcher};
}
test('disabled and missing credentials never contact upstream',async()=>{
 const fetcher=(async()=>{throw Error('must not fetch');}) as typeof fetch;
 assert.equal(externalPlatforms({}).enabled,false);
 assert.equal(externalPlatforms({}).patrimonio.url,'http://10.72.48.52:8000');
 assert.equal(externalPlatforms({}).suporte.url,'http://10.72.48.52:8080');
 assert.equal((await assignedEquipment('a@insp.test',{},fetcher)).status,'not_configured');
 assert.equal((await assignedEquipment('a@insp.test',{...env,SNIPEIT_READ_TOKEN:''},fetcher)).status,'not_configured');
});
test('exact email mapping, GET-only and minimum equipment fields',async()=>{
 const f=fake([{id:8,email:'other@insp.test'},{id:7,email:'ANA@insp.test'}]);
 const result=await assignedEquipment('ana@insp.test',env,f.fetcher);
 assert.equal(result.status,'ready');assert.equal(result.total,1);
 assert.equal(result.equipment[0].url,'http://inventory.test:8000/hardware/1');
 assert(!JSON.stringify(result).includes('private'));
 assert.equal(f.calls[0].url.searchParams.get('search'),'ana@insp.test');
 assert.equal(f.calls[1].url.searchParams.get('assigned_to'),'7');
 assert.equal(f.calls[1].url.searchParams.get('assigned_type'),'App\\Models\\User');
 assert(f.calls.every(c=>c.options.method==='GET'&&c.options.redirect==='error'));
 assert.equal((f.calls[0].options.headers as any).Authorization,'Bearer test-secret');
});
test('unmatched and ambiguous emails never query assets',async()=>{
 for(const [users,status] of [[[{id:7,email:'ana2@insp.test'}],'unmatched'],[[{id:7,email:'ana@insp.test'},{id:8,email:'ANA@insp.test'}],'ambiguous']] as const){
  const f=fake([...users]);assert.equal((await assignedEquipment('ana@insp.test',env,f.fetcher)).status,status);assert.equal(f.calls.length,1);
 }
});
test('ignored filters and assignments to locations or assets fail closed',async()=>{
 for(const row of [asset(1,99),asset(1,7,'asset'),asset(1,7,'location')]){
  const f=fake([{id:7,email:'ana@insp.test'}],[[row]]);const result=await assignedEquipment('ana@insp.test',env,f.fetcher);
  assert.equal(result.status,'unavailable');assert.deepEqual(result.equipment,[]);
 }
});
test('pagination returns all assignments',async()=>{
 const f=fake([{id:7,email:'ana@insp.test'}],[Array.from({length:100},(_,i)=>asset(i+1)),[asset(101)]]);
 const result=await assignedEquipment('ana@insp.test',env,f.fetcher);assert.equal(result.total,101);assert.equal(result.equipment.length,101);assert.equal(f.calls[2].url.searchParams.get('offset'),'100');
});
test('upstream error does not expose secrets',async()=>{
 const result=await assignedEquipment('ana@insp.test',env,(async()=>{throw Error('test-secret');}) as typeof fetch);
 assert.equal(result.status,'unavailable');assert(!JSON.stringify(result).includes('test-secret'));
});
test('integration routes require session and authorized modules',async()=>{
 const previous=process.env.INSP_INTEGRATIONS_ENABLED;process.env.INSP_INTEGRATIONS_ENABLED='1';
 const app=Fastify();let user:any=null;
 app.addHook('preHandler',async request=>{request.user=user;});
 app.setErrorHandler((error,_,reply)=>reply.code((error instanceof ZodError?400:(error as any).statusCode||500)).send({message:(error as Error).message}));
 await integrationRoutes(app);
 try {
  assert.equal((await app.inject('/api/integrations')).statusCode,401);
  assert.equal((await app.inject('/api/integrations/equipment')).statusCode,401);
  user={email:'ana@insp.test',modules:['suporte']};
  assert.equal((await app.inject('/api/integrations/equipment?email=other@insp.test')).statusCode,403);
  const config=(await app.inject('/api/integrations')).json();assert.equal(config.patrimonio.url,'');assert(!JSON.stringify(config).includes('test-secret'));
  assert.equal((await app.inject({method:'POST',url:'/api/integrations/tickets',payload:{}})).statusCode,400);
 }finally{await app.close();if(previous===undefined)delete process.env.INSP_INTEGRATIONS_ENABLED;else process.env.INSP_INTEGRATIONS_ENABLED=previous;}
});
