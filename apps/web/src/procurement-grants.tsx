import React,{useEffect,useRef,useState} from 'react';
import {procurementRoles,procurementGrantStates,type ProcurementGrant,type ProcurementRole,type ProcurementWorkspace} from '../../../packages/shared/procurement.js';
import {DateField} from './date-time-field.js';
import {day,dateTime} from './api.js';

type Save=(url:string,body:unknown,method?:string)=>Promise<boolean>;
export function ProcurementGrants({workspace,save,busy}:{workspace:ProcurementWorkspace;save:Save;busy:boolean}){
 const [editing,setEditing]=useState<ProcurementGrant|null>(null),[user,setUser]=useState(''),[role,setRole]=useState<ProcurementRole>('department_manager'),[department,setDepartment]=useState('');
 const [justification,setJustification]=useState(''),[from,setFrom]=useState(''),[until,setUntil]=useState(''),[revoking,setRevoking]=useState<ProcurementGrant|null>(null),[reason,setReason]=useState(''),[feedback,setFeedback]=useState('');
 const form=useRef<HTMLFormElement>(null);
 useEffect(()=>{if(editing)form.current?.scrollIntoView({block:'start'});},[editing?.id]);
 function reset(){setEditing(null);setUser('');setRole('department_manager');setDepartment('');setJustification('');setFrom('');setUntil('');}
 function edit(grant:ProcurementGrant){setEditing(grant);setUser(String(grant.user_id));setRole(grant.role);setDepartment(String(grant.department_id||''));setJustification(grant.justification||'');setFrom(grant.valid_from||'');setUntil(grant.valid_until||'');setFeedback('');setRevoking(null);}
 return <div>
  <p className="hint">Registe a referência ou fundamento da autorização. A função e o serviço de uma atribuição existente mantêm-se; para os alterar, revogue-a e registe uma nova atribuição autorizada.</p>
  {feedback&&<p role="status">{feedback}</p>}
  <form ref={form} className="form-grid" onSubmit={async event=>{
   event.preventDefault();const period={justification,valid_from:from||null,valid_until:until||null};
   const ok=await save(editing?`/api/procurement/grants/${editing.id}`:'/api/procurement/grants',editing?{...period,expected_version:editing.version}:{...period,user_id:Number(user),role,department_id:role==='department_manager'?Number(department):null},editing?'PATCH':'POST');
   if(ok){setFeedback(editing?'Fundamento e vigência atualizados.':'Atribuição registada.');reset();}
  }}>
   <h3 className="full">{editing?`Editar vigência — ${editing.user}`:'Atribuir função'}</h3>
   <label className="full">Utilizador<select aria-label="Utilizador" value={user} disabled={busy||Boolean(editing)} required onChange={event=>setUser(event.target.value)}><option value="">Selecionar utilizador</option>{editing&&!workspace.users.some(u=>u.id===editing.user_id)&&<option value={editing.user_id}>{editing.user}</option>}{workspace.users.map(u=><option key={u.id} value={u.id}>{u.name} · {u.department||'Sem serviço'}</option>)}</select></label>
   <label>Função<select aria-label="Função" value={role} disabled={busy||Boolean(editing)} onChange={event=>setRole(event.target.value as ProcurementRole)}>{Object.entries(procurementRoles).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
   {role==='department_manager'&&<label>Serviço<select aria-label="Serviço" value={department} required disabled={busy||Boolean(editing)} onChange={event=>setDepartment(event.target.value)}><option value="">Selecionar serviço</option>{workspace.departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>}
   <DateField name="valid_from" label="Válida desde" value={from} onChange={setFrom}/><DateField name="valid_until" label="Válida até" value={until} onChange={setUntil}/>
   <p className="hint full">Sem início indicado, o acesso começa imediatamente. A data final é inclusiva, no horário de Cabo Verde; sem fim indicado, mantém-se até revogação.</p>
   <label className="full">Fundamento da autorização<textarea aria-label="Fundamento da autorização" required minLength={10} maxLength={1000} value={justification} disabled={busy} onChange={event=>setJustification(event.target.value)}/></label>
   <div className="full"><button className="button primary" disabled={busy}>{editing?'Guardar vigência':'Atribuir função'}</button>{editing&&<button className="button secondary" type="button" disabled={busy} onClick={reset}>Cancelar edição</button>}</div>
  </form>
  <div className="procurement-grants">{workspace.grants.map(grant=><article className="procurement-grant-record" key={grant.id}>
   <h3>{grant.user}</h3><p>{procurementRoles[grant.role]}{grant.department?` · ${grant.department}`:' · Institucional'}</p>
   <p><strong>{procurementGrantStates[grant.state]}</strong> · {grant.valid_from?`Desde ${day(grant.valid_from)}`:'Sem início definido'} · {grant.valid_until?`Até ${day(grant.valid_until)}`:'Sem fim definido'}</p>
   <p>{grant.justification||'Registo anterior: fundamento por rever, sem alteração automática dos acessos.'}</p>
   {grant.created_at&&<small>Registada em {dateTime(grant.created_at)}</small>}
   {grant.revoked_at?<p>Revogada em {dateTime(grant.revoked_at)} · {grant.revocation_reason}</p>:<div><button type="button" className="text-button" disabled={busy} onClick={()=>edit(grant)}>Editar vigência</button><button type="button" className="text-button danger" disabled={busy} onClick={()=>{setRevoking(grant);setReason('');setFeedback('');}}>Revogar atribuição</button></div>}
   {revoking?.id===grant.id&&<form className="stack" onSubmit={async event=>{event.preventDefault();if(await save(`/api/procurement/grants/${grant.id}`,{reason,expected_version:revoking.version},'DELETE')){setRevoking(null);setReason('');if(editing?.id===grant.id)reset();setFeedback('Atribuição revogada; histórico preservado.');}}}><label>Fundamento da revogação<textarea aria-label="Fundamento da revogação" required minLength={10} maxLength={1000} value={reason} disabled={busy} onChange={event=>setReason(event.target.value)}/></label><div><button className="button destructive" disabled={busy}>Registar revogação</button><button type="button" className="button secondary" disabled={busy} onClick={()=>setRevoking(null)}>Cancelar revogação</button></div></form>}
  </article>)}</div>
  {!workspace.grants.length&&<p className="hint">Ainda não foram atribuídas funções neste módulo.</p>}
 </div>;
}
