import React,{useEffect,useState} from 'react';
import {Plus,Download,Eye,FileText,Settings,ShieldCheck,CalendarDays,Send,Upload,Trash2,ArrowDown,ArrowUp,Check,ChevronLeft,ChevronRight,Clock,LayoutGrid,List,AlertTriangle,Building2,UserRound,ArrowUpDown} from 'lucide-react';
import type {State} from '../../../packages/shared/index.js';
import {processRoles,processStates,processGroups,processChannels,countLeaveDays,DEFAULT_ANNUAL_LEAVE_ENTITLEMENT,leaveAccountForYear,type ProcessWorkspace,type ProcessDetail,type AdministrativeProcess,type ProcessType,type ProcessRole,type LeaveMap} from '../../../packages/shared/processes.js';
import {api,day,dateTime,field,localDate} from './api.js';
import {ActionIconButton,Dialog,PageSkeleton,Empty,PaginationBar,PdfPreviewModal,ViewSwitcher,paginateItems,type CollectionView} from './ui.js';
import {DateField} from './date-time-field.js';
import {FilterPanel} from './filter-panel.js';
import {ProcessGrants} from './process-grants.js';
import {leavePreview} from './leave-preview.js';
import {plural} from './presentation.js';
import {leaveHolidays} from '../../../packages/shared/holidays.js';
import {HRForm,HolidayCalendar} from './leave-settings.js';

const actionNames:Record<string,string>={created:'Rascunho criado',updated:'Dados atualizados',submitted:'Submetido',advance:'Etapa concluída / encaminhada',return:'Devolvido',reject:'Indeferido',cancel:'Cancelado',clarify:'Esclarecimento solicitado',opinion:'Parecer',dispatch:'Despacho',forward:'Encaminhado',document_status:'Conferência documental',archive:'Arquivado',purge:'Conteúdo eliminado',document_uploaded:'Documento anexado'};
const roleGuidance:Partial<Record<ProcessRole,string>>={protocol:'Recebe, regista e encaminha a entrada do processo.',manager:'Coordena ou autoriza a etapa no serviço associado.',service_director:'Autoriza a etapa como Diretor de Serviço.',process_staff:'Trata a pasta e pode juntar documentos; esta função não substitui uma aprovação formal.',hr:'Executa tarefas administrativas e validações de RH no âmbito autorizado.',hr_director:'Faz a validação formal atribuída à Direção de RH.',authority:'Regista a autorização do Presidente ou responsável designado do Conselho.',medical:'Confere documentação clínica dentro do âmbito expressamente autorizado.'};
type Save=(url:string,body:unknown,method?:string,keepOpen?:boolean)=>Promise<boolean>;
const isClosed=(status:string)=>['approved','rejected','cancelled','archived'].includes(status);

