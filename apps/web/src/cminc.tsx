import React, {useEffect, useMemo, useState} from 'react';
import {
  BarChart3,
  CalendarDays,
  CheckSquare,
  FileSpreadsheet,
  Plus,
  Printer,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  cmincAttendanceStatuses,
  cmincDeliberationStatuses,
  cmincDutyLabels,
  cmincMeetingTypes,
  computeDeliberationStatus,
  computeDutyCompliance,
  computeIndicatorState,
  computeMeetingMetrics,
  type CmincAttendanceRow,
  type CmincAttendanceStatus,
  type CmincDeliberation,
  type CmincDutyRow,
  type CmincIndicator,
  type CmincInstitution,
  type CmincMeeting,
} from '../../../packages/shared/cminc.js';
import {api, day, field} from './api.js';
import {ActionIconButton, ActionRow, BaseFormModal, PaginationBar, PdfPreviewModal, ViewSwitcher, usePersistentView} from './ui.js';
import {EmptyState, StatStrip, UnderlineTabs} from './page-layout.js';
import {DateField} from './date-time-field.js';

type TabKey = 'meetings' | 'attendance' | 'deliberations' | 'duties' | 'indicators';

type DashboardResponse = {
  year: number;
  can_edit: boolean;
  kpis: {
    ordinary_held: number;
    ordinary_planned: number;
    avg_compliance_pct: number;
    avg_presence_pct: number;
    overdue_deliberations: number;
    indicators_met: number;
    indicators_with_data: number;
    indicators_total: number;
    avg_duty_pct: number;
  };
  institutions: CmincInstitution[];
  meetings: CmincMeeting[];
  attendance: CmincAttendanceRow[];
  deliberations: CmincDeliberation[];
  duties: CmincDutyRow[];
  indicators: CmincIndicator[];
};

const attColors: Record<CmincAttendanceStatus, React.CSSProperties> = {
  P: {background: '#dcfce7', color: '#166534'},
  R: {background: '#e0f2fe', color: '#0369a1'},
  FJ: {background: '#fef3c7', color: '#92400e'},
  F: {background: '#fee2e2', color: '#991b1b'},
};

const indStateStyle = (st: string): React.CSSProperties => {
  if (st === 'Cumprido') return {background: '#dcfce7', color: '#166534'};
  if (st === 'Em progresso') return {background: '#fef3c7', color: '#92400e'};
  if (st === 'Abaixo da meta') return {background: '#fee2e2', color: '#991b1b'};
  return {background: '#f1f5f9', color: '#64748b'};
};

