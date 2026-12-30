import React, {useEffect, useState} from 'react';
import {
  Archive, Briefcase, CalendarDays, CheckCircle2, Clock, Download,
  Eye, FileText, GraduationCap, History, Plus, Save, Star,
  Trash2, Upload, UserRound, Users, XCircle,
} from 'lucide-react';
import {api, day, dateTime, field} from './api.js';
import {ActionIconButton, ActionRow, Dialog, Empty, PaginationBar, paginateItems} from './ui.js';
import {DateField} from './date-time-field.js';
import {ConfirmDialog} from './notice.js';
import {UnderlineTabs} from './page-layout.js';

const statusMeta: Record<string, {label: string; cls: string}> = {
  new: {label: 'Nova', cls: 'submitted'},
  screening: {label: 'Em análise', cls: 'analysis'},
  shortlisted: {label: 'Pré-selecionada', cls: 'returned'},
  interview: {label: 'Entrevista agendada', cls: 'returned'},
  selected: {label: 'Selecionada', cls: 'approved'},
  rejected: {label: 'Não selecionada', cls: 'rejected'},
  talent_pool: {label: 'Banco de talentos', cls: 'approved'},
  archived: {label: 'Arquivada', cls: 'archived'},
};

const docTypeLabels: Record<string, string> = {
  cv: 'Curriculum Vitae',
  hab_cert: 'Certificado de habilitações',
  training_cert: 'Certificado de formação',
  cover_letter: 'Carta de apresentação',
  other: 'Outro documento',
};

