import {z} from 'zod';
import {stockRoleNames,type StockRole} from './stocks.js';
import {taskProfileSchema,taskProfileNames,type TaskUnit,type TaskProfile} from './tasks.js';
import {processRoles,type ProcessRole} from './processes.js';
z.config({
  customError: issue => {
    if(issue.code==='invalid_type')return {message:'Preencha este campo com um valor válido.'};
    if(issue.code==='too_small')return {message:issue.origin==='string'?`Introduza pelo menos ${issue.minimum} caracteres.`:`O valor mínimo é ${issue.minimum}.`};
    if(issue.code==='too_big')return {message:issue.origin==='string'?`Introduza até ${issue.maximum} caracteres.`:`O valor máximo é ${issue.maximum}.`};
    if(issue.code==='invalid_value')return {message:'Selecione uma das opções disponíveis.'};
    if(issue.code==='invalid_format')return {message:issue.format==='email'?'Introduza um e-mail válido.':'Introduza uma data ou um valor válido.'};
    return {message:issue.message ?? 'Os dados enviados não são válidos.'};
  },
});
export const roles = ['employee', 'manager', 'admin', 'auditor'] as const;
export type Role = typeof roles[number];
export const modules=['transport','tasks','stocks','procurement','processes','patrimonio','suporte'] as const;
export type Module=typeof modules[number];
export const moduleNames:Record<Module,string>={transport:'Gestão de Transportes',tasks:'Gestão de Tarefas',stocks:'Gestão de Stocks',procurement:'Requisições de Bens e Serviços',processes:'Expediente e Processos',patrimonio:'Património',suporte:'Suporte Técnico'};
export const modulesSchema=z.array(z.enum(modules)).min(1,'Selecione pelo menos um módulo.').max(7).refine(values=>new Set(values).size===values.length,'Não repita módulos.');
export const hasModule=(user:{modules:Module[]}|null|undefined,module:Module)=>Boolean(user?.modules.includes(module));
export const roleNames: Record<Role,string> = {employee:'Funcionário',manager:'Gestor de frota',admin:'Administrador',auditor:'Auditor'};
export const statuses = {pending:'Pendente',approved:'Aprovado',rejected:'Rejeitado',in_progress:'Em curso',completed:'Concluído',cancelled:'Cancelado'};
export const passwordSchema = z.string().min(12,'A palavra-passe deve ter pelo menos 12 caracteres.').max(200);
export const loginSchema = z.object({email:z.string().email().transform(s=>s.trim().toLowerCase()),password:z.string().min(1).max(200)});
export const processGrantSchema=z.object({role:z.enum(Object.keys(processRoles) as [ProcessRole,...ProcessRole[]]),type_id:z.number().int().positive().nullable().default(null),department_id:z.number().int().positive().nullable().default(null),justification:z.string().trim().min(10).max(1000),expires_at:z.string().datetime().nullable().default(null)});
export const userSchema = z.object({name:z.string().trim().min(2).max(100),email:z.string().email().transform(s=>s.toLowerCase()),password:passwordSchema,department_id:z.number().int().positive().nullable(),roles:z.array(z.enum(roles)).min(1),modules:modulesSchema.default(['transport']),task_board:z.boolean().optional(),task_profile:taskProfileSchema.optional(),stock_role:z.enum(['viewer','manager']).optional(),integration_role:z.enum(['user','viewer','it_admin']).optional(),process_grants:z.array(processGrantSchema).max(20).optional()});
export const vehicleSchema = z.object({plate:z.string().trim().min(2).max(30),brand:z.string().trim().min(1).max(60),model:z.string().trim().min(1).max(60),type:z.enum(['Ligeiro','Pick-up','Carrinha','Ambulância','Outro']),seats:z.number().int().min(1).max(60),fuel:z.enum(['Gasóleo','Gasolina','Elétrico','Híbrido','Por confirmar']),odometer:z.number().int().nonnegative().nullable(),status:z.enum(['available','maintenance','inactive'])}).refine(v=>v.status==='inactive'||(v.odometer!==null&&v.fuel!=='Por confirmar'),{message:'Confirme o combustível e a quilometragem antes de ativar a viatura.',path:['status']});
export const driverSchema = z.object({name:z.string().trim().min(2).max(100),phone:z.string().trim().min(5).max(30).nullable(),license_number:z.string().trim().min(2).max(50).nullable(),license_expiry:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),status:z.enum(['active','inactive'])}).refine(d=>d.status==='inactive'||(d.license_number!==null&&d.license_expiry!==null),{message:'Confirme o número e a validade da carta antes de ativar o motorista.',path:['status']});
export const requestSchema = z.object({start:z.string().datetime(),end:z.string().datetime(),destination:z.string().trim().min(2).max(160),purpose:z.string().trim().min(3).max(1000),passengers:z.number().int().min(1).max(60),needs_driver:z.literal(true).default(true),vehicle_type:z.literal('').default(''),preferred_vehicle_id:z.null().default(null),notes:z.string().trim().max(2000).default('')});
export interface CurrentUser {id:number;name:string;email:string;department_id:number|null;department:string|null;roles:Role[];modules:Module[];must_change_password:boolean;active?:boolean;avatar_updated_at?:string|null;integration_role?:import('./integrations.js').IntegrationRole;task_board?:boolean;task_profile?:TaskProfile;stock_role?:StockRole;process_grants?:{role:import('./processes.js').ProcessRole;type_id:number|null;department_id:number|null;justification:string;expires_at:string|null}[]}
export const hasTaskBoard=(user:CurrentUser|null|undefined)=>Boolean(user?.task_board&&hasModule(user,'tasks'));
export const effectiveTaskProfile=(user:CurrentUser):TaskProfile=>user.task_profile??(user.task_board?'board':'collaborator');
export const accessProfileNames=(user:CurrentUser)=>[...user.roles.filter(r=>r!=='employee'||hasModule(user,'transport')).map(r=>roleNames[r]),...(hasModule(user,'tasks')?[taskProfileNames[effectiveTaskProfile(user)]]:[]),...(hasModule(user,'stocks')?[stockRoleNames[user.roles.includes('admin')?'manager':user.stock_role||'viewer']]:[])];
export interface Vehicle {id:number;plate:string;brand:string;model:string;type:string;seats:number;fuel:string;odometer:number|null;status:string;photo_id:number|null;in_use:boolean;blocked:boolean}
export interface Driver {id:number;name:string;phone:string|null;license_number:string|null;license_expiry:string|null;status:string}
export interface Booking {id:number;user_id:number;requester:string;department:string|null;department_id:number|null;start:string;end:string;destination:string;purpose:string;passengers:number;needs_driver:boolean;vehicle_type:string;preferred_vehicle_id:number|null;notes:string;status:keyof typeof statuses;vehicle_id:number|null;vehicle:string|null;driver_id:number|null;driver:string|null;rejection_reason:string|null;km_start:number|null;km_end:number|null;fuel_start:number|null;fuel_end:number|null;condition_start:string|null;incidents:string|null;actual_start:string|null;actual_end:string|null}
export interface Notification {id:number;title:string;body:string;read_at:string|null;created_at:string;module:Module|null}
export interface State {institutional_workspaces?:import('./institutional.js').InstitutionalWorkspace[];integrations?:import('./integrations.js').ExternalPlatforms;mandate_demo_enabled?:boolean;user:CurrentUser|null;csrf:string;vehicles:Vehicle[];drivers:Driver[];requests:Booking[];agenda:{id:number;start:string;end:string;status:string;vehicle_id:number;vehicle:string;driver_id:number|null}[];blocks:{id:number;vehicle_id:number;start:string;end:string;reason:string}[];departments:{id:number;name:string}[];organization_units:TaskUnit[];users:CurrentUser[];notifications:Notification[];documents:any[];maintenance:any[];fuel:any[];audit:any[];settings:{lead_hours:number;lead_time_enforced:boolean;document_alert_days:number;reminder_hours:number}|null;alerts:{kind:string;title:string;detail:string}[]}
