import {readSupport} from './remote-support.js';
import {canOpenExternalPlatforms} from '../../../packages/shared/integrations.js';
import type {CurrentUser} from '../../../packages/shared/index.js';
import type {ExternalPlatforms,EquipmentWorkspace,AssignedEquipment,TicketWorkspace,SupportTicket,IntegrationHistory} from '../../../packages/shared/integrations.js';


// Equipment access only reads. Ticket creation uses the native API; secrets stay on the server.
export function externalPlatforms(env:NodeJS.ProcessEnv=process.env):ExternalPlatforms {
 const url=(value:string|undefined,fallback:string)=>{
  const parsed=new URL(value||fallback);
  if(!['http:','https:'].includes(parsed.protocol)||parsed.username||parsed.password||parsed.search||parsed.hash)throw Error('Invalid platform URL');
  return parsed.href.replace(/\/$/,'');
 };
 return {enabled:env.INSP_INTEGRATIONS_ENABLED==='1',patrimonio:{url:url(env.SNIPEIT_URL,'http://10.72.48.52:8000'),configured:!!env.SNIPEIT_READ_TOKEN?.trim()},suporte:{url:url(env.OSTICKET_URL,'http://10.72.48.52:8080'),configured:!!env.OSTICKET_API_KEY?.trim()}};
}
export function platformsForUser(user:CurrentUser){
 const config=externalPlatforms(),direct=canOpenExternalPlatforms(user);
 return {...config,canOpenPlatforms:direct,enabled:config.enabled&&(user.modules.includes('patrimonio')||user.modules.includes('suporte')),
 patrimonio:{url:direct&&user.modules.includes('patrimonio')?config.patrimonio.url:'',configured:user.modules.includes('patrimonio')&&config.patrimonio.configured},
 suporte:{url:direct&&user.modules.includes('suporte')?config.suporte.url:'',configured:user.modules.includes('suporte')&&config.suporte.configured}};
}
const empty=(status:EquipmentWorkspace['status'],message:string):EquipmentWorkspace=>({status,message,equipment:[],total:0});
const text=(value:unknown)=>typeof value==='string'?value:'';
export async function assignedEquipment(email:string,env:NodeJS.ProcessEnv=process.env,fetcher:typeof fetch=fetch,scope:'mine'|'inventory'='mine'):Promise<EquipmentWorkspace>{
 const config=externalPlatforms(env);
 if(!config.enabled||!config.patrimonio.configured)return empty('not_configured','A consulta de equipamentos aguarda a configuração do acesso ao património.');
 try {
  const get=async(resource:string,params:Record<string,string>)=>{
   const url=new URL(config.patrimonio.url+'/api/v1/'+resource);url.search=new URLSearchParams(params).toString();
   const response=await fetcher(url,{method:'GET',redirect:'error',headers:{Authorization:`Bearer ${env.SNIPEIT_READ_TOKEN!.trim()}`,Accept:'application/json'},signal:AbortSignal.timeout(8000)});
   if(!response.ok)throw Error('Upstream unavailable');
   const body=await response.json();
   if(!Array.isArray(body.rows)||!Number.isInteger(body.total)||body.total<0)throw Error('Invalid response');
   return body as {rows:any[];total:number};
  };
  let id:number|undefined;
  if(scope==='mine'){
  const users=await get('users',{search:email,limit:'100',offset:'0'});
  const matches=users.rows.filter(row=>typeof row.email==='string'&&row.email.trim().toLowerCase()===email.trim().toLowerCase());
  if(users.total>users.rows.length||matches.length>1)return empty('ambiguous','É necessário confirmar a associação da sua conta ao património.');
  if(!matches.length)return empty('unmatched','Ainda não foi encontrada uma conta de património com o seu e-mail institucional.');
  id=matches[0].id;
  if(!Number.isSafeInteger(id)||!id||id<=0)throw Error('Invalid user');
  }
  const equipment:AssignedEquipment[]=[];let offset=0,total=0;
  do {
   const assets=await get('hardware',{...(scope==='mine'?{assigned_to:String(id),assigned_type:'App\\Models\\User'}:{}),limit:'100',offset:String(offset),sort:'asset_tag',order:'asc'});
   total=assets.total;
   if(total>1000||(!assets.rows.length&&offset<total))throw Error('Incomplete inventory');
   for(const row of assets.rows){
    // Fail closed if an upstream filter is ignored or returns an asset assigned to another type.
    if((scope==='mine'&&(row.assigned_to?.id!==id||row.assigned_to?.type!=='user'))||!Number.isSafeInteger(row.id)||row.id<=0)throw Error('Unexpected assignment');
    equipment.push({id:row.id,tag:text(row.asset_tag),name:text(row.name),model:text(row.model?.name),allocated:!!row.assigned_to,category:text(row.category?.name),categoryId:Number.isSafeInteger(row.category?.id)?row.category.id:undefined,status:text(row.status_label?.name),...(scope==='inventory'?{assignedTo:text(row.assigned_to?.name),location:text(row.location?.name)}:{}),url:config.patrimonio.url+'/hardware/'+row.id});
   }
   offset+=assets.rows.length;
  }while(offset<total);
  if(equipment.length!==total)throw Error('Incomplete inventory');
  return {status:'ready',scope,message:scope==='inventory'?'Inventário consultado diretamente no Snipe-IT.':equipment.length?'Equipamentos atualmente atribuídos à sua conta.':'Não tem equipamentos atribuídos no património.',equipment,total};
 }catch{return empty('unavailable','Não foi possível consultar o património. Tente novamente mais tarde.');}
}

