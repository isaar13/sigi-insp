import React,{useEffect,useRef,useState} from 'react';
import {X,Clock3,Grid2X2,LayoutGrid,List,ChevronLeft,ChevronRight,Eye,Pencil,Archive,Trash2,Download} from 'lucide-react';
import {statuses} from '../../../packages/shared/index.js';

export type CollectionView='cards'|'list';
export function paginateItems<T>(items:T[],page:number,pageSize:number){
 const pageCount=Math.max(1,Math.ceil(items.length/pageSize)),currentPage=Math.min(page,pageCount);
 const start=items.length?(currentPage-1)*pageSize+1:0,end=Math.min(currentPage*pageSize,items.length);
 return {items:items.slice(start?start-1:0,end),page:currentPage,pageCount,pageSize,start,end,total:items.length};
}
export function CollectionControls({view,onViewChange,page,pageCount,pageSize,onPageChange,onPageSizeChange,start,end,total,label,showView=true,showViewLabels=false,singularLabel}:{view:CollectionView;onViewChange:(view:CollectionView)=>void;page:number;pageCount:number;pageSize:number;onPageChange:(page:number)=>void;onPageSizeChange:(size:number)=>void;start:number;end:number;total:number;label:string;showView?:boolean;showViewLabels?:boolean;singularLabel?:string}){
 return <div className="collection-controls">
  {showView&&<div className="collection-view-toggle" role="group" aria-label="Modo de visualização">
   <button type="button" className={view==='cards'?'active':''} aria-label="Vista de cartões" aria-pressed={view==='cards'} title="Vista de cartões" onClick={()=>onViewChange('cards')}><Grid2X2 size={17}/>{showViewLabels&&<span>Cartões</span>}</button>
   <button type="button" className={view==='list'?'active':''} aria-label="Vista de lista" aria-pressed={view==='list'} title="Vista de lista" onClick={()=>onViewChange('list')}><List size={18}/>{showViewLabels&&<span>Lista</span>}</button>
  </div>}
  <p className="collection-count" aria-live="polite">{total?`A mostrar ${start}–${end} de ${total} ${total===1?(singularLabel||label):label}`:`0 ${label}`}</p>
  <label className="collection-page-size">Por página<select aria-label={`Resultados por página: ${label}`} value={pageSize} onChange={event=>onPageSizeChange(Number(event.target.value))}><option value={12}>12</option><option value={24}>24</option><option value={48}>48</option></select></label>
  <nav className="collection-pagination" aria-label={`Paginação de ${label}`}><button type="button" className="icon-button" aria-label="Página anterior" disabled={page<=1} onClick={()=>onPageChange(page-1)}><ChevronLeft size={18}/></button><span>Página <strong>{page} de {pageCount}</strong></span><button type="button" className="icon-button" aria-label="Página seguinte" disabled={page>=pageCount} onClick={()=>onPageChange(page+1)}><ChevronRight size={18}/></button></nav>
 </div>;
}
export function Logo(){return <img className="logo" src="/logo-insp.png" alt="INSP — Instituto Nacional de Saúde Pública, Cabo Verde"/>;}
export function Status({value}:{value:string}){return <span className={`status ${value}`}><span/>{statuses[value as keyof typeof statuses]||({available:'Disponível',maintenance:'Em manutenção',inactive:'Inativa',active:'Ativo'} as Record<string,string>)[value]||value}</span>;}
export function Dialog({title,subtitle,onClose,children,busy=false,error,module='Gestão de Transportes',size='md'}:{title:string;subtitle?:string;onClose:()=>void;children:React.ReactNode;busy?:boolean;error?:string;module?:string;size?:'md'|'lg'}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{ref.current?.showModal();return()=>ref.current?.close();},[]);
 return <dialog ref={ref} className={`base-modal ${size==='lg'?'is-lg':''}`} onCancel={e=>{e.preventDefault();if(!busy)onClose();}} onClick={e=>{if(e.target===e.currentTarget&&!busy)onClose();}} aria-labelledby="dialog-title">
  <div className="dialog-head base-modal-head">
   <div>
    <div className="eyebrow">INSP · {module.toLocaleUpperCase('pt')}</div>
    <h2 id="dialog-title">{title}</h2>
    {subtitle&&<p className="base-modal-subtitle">{subtitle}</p>}
   </div>
   <button type="button" className="icon-button base-modal-close" onClick={onClose} disabled={busy} aria-label="Fechar"><X size={20} strokeWidth={1.6}/></button>
  </div>
  <div className="base-modal-body">
   {error&&<div className="inline-error" role="alert" style={{marginBottom:'16px'}}>{error}</div>}
   {children}
  </div>
 </dialog>;
}

