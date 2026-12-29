import React, {useEffect, useMemo, useState} from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  FileSpreadsheet,
  FileText,
  History,
  LayoutDashboard,
  Plus,
  Printer,
  X,
} from 'lucide-react';
import {
  computeDeadlineStatus,
  computeIndicatorSemaphore,
  incActivityStatuses,
  incChangeTypes,
  incDeviationCauses,
  incRefYears,
  type IncActivity,
  type IncAreaSummary,
  type IncChangeLog,
  type IncIndicator,
  type IncRefYear,
  type IncSemaphore,
} from '../../../packages/shared/inc-strategic.js';
import {api, day, field} from './api.js';
import {ActionIconButton, ActionRow, BaseFormModal, PaginationBar, PdfPreviewModal, ViewSwitcher, usePersistentView} from './ui.js';
import {EmptyState, FilterBar, StatStrip, UnderlineTabs} from './page-layout.js';
import {DateField} from './date-time-field.js';

type TabKey = 'overview' | 'activities' | 'indicators' | 'changes';

type DashboardResponse = {
  ref_year: IncRefYear;
  can_edit: boolean;
  kpis: {
    total_activities: number;
    completed: number;
    in_progress: number;
    delayed: number;
    priorities: number;
    avg_pct: number;
    budget_planned: number;
    amount_mobilized: number;
    amount_executed: number;
    total_indicators: number;
    semaphores: Record<IncSemaphore, number>;
  };
  areas: IncAreaSummary[];
  activities: IncActivity[];
  indicators: IncIndicator[];
  changes: IncChangeLog[];
};

const fmtMoney = (v: number) => `${Math.round(Number(v || 0)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} CVE`;

const deadlineStyle = (st: string): React.CSSProperties => {
  if (st === 'Concluída') return {background: '#dcfce7', color: '#166534'};
  if (st === 'Concluída (indicar data)') return {background: '#e0f2fe', color: '#075985'};
  if (st === 'Atrasada') return {background: '#fee2e2', color: '#991b1b'};
  if (st === 'A vencer') return {background: '#fef3c7', color: '#92400e'};
  if (st === 'Em dia' || st === 'Contínua') return {background: '#e0f2fe', color: '#0369a1'};
  if (st === 'Cancelada') return {background: '#f1f5f9', color: '#64748b'};
  return {background: '#f1f5f9', color: '#475569'};
};

const semaphoreStyle = (s: IncSemaphore): React.CSSProperties => {
  if (s === 'Verde') return {background: '#dcfce7', color: '#166534'};
  if (s === 'Amarelo') return {background: '#fef3c7', color: '#92400e'};
  if (s === 'Vermelho') return {background: '#fee2e2', color: '#991b1b'};
  return {background: '#f1f5f9', color: '#64748b'};
};

