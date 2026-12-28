import React,{useState} from 'react';
import {DEFAULT_ANNUAL_LEAVE_ENTITLEMENT,type ProcessWorkspace} from '../../../packages/shared/processes.js';
import {leaveHolidays} from '../../../packages/shared/holidays.js';
import {day,field} from './api.js';
import {DateField} from './date-time-field.js';

type Save=(url:string,body:unknown,method?:string,keepOpen?:boolean)=>Promise<boolean>;
export function HolidayCalendar({w,initialYear}:{w:ProcessWorkspace;initialYear?:number}){
 const [year,setYear]=useState(initialYear??Number(w.today.slice(0,4))),holidays=leaveHolidays(`${year}-01-01`,`${year}-12-31`,w.holidays);
 return <section className="leave-holiday-catalog" aria-label="Feriados de Cabo Verde e da Praia">
  <div className="section-heading"><div><h3>Feriados automáticos · Praia</h3><p>Cabo Verde + feriados municipais da Praia, Santiago. As datas móveis são calculadas para cada ano.</p></div><label>Ano dos feriados<input aria-label="Ano dos feriados" type="number" min={1900} max={2200} value={year} onChange={event=>setYear(Number(event.target.value))}/></label></div>
  <ul className="holiday-cards-grid">{holidays.map(holiday=><li key={holiday.date} className="holiday-card"><time dateTime={holiday.date} className="holiday-card-date">{day(holiday.date).slice(0,5)}</time><div className="holiday-card-info"><strong>{holiday.name}</strong><span className={`holiday-scope ${holiday.scope}`}>{holiday.scope==='national'?'Nacional':holiday.scope==='municipal'?'Municipal · Praia':'Institucional'}</span></div></li>)}</ul>
  <p className="hint">Feriados nacionais e municipais da Praia excluídos automaticamente na contagem por dias úteis.</p>
 </section>;
}

export function HRForm({w,save,busy,initial,onSaved}:{w:ProcessWorkspace;save:Save;busy:boolean;initial?:{userId:number;year:number};onSaved?:()=>void}){
 const [user,setUser]=useState(initial?String(initial.userId):''),[year,setYear]=useState(initial?.year??Number(w.today.slice(0,4))),[holiday,setHoliday]=useState('');
 const account=w.accounts.find(a=>a.user_id===Number(user)&&a.year===year),name=w.people.find(person=>person.id===Number(user))?.name;
 const canManageCalendar=w.my_grants.some(grant=>grant.role==='hr'&&grant.type_id===null&&grant.department_id===null);
 return <div className="stack leave-settings">
  <div className="leave-settings-intro"><h3>1. Ajustar os dias anuais (opcional)</h3><p>A base automática é de 22 dias úteis por ano, sem configuração prévia. Use este formulário apenas para ajustar situações específicas. Os pedidos seguem o fluxo de aprovação e o saldo só é descontado após a decisão final.</p>{name&&<p><strong>{name} · {year}</strong></p>}</div>
  <form key={`${user}:${year}:${account?.version}`} className="form-grid" onSubmit={async e=>{e.preventDefault();const f=e.currentTarget;const saved=await save('/api/processes/leave-accounts',{user_id:Number(user),year,entitlement:Number(field(f,'entitlement')),counting:field(f,'counting'),workdays:new FormData(f).getAll('workdays').map(Number),reference:field(f,'reference'),version:account?.version??0},'PUT',Boolean(onSaved));if(saved)onSaved?.();}}>
   <label>Utilizador<select aria-label="Utilizador" value={user} onChange={e=>setUser(e.target.value)} required><option value="">Selecionar</option>{w.people.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
   <label>Ano<input aria-label="Ano da configuração" type="number" value={year} min={1900} max={2200} onChange={e=>setYear(Number(e.target.value))} required/></label>
    <label>Dias de direito validados<input name="entitlement" aria-label="Dias de direito validados" type="number" min={0} max={9999} step="0.01" defaultValue={account?.entitlement??DEFAULT_ANNUAL_LEAVE_ENTITLEMENT} required/><small>Total anual atribuído pelo INSP. Por defeito são 22 dias úteis. Não são os dias deste pedido.</small></label>
   <label>Forma de contagem<select aria-label="Forma de contagem" name="counting" defaultValue={account?.counting||'working'}><option value="working">Dias de trabalho configurados</option><option value="calendar">Dias de calendário</option></select><small>Dias de trabalho: exclui os feriados e os dias da semana não assinalados.</small></label>
   <fieldset className="full role-options"><legend>Dias de trabalho</legend>{['Segunda','Terça','Quarta','Quinta','Sexta','Sábado','Domingo'].map((d,i)=><label key={d}><input type="checkbox" name="workdays" value={i+1} defaultChecked={(account?.workdays||[1,2,3,4,5]).includes(i+1)}/>{d}</label>)}</fieldset>
   <label className="full">Referência da validação / regime aplicável (opcional)<input name="reference" aria-label="Referência da validação / regime aplicável" defaultValue={account?.reference} maxLength={500} placeholder="Referência do regulamento ou despacho, se existir"/><small>Pode deixar em branco. Se preencher, indique o documento em que se baseou para atribuir os dias.</small></label>
   <p className="hint full">Dias já aprovados: {account?.used??0}. Guarde a configuração para cada pessoa e para cada ano necessário.</p><button className="button primary full" disabled={busy}>Validar direito e saldo</button>
  </form>
  <hr/><HolidayCalendar w={w} initialYear={year}/>
  {canManageCalendar&&<><hr/><h3>Datas institucionais adicionais</h3><p className="hint">Apenas para dias não trabalhados adicionais aplicáveis ao INSP. Os feriados oficiais acima já estão configurados.</p><form className="form-grid" onSubmit={e=>{e.preventDefault();void save('/api/processes/holidays',{date:holiday,name:field(e.currentTarget,'name')},'PUT');}}><DateField name="date" label="Data não trabalhada validada" value={holiday} onChange={setHoliday} required/><label>Designação<input name="name" minLength={3} maxLength={100} required/></label><button className="button secondary full" disabled={busy}>Guardar no calendário institucional</button></form></>}
 </div>;
}
