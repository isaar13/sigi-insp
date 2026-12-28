import React,{useState} from 'react';
import {DateField} from './date-time-field.js';

type DemoEvent={action:'concessão'|'revogação';actor:string;at:string;detail:string};
type DemoMandate={id:number;person:string;module:string;unit:string;validFrom:string;validUntil:string;reason:string;revoked:boolean;events:DemoEvent[]};

const demoActor='Membro fictício do Conselho Diretivo';
const demoPeople=['Pessoa de demonstração A','Pessoa de demonstração B'];
const demoModules=['Tarefas (exemplo)','Processos (exemplo)','Stocks (exemplo)'];
const demoUnits=['Unidade fictícia Alfa','Unidade fictícia Beta'];
const demoBoardMembers=['Membro fictício do Conselho A','Membro fictício do Conselho B'];
const today=()=>new Date().toISOString().slice(0,10);
const afterDays=(days:number)=>new Date(Date.now()+days*86400000).toISOString().slice(0,10);
const timestamp=()=>new Date().toLocaleString('pt-PT');
const initialMandates=():DemoMandate[]=>[{
 id:1,person:demoPeople[0],module:demoModules[0],unit:demoUnits[0],validFrom:today(),validUntil:afterDays(30),
 reason:'Registo fictício para demonstrar o fluxo; não concede acesso real.',revoked:false,
 events:[{action:'concessão',actor:demoActor,at:timestamp(),detail:'Mandato de demonstração criado.'}]
}];

export function MandateDemo(){
 const [mandates,setMandates]=useState(initialMandates),[error,setError]=useState(''),[revoking,setRevoking]=useState<number|null>(null);
 function create(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();setError('');
  const form=new FormData(event.currentTarget),person=String(form.get('person')),module=String(form.get('module')),unit=String(form.get('unit'));
  const validFrom=String(form.get('valid_from')),validUntil=String(form.get('valid_until')),reason=String(form.get('reason')).trim();
  if(!validFrom||!validUntil||validUntil<validFrom){setError('A data final deve ser igual ou posterior à data inicial.');return;}
  if(reason.length<10){setError('O fundamento deve ter pelo menos 10 caracteres.');return;}
  const id=Date.now();
  setMandates(current=>[{
   id,person,module,unit,validFrom,validUntil,reason,revoked:false,
   events:[{action:'concessão',actor:demoActor,at:timestamp(),detail:`Mandato simulado criado para ${person}.`}]
  },...current]);
  event.currentTarget.reset();
 }
 function revoke(event:React.FormEvent<HTMLFormElement>,mandate:DemoMandate){
  event.preventDefault();setError('');
  const reason=String(new FormData(event.currentTarget).get('reason')).trim();
  if(reason.length<10){setError('O motivo da revogação deve ter pelo menos 10 caracteres.');return;}
  setMandates(current=>current.map(item=>item.id!==mandate.id?item:{...item,revoked:true,events:[...item.events,{action:'revogação',actor:demoActor,at:timestamp(),detail:reason}]}));
  setRevoking(null);
 }
 return <div className="mandate-demo">
  <section className="panel" role="note" aria-label="Limites da demonstração">
   <strong>Ambiente de demonstração — sem efeito operacional</strong>
   <p>Identidades, unidades, módulos, documentos e eventos são fictícios e existem apenas nesta página. As alterações desaparecem ao recarregar. Não são consultados dados reais nem concedidos acessos. Este cenário ainda precisa de validação institucional.</p>
  </section>
  {error&&<p className="inline-error" role="alert">{error}</p>}
  <section className="panel">
   <h2>Cenário de consulta do Conselho</h2>
   <p>Na simulação, todos os membros fictícios do Conselho podem consultar todos os módulos e registos, incluindo exemplos confidenciais e auditoria funcional. Também podem gerir mandatos. Isto não concede poderes para aprovar ou alterar registos dos módulos.</p>
   <div className="admin-grid">
    <div><h3>Membros fictícios</h3>{demoBoardMembers.map(member=><div className="simple-row" key={member}>{member}</div>)}</div>
    <div><h3>Exemplos visíveis na simulação</h3><div className="simple-row">Módulos institucionais e serviços transversais</div><div className="simple-row">Documento confidencial fictício</div><div className="simple-row">Evento de auditoria funcional fictício</div></div>
   </div>
  </section>
  <section className="panel">
   <h2>Simular concessão de mandato por membro do Conselho</h2>
   <form className="stack" onSubmit={create}>
    <label>Pessoa fictícia<select name="person" defaultValue={demoPeople[0]}>{demoPeople.map(person=><option key={person}>{person}</option>)}</select></label>
    <label>Módulo de exemplo<select name="module" defaultValue={demoModules[0]}>{demoModules.map(module=><option key={module}>{module}</option>)}</select></label>
    <label>Unidade fictícia<select name="unit" defaultValue={demoUnits[0]}>{demoUnits.map(unit=><option key={unit}>{unit}</option>)}</select></label>
    <div className="admin-grid"><DateField label="Válido desde" name="valid_from" defaultValue={today()} required/><DateField label="Válido até" name="valid_until" defaultValue={afterDays(30)} required/></div>
    <label>Fundamento fictício<textarea name="reason" minLength={10} maxLength={1000} defaultValue="Exemplo de fundamento para validação do fluxo." required/></label>
    <button className="button primary">Simular concessão</button>
   </form>
  </section>
  <section className="panel">
   <div className="section-heading"><h2>Mandatos fictícios</h2><button className="text-button" type="button" onClick={()=>{setMandates(initialMandates());setRevoking(null);setError('');}}>Reiniciar demonstração</button></div>
   <div className="table-scroll"><table><thead><tr><th>PESSOA / ÂMBITO</th><th>VIGÊNCIA</th><th>ESTADO</th><th>HISTÓRICO SIMULADO</th><th>AÇÃO</th></tr></thead><tbody>
    {mandates.map(mandate=><tr key={mandate.id}>
     <td><strong>{mandate.person}</strong><small>{mandate.module} · {mandate.unit}</small><small>Fundamento: {mandate.reason}</small></td>
     <td>{mandate.validFrom} — {mandate.validUntil}</td>
     <td>{mandate.revoked?'Revogado':'Simulado'}</td>
     <td>{mandate.events.map((item,index)=><small key={`${mandate.id}-${index}`}>{item.action} · {item.actor} · {item.at} · {item.detail}</small>)}</td>
     <td>{!mandate.revoked&&(revoking===mandate.id?<form className="stack" onSubmit={event=>revoke(event,mandate)}><label>Motivo fictício<textarea name="reason" minLength={10} maxLength={1000} required/></label><div className="actions"><button className="button secondary" type="button" onClick={()=>setRevoking(null)}>Cancelar</button><button className="text-button danger">Simular revogação</button></div></form>:<button className="text-button danger" type="button" onClick={()=>{setError('');setRevoking(mandate.id);}}>Revogar (simulação)</button>)}</td>
    </tr>)}
   </tbody></table></div>
  </section>
 </div>;
}
