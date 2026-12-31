import React,{useEffect,useState} from 'react';
import {Plus} from 'lucide-react';
import type {State,Module} from '../../../packages/shared/index.js';
import {hasModule,moduleNames} from '../../../packages/shared/index.js';
import {unitKinds,institutionalRecordTypes,moduleGovernance,workspaceCatalog,workspaceCodes,type WorkspaceCode,type InstitutionalWorkspace,type InstitutionalAreaRecord,type InstitutionalAreaRecordDetail} from '../../../packages/shared/institutional.js';
import {api,ApiError,field,localDate,day,dateTime,money} from './api.js';
import {ActionIconButton,ActionRow,Empty,Dialog,BaseFormModal,PaginationBar,ViewSwitcher,usePersistentView} from './ui.js';
import {EmptyState,FilterBar,StatStrip,UnderlineTabs} from './page-layout.js';
import {InstitutionalPermissionsPanel} from './institutional-permissions.js';
import {InstitutionalReviewPanel} from './institutional-review.js';
import {WorkspaceCockpit,type WorkspaceOperationsData} from './institutional-cockpit.js';
import {taskStatuses,type TaskDetail,type TaskRecord,type TaskWorkspace} from '../../../packages/shared/tasks.js';
import {processStates,type AdministrativeProcess,type ProcessDetail,type ProcessWorkspace} from '../../../packages/shared/processes.js';
import {procurementStatuses,type ProcurementDetail,type ProcurementRequisition,type ProcurementWorkspace} from '../../../packages/shared/procurement.js';
import {statuses} from '../../../packages/shared/index.js';
import {AreaMetadataFields} from './area-metadata-fields.js';
import {DateField} from './date-time-field.js';
import {SpscrMaterialsPanel} from './spscr-materials.js';
import {SicifProjectsPanel} from './sicif-projects.js';

