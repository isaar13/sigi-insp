import 'dotenv/config';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';
import {ZodError} from 'zod';
import path from 'node:path';
import {readFile} from 'node:fs/promises';
import {auth,requireModule,requireModuleOrDelegation} from './security.js';
import {integrationRoutes} from './integration-routes.js';
import {authRoutes} from './auth-routes.js';
import {managementRoutes} from './management-routes.js';
import {fleetRoutes} from './fleet-routes.js';
import {requestRoutes} from './request-routes.js';
import {stateRoutes} from './state.js';
import {avatarRoutes} from './avatar-routes.js';
import {institutionalRoutes} from './institutional-routes.js';
import {taskRoutes} from './task-routes.js';
import {stockRoutes} from './stock-routes.js';
import {procurementRoutes} from './procurement-routes.js';
import {processRoutes} from './process-routes.js';
import {hrRoutes} from './hr-routes.js';
import {reportRoutes} from './report-routes.js';
import {pool} from '../../../packages/database/index.js';
import {mandateDemoEnabled} from './mandate-demo.js';
import {delegationRoutes} from './delegation-routes.js';
import {searchRoutes} from './search-routes.js';
import {mfaRoutes} from './mfa-routes.js';
import {auditRoutes} from './audit-routes.js';
import {executiveRoutes} from './executive-routes.js';
import {areaAnalyticsRoutes} from './area-analytics-routes.js';
import {pilotRoutes} from './pilot-routes.js';
import {hierarchyReviewRoutes} from './hierarchy-review-routes.js';
import {smtpCheckRoutes} from './smtp-check-routes.js';
import {proposalRoutes} from './proposal-routes.js';
import {spscrRoutes} from './spscr-routes.js';
import {sicifProjectsRoutes} from './sicif-projects-routes.js';
import {activityPlanRoutes} from './activity-plan-routes.js';
import {incStrategicRoutes} from './inc-strategic-routes.js';
import {cmincRoutes} from './cminc-routes.js';
import {missionRoutes} from './mission-routes.js';
import {allowedSpaRoutes} from '../../../packages/shared/routes.js';

