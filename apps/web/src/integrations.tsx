import React,{useEffect,useMemo,useState} from 'react';
import {ArrowUpRight,Monitor,Headset,RefreshCw,ShieldCheck,Grid2X2,List} from 'lucide-react';
import {osTicketTopics,osTicketPriorities,type ExternalPlatforms,type EquipmentWorkspace,type TicketWorkspace} from '../../../packages/shared/integrations.js';
import {api} from './api.js';
import {Empty,CollectionControls,Dialog,paginateItems} from './ui.js';
import {EquipmentState} from './equipment-status.js';
import {IntegrationHistoryDialog,type HistorySelection} from './integration-history.js';
import {equipmentGroups,equipmentGroupCounts,belongsToEquipmentGroup,type EquipmentGroup} from './equipment-groups.js';
import {DateField} from './date-time-field.js';
import {filterSupportTickets,ticketStatusLabel,ticketStatusTone} from './support-filters.js';

function TicketState({status}:{status:string}){
 return <span className={`support-status support-status-${ticketStatusTone(status)}`}>{ticketStatusLabel(status)}</span>;
}

export function ExternalArea({area,config}:{area:'patrimonio'|'suporte';config?:ExternalPlatforms}){
 const [history,setHistory]=useState<HistorySelection|null>(null);
 const [workspace,setWorkspace]=useState<EquipmentWorkspace|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [equipmentSearch,setEquipmentSearch]=useState(''),[equipmentCategory,setEquipmentCategory]=useState(''),[equipmentModel,setEquipmentModel]=useState(''),[equipmentStatus,setEquipmentStatus]=useState(''),[equipmentLocation,setEquipmentLocation]=useState(''),[equipmentAssigned,setEquipmentAssigned]=useState('');
 const [equipmentGroup,setEquipmentGroup]=useState<EquipmentGroup>('all');
 const [equipmentPage,setEquipmentPage]=useState(1),[equipmentPageSize,setEquipmentPageSize]=useState(12);
 const [ticketPage,setTicketPage]=useState(1),[ticketPageSize,setTicketPageSize]=useState(12);
 const [equipmentView,setEquipmentView]=useState<'cards'|'list'>('list');
 const [tickets,setTickets]=useState<TicketWorkspace|null>(null),[ticketsBusy,setTicketsBusy]=useState(false);
 const [ticketView,setTicketView]=useState<'cards'|'list'>('list');
 const [ticketSearch,setTicketSearch]=useState(''),[ticketStatus,setTicketStatus]=useState(''),[ticketRequester,setTicketRequester]=useState(''),[ticketFrom,setTicketFrom]=useState(''),[ticketUntil,setTicketUntil]=useState('');
 const ticketStates=useMemo(()=>[...new Set((tickets?.tickets||[]).map(ticket=>ticketStatusLabel(ticket.status)))].sort((a,b)=>a.localeCompare(b,'pt')),[tickets]);
 const ticketRequesters=useMemo(()=>[...new Set((tickets?.tickets||[]).map(ticket=>ticket.requester).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt')),[tickets]);
 const filteredTickets=useMemo(()=>filterSupportTickets(tickets?.tickets||[],{search:ticketSearch,status:ticketStatus,requester:ticketRequester,from:ticketFrom,until:ticketUntil}),[tickets,ticketSearch,ticketStatus,ticketRequester,ticketFrom,ticketUntil]);
 const invalidTicketPeriod=!!ticketFrom&&!!ticketUntil&&ticketFrom>ticketUntil;
 const clearTicketFilters=()=>{setTicketSearch('');setTicketStatus('');setTicketRequester('');setTicketFrom('');setTicketUntil('');};
 const [subject,setSubject]=useState(''),[message,setMessage]=useState(''),[notice,setNotice]=useState('');
 const [noticeError,setNoticeError]=useState(false);
 const [topicId,setTopicId]=useState(10),[priorityId,setPriorityId]=useState(2);
 const [assetAction,setAssetAction]=useState<{kind:'checkout'|'checkin';id:number;tag:string}|null>(null),[assetEmail,setAssetEmail]=useState(''),[assetNote,setAssetNote]=useState(''),[assetNotice,setAssetNotice]=useState('');
 async function load(){setBusy(true);setError('');try{setWorkspace(await api<EquipmentWorkspace>('/api/integrations/equipment'));}catch(e){setError(e instanceof Error?e.message:'Não foi possível consultar os equipamentos.');}finally{setBusy(false);}}
 const inventory=workspace?.scope==='inventory';
 const equipment=workspace?.equipment||[];
 const groupCounts=useMemo(()=>equipmentGroupCounts(equipment),[equipment]);
 const filterOptions=(field:(item:typeof equipment[number])=>string)=>[...new Set(equipment.map(field).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt'));
 const categories=useMemo(()=>filterOptions(item=>item.category),[equipment]);
 const models=useMemo(()=>filterOptions(item=>item.model),[equipment]);
 const statuses=useMemo(()=>filterOptions(item=>item.status),[equipment]);
 const locations=useMemo(()=>filterOptions(item=>item.location||''),[equipment]);
 const assigned=useMemo(()=>filterOptions(item=>item.assignedTo||'Sem atribuição'),[equipment]);
 const filteredEquipment=useMemo(()=>{
  const query=equipmentSearch.trim().toLocaleLowerCase('pt');
  return equipment.filter(item=>{
   const text=[item.tag,item.name,item.model,item.category,item.status,item.assignedTo,item.location].join(' ').toLocaleLowerCase('pt');
   return belongsToEquipmentGroup(item,equipmentGroup)&&(!query||text.includes(query))&&(!equipmentCategory||item.category===equipmentCategory)&&(!equipmentModel||item.model===equipmentModel)&&(!equipmentStatus||item.status===equipmentStatus)&&(!equipmentLocation||((item.location||'Sem localização')===equipmentLocation))&&(!equipmentAssigned||((item.assignedTo||'Sem atribuição')===equipmentAssigned));
  });
 },[equipment,equipmentGroup,equipmentSearch,equipmentCategory,equipmentModel,equipmentStatus,equipmentLocation,equipmentAssigned]);
 const equipmentPagination=paginateItems(filteredEquipment,equipmentPage,equipmentPageSize);
 const ticketPagination=paginateItems(filteredTickets,ticketPage,ticketPageSize);
 useEffect(()=>setEquipmentPage(1),[equipmentGroup,equipmentSearch,equipmentCategory,equipmentModel,equipmentStatus,equipmentLocation,equipmentAssigned,equipmentPageSize]);
 useEffect(()=>setTicketPage(1),[ticketSearch,ticketStatus,ticketRequester,ticketFrom,ticketUntil,ticketPageSize]);
 useEffect(()=>{if(equipmentPage!==equipmentPagination.page)setEquipmentPage(equipmentPagination.page);},[equipmentPage,equipmentPagination.page]);
 useEffect(()=>{if(ticketPage!==ticketPagination.page)setTicketPage(ticketPagination.page);},[ticketPage,ticketPagination.page]);
 const clearEquipmentFilters=()=>{setEquipmentGroup('all');setEquipmentSearch('');setEquipmentCategory('');setEquipmentModel('');setEquipmentStatus('');setEquipmentLocation('');setEquipmentAssigned('');};
 useEffect(()=>{if(area==='patrimonio'&&config?.enabled)void load();},[area,config?.enabled]);
 async function loadTickets(){setTicketsBusy(true);setNotice('');try{setTickets(await api<TicketWorkspace>('/api/integrations/tickets'));}catch{setTickets({status:'unavailable',scope:'mine',message:'Não foi possível consultar os pedidos.',tickets:[],total:0});}finally{setTicketsBusy(false);}}
 async function submitTicket(event:React.FormEvent){
  event.preventDefault();if(ticketsBusy)return;setTicketsBusy(true);setNotice('');setNoticeError(false);
  try{const result=await api<{number?:string;message:string}>('/api/integrations/tickets',{subject,message,topicId,priorityId});if(result.number){setSubject('');setMessage('');setTopicId(10);setPriorityId(2);await loadTickets();}setNotice(result.message+(result.number?` Número: ${result.number}.`:''));setNoticeError(!result.number);}
  catch(e){setNotice(e instanceof Error?e.message:'Não foi possível criar o pedido.');setNoticeError(true);}finally{setTicketsBusy(false);}
 }

 useEffect(()=>{if(area==='suporte'&&config?.enabled)void loadTickets();},[area,config?.enabled]);
 if(!config?.enabled)return <section className="panel"><Empty title="Integração indisponível" text="O acesso às plataformas externas ainda não está ativo neste portal."/></section>;
 const url=area==='patrimonio'?config.patrimonio.url:config.suporte.url;
 return <div className="external-area">
  <section className="panel external-intro"><div className="external-emblem">{area==='patrimonio'?<Monitor size={30}/>:<Headset size={30}/>}</div><div><h2>{area==='patrimonio'?(inventory?'Inventário do INSP':'Os meus equipamentos'):'Assistência técnica do INSP'}</h2><p>{area==='patrimonio'?(inventory?'Consulte o inventário, as alocações e o histórico dos equipamentos do Instituto.':'Consulte os equipamentos atribuídos à sua conta e o respetivo histórico.'):'Envie pedidos de assistência e acompanhe as respostas e o histórico neste portal.'}</p><p className="muted">{config.canOpenPlatforms?'Acesso técnico reservado à administração de TI.':'Consulte e acompanhe o trabalho diretamente no Plataforma Integrada de Gestão Institucional do INSP.'}</p></div>{config.canOpenPlatforms&&url&&<a className="button primary" href={url} target="_blank" rel="noopener noreferrer">{area==='patrimonio'?'Abrir Património':'Abrir Suporte Técnico'}<ArrowUpRight size={17}/></a>}</section>
  {area==='patrimonio'&&<section className="panel"><div className="section-heading"><h2>{inventory?'Equipamentos do Instituto':'Equipamentos atribuídos'}</h2><button className="button secondary" onClick={()=>void load()} disabled={busy}><RefreshCw size={16} className={busy?'spin':''}/>Atualizar equipamentos</button></div>
   {busy?<p role="status">A consultar os seus equipamentos…</p>:error?<p className="inline-error" role="alert">{error}</p>:workspace?.status==='ready'&&workspace.equipment.length?<>
    <div className="equipment-group-counts" role="group" aria-label="Equipamentos por tipo">
     {equipmentGroups.map(group=><button type="button" key={group.key} className={equipmentGroup===group.key?'active':''} aria-pressed={equipmentGroup===group.key} onClick={()=>{setEquipmentGroup(group.key);setEquipmentCategory('');}}><span>{group.label}</span><span className="equipment-group-count">{groupCounts[group.key]}</span></button>)}
    </div>
    <div className="equipment-filters">
     <label>Pesquisar<input type="search" value={equipmentSearch} onChange={event=>setEquipmentSearch(event.target.value)} placeholder="Etiqueta, nome ou modelo"/></label>
     <label>Categoria<select value={equipmentCategory} onChange={event=>{setEquipmentCategory(event.target.value);setEquipmentGroup('all');}}><option value="">Todas</option>{categories.map(value=><option value={value} key={value}>{value}</option>)}</select></label>
     <label>Modelo<select value={equipmentModel} onChange={event=>setEquipmentModel(event.target.value)}><option value="">Todos</option>{models.map(value=><option value={value} key={value}>{value}</option>)}</select></label>
     <label>Estado<select value={equipmentStatus} onChange={event=>setEquipmentStatus(event.target.value)}><option value="">Todos</option>{statuses.map(value=><option value={value} key={value}>{value}</option>)}</select></label>
     {inventory&&<>
      <label>Localização<select value={equipmentLocation} onChange={event=>setEquipmentLocation(event.target.value)}><option value="">Todas</option>{locations.map(value=><option value={value||'Sem localização'} key={value||'Sem localização'}>{value||'Sem localização'}</option>)}</select></label>
      <label>Atribuição<select value={equipmentAssigned} onChange={event=>setEquipmentAssigned(event.target.value)}><option value="">Todas</option>{assigned.map(value=><option value={value} key={value}>{value}</option>)}</select></label>
     </>}
     <button type="button" className="button secondary equipment-filter-clear" onClick={clearEquipmentFilters}>Limpar filtros</button>
    </div>
    <div className="equipment-results-toolbar"><p className="muted" role="status">{filteredEquipment.length} de {workspace.total} {workspace.total===1?'equipamento':'equipamentos'}{inventory?' no inventário.':' atribuídos à sua conta.'}</p><div className="equipment-view-toggle" role="group" aria-label="Modo de visualização dos equipamentos"><button type="button" className={equipmentView==='cards'?'active':''} aria-label="Vista de cartões" aria-pressed={equipmentView==='cards'} title="Vista de cartões" onClick={()=>setEquipmentView('cards')}><Grid2X2 size={17}/><span>Cartões</span></button><button type="button" className={equipmentView==='list'?'active':''} aria-label="Vista de lista" aria-pressed={equipmentView==='list'} title="Vista de lista" onClick={()=>setEquipmentView('list')}><List size={18}/><span>Lista</span></button></div></div>
    <CollectionControls view={equipmentView} onViewChange={setEquipmentView} showView={false} page={equipmentPagination.page} pageCount={equipmentPagination.pageCount} pageSize={equipmentPageSize} onPageChange={setEquipmentPage} onPageSizeChange={setEquipmentPageSize} start={equipmentPagination.start} end={equipmentPagination.end} total={equipmentPagination.total} label="equipamentos" singularLabel="equipamento"/>
    {assetNotice&&<p className="task-success" role="status">{assetNotice}</p>}
    {filteredEquipment.length?equipmentView==='cards'?<div className="external-equipment-grid">{equipmentPagination.items.map(item=><article className="equipment-card" key={item.id}><span className="portal-tag">{item.category||'Equipamento'}</span><h3>{item.tag}</h3><p>{item.name&&item.name!==item.tag?item.name:item.model}</p><dl><dt>Modelo</dt><dd>{item.model||'Por indicar'}</dd><dt>Estado</dt><dd><EquipmentState item={item}/></dd>{inventory&&<><dt>Atribuído a</dt><dd>{item.assignedTo||'Sem atribuição'}</dd><dt>Localização</dt><dd>{item.location||'Por indicar'}</dd></>}</dl><div className="integration-item-actions"><button className="text-button" onClick={()=>setHistory({kind:'equipment',id:item.id,title:item.tag})}>Ver histórico</button>{config.canOpenPlatforms&&<button className="text-button" onClick={()=>{setAssetNotice('');setAssetEmail('');setAssetNote('');setAssetAction({kind:item.assignedTo?'checkin':'checkout',id:item.id,tag:item.tag});}}>{item.assignedTo?'Devolver (Check-in)':'Atribuir (Check-out)'}</button>}{config.canOpenPlatforms&&item.url&&<a href={item.url} target="_blank" rel="noopener noreferrer">Ver no património <ArrowUpRight size={15}/></a>}</div></article>)}</div>:<div className="equipment-table-wrap"><table className="equipment-table"><thead><tr><th>Etiqueta</th><th>Categoria</th><th>Equipamento</th><th>Modelo</th><th>Estado</th>{inventory&&<><th>Atribuído a</th><th>Localização</th></>}<th><span className="sr-only">Ação</span></th></tr></thead><tbody>{equipmentPagination.items.map(item=><tr key={item.id}><td><strong>{item.tag}</strong></td><td>{item.category||'Equipamento'}</td><td>{item.name&&item.name!==item.tag?item.name:'—'}</td><td>{item.model||'Por indicar'}</td><td><EquipmentState item={item}/></td>{inventory&&<><td>{item.assignedTo||'Sem atribuição'}</td><td>{item.location||'Por indicar'}</td></>}<td><div className="integration-item-actions"><button className="text-button" onClick={()=>setHistory({kind:'equipment',id:item.id,title:item.tag})}>Ver histórico</button>{config.canOpenPlatforms&&<button className="text-button" onClick={()=>{setAssetNotice('');setAssetEmail('');setAssetNote('');setAssetAction({kind:item.assignedTo?'checkin':'checkout',id:item.id,tag:item.tag});}}>{item.assignedTo?'Devolver':'Atribuir'}</button>}{config.canOpenPlatforms&&item.url&&<a href={item.url} target="_blank" rel="noopener noreferrer">Abrir <ArrowUpRight size={14}/></a>}</div></td></tr>)}</tbody></table></div>:<Empty title="Nenhum equipamento encontrado" text="Altere ou limpe os filtros para ver mais resultados."/>}
   </>:workspace&&<Empty title={workspace.status==='not_configured'?'Consulta por ativar':workspace.status==='ready'?'Sem equipamentos atribuídos':workspace.status==='unmatched'?'Conta por associar':workspace.status==='ambiguous'?'Associação por confirmar':'Consulta indisponível'} text={workspace.message}/>}
  </section>}
  {area==='suporte'&&<>
   <section className="panel"><div className="section-heading"><h2>Pedidos de assistência</h2><button className="button secondary" onClick={()=>void loadTickets()} disabled={ticketsBusy}><RefreshCw size={16} className={ticketsBusy?'spin':''}/>Atualizar pedidos</button></div>
    {ticketsBusy?<p role="status">A consultar os pedidos…</p>:tickets?.tickets.length?<>
     <div className="equipment-filters support-filters" role="search" aria-label="Filtrar pedidos de assistência">
      <label>Pesquisar pedidos<input type="search" value={ticketSearch} onChange={event=>setTicketSearch(event.target.value)} placeholder="Número, assunto ou solicitante"/></label>
      <label>Estado do pedido<select value={ticketStatus} onChange={event=>setTicketStatus(event.target.value)}><option value="">Todos os estados</option>{ticketStates.map(value=><option value={value} key={value}>{value}</option>)}</select></label>
      {tickets.scope==='inventory'&&<label>Solicitante<select value={ticketRequester} onChange={event=>setTicketRequester(event.target.value)}><option value="">Todos os solicitantes</option>{ticketRequesters.map(value=><option value={value} key={value}>{value}</option>)}</select></label>}
      <DateField label="Criado desde" name="ticket_from" value={ticketFrom} onChange={setTicketFrom}/>
      <DateField label="Criado até" name="ticket_until" value={ticketUntil} onChange={setTicketUntil}/>
      <button type="button" className="button secondary equipment-filter-clear" onClick={clearTicketFilters}>Limpar filtros dos pedidos</button>
     </div>
     {invalidTicketPeriod&&<p className="inline-error" role="alert">A data final deve ser igual ou posterior à data inicial.</p>}
     <div className="equipment-results-toolbar"><p className="muted" role="status">{filteredTickets.length} de {tickets.total} {tickets.total===1?'pedido':'pedidos'}{tickets.scope==='inventory'?' registados no osTicket.':' registados por si ou associados à sua conta.'}</p><div className="equipment-view-toggle support-view-toggle" role="group" aria-label="Modo de visualização dos pedidos"><button type="button" className={ticketView==='cards'?'active':''} aria-label="Vista de cartões dos pedidos" aria-pressed={ticketView==='cards'} title="Vista de cartões" onClick={()=>setTicketView('cards')}><Grid2X2 size={17}/><span>Cartões</span></button><button type="button" className={ticketView==='list'?'active':''} aria-label="Vista de lista dos pedidos" aria-pressed={ticketView==='list'} title="Vista de lista" onClick={()=>setTicketView('list')}><List size={18}/><span>Lista</span></button></div></div>
     <CollectionControls view={ticketView} onViewChange={setTicketView} showView={false} page={ticketPagination.page} pageCount={ticketPagination.pageCount} pageSize={ticketPageSize} onPageChange={setTicketPage} onPageSizeChange={setTicketPageSize} start={ticketPagination.start} end={ticketPagination.end} total={ticketPagination.total} label="pedidos de assistência" singularLabel="pedido de assistência"/>
     {filteredTickets.length?ticketView==='cards'?<div className="external-equipment-grid">{ticketPagination.items.map(ticket=><article className="equipment-card" key={ticket.id}><span className="portal-tag">Pedido {ticket.number}</span><h3>{ticket.subject}</h3><dl><dt>Estado</dt><dd><TicketState status={ticket.status}/></dd><dt>Solicitante</dt><dd>{ticket.requester}</dd><dt>Criado</dt><dd>{new Date(ticket.created).toLocaleString('pt-PT')}</dd><dt>Atualizado</dt><dd>{new Date(ticket.updated).toLocaleString('pt-PT')}</dd></dl><button className="text-button" onClick={()=>setHistory({kind:'tickets',id:ticket.id,title:ticket.number})}>Ver histórico do pedido</button></article>)}</div>:<div className="equipment-table-wrap" role="region" aria-label="Lista de pedidos de assistência" tabIndex={0}><table className="equipment-table support-ticket-table"><thead><tr><th>N.º do pedido</th><th>Assunto</th><th>Estado</th><th>Solicitante</th><th>Criado</th><th>Atualizado</th><th><span className="sr-only">Histórico</span></th></tr></thead><tbody>{ticketPagination.items.map(ticket=><tr key={ticket.id}><td><strong>{ticket.number}</strong></td><td>{ticket.subject}</td><td><TicketState status={ticket.status}/></td><td>{ticket.requester}</td><td>{new Date(ticket.created).toLocaleString('pt-PT')}</td><td>{new Date(ticket.updated).toLocaleString('pt-PT')}</td><td><button className="text-button" onClick={()=>setHistory({kind:'tickets',id:ticket.id,title:ticket.number})}>Ver histórico do pedido</button></td></tr>)}</tbody></table></div>:<Empty title="Nenhum pedido corresponde aos filtros" text="Altere ou limpe os filtros para voltar a ver os pedidos."/>}

    </>:tickets&&<Empty title={tickets.status==='not_configured'?'Consulta por ativar':tickets.status==='unavailable'?'Consulta indisponível':'Sem pedidos encontrados'} text={tickets.message}/>}

   </section>
   <section className="panel"><h2>Pedir assistência técnica</h2><p>Tenha à mão a etiqueta do equipamento, descreva o problema e indique o serviço onde se encontra.</p><form className="support-request-form" onSubmit={submitTicket}><label>Categoria<select value={topicId} onChange={e=>setTopicId(Number(e.target.value))}>{osTicketTopics.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label><label>Prioridade<select value={priorityId} onChange={e=>setPriorityId(Number(e.target.value))}>{osTicketPriorities.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>Assunto<input name="subject" value={subject} onChange={event=>setSubject(event.target.value)} maxLength={160} required/></label><label>Descrição<textarea name="message" value={message} onChange={event=>setMessage(event.target.value)} maxLength={4000} rows={5} required/></label><button className="button primary" type="submit" disabled={ticketsBusy}>Enviar pedido</button>{notice&&<p className={noticeError?'inline-error':'inline-success'} role={noticeError?'alert':'status'}>{notice}</p>}</form><div className="external-readonly"><ShieldCheck size={20}/><p>O pedido é enviado diretamente para o osTicket. Não são enviados dados administrativos além do nome, e-mail institucional, assunto e descrição.</p></div></section>
  </>}
 {history&&<IntegrationHistoryDialog key={`${history.kind}-${history.id}`} selection={history} canReply={Boolean(config.canOpenPlatforms)} onClose={()=>setHistory(null)}/>}
 {assetAction&&<Dialog title={`${assetAction.kind==='checkout'?'Atribuir equipamento':'Devolver equipamento'} · ${assetAction.tag}`} module="Património" busy={busy} error={error} onClose={()=>setAssetAction(null)}>
  <form className="stack" onSubmit={async e=>{e.preventDefault();setBusy(true);setError('');try{const res=await api<{message:string}>(`/api/integrations/equipment/${assetAction.id}/${assetAction.kind}`,assetAction.kind==='checkout'?{to_email:assetEmail,note:assetNote}:{note:assetNote});setAssetNotice(res.message);setAssetAction(null);await load();}catch(err){setError(err instanceof Error?err.message:'Falha na operação patrimonial.');}finally{setBusy(false);}}}>
   <p className="hint">Operação ligada ao Snipe-IT (SP-09.04). Requer `SNIPEIT_WRITE_TOKEN` configurado no ambiente.</p>
   {assetAction.kind==='checkout'&&<label>E-mail do destinatário no Snipe-IT<input type="email" required value={assetEmail} onChange={e=>setAssetEmail(e.target.value)} placeholder="nome@insp.cv"/></label>}
   <label>Observação / termo de entrega<input maxLength={250} value={assetNote} onChange={e=>setAssetNote(e.target.value)} placeholder="Ex: Termo de entrega n.º ..."/></label>
   <button className="button primary" disabled={busy}>Confirmar operação</button>
  </form>
 </Dialog>}
 </div>;
}
