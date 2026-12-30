import React, {useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle, CalendarCheck, CalendarDays, Check, CheckCircle2,
  ChevronLeft, ChevronRight, Compass, Download, Eye, Lock, Plus, Unlock,
  Upload, Users, X, XCircle,
} from 'lucide-react';
import {HrAvailabilityCalendarPanel, HrMissionsReadonlyPanel} from './hr-missions-panel.js';
import type {EmployeeSummary, EffectivenessReport, EffectivenessRow} from '../../../packages/shared/hr.js';
import {api, day, field} from './api.js';
import {Dialog, Empty, PaginationBar, paginateItems} from './ui.js';
import {DateField} from './date-time-field.js';
import {UnderlineTabs} from './page-layout.js';

const months = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

const groupLabels: Record<string, string> = {
  faltas: 'A. Faltas',
  licencas: 'B. Licenças',
  saude: 'C. Saúde',
  ferias: 'D. Férias',
  dispensas: 'E. Dispensas',
  servico: 'F. Serviço',
  horario: 'G. Horário',
};

const statusLabels: Record<string, {label: string; cls: string}> = {
  pending: {label: 'Pendente', cls: 'is-expiring'},
  approved: {label: 'Aprovado', cls: 'is-valid'},
  rejected: {label: 'Rejeitado', cls: 'is-expired'},
  cancelled: {label: 'Anulado', cls: 'is-missing'},
};

interface OccurrenceType {
  id: number;
  category_group: string;
  code: string;
  name: string;
  maps_to_legacy: string;
  deducts_effective_days: boolean;
  payroll_impact: boolean;
  requires_document: boolean;
  is_sensitive: boolean;
  active: boolean;
}

function calcWeekdays(start: string, end: string, holidayDates: Set<string>): number {
  if (!start || !end || start > end) return 0;
  const c = new Date(`${start}T12:00:00Z`), lim = new Date(`${end}T12:00:00Z`);
  let n = 0;
  while (c <= lim) {
    const k = c.toISOString().slice(0, 10), wd = c.getUTCDay();
    if (wd >= 1 && wd <= 5 && !holidayDates.has(k)) n++;
    c.setUTCDate(c.getUTCDate() + 1);
  }
  return n;
}

