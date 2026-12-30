import React,{useEffect,useState} from 'react';
import {Download,Eye,FileText,Plus,Settings,Upload,UserRound,GraduationCap,Briefcase,CalendarCheck,Lock,Unlock,CalendarDays,ShieldCheck} from 'lucide-react';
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
import {ActionIconButton,ActionRow,Dialog,Empty,PaginationBar,PdfPreviewModal,paginateItems} from './ui.js';
import {DateField} from './date-time-field.js';
import {ProcessesArea} from './processes.js';
import {HrEmployeeDossier} from './hr-dossier.js';
import {HrAuxAdminPanel} from './hr-aux-admin.js';
import {HrEffectivenessPanel} from './hr-effectiveness.js';
import {HrInternshipsPanel} from './hr-internships.js';
import {HrApplicationsPanel} from './hr-applications.js';
import {UnderlineTabs} from './page-layout.js';
import {InlineAlert,RestrictedAccess} from './notice.js';

type Tab='leave'|'absence'|'effectiveness'|'internships'|'applications'|'employees'|'aux';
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
  const [intPage,setIntPage]=useState(1),[intSize,setIntSize]=useState(12);
  const [appPage,setAppPage]=useState(1),[appSize,setAppSize]=useState(12);
  const [empPage,setEmpPage]=useState(1),[empSize,setEmpSize]=useState(12);
  const [previewDoc,setPreviewDoc]=useState<{title:string;url:string}|null>(null);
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
    const fn=tab==='effectiveness'?()=>Promise.all([loadEffectiveness(),loadEmployees()]):tab==='internships'?loadInternships:tab==='applications'?loadApplications:loadEmployees;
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
  if(!access.is_hr)return <RestrictedAccess
    title="Acesso restrito"
    description="Não tem permissão para aceder à área de gestão de Recursos Humanos."
    responsible="Departamento de Gestão dos Recursos Humanos (DGRH) / Administrador do sistema"
    guidance="Esta secção é reservada à equipa autorizada de Recursos Humanos. Caso necessite de aceder para exercer as suas funções, solicite a atribuição do perfil junto da Direção de RH ou do Administrador. Para consultar os seus próprios pedidos de férias ou ausências, use «O meu espaço» no Início."
  />;

  const filteredEmployees=employees.filter(e=>`${e.name} ${e.email} ${e.department||''} ${e.employee_number} ${e.job_title}`.toLowerCase().includes(empSearch.trim().toLowerCase()));
  const pagedInternships=paginateItems(internships,intPage,intSize);
  const pagedApplications=paginateItems(applications,appPage,appSize);
  const pagedEmployees=paginateItems(filteredEmployees,empPage,empSize);

  return <div className="stack hr-unified">
    {error&&<InlineAlert tone="error" title="Não foi possível concluir a operação." message={error}/>}
    {notice&&<InlineAlert tone="success" title="Operação realizada com sucesso." message={notice}/>}

    <UnderlineTabs
      ariaLabel="Atividades de Recursos Humanos"
      activeKey={tab}
      onChange={k=>setTab(k as Tab)}
      items={[
        {key:'effectiveness',label:'Efetividade',icon:<CalendarCheck size={16}/>},
        {key:'leave',label:'Férias',icon:<CalendarDays size={16}/>},
        {key:'absence',label:'Ausências',icon:<ShieldCheck size={16}/>},
        {key:'internships',label:'Estagiários',icon:<GraduationCap size={16}/>},
        ...(access.global?[{key:'applications' as Tab,label:'Candidaturas',icon:<Briefcase size={16}/>}] : []),
        {key:'employees',label:'Colaboradores',icon:<UserRound size={16}/>},
        ...(state.user?.roles?.includes('admin')?[{key:'aux' as Tab,label:'Tabelas Auxiliares',icon:<Settings size={16}/>}] : []),
      ]}
    />

    {tab==='aux'&&<HrAuxAdminPanel/>}

    {tab==='leave'&&<ProcessesArea state={state} initialGroup="leave"/>}
    {tab==='absence'&&<ProcessesArea state={state} initialGroup="absence"/>}

    {tab==='effectiveness'&&<HrEffectivenessPanel
      year={year}
      month={month}
      deductAuthorized={deductAuthorized}
      report={report}
      employees={employees}
      access={access}
      csrf={state.csrf}
      onYear={setYear}
      onMonth={setMonth}
      onDeduct={setDeductAuthorized}
      onReload={loadEffectiveness}
      onPreview={(title,url)=>setPreviewDoc({title,url})}
      onMessage={m=>{setNotice(m);setError('');}}
      onError={e=>{setError(e);setNotice('');}}
    />}

    {tab==='internships'&&<HrInternshipsPanel
      departments={state.departments}
      csrf={state.csrf}
      onPreview={(title,url)=>setPreviewDoc({title,url})}
      onMessage={m=>{setNotice(m);setError('');}}
      onError={e=>{setError(e);setNotice('');}}
    />}

    {tab==='applications'&&access.global&&<HrApplicationsPanel
      csrf={state.csrf}
      onPreview={(title,url)=>setPreviewDoc({title,url})}
      onMessage={m=>{setNotice(m);setError('');}}
      onError={e=>{setError(e);setNotice('');}}
    />}

    {tab==='employees'&&<section className="panel">
      <div className="section-heading">
        <div>
          <h2>Fichas de Colaboradores</h2>
          <p className="muted">Cadastro administrativo não salarial (identificação, documentos, contratos, carreira, habilitações e declarações PDF).</p>
        </div>
        <div className="process-toolbar">
          <input type="search" placeholder="Pesquisar colaborador…" value={empSearch} onChange={e=>{setEmpSearch(e.target.value);setEmpPage(1);}}/>
        </div>
      </div>

      {filteredEmployees.length?<div style={{overflowX:'auto'}}>
        <table className="data-table data-table-compact" style={{width:'100%'}}>
          <thead><tr><th>Colaborador</th><th>Departamento</th><th>Cargo / Vínculo</th><th>Estado</th><th style={{textAlign:'center'}}>Docs</th><th className="sticky-actions" style={{textAlign:'right'}}>Ações</th></tr></thead>
          <tbody>
            {pagedEmployees.items.map(emp=><tr key={emp.user_id}>
              <td style={{whiteSpace:'normal',maxWidth:'260px'}}><strong>{emp.name}</strong><div className="muted" style={{fontSize:'12px',overflowWrap:'anywhere'}}>{emp.employee_number?`N.º ${emp.employee_number} · `:''}{emp.email}</div></td>
              <td style={{whiteSpace:'normal',maxWidth:'260px'}} title={emp.department||undefined}>{emp.department||'—'}</td>
              <td style={{whiteSpace:'normal',maxWidth:'180px'}}>{emp.job_title||emp.contract_type||'—'}{emp.job_title&&emp.contract_type?<div className="muted" style={{fontSize:'12px'}}>{emp.contract_type}{emp.admission_date?` · ${day(emp.admission_date)}`:''}</div>:emp.admission_date?<div className="muted" style={{fontSize:'12px'}}>{day(emp.admission_date)}</div>:null}</td>
              <td style={{whiteSpace:'nowrap'}}><span className={`process-state ${emp.employment_status==='active'?'approved':'analysis'}`}>{employmentStatuses[emp.employment_status]}</span></td>
              <td style={{textAlign:'center',whiteSpace:'nowrap'}}>{emp.expiring_docs>0?<strong style={{color:'#b45309'}} title={`${emp.expiring_docs} documento(s) a expirar`}>{emp.expiring_docs}</strong>:<span className="muted">—</span>}</td>
              <td className="sticky-actions" style={{textAlign:'right'}}>
                <ActionRow>
                  <ActionIconButton variant="view" label={`Abrir ficha de ${emp.name}`} onClick={()=>void openEmployee(emp.user_id)}/>
                  <ActionIconButton variant="download" label={`Pré-visualizar declaração PDF de ${emp.name}`} onClick={()=>setPreviewDoc({title:`Declaração · ${emp.name}`,url:`/api/hr/employees/${emp.user_id}/declaration.pdf`})}/>
                </ActionRow>
              </td>
            </tr>)}
          </tbody>
        </table>
        <PaginationBar {...pagedEmployees} label="colaboradores" singularLabel="colaborador" onPageChange={setEmpPage} onPageSizeChange={v=>{setEmpSize(v);setEmpPage(1);}}/>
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

    {modal?.kind==='employee'&&empDetail&&<HrEmployeeDossier
      empDetail={empDetail}
      csrf={state.csrf}
      onClose={()=>setModal(null)}
      onRefresh={async()=>{await openEmployee(empDetail.user.id);await loadEmployees();}}
      onPreview={(title,url)=>setPreviewDoc({title,url})}
      onMessage={msg=>{setNotice(msg);setError('');}}
    />}
    {previewDoc&&<PdfPreviewModal title={previewDoc.title} url={previewDoc.url} onClose={()=>setPreviewDoc(null)}/>}
  </div>;
}
