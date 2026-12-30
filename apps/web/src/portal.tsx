import React from 'react';
import {ArrowRight,ArrowUpRight,Building2,CalendarDays,CarFront,ClipboardCheck,ShieldCheck,Package,ClipboardList,FolderOpen,Monitor,Headset,UserRound,UserX} from 'lucide-react';
import type {Module,State} from '../../../packages/shared/index.js';
import {hasModule} from '../../../packages/shared/index.js';
import {moduleGovernance} from '../../../packages/shared/institutional.js';
import {Empty} from './ui.js';

interface QuickServiceSpec{
 key:string;
 module?:Module;
 href:string;
 page:string;
 className:string;
 icon:React.ReactNode;
 category:string;
 title:string;
 actionText:string;
 cta:string;
 badge?:string;
 integrationOnly?:boolean;
}

const quickServices:QuickServiceSpec[]=[
 {
  key:'transport',
  module:'transport',
  href:'/transportes',
  page:'dashboard',
  className:'transport-module',
  icon:<CarFront size={22}/>,
  category:'MOBILIDADE',
  title:'Transportes',
  actionText:'Pedir viatura e acompanhar saídas',
  cta:'Abrir',
 },
 {
  key:'tasks',
  module:'tasks',
  href:'/tarefas',
  page:'taskdashboard',
  className:'tasks-module',
  icon:<ClipboardCheck size={22}/>,
  category:'TAREFAS',
  title:'Tarefas',
  actionText:'Ver prazos e entregar tarefas',
  cta:'Abrir',
 },
 {
  key:'procurement',
  module:'procurement',
  href:'/requisicoes',
  page:'procurementdashboard',
  className:'procurement-module',
  icon:<ClipboardList size={22}/>,
  category:'COMPRAS',
  title:'Requisições',
  actionText:'Submeter e acompanhar pedidos de bens',
  cta:'Abrir',
 },
 {
  key:'processes',
  module:'processes',
  href:'/processos',
  page:'processdashboard',
  className:'processes-module',
  icon:<FolderOpen size={22}/>,
  category:'EXPEDIENTE',
  title:'Expediente e ofícios',
  actionText:'Protocolo, correspondência e requerimentos',
  cta:'Abrir',
 },
 {
  key:'stocks',
  module:'stocks',
  href:'/stocks',
  page:'stockdashboard',
  className:'stocks-module',
  icon:<Package size={22}/>,
  category:'MATERIAIS',
  title:'Stocks',
  actionText:'Consultar e pedir materiais autorizados',
  cta:'Abrir',
 },
 {
  key:'patrimonio',
  module:'patrimonio',
  href:'/patrimonio',
  page:'patrimonio',
  className:'patrimonio-module',
  icon:<Monitor size={22}/>,
  category:'EQUIPAMENTOS',
  title:'Património',
  actionText:'Ver equipamentos atribuídos (Snipe-IT)',
  cta:'Abrir',
  badge:'Integrado',
  integrationOnly:true,
 },
 {
  key:'suporte',
  module:'suporte',
  href:'/suporte',
  page:'suporte',
  className:'suporte-module',
  icon:<Headset size={22}/>,
  category:'ASSISTÊNCIA',
  title:'Suporte TIC',
  actionText:'Abrir pedido de assistência (osTicket)',
  cta:'Abrir',
  badge:'Integrado',
  integrationOnly:true,
 },
];

