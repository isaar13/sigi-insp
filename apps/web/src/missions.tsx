import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Clock,
  FileText,
  Plane,
  Plus,
  Printer,
  Send,
  Settings,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import {
  missionCountingLabels,
  missionCountingModes,
  missionStatusLabels,
  missionStatuses,
  type MissionCountingMode,
  type MissionReportVersion,
  type MissionSettings,
  type MissionStatus,
  type ServiceMissionSummary,
} from '../../../packages/shared/missions.js';
import { api, day, field } from './api.js';
import { ActionIconButton, ActionRow, BaseFormModal, Dialog, PaginationBar, PdfPreviewModal, ViewSwitcher, usePersistentView } from './ui.js';
import { EmptyState, FilterBar, StatStrip, UnderlineTabs } from './page-layout.js';
import { DateField } from './date-time-field.js';

type TabKey = 'mine' | 'direction' | 'settings';

type WorkspaceRes = {
  settings: MissionSettings;
  access: {
    isAdmin: boolean;
    isProtocol: boolean;
    isSupervisor: boolean;
    isAuthority: boolean;
    canViewDirectionPanel: boolean;
  };
  missions: ServiceMissionSummary[];
  my_missions: ServiceMissionSummary[];
  direction_kpis: {
    to_communicate: number;
    pending_report: number;
    overdue: number;
    pending_ack: number;
    pending_send: number;
    completed: number;
  };
  vehicle_requests: Array<{ id: number; destination: string; start: string; status: string }>;
};

type DetailRes = {
  mission: ServiceMissionSummary;
  settings: MissionSettings;
  events: Array<{ id: number; action: string; actor: string; note: string; created_at: string }>;
  documents: Array<{ id: number; original_name: string; mime: string; size: number; version: number; created_at: string }>;
  report_versions: MissionReportVersion[];
  permissions: {
    can_edit_draft: boolean;
    can_communicate: boolean;
    can_authorize: boolean;
    can_mark_completed: boolean;
    can_write_report: boolean;
    can_return: boolean;
    can_acknowledge: boolean;
    can_send_cabinet: boolean;
    can_cancel: boolean;
  };
};

const statusStyle = (st: MissionStatus): React.CSSProperties => {
  if (st === 'sent_to_cabinet') return { background: '#dcfce7', color: '#166534' };
  if (st === 'authorized' || st === 'supervisor_acknowledged') return { background: '#e0f2fe', color: '#0369a1' };
  if (st === 'communicated' || st === 'report_submitted') return { background: '#fef3c7', color: '#92400e' };
  if (st === 'returned' || st === 'cancelled') return { background: '#fee2e2', color: '#991b1b' };
  return { background: '#f1f5f9', color: '#475569' };
};

const timelineSteps: Array<{key: MissionStatus; label: string}> = [
  {key: 'draft', label: 'Rascunho'},
  {key: 'communicated', label: 'Comunicada ao Gabinete'},
  {key: 'authorized', label: 'Concertada / Autorizada'},
  {key: 'completed_mission', label: 'Realizada'},
  {key: 'report_submitted', label: 'Relatório submetido'},
  {key: 'supervisor_acknowledged', label: 'Aprovado pelo Conselho Diretivo'},
  {key: 'sent_to_cabinet', label: 'Enviado ao Gabinete'},
];

const stepIndex = (st: MissionStatus) => {
  if (st === 'returned') return 4;
  if (st === 'cancelled') return -1;
  return timelineSteps.findIndex(s => s.key === st);
};