export function BaseFormModal({
 title,
 subtitle,
 module='INSP',
 size='md',
 busy=false,
 error,
 formId,
 submitLabel='Guardar',
 cancelLabel='Cancelar',
 onClose,
 onSubmit,
 children,
}:{
 title:string;
 subtitle?:string;
 module?:string;
 size?:'md'|'lg';
 busy?:boolean;
 error?:string;
 formId:string;
 submitLabel?:string;
 cancelLabel?:string;
 onClose:()=>void;
 onSubmit:(e:React.FormEvent<HTMLFormElement>)=>void;
 children:React.ReactNode;
}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{ref.current?.showModal();return()=>ref.current?.close();},[]);
 return <dialog ref={ref} className={`base-modal ${size==='lg'?'is-lg':''}`} onCancel={e=>{e.preventDefault();if(!busy)onClose();}} onClick={e=>{if(e.target===e.currentTarget&&!busy)onClose();}} aria-labelledby="dialog-title">
  <div className="dialog-head base-modal-head">
   <div>
    <div className="eyebrow">INSP · {module.toLocaleUpperCase('pt')}</div>
    <h2 id="dialog-title">{title}</h2>
    {subtitle&&<p className="base-modal-subtitle">{subtitle}</p>}
   </div>
   <button type="button" className="icon-button base-modal-close" onClick={onClose} disabled={busy} aria-label="Fechar"><X size={20} strokeWidth={1.6}/></button>
  </div>
  <form id={formId} className="base-modal-form" onSubmit={onSubmit}>
   <div className="base-modal-body">
    {error&&<div className="inline-error" role="alert" style={{marginBottom:'16px'}}>{error}</div>}
    <div className="base-form-grid">{children}</div>
   </div>
   <div className="base-modal-foot">
    <button type="button" className="button secondary" disabled={busy} onClick={onClose}>{cancelLabel}</button>
    <button type="submit" form={formId} className="button primary" disabled={busy}>{submitLabel}</button>
   </div>
  </form>
 </dialog>;
}

export function FormSection({title,children}:{title:string;children:React.ReactNode}){
 return <section className="form-section full">
  <h3 className="form-section-title">{title}</h3>
  <div className="base-form-grid">{children}</div>
 </section>;
}

export type ActionIconVariant='view'|'edit'|'archive'|'delete'|'download';
const actionIcons:Record<ActionIconVariant,React.ReactNode>={
 view:<Eye size={16} strokeWidth={1.5}/>,
 edit:<Pencil size={16} strokeWidth={1.5}/>,
 archive:<Archive size={16} strokeWidth={1.5}/>,
 delete:<Trash2 size={16} strokeWidth={1.5}/>,
 download:<Download size={16} strokeWidth={1.5}/>,
};
export function ActionIconButton({
 variant,
 label,
 onClick,
 disabled=false,
 href,
}:{
 variant:ActionIconVariant;
 label:string;
 onClick?:()=>void;
 disabled?:boolean;
 href?:string;
}){
 const cls=`action-icon-btn is-${variant}`;
 if(href){
  return <a className={cls} href={href} title={label} aria-label={label}>{actionIcons[variant]}</a>;
 }
 return <button type="button" className={cls} title={label} aria-label={label} disabled={disabled} onClick={onClick}>{actionIcons[variant]}</button>;
}
export function ActionRow({children}:{children:React.ReactNode}){
 return <div className="action-row">{children}</div>;
}

