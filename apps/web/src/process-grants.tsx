import React, {useEffect, useRef, useState} from 'react';
import {Pencil, Trash2, X} from 'lucide-react';
import {processRoles, type ProcessGrant, type ProcessRole, type ProcessWorkspace} from '../../../packages/shared/processes.js';
import {day, localDate} from './api.js';
import {DateField} from './date-time-field.js';

type Save = (url:string, body:unknown, method?:string) => Promise<boolean>;
const snapshot = (g:ProcessGrant) => ({user_id:g.user_id, role:g.role, type_id:g.type_id,
  department_id:g.department_id, justification:g.justification, expires_at:g.expires_at});

export function ProcessGrants({workspace:w, save, busy, onReset}:{workspace:ProcessWorkspace; save:Save; busy:boolean; onReset:()=>void}) {
  const [editing, setEditing] = useState<ProcessGrant|null>(null);
  const [user, setUser] = useState(''), [role, setRole] = useState<ProcessRole>('protocol');
  const [type, setType] = useState(''), [department, setDepartment] = useState('');
  const [expiry, setExpiry] = useState(''), [justification, setJustification] = useState(''), [feedback, setFeedback] = useState('');
  const formRef = useRef<HTMLFormElement>(null), roleRef = useRef<HTMLSelectElement>(null);
  useEffect(() => {if(editing){formRef.current?.scrollIntoView({block:'start'}); roleRef.current?.focus({preventScroll:true});}}, [editing?.id]);
  const reset = () => {setEditing(null);setUser('');setRole('protocol');setType('');setDepartment('');setExpiry('');setJustification('');onReset();};
  const edit = (g:ProcessGrant) => {
    setEditing(g);setUser(String(g.user_id));setRole(g.role);setType(g.type_id===null?'':String(g.type_id));
    setDepartment(g.department_id===null?'':String(g.department_id));setExpiry(g.expires_at?localDate(new Date(g.expires_at)):'');
    setJustification(g.justification);setFeedback('');onReset();
  };
  return <div className="process-grant-management">
    <p className="hint">A conta precisa do módulo autorizado. As funções podem ficar limitadas a um tipo e serviço. Fundamente os acessos clínicos e de auditoria.</p>
    {feedback&&<p className="task-success" role="status">{feedback}</p>}
    <form ref={formRef} className="form-grid process-grant-form" onSubmit={async e=>{
      e.preventDefault();
      const originalDate=editing?.expires_at?localDate(new Date(editing.expires_at)):'';
      const body={user_id:Number(user),role,type_id:Number(type)||null,department_id:Number(department)||null,justification,
        expires_at:editing&&expiry===originalDate?editing.expires_at:expiry?new Date(`${expiry}T23:59:59-01:00`).toISOString():null};
      if(await save(editing?`/api/processes/grants/${editing.id}`:'/api/processes/grants',editing?{...body,expected:snapshot(editing)}:body,editing?'PATCH':'POST')){
        const wasEditing=Boolean(editing);reset();setFeedback(wasEditing?'Alterações guardadas.':'Nova função atribuída.');
      }
    }}>
      <h3 className="full">{editing?`Editar função — ${editing.user}`:'Atribuir uma função'}</h3>
      <label className="full">Utilizador<select aria-label="Utilizador" value={user} disabled={busy||Boolean(editing)} required onChange={e=>setUser(e.target.value)}>
        <option value="">Selecionar</option>{editing&&!w.people.some(u=>u.id===editing.user_id)&&<option value={editing.user_id}>{editing.user}</option>}
        {w.people.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}
      </select></label>
      <label>Função<select aria-label="Função" ref={roleRef} value={role} disabled={busy} onChange={e=>setRole(e.target.value as ProcessRole)}>
        {Object.entries(processRoles).map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select></label>
      <label>Âmbito do tipo<select aria-label="Âmbito do tipo" value={type} disabled={busy} onChange={e=>setType(e.target.value)}><option value="">Todos os tipos</option>{w.types.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
      <label>Âmbito do serviço<select aria-label="Âmbito do serviço" value={department} disabled={busy} onChange={e=>setDepartment(e.target.value)}><option value="">Institucional</option>{w.departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
      <DateField name="expires_at" label="Acesso até" value={expiry} onChange={setExpiry} required={role==='auditor'}/>
      <label className="full">Justificação da autorização<textarea aria-label="Justificação da autorização" value={justification} disabled={busy} onChange={e=>setJustification(e.target.value)} minLength={10} maxLength={1000} required/></label>
      <div className="full process-grant-actions">
        <button className="button primary" disabled={busy}>{editing?'Guardar alterações':'Atribuir função'}</button>
        {editing&&<button type="button" className="button secondary" disabled={busy} onClick={()=>{reset();setFeedback('');}}><X size={16}/> Cancelar edição</button>}
      </div>
    </form>
    <div className="process-grants">{w.grants.map(g=><article key={g.id} className={editing?.id===g.id?'is-editing':''}>
      <strong>{g.user}</strong><p>{processRoles[g.role]} · {w.types.find(t=>t.id===g.type_id)?.name||'Todos os tipos'} · {w.departments.find(d=>d.id===g.department_id)?.name||'Institucional'}</p>
      <p>{g.justification}{g.expires_at?` · Até ${day(g.expires_at)}`:''}</p>
      <div className="process-grant-actions">
        <button type="button" className="text-button" disabled={busy} onClick={()=>edit(g)}><Pencil size={16}/> Editar função</button>
        <button type="button" className="text-button" disabled={busy} onClick={async()=>{
          if(await save(`/api/processes/grants/${g.id}`,{},'DELETE')){if(editing?.id===g.id)reset();setFeedback('Função removida.');}
        }}><Trash2 size={16}/> Remover função</button>
      </div>
    </article>)}</div>
    {!w.grants.length&&<p className="hint">Ainda não foram atribuídas funções neste módulo.</p>}
  </div>;
}