function ProcessForm({w,current,initialGroup,userId,save,busy}:{w:ProcessWorkspace;current?:AdministrativeProcess;initialGroup:string;userId:number;save:Save;busy:boolean}){
 const defaultKey=initialGroup==='leave'?'leave':initialGroup==='absence'?'sick_notice':'general';
 const [typeId,setTypeId]=useState(String(current?.type_id||w.types.find(t=>t.active&&t.key===defaultKey)?.id||w.types.find(t=>t.active)?.id||'')),[start,setStart]=useState(current?.start_date||''),[end,setEnd]=useState(current?.end_date||''),[due,setDue]=useState(current?.due_date||'');
 const type=w.types.find(t=>t.id===Number(typeId)),canRegister=w.my_grants.some(g=>['protocol','hr'].includes(g.role)),simpleAbsence=type?.group==='absence',simpleRequest=type?.group==='absence'||type?.group==='leave';
 let leaveDays:Record<string,number>|null=null,leaveCountError='';
 if(type?.group==='leave'&&simpleRequest&&start&&end)try{leaveDays=countLeaveDays(start,end,w.accounts.filter(account=>account.user_id===(current?.owner_id??userId)),leaveHolidays(start,end,w.holidays).map(holiday=>holiday.date));}catch(error){leaveCountError=(error as Error).message;}
 const absenceStats=(()=>{
  if(type?.group!=='absence'||!start||!end||end<start)return null;
  const hSet=new Set(leaveHolidays(start,end,w.holidays).map(h=>h.date));
  let cal=0,work=0;
  const c=new Date(`${start}T12:00:00Z`),lim=new Date(`${end}T12:00:00Z`);
  while(c<=lim){cal++;const k=c.toISOString().slice(0,10),wd=c.getUTCDay();if(wd>=1&&wd<=5&&!hSet.has(k))work++;c.setUTCDate(c.getUTCDate()+1);}
  const overlaps=w.processes.filter(x=>x.owner_id===(current?.owner_id??userId)&&x.id!==current?.id&&['absence','leave'].includes(x.group)&&!['rejected','cancelled'].includes(x.status)&&x.start_date&&x.end_date&&x.start_date<=end&&x.end_date>=start);
  return {cal,work,overlaps};
 })();
 return <form className="form-grid" onSubmit={e=>{e.preventDefault();const f=e.currentTarget;void save(current?`/api/processes/${current.id}`:'/api/processes',{type_id:Number(typeId),subject:field(f,'subject'),description:field(f,'description'),channel:simpleRequest?'platform':field(f,'channel'),priority:simpleRequest?'normal':field(f,'priority'),applicant_id:Number(field(f,'applicant_id'))||undefined,applicant_name:field(f,'applicant_name'),applicant_identification:field(f,'applicant_identification'),responsible_department_id:Number(field(f,'responsible_department_id'))||null,recipient:field(f,'recipient'),due_date:due||null,start_date:start||null,end_date:end||null,amendment_of:Number(field(f,'amendment_of'))||null,...(current?{version:current.version}:{})},current?'PATCH':'POST');}}>
  <label className="full">Tipo de processo<select aria-label="Tipo de processo" value={typeId} disabled={Boolean(current)} onChange={e=>{setTypeId(e.target.value);setStart('');setEnd('');}} required>{w.types.filter(t=>(t.active&&(initialGroup==='all'||t.group===initialGroup))||t.id===current?.type_id).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
  {type&&!type.validation_reference&&<p className="hint full">Pode preparar o rascunho. A submissão fica disponível após validação institucional do fluxo.</p>}
  {!simpleRequest&&<><label>Canal de entrada<select name="channel" defaultValue={current?.channel||'platform'}>{Object.entries(processChannels).filter(([key])=>key==='platform'||canRegister).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
  <label>Prioridade<select name="priority" defaultValue={current?.priority||'normal'}><option value="low">Baixa</option><option value="normal">Normal</option><option value="high">Alta</option><option value="urgent">Urgente</option></select></label></>}
  <label className="full">{simpleRequest?'Motivo ou assunto':'Assunto'}<input name="subject" defaultValue={current?.subject} minLength={3} maxLength={180} required/></label>
  {!simpleRequest&&<><label>Nome do requerente (se diferente)<input name="applicant_name" defaultValue={current?.applicant_name} maxLength={160}/></label><label>Identificação (opcional)<input name="applicant_identification" defaultValue={current?.applicant_identification} maxLength={100}/></label>
  <label>Serviço responsável<select name="responsible_department_id" defaultValue={current?.responsible_department_id||''}><option value="">Conforme o serviço de origem</option>{w.departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label><label>Destinatário<input name="recipient" defaultValue={current?.recipient} maxLength={160}/></label>
  <DateField name="due_date" label="Prazo de resposta (opcional)" value={due} onChange={setDue}/></>}
  {type?.group!=='general'&&<><DateField name="start_date" label="Início do período" value={start} onChange={setStart} required/><DateField name="end_date" label="Fim do período" value={end} onChange={setEnd} min={start||undefined} required/>{absenceStats&&<><p className="leave-day-preview full" role="status">Duração calculada: <strong>{plural(absenceStats.work,'dia útil','dias úteis')}</strong> ({plural(absenceStats.cal,'dia corrido','dias corridos')}, descontando fins de semana e feriados de Cabo Verde).</p>{absenceStats.overlaps.length>0&&<div className="leave-overlap-banner full" role="alert" style={{marginBottom:0}}><AlertTriangle size={16}/><span><strong>Sobreposição detetada:</strong> já existe {absenceStats.overlaps.length} pedido(s) neste período ({absenceStats.overlaps.map(o=>o.code).join(', ')}).</span></div>}</>}{type?.group==='leave'&&<><p className="hint full">Peça férias diretamente na plataforma. O pedido segue as aprovações configuradas para Coordenador, Diretor de Serviço, RH e Presidente. O saldo só é descontado após a aprovação final; uma alteração só substitui o período original quando aprovada.</p>{simpleRequest&&(leaveDays||leaveCountError)&&<p className={`leave-day-preview full${leaveCountError?' error':''}`} role={leaveCountError?'alert':'status'}>{leaveCountError?`Não foi possível calcular os dias: ${leaveCountError}`:`Total previsto: ${Object.values(leaveDays!).reduce((total,days)=>total+days,0)} dias${Object.entries(leaveDays!).length>1?` · ${Object.entries(leaveDays!).map(([year,days])=>`${year}: ${days}`).join(' · ')}`:''}`}</p>}</>}</>}
  {type?.key==='leave_change'&&<label className="full">Férias aprovadas a alterar<select name="amendment_of" defaultValue={current?.amendment_of||''} required><option value="">Selecionar período original</option>{w.processes.filter(p=>p.group==='leave'&&p.status==='approved').map(p=><option key={p.id} value={p.id}>{p.code} · {p.owner} · {day(p.start_date!)} a {day(p.end_date!)}</option>)}</select></label>}
  <label className="full">{simpleRequest?'Observações':'Descrição e observações'}<textarea name="description" defaultValue={current?.description} rows={4} maxLength={6000} placeholder={simpleAbsence?'Indique apenas a informação administrativa necessária. Não inclua diagnóstico clínico.':''}/></label>
  {simpleAbsence&&<p className="hint full">Depois de guardar, abra o pedido para anexar um comprovativo, se necessário, e submeta-o. O pedido seguirá as etapas autorizadas do seu serviço; documentos médicos ficam reservados.</p>}
  {simpleRequest&&type?.group==='leave'&&<p className="hint full">Escolha o período pretendido. Depois de guardar, submeta o pedido para iniciar as aprovações do seu serviço. Os pedidos já submetidos mantêm o fluxo que lhes foi atribuído.</p>}
  {type?.group==='absence'&&!simpleAbsence&&<p className="hint full">{type.confidentiality==='medical'?'Este processo segue o mesmo fluxo de ausências: Secretaria, Coordenador do Serviço, tratamento técnico, Direção de RH e autorização do responsável do Conselho. Os departamentos envolvidos podem juntar ficheiros quando lhes cabe a etapa. O conteúdo clínico mantém acesso restrito.':'Uma justificação de faltas sem comprovativo clínico não exige autorização de documentação médica. Se anexar um documento clínico, assinale essa opção para restringir o acesso.'} As notificações apenas indicam a atualização do processo.</p>}
  <button className="button primary full" disabled={busy}>{simpleRequest?'Guardar pedido':'Guardar rascunho'}</button>
 </form>;
}

function TypeForm({initial,w,save,busy}:{initial?:ProcessType;w:ProcessWorkspace;save:Save;busy:boolean}){
 const presets={
  leave:[
   {label:'Parecer da Chefia do Serviço',role:'manager' as const,department_id:null},
   {label:'Validação da Direção de Serviço',role:'service_director' as const,department_id:null},
   {label:'Conferência dos Recursos Humanos',role:'hr' as const,department_id:null},
   {label:'Decisão da Presidência',role:'authority' as const,department_id:null}
  ],
  absence:[
   {label:'Receção pela Secretaria / Protocolo',role:'protocol' as const,department_id:null},
   {label:'Parecer da Chefia do Serviço',role:'manager' as const,department_id:null},
   {label:'Tratamento pelo serviço competente',role:'process_staff' as const,department_id:null},
   {label:'Validação da Direção de RH',role:'hr_director' as const,department_id:null},
   {label:'Decisão da Presidência',role:'authority' as const,department_id:null}
  ],
  general:[{label:'Receção e análise',role:'protocol' as const,department_id:null}]
 };
 const [steps,setSteps]=useState(initial?.workflow||presets.general),[group,setGroup]=useState(initial?.group||'general'),[presetMode,setPresetMode]=useState<'recommended'|'custom'>(initial?'custom':'recommended');
 const moveStep=(index:number,direction:-1|1)=>setSteps(old=>{const target=index+direction;if(target<0||target>=old.length)return old;const next=[...old];[next[index],next[target]]=[next[target],next[index]];return next;});
 const chooseGroup=(next:ProcessType['group'])=>{setGroup(next);setPresetMode(initial?'custom':'recommended');setSteps(initial?.workflow||presets[next]);};
 return <form className="form-grid" onSubmit={e=>{e.preventDefault();const f=e.currentTarget;void save(initial?`/api/processes/types/${initial.id}`:'/api/processes/types',{name:field(f,'name'),group,confidentiality:field(f,'confidentiality'),workflow:steps,validation_reference:field(f,'validation_reference'),active:field(f,'active')==='true',retention_days:Number(field(f,'retention_days'))||null},initial?'PUT':'POST');}}>
  <label className="full">Nome do pedido<input name="name" defaultValue={initial?.name} placeholder={group==='leave'?'Ex.: Pedido de férias':'Ex.: Justificação de falta'} minLength={3} maxLength={120} required/></label>
  <label>Tipo de utilização<select value={group} onChange={e=>chooseGroup(e.target.value as ProcessType['group'])}>{Object.entries(processGroups).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
  <label>Privacidade<select name="confidentiality" defaultValue={initial?.confidentiality||'personal'}><option value="institutional">Visível ao serviço competente</option><option value="personal">Informação pessoal reservada</option><option value="medical">Documentação médica reservada</option></select></label>
  <fieldset className="full process-steps"><legend>Como deve o pedido avançar?</legend>
   {!initial&&presetMode==='recommended'?<>
    <div className="process-preset-choice"><button type="button" className="process-preset active" onClick={()=>setSteps(presets[group])}><strong>Usar fluxo recomendado</strong><small>{group==='leave'?'Chefia → Direção → RH → Presidência':'A próxima pessoa autorizada recebe uma tarefa automaticamente'}</small></button><button type="button" className="process-preset" onClick={()=>{setPresetMode('custom');setSteps(presets[group]);}}><strong>Configurar outro circuito</strong><small>Alterar nomes, ordem ou responsáveis</small></button></div>
    <ol className="process-flow-simple">{steps.map((step,index)=><li key={index}><span>{index+1}</span><div><strong>{step.label}</strong><small>{processRoles[step.role]}</small></div></li>)}</ol>
   </>:<>
    <div className="process-steps-intro"><div><strong>Etapas da tramitação</strong><p>O pedido avança nesta ordem. A tarefa é criada automaticamente para a pessoa autorizada.</p></div><span className="process-step-count">{steps.length} / 10 etapas</span></div>
    <ol className="process-step-list">{steps.map((s,i)=><li className="process-step" key={i}><span className="process-step-number" aria-hidden="true">{i+1}</span><div className="process-step-fields"><label>Nome da etapa<input aria-label={`Nome da etapa ${i+1}`} value={s.label} minLength={2} maxLength={100} required onChange={e=>setSteps(old=>old.map((v,j)=>j===i?{...v,label:e.target.value}:v))}/></label><label>Quem executa esta etapa<select aria-label={`Responsável pela etapa ${i+1}`} value={s.role} onChange={e=>setSteps(old=>old.map((v,j)=>j===i?{...v,role:e.target.value as typeof s.role}:v))}>{Object.entries(processRoles).filter(([key])=>key!=='auditor').map(([key,label])=><option key={key} value={key}>{label}</option>)}</select><small className="process-role-help">{roleGuidance[s.role]}</small></label><label>Limitar a um serviço (opcional)<select aria-label={`Serviço da etapa ${i+1}`} value={s.department_id||''} onChange={e=>setSteps(old=>old.map((v,j)=>j===i?{...v,department_id:Number(e.target.value)||null}:v))}><option value="">Sem limite específico</option>{w.departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label></div><div className="process-step-actions"><button type="button" className="icon-button" aria-label={`Mover etapa ${i+1} para cima`} title="Mover para cima" disabled={i===0} onClick={()=>moveStep(i,-1)}><ArrowUp size={17}/></button><button type="button" className="icon-button" aria-label={`Mover etapa ${i+1} para baixo`} title="Mover para baixo" disabled={i===steps.length-1} onClick={()=>moveStep(i,1)}><ArrowDown size={17}/></button><button type="button" className="text-button process-step-remove" disabled={steps.length===1} onClick={()=>setSteps(old=>old.filter((_,j)=>j!==i))}><Trash2 size={16}/> Remover</button></div></li>)}</ol><button type="button" className="button secondary process-add-step" disabled={steps.length>=10} onClick={()=>setSteps(old=>[...old,{label:'Nova etapa',role:'protocol',department_id:null}])}><Plus size={16}/> Adicionar etapa</button>
   </>}
  </fieldset>
  <label className="full">Referência da validação institucional<input name="validation_reference" maxLength={500} defaultValue={initial?.validation_reference} placeholder="Deliberação, despacho ou regulamento aprovado"/></label>  <p className="hint full">Deixe em branco enquanto o fluxo aguarda validação. Os processos submetidos conservam o fluxo que estava em vigor. As etapas configuram a tramitação e não concedem permissões fora do tipo e serviço autorizados.</p>
  <label>Retenção após arquivo (dias, opcional)<input name="retention_days" type="number" min={1} max={36500} defaultValue={initial?.retention_days??''}/></label><label>Estado<select name="active" defaultValue={String(initial?.active??true)}><option value="true">Ativo</option><option value="false">Inativo</option></select></label>
  <p className="hint full">Sem prazo de retenção configurado, a eliminação fica indisponível. Configure apenas regras e competências aprovadas pelo INSP.</p><button className="button primary full" disabled={busy}>Guardar tipo e fluxo</button>
 </form>;
}

 function LeaveRequestForm({w,userId,save,busy}:{w:ProcessWorkspace;userId:number;save:Save;busy:boolean}){
  const [year,setYear]=useState(Number(w.today.slice(0,4))),type=w.types.find(item=>item.active&&item.key==='leave');
  const [month,setMonth]=useState(Number(w.today.slice(5,7))-1),[start,setStart]=useState(''),[end,setEnd]=useState(''),[description,setDescription]=useState('');
  const monthStart=new Date(Date.UTC(year,month,1,12)),firstWeekday=(monthStart.getUTCDay()+6)%7,days=Array.from({length:42},(_,index)=>{const date=new Date(monthStart);date.setUTCDate(index-firstWeekday+1);return date;}),monthLabel=new Intl.DateTimeFormat('pt-PT',{month:'long',year:'numeric',timeZone:'UTC'}).format(monthStart);
  const dateKey=(date:Date)=>date.toISOString().slice(0,10),holidays=new Map(leaveHolidays(dateKey(days[0]),dateKey(days[41]),w.holidays).map(item=>[item.date,item]));
  const ownAccounts=w.accounts.filter(item=>item.user_id===userId),accountYear=Number((start||w.today).slice(0,4)),account=leaveAccountForYear(ownAccounts,userId,accountYear);
  const preview=leavePreview(start,end,ownAccounts,w.holidays.map(item=>item.date)),plannedDays=preview.days;
  const exceedsBalance=Object.entries(preview.byYear).some(([year,days])=>days>leaveAccountForYear(ownAccounts,userId,Number(year)).remaining);
  const noticeDays=start?Math.round((new Date(`${start}T12:00:00Z`).getTime()-new Date(`${w.today}T12:00:00Z`).getTime())/86400000):null;
  const shortNotice=noticeDays!==null&&noticeDays<15;
  const countDescription=preview.calendarDays===null?'Selecione a data de início e a data de fim.':plannedDays===null?
   `${plural(preview.calendarDays,'dia corrido','dias corridos')} no período. Os dias a descontar dependem da configuração anual.`:
   `${plural(plannedDays,'dia')} de férias a descontar. Duração do período: ${plural(preview.calendarDays,'dia corrido','dias corridos')}.${Object.keys(preview.byYear).length>1?` Por ano: ${Object.entries(preview.byYear).map(([year,days])=>`${year}: ${plural(days,'dia')}`).join(' · ')}.`:''}`;
  const selectDate=(value:string)=>{if(!start||end){setStart(value);setEnd('');}else if(value<start){setStart(value);setEnd('');}else{setEnd(value);}};
  const moveMonth=(delta:number)=>{const next=new Date(Date.UTC(year,month+delta,1,12));setYear(next.getUTCFullYear());setMonth(next.getUTCMonth());};
  const submit=(event:React.FormEvent<HTMLFormElement>)=>{event.preventDefault();if(!type||!start||!end||plannedDays===null||plannedDays===0||preview.error)return;const direct=(event.nativeEvent as SubmitEvent).submitter?.getAttribute('value')!=='draft';void save('/api/processes',{type_id:type.id,subject:'Pedido de férias',description,priority:'normal',channel:'platform',start_date:start,end_date:end,submit:direct},'POST');};
  return <form onSubmit={submit}>
   <div className="leave-request-summary"><article><CalendarDays size={22}/><strong>{account.entitlement}</strong><span>Direito em {accountYear}</span></article><article><CalendarDays size={22}/><strong>{account.used}</strong><span>Dias aprovados</span></article><article><Check size={22}/><strong>{account.remaining}</strong><span>Disponíveis em {accountYear}</span></article></div>
   <p className="leave-request-count-hint">Base anual automática: {DEFAULT_ANNUAL_LEAVE_ENTITLEMENT} dias úteis. O período segue as aprovações configuradas; o saldo só é descontado após a aprovação final. RH pode ajustar situações específicas.</p><div className="leave-request-layout">
    <section className="leave-request-calendar"><div className="leave-request-calendar-head"><button type="button" className="icon-button" onClick={()=>moveMonth(-1)} disabled={year===1900&&month===0} aria-label="Mês anterior"><ChevronLeft size={18}/></button><strong>{monthLabel}</strong><button type="button" className="icon-button" onClick={()=>moveMonth(1)} disabled={year===2200&&month===11} aria-label="Mês seguinte"><ChevronRight size={18}/></button></div><div className="leave-request-grid"><div>Seg</div><div>Ter</div><div>Qua</div><div>Qui</div><div>Sex</div><div>Sáb</div><div>Dom</div>{days.map(date=>{const key=dateKey(date),selected=Boolean(start&&end&&key>=start&&key<=end),starts=start===key,ends=end===key;return <button type="button" key={key} aria-label={key.split('-').reverse().join('/')} aria-pressed={Boolean(selected||starts||ends)} title={holidays.get(key)?.name} className={`leave-request-day${date.getUTCMonth()!==month?' outside':''}${selected?' selected':''}${starts?' selected-start':''}${ends?' selected-end':''}${holidays.has(key)?' holiday':''}`} onClick={()=>selectDate(key)} disabled={date.getUTCMonth()!==month}><span>{date.getUTCDate()}</span>{holidays.has(key)&&<small aria-hidden="true">●</small>}</button>;})}</div><p className="leave-calendar-scope">● Feriados nacionais e municipais da Praia, Santiago.</p><ul className="leave-month-holidays">{[...holidays.values()].filter(holiday=>holiday.date.startsWith(`${year}-${String(month+1).padStart(2,'0')}`)).map(holiday=><li key={holiday.date}><strong>{day(holiday.date)}</strong> · {holiday.name}</li>)}</ul></section>
    <section className="leave-request-fields"><label>Tipo de pedido<input value={type?.name||'Férias'} readOnly/></label><DateField name="start_date" label="Data início" value={start} onChange={value=>{setStart(value);if(value){setYear(Number(value.slice(0,4)));setMonth(Number(value.slice(5,7))-1);}if(end&&value>end)setEnd('')}} required/><DateField name="end_date" label="Data fim" value={end} onChange={value=>setEnd(value)} min={start||undefined} required/><label>Número de dias<input aria-label="Número de dias" value={plannedDays??preview.calendarDays??''} readOnly placeholder="Selecione o período"/></label>{shortNotice&&<div className="leave-overlap-banner" role="status" style={{marginBottom:0,fontSize:'12.5px'}}><AlertTriangle size={16}/><span><strong>Fora do prazo:</strong> antecedência de {noticeDays} dia(s) (regra: 15 dias antes). O RH pode rejeitar se não houver disponibilidade.</span></div>}<p className="leave-request-count-hint" role="status">{countDescription}</p>{preview.error&&<p className="leave-day-preview error" role="alert">{preview.error}</p>}{plannedDays===0&&<p className="hint">O período não contém dias de férias a descontar segundo a configuração atual.</p>}<label className="full">Observações<textarea aria-label="Observações" value={description} onChange={event=>setDescription(event.target.value)} rows={4} maxLength={6000} placeholder="Informação adicional para a chefia, se necessário."/></label>{exceedsBalance&&<p className="inline-error full" role="alert">O período excede o saldo atualmente disponível.</p>}<button type="submit" name="action" value="submit" className="button primary leave-request-save" disabled={busy||!type||!start||!end||plannedDays===null||plannedDays===0||Boolean(preview.error)}><Send size={16}/> Submeter para aprovação</button><button type="submit" name="action" value="draft" className="button secondary" disabled={busy||!type||!start||!end||plannedDays===null||plannedDays===0||Boolean(preview.error)}>Guardar rascunho</button></section>
   </div>
  </form>;
 }

function LeavePlanner({w,userId,openRequest,openProcess}:{w:ProcessWorkspace;userId:number;openRequest:()=>void;openProcess:(id:number)=>void}){
 const currentYear=Number(w.today.slice(0,4)),[year,setYear]=useState(currentYear),[department,setDepartment]=useState(''),[employee,setEmployee]=useState(String(userId)),[month,setMonth]=useState(Number(w.today.slice(5,7))-1),[mapMode,setMapMode]=useState<'table'|'timeline'>('timeline'),[map,setMap]=useState<LeaveMap|null>(null),[error,setError]=useState('');
 useEffect(()=>{let active=true;const query=new URLSearchParams({year:String(year)});if(department)query.set('department_id',department);api<LeaveMap>(`/api/processes/leave-map?${query}`).then(value=>{if(active){setMap(value);setError('');if(!value.people.some(person=>person.id===Number(employee))&&value.people.some(person=>person.id===userId))setEmployee(String(userId));}}).catch(reason=>{if(active)setError(reason.message);});return()=>{active=false;};},[year,department,userId,w]);
 const people=map?.people||[],periods=map?.periods||[],shown=periods.filter(item=>item.owner_id===Number(employee)),approvals=w.processes.filter(item=>item.group==='leave'&&item.can_act),ownRequests=w.processes.filter(item=>item.group==='leave'&&item.owner_id===userId),monthStart=new Date(Date.UTC(year,month,1,12)),firstWeekday=(monthStart.getUTCDay()+6)%7,daysInMonth=new Date(Date.UTC(year,month+1,0,12)).getUTCDate(),rowCount=Math.ceil((firstWeekday+daysInMonth)/7),days=Array.from({length:rowCount*7},(_,index)=>{const date=new Date(monthStart);date.setUTCDate(index-firstWeekday+1);return date;}),dateKey=(value:Date)=>value.toISOString().slice(0,10),rawMonthLabel=new Intl.DateTimeFormat('pt-PT',{month:'long',year:'numeric',timeZone:'UTC'}).format(monthStart),monthLabel=rawMonthLabel.charAt(0).toUpperCase()+rawMonthLabel.slice(1);
 const monthDays=Array.from({length:daysInMonth},(_,i)=>new Date(Date.UTC(year,month,i+1,12)));
 const monthHolidays=new Map(leaveHolidays(dateKey(monthDays[0]),dateKey(monthDays[monthDays.length-1]),w.holidays).map(h=>[h.date,h]));
 const holidays=new Map(leaveHolidays(dateKey(days[0]),dateKey(days[days.length-1]),w.holidays).map(holiday=>[holiday.date,holiday]));
 const moveMonth=(delta:number)=>{const next=new Date(Date.UTC(year,month+delta,1,12));if(next.getUTCFullYear()!==year)setYear(next.getUTCFullYear());setMonth(next.getUTCMonth());};
 const goToday=()=>{const now=new Date(w.today+'T12:00:00Z');setYear(now.getUTCFullYear());setMonth(now.getUTCMonth());};
 const deptName=(id:number|null)=>map?.departments.find(item=>item.id===id)?.name||'—';
 const overlapAlerts=monthDays.reduce((acc,d)=>{
  const k=dateKey(d);
  if(d.getUTCDay()===0||d.getUTCDay()===6||monthHolidays.has(k))return acc;
  const byDept=new Map<number,number>();
  for(const p of people){
   if(!p.department_id)continue;
   const has=periods.some(item=>item.owner_id===p.id&&item.status==='approved'&&item.start_date<=k&&item.end_date>=k);
   if(has)byDept.set(p.department_id,(byDept.get(p.department_id)||0)+1);
  }
  for(const [dId,cnt] of byDept.entries())if(cnt>=2)acc.push({date:k,dept:deptName(dId),count:cnt});
  return acc;
 },[] as {date:string;dept:string;count:number}[]);
 const exportMapCsv=()=>{
  const rows=[['Funcionário','Departamento','Períodos aprovados','Dias aprovados','Dias disponíveis']];
  for(const person of people){
   const pp=periods.filter(item=>item.owner_id===person.id&&item.status==='approved');
   const approvedDays=pp.reduce((t,i)=>t+i.days,0);
   const acc=person.id===userId?leaveAccountForYear(w.accounts,userId,year):w.accounts.find(i=>i.user_id===person.id&&i.year===year);
   rows.push([person.name,deptName(person.department_id),String(pp.length),String(approvedDays),acc?String(acc.remaining):'—']);
  }
  const csv=rows.map(r=>r.map(v=>`"${String(v).replaceAll('"','""')}"`).join(';')).join('\n');
  const blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8;'}),url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=`mapa-ferias-${year}.csv`;a.click();URL.revokeObjectURL(url);
 };
 const kpis=[
  {label:'Os meus pedidos',value:ownRequests.length,caption:'Submetidos por mim',tone:'blue',icon:<CalendarDays size={18}/>},
  {label:'Aprovados',value:ownRequests.filter(item=>item.status==='approved').length,caption:'Períodos confirmados',tone:'green',icon:<Check size={18}/>},
  {label:'A aguardar decisão',value:ownRequests.filter(item=>['submitted','analysis','clarification'].includes(item.status)).length,caption:'Em tramitação',tone:'amber',icon:<Clock size={18}/>},
  {label:'Na minha etapa',value:approvals.length,caption:'Pedidos para analisar',tone:'purple',icon:<ShieldCheck size={18}/>},
 ];
 return <div className="leave-planner">
  <div className="stock-stats process-stats leave-stats">{kpis.map(card=><article className={`panel stock-stat leave-kpi is-${card.tone}`} key={card.label}><div className="leave-kpi-top"><span>{card.label}</span><span className="leave-kpi-icon">{card.icon}</span></div><strong>{card.value}</strong><small>{card.caption}</small></article>)}</div>
  {[leaveAccountForYear(w.accounts,userId,year)].map(account=>{
   const pct=account.entitlement>0?Math.max(0,Math.min(100,Math.round((account.remaining/account.entitlement)*100))):0;
   const usedPct=account.entitlement>0?Math.max(0,Math.min(100,Math.round((account.used/account.entitlement)*100))):0;
   return <section className="panel leave-own-balance" key={`${account.user_id}:${account.year}`}>
    <div className="leave-balance-main">
     <span className="eyebrow">DIREITO ANUAL DE FÉRIAS</span>
     <h2>As minhas férias · {year}</h2>
     <p><strong>{account.remaining} dias</strong> disponíveis de {account.entitlement} anuais · {account.used} dias aprovados · {pct}% disponíveis.</p>
     <div className="leave-progress-track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Percentagem de dias disponíveis">
      <div className="leave-progress-used" style={{width:`${usedPct}%`}}/>
      <div className="leave-progress-free" style={{width:`${pct}%`}}/>
     </div>
    </div>
    <div className="leave-balance-actions"><button className="button primary" onClick={openRequest}><Plus size={17}/> Pedir férias</button><small>{account.reference}</small></div>
   </section>;
  })}
  {approvals.length>0&&<section className="panel leave-approval-queue"><div className="section-heading"><div><span className="eyebrow">A SUA ETAPA</span><h2>Pedidos a aprovar</h2></div><span className="process-flow-progress">{approvals.length} pendente{approvals.length===1?'':'s'}</span></div>{approvals.map(item=><button key={item.id} className="leave-period-row leave-approval-item" onClick={()=>openProcess(item.id)}><span><strong>{item.owner} · {item.subject}</strong><small>{item.start_date?`${day(item.start_date)} – ${day(item.end_date!)}`:'Período por indicar'} · {item.responsible_department||item.department||'Serviço por indicar'}</small></span><span className={`process-state ${item.status}`}>{processStates[item.status]}</span><span className="text-button">Analisar</span></button>)}</section>}
  <section className="panel leave-map-panel">
   <div className="section-heading" style={{flexWrap:'wrap',gap:'12px'}}>
    <div><span className="eyebrow">PLANEAMENTO ANUAL</span><h2>Mapa de férias</h2><p className="hint">{(map?.departments.length||0)>1?'Está a consultar todos os departamentos autorizados pelo seu perfil (chefia / Conselho Diretivo / RH).':'Consulte os períodos do seu serviço e acompanhe as suas próprias férias.'}</p></div>
    <div style={{display:'flex',alignItems:'center',gap:'8px',flexWrap:'wrap'}}>
     <div className="leave-view-switch" role="group" aria-label="Vista do mapa">
      <button type="button" className={mapMode==='timeline'?'active':''} onClick={()=>setMapMode('timeline')}><LayoutGrid size={15}/> Calendário</button>
      <button type="button" className={mapMode==='table'?'active':''} onClick={()=>setMapMode('table')}><List size={15}/> Tabela</button>
     </div>
     <button type="button" className="button secondary" style={{minHeight:'36px',padding:'6px 12px',fontSize:'13px'}} onClick={exportMapCsv} disabled={!people.length}><Download size={15}/> Exportar CSV</button>
    </div>
   </div>
   <div className="process-filters leave-filters"><label>Ano<select aria-label="Ano do mapa" value={year} onChange={event=>setYear(Number(event.target.value))}>{Array.from({length:7},(_,i)=>currentYear-2+i).map(value=><option key={value} value={value}>{value}</option>)}</select></label><label>Departamento<select aria-label="Departamento do mapa" value={department} onChange={event=>setDepartment(event.target.value)}><option value="">Todos os departamentos autorizados</option>{map?.departments.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label></div>
   {overlapAlerts.length>0&&<div className="leave-overlap-banner" role="status"><AlertTriangle size={16}/><span><strong>Sobreposição detetada em {monthLabel}:</strong> {overlapAlerts.length} dia(s) útil(eis) com 2 ou mais colaboradores de férias no mesmo departamento.</span></div>}
   {error&&<p role="alert" className="inline-error">{error}</p>}
   {mapMode==='timeline'&&people.length>0&&<div className="leave-team-timeline-wrap">
    <div className="leave-timeline-toolbar">
     <div className="calendar-navigation"><button type="button" className="button secondary leave-today-btn" onClick={goToday}>Hoje</button><button type="button" className="icon-button" onClick={()=>moveMonth(-1)} aria-label="Mês anterior"><ChevronLeft size={17}/></button><strong className="leave-month-title">{monthLabel}</strong><button type="button" className="icon-button" onClick={()=>moveMonth(1)} aria-label="Mês seguinte"><ChevronRight size={17}/></button></div>
     <div className="leave-calendar-legend" style={{marginTop:0}}><span><i className="approved"/>Aprovada</span><span><i className="pending"/>Em análise</span><span><i className="holiday"/>Feriado</span></div>
    </div>
    <div className="leave-team-scroll">
     <table className="leave-team-table">
      <thead><tr><th className="sticky-col">Colaborador</th>{monthDays.map(d=>{const k=dateKey(d),wk=d.getUTCDay()===0||d.getUTCDay()===6,hol=monthHolidays.has(k),wd=['D','S','T','Q','Q','S','S'][d.getUTCDay()];return <th key={k} title={monthHolidays.get(k)?.name||day(k)} className={`${wk?'is-weekend':''}${hol?' is-holiday':''}${k===w.today?' is-today':''}`}><span>{wd}</span><strong>{d.getUTCDate()}</strong></th>;})}</tr></thead>
      <tbody>{people.map(person=>{const pp=periods.filter(item=>item.owner_id===person.id&&item.status==='approved'),appDays=pp.reduce((t,i)=>t+i.days,0),acc=person.id===userId?leaveAccountForYear(w.accounts,userId,year):w.accounts.find(i=>i.user_id===person.id&&i.year===year),rem=acc?acc.remaining:Math.max(0,DEFAULT_ANNUAL_LEAVE_ENTITLEMENT-appDays);return <tr key={person.id}>
       <td className="sticky-col"><button type="button" className="leave-person-btn" onClick={()=>setEmployee(String(person.id))}><strong>{person.name}</strong><small>{deptName(person.department_id)} · {rem}d disp.</small></button></td>
       {monthDays.map(d=>{const k=dateKey(d),wk=d.getUTCDay()===0||d.getUTCDay()===6,hol=monthHolidays.has(k),match=!wk&&!hol?periods.find(item=>item.owner_id===person.id&&item.start_date<=k&&item.end_date>=k):undefined;return <td key={k} className={`${wk?'is-weekend':''}${hol?' is-holiday':''}${k===w.today?' is-today':''}`} title={match?`${person.name} · ${processStates[match.status]} (${day(match.start_date)} a ${day(match.end_date)})`:monthHolidays.get(k)?.name||''}>{match&&<span className={`leave-cell-pill is-${match.status}`}/>}</td>;})}
      </tr>;})}</tbody>
     </table>
    </div>
    {!periods.some(item=>item.start_date<=dateKey(monthDays[monthDays.length-1])&&item.end_date>=dateKey(monthDays[0]))&&<p className="hint" style={{margin:'8px 0 0',fontSize:'12px'}}>Sem férias registadas em {monthLabel}. Use as setas para navegar entre meses.</p>}
   </div>}
   {mapMode==='table'&&<div className="leave-map-table-wrap"><table className="leave-map-table"><thead><tr><th>Funcionário</th><th>Departamento</th><th>Períodos aprovados</th><th>Dias aprovados</th><th>Dias disponíveis</th><th>Calendário</th></tr></thead><tbody>{people.map(person=>{const personPeriods=periods.filter(item=>item.owner_id===person.id&&item.status==='approved'),count=personPeriods.length,approvedDays=personPeriods.reduce((total,item)=>total+item.days,0),account=person.id===userId?leaveAccountForYear(w.accounts,userId,year):w.accounts.find(item=>item.user_id===person.id&&item.year===year),remaining=account?account.remaining:Math.max(0,DEFAULT_ANNUAL_LEAVE_ENTITLEMENT-approvedDays);return <tr key={person.id}><td><strong>{person.name}</strong>{person.id===userId&&<small>As minhas férias</small>}</td><td>{deptName(person.department_id)}</td><td><span className={count>0?'num-positive':'num-zero'}>{count}</span></td><td><span className={approvedDays>0?'num-positive':'num-zero'}>{approvedDays}</span></td><td><span className={remaining>0?'num-positive':'num-zero'}>{remaining} dias</span></td><td><button className="text-button" onClick={()=>setEmployee(String(person.id))} aria-label={`Ver calendário de ${person.name}`}><CalendarDays size={17}/> Ver calendário</button></td></tr>;})}</tbody></table></div>}
   {!people.length&&!error&&<Empty title="Sem colaboradores para apresentar" text="Não há pessoas no departamento selecionado ou no seu âmbito de consulta."/>}
  </section>
  <section className="panel leave-calendar-panel"><div className="leave-calendar-heading"><div><span className="eyebrow">CALENDÁRIO INDIVIDUAL</span><h2>{people.find(person=>person.id===Number(employee))?.name||'As minhas férias'}</h2></div><div className="calendar-navigation"><button type="button" className="button secondary leave-today-btn" onClick={goToday}>Hoje</button><button className="icon-button" onClick={()=>moveMonth(-1)} aria-label="Mês anterior"><ChevronLeft size={18}/></button><strong className="leave-month-title">{monthLabel}</strong><button className="icon-button" onClick={()=>moveMonth(1)} aria-label="Mês seguinte"><ChevronRight size={18}/></button></div></div>
   <div className="leave-calendar-grid" role="grid" aria-label={`Calendário de férias de ${monthLabel}`}>{['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'].map((label,i)=><div className={`leave-calendar-weekday${i>=5?' is-weekend':''}`} key={label}>{label}</div>)}{days.map((date,idx)=>{const key=dateKey(date),isWeekend=idx%7>=5,isHoliday=holidays.has(key),events=isWeekend||isHoliday?[]:shown.filter(item=>item.start_date<=key&&item.end_date>=key);return <div key={key} role="gridcell" aria-label={`${day(key)}${isHoliday?` · ${holidays.get(key)!.name}`:''}`} title={holidays.get(key)?.name} className={`leave-calendar-day${date.getUTCMonth()!==month?' outside':''}${isWeekend?' is-weekend':''}${key===w.today?' today-cell':''}${isHoliday?' holiday':''}`}><span>{date.getUTCDate()}</span>{isHoliday&&<small className="leave-calendar-holiday">{holidays.get(key)!.name}</small>}{events.map(item=>item.owner_id===userId?<button key={item.id} className={`leave-calendar-event ${item.status}`} title={`${item.employee} · ${day(item.start_date)} a ${day(item.end_date)}`} onClick={()=>openProcess(item.id)}>{item.subject}</button>:<span key={item.id} className={`leave-calendar-event ${item.status}`} title={`Férias aprovadas · ${day(item.start_date)} a ${day(item.end_date)}`}>Férias aprovadas</span>)}</div>;})}</div>
   <div className="leave-calendar-legend"><span><i className="holiday"/>Feriado / data institucional</span><span><i className="approved"/>Férias aprovadas</span><span><i className="pending"/>Pedido em análise</span></div>
   <div className="leave-calendar-periods"><h3>Períodos do ano</h3>{shown.length?shown.map(item=><article key={item.id} className="leave-period-row"><span><strong>{day(item.start_date)} – {day(item.end_date)}</strong><small>{item.owner_id===userId?item.subject:'Férias'}</small></span><span className={`process-state ${item.status}`}>{processStates[item.status]}</span>{item.owner_id===userId&&<button className="text-button" onClick={()=>openProcess(item.id)}>Abrir pedido</button>}</article>):<Empty title="Sem períodos neste ano" text="Os períodos submetidos por si ou aprovados no seu serviço aparecerão aqui."/>}</div>
  </section>
  <section className="panel"><HolidayCalendar w={w} initialYear={year}/></section>
 </div>;
}

export function ProcessesArea({state,initialGroup='all'}:{state:State;initialGroup?:string}){
 const absenceArea=initialGroup==='absence',leaveArea=initialGroup==='leave';
 const storageViewKey=`sigi-processes-view:${initialGroup}`;
 const [w,setW]=useState<ProcessWorkspace|null>(null),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[detail,setDetail]=useState<ProcessDetail|null>(null),[previewPdf,setPreviewPdf]=useState<{title:string;url:string}|null>(null),[modal,setModal]=useState<'config'|'create'|'leave-request'|'edit'|'types'|'grants'|'hr'|'retention'|null>(null),[editingType,setEditingType]=useState<ProcessType|undefined>(),[policies,setPolicies]=useState<any[]>([]),[search,setSearch]=useState(''),[status,setStatus]=useState(''),[group,setGroup]=useState(initialGroup),[typeFilter,setTypeFilter]=useState(''),[department,setDepartment]=useState(''),[owner,setOwner]=useState(''),[priority,setPriority]=useState(''),[from,setFrom]=useState(''),[until,setUntil]=useState(''),[absStart,setAbsStart]=useState(''),[absEnd,setAbsEnd]=useState(''),[sortBy,setSortBy]=useState<'created_at'|'code'|'owner'|'status'>('created_at'),[sortDir,setSortDir]=useState<'asc'|'desc'>('desc'),[view,setView]=useState<CollectionView>(()=>{try{return (localStorage.getItem(storageViewKey)==='list'?'list':'cards');}catch{return 'cards';}}),[page,setPage]=useState(1),[size,setSize]=useState(10),[action,setAction]=useState('advance');
 const setViewPersisted=(v:CollectionView)=>{setView(v);try{localStorage.setItem(storageViewKey,v);}catch{/* ignore */}};
 const toggleSort=(col:'created_at'|'code'|'owner'|'status')=>{if(sortBy===col)setSortDir(d=>d==='asc'?'desc':'asc');else{setSortBy(col);setSortDir(col==='created_at'?'desc':'asc');}setPage(1);};
 const openRetention=async()=>{setError('');setDetail(null);setModal('retention');try{const res=await api<{policies:any[]}>('/api/processes/retention-policies');setPolicies(res.policies);}catch(e){setError((e as Error).message);}};
 const load=async()=>setW(await api<ProcessWorkspace>('/api/processes/workspace'));
 useEffect(()=>{let live=true;api<ProcessWorkspace>('/api/processes/workspace').then(v=>{if(live)setW(v);}).catch(e=>{if(live)setError(e.message);});return()=>{live=false;};},[state]);
 const openDetail=async(id:number)=>{setError('');try{const d=await api<ProcessDetail>(`/api/processes/${id}`);setDetail(d);setAction(d.process.can_act?'advance':d.process.can_archive?'archive':d.process.can_purge?'purge':'cancel');}catch(e){setError((e as Error).message);}};
 const save:Save=async(url,body,method,keepOpen=false)=>{if(busy)return false;setBusy(true);setError('');try{const result=await api<{message:string;id?:number}>(url,body,method);setMessage(result.message);await load();if(detail)await openDetail(detail.process.id);else if(url==='/api/processes'&&result.id&&(body as {submit?:boolean})?.submit)await openDetail(result.id);if(!keepOpen)setModal(null);return true;}catch(e){setError((e as Error).message);return false;}finally{setBusy(false);}};
 if(!w)return error?<p role="alert" className="inline-error">{error}</p>:<PageSkeleton/>;
 const scopedProcesses=initialGroup==='all'?w.processes:w.processes.filter(p=>p.group===initialGroup);
 const filtered=scopedProcesses
  .filter(p=>(group==='all'||p.group===group)&&(!status||p.status===status)&&(!typeFilter||p.type_id===Number(typeFilter))&&(!department||p.department_id===Number(department)||p.responsible_department_id===Number(department))&&(!owner||p.owner_id===Number(owner))&&(!priority||p.priority===priority)&&(!from||localDate(new Date(p.created_at))>=from)&&(!until||localDate(new Date(p.created_at))<=until)&&(!absStart||(p.start_date&&p.start_date>=absStart))&&(!absEnd||(p.end_date&&p.end_date<=absEnd))&&`${p.code} ${p.subject} ${p.owner} ${p.type}`.toLocaleLowerCase('pt').includes(search.toLocaleLowerCase('pt')))
  .sort((a,b)=>{
   const va=sortBy==='created_at'?String(a.created_at):sortBy==='code'?a.code:sortBy==='owner'?a.owner:a.status;
   const vb=sortBy==='created_at'?String(b.created_at):sortBy==='code'?b.code:sortBy==='owner'?b.owner:b.status;
   return va.localeCompare(vb,'pt')*(sortDir==='asc'?1:-1);
  });
 const data=paginateItems(filtered,page,size),p=detail?.process;
 const ownCount=scopedProcesses.filter(p=>p.owner_id===state.user?.id).length;
 const metrics=[
  {label:'Total no âmbito',items:scopedProcesses,filter:'',caption:`${ownCount} ${ownCount===1?'criado por si':'criados por si'}`,tone:'blue',icon:<FileText size={18}/>},
  {label:'Pendentes de análise',items:scopedProcesses.filter(p=>['submitted','analysis'].includes(p.status)),filter:'submitted',caption:'Em análise ou submetidos',tone:'amber',icon:<Clock size={18}/>},
  {label:'Devolvidos / esclarecimentos',items:scopedProcesses.filter(p=>['returned','clarification'].includes(p.status)),filter:'returned',caption:'A aguardar resposta',tone:'purple',icon:<AlertTriangle size={18}/>},
  {label:'Concluídos / arquivados',items:scopedProcesses.filter(p=>['approved','archived'].includes(p.status)),filter:'approved',caption:'Encerrados no âmbito',tone:'green',icon:<Check size={18}/>},
 ];
 const filterCount=[search.trim(),status,group!==initialGroup,typeFilter,department,owner,priority,from,until,absStart,absEnd].filter(Boolean).length;
 const clearFilters=()=>{setSearch('');setStatus('');setGroup(initialGroup);setTypeFilter('');setDepartment('');setOwner('');setPriority('');setFrom('');setUntil('');setAbsStart('');setAbsEnd('');setPage(1);};
 return <div className="processes-area">
  {message&&<p className="task-success" role="status">{message}</p>}{error&&!modal&&!detail&&<p role="alert" className="inline-error">{error}</p>}
  <div className="process-toolbar" style={{flexWrap:'wrap',alignItems:'center'}}>
   {!leaveArea&&<button className="button primary" onClick={()=>{setError('');setDetail(null);setModal('create');}}><Plus size={17}/> {absenceArea?'Comunicar ausência':'Novo processo'}</button>}
   {leaveArea&&w.can_hr&&<><button className="button secondary" onClick={()=>{setDetail(null);setModal('hr');}}><CalendarDays size={17}/> Validar direitos e feriados</button><a className="button secondary" href="/api/processes/export/leave"><Download size={17}/> Mapa de férias CSV</a></>}
   {w.technical_admin&&<button type="button" className="button secondary" onClick={()=>{setDetail(null);setError('');setModal('config');}}><Settings size={17}/> Configuração</button>}
  </div>
  {leaveArea?<LeavePlanner w={w} userId={state.user!.id} openRequest={()=>{setError('');setDetail(null);setModal('leave-request');}} openProcess={id=>void openDetail(id)}/>:<>
  <div className="stock-stats process-stats">{metrics.map(m=><button className={`panel stock-stat leave-kpi is-${m.tone}`} style={{textAlign:'left',cursor:'pointer'}} key={m.label} onClick={()=>{setStatus(m.filter);setGroup('all');setPage(1);}}><div className="leave-kpi-top"><span>{m.label}</span><span className="leave-kpi-icon">{m.icon}</span></div><strong>{m.items.length}</strong><small>{m.caption}</small></button>)}</div>
  {leaveArea&&w.accounts.length>0&&<section className="panel"><h2>Saldos de férias</h2><div className="process-account-list">{w.accounts.map(a=><article key={`${a.user_id}:${a.year}`}><strong>{a.user} · {a.year}</strong><p>{a.remaining} dias disponíveis · {a.used} aprovados · direito anual: {a.entitlement}</p><small>{a.reference}</small></article>)}</div></section>}
  <section className="panel"><div className="section-heading"><h2>{absenceArea?'Ausências a acompanhar':'Processos a acompanhar'}</h2><span className="hint">{absenceArea?'Consulte o estado dos seus pedidos e os que estão no seu âmbito de atuação.':'Apenas registos a que tem acesso'}</span></div>
   <div className="process-filters"><label>Pesquisar protocolo ou assunto<input type="search" placeholder="Número, assunto ou requerente" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/></label>{initialGroup==='all'&&<label>Área<select value={group} onChange={e=>{setGroup(e.target.value);setPage(1);}}><option value="all">Todas</option>{Object.entries(processGroups).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>}<label>Estado<select value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}}><option value="">Todos</option>{Object.entries(processStates).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label></div><FilterPanel description="Combine tipo, serviço, responsável, datas de submissão e período da ausência." activeCount={filterCount} onClear={clearFilters}><div className="process-filters"><label>Tipo<select value={typeFilter} onChange={e=>{setTypeFilter(e.target.value);setPage(1);}}><option value="">Todos</option>{w.types.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label><label>Serviço<select value={department} onChange={e=>{setDepartment(e.target.value);setPage(1);}}><option value="">Todos</option>{w.departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label><label>Requerente<select value={owner} onChange={e=>{setOwner(e.target.value);setPage(1);}}><option value="">Todos</option>{[...new Map(w.processes.map(p=>[p.owner_id,p.owner])).entries()].map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label><label>Prioridade<select value={priority} onChange={e=>{setPriority(e.target.value);setPage(1);}}><option value="">Todas</option><option value="low">Baixa</option><option value="normal">Normal</option><option value="high">Alta</option><option value="urgent">Urgente</option></select></label><DateField name="from" label="Submissão desde" value={from} onChange={v=>{setFrom(v);setPage(1);}}/><DateField name="until" label="Submissão até" value={until} onChange={v=>{setUntil(v);setPage(1);}}/><DateField name="absStart" label="Início ausência ≥" value={absStart} onChange={v=>{setAbsStart(v);setPage(1);}}/><DateField name="absEnd" label="Fim ausência ≤" value={absEnd} onChange={v=>{setAbsEnd(v);setPage(1);}}/></div></FilterPanel>
   <div style={{display:'flex',justifyContent:'flex-end',margin:'12px 0'}}>
    <ViewSwitcher view={view==='list'?'table':'cards'} onChange={v=>setViewPersisted(v==='table'?'list':'cards')}/>
   </div>
   {view==='cards'?<div className="process-grid process-grid-compact">{data.items.map(p=><button className={`process-card process-card-compact is-${p.status}`} key={p.id} onClick={()=>void openDetail(p.id)}>
    <div className="process-card-head"><span className="stock-code">{p.code}</span><span className={`process-state ${p.status}`}>{processStates[p.status]}</span></div>
    <h3 className="table-clamp-2">{p.subject}</h3>
    <div className="process-card-meta">
     <span className="process-meta-line"><UserRound size={12}/> {p.owner} · {p.type}</span>
     <span className="process-meta-line"><Building2 size={12}/> <span className="table-clamp-1">{p.responsible_department||p.department||'Serviço por indicar'}</span></span>
     {p.start_date&&<span className="process-meta-line is-period"><CalendarDays size={12}/> {day(p.start_date)} – {day(p.end_date!)}</span>}
    </div>
    <div className="process-card-footer">
     <small>{p.due_date?`Prazo: ${day(p.due_date)}`:`Registo: ${day(p.created_at)}`}</small>
     <span className={`process-card-cta${p.can_act?' is-action':''}`}>{p.can_act?'Etapa a seu cargo →':'Abrir →'}</span>
    </div>
   </button>)}</div>:<div className="table-scroll-responsive">
    <table className="data-table data-table-compact">
     <thead><tr>
      <th><button type="button" className="sort-btn" onClick={()=>toggleSort('code')}>Protocolo <ArrowUpDown size={11}/></button></th>
      <th>Assunto</th>
      <th><button type="button" className="sort-btn" onClick={()=>toggleSort('owner')}>Requerente <ArrowUpDown size={11}/></button></th>
      <th>Tipo</th>
      <th>Departamento</th>
      <th>Período</th>
      <th><button type="button" className="sort-btn" onClick={()=>toggleSort('created_at')}>Submissão <ArrowUpDown size={11}/></button></th>
      <th><button type="button" className="sort-btn" onClick={()=>toggleSort('status')}>Estado <ArrowUpDown size={11}/></button></th>
      <th className="sticky-actions" style={{textAlign:'right'}}>Ações</th>
     </tr></thead>
     <tbody>{data.items.map(p=><tr key={p.id}>
      <td style={{whiteSpace:'nowrap'}}><span className="stock-code">{p.code}</span></td>
      <td style={{whiteSpace:'normal',maxWidth:'220px'}}><strong className="table-clamp-2">{p.subject}</strong></td>
      <td style={{whiteSpace:'normal',maxWidth:'150px'}}>{p.owner}</td>
      <td style={{whiteSpace:'normal',maxWidth:'130px'}}>{p.type}</td>
      <td style={{whiteSpace:'normal',maxWidth:'170px'}} title={p.responsible_department||p.department||undefined}>{p.responsible_department||p.department||'—'}</td>
      <td style={{whiteSpace:'nowrap'}}>{p.start_date?`${day(p.start_date)} – ${day(p.end_date!)}`:'—'}</td>
      <td style={{whiteSpace:'nowrap'}}>{day(p.created_at)}</td>
      <td style={{whiteSpace:'nowrap'}}><span className={`process-state ${p.status}`}>{processStates[p.status]}</span></td>
      <td className="sticky-actions" style={{textAlign:'right'}}><ActionIconButton variant="view" label={`Abrir ${p.code}`} onClick={()=>void openDetail(p.id)}/></td>
     </tr>)}</tbody>
    </table>
   </div>}
   {!data.items.length&&<Empty title={absenceArea?'Ainda não há ausências para apresentar':'Sem processos para estes filtros'} text={absenceArea?'Os pedidos submetidos por si ou encaminhados para o seu âmbito aparecerão aqui.':'Crie um rascunho ou ajuste os filtros para consultar os seus processos.'}/>}
   {data.total>0&&<PaginationBar {...data} sizes={[10,20,50,100]} label="processos" singularLabel="processo" onPageChange={setPage} onPageSizeChange={v=>{setSize(v);setPage(1);}}/>}
  </section>
  </>}
  {modal&&<Dialog size={modal==='leave-request'||modal==='config'?'lg':'md'} title={modal==='config'?'Central de Configuração':modal==='leave-request'?'Novo pedido de férias':modal==='create'?absenceArea?'Novo pedido de ausência':leaveArea?'Pedido de férias':'Novo processo':modal==='edit'?'Editar processo':modal==='types'?'Tipos e fluxos':modal==='hr'?'Validação de férias':modal==='retention'?'Política de retenção documental (SP-06.06)':'Funções e acessos'} module={absenceArea?'Ausências e documentação':leaveArea?'Gestão de Férias':'Expediente e Processos'} busy={busy} error={error} onClose={()=>setModal(null)}>
   {modal==='config'&&<div className="stack">
    <section className="hr-section">
     <legend><FileText size={15}/> A. Tipos de ausência e processos</legend>
     <div className="hr-grid-3" style={{gridTemplateColumns:'repeat(2,minmax(0,1fr))'}}>
      <button type="button" className="hr-record-card" style={{textAlign:'left',cursor:'pointer'}} onClick={()=>{setEditingType(undefined);setModal('types');}}>
       <div><strong>Tipos e fluxos de aprovação</strong><div className="muted" style={{fontSize:'12px'}}>Gerir tipos de ausência/processo, categorias, etapas e responsáveis.</div></div>
       <Settings size={18} color="#123E55"/>
      </button>
      <div className="hr-record-card">
       <div><strong>Estados e sigilo documental</strong><div className="muted" style={{fontSize:'12px'}}>Rascunho, Submetido, Em análise, Esclarecimentos, Aprovado, Rejeitado e Arquivado.</div></div>
       <ShieldCheck size={18} color="#123E55"/>
      </div>
     </div>
    </section>
    <section className="hr-section">
     <legend><ShieldCheck size={15}/> B. Administração e segurança</legend>
     <div className="hr-grid-3">
      <button type="button" className="hr-record-card" style={{textAlign:'left',cursor:'pointer'}} onClick={()=>setModal('grants')}>
       <div><strong>Funções e acessos</strong><div className="muted" style={{fontSize:'12px'}}>Perfis, aprovadores, RH, Direção e acessos médicos.</div></div>
       <ShieldCheck size={18} color="#123E55"/>
      </button>
      <button type="button" className="hr-record-card" style={{textAlign:'left',cursor:'pointer'}} onClick={()=>void openRetention()}>
       <div><strong>Retenção documental</strong><div className="muted" style={{fontSize:'12px'}}>Prazos de conservação e base legal por classe.</div></div>
       <FileText size={18} color="#123E55"/>
      </button>
      <a href="/auditoria" className="hr-record-card" style={{textAlign:'left',textDecoration:'none',color:'inherit'}}>
       <div><strong>Histórico e auditoria</strong><div className="muted" style={{fontSize:'12px'}}>Consultar registo de alterações e acessos.</div></div>
       <Clock size={18} color="#123E55"/>
      </a>
     </div>
    </section>
    <section className="hr-section">
     <legend><CalendarDays size={15}/> C. Regras de funcionamento</legend>
     <div className="hr-grid-3" style={{gridTemplateColumns:'repeat(2,minmax(0,1fr))'}}>
      <button type="button" className="hr-record-card" style={{textAlign:'left',cursor:'pointer'}} onClick={()=>setModal('hr')}>
       <div><strong>Direitos, feriados e cálculo de dias</strong><div className="muted" style={{fontSize:'12px'}}>Configurar dias úteis/corridos, saldos anuais e feriados de Cabo Verde.</div></div>
       <CalendarDays size={18} color="#123E55"/>
      </button>
      <div className="hr-record-card">
       <div><strong>Sobreposição, alertas e prazos</strong><div className="muted" style={{fontSize:'12px'}}>Antecedência recomendada: 15 dias (férias). Deteção automática de períodos sobrepostos ativa.</div></div>
       <AlertTriangle size={18} color="#8A4B00"/>
      </div>
     </div>
    </section>
   </div>}
   {modal==='leave-request'&&<LeaveRequestForm w={w} userId={state.user!.id} save={save} busy={busy}/>}
   {['create','edit'].includes(modal)&&<ProcessForm w={w} current={modal==='edit'?p:undefined} initialGroup={initialGroup} userId={state.user!.id} save={save} busy={busy}/>}
   {modal==='types'&&<><label>Pedido existente<select value={editingType?.id||''} onChange={e=>setEditingType(w.types.find(t=>t.id===Number(e.target.value)))}><option value="">Criar novo tipo</option>{w.types.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label><TypeForm key={editingType?.id||'new'} initial={editingType} w={w} save={save} busy={busy}/></>}
   {modal==='hr'&&<HRForm w={w} save={save} busy={busy}/>}
   {modal==='grants'&&<ProcessGrants workspace={w} save={(url,body,method)=>save(url,body,method,true)} busy={busy} onReset={()=>setError('')}/>}
   {modal==='retention'&&<div className="stack"><p className="hint">Prazos propostos por classe documental para validação institucional. Clique em Guardar para ajustar durante a apresentação.</p>{policies.map((pol:any)=><form key={pol.id} className="form-grid" onSubmit={async e=>{e.preventDefault();const f=e.currentTarget;if(await save(`/api/processes/retention-policies/${pol.id}`,{retention_years:Number(field(f,'retention_years')),legal_basis:field(f,'legal_basis'),notes:field(f,'notes')},'PUT',true)){const res=await api<{policies:any[]}>('/api/processes/retention-policies');setPolicies(res.policies);}}}>
    <strong className="full">{pol.process_type_name||'Regra geral'} · Classificação: {pol.classification}</strong>
    <label>Anos de retenção<input name="retention_years" type="number" min={1} max={100} defaultValue={pol.retention_years} required/></label>
    <label>Base legal / regulatória<input name="legal_basis" minLength={3} maxLength={500} defaultValue={pol.legal_basis} required/></label>
    <label className="full">Notas<input name="notes" maxLength={1000} defaultValue={pol.notes}/></label>
    <button className="button secondary" disabled={busy}>Guardar prazo</button>
   </form>)}</div>}
  </Dialog>}
  {detail&&p&&!modal&&<Dialog size="lg" title={p.code} module={p.group==='absence'?'Ausências e documentação':p.group==='leave'?'Gestão de Férias':'Expediente e Processos'} busy={busy} error={error} onClose={()=>setDetail(null)}><div className="stack process-detail"><span className={`process-state ${p.status}`}>{processStates[p.status]}</span><h3>{p.subject}</h3><p>{p.type} · {p.applicant_name} · {p.department||'Sem serviço'}</p><p>Entrada: {dateTime(p.created_at)} · Canal: {processChannels[p.channel as keyof typeof processChannels]}</p>{p.start_date&&<p>Período: {day(p.start_date)} a {day(p.end_date!)}{p.group==='leave'?` · Dias por ano: ${Object.entries(p.leave_days).map(([y,n])=>`${y}: ${n}`).join(', ')}`:(()=>{const hs=new Set(leaveHolidays(p.start_date,p.end_date!,w.holidays).map(h=>h.date));let cal=0,wk=0;const c=new Date(`${p.start_date}T12:00:00Z`),l=new Date(`${p.end_date!}T12:00:00Z`);while(c<=l){cal++;const k=c.toISOString().slice(0,10),wd=c.getUTCDay();if(wd>=1&&wd<=5&&!hs.has(k))wk++;c.setUTCDate(c.getUTCDate()+1);}return ` · ${plural(wk,'dia útil','dias úteis')} (${plural(cal,'dia corrido','dias corridos')})`;})()}</p>}<p>Situação documental: {{pending:'Por entregar',received:'Recebida',checked:'Conferida',incomplete:'Incompleta',registered:'Registada administrativamente'}[p.document_status]}</p>{p.can_private_content?<p className="process-description">{p.description||'Sem observações.'}</p>:<p className="hint">O conteúdo e os documentos reservados exigem autorização expressa.</p>}
   <section className="process-flow-panel" aria-label="Tramitação do processo"><div className="process-flow-heading"><div><span className="eyebrow">ACOMPANHAMENTO</span><h3>Etapas do processo</h3></div><span className="process-flow-progress">{isClosed(p.status)?(p.status==='approved'||p.status==='archived'?'Fluxo concluído':processStates[p.status]):`Etapa ${Math.min(p.step+1,p.workflow_snapshot.length)} de ${p.workflow_snapshot.length}`}</span></div><ol className="process-flow">{p.workflow_snapshot.map((s,i)=>{const done=i<p.step||p.status==='approved'||p.status==='archived',current=i===p.step&&!isClosed(p.status),rejected=i===p.step&&p.status==='rejected',departmentId=s.department_id??p.responsible_department_id??p.department_id,department=w.departments.find(d=>d.id===departmentId)?.name;return <li key={`${i}:${s.label}`} className={`process-flow-step${done?' done':''}${current?' current':''}${rejected?' rejected':''}`} aria-current={current||rejected?'step':undefined}><span className="process-flow-marker">{done?<Check size={16}/>:i+1}</span><div className="process-flow-copy"><strong>{s.label}</strong><span>{processRoles[s.role]}</span>{department&&<small>{department}</small>}</div><span className="process-flow-state">{done?'Concluída':rejected?'Indeferida':current?'Em curso':'Por iniciar'}</span></li>;})}</ol></section>
   {p.can_edit&&<div className="process-toolbar"><button className="button secondary" onClick={()=>setModal('edit')}>Editar rascunho</button><button className="button primary" disabled={busy} onClick={()=>void save(`/api/processes/${p.id}/submit`,{version:p.version})}><Send size={16}/> {p.status==='draft'?'Submeter':'Reenviar após correção'}</button></div>}
   <h3>Documentos privados</h3>{detail.documents.map(d=><div key={d.id} className="process-document">{d.can_download?<div style={{display:'flex',alignItems:'center',gap:'10px',flexWrap:'wrap'}}><button type="button" className="text-button" onClick={()=>setPreviewPdf({title:`${d.original_name} · v${d.version}`,url:`/api/processes/documents/${d.id}`})}><Eye size={15}/> {d.original_name} · v{d.version}</button><a className="text-button" href={`/api/processes/documents/${d.id}`} download title="Descarregar"><Download size={14}/></a></div>:<span>{d.original_name}</span>}</div>)}
   {p.can_upload_documents&&!isClosed(p.status)&&(p.can_edit||p.can_act)&&<form className="stack" onSubmit={async e=>{e.preventDefault();const f=e.currentTarget,file=(f.elements.namedItem('file') as HTMLInputElement).files?.[0];if(!file)return;const fd=new FormData();fd.append('file',file);const q=new URLSearchParams({medical:new FormData(f).has('medical')?'true':'false'}),replaces=field(f,'replaces');if(replaces)q.set('replaces_id',replaces);await save(`/api/processes/${p.id}/documents?${q}`,fd);}}><label>PDF, Word, Excel ou imagem (até 8 MB)<input name="file" type="file" accept=".pdf,.docx,.xlsx,.png,.jpg,.jpeg" required/></label><label>Versão de documento anterior (opcional)<select name="replaces"><option value="">Novo documento</option>{detail.documents.filter(d=>d.can_download).map(d=><option key={d.id} value={d.id}>{d.original_name} · v{d.version}</option>)}</select></label><label className="checkbox-label"><input type="checkbox" name="medical" defaultChecked={p.confidentiality==='medical'}/> Contém informação médica reservada</label><button className="button secondary" disabled={busy}><Upload size={16}/> Anexar em armazenamento privado</button></form>}
   <div style={{display:'flex',gap:'8px',flexWrap:'wrap'}}><button type="button" className="button secondary" onClick={()=>setPreviewPdf({title:`Processo · ${p.code}`,url:`/api/processes/${p.id}/pdf`})}><Eye size={16}/> Ver PDF</button><a className="button secondary" href={`/api/processes/${p.id}/pdf`}><Download size={16}/> Descarregar PDF</a></div>
   {p.group==='leave'&&p.start_date&&(()=>{const nd=Math.round((new Date(`${p.start_date}T12:00:00Z`).getTime()-new Date(`${p.created_at.slice(0,10)}T12:00:00Z`).getTime())/86400000);return nd<15?<div className="leave-overlap-banner" role="status" style={{marginBottom:0}}><AlertTriangle size={16}/><span><strong>Fora do prazo:</strong> pedido submetido com {nd} dia(s) de antecedência (recomendado: mínimo 15 dias antes). O RH pode indeferir ou devolver.</span></div>:<p className="hint" style={{color:'#166534',margin:0}}>Antecedência cumprida: {nd} dias antes do início das férias.</p>;})()}
   {(p.can_act||p.can_archive||p.can_purge||p.owner_id===state.user?.id&&!isClosed(p.status))&&<form className="stack" onSubmit={e=>{e.preventDefault();const f=e.currentTarget;void save(`/api/processes/${p.id}/action`,{version:p.version,action,note:field(f,'note'),department_id:Number(field(f,'department_id'))||undefined,document_status:field(f,'document_status')||undefined});}}><h3>Operação administrativa</h3><label>Operação<select value={action} onChange={e=>setAction(e.target.value)}>{p.can_act&&['advance','return','reject','clarify','opinion','dispatch','forward','document_status'].map(key=><option key={key} value={key}>{{advance:'Validar e encaminhar / concluir',return:'Devolver para correção',reject:'Indeferir',clarify:'Pedir esclarecimento',opinion:'Emitir parecer',dispatch:'Registar despacho',forward:'Encaminhar para serviço',document_status:'Atualizar situação documental'}[key]}</option>)}{p.owner_id===state.user?.id&&!isClosed(p.status)&&<option value="cancel">Cancelar pedido</option>}{p.can_archive&&<option value="archive">Arquivar processo</option>}{p.can_purge&&<option value="purge">Eliminar conteúdo após retenção</option>}</select></label>{action==='forward'&&<label>Serviço de destino<select name="department_id" required><option value="">Selecionar</option>{w.departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>}{action==='document_status'&&<label>Situação documental<select name="document_status"><option value="received">Recebida</option><option value="checked">Conferida</option><option value="incomplete">Incompleta</option><option value="registered">Registada administrativamente</option></select></label>}{action==='reject'&&p.group==='leave'&&<div style={{display:'flex',flexWrap:'wrap',gap:'6px'}}>{['Fora do prazo (menos de 15 dias de antecedência).','Sem disponibilidade no departamento / sobreposição de férias.','Necessidade de serviço.','Saldo insuficiente.'].map(reason=><button type="button" key={reason} className="button secondary" style={{minHeight:'30px',padding:'4px 10px',fontSize:'12px'}} onClick={e=>{const ta=e.currentTarget.form?.elements.namedItem('note') as HTMLTextAreaElement|null;if(ta){ta.value=reason;ta.focus();}}}>{reason.replace(/\.$/,'')}</button>)}</div>}<label>Fundamento / nota<textarea name="note" rows={3} minLength={3} maxLength={3000} required/></label>{action==='purge'&&<label className="checkbox-label"><input type="checkbox" required/> Confirmo a autorização institucional e a eliminação do conteúdo após o prazo de retenção ({p.retain_until?day(p.retain_until):'não configurado'}).</label>}<button className="button primary" disabled={busy}>Registar operação</button></form>}
   <h3>Histórico</h3><div className="process-timeline">{detail.events.map(e=><article key={e.id}><strong>{actionNames[e.action]||e.action}</strong><small>{e.actor} · {dateTime(e.created_at)}</small>{e.note&&<p>{e.note}</p>}</article>)}</div>
  </div></Dialog>}
  {previewPdf&&<PdfPreviewModal title={previewPdf.title} url={previewPdf.url} onClose={()=>setPreviewPdf(null)}/>}
 </div>;
}
