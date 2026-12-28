import React,{useEffect,useRef} from 'react';
import {X,Clock3,Grid2X2,List,ChevronLeft,ChevronRight} from 'lucide-react';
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
export function Dialog({title,onClose,children,busy=false,error,module='Gestão de Transportes'}:{title:string;onClose:()=>void;children:React.ReactNode;busy?:boolean;error?:string;module?:string}){const ref=useRef<HTMLDialogElement>(null);useEffect(()=>{ref.current?.showModal();return()=>ref.current?.close();},[]);return <dialog ref={ref} onCancel={e=>{e.preventDefault();if(!busy)onClose();}} onClick={e=>{if(e.target===e.currentTarget&&!busy)onClose();}} aria-labelledby="dialog-title"><div className="dialog-head"><div><div className="eyebrow">INSP · {module.toLocaleUpperCase('pt')}</div><h2 id="dialog-title">{title}</h2></div><button className="icon-button" onClick={onClose} disabled={busy} aria-label="Fechar"><X size={20}/></button></div>{error&&<div className="inline-error" role="alert">{error}</div>}{children}</dialog>;}
export function Empty({title='Ainda sem registos',text='Os registos vão aparecer aqui.'}:{title?:string;text?:string}){return <div className="empty"><span className="empty-icon"><Clock3 size={25}/></span><h3>{title}</h3><p>{text}</p></div>;}
export function SkeletonCards({label='A carregar os indicadores…',count=3}:{label?:string;count?:number}) {
  return <div className="skeleton-section" role="status" aria-live="polite" aria-label={label} aria-busy="true">
    <span className="sr-only">{label}</span>
    <div className="stats">{Array.from({length:count},(_,index)=><div className="skeleton-card" aria-hidden="true" key={index}><span className="skeleton-line skeleton-title"/><span className="skeleton-line skeleton-number"/><span className="skeleton-line skeleton-caption"/></div>)}</div>
  </div>;
}
export function PageSkeleton(){return <div className="page-skeleton"><SkeletonCards/><div className="skeleton-list" aria-hidden="true"><span className="skeleton-line"/><span className="skeleton-line"/><span className="skeleton-line"/></div></div>;}
export function CarArt(){return <svg className="car-art" viewBox="0 0 340 145" aria-hidden="true"><ellipse cx="170" cy="126" rx="129" ry="7" fill="#dceaf5"/><path d="m37 94 12-33q3-10 19-12l43-3 31-28q5-5 15-5h62q12 0 18 10l22 32 37 8q15 3 17 18l1 27H30V96q0-9 7-10" fill="#c3dcee"/><path d="m122 49 28-27h31v27Zm69-27h25q8 0 13 8l13 19h-51Z" fill="#6eabcf"/><path d="M35 90h269M265 69h30" stroke="#4389b5" strokeWidth="4"/><circle cx="86" cy="109" r="21" fill="#245a7e"/><circle cx="254" cy="109" r="21" fill="#245a7e"/><circle cx="86" cy="109" r="11" fill="#f5faff"/><circle cx="254" cy="109" r="11" fill="#f5faff"/></svg>;}
