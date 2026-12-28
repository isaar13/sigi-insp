import React,{useEffect,useState} from 'react';
import {Download,Plus,Trash2,FileText,Upload,UserRound,GraduationCap,Briefcase,CalendarCheck,Lock,Unlock,CalendarDays,ShieldCheck} from 'lucide-react';
import type {State} from '../../../packages/shared/index.js';
import {
  effectivenessCategories,
  internshipTypes,
  internshipStatuses,
  applicationStatuses,
  employeeDocTypes,
  employmentStatuses,
  type EffectivenessCategory,
  type EffectivenessReport,
  type InternshipRecord,
  type VoluntaryApplicationRecord,
  type EmployeeSummary,
} from '../../../packages/shared/hr.js';
import {api,day,field} from './api.js';
import {Dialog,Empty} from './ui.js';
import {DateField} from './date-time-field.js';
import {ProcessesArea} from './processes.js';

type Tab='leave'|'absence'|'effectiveness'|'internships'|'applications'|'employees';
const months=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];

export function HrArea({state,initialTab='effectiveness'}:{state:State;initialTab?:Tab}){
  const now=new Date();
  const [tab,setTab]=useState<Tab>(initialTab);
  useEffect(()=>{setTab(initialTab);},[initialTab]);
  const [access,setAccess]=useState<{is_hr:boolean;is_director:boolean;global:boolean}|null>(null);
  const [year,setYear]=useState(now.getUTCFullYear());
  const [month,setMonth]=useState(now.getUTCMonth()+1);
  const [deductAuthorized,setDeductAuthorized]=useState(false);
  const [report,setReport]=useState<EffectivenessReport|null>(null);
  const [internships,setInternships]=useState<InternshipRecord[]>([]);
  const [internMonthFilter,setInternMonthFilter]=useState(false);
  const [applications,setApplications]=useState<VoluntaryApplicationRecord[]>([]);
  const [employees,setEmployees]=useState<EmployeeSummary[]>([]);
  const [empSearch,setEmpSearch]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [modal,setModal]=useState<null|{kind:'entry';userId?:number}|{kind:'internship';item?:InternshipRecord}|{kind:'application';item?:VoluntaryApplicationRecord}|{kind:'employee';userId:number}>(null);
  const [empDetail,setEmpDetail]=useState<any|null>(null);
  const [empTab,setEmpTab]=useState<'profile'|'documents'|'contracts'|'career'|'qualifications'>('profile');

  useEffect(()=>{
    void api<{is_hr:boolean;is_director:boolean;global:boolean}>('/api/hr/access').then(setAccess).catch(()=>setAccess({is_hr:false,is_director:false,global:false}));
  },[]);

  const loadEffectiveness=async()=>{
    const res=await api<EffectivenessReport>(`/api/hr/effectiveness?year=${year}&month=${month}&deduct_authorized=${deductAuthorized}`);
    setReport(res);
  };
  const loadInternships=async()=>{
    const q=internMonthFilter?`?year=${year}&month=${month}`:'';
    const res=await api<{items:InternshipRecord[]}>(`/api/hr/internships${q}`);
    setInternships(res.items);
  };
  const loadApplications=async()=>{
    if(!access?.global)return;
    const res=await api<{items:VoluntaryApplicationRecord[]}>(`/api/hr/applications?year=${year}`);
    setApplications(res.items);
  };
  const loadEmployees=async()=>{
    const res=await api<{items:EmployeeSummary[]}>('/api/hr/employees');
    setEmployees(res.items);
  };

  useEffect(()=>{
    if(!access?.is_hr||tab==='leave'||tab==='absence')return;
    setError('');
    const fn=tab==='effectiveness'?loadEffectiveness:tab==='internships'?loadInternships:tab==='applications'?loadApplications:loadEmployees;
    void fn().catch(e=>setError(e instanceof Error?e.message:'Não foi possível carregar os dados de RH.'));
  },[access?.is_hr,access?.global,tab,year,month,deductAuthorized,internMonthFilter]);

  const openEmployee=async(userId:number)=>{
    setBusy(true);setError('');
    try{
      const res=await api<any>(`/api/hr/employees/${userId}`);
      setEmpDetail(res);
      setEmpTab('profile');
      setModal({kind:'employee',userId});
    }catch(e){setError(e instanceof Error?e.message:'Erro ao abrir ficha.');}
    finally{setBusy(false);}
  };

  const runAction=async(fn:()=>Promise<{message?:string}|void>,after?:()=>Promise<void>)=>{
    if(busy)return;setBusy(true);setError('');setNotice('');
    try{
      const res=await fn();
      if(res&&res.message)setNotice(res.message);
      if(after)await after();
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível concluir a operação.');}
    finally{setBusy(false);}
  };

  if(access===null)return <section className="panel"><p className="muted">A verificar permissões de Recursos Humanos…</p></section>;
  if(!access.is_hr)return <section className="panel"><Empty title="Acesso reservado ao DGRH" text="Esta área exige uma atribuição de Recursos Humanos (hr ou hr_director) no módulo Expediente e Processos."/></section>;

  const filteredEmployees=employees.filter(e=>`${e.name} ${e.email} ${e.department||''} ${e.employee_number} ${e.job_title}`.toLowerCase().includes(empSearch.trim().toLowerCase()));

  return <div className="stack">
    {error&&<div className="inline-error" role="alert">{error}</div>}
    {notice&&<div className="leave-day-preview" role="status">{notice}</div>}

    <div className="equipment-group-counts" role="tablist" aria-label="Atividades de Recursos Humanos">
      <button type="button" role="tab" aria-selected={tab==='effectiveness'} className={tab==='effectiveness'?'active':''} onClick={()=>setTab('effectiveness')}><CalendarCheck size={16}/> <span>Efetividade</span></button>
      <button type="button" role="tab" aria-selected={tab==='leave'} className={tab==='leave'?'active':''} onClick={()=>setTab('leave')}><CalendarDays size={16}/> <span>Férias</span></button>
      <button type="button" role="tab" aria-selected={tab==='absence'} className={tab==='absence'?'active':''} onClick={()=>setTab('absence')}><ShieldCheck size={16}/> <span>Ausências</span></button>
      <button type="button" role="tab" aria-selected={tab==='internships'} className={tab==='internships'?'active':''} onClick={()=>setTab('internships')}><GraduationCap size={16}/> <span>Estagiários</span></button>
      {access.global&&<button type="button" role="tab" aria-selected={tab==='applications'} className={tab==='applications'?'active':''} onClick={()=>setTab('applications')}><Briefcase size={16}/> <span>Candidaturas</span></button>}
      <button type="button" role="tab" aria-selected={tab==='employees'} className={tab==='employees'?'active':''} onClick={()=>setTab('employees')}><UserRound size={16}/> <span>Colaboradores</span></button>
    </div>

    {tab==='leave'&&<ProcessesArea state={state} initialGroup="leave"/>}
    {tab==='absence'&&<ProcessesArea state={state} initialGroup="absence"/>}

    {tab==='effectiveness'&&<section className="panel">
      <div className="section-heading">
        <div>
          <h2>Mapa de Efetividade Mensal</h2>
          <p className="muted">Calculado automaticamente com feriados oficiais de Cabo Verde (Praia) e férias/ausências aprovadas.</p>
        </div>
        <div className="process-toolbar" style={{flexWrap:'wrap',alignItems:'center'}}>
          <select aria-label="Mês" value={month} onChange={e=>setMonth(Number(e.target.value))} style={{width:'auto',minWidth:'140px'}}>{months.map((m,i)=><option key={m} value={i+1}>{m}</option>)}</select>
          <input aria-label="Ano" type="number" min={1900} max={2200} value={year} onChange={e=>setYear(Number(e.target.value)||year)} style={{width:'92px'}}/>
          <button type="button" className="button secondary" onClick={()=>setModal({kind:'entry'})}><Plus size={16}/> Lançamento manual</button>
          <a className="button secondary" href={`/api/hr/effectiveness/export?year=${year}&month=${month}&deduct_authorized=${deductAuthorized}`}><Download size={16}/> Exportar CSV</a>
          {access.global&&!report?.closed&&<button type="button" className="button primary" disabled={busy} onClick={()=>void runAction(()=>api('/api/hr/effectiveness/close',{year,month,deduct_authorized:deductAuthorized}),loadEffectiveness)}><Lock size={16}/> Fechar mês</button>}
          {access.global&&access.is_director&&report?.closed&&<button type="button" className="button secondary" disabled={busy} onClick={()=>void runAction(()=>api('/api/hr/effectiveness/reopen',{year,month}),loadEffectiveness)}><Unlock size={16}/> Reabrir mês</button>}
        </div>
      </div>

      {report&&<>
        <p className="hint">
          <strong>{months[month-1]} {year}</strong> · <strong>{report.working_days}</strong> dias úteis
          {report.holidays.length>0?` · Feriados: ${report.holidays.map(h=>`${day(h.date)} (${h.name})`).join(', ')}`:' · Sem feriados em dias úteis'}
          {report.closed?` · Fechado por ${report.closed.closed_by_name} em ${day(report.closed.closed_at)}`:' · Em aberto'}
        </p>
        {!report.closed&&<div style={{display:'flex',alignItems:'center',gap:'10px',margin:'10px 0 14px',fontSize:'13px',color:'#334155'}}><input id="hr-deduct-authorized" type="checkbox" checked={deductAuthorized} onChange={e=>setDeductAuthorized(e.target.checked)} style={{width:'16px',height:'16px',margin:0,flexShrink:0,cursor:'pointer'}}/><label htmlFor="hr-deduct-authorized" style={{display:'inline',margin:0,cursor:'pointer',fontWeight:500}}>Descontar «Autorizada p/ Sup. Hierárquico» dos dias efetivos <span className="muted" style={{fontSize:'12px'}}>(padrão INSP: não desconta)</span></label></div>}

        {report.rows.length?<div style={{overflowX:'auto'}}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Colaborador</th>
                <th>Departamento</th>
                <th>Férias</th>
                <th>Lic. Mat.</th>
                <th>Nojo</th>
                <th>Baixa Méd.</th>
                <th>Aut. Sup.</th>
                <th>Não Just.</th>
                <th>Dias Efetivos</th>
                <th/>
              </tr>
            </thead>
            <tbody>
              {report.rows.map(row=><tr key={row.user_id}>
                <td><strong>{row.name}</strong>{row.manual_entries.length>0&&<div className="muted" style={{fontSize:'12px'}}>{row.manual_entries.map(e=><span key={e.id} style={{marginRight:'8px'}}>{effectivenessCategories[e.category]}: {e.days}d{!report.closed&&<button type="button" className="text-button" style={{marginLeft:'4px'}} title="Remover lançamento" onClick={()=>void runAction(()=>api(`/api/hr/effectiveness/entries/${e.id}`,{},'DELETE'),loadEffectiveness)}>×</button>}</span>)}</div>}</td>
                <td>{row.department||'—'}</td>
                <td>{row.vacation||0}</td>
                <td>{row.maternity||0}</td>
                <td>{row.bereavement||0}</td>
                <td>{row.sick_leave||0}</td>
                <td>{row.authorized||0}</td>
                <td>{row.unjustified||0}</td>
                <td><strong>{row.effective_days}</strong></td>
                <td>{!report.closed&&<button type="button" className="text-button" onClick={()=>setModal({kind:'entry',userId:row.user_id})}>+ Lançar</button>}</td>
              </tr>)}
            </tbody>
          </table>
        </div>:<Empty title="Sem colaboradores" text="Não existem colaboradores ativos no seu âmbito de RH."/>}
      </>}
    </section>}

    {tab==='internships'&&<section className="panel">
      <div className="section-heading">
        <div>
          <h2>Controlo de Estagiários</h2>
          <p className="muted">Registo único por estágio, sem duplicação entre meses. Alertas automáticos 15 dias antes do término.</p>
        </div>
        <div className="process-toolbar">
          <label className="checkbox"><input type="checkbox" checked={internMonthFilter} onChange={e=>setInternMonthFilter(e.target.checked)}/> Filtrar por {months[month-1]} {year}</label>
          {internMonthFilter&&<><select aria-label="Mês" value={month} onChange={e=>setMonth(Number(e.target.value))}>{months.map((m,i)=><option key={m} value={i+1}>{m}</option>)}</select><input aria-label="Ano" type="number" min={1900} max={2200} value={year} onChange={e=>setYear(Number(e.target.value)||year)} style={{width:'92px'}}/></>}
          <button type="button" className="button primary" onClick={()=>setModal({kind:'internship'})}><Plus size={16}/> Novo estágio</button>
        </div>
      </div>

      {internships.length?<div style={{overflowX:'auto'}}>
        <table className="data-table">
          <thead><tr><th>Nome</th><th>Área / Instituição</th><th>Serviço Afeto</th><th>Período</th><th>Tipo</th><th>IEFP</th><th>Estado</th><th/></tr></thead>
          <tbody>
            {internships.map(item=><tr key={item.id}>
              <td><strong>{item.full_name}</strong>{item.duties&&<div className="muted" style={{fontSize:'12px'}}>{item.duties}</div>}</td>
              <td>{item.training_area||'—'}<div className="muted" style={{fontSize:'12px'}}>{item.institution||''}</div></td>
              <td>{item.department||'—'}</td>
              <td>{day(item.start_date)} – {day(item.end_date)}</td>
              <td>{internshipTypes[item.internship_type]}</td>
              <td>{item.is_iefp?'Sim':'Não'}</td>
              <td><span className={`process-state ${item.status==='active'?'approved':item.status==='cancelled'?'rejected':'analysis'}`}>{internshipStatuses[item.status]}</span></td>
              <td style={{whiteSpace:'nowrap'}}>
                <button type="button" className="text-button" onClick={()=>setModal({kind:'internship',item})}>Editar</button>
                <button type="button" className="text-button" onClick={()=>void runAction(()=>api(`/api/hr/internships/${item.id}`,{},'DELETE'),loadInternships)}><Trash2 size={14}/></button>
              </td>
            </tr>)}
          </tbody>
        </table>
      </div>:<Empty title="Sem estágios registados" text="Registe um novo estágio curricular, profissional ou IEFP."/>}
    </section>}

    {tab==='applications'&&access.global&&<section className="panel">
      <div className="section-heading">
        <div>
          <h2>Candidaturas Voluntárias</h2>
          <p className="muted">Triagem de candidaturas espontâneas com anexo de CV em armazenamento privado.</p>
        </div>
        <div className="process-toolbar">
          <input aria-label="Ano" type="number" min={2000} max={2200} value={year} onChange={e=>setYear(Number(e.target.value)||year)} style={{width:'92px'}}/>
          <button type="button" className="button primary" onClick={()=>setModal({kind:'application'})}><Plus size={16}/> Nova candidatura</button>
        </div>
      </div>

      {applications.length?<div style={{overflowX:'auto'}}>
        <table className="data-table">
          <thead><tr><th>Candidato</th><th>Contacto</th><th>Data</th><th>Habilitação</th><th>Vaga</th><th>Estado</th><th>CV</th><th/></tr></thead>
          <tbody>
            {applications.map(item=><tr key={item.id}>
              <td><strong>{item.full_name}</strong><div className="muted" style={{fontSize:'12px'}}>{item.nationality}</div></td>
              <td>{item.email||'—'}<div className="muted" style={{fontSize:'12px'}}>{item.phone}</div></td>
              <td>{day(item.application_date)}</td>
              <td>{item.education_level||'—'}</td>
              <td>{item.desired_position||'—'}</td>
              <td><span className="process-state analysis">{applicationStatuses[item.status]}</span></td>
              <td>
                {item.cv_original_name?<a className="text-button" href={`/api/hr/applications/${item.id}/cv`}>{item.cv_original_name}</a>:<span className="muted">—</span>}
                <label className="text-button" style={{marginLeft:'8px',cursor:'pointer'}} title="Anexar CV">
                  <Upload size={14}/>
                  <input type="file" hidden accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={e=>{
                    const file=e.target.files?.[0];if(!file)return;
                    const form=new FormData();form.append('file',file);
                    void runAction(async()=>{
                      const res=await fetch(`/api/hr/applications/${item.id}/cv`,{method:'POST',headers:{'x-csrf-token':state.csrf},body:form});
                      const json=await res.json().catch(()=>({}));
                      if(!res.ok)throw Error(json.message||'Falha ao enviar CV.');
                      return json;
                    },loadApplications);
                    e.target.value='';
                  }}/>
                </label>
              </td>
              <td style={{whiteSpace:'nowrap'}}>
                <button type="button" className="text-button" onClick={()=>setModal({kind:'application',item})}>Editar</button>
                <button type="button" className="text-button" onClick={()=>void runAction(()=>api(`/api/hr/applications/${item.id}`,{},'DELETE'),loadApplications)}><Trash2 size={14}/></button>
              </td>
            </tr>)}
          </tbody>
        </table>
      </div>:<Empty title="Sem candidaturas para este ano" text="Adicione candidaturas espontâneas para acompanhar o processo de triagem."/>}
    </section>}

    {tab==='employees'&&<section className="panel">
      <div className="section-heading">
        <div>
          <h2>Fichas de Colaboradores</h2>
          <p className="muted">Cadastro administrativo não salarial (identificação, documentos, contratos, carreira, habilitações e declarações PDF).</p>
        </div>
        <div className="process-toolbar">
          <input type="search" placeholder="Pesquisar colaborador…" value={empSearch} onChange={e=>setEmpSearch(e.target.value)}/>
        </div>
      </div>

      {filteredEmployees.length?<div style={{overflowX:'auto'}}>
        <table className="data-table">
          <thead><tr><th>Colaborador</th><th>Departamento</th><th>Cargo / Categoria</th><th>Vínculo / Admissão</th><th>Estado</th><th>Docs a expirar</th><th/></tr></thead>
          <tbody>
            {filteredEmployees.map(emp=><tr key={emp.user_id}>
              <td><strong>{emp.name}</strong><div className="muted" style={{fontSize:'12px'}}>{emp.employee_number?`N.º ${emp.employee_number} · `:''}{emp.email}</div></td>
              <td>{emp.department||'—'}</td>
              <td>{emp.job_title||'—'}<div className="muted" style={{fontSize:'12px'}}>{emp.category||''}</div></td>
              <td>{emp.contract_type||'—'}<div className="muted" style={{fontSize:'12px'}}>{emp.admission_date?day(emp.admission_date):''}</div></td>
              <td><span className={`process-state ${emp.employment_status==='active'?'approved':'analysis'}`}>{employmentStatuses[emp.employment_status]}</span></td>
              <td>{emp.expiring_docs>0?<strong style={{color:'#b45309'}}>{emp.expiring_docs}</strong>:'—'}</td>
              <td style={{whiteSpace:'nowrap'}}>
                <button type="button" className="text-button" onClick={()=>void openEmployee(emp.user_id)}>Abrir ficha</button>
                <a className="text-button" style={{marginLeft:'8px'}} href={`/api/hr/employees/${emp.user_id}/declaration.pdf`} title="Gerar declaração PDF"><FileText size={14}/> PDF</a>
              </td>
            </tr>)}
          </tbody>
        </table>
      </div>:<Empty title="Sem colaboradores encontrados" text="Ajuste a pesquisa ou confirme o seu âmbito de RH."/>}
    </section>}

    {modal?.kind==='entry'&&<Dialog title="Lançamento manual de efetividade" module="Recursos Humanos" busy={busy} error={error} onClose={()=>setModal(null)}>
      <form className="form-grid" onSubmit={e=>{
        e.preventDefault();const f=e.currentTarget;
        void runAction(()=>api('/api/hr/effectiveness/entries',{
          user_id:Number(field(f,'user_id')),
          year,month,
          category:field(f,'category') as EffectivenessCategory,
          days:Number(field(f,'days')),
          note:field(f,'note'),
        }),async()=>{setModal(null);await loadEffectiveness();});
      }}>
        <label className="full">Colaborador<select name="user_id" defaultValue={modal.userId||''} required><option value="">Selecionar…</option>{(report?.rows||[]).map(r=><option key={r.user_id} value={r.user_id}>{r.name}{r.department?` · ${r.department}`:''}</option>)}</select></label>
        <label>Categoria<select name="category" defaultValue="unjustified" required>{Object.entries(effectivenessCategories).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        <label>Dias<input name="days" type="number" step="0.5" min="0.5" max="31" defaultValue="1" required/></label>
        <label className="full">Observação / Justificação<textarea name="note" rows={2} maxLength={500}/></label>
        <div className="form-actions full"><button type="submit" className="button primary" disabled={busy}>Guardar lançamento</button></div>
      </form>
    </Dialog>}

    {modal?.kind==='internship'&&<Dialog title={modal.item?'Editar estágio':'Novo estágio'} module="Recursos Humanos" busy={busy} error={error} onClose={()=>setModal(null)}>
      <form className="form-grid" onSubmit={e=>{
        e.preventDefault();const f=e.currentTarget;
        const body={
          full_name:field(f,'full_name'),
          training_area:field(f,'training_area'),
          department_id:field(f,'department_id')?Number(field(f,'department_id')):null,
          start_date:field(f,'start_date'),
          end_date:field(f,'end_date'),
          duties:field(f,'duties'),
          internship_type:field(f,'internship_type'),
          is_iefp:(f.elements.namedItem('is_iefp') as HTMLInputElement).checked,
          institution:field(f,'institution'),
          status:field(f,'status'),
          notes:field(f,'notes'),
          sicif_record_id:null,
        };
        const url=modal.item?`/api/hr/internships/${modal.item.id}`:'/api/hr/internships';
        void runAction(()=>api(url,body,modal.item?'PATCH':'POST'),async()=>{setModal(null);await loadInternships();});
      }}>
        <label className="full">Nome do(a) estagiário(a)<input name="full_name" defaultValue={modal.item?.full_name} required/></label>
        <label>Área de formação<input name="training_area" defaultValue={modal.item?.training_area}/></label>
        <label>Instituição de ensino<input name="institution" defaultValue={modal.item?.institution}/></label>
        <label>Serviço afeto<select name="department_id" defaultValue={modal.item?.department_id??''}><option value="">Selecionar…</option>{state.departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        <label>Tipo de estágio<select name="internship_type" defaultValue={modal.item?.internship_type||'curricular'}>{Object.entries(internshipTypes).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        <DateField label="Data início" name="start_date" defaultValue={modal.item?.start_date?.slice(0,10)||''} required/>
        <DateField label="Data término" name="end_date" defaultValue={modal.item?.end_date?.slice(0,10)||''} required/>
        <label>Estado<select name="status" defaultValue={modal.item?.status||'active'}>{Object.entries(internshipStatuses).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        <label className="checkbox" style={{alignSelf:'end'}}><input name="is_iefp" type="checkbox" defaultChecked={modal.item?.is_iefp}/> Estágio IEFP</label>
        <label className="full">Funções a desempenhar<textarea name="duties" rows={2} defaultValue={modal.item?.duties}/></label>
        <label className="full">Observações<textarea name="notes" rows={2} defaultValue={modal.item?.notes}/></label>
        <div className="form-actions full"><button type="submit" className="button primary" disabled={busy}>Guardar estágio</button></div>
      </form>
    </Dialog>}

    {modal?.kind==='application'&&<Dialog title={modal.item?'Editar candidatura':'Nova candidatura voluntária'} module="Recursos Humanos" busy={busy} error={error} onClose={()=>setModal(null)}>
      <form className="form-grid" onSubmit={e=>{
        e.preventDefault();const f=e.currentTarget;
        const body={
          year:Number(field(f,'year')),
          full_name:field(f,'full_name'),
          email:field(f,'email'),
          nationality:field(f,'nationality'),
          phone:field(f,'phone'),
          application_date:field(f,'application_date'),
          education_level:field(f,'education_level'),
          desired_position:field(f,'desired_position'),
          status:field(f,'status'),
          notes:field(f,'notes'),
        };
        const url=modal.item?`/api/hr/applications/${modal.item.id}`:'/api/hr/applications';
        void runAction(()=>api(url,body,modal.item?'PATCH':'POST'),async()=>{setModal(null);await loadApplications();});
      }}>
        <label className="full">Nome do candidato<input name="full_name" defaultValue={modal.item?.full_name} required/></label>
        <label>E-mail<input name="email" type="email" defaultValue={modal.item?.email}/></label>
        <label>Telefone<input name="phone" defaultValue={modal.item?.phone}/></label>
        <label>Nacionalidade<input name="nationality" defaultValue={modal.item?.nationality||'Cabo-verdiana'}/></label>
        <DateField label="Data da candidatura" name="application_date" defaultValue={modal.item?.application_date?.slice(0,10)||new Date().toISOString().slice(0,10)} required/>
        <label>Ano<input name="year" type="number" min={2000} max={2200} defaultValue={modal.item?.year||year} required/></label>
        <label>Estado<select name="status" defaultValue={modal.item?.status||'new'}>{Object.entries(applicationStatuses).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        <label>Habilitação literária<input name="education_level" defaultValue={modal.item?.education_level}/></label>
        <label>Vaga / Área de interesse<input name="desired_position" defaultValue={modal.item?.desired_position}/></label>
        <label className="full">Observações<textarea name="notes" rows={2} defaultValue={modal.item?.notes}/></label>
        <div className="form-actions full"><button type="submit" className="button primary" disabled={busy}>Guardar candidatura</button></div>
      </form>
    </Dialog>}

    {modal?.kind==='employee'&&empDetail&&<Dialog title={`Ficha · ${empDetail.user.name}`} module="Recursos Humanos" busy={busy} error={error} onClose={()=>setModal(null)}>
      <div className="equipment-group-counts" style={{marginBottom:'12px'}}>
        {([['profile','Identificação'],['documents','Documentos'],['contracts','Contratos'],['career','Carreira'],['qualifications','Habilitações']] as const).map(([k,label])=><button key={k} type="button" className={empTab===k?'active':''} onClick={()=>setEmpTab(k)}><span>{label}</span></button>)}
      </div>

      {empTab==='profile'&&<form className="form-grid" onSubmit={e=>{
        e.preventDefault();const f=e.currentTarget;
        const body={
          short_name:field(f,'short_name'),address:field(f,'address'),locality:field(f,'locality'),postal_code:field(f,'postal_code'),
          country:field(f,'country'),municipality:field(f,'municipality'),parish:field(f,'parish'),nationality:field(f,'nationality'),
          birthplace:field(f,'birthplace'),birth_date:field(f,'birth_date')||null,marital_status:field(f,'marital_status'),gender:field(f,'gender'),
          phone:field(f,'phone'),mobile:field(f,'mobile'),extension:field(f,'extension'),employee_number:field(f,'employee_number'),
          job_title:field(f,'job_title'),profession:field(f,'profession'),staff_type:field(f,'staff_type'),establishment:field(f,'establishment'),
          work_regime:field(f,'work_regime'),employment_status:field(f,'employment_status'),professional_start_date:field(f,'professional_start_date')||null,
          notes:field(f,'notes'),
        };
        void runAction(()=>api(`/api/hr/employees/${empDetail.user.id}/profile`,body,'PUT'),async()=>{await loadEmployees();await openEmployee(empDetail.user.id);});
      }}>
        <label>N.º Funcionário<input name="employee_number" defaultValue={empDetail.profile?.employee_number||''}/></label>
        <label>Situação<select name="employment_status" defaultValue={empDetail.profile?.employment_status||'active'}>{Object.entries(employmentStatuses).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        <label>Nome abreviado<input name="short_name" defaultValue={empDetail.profile?.short_name||''}/></label>
        <label>Cargo principal<input name="job_title" defaultValue={empDetail.profile?.job_title||''}/></label>
        <label>Profissão<input name="profession" defaultValue={empDetail.profile?.profession||''}/></label>
        <label>Tipo de pessoal<input name="staff_type" defaultValue={empDetail.profile?.staff_type||''}/></label>
        <label>Estabelecimento<input name="establishment" defaultValue={empDetail.profile?.establishment||'Sede — Praia'}/></label>
        <label>Regime de trabalho<input name="work_regime" defaultValue={empDetail.profile?.work_regime||''}/></label>
        <DateField label="Início de funções" name="professional_start_date" defaultValue={empDetail.profile?.professional_start_date?.slice(0,10)||''}/>
        <DateField label="Data de nascimento" name="birth_date" defaultValue={empDetail.profile?.birth_date?.slice(0,10)||''}/>
        <label>Nacionalidade<input name="nationality" defaultValue={empDetail.profile?.nationality||'Cabo-verdiana'}/></label>
        <label>Naturalidade<input name="birthplace" defaultValue={empDetail.profile?.birthplace||''}/></label>
        <label>Estado civil<input name="marital_status" defaultValue={empDetail.profile?.marital_status||''}/></label>
        <label>Género<input name="gender" defaultValue={empDetail.profile?.gender||''}/></label>
        <label className="full">Morada<input name="address" defaultValue={empDetail.profile?.address||''}/></label>
        <label>Localidade<input name="locality" defaultValue={empDetail.profile?.locality||''}/></label>
        <label>Código postal<input name="postal_code" defaultValue={empDetail.profile?.postal_code||''}/></label>
        <label>Concelho<input name="municipality" defaultValue={empDetail.profile?.municipality||''}/></label>
        <label>Freguesia<input name="parish" defaultValue={empDetail.profile?.parish||''}/></label>
        <label>País<input name="country" defaultValue={empDetail.profile?.country||'Cabo Verde'}/></label>
        <label>Telefone<input name="phone" defaultValue={empDetail.profile?.phone||''}/></label>
        <label>Telemóvel<input name="mobile" defaultValue={empDetail.profile?.mobile||''}/></label>
        <label>Extensão<input name="extension" defaultValue={empDetail.profile?.extension||''}/></label>
        <label className="full">Notas<textarea name="notes" rows={2} defaultValue={empDetail.profile?.notes||''}/></label>
        <div className="form-actions full">
          <a className="button secondary" href={`/api/hr/employees/${empDetail.user.id}/declaration.pdf`}><FileText size={16}/> Declaração PDF</a>
          <button type="submit" className="button primary" disabled={busy}>Guardar ficha</button>
        </div>
      </form>}

      {empTab==='documents'&&<div className="stack">
        {empDetail.documents.map((d:any)=><div className="simple-row" key={d.id}><strong>{employeeDocTypes[d.doc_type as keyof typeof employeeDocTypes]||d.doc_type} · {d.doc_number}</strong><small>{d.issuer||''}{d.expiry_date?` · Validade: ${day(d.expiry_date)}`:''}</small><button type="button" className="text-button" onClick={()=>void runAction(()=>api(`/api/hr/employees/${empDetail.user.id}/documents/${d.id}`,{},'DELETE'),()=>openEmployee(empDetail.user.id))}>Remover</button></div>)}
        <form className="form-grid" onSubmit={e=>{
          e.preventDefault();const f=e.currentTarget;
          void runAction(()=>api(`/api/hr/employees/${empDetail.user.id}/documents`,{doc_type:field(f,'doc_type'),doc_number:field(f,'doc_number'),issuer:field(f,'issuer'),issue_date:field(f,'issue_date')||null,expiry_date:field(f,'expiry_date')||null,notes:''}),()=>openEmployee(empDetail.user.id));
        }}>
          <label>Tipo<select name="doc_type">{Object.entries(employeeDocTypes).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
          <label>Número<input name="doc_number" required/></label>
          <label>Entidade emissora<input name="issuer"/></label>
          <DateField label="Emissão" name="issue_date"/>
          <DateField label="Validade" name="expiry_date"/>
          <div className="form-actions full"><button type="submit" className="button primary" disabled={busy}>Adicionar documento</button></div>
        </form>
      </div>}

      {empTab==='contracts'&&<div className="stack">
        {empDetail.contracts.map((c:any)=><div className="simple-row" key={c.id}><strong>{c.contract_type}{c.is_current?' (Atual)':''}</strong><small>Admissão: {day(c.admission_date)}{c.end_date?` · Fim: ${day(c.end_date)}`:''}{c.official_gazette?` · DR/BO: ${c.official_gazette}`:''}</small><button type="button" className="text-button" onClick={()=>void runAction(()=>api(`/api/hr/employees/${empDetail.user.id}/contracts/${c.id}`,{},'DELETE'),()=>openEmployee(empDetail.user.id))}>Remover</button></div>)}
        <form className="form-grid" onSubmit={e=>{
          e.preventDefault();const f=e.currentTarget;
          void runAction(()=>api(`/api/hr/employees/${empDetail.user.id}/contracts`,{contract_type:field(f,'contract_type'),employment_bond:field(f,'employment_bond'),admission_date:field(f,'admission_date'),end_date:field(f,'end_date')||null,official_gazette:field(f,'official_gazette'),is_current:true}),()=>openEmployee(empDetail.user.id));
        }}>
          <label>Tipo de contrato<input name="contract_type" placeholder="Ex.: Contrato a termo certo" required/></label>
          <label>Vínculo<input name="employment_bond" placeholder="Ex.: Quadro efetivo"/></label>
          <DateField label="Data admissão" name="admission_date" required/>
          <DateField label="Data fim" name="end_date"/>
          <label className="full">Publicação / BO / Despacho<input name="official_gazette"/></label>
          <div className="form-actions full"><button type="submit" className="button primary" disabled={busy}>Adicionar contrato</button></div>
        </form>
      </div>}

      {empTab==='career'&&<div className="stack">
        {empDetail.career.map((c:any)=><div className="simple-row" key={c.id}><strong>{c.category}{c.step_level?` · Escalão ${c.step_level}`:''}</strong><small>{day(c.start_date)}{c.end_date?` – ${day(c.end_date)}`:''}{c.reason?` · ${c.reason}`:''}</small><button type="button" className="text-button" onClick={()=>void runAction(()=>api(`/api/hr/employees/${empDetail.user.id}/career/${c.id}`,{},'DELETE'),()=>openEmployee(empDetail.user.id))}>Remover</button></div>)}
        <form className="form-grid" onSubmit={e=>{
          e.preventDefault();const f=e.currentTarget;
          void runAction(()=>api(`/api/hr/employees/${empDetail.user.id}/career`,{category:field(f,'category'),step_level:field(f,'step_level'),reason:field(f,'reason'),start_date:field(f,'start_date'),end_date:field(f,'end_date')||null,points:null}),()=>openEmployee(empDetail.user.id));
        }}>
          <label>Categoria profissional<input name="category" required/></label>
          <label>Escalão / Índice<input name="step_level"/></label>
          <DateField label="Data início" name="start_date" required/>
          <label>Motivo / Progressão<input name="reason"/></label>
          <div className="form-actions full"><button type="submit" className="button primary" disabled={busy}>Adicionar registo</button></div>
        </form>
      </div>}

      {empTab==='qualifications'&&<div className="stack">
        {empDetail.qualifications.map((q:any)=><div className="simple-row" key={q.id}><strong>{q.education_level}{q.field_of_study?` · ${q.field_of_study}`:''}</strong><small>{q.institution||''}{q.obtained_date?` · ${day(q.obtained_date)}`:''}</small><button type="button" className="text-button" onClick={()=>void runAction(()=>api(`/api/hr/employees/${empDetail.user.id}/qualifications/${q.id}`,{},'DELETE'),()=>openEmployee(empDetail.user.id))}>Remover</button></div>)}
        <form className="form-grid" onSubmit={e=>{
          e.preventDefault();const f=e.currentTarget;
          void runAction(()=>api(`/api/hr/employees/${empDetail.user.id}/qualifications`,{education_level:field(f,'education_level'),field_of_study:field(f,'field_of_study'),institution:field(f,'institution'),obtained_date:field(f,'obtained_date')||null}),()=>openEmployee(empDetail.user.id));
        }}>
          <label>Habilitação literária<input name="education_level" placeholder="Ex.: Licenciatura" required/></label>
          <label>Área<input name="field_of_study"/></label>
          <label>Instituição<input name="institution"/></label>
          <DateField label="Data obtenção" name="obtained_date"/>
          <div className="form-actions full"><button type="submit" className="button primary" disabled={busy}>Adicionar habilitação</button></div>
        </form>
      </div>}
    </Dialog>}
  </div>;
}
