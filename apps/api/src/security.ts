import {taskProfileSql} from './task-profile-query.js';
import {randomBytes,createHash,scrypt as scryptCallback,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import type {FastifyRequest,FastifyReply} from 'fastify';
import type {CurrentUser,Role,Module} from '../../../packages/shared/index.js';
import {hasModule,moduleNames} from '../../../packages/shared/index.js';
import {pool} from '../../../packages/database/index.js';
const scrypt=promisify(scryptCallback);
export const token=()=>randomBytes(32).toString('hex');
export const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
export async function passwordHash(password:string){const salt=randomBytes(16).toString('hex');const derived=await scrypt(password,salt,64) as Buffer;return `scrypt:${salt}:${derived.toString('hex')}`;}
export async function verifyPassword(password:string,stored:string){const [kind,salt,key]=stored.split(':');if(kind!=='scrypt'||!salt||!key)return false;const derived=await scrypt(password,salt,64) as Buffer;const expected=Buffer.from(key,'hex');return expected.length===derived.length&&timingSafeEqual(expected,derived);}
declare module 'fastify'{interface FastifyRequest{user:CurrentUser|null;sessionHash:string|null;csrf:string}}
export function fail(code:number,message:string):never{throw Object.assign(new Error(message),{statusCode:code});}
export const canManage=(user:CurrentUser|null)=>Boolean(hasModule(user,'transport')&&user?.roles.some(r=>r==='admin'||r==='manager'));
export function requireUser(request:FastifyRequest){if(!request.user)fail(401,'A sessão terminou. Entre novamente.');return request.user;}
export function requireModule(request:FastifyRequest,module:Module){const user=requireUser(request);if(!hasModule(user,module))fail(403,`A sua conta não tem acesso a ${moduleNames[module]}.`);return user;}
export async function requireModuleOrDelegation(request:FastifyRequest,module:Module):Promise<CurrentUser>{
  const user=requireUser(request);
  if(hasModule(user,module))return user;
  // verificar se existe delegação ativa neste âmbito para o utilizador autenticado
  const row=(await pool.query(
    `SELECT id FROM delegations WHERE delegate_user_id=$1 AND scope=$2 AND revoked_at IS NULL AND valid_from<=CURRENT_DATE AND (valid_until IS NULL OR valid_until>=CURRENT_DATE) LIMIT 1`,
    [user.id,module],
  )).rows[0];
  if(!row)fail(403,`A sua conta não tem acesso a ${moduleNames[module]}.`);
  return user;
}
export function requireRoles(request:FastifyRequest,...roles:Role[]){const user=requireUser(request);if(!roles.some(role=>user.roles.includes(role)))fail(403,'Não tem permissão para esta ação.');return user;}
/** Verifica se o utilizador é auditor ou admin. Auditores têm acesso de leitura ao log funcional. */
export function requireAuditorOrAdmin(request:FastifyRequest){const user=requireUser(request);if(!user.roles.includes('admin')&&!user.roles.includes('auditor'))fail(403,'Acesso reservado a administradores e auditores.');return user;}
export async function auth(request:FastifyRequest,reply:FastifyReply){
  request.user=null;request.sessionHash=null;request.csrf='';
  let raw=request.cookies.insp_session;
  if(raw){const result=await pool.query(`SELECT s.token_hash,s.csrf,u.id,u.name,u.email,u.department_id,u.must_change_password,u.modules,u.stock_role,u.integration_role,d.name department,EXISTS(SELECT 1 FROM task_grants g WHERE g.user_id=u.id AND g.role='board') task_board,${taskProfileSql} task_profile,array_agg(ur.role) roles FROM sessions s JOIN users u ON u.id=s.user_id LEFT JOIN departments d ON d.id=u.department_id JOIN user_roles ur ON ur.user_id=u.id WHERE s.token_hash=$1 AND s.expires_at>now() AND u.active AND u.deleted_at IS NULL GROUP BY s.token_hash,u.id,d.name`,[hash(raw)]);const row=result.rows[0];if(row){request.csrf=row.csrf;request.sessionHash=row.token_hash;request.user={id:row.id,name:row.name,email:row.email,department_id:row.department_id,department:row.department,roles:row.roles,modules:row.modules,must_change_password:row.must_change_password,task_board:row.task_board,task_profile:row.task_profile,stock_role:row.stock_role,integration_role:row.integration_role};}}
  if(!request.csrf){const pre=request.cookies.insp_csrf;request.csrf=pre&&/^[a-f0-9]{64}$/.test(pre)?pre:token();reply.setCookie('insp_csrf',request.csrf,{httpOnly:true,sameSite:'strict',secure:process.env.COOKIE_SECURE==='1',path:'/',maxAge:3600});}
  if(!['GET','HEAD','OPTIONS'].includes(request.method)){
    const sent=request.headers['x-csrf-token'];if(typeof sent!=='string'||sent.length!==request.csrf.length||!timingSafeEqual(Buffer.from(sent),Buffer.from(request.csrf)))fail(403,'A sessão foi atualizada. Atualize a página e tente novamente.');
    const origin=request.headers.origin;if(origin&&origin!==new URL(process.env.APP_URL||'http://127.0.0.1:8001').origin)fail(403,'Origem do pedido inválida.');
  }
  const allowedDuringPasswordChange=new Set(['/api/state','/api/auth/password','/api/auth/logout','/api/auth/login','/api/auth/forgot','/api/auth/reset']);
  if(request.user?.must_change_password&&!allowedDuringPasswordChange.has(request.url.split('?')[0]))fail(403,'Altere a palavra-passe temporária antes de utilizar a plataforma.');

}