export function HrEffectivenessPanel({
  year, month, deductAuthorized, report, employees, access, csrf,
  onYear, onMonth, onDeduct, onReload, onPreview, onMessage, onError,
}: {
  year: number;
  month: number;
  deductAuthorized: boolean;
  report: EffectivenessReport | null;
  employees: EmployeeSummary[];
  access: {is_hr: boolean; is_director: boolean; global: boolean};
  csrf: string;
  onYear: (y: number) => void;
  onMonth: (m: number) => void;
  onDeduct: (v: boolean) => void;
  onReload: () => Promise<void>;
  onPreview: (title: string, url: string) => void;
  onMessage: (m: string) => void;
  onError: (e: string) => void;
}) {
  const [subTab, setSubTab] = useState<'map' | 'history' | 'missions' | 'calendar'>('map');
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [occTypes, setOccTypes] = useState<OccurrenceType[]>([]);
  const [canApprove, setCanApprove] = useState(false);
  const [history, setHistory] = useState<any[]>([]);
  const [histStatus, setHistStatus] = useState('');
  const [histGroup, setHistGroup] = useState('');
  const [mapPage, setMapPage] = useState(1);
  const [mapSize, setMapSize] = useState(12);
  const [histPage, setHistPage] = useState(1);
  const [histSize, setHistSize] = useState(12);
  const [modal, setModal] = useState<'new' | 'close' | null>(null);
  const [selectedUser, setSelectedUser] = useState<EffectivenessRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [localErr, setLocalErr] = useState('');

  // Form state for new structured occurrence
  const defaultDate = `${year}-${String(month).padStart(2, '0')}-01`;
  const [formUserId, setFormUserId] = useState('');
  const [formGroup, setFormGroup] = useState('faltas');
  const [formTypeCode, setFormTypeCode] = useState('');
  const [formStart, setFormStart] = useState(defaultDate);
  const [formEnd, setFormEnd] = useState(defaultDate);
  const [formPeriod, setFormPeriod] = useState<'full_day' | 'half_day_am' | 'half_day_pm' | 'hours'>('full_day');
  const [formHours, setFormHours] = useState('');
  const [closePreview, setClosePreview] = useState<{pending_count: number; missing_docs_count: number} | null>(null);

  const loadMeta = async () => {
    try {
      const [tRes, hRes] = await Promise.all([
        api<{items: OccurrenceType[]; can_approve: boolean}>('/api/hr/effectiveness/occurrence-types'),
        api<{items: any[]; can_approve: boolean}>(`/api/hr/effectiveness/history?year=${year}&month=${month}${histStatus ? `&status=${histStatus}` : ''}${histGroup ? `&category_group=${histGroup}` : ''}`),
      ]);
      setOccTypes(tRes.items);
      setCanApprove(tRes.can_approve);
      setHistory(hRes.items);
    } catch {/* handled quietly */}
  };

  useEffect(() => { void loadMeta(); }, [year, month, histStatus, histGroup]);

  const holidaySet = useMemo(() => new Set((report?.holidays || []).map(h => h.date)), [report]);
  const groupTypes = occTypes.filter(t => t.category_group === formGroup);
  useEffect(() => {
    if (groupTypes.length && !groupTypes.some(t => t.code === formTypeCode)) setFormTypeCode(groupTypes[0].code);
  }, [formGroup, occTypes]);

  const selectedEmp = employees.find(e => e.user_id === Number(formUserId));
  const autoDays = useMemo(() => {
    const wd = calcWeekdays(formStart, formEnd, holidaySet);
    if (formPeriod === 'half_day_am' || formPeriod === 'half_day_pm') return Math.max(0.5, wd * 0.5);
    if (formPeriod === 'hours') return Number(((Number(formHours) || 0) / 8).toFixed(2));
    return wd;
  }, [formStart, formEnd, formPeriod, formHours, holidaySet]);

  const moveMonth = (delta: number) => {
    const d = new Date(Date.UTC(year, month - 1 + delta, 1, 12));
    onYear(d.getUTCFullYear());
    onMonth(d.getUTCMonth() + 1);
  };

  const openNew = (userId?: number) => {
    setFormUserId(userId ? String(userId) : '');
    const d = `${year}-${String(month).padStart(2, '0')}-01`;
    setFormStart(d); setFormEnd(d); setFormPeriod('full_day'); setFormHours(''); setLocalErr('');
    setModal('new');
  };

  const openCloseModal = async () => {
    setLocalErr('');
    try {
      const pv = await api<{pending_count: number; missing_docs_count: number}>(`/api/hr/effectiveness/close-preview?year=${year}&month=${month}`);
      setClosePreview(pv);
    } catch { setClosePreview({pending_count: 0, missing_docs_count: 0}); }
    setModal('close');
  };

  const doAction = async (fn: () => Promise<{message?: string}>) => {
    setBusy(true); setLocalErr('');
    try {
      const res = await fn();
      if (res?.message) onMessage(res.message);
      await Promise.all([onReload(), loadMeta()]);
    } catch (e) {
      const m = (e as Error).message;
      setLocalErr(m); onError(m);
    } finally { setBusy(false); }
  };

  const rows = report?.rows || [];
  const departments = [...new Set(rows.map(r => r.department).filter(Boolean) as string[])].sort();
  const filteredRows = rows.filter(r => {
    if (deptFilter && r.department !== deptFilter) return false;
    if (search.trim()) {
      const emp = employees.find(e => e.user_id === r.user_id);
      const q = search.trim().toLowerCase();
      return `${r.name} ${emp?.employee_number || ''} ${r.department || ''}`.toLowerCase().includes(q);
    }
    return true;
  });

  // KPIs calculados com base nos registos reais
  const totalExpected = filteredRows.reduce((s, r) => s + (report?.working_days || 0), 0);
  const totalEffective = filteredRows.reduce((s, r) => s + r.effective_days, 0);
  const totalVacation = filteredRows.reduce((s, r) => s + r.vacation, 0);
  const totalLeaveHealth = filteredRows.reduce((s, r) => s + r.maternity + r.bereavement + r.sick_leave, 0);
  const totalAuthorized = filteredRows.reduce((s, r) => s + r.authorized, 0);
  const totalUnjustified = filteredRows.reduce((s, r) => s + r.unjustified, 0);
  const globalRate = totalExpected > 0 ? Math.round((totalEffective / totalExpected) * 100) : 0;
  const pendingCount = history.filter(h => h.status === 'pending').length;

  const pagedRows = paginateItems(filteredRows, mapPage, mapSize);
  const pagedHistory = paginateItems(history, histPage, histSize);

  const numCell = (v: number) => <td style={{textAlign: 'center'}}><span className={v > 0 ? 'num-positive' : 'num-zero'}>{v}</span></td>;

  return (
    <div className="stack">
      {/* 8 cartões KPI reais */}
      <div className="hr-eff-kpis">
        <article className="panel stock-stat leave-kpi is-blue"><div className="leave-kpi-top"><span>Colaboradores</span><span className="leave-kpi-icon"><Users size={15}/></span></div><strong>{filteredRows.length}</strong><small>Ativos no filtro</small></article>
        <article className="panel stock-stat leave-kpi is-blue"><div className="leave-kpi-top"><span>Dias previstos</span><span className="leave-kpi-icon"><CalendarDays size={15}/></span></div><strong>{totalExpected}</strong><small>{report?.working_days || 0} dias úteis / pessoa</small></article>
        <article className="panel stock-stat leave-kpi is-green"><div className="leave-kpi-top"><span>Dias efetivos</span><span className="leave-kpi-icon"><CheckCircle2 size={15}/></span></div><strong>{Number(totalEffective.toFixed(1))}</strong><small>Presença apurada</small></article>
        <article className="panel stock-stat leave-kpi is-amber"><div className="leave-kpi-top"><span>Justificadas / Disp.</span><span className="leave-kpi-icon"><AlertTriangle size={15}/></span></div><strong>{totalAuthorized}</strong><small>Autorizadas</small></article>
        <article className="panel stock-stat leave-kpi" style={{borderTopColor: '#dc2626'}}><div className="leave-kpi-top"><span>Injustificadas</span><span className="leave-kpi-icon" style={{background: '#fef2f2', color: '#dc2626'}}><XCircle size={15}/></span></div><strong>{totalUnjustified}</strong><small>Com impacto</small></article>
        <article className="panel stock-stat leave-kpi is-blue"><div className="leave-kpi-top"><span>Férias</span><span className="leave-kpi-icon"><CalendarCheck size={15}/></span></div><strong>{totalVacation}</strong><small>Dias no mês</small></article>
        <article className="panel stock-stat leave-kpi is-purple"><div className="leave-kpi-top"><span>Licenças / Saúde</span><span className="leave-kpi-icon"><Users size={15}/></span></div><strong>{totalLeaveHealth}</strong><small>Mat., nojo e baixa</small></article>
        <article className="panel stock-stat leave-kpi is-green"><div className="leave-kpi-top"><span>Assiduidade</span><span className="leave-kpi-icon"><Check size={15}/></span></div><strong>{globalRate}%</strong><small>Taxa global</small></article>
      </div>

      <section className="panel">
        <div className="section-heading" style={{flexWrap: 'wrap', gap: '12px'}}>
          <div>
            <h2>Mapa de Efetividade Mensal</h2>
            <p className="muted">Calculado automaticamente com feriados oficiais de Cabo Verde (Praia) e ocorrências aprovadas.</p>
          </div>
          <div className="process-toolbar" style={{flexWrap: 'wrap', alignItems: 'center', gap: '8px', marginBottom: 0, justifyContent: 'flex-end'}}>
            <div className="calendar-navigation" style={{gap: '4px'}}>
              <button type="button" className="icon-button" aria-label="Mês anterior" onClick={() => moveMonth(-1)}><ChevronLeft size={16}/></button>
              <select aria-label="Mês" value={month} onChange={e => onMonth(Number(e.target.value))} style={{width: 'auto', minWidth: '122px', minHeight: '36px', padding: '4px 10px'}}>{months.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>
              <input aria-label="Ano" type="number" min={1900} max={2200} value={year} onChange={e => onYear(Number(e.target.value) || year)} style={{width: '76px', minHeight: '36px', padding: '4px 8px'}}/>
              <button type="button" className="icon-button" aria-label="Próximo mês" onClick={() => moveMonth(1)}><ChevronRight size={16}/></button>
            </div>
            {!report?.closed && <button type="button" className="button secondary" style={{minHeight: '36px', padding: '6px 11px', fontSize: '12.5px'}} onClick={() => openNew()}><Plus size={15}/> Nova ocorrência</button>}
            <a className="button secondary" style={{minHeight: '36px', padding: '6px 11px', fontSize: '12.5px'}} href={`/api/hr/effectiveness/export?year=${year}&month=${month}&deduct_authorized=${deductAuthorized}`}><Download size={15}/> CSV</a>
            {access.global && !report?.closed && <button type="button" className="button primary" style={{minHeight: '36px', padding: '6px 12px', fontSize: '12.5px'}} disabled={busy} onClick={() => void openCloseModal()}><Lock size={15}/> Fechar mês</button>}
            {access.global && access.is_director && report?.closed && <button type="button" className="button secondary" style={{minHeight: '36px', padding: '6px 12px', fontSize: '12.5px'}} disabled={busy} onClick={() => void doAction(() => api('/api/hr/effectiveness/reopen', {year, month}))}><Unlock size={15}/> Reabrir mês</button>}
          </div>
        </div>

        {report && (
          <div className="hr-month-strip" role="status">
            <div className="hr-month-strip-meta">
              <span><strong>{months[month - 1]} {year}</strong></span>
              <span><strong>{report.working_days}</strong> dias úteis</span>
              <span>{report.holidays.length > 0 ? <><strong>Feriados:</strong> {report.holidays.map(h => `${day(h.date)} (${h.name})`).join(', ')}</> : 'Sem feriados em dias úteis'}</span>
            </div>
            <div style={{display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap'}}>
              {pendingCount > 0 && <span className="hr-doc-badge is-expiring">{pendingCount} pendente(s)</span>}
              {report.closed
                ? <span className="hr-month-badge is-closed"><Lock size={12}/> Fechado · {report.closed.closed_by_name} ({day(report.closed.closed_at)})</span>
                : <span className="hr-month-badge is-open"><Unlock size={12}/> Em aberto</span>}
            </div>
          </div>
        )}

        <UnderlineTabs
          ariaLabel="Vistas de efetividade"
          activeKey={subTab}
          onChange={k => setSubTab(k as 'map' | 'history' | 'missions' | 'calendar')}
          items={[
            {key: 'map', label: 'Mapa mensal', icon: <CalendarCheck size={15}/>, count: filteredRows.length},
            {key: 'history', label: 'Ocorrências e aprovações', icon: <AlertTriangle size={15}/>, count: history.length},
            {key: 'missions', label: 'Em missão (RH)', icon: <Compass size={15}/>},
            {key: 'calendar', label: 'Calendário integrado', icon: <CalendarDays size={15}/>},
          ]}
        />

        {subTab === 'map' && (
          <div style={{marginTop: '12px'}}>
            <div style={{display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginBottom: '12px'}}>
              <div style={{display: 'flex', flexWrap: 'wrap', gap: '8px', flex: 1}}>
                <input type="search" placeholder="Pesquisar nome ou n.º funcionário…" value={search} onChange={e => { setSearch(e.target.value); setMapPage(1); }} style={{minWidth: '220px', maxWidth: '300px', minHeight: '36px'}}/>
                <select value={deptFilter} onChange={e => { setDeptFilter(e.target.value); setMapPage(1); }} style={{minWidth: '200px', maxWidth: '320px', minHeight: '36px'}}>
                  <option value="">Todos os departamentos</option>
                  {departments.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              {!report?.closed && (
                <label className="checkbox-label" style={{margin: 0, fontSize: '12.5px', color: '#334155'}}>
                  <input type="checkbox" checked={deductAuthorized} onChange={e => onDeduct(e.target.checked)} style={{width: '15px', height: '15px'}}/>
                  Descontar autorizadas (padrão INSP: não)
                </label>
              )}
            </div>

            {filteredRows.length ? (
              <div className="table-scroll-responsive">
                <table className="data-table data-table-compact">
                  <thead>
                    <tr>
                      <th>Colaborador</th>
                      <th>Departamento</th>
                      <th style={{textAlign: 'center'}}>Previstos</th>
                      <th style={{textAlign: 'center'}}>Férias</th>
                      <th style={{textAlign: 'center'}}>Maternidade</th>
                      <th style={{textAlign: 'center'}}>Falecimento</th>
                      <th style={{textAlign: 'center'}}>Baixa Médica</th>
                      <th style={{textAlign: 'center'}}>Autorizadas</th>
                      <th style={{textAlign: 'center'}}>Injustificadas</th>
                      <th style={{textAlign: 'center'}}>Em missão</th>
                      <th style={{textAlign: 'center'}}>Efetivos</th>
                      <th style={{textAlign: 'center'}}>Assid.</th>
                      <th className="sticky-actions" style={{textAlign: 'right'}}/>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedRows.items.map(row => {
                      const expected = report?.working_days || 0;
                      const pct = expected > 0 ? Math.round((row.effective_days / expected) * 100) : 0;
                      return (
                        <tr key={row.user_id}>
                          <td style={{whiteSpace: 'normal', maxWidth: '210px'}}>
                            <button type="button" className="text-button" style={{textAlign: 'left', fontWeight: 700, padding: 0}} onClick={() => setSelectedUser(row)}>
                              {row.name}
                            </button>
                          </td>
                          <td style={{whiteSpace: 'normal', maxWidth: '210px'}} title={row.department || undefined}>{row.department || '—'}</td>
                          <td style={{textAlign: 'center'}}><span className="num-zero">{expected}</span></td>
                          {numCell(row.vacation)}
                          {numCell(row.maternity)}
                          {numCell(row.bereavement)}
                          {numCell(row.sick_leave)}
                          {numCell(row.authorized)}
                          {numCell(row.unjustified)}
                          <td style={{textAlign: 'center'}}>
                            {(row.mission_days || 0) > 0
                              ? <span
                                  className="hr-doc-badge"
                                  style={{background: '#CCFBF1', color: '#0F766E'}}
                                  title={(row.active_missions || []).map(m => `${m.reference} · ${m.destination || 'Em missão'} (${day(m.start_date)}–${day(m.end_date)})`).join('\n')}
                                >{row.mission_days}</span>
                              : <span className="num-zero">0</span>}
                          </td>
                          <td style={{textAlign: 'center'}}><span className={row.effective_days > 0 ? 'num-positive' : 'num-zero'}>{row.effective_days}</span></td>
                          <td style={{textAlign: 'center'}}><span className={`hr-doc-badge ${pct >= 90 ? 'is-valid' : pct >= 75 ? 'is-expiring' : 'is-expired'}`}>{pct}%</span></td>
                          <td className="sticky-actions" style={{textAlign: 'right'}}>
                            {!report?.closed && <button type="button" className="action-icon-btn is-edit" title={`Lançar ocorrência para ${row.name}`} onClick={() => openNew(row.user_id)}><Plus size={14}/></button>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <PaginationBar {...pagedRows} label="colaboradores" singularLabel="colaborador" onPageChange={setMapPage} onPageSizeChange={v => { setMapSize(v); setMapPage(1); }}/>
              </div>
            ) : <Empty title="Sem colaboradores" text="Ajuste os filtros ou confirme o seu âmbito de RH."/>}

            <div className="hr-legend-bar">
              <span><i style={{background: '#16a34a'}}/>Presença</span>
              <span><i style={{background: '#d97706'}}/>Falta justificada</span>
              <span><i style={{background: '#dc2626'}}/>Falta injustificada</span>
              <span><i style={{background: '#1277BC'}}/>Férias</span>
              <span><i style={{background: '#7c3aed'}}/>Licença / Saúde</span>
              <span><i style={{background: '#64748b'}}/>Dispensa</span>
              <span><i style={{background: '#0891b2'}}/>Missão / Serviço</span>
            </div>
          </div>
        )}

        {subTab === 'missions' && (
          <div style={{marginTop: '12px'}}>
            <HrMissionsReadonlyPanel year={year} month={month}/>
          </div>
        )}

        {subTab === 'calendar' && (
          <div style={{marginTop: '12px'}}>
            <HrAvailabilityCalendarPanel year={year} month={month}/>
          </div>
        )}

        {subTab === 'history' && (
          <div style={{marginTop: '12px'}}>
            <div style={{display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '12px'}}>
              <select value={histStatus} onChange={e => setHistStatus(e.target.value)} style={{minWidth: '160px', minHeight: '36px'}}>
                <option value="">Todos os estados</option>
                {Object.entries(statusLabels).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
              <select value={histGroup} onChange={e => setHistGroup(e.target.value)} style={{minWidth: '180px', minHeight: '36px'}}>
                <option value="">Todas as categorias</option>
                {Object.entries(groupLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            {history.length ? (
              <div className="table-scroll-responsive">
                <table className="data-table data-table-compact">
                  <thead>
                    <tr>
                      <th>Colaborador</th>
                      <th>Período</th>
                      <th>Categoria / Tipo</th>
                      <th style={{textAlign: 'center'}}>Dias</th>
                      <th>Estado</th>
                      <th>Comprovativo</th>
                      <th className="sticky-actions" style={{textAlign: 'right'}}>Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedHistory.items.map(item => {
                      const st = statusLabels[item.status] || statusLabels.approved;
                      return (
                        <tr key={item.id}>
                          <td style={{whiteSpace: 'normal', maxWidth: '190px'}}><strong>{item.user_name}</strong><div className="muted" style={{fontSize: '11px'}}>{item.department_name || '—'}</div></td>
                          <td style={{whiteSpace: 'nowrap'}}>{item.start_date ? `${day(item.start_date)}${item.end_date && item.end_date !== item.start_date ? ` – ${day(item.end_date)}` : ''}` : `${months[item.month - 1]} ${item.year}`}</td>
                          <td style={{whiteSpace: 'normal', maxWidth: '210px'}}><strong>{item.type_name || item.category}</strong>{item.payroll_impact && <span className="hr-sensitive-tag" style={{background: '#fffbeb', color: '#92400e', borderColor: '#fde68a'}}>Salarial</span>}{item.note && <div className="muted" style={{fontSize: '11px'}}>{item.note}</div>}</td>
                          <td style={{textAlign: 'center'}}><strong>{item.days}</strong>{item.hours ? <div className="muted" style={{fontSize: '10.5px'}}>{item.hours}h</div> : null}</td>
                          <td><span className={`hr-doc-badge ${st.cls}`}>{st.label}</span></td>
                          <td style={{whiteSpace: 'nowrap'}}>
                            {item.file_stored_name
                              ? <button type="button" className="text-button" onClick={() => onPreview(`Comprovativo · ${item.user_name}`, `/api/hr/effectiveness/entries/${item.id}/file`)}><Eye size={14}/> Ver</button>
                              : <span className="muted">—</span>}
                            {!report?.closed && (
                              <label className="text-button" style={{marginLeft: '8px', cursor: 'pointer'}} title="Anexar / substituir comprovativo">
                                <Upload size={14}/>
                                <input type="file" hidden accept=".pdf,.png,.jpg,.jpeg" onChange={e => {
                                  const f = e.target.files?.[0]; if (!f) return;
                                  const fd = new FormData(); fd.append('file', f);
                                  void doAction(async () => {
                                    const res = await fetch(`/api/hr/effectiveness/entries/${item.id}/file`, {method: 'POST', headers: {'x-csrf-token': csrf}, body: fd});
                                    const j = await res.json().catch(() => ({}));
                                    if (!res.ok) throw Error(j.message || 'Falha no upload.');
                                    return j;
                                  });
                                  e.target.value = '';
                                }}/>
                              </label>
                            )}
                          </td>
                          <td className="sticky-actions" style={{textAlign: 'right', whiteSpace: 'nowrap'}}>
                            {!report?.closed && item.status === 'pending' && canApprove && (
                              <>
                                <button type="button" className="action-icon-btn is-view" title="Aprovar" onClick={() => void doAction(() => api(`/api/hr/effectiveness/entries/${item.id}/decision`, {decision: 'approve'}))}><Check size={14}/></button>
                                <button type="button" className="action-icon-btn is-delete" style={{marginLeft: '4px'}} title="Rejeitar" onClick={() => void doAction(() => api(`/api/hr/effectiveness/entries/${item.id}/decision`, {decision: 'reject', note: 'Rejeitado pelo RH'}))}><X size={14}/></button>
                              </>
                            )}
                            {!report?.closed && item.status === 'approved' && (
                              <button type="button" className="action-icon-btn is-delete" title="Anular (preserva histórico)" onClick={() => void doAction(() => api(`/api/hr/effectiveness/entries/${item.id}/decision`, {decision: 'cancel', note: 'Anulado manualmente'}))}><X size={14}/></button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <PaginationBar {...pagedHistory} label="ocorrências" singularLabel="ocorrência" onPageChange={setHistPage} onPageSizeChange={v => { setHistSize(v); setHistPage(1); }}/>
              </div>
            ) : <Empty title="Sem ocorrências registadas" text="As ocorrências manuais deste mês aparecerão aqui."/>}
          </div>
        )}
      </section>

      {/* Modal de Lançamento Manual Reestruturado */}
      {modal === 'new' && (
        <Dialog size="lg" title="Nova ocorrência de efetividade" subtitle="Os dias úteis são calculados automaticamente com base nos feriados de Cabo Verde." module="Recursos Humanos · Efetividade" busy={busy} error={localErr} onClose={() => setModal(null)}>
          <form className="hr-section" onSubmit={e => {
            e.preventDefault(); const f = e.currentTarget;
            void doAction(async () => {
              const res = await api<{id: number; message: string}>('/api/hr/effectiveness/occurrences', {
                user_id: Number(formUserId),
                occurrence_type_code: formTypeCode,
                start_date: formStart,
                end_date: formEnd,
                period: formPeriod,
                start_time: field(f, 'start_time') || null,
                end_time: field(f, 'end_time') || null,
                hours: formPeriod === 'hours' ? (Number(formHours) || 0) : null,
                note: field(f, 'note'),
                status: (field(f, 'status') as 'pending' | 'approved') || 'pending',
              });
              const file = (f.elements.namedItem('file') as HTMLInputElement | null)?.files?.[0];
              if (file && res.id) {
                const fd = new FormData(); fd.append('file', file);
                await fetch(`/api/hr/effectiveness/entries/${res.id}/file`, {method: 'POST', headers: {'x-csrf-token': csrf}, body: fd});
              }
              setModal(null);
              return res;
            });
          }}>
            <div className="hr-grid-3">
              <label style={{gridColumn: 'span 2'}}>Colaborador *
                <select value={formUserId} onChange={e => setFormUserId(e.target.value)} required>
                  <option value="">Selecionar colaborador…</option>
                  {(employees.length ? employees : (report?.rows || []).map(r => ({user_id: r.user_id, name: r.name, employee_number: '', department: r.department, job_title: '', establishment: ''}))).map(emp => (
                    <option key={emp.user_id} value={emp.user_id}>{emp.name}{emp.employee_number ? ` · N.º ${emp.employee_number}` : emp.department ? ` · ${emp.department}` : ''}</option>
                  ))}
                </select>
              </label>
              <label>Estado inicial
                <select name="status" defaultValue={canApprove ? 'approved' : 'pending'}>
                  <option value="pending">Pendente de aprovação</option>
                  {canApprove && <option value="approved">Aprovado imediatamente</option>}
                </select>
              </label>
            </div>

            {selectedEmp && (
              <div className="hr-month-strip" style={{margin: '10px 0'}}>
                <div className="hr-month-strip-meta">
                  <span><strong>N.º:</strong> {selectedEmp.employee_number || '—'}</span>
                  <span><strong>Departamento:</strong> {selectedEmp.department || '—'}</span>
                  <span><strong>Cargo:</strong> {selectedEmp.job_title || '—'}</span>
                  <span><strong>Estabelecimento:</strong> {selectedEmp.establishment || 'Sede — Praia'}</span>
                </div>
              </div>
            )}

            <div className="hr-grid-3" style={{marginTop: '10px'}}>
              <label>Categoria *
                <select value={formGroup} onChange={e => setFormGroup(e.target.value)}>
                  {Object.entries(groupLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </label>
              <label>Tipo de ocorrência *
                <select value={formTypeCode} onChange={e => setFormTypeCode(e.target.value)} required>
                  {groupTypes.map(t => <option key={t.code} value={t.code}>{t.name}</option>)}
                </select>
              </label>
              <label>Período *
                <select value={formPeriod} onChange={e => setFormPeriod(e.target.value as any)}>
                  <option value="full_day">Dia inteiro</option>
                  <option value="half_day_am">Meio-dia (manhã)</option>
                  <option value="half_day_pm">Meio-dia (tarde)</option>
                  <option value="hours">Por horas</option>
                </select>
              </label>
              <DateField label="Data de início *" name="start_date" value={formStart} onChange={v => { setFormStart(v); if (v > formEnd) setFormEnd(v); }} required/>
              <DateField label="Data de fim *" name="end_date" value={formEnd} min={formStart} onChange={setFormEnd} required/>
              <label>Dias (cálculo automático)<input value={`${autoDays} dia(s)`} readOnly style={{background: '#F4F8FB', fontWeight: 700}}/></label>
              {formPeriod === 'hours' && (
                <>
                  <label>Hora de início<input type="time" name="start_time"/></label>
                  <label>Hora de término<input type="time" name="end_time"/></label>
                  <label>Total de horas<input type="number" step="0.5" min="0.5" value={formHours} onChange={e => setFormHours(e.target.value)} required/></label>
                </>
              )}
            </div>

            <div className="hr-grid-3" style={{marginTop: '10px'}}>
              <label style={{gridColumn: 'span 2'}}>Observação / Justificação<textarea name="note" rows={2}/></label>
              <label>Comprovativo (PDF, JPG ou PNG · até 8 MB)<input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg"/></label>
            </div>

            <div className="hr-dossier-footer">
              <button type="button" className="button secondary" onClick={() => setModal(null)}>Cancelar</button>
              <button type="submit" className="button primary" disabled={busy || !formUserId}><Plus size={15}/> Registar ocorrência</button>
            </div>
          </form>
        </Dialog>
      )}

      {/* Modal de Encerramento Mensal com verificação prévia */}
      {modal === 'close' && (
        <Dialog title={`Fechar mês · ${months[month - 1]} ${year}`} module="Recursos Humanos · Efetividade" busy={busy} error={localErr} onClose={() => setModal(null)}>
          <div className="stack">
            <div className="hr-month-strip">
              <div className="hr-month-strip-meta">
                <span><strong>{filteredRows.length}</strong> colaboradores</span>
                <span><strong>{report?.working_days || 0}</strong> dias úteis</span>
                <span>Assiduidade global: <strong>{globalRate}%</strong></span>
              </div>
            </div>
            {(closePreview?.pending_count || 0) > 0 && (
              <div className="leave-overlap-banner" role="status" style={{marginBottom: 0}}>
                <AlertTriangle size={16}/> <span>Existem <strong>{closePreview!.pending_count}</strong> ocorrência(s) pendente(s) de aprovação neste mês.</span>
              </div>
            )}
            {(closePreview?.missing_docs_count || 0) > 0 && (
              <div className="leave-overlap-banner" role="status" style={{marginBottom: 0}}>
                <AlertTriangle size={16}/> <span>Existem <strong>{closePreview!.missing_docs_count}</strong> ocorrência(s) sem comprovativo obrigatório anexado.</span>
              </div>
            )}
            <p className="hint">Após fechar o mês, os registos ficam bloqueados contra alterações até eventual reabertura autorizada e auditada.</p>
            <div className="hr-dossier-footer">
              <button type="button" className="button secondary" onClick={() => setModal(null)}>Cancelar</button>
              <button type="button" className="button primary" disabled={busy} onClick={() => void doAction(async () => { const r = await api<{message: string}>('/api/hr/effectiveness/close', {year, month, deduct_authorized: deductAuthorized}); setModal(null); return r; })}><Lock size={15}/> Confirmar fecho</button>
            </div>
          </div>
        </Dialog>
      )}

      {/* Modal de Consulta Individual */}
      {selectedUser && (
        <Dialog size="lg" title={`Consulta de Efetividade · ${selectedUser.name}`} subtitle={`${selectedUser.department || 'Sem departamento'} · ${months[month - 1]} ${year}`} module="Recursos Humanos · DGRH" onClose={() => setSelectedUser(null)}>
          <div className="stack">
            <div className="hr-eff-kpis" style={{gridTemplateColumns: 'repeat(4,minmax(0,1fr))'}}>
              <article className="panel stock-stat leave-kpi is-blue"><span>Dias previstos</span><strong>{report?.working_days || 0}</strong></article>
              <article className="panel stock-stat leave-kpi is-green"><span>Dias efetivos</span><strong>{selectedUser.effective_days}</strong></article>
              <article className="panel stock-stat leave-kpi is-blue"><span>Férias</span><strong>{selectedUser.vacation}</strong></article>
              <article className="panel stock-stat leave-kpi" style={{borderTopColor: '#dc2626'}}><span>Injustificadas</span><strong>{selectedUser.unjustified}</strong></article>
            </div>
            <h3>Ocorrências do mês</h3>
            {history.filter(h => h.user_id === selectedUser.user_id).length > 0 ? (
              <div className="stack">
                {history.filter(h => h.user_id === selectedUser.user_id).map(h => (
                  <div key={h.id} className="hr-record-card">
                    <div>
                      <strong>{h.type_name || h.category} · {h.days} dia(s)</strong>
                      <div className="muted" style={{fontSize: '12px'}}>{h.start_date ? `${day(h.start_date)} – ${day(h.end_date || h.start_date)}` : `${months[h.month - 1]} ${h.year}`}{h.note ? ` · ${h.note}` : ''}</div>
                    </div>
                    <span className={`hr-doc-badge ${(statusLabels[h.status] || statusLabels.approved).cls}`}>{(statusLabels[h.status] || statusLabels.approved).label}</span>
                  </div>
                ))}
              </div>
            ) : <Empty title="Sem ocorrências neste mês" text="Não existem ocorrências registadas para este colaborador neste período."/>}
          </div>
        </Dialog>
      )}
    </div>
  );
}
