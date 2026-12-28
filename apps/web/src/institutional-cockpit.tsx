import React,{useState} from 'react';
import type {State} from '../../../packages/shared/index.js';
import {hasModule,statuses} from '../../../packages/shared/index.js';
import {procurementStatuses} from '../../../packages/shared/procurement.js';
import {processStates} from '../../../packages/shared/processes.js';
import {taskStatuses} from '../../../packages/shared/tasks.js';
import {day,money} from './api.js';

export interface WorkspaceOperationsData{
 code:string;
 procurement:{enabled:boolean;open_count:number;action_count:number;items:{id:number;code:string;title:string;status:string;priority:string;estimated_value:number|null;requester:string;department:string|null;can_act:boolean}[]};
 stocks:{enabled:boolean;restricted:boolean;low_stock_count:number;expiring_count:number;low_items:{id:number;code:string;name:string;unit:string;minimum:number;usable_quantity:number}[];expiring_batches:{id:number;code:string;name:string;unit:string;lot_number:string;expiry:string;quantity:number;location:string}[]};
 transport:{enabled:boolean;can_manage:boolean;pending_count:number;active_count:number;items:{id:number;destination:string;status:string;start:string;end:string;requester:string;department:string|null}[]};
 processes:{enabled:boolean;open_count:number;hr_count:number;action_count:number;items:{id:number;code:string;subject:string;type:string;group:string;status:string;owner:string;department:string|null;start_date:string|null;end_date:string|null;can_act:boolean}[];hr_items?:{id:number;code:string;subject:string;type:string;group:string;status:string;owner:string;department:string|null;start_date:string|null;end_date:string|null;can_act:boolean}[]};
 tasks:{enabled:boolean;open_count:number;overdue_count:number;items:{id:number;code:string;title:string;status:string;priority:string;due_date:string;unit_name:string}[]};
}

