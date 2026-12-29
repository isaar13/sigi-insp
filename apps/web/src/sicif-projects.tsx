import React, {useEffect, useState} from 'react';
import {Download, FileText, FolderKanban, Plus, Trash2, Package, Handshake, GitBranch, BarChart3, FileSpreadsheet, ShieldCheck} from 'lucide-react';
import {
  sicifDepartamentos,
  sicifEixosANIS,
  sicifEstadosExecucao,
  sicifEstadosProduto,
  sicifGrantRoles,
  sicifPilares,
  sicifTiposResultado,
  type SicifAccessInfo,
  type SicifEstadoExecucao,
  type SicifEstadoProduto,
  type SicifGrantRole,
  type SicifProductRecord,
  type SicifProjectRecord,
} from '../../../packages/shared/sicif-projects.js';
import {api, day, field, money} from './api.js';
import {ActionIconButton, ActionRow, BaseFormModal, Dialog, Empty, PaginationBar, ViewSwitcher, paginateItems, usePersistentView} from './ui.js';
import {DateField} from './date-time-field.js';

type Tab = 'dashboard' | 'projects' | 'pipeline' | 'products' | 'partners' | 'grants';

interface SummaryData {
  total: number;
  active: number;
  completed: number;
  pipeline: number;
  suspended: number;
  total_budget: number;
  avg_physical: number;
  avg_financial: number;
  products_total: number;
  products_delivered: number;
  partners: {partner: string; projects_count: number}[];
  funders: {funder: string; projects_count: number; total_budget: number}[];
  by_estado: {label: string; count: number}[];
  by_pilar: {label: string; count: number; budget: number}[];
  by_eixo: {label: string; count: number}[];
  by_dept: {label: string; count: number}[];
}

const parseList = (raw: string) =>
  raw
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);

const stateTone = (estado: string) =>
  estado === 'Concluído' || estado === 'Publicado/Entregue'
    ? 'approved'
    : estado === 'Suspenso' || estado === 'Cancelado'
      ? 'rejected'
      : 'analysis';

