import React,{useEffect,useState} from 'react';
import {CheckCircle2,AlertTriangle,RefreshCw,UserCheck} from 'lucide-react';
import type {State} from '../../../packages/shared/index.js';
import {workspaceCatalog,workspaceCodes,type WorkspaceCode} from '../../../packages/shared/institutional.js';
import {api,day} from './api.js';
import {Empty} from './ui.js';

type PilotScenario={id:number;scenario_id:string;workspace_code:string|null;description:string;status:'pending'|'in_progress'|'passed'|'failed'|'skipped';evidence:string;notes:string;executed_at:string|null};
type FocalPoint={id:number;workspace_code:WorkspaceCode;user_id:number;person:string;email:string;role:'focal_point'|'validator'|'observer';notes:string};
type EnvCheck={item:string;status:'ok'|'warning'|'missing';detail:string};

export function PilotArea({state}:{state:State}){
  const [statusData,setStatusData]=useState<{summary:Record<string,number>;checklist:PilotScenario[];focal_points:FocalPoint[]}|null>(null);
  const [envData,setEnvData]=useState<{overall:string;checks:EnvCheck[]}|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
  const [editingScenario,setEditingScenario]=useState<PilotScenario|null>(null);
  const [scStatus,setScStatus]=useState<PilotScenario['status']>('passed');
  const [scEvidence,setScEvidence]=useState('');
  const [scNotes,setScNotes]=useState('');
  const [fpWorkspace,setFpWorkspace]=useState<WorkspaceCode>('laboratorios');
  const [fpUser,setFpUser]=useState('');
  const [fpRole,setFpRole]=useState<'focal_point'|'validator'|'observer'>('focal_point');
  const [fpNotes,setFpNotes]=useState('');

  async function load(){
    setBusy(true);setError('');
    try{
      const [s,e]=await Promise.all([
        api<any>('/api/pilot/status'),
        state.user?.roles.includes('admin')?api<any>('/api/pilot/environment').catch(()=>null):Promise.resolve(null),
      ]);
      setStatusData(s);
      if(e)setEnvData(e);
    }catch(err){setError(err instanceof Error?err.message:'Erro ao carregar estado do piloto.');}
    finally{setBusy(false);}
  }
  useEffect(()=>{void load();},[]);

  async function saveFocalPoint(e:React.FormEvent){
    e.preventDefault();setBusy(true);setError('');setMessage('');
    try{
      const r=await api<{message:string}>('/api/pilot/focal-points',{workspace_code:fpWorkspace,user_id:Number(fpUser),role:fpRole,notes:fpNotes});
      setMessage(r.message);setFpNotes('');await load();
    }catch(err){setError(err instanceof Error?err.message:'Falha ao registar ponto focal.');}
    finally{setBusy(false);}
  }

  async function updateScenario(e:React.FormEvent){
    e.preventDefault();if(!editingScenario)return;
    setBusy(true);setError('');setMessage('');
    try{
      const r=await api<{message:string}>(`/api/pilot/checklist/${editingScenario.scenario_id}`,{status:scStatus,evidence:scEvidence,notes:scNotes},'PATCH');
      setMessage(r.message);setEditingScenario(null);await load();
    }catch(err){setError(err instanceof Error?err.message:'Falha ao atualizar cenário.');}
    finally{setBusy(false);}
  }

  return <div className="stack">
    {error&&<p className="inline-error" role="alert">{error}</p>}
    {message&&<p className="task-success" role="status">{message}</p>}

    {envData&&<section className="panel">
      <div className="section-heading"><h2>Prontidão do ambiente ({envData.overall==='ready'?'Pronto':envData.overall==='warnings'?'Com avisos':'Incompleto'})</h2><button className="button secondary" disabled={busy} onClick={()=>void load()}><RefreshCw size={15}/> Atualizar</button></div>
      <div className="institutional-grid">
        {envData.checks.map(c=><article className="institutional-card" key={c.item}><strong>{c.item} · {c.status.toUpperCase()}</strong><span>{c.detail}</span></article>)}
      </div>
    </section>}

    <section className="panel">
      <h2>Pontos focais do piloto e recolha de feedback</h2>
      <p className="muted">Registe os responsáveis de cada área do organograma para validar os fluxos e recolher inputs.</p>
      <form className="form-grid" onSubmit={e=>void saveFocalPoint(e)}>
        <label>Área do organograma<select value={fpWorkspace} onChange={e=>setFpWorkspace(e.target.value as WorkspaceCode)}>{workspaceCodes.map(c=><option key={c} value={c}>{workspaceCatalog[c].name}</option>)}</select></label>
        <label>Utilizador<select value={fpUser} required onChange={e=>setFpUser(e.target.value)}><option value="">Selecione</option>{state.users.filter(u=>u.active!==false).map(u=><option key={u.id} value={u.id}>{u.name} ({u.email})</option>)}</select></label>
        <label>Papel<select value={fpRole} onChange={e=>setFpRole(e.target.value as any)}><option value="focal_point">Ponto focal</option><option value="validator">Validador</option><option value="observer">Observador</option></select></label>
        <label>Notas / competência<input value={fpNotes} maxLength={500} onChange={e=>setFpNotes(e.target.value)}/></label>
        <div className="full"><button className="button primary" disabled={busy}><UserCheck size={16}/> Registar ponto focal</button></div>
      </form>
      {statusData?.focal_points.length?<div className="table-scroll" style={{marginTop:'16px'}}><table><thead><tr><th>Área</th><th>Pessoa</th><th>Papel</th><th>Notas</th></tr></thead><tbody>{statusData.focal_points.map(fp=><tr key={fp.id}><td>{workspaceCatalog[fp.workspace_code]?.name||fp.workspace_code}</td><td>{fp.person}<br/><small>{fp.email}</small></td><td>{fp.role}</td><td>{fp.notes||'—'}</td></tr>)}</tbody></table></div>:<Empty title="Sem pontos focais" text="Indique os pontos focais das áreas participantes."/>}
    </section>

    <section className="panel">
      <div className="section-heading"><h2>Roteiro de verificação P01–P12</h2>{statusData&&<span className="count">{statusData.summary.passed||0}/{statusData.summary.total||0} aprovados</span>}</div>
      {statusData?.checklist.length?<div className="table-scroll"><table><thead><tr><th>Cenário</th><th>Descrição</th><th>Estado</th><th>Evidência / notas</th><th>Ação</th></tr></thead><tbody>
        {statusData.checklist.map(sc=><tr key={sc.scenario_id}>
          <td><strong>{sc.scenario_id}</strong></td>
          <td>{sc.description}</td>
          <td>{sc.status==='passed'?<span className="status active"><CheckCircle2 size={14}/> Aprovado</span>:sc.status==='failed'?<span className="status danger"><AlertTriangle size={14}/> Falhou</span>:<span>{sc.status}</span>}</td>
          <td>{sc.evidence||<span className="muted">Sem evidência</span>}{sc.notes&&<><br/><small>{sc.notes}</small></>}{sc.executed_at&&<><br/><small>Em {day(sc.executed_at)}</small></>}</td>
          <td><button className="text-button" onClick={()=>{setEditingScenario(sc);setScStatus(sc.status==='pending'?'passed':sc.status);setScEvidence(sc.evidence);setScNotes(sc.notes);}}>Registar resultado</button></td>
        </tr>)}
      </tbody></table></div>:<Empty title="Checklist vazio" text="Execute as migrações para carregar os cenários P01–P12."/>}
      {editingScenario&&<form className="stack institutional-form" style={{marginTop:'16px'}} onSubmit={e=>void updateScenario(e)}>
        <h3>Atualizar {editingScenario.scenario_id} — {editingScenario.description}</h3>
        <label>Estado<select value={scStatus} onChange={e=>setScStatus(e.target.value as any)}><option value="pending">Pendente</option><option value="in_progress">Em curso</option><option value="passed">Aprovado</option><option value="failed">Falhou</option><option value="skipped">Ignorado</option></select></label>
        <label>Evidência observada<textarea rows={2} value={scEvidence} onChange={e=>setScEvidence(e.target.value)}/></label>
        <label>Feedback / notas para adaptação<textarea rows={2} value={scNotes} onChange={e=>setScNotes(e.target.value)}/></label>
        <div className="actions"><button type="button" className="button secondary" onClick={()=>setEditingScenario(null)}>Cancelar</button><button className="button primary" disabled={busy}>Guardar cenário</button></div>
      </form>}
    </section>
  </div>;
}
