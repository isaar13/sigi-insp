import {test} from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import {ZodError} from 'zod';
import {smtpCheckRoutes} from '../../apps/api/src/smtp-check-routes.js';
import type {CurrentUser} from '../../packages/shared/index.js';

test('SMTP test email is queued only to the authenticated admin address',async()=>{
 const previous=process.env.SMTP_HOST;
 process.env.SMTP_HOST='smtp.test';
 const user:CurrentUser={id:4,name:'Admin INSP',email:'admin@insp.test',roles:['admin'],modules:[],department:null,department_id:null,must_change_password:false};
 const queued:string[]=[];
 const app=Fastify();
 app.addHook('preHandler',async request=>{request.user=user;});
 app.setErrorHandler((error,_,reply)=>reply.code(error instanceof ZodError?400:(error as {statusCode?:number}).statusCode||500).send({message:error instanceof Error?error.message:'error'}));
 await smtpCheckRoutes(app,{queueTestEmail:async actor=>{queued.push(actor.email);}});
 try{
  const response=await app.inject({method:'POST',url:'/api/admin/smtp/test',payload:{}});
  assert.equal(response.statusCode,200);
  assert.deepEqual(queued,['admin@insp.test']);
  const redirected=await app.inject({method:'POST',url:'/api/admin/smtp/test',payload:{to:'other@example.test'}});
  assert.equal(redirected.statusCode,400);
  assert.deepEqual(queued,['admin@insp.test']);
 }finally{
  await app.close();
  if(previous===undefined)delete process.env.SMTP_HOST;
  else process.env.SMTP_HOST=previous;
 }
});