const deptSummaries:Record<string,{summary:string;subunits:string[];specialLinks?:{label:string;page:string;module?:Module}[]}>={
 conselho:{summary:'Direção estratégica, deliberações e painel executivo',subunits:['Conselho Diretivo']},
 consultivo:{summary:'Sessões multissetoriais e pareceres One Health',subunits:['Conselho Consultivo']},
 cientifico:{summary:'Avaliação de protocolos, agenda científica e ética',subunits:['Conselho Científico']},
 fiscal:{summary:'Pareceres sobre contas e fiscalização patrimonial',subunits:['Fiscal Único'],specialLinks:[{label:'Auditoria',page:'audit'}]},
 cooperacao:{summary:'Parceiros internacionais, acordos e projetos',subunits:['GCDI']},
 secretariado:{summary:'Expediente da presidência, assessoria jurídica e despachos',subunits:['GSA']},
 investigacao:{summary:'Investigação, ciência, inovação e formação (FETP)',subunits:['Investigação, Ciência e Inovação','Formação e Capacitação em Saúde Pública']},
 observatorio:{summary:'Indicadores, fontes de dados e painéis estatísticos',subunits:['ONS']},
 promocao:{summary:'Governação, literacia e comunicação de risco',subunits:['Governação e Literacia em Saúde','Prevenção e Comunicação de Risco']},
 laboratorios:{summary:'6 laboratórios de referência, EQA e equipamentos',subunits:['Entomologia','Água e Alimentos','Virologia','Parasitologia','Microbiologia','Sequenciação Genómica']},
 vigilancia:{summary:'Vigilância epidemiológica, emergências e resíduos',subunits:['Vigilância e Determinantes','COESP','Resíduos Hospitalares']},
 saf:{summary:'Administração, finanças, compras, stocks, frota e RH',subunits:['DGAFP · Adm., Financeira e Patrimonial','DGRH · Recursos Humanos'],specialLinks:[{label:'Recursos Humanos (DGRH)',page:'processhr',module:'processes'}]},
};

