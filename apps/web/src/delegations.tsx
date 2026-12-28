import React,{useEffect,useState} from 'react';
import {Plus,Trash2,RefreshCw} from 'lucide-react';
import type {State} from '../../../packages/shared/index.js';
import {moduleNames,type Module} from '../../../packages/shared/index.js';
import {api,day,localDate} from './api.js';
import {Dialog,Empty} from './ui.js';
import {DateField} from './date-time-field.js';

 type Delegation={
  id:number;
  delegator_user_id:number;
  delegate_user_id:number;
  delegator_name:string;
  delegate_name:string;
  scope:string;
  scope_ref:string|null;
  max_value_cve?:number|null;
  allow_financial_approval?:boolean;
  valid_from:string;
  valid_until:string|null;
  reason:string|null;
  revoked_at:string|null;
  revoked_by:number|null;
  revoked_reason:string|null;
  created_at:string;
 };

type DelegationsData={as_delegator:Delegation[];as_delegate:Delegation[]};

const scopeLabel=(scope:string)=>(moduleNames[scope as Module]||scope);
const isActive=(d:Delegation)=>d.revoked_at===null&&(!d.valid_until||d.valid_until>=localDate());

function DelegationRow({d,canRevoke,onRevoke}:{d:Delegation;canRevoke:boolean;onRevoke:(id:number)=>void}){
 const active=isActive(d);
 return (
  <tr>
   <td>{d.delegator_name}</td>
   <td>{d.delegate_name}</td>
   <td>{scopeLabel(d.scope)}{d.scope_ref&&<span className="muted"> · {d.scope_ref}</span>}</td>
   <td>{d.valid_until?`${day(d.valid_from)} → ${day(d.valid_until)}`:day(d.valid_from)+' · em aberto'}</td>
   <td>{d.reason||<span className="muted">—</span>}</td>
   <td>
    {d.revoked_at
     ?<span className="status danger"><span/>Revogada</span>
     :active
      ?<span className="status active"><span/>Vigente</span>
      :<span className="status"><span/>Expirada</span>}
   </td>
   <td>
    {canRevoke&&active&&(
     <button className="icon-button" aria-label="Revogar delegação" title="Revogar" onClick={()=>onRevoke(d.id)}>
      <Trash2 size={16}/>
     </button>
    )}
   </td>
  </tr>
 );
}

function DelegationTable({rows,userId,onRevoke,emptyText}:{rows:Delegation[];userId:number;onRevoke:(id:number)=>void;emptyText:string}){
 if(!rows.length)return <Empty title="Sem delegações" text={emptyText}/>;
 return (
  <div className="table-wrapper" role="region" aria-label="Tabela de delegações">
   <table>
    <thead>
     <tr>
      <th scope="col">Titular</th>
      <th scope="col">Substituto</th>
      <th scope="col">Âmbito</th>
      <th scope="col">Vigência</th>
      <th scope="col">Motivo</th>
      <th scope="col">Estado</th>
      <th scope="col"><span className="sr-only">Ações</span></th>
     </tr>
    </thead>
    <tbody>
     {rows.map(d=>(
      <DelegationRow
       key={d.id}
       d={d}
       canRevoke={d.delegator_user_id===userId}
       onRevoke={onRevoke}
      />
     ))}
    </tbody>
   </table>
  </div>
 );
}

type CreateForm={
 delegate_user_id:string;
 scope:string;
 scope_ref:string;
 max_value_cve:string;
 allow_financial_approval:boolean;
 valid_from:string;
 valid_until:string;
 reason:string;
};
const emptyForm=():CreateForm=>({
 delegate_user_id:'',
 scope:'procurement',
 scope_ref:'',
 max_value_cve:'',
 allow_financial_approval:false,
 valid_from:localDate(),
 valid_until:'',
 reason:'',
});

