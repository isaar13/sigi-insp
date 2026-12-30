import React, {useEffect, useState} from 'react';
import {
  Briefcase, CheckCircle2, Clock, Eye, FileText, GraduationCap,
  PauseCircle, Plus, Save, Trash2, Upload, Users, XCircle,
} from 'lucide-react';
import {internshipTypes} from '../../../packages/shared/hr.js';
import {api, day, field} from './api.js';
import {ActionIconButton, ActionRow, Dialog, Empty, PaginationBar, paginateItems} from './ui.js';
import {DateField} from './date-time-field.js';
import {ConfirmDialog} from './notice.js';

const internStatuses: Record<string, {label: string; cls: string}> = {
  planned: {label: 'Previsto', cls: 'analysis'},
  active: {label: 'Em curso', cls: 'approved'},
  suspended: {label: 'Suspenso', cls: 'returned'},
  completed: {label: 'Concluído', cls: 'archived'},
  cancelled: {label: 'Cancelado', cls: 'rejected'},
};

const docTypeLabels: Record<string, string> = {
  cv: 'Curriculum Vitae',
  id_doc: 'Documento de identificação',
  hab_cert: 'Certificado de habilitações',
  school_decl: 'Declaração da instituição de ensino',
  protocol: 'Protocolo de estágio',
  contract: 'Contrato / termo de compromisso',
  plan: 'Plano de estágio',
  responsibility_term: 'Termo de responsabilidade',
  final_eval: 'Avaliação final',
  completion_cert: 'Certificado de conclusão',
  other: 'Outros documentos',
};

const months = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