export function PortalHome({data,navigate}:{data:State;navigate:(page:string)=>void}){
 const isHrUser=hasModule(data.user,'processes')&&Boolean(data.user?.process_grants?.some(g=>(g.role==='hr'||g.role==='hr_director')&&(!g.expires_at||new Date(g.expires_at)>new Date())));
 const visibleServices=quickServices.filter(s=>(!s.module||hasModule(data.user,s.module))&&(!s.integrationOnly||data.integrations?.enabled));
 const workspaces=[...(data.institutional_workspaces||[])];
 const groupOf=(code:string)=>{
  if(['conselho','consultivo','cientifico','fiscal'].includes(code))return 'Órgãos Institucionais';
  if(['cooperacao','secretariado'].includes(code))return 'Gabinetes';
  if(code==='saf')return 'Administração e Finanças';
  return 'Serviços Técnicos';
 };
 const groupOrder=['Órgãos Institucionais','Gabinetes','Serviços Técnicos','Administração e Finanças'];
 const grouped=new Map<string,typeof workspaces>();
 for(const g of groupOrder)grouped.set(g,[]);
 for(const w of workspaces){
  const g=groupOf(w.code);
  grouped.set(g,[...(grouped.get(g)||[]),w]);
 }
 const activeGroups=[...grouped.entries()].filter(([,items])=>items.length>0);

 return <div className="portal-home">
  <section className="panel portal-personal-panel" style={{marginBottom:'16px'}}>
   <div className="portal-personal-head">
    <span className="portal-tag">O MEU ESPAÇO</span>
    <span className="muted" style={{fontSize:'12.5px'}}>Resumo pessoal e pedidos de RH da sua conta.</span>
   </div>
   <div className="portal-personal-grid">
    <a href="/meu-trabalho" className="portal-personal-card" onClick={e=>{e.preventDefault();navigate('mywork');}}>
     <span className="portal-personal-icon"><UserRound size={18}/></span>
     <div className="portal-personal-text">
      <strong>O meu trabalho</strong>
      <small>Pedidos ativos, documentos e alertas</small>
     </div>
     <ArrowUpRight size={15} className="portal-personal-arrow"/>
    </a>
    {hasModule(data.user,'processes')&&<a href="/processos/ferias" className="portal-personal-card" onClick={e=>{e.preventDefault();navigate('processleave');}}>
     <span className="portal-personal-icon"><CalendarDays size={18}/></span>
     <div className="portal-personal-text">
      <strong>As minhas férias</strong>
      <small>Planear férias e ver aprovações</small>
     </div>
     <ArrowUpRight size={15} className="portal-personal-arrow"/>
    </a>}
    {hasModule(data.user,'processes')&&<a href="/processos/ausencias" className="portal-personal-card" onClick={e=>{e.preventDefault();navigate('processabsence');}}>
     <span className="portal-personal-icon"><UserX size={18}/></span>
     <div className="portal-personal-text">
      <strong>As minhas ausências</strong>
      <small>Comunicar e justificar ausências</small>
     </div>
     <ArrowUpRight size={15} className="portal-personal-arrow"/>
    </a>}
   </div>
  </section>

  <section className="panel" style={{marginBottom:'24px'}}>
   <div className="section-heading" style={{marginBottom:'16px'}}>
    <div>
     <span className="portal-tag">ACESSO DIÁRIO</span>
     <h2 style={{fontSize:'clamp(20px,2vw,26px)',margin:'8px 0 4px'}}>Serviços comuns</h2>
     <p className="muted" style={{margin:0}}>Módulos partilhados por todos os departamentos para criar e gerir pedidos.</p>
    </div>
   </div>
   <div className="portal-services-grid">
    {visibleServices.map(s=>{
     const gov=s.module?moduleGovernance[s.module]:null;
     const tooltip=gov?`${s.title} · Tutela: ${gov.ownerUnit}`:s.title;
     return <a key={s.key} href={s.href} title={tooltip} className={`module-card ${s.className} portal-service-card`} onClick={e=>{e.preventDefault();navigate(s.page);}}>
      <div className="portal-service-top">
       <span className="module-icon">{s.icon}</span>
       <div className="portal-service-badges">
        <span className="module-number">{s.category}</span>
        {s.badge&&<span className="service-badge">{s.badge}</span>}
       </div>
      </div>
      <h3>{s.title}</h3>
      <p className="portal-service-desc">{s.actionText}</p>
      <div className="portal-service-cta"><span>{s.cta}</span><ArrowUpRight size={15}/></div>
     </a>;
    })}
   </div>
  </section>

  <section className="panel dept-workspace-section">
   <div className="section-heading" style={{marginBottom:'18px'}}>
    <div>
     <span className="portal-tag">ORGANOGRAMA · ESPAÇOS DE GESTÃO</span>
     <h2 style={{fontSize:'clamp(20px,2vw,26px)',margin:'8px 0 4px'}}>Departamentos e Serviços</h2>
     <p className="muted" style={{margin:0}}>Entre no espaço de cada unidade para gerir os seus registos, subunidades e indicadores próprios.</p>
    </div>
   </div>
   {!workspaces.length?<Empty title="Sem departamentos atribuídos" text="Solicite ao administrador o vínculo à sua unidade em Estrutura institucional."/>:<div className="dept-workspace-groups">
    {[...activeGroups].map(([groupName,items])=><div key={groupName} className="dept-group-block">
     <span className="app-launcher-group-label">{groupName}</span>
     <div className={`dept-workspace-grid ${items.length===4?'cols-4':items.length===5?'cols-3':items.length===2?'cols-2':items.length===1?'cols-1':''}`}>
      {items.map(w=>{
       const info=deptSummaries[w.code];
       const showSubunits=(info?.subunits.length||0)>1;
       const links=(info?.specialLinks||[]).filter(l=>{
        if(l.page==='processhr')return isHrUser;
        return !l.module||hasModule(data.user,l.module);
       });
       return <article className="dept-workspace-card" key={w.code}>
        <div className="dept-card-head">
         <span className="dept-card-icon"><Building2 size={20}/></span>
         <div>
          <h3>{w.name}</h3>
          <p>{info?.summary}</p>
         </div>
        </div>
        {showSubunits&&<div className="dept-subunits">
         {info!.subunits.map(sub=><span key={sub}>{sub}</span>)}
        </div>}
        {links.length>0&&<div className="dept-apps-block">
         <div className="app-dept-chips">
          {links.map(l=><button type="button" key={l.label} className="app-dept-chip" onClick={()=>navigate(l.page)}>{l.label}</button>)}
         </div>
        </div>}
        <div className="dept-card-footer">
         <a href={`/areas/${w.code}`} onClick={e=>{e.preventDefault();navigate(`area_${w.code}`);}}>Abrir espaço <ArrowRight size={16}/></a>
        </div>
       </article>;
      })}
     </div>
    </div>)}
   </div>}
  </section>

  <div className="portal-access"><ShieldCheck size={21}/><p><strong>Organização clara entre uso e gestão.</strong><br/>Em cima estão os serviços do dia a dia usados por todos; em baixo estão os espaços de gestão de cada departamento do Instituto.</p></div>
 </div>;
}
