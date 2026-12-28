import React,{useState} from 'react';
import type {State} from '../../../packages/shared/index.js';
import {taskUnitLabel,taskUnitScope} from '../../../packages/shared/tasks.js';
import {inspServices,organizationNameKey} from '../../../packages/shared/organization.js';

/** A escolha continua guardada em users.department_id, através da ligação da unidade. */
export function UserOrganizationFields({data,initialDepartment}:{data:State;initialDepartment:number|null}){
 const [department,setDepartment]=useState(initialDepartment);
 const units=data.organization_units||[],selected=units.find(u=>u.department_id===department&&department!==null);
 let root=selected;const seen=new Set<number>();while(root?.parent_id&&!seen.has(root.id)){seen.add(root.id);root=units.find(u=>u.id===root!.parent_id)||root;if(seen.has(root.id))break;}
 const roots=units.filter(u=>u.parent_id===null&&(u.active||u.id===root?.id)),linkedDepartments=new Set(units.filter(u=>u.department_id!==null).map(u=>u.department_id));
 const legacy=data.departments.filter(d=>!linkedDepartments.has(d.id));
 const subunits=root?units.filter(u=>u.id!==root!.id&&taskUnitScope(units,root!.id).has(u.id)&&(u.active||u.id===selected?.id)):[];
 const rootValue=root?`unit:${root.id}`:department?`department:${department}`:'';
 const serviceName=(name:string)=>{const service=inspServices.find(s=>organizationNameKey(s.name)===organizationNameKey(name));return service?`${service.code} · ${name}`:name;};
 return <>
  <input type="hidden" name="department_id" value={department??''}/>
  <label className="full">Serviço / departamento<select aria-label="Serviço / departamento" value={rootValue} onChange={e=>{const [kind,value]=e.target.value.split(':');setDepartment(kind==='unit'?units.find(u=>u.id===Number(value))?.department_id??null:Number(value)||null);}}><option value="">Sem serviço ou departamento</option>{roots.length>0&&<optgroup label="Serviços e departamentos do Instituto">{roots.map(u=><option key={u.id} value={`unit:${u.id}`} disabled={!u.department_id||!u.active}>{serviceName(u.name)}{!u.active?' · Inativo':!u.department_id?' · Por configurar':''}</option>)}</optgroup>}{legacy.length>0&&<optgroup label="Outros departamentos">{legacy.map(d=><option key={d.id} value={`department:${d.id}`}>{d.name}</option>)}</optgroup>}</select></label>
  <label className="full">Unidade<select aria-label="Unidade" value={selected&&selected.id!==root?.id?String(selected.id):''} disabled={!root||!subunits.length} onChange={e=>setDepartment((e.target.value?units.find(u=>u.id===Number(e.target.value)):root)?.department_id??null)}><option value="">{subunits.length?'Sem subunidade — afeto ao serviço':'Sem subunidades disponíveis'}</option>{subunits.map(u=><option key={u.id} value={u.id} disabled={!u.department_id||!u.active}>{taskUnitLabel(units,u.id).replace(`${root!.name} / `,'')}{!u.active?' · Inativa':!u.department_id?' · Por configurar':''}</option>)}</select></label>
  <p className="hint full">{selected?<>Enquadramento selecionado: <strong>{taskUnitLabel(units,selected.id)}</strong>.</>:department?<>Departamento selecionado: <strong>{data.departments.find(d=>d.id===department)?.name}</strong>.</>:'Escolha o serviço e, quando aplicável, a unidade onde o utilizador trabalha.'} A associação permite receber tarefas da respetiva área. O perfil de Tarefas é escolhido separadamente na ficha do utilizador.</p>
 </>;
}