export function IncStrategicPage() {
  const [refYear, setRefYear] = useState<IncRefYear>(2026);
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [tab, setTab] = useState<TabKey>('overview');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Filtros
  const [areaFilter, setAreaFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [deadlineFilter, setDeadlineFilter] = useState('');
  const [priorityOnly, setPriorityOnly] = useState(false);
  const [search, setSearch] = useState('');

  // Modais
  const [editingAct, setEditingAct] = useState<Partial<IncActivity> | null>(null);
  const [editingInd, setEditingInd] = useState<Partial<IncIndicator> | null>(null);
  const [editingChg, setEditingChg] = useState<boolean>(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState('');
  const [previewPdf, setPreviewPdf] = useState<{title: string; url: string} | null>(null);
  const [actView, setActView] = usePersistentView('insp-inc-activities-view', 'table');
  const [actPage, setActPage] = useState(1);
  const [actPageSize, setActPageSize] = useState(12);
  const [indView, setIndView] = usePersistentView('insp-inc-indicators-view', 'table');
  const [indPage, setIndPage] = useState(1);
  const [indPageSize, setIndPageSize] = useState(12);

  async function load(year = refYear) {
    setLoading(true);
    setError('');
    try {
      const res = await api<DashboardResponse>(`/api/inc/dashboard?ref_year=${year}`);
      setData(res);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load(refYear);
  }, [refYear]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(''), 5500);
    return () => clearTimeout(t);
  }, [notice]);

  const areaOptions = useMemo(() => {
    if (!data) return [];
    const set = new Set<string>();
    data.activities.forEach(a => a.area && set.add(a.area));
    data.indicators.forEach(i => i.area && set.add(i.area));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt'));
  }, [data]);

  const filteredActivities = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLocaleLowerCase('pt');
    return data.activities.filter(a => {
      if (areaFilter && a.area !== areaFilter) return false;
      if (statusFilter && a.status !== statusFilter) return false;
      if (priorityOnly && !a.is_priority) return false;
      if (deadlineFilter && computeDeadlineStatus(a) !== deadlineFilter) return false;
      if (q) {
        const hay = `${a.code} ${a.area} ${a.activity_text} ${a.lead_entity} ${a.focal_point} ${a.plan_responsible_partners}`.toLocaleLowerCase('pt');
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, areaFilter, statusFilter, deadlineFilter, priorityOnly, search]);

  const filteredIndicators = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLocaleLowerCase('pt');
    return data.indicators.filter(i => {
      if (areaFilter && i.area !== areaFilter) return false;
      if (q) {
        const hay = `${i.code} ${i.area} ${i.title} ${i.responsible}`.toLocaleLowerCase('pt');
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, areaFilter, search]);

  useEffect(() => { setActPage(1); }, [areaFilter, statusFilter, deadlineFilter, priorityOnly, search]);
  useEffect(() => { setIndPage(1); }, [areaFilter, search, refYear]);

  const actPageCount = Math.max(1, Math.ceil(filteredActivities.length / actPageSize));
  const safeActPage = Math.min(actPage, actPageCount);
  const pagedActivities = useMemo(
    () => filteredActivities.slice((safeActPage - 1) * actPageSize, safeActPage * actPageSize),
    [filteredActivities, safeActPage, actPageSize],
  );

  const indPageCount = Math.max(1, Math.ceil(filteredIndicators.length / indPageSize));
  const safeIndPage = Math.min(indPage, indPageCount);
  const pagedIndicators = useMemo(
    () => filteredIndicators.slice((safeIndPage - 1) * indPageSize, safeIndPage * indPageSize),
    [filteredIndicators, safeIndPage, indPageSize],
  );

  async function handleImport(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const file = formData.get('file');
    if (!(file instanceof File) || file.size === 0) {
      setImportError('Selecione um ficheiro Excel (.xlsx) válido.');
      return;
    }
    setImportBusy(true);
    setImportError('');
    try {
      const res = await api<{message: string}>('/api/inc/import-excel', formData, 'POST');
      setImportOpen(false);
      setNotice(res.message);
      await load(refYear);
    } catch (err) {
      setImportError((err as Error).message);
    } finally {
      setImportBusy(false);
    }
  }

  async function saveActivity(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = e.currentTarget;
    setBusy(true);
    setError('');
    const body = {
      code: field(f, 'code'),
      area: field(f, 'area'),
      oe_code: field(f, 'oe_code'),
      activity_type: field(f, 'activity_type'),
      activity_text: field(f, 'activity_text'),
      lead_entity: field(f, 'lead_entity'),
      focal_point: field(f, 'focal_point'),
      plan_deadline_text: field(f, 'plan_deadline_text'),
      nature: field(f, 'nature'),
      planned_start_date: field(f, 'planned_start_date') || null,
      planned_end_date: field(f, 'planned_end_date') || null,
      status: field(f, 'status'),
      pct_execution: Number(field(f, 'pct_execution')) || 0,
      completion_date: field(f, 'completion_date') || null,
      evidence: field(f, 'evidence'),
      deviation_cause: field(f, 'deviation_cause'),
      deviation_description: field(f, 'deviation_description'),
      corrective_action: field(f, 'corrective_action'),
      new_deadline_month: field(f, 'new_deadline_month'),
      reprogramming_approved: field(f, 'reprogramming_approved'),
      is_priority: (f.elements.namedItem('is_priority') as HTMLInputElement | null)?.checked ?? false,
      budget_planned: Number(field(f, 'budget_planned')) || 0,
      funding_source: field(f, 'funding_source'),
      amount_mobilized: Number(field(f, 'amount_mobilized')) || 0,
      amount_executed: Number(field(f, 'amount_executed')) || 0,
      notes: field(f, 'notes'),
    };
    try {
      const res = editingAct?.id
        ? await api<{message: string}>(`/api/inc/activities/${editingAct.id}`, body, 'PATCH')
        : await api<{message: string}>('/api/inc/activities', body, 'POST');
      setEditingAct(null);
      setNotice(res.message);
      await load(refYear);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function deleteActivity(act: IncActivity) {
    if (!confirm(`Eliminar a atividade ${act.code}?`)) return;
    setBusy(true);
    try {
      const res = await api<{message: string}>(`/api/inc/activities/${act.id}`, {}, 'DELETE');
      setNotice(res.message);
      await load(refYear);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function saveIndicator(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = e.currentTarget;
    setBusy(true);
    setError('');
    const numOrNull = (k: string) => {
      const s = field(f, k).trim();
      return s === '' ? null : Number(s);
    };
    const body = {
      code: field(f, 'code'),
      area: field(f, 'area'),
      oe_code: field(f, 'oe_code'),
      title: field(f, 'title'),
      level: field(f, 'level'),
      measure_type: field(f, 'measure_type'),
      responsible: field(f, 'responsible'),
      frequency: field(f, 'frequency'),
      target_final_text: field(f, 'target_final_text'),
      target_2023: numOrNull('target_2023'),
      target_2024: numOrNull('target_2024'),
      target_2025: numOrNull('target_2025'),
      target_2026: numOrNull('target_2026'),
      target_2027: numOrNull('target_2027'),
      actual_2023: numOrNull('actual_2023'),
      actual_2024: numOrNull('actual_2024'),
      actual_2025: numOrNull('actual_2025'),
      actual_2026: numOrNull('actual_2026'),
      actual_2027: numOrNull('actual_2027'),
      period_analysis: field(f, 'period_analysis'),
      actions_to_reach_target: field(f, 'actions_to_reach_target'),
    };
    try {
      const res = editingInd?.id
        ? await api<{message: string}>(`/api/inc/indicators/${editingInd.id}`, body, 'PATCH')
        : await api<{message: string}>('/api/inc/indicators', body, 'POST');
      setEditingInd(null);
      setNotice(res.message);
      await load(refYear);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function saveChange(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = e.currentTarget;
    setBusy(true);
    setError('');
    try {
      const res = await api<{message: string}>('/api/inc/changes', {
        change_date: field(f, 'change_date') || undefined,
        item_code: field(f, 'item_code'),
        change_type: field(f, 'change_type'),
        previous_state: field(f, 'previous_state'),
        new_state: field(f, 'new_state'),
        justification: field(f, 'justification'),
        approved_in: field(f, 'approved_in'),
      }, 'POST');
      setEditingChg(false);
      setNotice(res.message);
      await load(refYear);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (loading && !data) return <p role="status">A carregar Plano Estratégico INC…</p>;
  if (error && !data) {
    return (
      <section className="panel" role="alert">
        <p>{error}</p>
        <button className="button secondary" onClick={() => void load(refYear)}>Tentar novamente</button>
      </section>
    );
  }
  if (!data) return null;

  const canEdit = data.can_edit;
  const k = data.kpis;
  const finPct = k.budget_planned > 0 ? Math.round((k.amount_executed / k.budget_planned) * 100) : 0;

  return (
    <div className="stack">
      {error && <div className="inline-error" role="alert">{error}</div>}
      {notice && <div className="panel" role="status" style={{borderColor: '#bbf7d0', background: '#f0fdf4', color: '#166534', padding: '12px 16px'}}>{notice}</div>}

      <section className="panel pl-compact-panel">
        <div className="section-heading" style={{flexWrap: 'wrap', gap: '12px', marginBottom: '10px'}}>
          <div style={{display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap'}}>
            <div style={{display: 'inline-flex', alignItems: 'center', gap: '8px'}}>
              <label htmlFor="inc-ref-year" className="muted" style={{fontSize: '13px', fontWeight: 600, margin: 0, display: 'inline', whiteSpace: 'nowrap'}}>Ano de ref.</label>
              <select
                id="inc-ref-year"
                value={refYear}
                onChange={e => setRefYear(Number(e.target.value) as IncRefYear)}
                style={{height: '40px', minWidth: '96px', padding: '0 12px', lineHeight: '1.2'}}
              >
                {incRefYears.map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
            <span className="mywork-status is-analysis">
              Abordagem Uma Só Saúde · 2023–2027
            </span>
          </div>

          <div className="actions" style={{flexWrap: 'wrap'}}>
            {canEdit && (
              <button type="button" className="button secondary" onClick={() => {setImportError(''); setImportOpen(true);}}>
                <FileSpreadsheet size={15}/> Importar Planilha INC (.xlsx)
              </button>
            )}
            <a
              className="button secondary"
              href={`/api/inc/export.xlsx?ref_year=${refYear}`}
              download
            >
              <FileSpreadsheet size={15}/> Exportar Excel (.xlsx)
            </a>
            <button
              type="button"
              className="button secondary"
              onClick={() => setPreviewPdf({
                title: areaFilter ? `Relatório INC ${refYear} — ${areaFilter}` : `Relatório Estratégico INC ${refYear}`,
                url: `/api/inc/report.pdf?ref_year=${refYear}${areaFilter ? `&area=${encodeURIComponent(areaFilter)}` : ''}`,
              })}
            >
              <Printer size={15}/> Ver / Imprimir Relatório (PDF)
            </button>
          </div>
        </div>

        <StatStrip
          ariaLabel="Indicadores do Plano Estratégico INC"
          items={[
            {label: `Atividades na Matriz (${k.completed} concluídas)`, value: k.total_activities, accent: k.total_activities > 0},
            {label: 'Atividades atrasadas', value: k.delayed, alert: k.delayed > 0},
            {label: 'Execução física média', value: `${k.avg_pct}%`, accent: k.avg_pct > 0},
            {label: `Execução financeira (${fmtMoney(k.budget_planned)} prev.)`, value: `${finPct}% · ${fmtMoney(k.amount_executed)}`, accent: k.budget_planned > 0},
          ]}
        />

        <UnderlineTabs<TabKey>
          ariaLabel="Secções do Plano Estratégico INC"
          activeKey={tab}
          onChange={setTab}
          items={[
            {key: 'overview', label: 'Painel Executivo', icon: <LayoutDashboard size={15}/>},
            {key: 'activities', label: 'Matriz de Atividades', icon: <Activity size={15}/>, count: k.total_activities},
            {key: 'indicators', label: 'Ficha de Indicadores', icon: <BarChart3 size={15}/>, count: k.total_indicators},
            {key: 'changes', label: 'Registo de Alterações', icon: <History size={15}/>, count: data.changes.length},
          ]}
        />
      </section>

      {tab === 'overview' && (
        <div className="stack">
          <section className="panel">
            <div className="section-heading">
              <h2>Execução por Área Estratégica</h2>
              <span className="muted" style={{fontSize: '12.5px'}}>Clique numa área para filtrar a Matriz</span>
            </div>
            {data.areas.length ? (
              <div className="table-scroll-responsive">
                <table className="data-table data-table-compact">
                  <thead>
                    <tr>
                      <th>Área Estratégica</th>
                      <th style={{textAlign: 'right'}}>Ativ.</th>
                      <th style={{textAlign: 'right'}}>Concl.</th>
                      <th style={{textAlign: 'right'}}>Em curso</th>
                      <th style={{textAlign: 'right'}}>Atrasadas</th>
                      <th style={{width: '150px'}}>% Execução</th>
                      <th style={{textAlign: 'right'}}>Orç. Previsto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.areas.map(a => (
                      <tr
                        key={a.area}
                        style={{cursor: 'pointer'}}
                        onClick={() => {setAreaFilter(a.area); setTab('activities');}}
                      >
                        <td><strong>{a.area}</strong></td>
                        <td style={{textAlign: 'right'}}>{a.total}</td>
                        <td style={{textAlign: 'right'}}>{a.completed}</td>
                        <td style={{textAlign: 'right'}}>{a.in_progress}</td>
                        <td style={{textAlign: 'right'}}>
                          {a.delayed > 0 ? <span style={{color: '#991b1b', fontWeight: 600}}>{a.delayed}</span> : '0'}
                        </td>
                        <td>
                          <div style={{display: 'flex', alignItems: 'center', gap: '8px'}}>
                            <div style={{flex: 1, height: '7px', background: '#e2e8f0', borderRadius: '999px', overflow: 'hidden'}}>
                              <div style={{width: `${Math.min(100, a.avg_pct)}%`, height: '100%', background: '#0F3A52'}}/>
                            </div>
                            <span style={{fontSize: '12px', fontWeight: 600, minWidth: '34px', textAlign: 'right'}}>{a.avg_pct}%</span>
                          </div>
                        </td>
                        <td style={{textAlign: 'right', whiteSpace: 'nowrap'}}>{fmtMoney(a.budget_planned)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                title="Sem dados importados ainda"
                text='Importe a planilha "Planilha_Seguimento_Plano_INC_v3_relatorio_automatico.xlsx" para carregar automaticamente as 108 atividades e 38 indicadores.'
              />
            )}
          </section>

          <section className="panel">
            <div className="section-heading">
              <h2>Semáforo dos Indicadores ({refYear})</h2>
            </div>
            <div className="service-kpi-grid">
              <article className="area-kpi-card" style={{borderColor: '#bbf7d0'}}>
                <strong style={{color: '#166534'}}>{k.semaphores.Verde}</strong>
                <span>Verde (≥ 100% da meta)</span>
              </article>
              <article className="area-kpi-card" style={{borderColor: '#fde68a'}}>
                <strong style={{color: '#92400e'}}>{k.semaphores.Amarelo}</strong>
                <span>Amarelo (70%–99%)</span>
              </article>
              <article className="area-kpi-card" style={{borderColor: '#fecaca'}}>
                <strong style={{color: '#991b1b'}}>{k.semaphores.Vermelho}</strong>
                <span>Vermelho (&lt; 70%)</span>
              </article>
              <article className="area-kpi-card">
                <strong style={{color: '#64748b'}}>{k.semaphores['Sem dados']}</strong>
                <span>Sem dados</span>
              </article>
            </div>
          </section>
        </div>
      )}

      {tab === 'activities' && (
        <section className="panel">
          <div className="section-heading">
            <h2>Matriz de Atividades ({filteredActivities.length})</h2>
            {canEdit && (
              <button
                type="button"
                className="button primary"
                onClick={() => setEditingAct({status: 'Não iniciada', pct_execution: 0, nature: 'Pontual', is_priority: false})}
              >
                <Plus size={16}/> Nova atividade
              </button>
            )}
          </div>

          <FilterBar ariaLabel="Filtros de atividades INC">
            <label>
              Pesquisar
              <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Código, atividade, líder…"/>
            </label>
            <label>
              Área
              <select value={areaFilter} onChange={e => setAreaFilter(e.target.value)}>
                <option value="">Todas as áreas</option>
                {areaOptions.map(a => <option key={a} value={a}>{a}</option>)}
              </select>
            </label>
            <label>
              Estado
              <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
                <option value="">Todos</option>
                {incActivityStatuses.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <label>
              Situação prazo
              <select value={deadlineFilter} onChange={e => setDeadlineFilter(e.target.value)}>
                <option value="">Todas</option>
                <option value="Atrasada">Atrasada</option>
                <option value="A vencer">A vencer (≤60d)</option>
                <option value="Em dia">Em dia</option>
                <option value="Por iniciar">Por iniciar</option>
                <option value="Concluída">Concluída</option>
                <option value="Concluída (indicar data)">Concluída (indicar data)</option>
                <option value="Contínua">Contínua</option>
              </select>
            </label>
          </FilterBar>

          <div style={{display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '14px', flexWrap: 'wrap'}}>
            <label className="checkbox-label" style={{margin: 0}}>
              <input type="checkbox" checked={priorityOnly} onChange={e => setPriorityOnly(e.target.checked)}/>
              <span>Apenas prioritárias</span>
            </label>
            {(areaFilter || statusFilter || deadlineFilter || priorityOnly || search) && (
              <button
                type="button"
                className="text-button"
                onClick={() => {setAreaFilter(''); setStatusFilter(''); setDeadlineFilter(''); setPriorityOnly(false); setSearch('');}}
                style={{display: 'inline-flex', alignItems: 'center', gap: '4px'}}
              >
                <X size={13}/> Limpar filtros
              </button>
            )}
          </div>

          <div className="listing-toolbar-end">
            <span className="muted" style={{fontSize: '12.5px'}}>
              {filteredActivities.length} {filteredActivities.length === 1 ? 'atividade' : 'atividades'}
            </span>
            <ViewSwitcher view={actView} onChange={setActView}/>
          </div>

          {filteredActivities.length ? (
            <>
            {actView === 'cards' ? (
              <div className="listing-cards-grid">
                {pagedActivities.map(act => {
                  const dl = computeDeadlineStatus(act);
                  return (
                    <article className="listing-card institutional-card" key={act.id}>
                      <div className="listing-card-head">
                        <span className="eyebrow" style={{margin: 0}}>{act.code}{act.activity_type ? ` · ${act.activity_type}` : ''}</span>
                        <span className="mywork-status" style={{...deadlineStyle(dl), fontSize: '11px'}}>
                          {dl === 'Atrasada' && <AlertTriangle size={11} style={{marginRight: '3px', verticalAlign: '-1px'}}/>}
                          {dl}
                        </span>
                      </div>
                      <strong className="listing-card-title table-clamp-2" title={act.activity_text}>{act.activity_text}</strong>
                      <small className="listing-card-meta">
                        {act.area}{act.lead_entity ? ` · ${act.lead_entity}` : ''}
                      </small>
                      <div style={{display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px'}}>
                        <div style={{flex: 1, height: '5px', background: '#e2e8f0', borderRadius: '999px', overflow: 'hidden'}}>
                          <div style={{width: `${Math.min(100, act.pct_execution)}%`, height: '100%', background: act.status === 'Concluída' ? '#15803d' : '#0F3A52'}}/>
                        </div>
                        <span style={{fontSize: '11px', fontWeight: 600}}>{act.pct_execution}%</span>
                      </div>
                      <div className="card-action-footer" style={{marginTop: 'auto', justifyContent: 'space-between'}}>
                        <small className="muted" style={{fontSize: '11.5px'}}>{act.budget_planned > 0 ? fmtMoney(act.budget_planned) : 'Sem orçamento'}</small>
                        <ActionRow>
                          {canEdit && <ActionIconButton variant="edit" label="Editar atividade" onClick={() => setEditingAct(act)}/>}
                          {canEdit && <ActionIconButton variant="delete" label="Eliminar atividade" onClick={() => void deleteActivity(act)}/>}
                        </ActionRow>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
            <div className="table-scroll-responsive">
              <table className="data-table data-table-compact" style={{tableLayout: 'fixed', width: '100%'}}>
                <colgroup>
                  <col style={{width: '9%'}}/>
                  <col style={{width: '35%'}}/>
                  <col style={{width: '13%'}}/>
                  <col style={{width: '15%'}}/>
                  <col style={{width: '10%'}}/>
                  <col style={{width: '10%'}}/>
                  <col style={{width: '8%'}}/>
                </colgroup>
                <thead>
                  <tr>
                    <th>Código</th>
                    <th>Atividade / Área</th>
                    <th>Entidade líder</th>
                    <th>Situação prazo</th>
                    <th>Execução</th>
                    <th>Previsto</th>
                    <th className="action-col sticky-actions">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedActivities.map(act => {
                    const dl = computeDeadlineStatus(act);
                    return (
                      <tr key={act.id}>
                        <td style={{whiteSpace: 'nowrap', verticalAlign: 'top'}}>
                          <strong>{act.code}</strong>
                          {act.activity_type && <small className="muted" style={{display: 'block'}}>{act.activity_type}</small>}
                        </td>
                        <td style={{whiteSpace: 'normal', verticalAlign: 'top', overflow: 'hidden'}}>
                          <div className="table-clamp-2" title={act.activity_text} style={{overflowWrap: 'anywhere', lineHeight: 1.35}}>
                            {act.activity_text}
                            {act.is_priority && (
                              <span className="mywork-status" style={{marginLeft: '6px', background: '#fef3c7', color: '#92400e', fontSize: '10px', padding: '1px 6px'}}>
                                Prioritária
                              </span>
                            )}
                          </div>
                          <small className="muted" style={{display: 'block', marginTop: '3px', overflowWrap: 'anywhere'}}>
                            {act.area}
                          </small>
                        </td>
                        <td style={{whiteSpace: 'normal', verticalAlign: 'top', fontSize: '12.5px'}}>
                          <div>{act.lead_entity || '—'}</div>
                          {act.focal_point && <small className="muted" style={{display: 'block'}}>{act.focal_point}</small>}
                        </td>
                        <td style={{whiteSpace: 'normal', verticalAlign: 'top'}}>
                          <span className="mywork-status" style={{...deadlineStyle(dl), fontSize: '11.5px'}}>
                            {dl === 'Atrasada' && <AlertTriangle size={11} style={{marginRight: '3px', verticalAlign: '-1px'}}/>}
                            {dl}
                          </span>
                          {act.planned_end_date && (
                            <small className="muted" style={{display: 'block', marginTop: '3px'}}>Prazo: {day(act.planned_end_date)}</small>
                          )}
                        </td>
                        <td style={{whiteSpace: 'nowrap', verticalAlign: 'top'}}>
                          <span style={{fontSize: '12px', fontWeight: 600}}>{act.pct_execution}%</span>
                          <div style={{height: '5px', background: '#e2e8f0', borderRadius: '999px', overflow: 'hidden', marginTop: '4px'}}>
                            <div style={{width: `${Math.min(100, act.pct_execution)}%`, height: '100%', background: act.status === 'Concluída' ? '#15803d' : '#0F3A52'}}/>
                          </div>
                        </td>
                        <td style={{whiteSpace: 'nowrap', verticalAlign: 'top', fontSize: '12px'}}>
                          {act.budget_planned > 0 ? fmtMoney(act.budget_planned) : '—'}
                        </td>
                        <td className="action-col sticky-actions">
                          <ActionRow>
                            {canEdit && <ActionIconButton variant="edit" label="Editar atividade" onClick={() => setEditingAct(act)}/>}
                            {canEdit && <ActionIconButton variant="delete" label="Eliminar atividade" onClick={() => void deleteActivity(act)}/>}
                          </ActionRow>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            )}
            <PaginationBar
              page={safeActPage}
              pageCount={actPageCount}
              pageSize={actPageSize}
              onPageChange={setActPage}
              onPageSizeChange={size => {setActPageSize(size); setActPage(1);}}
              start={filteredActivities.length ? (safeActPage - 1) * actPageSize + 1 : 0}
              end={Math.min(safeActPage * actPageSize, filteredActivities.length)}
              total={filteredActivities.length}
              label="atividades"
              singularLabel="atividade"
            />
            </>
          ) : (
            <EmptyState title="Sem atividades encontradas" text="Ajuste os filtros ou importe a planilha INC."/>
          )}
        </section>
      )}

      {tab === 'indicators' && (
        <section className="panel">
          <div className="section-heading">
            <h2>Ficha de Indicadores — {refYear} ({filteredIndicators.length})</h2>
            {canEdit && (
              <button type="button" className="button primary" onClick={() => setEditingInd({level: 'Processo', measure_type: 'Número', frequency: 'Anual'})}>
                <Plus size={16}/> Novo indicador
              </button>
            )}
          </div>

          <div className="service-filters-4" style={{marginBottom: '14px', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))'}}>
            <label>
              Pesquisar
              <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Código, indicador ou responsável…"/>
            </label>
            <label>
              Área
              <select value={areaFilter} onChange={e => setAreaFilter(e.target.value)}>
                <option value="">Todas as áreas</option>
                {areaOptions.map(a => <option key={a} value={a}>{a}</option>)}
              </select>
            </label>
          </div>

          <div className="listing-toolbar-end">
            <span className="muted" style={{fontSize: '12.5px'}}>
              {filteredIndicators.length} {filteredIndicators.length === 1 ? 'indicador' : 'indicadores'}
            </span>
            <ViewSwitcher view={indView} onChange={setIndView}/>
          </div>

          {filteredIndicators.length ? (
            <>
            {indView === 'cards' ? (
              <div className="listing-cards-grid">
                {pagedIndicators.map(ind => {
                  const sem = computeIndicatorSemaphore(ind, refYear);
                  return (
                    <article className="listing-card institutional-card" key={ind.id}>
                      <div className="listing-card-head">
                        <span className="eyebrow" style={{margin: 0}}>{ind.code}</span>
                        <span className="mywork-status" style={semaphoreStyle(sem.semaphore)}>{sem.semaphore}</span>
                      </div>
                      <strong className="listing-card-title table-clamp-2" title={ind.title}>{ind.title}</strong>
                      <small className="listing-card-meta">{ind.area} · {ind.responsible || 'Sem responsável'}</small>
                      <div className="card-action-footer" style={{marginTop: 'auto', justifyContent: 'space-between'}}>
                        <small className="muted" style={{fontSize: '11.5px'}}>
                          Meta: <strong>{sem.target ?? '—'}</strong> · Real.: <strong>{sem.actual ?? '—'}</strong>
                          {sem.pct !== null ? ` (${sem.pct}%)` : ''}
                        </small>
                        <ActionRow>
                          {canEdit && <ActionIconButton variant="edit" label="Editar indicador" onClick={() => setEditingInd(ind)}/>}
                        </ActionRow>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
            <div className="table-scroll-responsive">
              <table className="data-table data-table-compact" style={{tableLayout: 'fixed', width: '100%'}}>
                <colgroup>
                  <col style={{width: '10%'}}/>
                  <col style={{width: '38%'}}/>
                  <col style={{width: '10%'}}/>
                  <col style={{width: '10%'}}/>
                  <col style={{width: '10%'}}/>
                  <col style={{width: '14%'}}/>
                  <col style={{width: '8%'}}/>
                </colgroup>
                <thead>
                  <tr>
                    <th>Código</th>
                    <th>Indicador / Área</th>
                    <th style={{textAlign: 'right'}}>Meta {refYear}</th>
                    <th style={{textAlign: 'right'}}>Real. {refYear}</th>
                    <th style={{textAlign: 'right'}}>Alcance</th>
                    <th>Semáforo</th>
                    <th className="action-col sticky-actions">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedIndicators.map(ind => {
                    const sem = computeIndicatorSemaphore(ind, refYear);
                    return (
                      <tr key={ind.id}>
                        <td style={{verticalAlign: 'top'}}><strong>{ind.code}</strong></td>
                        <td style={{whiteSpace: 'normal', verticalAlign: 'top', overflow: 'hidden'}}>
                          <div className="table-clamp-2" title={ind.title} style={{overflowWrap: 'anywhere', lineHeight: 1.35}}>{ind.title}</div>
                          <small className="muted" style={{display: 'block', marginTop: '3px'}}>{ind.area} · {ind.responsible || 'Sem responsável'}</small>
                        </td>
                        <td style={{textAlign: 'right', verticalAlign: 'top'}}>{sem.target ?? '—'}</td>
                        <td style={{textAlign: 'right', verticalAlign: 'top'}}>{sem.actual ?? '—'}</td>
                        <td style={{textAlign: 'right', verticalAlign: 'top', fontWeight: 600}}>{sem.pct !== null ? `${sem.pct}%` : '—'}</td>
                        <td style={{verticalAlign: 'top'}}>
                          <span className="mywork-status" style={semaphoreStyle(sem.semaphore)}>{sem.semaphore}</span>
                        </td>
                        <td className="action-col sticky-actions">
                          <ActionRow>
                            {canEdit && <ActionIconButton variant="edit" label="Editar indicador" onClick={() => setEditingInd(ind)}/>}
                          </ActionRow>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            )}
            <PaginationBar
              page={safeIndPage}
              pageCount={indPageCount}
              pageSize={indPageSize}
              onPageChange={setIndPage}
              onPageSizeChange={size => {setIndPageSize(size); setIndPage(1);}}
              start={filteredIndicators.length ? (safeIndPage - 1) * indPageSize + 1 : 0}
              end={Math.min(safeIndPage * indPageSize, filteredIndicators.length)}
              total={filteredIndicators.length}
              label="indicadores"
              singularLabel="indicador"
            />
            </>
          ) : (
            <EmptyState title="Sem indicadores encontrados" text="Importe a planilha INC ou adicione indicadores manualmente."/>
          )}
        </section>
      )}

      {tab === 'changes' && (
        <section className="panel">
          <div className="section-heading">
            <h2>Registo de Reprogramações e Alterações</h2>
            {canEdit && (
              <button type="button" className="button primary" onClick={() => setEditingChg(true)}>
                <Plus size={16}/> Registar alteração
              </button>
            )}
          </div>
          {data.changes.length ? (
            <div className="table-scroll-responsive">
              <table className="data-table data-table-compact">
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>ID</th>
                    <th>Tipo</th>
                    <th>Anterior → Novo</th>
                    <th>Justificação</th>
                    <th>Aprovado em</th>
                  </tr>
                </thead>
                <tbody>
                  {data.changes.map(c => (
                    <tr key={c.id}>
                      <td style={{whiteSpace: 'nowrap'}}>{day(c.change_date)}</td>
                      <td><strong>{c.item_code}</strong></td>
                      <td>{c.change_type}</td>
                      <td style={{fontSize: '12.5px'}}>{c.previous_state || '—'} → {c.new_state || '—'}</td>
                      <td style={{fontSize: '12.5px'}}>{c.justification || '—'}</td>
                      <td style={{fontSize: '12.5px'}}>{c.approved_in || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title="Sem alterações registadas" text="Cada reprogramação de prazo, responsável ou meta aprovada pela INC pode ser registada aqui."/>
          )}
        </section>
      )}

      {editingAct && (
        <BaseFormModal
          formId="inc-activity-form"
          size="lg"
          title={editingAct.id ? `Editar atividade ${editingAct.code}` : 'Nova atividade INC'}
          subtitle="Plano Estratégico INC · Abordagem Uma Só Saúde"
          module="Plano Estratégico INC"
          busy={busy}
          error={error || undefined}
          submitLabel="Guardar"
          onClose={() => setEditingAct(null)}
          onSubmit={e => void saveActivity(e)}
        >
          <label>
            Código
            <input name="code" defaultValue={editingAct.code || ''} required maxLength={40} placeholder="Ex.: 1.1.1.a"/>
          </label>
          <label>
            Tipo
            <input name="activity_type" defaultValue={editingAct.activity_type || ''} maxLength={40} placeholder="GES / TEC / FOR"/>
          </label>
          <label className="full">
            Área estratégica
            <input name="area" defaultValue={editingAct.area || ''} maxLength={180} placeholder="Ex.: 1. Mecanismo de coordenação da INC"/>
          </label>
          <label>
            OE
            <input name="oe_code" defaultValue={editingAct.oe_code || ''} maxLength={40} placeholder="Ex.: 1.1"/>
          </label>
          <label>
            Natureza
            <select name="nature" defaultValue={editingAct.nature || 'Pontual'}>
              <option value="Pontual">Pontual</option>
              <option value="Contínua">Contínua</option>
            </select>
          </label>
          <label className="full">
            Atividade / tarefa
            <textarea name="activity_text" defaultValue={editingAct.activity_text || ''} required rows={3}/>
          </label>
          <label>
            Entidade líder
            <input name="lead_entity" defaultValue={editingAct.lead_entity || ''} maxLength={240}/>
          </label>
          <label>
            Ponto focal
            <input name="focal_point" defaultValue={editingAct.focal_point || ''} maxLength={240}/>
          </label>
          <DateField label="Data início prevista" name="planned_start_date" defaultValue={editingAct.planned_start_date || ''}/>
          <DateField label="Data fim prevista" name="planned_end_date" defaultValue={editingAct.planned_end_date || ''}/>
          <label>
            Estado
            <select name="status" defaultValue={editingAct.status || 'Não iniciada'}>
              {incActivityStatuses.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <label>
            % Execução física
            <input name="pct_execution" type="number" min="0" max="100" defaultValue={editingAct.pct_execution ?? 0}/>
          </label>
          <DateField label="Data de conclusão" name="completion_date" defaultValue={editingAct.completion_date || ''}/>
          <label className="checkbox-label" style={{alignSelf: 'end', height: '40px'}}>
            <input type="checkbox" name="is_priority" defaultChecked={editingAct.is_priority ?? false}/>
            <span>Intervenção prioritária</span>
          </label>
          <label className="full">
            Evidência / meio de verificação
            <input name="evidence" defaultValue={editingAct.evidence || ''} maxLength={2000}/>
          </label>
          <div className="full" style={{borderTop: '1px solid #e2e8f0', paddingTop: '12px'}}>
            <strong style={{fontSize: '13px'}}>Desvios e execução financeira</strong>
          </div>
          <label className="full">
            Causa do desvio
            <select name="deviation_cause" defaultValue={editingAct.deviation_cause || ''}>
              <option value="">Sem desvio</option>
              {incDeviationCauses.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className="full">
            Descrição do desvio
            <textarea name="deviation_description" defaultValue={editingAct.deviation_description || ''} rows={2}/>
          </label>
          <label className="full">
            Ação corretiva proposta
            <textarea name="corrective_action" defaultValue={editingAct.corrective_action || ''} rows={2}/>
          </label>
          <label>
            Novo prazo proposto
            <input name="new_deadline_month" defaultValue={editingAct.new_deadline_month || ''}/>
          </label>
          <label>
            Reprogramação aprovada?
            <select name="reprogramming_approved" defaultValue={editingAct.reprogramming_approved || ''}>
              <option value="">—</option>
              <option value="Sim">Sim</option>
              <option value="Não">Não</option>
              <option value="Pendente">Pendente</option>
            </select>
          </label>
          <label>
            Orçamento previsto (CVE)
            <input name="budget_planned" type="number" min="0" step="1" defaultValue={editingAct.budget_planned ?? 0}/>
          </label>
          <label>
            Fonte de financiamento
            <input name="funding_source" defaultValue={editingAct.funding_source || ''}/>
          </label>
          <label>
            Montante mobilizado (CVE)
            <input name="amount_mobilized" type="number" min="0" step="1" defaultValue={editingAct.amount_mobilized ?? 0}/>
          </label>
          <label>
            Montante executado (CVE)
            <input name="amount_executed" type="number" min="0" step="1" defaultValue={editingAct.amount_executed ?? 0}/>
          </label>
          <label className="full">
            Observações / lições aprendidas
            <textarea name="notes" defaultValue={editingAct.notes || ''} rows={2}/>
          </label>
        </BaseFormModal>
      )}

      {editingInd && (
        <BaseFormModal
          formId="inc-indicator-form"
          size="lg"
          title={editingInd.id ? `Editar indicador ${editingInd.code}` : 'Novo indicador INC'}
          subtitle="Ficha de Indicadores · 2023–2027"
          module="Plano Estratégico INC"
          busy={busy}
          error={error || undefined}
          submitLabel="Guardar indicador"
          onClose={() => setEditingInd(null)}
          onSubmit={e => void saveIndicator(e)}
        >
          <label>
            Código
            <input name="code" defaultValue={editingInd.code || ''} required maxLength={40} placeholder="Ex.: I-1.1.1"/>
          </label>
          <label>
            OE
            <input name="oe_code" defaultValue={editingInd.oe_code || ''} maxLength={40}/>
          </label>
          <label className="full">
            Área
            <input name="area" defaultValue={editingInd.area || ''} maxLength={180}/>
          </label>
          <label className="full">
            Designação do indicador
            <textarea name="title" defaultValue={editingInd.title || ''} required rows={2}/>
          </label>
          <label>
            Responsável
            <input name="responsible" defaultValue={editingInd.responsible || ''}/>
          </label>
          <label>
            Periodicidade
            <input name="frequency" defaultValue={editingInd.frequency || 'Anual'}/>
          </label>
          <div className="full" style={{display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: '8px', borderTop: '1px solid #e2e8f0', paddingTop: '12px'}}>
            {incRefYears.map(y => (
              <label key={`t${y}`} style={{margin: 0}}>
                Meta {y}
                <input name={`target_${y}`} type="number" step="any" defaultValue={(editingInd as any)[`target_${y}`] ?? ''}/>
              </label>
            ))}
            {incRefYears.map(y => (
              <label key={`a${y}`} style={{margin: 0}}>
                Real. {y}
                <input name={`actual_${y}`} type="number" step="any" defaultValue={(editingInd as any)[`actual_${y}`] ?? ''}/>
              </label>
            ))}
          </div>
          <label className="full">
            Análise do período / causas
            <textarea name="period_analysis" defaultValue={editingInd.period_analysis || ''} rows={2}/>
          </label>
          <label className="full">
            Ações para alcançar a meta
            <textarea name="actions_to_reach_target" defaultValue={editingInd.actions_to_reach_target || ''} rows={2}/>
          </label>
        </BaseFormModal>
      )}

      {editingChg && (
        <BaseFormModal
          formId="inc-change-form"
          size="md"
          title="Registar alteração / reprogramação INC"
          subtitle="Histórico formal de alterações ao plano"
          module="Plano Estratégico INC"
          busy={busy}
          error={error || undefined}
          submitLabel="Registar"
          onClose={() => setEditingChg(false)}
          onSubmit={e => void saveChange(e)}
        >
          <DateField label="Data do registo" name="change_date" defaultValue={new Date().toISOString().slice(0, 10)}/>
          <label>
            Código atividade / indicador
            <input name="item_code" required maxLength={60} placeholder="Ex.: 1.1.1.a"/>
          </label>
          <label className="full">
            Tipo de alteração
            <select name="change_type" defaultValue={incChangeTypes[0]}>
              {incChangeTypes.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label>
            Situação anterior
            <textarea name="previous_state" rows={2}/>
          </label>
          <label>
            Nova situação
            <textarea name="new_state" rows={2}/>
          </label>
          <label className="full">
            Justificação
            <textarea name="justification" rows={2}/>
          </label>
          <label className="full">
            Aprovado em (reunião INC / ata n.º)
            <input name="approved_in" maxLength={240}/>
          </label>
        </BaseFormModal>
      )}

      {importOpen && (
        <BaseFormModal
          formId="inc-import-form"
          size="md"
          title="Importar Planilha INC (.xlsx)"
          subtitle="Matriz_Atividades · Ficha_Indicadores · Registo_Alteracoes"
          module="Plano Estratégico INC"
          busy={importBusy}
          error={importError || undefined}
          submitLabel="Importar planilha"
          onClose={() => setImportOpen(false)}
          onSubmit={e => void handleImport(e)}
        >
          <label className="full">
            Ficheiro Excel (.xlsx)
            <input name="file" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required/>
          </label>
          <div className="full hint" style={{lineHeight: 1.5}}>
            Importa automaticamente as folhas <strong>Matriz_Atividades</strong>, <strong>Ficha_Indicadores</strong> e <strong>Registo_Alteracoes</strong>. Os registos existentes com o mesmo código serão atualizados sem duplicações.
          </div>
        </BaseFormModal>
      )}

      {previewPdf && (
        <PdfPreviewModal
          title={previewPdf.title}
          url={previewPdf.url}
          onClose={() => setPreviewPdf(null)}
        />
      )}
    </div>
  );
}
