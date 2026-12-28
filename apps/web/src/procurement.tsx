import React,{useEffect,useMemo,useState} from 'react';
import {ArrowRight,Download,FileText,Plus,RefreshCw,Send,ShieldCheck,Trash2,Upload} from 'lucide-react';
import type {InstitutionalOriginUnit} from '../../../packages/shared/institutional.js';
import type {State} from '../../../packages/shared/index.js';
import {procurementPriorities,procurementRoles,procurementStatuses,type ProcurementDetail,type ProcurementGovernanceRules,type ProcurementItemInput,type ProcurementRole,type ProcurementStatus,type ProcurementWorkflowStep,type ProcurementWorkspace} from '../../../packages/shared/procurement.js';
import {ProcurementGrants} from './procurement-grants.js';
import {api,day,field,money,localDate} from './api.js';
import {DateField} from './date-time-field.js';
import {FilterPanel} from './filter-panel.js';
import {CollectionControls,Dialog,Empty,paginateItems,type CollectionView} from './ui.js';

type Draft={origin_unit_id?:number|null;request_type:'goods'|'services';title:string;justification:string;priority:keyof typeof procurementPriorities;estimated_value:number|null;items:ProcurementItemInput[]};
const emptyItem=():ProcurementItemInput=>({description:'',specifications:'',quantity:1,unit:'unidade',estimated_unit_value:null});
const statusClass=(status:string)=>['completed','authorized'].includes(status)?'success':['rejected','cancelled'].includes(status)?'danger':status==='returned'?'warning':'';
const stageLabels:Record<ProcurementWorkflowStep['status'],string>={validation:'Em validação',administrative_review:'Em análise administrativa',financial_review:'Em análise financeira',awaiting_authorization:'Aguarda autorização',authorized:'Autorizada internamente',in_acquisition:'Em aquisição',in_reception:'Em receção'};

