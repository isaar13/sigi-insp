import React, {useEffect, useMemo, useState} from 'react';
import {BarChart3, CalendarDays, CheckCircle2, ClipboardList, FileSpreadsheet, FileText, Info, Plus, Printer, Save, Send, ShieldCheck, Users, X} from 'lucide-react';
import {
  activityDeviationCauses,
  activityEventTypes,
  activityExecutionStatuses,
  activityExecutionStatusLabels,
  activityPctOptions,
  activityPeriodLabels,
  activityPeriods,
  activityPlanStatusLabels,
  computeAutoEvaluation,
  computeByResponsible,
  indicatorMonths,
  monthLabelsPt,
  sumIndicatorMonths,
  type ActivityExecutionStatus,
  type ActivityPeriod,
  type ActivityPlan,
  type ActivityPlanAccess,
  type ActivityPlanEvent,
  type ActivityPlanIndicator,
  type ActivityPlanItem,
} from '../../../packages/shared/activity-plans.js';
import type {WorkspaceCode} from '../../../packages/shared/institutional.js';
import {api, day, field} from './api.js';
import {ActionIconButton, ActionRow, BaseFormModal, PaginationBar, PdfPreviewModal, ViewSwitcher, usePersistentView} from './ui.js';
import {EmptyState, FilterBar, StatStrip, UnderlineTabs} from './page-layout.js';
import {DateField} from './date-time-field.js';

type PlanResponse = {
  workspace_code: WorkspaceCode;
  workspace_name: string;
  year: number;
  years: number[];
  plan: ActivityPlan | null;
  items: ActivityPlanItem[];
  events: ActivityPlanEvent[];
  indicators: ActivityPlanIndicator[];
  subunits: Array<{id: number; name: string; kind: string; parent_id: number | null}>;
  users: Array<{id: number; name: string}>;
  access: ActivityPlanAccess;
};

type TabKey = 'plan' | 'responsible' | 'evaluation' | 'indicators' | 'events' | 'report';

const fmtMoney = (v: number) => `${Math.round(Number(v || 0)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} CVE`;
const shortUnit = (name: string) => name.replace(/^Serviço de /i, '').replace(/^Departamento de /i, '').replace(/^Gabinete de /i, '');

const statusTone: Record<ActivityExecutionStatus, string> = {
  realizada: 'is-approved',
  em_curso: 'is-analysis',
  nao_realizada: 'is-draft',
};

const planStatusTone: Record<ActivityPlan['status'], string> = {
  draft: 'is-draft',
  submitted: 'is-submitted',
  approved: 'is-approved',
};