export async function buildApp(options:{logger?:boolean}={}){
 const app=Fastify({logger:options.logger?{serializers:{req(request){return {method:request.method,url:request.url?.split('?')[0]};}},redact:['req.headers.cookie','req.headers.authorization','req.headers.x-csrf-token']}:false,bodyLimit:64*1024,trustProxy:false});
 await app.register(cookie);await app.register(multipart,{limits:{fileSize:8*1024*1024,files:1,fields:5}});
 app.addHook('onSend',async(request,reply,payload)=>{const isInlinePdf=request.url.includes('inline=1')&&(request.url.startsWith('/api/procurement/')||request.url.startsWith('/api/processes/')||request.url.startsWith('/api/hr/')||request.url.startsWith('/api/stocks/')||request.url.startsWith('/api/sicif/')||request.url.startsWith('/api/spscr/')||request.url.startsWith('/api/activity-plans/')||request.url.startsWith('/api/inc/')||request.url.startsWith('/api/cminc/')||request.url.startsWith('/api/missions/')||request.url.startsWith('/api/files/')||request.url.startsWith('/api/task-attachments/'));reply.header('X-Content-Type-Options','nosniff').header('X-Frame-Options',isInlinePdf?'SAMEORIGIN':'DENY').header('Referrer-Policy','same-origin').header('Cache-Control','no-store');if(!request.url.startsWith('/api/files/')&&!request.url.startsWith('/api/task-attachments/')&&!request.url.startsWith('/api/procurement/attachments/')&&!request.url.startsWith('/api/processes/documents/')&&!request.url.startsWith('/api/hr/applications/')&&!request.url.startsWith('/api/spscr/materials/')){reply.header('Content-Security-Policy',isInlinePdf?"default-src 'self' 'unsafe-inline'; frame-ancestors 'self'":"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'self'");}return payload;});
 app.setErrorHandler((error,request,reply)=>{const e=error as any;if(error instanceof ZodError)return reply.code(400).send({message:error.issues.map(i=>`${i.path.join('.')}: ${i.message}`).join(' · ')});const code=e.code;  const dbErrors:Record<string,string>={'23505':'Já existe um registo com estes dados.','23503':'Um dos registos associados não existe.','23P01':'A viatura ou motorista já tem uma atribuição nesse horário. Escolha outros recursos.','23514':'Os dados não respeitam as regras do registo.','22007':'Data inválida.','22008':'Data inválida.'};if(dbErrors[code]){if(code==='23503')request.log?.error({err:error,postgres:{constraint:e.constraint,detail:e.detail,table:e.table,column:e.column}},'Falha de chave estrangeira');return reply.code(code==='23P01'?409:400).send({message:code==='23503'&&e.constraint?`${dbErrors[code]} (${e.constraint})`:dbErrors[code]});}if(e.statusCode&&e.statusCode<500)return reply.code(e.statusCode).send({message:e.statusCode===413?'O ficheiro excede o limite de 8 MB.':e.message});request.log.error({err:error},'Falha no pedido');return reply.code(500).send({message:'Não foi possível concluir a operação. Tente novamente.'});});
 await app.register(async api=>{
  api.addHook('preHandler',auth);await authRoutes(api);await managementRoutes(api);await stateRoutes(api);await avatarRoutes(api);await integrationRoutes(api);await institutionalRoutes(api);await delegationRoutes(api);await searchRoutes(api);await mfaRoutes(api);await auditRoutes(api);await executiveRoutes(api);await areaAnalyticsRoutes(api);await pilotRoutes(api);await hierarchyReviewRoutes(api);await smtpCheckRoutes(api);await proposalRoutes(api);await spscrRoutes(api);await sicifProjectsRoutes(api);await activityPlanRoutes(api);await incStrategicRoutes(api);await cmincRoutes(api);await missionRoutes(api);
  await api.register(async transport=>{transport.addHook('preHandler',async r=>{await requireModuleOrDelegation(r,'transport');});await fleetRoutes(transport);await requestRoutes(transport);await reportRoutes(transport);});
  for(const [module,routes] of [['tasks',taskRoutes],['stocks',stockRoutes],['procurement',procurementRoutes],['processes',processRoutes],['processes',hrRoutes]] as const)await api.register(async area=>{area.addHook('preHandler',async r=>{await requireModuleOrDelegation(r,module);});await routes(area);});
 });
 app.get('/health',async()=>{await pool.query('SELECT 1');return {status:'ok'};});
 app.get('/health/detail',async()=>{
  const t0=Date.now();
  let dbStatus:'ok'|'error'='ok',dbLatency=0,dbDetail:string|undefined;
  try{await pool.query('SELECT 1');dbLatency=Date.now()-t0;}
  catch(e){dbStatus='error';dbDetail=e instanceof Error?e.message:'database unreachable';}
  const emailQueue=(await pool.query("SELECT COUNT(*) n FROM email_outbox WHERE sent_at IS NULL AND failed_at IS NULL AND next_attempt_at<=now()")).rows[0].n as string;
  const lastWorker=(await pool.query("SELECT checked_at,status,detail FROM health_checks WHERE component='worker' ORDER BY checked_at DESC LIMIT 1")).rows[0]??null;
  const overall=dbStatus==='error'?'error':Number(emailQueue)>50?'warning':'ok';
  return {status:overall,database:{status:dbStatus,latency_ms:dbLatency,detail:dbDetail},email_queue:{pending:Number(emailQueue)},worker:{last_run:lastWorker?.checked_at??null,last_status:lastWorker?.status??null,last_detail:lastWorker?.detail??null}};
 });
 for(const [name,mime] of [['app.js','text/javascript'],['app.css','text/css']] as const){app.get(`/assets/${name}`,async(_,reply)=>reply.type(mime).send(await readFile(path.resolve('apps/web/dist',name))));}
 app.get('/logo-insp.png',async(_,reply)=>reply.type('image/png').send(await readFile('static/logo-insp.png')));
 app.setNotFoundHandler(async(request,reply)=>{const allowed=allowedSpaRoutes(mandateDemoEnabled());if(request.method!=='GET'||!allowed.has(request.url.split('?')[0]))return reply.code(404).send({message:'Recurso inexistente.'});return reply.type('text/html').send(await readFile('apps/web/dist/index.html','utf8'));});
 return app;
}
if(process.argv[1]?.endsWith('server.ts')||process.argv[1]?.endsWith('server.js')){const app=await buildApp({logger:true});await app.listen({host:process.env.HOST||'127.0.0.1',port:Number(process.env.PORT||8001)});const shutdown=async()=>{await app.close();const {pool}=await import('../../../packages/database/index.js');await pool.end();process.exit(0);};process.on('SIGTERM',shutdown);process.on('SIGINT',shutdown);}