export function WorkspaceCockpit({code,operations,data,navigate}:{code:string;operations:WorkspaceOperationsData;data:State;navigate:(page:string)=>void}){
 const [safTab,setSafTab]=useState<'all'|'dgafp'|'dgrh'>('all');
 const showDgafp=code==='saf'&&(safTab==='all'||safTab==='dgafp');
 const showDgrh=code==='saf'&&(safTab==='all'||safTab==='dgrh');
 const hasAnyModule=operations.procurement.enabled||operations.stocks.enabled||operations.transport.enabled||operations.processes.enabled||operations.tasks.enabled;
 if(!hasAnyModule)return null;

 if(code==='saf'){
  const hrItems=operations.processes.hr_items||[];
  const adminProcesses=operations.processes.items.filter(p=>p.group==='general');
  return <section className="panel">
   <div className="section-heading">
    <div>
     <h2>Cockpit integrado do SAF (DGAFP · DGRH)</h2>
     <p className="muted">Filas reais dos serviços comuns sob tutela do Serviço de Administração e Finanças, filtradas pelas suas permissões.</p>
    </div>
   </div>
   <div className="equipment-group-counts" role="tablist" aria-label="Visão operacional do SAF">
    <button type="button" role="tab" aria-selected={safTab==='all'} className={safTab==='all'?'active':''} onClick={()=>setSafTab('all')}><span>Visão completa SAF</span><span className="equipment-group-count">{operations.procurement.open_count+operations.processes.open_count+operations.transport.pending_count}</span></button>
    <button type="button" role="tab" aria-selected={safTab==='dgafp'} className={safTab==='dgafp'?'active':''} onClick={()=>setSafTab('dgafp')}><span>DGAFP · Adm., Finanças, Stocks e Frota</span><span className="equipment-group-count">{operations.procurement.open_count+operations.stocks.low_stock_count+operations.transport.pending_count}</span></button>
    <button type="button" role="tab" aria-selected={safTab==='dgrh'} className={safTab==='dgrh'?'active':''} onClick={()=>setSafTab('dgrh')}><span>DGRH · Recursos Humanos e Férias</span><span className="equipment-group-count">{operations.processes.hr_count}</span></button>
   </div>

   <div className="admin-grid">
    {showDgafp&&operations.procurement.enabled&&<section className="panel">
     <div className="section-heading"><h3>Requisições (DGAFP)</h3><button className="text-button" onClick={()=>navigate('procurementdashboard')}>Abrir Requisições →</button></div>
     <p className="muted">{operations.procurement.open_count} em curso · {operations.procurement.action_count} à sua espera</p>
     {operations.procurement.items.length?<div className="stack">{operations.procurement.items.map(r=><div className="simple-row" key={r.id}><strong>{r.code} · {r.title}</strong><small>{procurementStatuses[r.status as keyof typeof procurementStatuses]||r.status} · {r.department||r.requester}{r.estimated_value!=null?` · ${money(Number(r.estimated_value))}`:''}{r.can_act?' · Aguarda ação':''}</small></div>)}</div>:<p className="muted">Sem requisições em aberto.</p>}
    </section>}

    {showDgafp&&operations.stocks.enabled&&<section className="panel">
     <div className="section-heading"><h3>Stocks e validades (DGAFP)</h3><button className="text-button" onClick={()=>navigate('stockdashboard')}>Abrir Stocks →</button></div>
     <p className="muted">{operations.stocks.low_stock_count} abaixo do mínimo · {operations.stocks.expiring_count} lotes a expirar (60d)</p>
     {operations.stocks.low_items.length||operations.stocks.expiring_batches.length?<div className="stack">
      {operations.stocks.low_items.slice(0,3).map(i=><div className="simple-row" key={`low-${i.id}`}><strong>Mínimo · {i.code} · {i.name}</strong><small>Disponível: {i.usable_quantity} {i.unit} (mín. {i.minimum})</small></div>)}
      {operations.stocks.expiring_batches.slice(0,3).map(b=><div className="simple-row" key={`exp-${b.id}`}><strong>Validade · {b.code} · {b.name}</strong><small>{b.location} · Lote {b.lot_number||'s/lote'} · {day(b.expiry)}</small></div>)}
     </div>:<p className="muted">Sem alertas de stock mínimo ou validade.</p>}
    </section>}

    {showDgafp&&operations.transport.enabled&&<section className="panel">
     <div className="section-heading"><h3>Transportes e frota (DGAFP)</h3><button className="text-button" onClick={()=>navigate('requests')}>Abrir Transportes →</button></div>
     <p className="muted">{operations.transport.pending_count} pendente(s) · {operations.transport.active_count} aprovada(s)/em curso</p>
     {operations.transport.items.length?<div className="stack">{operations.transport.items.map(t=><div className="simple-row" key={t.id}><strong>#{t.id} · {t.destination}</strong><small>{statuses[t.status as keyof typeof statuses]||t.status} · {t.requester} · {day(t.start)}</small></div>)}</div>:<p className="muted">Sem pedidos de deslocação ativos.</p>}
    </section>}

    {showDgafp&&(data.integrations?.enabled&&(hasModule(data.user,'patrimonio')||hasModule(data.user,'suporte')))&&<section className="panel">
     <h3>Património e Suporte TIC (DGAFP)</h3>
     <p className="muted">Sistemas integrados de inventário patrimonial e assistência técnica.</p>
     <div className="institutional-grid">
      {hasModule(data.user,'patrimonio')&&<button type="button" className="institutional-card" onClick={()=>navigate('patrimonio')}><strong>Património (Snipe-IT) →</strong><span>Inventário, atribuições e abates</span></button>}
      {hasModule(data.user,'suporte')&&<button type="button" className="institutional-card" onClick={()=>navigate('suporte')}><strong>Suporte Técnico (osTicket) →</strong><span>Pedidos TIC e histórico</span></button>}
     </div>
    </section>}

    {showDgrh&&operations.processes.enabled&&<section className="panel">
     <div className="section-heading"><h3>Recursos Humanos (DGRH)</h3><button className="text-button" onClick={()=>navigate('processhr')}>Abrir DGRH →</button></div>
     <p className="muted">{hrItems.length} processo(s) de férias/ausências · {hrItems.filter(i=>i.can_act).length} para validação</p>
     {hrItems.length?<div className="stack">{hrItems.map(p=><div className="simple-row" key={p.id}><strong>{p.code} · {p.subject}</strong><small>{p.type} · {p.owner} · {processStates[p.status as keyof typeof processStates]||p.status}{p.start_date?` · ${day(p.start_date)}`:''}{p.can_act?' · Aguarda ação':''}</small></div>)}</div>:<p className="muted">Sem processos de férias ou ausências em aberto.</p>}
     <div className="form-actions" style={{marginTop:'12px'}}><button type="button" className="button primary" onClick={()=>navigate('processhr')}>Efetividade, Férias, Ausências, Estágios e Fichas</button></div>
    </section>}

    {showDgafp&&operations.processes.enabled&&<section className="panel">
     <div className="section-heading"><h3>Expediente administrativo (DGAFP)</h3><button className="text-button" onClick={()=>navigate('processdashboard')}>Abrir Processos →</button></div>
     <p className="muted">{adminProcesses.length} processo(s) gerais em aberto</p>
     {adminProcesses.length?<div className="stack">{adminProcesses.map(p=><div className="simple-row" key={p.id}><strong>{p.code} · {p.subject}</strong><small>{p.type} · {processStates[p.status as keyof typeof processStates]||p.status}{p.can_act?' · Aguarda ação':''}</small></div>)}</div>:<p className="muted">Sem processos administrativos em curso.</p>}
    </section>}

    {showDgrh&&operations.tasks.enabled&&<section className="panel">
     <div className="section-heading"><h3>Tarefas do SAF</h3><button className="text-button" onClick={()=>navigate('taskdashboard')}>Abrir Tarefas →</button></div>
     <p className="muted">{operations.tasks.open_count} aberta(s) · {operations.tasks.overdue_count} em atraso</p>
     {operations.tasks.items.length?<div className="stack">{operations.tasks.items.map(t=><div className="simple-row" key={t.id}><strong>{t.code} · {t.title}</strong><small>{taskStatuses[t.status as keyof typeof taskStatuses]||t.status} · {t.unit_name} · Prazo {day(t.due_date)}</small></div>)}</div>:<p className="muted">Sem tarefas em aberto atribuídas no SAF.</p>}
    </section>}
   </div>
  </section>;
 }

 // Áreas técnicas e órgãos: resumo contextualizado em direto das filas da área
 const hasItems=operations.tasks.items.length||operations.procurement.items.length||operations.processes.items.length||operations.stocks.low_items.length||operations.stocks.expiring_batches.length;
 if(!hasItems)return null;
 return <section className="panel">
  <h2>Operação em curso nesta área</h2>
  <p className="muted">Resumo ao vivo das tarefas, requisições, stocks e processos desta unidade orgânica.</p>
  <div className="admin-grid">
   {operations.tasks.items.length>0&&<section><h3>Tarefas abertas ({operations.tasks.open_count})</h3><div className="stack">{operations.tasks.items.map(t=><div className="simple-row" key={t.id}><strong>{t.code} · {t.title}</strong><small>{t.unit_name} · Prazo {day(t.due_date)}</small><button className="text-button" onClick={()=>navigate('taskdashboard')}>Abrir</button></div>)}</div></section>}
   {operations.procurement.items.length>0&&<section><h3>Requisições da área ({operations.procurement.open_count})</h3><div className="stack">{operations.procurement.items.map(r=><div className="simple-row" key={r.id}><strong>{r.code} · {r.title}</strong><small>{procurementStatuses[r.status as keyof typeof procurementStatuses]||r.status}</small><button className="text-button" onClick={()=>navigate('procurementdashboard')}>Abrir</button></div>)}</div></section>}
   {operations.processes.items.length>0&&<section><h3>Processos da área ({operations.processes.open_count})</h3><div className="stack">{operations.processes.items.map(p=><div className="simple-row" key={p.id}><strong>{p.code} · {p.subject}</strong><small>{processStates[p.status as keyof typeof processStates]||p.status}</small><button className="text-button" onClick={()=>navigate('processdashboard')}>Abrir</button></div>)}</div></section>}
   {(operations.stocks.low_items.length>0||operations.stocks.expiring_batches.length>0)&&<section><h3>Alertas de stock na área</h3><div className="stack">{operations.stocks.low_items.slice(0,3).map(i=><div className="simple-row" key={i.id}><strong>{i.code} · {i.name}</strong><small>Disponível: {i.usable_quantity} {i.unit}</small></div>)}{operations.stocks.expiring_batches.slice(0,3).map(b=><div className="simple-row" key={b.id}><strong>{b.code} · {b.name}</strong><small>Validade {day(b.expiry)} · {b.location}</small></div>)}</div></section>}
  </div>
 </section>;
}
