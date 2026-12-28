import React,{useEffect,useState} from 'react';
import type {StockAccessConfiguration} from '../../../packages/shared/stocks.js';
import {api,field,day} from './api.js';
import {DateField} from './date-time-field.js';

export function StockAccessPanel({onChange}:{onChange:()=>Promise<void>}){
 const [config,setConfig]=useState<StockAccessConfiguration|null>(null),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 async function load(){setConfig(await api('/api/stocks/location-grants'));}
 useEffect(()=>{let live=true;api<StockAccessConfiguration>('/api/stocks/location-grants').then(value=>{if(live)setConfig(value);}).catch(e=>{if(live)setError(e.message);});return()=>{live=false;};},[]);
 async function mutate(path:string,body:unknown,method:string){
  setBusy(true);setError('');setMessage('');
  try{const response=await api(path,body,method);setMessage(response.message);await load();await onChange();return true;}
  catch(e){setError((e as Error).message);await load().catch(()=>{});return false;}
  finally{setBusy(false);}
 }
 if(!config)return <section className="stack"><h2>Acessos por local</h2>{error?<p role="alert">{error}<button className="button secondary" onClick={()=>void load().catch(e=>setError(e.message))}>Tentar novamente</button></p>:<p role="status">A carregar acessos…</p>}</section>;
 return <section className="stack stock-location-grants"><h2>Acessos por local</h2>
 <p>O modo histórico mantém o acesso global do perfil; administradores mantêm gestão global nesse modo. O modo por locais limita consulta e movimentos às atribuições vigentes, incluindo para administradores. Sem atribuições vigentes, esse modo não permite consultar saldos.</p>
 {error&&<p role="alert" className="inline-error">{error}</p>}{message&&<p role="status">{message}</p>}
 <div className="table-scroll"><table><thead><tr><th>Conta</th><th>Modo atual</th><th>Perfil histórico</th></tr></thead><tbody>{config.accounts.map(account=><tr key={account.id}><td>{account.name}</td><td>{account.mode==='legacy'?'Histórico global':'Por locais'}</td><td>{account.stock_role==='manager'?'Gestão':'Consulta'}</td></tr>)}</tbody></table></div>
 <form className="stack" onSubmit={async event=>{
  event.preventDefault();const form=event.currentTarget,account=config.accounts.find(item=>item.id===Number(field(form,'user_id')));if(!account)return;
  if(await mutate(`/api/stocks/location-access/${account.id}`,{mode:field(form,'mode'),reason:field(form,'reason'),expected_version:account.version},'PATCH'))form.reset();
 }}><h3>Configurar modo da conta</h3><p className="hint">Mudar para «Por locais» pode retirar o acesso imediatamente. Repor «Histórico global» amplia o âmbito e exige fundamento. A alteração fica auditada.</p>
 <label>Conta para configurar<select name="user_id" required><option value="">Selecione</option>{config.accounts.map(account=><option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
 <label>Modo de acesso<select name="mode" defaultValue="scoped"><option value="scoped">Por locais</option><option value="legacy">Histórico global</option></select></label>
 <label>Fundamento da alteração de modo<textarea name="reason" minLength={10} maxLength={1000} required/></label><button className="button secondary" disabled={busy}>Aplicar modo de acesso</button></form>
 <form className="stack" onSubmit={async event=>{
  event.preventDefault();const form=event.currentTarget;
  if(await mutate('/api/stocks/location-grants',{user_id:Number(field(form,'user_id')),location_id:Number(field(form,'location_id')),role:field(form,'role'),justification:field(form,'justification'),valid_from:field(form,'valid_from')||null,valid_until:field(form,'valid_until')||null},'POST'))form.reset();
 }}><h3>Atribuir acesso a um local</h3><p className="hint">Registar uma atribuição ativa o modo por locais, mesmo com início futuro. Inclui sublocais ativos. A revogação ou expiração nunca repõe acesso global. As atribuições somam-se: gestão inclui sublocais ativos. Uma atribuição de consulta não retira uma gestão já concedida; noutros ramos apenas de consulta não há movimentos.</p>
 <label>Conta do acesso<select name="user_id" required><option value="">Selecione</option>{config.accounts.map(account=><option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
 <label>Local do acesso<select name="location_id" required><option value="">Selecione</option>{config.locations.filter(item=>item.effective_active).map(item=><option key={item.id} value={item.id}>{item.path}</option>)}</select></label>
 <label>Perfil do acesso<select name="role"><option value="viewer">Consulta</option><option value="manager">Gestão</option></select></label>
 <label>Fundamento do acesso<textarea name="justification" minLength={10} maxLength={1000} required/></label>
 <DateField label="Início do acesso" name="valid_from"/><DateField label="Fim do acesso, se aplicável" name="valid_until"/>
 <button className="button primary" disabled={busy}>Registar acesso ao local</button></form>
 <p className="hint">A vigência também exige uma conta com Stocks e locais/superiores ativos. Os movimentos exigem gestão em todos os locais envolvidos. Alterar a hierarquia pode mudar o âmbito dos acessos.</p>
 <div className="table-scroll"><table><thead><tr><th>Conta / local</th><th>Papel</th><th>Vigência</th><th>Estado</th><th>Ação</th></tr></thead><tbody>{config.grants.map(grant=><tr key={grant.id}><td>{grant.person}<br/><small>{config.locations.find(item=>item.id===grant.location_id)?.path||grant.location}</small></td><td>{grant.role==='manager'?'Gestão':'Consulta'}</td><td>{day(grant.valid_from||'')} → {grant.valid_until?day(grant.valid_until):'Sem fim'}</td><td>{grant.state==='active'?'Vigente':grant.state==='scheduled'?'Programado':grant.state==='expired'?'Terminado':'Revogado'}</td><td>{grant.revoked_at?'—':<button className="text-button" disabled={busy} onClick={()=>{
  const reason=prompt('Fundamento da revogação (pelo menos 10 caracteres):');if(!reason)return;if(reason.trim().length<10){setError('Indique um fundamento com pelo menos 10 caracteres.');return;}
  void mutate(`/api/stocks/location-grants/${grant.id}`,{reason:reason.trim(),expected_version:grant.version},'DELETE');
 }}>Revogar acesso</button>}</td></tr>)}</tbody></table></div>
 </section>;
}