export function MissionsPage() {
  const [data, setData] = useState<WorkspaceRes | null>(null);
  const [tab, setTab] = useState<TabKey>('mine');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Filtros
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<MissionStatus | ''>('');
  const [alertFilter, setAlertFilter] = useState<'' | 'overdue' | 'due_soon'>('');
  const [view, setView] = usePersistentView('insp-missions-view', 'table');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);

  // Modais
  const [createOpen, setCreateOpen] = useState(false);
  const [detail, setDetail] = useState<DetailRes | null>(null);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [previewPdf, setPreviewPdf] = useState<{ title: string; url: string } | null>(null);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const res = await api<WorkspaceRes>('/api/missions/workspace');
      setData(res);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function openDetail(processId: number) {
    setBusy(true);
    setError('');
    try {
      const res = await api<DetailRes>(`/api/missions/${processId}`);
      setDetail(res);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { void load(); }, []);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(''), 5500);
    return () => clearTimeout(t);
  }, [notice]);

  const listSource = useMemo(() => {
    if (!data) return [];
    const base = tab === 'direction' ? data.missions : data.my_missions;
    const q = search.trim().toLocaleLowerCase('pt');
    return base.filter(m => {
      if (statusFilter && m.mission_status !== statusFilter) return false;
      if (alertFilter === 'overdue' && !m.deadline_info.is_overdue) return false;
      if (alertFilter === 'due_soon' && !['day3', 'day5'].includes(m.deadline_info.alert_level)) return false;
      if (q) {
        const hay = `${m.code} ${m.subject} ${m.location} ${m.owner_name} ${m.organizer_entity}`.toLocaleLowerCase('pt');
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, tab, search, statusFilter, alertFilter]);

  useEffect(() => { setPage(1); }, [tab, search, statusFilter, alertFilter]);
  const pageCount = Math.max(1, Math.ceil(listSource.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const paged = useMemo(
    () => listSource.slice((safePage - 1) * pageSize, safePage * pageSize),
    [listSource, safePage, pageSize],
  );

  async function createMission(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = e.currentTarget;
    setBusy(true);
    setError('');
    try {
      const res = await api<{ process_id: number; message: string }>('/api/missions', {
        subject: field(f, 'subject'),
        start_date: field(f, 'start_date'),
        end_date: field(f, 'end_date'),
        location: field(f, 'location'),
        organizer_entity: field(f, 'organizer_entity'),
        represented_institution: field(f, 'represented_institution') || 'Instituto Nacional de Saúde Pública (INSP)',
        participants: field(f, 'participants'),
        funding_context: field(f, 'funding_context'),
        description: field(f, 'description'),
        vehicle_request_id: Number(field(f, 'vehicle_request_id')) || null,
      }, 'POST');
      setCreateOpen(false);
      setNotice(res.message);
      await load();
      await openDetail(res.process_id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function uploadDoc(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!detail) return;
    const form = e.currentTarget;
    const fd = new FormData(form);
    const file = fd.get('file');
    if (!(file instanceof File) || file.size === 0) return;
    setBusy(true);
    setError('');
    try {
      await api(`/api/processes/${detail.mission.process_id}/documents`, fd, 'POST');
      form.reset();
      setNotice('Documento anexado com sucesso.');
      await openDetail(detail.mission.process_id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function transition(path: string, body: unknown = {}) {
    if (!detail) return;
    setBusy(true);
    setError('');
    try {
      const res = await api<{ message: string }>(`/api/missions/${detail.mission.process_id}/${path}`, body, 'POST');
      setNotice(res.message);
      await load();
      await openDetail(detail.mission.process_id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function saveReport(e: React.FormEvent<HTMLFormElement>, submit: boolean) {
    e.preventDefault();
    if (!detail) return;
    const f = e.currentTarget;
    setBusy(true);
    setError('');
    try {
      const res = await api<{ message: string }>(`/api/missions/${detail.mission.process_id}/report`, {
        context_text: field(f, 'context_text'),
        objective_text: field(f, 'objective_text'),
        activities_text: field(f, 'activities_text'),
        results_text: field(f, 'results_text'),
        constraints_text: field(f, 'constraints_text'),
        recommendations_text: field(f, 'recommendations_text'),
        next_steps_text: field(f, 'next_steps_text'),
        observations_text: field(f, 'observations_text'),
        submit,
      }, 'POST');
      setReportModalOpen(false);
      setNotice(res.message);
      await load();
      await openDetail(detail.mission.process_id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function saveSettings(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = e.currentTarget;
    setBusy(true);
    setError('');
    try {
      const res = await api<{ message: string }>('/api/missions/settings', {
        report_deadline_days: Number(field(f, 'report_deadline_days')) || 5,
        counting_mode: field(f, 'counting_mode') as MissionCountingMode,
        block_overdue_missions: (f.elements.namedItem('block_overdue_missions') as HTMLInputElement | null)?.checked ?? false,
      }, 'PATCH');
      setNotice(res.message);
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function runAlerts() {
    setBusy(true);
    setError('');
    try {
      const res = await api<{ message: string }>('/api/missions/run-alerts', {}, 'POST');
      setNotice(res.message);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (loading && !data) return <p role="status">A carregar Missões de Serviço…</p>;
  if (error && !data) {
    return (
      <section className="panel pl-compact-panel" role="alert">
        <p>{error}</p>
        <button className="button secondary" onClick={() => void load()}>Tentar novamente</button>
      </section>
    );
  }
  if (!data) return null;

  const k = data.direction_kpis;
  const tabItems: Array<{ key: TabKey; label: string; icon: React.ReactNode; count?: number }> = [
    { key: 'mine', label: 'As minhas missões', icon: <Plane size={15} />, count: data.my_missions.length },
  ];
  if (data.access.canViewDirectionPanel) {
    tabItems.push({ key: 'direction', label: 'Painel da Direção', icon: <ShieldCheck size={15} />, count: data.missions.length });
  }
  if (data.access.isAdmin || data.access.isAuthority) {
    tabItems.push({ key: 'settings', label: 'Configuração', icon: <Settings size={15} /> });
  }

  const latestReport = detail?.report_versions[0];
  const editableReport = latestReport && !latestReport.is_submitted ? latestReport : undefined;

  return (
    <div className="stack" style={{ gap: '14px' }}>
      {error && <div className="inline-error" role="alert">{error}</div>}
      {notice && <div className="panel" role="status" style={{ borderColor: '#bbf7d0', background: '#f0fdf4', color: '#166534', padding: '10px 14px', margin: 0 }}>{notice}</div>}

      <section className="panel pl-compact-panel">
        <div className="section-heading" style={{ flexWrap: 'wrap', gap: '10px', marginBottom: '10px' }}>
          <span className="mywork-status is-analysis">
            Circular n.º 01/GMS/2026 · Prazo: {data.settings.report_deadline_days} {data.settings.counting_mode === 'working' ? 'dias úteis' : 'dias seguidos'}
          </span>
          <div className="actions" style={{ flexWrap: 'wrap', gap: '8px' }}>
            {data.access.canViewDirectionPanel && (
              <button type="button" className="button secondary" style={{ padding: '8px 12px', fontSize: '12px' }} disabled={busy} onClick={() => void runAlerts()}>
                <BellRing size={15} /> Verificar alertas
              </button>
            )}
            <button type="button" className="button primary" style={{ padding: '8px 14px', fontSize: '12px' }} onClick={() => setCreateOpen(true)}>
              <Plus size={15} /> Nova missão
            </button>
          </div>
        </div>

        <StatStrip
          ariaLabel="Resumo de Missões de Serviço"
          items={[
            { label: 'Por comunicar', value: k.to_communicate, accent: k.to_communicate > 0 },
            { label: 'Relatórios pendentes', value: k.pending_report, accent: k.pending_report > 0 },
            { label: 'Em atraso', value: k.overdue, alert: k.overdue > 0 },
            { label: 'Concluídas', value: k.completed, accent: k.completed > 0 },
          ]}
        />

        <UnderlineTabs<TabKey>
          ariaLabel="Secções de Missões de Serviço"
          activeKey={tab}
          onChange={setTab}
          items={tabItems}
        />
      </section>

      {tab === 'settings' ? (
        <section className="panel pl-compact-panel">
          <div className="section-heading"><h2>Configuração de Prazos e Regras</h2></div>
          <form className="base-form-grid" style={{ maxWidth: '640px' }} onSubmit={e => void saveSettings(e)}>
            <label>
              Prazo do relatório após fim da missão (dias)
              <input name="report_deadline_days" type="number" min={1} max={60} defaultValue={data.settings.report_deadline_days} required />
            </label>
            <label>
              Tipo de contagem
              <select name="counting_mode" defaultValue={data.settings.counting_mode}>
                {missionCountingModes.map(mode => (
                  <option key={mode} value={mode}>{missionCountingLabels[mode]}</option>
                ))}
              </select>
            </label>
            <label className="checkbox-label full">
              <input type="checkbox" name="block_overdue_missions" defaultChecked={data.settings.block_overdue_missions} />
              <span>Bloquear novas missões quando o titular tiver relatórios em atraso (desativado por defeito)</span>
            </label>
            <div className="full">
              <button type="submit" className="button primary" disabled={busy}>Guardar configuração</button>
            </div>
          </form>
        </section>
      ) : (
        <section className="panel pl-compact-panel">
          <FilterBar ariaLabel="Filtros de missões">
            <label>
              Pesquisar
              <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Código, assunto, local ou titular…" />
            </label>
            <label>
              Estado
              <select value={statusFilter} onChange={e => setStatusFilter(e.target.value as MissionStatus | '')}>
                <option value="">Todos</option>
                {missionStatuses.map(s => <option key={s} value={s}>{missionStatusLabels[s]}</option>)}
              </select>
            </label>
            <label>
              Prazo / alerta
              <select value={alertFilter} onChange={e => setAlertFilter(e.target.value as '' | 'overdue' | 'due_soon')}>
                <option value="">Todos</option>
                <option value="due_soon">Alerta (3.º / 5.º dia)</option>
                <option value="overdue">Em atraso</option>
              </select>
            </label>
            <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', height: '38px' }}>
              <ViewSwitcher view={view} onChange={setView} />
            </div>
          </FilterBar>

          {paged.length ? (
            <>
              {view === 'cards' ? (
                <div className="listing-cards-grid">
                  {paged.map(m => (
                    <article className="listing-card institutional-card" key={m.process_id}>
                      <div className="listing-card-head">
                        <span className="eyebrow" style={{ margin: 0 }}>{m.code}</span>
                        <span className="mywork-status" style={statusStyle(m.mission_status)}>{missionStatusLabels[m.mission_status]}</span>
                      </div>
                      <strong className="listing-card-title table-clamp-2">{m.subject}</strong>
                      <small className="listing-card-meta">
                        {m.location} · {day(m.start_date)} → {day(m.end_date)}
                      </small>
                      <small className="listing-card-meta">{m.owner_name}</small>
                      {m.deadline_info.is_overdue && (
                        <span className="mywork-status" style={{ alignSelf: 'flex-start', background: '#fee2e2', color: '#991b1b', fontSize: '11px' }}>
                          <AlertTriangle size={12} style={{ marginRight: '4px' }} /> Em atraso ({m.deadline_info.overdue_days}d)
                        </span>
                      )}
                      <div className="card-action-footer" style={{ marginTop: 'auto', justifyContent: 'space-between' }}>
                        <small className="muted" style={{ fontSize: '11.5px' }}>
                          {m.report_due_date ? `Prazo: ${day(m.report_due_date)}` : '—'}
                        </small>
                        <ActionRow>
                          <ActionIconButton variant="view" label="Ver detalhe" onClick={() => void openDetail(m.process_id)} />
                          <ActionIconButton variant="download" label="Pré-visualizar PDF" onClick={() => setPreviewPdf({ title: `Relatório de Missão — ${m.code}`, url: `/api/missions/${m.process_id}/report.pdf` })} />
                        </ActionRow>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="table-scroll-responsive">
                  <table className="data-table data-table-compact">
                    <thead>
                      <tr>
                        <th>Código</th>
                        <th>Missão / Local</th>
                        <th>Titular</th>
                        <th>Período</th>
                        <th>Estado</th>
                        <th>Prazo relatório</th>
                        <th className="action-col sticky-actions">Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paged.map(m => (
                        <tr key={m.process_id}>
                          <td style={{ whiteSpace: 'nowrap' }}><strong>{m.code}</strong></td>
                          <td style={{ whiteSpace: 'normal', maxWidth: '280px' }}>
                            <div className="table-clamp-2"><strong>{m.subject}</strong></div>
                            <small className="muted">{m.location}</small>
                          </td>
                          <td>{m.owner_name}</td>
                          <td style={{ whiteSpace: 'nowrap', fontSize: '12px' }}>{day(m.start_date)} → {day(m.end_date)}</td>
                          <td>
                            <span className="mywork-status" style={statusStyle(m.mission_status)}>
                              {missionStatusLabels[m.mission_status]}
                            </span>
                          </td>
                          <td style={{ whiteSpace: 'nowrap', fontSize: '12px' }}>
                            {m.report_due_date ? day(m.report_due_date) : '—'}
                            {m.deadline_info.is_overdue && (
                              <span style={{ display: 'block', color: '#991b1b', fontWeight: 600, fontSize: '11px' }}>
                                Em atraso ({m.deadline_info.overdue_days}d)
                              </span>
                            )}
                            {m.deadline_info.alert_level === 'day3' && (
                              <span style={{ display: 'block', color: '#92400e', fontWeight: 600, fontSize: '11px' }}>Alerta 3.º dia</span>
                            )}
                            {m.deadline_info.alert_level === 'day5' && (
                              <span style={{ display: 'block', color: '#c2410c', fontWeight: 600, fontSize: '11px' }}>Último dia (5.º)</span>
                            )}
                          </td>
                          <td className="action-col sticky-actions">
                            <ActionRow>
                              <ActionIconButton variant="view" label="Abrir detalhe" onClick={() => void openDetail(m.process_id)} />
                              <ActionIconButton variant="download" label="Ver PDF do relatório" onClick={() => setPreviewPdf({ title: `Relatório de Missão — ${m.code}`, url: `/api/missions/${m.process_id}/report.pdf` })} />
                            </ActionRow>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <PaginationBar
                page={safePage}
                pageCount={pageCount}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={s => { setPageSize(s); setPage(1); }}
                start={listSource.length ? (safePage - 1) * pageSize + 1 : 0}
                end={Math.min(safePage * pageSize, listSource.length)}
                total={listSource.length}
                label="missões"
                singularLabel="missão"
              />
            </>
          ) : (
            <EmptyState
              title="Sem missões de serviço"
              text={tab === 'mine' ? 'Clique em "Nova missão" para iniciar o processo.' : 'Nenhuma missão corresponde aos filtros atuais.'}
            />
          )}
        </section>
      )}

      {createOpen && (
        <BaseFormModal
          formId="mission-create-form"
          size="lg"
          title="Nova missão de serviço"
          subtitle="Circular n.º 01/GMS/2026"
          module="Expediente e Processos"
          busy={busy}
          error={error || undefined}
          submitLabel="Criar rascunho"
          onClose={() => setCreateOpen(false)}
          onSubmit={e => void createMission(e)}
        >
          <label className="full">
            Designação da missão / evento
            <input name="subject" required minLength={3} maxLength={180} placeholder="Ex.: Participação em workshop regional da OMS" />
          </label>
          <DateField label="Data de início" name="start_date" required />
          <DateField label="Data de fim" name="end_date" required />
          <label>
            Local (cidade, país)
            <input name="location" required minLength={2} maxLength={200} placeholder="Ex.: Dakar, Senegal" />
          </label>
          <label>
            Entidade organizadora
            <input name="organizer_entity" maxLength={240} placeholder="Ex.: OMS / OOAS" />
          </label>
          <label className="full">
            Instituição representada
            <input name="represented_institution" defaultValue="Instituto Nacional de Saúde Pública (INSP)" maxLength={240} />
          </label>
          <label className="full">
            Participante(s) (nome e cargo)
            <input name="participants" maxLength={1000} />
          </label>
          <label className="full">
            Enquadramento / financiamento
            <input name="funding_context" maxLength={1000} placeholder="Projeto, entidade financiadora ou custos" />
          </label>
          <label className="full">
            Pedido de viatura associado (opcional)
            <select name="vehicle_request_id" defaultValue="">
              <option value="">Sem ligação a viatura</option>
              {data.vehicle_requests.map(vr => (
                <option key={vr.id} value={vr.id}>#{vr.id} · {vr.destination} ({day(vr.start)})</option>
              ))}
            </select>
          </label>
          <label className="full">
            Enquadramento inicial / notas
            <textarea name="description" rows={3} maxLength={4000} />
          </label>
        </BaseFormModal>
      )}

      {detail && (
        <Dialog
          size="lg"
          title={`${detail.mission.code} — ${detail.mission.subject}`}
          subtitle={`${missionStatusLabels[detail.mission.mission_status]} · ${detail.mission.location}`}
          module="Missão de serviço"
          onClose={() => setDetail(null)}
        >
          <div className="stack" style={{ gap: '14px' }}>
            {/* Linha do tempo visual + barra de progresso */}
            <div style={{ padding: '10px 12px', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                {timelineSteps.map((step, i) => {
                  const cur = stepIndex(detail.mission.mission_status);
                  const done = cur > i || detail.mission.mission_status === 'sent_to_cabinet';
                  const active = cur === i && detail.mission.mission_status !== 'cancelled';
                  return (
                    <span
                      key={step.key}
                      style={{
                        fontSize: '11px',
                        padding: '3px 9px',
                        borderRadius: '999px',
                        fontWeight: active || done ? 600 : 400,
                        background: done ? '#dcfce7' : active ? '#0F3A52' : '#e2e8f0',
                        color: done ? '#166534' : active ? '#fff' : '#475569',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {done ? '✓ ' : ''}{step.label}
                    </span>
                  );
                })}
              </div>
              <div style={{ height: '4px', background: '#e2e8f0', borderRadius: '999px', overflow: 'hidden', marginTop: '10px' }}>
                <div style={{
                  height: '100%',
                  width: `${detail.mission.mission_status === 'cancelled' ? 0 : Math.min(100, Math.round(((Math.max(0, stepIndex(detail.mission.mission_status)) + 1) / timelineSteps.length) * 100))}%`,
                  background: detail.mission.mission_status === 'sent_to_cabinet' ? '#16a34a' : '#0F3A52',
                }} />
              </div>
            </div>

            {/* 4 colunas equilibradas */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: '10px', fontSize: '12.5px', padding: '4px 0' }}>
              <div><strong className="muted" style={{ display: 'block', fontSize: '11px', marginBottom: '2px' }}>Titular</strong><span>{detail.mission.owner_name}</span></div>
              <div><strong className="muted" style={{ display: 'block', fontSize: '11px', marginBottom: '2px' }}>Período</strong><span>{day(detail.mission.start_date)} → {day(detail.mission.end_date)}</span></div>
              <div><strong className="muted" style={{ display: 'block', fontSize: '11px', marginBottom: '2px' }}>Prazo relatório</strong><span>{detail.mission.report_due_date ? day(detail.mission.report_due_date) : 'Após conclusão'}</span></div>
              <div><strong className="muted" style={{ display: 'block', fontSize: '11px', marginBottom: '2px' }}>Viatura ligada</strong><span>{detail.mission.vehicle_request_id ? `Pedido #${detail.mission.vehicle_request_id}` : '—'}</span></div>
            </div>

            {detail.mission.return_reason && (
              <div className="inline-error" role="alert"><strong>Devolvida para correção:</strong> {detail.mission.return_reason}</div>
            )}

            {/* Documentos anexos */}
            <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '8px', flexWrap: 'wrap' }}>
                <strong style={{ fontSize: '13px' }}>Anexos da missão ({detail.documents.length})</strong>
                <small className="muted" style={{ margin: 0 }}>PDF, Word, Excel ou Imagem · até 8 MB</small>
              </div>
              {detail.documents.length > 0 && (
                <div style={{ marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  {detail.documents.map(doc => (
                    <div key={doc.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px', padding: '6px 10px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '6px' }}>
                      <span>#{doc.id} · {doc.original_name}</span>
                      <button type="button" className="text-button" onClick={() => setPreviewPdf({ title: doc.original_name, url: `/api/processes/documents/${doc.id}` })}>Ver</button>
                    </div>
                  ))}
                </div>
              )}
              <form style={{ display: 'flex', gap: '8px', marginTop: '8px', alignItems: 'center' }} onSubmit={e => void uploadDoc(e)}>
                <input name="file" type="file" required accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg" style={{ flex: 1, height: '38px', padding: '6px 10px' }} />
                <button type="submit" className="button secondary" style={{ height: '38px', padding: '0 14px', fontSize: '12px', flexShrink: 0 }} disabled={busy}>
                  <Upload size={14} /> Anexar
                </button>
              </form>
            </div>

            {/* Ações de transição (agora fora de <form> pai — HTML válido!) */}
            {detail.permissions.can_communicate && (
              <form style={{ borderTop: '1px solid #e2e8f0', paddingTop: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }} onSubmit={e => {
                e.preventDefault();
                const f = e.currentTarget;
                void transition('communicate', { cabinet_comm_date: field(f, 'cabinet_comm_date'), cabinet_comm_document_id: Number(field(f, 'cabinet_comm_document_id')), note: field(f, 'note') });
              }}>
                <strong style={{ fontSize: '13px' }}>Registar comunicação prévia ao Gabinete</strong>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
                  <DateField label="Data da comunicação" name="cabinet_comm_date" defaultValue={new Date().toISOString().slice(0, 10)} required />
                  <label>Anexo comprovativo
                    <select name="cabinet_comm_document_id" required defaultValue={detail.documents[0]?.id || ''} key={detail.documents.map(d => d.id).join(',')} disabled={!detail.documents.length}>
                      <option value="">{detail.documents.length ? 'Selecione um anexo…' : 'Sem anexos carregados'}</option>
                      {detail.documents.map(d => <option key={d.id} value={d.id}>#{d.id} · {d.original_name}</option>)}
                    </select>
                  </label>
                </div>
                {!detail.documents.length && (
                  <small className="muted" style={{ margin: 0 }}>Anexe primeiro o comprovativo da comunicação na secção acima para ativar este passo.</small>
                )}
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" className="button primary" style={{ padding: '9px 16px', fontSize: '12.5px' }} disabled={busy || !detail.documents.length}>
                    <Send size={14} /> Marcar como Comunicada
                  </button>
                </div>
              </form>
            )}

            {detail.permissions.can_authorize && (
              <form style={{ borderTop: '1px solid #e2e8f0', paddingTop: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }} onSubmit={e => {
                e.preventDefault();
                const f = e.currentTarget;
                void transition('authorize', { cabinet_response_date: field(f, 'cabinet_response_date'), cabinet_response_document_id: Number(field(f, 'cabinet_response_document_id')), cabinet_response_note: field(f, 'cabinet_response_note') });
              }}>
                <strong style={{ fontSize: '13px' }}>Registar resposta / autorização do Gabinete</strong>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
                  <DateField label="Data da resposta" name="cabinet_response_date" defaultValue={new Date().toISOString().slice(0, 10)} required />
                  <label>Anexo da resposta
                    <select name="cabinet_response_document_id" required defaultValue={detail.documents[0]?.id || ''} key={detail.documents.map(d => d.id).join(',')} disabled={!detail.documents.length}>
                      <option value="">{detail.documents.length ? 'Selecione um anexo…' : 'Sem anexos carregados'}</option>
                      {detail.documents.map(d => <option key={d.id} value={d.id}>#{d.id} · {d.original_name}</option>)}
                    </select>
                  </label>
                </div>
                {!detail.documents.length && (
                  <small className="muted" style={{ margin: 0 }}>Anexe primeiro a resposta do Gabinete na secção acima para autorizar a missão.</small>
                )}
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" className="button primary" style={{ padding: '9px 16px', fontSize: '12.5px' }} disabled={busy || !detail.documents.length}>
                    <CheckCircle2 size={14} /> Autorizar missão
                  </button>
                </div>
              </form>
            )}

            {detail.permissions.can_mark_completed && (
              <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '12px', display: 'flex', justifyContent: 'flex-end' }}>
                <button type="button" className="button primary" style={{ padding: '9px 16px', fontSize: '12.5px' }} disabled={busy} onClick={() => void transition('complete')}>
                  <Clock size={14} /> Marcar missão como realizada (prazo de {detail.settings.report_deadline_days} dias)
                </button>
              </div>
            )}

            {detail.permissions.can_write_report && (
              <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '12px', display: 'flex', justifyContent: 'flex-end' }}>
                <button type="button" className="button primary" style={{ padding: '9px 16px', fontSize: '12.5px' }} onClick={() => setReportModalOpen(true)}>
                  <FileText size={14} /> {detail.report_versions.some(v => v.is_submitted) ? 'Criar nova versão do relatório' : 'Redigir / submeter relatório'}
                </button>
              </div>
            )}

            {detail.permissions.can_acknowledge && (
              <form style={{ borderTop: '1px solid #e2e8f0', paddingTop: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }} onSubmit={e => {
                e.preventDefault();
                void transition('acknowledge', { note: field(e.currentTarget, 'note') });
              }}>
                <strong style={{fontSize: '13px'}}>Aprovação / Conhecimento do Conselho Diretivo</strong>
                <input name="note" placeholder="Despacho / observação do Conselho Diretivo (opcional)…"/>
                <div style={{display: 'flex', justifyContent: 'flex-end'}}>
                  <button type="submit" className="button primary" style={{padding: '9px 16px', fontSize: '12.5px'}} disabled={busy}><ShieldCheck size={14}/> Aprovar relatório (Conselho Diretivo)</button>
                </div>
              </form>
            )}

            {detail.permissions.can_send_cabinet && (
              <form style={{ borderTop: '1px solid #e2e8f0', paddingTop: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }} onSubmit={e => {
                e.preventDefault();
                const f = e.currentTarget;
                void transition('send-cabinet', { cabinet_sent_date: field(f, 'cabinet_sent_date'), cabinet_sent_document_id: Number(field(f, 'cabinet_sent_document_id')), cabinet_sent_reference: field(f, 'cabinet_sent_reference') });
              }}>
                <strong style={{ fontSize: '13px' }}>Registar envio final ao Gabinete (Concluir missão)</strong>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
                  <DateField label="Data de envio" name="cabinet_sent_date" defaultValue={new Date().toISOString().slice(0, 10)} required />
                  <label>Comprovativo de envio
                    <select name="cabinet_sent_document_id" required defaultValue={detail.documents[0]?.id || ''} key={detail.documents.map(d => d.id).join(',')} disabled={!detail.documents.length}>
                      <option value="">{detail.documents.length ? 'Selecione um anexo…' : 'Sem anexos carregados'}</option>
                      {detail.documents.map(d => <option key={d.id} value={d.id}>#{d.id} · {d.original_name}</option>)}
                    </select>
                  </label>
                </div>
                {!detail.documents.length && (
                  <small className="muted" style={{ margin: 0 }}>Anexe primeiro o comprovativo de envio ao Gabinete na secção acima para concluir a missão.</small>
                )}
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" className="button primary" style={{ padding: '9px 16px', fontSize: '12.5px' }} disabled={busy || !detail.documents.length}><Send size={14} /> Concluir e arquivar envio</button>
                </div>
              </form>
            )}

            {detail.permissions.can_return && (
              <form style={{ borderTop: '1px solid #e2e8f0', paddingTop: '12px', display: 'flex', gap: '8px' }} onSubmit={e => {
                e.preventDefault();
                void transition('return', { reason: field(e.currentTarget, 'reason') });
              }}>
                <input name="reason" required minLength={3} placeholder="Motivo da devolução para correção…" style={{ flex: 1 }} />
                <button type="submit" className="button secondary" disabled={busy}>Devolver</button>
              </form>
            )}

            {/* Histórico / auditoria */}
            <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '12px' }}>
              <strong style={{ fontSize: '13px' }}>Versões do relatório ({detail.report_versions.length}) · Histórico ({detail.events.length})</strong>
              <div style={{ marginTop: '6px', maxHeight: '140px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                {detail.events.map(ev => (
                  <div key={ev.id} style={{ fontSize: '11.5px', color: '#334155', padding: '4px 0', borderBottom: '1px solid #f1f5f9' }}>
                    <strong>{ev.actor}</strong> · {ev.note || ev.action} <span className="muted">({day(ev.created_at)})</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Rodapé do modal */}
            <div className="base-modal-foot" style={{ margin: '4px -24px -20px' }}>
              <button type="button" className="button secondary" onClick={() => setDetail(null)}>Fechar</button>
              <button
                type="button"
                className="button primary"
                onClick={() => setPreviewPdf({ title: `Relatório de Missão — ${detail.mission.code}`, url: `/api/missions/${detail.mission.process_id}/report.pdf` })}
              >
                <Printer size={14} /> Ver PDF (Minuta INSP)
              </button>
            </div>
          </div>
        </Dialog>
      )}

      {reportModalOpen && detail && (
        <BaseFormModal
          formId="mission-report-form"
          size="lg"
          title={`Relatório de Missão — ${detail.mission.code}`}
          subtitle={editableReport ? `Editar rascunho v${editableReport.version_number}` : `Nova versão v${detail.mission.latest_report_version + 1}`}
          module="Missão de serviço"
          busy={busy}
          error={error || undefined}
          submitLabel="Submeter relatório (definitivo)"
          onClose={() => setReportModalOpen(false)}
          onSubmit={e => void saveReport(e, true)}
        >
          <label className="full">1. Enquadramento
            <textarea name="context_text" rows={2} defaultValue={editableReport?.context_text || latestReport?.context_text || ''} />
          </label>
          <label className="full">2. Objetivo da missão *
            <textarea name="objective_text" required rows={2} defaultValue={editableReport?.objective_text || latestReport?.objective_text || ''} />
          </label>
          <label className="full">3. Atividades desenvolvidas *
            <textarea name="activities_text" required rows={3} defaultValue={editableReport?.activities_text || latestReport?.activities_text || ''} />
          </label>
          <label className="full">4. Resultados alcançados / Principais assuntos *
            <textarea name="results_text" required rows={3} defaultValue={editableReport?.results_text || latestReport?.results_text || ''} />
          </label>
          <label className="full">5. Constrangimentos * (escreva "Não houve" se aplicável)
            <textarea name="constraints_text" required rows={2} defaultValue={editableReport?.constraints_text || latestReport?.constraints_text || 'Não houve'} />
          </label>
          <label className="full">6. Recomendações *
            <textarea name="recommendations_text" required rows={2} defaultValue={editableReport?.recommendations_text || latestReport?.recommendations_text || ''} />
          </label>
          <label className="full">7. Próximos passos
            <textarea name="next_steps_text" rows={2} defaultValue={editableReport?.next_steps_text || latestReport?.next_steps_text || ''} />
          </label>
          <label className="full">8. Observações *
            <textarea name="observations_text" required rows={2} defaultValue={editableReport?.observations_text || latestReport?.observations_text || 'Sem observações'} />
          </label>
          <div className="full" style={{ display: 'flex', justifyContent: 'flex-start', alignItems: 'center', gap: '8px' }}>
            <span className="muted" style={{ fontSize: '12px' }}>
              Após submeter, esta versão fica bloqueada contra edição. Correções futuras criam uma nova versão automaticamente.
            </span>
          </div>
        </BaseFormModal>
      )}

      {previewPdf && <PdfPreviewModal title={previewPdf.title} url={previewPdf.url} onClose={() => setPreviewPdf(null)} />}
    </div>
  );
}