export function ActivityPlansPage({code, userId}: {code: WorkspaceCode; userId: number}) {
  const [year, setYear] = useState<number>(new Date().getFullYear());
  const [data, setData] = useState<PlanResponse | null>(null);
  const [tab, setTab] = useState<TabKey>('plan');
  const [periodFilter, setPeriodFilter] = useState<ActivityPeriod | ''>('');
  const [unitFilter, setUnitFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<ActivityExecutionStatus | ''>('');
  const [responsibleFilter, setResponsibleFilter] = useState<string>('');
  const [search, setSearch] = useState('');
  const [evalPeriod, setEvalPeriod] = useState<ActivityPeriod>('Anual');
  const [evalStatusTab, setEvalStatusTab] = useState<'realizada' | 'em_curso' | 'nao_realizada'>('nao_realizada');
  const [evalSearch, setEvalSearch] = useState('');
  const [evalPage, setEvalPage] = useState(1);
  const [evalPageSize, setEvalPageSize] = useState(12);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editingItem, setEditingItem] = useState<Partial<ActivityPlanItem> | null>(null);
  const [editingEvent, setEditingEvent] = useState<Partial<ActivityPlanEvent> | null>(null);
  const [editingIndicator, setEditingIndicator] = useState<Partial<ActivityPlanIndicator> | null>(null);
  const [previewPdf, setPreviewPdf] = useState<{title: string; url: string} | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState('');
  const [itemView, setItemView] = usePersistentView(`insp-activity-plan-view-${code}`, 'table');
  const [itemPage, setItemPage] = useState(1);
  const [itemPageSize, setItemPageSize] = useState(12);

  // Estado dos textos do Relatório
  const [introText, setIntroText] = useState('');
  const [strategicText, setStrategicText] = useState('');
  const [gainsText, setGainsText] = useState('');
  const [finalText, setFinalText] = useState('');

  async function load(targetYear = year) {
    setLoading(true);
    setError('');
    try {
      const res = await api<PlanResponse>(`/api/activity-plans/${code}?year=${targetYear}`);
      setData(res);
      setIntroText(res.plan?.intro_text || '');
      setStrategicText(res.plan?.strategic_objectives_text || '');
      setGainsText(res.plan?.main_gains_text || '');
      setFinalText(res.plan?.final_considerations_text || '');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load(year);
  }, [code, year]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(''), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const filteredItems = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLocaleLowerCase('pt');
    return data.items.filter(item => {
      if (periodFilter && item.period !== periodFilter) return false;
      if (unitFilter && String(item.department_unit_id || '') !== unitFilter) return false;
      if (statusFilter && item.execution_status !== statusFilter) return false;
      if (responsibleFilter) {
        const respLabel = (item.responsible_name || item.responsible_label || '').trim() || 'Sem responsável indicado';
        if (respLabel !== responsibleFilter) return false;
      }
      if (q) {
        const hay = `${item.axis} ${item.pe_initiative_code || ''} ${item.activity} ${item.product} ${item.indicator} ${item.partner} ${item.responsible_name || ''} ${item.responsible_label || ''} ${item.department_unit_name || ''}`.toLocaleLowerCase('pt');
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, periodFilter, unitFilter, statusFilter, responsibleFilter, search]);

  const byResponsible = useMemo(
    () => computeByResponsible(data?.items || []),
    [data?.items],
  );

  useEffect(() => {
    setItemPage(1);
  }, [code, year, periodFilter, unitFilter, statusFilter, responsibleFilter, search]);

  const itemPageCount = Math.max(1, Math.ceil(filteredItems.length / itemPageSize));
  const safeItemPage = Math.min(itemPage, itemPageCount);
  const pagedItems = useMemo(
    () => filteredItems.slice((safeItemPage - 1) * itemPageSize, safeItemPage * itemPageSize),
    [filteredItems, safeItemPage, itemPageSize],
  );

  const evaluation = useMemo(
    () => computeAutoEvaluation(data?.items || [], evalPeriod),
    [data?.items, evalPeriod],
  );

  const evalList = useMemo(() => {
    const base =
      evalStatusTab === 'realizada'
        ? evaluation.products_realized
        : evalStatusTab === 'em_curso'
          ? evaluation.products_in_progress
          : evaluation.products_not_realized;
    const q = evalSearch.trim().toLocaleLowerCase('pt');
    if (!q) return base;
    return base.filter(i =>
      `${i.product} ${i.activity} ${i.axis} ${i.responsible_name || ''} ${i.responsible_label || ''} ${i.non_execution_reason || ''} ${i.deviation_cause || ''}`
        .toLocaleLowerCase('pt')
        .includes(q),
    );
  }, [evaluation, evalStatusTab, evalSearch]);

  useEffect(() => { setEvalPage(1); }, [evalPeriod, evalStatusTab, evalSearch]);
  const evalPageCount = Math.max(1, Math.ceil(evalList.length / evalPageSize));
  const safeEvalPage = Math.min(evalPage, evalPageCount);
  const pagedEvalList = useMemo(
    () => evalList.slice((safeEvalPage - 1) * evalPageSize, safeEvalPage * evalPageSize),
    [evalList, safeEvalPage, evalPageSize],
  );

  const budgetTotals = useMemo(() => {
    const items = data?.items || [];
    return {
      oe: items.reduce((s, i) => s + Number(i.budget_oe || 0), 0),
      mobilize: items.reduce((s, i) => s + Number(i.budget_to_mobilize || 0), 0),
      planned: items.filter(i => i.is_planned).length,
      unplanned: items.filter(i => !i.is_planned).length,
    };
  }, [data?.items]);

  async function ensurePlan(): Promise<ActivityPlan | null> {
    if (data?.plan) return data.plan;
    setBusy(true);
    setError('');
    try {
      const res = await api<{plan: ActivityPlan; message: string}>(`/api/activity-plans/${code}`, {year}, 'POST');
      await load(year);
      setNotice(res.message);
      return res.plan;
    } catch (e) {
      setError((e as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function saveNarrative(nextStatus?: ActivityPlan['status']) {
    setBusy(true);
    setError('');
    try {
      const body = {
        year,
        intro_text: introText,
        strategic_objectives_text: strategicText,
        main_gains_text: gainsText,
        final_considerations_text: finalText,
        ...(nextStatus ? {status: nextStatus} : {}),
      };
      const res = data?.plan
        ? await api<{plan: ActivityPlan; message: string}>(`/api/activity-plans/${data.plan.id}`, body, 'PATCH')
        : await api<{plan: ActivityPlan; message: string}>(`/api/activity-plans/${code}`, body, 'POST');
      setNotice(res.message);
      await load(year);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function saveItem(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!data?.plan) return;
    const f = e.currentTarget;
    setBusy(true);
    setError('');
    const body = {
      axis: field(f, 'axis'),
      general_objective: field(f, 'general_objective'),
      department_unit_id: Number(field(f, 'department_unit_id')) || null,
      pe_initiative_code: field(f, 'pe_initiative_code'),
      pe_objective: field(f, 'pe_objective'),
      activity: field(f, 'activity'),
      product: field(f, 'product'),
      indicator: field(f, 'indicator'),
      schedule: field(f, 'schedule'),
      responsible_id: Number(field(f, 'responsible_id')) || null,
      responsible_label: field(f, 'responsible_label'),
      partner: field(f, 'partner'),
      budget_oe: Number(field(f, 'budget_oe')) || 0,
      budget_to_mobilize: Number(field(f, 'budget_to_mobilize')) || 0,
      is_planned: (f.elements.namedItem('is_planned') as HTMLInputElement | null)?.checked ?? true,
      is_priority: (f.elements.namedItem('is_priority') as HTMLInputElement | null)?.checked ?? false,
      execution_status: field(f, 'execution_status') as ActivityExecutionStatus,
      pct_execution: Number(field(f, 'pct_execution')) || 0,
      completion_date: field(f, 'completion_date') || null,
      evidence: field(f, 'evidence'),
      indicator_result: field(f, 'indicator_result'),
      deviation_cause: field(f, 'deviation_cause'),
      deviation_description: field(f, 'deviation_description'),
      corrective_action: field(f, 'corrective_action'),
      new_deadline: field(f, 'new_deadline'),
      non_execution_reason: field(f, 'non_execution_reason'),
      notes: field(f, 'notes'),
      period: field(f, 'period') as ActivityPeriod,
    };
    try {
      const existingId = editingItem?.id;
      const res = existingId
        ? await api<{message: string}>(`/api/activity-plan-items/${existingId}`, body, 'PATCH')
        : await api<{message: string}>(`/api/activity-plans/${data.plan.id}/items`, body, 'POST');
      setEditingItem(null);
      setNotice(res.message);
      await load(year);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleImportExcel(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!data?.plan) return;
    const formData = new FormData(e.currentTarget);
    const file = formData.get('file');
    if (!(file instanceof File) || file.size === 0) {
      setImportError('Selecione um ficheiro Excel (.xlsx) válido.');
      return;
    }
    setImportBusy(true);
    setImportError('');
    try {
      const res = await api<{imported: number; message: string}>(`/api/activity-plans/${data.plan.id}/import-excel`, formData, 'POST');
      setImportOpen(false);
      setNotice(res.message || `Importadas ${res.imported} atividades com sucesso.`);
      await load(year);
    } catch (err) {
      setImportError((err as Error).message);
    } finally {
      setImportBusy(false);
    }
  }

  async function deleteItem(item: ActivityPlanItem) {
    if (!confirm(`Eliminar a atividade "${item.activity}"?`)) return;
    setBusy(true);
    setError('');
    try {
      const res = await api<{message: string}>(`/api/activity-plan-items/${item.id}`, {}, 'DELETE');
      setNotice(res.message);
      await load(year);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function saveEvent(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!data?.plan) return;
    const f = e.currentTarget;
    setBusy(true);
    setError('');
    const participantsRaw = field(f, 'participants').trim();
    const body = {
      title: field(f, 'title'),
      event_type: field(f, 'event_type'),
      period: field(f, 'period') as ActivityPeriod,
      event_date: field(f, 'event_date') || null,
      participants: participantsRaw === '' ? null : Number(participantsRaw),
      notes: field(f, 'notes'),
    };
    try {
      const existingId = editingEvent?.id;
      const res = existingId
        ? await api<{message: string}>(`/api/activity-plan-events/${existingId}`, body, 'PATCH')
        : await api<{message: string}>(`/api/activity-plans/${data.plan.id}/events`, body, 'POST');
      setEditingEvent(null);
      setNotice(res.message);
      await load(year);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function deleteEvent(ev: ActivityPlanEvent) {
    if (!confirm(`Eliminar o evento "${ev.title}"?`)) return;
    setBusy(true);
    setError('');
    try {
      const res = await api<{message: string}>(`/api/activity-plan-events/${ev.id}`, {}, 'DELETE');
      setNotice(res.message);
      await load(year);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function saveIndicator(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!data?.plan) return;
    const f = e.currentTarget;
    setBusy(true);
    setError('');
    const targetRaw = field(f, 'target_annual').trim();
    const body = {
      title: field(f, 'title'),
      unit: field(f, 'unit'),
      target_annual: targetRaw === '' ? null : Number(targetRaw),
      m1: Number(field(f, 'm1')) || 0,
      m2: Number(field(f, 'm2')) || 0,
      m3: Number(field(f, 'm3')) || 0,
      m4: Number(field(f, 'm4')) || 0,
      m5: Number(field(f, 'm5')) || 0,
      m6: Number(field(f, 'm6')) || 0,
      m7: Number(field(f, 'm7')) || 0,
      m8: Number(field(f, 'm8')) || 0,
      m9: Number(field(f, 'm9')) || 0,
      m10: Number(field(f, 'm10')) || 0,
      m11: Number(field(f, 'm11')) || 0,
      m12: Number(field(f, 'm12')) || 0,
      notes: field(f, 'notes'),
    };
    try {
      const existingId = editingIndicator?.id;
      const res = existingId
        ? await api<{message: string}>(`/api/activity-plan-indicators/${existingId}`, body, 'PATCH')
        : await api<{message: string}>(`/api/activity-plans/${data.plan.id}/indicators`, body, 'POST');
      setEditingIndicator(null);
      setNotice(res.message);
      await load(year);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function deleteIndicator(ind: ActivityPlanIndicator) {
    if (!confirm(`Eliminar o indicador "${ind.title}"?`)) return;
    setBusy(true);
    setError('');
    try {
      const res = await api<{message: string}>(`/api/activity-plan-indicators/${ind.id}`, {}, 'DELETE');
      setNotice(res.message);
      await load(year);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (loading && !data) return <p role="status">A carregar Plano de Atividades…</p>;
  if (error && !data) {
    return (
      <section className="panel" role="alert">
        <p>{error}</p>
        <button className="button secondary" onClick={() => void load(year)}>Tentar novamente</button>
      </section>
    );
  }
  if (!data) return null;

  const canEdit = data.access.can_edit_plan;
  const canApprove = data.access.can_approve;
  const plan = data.plan;
  const hasActivities = data.items.length > 0;
  const yearOptions = Array.from(new Set([new Date().getFullYear(), new Date().getFullYear() + 1, ...data.years])).sort((a, b) => b - a);

  return (
    <div className="stack" style={{gap: '14px'}}>
      {error && <div className="inline-error" role="alert">{error}</div>}
      {notice && <div className="panel" role="status" style={{borderColor: '#bbf7d0', background: '#f0fdf4', color: '#166534', padding: '10px 14px', margin: 0}}>{notice}</div>}

      <section className="panel pl-compact-panel">
        <div className="section-heading" style={{flexWrap: 'wrap', gap: '10px', marginBottom: '10px'}}>
          <div style={{display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap'}}>
            <div style={{display: 'inline-flex', alignItems: 'center', gap: '8px'}}>
              <label htmlFor="activity-plan-year" className="muted" style={{fontSize: '13px', fontWeight: 600, margin: 0, display: 'inline', whiteSpace: 'nowrap'}}>Ano</label>
              <select
                id="activity-plan-year"
                value={year}
                onChange={e => setYear(Number(e.target.value))}
                style={{height: '36px', minWidth: '96px', padding: '0 10px', lineHeight: '1.2'}}
              >
                {yearOptions.map(y => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>
            {plan && (
              <span className={`mywork-status ${planStatusTone[plan.status]}`}>
                {activityPlanStatusLabels[plan.status]}
              </span>
            )}
          </div>
          <div className="actions" style={{flexWrap: 'wrap', gap: '8px'}}>
            {plan && (
              <>
                <a
                  className="button secondary"
                  style={{padding: '8px 12px', fontSize: '12px'}}
                  href={`/api/activity-plans/${plan.id}/export.xlsx`}
                  download
                >
                  <FileSpreadsheet size={15}/> Exportar Excel (.xlsx)
                </a>
                <button
                  type="button"
                  className="button secondary"
                  style={{padding: '8px 12px', fontSize: '12px'}}
                  disabled={!hasActivities}
                  title={!hasActivities ? 'Adicione pelo menos uma atividade neste ano para gerar o Plano em PDF.' : undefined}
                  onClick={() => setPreviewPdf({
                    title: `Plano de Atividades ${plan.year} — ${data.workspace_name}`,
                    url: `/api/activity-plans/${plan.id}/plan.pdf`,
                  })}
                >
                  <Printer size={15}/> Ver / Imprimir Plano (PDF)
                </button>
                <button
                  type="button"
                  className="button secondary"
                  style={{padding: '8px 12px', fontSize: '12px'}}
                  disabled={!hasActivities}
                  title={!hasActivities ? 'Adicione pelo menos uma atividade neste ano para gerar o Relatório em PDF.' : undefined}
                  onClick={() => setPreviewPdf({
                    title: `Relatório de Atividades ${plan.year} (${activityPeriodLabels[evalPeriod]})`,
                    url: `/api/activity-plans/${plan.id}/report.pdf?period=${evalPeriod}`,
                  })}
                >
                  <FileText size={15}/> Ver / Imprimir Relatório (PDF)
                </button>
              </>
            )}
            {!plan && canEdit && (
              <button type="button" className="button primary" disabled={busy} onClick={() => void ensurePlan()}>
                <Plus size={16}/> Iniciar Plano {year}
              </button>
            )}
          </div>
        </div>

        {plan && !hasActivities && (
          <p className="pl-pdf-disabled-note" role="status">
            <Info size={14} aria-hidden="true"/>
            <span>Os botões <strong>Ver / Imprimir Plano</strong> e <strong>Relatório (PDF)</strong> estão desativados porque ainda não existem atividades registadas para {year}.</span>
          </p>
        )}

        <StatStrip
          ariaLabel="Indicadores do Plano de Atividades"
          items={[
            {label: 'Atividades programadas', value: budgetTotals.planned, accent: budgetTotals.planned > 0},
            {label: `Execução (${evalPeriod})`, value: `${evaluation.pct_global}%`, accent: evaluation.pct_global > 0},
            {label: 'Orçamento OE', value: fmtMoney(budgetTotals.oe), accent: budgetTotals.oe > 0},
            {label: 'Orçamento a mobilizar', value: fmtMoney(budgetTotals.mobilize), accent: budgetTotals.mobilize > 0},
          ]}
        />

        <UnderlineTabs<TabKey>
          ariaLabel="Secções do Plano de Atividades"
          activeKey={tab}
          onChange={setTab}
          items={[
            {key: 'plan', label: 'Plano de Atividades', icon: <ClipboardList size={15}/>},
            {key: 'responsible', label: 'Por responsável', icon: <Users size={15}/>},
            {key: 'evaluation', label: 'Autoavaliação & Balanço', icon: <CheckCircle2 size={15}/>},
            {key: 'indicators', label: 'Indicadores Mensais', icon: <BarChart3 size={15}/>},
            {key: 'events', label: 'Eventos e Capacitações', icon: <CalendarDays size={15}/>},
            {key: 'report', label: 'Relatório de Atividades', icon: <FileText size={15}/>},
          ]}
        />
      </section>

      {!plan ? (
        <section className="panel pl-compact-panel">
          <EmptyState
            title={`Sem Plano de Atividades para ${year}`}
            text={canEdit
              ? `Clique em "Iniciar Plano ${year}" para começar a registar atividades, metas, eventos e relatório anual.`
              : `A coordenação ainda não criou o Plano de Atividades de ${year} para esta área.`}
          />
        </section>
      ) : (
        <>
          {tab === 'plan' && (
            <section className="panel pl-compact-panel">
              <div className="section-heading" style={{marginBottom: '10px'}}>
                <h2>Atividades planeadas e executadas ({filteredItems.length})</h2>
                {canEdit && (
                  <div className="actions" style={{flexWrap: 'wrap'}}>
                    <button
                      type="button"
                      className="button secondary"
                      onClick={() => {
                        setImportError('');
                        setImportOpen(true);
                      }}
                    >
                      <FileSpreadsheet size={15}/> Importar Excel (.xlsx)
                    </button>
                    <button
                      type="button"
                      className="button primary"
                      onClick={() => setEditingItem({
                        axis: '',
                        is_planned: true,
                        is_priority: false,
                        pct_execution: 0,
                        execution_status: 'nao_realizada',
                        period: 'Anual',
                        budget_oe: 0,
                        budget_to_mobilize: 0,
                      })}
                    >
                      <Plus size={16}/> Nova atividade
                    </button>
                  </div>
                )}
              </div>

              {responsibleFilter && (
                <div style={{marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '8px'}}>
                  <span className="mywork-status is-analysis" style={{display: 'inline-flex', alignItems: 'center', gap: '6px'}}>
                    Responsável: <strong>{responsibleFilter}</strong>
                    <button
                      type="button"
                      aria-label="Limpar filtro de responsável"
                      onClick={() => setResponsibleFilter('')}
                      style={{background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'inline-flex', color: 'inherit'}}
                    >
                      <X size={13}/>
                    </button>
                  </span>
                </div>
              )}

              <FilterBar ariaLabel="Filtros de atividades">
                <label>
                  Pesquisar
                  <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Eixo, atividade, produto ou parceiro"/>
                </label>
                <label>
                  Período
                  <select value={periodFilter} onChange={e => setPeriodFilter(e.target.value as ActivityPeriod | '')}>
                    <option value="">Todos</option>
                    {activityPeriods.map(p => <option key={p} value={p}>{activityPeriodLabels[p]}</option>)}
                  </select>
                </label>
                <label>
                  Unidade / Departamento
                  <select value={unitFilter} onChange={e => setUnitFilter(e.target.value)}>
                    <option value="">Todas</option>
                    {data.subunits.map(u => <option key={u.id} value={u.id} title={u.name}>{shortUnit(u.name)}</option>)}
                  </select>
                </label>
                <label>
                  Estado de execução
                  <select value={statusFilter} onChange={e => setStatusFilter(e.target.value as ActivityExecutionStatus | '')}>
                    <option value="">Todos</option>
                    {activityExecutionStatuses.map(st => <option key={st} value={st}>{activityExecutionStatusLabels[st]}</option>)}
                  </select>
                </label>
              </FilterBar>

              <div className="listing-toolbar-end">
                <span className="muted" style={{fontSize: '12.5px'}}>
                  {filteredItems.length} {filteredItems.length === 1 ? 'atividade' : 'atividades'}
                </span>
                <ViewSwitcher view={itemView} onChange={setItemView}/>
              </div>

              {filteredItems.length ? (
                <>
                {itemView === 'cards' ? (
                  <div className="listing-cards-grid">
                    {pagedItems.map(item => {
                      const canEditRow = canEdit || Number(item.responsible_id) === userId;
                      return (
                        <article className="listing-card institutional-card" key={item.id}>
                          <div className="listing-card-head">
                            <span className="eyebrow" style={{margin: 0}}>{item.pe_initiative_code || item.period}</span>
                            <span className={`mywork-status ${statusTone[item.execution_status]}`}>
                              {activityExecutionStatusLabels[item.execution_status]}
                            </span>
                          </div>
                          <strong className="listing-card-title table-clamp-2" title={item.activity}>{item.activity}</strong>
                          {item.is_priority && (
                            <span className="mywork-status" style={{alignSelf: 'flex-start', background: '#fef3c7', color: '#92400e', fontSize: '10.5px', padding: '1px 6px'}}>
                              Prioritária
                            </span>
                          )}
                          {item.product && <p className="listing-card-meta table-clamp-2" style={{margin: 0}}>{item.product}</p>}
                          <small className="listing-card-meta">
                            {item.axis || 'Sem eixo'}
                            {(item.responsible_name || item.responsible_label) ? ` · ${item.responsible_name || item.responsible_label}` : ''}
                          </small>
                          <div style={{display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px'}}>
                            <div style={{flex: 1, height: '5px', background: '#e2e8f0', borderRadius: '999px', overflow: 'hidden'}}>
                              <div style={{width: `${Math.min(100, Math.max(0, Number(item.pct_execution || 0)))}%`, height: '100%', background: item.execution_status === 'realizada' ? '#15803d' : '#0F3A52'}}/>
                            </div>
                            <span style={{fontSize: '11px', color: '#475569', fontWeight: 600}}>{Number(item.pct_execution || 0)}%</span>
                          </div>
                          <div className="card-action-footer" style={{marginTop: 'auto', justifyContent: 'space-between'}}>
                            <small className="muted" style={{fontSize: '11.5px'}}>OE: {fmtMoney(item.budget_oe)}</small>
                            <ActionRow>
                              {canEditRow && <ActionIconButton variant="edit" label="Editar atividade" onClick={() => setEditingItem(item)}/>}
                              {canEdit && <ActionIconButton variant="delete" label="Eliminar atividade" onClick={() => void deleteItem(item)}/>}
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
                      <col style={{width: '30%'}}/>
                      <col style={{width: '24%'}}/>
                      <col style={{width: '10%'}}/>
                      <col style={{width: '11%'}}/>
                      <col style={{width: '15%'}}/>
                      <col style={{width: '10%'}}/>
                    </colgroup>
                    <thead>
                      <tr>
                        <th>Atividade / Eixo</th>
                        <th>Produto / Indicador</th>
                        <th>Período</th>
                        <th>Estado</th>
                        <th>Orçamento</th>
                        <th className="action-col sticky-actions">Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedItems.map(item => {
                        const canEditRow = canEdit || Number(item.responsible_id) === userId;
                        return (
                          <tr key={item.id}>
                            <td style={{whiteSpace: 'normal', verticalAlign: 'top', overflow: 'hidden'}}>
                              <div className="table-clamp-2" title={item.activity} style={{whiteSpace: 'normal', overflowWrap: 'anywhere', lineHeight: 1.35}}>
                                <strong>{item.activity}</strong>
                                {item.is_priority && (
                                  <span className="mywork-status is-draft" style={{marginLeft: '6px', background: '#fef3c7', color: '#92400e', fontSize: '10.5px', padding: '1px 6px'}}>
                                    Prioritária
                                  </span>
                                )}
                              </div>
                              <small className="muted" title={item.department_unit_name || undefined} style={{display: 'block', whiteSpace: 'normal', overflowWrap: 'anywhere', lineHeight: 1.35, marginTop: '4px'}}>
                                {item.pe_initiative_code ? `${item.pe_initiative_code} · ` : ''}
                                {item.axis || 'Sem eixo'}
                                {!item.is_planned ? ' · Não programada' : ''}
                                {item.department_unit_name ? ` · ${shortUnit(item.department_unit_name)}` : ''}
                                {(item.responsible_name || item.responsible_label) ? ` · ${item.responsible_name || item.responsible_label}` : ''}
                              </small>
                            </td>
                            <td style={{whiteSpace: 'normal', verticalAlign: 'top', overflow: 'hidden'}}>
                              <div className="table-clamp-2" title={item.product || item.indicator} style={{whiteSpace: 'normal', overflowWrap: 'anywhere', lineHeight: 1.35}}>
                                {item.product || '—'}
                              </div>
                              {item.indicator && <small className="muted" style={{display: 'block', whiteSpace: 'normal', overflowWrap: 'anywhere', lineHeight: 1.35, marginTop: '4px'}}>{item.indicator}</small>}
                            </td>
                            <td style={{whiteSpace: 'nowrap', verticalAlign: 'top'}}>
                              <span>{item.period}</span>
                              {item.schedule && <small className="muted" style={{display: 'block', whiteSpace: 'normal', overflowWrap: 'anywhere', lineHeight: 1.3, marginTop: '4px'}}>{item.schedule}</small>}
                            </td>
                            <td style={{whiteSpace: 'nowrap', verticalAlign: 'top'}}>
                              <span className={`mywork-status ${statusTone[item.execution_status]}`}>
                                {activityExecutionStatusLabels[item.execution_status]}
                              </span>
                              <div style={{marginTop: '6px', display: 'flex', alignItems: 'center', gap: '6px'}}>
                                <div style={{flex: 1, height: '5px', background: '#e2e8f0', borderRadius: '999px', overflow: 'hidden', minWidth: '42px'}}>
                                  <div style={{width: `${Math.min(100, Math.max(0, Number(item.pct_execution || 0)))}%`, height: '100%', background: item.execution_status === 'realizada' ? '#15803d' : '#0F3A52'}}/>
                                </div>
                                <span style={{fontSize: '10.5px', color: '#475569', fontWeight: 600}}>{Number(item.pct_execution || 0)}%</span>
                              </div>
                            </td>
                            <td style={{whiteSpace: 'nowrap', verticalAlign: 'top', fontSize: '12px', lineHeight: 1.45}}>
                              <div>OE: {fmtMoney(item.budget_oe)}</div>
                              {item.budget_to_mobilize > 0 && <small className="muted" style={{display: 'block'}}>Mob.: {fmtMoney(item.budget_to_mobilize)}</small>}
                            </td>
                            <td className="action-col sticky-actions">
                              <ActionRow>
                                {canEditRow && (
                                  <ActionIconButton variant="edit" label="Editar atividade" onClick={() => setEditingItem(item)}/>
                                )}
                                {canEdit && (
                                  <ActionIconButton variant="delete" label="Eliminar atividade" onClick={() => void deleteItem(item)}/>
                                )}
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
                  page={safeItemPage}
                  pageCount={itemPageCount}
                  pageSize={itemPageSize}
                  onPageChange={setItemPage}
                  onPageSizeChange={size => {setItemPageSize(size); setItemPage(1);}}
                  start={filteredItems.length ? (safeItemPage - 1) * itemPageSize + 1 : 0}
                  end={Math.min(safeItemPage * itemPageSize, filteredItems.length)}
                  total={filteredItems.length}
                  label="atividades"
                  singularLabel="atividade"
                />
                </>
              ) : (
                <EmptyState
                  title="Sem atividades registadas"
                  text={canEdit ? 'Adicione a primeira atividade do plano anual.' : 'Nenhuma atividade corresponde aos filtros atuais.'}
                />
              )}
            </section>
          )}

          {tab === 'responsible' && (
            <section className="panel">
              <div className="section-heading">
                <div>
                  <h2>Resumo por responsável ({byResponsible.length})</h2>
                  <p className="muted" style={{margin: '2px 0 0', fontSize: '13px'}}>
                    Clique numa linha para filtrar as atividades desse responsável no separador Plano de Atividades.
                  </p>
                </div>
              </div>
              {byResponsible.length ? (
                <div className="table-scroll-responsive">
                  <table className="data-table data-table-compact">
                    <thead>
                      <tr>
                        <th>Responsável</th>
                        <th style={{textAlign: 'right'}}>Linhas</th>
                        <th style={{textAlign: 'right'}}>Concluídas</th>
                        <th style={{textAlign: 'right'}}>% média</th>
                        <th style={{textAlign: 'right'}}>Prioritárias</th>
                        <th style={{textAlign: 'right'}}>Sem calendário</th>
                        <th style={{textAlign: 'right'}}>Sem indicador</th>
                        <th style={{textAlign: 'right'}}>Sem parceiro</th>
                      </tr>
                    </thead>
                    <tbody>
                      {byResponsible.map(row => (
                        <tr
                          key={row.responsible}
                          style={{cursor: 'pointer'}}
                          onClick={() => {
                            setResponsibleFilter(row.responsible);
                            setTab('plan');
                          }}
                        >
                          <td><strong>{row.responsible}</strong></td>
                          <td style={{textAlign: 'right'}}>{row.total}</td>
                          <td style={{textAlign: 'right'}}>{row.completed}</td>
                          <td style={{textAlign: 'right', whiteSpace: 'nowrap'}}>
                            <span style={{fontWeight: 600, color: '#0F3A52'}}>{row.avg_pct}%</span>
                          </td>
                          <td style={{textAlign: 'right'}}>
                            {row.priorities > 0 ? <span style={{color: '#92400e', fontWeight: 600}}>{row.priorities}</span> : '0'}
                          </td>
                          <td style={{textAlign: 'right'}}>{row.missing_schedule}</td>
                          <td style={{textAlign: 'right'}}>{row.missing_indicator}</td>
                          <td style={{textAlign: 'right'}}>{row.missing_partner}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <EmptyState title="Sem atividades registadas" text="Adicione atividades ou importe um ficheiro Excel para ver a distribuição por responsável."/>
              )}
            </section>
          )}

          {tab === 'evaluation' && (
            <div className="stack">
              <section className="panel">
                <div className="section-heading">
                  <div>
                    <h2>Quadro de Autoavaliação e Balanço</h2>
                    <p className="muted" style={{margin: '2px 0 0', fontSize: '13px'}}>
                      Distribuição das atividades programadas ({evaluation.total_planned}) no período selecionado.
                    </p>
                  </div>
                  <div style={{display: 'inline-flex', alignItems: 'center', gap: '8px'}}>
                    <label htmlFor="activity-eval-period" className="muted" style={{fontSize: '13px', fontWeight: 600, margin: 0, display: 'inline', whiteSpace: 'nowrap'}}>Período</label>
                    <select id="activity-eval-period" value={evalPeriod} onChange={e => setEvalPeriod(e.target.value as ActivityPeriod)} style={{height: '40px', padding: '0 12px', lineHeight: '1.2'}}>
                      {activityPeriods.map(p => <option key={p} value={p}>{activityPeriodLabels[p]}</option>)}
                    </select>
                  </div>
                </div>

                <div style={{display: 'flex', height: '10px', borderRadius: '999px', overflow: 'hidden', background: '#e2e8f0', marginBottom: '16px'}}>
                  {evaluation.realizada_pct > 0 && (
                    <div style={{width: `${evaluation.realizada_pct}%`, background: '#16a34a'}} title={`Realizada: ${evaluation.realizada_pct}%`}/>
                  )}
                  {evaluation.em_curso_pct > 0 && (
                    <div style={{width: `${evaluation.em_curso_pct}%`, background: '#0F3A52'}} title={`Em curso: ${evaluation.em_curso_pct}%`}/>
                  )}
                  {evaluation.nao_realizada_pct > 0 && (
                    <div style={{width: `${evaluation.nao_realizada_pct}%`, background: '#cbd5e1'}} title={`Não realizada: ${evaluation.nao_realizada_pct}%`}/>
                  )}
                </div>

                <div className="table-scroll-responsive">
                  <table className="data-table data-table-compact">
                    <thead>
                      <tr>
                        <th>Estado</th>
                        <th style={{textAlign: 'right'}}>Quantidade</th>
                        <th style={{textAlign: 'right'}}>Percentagem</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr style={{cursor: 'pointer'}} onClick={() => setEvalStatusTab('realizada')}>
                        <td><span className="mywork-status is-approved">Realizada</span></td>
                        <td style={{textAlign: 'right'}}><strong>{evaluation.realizada}</strong></td>
                        <td style={{textAlign: 'right'}}>{evaluation.realizada_pct}%</td>
                      </tr>
                      <tr style={{cursor: 'pointer'}} onClick={() => setEvalStatusTab('em_curso')}>
                        <td><span className="mywork-status is-analysis">Em curso</span></td>
                        <td style={{textAlign: 'right'}}><strong>{evaluation.em_curso}</strong></td>
                        <td style={{textAlign: 'right'}}>{evaluation.em_curso_pct}%</td>
                      </tr>
                      <tr style={{cursor: 'pointer'}} onClick={() => setEvalStatusTab('nao_realizada')}>
                        <td><span className="mywork-status is-draft">Não realizada</span></td>
                        <td style={{textAlign: 'right'}}><strong>{evaluation.nao_realizada}</strong></td>
                        <td style={{textAlign: 'right'}}>{evaluation.nao_realizada_pct}%</td>
                      </tr>
                      <tr>
                        <td>Realizada não programada <small className="muted">(excluída do denominador)</small></td>
                        <td style={{textAlign: 'right'}}><strong>{evaluation.realizada_nao_programada}</strong></td>
                        <td style={{textAlign: 'right'}}>—</td>
                      </tr>
                      <tr style={{background: '#f1f5f9'}}>
                        <td><strong>Total (sem não programados)</strong></td>
                        <td style={{textAlign: 'right'}}><strong>{evaluation.total_planned}</strong></td>
                        <td style={{textAlign: 'right'}}><strong>{evaluation.pct_global}% realização global</strong></td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="panel">
                <div className="section-heading" style={{flexWrap: 'wrap', gap: '12px'}}>
                  <UnderlineTabs<'realizada' | 'em_curso' | 'nao_realizada'>
                    ariaLabel="Produtos por estado"
                    activeKey={evalStatusTab}
                    onChange={setEvalStatusTab}
                    items={[
                      {key: 'realizada', label: 'Realizados', count: evaluation.products_realized.length},
                      {key: 'em_curso', label: 'Em curso', count: evaluation.products_in_progress.length},
                      {key: 'nao_realizada', label: 'Não realizados', count: evaluation.products_not_realized.length},
                    ]}
                  />
                  <input
                    type="search"
                    value={evalSearch}
                    onChange={e => setEvalSearch(e.target.value)}
                    placeholder="Pesquisar produto ou responsável…"
                    style={{height: '38px', minWidth: '240px', maxWidth: '320px'}}
                  />
                </div>

                {pagedEvalList.length ? (
                  <>
                    <div className="table-scroll-responsive">
                      <table className="data-table data-table-compact" style={{tableLayout: 'fixed', width: '100%'}}>
                        <colgroup>
                          <col style={{width: '44%'}}/>
                          <col style={{width: '18%'}}/>
                          <col style={{width: '28%'}}/>
                          <col style={{width: '10%'}}/>
                        </colgroup>
                        <thead>
                          <tr>
                            <th>Produto / Atividade</th>
                            <th>Responsável</th>
                            <th>{evalStatusTab === 'nao_realizada' ? 'Motivo / Desvio' : 'Resultado / Evidência'}</th>
                            <th className="action-col sticky-actions">Ações</th>
                          </tr>
                        </thead>
                        <tbody>
                          {pagedEvalList.map(item => {
                            const canEditRow = canEdit || Number(item.responsible_id) === userId;
                            return (
                              <tr key={item.id}>
                                <td style={{whiteSpace: 'normal', verticalAlign: 'top', overflow: 'hidden'}}>
                                  <div className="table-clamp-2" style={{overflowWrap: 'anywhere', lineHeight: 1.35}}>
                                    <strong>{item.product || item.activity}</strong>
                                  </div>
                                  <small className="muted" style={{display: 'block', marginTop: '3px'}}>
                                    {item.axis || 'Sem eixo'}
                                    {!item.is_planned ? ' · Não programada' : ''}
                                  </small>
                                </td>
                                <td style={{whiteSpace: 'normal', verticalAlign: 'top', fontSize: '12.5px'}}>
                                  {item.responsible_name || item.responsible_label || '—'}
                                </td>
                                <td style={{whiteSpace: 'normal', verticalAlign: 'top', fontSize: '12.5px'}}>
                                  {evalStatusTab === 'nao_realizada' ? (
                                    item.deviation_cause || item.non_execution_reason
                                      ? <span style={{color: '#9a3412'}}>{item.deviation_cause || item.non_execution_reason}</span>
                                      : <span className="muted">—</span>
                                  ) : (
                                    item.indicator_result || item.evidence
                                      ? <span>{item.indicator_result || item.evidence}</span>
                                      : <span className="muted">—</span>
                                  )}
                                </td>
                                <td className="action-col sticky-actions">
                                  <ActionRow>
                                    {canEditRow && <ActionIconButton variant="edit" label="Atualizar estado e justificação" onClick={() => setEditingItem(item)}/>}
                                  </ActionRow>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    <PaginationBar
                      page={safeEvalPage}
                      pageCount={evalPageCount}
                      pageSize={evalPageSize}
                      onPageChange={setEvalPage}
                      onPageSizeChange={size => {setEvalPageSize(size); setEvalPage(1);}}
                      start={evalList.length ? (safeEvalPage - 1) * evalPageSize + 1 : 0}
                      end={Math.min(safeEvalPage * evalPageSize, evalList.length)}
                      total={evalList.length}
                      label="produtos"
                      singularLabel="produto"
                    />
                  </>
                ) : (
                  <EmptyState
                    title="Sem produtos neste estado"
                    text="Selecione outro estado acima ou ajuste a pesquisa."
                  />
                )}
              </section>
            </div>
          )}

          {tab === 'indicators' && (
            <section className="panel">
              <div className="section-heading">
                <h2>Indicadores Mensais ({data.indicators.length})</h2>
                {canEdit && (
                  <button
                    type="button"
                    className="button primary"
                    onClick={() => setEditingIndicator({title: '', unit: '', target_annual: null, m1: 0, m2: 0, m3: 0, m4: 0, m5: 0, m6: 0, m7: 0, m8: 0, m9: 0, m10: 0, m11: 0, m12: 0, notes: ''})}
                  >
                    <Plus size={16}/> Novo indicador
                  </button>
                )}
              </div>

              {data.indicators.length ? (
                <div className="stack" style={{gap: '18px'}}>
                  {data.indicators.map(ind => {
                    const months = indicatorMonths(ind);
                    const total = sumIndicatorMonths(ind);
                    const maxVal = Math.max(1, ...months);
                    const targetPct = ind.target_annual && ind.target_annual > 0
                      ? Math.round((total / ind.target_annual) * 1000) / 10
                      : null;
                    return (
                      <article key={ind.id} className="institutional-card" style={{padding: '16px 18px'}}>
                        <div className="section-heading" style={{marginBottom: '12px', alignItems: 'flex-start'}}>
                          <div>
                            <h3 style={{margin: 0, fontSize: '15px'}}>{ind.title}</h3>
                            <p className="muted" style={{margin: '2px 0 0', fontSize: '12.5px'}}>
                              Acumulado: <strong>{total}{ind.unit ? ` ${ind.unit}` : ''}</strong>
                              {ind.target_annual !== null && <> · Meta anual: <strong>{ind.target_annual}{ind.unit ? ` ${ind.unit}` : ''}</strong> ({targetPct}%)</>}
                            </p>
                          </div>
                          {canEdit && (
                            <ActionRow>
                              <ActionIconButton variant="edit" label="Editar indicador" onClick={() => setEditingIndicator(ind)}/>
                              <ActionIconButton variant="delete" label="Eliminar indicador" onClick={() => void deleteIndicator(ind)}/>
                            </ActionRow>
                          )}
                        </div>

                        <div style={{display: 'grid', gridTemplateColumns: 'repeat(12, minmax(0, 1fr))', gap: '6px', alignItems: 'end', height: '120px', paddingTop: '14px'}}>
                          {months.map((val, idx) => {
                            const barPct = Math.round((val / maxVal) * 100);
                            return (
                              <div key={monthLabelsPt[idx]} style={{display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'flex-end', gap: '4px'}} title={`${monthLabelsPt[idx]}: ${val}${ind.unit ? ` ${ind.unit}` : ''}`}>
                                <span style={{fontSize: '10.5px', color: val > 0 ? '#0F3A52' : '#94a3b8', fontWeight: val > 0 ? 600 : 400}}>
                                  {val > 0 ? val : ''}
                                </span>
                                <div style={{width: '100%', maxWidth: '34px', height: `${Math.max(val > 0 ? 8 : 3, barPct * 0.72)}%`, background: val > 0 ? '#0F3A52' : '#e2e8f0', borderRadius: '4px 4px 0 0'}}/>
                                <span style={{fontSize: '10.5px', color: '#64748b'}}>{monthLabelsPt[idx]}</span>
                              </div>
                            );
                          })}
                        </div>
                        {ind.notes && <p className="muted" style={{margin: '10px 0 0', fontSize: '12px'}}>{ind.notes}</p>}
                      </article>
                    );
                  })}
                </div>
              ) : (
                <EmptyState
                  title="Sem indicadores mensais"
                  text="Adicione séries mensais (Jan–Dez) para acompanhar a evolução de atividades, formações, amostras ou campanhas."
                />
              )}
            </section>
          )}

          {tab === 'events' && (
            <section className="panel">
              <div className="section-heading">
                <h2>Eventos e Capacitações ({data.events.length})</h2>
                {canEdit && (
                  <button type="button" className="button primary" onClick={() => setEditingEvent({event_type: 'Formação', period: 'Anual'})}>
                    <Plus size={16}/> Novo evento
                  </button>
                )}
              </div>
              {data.events.length ? (
                <div className="table-scroll-responsive">
                  <table className="data-table data-table-compact">
                    <thead>
                      <tr>
                        <th>Evento</th>
                        <th>Tipo</th>
                        <th>Período</th>
                        <th>Data</th>
                        <th style={{textAlign: 'right'}}>Participantes</th>
                        <th className="action-col sticky-actions">Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.events.map(ev => (
                        <tr key={ev.id}>
                          <td>
                            <strong>{ev.title}</strong>
                            {ev.notes && <div className="muted table-clamp-2" style={{fontSize: '12px'}}>{ev.notes}</div>}
                          </td>
                          <td>{ev.event_type}</td>
                          <td>{ev.period}</td>
                          <td style={{whiteSpace: 'nowrap'}}>{ev.event_date ? day(ev.event_date) : '—'}</td>
                          <td style={{textAlign: 'right'}}>{ev.participants ?? '—'}</td>
                          <td className="action-col sticky-actions">
                            <ActionRow>
                              {canEdit && <ActionIconButton variant="edit" label="Editar evento" onClick={() => setEditingEvent(ev)}/>}
                              {canEdit && <ActionIconButton variant="delete" label="Eliminar evento" onClick={() => void deleteEvent(ev)}/>}
                            </ActionRow>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <EmptyState title="Sem eventos registados" text="Registe formações, workshops, seminários e conferências do serviço."/>
              )}
            </section>
          )}

          {tab === 'report' && (
            <section className="panel">
              <div className="section-heading">
                <h2>Relatório de Atividades {year}</h2>
                <div className="actions" style={{flexWrap: 'wrap'}}>
                  {canEdit && (
                    <button type="button" className="button secondary" disabled={busy} onClick={() => void saveNarrative()}>
                      <Save size={15}/> Guardar textos
                    </button>
                  )}
                  {canEdit && plan.status === 'draft' && (
                    <button type="button" className="button primary" disabled={busy} onClick={() => void saveNarrative('submitted')}>
                      <Send size={15}/> Submeter para aprovação
                    </button>
                  )}
                  {canApprove && plan.status !== 'approved' && (
                    <button type="button" className="button primary" disabled={busy} onClick={() => void saveNarrative('approved')}>
                      <ShieldCheck size={15}/> Aprovar Plano/Relatório
                    </button>
                  )}
                </div>
              </div>

              <div className="stack" style={{gap: '16px'}}>
                <label>
                  1. Contextualização
                  <textarea
                    rows={4}
                    value={introText}
                    disabled={!canEdit}
                    onChange={e => setIntroText(e.target.value)}
                    placeholder="Enquadramento institucional e resumo do ano/período..."
                  />
                </label>
                <label>
                  2. Objetivos Estratégicos
                  <textarea
                    rows={4}
                    value={strategicText}
                    disabled={!canEdit}
                    onChange={e => setStrategicText(e.target.value)}
                    placeholder="Principais objetivos estratégicos definidos para o serviço..."
                  />
                </label>
                <label>
                  3. Principais Ganhos
                  <textarea
                    rows={4}
                    value={gainsText}
                    disabled={!canEdit}
                    onChange={e => setGainsText(e.target.value)}
                    placeholder="Resultados relevantes, parcerias consolidadas e impactos alcançados..."
                  />
                </label>
                <label>
                  4. Considerações Finais
                  <textarea
                    rows={4}
                    value={finalText}
                    disabled={!canEdit}
                    onChange={e => setFinalText(e.target.value)}
                    placeholder="Constrangimentos identificados, lições aprendidas e perspetivas futuras..."
                  />
                </label>
              </div>
              <p className="hint" style={{marginTop: '12px'}}>
                O PDF do Relatório de Atividades junta automaticamente estes textos ao quadro de autoavaliação, às listas de produtos e aos eventos registados.
              </p>
            </section>
          )}
        </>
      )}

      {editingItem && (
        <BaseFormModal
          formId="activity-plan-item-form"
          size="lg"
          title={editingItem.id ? 'Editar atividade' : 'Nova atividade'}
          subtitle={`${data.workspace_name} · ${year}`}
          module="Plano de Atividades"
          busy={busy}
          error={error || undefined}
          submitLabel="Guardar atividade"
          onClose={() => setEditingItem(null)}
          onSubmit={e => void saveItem(e)}
        >
          <label>
            Eixo estratégico
            <input name="axis" defaultValue={editingItem.axis || ''} maxLength={160} placeholder="Ex.: Eixo 1 · Investigação"/>
          </label>
          <label>
            Período
            <select name="period" defaultValue={editingItem.period || 'Anual'}>
              {activityPeriods.map(p => <option key={p} value={p}>{activityPeriodLabels[p]}</option>)}
            </select>
          </label>
          <label className="full">
            Atividade
            <textarea name="activity" defaultValue={editingItem.activity || ''} minLength={2} maxLength={2000} required rows={2}/>
          </label>
          <label className="full">
            Objetivo geral
            <input name="general_objective" defaultValue={editingItem.general_objective || ''} maxLength={2000}/>
          </label>
          <label>
            Departamento / Unidade
            <select name="department_unit_id" defaultValue={editingItem.department_unit_id || ''}>
              <option value="">Não especificado</option>
              {data.subunits.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </label>
          <label>
            Objetivo do PE
            <input name="pe_objective" defaultValue={editingItem.pe_objective || ''} maxLength={2000}/>
          </label>
          <label className="full">
            Produto esperado / entregue
            <input name="product" defaultValue={editingItem.product || ''} maxLength={2000}/>
          </label>
          <label className="full">
            Indicador de realização
            <input name="indicator" defaultValue={editingItem.indicator || ''} maxLength={2000}/>
          </label>
          <label>
            Cronograma
            <input name="schedule" defaultValue={editingItem.schedule || ''} maxLength={120} placeholder="Ex.: Jan–Jun"/>
          </label>
          <label>
            Responsável (conta SIGI)
            <select name="responsible_id" defaultValue={editingItem.responsible_id || ''}>
              <option value="">Não atribuído</option>
              {data.users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </label>
          <label>
            Responsável (texto / sigla)
            <input name="responsible_label" defaultValue={editingItem.responsible_label || ''} maxLength={160} placeholder="Ex.: Coordenação SVS"/>
          </label>
          <label>
            Código da iniciativa PE
            <input name="pe_initiative_code" defaultValue={editingItem.pe_initiative_code || ''} maxLength={40} placeholder="Ex.: INC-1.2"/>
          </label>
          <label className="full">
            Parceiro(s)
            <input name="partner" defaultValue={editingItem.partner || ''} maxLength={240}/>
          </label>
          <label>
            Orçamento OE (CVE)
            <input name="budget_oe" type="number" min="0" step="1" defaultValue={editingItem.budget_oe ?? 0}/>
          </label>
          <label>
            Orçamento a mobilizar (CVE)
            <input name="budget_to_mobilize" type="number" min="0" step="1" defaultValue={editingItem.budget_to_mobilize ?? 0}/>
          </label>
          <label>
            Estado de execução
            <select name="execution_status" defaultValue={editingItem.execution_status || 'nao_realizada'}>
              {activityExecutionStatuses.map(st => <option key={st} value={st}>{activityExecutionStatusLabels[st]}</option>)}
            </select>
          </label>
          <label>
            Percentagem de execução
            <select name="pct_execution" defaultValue={editingItem.pct_execution ?? 0}>
              {activityPctOptions.map(pct => <option key={pct} value={pct}>{pct}%</option>)}
            </select>
          </label>
          <label className="checkbox-label" style={{alignSelf: 'end', height: '40px'}}>
            <input type="checkbox" name="is_planned" defaultChecked={editingItem.is_planned ?? true}/>
            <span>Atividade programada no plano</span>
          </label>
          <label className="checkbox-label" style={{alignSelf: 'end', height: '40px'}}>
            <input type="checkbox" name="is_priority" defaultChecked={editingItem.is_priority ?? false}/>
            <span>Atividade prioritária</span>
          </label>
          <div className="full" style={{borderTop: '1px solid #e2e8f0', paddingTop: '14px', marginTop: '4px'}}>
            <strong style={{fontSize: '13.5px', color: '#0f172a'}}>Execução, evidência e desvios</strong>
          </div>
          <DateField label="Data de conclusão" name="completion_date" defaultValue={editingItem.completion_date || ''}/>
          <label>
            Novo prazo (se reprogramada)
            <input name="new_deadline" defaultValue={editingItem.new_deadline || ''} maxLength={120} placeholder="Ex.: Q3 2027"/>
          </label>
          <label className="full">
            Evidência / entregável
            <input name="evidence" defaultValue={editingItem.evidence || ''} maxLength={2000} placeholder="Link, referência de relatório, acta, etc."/>
          </label>
          <label className="full">
            Resultado do indicador
            <textarea name="indicator_result" defaultValue={editingItem.indicator_result || ''} maxLength={2000} rows={2}/>
          </label>
          <label className="full">
            Causa do desvio / não execução
            <select name="deviation_cause" defaultValue={editingItem.deviation_cause || ''}>
              <option value="">Sem desvio indicado</option>
              {activityDeviationCauses.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className="full">
            Descrição do desvio
            <textarea name="deviation_description" defaultValue={editingItem.deviation_description || ''} maxLength={2000} rows={2}/>
          </label>
          <label className="full">
            Ação corretiva prevista
            <textarea name="corrective_action" defaultValue={editingItem.corrective_action || ''} maxLength={2000} rows={2}/>
          </label>
          <label className="full">
            Motivo da não realização (quando aplicável)
            <textarea name="non_execution_reason" defaultValue={editingItem.non_execution_reason || ''} maxLength={2000} rows={2}/>
          </label>
          <label className="full">
            Notas internas
            <textarea name="notes" defaultValue={editingItem.notes || ''} maxLength={4000} rows={2}/>
          </label>
        </BaseFormModal>
      )}

      {editingEvent && (
        <BaseFormModal
          formId="activity-plan-event-form"
          size="md"
          title={editingEvent.id ? 'Editar evento' : 'Novo evento'}
          subtitle={`${data.workspace_name} · ${year}`}
          module="Plano de Atividades"
          busy={busy}
          error={error || undefined}
          submitLabel="Guardar evento"
          onClose={() => setEditingEvent(null)}
          onSubmit={e => void saveEvent(e)}
        >
          <label className="full">
            Título do evento
            <input name="title" defaultValue={editingEvent.title || ''} minLength={2} maxLength={240} required/>
          </label>
          <label>
            Tipo
            <select name="event_type" defaultValue={editingEvent.event_type || 'Formação'}>
              {activityEventTypes.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label>
            Período
            <select name="period" defaultValue={editingEvent.period || 'Anual'}>
              {activityPeriods.map(p => <option key={p} value={p}>{activityPeriodLabels[p]}</option>)}
            </select>
          </label>
          <DateField label="Data do evento" name="event_date" defaultValue={editingEvent.event_date || ''}/>
          <label>
            Número de participantes
            <input name="participants" type="number" min="0" step="1" defaultValue={editingEvent.participants ?? ''}/>
          </label>
          <label className="full">
            Observações
            <textarea name="notes" defaultValue={editingEvent.notes || ''} maxLength={4000} rows={3}/>
          </label>
        </BaseFormModal>
      )}

      {editingIndicator && (
        <BaseFormModal
          formId="activity-plan-indicator-form"
          size="lg"
          title={editingIndicator.id ? 'Editar indicador mensal' : 'Novo indicador mensal'}
          subtitle={`${data.workspace_name} · ${year}`}
          module="Plano de Atividades"
          busy={busy}
          error={error || undefined}
          submitLabel="Guardar indicador"
          onClose={() => setEditingIndicator(null)}
          onSubmit={e => void saveIndicator(e)}
        >
          <label className="full">
            Nome do indicador
            <input name="title" defaultValue={editingIndicator.title || ''} minLength={2} maxLength={200} required placeholder="Ex.: Formações realizadas"/>
          </label>
          <label>
            Unidade
            <input name="unit" defaultValue={editingIndicator.unit || ''} maxLength={60} placeholder="Ex.: ações, amostras, pessoas"/>
          </label>
          <label>
            Meta anual (opcional)
            <input name="target_annual" type="number" min="0" step="any" defaultValue={editingIndicator.target_annual ?? ''}/>
          </label>
          <div className="full" style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(84px, 1fr))', gap: '10px', borderTop: '1px solid #e2e8f0', paddingTop: '14px', marginTop: '4px'}}>
            {monthLabelsPt.map((label, idx) => {
              const key = `m${idx + 1}` as keyof ActivityPlanIndicator;
              return (
                <label key={key} style={{margin: 0}}>
                  {label}
                  <input name={key} type="number" min="0" step="any" defaultValue={Number(editingIndicator[key] ?? 0)}/>
                </label>
              );
            })}
          </div>
          <label className="full">
            Notas
            <textarea name="notes" defaultValue={editingIndicator.notes || ''} maxLength={2000} rows={2}/>
          </label>
        </BaseFormModal>
      )}

      {importOpen && plan && (
        <BaseFormModal
          formId="activity-plan-import-form"
          size="md"
          title="Importar Plano de Atividades (.xlsx)"
          subtitle={`${data.workspace_name} · ${year}`}
          module="Plano de Atividades"
          busy={importBusy}
          error={importError || undefined}
          submitLabel="Importar atividades"
          onClose={() => setImportOpen(false)}
          onSubmit={e => void handleImportExcel(e)}
        >
          <label className="full">
            Ficheiro Excel (.xlsx)
            <input name="file" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required/>
          </label>
          <div className="full hint" style={{lineHeight: 1.5}}>
            O importador deteta automaticamente folhas como <strong>"Por responsável"</strong>, <strong>"Atividades"</strong> ou <strong>"Matriz"</strong> (ou a primeira folha) e mapeia colunas como:
            {' '}<em>Responsável, Eixo, Departamento / Unidade, Objetivo, Atividade, Produto, Indicador, Calendário, Parceiro, Orçamento OE, Orçamento a mobilizar, Observações</em>.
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