export function HrInternshipsPanel({
  departments, csrf, onPreview, onMessage, onError,
}: {
  departments: {id: number; name: string}[];
  csrf: string;
  onPreview: (title: string, url: string) => void;
  onMessage: (m: string) => void;
  onError: (e: string) => void;
}) {
  const now = new Date();
  const [items, setItems] = useState<any[]>([]);
  const [canFinancial, setCanFinancial] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [monthFilter, setMonthFilter] = useState(false);
  const [year, setYear] = useState(now.getUTCFullYear());
  const [month, setMonth] = useState(now.getUTCMonth() + 1);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [modal, setModal] = useState<{kind: 'form'; item?: any} | {kind: 'docs'; item: any} | {kind: 'delete'; item: any} | null>(null);
  const [docs, setDocs] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [localErr, setLocalErr] = useState('');

  const load = async () => {
    const qs = new URLSearchParams();
    if (monthFilter) { qs.set('year', String(year)); qs.set('month', String(month)); }
    if (statusFilter) qs.set('status', statusFilter);
    if (typeFilter) qs.set('internship_type', typeFilter);
    if (deptFilter) qs.set('department_id', deptFilter);
    if (search.trim()) qs.set('q', search.trim());
    const res = await api<{items: any[]; can_financial: boolean}>(`/api/hr/internships-v2?${qs}`);
    setItems(res.items);
    setCanFinancial(res.can_financial);
  };

  useEffect(() => {
    void load().catch(e => onError((e as Error).message));
  }, [monthFilter, year, month, statusFilter, typeFilter, deptFilter, search]);

  const loadDocs = async (internshipId: number) => {
    const res = await api<{items: any[]}>(`/api/hr/internships/${internshipId}/documents`);
    setDocs(res.items);
  };

  const openDocs = async (item: any) => {
    setLocalErr('');
    setModal({kind: 'docs', item});
    await loadDocs(item.id).catch(e => setLocalErr((e as Error).message));
  };

  const run = async (fn: () => Promise<{message?: string}>, after?: () => Promise<void>) => {
    setBusy(true); setLocalErr('');
    try {
      const res = await fn();
      if (res?.message) onMessage(res.message);
      await load();
      if (after) await after();
    } catch (e) {
      const msg = (e as Error).message;
      setLocalErr(msg); onError(msg);
    } finally { setBusy(false); }
  };

  // KPIs reais
  const today = new Date().toISOString().slice(0, 10);
  const expiringSoon = items.filter(i => {
    if (i.status !== 'active' || !i.end_date) return false;
    const diff = Math.ceil((new Date(`${String(i.end_date).slice(0, 10)}T12:00:00Z`).getTime() - new Date(`${today}T12:00:00Z`).getTime()) / 86400000);
    return diff >= 0 && diff <= 30;
  }).length;
  const kpis = [
    {label: 'Total', value: items.length, icon: <Users size={15}/>, tone: 'is-blue'},
    {label: 'Em curso', value: items.filter(i => i.status === 'active').length, icon: <CheckCircle2 size={15}/>, tone: 'is-green'},
    {label: 'A terminar (30d)', value: expiringSoon, icon: <Clock size={15}/>, tone: 'is-amber'},
    {label: 'Concluídos', value: items.filter(i => i.status === 'completed').length, icon: <GraduationCap size={15}/>, tone: 'is-blue'},
    {label: 'Suspensos', value: items.filter(i => i.status === 'suspended').length, icon: <PauseCircle size={15}/>, tone: 'is-amber'},
    {label: 'Cancelados', value: items.filter(i => i.status === 'cancelled').length, icon: <XCircle size={15}/>, tone: ''},
    {label: 'Abrangidos IEFP', value: items.filter(i => i.is_iefp).length, icon: <Briefcase size={15}/>, tone: 'is-purple'},
  ];

  const paged = paginateItems(items, page, size);

  return (
    <div className="stack">
      <div className="hr-eff-kpis" style={{gridTemplateColumns: 'repeat(7,minmax(0,1fr))'}}>
        {kpis.map(k => (
          <article key={k.label} className={`panel stock-stat leave-kpi ${k.tone}`} style={k.label === 'Cancelados' ? {borderTopColor: '#dc2626'} : undefined}>
            <div className="leave-kpi-top"><span>{k.label}</span><span className="leave-kpi-icon">{k.icon}</span></div>
            <strong>{k.value}</strong>
          </article>
        ))}
      </div>

      <section className="panel">
        <div className="section-heading" style={{flexWrap: 'wrap', gap: '12px'}}>
          <div>
            <h2>Controlo de Estagiários</h2>
            <p className="muted">Registo único por estágio, acompanhamento, documentação privada e alertas de término (30 dias).</p>
          </div>
          <button type="button" className="button primary" onClick={() => { setLocalErr(''); setModal({kind: 'form'}); }}>
            <Plus size={16}/> Novo estágio
          </button>
        </div>

        <div style={{display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', marginBottom: '14px'}}>
          <input type="search" placeholder="Pesquisar nome, área, instituição, orientador…" value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} style={{flex: 1, minWidth: '220px'}}/>
          <select value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setPage(1); }} style={{minWidth: '140px'}}>
            <option value="">Todos estados</option>
            {Object.entries(internStatuses).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <select value={typeFilter} onChange={e => { setTypeFilter(e.target.value); setPage(1); }} style={{minWidth: '130px'}}>
            <option value="">Todos tipos</option>
            {Object.entries(internshipTypes).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select value={deptFilter} onChange={e => { setDeptFilter(e.target.value); setPage(1); }} style={{minWidth: '180px', maxWidth: '240px'}}>
            <option value="">Todos serviços</option>
            {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
          <label className="checkbox-label" style={{margin: 0, fontSize: '12.5px'}}>
            <input type="checkbox" checked={monthFilter} onChange={e => setMonthFilter(e.target.checked)} style={{width: '15px', height: '15px'}}/>
            Filtrar mês
          </label>
          {monthFilter && (
            <>
              <select value={month} onChange={e => setMonth(Number(e.target.value))} style={{minWidth: '115px'}}>{months.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>
              <input type="number" min={1900} max={2200} value={year} onChange={e => setYear(Number(e.target.value) || year)} style={{width: '76px'}}/>
            </>
          )}
        </div>

        {paged.items.length ? (
          <div className="table-scroll-responsive">
            <table className="data-table data-table-compact">
              <thead>
                <tr>
                  <th>Estagiário</th>
                  <th>Área / Instituição</th>
                  <th>Serviço / Orientador</th>
                  <th>Tipo</th>
                  <th>Período</th>
                  {canFinancial && <th style={{textAlign: 'right'}}>Bolsa</th>}
                  <th>Estado</th>
                  <th className="sticky-actions" style={{textAlign: 'right'}}>Ações</th>
                </tr>
              </thead>
              <tbody>
                {paged.items.map(item => {
                  const st = internStatuses[item.status] || internStatuses.active;
                  return (
                    <tr key={item.id}>
                      <td style={{whiteSpace: 'normal', maxWidth: '190px'}}>
                        <strong>{item.full_name}</strong>
                        <div className="muted" style={{fontSize: '11px'}}>{item.is_iefp ? 'IEFP · ' : ''}{item.doc_count ? `${item.doc_count} doc(s)` : 'Sem anexos'}</div>
                      </td>
                      <td style={{whiteSpace: 'normal', maxWidth: '185px'}}>
                        {item.training_area || item.course || '—'}
                        <div className="muted" style={{fontSize: '11px'}}>{item.institution || ''}</div>
                      </td>
                      <td style={{whiteSpace: 'normal', maxWidth: '185px'}}>
                        {item.department || '—'}
                        {item.internal_supervisor && <div className="muted" style={{fontSize: '11px'}}>Orient.: {item.internal_supervisor}</div>}
                      </td>
                      <td style={{whiteSpace: 'nowrap'}}>{internshipTypes[item.internship_type as keyof typeof internshipTypes] || item.internship_type}</td>
                      <td style={{whiteSpace: 'nowrap'}}>{day(item.start_date)} – {day(item.end_date)}</td>
                      {canFinancial && <td style={{textAlign: 'right', whiteSpace: 'nowrap'}}>{item.stipend_amount != null ? `${Number(item.stipend_amount).toLocaleString('pt-PT')} CVE` : <span className="num-zero">—</span>}</td>}
                      <td><span className={`process-state ${st.cls}`}>{st.label}</span></td>
                      <td className="sticky-actions" style={{textAlign: 'right'}}>
                        <ActionRow>
                          <ActionIconButton variant="view" label="Documentos do estágio" onClick={() => void openDocs(item)}/>
                          <ActionIconButton variant="edit" label="Editar estágio" onClick={() => { setLocalErr(''); setModal({kind: 'form', item}); }}/>
                          <ActionIconButton variant="delete" label="Eliminar estágio" onClick={() => setModal({kind: 'delete', item})}/>
                        </ActionRow>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <PaginationBar {...paged} sizes={[10, 20, 50, 100]} label="estágios" singularLabel="estágio" onPageChange={setPage} onPageSizeChange={v => { setSize(v); setPage(1); }}/>
          </div>
        ) : <Empty title="Sem estágios registados" text="Registe um novo estágio ou ajuste os filtros."/>}
      </section>

      {/* Modal Novo / Editar Estágio */}
      {modal?.kind === 'form' && (
        <Dialog size="lg" title={modal.item ? `Editar estágio · ${modal.item.full_name}` : 'Novo estágio'} module="Recursos Humanos · Estagiários" busy={busy} error={localErr} onClose={() => setModal(null)}>
          <form className="hr-dossier-form" onSubmit={e => {
            e.preventDefault(); const f = e.currentTarget;
            const body = {
              full_name: field(f, 'full_name'),
              id_number: field(f, 'id_number'),
              phone: field(f, 'phone'),
              email: field(f, 'email'),
              address: field(f, 'address'),
              training_area: field(f, 'training_area'),
              institution: field(f, 'institution'),
              course: field(f, 'course'),
              academic_level: field(f, 'academic_level'),
              study_year: field(f, 'study_year'),
              internship_type: field(f, 'internship_type') || 'curricular',
              is_iefp: Boolean((f.elements.namedItem('is_iefp') as HTMLInputElement | null)?.checked),
              modality: field(f, 'modality') || 'presencial',
              department_id: Number(field(f, 'department_id')) || null,
              internal_supervisor: field(f, 'internal_supervisor'),
              external_supervisor: field(f, 'external_supervisor'),
              start_date: field(f, 'start_date'),
              end_date: field(f, 'end_date'),
              weekly_hours: field(f, 'weekly_hours') ? Number(field(f, 'weekly_hours')) : null,
              schedule: field(f, 'schedule'),
              duties: field(f, 'duties'),
              internship_plan: field(f, 'internship_plan'),
              status: field(f, 'status') || 'active',
              notes: field(f, 'notes'),
              ...(canFinancial ? {
                stipend_amount: field(f, 'stipend_amount') ? Number(field(f, 'stipend_amount')) : null,
                funding_entity: field(f, 'funding_entity'),
                funding_start_date: field(f, 'funding_start_date') || null,
                funding_end_date: field(f, 'funding_end_date') || null,
                financial_notes: field(f, 'financial_notes'),
              } : {}),
            };
            void run(
              () => api(modal.item ? `/api/hr/internships-v2/${modal.item.id}` : '/api/hr/internships-v2', body, modal.item ? 'PATCH' : 'POST'),
              async () => { setModal(null); },
            );
          }}>
            <fieldset className="hr-section">
              <legend><Users size={15}/> 1. Identificação</legend>
              <div className="hr-grid-3">
                <label style={{gridColumn: 'span 2'}}>Nome completo *<input name="full_name" defaultValue={modal.item?.full_name || ''} required/></label>
                <label>N.º identificação (BI/CNI)<input name="id_number" defaultValue={modal.item?.id_number || ''}/></label>
                <label>Telefone<input name="phone" defaultValue={modal.item?.phone || ''}/></label>
                <label>E-mail<input type="email" name="email" defaultValue={modal.item?.email || ''}/></label>
                <label>Morada<input name="address" defaultValue={modal.item?.address || ''}/></label>
              </div>
            </fieldset>

            <fieldset className="hr-section">
              <legend><GraduationCap size={15}/> 2. Informação académica</legend>
              <div className="hr-grid-3">
                <label>Área de formação<input name="training_area" defaultValue={modal.item?.training_area || ''}/></label>
                <label>Instituição de ensino<input name="institution" defaultValue={modal.item?.institution || ''}/></label>
                <label>Curso<input name="course" defaultValue={modal.item?.course || ''}/></label>
                <label>Nível académico<select name="academic_level" defaultValue={modal.item?.academic_level || ''}><option value="">Selecionar…</option>{['Ensino Secundário','Ensino Técnico','Bacharelato','Licenciatura','Mestrado','Doutoramento'].map(v => <option key={v} value={v}>{v}</option>)}</select></label>
                <label>Ano de frequência / conclusão<input name="study_year" defaultValue={modal.item?.study_year || ''} placeholder="Ex.: 4.º ano / 2026"/></label>
              </div>
            </fieldset>

            <fieldset className="hr-section">
              <legend><Briefcase size={15}/> 3. Informação do estágio</legend>
              <div className="hr-grid-3">
                <label>Tipo de estágio *<select name="internship_type" defaultValue={modal.item?.internship_type || 'curricular'}>{Object.entries(internshipTypes).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
                <label>Modalidade<select name="modality" defaultValue={modal.item?.modality || 'presencial'}><option value="presencial">Presencial</option><option value="hibrido">Híbrido</option><option value="remoto">Remoto</option></select></label>
                <label>Estado *<select name="status" defaultValue={modal.item?.status || 'active'}>{Object.entries(internStatuses).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
                <label>Serviço afeto<select name="department_id" defaultValue={modal.item?.department_id ?? ''}><option value="">Selecionar…</option>{departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
                <label>Orientador interno<input name="internal_supervisor" defaultValue={modal.item?.internal_supervisor || ''}/></label>
                <label>Orientador externo<input name="external_supervisor" defaultValue={modal.item?.external_supervisor || ''}/></label>
                <DateField label="Data de início *" name="start_date" defaultValue={modal.item?.start_date?.slice(0, 10) || ''} required/>
                <DateField label="Data de término *" name="end_date" defaultValue={modal.item?.end_date?.slice(0, 10) || ''} required/>
                <label>Carga horária semanal (h)<input type="number" step="0.5" min="0" max="80" name="weekly_hours" defaultValue={modal.item?.weekly_hours ?? ''}/></label>
                <label>Horário<input name="schedule" defaultValue={modal.item?.schedule || ''} placeholder="Ex.: 08:00 – 16:00"/></label>
                <label className="checkbox-label" style={{alignSelf: 'end', margin: 0}}><input type="checkbox" name="is_iefp" defaultChecked={Boolean(modal.item?.is_iefp)} style={{width: '16px', height: '16px'}}/> Estágio abrangido pelo IEFP</label>
              </div>
              <div className="hr-grid-3" style={{marginTop: '10px'}}>
                <label style={{gridColumn: 'span 2'}}>Funções a desempenhar<textarea name="duties" rows={2} defaultValue={modal.item?.duties || ''}/></label>
                <label>Plano de estágio / resumo<textarea name="internship_plan" rows={2} defaultValue={modal.item?.internship_plan || ''}/></label>
              </div>
            </fieldset>

            {canFinancial && (
              <fieldset className="hr-section">
                <legend><FileText size={15}/> 4. Informação financeira (acesso restrito)</legend>
                <div className="hr-grid-3">
                  <label>Valor da bolsa (CVE)<input type="number" step="0.01" min="0" name="stipend_amount" defaultValue={modal.item?.stipend_amount ?? ''}/></label>
                  <label>Entidade financiadora<input name="funding_entity" defaultValue={modal.item?.funding_entity || ''}/></label>
                  <div/>
                  <DateField label="Início do apoio" name="funding_start_date" defaultValue={modal.item?.funding_start_date?.slice(0, 10) || ''}/>
                  <DateField label="Término do apoio" name="funding_end_date" defaultValue={modal.item?.funding_end_date?.slice(0, 10) || ''}/>
                  <label>Observações financeiras<input name="financial_notes" defaultValue={modal.item?.financial_notes || ''}/></label>
                </div>
              </fieldset>
            )}

            <div className="hr-dossier-footer">
              <button type="button" className="button secondary" onClick={() => setModal(null)}>Cancelar</button>
              <button type="submit" className="button primary" disabled={busy}><Save size={15}/> Guardar estágio</button>
            </div>
          </form>
        </Dialog>
      )}

      {/* Modal Documentação do Estagiário */}
      {modal?.kind === 'docs' && (
        <Dialog size="lg" title={`Documentação · ${modal.item.full_name}`} module="Recursos Humanos · Estagiários" busy={busy} error={localErr} onClose={() => setModal(null)}>
          <div className="stack">
            {docs.length > 0 && (
              <div className="table-scroll-responsive">
                <table className="data-table data-table-compact">
                  <thead><tr><th>Tipo</th><th>Ficheiro</th><th>Enviado em</th><th className="sticky-actions" style={{textAlign: 'right'}}>Ações</th></tr></thead>
                  <tbody>
                    {docs.map(d => (
                      <tr key={d.id}>
                        <td><strong>{docTypeLabels[d.doc_type] || d.doc_type}</strong>{d.title ? <div className="muted" style={{fontSize: '11px'}}>{d.title}</div> : null}</td>
                        <td>{d.file_original_name}</td>
                        <td style={{whiteSpace: 'nowrap'}}>{day(d.created_at)}</td>
                        <td className="sticky-actions" style={{textAlign: 'right', whiteSpace: 'nowrap'}}>
                          <button type="button" className="text-button" onClick={() => onPreview(`${docTypeLabels[d.doc_type] || d.doc_type} · ${modal.item.full_name}`, `/api/hr/internships/${modal.item.id}/documents/${d.id}/file`)}><Eye size={14}/> Ver</button>
                          <button type="button" className="action-icon-btn is-delete" style={{marginLeft: '8px'}} onClick={() => void run(() => api(`/api/hr/internships/${modal.item.id}/documents/${d.id}`, {}, 'DELETE'), () => loadDocs(modal.item.id))}><Trash2 size={14}/></button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <form className="hr-section" onSubmit={e => {
              e.preventDefault(); const f = e.currentTarget;
              const file = (f.elements.namedItem('file') as HTMLInputElement | null)?.files?.[0];
              if (!file) return;
              const q = new URLSearchParams({doc_type: field(f, 'doc_type'), title: field(f, 'title')});
              const fd = new FormData(); fd.append('file', file);
              void run(async () => {
                const res = await fetch(`/api/hr/internships/${modal.item.id}/documents?${q}`, {method: 'POST', headers: {'x-csrf-token': csrf}, body: fd});
                const j = await res.json().catch(() => ({}));
                if (!res.ok) throw Error(j.message || 'Falha ao anexar documento.');
                f.reset(); return j;
              }, () => loadDocs(modal.item.id));
            }}>
              <legend><Upload size={15}/> Carregar documento (PDF, JPG ou PNG · até 8 MB)</legend>
              <div className="hr-grid-3">
                <label>Tipo de documento *<select name="doc_type">{Object.entries(docTypeLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
                <label>Descrição (opcional)<input name="title"/></label>
                <label>Ficheiro *<input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg" required/></label>
              </div>
              <div className="hr-dossier-footer">
                <button type="submit" className="button primary" disabled={busy}><Upload size={15}/> Carregar documento</button>
              </div>
            </form>
          </div>
        </Dialog>
      )}

      {modal?.kind === 'delete' && (
        <ConfirmDialog
          title="Eliminar estágio"
          description={`Tem a certeza que pretende eliminar o registo de estágio de ${modal.item.full_name}?`}
          consequence="Esta operação remove também os documentos anexados a este estágio."
          confirmLabel="Eliminar"
          danger
          busy={busy}
          onCancel={() => setModal(null)}
          onConfirm={() => void run(() => api(`/api/hr/internships/${modal.item.id}`, {}, 'DELETE'), async () => { setModal(null); })}
        />
      )}
    </div>
  );
}