export function PdfPreviewModal({
 title,
 url,
 downloadUrl,
 onClose,
}:{
 title:string;
 url:string;
 downloadUrl?:string;
 onClose:()=>void;
}){
 const ref=useRef<HTMLDialogElement>(null);
 const frameRef=useRef<HTMLIFrameElement>(null);
 useEffect(()=>{ref.current?.showModal();return()=>ref.current?.close();},[]);
 const inlineUrl=url.includes('?')?`${url}&inline=1`:`${url}?inline=1`;
 const dlUrl=downloadUrl||url;
 const handlePrint=()=>{
  try{
   const win=frameRef.current?.contentWindow;
   if(win){win.focus();win.print();return;}
  }catch{/* fallback */}
  window.open(inlineUrl,'_blank','noopener,noreferrer');
 };
 return <dialog ref={ref} className="base-modal pdf-preview-modal" onCancel={e=>{e.preventDefault();onClose();}} onClick={e=>{if(e.target===e.currentTarget)onClose();}} aria-labelledby="pdf-preview-title">
  <div className="dialog-head base-modal-head">
   <div style={{minWidth:0}}>
    <div className="eyebrow">INSP · PRÉ-VISUALIZAÇÃO DE DOCUMENTO</div>
    <h2 id="pdf-preview-title" style={{whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{title}</h2>
   </div>
   <div style={{display:'flex',alignItems:'center',gap:'8px',flexShrink:0}}>
    <button type="button" className="button secondary" style={{padding:'7px 12px',fontSize:'12.5px'}} onClick={handlePrint}>Imprimir</button>
    <a className="button primary" style={{padding:'7px 12px',fontSize:'12.5px'}} href={dlUrl} download><Download size={14} strokeWidth={1.6}/> Descarregar</a>
    <a className="button secondary" style={{padding:'7px 12px',fontSize:'12.5px'}} href={inlineUrl} target="_blank" rel="noopener noreferrer">Novo separador</a>
    <button type="button" className="icon-button base-modal-close" onClick={onClose} aria-label="Fechar pré-visualização"><X size={20} strokeWidth={1.6}/></button>
   </div>
  </div>
  <div className="pdf-preview-body">
   <iframe ref={frameRef} src={inlineUrl} title={title} className="pdf-preview-frame"/>
  </div>
 </dialog>;
}

export type ListingView='table'|'cards';
export function usePersistentView(storageKey:string,defaultView:ListingView='table'):[ListingView,(v:ListingView)=>void]{
 const [view,setViewState]=useState<ListingView>(()=>{
  try{
   const saved=localStorage.getItem(storageKey);
   if(saved==='table'||saved==='cards')return saved;
  }catch{/* ignore */}
  return defaultView;
 });
 const setView=(next:ListingView)=>{
  setViewState(next);
  try{localStorage.setItem(storageKey,next);}catch{/* ignore */}
 };
 return [view,setView];
}

export function ViewSwitcher({view,onChange}:{view:ListingView;onChange:(v:ListingView)=>void}){
 return <div className="view-switcher" role="group" aria-label="Alternar modo de visualização">
  <button type="button" className={view==='table'?'is-active':''} title="Vista de tabela" aria-label="Vista de tabela" aria-pressed={view==='table'} onClick={()=>onChange('table')}>
   <List size={16} strokeWidth={1.6}/>
  </button>
  <button type="button" className={view==='cards'?'is-active':''} title="Vista de cartões" aria-label="Vista de cartões" aria-pressed={view==='cards'} onClick={()=>onChange('cards')}>
   <LayoutGrid size={16} strokeWidth={1.6}/>
  </button>
 </div>;
}

export function PaginationBar({
 page,
 pageCount,
 pageSize,
 total,
 start,
 end,
 label='registos',
 singularLabel='registo',
 onPageChange,
 onPageSizeChange,
}:{
 page:number;
 pageCount:number;
 pageSize:number;
 total:number;
 start:number;
 end:number;
 label?:string;
 singularLabel?:string;
 onPageChange:(p:number)=>void;
 onPageSizeChange:(s:number)=>void;
}){
 const pages:number[]=[];
 const maxButtons=5;
 let from=Math.max(1,page-Math.floor(maxButtons/2));
 let to=Math.min(pageCount,from+maxButtons-1);
 if(to-from+1<maxButtons)from=Math.max(1,to-maxButtons+1);
 for(let i=from;i<=to;i++)pages.push(i);
 return <div className="pagination-bar">
  <p className="pagination-summary" aria-live="polite">
   {total?`A mostrar ${start}–${end} de ${total} ${total===1?singularLabel:label}`:`0 ${label}`}
  </p>
  <div className="pagination-controls">
   <select className="pagination-size" aria-label={`Itens por página: ${label}`} value={pageSize} onChange={e=>onPageSizeChange(Number(e.target.value))}>
    <option value={12}>12 / pág.</option>
    <option value={24}>24 / pág.</option>
    <option value={48}>48 / pág.</option>
   </select>
   <nav className="pagination-nav" aria-label={`Paginação de ${label}`}>
    <button type="button" className="pagination-btn" aria-label="Página anterior" title="Página anterior" disabled={page<=1} onClick={()=>onPageChange(page-1)}>
     <ChevronLeft size={15}/>
    </button>
    {pages.map(p=><button key={p} type="button" className={`pagination-btn ${p===page?'is-active':''}`} aria-current={p===page?'page':undefined} onClick={()=>onPageChange(p)}>{p}</button>)}
    <button type="button" className="pagination-btn" aria-label="Página seguinte" title="Página seguinte" disabled={page>=pageCount} onClick={()=>onPageChange(page+1)}>
     <ChevronRight size={15}/>
    </button>
   </nav>
  </div>
 </div>;
}
export function Empty({title='Ainda sem registos',text='Os registos vão aparecer aqui.'}:{title?:string;text?:string}){return <div className="empty"><span className="empty-icon"><Clock3 size={25}/></span><h3>{title}</h3><p>{text}</p></div>;}
export function SkeletonCards({label='A carregar os indicadores…',count=3}:{label?:string;count?:number}) {
  return <div className="skeleton-section" role="status" aria-live="polite" aria-label={label} aria-busy="true">
    <span className="sr-only">{label}</span>
    <div className="stats">{Array.from({length:count},(_,index)=><div className="skeleton-card" aria-hidden="true" key={index}><span className="skeleton-line skeleton-title"/><span className="skeleton-line skeleton-number"/><span className="skeleton-line skeleton-caption"/></div>)}</div>
  </div>;
}
export function PageSkeleton(){return <div className="page-skeleton"><SkeletonCards/><div className="skeleton-list" aria-hidden="true"><span className="skeleton-line"/><span className="skeleton-line"/><span className="skeleton-line"/></div></div>;}
export function CarArt(){return <svg className="car-art" viewBox="0 0 340 145" aria-hidden="true"><ellipse cx="170" cy="126" rx="129" ry="7" fill="#dceaf5"/><path d="m37 94 12-33q3-10 19-12l43-3 31-28q5-5 15-5h62q12 0 18 10l22 32 37 8q15 3 17 18l1 27H30V96q0-9 7-10" fill="#c3dcee"/><path d="m122 49 28-27h31v27Zm69-27h25q8 0 13 8l13 19h-51Z" fill="#6eabcf"/><path d="M35 90h269M265 69h30" stroke="#4389b5" strokeWidth="4"/><circle cx="86" cy="109" r="21" fill="#245a7e"/><circle cx="254" cy="109" r="21" fill="#245a7e"/><circle cx="86" cy="109" r="11" fill="#f5faff"/><circle cx="254" cy="109" r="11" fill="#f5faff"/></svg>;}