export function CmincPage() {
  const [year, setYear] = useState(2027);
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [tab, setTab] = useState<TabKey>('meetings');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editingMeeting, setEditingMeeting] = useState<Partial<CmincMeeting> | null>(null);
  const [editingDelib, setEditingDelib] = useState<Partial<CmincDeliberation> | null>(null);
  const [editingInd, setEditingInd] = useState<Partial<CmincIndicator> | null>(null);
  const [editingDutyInst, setEditingDutyInst] = useState<CmincInstitution | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState('');
  const [previewPdf, setPreviewPdf] = useState<{title: string; url: string} | null>(null);

  const [indView, setIndView] = usePersistentView('insp-cminc-ind-view', 'table');
  const [indPage, setIndPage] = useState(1);
  const [indPageSize, setIndPageSize] = useState(12);
  const [indSearch, setIndSearch] = useState('');

  async function load(y = year) {
    setLoading(true);
    setError('');
    try {
      const res = await api<DashboardResponse>(`/api/cminc/dashboard?year=${y}`);
      setData(res);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(year); }, [year]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(''), 5500);
    return () => clearTimeout(t);
  }, [notice]);

  const attMap = useMemo(() => {
    const m = new Map<string, CmincAttendanceStatus>();
    data?.attendance.forEach(a => m.set(`${a.meeting_id}:${a.institution_id}`, a.status));
    return m;
  }, [data?.attendance]);

  const dutyMap = useMemo(() => {
    const m = new Map<number, CmincDutyRow>();
    data?.duties.forEach(d => m.set(d.institution_id, d));
    return m;
  }, [data?.duties]);

  const filteredIndicators = useMemo(() => {
    if (!data) return [];
    const q = indSearch.trim().toLocaleLowerCase('pt');
    if (!q) return data.indicators;
    return data.indicators.filter(i => `${i.code} ${i.title} ${i.dimension} ${i.article_ref}`.toLocaleLowerCase('pt').includes(q));
  }, [data, indSearch]);

  useEffect(() => { setIndPage(1); }, [indSearch, year]);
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
      const res = await api<{message: string}>(`/api/cminc/import-excel?year=${year}`, formData, 'POST');
      setImportOpen(false);
      setNotice(res.message);
      await load(year);
    } catch (err) {
      setImportError((err as Error).message);
    } finally {
      setImportBusy(false);
    }
  }

  async function saveMeeting(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = e.currentTarget;
    setBusy(true);
    setError('');
    try {
      const res = await api<{message: string}>('/api/cminc/meetings', {
        year,
        code: field(f, 'code'),
        meeting_type: field(f, 'meeting_type'),
        planned_date: field(f, 'planned_date') || null,
        held_date: field(f, 'held_date') || null,
        notice_sent_date: field(f, 'notice_sent_date') || null,
        agenda_docs_sent: (f.elements.namedItem('agenda_docs_sent') as HTMLInputElement | null)?.checked ?? false,
        quorum_reached: (f.elements.namedItem('quorum_reached') as HTMLInputElement | null)?.checked ?? false,
        deliberations_count: Number(field(f, 'deliberations_count')) || 0,
        carried_over_count: Number(field(f, 'carried_over_count')) || 0,
        draft_minutes_sent_date: field(f, 'draft_minutes_sent_date') || null,
        minutes_approved_signed: (f.elements.namedItem('minutes_approved_signed') as HTMLInputElement | null)?.checked ?? false,
        minutes_archive_url: field(f, 'minutes_archive_url'),
        notes: field(f, 'notes'),
      }, 'POST');
      setEditingMeeting(null);
      setNotice(res.message);
      await load(year);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function setAttendance(meetingId: number, institutionId: number, status: CmincAttendanceStatus | '') {
    try {
      await api('/api/cminc/attendance', {meeting_id: meetingId, institution_id: institutionId, status: status || null}, 'PUT');
      await load(year);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function saveDelib(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = e.currentTarget;
    setBusy(true);
    setError('');
    try {
      const res = await api<{message: string}>('/api/cminc/deliberations', {
        year,
        code: field(f, 'code'),
        meeting_code: field(f, 'meeting_code'),
        description: field(f, 'description'),
        responsible: field(f, 'responsible'),
        due_date: field(f, 'due_date') || null,
        status: field(f, 'status'),
        completion_date: field(f, 'completion_date') || null,
        article_ref: field(f, 'article_ref'),
        evidence: field(f, 'evidence'),
        notes: field(f, 'notes'),
      }, 'POST');
      setEditingDelib(null);
      setNotice(res.message);
      await load(year);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function deleteDelib(d: CmincDeliberation) {
    if (!confirm(`Eliminar a deliberação ${d.code}?`)) return;
    try {
      await api(`/api/cminc/deliberations/${d.id}`, {}, 'DELETE');
      await load(year);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function saveDuty(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingDutyInst) return;
    const f = e.currentTarget;
    setBusy(true);
    const val = (k: string) => {
      const s = field(f, k).trim();
      return s === '' ? null : Number(s);
    };
    try {
      const res = await api<{message: string}>('/api/cminc/duties', {
        year,
        institution_id: editingDutyInst.id,
        d1: val('d1'), d2: val('d2'), d3: val('d3'), d4: val('d4'),
        d5: val('d5'), d6: val('d6'), d7: val('d7'), d8: val('d8'),
        d9: val('d9'), d10: val('d10'), d11: val('d11'),
        evidence: field(f, 'evidence'),
      }, 'PUT');
      setEditingDutyInst(null);
      setNotice(res.message);
      await load(year);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function saveInd(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingInd?.id) return;
    const f = e.currentTarget;
    setBusy(true);
    const num = (k: string) => {
      const s = field(f, k).trim();
      return s === '' ? null : Number(s);
    };
    try {
      const res = await api<{message: string}>(`/api/cminc/indicators/${editingInd.id}`, {
        target_value: num('target_value'),
        current_value: num('current_value'),
        notes: field(f, 'notes'),
      }, 'PATCH');
      setEditingInd(null);
      setNotice(res.message);
      await load(year);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (loading && !data) return <p role="status">A carregar Governação CMINC…</p>;
  if (error && !data) {
    return (
      <section className="panel" role="alert">
        <p>{error}</p>
        <button className="button secondary" onClick={() => void load(year)}>Tentar novamente</button>
      </section>
    );
  }
  if (!data) return null;

  const canEdit = data.can_edit;
  const k = data.kpis;
  const ordinary = data.meetings.filter(m => m.meeting_type === 'Ordinária');

  return (
    <div className="stack">
      {error && <div className="inline-error" role="alert">{error}</div>}
      {notice && <div className="panel" role="status" style={{borderColor: '#bbf7d0', background: '#f0fdf4', color: '#166534', padding: '12px 16px'}}>{notice}</div>}

      <section className="panel pl-compact-panel">
        <div className="section-heading" style={{flexWrap: 'wrap', gap: '12px', marginBottom: '10px'}}>
          <div style={{display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap'}}>
            <div style={{display: 'inline-flex', alignItems: 'center', gap: '8px'}}>
              <label htmlFor="cminc-year" className="muted" style={{fontSize: '13px', fontWeight: 600, margin: 0, display: 'inline', whiteSpace: 'nowrap'}}>Ano</label>
              <select id="cminc-year" value={year} onChange={e => setYear(Number(e.target.value))} style={{height: '40px', minWidth: '96px', padding: '0 12px', lineHeight: '1.2'}}>
                {[2026, 2027, 2028].map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
            <span className="mywork-status is-analysis">Regulamento Interno · CMINC</span>
          </div>

          <div className="actions" style={{flexWrap: 'wrap'}}>
            {canEdit && (
              <button type="button" className="button secondary" onClick={() => {setImportError(''); setImportOpen(true);}}>
                <FileSpreadsheet size={15}/> Importar Template (.xlsx)
              </button>
            )}
            <a
              className="button secondary"
              href={`/api/cminc/export.xlsx?year=${year}`}
              download
            >
              <FileSpreadsheet size={15}/> Exportar Excel (.xlsx)
            </a>
            <button
              type="button"
              className="button secondary"
              onClick={() => setPreviewPdf({title: `Relatório CMINC ${year}`, url: `/api/cminc/report.pdf?year=${year}`})}
            >
              <Printer size={15}/> Ver / Imprimir Relatório (PDF)
            </button>
          </div>
        </div>

        <StatStrip
          ariaLabel="Indicadores de Governação CMINC"
          items={[
            {label: 'Reuniões ordinárias realizadas', value: `${k.ordinary_held} / ${k.ordinary_planned}`, accent: k.ordinary_held > 0},
            {label: 'Conformidade processual média', value: `${k.avg_compliance_pct}%`, accent: k.avg_compliance_pct > 0},
            {label: 'Deliberações em atraso', value: k.overdue_deliberations, alert: k.overdue_deliberations > 0},
            {label: 'Cumprimento deveres (Art. 11º)', value: `${k.avg_duty_pct}%`, accent: k.avg_duty_pct > 0},
          ]}
        />

        <UnderlineTabs<TabKey>
          ariaLabel="Secções CMINC"
          activeKey={tab}
          onChange={setTab}
          items={[
            {key: 'meetings', label: 'Reuniões', icon: <CalendarDays size={15}/>, count: data.meetings.length},
            {key: 'attendance', label: 'Assiduidade', icon: <Users size={15}/>, count: data.institutions.length},
            {key: 'deliberations', label: 'Deliberações', icon: <CheckSquare size={15}/>, count: data.deliberations.length},
            {key: 'duties', label: 'Deveres (Art. 11º)', icon: <ShieldCheck size={15}/>},
            {key: 'indicators', label: 'Indicadores', icon: <BarChart3 size={15}/>, count: k.indicators_total},
          ]}
        />
      </section>

      {tab === 'meetings' && (
        <section className="panel">
          <div className="section-heading">
            <h2>Reuniões {year}</h2>
            {canEdit && (
              <button type="button" className="button primary" onClick={() => setEditingMeeting({code: `R0${data.meetings.length + 1}`, meeting_type: 'Ordinária'})}>
                <Plus size={16}/> Nova reunião
              </button>
            )}
          </div>
          {data.meetings.length ? (
            <div className="table-scroll-responsive">
              <table className="data-table data-table-compact">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Tipo</th>
                    <th>Data prevista</th>
                    <th>Realizada</th>
                    <th>Convocatória (≥8d)</th>
                    <th>Quórum</th>
                    <th>Ata assinada</th>
                    <th style={{textAlign: 'right'}}>Conformidade</th>
                    <th className="action-col sticky-actions">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {data.meetings.map(m => {
                    const met = computeMeetingMetrics(m);
                    return (
                      <tr key={m.id}>
                        <td><strong>{m.code}</strong></td>
                        <td>{m.meeting_type}</td>
                        <td>{m.planned_date ? day(m.planned_date) : '—'}</td>
                        <td>{m.held_date ? day(m.held_date) : '—'}</td>
                        <td>{met.noticeOnTime === null ? '—' : met.noticeOnTime ? `Sim (${met.noticeLeadDays}d)` : `Não (${met.noticeLeadDays}d)`}</td>
                        <td>{m.quorum_reached ? 'Sim' : 'Não'}</td>
                        <td>{m.minutes_approved_signed ? 'Sim' : 'Não'}</td>
                        <td style={{textAlign: 'right', fontWeight: 600}}>{met.compliancePct !== null ? `${met.compliancePct}%` : '—'}</td>
                        <td className="action-col sticky-actions">
                          <ActionRow>
                            {canEdit && <ActionIconButton variant="edit" label="Editar reunião" onClick={() => setEditingMeeting(m)}/>}
                          </ActionRow>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : <EmptyState title="Sem reuniões registadas" text="Importe o template CMINC (.xlsx) ou adicione reuniões manualmente."/>}
        </section>
      )}

      {tab === 'attendance' && (
        <section className="panel">
          <div className="section-heading">
            <div>
              <h2>Matriz de Assiduidade (P / R / FJ / F)</h2>
              <p className="muted" style={{margin: '2px 0 0', fontSize: '12.5px'}}>
                P = Presente · R = Representado · FJ = Falta justificada · F = Falta não comunicada (Art. 17º/18º)
              </p>
            </div>
          </div>
          {data.institutions.length && ordinary.length ? (
            <div className="table-scroll-responsive">
              <table className="data-table data-table-compact">
                <thead>
                  <tr>
                    <th>Instituição</th>
                    <th style={{textAlign: 'right'}}>% Presença</th>
                    <th style={{textAlign: 'right'}}>Faltas</th>
                    {ordinary.map(m => <th key={m.id} style={{textAlign: 'center'}}>{m.code}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {data.institutions.map(inst => {
                    const rowAtt = ordinary.map(m => attMap.get(`${m.id}:${inst.id}`)).filter(Boolean) as CmincAttendanceStatus[];
                    const pr = rowAtt.filter(s => s === 'P' || s === 'R').length;
                    const absences = rowAtt.filter(s => s === 'F' || s === 'FJ').length;
                    const unnotified = rowAtt.filter(s => s === 'F').length;
                    const pct = rowAtt.length ? Math.round((pr / rowAtt.length) * 100) : null;
                    return (
                      <tr key={inst.id}>
                        <td>
                          <strong>{inst.name}</strong>
                          {inst.representative && <small className="muted" style={{display: 'block'}}>{inst.representative}</small>}
                        </td>
                        <td style={{textAlign: 'right', fontWeight: 600}}>{pct !== null ? `${pct}%` : '—'}</td>
                        <td style={{textAlign: 'right'}}>
                          {absences}
                          {unnotified >= 2 && <span className="mywork-status" style={{marginLeft: '6px', background: '#fee2e2', color: '#991b1b', fontSize: '10px', padding: '1px 5px'}}>Alerta</span>}
                        </td>
                        {ordinary.map(m => {
                          const st = attMap.get(`${m.id}:${inst.id}`) || '';
                          return (
                            <td key={m.id} style={{textAlign: 'center'}}>
                              <select
                                disabled={!canEdit}
                                value={st}
                                onChange={e => void setAttendance(m.id, inst.id, e.target.value as CmincAttendanceStatus | '')}
                                style={{height: '32px', padding: '0 4px', fontSize: '12px', fontWeight: 600, ...(st ? attColors[st as CmincAttendanceStatus] : {})}}
                              >
                                <option value="">—</option>
                                {cmincAttendanceStatuses.map(s => <option key={s} value={s}>{s}</option>)}
                              </select>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : <EmptyState title="Sem dados de assiduidade" text="Importe o template CMINC para carregar as 12 instituições e as reuniões ordinárias."/>}
        </section>
      )}

      {tab === 'deliberations' && (
        <section className="panel">
          <div className="section-heading">
            <h2>Deliberações ({data.deliberations.length})</h2>
            {canEdit && (
              <button type="button" className="button primary" onClick={() => setEditingDelib({code: `D-${String(data.deliberations.length + 1).padStart(2, '0')}`, status: 'Não iniciada'})}>
                <Plus size={16}/> Nova deliberação
              </button>
            )}
          </div>
          {data.deliberations.length ? (
            <div className="table-scroll-responsive">
              <table className="data-table data-table-compact">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Reunião</th>
                    <th>Deliberação / Ação</th>
                    <th>Responsável</th>
                    <th>Prazo</th>
                    <th>Situação</th>
                    <th className="action-col sticky-actions">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {data.deliberations.map(d => {
                    const st = computeDeliberationStatus(d);
                    return (
                      <tr key={d.id}>
                        <td><strong>{d.code}</strong></td>
                        <td>{d.meeting_code || '—'}</td>
                        <td style={{maxWidth: '300px'}}>{d.description}</td>
                        <td>{d.responsible || '—'}</td>
                        <td style={{whiteSpace: 'nowrap'}}>{d.due_date ? day(d.due_date) : '—'}</td>
                        <td>
                          <span className="mywork-status" style={st.situation === 'Em atraso' ? {background: '#fee2e2', color: '#991b1b'} : st.situation === 'Concluída' ? {background: '#dcfce7', color: '#166534'} : {background: '#f1f5f9', color: '#475569'}}>
                            {st.situation}{st.daysOverdue > 0 ? ` (${st.daysOverdue}d)` : ''}
                          </span>
                        </td>
                        <td className="action-col sticky-actions">
                          <ActionRow>
                            {canEdit && <ActionIconButton variant="edit" label="Editar deliberação" onClick={() => setEditingDelib(d)}/>}
                            {canEdit && <ActionIconButton variant="delete" label="Eliminar deliberação" onClick={() => void deleteDelib(d)}/>}
                          </ActionRow>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : <EmptyState title="Sem deliberações registadas" text="Adicione as deliberações e ações decididas nas reuniões da CMINC."/>}
        </section>
      )}

      {tab === 'duties' && (
        <section className="panel">
          <div className="section-heading">
            <h2>Cumprimento dos Deveres — Art. 11º</h2>
            <span className="muted" style={{fontSize: '12.5px'}}>Escala: 2 = Cumpre · 1 = Parcial · 0 = Não cumpre · N/A</span>
          </div>
          {data.institutions.length ? (
            <div className="table-scroll-responsive">
              <table className="data-table data-table-compact">
                <thead>
                  <tr>
                    <th>Instituição</th>
                    <th style={{textAlign: 'right'}}>Cumprimento</th>
                    <th>Classificação</th>
                    <th>Evidências / observações</th>
                    <th className="action-col sticky-actions">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {data.institutions.map(inst => {
                    const row = dutyMap.get(inst.id);
                    const c = computeDutyCompliance(row);
                    return (
                      <tr key={inst.id}>
                        <td><strong>{inst.name}</strong></td>
                        <td style={{textAlign: 'right', fontWeight: 600}}>{c.pct !== null ? `${c.pct}%` : '—'}</td>
                        <td>
                          <span className="mywork-status" style={c.label === 'Cumpre' ? {background: '#dcfce7', color: '#166534'} : c.label === 'Parcial' ? {background: '#fef3c7', color: '#92400e'} : c.label === 'Não cumpre' ? {background: '#fee2e2', color: '#991b1b'} : {background: '#f1f5f9', color: '#64748b'}}>
                            {c.label}
                          </span>
                        </td>
                        <td className="muted" style={{fontSize: '12.5px'}}>{row?.evidence || '—'}</td>
                        <td className="action-col sticky-actions">
                          <ActionRow>
                            {canEdit && <ActionIconButton variant="edit" label="Avaliar deveres (Art. 11º)" onClick={() => setEditingDutyInst(inst)}/>}
                          </ActionRow>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : <EmptyState title="Sem instituições" text="Importe o template CMINC para avaliar os deveres das 12 instituições membro."/>}
        </section>
      )}

      {tab === 'indicators' && (
        <section className="panel">
          <div className="section-heading" style={{flexWrap: 'wrap', gap: '12px'}}>
            <h2>Indicadores do Regulamento Interno ({filteredIndicators.length})</h2>
            <input type="search" value={indSearch} onChange={e => setIndSearch(e.target.value)} placeholder="Pesquisar código, indicador ou artigo…" style={{height: '38px', minWidth: '240px'}}/>
          </div>

          <div className="listing-toolbar-end">
            <span className="muted" style={{fontSize: '12.5px'}}>{filteredIndicators.length} indicadores</span>
            <ViewSwitcher view={indView} onChange={setIndView}/>
          </div>

          {filteredIndicators.length ? (
            <>
              {indView === 'cards' ? (
                <div className="listing-cards-grid">
                  {pagedIndicators.map(ind => {
                    const st = computeIndicatorState(ind);
                    return (
                      <article className="listing-card institutional-card" key={ind.id}>
                        <div className="listing-card-head">
                          <span className="eyebrow" style={{margin: 0}}>{ind.code}{ind.article_ref ? ` · ${ind.article_ref}` : ''}</span>
                          <span className="mywork-status" style={indStateStyle(st)}>{st}</span>
                        </div>
                        <strong className="listing-card-title table-clamp-2">{ind.title}</strong>
                        <small className="listing-card-meta">{ind.dimension}</small>
                        <div className="card-action-footer" style={{marginTop: 'auto', justifyContent: 'space-between'}}>
                          <small className="muted" style={{fontSize: '11.5px'}}>Meta: <strong>{ind.target_value ?? '—'}</strong> · Atual: <strong>{ind.current_value ?? '—'}</strong></small>
                          <ActionRow>
                            {canEdit && <ActionIconButton variant="edit" label="Atualizar indicador" onClick={() => setEditingInd(ind)}/>}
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
                      <col style={{width: '40%'}}/>
                      <col style={{width: '14%'}}/>
                      <col style={{width: '9%'}}/>
                      <col style={{width: '9%'}}/>
                      <col style={{width: '11%'}}/>
                      <col style={{width: '7%'}}/>
                    </colgroup>
                    <thead>
                      <tr>
                        <th>Código</th>
                        <th>Indicador / Dimensão</th>
                        <th>Artigo(s)</th>
                        <th style={{textAlign: 'right'}}>Meta</th>
                        <th style={{textAlign: 'right'}}>Atual</th>
                        <th>Estado</th>
                        <th className="action-col sticky-actions">Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedIndicators.map(ind => {
                        const st = computeIndicatorState(ind);
                        return (
                          <tr key={ind.id}>
                            <td style={{verticalAlign: 'top'}}><strong>{ind.code}</strong></td>
                            <td style={{whiteSpace: 'normal', verticalAlign: 'top', overflow: 'hidden'}}>
                              <div className="table-clamp-2" style={{overflowWrap: 'anywhere', lineHeight: 1.35}}>{ind.title}</div>
                              <small className="muted" style={{display: 'block', marginTop: '3px'}}>{ind.dimension}</small>
                            </td>
                            <td style={{fontSize: '12px', verticalAlign: 'top'}}>{ind.article_ref || '—'}</td>
                            <td style={{textAlign: 'right', verticalAlign: 'top'}}>{ind.target_value ?? '—'}</td>
                            <td style={{textAlign: 'right', verticalAlign: 'top', fontWeight: 600}}>{ind.current_value ?? '—'}</td>
                            <td style={{verticalAlign: 'top'}}><span className="mywork-status" style={indStateStyle(st)}>{st}</span></td>
                            <td className="action-col sticky-actions">
                              <ActionRow>
                                {canEdit && <ActionIconButton variant="edit" label="Atualizar indicador" onClick={() => setEditingInd(ind)}/>}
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
          ) : <EmptyState title="Sem indicadores" text="Importe o template CMINC para carregar os 26 indicadores."/>}
        </section>
      )}

      {editingMeeting && (
        <BaseFormModal formId="cminc-meeting-form" size="lg" title={`Reunião ${editingMeeting.code || ''}`} subtitle={`CMINC · ${year}`} module="Governação CMINC" busy={busy} error={error || undefined} submitLabel="Guardar reunião" onClose={() => setEditingMeeting(null)} onSubmit={e => void saveMeeting(e)}>
          <label>Código<input name="code" defaultValue={editingMeeting.code || ''} required maxLength={30}/></label>
          <label>Tipo<select name="meeting_type" defaultValue={editingMeeting.meeting_type || 'Ordinária'}>{cmincMeetingTypes.map(t => <option key={t} value={t}>{t}</option>)}</select></label>
          <DateField label="Data prevista" name="planned_date" defaultValue={editingMeeting.planned_date || ''}/>
          <DateField label="Data realizada" name="held_date" defaultValue={editingMeeting.held_date || ''}/>
          <DateField label="Envio convocatória" name="notice_sent_date" defaultValue={editingMeeting.notice_sent_date || ''}/>
          <DateField label="Envio rascunho de ata" name="draft_minutes_sent_date" defaultValue={editingMeeting.draft_minutes_sent_date || ''}/>
          <label className="checkbox-label"><input type="checkbox" name="agenda_docs_sent" defaultChecked={Boolean(editingMeeting.agenda_docs_sent)}/><span>OdT e documentos enviados</span></label>
          <label className="checkbox-label"><input type="checkbox" name="quorum_reached" defaultChecked={Boolean(editingMeeting.quorum_reached)}/><span>Quórum atingido</span></label>
          <label className="checkbox-label"><input type="checkbox" name="minutes_approved_signed" defaultChecked={Boolean(editingMeeting.minutes_approved_signed)}/><span>Ata aprovada e assinada</span></label>
          <label>N.º deliberações<input name="deliberations_count" type="number" min="0" defaultValue={editingMeeting.deliberations_count ?? 0}/></label>
          <label>Pontos transitados<input name="carried_over_count" type="number" min="0" defaultValue={editingMeeting.carried_over_count ?? 0}/></label>
          <label className="full">Link ata arquivada<input name="minutes_archive_url" defaultValue={editingMeeting.minutes_archive_url || ''}/></label>
          <label className="full">Observações<textarea name="notes" defaultValue={editingMeeting.notes || ''} rows={2}/></label>
        </BaseFormModal>
      )}

      {editingDelib && (
        <BaseFormModal formId="cminc-delib-form" size="md" title={`Deliberação ${editingDelib.code || ''}`} subtitle={`CMINC · ${year}`} module="Governação CMINC" busy={busy} error={error || undefined} submitLabel="Guardar" onClose={() => setEditingDelib(null)} onSubmit={e => void saveDelib(e)}>
          <label>Código<input name="code" defaultValue={editingDelib.code || ''} required/></label>
          <label>Reunião (ID)<input name="meeting_code" defaultValue={editingDelib.meeting_code || ''} placeholder="Ex.: R01"/></label>
          <label className="full">Deliberação / ação<textarea name="description" defaultValue={editingDelib.description || ''} required rows={3}/></label>
          <label>Responsável<input name="responsible" defaultValue={editingDelib.responsible || ''}/></label>
          <DateField label="Prazo" name="due_date" defaultValue={editingDelib.due_date || ''}/>
          <label>Estado<select name="status" defaultValue={editingDelib.status || 'Não iniciada'}>{cmincDeliberationStatuses.map(s => <option key={s} value={s}>{s}</option>)}</select></label>
          <DateField label="Data conclusão" name="completion_date" defaultValue={editingDelib.completion_date || ''}/>
          <label className="full">Evidência / notas<input name="evidence" defaultValue={editingDelib.evidence || ''}/></label>
        </BaseFormModal>
      )}

      {editingDutyInst && (
        <BaseFormModal formId="cminc-duty-form" size="lg" title={`Deveres (Art. 11º) — ${editingDutyInst.name}`} subtitle={`CMINC · ${year}`} module="Governação CMINC" busy={busy} submitLabel="Guardar avaliação" onClose={() => setEditingDutyInst(null)} onSubmit={e => void saveDuty(e)}>
          {cmincDutyLabels.map((lbl, idx) => {
            const k = `d${idx + 1}` as keyof CmincDutyRow;
            const cur = dutyMap.get(editingDutyInst.id)?.[k];
            return (
              <label key={k}>
                {lbl}
                <select name={k} defaultValue={cur === null || cur === undefined ? '' : String(cur)}>
                  <option value="">N/A</option>
                  <option value="2">2 – Cumpre</option>
                  <option value="1">1 – Parcial</option>
                  <option value="0">0 – Não cumpre</option>
                </select>
              </label>
            );
          })}
          <label className="full">Evidências / observações<textarea name="evidence" defaultValue={dutyMap.get(editingDutyInst.id)?.evidence || ''} rows={2}/></label>
        </BaseFormModal>
      )}

      {editingInd && (
        <BaseFormModal formId="cminc-ind-form" size="md" title={`Indicador ${editingInd.code}`} subtitle={editingInd.dimension} module="Governação CMINC" busy={busy} submitLabel="Atualizar" onClose={() => setEditingInd(null)} onSubmit={e => void saveInd(e)}>
          <div className="full"><strong style={{fontSize: '13.5px'}}>{editingInd.title}</strong></div>
          <label>Meta<input name="target_value" type="number" step="any" defaultValue={editingInd.target_value ?? ''}/></label>
          <label>Valor atual<input name="current_value" type="number" step="any" defaultValue={editingInd.current_value ?? ''}/></label>
          <label className="full">Análise e observações<textarea name="notes" defaultValue={editingInd.notes || ''} rows={3}/></label>
        </BaseFormModal>
      )}

      {importOpen && (
        <BaseFormModal formId="cminc-import-form" size="md" title="Importar Template CMINC (.xlsx)" subtitle={`Ano ${year}`} module="Governação CMINC" busy={importBusy} error={importError || undefined} submitLabel="Importar" onClose={() => setImportOpen(false)} onSubmit={e => void handleImport(e)}>
          <label className="full">Ficheiro Excel (.xlsx)<input name="file" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required/></label>
          <div className="full hint">Importa automaticamente as folhas <strong>Assiduidade</strong> (12 instituições), <strong>Reuniões</strong> (R01..R06), <strong>Indicadores</strong> (26) e <strong>Deliberações</strong>.</div>
        </BaseFormModal>
      )}

      {previewPdf && <PdfPreviewModal title={previewPdf.title} url={previewPdf.url} onClose={() => setPreviewPdf(null)}/>}
    </div>
  );
}
