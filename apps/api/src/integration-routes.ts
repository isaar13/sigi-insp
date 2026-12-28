import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {canOpenExternalPlatforms,canReadInventory} from '../../../packages/shared/integrations.js';
import {requireModule,requireUser,fail} from './security.js';
import {externalPlatforms,platformsForUser,assignedEquipment,supportTickets,createSupportTicket,equipmentHistory,ticketHistory,checkoutAsset,checkinAsset,replyToTicket} from './integrations.js';
const defaults={assignedEquipment,supportTickets,createSupportTicket,equipmentHistory,ticketHistory,checkoutAsset,checkinAsset,replyToTicket};
export async function integrationRoutes(app:FastifyInstance,overrides:Partial<typeof defaults>={}){
 const service={...defaults,...overrides};
 const checkEnabled=()=>{if(!externalPlatforms().enabled)fail(404,'A integração não está ativa neste portal.');};
 const params=(request:any)=>({id:z.coerce.number().int().positive().parse(request.params.id),offset:z.coerce.number().int().min(0).max(100000).default(0).parse(request.query.offset)});
 app.get('/api/integrations',async request=>platformsForUser(requireUser(request)));
 app.get('/api/integrations/equipment',async request=>{
  const user=requireModule(request,'patrimonio');checkEnabled();
  const data=await service.assignedEquipment(user.email,process.env,fetch,canReadInventory(user)?'inventory':'mine');
  return {...data,equipment:data.equipment.map(item=>({...item,url:canOpenExternalPlatforms(user)?item.url:''}))};
 });
 app.get('/api/integrations/equipment/:id/history',async request=>{
  const user=requireModule(request,'patrimonio');checkEnabled();const {id,offset}=params(request);
  const allowed=await service.assignedEquipment(user.email,process.env,fetch,canReadInventory(user)?'inventory':'mine');
  if(allowed.status!=='ready')return {status:'unavailable',entries:[],total:0,offset,message:'Não foi possível confirmar o acesso ao equipamento.'};
  if(!allowed.equipment.some(item=>item.id===id))fail(404,'Equipamento inexistente ou sem acesso.');
  return service.equipmentHistory(id,offset);
 });
 app.get('/api/integrations/tickets',async request=>{
  const user=requireModule(request,'suporte');checkEnabled();
  const data=await service.supportTickets(user.email,user.name,process.env,canOpenExternalPlatforms(user)?'inventory':'mine');
  return {...data,tickets:data.tickets.map(item=>({...item,url:''}))};
 });
 app.get('/api/integrations/tickets/:id/history',async request=>{
  const user=requireModule(request,'suporte');checkEnabled();const {id,offset}=params(request);
  const data=await service.ticketHistory(user.email,id,canOpenExternalPlatforms(user)?'inventory':'mine',offset);
  if(data.denied)fail(404,'Pedido inexistente ou sem acesso.');
  return data;
 });
 app.post('/api/integrations/tickets',async(request,reply)=>{
  const user=requireModule(request,'suporte');checkEnabled();
  const body=z.object({subject:z.string().trim().min(3).max(160),message:z.string().trim().min(5).max(4000),topicId:z.number().int().positive().optional(),priorityId:z.number().int().positive().optional()}).strict().parse(request.body);
  const result=await service.createSupportTicket(user.email,user.name,body.subject,body.message,process.env,fetch,body.topicId,body.priorityId);
  return reply.code(result.number?201:502).send(result);
 });
 /** POST /api/integrations/equipment/:id/checkout — atribuir ativo a utilizador. SP-09.04. */
 app.post('/api/integrations/equipment/:id/checkout',async request=>{
  const user=requireModule(request,'patrimonio');checkEnabled();
  const {id}=params(request);
  const body=z.object({to_email:z.string().email(),note:z.string().trim().max(250).default('')}).parse(request.body);
  const result=await service.checkoutAsset(id,body.to_email,body.note||`Atribuição registada por ${user.name}`);
  if(!result.ok)fail(502,result.message);
  return {message:result.message};
 });
 /** POST /api/integrations/equipment/:id/checkin — devolver ativo. SP-09.04. */
 app.post('/api/integrations/equipment/:id/checkin',async request=>{
  const user=requireModule(request,'patrimonio');checkEnabled();
  const {id}=params(request);
  const body=z.object({note:z.string().trim().max(250).default('')}).parse(request.body??{});
  const result=await service.checkinAsset(id,body.note||`Devolução registada por ${user.name}`);
  if(!result.ok)fail(502,result.message);
  return {message:result.message};
 });
 /** POST /api/integrations/tickets/:id/reply — responder a pedido osTicket. SP-10.04. */
 app.post('/api/integrations/tickets/:id/reply',async request=>{
  const user=requireModule(request,'suporte');checkEnabled();
  const {id}=params(request);
  const body=z.object({message:z.string().trim().min(2).max(4000),type:z.enum(['reply','note']).default('reply')}).parse(request.body);
  const result=await service.replyToTicket(id,body.message,body.type);
  if(!result.ok)fail(502,result.message);
  return {message:result.message};
 });
}
