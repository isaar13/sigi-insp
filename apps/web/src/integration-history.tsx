import React,{useEffect,useState} from 'react';
import type {IntegrationHistory} from '../../../packages/shared/integrations.js';
import {api} from './api.js';
import {Dialog,Empty} from './ui.js';
export interface HistorySelection {kind:'equipment'|'tickets';id:number;title:string}
const historyDate=(value:string)=>{
 if(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(value)&&!/[zZ]|[+-]\d\d:\d\d$/.test(value))return value.slice(0,10).split('-').reverse().join('/')+' · '+value.slice(11,19);
 const date=new Date(value);return Number.isNaN(date.getTime())?'Data não indicada':date.toLocaleString('pt-PT',{timeZone:'Atlantic/Cape_Verde'});
};
export function IntegrationHistoryDialog({selection,onClose,canReply=false}:{selection:HistorySelection;onClose:()=>void;canReply?:boolean}){
 const [data,setData]=useState<IntegrationHistory|null>(null),[busy,setBusy]=useState(true),[error,setError]=useState(''),[replyText,setReplyText]=useState(''),[replyType,setReplyType]=useState<'reply'|'note'>('reply'),[replyNotice,setReplyNotice]=useState('');
 const endpoint=`/api/integrations/${selection.kind}/${selection.id}/history`;
 async function loadHistory(){
  setBusy(true);setError('');
  try{setData(await api<IntegrationHistory>(endpoint));}
  catch(error){setError(error instanceof Error?error.message:'Não foi possível consultar o histórico.');}
  finally{setBusy(false);}
 }
 useEffect(()=>{let current=true;api<IntegrationHistory>(endpoint).then(result=>{if(current)setData(result);}).catch(error=>{if(current)setError(error instanceof Error?error.message:'Não foi possível consultar o histórico.');}).finally(()=>{if(current)setBusy(false);});return()=>{current=false;};},[endpoint]);
 async function more(){if(!data||busy)return;setBusy(true);setError('');try{const next=await api<IntegrationHistory>(endpoint+'?offset='+data.entries.length);if(next.status!=='ready')setError(next.message);else setData({...next,entries:[...data.entries,...next.entries]});}catch(e){setError(e instanceof Error?e.message:'Não foi possível consultar o histórico.');}finally{setBusy(false);}}
 async function sendReply(e:React.FormEvent){
  e.preventDefault();if(!replyText.trim()||busy)return;
  setBusy(true);setError('');setReplyNotice('');
  try{
   const res=await api<{message:string}>(`/api/integrations/tickets/${selection.id}/reply`,{message:replyText,type:replyType});
   setReplyNotice(res.message);setReplyText('');await loadHistory();
  }catch(err){setError(err instanceof Error?err.message:'Não foi possível registar a resposta.');}
  finally{setBusy(false);}
 }
 return <Dialog title={`Histórico · ${selection.title}`} onClose={onClose} module={selection.kind==='equipment'?'Património':'Suporte Técnico'} error={error}>
  <div className="integration-history">
   {busy&&!data?<p role="status">A consultar o histórico…</p>:data?.status==='unavailable'?<p className="inline-error" role="alert">{data.message}</p>:data?.entries.length?<><p className="muted">{data.entries.length} de {data.total} registos.</p><ol className="integration-timeline">{data.entries.map((entry,index)=><li key={`${entry.id}-${index}`}><div className="history-event-heading"><strong>{entry.action||'Atualização'}</strong>{entry.internal&&<span className="support-status support-status-pending">Nota interna · TI</span>}</div><time>{historyDate(entry.date)}</time>{entry.actor&&<p><strong>Por:</strong> {entry.actor}</p>}{entry.target&&<p><strong>Destino:</strong> {entry.target}</p>}{entry.body&&<p className="history-body">{entry.body}</p>}</li>)}</ol>{data.entries.length<data.total&&<button className="button secondary" disabled={busy} onClick={()=>void more()}>{busy?'A carregar…':'Ver mais registos'}</button>}</>:!error&&<Empty title="Sem histórico registado" text="As intervenções registadas aparecem aqui."/>}
   {selection.kind==='tickets'&&canReply&&<form className="stack" style={{marginTop:'16px'}} onSubmit={e=>void sendReply(e)}>
    <h4>Responder ou registar nota interna (SP-10.04)</h4>
    {replyNotice&&<p className="task-success" role="status">{replyNotice}</p>}
    <label>Tipo<select value={replyType} onChange={e=>setReplyType(e.target.value as 'reply'|'note')}><option value="reply">Resposta visível ao solicitante</option><option value="note">Nota interna de TI</option></select></label>
    <label>Mensagem<textarea rows={3} minLength={2} maxLength={4000} required value={replyText} onChange={e=>setReplyText(e.target.value)}/></label>
    <button className="button primary" disabled={busy}>Enviar no osTicket</button>
   </form>}
  </div>
 </Dialog>;
}
