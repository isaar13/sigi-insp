import {test} from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import {ZodError} from 'zod';
import {integrationRoutes} from '../../apps/api/src/integration-routes.js';
import type {CurrentUser} from '../../packages/shared/index.js';
const asset=(id:number)=>({id,tag:'EQ-'+id,name:'Equipamento',model:'Teste',category:'Tablets',status:'Disponível',url:'http://inventory.test/hardware/'+id});
const history={status:'ready' as const,entries:[{id:1,date:'2026-11-02 10:00:00',action:'Alocação',actor:'TI'}],total:1,offset:0,message:'Histórico'};
test('IT access is independent of portal administration; every route enforces the selected scope',async()=>{
 const saved=process.env.INSP_INTEGRATIONS_ENABLED;process.env.INSP_INTEGRATIONS_ENABLED='1';
 let user:CurrentUser={id:1,name:'Consulta INSP',email:'own@insp.test',roles:['admin'],modules:['patrimonio','suporte'],department:null,department_id:null,must_change_password:false,integration_role:'viewer'};
 const calls:any[]=[];const app=Fastify();app.addHook('preHandler',async req=>{req.user=user;});app.setErrorHandler((e,_,reply)=>reply.code((e instanceof ZodError?400:(e as any).statusCode||500)).send({message:(e as Error).message}));
 await integrationRoutes(app,{
  assignedEquipment:async(email,_env,_fetch,scope)=>{calls.push(['equipment',email,scope]);return {status:'ready',scope,total:scope==='inventory'?2:1,equipment:scope==='inventory'?[asset(1),asset(2)]:[asset(1)],message:''};},
  equipmentHistory:async(id,offset)=>{calls.push(['equipmentHistory',id,offset]);return {...history,offset:offset||0};},
  supportTickets:async(email,_name,_env,scope)=>{calls.push(['tickets',email,scope]);return {status:'ready',scope:scope||'mine',tickets:[],total:0,message:''};},
  ticketHistory:async(email,id,scope,offset)=>{calls.push(['ticketHistory',email,id,scope]);return {...history,denied:scope==='mine'&&id!==11,offset:offset||0};},
  createSupportTicket:async(email,name,subject,message,_env,_fetch,topicId,priorityId)=>{calls.push(['create',email,name,subject,message,topicId,priorityId]);return {number:'INSP-TEST-001',message:'Criado'};},
 });
 try{
  const config=(await app.inject('/api/integrations')).json();assert.equal(config.canOpenPlatforms,false);assert.equal(config.patrimonio.url,'');assert.equal(config.suporte.url,'');
  const inventory=(await app.inject('/api/integrations/equipment?scope=inventory&email=other@insp.test')).json();assert.equal(inventory.equipment.length,2);assert(inventory.equipment.every((e:any)=>e.url===''));assert.deepEqual(calls.at(-1),['equipment','own@insp.test','inventory']);
  assert.equal((await app.inject('/api/integrations/equipment/2/history')).statusCode,200);
  await app.inject('/api/integrations/tickets?scope=inventory');assert.deepEqual(calls.at(-1),['tickets','own@insp.test','mine']);
  assert.equal((await app.inject('/api/integrations/tickets/12/history?scope=inventory')).statusCode,404);assert.equal((await app.inject('/api/integrations/tickets/11/history')).statusCode,200);
  user={...user,integration_role:'user'};
  assert.equal((await app.inject('/api/integrations/equipment/2/history')).statusCode,404);assert.equal((await app.inject('/api/integrations/equipment/1/history')).statusCode,200);
  const response=await app.inject({method:'POST',url:'/api/integrations/tickets',payload:{subject:'Avaria no tablet',message:'O tablet não liga.',topicId:11,priorityId:3}});
  assert.equal(response.statusCode,201);assert.deepEqual(calls.at(-1),['create','own@insp.test','Consulta INSP','Avaria no tablet','O tablet não liga.',11,3]);
  assert.equal((await app.inject({method:'POST',url:'/api/integrations/tickets',payload:{subject:'Avaria no tablet',message:'O tablet não liga.',topicId:0,priorityId:3}})).statusCode,400);
  assert.equal((await app.inject({method:'POST',url:'/api/integrations/tickets',payload:{subject:'',message:''}})).statusCode,400);
  user={...user,integration_role:'it_admin',roles:['employee']};
  assert.equal((await app.inject('/api/integrations')).json().canOpenPlatforms,true);
  assert.equal((await app.inject('/api/integrations/equipment')).json().equipment[0].url,'http://inventory.test/hardware/1');
  await app.inject('/api/integrations/tickets');assert.deepEqual(calls.at(-1),['tickets','own@insp.test','inventory']);assert.equal((await app.inject('/api/integrations/tickets/12/history')).statusCode,200);
  user={...user,modules:[]};
  for(const url of ['/api/integrations/equipment','/api/integrations/equipment/1/history','/api/integrations/tickets','/api/integrations/tickets/11/history'])assert.equal((await app.inject(url)).statusCode,403);
  user={...user,modules:['patrimonio']};assert.equal((await app.inject('/api/integrations/equipment/1/history?offset=-1')).statusCode,400);
 }finally{await app.close();if(saved===undefined)delete process.env.INSP_INTEGRATIONS_ENABLED;else process.env.INSP_INTEGRATIONS_ENABLED=saved;}
});