export function HrApplicationsPanel({
  csrf, onPreview, onMessage, onError,
}: {
  csrf: string;
  onPreview: (title: string, url: string) => void;
  onMessage: (m: string) => void;
  onError: (e: string) => void;
}) {
  const now = new Date();
  const [subTab, setSubTab] = useState<'all' | 'talent_pool'>('all');
  const [year, setYear] = useState<string>(String(now.getUTCFullYear()));
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<any[]>([]);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [modal, setModal] = useState<{kind: 'form'; item?: any} | {kind: 'detail'; id: number} | {kind: 'delete'; item: any} | null>(null);
  const [detail, setDetail] = useState<any>(null);
  const [detailTab, setDetailTab] = useState<'summary' | 'eval' | 'docs' | 'interviews' | 'history'>('summary');
  const [busy, setBusy] = useState(false);
  const [localErr, setLocalErr] = useState('');

  const load = async () => {
    const qs = new URLSearchParams();
    if (year && subTab === 'all') qs.set('year', year);
    if (statusFilter && subTab === 'all') qs.set('status', statusFilter);
    if (subTab === 'talent_pool') qs.set('talent_pool', 'true');
    if (search.trim()) qs.set('q', search.trim());
    const res = await api<{items: any[]}>(`/api/hr/applications-v2?${qs}`);
    setItems(res.items);
  };

  useEffect(() => {
    void load().catch(e => onError((e as Error).message));
  }, [year, statusFilter, subTab, search]);

  const loadDetail = async (id: number) => {
    const res = await api<any>(`/api/hr/applications-v2/${id}`);
    setDetail(res);
  };

  const openDetail = async (id: number) => {
    setLocalErr(''); setDetailTab('summary');
    setModal({kind: 'detail', id});
    await loadDetail(id).catch(e => setLocalErr((e as Error).message));
  };

  const run = async (fn: () => Promise<{message?: string}>, after?: () => Promise<void>) => {
    setBusy(true); setLocalErr('');
    try {
      const res = await fn();
      if (res?.message) onMessage(res.message);
      await load();
      if (after) await after();
    } catch (e) {
      const m = (e as Error).message;
      setLocalErr(m); onError(m);
    } finally { setBusy(false); }
  };

  const kpis = [
    {label: 'Total', value: items.length, icon: <Users size={15}/>, tone: 'is-blue'},
    {label: 'Novas', value: items.filter(i => i.status === 'new').length, icon: <Clock size={15}/>, tone: 'is-blue'},
    {label: 'Em análise', value: items.filter(i => i.status === 'screening').length, icon: <Briefcase size={15}/>, tone: 'is-amber'},
    {label: 'Pré-selecionadas', value: items.filter(i => ['shortlisted', 'interview'].includes(i.status)).length, icon: <Star size={15}/>, tone: 'is-amber'},
    {label: 'Selecionadas', value: items.filter(i => i.status === 'selected').length, icon: <CheckCircle2 size={15}/>, tone: 'is-green'},
    {label: 'Não selecionadas', value: items.filter(i => i.status === 'rejected').length, icon: <XCircle size={15}/>, tone: ''},
    {label: 'Banco talentos', value: items.filter(i => i.status === 'talent_pool').length, icon: <Archive size={15}/>, tone: 'is-purple'},
  ];

  const paged = paginateItems(items, page, size);

  return (
    <div className="stack">
      <div className="hr-eff-kpis" style={{gridTemplateColumns: 'repeat(7,minmax(0,1fr))'}}>
        {kpis.map(k => (
          <article key={k.label} className={`panel stock-stat leave-kpi ${k.tone}`} style={k.label === 'Não selecionadas' ? {borderTopColor: '#dc2626'} : undefined}>
            <div className="leave-kpi-top"><span>{k.label}</span><span className="leave-kpi-icon">{k.icon}</span></div>
            <strong>{k.value}</strong>
          </article>
        ))}
      </div>

      <section className="panel">
        <div className="section-heading" style={{flexWrap: 'wrap', gap: '12px'}}>
          <div>
            <h2>Candidaturas Voluntárias</h2>
            <p className="muted">Triagem, entrevistas, avaliação curricular e banco de talentos com armazenamento privado.</p>
          </div>
          <div style={{display: 'flex', gap: '8px', flexWrap: 'wrap'}}>
            <a className="button secondary" href={`/api/hr/applications-v2/export.csv?${subTab === 'talent_pool' ? 'talent_pool=true' : year ? `year=${year}` : ''}`}><Download size={15}/> Exportar CSV</a>
            <button type="button" className="button primary" onClick={() => { setLocalErr(''); setModal({kind: 'form'}); }}><Plus size={15}/> Nova candidatura</button>
          </div>
        </div>

        <UnderlineTabs
          ariaLabel="Vistas de candidaturas"
          activeKey={subTab}
          onChange={k => { setSubTab(k as 'all' | 'talent_pool'); setPage(1); }}
          items={[
            {key: 'all', label: 'Candidaturas', icon: <Briefcase size={15}/>},
            {key: 'talent_pool', label: 'Banco de talentos', icon: <Star size={15}/>},
          ]}
        />

        <div style={{display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', margin: '12px 0 14px'}}>
          <input type="search" placeholder="Pesquisar nome, formação, curso, competências, área…" value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} style={{flex: 1, minWidth: '220px'}}/>
          {subTab === 'all' && (
            <>
              <input type="number" min={2000} max={2200} placeholder="Ano" value={year} onChange={e => { setYear(e.target.value); setPage(1); }} style={{width: '88px'}}/>
              <select value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setPage(1); }} style={{minWidth: '165px'}}>
                <option value="">Todos os estados</option>
                {Object.entries(statusMeta).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </>
          )}
        </div>

        {paged.items.length ? (
          <div className="table-scroll-responsive">
            <table className="data-table data-table-compact">
              <thead>
                <tr>
                  <th>Candidato</th>
                  <th>Contacto</th>
                  <th>Formação</th>
                  <th>Área / Vaga</th>
                  <th>Data</th>
                  <th>Estado</th>
                  <th>CV</th>
                  <th className="sticky-actions" style={{textAlign: 'right'}}>Ações</th>
                </tr>
              </thead>
              <tbody>
                {paged.items.map(item => {
                  const st = statusMeta[item.status] || statusMeta.new;
                  return (
                    <tr key={item.id}>
                      <td style={{whiteSpace: 'normal', maxWidth: '190px'}}>
                        <button type="button" className="text-button" style={{padding: 0, textAlign: 'left', fontWeight: 700}} onClick={() => void openDetail(item.id)}>{item.full_name}</button>
                        <div className="muted" style={{fontSize: '11px'}}>{item.nationality}{item.interview_count ? ` · ${item.interview_count} entr.` : ''}</div>
                      </td>
                      <td style={{whiteSpace: 'normal', maxWidth: '185px', overflowWrap: 'anywhere'}}>{item.email || '—'}<div className="muted" style={{fontSize: '11px'}}>{item.phone}</div></td>
                      <td style={{whiteSpace: 'normal', maxWidth: '150px'}}>{item.education_level || '—'}{item.course ? <div className="muted" style={{fontSize: '11px'}}>{item.course}</div> : null}</td>
                      <td style={{whiteSpace: 'normal', maxWidth: '150px'}}>{item.interest_area || item.desired_position || '—'}</td>
                      <td style={{whiteSpace: 'nowrap'}}>{day(item.application_date)}</td>
                      <td><span className={`process-state ${st.cls}`}>{st.label}</span></td>
                      <td style={{whiteSpace: 'nowrap'}}>
                        {item.cv_original_name
                          ? <button type="button" className="text-button" title={item.cv_original_name} onClick={() => onPreview(`CV · ${item.full_name}`, `/api/hr/applications/${item.id}/cv`)}><Eye size={14}/> Ver CV</button>
                          : <span className="muted">—</span>}
                        <label className="text-button" style={{marginLeft: '8px', cursor: 'pointer'}} title="Anexar / substituir CV">
                          <Upload size={14}/>
                          <input type="file" hidden accept=".pdf,.png,.jpg,.jpeg" onChange={e => {
                            const f = e.target.files?.[0]; if (!f) return;
                            const fd = new FormData(); fd.append('file', f);
                            void run(async () => {
                              const res = await fetch(`/api/hr/applications/${item.id}/cv`, {method: 'POST', headers: {'x-csrf-token': csrf}, body: fd});
                              const j = await res.json().catch(() => ({}));
                              if (!res.ok) throw Error(j.message || 'Falha ao enviar CV.');
                              return j;
                            });
                            e.target.value = '';
                          }}/>
                        </label>
                      </td>
                      <td className="sticky-actions" style={{textAlign: 'right'}}>
                        <ActionRow>
                          <ActionIconButton variant="view" label={`Abrir ficha de ${item.full_name}`} onClick={() => void openDetail(item.id)}/>
                          <ActionIconButton variant="edit" label="Editar candidatura" onClick={() => { setLocalErr(''); setModal({kind: 'form', item}); }}/>
                          <ActionIconButton variant="delete" label="Eliminar candidatura" onClick={() => setModal({kind: 'delete', item})}/>
                        </ActionRow>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <PaginationBar {...paged} sizes={[10, 20, 50, 100]} label="candidaturas" singularLabel="candidatura" onPageChange={setPage} onPageSizeChange={v => { setSize(v); setPage(1); }}/>
          </div>
        ) : <Empty title={subTab === 'talent_pool' ? 'Banco de talentos vazio' : 'Sem candidaturas para estes filtros'} text="Registe uma nova candidatura ou ajuste os filtros."/>}
      </section>

      {/* Modal Nova / Editar Candidatura */}
      {modal?.kind === 'form' && (
        <Dialog size="lg" title={modal.item ? `Editar candidatura · ${modal.item.full_name}` : 'Nova candidatura voluntária'} module="Recursos Humanos · Candidaturas" busy={busy} error={localErr} onClose={() => setModal(null)}>
          <form className="hr-dossier-form" onSubmit={e => {
            e.preventDefault(); const f = e.currentTarget;
            const body = {
              year: Number(field(f, 'year')) || now.getUTCFullYear(),
              full_name: field(f, 'full_name'),
              birth_date: field(f, 'birth_date') || null,
              nationality: field(f, 'nationality') || 'Cabo-verdiana',
              locality: field(f, 'locality'),
              email: field(f, 'email'),
              phone: field(f, 'phone'),
              application_date: field(f, 'application_date'),
              education_level: field(f, 'education_level'),
              course: field(f, 'course'),
              institution: field(f, 'institution'),
              training_area: field(f, 'training_area'),
              specialization: field(f, 'specialization'),
              completion_year: field(f, 'completion_year') ? Number(field(f, 'completion_year')) : null,
              experience_summary: field(f, 'experience_summary'),
              years_experience: field(f, 'years_experience') ? Number(field(f, 'years_experience')) : null,
              skills: field(f, 'skills'),
              interest_area: field(f, 'interest_area'),
              desired_position: field(f, 'desired_position'),
              availability: field(f, 'availability'),
              status: field(f, 'status') || 'new',
              notes: field(f, 'notes'),
              evaluation_notes: modal.item?.evaluation_notes || '',
              evaluation_score: modal.item?.evaluation_score ?? null,
              decision_note: modal.item?.decision_note || '',
              internal_notes: modal.item?.internal_notes || '',
              retention_until: modal.item?.retention_until ? String(modal.item.retention_until).slice(0, 10) : null,
            };
            void run(
              () => api(modal.item ? `/api/hr/applications-v2/${modal.item.id}` : '/api/hr/applications-v2', body, modal.item ? 'PATCH' : 'POST'),
              async () => { setModal(null); },
            );
          }}>
            <fieldset className="hr-section">
              <legend><UserRound size={15}/> A. Identificação</legend>
              <div className="hr-grid-3">
                <label style={{gridColumn: 'span 2'}}>Nome completo *<input name="full_name" defaultValue={modal.item?.full_name || ''} required/></label>
                <DateField label="Data de nascimento" name="birth_date" defaultValue={modal.item?.birth_date?.slice(0, 10) || ''}/>
                <label>Nacionalidade<input name="nationality" defaultValue={modal.item?.nationality || 'Cabo-verdiana'}/></label>
                <label>Localidade<input name="locality" defaultValue={modal.item?.locality || ''}/></label>
                <label>E-mail<input type="email" name="email" defaultValue={modal.item?.email || ''}/></label>
                <label>Telefone<input name="phone" defaultValue={modal.item?.phone || ''}/></label>
                <DateField label="Data da candidatura *" name="application_date" defaultValue={modal.item?.application_date?.slice(0, 10) || now.toISOString().slice(0, 10)} required/>
                <label>Ano *<input type="number" name="year" min={2000} max={2200} defaultValue={modal.item?.year || now.getUTCFullYear()} required/></label>
              </div>
            </fieldset>

            <fieldset className="hr-section">
              <legend><GraduationCap size={15}/> B. Formação académica</legend>
              <div className="hr-grid-3">
                <label>Habilitação literária<input name="education_level" defaultValue={modal.item?.education_level || ''} placeholder="Ex.: Licenciatura"/></label>
                <label>Curso<input name="course" defaultValue={modal.item?.course || ''}/></label>
                <label>Instituição de ensino<input name="institution" defaultValue={modal.item?.institution || ''}/></label>
                <label>Área de formação<input name="training_area" defaultValue={modal.item?.training_area || ''}/></label>
                <label>Especialização<input name="specialization" defaultValue={modal.item?.specialization || ''}/></label>
                <label>Ano de conclusão<input type="number" name="completion_year" min={1950} max={2100} defaultValue={modal.item?.completion_year ?? ''}/></label>
              </div>
            </fieldset>

            <fieldset className="hr-section">
              <legend><Briefcase size={15}/> C. Informação profissional</legend>
              <div className="hr-grid-3">
                <label>Área de interesse<input name="interest_area" defaultValue={modal.item?.interest_area || ''}/></label>
                <label>Vaga pretendida<input name="desired_position" defaultValue={modal.item?.desired_position || ''}/></label>
                <label>Estado *<select name="status" defaultValue={modal.item?.status || 'new'}>{Object.entries(statusMeta).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
                <label>Anos de experiência<input type="number" step="0.5" min={0} max={70} name="years_experience" defaultValue={modal.item?.years_experience ?? ''}/></label>
                <label>Disponibilidade<input name="availability" defaultValue={modal.item?.availability || ''} placeholder="Ex.: Imediata / 30 dias"/></label>
                <label>Competências principais<input name="skills" defaultValue={modal.item?.skills || ''} placeholder="Ex.: Excel, Epidemiologia"/></label>
              </div>
              <label style={{marginTop: '10px'}}>Resumo da experiência profissional<textarea name="experience_summary" rows={2} defaultValue={modal.item?.experience_summary || ''}/></label>
              <label style={{marginTop: '10px'}}>Observações<textarea name="notes" rows={2} defaultValue={modal.item?.notes || ''}/></label>
            </fieldset>

            <div className="hr-dossier-footer">
              <button type="button" className="button secondary" onClick={() => setModal(null)}>Cancelar</button>
              <button type="submit" className="button primary" disabled={busy}><Save size={15}/> Guardar candidatura</button>
            </div>
          </form>
        </Dialog>
      )}

      {/* Ficha Individual do Candidato */}
      {modal?.kind === 'detail' && detail && (
        <Dialog size="lg" title={`Candidato · ${detail.application.full_name}`} subtitle={`${detail.application.email || 'Sem email'} · ${detail.application.phone || 'Sem telefone'}`} module="Recursos Humanos · Candidaturas" busy={busy} error={localErr} onClose={() => setModal(null)}>
          <div className="hr-dossier-wrap">
            <UnderlineTabs
              ariaLabel="Separadores do candidato"
              activeKey={detailTab}
              onChange={k => setDetailTab(k as any)}
              items={[
                {key: 'summary', label: 'Resumo & Estado', icon: <UserRound size={14}/>},
                {key: 'docs', label: 'Documentos', icon: <FileText size={14}/>, count: (detail.documents?.length || 0) + (detail.application.cv_original_name ? 1 : 0)},
                {key: 'interviews', label: 'Entrevistas', icon: <CalendarDays size={14}/>, count: detail.interviews?.length || 0},
                {key: 'history', label: 'Histórico', icon: <History size={14}/>, count: detail.history?.length || 0},
              ]}
            />

            {detailTab === 'summary' && (
              <div className="stack">
                <div className="hr-month-strip">
                  <div className="hr-month-strip-meta">
                    <span><strong>Formação:</strong> {detail.application.education_level || '—'}{detail.application.course ? ` · ${detail.application.course}` : ''}</span>
                    <span><strong>Experiência:</strong> {detail.application.years_experience ?? '—'} ano(s)</span>
                    <span><strong>Área:</strong> {detail.application.interest_area || detail.application.desired_position || '—'}</span>
                  </div>
                  <span className={`process-state ${(statusMeta[detail.application.status] || statusMeta.new).cls}`}>{(statusMeta[detail.application.status] || statusMeta.new).label}</span>
                </div>
                <form className="hr-section" onSubmit={e => {
                  e.preventDefault(); const f = e.currentTarget;
                  void run(() => api(`/api/hr/applications-v2/${detail.application.id}/status`, {status: field(f, 'status'), note: field(f, 'note')}), () => loadDetail(detail.application.id));
                }}>
                  <legend>Alterar estado / registar decisão</legend>
                  <div className="hr-grid-3">
                    <label>Novo estado<select name="status" defaultValue={detail.application.status}>{Object.entries(statusMeta).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
                    <label style={{gridColumn: 'span 2'}}>Observação / justificação<input name="note" placeholder="Motivo da alteração de estado…"/></label>
                  </div>
                  <div className="hr-dossier-footer">
                    <button type="submit" className="button primary" disabled={busy}><Save size={15}/> Atualizar estado</button>
                  </div>
                </form>
              </div>
            )}

            {detailTab === 'docs' && (
              <div className="stack">
                {detail.application.cv_original_name && (
                  <div className="hr-record-card">
                    <div><strong>Curriculum Vitae (principal)</strong><div className="muted" style={{fontSize: '12px'}}>{detail.application.cv_original_name}</div></div>
                    <button type="button" className="text-button" onClick={() => onPreview(`CV · ${detail.application.full_name}`, `/api/hr/applications/${detail.application.id}/cv`)}><Eye size={14}/> Ver CV</button>
                  </div>
                )}
                {(detail.documents || []).map((d: any) => (
                  <div className="hr-record-card" key={d.id}>
                    <div><strong>{docTypeLabels[d.doc_type] || d.doc_type}</strong><div className="muted" style={{fontSize: '12px'}}>{d.file_original_name} · {day(d.created_at)}</div></div>
                    <div style={{display: 'flex', gap: '8px', alignItems: 'center'}}>
                      <button type="button" className="text-button" onClick={() => onPreview(d.file_original_name, `/api/hr/applications-v2/${detail.application.id}/documents/${d.id}/file`)}><Eye size={14}/> Ver</button>
                      <button type="button" className="action-icon-btn is-delete" onClick={() => void run(() => api(`/api/hr/applications-v2/${detail.application.id}/documents/${d.id}`, {}, 'DELETE'), () => loadDetail(detail.application.id))}><Trash2 size={14}/></button>
                    </div>
                  </div>
                ))}
                <form className="hr-section" onSubmit={e => {
                  e.preventDefault(); const f = e.currentTarget;
                  const file = (f.elements.namedItem('file') as HTMLInputElement | null)?.files?.[0];
                  if (!file) return;
                  const q = new URLSearchParams({doc_type: field(f, 'doc_type'), title: field(f, 'title')});
                  const fd = new FormData(); fd.append('file', file);
                  void run(async () => {
                    const res = await fetch(`/api/hr/applications-v2/${detail.application.id}/documents?${q}`, {method: 'POST', headers: {'x-csrf-token': csrf}, body: fd});
                    const j = await res.json().catch(() => ({}));
                    if (!res.ok) throw Error(j.message || 'Falha ao carregar.');
                    f.reset(); return j;
                  }, () => loadDetail(detail.application.id));
                }}>
                  <legend><Upload size={14}/> Adicionar documento (PDF/JPG/PNG · até 8 MB)</legend>
                  <div className="hr-grid-3">
                    <label>Tipo<select name="doc_type">{Object.entries(docTypeLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
                    <label>Descrição<input name="title"/></label>
                    <label>Ficheiro *<input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg" required/></label>
                  </div>
                  <div className="hr-dossier-footer"><button type="submit" className="button primary" disabled={busy}><Upload size={15}/> Anexar</button></div>
                </form>
              </div>
            )}

            {detailTab === 'interviews' && (
              <div className="stack">
                {(detail.interviews || []).map((iv: any) => (
                  <div className="hr-record-card" key={iv.id}>
                    <div>
                      <strong>{dateTime(iv.scheduled_at)} · {iv.modality}</strong>
                      <div className="muted" style={{fontSize: '12px'}}>{iv.interviewers || '—'}{iv.result ? ` · Resultado: ${iv.result}` : ''}</div>
                    </div>
                    <button type="button" className="action-icon-btn is-delete" onClick={() => void run(() => api(`/api/hr/applications-v2/${detail.application.id}/interviews/${iv.id}`, {}, 'DELETE'), () => loadDetail(detail.application.id))}><Trash2 size={14}/></button>
                  </div>
                ))}
                <form className="hr-section" onSubmit={e => {
                  e.preventDefault(); const f = e.currentTarget;
                  void run(() => api(`/api/hr/applications-v2/${detail.application.id}/interviews`, {
                    scheduled_at: field(f, 'scheduled_at'),
                    interviewers: field(f, 'interviewers'),
                    modality: field(f, 'modality'),
                    notes: field(f, 'notes'),
                  }), () => loadDetail(detail.application.id));
                }}>
                  <legend><CalendarDays size={14}/> Agendar entrevista</legend>
                  <div className="hr-grid-3">
                    <label>Data e hora *<input type="datetime-local" name="scheduled_at" required/></label>
                    <label>Modalidade<select name="modality"><option value="presencial">Presencial</option><option value="online">Online</option><option value="telefone">Telefone</option></select></label>
                    <label>Entrevistadores<input name="interviewers"/></label>
                  </div>
                  <label style={{marginTop: '10px'}}>Observações<input name="notes"/></label>
                  <div className="hr-dossier-footer"><button type="submit" className="button primary" disabled={busy}><Plus size={15}/> Agendar</button></div>
                </form>
              </div>
            )}

            {detailTab === 'history' && (
              <div className="stack">
                {(detail.history || []).map((h: any) => (
                  <div className="simple-row" key={h.id}>
                    <strong>{h.to_status ? `${(statusMeta[h.to_status] || {label: h.to_status}).label} · ` : ''}{h.note || h.action}</strong>
                    <small>{h.actor_name || 'Sistema'} · {dateTime(h.created_at)}</small>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Dialog>
      )}

      {modal?.kind === 'delete' && (
        <ConfirmDialog
          title="Eliminar candidatura"
          description={`Tem a certeza que pretende eliminar a candidatura de ${modal.item.full_name}?`}
          consequence="Os documentos e o histórico associados também serão removidos."
          confirmLabel="Eliminar"
          danger
          busy={busy}
          onCancel={() => setModal(null)}
          onConfirm={() => void run(() => api(`/api/hr/applications/${modal.item.id}`, {}, 'DELETE'), async () => { setModal(null); })}
        />
      )}
    </div>
  );
}