export const modulePages:Record<Module,string>={transport:'dashboard',tasks:'taskdashboard',stocks:'stockdashboard',procurement:'procurementdashboard',processes:'processdashboard',patrimonio:'patrimonio',suporte:'suporte'};
const recordStatusNames:Record<string,string>={draft:'Rascunho',active:'Ativo',scheduled:'Programado',completed:'Concluído',archived:'Arquivado',cancelled:'Cancelado'};
const modulePaths:Record<Module,string>={transport:'/transportes',tasks:'/tarefas',stocks:'/stocks',procurement:'/requisicoes',processes:'/processos',patrimonio:'/patrimonio',suporte:'/suporte'};
export function InstitutionalLinks({data,navigate}:{data:State;navigate:(page:string)=>void}){
 return <section className="panel institutional-panel"><h2>Áreas institucionais</h2><p className="muted">Órgãos, gabinetes, serviços e laboratórios do organograma INSP.</p>{!data.institutional_workspaces?.length?<Empty title="Sem áreas atribuídas" text="Os serviços autorizados continuam disponíveis. Solicite ao administrador o registo do seu vínculo institucional."/>:<div className="institutional-grid">{data.institutional_workspaces.map(w=><a className="institutional-card" key={w.code} href={`/areas/${w.code}`} onClick={e=>{e.preventDefault();navigate(`area_${w.code}`);}}><strong>{w.name}</strong><span>Abrir painel da área →</span></a>)}</div>}</section>;
}
type WorkDocument={id:string;name:string;module:string;record:string;created_at:string;url:string};
type MyWorkData={tasks:TaskRecord[];processes:AdministrativeProcess[];requisitions:ProcurementRequisition[];documents:WorkDocument[];errors:string[]};
const emptyMyWork=():MyWorkData=>({tasks:[],processes:[],requisitions:[],documents:[],errors:[]});
const requestFailure=(error:unknown)=>error instanceof Error?error.message:'Erro inesperado.';
async function loadDetails<T,R>(items:T[],load:(item:T)=>Promise<R>){
 const result=await Promise.allSettled(items.map(load));
 return {values:result.flatMap(item=>item.status==='fulfilled'?[item.value]:[]),errors:result.flatMap(item=>item.status==='rejected'?[requestFailure(item.reason)]:[])};
}
export function MyWork({data,navigate}:{data:State;navigate:(page:string)=>void}){
 const userId=data.user?.id,moduleKey=data.user?.modules.join('|')||'';
 const [work,setWork]=useState<MyWorkData>(emptyMyWork),[loading,setLoading]=useState(true);
 useEffect(()=>{
  if(!userId){setLoading(false);return;}
  let active=true;setLoading(true);setWork(emptyMyWork());
  const jobs:Promise<void>[]=[];
  const addError=(area:string,error:unknown)=>{if(active)setWork(current=>({...current,errors:[...current.errors,`${area}: ${requestFailure(error)}`]}));};
  if(hasModule(data.user,'tasks'))jobs.push(api<TaskWorkspace>('/api/tasks/workspace').then(async workspace=>{
   const tasks=workspace.tasks.filter(task=>task.status!=='done'&&(task.assignee_id===userId||task.created_by===userId)).sort((a,b)=>a.due_date.localeCompare(b.due_date)).slice(0,6);
   if(active)setWork(current=>({...current,tasks}));
   const details=await loadDetails(tasks.slice(0,3),task=>api<TaskDetail>(`/api/tasks/${task.id}`));
   if(active)setWork(current=>({...current,documents:[...current.documents,...details.values.flatMap(detail=>detail.attachments.map(file=>({id:`task-${file.id}`,name:file.original_name,module:'Tarefas',record:detail.task.title,created_at:file.created_at,url:`/api/task-attachments/${file.id}`})))],errors:[...current.errors,...details.errors.map(error=>`Anexos de tarefas: ${error}`)]}));
  }).catch(error=>addError('Tarefas',error)));
  if(hasModule(data.user,'processes'))jobs.push(api<ProcessWorkspace>('/api/processes/workspace').then(async workspace=>{
   const processes=workspace.processes.filter(process=>process.can_act||process.owner_id===userId).filter(process=>!['archived','cancelled','rejected'].includes(process.status)).sort((a,b)=>b.created_at.localeCompare(a.created_at)).slice(0,6);
   if(active)setWork(current=>({...current,processes}));
   const details=await loadDetails(processes.slice(0,3),process=>api<ProcessDetail>(`/api/processes/${process.id}`));
   if(active)setWork(current=>({...current,documents:[...current.documents,...details.values.flatMap(detail=>detail.documents.filter(file=>file.can_download&&!file.deleted_at).map(file=>({id:`process-${file.id}`,name:file.original_name,module:'Processos',record:detail.process.code,created_at:file.created_at,url:`/api/processes/documents/${file.id}`})))],errors:[...current.errors,...details.errors.map(error=>`Documentos de processos: ${error}`)]}));
  }).catch(error=>addError('Processos',error)));
  if(hasModule(data.user,'procurement'))jobs.push(api<ProcurementWorkspace>('/api/procurement/workspace').then(async workspace=>{
   const requisitions=workspace.requisitions.filter(item=>item.requester_id===userId||item.can_act).sort((a,b)=>b.updated_at.localeCompare(a.updated_at)).slice(0,6);
   if(active)setWork(current=>({...current,requisitions}));
   const details=await loadDetails(requisitions.slice(0,3),item=>api<ProcurementDetail>(`/api/procurement/requisitions/${item.id}`));
   if(active)setWork(current=>({...current,documents:[...current.documents,...details.values.flatMap(detail=>detail.attachments.map(file=>({id:`procurement-${file.id}`,name:file.original_name,module:'Requisições',record:detail.requisition.code,created_at:file.created_at,url:`/api/procurement/attachments/${file.id}`})))],errors:[...current.errors,...details.errors.map(error=>`Documentos de requisições: ${error}`)]}));
  }).catch(error=>addError('Requisições',error)));
  void Promise.all(jobs).finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;};
 },[userId,moduleKey]);
 const tasks=work.tasks,processes=work.processes,requisitions=work.requisitions;
 const bookings=data.requests.filter(request=>request.user_id===userId&&!['completed','cancelled','rejected'].includes(request.status)).slice(0,6);
 const unread=data.notifications.filter(notification=>!notification.read_at);
 const alerts=data.alerts||[];
 const shortcuts=hasModule(data.user,'processes')?<div className="institutional-grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(220px,280px))'}}><button className="button secondary" onClick={()=>navigate('processleave')}>As minhas férias</button><button className="button secondary" onClick={()=>navigate('processabsence')}>As minhas ausências</button></div>:null;
 return <div className="stack">
  <section className="panel"><div className="section-heading"><h2>Resumo pessoal</h2><span className="count">{unread.length} notificações por ler</span></div><p className="muted" style={{marginBottom:shortcuts?'12px':0}}>Acompanhe abaixo os seus pedidos em curso nos vários módulos. Para criar novos pedidos, use os cartões em Serviços comuns.</p>{shortcuts}</section>
  {work.errors.map((error,index)=><div className="inline-error" role="alert" key={`${index}-${error}`}>{error}</div>)}
  <section className="panel">
   <div className="section-heading"><h2>Em acompanhamento</h2>{loading&&<span role="status">A carregar…</span>}</div>
   <div className="mywork-grid">
    {hasModule(data.user,'transport')&&<article className="mywork-card"><header className="mywork-card-head"><div><h3>Pedidos de viatura</h3><span className="mywork-count">{bookings.length}</span></div><button type="button" className="mywork-link" onClick={()=>navigate('requests')}>Ver todos →</button></header>{bookings.length?<div className="mywork-list">{bookings.map(item=><div className="mywork-row" key={item.id}><div className="mywork-row-main"><strong>#{item.id} · {item.destination}</strong><small>{dateTime(item.start)}</small></div><span className={`mywork-status is-${item.status}`}>{statuses[item.status]}</span></div>)}</div>:<p className="mywork-empty">Não tem pedidos de viatura em aberto.</p>}</article>}
    {hasModule(data.user,'tasks')&&<article className="mywork-card"><header className="mywork-card-head"><div><h3>Tarefas</h3><span className="mywork-count">{tasks.length}</span></div><button type="button" className="mywork-link" onClick={()=>navigate('taskmine')}>Ver todas →</button></header>{tasks.length?<div className="mywork-list">{tasks.map(item=><div className="mywork-row" key={item.id}><div className="mywork-row-main"><strong>{item.code} · {item.title}</strong><small>Prazo {day(item.due_date)}</small></div><span className={`mywork-status is-${item.status}`}>{taskStatuses[item.status]}</span></div>)}</div>:!loading&&<p className="mywork-empty">Não tem tarefas em aberto neste âmbito.</p>}</article>}
    {hasModule(data.user,'processes')&&<article className="mywork-card"><header className="mywork-card-head"><div><h3>Processos</h3><span className="mywork-count">{processes.length}</span></div><button type="button" className="mywork-link" onClick={()=>navigate('processdashboard')}>Ver todos →</button></header>{processes.length?<div className="mywork-list">{processes.map(item=><div className="mywork-row" key={item.id}><div className="mywork-row-main"><strong>{item.code} · {item.subject}</strong>{item.due_date&&<small>Prazo {day(item.due_date)}</small>}</div><span className={`mywork-status is-${item.status}`}>{processStates[item.status]}</span></div>)}</div>:!loading&&<p className="mywork-empty">Não tem processos em acompanhamento.</p>}</article>}
    {hasModule(data.user,'procurement')&&<article className="mywork-card"><header className="mywork-card-head"><div><h3>Requisições</h3><span className="mywork-count">{requisitions.length}</span></div><button type="button" className="mywork-link" onClick={()=>navigate('procurementdashboard')}>Ver todas →</button></header>{requisitions.length?<div className="mywork-list">{requisitions.map(item=><div className="mywork-row" key={item.id}><div className="mywork-row-main"><strong>{item.code} · {item.title}</strong></div><span className={`mywork-status is-${item.status}`}>{procurementStatuses[item.status]}</span></div>)}</div>:!loading&&<p className="mywork-empty">Não tem requisições em acompanhamento.</p>}</article>}
   </div>
  </section>
  <section className="panel"><h2>Documentos nos seus registos autorizados</h2>{work.documents.length?<div className="stack">{[...work.documents].sort((a,b)=>b.created_at.localeCompare(a.created_at)).map(file=><div className="simple-row" key={file.id}><a href={file.url}>{file.name}</a><small>{file.module} · {file.record} · {dateTime(file.created_at)}</small></div>)}</div>:<p className="muted">{loading?'A verificar documentos autorizados…':'Não foram encontrados documentos nos registos recentes a que tem acesso.'}</p>}<p className="hint">A lista considera até três registos recentes por módulo. A consulta e a descarga continuam protegidas pelas regras do módulo de origem; para pesquisar o histórico completo, abra o respetivo módulo.</p></section>
  <section className="panel"><h2>Notificações e alertas</h2>{unread.length||alerts.length?<div className="stack">{unread.map(item=><article className="simple-row" key={`notification-${item.id}`}><strong>{item.title}</strong><p>{item.body}</p><small>{dateTime(item.created_at)}</small>{item.module&&<button className="text-button" onClick={()=>{if(item.module)navigate(modulePages[item.module]);}}>Abrir módulo</button>}</article>)}{alerts.map((item,index)=><article className="simple-row" key={`alert-${index}`}><strong>{item.title}</strong><p>{item.detail}</p></article>)}</div>:<p className="muted">Não tem notificações por ler nem alertas neste momento.</p>}</section>
  <InstitutionalLinks data={data} navigate={navigate}/>
 </div>;
}
const formatTypeLabel=(t:string)=>t?t[0].toLocaleUpperCase('pt')+t.slice(1):'';
const shortUnitLabel=(name:string)=>name.replace(/^Departamento de Desenvolvimento d[aeo] /i,'').replace(/^Departamento de /i,'').replace(/^Serviço de /i,'');
const metaKeyLabels:Record<string,string>={
 publico_alvo:'Público-alvo',
 canal_difusao:'Canal de difusão',
 departamento_spsc:'Departamento (SPSCR)',
 abordagem_one_health:'Abordagem One Health',
 municipios_abrangidos:'Municípios abrangidos',
 codigo_projeto:'Código do projeto',
 valor_cve:'Valor (CVE)',
 area_cientifica:'Área científica',
 linha_investigacao:'Linha de investigação',
 estado_execucao:'Estado de execução',
 data_inicio:'Data de início',
 data_fim:'Data de fim',
 data_despacho:'Data do despacho',
 despacho_numero:'Número de despacho',
 duracao_dias:'Duração (dias)',
 periodicidade:'Periodicidade',
 numero_serie:'Número de série',
 data_calibracao:'Data de calibração',
 proxima_calibracao:'Próxima calibração',
 fonte_financiamento:'Fonte de financiamento',
 tipo_entidade:'Tipo de entidade',
 areas_cooperacao:'Áreas de cooperação',
};
const metaValueLabels:Record<string,string>={
 literacia_governacao:'Literacia e Governança',
 comunicacao_risco:'Comunicação de Risco',
 em_execucao:'Em execução',
 nao_iniciado:'Não iniciado',
 formulacao:'Formulação',
 identificacao:'Identificação',
 concluido:'Concluído',
 suspenso:'Suspenso',
 encerrado:'Encerrado',
 ativa:'Ativa',
 inativa:'Inativa',
 sim:'Sim',
 nao:'Não',
};
const formatMetaKey=(k:string)=>{
 if(metaKeyLabels[k])return metaKeyLabels[k];
 const text=k.replace(/_/g,' ').trim();
 return text?text[0].toLocaleUpperCase('pt')+text.slice(1):k;
};
const formatMetaValue=(v:unknown):string=>{
 if(typeof v==='boolean')return v?'Sim':'Não';
 if(Array.isArray(v))return v.map(formatMetaValue).filter(Boolean).join(', ');
 const s=String(v??'').trim();
 if(!s)return '';
 if(s==='true')return 'Sim';
 if(s==='false')return 'Não';
 if(metaValueLabels[s])return metaValueLabels[s];
 if(/^[a-z0-9]+(_[a-z0-9]+)+$/i.test(s)){
  const t=s.replace(/_/g,' ');
  return t[0].toLocaleUpperCase('pt')+t.slice(1);
 }
 return s;
};
const hasMetaValue=(v:unknown)=>{
 if(v===null||v===undefined||v==='')return false;
 if(Array.isArray(v))return v.filter(x=>x!==null&&x!==undefined&&String(x).trim()!=='').length>0;
 return true;
};
export function InstitutionalArea({code,data,navigate}:{code:WorkspaceCode;data:State;navigate:(page:string)=>void}){
 const [recordView,setRecordView]=usePersistentView(`insp-area-records-view-${code}`,'cards');
 const [result,setResult]=useState<{workspace:InstitutionalWorkspace;counts:{tasks:number;requisitions:number;stocks:number;processes:number;transport:number;records:number;active_records:number;scheduled_records:number;completed_records:number};planned:string[];subunits?:{id:number;name:string;kind:string;parent_id:number|null;record_count:number}[]}|null>(null),[analytics,setAnalytics]=useState<any>(null),[operations,setOperations]=useState<WorkspaceOperationsData|null>(null),[execSummary,setExecSummary]=useState<any>(null),[records,setRecords]=useState<InstitutionalAreaRecord[]>([]),[recordPage,setRecordPage]=useState(1),[recordPageSize,setRecordPageSize]=useState(12),[recordPageCount,setRecordPageCount]=useState(1),[recordTotal,setRecordTotal]=useState(0),[recordType,setRecordType]=useState(institutionalRecordTypes[code][0]),[recordFilter,setRecordFilter]=useState(''),[recordStatus,setRecordStatus]=useState(''),[recordSearch,setRecordSearch]=useState(''),[selectedUnitId,setSelectedUnitId]=useState<number|null>(null),[editing,setEditing]=useState<InstitutionalAreaRecord|null>(null),[editingMeta,setEditingMeta]=useState<Record<string,unknown>>({}),[editingType,setEditingType]=useState(institutionalRecordTypes[code][0]),[detail,setDetail]=useState<InstitutionalAreaRecordDetail|null>(null),[detailLoading,setDetailLoading]=useState(false),[error,setError]=useState(''),[recordsError,setRecordsError]=useState(''),[recordsLoading,setRecordsLoading]=useState(true),[busy,setBusy]=useState(false),[revision,setRevision]=useState(0),[conflict,setConflict]=useState<number|null>(null);
 useEffect(()=>{
  setSelectedUnitId(null);setRecordFilter('');setRecordStatus('');setRecordSearch('');setRecordPage(1);setRecordType(institutionalRecordTypes[code][0]);
 },[code]);
 useEffect(()=>{
  let cancelled=false;
  api(`/api/institutional/workspaces/${code}`).then(workspace=>{if(!cancelled)setResult(workspace);}).catch(e=>{if(!cancelled)setError(e.message);});
  api(`/api/institutional/workspaces/${code}/analytics`).then(a=>{if(!cancelled)setAnalytics(a);}).catch(()=>{});
  api<WorkspaceOperationsData>(`/api/institutional/workspaces/${code}/operations`).then(ops=>{if(!cancelled)setOperations(ops);}).catch(()=>{});
  if(code==='conselho')api('/api/executive/summary').then(s=>{if(!cancelled)setExecSummary(s);}).catch(()=>{});
  else setExecSummary(null);
  return()=>{cancelled=true;};
 },[code,revision]);
 useEffect(()=>{
  let cancelled=false;
  const params=new URLSearchParams();
  if(recordFilter)params.set('type',recordFilter);
  if(recordStatus)params.set('status',recordStatus);
  if(recordSearch.trim())params.set('q',recordSearch.trim());
  if(selectedUnitId!==null)params.set('unit_id',String(selectedUnitId));
  params.set('page',String(recordPage));
  params.set('pageSize',String(recordPageSize));
  setRecordsLoading(true);setRecordsError('');
  api<{records:InstitutionalAreaRecord[];total:number;page:number;pageSize:number;pageCount:number}>(`/api/institutional/workspaces/${code}/records?${params}`).then(items=>{
   if(!cancelled){setRecords(items.records);setRecordTotal(items.total);setRecordPage(items.page);setRecordPageCount(items.pageCount);}
  }).catch(e=>{if(!cancelled)setRecordsError(e.message);}).finally(()=>{if(!cancelled)setRecordsLoading(false);});
  return()=>{cancelled=true;};
 },[code,revision,recordFilter,recordStatus,recordSearch,selectedUnitId,recordPage,recordPageSize]);
 function exportUrl(format:'csv'|'json'){const params=new URLSearchParams({format,limit:'5000'});if(recordFilter)params.set('type',recordFilter);if(recordStatus)params.set('status',recordStatus);if(recordSearch.trim())params.set('q',recordSearch.trim());if(selectedUnitId!==null)params.set('unit_id',String(selectedUnitId));return `/api/institutional/workspaces/${code}/records/export?${params.toString()}`;}
 async function saveRecord(event:React.FormEvent<HTMLFormElement>,existing:InstitutionalAreaRecord|null){
  event.preventDefault();const form=event.currentTarget;setBusy(true);setError('');
  const responsible=Number(field(form,'responsible_id'))||null,unit=Number(field(form,'unit_id'))||null;
  const body={...(existing?{expected_version:existing.version}:{}),record_type:editingType,title:field(form,'title'),description:field(form,'description')||null,status:field(form,'status'),...(existing&&existing.responsible_id===responsible?{}:{responsible_id:responsible}),...(existing&&existing.unit_id===unit?{}:{unit_id:unit}),start_date:field(form,'start_date')||null,end_date:field(form,'end_date')||null,metadata:editingMeta};
  try{await api(`/api/institutional/workspaces/${code}/records${existing?'/'+existing.id:''}`,body,existing?'PATCH':'POST');setEditing(null);setConflict(null);setRevision(v=>v+1);}catch(e){setError((e as Error).message);if(e instanceof ApiError&&e.status===409&&existing){setConflict(existing.id);setRevision(v=>v+1);}}finally{setBusy(false);}
 }
 async function archiveRecord(record:InstitutionalAreaRecord){if(!confirm(`Arquivar o registo “${record.title}”?`))return;setBusy(true);setError('');try{await api(`/api/institutional/workspaces/${code}/records/${record.id}`,{expected_version:record.version},'DELETE');if(editing?.id===record.id)setEditing(null);setRevision(v=>v+1);setConflict(null);}catch(e){setError((e as Error).message);if(e instanceof ApiError&&e.status===409){setConflict(record.id);setRevision(v=>v+1);}}finally{setBusy(false);}}
 async function reloadConflict(){
  if(conflict===null)return;
  if(editing?.id===conflict&&!confirm('Recarregar a versão atual? O texto ainda não guardado será substituído.'))return;
  setBusy(true);
  try{
   const item=await api<InstitutionalAreaRecordDetail>(`/api/institutional/workspaces/${code}/records/${conflict}`);
   const current=item.record.deleted_at?null:item.record;
   if(editing?.id===conflict)setEditing(current||null);
   setConflict(null);setError(current?'':'Este registo já foi arquivado.');setRevision(v=>v+1);
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 async function openDetail(record:InstitutionalAreaRecord){
  setDetailLoading(true);setError('');
  try{setDetail(await api<InstitutionalAreaRecordDetail>(`/api/institutional/workspaces/${code}/records/${record.id}`));}
  catch(e){setError((e as Error).message);}
  finally{setDetailLoading(false);}
 }
 if(error&&!result)return <div className="panel" role="alert"><p>{error}</p><button className="button secondary" onClick={()=>{setError('');setRevision(v=>v+1);}}>Tentar novamente</button></div>;
 if(!result)return <p role="status">A carregar a área…</p>;
 const modules=result.workspace.modules.filter(m=>hasModule(data.user,m)&&(!['patrimonio','suporte'].includes(m)||data.integrations?.enabled));
 const governedModules=(Object.values(moduleGovernance) as typeof moduleGovernance[Module][]).filter(g=>g.ownerArea===code||(code==='laboratorios'&&(g.code==='stocks'||g.code==='patrimonio'))||(code==='conselho'&&g.code==='procurement'));
 const useNewLayout=true;
 return <div className="stack" style={useNewLayout?{gap:'14px'}:undefined}>{error&&<div className="inline-error" role="alert"><p>{error}</p>{conflict!==null?<button className="button secondary" disabled={busy} onClick={()=>void reloadConflict()}>Recarregar versão atual</button>:<button className="button secondary" onClick={()=>{setError('');setRevision(v=>v+1);}}>Tentar novamente</button>}</div>}<section className={`panel${useNewLayout?' pl-compact-panel':''}`}><div className="section-heading"><h2>{result.workspace.name}</h2><button className="text-button" onClick={()=>setRevision(v=>v+1)}>Atualizar indicadores</button></div><p className="muted">Unidade: {result.workspace.unit}</p>{useNewLayout?<StatStrip ariaLabel={`Indicadores de ${result.workspace.name}`} items={[{label:'Registos',value:result.counts.records,accent:result.counts.records>0,title:'Registos da área'},{label:'Ativos',value:result.counts.active_records,accent:result.counts.active_records>0,title:'Registos ativos'},{label:'Concluídos',value:result.counts.completed_records,accent:result.counts.completed_records>0,title:'Registos concluídos'},...(analytics?.counts?.overdue>0?[{label:'Em atraso',value:analytics.counts.overdue,alert:true,title:'Registos com prazo ultrapassado'}]:[]),...(hasModule(data.user,'tasks')?[{label:'Tarefas',value:result.counts.tasks,accent:result.counts.tasks>0,title:'Tarefas abertas em que participa nesta área'}]:[]),...(hasModule(data.user,'procurement')?[{label:'Requisições',value:result.counts.requisitions,accent:result.counts.requisitions>0,title:'Requisições próprias em aberto com origem nesta área'}]:[]),...(hasModule(data.user,'processes')?[{label:'Processos',value:result.counts.processes,accent:result.counts.processes>0,title:'Processos abertos autorizados nesta área'}]:[]),...(hasModule(data.user,'stocks')?[{label:'Lotes stock',value:result.counts.stocks,accent:result.counts.stocks>0,title:'Lotes com saldo em locais desta área'}]:[]),...(hasModule(data.user,'transport')?[{label:'Transportes',value:result.counts.transport,accent:result.counts.transport>0,title:'Pedidos de transporte próprios em aberto nesta área'}]:[])]}/>:<div className="area-kpi-grid"><article className={`area-kpi-card ${result.counts.records?'has-value':''}`} title="Registos da área"><strong>{result.counts.records}</strong><span>Registos</span></article><article className={`area-kpi-card ${result.counts.active_records?'has-value':''}`} title="Registos ativos"><strong>{result.counts.active_records}</strong><span>Ativos</span></article><article className={`area-kpi-card ${result.counts.completed_records?'has-value':''}`} title="Registos concluídos"><strong>{result.counts.completed_records}</strong><span>Concluídos</span></article>{analytics?.counts?.overdue>0&&<article className="area-kpi-card alert" title="Registos com prazo ultrapassado"><strong>{analytics.counts.overdue}</strong><span>Em atraso</span></article>}{hasModule(data.user,'tasks')&&<article className={`area-kpi-card ${result.counts.tasks?'has-value':''}`} title="Tarefas abertas em que participa nesta área"><strong>{result.counts.tasks}</strong><span>Tarefas</span></article>}{hasModule(data.user,'procurement')&&<article className={`area-kpi-card ${result.counts.requisitions?'has-value':''}`} title="Requisições próprias em aberto com origem nesta área"><strong>{result.counts.requisitions}</strong><span>Requisições</span></article>}{hasModule(data.user,'processes')&&<article className={`area-kpi-card ${result.counts.processes?'has-value':''}`} title="Processos abertos autorizados nesta área"><strong>{result.counts.processes}</strong><span>Processos</span></article>}{hasModule(data.user,'stocks')&&<article className={`area-kpi-card ${result.counts.stocks?'has-value':''}`} title="Lotes com saldo em locais desta área"><strong>{result.counts.stocks}</strong><span>Lotes stock</span></article>}{hasModule(data.user,'transport')&&<article className={`area-kpi-card ${result.counts.transport?'has-value':''}`} title="Pedidos de transporte próprios em aberto nesta área"><strong>{result.counts.transport}</strong><span>Transportes</span></article>}</div>}<p className="hint">Indicadores pessoais, limitados à área. Os serviços abaixo abrem os registos autorizados pelas suas funções em cada módulo.</p></section>
 {governedModules.length>0&&<section className="panel"><h2>Tutela e articulação nos serviços partilhados</h2><p className="muted">Competência orgânica desta área na administração ou articulação dos módulos partilhados do Portal.</p><div className="institutional-grid">{governedModules.map(gov=>{const allowed=modules.includes(gov.code);const card=<><span className="eyebrow">{gov.portalTag}</span><strong>{moduleNames[gov.code]}</strong><span>{gov.ownerArea===code?`Tutela: ${gov.ownerUnit}`:`Articulação: ${gov.coordinationNote||gov.ownerUnit}`}</span><small>{gov.scopeLabel}</small></>;return allowed?<a className="institutional-card" href={modulePaths[gov.code]} key={gov.code} onClick={e=>{e.preventDefault();navigate(modulePages[gov.code]);}}>{card}</a>:<article className="institutional-card" key={gov.code}>{card}</article>;})}</div></section>}
 {analytics&&(analytics.financial||analytics.equipment||analytics.indicators||analytics.research||analytics.cooperation||analytics.council||analytics.promotion||analytics.surveillance||analytics.advisory||analytics.scientific||analytics.fiscal||analytics.secretariat)&&<section className="panel"><h2>Indicadores específicos da área</h2><div className="institutional-grid specific-metrics-grid">
  {analytics.financial&&<><article className="institutional-card"><strong>{money(Number(analytics.financial.total_previsto||0))}</strong><span>Orçamento previsto (SAF)</span></article><article className="institutional-card"><strong>{money(Number(analytics.financial.total_executado||0))}</strong><span>Orçamento executado (SAF)</span></article><article className="institutional-card"><strong>{analytics.contracts?.total||0}</strong><span>Contratos ativos ({analytics.contracts?.expiring_soon||0} a expirar)</span></article></>}
  {analytics.equipment&&<><article className="institutional-card"><strong>{analytics.equipment.total_equipment||0}</strong><span>Equipamentos e insumos</span></article><article className="institutional-card"><strong>{analytics.equipment.pending_calibrations||0}</strong><span>Calibrações ativas</span></article><article className="institutional-card"><strong>{analytics.equipment.non_conformances||0}</strong><span>Não-conformidades</span></article><article className="institutional-card"><strong>{analytics.equipment.upcoming_maintenance||0}</strong><span>Manutenções próximas (30d)</span></article></>}
  {analytics.indicators&&<><article className="institutional-card"><strong>{analytics.indicators.total_indicators||0}</strong><span>Indicadores catalogados</span></article><article className="institutional-card"><strong>{analytics.indicators.active_sources||0}</strong><span>Fontes de dados ativas</span></article><article className="institutional-card"><strong>{analytics.indicators.active_panels||0}</strong><span>Painéis estatísticos</span></article><article className="institutional-card"><strong>{analytics.indicators.open_access||0}</strong><span>Publicações acesso aberto</span></article></>}
  {analytics.research&&<><article className="institutional-card"><strong>{analytics.research.active_projects||0}/{analytics.research.total_projects||0}</strong><span>Projetos em execução / total</span></article><article className="institutional-card"><strong>{analytics.research.publications||0}</strong><span>Publicações ({analytics.research.open_access||0} acesso aberto)</span></article><article className="institutional-card"><strong>{analytics.research.trainings||0}</strong><span>Formações / estágios ({analytics.research.certified_participants||0} certificados)</span></article><article className="institutional-card"><strong>{money(Number(analytics.research.total_funding||0))}</strong><span>Financiamento ativo</span></article></>}
  {analytics.cooperation&&<><article className="institutional-card"><strong>{analytics.cooperation.active_partners||0}</strong><span>Parceiros ativos</span></article><article className="institutional-card"><strong>{analytics.cooperation.active_agreements||0}</strong><span>Acordos / protocolos ativos ({analytics.cooperation.expiring_agreements||0} a expirar)</span></article><article className="institutional-card"><strong>{analytics.cooperation.active_projects||0}</strong><span>Projetos de cooperação em execução</span></article></>}
  {analytics.council&&<><article className="institutional-card"><strong>{analytics.council.decisions||0}</strong><span>Aprovações / despachos / deliberações</span></article><article className="institutional-card"><strong>{analytics.council.meetings||0}</strong><span>Reuniões registadas</span></article><article className="institutional-card"><strong>{analytics.council.active_strategic_projects||0}</strong><span>Projetos estratégicos ativos</span></article><article className="institutional-card"><strong>{analytics.council.published_in_bo||0}</strong><span>Publicados no Boletim Oficial</span></article></>}
  {analytics.promotion&&<><article className="institutional-card"><strong>{analytics.promotion.campaigns_and_iec||0}</strong><span>Campanhas, ações e materiais IEC</span></article><article className="institutional-card"><strong>{analytics.promotion.active_risk_comms||0}</strong><span>Comunicações de risco ativas</span></article><article className="institutional-card"><strong>{analytics.promotion.one_health_actions||0}</strong><span>Ações One Health</span></article><article className="institutional-card"><strong>{analytics.promotion.estimated_reach||0}</strong><span>Alcance estimado</span></article></>}
  {analytics.surveillance&&<><article className="institutional-card"><strong>{analytics.surveillance.active_events||0}</strong><span>Eventos / surtos ativos</span></article><article className="institutional-card"><strong>{analytics.surveillance.coesp_activations||0}</strong><span>Ativações COESP</span></article><article className="institutional-card"><strong>{analytics.surveillance.waste_inspections||0}</strong><span>Inspeções de resíduos hospitalares</span></article><article className="institutional-card"><strong>{analytics.surveillance.environmental_non_conformances||0}</strong><span>Não-conformidades ambientais</span></article></>}
  {analytics.advisory&&<><article className="institutional-card"><strong>{analytics.advisory.sessions||0}</strong><span>Sessões consultivas</span></article><article className="institutional-card"><strong>{analytics.advisory.opinions||0}</strong><span>Pareceres e recomendações</span></article><article className="institutional-card"><strong>{analytics.advisory.adopted_recommendations||0}</strong><span>Recomendações acolhidas</span></article></>}
  {analytics.scientific&&<><article className="institutional-card"><strong>{analytics.scientific.evaluations||0}</strong><span>Pareceres e avaliações</span></article><article className="institutional-card"><strong>{analytics.scientific.approved_opinions||0}</strong><span>Pareceres aprovados</span></article><article className="institutional-card"><strong>{analytics.scientific.pending_evaluations||0}</strong><span>Avaliações em curso</span></article></>}
  {analytics.fiscal&&<><article className="institutional-card"><strong>{analytics.fiscal.account_opinions||0}</strong><span>Pareceres sobre contas</span></article><article className="institutional-card"><strong>{analytics.fiscal.audits_and_checks||0}</strong><span>Fiscalizações e verificações</span></article><article className="institutional-card"><strong>{analytics.fiscal.open_recommendations||0}</strong><span>Recomendações pendentes</span></article><article className="institutional-card"><strong>{analytics.fiscal.high_risk_findings||0}</strong><span>Achados de risco alto/crítico</span></article></>}
  {analytics.secretariat&&<><article className="institutional-card"><strong>{analytics.secretariat.technical_legal_notes||0}</strong><span>Pareceres jurídicos e notas técnicas</span></article><article className="institutional-card"><strong>{analytics.secretariat.open_expedient||0}</strong><span>Expedientes abertos da presidência</span></article><article className="institutional-card"><strong>{analytics.secretariat.urgent_items||0}</strong><span>Itens urgentes ativos</span></article></>}
 </div></section>}
 {code==='conselho'&&execSummary&&<section className="panel"><h2>Painel executivo transversal (Conselho Diretivo)</h2><div className="institutional-grid">
  <article className="institutional-card"><strong>{execSummary.requisitions?.avg_decision_hours??'—'} h</strong><span>Tempo médio de decisão em requisições (30d)</span></article>
  <article className="institutional-card"><strong>{execSummary.stock?.low_stock_items??0}</strong><span>Materiais em alerta de stock mínimo</span></article>
  <article className="institutional-card"><strong>{execSummary.delegations?.active??0}</strong><span>Delegações ativas</span></article>
  <article className="institutional-card"><strong>{execSummary.audit?.actions_last_24h??0}</strong><span>Ações auditadas nas últimas 24h</span></article>
 </div><p className="hint">Síntese gerada em {dateTime(execSummary.generated_at)} com base nos registos operacionais existentes (SP-13.05).</p></section>}
 <section className="panel">
  <div className="section-heading"><h2>Serviços do departamento</h2></div>
  <div className="dept-services-grid">
   {code==='investigacao'&&<button type="button" className="institutional-card service-hub-card" onClick={()=>navigate('sicifprojects')}><strong>Projetos de Investigação (INSP Monitor) →</strong><span>Portfólio científico, pilares estratégicos, eixos ANIS, pipeline, produtos e parcerias</span></button>}
   {code==='promocao'&&<button type="button" className="institutional-card service-hub-card" onClick={()=>navigate('spscrmaterials')}><strong>Materiais de Promoção da Saúde (SPSCR) →</strong><span>Catálogo IEC, stock gráfico, exportação CSV e relatórios PDF</span></button>}
   {code==='vigilancia'&&<>
    <button type="button" className="institutional-card service-hub-card" onClick={()=>navigate('incstrategic')}><strong>Plano Estratégico INC (Uma Só Saúde) →</strong><span>Matriz de 108 atividades, 38 indicadores, semáforos, desvios e relatório PDF</span></button>
    <button type="button" className="institutional-card service-hub-card" onClick={()=>navigate('cminc')}><strong>Governação CMINC (Regulamento Interno) →</strong><span>Reuniões, assiduidade, deliberações, deveres (Art. 11º) e 26 indicadores</span></button>
    <button type="button" className="institutional-card service-hub-card" onClick={()=>navigate('area_observatorio')}><strong>Observatório Nacional de Saúde (ONS) →</strong><span>Indicadores, fontes de dados, painéis estatísticos e publicações</span></button>
   </>}
   {code==='conselho'&&<>
    <button type="button" className="institutional-card service-hub-card" onClick={()=>navigate('activityplan_consolidated')}><strong>Painel Consolidado de Planos →</strong><span>Acompanhamento transversal dos Planos de Atividades e execução de todas as áreas</span></button>
    <button type="button" className="institutional-card service-hub-card" onClick={()=>navigate('area_consultivo')}><strong>Conselho Consultivo →</strong><span>Sessões multissetoriais, pareceres e recomendações One Health</span></button>
    <button type="button" className="institutional-card service-hub-card" onClick={()=>navigate('area_cientifico')}><strong>Conselho Científico →</strong><span>Avaliação de protocolos, ética e agenda científica</span></button>
    <button type="button" className="institutional-card service-hub-card" onClick={()=>navigate('area_fiscal')}><strong>Fiscal Único →</strong><span>Pareceres sobre contas, fiscalização patrimonial e auditoria</span></button>
   </>}
   {code==='saf'&&<>
    <button type="button" className="institutional-card service-hub-card" onClick={()=>navigate('processhr')}><strong>Recursos Humanos (DGRH) →</strong><span>Efetividade mensal, férias, ausências, estágios, candidaturas e fichas</span></button>
    <button type="button" className="institutional-card service-hub-card" onClick={()=>navigate('institutionaladmin')}><strong>Estrutura e vínculos →</strong><span>Unidades orgânicas, mandatos e vínculos institucionais</span></button>
   </>}
   {code==='secretariado'&&<>
    <button type="button" className="institutional-card service-hub-card" onClick={()=>navigate('processdashboard')}><strong>Expediente e ofícios →</strong><span>Protocolo, correspondência, despachos e requerimentos administrativos</span></button>
    <button type="button" className="institutional-card service-hub-card" onClick={()=>navigate('missions')}><strong>Missões de serviço →</strong><span>Comunicação prévia, autorização, relatório (Circular n.º 01/GMS/2026) e envio ao Gabinete</span></button>
   </>}
   <button type="button" className="institutional-card service-hub-card" onClick={()=>navigate(`activityplan_${code}`)}><strong>Plano de Atividades →</strong><span>Planeamento anual, autoavaliação, balanço, eventos e relatório PDF oficial</span></button>
  </div>
 </section>
 <section className="panel"><h2>Serviços partilhados autorizados</h2><div className="institutional-grid">{modules.map(m=><a className="institutional-card" href={modulePaths[m]} key={m} onClick={e=>{e.preventDefault();navigate(modulePages[m]);}}><strong>{moduleNames[m]} →</strong><span>Tutela: {moduleGovernance[m].ownerUnit}</span></a>)}</div>{!modules.length&&<Empty title="Sem serviços atribuídos" text="O vínculo à área não atribui permissões nos módulos."/>}</section>
 {operations&&<WorkspaceCockpit code={code} operations={operations} data={data} navigate={navigate}/>}
 <section className={`panel${useNewLayout?' pl-compact-panel':''}`}><div className="section-heading"><h2>Registos da área</h2><div className="actions"><a className="button secondary" href={exportUrl('csv')}>Exportar CSV</a><a className="button secondary" href={exportUrl('json')}>Exportar JSON</a><button className="button primary" disabled={busy} onClick={()=>{setError('');setConflict(null);setEditingType(recordType);setEditingMeta({});setEditing({id:0,version:1,workspace_code:code,record_type:recordType,title:'',description:null,status:'draft',responsible_id:null,responsible:null,unit_id:selectedUnitId,unit:null,start_date:null,end_date:null,metadata:{},created_at:'',updated_at:'',created_by:null,updated_by:null,created_by_name:null,updated_by_name:null,deleted_at:null});}}><Plus size={16}/> Novo registo</button></div></div>
 {Boolean(result.subunits?.length)&&(useNewLayout?<UnderlineTabs<string> ariaLabel="Departamentos e laboratórios da área" activeKey={selectedUnitId===null?'all':String(selectedUnitId)} onChange={key=>{setSelectedUnitId(key==='all'?null:Number(key));setRecordPage(1);}} items={[{key:'all',label:'Todas as unidades',count:result.counts.records},...result.subunits!.map(sub=>({key:String(sub.id),label:shortUnitLabel(sub.name),count:sub.record_count}))]}/>:<div className="equipment-group-counts" role="tablist" aria-label="Departamentos e laboratórios da área"><button type="button" role="tab" aria-selected={selectedUnitId===null} className={selectedUnitId===null?'active':''} onClick={()=>{setSelectedUnitId(null);setRecordPage(1);}}><span>Todas as unidades</span><span className="equipment-group-count">{result.counts.records}</span></button>{result.subunits!.map(sub=><button key={sub.id} type="button" role="tab" title={sub.name} aria-selected={selectedUnitId===sub.id} className={selectedUnitId===sub.id?'active':''} onClick={()=>{setSelectedUnitId(sub.id);setRecordPage(1);}}><span>{shortUnitLabel(sub.name)}</span><span className="equipment-group-count">{sub.record_count}</span></button>)}</div>)}
 {useNewLayout?<FilterBar ariaLabel="Filtros de registos"><label>Pesquisar registos<input type="search" value={recordSearch} onChange={e=>{setRecordPage(1);setRecordSearch(e.target.value)}} placeholder="Título ou descrição"/></label><label>Filtrar por tipo<select aria-label="Filtrar por tipo" value={recordFilter} onChange={e=>{setRecordPage(1);setRecordFilter(e.target.value)}}><option value="">Todos</option>{institutionalRecordTypes[code].map(type=><option key={type} value={type}>{formatTypeLabel(type)}</option>)}</select></label><label>Filtrar por estado<select aria-label="Filtrar por estado" value={recordStatus} onChange={e=>{setRecordPage(1);setRecordStatus(e.target.value)}}><option value="">Todos</option><option value="draft">Rascunho</option><option value="active">Ativo</option><option value="scheduled">Programado</option><option value="completed">Concluído</option><option value="archived">Arquivado</option><option value="cancelled">Cancelado</option></select></label></FilterBar>:<div className="institutional-grid" style={{alignItems:'end'}}><label>Pesquisar registos<input type="search" value={recordSearch} onChange={e=>{setRecordPage(1);setRecordSearch(e.target.value)}} placeholder="Título ou descrição"/></label><label>Filtrar por tipo<select aria-label="Filtrar por tipo" value={recordFilter} onChange={e=>{setRecordPage(1);setRecordFilter(e.target.value)}}><option value="">Todos</option>{institutionalRecordTypes[code].map(type=><option key={type} value={type}>{formatTypeLabel(type)}</option>)}</select></label><label>Filtrar por estado<select aria-label="Filtrar por estado" value={recordStatus} onChange={e=>{setRecordPage(1);setRecordStatus(e.target.value)}}><option value="">Todos</option><option value="draft">Rascunho</option><option value="active">Ativo</option><option value="scheduled">Programado</option><option value="completed">Concluído</option><option value="archived">Arquivado</option><option value="cancelled">Cancelado</option></select></label></div>}
 <div className="listing-toolbar-end"><span className="muted" style={{fontSize:'12.5px'}}>{recordTotal} {recordTotal===1?'registo':'registos'}</span><ViewSwitcher view={recordView} onChange={setRecordView}/></div>
 <div aria-busy={recordsLoading}>{recordsLoading?<p role="status">A carregar registos…</p>:recordsError?<div className="inline-error" role="alert"><p>{recordsError}</p><button className="button secondary" onClick={()=>setRevision(v=>v+1)}>Tentar novamente</button></div>:records.length?(recordView==='cards'?<div className="listing-cards-grid">{records.map(record=><article className="listing-card institutional-card" key={record.id}><div className="listing-card-head"><span className="eyebrow" style={{margin:0}}>{formatTypeLabel(record.record_type)}</span><span className={`mywork-status is-${record.status}`}>{recordStatusNames[record.status]||record.status}</span></div><strong className="listing-card-title">{record.title}</strong>{record.description&&<p className="listing-card-meta table-clamp-2" style={{margin:0}}>{record.description}</p>}<small className="listing-card-meta">{record.unit?`${shortUnitLabel(record.unit)} · `:''}{record.responsible||'Responsável por definir'}{record.start_date?` · ${day(record.start_date)}${record.end_date?` → ${day(record.end_date)}`:''}`:''}</small><div className="card-action-footer" style={{marginTop:'auto'}}><ActionRow><ActionIconButton variant="view" label="Ver detalhe" disabled={busy} onClick={()=>void openDetail(record)}/><ActionIconButton variant="edit" label="Editar" disabled={busy} onClick={()=>{setError('');setConflict(null);setEditingType(record.record_type);setEditingMeta(record.metadata||{});setEditing(record);}}/><ActionIconButton variant="archive" label="Arquivar" disabled={busy} onClick={()=>void archiveRecord(record)}/></ActionRow></div></article>)}</div>:<div className="table-scroll-responsive"><table className="data-table data-table-compact"><thead><tr><th>Registo</th><th>Tipo</th><th>Unidade</th><th>Estado</th><th>Vigência</th><th className="action-col sticky-actions">Ações</th></tr></thead><tbody>{records.map(record=><tr key={record.id}><td style={{maxWidth:'280px'}}><div className="table-clamp-2" title={record.title}><strong>{record.title}</strong></div>{record.responsible&&<small className="muted">{record.responsible}</small>}</td><td style={{whiteSpace:'nowrap'}}>{formatTypeLabel(record.record_type)}</td><td style={{maxWidth:'180px'}} title={record.unit||undefined}>{record.unit?shortUnitLabel(record.unit):'—'}</td><td style={{whiteSpace:'nowrap'}}><span className={`mywork-status is-${record.status}`}>{recordStatusNames[record.status]||record.status}</span></td><td style={{whiteSpace:'nowrap',fontSize:'12px'}}>{record.start_date?`${day(record.start_date)}${record.end_date?` → ${day(record.end_date)}`:''}`:'—'}</td><td className="action-col sticky-actions"><ActionRow><ActionIconButton variant="view" label="Ver detalhe" disabled={busy} onClick={()=>void openDetail(record)}/><ActionIconButton variant="edit" label="Editar" disabled={busy} onClick={()=>{setError('');setConflict(null);setEditingType(record.record_type);setEditingMeta(record.metadata||{});setEditing(record);}}/><ActionIconButton variant="archive" label="Arquivar" disabled={busy} onClick={()=>void archiveRecord(record)}/></ActionRow></td></tr>)}</tbody></table></div>):(useNewLayout?<EmptyState title={recordFilter||recordStatus||recordSearch.trim()||selectedUnitId!==null?'Sem resultados':'Sem registos'} text={recordFilter||recordStatus||recordSearch.trim()||selectedUnitId!==null?'Nenhum registo corresponde aos filtros selecionados.':'Crie o primeiro registo desta área.'}/>:<Empty title={recordFilter||recordStatus||recordSearch.trim()||selectedUnitId!==null?'Sem resultados':'Sem registos'} text={recordFilter||recordStatus||recordSearch.trim()||selectedUnitId!==null?'Nenhum registo corresponde aos filtros selecionados.':'Crie o primeiro registo desta área.'}/>)}</div>
 {!recordsLoading&&!recordsError&&<PaginationBar page={recordPage} pageCount={recordPageCount} pageSize={recordPageSize} onPageChange={setRecordPage} onPageSizeChange={size=>{setRecordPageSize(size);setRecordPage(1)}} start={recordTotal?(recordPage-1)*recordPageSize+1:0} end={Math.min(recordPage*recordPageSize,recordTotal)} total={recordTotal} label="registos" singularLabel="registo"/>}
 {detailLoading&&<p role="status">A carregar detalhe…</p>}
 {detail&&(()=>{
  const metaEntries=Object.entries(detail.record.metadata||{}).filter(([,v])=>hasMetaValue(v)).map(([k,v])=>[formatMetaKey(k),formatMetaValue(v)] as const).filter(([,val])=>val!=='');
  return <Dialog size="lg" title={detail.record.title} subtitle={`${formatTypeLabel(detail.record.record_type)} · ${recordStatusNames[detail.record.status]||detail.record.status}`} module={result.workspace.name} onClose={()=>setDetail(null)}>
   <div className="detail-grid">
    <div><dt>Tipo</dt><dd>{formatTypeLabel(detail.record.record_type)}</dd></div>
    <div><dt>Estado</dt><dd><span className={`mywork-status is-${detail.record.status}`}>{recordStatusNames[detail.record.status]||detail.record.status}</span></dd></div>
    <div><dt>Responsável</dt><dd>{detail.record.responsible||'Não definido'}</dd></div>
    <div><dt>Vigência</dt><dd>{detail.record.start_date?day(detail.record.start_date):'Sem início'} → {detail.record.end_date?day(detail.record.end_date):'Sem fim'}</dd></div>
    <div className="full"><dt>Unidade</dt><dd>{detail.record.unit||'Não definida'}</dd></div>
    <div><dt>Criado por</dt><dd>{detail.record.created_by_name||'Não informado'}{detail.record.created_at?` · ${dateTime(detail.record.created_at)}`:''}</dd></div>
    <div><dt>Atualizado por</dt><dd>{detail.record.updated_by_name||'Não informado'}{detail.record.updated_at?` · ${dateTime(detail.record.updated_at)}`:''}</dd></div>
    {detail.record.description&&<div className="full"><dt>Descrição</dt><dd>{detail.record.description}</dd></div>}
   </div>
   {metaEntries.length>0&&<section className="form-section"><h3 className="form-section-title">Detalhes específicos</h3><div className="detail-grid">{metaEntries.map(([label,val])=><div key={label}><dt>{label}</dt><dd>{val}</dd></div>)}</div></section>}
   <section className="form-section"><h3 className="form-section-title">Histórico autorizado</h3>{detail.history.length?<ol className="detail-history">{detail.history.map(event=><li key={event.id}><strong>{event.action}</strong> · {event.actor||'—'} · {dateTime(event.created_at)}</li>)}</ol>:<p className="muted" style={{margin:0}}>Sem eventos auditados.</p>}</section>
   <div className="base-modal-foot" style={{margin:'20px -24px -20px'}}><button type="button" className="button secondary" onClick={()=>setDetail(null)}>Fechar</button><button type="button" className="button primary" onClick={()=>{const r=detail.record;setDetail(null);setError('');setConflict(null);setEditingType(r.record_type);setEditingMeta(r.metadata||{});setEditing(r);}}>Editar</button></div>
  </Dialog>;
 })()}
 {editing&&<BaseFormModal formId="record-form" size="lg" title={editing.id?'Editar registo':'Novo registo'} subtitle={result.workspace.name} module={result.workspace.name} busy={busy} error={error||undefined} submitLabel="Guardar registo" onClose={()=>{setEditing(null);setError('');setConflict(null);}} onSubmit={event=>void saveRecord(event,editing.id?editing:null)}><label className="full">Tipo<select name="record_type" value={editingType} onChange={e=>{setEditingType(e.target.value);setEditingMeta({});}}>{institutionalRecordTypes[code].map(type=><option key={type} value={type}>{formatTypeLabel(type)}</option>)}</select></label><label className="full">Nome / designação<input name="title" defaultValue={editing.title||''} minLength={2} maxLength={180} required/></label><label className="full">Descrição<textarea name="description" defaultValue={editing.description||''} maxLength={4000} rows={3}/></label><label>Estado<select name="status" defaultValue={editing.status||'draft'}><option value="draft">Rascunho</option><option value="active">Ativo</option><option value="scheduled">Programado</option><option value="completed">Concluído</option><option value="archived">Arquivado</option><option value="cancelled">Cancelado</option></select></label><label>Responsável<select name="responsible_id" defaultValue={editing.responsible_id||''}><option value="">Não definido</option>{editing.responsible_id&&!data.users.some(u=>u.active&&u.id===editing.responsible_id)&&<option value={editing.responsible_id}>{editing.responsible||'Responsável atual'}</option>}{data.users.filter(u=>u.active).map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label><label className="full">Unidade<select name="unit_id" defaultValue={editing.unit_id||''}><option value="">Não definida</option>{editing.unit_id&&!data.organization_units.some(u=>u.active&&u.id===editing.unit_id)&&<option value={editing.unit_id}>{editing.unit||'Unidade atual'}</option>}{data.organization_units.filter(u=>u.active).map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label><DateField label="Data inicial" name="start_date" defaultValue={editing.start_date||''}/><DateField label="Data final" name="end_date" defaultValue={editing.end_date||''}/><AreaMetadataFields code={code} recordType={editingType} meta={editingMeta} onChange={setEditingMeta}/></BaseFormModal>}
 </section></div>;
}
export function InstitutionalAdministration({data,onChange}:{data:State;onChange:()=>Promise<unknown>}){
 const [config,setConfig]=useState<any>(null),[mandates,setMandates]=useState<any[]>([]),[tab,setTab]=useState<'units'|'memberships'|'permissions'|'mandates'|'overview'>('memberships'),[permCount,setPermCount]=useState<number|undefined>(undefined),[unitSearch,setUnitSearch]=useState(''),[memberSearch,setMemberSearch]=useState(''),[newMemberOpen,setNewMemberOpen]=useState(false),[newMandateOpen,setNewMandateOpen]=useState(false),[revokingMandate,setRevokingMandate]=useState<any>(null),[mandateReason,setMandateReason]=useState(''),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[editing,setEditing]=useState<any>(null),[revoking,setRevoking]=useState<any>(null),[revocationReason,setRevocationReason]=useState('');
 async function load(){const [cfg,m]=await Promise.all([api('/api/institutional/configuration'),api<{mandates:any[]}>('/api/institutional/mandates').catch(()=>({mandates:[]}))]);setConfig(cfg);setMandates(m.mandates);}
 useEffect(()=>{void load().catch(e=>setError(e.message));},[]);
 async function mutate(path:string,body:unknown={},method='POST'){setBusy(true);setError('');setMessage('');try{const result=await api(path,body,method);await load();await onChange();setMessage(result.message);return true;}catch(e){setError((e as Error).message);return false;}finally{setBusy(false);}}
 if(!config)return <section className="panel pl-compact-panel">{error?<div role="alert">{error}<button className="button secondary" onClick={()=>{setError('');void load().catch(e=>setError(e.message));}}>Tentar novamente</button></div>:<p role="status">A carregar estrutura…</p>}</section>;
 const activeUnits=config.units.filter((u:any)=>u.active).length;
 const activeMembers=config.memberships.filter((m:any)=>!m.revoked_at).length;
 const activeMandates=mandates.filter((m:any)=>!m.revoked_at).length;
 const unitQ=unitSearch.trim().toLocaleLowerCase('pt');
 const filteredUnits=config.units.filter((u:any)=>!unitQ||u.name.toLocaleLowerCase('pt').includes(unitQ));
 const memberQ=memberSearch.trim().toLocaleLowerCase('pt');
 const filteredMembers=config.memberships.filter((m:any)=>!memberQ||`${m.person} ${m.unit} ${m.responsibility}`.toLocaleLowerCase('pt').includes(memberQ));
 const mandateLabels:Record<string,string>={auditoria_funcional:'Auditoria funcional',fiscal_unico:'Fiscal Único',consulta_conselho:'Consulta do Conselho',supervisao_area:'Supervisão de área'};
 return <div className="stack" style={{gap:'14px'}}>
  {error&&<p className="inline-error" role="alert">{error}</p>}
  {message&&<div className="panel" role="status" style={{borderColor:'#bbf7d0',background:'#f0fdf4',color:'#166534',padding:'10px 14px',margin:0}}>{message}</div>}
  <section className="panel pl-compact-panel">
   <div className="section-heading" style={{flexWrap:'wrap',gap:'10px',marginBottom:'10px'}}>
    <p className="muted" style={{margin:0,fontSize:'13px'}}>Unidades orgânicas, vínculos institucionais, mandatos funcionais e permissões operacionais (RH, aprovações e protocolo) num só local.</p>
    <button className="button secondary" style={{padding:'8px 12px',fontSize:'12px'}} disabled={busy} onClick={()=>void mutate('/api/institutional/initialize')}>Preparar todas as áreas do organograma</button>
   </div>
   <StatStrip ariaLabel="Resumo da estrutura institucional" items={[
    {label:'Áreas do organograma',value:config.workspaces.length,accent:true},
    {label:'Unidades ativas',value:activeUnits,accent:activeUnits>0},
    {label:'Vínculos vigentes',value:activeMembers,accent:activeMembers>0},
    {label:'Mandatos ativos',value:activeMandates,accent:activeMandates>0},
   ]}/>
   <UnderlineTabs<'memberships'|'permissions'|'units'|'mandates'|'overview'>
    ariaLabel="Secções de estrutura e vínculos"
    activeKey={tab}
    onChange={setTab}
    items={[
     {key:'memberships',label:'Vínculos institucionais',count:config.memberships.length},
     {key:'permissions',label:'Permissões',count:permCount},
     {key:'units',label:'Unidades orgânicas',count:config.units.length},
     {key:'mandates',label:'Mandatos funcionais',count:mandates.length},
     {key:'overview',label:'Áreas e revisão',count:config.workspaces.length},
    ]}
   />
  </section>

  {tab==='permissions'&&<InstitutionalPermissionsPanel data={data} onRefresh={onChange} onCountChange={setPermCount}/>}

  {tab==='memberships'&&<section className="panel pl-compact-panel">
   <div className="section-heading" style={{flexWrap:'wrap',gap:'10px',marginBottom:'12px'}}>
    <h2>Vínculos institucionais ({filteredMembers.length})</h2>
    <div className="actions" style={{flexWrap:'wrap',gap:'8px'}}>
     <input type="search" value={memberSearch} onChange={e=>setMemberSearch(e.target.value)} placeholder="Pesquisar pessoa ou unidade…" style={{height:'38px',minWidth:'220px'}}/>
     <button className="button primary" style={{padding:'8px 14px',fontSize:'12.5px'}} onClick={()=>setNewMemberOpen(true)}><Plus size={15}/> Registar vínculo</button>
    </div>
   </div>
   {filteredMembers.length?<div className="table-scroll-responsive"><table className="data-table data-table-compact"><thead><tr><th>Utilizador</th><th>Unidade</th><th>Responsabilidade</th><th>Vigência</th><th>Estado</th><th className="action-col sticky-actions">Ações</th></tr></thead><tbody>{filteredMembers.map((m:any)=><tr key={m.id}>
    <td><strong>{m.person}</strong></td>
    <td style={{whiteSpace:'normal',maxWidth:'240px'}}>{m.unit}</td>
    <td style={{whiteSpace:'normal',maxWidth:'200px'}}>{m.responsibility}</td>
    <td style={{whiteSpace:'nowrap',fontSize:'12px'}}>{day(m.valid_from)} → {m.valid_until?day(m.valid_until):'Sem fim'}</td>
    <td><span className={`mywork-status ${m.revoked_at?'is-draft':'is-approved'}`}>{m.revoked_at?'Revogado':'Vigente'}</span>{m.revoked_at&&m.revocation_reason&&<small className="muted" style={{display:'block',maxWidth:'180px'}}>{m.revocation_reason}</small>}</td>
    <td className="action-col sticky-actions">{!m.revoked_at&&<button className="text-button danger" disabled={busy} onClick={()=>{setRevoking(m);setRevocationReason('');}}>Revogar</button>}</td>
   </tr>)}</tbody></table></div>:<EmptyState title="Sem vínculos registados" text="Clique em «Registar vínculo» para associar um utilizador a uma unidade orgânica."/>}
  </section>}

  {tab==='units'&&<section className="panel pl-compact-panel">
   <div className="section-heading" style={{flexWrap:'wrap',gap:'10px',marginBottom:'12px'}}>
    <h2>Unidades orgânicas ({filteredUnits.length})</h2>
    <div className="actions" style={{flexWrap:'wrap',gap:'8px'}}>
     <input type="search" value={unitSearch} onChange={e=>setUnitSearch(e.target.value)} placeholder="Pesquisar unidade…" style={{height:'38px',minWidth:'220px'}}/>
     <button className="button primary" style={{padding:'8px 14px',fontSize:'12.5px'}} onClick={()=>setEditing({})}><Plus size={15}/> Nova unidade</button>
    </div>
   </div>
   <div className="table-scroll-responsive"><table className="data-table data-table-compact"><thead><tr><th>Unidade</th><th>Tipo</th><th>Superior</th><th>Estado</th><th className="action-col sticky-actions">Ações</th></tr></thead><tbody>{filteredUnits.map((u:any)=><tr key={u.id}>
    <td style={{whiteSpace:'normal',maxWidth:'300px'}}><strong>{u.name}</strong></td>
    <td style={{whiteSpace:'nowrap'}}>{unitKinds[u.kind as keyof typeof unitKinds]}</td>
    <td style={{whiteSpace:'normal',maxWidth:'240px'}} className="muted">{config.units.find((p:any)=>p.id===u.parent_id)?.name||'Sem superior'}</td>
    <td><span className={`mywork-status ${u.active?'is-approved':'is-draft'}`}>{u.active?'Ativa':'Inativa'}</span></td>
    <td className="action-col sticky-actions"><ActionRow><ActionIconButton variant="edit" label={`Editar ${u.name}`} onClick={()=>setEditing(u)}/></ActionRow></td>
   </tr>)}</tbody></table></div>
  </section>}

  {tab==='mandates'&&<section className="panel pl-compact-panel">
   <div className="section-heading" style={{flexWrap:'wrap',gap:'10px',marginBottom:'12px'}}>
    <div><h2>Mandatos funcionais e fiscalização</h2><p className="muted" style={{margin:'2px 0 0',fontSize:'13px'}}>Auditoria funcional, Fiscal Único, consulta do Conselho e supervisão de área com vigência auditada.</p></div>
    <button className="button primary" style={{padding:'8px 14px',fontSize:'12.5px'}} onClick={()=>setNewMandateOpen(true)}><Plus size={15}/> Registar mandato</button>
   </div>
   {mandates.length?<div className="table-scroll-responsive"><table className="data-table data-table-compact"><thead><tr><th>Titular</th><th>Tipo</th><th>Âmbito</th><th>Vigência</th><th>Estado</th><th className="action-col sticky-actions">Ações</th></tr></thead><tbody>{mandates.map((m:any)=><tr key={m.id}>
    <td><strong>{m.user_name}</strong></td>
    <td style={{whiteSpace:'nowrap'}}>{mandateLabels[m.mandate_type]||m.mandate_type}</td>
    <td style={{whiteSpace:'normal',maxWidth:'260px'}}>{m.scope_code?workspaceCatalog[m.scope_code as WorkspaceCode]?.name:'Transversal'}<small className="muted" style={{display:'block'}}>{m.justification}</small></td>
    <td style={{whiteSpace:'nowrap',fontSize:'12px'}}>{day(m.valid_from)} → {m.valid_until?day(m.valid_until):'Sem fim'}</td>
    <td><span className={`mywork-status ${m.revoked_at?'is-draft':'is-approved'}`}>{m.revoked_at?'Revogado':'Ativo'}</span></td>
    <td className="action-col sticky-actions">{!m.revoked_at&&<button className="text-button danger" disabled={busy} onClick={()=>{setRevokingMandate(m);setMandateReason('');}}>Revogar</button>}</td>
   </tr>)}</tbody></table></div>:<EmptyState title="Sem mandatos registados" text="Clique em «Registar mandato» para atribuir um mandato formal com vigência."/>}
  </section>}

  {tab==='overview'&&<div className="stack" style={{gap:'14px'}}>
   <section className="panel pl-compact-panel">
    <div className="section-heading" style={{marginBottom:'10px'}}><h2>Áreas de trabalho ligadas ({config.workspaces.length})</h2></div>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill, minmax(260px, 1fr))',gap:'10px'}}>
     {config.workspaces.map((w:any)=><article key={w.code} style={{padding:'12px',background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:'8px'}}>
      <strong style={{display:'block',fontSize:'13.5px',color:'#0f172a'}}>{w.name}</strong>
      <small className="muted" style={{display:'block',marginTop:'2px'}}>{config.units.find((u:any)=>u.id===w.unit_id)?.name||'Sem unidade associada'}</small>
     </article>)}
    </div>
   </section>
   <InstitutionalReviewPanel revision={config}/>
  </div>}

  {newMemberOpen&&<BaseFormModal formId="new-member-form" size="md" title="Registar vínculo institucional" subtitle="Associação com vigência e fundamento" module="Estrutura e vínculos" busy={busy} error={error||undefined} submitLabel="Registar vínculo" onClose={()=>setNewMemberOpen(false)} onSubmit={async e=>{e.preventDefault();const f=e.currentTarget;if(await mutate('/api/institutional/memberships',{user_id:Number(field(f,'user_id')),unit_id:Number(field(f,'unit_id')),responsibility:field(f,'responsibility'),justification:field(f,'justification'),valid_from:field(f,'valid_from'),valid_until:field(f,'valid_until')||null}))setNewMemberOpen(false);}}>
   <label>Utilizador<select name="user_id" required><option value="">Selecione</option>{data.users.filter(u=>u.active).map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
   <label>Unidade<select name="unit_id" required><option value="">Selecione</option>{config.units.filter((u:any)=>u.active).map((u:any)=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
   <label className="full">Responsabilidade<input name="responsibility" minLength={3} maxLength={160} required/></label>
   <label className="full">Fundamento da atribuição<textarea name="justification" minLength={10} maxLength={1000} required rows={2}/></label>
   <DateField label="Início" name="valid_from" defaultValue={localDate()} required/>
   <DateField label="Fim (se aplicável)" name="valid_until"/>
  </BaseFormModal>}

  {newMandateOpen&&<BaseFormModal formId="new-mandate-form" size="md" title="Registar mandato funcional" subtitle="Auditoria, Fiscal Único, Conselho ou supervisão" module="Estrutura e vínculos" busy={busy} error={error||undefined} submitLabel="Registar mandato" onClose={()=>setNewMandateOpen(false)} onSubmit={async e=>{e.preventDefault();const f=e.currentTarget;if(await mutate('/api/institutional/mandates',{user_id:Number(field(f,'user_id')),mandate_type:field(f,'mandate_type'),scope_code:field(f,'scope_code')||null,justification:field(f,'justification'),valid_from:field(f,'valid_from'),valid_until:field(f,'valid_until')||null}))setNewMandateOpen(false);}}>
   <label>Titular do mandato<select name="user_id" required><option value="">Selecione</option>{data.users.filter(u=>u.active).map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
   <label>Tipo de mandato<select name="mandate_type" required><option value="auditoria_funcional">Auditoria funcional</option><option value="fiscal_unico">Fiscal Único</option><option value="consulta_conselho">Consulta alargada do Conselho</option><option value="supervisao_area">Supervisão de área</option></select></label>
   <label className="full">Área específica (opcional)<select name="scope_code"><option value="">Transversal (todas)</option>{workspaceCodes.map(c=><option key={c} value={c}>{workspaceCatalog[c].name}</option>)}</select></label>
   <label className="full">Fundamento institucional<textarea name="justification" minLength={10} maxLength={1000} required rows={2}/></label>
   <DateField label="Início" name="valid_from" defaultValue={localDate()} required/>
   <DateField label="Fim (opcional)" name="valid_until"/>
  </BaseFormModal>}

  {editing&&<BaseFormModal formId="unit-form" size="md" title={editing.id?'Editar unidade':'Nova unidade'} subtitle="Cadastro de unidades orgânicas" module="Estrutura e vínculos" busy={busy} error={error||undefined} submitLabel="Guardar unidade" onClose={()=>setEditing(null)} onSubmit={async e=>{e.preventDefault();const f=e.currentTarget;const body={name:field(f,'name'),kind:field(f,'kind'),parent_id:Number(field(f,'parent_id'))||null,department_id:Number(field(f,'department_id'))||null,active:field(f,'active')==='true',valid_from:field(f,'valid_from')||null,valid_until:field(f,'valid_until')||null};if(await mutate(`/api/institutional/units${editing.id?'/'+editing.id:''}`,body,editing.id?'PATCH':'POST'))setEditing(null);}}>
   <label className="full">Designação<input name="name" defaultValue={editing.name||''} minLength={2} maxLength={140} required/></label>
   <label>Tipo<select name="kind" defaultValue={editing.kind||'other'}>{Object.entries(unitKinds).map(([value,name])=><option key={value} value={value}>{name}</option>)}</select></label>
   <label>Estado<select name="active" defaultValue={String(editing.active??true)}><option value="true">Ativa</option><option value="false">Inativa</option></select></label>
   <label className="full">Unidade superior<select name="parent_id" defaultValue={editing.parent_id||''}><option value="">Sem superior</option>{config.units.filter((u:any)=>u.active&&u.id!==editing.id).map((u:any)=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
   <label className="full">Departamento de compatibilidade<select name="department_id" defaultValue={editing.department_id||''}><option value="">Sem associação</option>{data.departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
   <DateField label="Vigência inicial" name="valid_from" defaultValue={editing.valid_from||''}/>
   <DateField label="Vigência final" name="valid_until" defaultValue={editing.valid_until||''}/>
  </BaseFormModal>}

  {revoking&&<BaseFormModal formId="revoke-member-form" size="md" title={`Revogar vínculo — ${revoking.person}`} subtitle={`${revoking.unit} · ${revoking.responsibility}`} module="Estrutura e vínculos" busy={busy} error={error||undefined} submitLabel="Confirmar revogação" onClose={()=>setRevoking(null)} onSubmit={async event=>{event.preventDefault();if(await mutate(`/api/institutional/memberships/${revoking.id}/revoke`,{reason:revocationReason})){setRevoking(null);setRevocationReason('');}}}>
   <label className="full">Fundamento da revogação<textarea autoFocus required minLength={10} maxLength={1000} rows={3} value={revocationReason} disabled={busy} onChange={event=>setRevocationReason(event.target.value)}/></label>
  </BaseFormModal>}

  {revokingMandate&&<BaseFormModal formId="revoke-mandate-form" size="md" title={`Revogar mandato — ${revokingMandate.user_name}`} module="Estrutura e vínculos" busy={busy} error={error||undefined} submitLabel="Confirmar revogação" onClose={()=>setRevokingMandate(null)} onSubmit={async event=>{event.preventDefault();if(await mutate(`/api/institutional/mandates/${revokingMandate.id}/revoke`,{reason:mandateReason})){setRevokingMandate(null);setMandateReason('');}}}>
   <label className="full">Motivo da revogação<textarea autoFocus required minLength={10} maxLength={1000} rows={3} value={mandateReason} disabled={busy} onChange={e=>setMandateReason(e.target.value)}/></label>
  </BaseFormModal>}
 </div>;
}