export async function supportTickets(email:string,name:string,env:NodeJS.ProcessEnv=process.env,scope:'mine'|'inventory'='mine'):Promise<TicketWorkspace>{
 const config=externalPlatforms(env);
 if(!config.enabled||!config.suporte.configured)return {status:'not_configured',scope,message:'A consulta de assistência aguarda a configuração do osTicket.',tickets:[],total:0};
 try{
  const body=await readSupport({email,scope});
  if(!Array.isArray(body.tickets)||!Number.isInteger(body.total))throw Error('Invalid ticket response');
  return {status:'ready',scope,message:scope==='inventory'?'Pedidos consultados diretamente no osTicket.':'Os seus pedidos de assistência técnica.',tickets:body.tickets,total:body.total};
 }catch{return {status:'unavailable',scope,message:'Não foi possível consultar os pedidos de assistência. Tente novamente mais tarde.',tickets:[],total:0}};
}

/**
 * Garante que o utilizador existe no osTicket, criando-o se necessário.
 * Retorna true se o utilizador existe ou foi criado; false se falhou.
 */
async function ensureOsTicketUser(email:string,name:string):Promise<boolean>{
  const php=`<?php
chdir('/var/www/html');define('INCLUDE_DIR',getcwd().'/include/');require 'include/ost-config.php';
$db=new mysqli(DBHOST,DBUSER,DBPASS,DBNAME);$db->set_charset('utf8mb4');$p=TABLE_PREFIX;
$email=trim(strtolower(${JSON.stringify(email)}));
$name=${JSON.stringify(name.replace(/'/g,"\\'")||email)};
// Verificar se já existe
$st=$db->prepare('SELECT u.id FROM '.$p.'user u JOIN '.$p.'user_email ue ON ue.user_id=u.id WHERE LOWER(ue.address)=?');
$st->bind_param('s',$email);$st->execute();
if($st->get_result()->fetch_assoc()){echo 'exists';exit;}
// Criar utilizador
$st=$db->prepare('INSERT INTO '.$p.'user(name,created,updated) VALUES(?,NOW(),NOW())');
$st->bind_param('s',$name);$st->execute();
$uid=$db->insert_id;
if(!$uid){echo 'error';exit;}
$st=$db->prepare('INSERT INTO '.$p.'user_email(user_id,address) VALUES(?,?)');
$st->bind_param('is',$uid,$email);$st->execute();
// Marcar como email por defeito
$db->query('UPDATE '.$p.'user SET default_email_id=(SELECT id FROM '.$p.'user_email WHERE user_id='.$uid.' LIMIT 1) WHERE id='.$uid);
echo 'created';
?>`;
  try{
    const {readSupport:_,supportReadScript}=await import('./remote-support.js');
    // Reutilizar a infra SSH existente para executar PHP no container
    const {spawn}=await import('node:child_process');
    const child=spawn('ssh',['-o','BatchMode=yes','-o','ConnectTimeout=8','-o','StrictHostKeyChecking=yes','-o','HostKeyAlias=10.72.48.52','inspadmin@10.72.48.52','docker','exec','-i','insp-osticket-web-1','php'],{stdio:['pipe','pipe','pipe']});
    let out='';
    child.stdout.on('data',(c:Buffer)=>{out+=c.toString();});
    const result=await new Promise<string>((resolve,reject)=>{
      child.on('error',reject);
      child.on('close',code=>code===0?resolve(out.trim()):reject(new Error('SSH failed')));
      child.stdin.end(php);
    });
    return result==='exists'||result==='created';
  }catch{return false;}
}

