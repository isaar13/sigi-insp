import React from 'react';
import {Building2,Users,CheckCircle2} from 'lucide-react';
import {inspServices,inspBoard,inspOrganizationSource,organizationNameKey} from '../../../packages/shared/organization.js';
import type {TaskUnit,TaskWorkspace} from '../../../packages/shared/tasks.js';

export function TaskOrganization({workspace:w,busy,onImport,onAssign}:{workspace:TaskWorkspace;busy:boolean;onImport:()=>void;onAssign:(unit:TaskUnit|null,name:string)=>void}){
 const findUnit=(name:string,parent:number|null)=>w.units.find(u=>organizationNameKey(u.name)===organizationNameKey(name)&&u.parent_id===parent);
 const missing=inspServices.reduce((total,s)=>{const unit=findUnit(s.name,null);return total+(!unit?.department_id?1:0)+s.children.filter(name=>!unit||!findUnit(name,unit.id)?.department_id).length;},0);
 const assigned=(unitId:number|null)=>w.grants.filter(g=>unitId===null?g.role==='board':(g.unit_id===unitId&&g.role==='service_manager')||(g.role==='board'&&w.people.find(p=>p.id===g.user_id)?.department_id===w.units.find(u=>u.id===unitId)?.department_id)).map(g=>w.people.find(p=>p.id===g.user_id)?.name).filter(Boolean);
 return <section className="panel task-organization" aria-label="Organograma e responsáveis do INSP">
  <div className="section-heading"><div><h2><Building2 size={22}/> Organograma e responsáveis do INSP</h2><p className="muted">Serviços, subunidades e responsáveis para a configuração inicial de Tarefas.</p></div><button className="button secondary" disabled={busy||!missing} onClick={onImport}>{missing?'Carregar estrutura do documento':<><CheckCircle2 size={17}/> Estrutura carregada</>}</button></div>
  <p className="hint">{inspOrganizationSource}. Os nomes abaixo são referências; o administrador atribui os perfis e a afetação nas fichas dos utilizadores.</p>
  <div className="task-org-board"><h3><Users size={20}/> Conselho Diretivo</h3><p className="hint">Presidente e vogais identificados na Deliberação n.º 18/CD-INSP/2026.</p><div className="task-org-board-members">{inspBoard.map(person=><div key={person.name}><span className="task-org-position">{person.position}</span><strong>{person.name}</strong><button className="text-button" disabled={busy} onClick={()=>onAssign(null,person.name)}>Gerir conta de {person.name}</button></div>)}</div><p className="hint">Acesso institucional atribuído a: {assigned(null).join(', ')||'Nenhuma conta associada ao Conselho Diretivo.'}</p></div>
  <div className="task-org-services">{inspServices.map(service=>{
   const unit=findUnit(service.name,null),names=unit?assigned(unit.id):[];
   return <article key={service.code} className="task-org-service"><span className="task-org-code">{service.code}</span><h3>{service.name}</h3><p className="task-org-head"><span>Responsável de referência</span><strong>{service.head||'Por designar'}</strong></p>{'note' in service&&<p className="task-org-note">{service.note}</p>}
    {service.children.length>0&&<ul>{service.children.map(name=><li key={name}>{name}</li>)}</ul>}
    <div className="task-org-assignment"><p className="hint">{!unit?'Unidade por carregar.':!unit.active?'Unidade inativa.':names.length?`Conta com permissão de direção: ${names.join(', ')}`:'Conta da direção por associar.'}</p><button className="text-button" disabled={busy} onClick={()=>onAssign(unit||null,service.head||'')}>Gerir utilizadores</button></div>
   </article>;
  })}</div>
  <p className="hint">Depois de carregar, escolha o serviço e a unidade de cada colaborador em Administração → Editar utilizador. As subunidades ficam ligadas ao respetivo serviço e disponíveis nesse formulário.</p>
  <p className="hint">O documento também refere o Conselho Consultivo, o Conselho Científico e o Fiscal Único. A participação destes órgãos depende da definição dos respetivos acessos pelo INSP.</p>
 </section>;
}