export function SicifProjectsPanel() {
  const [tab, setTab] = useState<Tab>('projects');
  const [projects, setProjects] = useState<SicifProjectRecord[]>([]);
  const [products, setProducts] = useState<SicifProductRecord[]>([]);
  const [summary, setSummary] = useState<SummaryData | null>(null);
  const [estadoFilter, setEstadoFilter] = useState('');
  const [pilarFilter, setPilarFilter] = useState('');
  const [eixoFilter, setEixoFilter] = useState('');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [modal, setModal] = useState<null | {kind: 'project'; item?: SicifProjectRecord} | {kind: 'products'; item: SicifProjectRecord} | {kind: 'new-product'}>(null);
  const [projectView, setProjectView] = usePersistentView('insp-sicif-projects-view', 'table');
  const [projectPage, setProjectPage] = useState(1);
  const [projectPageSize, setProjectPageSize] = useState(12);
  const [productStatusFilter, setProductStatusFilter] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [formPilar, setFormPilar] = useState('');
  const [formEixo, setFormEixo] = useState('');
  const [projectProducts, setProjectProducts] = useState<SicifProductRecord[]>([]);
  const [access, setAccess] = useState<SicifAccessInfo | null>(null);
  const [grantsData, setGrantsData] = useState<{grants: any[]; people: {id: number; name: string; email: string}[]}>({grants: [], people: []});
  const [grantRole, setGrantRole] = useState<SicifGrantRole>('coordinator');

  const loadGrants = async () => {
    const res = await api<{grants: any[]; people: {id: number; name: string; email: string}[]}>('/api/sicif/grants');
    setGrantsData(res);
  };

  useEffect(() => {
    void api<SicifAccessInfo>('/api/sicif/access').then(info => {
      setAccess(info);
      if (info.can_manage_grants) void loadGrants().catch(() => {});
    }).catch(() => setAccess({can_read: false, can_manage_grants: false, is_admin: false, can_write: false, departments: []}));
  }, []);

  const load = async () => {
    const params = new URLSearchParams();
    if (estadoFilter) params.set('estado', estadoFilter);
    if (pilarFilter) params.set('pilar', pilarFilter);
    if (eixoFilter) params.set('eixo', eixoFilter);
    if (search.trim()) params.set('q', search.trim());
    const [pRes, sRes, prRes] = await Promise.all([
      api<{items: SicifProjectRecord[]}>(`/api/sicif/projects?${params}`),
      api<SummaryData>('/api/sicif/projects/summary'),
      api<{items: SicifProductRecord[]}>('/api/sicif/products'),
    ]);
    setProjects(pRes.items);
    setSummary(sRes);
    setProducts(prRes.items);
  };

  useEffect(() => {
    setError('');
    void load().catch(e => setError(e instanceof Error ? e.message : 'Erro ao carregar projetos.'));
  }, [estadoFilter, pilarFilter, eixoFilter, search]);

  const runAction = async (fn: () => Promise<{message?: string} | void>, after?: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await fn();
      if (res && res.message) setNotice(res.message);
      if (after) await after();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível concluir a operação.');
    } finally {
      setBusy(false);
    }
  };

  const openProducts = async (item: SicifProjectRecord) => {
    setBusy(true);
    setError('');
    try {
      const res = await api<{items: SicifProductRecord[]}>(`/api/sicif/projects/${item.id}/products`);
      setProjectProducts(res.items);
      setModal({kind: 'products', item});
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao abrir produtos.');
    } finally {
      setBusy(false);
    }
  };

  const activePilar = sicifPilares.find(p => p.nome === formPilar);
  const activeEixo = sicifEixosANIS.find(e => e.nome === formEixo);

  return <section className="panel">
    <div className="section-heading service-module-head">
      <div>
        <span className="portal-tag">SICIF · GESTÃO DE PROJETOS DE INVESTIGAÇÃO</span>
        <h2 style={{marginTop: '6px'}}>Projetos de Investigação (INSP Monitor)</h2>
        <p className="muted">Portfólio científico integrado no SIGI-INSP: pilares estratégicos, eixos ANIS, execução física/financeira, produtos e parcerias.</p>
      </div>
      <div className="service-module-actions">
        <a className="button secondary" href="/api/sicif/projects/export.xlsx"><FileSpreadsheet size={16}/> Excel</a>
        <a className="button secondary" href="/api/sicif/projects/export"><Download size={16}/> CSV</a>
        <a className="button secondary" href="/api/sicif/projects/report.pdf"><FileText size={16}/> Relatório PDF</a>
        {access?.can_write && <button type="button" className="button primary" onClick={() => {setFormPilar(''); setFormEixo(''); setModal({kind: 'project'});}}><Plus size={16}/> Novo projeto</button>}
      </div>
    </div>

    {error && <div className="inline-error" role="alert">{error}</div>}
    {notice && <div className="leave-day-preview" role="status">{notice}</div>}

    {summary && <div className="service-kpi-grid" style={{marginTop: '14px'}}>
      <article className={`service-kpi-card ${summary.total ? 'has-value' : ''}`}><strong>{summary.total}</strong><span>Projetos</span></article>
      <article className={`service-kpi-card ${summary.active ? 'has-value' : ''}`}><strong>{summary.active}</strong><span>Em andamento</span></article>
      <article className={`service-kpi-card ${summary.completed ? 'has-value' : ''}`}><strong>{summary.completed}</strong><span>Concluídos</span></article>
      <article className={`service-kpi-card ${summary.avg_physical ? 'has-value' : ''}`}><strong>{summary.avg_physical}%</strong><span>Exec. física média</span></article>
      <article className={`service-kpi-card ${summary.avg_financial ? 'has-value' : ''}`}><strong>{summary.avg_financial}%</strong><span>Exec. financeira</span></article>
      <article className={`service-kpi-card ${summary.total_budget ? 'has-value' : ''}`}><strong className="is-money">{money(summary.total_budget)}</strong><span>Orçamento total</span></article>
      <article className={`service-kpi-card ${summary.products_total ? 'has-value' : ''}`}><strong>{summary.products_delivered}/{summary.products_total}</strong><span>Produtos entregues</span></article>
    </div>}

    <div className="equipment-group-counts" role="tablist" aria-label="Secções de Projetos SICIF" style={{marginBottom: '14px'}}>
      <button type="button" role="tab" aria-selected={tab === 'dashboard'} className={tab === 'dashboard' ? 'active' : ''} onClick={() => setTab('dashboard')}><BarChart3 size={15}/> <span>Dashboard</span></button>
      <button type="button" role="tab" aria-selected={tab === 'projects'} className={tab === 'projects' ? 'active' : ''} onClick={() => setTab('projects')}><FolderKanban size={15}/> <span>Projetos</span></button>
      <button type="button" role="tab" aria-selected={tab === 'pipeline'} className={tab === 'pipeline' ? 'active' : ''} onClick={() => setTab('pipeline')}><GitBranch size={15}/> <span>Pipeline</span></button>
      <button type="button" role="tab" aria-selected={tab === 'products'} className={tab === 'products' ? 'active' : ''} onClick={() => setTab('products')}><Package size={15}/> <span>Produtos / Outputs</span></button>
      <button type="button" role="tab" aria-selected={tab === 'partners'} className={tab === 'partners' ? 'active' : ''} onClick={() => setTab('partners')}><Handshake size={15}/> <span>Parcerias e Financiadores</span></button>
      {access?.can_manage_grants && <button type="button" role="tab" aria-selected={tab === 'grants'} className={tab === 'grants' ? 'active' : ''} onClick={() => setTab('grants')}><ShieldCheck size={15}/> <span>Permissões</span></button>}
    </div>

    {tab === 'dashboard' && summary && <div className="admin-grid">
      <section className="panel">
        <h3>Por Estado de Execução</h3>
        <div className="stack">{summary.by_estado.map(r => {
          const pct = summary.total ? Math.round((r.count / summary.total) * 100) : 0;
          return <div key={r.label}><div style={{display: 'flex', justifyContent: 'space-between', fontSize: '13px'}}><span>{r.label}</span><strong>{r.count} ({pct}%)</strong></div><div style={{height: '8px', background: '#e2ebf3', borderRadius: '999px', overflow: 'hidden', marginTop: '4px'}}><div style={{width: `${pct}%`, height: '100%', background: '#0e76bc'}}/></div></div>;
        })}</div>
      </section>
      <section className="panel">
        <h3>Por Pilar Estratégico INSP</h3>
        <div className="stack">{summary.by_pilar.map(r => {
          const pct = summary.total ? Math.round((r.count / summary.total) * 100) : 0;
          return <div key={r.label}><div style={{display: 'flex', justifyContent: 'space-between', fontSize: '13px', gap: '8px'}}><span>{r.label}</span><strong style={{whiteSpace: 'nowrap'}}>{r.count} · {money(r.budget)}</strong></div><div style={{height: '8px', background: '#e2ebf3', borderRadius: '999px', overflow: 'hidden', marginTop: '4px'}}><div style={{width: `${pct}%`, height: '100%', background: '#0f766e'}}/></div></div>;
        })}</div>
      </section>
      <section className="panel">
        <h3>Por Eixo ANIS</h3>
        <div className="stack">{summary.by_eixo.map(r => {
          const pct = summary.total ? Math.round((r.count / summary.total) * 100) : 0;
          return <div key={r.label}><div style={{display: 'flex', justifyContent: 'space-between', fontSize: '13px', gap: '8px'}}><span>{r.label}</span><strong>{r.count}</strong></div><div style={{height: '8px', background: '#e2ebf3', borderRadius: '999px', overflow: 'hidden', marginTop: '4px'}}><div style={{width: `${pct}%`, height: '100%', background: '#4f46e5'}}/></div></div>;
        })}</div>
      </section>
      <section className="panel">
        <h3>Por Departamento</h3>
        <div className="stack">{summary.by_dept.map(r => {
          const pct = summary.total ? Math.round((r.count / summary.total) * 100) : 0;
          return <div key={r.label}><div style={{display: 'flex', justifyContent: 'space-between', fontSize: '13px', gap: '8px'}}><span>{r.label}</span><strong>{r.count}</strong></div><div style={{height: '8px', background: '#e2ebf3', borderRadius: '999px', overflow: 'hidden', marginTop: '4px'}}><div style={{width: `${pct}%`, height: '100%', background: '#0284c7'}}/></div></div>;
        })}</div>
      </section>
    </div>}

    {(tab === 'projects' || tab === 'pipeline') && <div className="service-filters-4" style={{marginBottom: '16px'}}>
      <label>Pesquisar<input type="search" placeholder="Código, nome, departamento ou linha…" value={search} onChange={e => setSearch(e.target.value)}/></label>
      <label>Estado<select value={estadoFilter} onChange={e => setEstadoFilter(e.target.value)}>
        <option value="">Todos</option>
        {sicifEstadosExecucao.map(e => <option key={e} value={e}>{e}</option>)}
      </select></label>
      <label>Pilar estratégico<select value={pilarFilter} onChange={e => setPilarFilter(e.target.value)}>
        <option value="">Todos</option>
        {sicifPilares.map(p => <option key={p.id} value={p.nome}>{p.nome}</option>)}
      </select></label>
      <label>Eixo ANIS<select value={eixoFilter} onChange={e => setEixoFilter(e.target.value)}>
        <option value="">Todos</option>
        {sicifEixosANIS.map(e => <option key={e.id} value={e.nome}>{e.nome}</option>)}
      </select></label>
    </div>}

    {tab === 'projects' && (() => {
      const paged = paginateItems(projects, projectPage, projectPageSize);
      return <>
        <div className="listing-toolbar-end">
          <span className="muted" style={{fontSize: '12.5px'}}>{projects.length} {projects.length === 1 ? 'projeto' : 'projetos'}</span>
          <ViewSwitcher view={projectView} onChange={setProjectView}/>
        </div>
        {projects.length ? (
          projectView === 'table' ? <div className="table-scroll-responsive">
            <table className="data-table data-table-compact">
              <thead>
                <tr><th>Projeto</th><th>Pilar / Eixo</th><th>Estado</th><th>Execução</th><th>Orçamento</th><th>Produtos</th><th className="action-col sticky-actions">Ações</th></tr>
              </thead>
              <tbody>
                {paged.items.map(p => {
                  const shortPilar = p.pilar_estrategico ? (p.pilar_estrategico.match(/Pilar\s*\d+/i)?.[0] || p.pilar_estrategico.slice(0, 22)) : '—';
                  const shortEixo = p.eixo_anis ? (p.eixo_anis.match(/Eixo\s*\d+/i)?.[0] || p.eixo_anis.slice(0, 22)) : '';
                  return <tr key={p.id}>
                    <td style={{maxWidth: '280px'}}>
                      <div className="table-clamp-2" title={`${p.id} · ${p.nome}`}><strong>{p.id}</strong> · {p.nome}</div>
                      <small className="muted" style={{display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}}>{p.departamento}{p.data_inicio ? ` · ${day(p.data_inicio)}` : ''}</small>
                    </td>
                    <td style={{maxWidth: '150px', fontSize: '12px'}}>
                      <div title={p.pilar_estrategico || undefined} style={{fontWeight: 600, color: '#334155'}}>{shortPilar}</div>
                      {shortEixo && <div className="muted" title={`${p.eixo_anis || ''}${p.linha_investigacao_anis ? ` · ${p.linha_investigacao_anis}` : ''}`} style={{whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}}>{shortEixo}</div>}
                    </td>
                    <td style={{whiteSpace: 'nowrap'}}><span className={`process-state ${stateTone(p.estado_execucao)}`}>{p.estado_execucao}</span></td>
                    <td style={{minWidth: '108px', fontSize: '12px', whiteSpace: 'nowrap'}}>
                      <div>Fís. <strong>{p.percentagem_execucao_fisica}%</strong> · Fin. <strong>{p.percentagem_execucao_financeira}%</strong></div>
                      <div style={{height: '5px', background: '#e2e8f0', borderRadius: '999px', overflow: 'hidden', marginTop: '4px'}}><div style={{width: `${p.percentagem_execucao_fisica}%`, height: '100%', background: '#0f3a52'}}/></div>
                    </td>
                    <td style={{whiteSpace: 'nowrap', fontSize: '12.5px'}}>{money(p.orcamento)}</td>
                    <td style={{whiteSpace: 'nowrap'}}><button type="button" className="text-button" onClick={() => void openProducts(p)}>{p.produtos_count} prod.</button></td>
                    <td className="action-col sticky-actions">
                      {access?.can_write && <ActionRow>
                        <ActionIconButton variant="edit" label={`Editar projeto ${p.id}`} onClick={() => {setFormPilar(p.pilar_estrategico || ''); setFormEixo(p.eixo_anis || ''); setModal({kind: 'project', item: p});}}/>
                        <ActionIconButton variant="delete" label={`Eliminar projeto ${p.id}`} onClick={() => {if (confirm(`Remover projeto ${p.id}?`)) void runAction(() => api(`/api/sicif/projects/${p.id}`, {}, 'DELETE'), load);}}/>
                      </ActionRow>}
                    </td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div> : <div className="listing-cards-grid">
            {paged.items.map(p => <article key={p.id} className="listing-card">
              <div className="listing-card-head">
                <span className="eyebrow" style={{margin: 0}}>{p.id}</span>
                <span className={`process-state ${stateTone(p.estado_execucao)}`}>{p.estado_execucao}</span>
              </div>
              <strong className="listing-card-title">{p.nome}</strong>
              <span className="listing-card-meta">{p.departamento || p.pilar_estrategico || '—'}</span>
              <span className="listing-card-meta">Física: <strong>{p.percentagem_execucao_fisica}%</strong> · Fin.: {p.percentagem_execucao_financeira}% · {money(p.orcamento)}</span>
              <div className="listing-card-foot">
                <button type="button" className="text-button" onClick={() => void openProducts(p)}>{p.produtos_count} produto(s)</button>
                {access?.can_write && <ActionRow>
                  <ActionIconButton variant="edit" label={`Editar projeto ${p.id}`} onClick={() => {setFormPilar(p.pilar_estrategico || ''); setFormEixo(p.eixo_anis || ''); setModal({kind: 'project', item: p});}}/>
                  <ActionIconButton variant="delete" label={`Eliminar projeto ${p.id}`} onClick={() => {if (confirm(`Remover projeto ${p.id}?`)) void runAction(() => api(`/api/sicif/projects/${p.id}`, {}, 'DELETE'), load);}}/>
                </ActionRow>}
              </div>
            </article>)}
          </div>
        ) : <Empty title="Sem projetos registados" text="Crie o primeiro projeto de investigação no SICIF."/>}
        <PaginationBar page={paged.page} pageCount={paged.pageCount} pageSize={paged.pageSize} total={paged.total} start={paged.start} end={paged.end} label="projetos" singularLabel="projeto" onPageChange={setProjectPage} onPageSizeChange={s => {setProjectPageSize(s); setProjectPage(1);}}/>
      </>;
    })()}

    {tab === 'pipeline' && <div className="dept-workspace-grid cols-3">
      {(['Não Iniciado', 'Iniciado', 'Em Andamento', 'Suspenso', 'Concluído', 'Cancelado'] as SicifEstadoExecucao[]).map(col => {
        const colItems = projects.filter(p => p.estado_execucao === col);
        return <div key={col} className="dept-workspace-card" style={{background: '#f8fbfe'}}>
          <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
            <strong style={{fontSize: '13.5px'}}>{col}</strong>
            <span className="equipment-group-count">{colItems.length}</span>
          </div>
          <div className="stack">
            {colItems.map(p => <div key={p.id} className="simple-row" style={{background: '#fff', padding: '10px', borderRadius: '8px', border: '1px solid #e2ebf3'}}>
              <strong style={{fontSize: '12.5px'}}>{p.id} · {p.nome}</strong>
              <small>Física {p.percentagem_execucao_fisica}% · {money(p.orcamento)}</small>
            </div>)}
            {!colItems.length && <p className="muted" style={{fontSize: '12px'}}>Sem projetos</p>}
          </div>
        </div>;
      })}
    </div>}

    {tab === 'products' && (() => {
      const statusColors: Record<string, string> = {
        'Planeado': '#64748b',
        'Em Elaboração': '#d97706',
        'Submetido': '#2563eb',
        'Em Revisão': '#ea580c',
        'Publicado/Entregue': '#059669',
      };
      const counts = sicifEstadosProduto.map(s => ({
        status: s,
        count: products.filter(p => p.estado_produto === s).length,
      }));
      const totalProd = products.length;
      const q = productSearch.trim().toLowerCase();
      const filteredProducts = products.filter(p => {
        if (productStatusFilter && p.estado_produto !== productStatusFilter) return false;
        if (q && !`${p.project_id} ${p.project_nome || ''} ${p.nome_produto} ${p.tipo_resultado}`.toLowerCase().includes(q)) return false;
        return true;
      });
      return <div className="stack">
        <div className="section-heading" style={{flexWrap: 'wrap', gap: '12px', marginBottom: 0}}>
          <div>
            <h3 style={{margin: 0}}>Produtos / Outputs</h3>
            <p className="muted" style={{margin: '2px 0 0'}}>Resultados e entregas dos projetos de investigação</p>
          </div>
          {access?.can_write && projects.length > 0 && (
            <button type="button" className="button primary" onClick={() => setModal({kind: 'new-product'})}>
              <Plus size={16}/> Adicionar Produto
            </button>
          )}
        </div>

        <section className="panel" style={{background: '#f8fafc'}}>
          <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px'}}>
            <strong style={{fontSize: '13.5px', color: '#0f172a'}}>Pipeline de Produtos</strong>
            <span className="muted" style={{fontSize: '12px'}}>{totalProd} {totalProd === 1 ? 'produto' : 'produtos'}</span>
          </div>
          <div style={{display: 'flex', height: '14px', borderRadius: '999px', overflow: 'hidden', background: '#e2e8f0'}}>
            {totalProd > 0 && counts.filter(c => c.count > 0).map(c => (
              <div key={c.status} title={`${c.status}: ${c.count}`} style={{width: `${(c.count / totalProd) * 100}%`, background: statusColors[c.status] || '#64748b'}}/>
            ))}
          </div>
          <div style={{display: 'flex', flexWrap: 'wrap', gap: '14px', marginTop: '10px', fontSize: '12px', color: '#475569'}}>
            {counts.map(c => (
              <span key={c.status} style={{display: 'inline-flex', alignItems: 'center', gap: '6px'}}>
                <span style={{width: '9px', height: '9px', borderRadius: '3px', background: statusColors[c.status] || '#64748b'}}/>
                {c.status} <strong>({c.count})</strong>
              </span>
            ))}
          </div>
        </section>

        <div style={{display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', justifyContent: 'space-between'}}>
          <div style={{display: 'flex', flexWrap: 'wrap', gap: '6px'}}>
            <button type="button" className={productStatusFilter === '' ? 'button primary' : 'button secondary'} style={{padding: '6px 12px', fontSize: '12.5px'}} onClick={() => setProductStatusFilter('')}>Todos</button>
            {sicifEstadosProduto.map(s => (
              <button key={s} type="button" className={productStatusFilter === s ? 'button primary' : 'button secondary'} style={{padding: '6px 12px', fontSize: '12.5px'}} onClick={() => setProductStatusFilter(s)}>{s}</button>
            ))}
          </div>
          <input type="search" value={productSearch} onChange={e => setProductSearch(e.target.value)} placeholder="Pesquisar produto ou projeto…" aria-label="Pesquisar produto ou projeto" style={{height: '38px', minWidth: '240px', maxWidth: '320px', flex: '1', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '0 12px', fontSize: '13px', background: '#fff'}}/>
        </div>

        {filteredProducts.length ? <div className="table-scroll-responsive">
          <table className="data-table data-table-compact">
            <thead><tr><th>Projeto</th><th>Tipo</th><th>Produto</th><th>Entrega</th><th>Estado</th><th className="action-col sticky-actions">Ações</th></tr></thead>
            <tbody>
              {filteredProducts.map(pr => <tr key={pr.id}>
                <td style={{maxWidth: '230px'}}>
                  <strong>{pr.project_id}</strong>
                  <div className="muted table-clamp-2" title={pr.project_nome || undefined} style={{fontSize: '12px'}}>{pr.project_nome || '—'}</div>
                </td>
                <td style={{maxWidth: '140px', fontSize: '12.5px'}}>{pr.tipo_resultado}</td>
                <td style={{maxWidth: '260px'}}>
                  <div className="table-clamp-2" title={pr.nome_produto} style={{fontWeight: 600, color: '#0f172a'}}>{pr.nome_produto}</div>
                </td>
                <td style={{whiteSpace: 'nowrap', fontSize: '12.5px'}}>{pr.data_entrega ? day(pr.data_entrega) : '—'}</td>
                <td><select aria-label={`Estado de ${pr.nome_produto}`} value={pr.estado_produto} style={{width: '155px', height: '34px', padding: '0 8px', fontSize: '12px', borderRadius: '7px', border: '1px solid #cbd5e1', background: '#fff'}} onChange={e => {
                  const nextState = e.target.value as SicifEstadoProduto;
                  void runAction(() => api(`/api/sicif/products/${pr.id}`, {tipo_resultado: pr.tipo_resultado, nome_produto: pr.nome_produto, data_entrega: pr.data_entrega?.slice(0, 10) || null, estado_produto: nextState}, 'PATCH'), load);
                }}>{sicifEstadosProduto.map(s => <option key={s} value={s}>{s}</option>)}</select></td>
                <td className="action-col sticky-actions"><ActionRow><ActionIconButton variant="delete" label={`Eliminar produto ${pr.id}`} onClick={() => void runAction(() => api(`/api/sicif/products/${pr.id}`, {}, 'DELETE'), load)}/></ActionRow></td>
              </tr>)}
            </tbody>
          </table>
        </div> : <Empty title="Sem produtos / outputs" text={totalProd ? 'Nenhum produto corresponde aos filtros selecionados.' : 'Clique em «+ Adicionar Produto» para registar artigos, relatórios, bases de dados ou protocolos.'}/>}
      </div>;
    })()}

    {tab === 'grants' && access?.can_manage_grants && <section className="panel">
      <h3>Permissões de Gestão de Projetos (Admin · Coordenador · Colaborador)</h3>
      <p className="muted" style={{marginBottom: '12px'}}>Espelha os 3 perfis do INSP Monitor: <strong>Admin</strong> vê e gere tudo; <strong>Coordenador</strong> gere apenas o seu departamento; <strong>Colaborador</strong> só consulta.</p>
      <form className="form-grid" style={{marginBottom: '18px'}} onSubmit={e => {
        e.preventDefault(); const f = e.currentTarget;
        void runAction(() => api('/api/sicif/grants', {
          user_id: Number(field(f, 'user_id')),
          role: grantRole,
          department: grantRole === 'coordinator' ? field(f, 'department') : null,
          justification: field(f, 'justification'),
        }), async () => {f.reset(); await loadGrants();});
      }}>
        <label>Utilizador<select name="user_id" required><option value="">Selecionar…</option>{grantsData.people.map(u => <option key={u.id} value={u.id}>{u.name} · {u.email}</option>)}</select></label>
        <label>Perfil<select name="role" value={grantRole} onChange={e => setGrantRole(e.target.value as SicifGrantRole)}>{Object.entries(sicifGrantRoles).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        {grantRole === 'coordinator' && <label>Departamento<select name="department" required>{sicifDepartamentos.map(d => <option key={d} value={d}>{d}</option>)}</select></label>}
        <label className="full">Fundamento<input name="justification" required minLength={5} placeholder="Ex.: Coordenador dos projetos de investigação do ONS"/></label>
        <div className="form-actions full"><button type="submit" className="button primary" disabled={busy}>Atribuir permissão</button></div>
      </form>
      <div className="stack">
        {grantsData.grants.map(g => <div className="simple-row" key={g.id}>
          <strong>{g.user_name} · {sicifGrantRoles[g.role as SicifGrantRole] || g.role}</strong>
          <small>{g.department ? `Departamento: ${g.department} · ` : ''}{g.justification} · Atribuído por {g.granted_by_name}</small>
          <button type="button" className="text-button" onClick={() => void runAction(() => api(`/api/sicif/grants/${g.id}`, {}, 'DELETE'), loadGrants)}>Revogar</button>
        </div>)}
        {!grantsData.grants.length && <p className="muted">Sem permissões específicas atribuídas (administradores do SIGI-INSP mantêm acesso total).</p>}
      </div>
    </section>}

    {tab === 'partners' && summary && <div className="admin-grid">
      <section className="panel">
        <h3>Parceiros ({summary.partners.length})</h3>
        {summary.partners.length ? <div className="stack">{summary.partners.map(pt => <div className="simple-row" key={pt.partner}><strong>{pt.partner}</strong><small>{pt.projects_count} projeto(s)</small></div>)}</div> : <p className="muted">Sem parceiros registados.</p>}
      </section>
      <section className="panel">
        <h3>Fontes de financiamento ({summary.funders.length})</h3>
        {summary.funders.length ? <div className="stack">{summary.funders.map(f => <div className="simple-row" key={f.funder}><strong>{f.funder}</strong><small>{f.projects_count} projeto(s) · {money(f.total_budget)}</small></div>)}</div> : <p className="muted">Sem financiadores registados.</p>}
      </section>
    </div>}

    {modal?.kind === 'project' && <Dialog title={modal.item ? `Editar projeto ${modal.item.id}` : 'Novo projeto SICIF'} module="SICIF · Investigação" busy={busy} error={error} onClose={() => setModal(null)}>
      <form className="form-grid" onSubmit={e => {
        e.preventDefault(); const f = e.currentTarget;
        const body = {
          nome: field(f, 'nome'),
          departamento: field(f, 'departamento'),
          pilar_estrategico: formPilar,
          linha_pesquisa_insp: field(f, 'linha_pesquisa_insp'),
          eixo_anis: formEixo,
          linha_investigacao_anis: field(f, 'linha_investigacao_anis'),
          investigadores_principais: parseList(field(f, 'investigadores_principais')),
          localidade_implementacao: field(f, 'localidade_implementacao'),
          duracao_projeto: field(f, 'duracao_projeto'),
          data_inicio: field(f, 'data_inicio') || null,
          data_termino: field(f, 'data_termino') || null,
          parceiros: parseList(field(f, 'parceiros')),
          fontes_financiamento: parseList(field(f, 'fontes_financiamento')),
          orcamento: Number(field(f, 'orcamento')) || 0,
          estado_execucao: field(f, 'estado_execucao') as SicifEstadoExecucao,
          percentagem_execucao_fisica: Number(field(f, 'percentagem_execucao_fisica')) || 0,
          percentagem_execucao_financeira: Number(field(f, 'percentagem_execucao_financeira')) || 0,
          observacoes: field(f, 'observacoes'),
        };
        const url = modal.item ? `/api/sicif/projects/${modal.item.id}` : '/api/sicif/projects';
        void runAction(() => api(url, body, modal.item ? 'PATCH' : 'POST'), async () => {setModal(null); await load();});
      }}>
        <label className="full">Nome do projeto<input name="nome" defaultValue={modal.item?.nome || ''} required minLength={2}/></label>
        <label>Departamento<select name="departamento" defaultValue={modal.item?.departamento || (access && !access.is_admin && access.departments[0]) || 'Investigação, Ciência, Inovação e Formação'}>{(access && !access.is_admin && access.departments.length > 0 ? access.departments : [...sicifDepartamentos]).map(d => <option key={d} value={d}>{d}</option>)}</select></label>
        <label>Estado de execução<select name="estado_execucao" defaultValue={modal.item?.estado_execucao || 'Não Iniciado'}>{sicifEstadosExecucao.map(s => <option key={s} value={s}>{s}</option>)}</select></label>
        <label>Pilar estratégico INSP<select value={formPilar} onChange={e => setFormPilar(e.target.value)}>
          <option value="">— Selecionar —</option>
          {sicifPilares.map(p => <option key={p.id} value={p.nome}>{p.nome}</option>)}
        </select></label>
        <label>Linha de pesquisa INSP<select name="linha_pesquisa_insp" key={formPilar} defaultValue={modal.item?.linha_pesquisa_insp || ''}>
          <option value="">— Selecionar —</option>
          {(activePilar?.linhas || []).map(l => <option key={l} value={l}>{l}</option>)}
        </select></label>
        <label>Eixo ANIS<select value={formEixo} onChange={e => setFormEixo(e.target.value)}>
          <option value="">— Selecionar —</option>
          {sicifEixosANIS.map(e => <option key={e.id} value={e.nome}>{e.nome}</option>)}
        </select></label>
        <label>Linha de investigação ANIS<select name="linha_investigacao_anis" key={formEixo} defaultValue={modal.item?.linha_investigacao_anis || ''}>
          <option value="">— Selecionar —</option>
          {(activeEixo?.linhas || []).map(l => <option key={l} value={l}>{l}</option>)}
        </select></label>
        <DateField label="Data início" name="data_inicio" defaultValue={modal.item?.data_inicio?.slice(0, 10) || ''}/>
        <DateField label="Data término" name="data_termino" defaultValue={modal.item?.data_termino?.slice(0, 10) || ''}/>
        <label>Duração<input name="duracao_projeto" defaultValue={modal.item?.duracao_projeto || ''} placeholder="Ex.: 2 anos"/></label>
        <label>Localidade<input name="localidade_implementacao" defaultValue={modal.item?.localidade_implementacao || ''} placeholder="Ex.: Praia, Nacional"/></label>
        <label>Orçamento (CVE)<input name="orcamento" type="number" min={0} step="0.01" defaultValue={modal.item?.orcamento ?? 0}/></label>
        <label>Execução física (%)<input name="percentagem_execucao_fisica" type="number" min={0} max={100} defaultValue={modal.item?.percentagem_execucao_fisica ?? 0}/></label>
        <label>Execução financeira (%)<input name="percentagem_execucao_financeira" type="number" min={0} max={100} defaultValue={modal.item?.percentagem_execucao_financeira ?? 0}/></label>
        <label className="full">Investigadores principais (separados por vírgula)<input name="investigadores_principais" defaultValue={(modal.item?.investigadores_principais || []).join(', ')}/></label>
        <label>Parceiros (separados por vírgula)<input name="parceiros" defaultValue={(modal.item?.parceiros || []).join(', ')}/></label>
        <label>Fontes de financiamento (separadas por vírgula)<input name="fontes_financiamento" defaultValue={(modal.item?.fontes_financiamento || []).join(', ')}/></label>
        <label className="full">Observações<textarea name="observacoes" rows={2} defaultValue={modal.item?.observacoes || ''}/></label>
        <div className="form-actions full"><button type="submit" className="button primary" disabled={busy}>Guardar projeto</button></div>
      </form>
    </Dialog>}

    {modal?.kind === 'new-product' && <BaseFormModal
      formId="sicif-new-product-form"
      title="Adicionar Produto / Output"
      subtitle="Associe um resultado ou entrega a um projeto de investigação."
      module="SICIF · Investigação"
      busy={busy}
      error={error || undefined}
      submitLabel="Adicionar Produto"
      onClose={() => setModal(null)}
      onSubmit={e => {
        e.preventDefault(); const f = e.currentTarget;
        const projId = field(f, 'project_id');
        void runAction(() => api(`/api/sicif/projects/${projId}/products`, {
          tipo_resultado: field(f, 'tipo_resultado'),
          nome_produto: field(f, 'nome_produto'),
          data_entrega: field(f, 'data_entrega') || null,
          estado_produto: field(f, 'estado_produto') as SicifEstadoProduto,
        }), async () => {setModal(null); await load();});
      }}
    >
      <label className="full">Projeto de investigação
        <select name="project_id" required>
          <option value="">Selecione o projeto…</option>
          {projects.map(p => <option key={p.id} value={p.id}>{p.id} · {p.nome}</option>)}
        </select>
      </label>
      <label className="full">Nome do produto / output<input name="nome_produto" required minLength={2} placeholder="Ex.: Artigo científico, relatório técnico ou protocolo"/></label>
      <label>Tipo de resultado<select name="tipo_resultado">{sicifTiposResultado.map(t => <option key={t} value={t}>{t}</option>)}</select></label>
      <label>Estado<select name="estado_produto" defaultValue="Planeado">{sicifEstadosProduto.map(s => <option key={s} value={s}>{s}</option>)}</select></label>
      <DateField label="Data prevista de entrega" name="data_entrega"/>
    </BaseFormModal>}

    {modal?.kind === 'products' && <Dialog title={`Produtos · ${modal.item.id}`} module="SICIF · Investigação" busy={busy} error={error} onClose={() => setModal(null)}>
      <form className="form-grid" style={{marginBottom: '14px'}} onSubmit={e => {
        e.preventDefault(); const f = e.currentTarget;
        void runAction(() => api(`/api/sicif/projects/${modal.item.id}/products`, {
          tipo_resultado: field(f, 'tipo_resultado'),
          nome_produto: field(f, 'nome_produto'),
          data_entrega: field(f, 'data_entrega') || null,
          estado_produto: field(f, 'estado_produto') as SicifEstadoProduto,
        }), async () => {
          f.reset();
          const res = await api<{items: SicifProductRecord[]}>(`/api/sicif/projects/${modal.item.id}/products`);
          setProjectProducts(res.items);
          await load();
        });
      }}>
        <label className="full">Nome do produto / output<input name="nome_produto" required minLength={2}/></label>
        <label>Tipo de resultado<select name="tipo_resultado">{sicifTiposResultado.map(t => <option key={t} value={t}>{t}</option>)}</select></label>
        <label>Estado<select name="estado_produto" defaultValue="Planeado">{sicifEstadosProduto.map(s => <option key={s} value={s}>{s}</option>)}</select></label>
        <DateField label="Data prevista de entrega" name="data_entrega"/>
        <div className="form-actions full"><button type="submit" className="button primary" disabled={busy}>Adicionar produto</button></div>
      </form>
      <div className="stack">
        {projectProducts.map(pr => <div className="simple-row" key={pr.id}>
          <strong>{pr.nome_produto}</strong>
          <small>{pr.tipo_resultado} · {pr.estado_produto}{pr.data_entrega ? ` · ${day(pr.data_entrega)}` : ''}</small>
          <button type="button" className="text-button" onClick={() => void runAction(() => api(`/api/sicif/products/${pr.id}`, {}, 'DELETE'), async () => {
            const res = await api<{items: SicifProductRecord[]}>(`/api/sicif/projects/${modal.item.id}/products`);
            setProjectProducts(res.items);
            await load();
          })}>Remover</button>
        </div>)}
        {!projectProducts.length && <p className="muted">Sem produtos / outputs associados a este projeto.</p>}
      </div>
    </Dialog>}
  </section>;
}