export function DelegationsArea({state}:{state:State}){
 const user=state.user;
 const [data,setData]=useState<DelegationsData|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [toast,setToast]=useState('');
 const [creating,setCreating]=useState(false);
 const [revoking,setRevoking]=useState<Delegation|null>(null);
 const [form,setForm]=useState<CreateForm>(emptyForm());
 const [revokeReason,setRevokeReason]=useState('');

 const load=async()=>{
  setBusy(true);
  try{
   const result=await api<DelegationsData>('/api/delegations');
   setData(result);
  }catch(e){
   setError(e instanceof Error?e.message:'Não foi possível carregar as delegações.');
  }finally{setBusy(false);}
 };

 useEffect(()=>{void load();},[]);
 useEffect(()=>{if(toast){const t=setTimeout(()=>setToast(''),6000);return()=>clearTimeout(t);}},[toast]);

 if(!user)return null;

 const availableScopes=user.modules.map(m=>({value:m,label:moduleNames[m]}));

 const handleCreate=async(e:React.FormEvent)=>{
  e.preventDefault();
  if(busy)return;
  setBusy(true);setError('');
  try{
   const body={
    delegator_user_id:user.id,
    delegate_user_id:Number(form.delegate_user_id),
    scope:form.scope,
    scope_ref:form.scope_ref||null,
    max_value_cve:form.max_value_cve?Number(form.max_value_cve):null,
    allow_financial_approval:form.allow_financial_approval,
    valid_from:form.valid_from,
    valid_until:form.valid_until||null,
    reason:form.reason||null,
   };
   const result=await api<{id:number;message:string}>('/api/delegations',body);
   setToast(result.message);
   setCreating(false);
   setForm(emptyForm());
   await load();
  }catch(e){
   setError(e instanceof Error?e.message:'Não foi possível criar a delegação.');
  }finally{setBusy(false);}
 };

 const handleRevoke=async(e:React.FormEvent)=>{
  e.preventDefault();
  if(!revoking||busy)return;
  setBusy(true);setError('');
  try{
   const result=await api<{message:string}>('/api/delegations/'+revoking.id,{reason:revokeReason||null},'DELETE');
   setToast(result.message);
   setRevoking(null);
   setRevokeReason('');
   await load();
  }catch(e){
   setError(e instanceof Error?e.message:'Não foi possível revogar a delegação.');
  }finally{setBusy(false);}
 };

 return (
  <div className="admin-grid">
   {toast&&<div className="toast success" role="status">{toast}</div>}
   {error&&<div className="inline-error" role="alert">{error}</div>}

   <section className="panel">
    <div className="section-heading">
     <h2>As minhas delegações</h2>
     <div className="section-actions">
      <button className="icon-button" aria-label="Atualizar" disabled={busy} onClick={()=>void load()}>
       <RefreshCw size={17} className={busy?'spin':''}/>
      </button>
      {Boolean(availableScopes.length)&&(
       <button className="button primary" onClick={()=>{setCreating(true);setError('');}}>
        <Plus size={17}/> Nova delegação
       </button>
      )}
     </div>
    </div>

    <h3>Como titular</h3>
    <DelegationTable
     rows={data?.as_delegator??[]}
     userId={user.id}
     onRevoke={id=>{const d=(data?.as_delegator??[]).find(x=>x.id===id);if(d){setRevoking(d);setRevokeReason('');setError('');}}}
     emptyText="Ainda não criou nenhuma delegação."
    />

    <h3>Como substituto</h3>
    <DelegationTable
     rows={data?.as_delegate??[]}
     userId={user.id}
     onRevoke={()=>{}}
     emptyText="Nenhuma delegação ativa em que seja substituto."
    />
   </section>

   {creating&&(
    <Dialog
     title="Nova delegação"
     module="Delegações"
     busy={busy}
     error={error}
     onClose={()=>{setCreating(false);setError('');}}
    >
     <form className="form-grid" onSubmit={handleCreate}>
      <label className="full">Substituto (ID do utilizador)
       <input
        type="number"
        min={1}
        required
        value={form.delegate_user_id}
        onChange={e=>setForm({...form,delegate_user_id:e.target.value})}
       />
       <span className="hint">Introduza o identificador numérico do utilizador substituto.</span>
      </label>
      <label>Âmbito (módulo)
       <select value={form.scope} required onChange={e=>setForm({...form,scope:e.target.value})}>
        {availableScopes.map(s=><option key={s.value} value={s.value}>{s.label}</option>)}
       </select>
      </label>
      <label>Referência de âmbito (opcional)
       <input maxLength={200} value={form.scope_ref} onChange={e=>setForm({...form,scope_ref:e.target.value})}/>
      </label>
      <label>Alçada máxima em CVE (opcional)
       <input type="number" min={0} step="0.01" placeholder="Sem limite" value={form.max_value_cve} onChange={e=>setForm({...form,max_value_cve:e.target.value})}/>
      </label>
      <label className="checkbox-label">
       <input type="checkbox" checked={form.allow_financial_approval} onChange={e=>setForm({...form,allow_financial_approval:e.target.checked})}/>
       Inclui autorização financeira (sujeito a validação)
      </label>
      <DateField label="Data de início" name="valid_from" required value={form.valid_from} onChange={v=>setForm({...form,valid_from:v})}/>
      <DateField label="Data de fim (opcional)" name="valid_until" min={form.valid_from||undefined} value={form.valid_until} onChange={v=>setForm({...form,valid_until:v})}/>
      <label className="full">Motivo (opcional)
       <textarea maxLength={1000} rows={2} value={form.reason} onChange={e=>setForm({...form,reason:e.target.value})}/>
      </label>
      <div className="form-actions full">
       <button type="button" className="button secondary" disabled={busy} onClick={()=>{setCreating(false);setError('');}}>Cancelar</button>
       <button className="button primary" disabled={busy}>Criar delegação</button>
      </div>
     </form>
    </Dialog>
   )}

   {revoking&&(
    <Dialog
     title="Revogar delegação"
     module="Delegações"
     busy={busy}
     error={error}
     onClose={()=>{setRevoking(null);setError('');}}
    >
     <form className="stack" onSubmit={handleRevoke}>
      <p className="muted">Revogar a delegação de âmbito <strong>{scopeLabel(revoking.scope)}</strong> para <strong>{revoking.delegate_name}</strong>. O registo é preservado.</p>
      <label>Motivo da revogação (opcional)
       <textarea maxLength={1000} rows={2} value={revokeReason} onChange={e=>setRevokeReason(e.target.value)}/>
      </label>
      <div className="confirm-actions">
       <button type="button" className="button secondary" disabled={busy} onClick={()=>{setRevoking(null);setError('');}}>Cancelar</button>
       <button className="button destructive" disabled={busy}>Confirmar revogação</button>
      </div>
     </form>
    </Dialog>
   )}
  </div>
 );
}
