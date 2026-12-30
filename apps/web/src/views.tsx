import React,{useEffect,useState} from 'react';
import {Plus,Search,ArrowUpRight,Check,CarFront,Users,Clock3,CalendarDays,FileDown,Camera,AlertTriangle,ClipboardList,Building2,Settings,ShieldCheck} from 'lucide-react';
import type {State,Booking,Vehicle,Driver,CurrentUser} from '../../../packages/shared/index.js';
import {hasModule} from '../../../packages/shared/index.js';
import {statuses,roleNames} from '../../../packages/shared/index.js';
import {api,dateTime,day,money,localDate,number,field} from './api.js';
import {Status,Empty,CarArt,SkeletonCards,CollectionControls,paginateItems,type CollectionView} from './ui.js';
import type {Save} from './forms.js';
import {DateField} from './date-time-field.js';
import {UserAccounts} from './user-accounts.js';
import {UnderlineTabs} from './page-layout.js';
import {plural,pluralWord,documentAlerts,expiryText,vehicleState,vehicleNotices,shortDate} from './presentation.js';
export interface ModalState {kind:string;maintenance?:{id:number;plate:string;type:string;next_revision:string|null};booking?:Booking;vehicle?:Vehicle;driver?:Driver;user?:CurrentUser&{active?:boolean}}
export type Open=(modal:ModalState)=>void;
export const managerOf=(data:State)=>Boolean(hasModule(data.user,'transport')&&data.user?.roles.some(r=>['manager','admin'].includes(r)));
export type ViewFilters=Record<string,string>;
export type Navigate=(view:string,filters?:ViewFilters)=>void;
export function Fleet({data,open,compact=false,initialFilters,navigate}:{data:State;open:Open;compact?:boolean;initialFilters?:ViewFilters;navigate?:Navigate}) {
 const manager=managerOf(data);
 const params=new URLSearchParams(location.search);
 const [stateFilter,setStateFilter]=useState(initialFilters?.estado||(!compact?params.get('estado'):null)||'all');
 const [typeFilter,setTypeFilter]=useState(initialFilters?.tipo||(!compact?params.get('tipo'):null)||'all');
 const [vehicleFilter,setVehicleFilter]=useState(initialFilters?.viatura||(!compact?params.get('viatura'):null)||'');
 const [collectionView,setCollectionView]=useState<CollectionView>('cards'),[page,setPage]=useState(1),[pageSize,setPageSize]=useState(12);
 useEffect(()=>setPage(1),[stateFilter,typeFilter,vehicleFilter]);
 useEffect(()=>{if(initialFilters){setStateFilter(initialFilters.estado||'all');setTypeFilter(initialFilters.tipo||'all');setVehicleFilter(initialFilters.viatura||'');}},[initialFilters?.estado,initialFilters?.tipo,initialFilters?.viatura]);
 useEffect(()=>{if(vehicleFilter)document.getElementById(`viatura-${vehicleFilter}`)?.scrollIntoView({block:'start'});},[vehicleFilter]);
 const updateFilters=(state:string,type:string,id=vehicleFilter)=>{setStateFilter(state);setTypeFilter(type);setVehicleFilter(id);if(navigate&&!compact)navigate('fleet',{...(state!=='all'?{estado:state}:{}),...(type!=='all'?{tipo:type}:{}),...(id?{viatura:id}:{})});};
 const reset=()=>updateFilters('all','all','');
 const list=data.vehicles.filter(vehicle=>(stateFilter==='all'||vehicleState(vehicle)===stateFilter)&&(typeFilter==='all'||vehicle.type===typeFilter)&&(!vehicleFilter||vehicle.id===Number(vehicleFilter)));
 const fleetPage=paginateItems(list,page,pageSize),visibleVehicles=compact?list:fleetPage.items;
 return <section className="fleet-section" aria-label="Lista de viaturas">
  <div className="section-heading"><div><h2>{compact?'Escolha a sua viatura':'Viaturas do Instituto'}</h2><p className="muted">{plural(list.length,'viatura')} · Lotação inclui o condutor.</p></div>{!compact&&manager&&<button className="button secondary" onClick={()=>open({kind:'vehicle'})}><Plus size={16}/> Nova viatura</button>}</div>
  <div className="fleet-filters"><label>Estado da viatura<select value={stateFilter} onChange={event=>updateFilters(event.target.value,typeFilter)}><option value="all">Todos os estados</option><option value="available">Disponível</option><option value="in_progress">Em curso</option><option value="maintenance">Em manutenção</option><option value="inactive">Inativa</option></select></label><label>Tipo de viatura<select value={typeFilter} onChange={event=>updateFilters(stateFilter,event.target.value)}><option value="all">Todos os tipos</option>{[...new Set(data.vehicles.map(vehicle=>vehicle.type))].sort().map(type=><option key={type}>{type}</option>)}</select></label>{(stateFilter!=='all'||typeFilter!=='all'||vehicleFilter)&&<button className="text-button clear-filters" onClick={reset}>Limpar filtros</button>}</div>
  {!compact&&<CollectionControls view={collectionView} onViewChange={setCollectionView} page={fleetPage.page} pageCount={fleetPage.pageCount} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={size=>{setPageSize(size);setPage(1);}} start={fleetPage.start} end={fleetPage.end} total={fleetPage.total} label="viaturas"/>}{vehicleFilter&&<p className="filter-summary">A mostrar a viatura selecionada. Use “Limpar filtros” para consultar toda a frota.</p>}
  <div className="fleet" data-view={compact?'cards':collectionView}>{visibleVehicles.map(vehicle=>{
   const state=vehicleState(vehicle);
   const notices=vehicleNotices(vehicle,data.agenda,data.blocks);
   return <article className={`vehicle vehicle-${state}`} id={`viatura-${vehicle.id}`} key={vehicle.id}>
    <div className="vehicle-top"><span>INSP · FROTA</span><Status value={state}/></div>
    {vehicle.photo_id?<img className="vehicle-photo" src={`/api/files/${vehicle.photo_id}`} alt={`${vehicle.brand} ${vehicle.model} · ${vehicle.plate}`}/>:<CarArt/>}
    <div className="vehicle-identity"><h3>{vehicle.plate}</h3><p>{vehicle.brand} {vehicle.model}</p></div>
    {notices.length>0&&<div className="vehicle-unavailability" role="status" aria-label={`Indisponibilidade de ${vehicle.plate}`}>{notices.map((notice,index)=><div key={index}><strong>{notice.title}</strong><p>{notice.period}</p><small>{notice.note}</small></div>)}</div>}
    <dl className="vehicle-details"><div><dt>Tipo</dt><dd>{vehicle.type}</dd></div><div><dt>Lotação</dt><dd>{plural(vehicle.seats,'lugar','lugares')}</dd></div><div><dt>Combustível</dt><dd>{vehicle.fuel}</dd></div>{!compact&&<div><dt>Quilometragem</dt><dd>{vehicle.odometer===null?'Por confirmar':`${vehicle.odometer.toLocaleString('pt-PT')} km`}</dd></div>}</dl>
    {state==='available'&&<p className="vehicle-state-help">Disponível agora. Confirme as datas ao preencher o pedido.</p>}
    <p className="hint">A viatura e o motorista são atribuídos pelo gestor.</p>
    {!compact&&manager&&<div className="vehicle-actions"><button className="text-button" onClick={()=>open({kind:'vehicle',vehicle})}>Editar dados</button><button className="text-button" onClick={()=>open({kind:'photo',vehicle})}><Camera size={16}/>{vehicle.photo_id?'Alterar fotografia':'Carregar fotografia'}</button><button className="text-button danger" onClick={()=>open({kind:'delete-vehicle',vehicle})}>Eliminar viatura</button></div>}
   </article>;
  })}</div>
  {!list.length&&<Empty title={data.vehicles.length?'Sem viaturas para estes filtros':'Ainda não existem viaturas'} text={data.vehicles.length?'Experimente outro estado ou tipo, ou limpe os filtros.':manager?'Adicione a primeira viatura para começar a gerir a frota.':'As viaturas serão apresentadas assim que forem registadas pelo gestor.'}/>}
  <p className="fleet-hint">O estado indica a disponibilidade atual. Pedidos pendentes não bloqueiam a frota; as datas são verificadas na aprovação.</p>
  {!compact&&manager&&<section className="panel documents-panel"><div className="section-heading"><h2>Documentos e validades</h2><button className="button secondary" onClick={()=>open({kind:'document'})}><Plus size={15}/> Documento</button></div><div className="table-scroll"><table><thead><tr><th>VIATURA</th><th>DOCUMENTO</th><th>VALIDADE</th><th>FICHEIRO</th></tr></thead><tbody>{data.documents.filter(document=>!vehicleFilter||document.vehicle_id===Number(vehicleFilter)).map(document=><tr key={document.id}><td>{document.plate}</td><td>{document.kind}</td><td className={document.expiry<localDate()?'danger':''}>{day(document.expiry)}</td><td>{document.file_id?<a className="text-button" href={`/api/files/${document.file_id}`} target="_blank" rel="noreferrer">Abrir documento ↗</a>:'Sem ficheiro'}</td></tr>)}</tbody></table>{!data.documents.filter(document=>!vehicleFilter||document.vehicle_id===Number(vehicleFilter)).length&&<Empty title="Documentos por configurar" text="Adicione os documentos e as respetivas validades."/>}</div></section>}
 </section>;
}
export function Requests({data,open,initialFilter}:{data:State;open:Open;initialFilter?:string}){
 const [query,setQuery]=useState(''),[filter,setFilter]=useState(initialFilter||'all'),[collectionView,setCollectionView]=useState<CollectionView>('cards'),[page,setPage]=useState(1),[pageSize,setPageSize]=useState(12);
 useEffect(()=>setFilter(initialFilter||'all'),[initialFilter]);
 useEffect(()=>setPage(1),[filter,query,initialFilter]);
 const manager=managerOf(data),list=data.requests.filter(r=>(filter==='all'||filter===r.status)&&`${r.destination} ${r.requester} ${r.vehicle||''}`.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
 const requestPage=paginateItems(list,page,pageSize);
 return <section className="panel bookings-panel">
  <div className="section-heading"><div><h2>{manager?'Pedidos de viatura':'Os meus pedidos'}</h2><p className="muted">Do pedido ao regresso, acompanhe cada etapa.</p></div><span className="count">{plural(list.length,'pedido')}</span></div>
  <div className="table-tools"><div className="tabs"><button className={filter==='all'?'active':''} onClick={()=>setFilter('all')}>Todos</button>{Object.entries(statuses).map(([value,label])=><button key={value} aria-pressed={filter===value} className={filter===value?'active':''} onClick={()=>setFilter(value)}>{label}</button>)}</div><label className="search"><Search size={16}/><input aria-label="Pesquisar pedidos" placeholder="Destino, pessoa ou viatura" value={query} onChange={e=>setQuery(e.target.value)}/></label></div>
  <CollectionControls view={collectionView} onViewChange={setCollectionView} page={requestPage.page} pageCount={requestPage.pageCount} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={size=>{setPageSize(size);setPage(1);}} start={requestPage.start} end={requestPage.end} total={requestPage.total} label="pedidos"/>
  <div className="table-scroll request-list-view" data-view={collectionView}><table><thead><tr><th>PEDIDO / DESTINO</th><th>RECURSOS ATRIBUÍDOS</th><th>SAÍDA / REGRESSO</th><th>ESTADO</th><th>AÇÕES</th></tr></thead><tbody>{requestPage.items.map(r=><tr key={r.id}><td><strong>#{r.id} · {r.destination}</strong><small>{r.requester} · {plural(r.passengers,'ocupante')}</small><button className="text-button" onClick={()=>open({kind:'details',booking:r})}>Detalhes e histórico</button></td><td>{r.vehicle||'A atribuir'}<small>{r.driver||(r.needs_driver?'Motorista necessário':'Sem motorista solicitado')}</small></td><td>{dateTime(r.start)}<small>{dateTime(r.end)}</small></td><td><Status value={r.status}/></td><td><div className="actions">{manager&&r.status==='pending'&&<><button className="mini-button" onClick={()=>open({kind:'approve',booking:r})}><Check size={13}/> Aprovar</button><button className="text-button danger" onClick={()=>open({kind:'reject',booking:r})}>Rejeitar</button></>}{['pending','approved'].includes(r.status)&&<button className="text-button danger" onClick={()=>open({kind:'cancel',booking:r})}>Cancelar</button>}{manager&&r.status==='approved'&&<button className="mini-button" onClick={()=>open({kind:'depart',booking:r})}>Registar saída</button>}{manager&&r.status==='in_progress'&&<button className="mini-button" onClick={()=>open({kind:'return',booking:r})}>Registar regresso</button>}</div></td></tr>)}</tbody></table>{!list.length&&<Empty title="Nenhum pedido encontrado" text={data.requests.length?'Experimente outro estado ou termo de pesquisa.':'Crie o primeiro pedido para planear uma deslocação.'}/>}</div>
  {data.requests.length>=500&&<p className="hint">São apresentados os últimos 500 pedidos. Consulte os relatórios para períodos anteriores.</p>}
 </section>;
}
export function FleetAlerts({data,navigate}:{data:State;navigate?:Navigate}) {
 const documents=documentAlerts(data.documents,localDate());
 const others=data.alerts.filter(alert=>alert.kind!=='document');
 return <>
  <section className="panel alerts-panel" aria-label="Alertas de documentos da frota">
   <div className="section-heading"><h2><AlertTriangle size={20}/> Alertas da frota</h2><span className="count">{plural(documents.length,'alerta')}</span></div>
   {documents.length ? <div className="document-alerts">{documents.map(document=><article className={`document-alert ${document.urgency}`} key={document.id} data-days={document.days}>
    <div><strong>{document.kind}</strong><span className="alert-plate">{document.plate}</span><p>{expiryText(document.days)}</p><small>Validade: {day(document.expiry)}</small></div>
    <a className="alert-vehicle-link" href={`/viaturas?viatura=${document.vehicle_id}#viatura-${document.vehicle_id}`} onClick={event=>{if(navigate&&!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey){event.preventDefault();navigate('fleet',{viatura:String(document.vehicle_id)});}}}>Ver viatura <ArrowUpRight size={16}/></a>
   </article>)}</div> : <Empty title="Sem alertas" text="Tudo em ordem com a frota. Não existem documentos a expirar nos próximos 30 dias."/>}
  </section>
  {others.length>0&&<section className="panel other-alerts"><div className="section-heading"><h2>Outros avisos da frota</h2><span className="count">{plural(others.length,'aviso')}</span></div>{others.map((alert,index)=><div className="alert-row" key={index}><strong>{alert.title}</strong><span>{alert.detail}</span></div>)}</section>}
 </>;
}
export function Dashboard({data,open,navigate}:{data:State;open:Open;navigate:Navigate}) {
 const manager=managerOf(data);
 const available=data.vehicles.filter(vehicle=>vehicleState(vehicle)==='available').length;
 const cards=[
  {label:'Disponíveis agora',value:available,singular:'viatura',multiple:'viaturas',icon:CarFront,note:'Frota pronta para uma missão',page:'fleet',path:'/viaturas',filters:{estado:'available'}},
  manager?{label:'Pedidos pendentes',value:data.requests.filter(request=>request.status==='pending').length,singular:'pedido',multiple:'pedidos',icon:Clock3,note:'A aguardar a sua análise',page:'requests',path:'/pedidos',filters:{estado:'pending'}}
   :{label:'Meus pedidos',value:data.requests.length,singular:'pedido',multiple:'pedidos',icon:ClipboardList,note:'Consulte o estado de cada pedido',page:'requests',path:'/pedidos',filters:{}},
  {label:'Viagens em curso',value:data.requests.filter(request=>request.status==='in_progress').length,singular:'viagem',multiple:'viagens',icon:CalendarDays,note:manager?'Deslocações do Instituto':'As suas deslocações',page:manager?'operations':'requests',path:manager?'/operacoes':'/pedidos',filters:{estado:'in_progress'}}
 ];
 return <>
  <div className="stats dashboard-stats">{cards.map(({label,value,singular,multiple,icon:Icon,note,page,path,filters})=><a className="stat stat-link" key={label} href={`${path}${Object.keys(filters).length?'?'+new URLSearchParams(filters as Record<string,string>):''}`} aria-label={`${label}: ${plural(value,singular,multiple)}`} onClick={event=>{if(!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey){event.preventDefault();navigate(page,filters as ViewFilters);}}}>
   <div className="stat-top"><span>{label}</span><span className="stat-icon"><Icon size={20}/></span></div><div className="stat-number">{String(value).padStart(2,'0')}<small>{pluralWord(value,singular,multiple)}</small></div><p>{note}</p><ArrowUpRight size={18} className="stat-link-arrow" aria-hidden="true"/>
  </a>)}</div>
  <div className="notice"><Clock3 size={25}/><div><strong>Uma boa viagem começa com antecedência.</strong><p>Envie o pedido com pelo menos <b>{plural(data.settings!.lead_hours,'hora')}</b>. O gestor atribui a viatura e o motorista.</p></div><span className="notice-badge">PLANEIE COM TEMPO</span></div>
  {manager&&<FleetAlerts data={data} navigate={navigate}/>}
  <Fleet data={data} open={open} compact/><Requests data={data} open={open}/>
 </>;
}
export function Drivers({data,open}:{data:State;open:Open}){
 const [collectionView,setCollectionView]=useState<CollectionView>('cards'),[page,setPage]=useState(1),[pageSize,setPageSize]=useState(12);
 const driverSignature=data.drivers.map(d=>d.id).join('|');
 useEffect(()=>setPage(1),[driverSignature]);
 const driverPage=paginateItems(data.drivers,page,pageSize);
 return <><div className="section-heading"><p className="muted">Profissionais que levam as nossas equipas ao destino.</p><button className="button secondary" onClick={()=>open({kind:'driver'})}><Plus size={15}/> Novo motorista</button></div>
  <CollectionControls view={collectionView} onViewChange={setCollectionView} page={driverPage.page} pageCount={driverPage.pageCount} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={size=>{setPageSize(size);setPage(1);}} start={driverPage.start} end={driverPage.end} total={driverPage.total} label="motoristas"/>
  <div className="driver-grid" data-view={collectionView}>{driverPage.items.map(d=><section className="panel driver-card" key={d.id}><div className="driver-avatar">{d.name.split(' ').map(s=>s[0]).slice(0,2).join('')}</div><h2>{d.name}</h2><p className="muted">{d.phone||'Contacto por confirmar'}</p><Status value={d.status}/><dl><dt>Carta de condução</dt><dd>{d.license_number||'Por confirmar'}</dd><dt>Validade</dt><dd className={d.license_expiry&&d.license_expiry<localDate()?'danger':''}>{d.license_expiry?day(d.license_expiry):'Por confirmar'}</dd><dt>Viagens registadas</dt><dd>{data.requests.filter(r=>r.driver_id===d.id).length}</dd></dl><div className="vehicle-actions"><button className="text-button" onClick={()=>open({kind:'driver',driver:d})}>Editar motorista</button><button className="text-button" onClick={()=>open({kind:'driver-history',driver:d})}>Ver viagens</button></div></section>)}</div>
  {!data.drivers.length&&<Empty title="Ainda não existem motoristas" text="Registe o primeiro motorista para o poder atribuir às viagens."/>}
 </>;
}
export function Operations({data,open,initialFilter}:{data:State;open:Open;initialFilter?:string}){
 const [tab,setTab]=useState('trips');
 return <><div className="operation-tools"><div className="tabs">{[['trips','Utilização'],['maintenance','Manutenção'],['fuel','Abastecimentos']].map(([key,label])=><button key={key} onClick={()=>setTab(key)} className={tab===key?'active':''}>{label}</button>)}</div><div className="actions"><button className="button secondary" onClick={()=>open({kind:'maintenance'})}><Plus size={16}/> Manutenção</button><button className="button primary" onClick={()=>open({kind:'fuel'})}><Plus size={16}/> Abastecimento</button></div></div>
 {tab==='trips'?<Requests data={{...data,requests:data.requests.filter(r=>['approved','in_progress','completed'].includes(r.status))}} open={open} initialFilter={initialFilter}/>:<section className="panel"><div className="table-scroll"><table><thead><tr>{(tab==='maintenance'?['DATA','VIATURA','INTERVENÇÃO / OFICINA','ESTADO','FIM PREVISTO','CONCLUSÃO REAL','AÇÕES']:['DATA','VIATURA','LITROS','VALOR','QUILOMETRAGEM']).map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{(tab==='maintenance'?data.maintenance:data.fuel).map(row=><tr key={row.id}><td>{day(row.date)}</td><td>{row.plate}</td>{tab==='maintenance'?<><td>{row.type}<small>{row.workshop}</small></td><td>{row.completed_on?'Concluída':row.block_start&&new Date(row.block_start)>new Date()?'Agendada':'Em manutenção'}</td><td>{row.block_end?dateTime(row.block_end):'—'}</td><td>{row.completed_on?day(row.completed_on):'Por concluir'}{row.completion_notes&&<small>{row.completion_notes}</small>}</td><td>{!row.completed_on&&<button className="button secondary" aria-label={`Concluir manutenção de ${row.plate}`} onClick={()=>open({kind:'complete-maintenance',maintenance:row})}>Concluir manutenção</button>}</td></>:<><td>{row.litres} L</td><td>{money(row.amount)}</td><td>{row.odometer} km</td></>}</tr>)}</tbody></table>{!(tab==='maintenance'?data.maintenance:data.fuel).length&&<Empty title={tab==='maintenance'?'Sem manutenções registadas':'Sem abastecimentos registados'} text={tab==='maintenance'?'Use “Manutenção” para registar uma intervenção e o respetivo período de indisponibilidade.':'Use “Abastecimento” para registar litros, valor e quilometragem.'}/>}</div><p className="hint">São apresentados os últimos 300 registos. {tab==='fuel'?'Valores em escudos cabo-verdianos (CVE).':'Pode concluir antes do fim previsto. O bloqueio dessa manutenção é encerrado, preservando outros impedimentos da viatura.'}</p></section>}</>;
}
export function RequestDetails({booking}:{booking:Booking}){const [events,setEvents]=useState<any[]>([]),[error,setError]=useState(''),[loading,setLoading]=useState(true);useEffect(()=>{setLoading(true);api<any[]>(`/api/requests/${booking.id}/history`).then(setEvents).catch(e=>setError(e.message)).finally(()=>setLoading(false));},[booking.id]);return <><Status value={booking.status}/><dl className="details-list"><dt>Destino</dt><dd>{booking.destination}</dd><dt>Requerente / departamento</dt><dd>{booking.requester} · {booking.department||'Sem departamento'}</dd><dt>Saída e regresso previstos</dt><dd>{dateTime(booking.start)} → {dateTime(booking.end)}</dd><dt>Finalidade</dt><dd>{booking.purpose}</dd><dt>Ocupantes / motorista</dt><dd>{booking.passengers} · {booking.needs_driver?'Necessita motorista':'Não necessita motorista'}</dd><dt>Atribuição</dt><dd>{booking.vehicle||'Por atribuir'} · {booking.driver||'Sem motorista atribuído'}</dd>{booking.notes&&<><dt>Observações</dt><dd>{booking.notes}</dd></>}{booking.rejection_reason&&<><dt>Motivo da rejeição</dt><dd>{booking.rejection_reason}</dd></>}{booking.actual_start&&<><dt>Saída real</dt><dd>{dateTime(booking.actual_start)} · {booking.km_start} km · Combustível: {booking.fuel_start}%</dd><dt>Estado à saída</dt><dd>{booking.condition_start}</dd></>}{booking.actual_end&&<><dt>Regresso real</dt><dd>{dateTime(booking.actual_end)} · {booking.km_end} km · Combustível: {booking.fuel_end}%</dd><dt>Distância percorrida</dt><dd>{(booking.km_end||0)-(booking.km_start||0)} km</dd><dt>Ocorrências</dt><dd>{booking.incidents||'Sem ocorrências registadas.'}</dd></>}</dl><h3>Histórico do pedido</h3>{loading&&<SkeletonCards count={1} label="A carregar o histórico do pedido…"/>}{!loading&&!events.length&&!error&&<Empty title="Sem eventos no histórico" text="As alterações de estado deste pedido aparecerão aqui."/>}{error&&<p role="alert" className="inline-error">{error}</p>}{events.map(e=><div className="history-event" key={e.id}><Status value={e.status}/><p>{e.actor} · {dateTime(e.created_at)}</p>{e.reason&&<small>{e.reason}</small>}</div>)}</>;}
export function Administration({data,save,open,busy,navigate}:{data:State;save:Save;open:Open;busy:boolean;navigate?:(page:string)=>void}){
 const hasTransportSettings=hasModule(data.user,'transport')&&Boolean(data.settings);
 const [tab,setTab]=useState<'users'|'departments'|'permissions'|'transport'>('users');
 const [deptSearch,setDeptSearch]=useState('');
 const filteredDepts=data.departments.filter(d=>!deptSearch.trim()||d.name.toLocaleLowerCase('pt').includes(deptSearch.trim().toLocaleLowerCase('pt')));
 return <div className="stack" style={{gap:'14px'}}>
  <div className="panel pl-compact-panel" style={{paddingTop:'6px',paddingBottom:'0'}}>
   <UnderlineTabs<'users'|'departments'|'permissions'|'transport'>
    ariaLabel="Secções de Administração"
    activeKey={tab}
    onChange={setTab}
    items={[
     {key:'users',label:'Contas e perfis',icon:<Users size={15}/>,count:data.users.length},
     {key:'departments',label:'Departamentos',icon:<Building2 size={15}/>,count:data.departments.length},
     {key:'permissions',label:'Vínculos e permissões',icon:<ShieldCheck size={15}/>},
     ...(hasTransportSettings?[{key:'transport' as const,label:'Configurações de Transportes',icon:<Settings size={15}/>}]:[]),
    ]}
   />
  </div>
  {tab==='users'&&<UserAccounts data={data} open={open}/>}
  {tab==='departments'&&(()=>{
   const kindOf=(name:string)=>{
    if(/^Serviço de /i.test(name))return 'Serviço';
    if(/^Departamento de /i.test(name))return 'Departamento';
    if(/^Laboratório/i.test(name))return 'Laboratório';
    if(/^Gabinete/i.test(name))return 'Gabinete';
    if(/Centro de Operações|Observatório|Gestão dos Resíduos/i.test(name))return 'Unidade técnica';
    return 'Outro';
   };
   const userCount=(deptId:number)=>data.users.filter(u=>u.department_id===deptId).length;
   const groups=['Serviço','Departamento','Laboratório','Gabinete','Unidade técnica','Outro'];
   const grouped=groups.map(g=>({label:g,items:filteredDepts.filter(d=>kindOf(d.name)===g)})).filter(g=>g.items.length>0);
   return <section className="panel pl-compact-panel">
    <div className="section-heading" style={{flexWrap:'wrap',gap:'10px',marginBottom:'12px'}}>
     <div>
      <h2>Departamentos e unidades ({filteredDepts.length})</h2>
      <p className="muted" style={{margin:'2px 0 0',fontSize:'13px'}}>Agrupados por tipo de unidade orgânica, com o número de contas associadas.</p>
     </div>
     <input type="search" value={deptSearch} onChange={e=>setDeptSearch(e.target.value)} placeholder="Pesquisar departamento…" style={{height:'38px',minWidth:'220px',maxWidth:'300px'}}/>
    </div>
    <form style={{display:'flex',gap:'10px',alignItems:'end',flexWrap:'wrap',marginBottom:'16px',padding:'12px 14px',background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:'10px'}} onSubmit={e=>{e.preventDefault();const f=e.currentTarget;void save('/api/departments',{name:field(f,'name')}).then(ok=>{if(ok)f.reset();});}}>
     <label style={{flex:'1 1 280px',margin:0}}>Novo departamento ou unidade<input name="name" minLength={2} maxLength={100} required placeholder="Ex.: Departamento de …" style={{background:'#fff'}}/></label>
     <button className="button primary" style={{height:'40px'}} disabled={busy}><Plus size={15}/> Adicionar</button>
    </form>
    <div style={{display:'flex',flexDirection:'column',gap:'16px'}}>
     {grouped.map(group=><div key={group.label}>
      <div style={{display:'flex',alignItems:'center',gap:'8px',marginBottom:'8px'}}>
       <strong style={{fontSize:'12.5px',textTransform:'uppercase',letterSpacing:'0.04em',color:'#0F3A52'}}>{group.label}</strong>
       <span style={{fontSize:'11px',fontWeight:600,padding:'1px 7px',borderRadius:'999px',background:'#e0edf5',color:'#0F3A52'}}>{group.items.length}</span>
      </div>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill, minmax(290px, 1fr))',gap:'8px'}}>
       {group.items.map(d=>{const n=userCount(d.id);return <article key={d.id} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:'10px',padding:'10px 12px',background:'#fff',border:'1px solid #e2e8f0',borderRadius:'8px'}}>
        <span style={{fontSize:'13px',color:'#0f172a',fontWeight:500,lineHeight:1.35}}>{d.name}</span>
        <span style={{fontSize:'11.5px',fontWeight:600,whiteSpace:'nowrap',padding:'2px 8px',borderRadius:'999px',background:n>0?'#e0edf5':'#f1f5f9',color:n>0?'#0F3A52':'#64748b'}}>{n} {n===1?'conta':'contas'}</span>
       </article>;})}
      </div>
     </div>)}
    </div>
    {!filteredDepts.length&&<Empty title="Sem departamentos encontrados" text="Ajuste a pesquisa acima ou adicione um novo departamento."/>}
   </section>;
  })()}
  {tab==='permissions'&&<section className="panel pl-compact-panel">
   <div className="section-heading" style={{marginBottom:'12px'}}>
    <div>
     <h2>Vínculos e permissões</h2>
     <p className="muted" style={{margin:'2px 0 0',fontSize:'13px'}}>Acesso direto à gestão de vínculos institucionais, mandatos e permissões específicas de cada módulo.</p>
    </div>
   </div>
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill, minmax(280px, 1fr))',gap:'12px'}}>
    {[
     {page:'institutionaladmin',href:'/administracao/estrutura',title:'Estrutura e vínculos institucionais',desc:'Unidades orgânicas, vínculos com vigência e mandatos funcionais (Conselho, Fiscal Único, Auditoria).'},
     {page:'tasksettings',href:'/tarefas/configuracao',title:'Permissões de Tarefas',desc:'Unidades orgânicas e acessos específicos do módulo de Gestão de Tarefas.'},
     {page:'stocklocations',href:'/stocks/locais',title:'Acessos de Stocks por local',desc:'Gestão de armazéns, sublocais e permissões restritas por local de armazenamento.'},
     {page:'processdashboard',href:'/gabinetes/gsa/expediente',title:'Expediente, Processos e Missões',desc:'Funções de protocolo, chefia, RH, documentação médica e autoridade (Conselho Diretivo).'},
     {page:'procurementdashboard',href:'/saf/safgp/requisicoes',title:'Permissões de Requisições',desc:'Funções de validação, revisão administrativa/financeira, autorização e aquisição.'},
     {page:'audit',href:'/auditoria',title:'Auditoria e registo de ações',desc:'Histórico rastreável das operações e alterações de acesso na plataforma.'},
    ].map(card=><a key={card.page} href={card.href} className="institutional-card service-hub-card" style={{padding:'16px',textDecoration:'none'}} onClick={e=>{if(navigate){e.preventDefault();navigate(card.page);}}}>
     <strong style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:'8px',fontSize:'14px'}}>{card.title} <ArrowUpRight size={15}/></strong>
     <span style={{fontSize:'12.5px',color:'#475569'}}>{card.desc}</span>
    </a>)}
   </div>
  </section>}
  {tab==='transport'&&hasTransportSettings&&data.settings&&<section className="panel pl-compact-panel">
   <div className="section-heading" style={{marginBottom:'12px'}}>
    <div><h2>Configurações de Transportes</h2><p className="muted" style={{margin:'2px 0 0',fontSize:'13px'}}>Regras de antecedência, alertas de documentos e lembretes para pedidos de viatura.</p></div>
   </div>
   <form className="base-form-grid" style={{maxWidth:'640px'}} onSubmit={e=>{e.preventDefault();const f=e.currentTarget;void save('/api/settings',{lead_hours:number(f,'lead_hours'),lead_time_enforced:field(f,'lead_time_enforced')==='yes',document_alert_days:number(f,'document_alert_days'),reminder_hours:number(f,'reminder_hours')},'PATCH');}}>
    <label>Antecedência mínima (horas)<input type="number" name="lead_hours" defaultValue={data.settings.lead_hours} min="24" max="720" required/></label>
    <label>Alertar documentos antes de (dias)<input type="number" name="document_alert_days" defaultValue={data.settings.document_alert_days} min="1" max="365" required/></label>
    <label>Lembrete antes da saída (horas)<input type="number" name="reminder_hours" defaultValue={data.settings.reminder_hours} min="1" max="72" required/></label>
    <label className="checkbox-label setting-checkbox full"><input type="checkbox" name="lead_time_enforced" value="yes" defaultChecked={data.settings.lead_time_enforced!==false}/><span>Bloquear pedidos fora do prazo<small>Quando desligado, a antecedência gera um aviso e permite enviar o pedido.</small></span></label>
    <div className="full" style={{display:'flex',justifyContent:'flex-end'}}><button className="button primary" disabled={busy}>Guardar configurações</button></div>
   </form>
  </section>}
 </div>;
}
export function Reports({data}:{data:State}){const [filters,setFilters]=useState({from:localDate(new Date(Date.now()-30*86400000)),to:localDate(),vehicle_id:'',department_id:'',driver_id:''}),[result,setResult]=useState<any>(null),[loading,setLoading]=useState(false),[error,setError]=useState('');const params=new URLSearchParams(Object.entries(filters).filter(([,v])=>v));useEffect(()=>{let active=true;setLoading(true);setError('');api(`/api/reports?${params}`).then(r=>{if(active)setResult(r);}).catch(e=>{if(active){setError(e.message);setResult(null);}}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[JSON.stringify(filters)]);const control=(key:keyof typeof filters,value:string)=>setFilters({...filters,[key]:value});return <><section className="panel report-filters"><DateField label="De" name="from" value={filters.from} onChange={value=>control('from',value)}/><DateField label="Até" name="to" value={filters.to} onChange={value=>control('to',value)}/><label>Viatura<select value={filters.vehicle_id} onChange={e=>control('vehicle_id',e.target.value)}><option value="">Todas</option>{data.vehicles.map(v=><option key={v.id} value={v.id}>{v.plate}</option>)}</select></label><label>Departamento<select value={filters.department_id} onChange={e=>control('department_id',e.target.value)}><option value="">Todos</option>{data.departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label><label>Motorista<select value={filters.driver_id} onChange={e=>control('driver_id',e.target.value)}><option value="">Todos</option>{data.drivers.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label></section>{error&&<div className="inline-error" role="alert">{error}</div>}{loading&&<SkeletonCards label="A calcular os indicadores do relatório…"/>}{result&&!loading&&<><div className="stats">{[['Viagens concluídas',result.total.trips],['Quilómetros percorridos',result.total.km],['Manutenções registadas',result.total.maintenance_count]].map(([label,value])=><article className="stat" key={label}><span>{label}</span><div className="stat-number report-number">{value}</div></article>)}</div><section className="panel report-panel"><div className="section-heading"><h2>Indicadores por viatura</h2><div className="actions"><a className="button secondary" href={`/api/reports?${params}&format=pdf`}><FileDown size={16}/> PDF</a><a className="button secondary" href={`/api/reports?${params}&format=xlsx`}><FileDown size={16}/> Excel</a></div></div><div className="table-scroll"><table><thead><tr>{['VIATURA','VIAGENS','KM','LITROS','COMBUSTÍVEL','MANUTENÇÕES','UTILIZAÇÃO','L/100 KM (EST.)'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{result.vehicles.map((v:any)=><tr key={v.id}><td><strong>{v.plate}</strong><small>{v.name}</small></td><td>{v.trips}</td><td>{v.km}</td><td>{v.litres}</td><td>{money(v.fuel_cost)}</td><td>{v.maintenance_count}</td><td>{v.utilization}%</td><td>{v.litres_per_100km_estimate??'—'}</td></tr>)}</tbody></table></div><p className="report-note">{result.note}</p></section></>}</>;}
export function Audit({data}:{data:State}){
 const [collectionView,setCollectionView]=useState<CollectionView>('cards'),[page,setPage]=useState(1),[pageSize,setPageSize]=useState(12);
 const [mode,setMode]=useState<'all'|'sensitive'>('all'),[entityFilter,setEntityFilter]=useState(''),[moduleFilter,setModuleFilter]=useState(''),[entries,setEntries]=useState<any[]>(data.audit),[total,setTotal]=useState(data.audit.length),[loading,setLoading]=useState(false),[error,setError]=useState('');
 async function loadAudit(){
  setLoading(true);setError('');
  try{
   if(mode==='sensitive'){
    const r=await api<{entries:any[]}>('/api/audit/sensitive?limit=200');
    setEntries(r.entries);setTotal(r.entries.length);
   }else{
    const p=new URLSearchParams({limit:'300'});
    if(entityFilter)p.set('entity',entityFilter);
    if(moduleFilter)p.set('module',moduleFilter);
    const r=await api<{entries:any[];total:number}>(`/api/audit?${p.toString()}`);
    setEntries(r.entries);setTotal(r.total);
   }
  }catch(e){
   setError(e instanceof Error?e.message:'Não foi possível consultar a auditoria completa.');
   setEntries(data.audit);setTotal(data.audit.length);
  }finally{setLoading(false);}
 }
 useEffect(()=>{void loadAudit();},[mode,entityFilter,moduleFilter]);
 const auditSignature=entries.map(event=>event.id).join('|');
 useEffect(()=>setPage(1),[auditSignature]);
 const auditPage=paginateItems(entries,page,pageSize);
 const actions:Record<string,string>={login:'Início de sessão',create:'Criação',update:'Alteração',import:'Importação',approve:'Aprovação',reject:'Rejeição',cancel:'Cancelamento',depart:'Saída',return:'Regresso',upload:'Ficheiro',document:'Documento',photo:'Fotografia',password_reset:'Recuperação de acesso',password_change:'Alteração de palavra-passe',temporary_password:'Palavra-passe temporária',delete:'Eliminação',grant:'Concessão',revoke:'Revogação',read:'Consulta',download:'Descarga',export:'Exportação'};
 const entities:Record<string,string>={users:'Utilizador',vehicles:'Viatura',drivers:'Motorista',requests:'Pedido',departments:'Departamento',settings:'Configuração',maintenance:'Manutenção',fuel:'Abastecimento',files:'Ficheiro',stock_items:'Material',stock_batches:'Lote',stock_categories:'Categoria de stock',stock_locations:'Local de stock',stock_movements:'Movimento de stock',stock_imports:'Importação de stock',stock_reservations:'Reserva de stock',tasks:'Tarefa',task_units:'Unidade de tarefas',task_grants:'Permissão de tarefas',procurement_requisitions:'Requisição',procurement_grants:'Função de Requisições',administrative_processes:'Processo',process_grants:'Função de Processos',institutional_memberships:'Vínculo institucional',institutional_mandates:'Mandato funcional',institutional_area_records:'Registo de área'};
 return <section className="panel"><div className="section-heading"><div><h2>Registo de auditoria</h2><p className="muted">{total} evento(s) registado(s). Administradores e titulares de mandato funcional consultam também eventos funcionais.</p></div><div className="actions">{data.user?.roles.includes('admin')&&<a className="button secondary" href={`/api/audit/export${entityFilter?'?entity='+encodeURIComponent(entityFilter):''}`}><FileDown size={16}/> Exportar CSV</a>}</div></div>
  <div className="equipment-filters" style={{marginBottom:'12px'}}>
   <label>Vista<select value={mode} onChange={e=>setMode(e.target.value as any)}><option value="all">Auditoria geral (técnica / mandato)</option>{data.user?.roles.includes('admin')&&<option value="sensitive">Consultas e exportações sensíveis</option>}</select></label>
   {mode==='all'&&<><label>Entidade<select value={entityFilter} onChange={e=>setEntityFilter(e.target.value)}><option value="">Todas</option>{Object.entries(entities).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label>Módulo<select value={moduleFilter} onChange={e=>setModuleFilter(e.target.value)}><option value="">Todos</option><option value="transport">Transportes</option><option value="tasks">Tarefas</option><option value="stocks">Stocks</option><option value="procurement">Requisições</option><option value="processes">Processos</option></select></label></>}
  </div>
  {error&&<p className="inline-error" role="alert">{error}</p>}
  {loading&&<p role="status">A carregar auditoria…</p>}
  <CollectionControls view={collectionView} onViewChange={setCollectionView} page={auditPage.page} pageCount={auditPage.pageCount} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={size=>{setPageSize(size);setPage(1);}} start={auditPage.start} end={auditPage.end} total={auditPage.total} label="eventos"/>
  {entries.length?<div className={collectionView==='list'?'table-scroll audit-list-view':'audit-cards'} data-view={collectionView}>{collectionView==='list'?<table><thead><tr><th>QUANDO</th><th>QUEM</th><th>AÇÃO</th><th>REGISTO</th><th>DETALHES</th></tr></thead><tbody>{auditPage.items.map(a=><tr key={a.id}><td>{dateTime(a.created_at)}</td><td>{a.actor||'Sistema'}</td><td>{actions[a.action]||a.action}</td><td>{entities[a.entity]||a.entity} {a.entity_id?`#${a.entity_id}`:''}</td><td>{a.data?<details><summary>Ver dados</summary><pre>{JSON.stringify(a.data,null,2)}</pre></details>:'—'}</td></tr>)}</tbody></table>:auditPage.items.map(a=><article className="audit-card" key={a.id}><div className="audit-card-heading"><strong>{actions[a.action]||a.action}</strong><time>{dateTime(a.created_at)}</time></div><p><strong>Quem:</strong> {a.actor||'Sistema'}</p><p><strong>Registo:</strong> {entities[a.entity]||a.entity} {a.entity_id?`#${a.entity_id}`:''}</p>{a.data&&<details><summary>Ver dados</summary><pre>{JSON.stringify(a.data,null,2)}</pre></details>}</article>)}</div>:<Empty title="Ainda não existem eventos de auditoria" text="As ações realizadas na plataforma serão registadas aqui."/>}
 </section>;
}
