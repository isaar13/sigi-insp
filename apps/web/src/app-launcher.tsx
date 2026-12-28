import React,{useEffect} from 'react';
import {ArrowRight,CarFront,ClipboardCheck,ClipboardList,FolderOpen,Headset,Home,Monitor,Package,Settings,UserRound,X} from 'lucide-react';
import type {Module,State} from '../../../packages/shared/index.js';
import {hasModule,moduleNames} from '../../../packages/shared/index.js';
import {moduleGovernance,workspaceApps,workspaceCatalog} from '../../../packages/shared/institutional.js';
import {modulePages} from './institutional.js';

const launcherModuleMeta:Record<Module,{icon:React.ReactNode;shortName:string;tone:string;integrationOnly?:boolean}>={
 transport:{icon:<CarFront size={20}/>,shortName:'Transportes',tone:'#0878bd'},
 tasks:{icon:<ClipboardCheck size={20}/>,shortName:'Tarefas',tone:'#167b83'},
 stocks:{icon:<Package size={20}/>,shortName:'Stocks',tone:'#4f46e5'},
 procurement:{icon:<ClipboardList size={20}/>,shortName:'Requisições',tone:'#0284c7'},
 processes:{icon:<FolderOpen size={20}/>,shortName:'Processos e RH',tone:'#0f766e'},
 patrimonio:{icon:<Monitor size={20}/>,shortName:'Património',tone:'#3864a0',integrationOnly:true},
 suporte:{icon:<Headset size={20}/>,shortName:'Suporte TIC',tone:'#92612a',integrationOnly:true},
};

export function AppLauncher({open,onClose,data,navigate}:{open:boolean;onClose:()=>void;data:State;navigate:(page:string)=>void}){
 useEffect(()=>{
  if(!open)return;
  const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose();};
  document.addEventListener('keydown',onKey);
  return()=>document.removeEventListener('keydown',onKey);
 },[open,onClose]);

 if(!open||!data.user)return null;

 const activeUser=data.user;
 const admin=activeUser.roles.includes('admin');
 const manager=activeUser.roles.includes('manager');
 const authorizedModules=(Object.keys(launcherModuleMeta) as Module[]).filter(
  m=>hasModule(activeUser,m)&&(!launcherModuleMeta[m].integrationOnly||data.integrations?.enabled),
 );
 const workspaces=[...(data.institutional_workspaces||[])];
 const groupOf=(code:string)=>{
  if(['conselho','consultivo','cientifico','fiscal'].includes(code))return 'Órgãos Institucionais';
  if(['cooperacao','secretariado'].includes(code))return 'Gabinetes';
  if(code==='saf')return 'Administração e Finanças (SAF)';
  return 'Serviços Técnicos';
 };
 const groupOrder=['Órgãos Institucionais','Gabinetes','Serviços Técnicos','Administração e Finanças (SAF)'];
 const groupedWorkspaces=new Map<string,typeof workspaces>();
 for(const g of groupOrder)groupedWorkspaces.set(g,[]);
 for(const w of workspaces){
  const groupName=groupOf(w.code);
  groupedWorkspaces.set(groupName,[...(groupedWorkspaces.get(groupName)||[]),w]);
 }
 const activeGroups=[...groupedWorkspaces.entries()].filter(([,items])=>items.length>0);

 const go=(page:string)=>{onClose();navigate(page);};

 return <>
  <div className="app-launcher-backdrop" onClick={onClose} aria-hidden="true"/>
  <section className="app-launcher-panel" role="dialog" aria-modal="true" aria-label="Lançador de departamentos e aplicações do INSP">
   <header className="app-launcher-header">
    <div>
     <span className="eyebrow" style={{marginBottom:'2px'}}>INSP · ESPAÇOS DE DEPARTAMENTO E APLICAÇÕES</span>
     <h2>Departamentos e Aplicações</h2>
    </div>
    <div className="app-launcher-top-links">
     <button type="button" className="text-button" onClick={()=>go('portal')}><Home size={15}/> Início</button>
     <button type="button" className="text-button" onClick={()=>go('mywork')}><UserRound size={15}/> O meu trabalho</button>
     <button type="button" className="icon-button" aria-label="Fechar lançador" onClick={onClose} style={{minWidth:'40px',minHeight:'40px',color:'#173d5b'}}><X size={18}/></button>
    </div>
   </header>

   <div className="app-launcher-body app-launcher-dept-first">
    <div className="app-launcher-depts">
     <h3>Departamentos e Serviços do INSP</h3>
     <p className="muted">Cada departamento reúne os seus serviços e aplicações enquadradas.</p>
     {!workspaces.length?<p className="muted">Sem vínculo institucional ativo. Solicite ao administrador em Estrutura e vínculos.</p>:<div className="app-launcher-dept-groups">
      {activeGroups.map(([groupName,items])=><div key={groupName} className="app-launcher-group">
       <span className="app-launcher-group-label">{groupName}</span>
       <div className="app-launcher-dept-list">
        {items.map(w=>{
         const info=workspaceApps[w.code];
         const chips=(info?.apps||[]).filter(c=>(!c.module||hasModule(activeUser,c.module))&&(!c.integrationOnly||data.integrations?.enabled));
         return <article key={w.code} className="app-dept-card">
          <button type="button" className="app-dept-link" onClick={()=>go(`area_${w.code}`)}>
           <strong>{w.name}</strong>
           <ArrowRight size={15}/>
          </button>
          {info&&<small className="app-dept-subtitle">{info.summary}</small>}
          {chips.length>0&&<div className="app-dept-chips">
           {chips.map(c=>c.page?<button type="button" key={c.label} className="app-dept-chip" onClick={()=>go(c.page!)}>{c.label}</button>:<span key={c.label} className="app-dept-chip readonly">{c.label}</span>)}
          </div>}
         </article>;
        })}
       </div>
      </div>)}
     </div>}
    </div>

    <div className="app-launcher-apps">
     <h3>Serviços comuns</h3>
     <p className="muted">Os 7 serviços partilhados por todos os departamentos.</p>
     <div className="app-launcher-tile-grid">
      {authorizedModules.map(mod=>{
       const meta=launcherModuleMeta[mod];
       const gov=moduleGovernance[mod];
       return <button type="button" key={mod} className="app-tile" onClick={()=>go(modulePages[mod])} title={moduleNames[mod]}>
        <span className="app-tile-icon" style={{background:`${meta.tone}15`,color:meta.tone}}>{meta.icon}</span>
        <strong>{meta.shortName}</strong>
        <small>{gov.ownerUnit}</small>
       </button>;
      })}
     </div>
    </div>
   </div>

   {(admin||manager)&&<footer className="app-launcher-footer">
    {admin&&<button type="button" className="text-button" onClick={()=>go('institutionaladmin')}><Settings size={14}/> Estrutura, vínculos e mandatos</button>}
    <button type="button" className="text-button" onClick={()=>go('pilot')}><ClipboardCheck size={14}/> Piloto e feedback das áreas</button>
   </footer>}
  </section>
 </>;
}
