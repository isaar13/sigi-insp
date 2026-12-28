import {z} from 'zod';
export const taskStatuses={todo:'Por executar',in_progress:'Em andamento',done:'Executada'} as const;
export const taskPriorities={high:'Alta',medium:'Média',low:'Baixa'} as const;
export const taskRoleNames={service_manager:'Diretor de serviço',unit_manager:'Coordenador de serviço',board:'Conselho Diretivo'} as const;
export type TaskRole=keyof typeof taskRoleNames;
export const taskProfileNames={board:'Conselho Diretivo',service_manager:'Diretor de serviço',unit_manager:'Coordenador de serviço',collaborator:'Colaborador'} as const;
export type TaskProfile=keyof typeof taskProfileNames;
export const taskProfileSchema=z.enum(['board','service_manager','unit_manager','collaborator']);
export const taskProfileDescriptions:Record<TaskProfile,string>={
 board:'Gere as tarefas de todos os serviços e unidades, incluindo relatórios, histórico e exportações.',
 service_manager:'Gere as tarefas do serviço onde o administrador o colocar e das respetivas subunidades.',
 unit_manager:'Coordena as tarefas do serviço ou unidade onde o administrador o colocar e das respetivas subunidades.',
 collaborator:'Consulta e atualiza as tarefas em que participa, com comentários, anexos e registo de conclusão.'
};
export interface TaskUnit{id:number;name:string;parent_id:number|null;department_id:number|null;active:boolean}
export interface TaskGrant{id:number;user_id:number;role:TaskRole;unit_id:number|null}
export interface TaskPerson{id:number;name:string;department_id:number|null;managed_units:number[];board:boolean;profile:TaskProfile}
export interface TaskRecord{id:number;code:string;title:string;description:string;expected_result:string;unit_id:number;unit:string;created_by:number;assignee_id:number;assignee:string;supervisor_id:number|null;supervisor:string|null;board_id:number|null;board:string|null;priority:keyof typeof taskPriorities;status:keyof typeof taskStatuses;due_date:string;created_at:string;updated_at:string;completed_at:string|null;completion_note:string|null;version:number;can_manage:boolean;can_update:boolean}
export interface TaskWorkspace{units:TaskUnit[];grants:TaskGrant[];people:TaskPerson[];managed_units:number[];technical_admin:boolean;tasks:TaskRecord[];today:string}
export interface TaskDetail{task:TaskRecord;comments:{id:number;actor:string;body:string;created_at:string}[];events:{id:number;actor:string;action:string;detail:Record<string,unknown>;created_at:string}[];attachments:{id:number;original_name:string;size:number;actor:string;created_at:string}[]}
export const taskSchema=z.object({title:z.string().trim().min(3).max(180),description:z.string().trim().max(6000),expected_result:z.string().trim().min(3).max(2000),unit_id:z.number().int().positive(),assignee_id:z.number().int().positive(),supervisor_id:z.number().int().positive().nullable(),board_id:z.number().int().positive().nullable(),priority:z.enum(['high','medium','low']),due_date:z.string().date()});

/** Inclui a própria unidade e subunidades, preservando a consulta do histórico. */
export function taskUnitScope(units:TaskUnit[],id:number){const result=new Set<number>([id]);let added=true;while(added){added=false;for(const unit of units)if(unit.parent_id!==null&&result.has(unit.parent_id)&&!result.has(unit.id)){result.add(unit.id);added=true;}}return result;}
export function taskUnitLabel(units:TaskUnit[],id:number){const names:string[]=[],seen=new Set<number>();let current=units.find(u=>u.id===id);while(current&&!seen.has(current.id)){seen.add(current.id);names.unshift(current.name);current=units.find(u=>u.id===current!.parent_id);}return names.join(' / ');}

export function taskProfileFromGrants(grants:TaskGrant[]):TaskProfile{return grants.some(g=>g.role==='board')?'board':grants.some(g=>g.role==='service_manager')?'service_manager':grants.some(g=>g.role==='unit_manager')?'unit_manager':'collaborator';}

/** A API e o formulário aplicam a mesma hierarquia e o mesmo âmbito de atribuição. */
export function canAssignTask(units:TaskUnit[],grants:TaskGrant[],actorId:number,unitId:number,person:TaskPerson):boolean{
 const own=grants.filter(g=>g.user_id===actorId);
 if(own.some(g=>g.role==='board'))return true;
 const applicable=own.filter(g=>g.unit_id!==null&&taskUnitScope(units,g.unit_id).has(unitId));
 if(!applicable.length)return false;
 if(person.id===actorId)return true;
 const director=applicable.some(g=>g.role==='service_manager');
 if(person.profile==='board'||person.profile==='service_manager'||(!director&&person.profile==='unit_manager'))return false;
 const area=new Set(applicable.flatMap(g=>[...taskUnitScope(units,g.unit_id!)]));
 const taskArea=taskUnitScope(units,unitId),member=units.find(u=>person.department_id!==null&&u.department_id===person.department_id);
 if(member?.active&&area.has(member.id)&&(taskArea.has(member.id)||taskUnitScope(units,member.id).has(unitId)))return true;
 return person.profile==='unit_manager'&&person.managed_units.some(id=>area.has(id)&&taskArea.has(id));
}