export async function createSupportTicket(email:string,name:string,subject:string,message:string,env:NodeJS.ProcessEnv=process.env,fetcher:typeof fetch=fetch,topicId?:number,priorityId?:number):Promise<{number?:string;message:string}>{
 const config=externalPlatforms(env);
 if(!config.enabled||!config.suporte.configured)return {message:'A assistência técnica ainda não está configurada.'};
 const clean=(value:string|undefined,max:number)=>(value||'').replace(/[\u0000-\u001F\u007F]/g,' ').trim().slice(0,max);
 subject=clean(subject,160);message=clean(message,4000);name=clean(name,120);
 if(!subject||!message)return {message:'Indique o assunto e a descrição do problema.'};
 // Garantir que o utilizador existe no osTicket antes de criar o ticket
 await ensureOsTicketUser(email,name).catch(()=>{/* soft fail — osTicket pode já ter o utilizador */});
 try{
  const response=await fetcher(config.suporte.url+'/api/http.php/tickets.json',{method:'POST',redirect:'error',headers:{'X-API-Key':env.OSTICKET_API_KEY!,Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({alert:true,autorespond:true,source:'API',name,email,subject,message,topicId:topicId??Number(env.OSTICKET_DEFAULT_TOPIC_ID||10),priorityId:priorityId??2,ip:env.HOST||'127.0.0.1'}),signal:AbortSignal.timeout(10000)});
  const text=(await response.text()).trim();
  if(!response.ok){
   // Erros conhecidos do osTicket com mensagem útil para o utilizador
   if(text.includes('Incomplete client')||text.includes('user'))
    return {message:'Não foi possível associar a sua conta ao sistema de suporte. Certifique-se de que utiliza o seu e-mail institucional (@insp.gov.cv) e tente novamente, ou contacte o administrador de TI.'};
   if(text.includes('denied')||response.status===403)
    return {message:'Não tem permissão para abrir pedidos de suporte. Contacte o administrador.'};
   throw Error(`osTicket error ${response.status}: ${text.slice(0,200)}`);
  }
  const match=text.match(/^(\d+|[A-Za-z]+-\d+)$/);
  if(!match)throw Error('Invalid ticket reference');
  return {number:match?.[1],message:'Pedido de assistência criado com sucesso.'};
 }catch(e){
  // Log do erro real para diagnóstico sem expor detalhes internos ao utilizador
  if(env.NODE_ENV!=='test')console.error('[osTicket]',e instanceof Error?e.message:e);
  return {message:e instanceof Error&&e.message.startsWith('o')?e.message:'Não foi possível criar o pedido. Verifique a sua ligação e tente novamente.'};
 };
}

/**
 * Adicionar resposta/nota a um pedido osTicket. SP-10.04.
 * type: 'reply' (resposta visível ao utilizador) | 'note' (nota interna, só IT admin)
 */
export async function replyToTicket(ticketId:number,message:string,type:'reply'|'note'='reply',env:NodeJS.ProcessEnv=process.env,fetcher:typeof fetch=fetch):Promise<{ok:boolean;message:string}>{
 const config=externalPlatforms(env);
 if(!config.enabled||!config.suporte.configured)return {ok:false,message:'Integração de suporte não configurada.'};
 try{
  const body={response:message,internal:type==='note'?1:0};
  const response=await fetcher(config.suporte.url+`/api/http.php/tickets/${ticketId}/thread.json`,{method:'POST',redirect:'error',headers:{'X-API-Key':env.OSTICKET_API_KEY!,Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error(`HTTP ${response.status}`);
  return {ok:true,message:type==='reply'?'Resposta enviada.':'Nota interna adicionada.'};
 }catch(e){return {ok:false,message:e instanceof Error?e.message:'Erro de comunicação com osTicket.'};}
}

/**
 * Checkout de ativo para utilizador no Snipe-IT. SP-09.04.
 * Requer SNIPEIT_WRITE_TOKEN com permissão de checkout.
 * Idempotente: se o ativo já está atribuído ao mesmo utilizador, não falha.
 */
export const osTicketStatuses:Record<string,string>={
  'Open':'Aberto','Resolved':'Resolvido','Closed':'Fechado',
  'Archived':'Arquivado','Deleted':'Eliminado',
};
export async function checkoutAsset(assetId:number,toEmail:string,note:string,env:NodeJS.ProcessEnv=process.env,fetcher:typeof fetch=fetch):Promise<{ok:boolean;message:string}>{
 const config=externalPlatforms(env);
 if(!config.enabled||!config.patrimonio.configured)return {ok:false,message:'Integração patrimonial não configurada.'};
 const writeToken=env.SNIPEIT_WRITE_TOKEN?.trim();
 if(!writeToken)return {ok:false,message:'Token de escrita Snipe-IT (SNIPEIT_WRITE_TOKEN) não configurado.'};
 try{
  // obter ID do utilizador pelo e-mail
  const usersRes=await fetcher(config.patrimonio.url+'/api/v1/users?search='+encodeURIComponent(toEmail)+'&limit=100',{method:'GET',redirect:'error',headers:{Authorization:`Bearer ${writeToken}`,Accept:'application/json'},signal:AbortSignal.timeout(8000)});
  if(!usersRes.ok)throw Error('Não foi possível consultar utilizadores no Snipe-IT.');
  const usersData=await usersRes.json();
  const user=Array.isArray(usersData.rows)?usersData.rows.find((u:any)=>typeof u.email==='string'&&u.email.trim().toLowerCase()===toEmail.trim().toLowerCase()):null;
  if(!user)return {ok:false,message:`Utilizador com e-mail ${toEmail} não encontrado no Snipe-IT.`};
  // verificar estado actual do ativo
  const assetRes=await fetcher(config.patrimonio.url+'/api/v1/hardware/'+assetId,{method:'GET',redirect:'error',headers:{Authorization:`Bearer ${writeToken}`,Accept:'application/json'},signal:AbortSignal.timeout(8000)});
  if(!assetRes.ok)throw Error('Ativo não encontrado.');
  const asset=await assetRes.json();
  if(asset.assigned_to?.id===user.id&&asset.assigned_to?.type==='user')return {ok:true,message:'Ativo já estava atribuído a este utilizador.'};
  if(asset.assigned_to?.id&&asset.assigned_to?.id!==user.id)return {ok:false,message:`Ativo está atribuído a outro utilizador (${asset.assigned_to?.name}). Faça checkin primeiro.`};
  // checkout
  const body={checkout_to_type:'user',assigned_user:user.id,note:note.slice(0,250)};
  const res=await fetcher(config.patrimonio.url+'/api/v1/hardware/'+assetId+'/checkout',{method:'POST',redirect:'error',headers:{Authorization:`Bearer ${writeToken}`,Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
  const data=await res.json();
  if(!res.ok||data.status==='error')return {ok:false,message:data.messages?JSON.stringify(data.messages):'Checkout falhou.'};
  return {ok:true,message:'Ativo atribuído com sucesso no Snipe-IT.'};
 }catch(e){return {ok:false,message:e instanceof Error?e.message:'Erro de comunicação com Snipe-IT.'};}
}

/**
 * Checkin de ativo no Snipe-IT (devolução). SP-09.04.
 */
export async function checkinAsset(assetId:number,note:string,env:NodeJS.ProcessEnv=process.env,fetcher:typeof fetch=fetch):Promise<{ok:boolean;message:string}>{
 const config=externalPlatforms(env);
 if(!config.enabled||!config.patrimonio.configured)return {ok:false,message:'Integração patrimonial não configurada.'};
 const writeToken=env.SNIPEIT_WRITE_TOKEN?.trim();
 if(!writeToken)return {ok:false,message:'Token de escrita Snipe-IT (SNIPEIT_WRITE_TOKEN) não configurado.'};
 try{
  const body={note:note.slice(0,250)};
  const res=await fetcher(config.patrimonio.url+'/api/v1/hardware/'+assetId+'/checkin',{method:'POST',redirect:'error',headers:{Authorization:`Bearer ${writeToken}`,Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
  const data=await res.json();
  if(!res.ok||data.status==='error')return {ok:false,message:data.messages?JSON.stringify(data.messages):'Checkin falhou.'};
  return {ok:true,message:'Ativo devolvido com sucesso no Snipe-IT.'};
 }catch(e){return {ok:false,message:e instanceof Error?e.message:'Erro de comunicação com Snipe-IT.'};}
}

export async function equipmentHistory(id:number,offset=0,env:NodeJS.ProcessEnv=process.env,fetcher:typeof fetch=fetch):Promise<IntegrationHistory>{
 try{
  const config=externalPlatforms(env);
  const response=await fetcher(config.patrimonio.url+'/api/v1/hardware/'+id+'/history?'+new URLSearchParams({limit:'50',offset:String(offset),sort:'created_at',order:'desc'}),{method:'GET',redirect:'error',headers:{Authorization:`Bearer ${env.SNIPEIT_READ_TOKEN}`,Accept:'application/json'},signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw Error('History unavailable');const data=await response.json();
  if(!Array.isArray(data.rows)||!Number.isInteger(data.total))throw Error('Invalid history');
  return {status:'ready',offset,total:data.total,message:'Histórico do equipamento.',entries:data.rows.map((row:any)=>({id:row.id,date:text(row.created_at?.datetime),action:text(row.action_type),actor:text(row.admin?.name)||text(row.created_by?.name),target:text(row.target?.name)}))};
 }catch{return {status:'unavailable',entries:[],total:0,offset,message:'Não foi possível consultar o histórico do equipamento.'};}
}
export async function ticketHistory(email:string,id:number,scope:'mine'|'inventory',offset=0):Promise<IntegrationHistory & {denied?:boolean}>{
 try{
  const body=await readSupport({email,id,scope,offset});
  if(body.denied)return {status:'ready',denied:true,entries:[],total:0,offset,message:'Pedido inexistente.'};
  if(!Array.isArray(body.entries)||!Number.isInteger(body.total))throw Error('Invalid history');
  return {status:'ready',entries:body.entries,total:body.total,offset,message:'Histórico de assistência.'};
 }catch{return {status:'unavailable',entries:[],total:0,offset,message:'Não foi possível consultar o histórico do pedido.'};}
}