function RequisitionForm({initial,version,originUnits,originLocked,originName,onSave,onClose,busy,error}:{originUnits:InstitutionalOriginUnit[];originLocked?:boolean;originName?:string|null;initial?:Draft;version?:number;onSave:(body:Draft,version?:number)=>Promise<void>;onClose:()=>void;busy:boolean;error:string}){
 const [draft,setDraft]=useState<Draft>(initial||{request_type:'goods',title:'',justification:'',priority:'normal',estimated_value:null,items:[emptyItem()]});
 const updateItem=(index:number,patch:Partial<ProcurementItemInput>)=>setDraft(value=>({...value,items:value.items.map((item,i)=>i===index?{...item,...patch}:item)}));
 return <Dialog title={version?'Editar rascunho de requisição':'Nova requisição'} module="Requisições de Bens e Serviços" onClose={onClose} busy={busy} error={error}>
  <form className="form-grid" onSubmit={event=>{event.preventDefault();void onSave(draft,version);}}>
   <label>Tipo<select value={draft.request_type} onChange={event=>setDraft({...draft,request_type:event.target.value as Draft['request_type']})}><option value="goods">Bens / produtos</option><option value="services">Serviços</option></select></label>
   <label>Prioridade<select value={draft.priority} onChange={event=>setDraft({...draft,priority:event.target.value as Draft['priority']})}>{Object.entries(procurementPriorities).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
   <label className="full">Unidade de origem<select value={draft.origin_unit_id??''} disabled={originLocked} onChange={event=>setDraft({...draft,origin_unit_id:Number(event.target.value)||null})}><option value="">O meu serviço principal</option>{draft.origin_unit_id&&!originUnits.some(u=>u.id===draft.origin_unit_id)&&<option value={draft.origin_unit_id}>{originName||'Unidade registada'} (vínculo indisponível)</option>}{originUnits.map(unit=><option key={unit.id} value={unit.id} disabled={unit.department_id===null}>{unit.name}{unit.department_id===null?' — encaminhamento por configurar':''}</option>)}</select></label>
   <p className="hint full">Escolha uma unidade a que está vinculado. Depois da submissão, a origem mantém-se, incluindo quando o pedido é devolvido para correção.</p>
   <label className="full">Título da necessidade<input value={draft.title} minLength={3} maxLength={180} required onChange={event=>setDraft({...draft,title:event.target.value})}/></label>
   <label className="full">Justificação<textarea rows={3} maxLength={4000} value={draft.justification} onChange={event=>setDraft({...draft,justification:event.target.value})}/></label>
   <label>Valor total estimado (CVE)<input type="number" min={0} step="0.01" value={draft.estimated_value??''} onChange={event=>setDraft({...draft,estimated_value:event.target.value===''?null:Number(event.target.value)})}/></label>
   <fieldset className="full procurement-items"><legend>Itens pretendidos</legend>
    {draft.items.map((item,index)=><div className="procurement-item-form" key={index}>
     <label>Descrição<input required minLength={2} maxLength={300} value={item.description} onChange={event=>updateItem(index,{description:event.target.value})}/></label>
     <label>Quantidade<input type="number" min={0.001} step="0.001" required value={item.quantity} onChange={event=>updateItem(index,{quantity:Number(event.target.value)})}/></label>
     <label>Unidade<input required maxLength={40} value={item.unit} onChange={event=>updateItem(index,{unit:event.target.value})}/></label>
     <label>Valor unitário estimado (CVE)<input type="number" min={0} step="0.01" value={item.estimated_unit_value??''} onChange={event=>updateItem(index,{estimated_unit_value:event.target.value===''?null:Number(event.target.value)})}/></label>
     <label className="full">Especificações técnicas<textarea rows={2} maxLength={2000} value={item.specifications} onChange={event=>updateItem(index,{specifications:event.target.value})}/></label>
     <button type="button" className="text-button danger" disabled={draft.items.length<=1} onClick={()=>setDraft({...draft,items:draft.items.filter((_,i)=>i!==index)})}><Trash2 size={15}/> Remover item</button>
    </div>)}
    <button type="button" className="button secondary" disabled={draft.items.length>=50} onClick={()=>setDraft({...draft,items:[...draft.items,emptyItem()]})}><Plus size={16}/> Adicionar item</button>
   </fieldset>
   <p className="hint full">O rascunho pode ser alterado antes da submissão. Os valores são estimativas e não representam cabimento, adjudicação ou autorização de pagamento.</p>
   <button className="button primary full" disabled={busy}>Guardar rascunho</button>
  </form>
 </Dialog>;
}

function WorkflowSettings({onClose}:{onClose:()=>void}){
 const [flows,setFlows]=useState<Record<string,ProcurementWorkflowStep[]>>({}),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{void api<Array<{request_type:'goods'|'services';steps:ProcurementWorkflowStep[]}>>('/api/procurement/workflows').then(rows=>setFlows(Object.fromEntries(rows.map(row=>[row.request_type,row.steps])))).catch(e=>setError(e.message));},[]);
 const change=(type:string,index:number,role:ProcurementRole)=>setFlows(current=>({...current,[type]:current[type].map((step,i)=>i===index?{...step,role}:step)}));
 return <Dialog title="Configurar etapas de análise" module="Requisições de Bens e Serviços" onClose={onClose} busy={busy} error={error}>
  <p className="muted">Configure quem executa cada etapa. A autorização interna é distinta da adjudicação e do pagamento. Os fluxos existentes mantêm a versão usada quando foram submetidos.</p>
  <div className="procurement-workflows">{(['goods','services'] as const).map(type=><section className="procurement-workflow" key={type}><h3>{type==='goods'?'Bens e produtos':'Serviços'}</h3>{flows[type]?.map((step,index)=><label key={step.status}>{stageLabels[step.status]}<select value={step.role} onChange={event=>change(type,index,event.target.value as ProcurementRole)}>{Object.entries(procurementRoles).map(([role,label])=><option key={role} value={role}>{label}</option>)}</select></label>)}</section>)}</div>
  <button className="button primary" disabled={busy||!flows.goods||!flows.services} onClick={async()=>{setBusy(true);setError('');try{for(const type of ['goods','services'])await api(`/api/procurement/workflows/${type}`,{steps:flows[type]},'PUT');onClose();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}}>Guardar fluxos</button>
 </Dialog>;
}

function StageRecord({label,value,busy,onSave}:{label:string;value:string;busy:boolean;onSave:(value:string)=>Promise<void>}){
 const [draft,setDraft]=useState(value);
 useEffect(()=>setDraft(value),[value]);
 return <form className="procurement-stage-record" onSubmit={event=>{event.preventDefault();void onSave(draft);}}><label>{label}<input maxLength={2000} value={draft} required minLength={2} onChange={event=>setDraft(event.target.value)}/></label><button className="button secondary" disabled={busy||draft.trim()===value}>Guardar</button></form>;
}

export function ProcurementArea({state}:{state:State}){
 const [workspace,setWorkspace]=useState<ProcurementWorkspace|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[selected,setSelected]=useState<ProcurementDetail|null>(null),[form,setForm]=useState<{draft:Draft;version?:number;id?:number;originLocked?:boolean;originName?:string|null}|null>(null),[showWorkflow,setShowWorkflow]=useState(false),[showGrants,setShowGrants]=useState(false),[showGovernance,setShowGovernance]=useState(false),[govRules,setGovRules]=useState<ProcurementGovernanceRules|null>(null),[stockRes,setStockRes]=useState<{reservations:any[];available_batches:any[];movements:any[]}|null>(null),[resBatchId,setResBatchId]=useState(''),[resQty,setResQty]=useState('1'),[resNote,setResNote]=useState(''),[view,setView]=useState<CollectionView>('cards'),[page,setPage]=useState(1),[pageSize,setPageSize]=useState(12),[search,setSearch]=useState(''),[statusFilter,setStatusFilter]=useState<ProcurementStatus|'all'>('all'),[decisionNote,setDecisionNote]=useState('');
 const [stockStatus,setStockStatus]=useState<'available'|'partial'|'unavailable'|'not_applicable'>('not_applicable'),[stockNote,setStockNote]=useState('');
 const [requestType,setRequestType]=useState(''),[departmentFilter,setDepartmentFilter]=useState(''),[priorityFilter,setPriorityFilter]=useState(''),[dateFrom,setDateFrom]=useState(''),[dateUntil,setDateUntil]=useState('');
 const refresh=async()=>{const result=await api<ProcurementWorkspace>('/api/procurement/workspace');setWorkspace(result);};
 useEffect(()=>{let mounted=true;api<ProcurementWorkspace>('/api/procurement/workspace').then(result=>{if(mounted)setWorkspace(result);}).catch(e=>{if(mounted)setError(e.message);});return()=>{mounted=false;};},[state]);
 const filteredRequisitions=useMemo(()=>{const term=search.trim().toLocaleLowerCase('pt');return(workspace?.requisitions||[]).filter(item=>(statusFilter==='all'||item.status===statusFilter)&&(!requestType||item.request_type===requestType)&&(!departmentFilter||item.department_id===Number(departmentFilter))&&(!priorityFilter||item.priority===priorityFilter)&&(!dateFrom||localDate(new Date(item.created_at))>=dateFrom)&&(!dateUntil||localDate(new Date(item.created_at))<=dateUntil)&&(!term||`${item.code} ${item.title} ${item.requester} ${item.department||''} ${item.origin_unit_name||''}`.toLocaleLowerCase('pt').includes(term)));},[workspace,search,statusFilter,requestType,departmentFilter,priorityFilter,dateFrom,dateUntil]);
 const pageData=useMemo(()=>paginateItems(filteredRequisitions,page,pageSize),[filteredRequisitions,page,pageSize]);
 const filterCount=[search.trim(),statusFilter!=='all',requestType,departmentFilter,priorityFilter,dateFrom,dateUntil].filter(Boolean).length;
 const clearFilters=()=>{setSearch('');setStatusFilter('all');setRequestType('');setDepartmentFilter('');setPriorityFilter('');setDateFrom('');setDateUntil('');setPage(1);};
 const reloadSelected=async(id:number)=>{
  const [detail,resData,movData]=await Promise.all([
   api<ProcurementDetail>(`/api/procurement/requisitions/${id}`),
   api<{reservations:any[];available_batches:any[]}>(`/api/procurement/requisitions/${id}/stock-reservations`).catch(()=>({reservations:[],available_batches:[]})),
   state.user?.modules.includes('stocks')?api<{movements:any[]}>(`/api/stocks/movements/by-requisition/${id}`).catch(()=>({movements:[]})):Promise.resolve({movements:[]}),
  ]);
  setSelected(detail);
  setStockRes({reservations:resData.reservations,available_batches:resData.available_batches,movements:movData.movements});
 };
 const saveDraft=async(body:Draft,version?:number)=>{
  const editId=form?.id;
  setBusy(true);setError('');
  try{const result=await api<{id?:number;message:string}>(editId?`/api/procurement/requisitions/${editId}`:'/api/procurement/requisitions',version?{...body,version}:body,editId?'PATCH':'POST');await refresh();if(result.id)await reloadSelected(result.id);else if(editId)await reloadSelected(editId);setForm(null);}
  catch(e){setError((e as Error).message);}finally{setBusy(false);}
 };
 const act=async(id:number,decision:'advance'|'return'|'reject'|'cancel'|'submit',version:number)=>{
  setBusy(true);setError('');
  try{if(decision==='submit')await api(`/api/procurement/requisitions/${id}/submit`,{version});else await api(`/api/procurement/requisitions/${id}/transition`,{decision,note:decisionNote,version});await refresh();await reloadSelected(id);setDecisionNote('');}
  catch(e){setError((e as Error).message);}finally{setBusy(false);}
 };
 const saveGrant=async(url:string,body:unknown,method?:string)=>{setBusy(true);setError('');try{await api(url,body,method);await refresh();return true;}catch(e){setError((e as Error).message);await refresh().catch(()=>{});return false;}finally{setBusy(false);}};
 const detail=selected;
 const req=detail?.requisition;
 useEffect(()=>{if(!req)return;setStockStatus(req.stock_check==='pending'?'not_applicable':req.stock_check);setStockNote(req.stock_check_note);},[req?.id]);
 const canGrant=(role:ProcurementRole,departmentId:number|null)=>Boolean(workspace?.my_grants.some(grant=>grant.role===role&&(grant.department_id===null||grant.department_id===departmentId)));
 const recordStage=async(fieldName:'budget_reference'|'authorization_reference'|'procurement_reference'|'reception_note',value:string)=>{
  if(!req)return;setBusy(true);setError('');
  try{await api(`/api/procurement/requisitions/${req.id}/record`,{field:fieldName,value,version:req.version});await refresh();await reloadSelected(req.id);}
  catch(e){setError((e as Error).message);}finally{setBusy(false);}
 };
 const saveStockCheck=async(event:React.FormEvent<HTMLFormElement>)=>{
  event.preventDefault();if(!req)return;setBusy(true);setError('');
  try{await api(`/api/procurement/requisitions/${req.id}/stock-check`,{status:stockStatus,note:stockNote,version:req.version});await refresh();await reloadSelected(req.id);setStockNote('');}
  catch(e){setError((e as Error).message);}finally{setBusy(false);}
 };
 const canCancel=Boolean(req&&req.requester_id===state.user?.id&&['draft','returned','validation','administrative_review','financial_review','awaiting_authorization'].includes(req.status));
 return <div className="procurement-area">
  <div className="procurement-toolbar"><p className="muted">Registe necessidades de bens e serviços e acompanhe a tramitação institucional.</p><div className="procurement-actions"><button className="button primary" onClick={()=>{setError('');setForm({draft:{origin_unit_id:null,request_type:'goods',title:'',justification:'',priority:'normal',estimated_value:null,items:[emptyItem()]}});}}><Plus size={16}/> Nova requisição</button>{workspace?.technical_admin&&<><button className="button secondary" onClick={()=>setShowWorkflow(true)}><ShieldCheck size={16}/> Fluxos</button><button className="button secondary" onClick={()=>setShowGrants(true)}>Permissões</button><button className="button secondary" onClick={async()=>{setShowGovernance(true);try{setGovRules(await api<ProcurementGovernanceRules>('/api/procurement/governance'));}catch{}}}>Alçadas e segregação</button></>}</div></div>
  {error&&<p className="inline-error" role="alert">{error}<button className="text-button" onClick={()=>void refresh().catch(e=>setError(e.message))}>Tentar novamente</button></p>}
  {workspace&&<section className="panel"><div className="section-heading"><div><h2>Requisições</h2><p className="muted">A aprovação interna não substitui os procedimentos oficiais de aquisição.</p></div></div>
   <div className="procurement-filters"><label>Pesquisar<input type="search" value={search} placeholder="Código, título, requerente ou serviço" onChange={event=>{setSearch(event.target.value);setPage(1);}}/></label><label>Estado<select value={statusFilter} onChange={event=>{setStatusFilter(event.target.value as ProcurementStatus|'all');setPage(1);}}><option value="all">Todos os estados</option>{Object.entries(procurementStatuses).map(([status,label])=><option key={status} value={status}>{label}</option>)}</select></label></div>
   <FilterPanel description="Combine tipo de requisição, serviço, prioridade e período de registo." activeCount={filterCount} onClear={clearFilters}><div className="process-filters"><label>Tipo de requisição<select value={requestType} onChange={e=>{setRequestType(e.target.value);setPage(1);}}><option value="">Todos</option><option value="goods">Bens</option><option value="services">Serviços</option></select></label><label>Serviço<select value={departmentFilter} onChange={e=>{setDepartmentFilter(e.target.value);setPage(1);}}><option value="">Todos</option>{[...new Map(workspace.requisitions.filter(r=>r.department_id).map(r=>[r.department_id,r.department])).entries()].map(([id,name])=><option key={id} value={id!}>{name}</option>)}</select></label><label>Prioridade<select value={priorityFilter} onChange={e=>{setPriorityFilter(e.target.value);setPage(1);}}><option value="">Todas</option>{Object.entries(procurementPriorities).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label><DateField name="from" label="Registo desde" value={dateFrom} onChange={v=>{setDateFrom(v);setPage(1);}}/><DateField name="until" label="Registo até" value={dateUntil} onChange={v=>{setDateUntil(v);setPage(1);}}/></div></FilterPanel>
   <CollectionControls view={view} onViewChange={setView} page={pageData.page} pageCount={pageData.pageCount} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={size=>{setPageSize(size);setPage(1);}} start={pageData.start} end={pageData.end} total={pageData.total} label="requisições"/>
   {pageData.items.length?<div className="procurement-grid" data-view={view}>{pageData.items.map(requisition=><button type="button" className="procurement-card" key={requisition.id} onClick={()=>{setError('');setDecisionNote('');void reloadSelected(requisition.id).catch(e=>setError(e.message));}}>
    <div className="procurement-card-head"><span className={`procurement-status ${statusClass(requisition.status)}`}>{procurementStatuses[requisition.status]}</span><span>{requisition.code}</span></div>
    <h3>{requisition.title}</h3><p>{requisition.request_type==='goods'?'Bens / produtos':'Serviços'} · {requisition.department||'Sem serviço'} · {day(requisition.created_at)}</p>
    <div className="procurement-card-foot"><strong>{procurementPriorities[requisition.priority]}{requisition.estimated_value!==null?` · ${money(requisition.estimated_value)}`:''}</strong><span>{requisition.can_act?'Ação pendente':'Abrir detalhes'} <ArrowRight size={15}/></span></div>
   </button>)}</div>:<Empty title="Ainda sem requisições" text="Crie um rascunho para começar a registar uma necessidade de bens ou serviços."/>}
  </section>}
  {form&&<RequisitionForm originUnits={workspace?.origin_units||[]} originLocked={form.originLocked} originName={form.originName} initial={form.draft} version={form.version} busy={busy} error={error} onClose={()=>setForm(null)} onSave={saveDraft}/>}
  {req&&detail&&<Dialog title={`${req.code} · ${procurementStatuses[req.status]}`} module="Requisições de Bens e Serviços" onClose={()=>setSelected(null)} busy={busy} error={error}>
   <div className="procurement-detail">
    <h3>{req.title}</h3><p><strong>Requerente:</strong> {req.requester} · {req.department||'Sem serviço'}</p><p><strong>Unidade de origem:</strong> {req.origin_unit_name||'Serviço principal (sem unidade explícita)'}</p><p><strong>Tipo:</strong> {req.request_type==='goods'?'Bens / produtos':'Serviços'} · <strong>Prioridade:</strong> {procurementPriorities[req.priority]}</p><p><strong>Valor estimado:</strong> {req.estimated_value===null?'Não indicado':money(req.estimated_value)}</p><p><strong>Justificação:</strong> {req.justification||'Não indicada'}</p>
    {Boolean(detail.governance_alerts?.length)&&<div className="inline-error" role="status"><strong>Alertas de alçada e segregação (proposta SP-04.07):</strong><ul>{detail.governance_alerts!.map((a,i)=><li key={i}>{a}</li>)}</ul></div>}
    <h3>Itens solicitados</h3>{detail.items.map(item=><article className="procurement-detail-item" key={item.id}><strong>{item.position}. {item.description}</strong><p>{item.quantity} {item.unit}{item.estimated_unit_value===null?'':` · ${money(item.estimated_unit_value)} / unidade`}</p>{item.specifications&&<p>{item.specifications}</p>}</article>)}
    <div className="procurement-detail-grid"><p><strong>Verificação de stock:</strong> {req.stock_check==='pending'?'Pendente':req.stock_check==='not_applicable'?'Não aplicável':req.stock_check==='available'?'Disponível':req.stock_check==='partial'?'Parcialmente disponível':'Indisponível'}{req.stock_check_note&&<small>{req.stock_check_note}</small>}</p>{req.budget_reference&&<p><strong>Referência financeira:</strong> {req.budget_reference}</p>}{req.authorization_reference&&<p><strong>Referência de autorização:</strong> {req.authorization_reference}</p>}{req.procurement_reference&&<p><strong>Referência de aquisição:</strong> {req.procurement_reference}</p>}{req.reception_note&&<p><strong>Receção:</strong> {req.reception_note}</p>}</div>
    {canGrant('administrative',req.department_id)&&<form className="procurement-stock-check" onSubmit={event=>void saveStockCheck(event)}><strong>Verificação administrativa do stock</strong><label>Resultado<select value={stockStatus} onChange={event=>setStockStatus(event.target.value as typeof stockStatus)}><option value="available">Disponível</option><option value="partial">Parcialmente disponível</option><option value="unavailable">Indisponível</option><option value="not_applicable">Não aplicável</option></select></label><label>Observação<textarea rows={2} minLength={3} maxLength={2000} value={stockNote} required onChange={event=>setStockNote(event.target.value)}/></label><button className="button secondary" disabled={busy}>Registar verificação</button></form>}
    {canGrant('finance',req.department_id)&&<StageRecord label="Referência financeira / cabimento" value={req.budget_reference} busy={busy} onSave={value=>recordStage('budget_reference',value)}/>}
    {canGrant('authorizer',req.department_id)&&<StageRecord label="Referência da autorização interna" value={req.authorization_reference} busy={busy} onSave={value=>recordStage('authorization_reference',value)}/>}
    {canGrant('procurement',req.department_id)&&<StageRecord label="Referência do procedimento de aquisição" value={req.procurement_reference} busy={busy} onSave={value=>recordStage('procurement_reference',value)}/>}
    {canGrant('receiver',req.department_id)&&<StageRecord label="Informação da receção" value={req.reception_note} busy={busy} onSave={value=>recordStage('reception_note',value)}/>}
    <h3>Documentos</h3>{detail.attachments.map(file=><a className="procurement-file" key={file.id} href={`/api/procurement/attachments/${file.id}`}><FileText size={16}/>{file.original_name}<Download size={15}/></a>)}
    {req.can_edit&&<form className="procurement-upload" onSubmit={async event=>{event.preventDefault();const target=event.currentTarget,file=(target.elements.namedItem('attachment') as HTMLInputElement).files?.[0];if(!file)return;const data=new FormData();data.append('file',file);setBusy(true);setError('');try{await api(`/api/procurement/requisitions/${req.id}/attachments`,data);await reloadSelected(req.id);target.reset();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}}><label>Adicionar PDF, Word, Excel ou imagem<input name="attachment" type="file" accept=".pdf,.docx,.xlsx,.png,.jpg,.jpeg" required/></label><button className="button secondary" disabled={busy}><Upload size={15}/> Anexar</button></form>}
    <a className="button secondary procurement-pdf" href={`/api/procurement/requisitions/${req.id}/pdf`}><Download size={15}/> Descarregar ficha PDF</a>
    {req.can_edit&&<div className="procurement-detail-actions"><button className="button secondary" onClick={()=>{setError('');setForm({originLocked:req.workflow_snapshot.length>0,originName:req.origin_unit_name,draft:{origin_unit_id:req.origin_unit_id,request_type:req.request_type,title:req.title,justification:req.justification,priority:req.priority,estimated_value:req.estimated_value,items:detail.items.map(({description,specifications,quantity,unit,estimated_unit_value})=>({description,specifications,quantity,unit,estimated_unit_value}))},version:req.version,id:req.id});setSelected(null);}}>Editar rascunho</button><button className="button primary" disabled={busy||!detail.items.length} onClick={()=>void act(req.id,'submit',req.version)}><Send size={15}/>{req.status==='returned'?' Reenviar após correção':' Submeter para análise'}</button></div>}
    {(req.can_act||canCancel)&&<div className="procurement-decision"><label>Nota da etapa<textarea maxLength={2000} rows={2} value={decisionNote} onChange={event=>setDecisionNote(event.target.value)}/></label><div className="procurement-detail-actions">{req.can_act&&<><button className="button primary" disabled={busy} onClick={()=>void act(req.id,'advance',req.version)}>Validar e encaminhar</button><button className="button secondary" disabled={busy||decisionNote.trim().length<3} onClick={()=>void act(req.id,'return',req.version)}>Devolver para correção</button><button className="button destructive" disabled={busy||decisionNote.trim().length<3} onClick={()=>void act(req.id,'reject',req.version)}>Indeferir</button></>}{canCancel&&<button className="button destructive" disabled={busy||decisionNote.trim().length<3} onClick={()=>void act(req.id,'cancel',req.version)}>Cancelar requisição</button>}</div></div>}
    <h3>Histórico</h3><div className="procurement-timeline">{detail.events.map(event=><article key={event.id}><strong>{event.action}</strong><small>{event.actor} · {day(event.created_at)}</small>{event.note&&<p>{event.note}</p>}</article>)}</div>
    {stockRes&&<section style={{marginTop:'16px'}}>
     <h3>Stocks e reservas ligados (SP-04.09 / SP-08.06)</h3>
     {stockRes.reservations.length>0&&<ul>{stockRes.reservations.map(r=><li key={r.id}><strong>{r.item_name}</strong> ({r.quantity} {r.unit}) · {r.location_name} · Lote {r.lot_number||'—'} · Estado: <strong>{r.status}</strong> {r.status==='reserved'&&<>{state.user?.modules.includes('stocks')&&<button type="button" className="text-button" disabled={busy} onClick={async()=>{setBusy(true);try{await api(`/api/stock-reservations/${r.id}/consume`,{recipient:req.requester,reason:`Atendimento ${req.code}`});await reloadSelected(req.id);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}}>Efetivar saída</button>}{' '}<button type="button" className="text-button danger" disabled={busy} onClick={async()=>{setBusy(true);try{await api(`/api/stock-reservations/${r.id}/release`,{});await reloadSelected(req.id);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}}>Libertar</button></>}</li>)}</ul>}
     {stockRes.movements.length>0&&<p className="hint">{stockRes.movements.length} movimento(s) de stock já associados a esta requisição.</p>}
     {stockRes.available_batches.length>0&&!['completed','rejected','cancelled'].includes(req.status)&&<form className="form-grid" style={{marginTop:'8px'}} onSubmit={async e=>{e.preventDefault();if(!resBatchId)return;setBusy(true);setError('');try{await api(`/api/procurement/requisitions/${req.id}/stock-reservations`,{batch_id:Number(resBatchId),quantity:Number(resQty),notes:resNote});setResNote('');await reloadSelected(req.id);}catch(err){setError((err as Error).message);}finally{setBusy(false);}}}>
      <label className="full">Reservar lote em stock<select value={resBatchId} onChange={e=>setResBatchId(e.target.value)}><option value="">Selecione um lote disponível</option>{stockRes.available_batches.map(b=><option key={b.id} value={b.id}>{b.item_name} · {b.location_path} · Lote {b.lot_number||'—'} (disp: {b.available_quantity} {b.unit})</option>)}</select></label>
      <label>Quantidade<input type="number" min={0.001} step="0.001" value={resQty} onChange={e=>setResQty(e.target.value)}/></label>
      <label>Observação<input value={resNote} maxLength={500} onChange={e=>setResNote(e.target.value)}/></label>
      <button className="button secondary" disabled={busy||!resBatchId}>Reservar stock</button>
     </form>}
    </section>}
   </div>
  </Dialog>}
  {workspace?.technical_admin&&showGrants&&<Dialog title="Permissões do módulo" module="Requisições de Bens e Serviços" onClose={()=>setShowGrants(false)} busy={busy} error={error}>
   <p className="hint">Atribua apenas funções autorizadas. A permissão de administrador técnico não dá acesso automático ao conteúdo das requisições.</p>
   <ProcurementGrants workspace={workspace} save={saveGrant} busy={busy}/>
  </Dialog>}
  {workspace?.technical_admin&&showWorkflow&&<WorkflowSettings onClose={()=>setShowWorkflow(false)}/>}
  {workspace?.technical_admin&&showGovernance&&govRules&&<Dialog title="Alçadas e segregação (proposta SP-04.07)" module="Requisições de Bens e Serviços" onClose={()=>setShowGovernance(false)} busy={busy} error={error}>
   <form className="form-grid" onSubmit={async e=>{e.preventDefault();setBusy(true);setError('');try{const res=await api<{rules:ProcurementGovernanceRules}>('/api/procurement/governance',govRules,'PUT');setGovRules(res.rules);setShowGovernance(false);await refresh();}catch(err){setError((err as Error).message);}finally{setBusy(false);}}}>
    <p className="hint full">Configure os limites e regras de segregação propostos para recolha de feedback junto do SAF e Conselho Diretivo.</p>
    <label className="checkbox-label full"><input type="checkbox" checked={govRules.enforce_segregation} onChange={e=>setGovRules({...govRules,enforce_segregation:e.target.checked})}/> Ativar bloqueio estrito de segregação e alçada nas transições</label>
    <label>Alçada da chefia do serviço (CVE)<input type="number" min={0} step="0.01" value={govRules.department_manager_limit??''} onChange={e=>setGovRules({...govRules,department_manager_limit:e.target.value===''?null:Number(e.target.value)})}/></label>
    <label>Alçada padrão de autorização (CVE)<input type="number" min={0} step="0.01" value={govRules.authorizer_limit??''} onChange={e=>setGovRules({...govRules,authorizer_limit:e.target.value===''?null:Number(e.target.value)})}/></label>
    <label>Limiar de escalonamento ao Conselho (CVE)<input type="number" min={0} step="0.01" value={govRules.board_escalation_threshold??''} onChange={e=>setGovRules({...govRules,board_escalation_threshold:e.target.value===''?null:Number(e.target.value)})}/></label>
    <label>Referência da proposta<input maxLength={240} required value={govRules.proposal_reference} onChange={e=>setGovRules({...govRules,proposal_reference:e.target.value})}/></label>
    <button className="button primary full" disabled={busy}>Guardar regras de governança</button>
   </form>
  </Dialog>}
 </div>;
}
