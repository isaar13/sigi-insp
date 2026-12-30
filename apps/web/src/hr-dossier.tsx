import React, {useEffect, useMemo, useState} from 'react';
import {
  Briefcase, CalendarDays, Download, Eye, FileText, GraduationCap,
  History, Home, Lock, Phone, Plus, Save, Trash2, Upload, UserRound,
  AlertTriangle, CheckCircle2,
} from 'lucide-react';
import {
  careerEventTypes,
  docStatusInfo,
  documentCategories,
  genderOptions,
  maritalStatusOptions,
  type DocumentCategory,
} from '../../../packages/shared/hr.js';
import {api, day, field} from './api.js';
import {Dialog} from './ui.js';
import {DateField} from './date-time-field.js';
import {UnderlineTabs} from './page-layout.js';

export interface HrAuxData {
  countries: {id: number; code: string; name: string; nationality: string; active: boolean}[];
  islands: {id: number; country_id: number; name: string; active: boolean}[];
  municipalities: {id: number; island_id: number; name: string; active: boolean}[];
  parishes: {id: number; municipality_id: number; name: string; active: boolean}[];
  lookups: {id: number; catalog: string; code: string | null; label: string; active: boolean}[];
  document_types: {
    id: number; category: DocumentCategory; code: string; name: string;
    requires_expiry: boolean; is_sensitive: boolean; link_to_contract: boolean; is_required: boolean; active: boolean;
  }[];
  departments: {id: number; name: string}[];
  can_sensitive: boolean;
  is_admin: boolean;
}

type DossierTab = 'profile' | 'documents' | 'contracts' | 'career' | 'qualifications';

function GeoCascade({
  prefix, aux, country, island, municipality, parish,
  onCountry, onIsland, onMunicipality, onParish,
}: {
  prefix: string;
  aux: HrAuxData | null;
  country: string;
  island: string;
  municipality: string;
  parish: string;
  onCountry: (v: string) => void;
  onIsland: (v: string) => void;
  onMunicipality: (v: string) => void;
  onParish: (v: string) => void;
}) {
  const countryObj = aux?.countries.find(c => c.name === country);
  const islands = useMemo(
    () => (aux && countryObj ? aux.islands.filter(i => i.country_id === countryObj.id) : []),
    [aux, countryObj],
  );
  const islandObj = islands.find(i => i.name === island);
  const municipalities = useMemo(
    () => (aux && islandObj ? aux.municipalities.filter(m => m.island_id === islandObj.id) : []),
    [aux, islandObj],
  );
  const munObj = municipalities.find(m => m.name === municipality);
  const parishes = useMemo(
    () => (aux && munObj ? aux.parishes.filter(p => p.municipality_id === munObj.id) : []),
    [aux, munObj],
  );

  return (
    <>
      <label>
        País
        <select name={`${prefix}country`} value={country} onChange={e => { onCountry(e.target.value); onIsland(''); onMunicipality(''); onParish(''); }}>
          <option value="">Selecionar…</option>
          {(aux?.countries || [{id: 0, code: 'CV', name: 'Cabo Verde', nationality: 'Cabo-verdiana', active: true}]).map(c => (
            <option key={c.code} value={c.name}>{c.name}</option>
          ))}
        </select>
      </label>
      <label>
        Ilha
        {islands.length > 0 ? (
          <select name={`${prefix}island`} value={island} onChange={e => { onIsland(e.target.value); onMunicipality(''); onParish(''); }}>
            <option value="">Selecionar…</option>
            {islands.map(i => <option key={i.id} value={i.name}>{i.name}</option>)}
          </select>
        ) : (
          <input name={`${prefix}island`} value={island} onChange={e => onIsland(e.target.value)} placeholder="Ilha / região" />
        )}
      </label>
      <label>
        Concelho
        {municipalities.length > 0 ? (
          <select name={`${prefix}municipality`} value={municipality} onChange={e => { onMunicipality(e.target.value); onParish(''); }}>
            <option value="">Selecionar…</option>
            {municipalities.map(m => <option key={m.id} value={m.name}>{m.name}</option>)}
          </select>
        ) : (
          <input name={`${prefix}municipality`} value={municipality} onChange={e => onMunicipality(e.target.value)} placeholder="Concelho / cidade" />
        )}
      </label>
      <label>
        Freguesia
        {parishes.length > 0 ? (
          <select name={`${prefix}parish`} value={parish} onChange={e => onParish(e.target.value)}>
            <option value="">Selecionar…</option>
            {parishes.map(p => <option key={p.id} value={p.name}>{p.name}</option>)}
          </select>
        ) : (
          <input name={`${prefix}parish`} value={parish} onChange={e => onParish(e.target.value)} placeholder="Freguesia" />
        )}
      </label>
    </>
  );
}

export function HrEmployeeDossier({
  empDetail, csrf, onClose, onRefresh, onPreview, onMessage,
}: {
  empDetail: any;
  csrf: string;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onPreview: (title: string, url: string) => void;
  onMessage: (msg: string) => void;
}) {
  const [tab, setTab] = useState<DossierTab>('profile');
  const [aux, setAux] = useState<HrAuxData | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [docCategory, setDocCategory] = useState<DocumentCategory | 'all'>('all');
  const [newDocCat, setNewDocCat] = useState<DocumentCategory>('personal_id');
  const [newDocTypeId, setNewDocTypeId] = useState<number | ''>('');
  const [docHistory, setDocHistory] = useState<{docName: string; items: any[]} | null>(null);

  const userId: number = empDetail.user.id;
  const p = empDetail.profile || {};

  // Estado controlado para cascatas geográficas
  const [birthCountry, setBirthCountry] = useState(p.birth_country || 'Cabo Verde');
  const [birthIsland, setBirthIsland] = useState(p.birth_island || '');
  const [birthMun, setBirthMun] = useState(p.birth_municipality || '');
  const [birthParish, setBirthParish] = useState(p.birth_parish || '');
  const [country, setCountry] = useState(p.country || 'Cabo Verde');
  const [island, setIsland] = useState(p.island || '');
  const [mun, setMun] = useState(p.municipality || '');
  const [parish, setParish] = useState(p.parish || '');

  useEffect(() => {
    setBirthCountry(p.birth_country || 'Cabo Verde');
    setBirthIsland(p.birth_island || '');
    setBirthMun(p.birth_municipality || '');
    setBirthParish(p.birth_parish || '');
    setCountry(p.country || 'Cabo Verde');
    setIsland(p.island || '');
    setMun(p.municipality || '');
    setParish(p.parish || '');
  }, [userId]);

  useEffect(() => {
    let active = true;
    api<HrAuxData>('/api/hr/aux').then(v => { if (active) setAux(v); }).catch(() => {});
    return () => { active = false; };
  }, []);

  const lookupsOf = (catalog: string) => (aux?.lookups || []).filter(i => i.catalog === catalog);
  const filteredDocTypesForForm = (aux?.document_types || []).filter(dt => dt.category === newDocCat);
  const selectedDocType = filteredDocTypesForForm.find(dt => dt.id === Number(newDocTypeId)) || filteredDocTypesForForm[0];

  const run = async (fn: () => Promise<any>) => {
    setBusy(true); setError('');
    try {
      const res = await fn();
      if (res?.message) onMessage(res.message);
      await onRefresh();
    } catch (e) {
      setError((e as Error).message || 'Ocorreu um erro ao guardar.');
    } finally {
      setBusy(false);
    }
  };

  const uploadFile = async (url: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    await run(async () => {
      const res = await fetch(url, {method: 'POST', headers: {'x-csrf-token': csrf}, body: form});
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw Error(json.message || 'Falha ao carregar ficheiro.');
      return json;
    });
  };

  const openHistory = async (doc: any) => {
    setError('');
    try {
      const res = await api<{items: any[]}>(`/api/hr/employees/${userId}/documents/${doc.id}/history`);
      setDocHistory({docName: doc.doc_number || doc.doc_type, items: res.items});
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const filteredDocs = (empDetail.documents || []).filter((d: any) => docCategory === 'all' || (d.category || 'personal_id') === docCategory);
  const expiringContracts = (empDetail.contracts || []).filter((c: any) => {
    if (!c.end_date || c.status === 'ended' || c.status === 'cancelled') return false;
    const diff = Math.ceil((new Date(`${String(c.end_date).slice(0, 10)}T12:00:00Z`).getTime() - Date.now()) / 86400000);
    return diff >= 0 && diff <= 60;
  });

  return (
    <Dialog
      size="lg"
      title={`Ficha Individual · ${empDetail.user.name}`}
      subtitle={`${p.employee_number ? `N.º ${p.employee_number} · ` : ''}${empDetail.user.department || 'Sem departamento'} · ${empDetail.user.email}`}
      module="Recursos Humanos · DGRH"
      busy={busy}
      error={error}
      onClose={onClose}
    >
      <div className="hr-dossier-wrap">
        <div className="hr-dossier-tabs-row">
          <UnderlineTabs
            ariaLabel="Separadores da ficha do colaborador"
            activeKey={tab}
            onChange={key => setTab(key as DossierTab)}
            items={[
              {key: 'profile', label: 'Identificação', icon: <UserRound size={15}/>},
              {key: 'documents', label: 'Documentos', icon: <FileText size={15}/>, count: empDetail.documents.length},
              {key: 'contracts', label: 'Contratos', icon: <Briefcase size={15}/>, count: empDetail.contracts.length},
              {key: 'career', label: 'Carreira', icon: <CalendarDays size={15}/>, count: empDetail.career.length},
              {key: 'qualifications', label: 'Habilitações', icon: <GraduationCap size={15}/>, count: empDetail.qualifications.length},
            ]}
          />
          <button
            type="button"
            className="button secondary"
            style={{minHeight: '34px', padding: '5px 12px', fontSize: '12.5px', flexShrink: 0}}
            onClick={() => onPreview(`Declaração · ${empDetail.user.name}`, `/api/hr/employees/${userId}/declaration.pdf`)}
          >
            <FileText size={14}/> Declaração PDF
          </button>
        </div>

        {/* ── 1) IDENTIFICAÇÃO ── */}
        {tab === 'profile' && (
          <form className="hr-dossier-form" onSubmit={e => {
            e.preventDefault();
            const f = e.currentTarget;
            void run(() => api(`/api/hr/employees/${userId}/profile`, {
              employee_number: field(f, 'employee_number'),
              short_name: field(f, 'short_name'),
              nif: field(f, 'nif'),
              bi_cni: field(f, 'bi_cni'),
              birth_date: field(f, 'birth_date') || null,
              gender: field(f, 'gender'),
              marital_status: field(f, 'marital_status'),
              nationality: field(f, 'nationality'),
              birthplace: field(f, 'birthplace'),
              birth_country: birthCountry,
              birth_island: birthIsland,
              birth_municipality: birthMun,
              birth_parish: birthParish,
              staff_type: field(f, 'staff_type'),
              profession: field(f, 'profession'),
              job_title: field(f, 'job_title'),
              category: field(f, 'category'),
              establishment: field(f, 'establishment'),
              work_regime: field(f, 'work_regime'),
              professional_start_date: field(f, 'professional_start_date') || null,
              employment_status: field(f, 'employment_status') || 'active',
              country,
              island,
              municipality: mun,
              parish,
              locality: field(f, 'locality'),
              address: field(f, 'address'),
              postal_code: field(f, 'postal_code'),
              phone: field(f, 'phone'),
              mobile: field(f, 'mobile'),
              extension: field(f, 'extension'),
              personal_email: field(f, 'personal_email'),
              emergency_contact_name: field(f, 'emergency_contact_name'),
              emergency_contact_phone: field(f, 'emergency_contact_phone'),
              emergency_contact_relation: field(f, 'emergency_contact_relation'),
              notes: field(f, 'notes'),
            }, 'PUT'));
          }}>
            <fieldset className="hr-section">
              <legend><UserRound size={15}/> A. Dados pessoais</legend>
              <div className="hr-grid-3">
                <label>N.º funcionário <small className="muted">(auto se vazio)</small><input name="employee_number" defaultValue={p.employee_number || ''} placeholder={`INSP-${String(userId).padStart(4, '0')}`}/></label>
                <label>Nome completo<input value={empDetail.user.name} readOnly style={{background: '#F4F8FB'}}/></label>
                <label>Nome abreviado<input name="short_name" defaultValue={p.short_name || ''}/></label>
                <label>NIF <small className="muted">(9 dígitos)</small><input name="nif" defaultValue={p.nif || ''} maxLength={9} placeholder="Ex.: 123456789"/></label>
                <label>N.º BI / CNI<input name="bi_cni" defaultValue={p.bi_cni || ''}/></label>
                <DateField label="Data de nascimento" name="birth_date" defaultValue={p.birth_date ? String(p.birth_date).slice(0, 10) : ''}/>
                <label>Género<select name="gender" defaultValue={p.gender || ''}><option value="">Selecionar…</option>{genderOptions.map(g => <option key={g} value={g}>{g}</option>)}</select></label>
                <label>Estado civil<select name="marital_status" defaultValue={p.marital_status || ''}><option value="">Selecionar…</option>{maritalStatusOptions.map(m => <option key={m} value={m}>{m}</option>)}</select></label>
                <label>Nacionalidade<select name="nationality" defaultValue={p.nationality || 'Cabo-verdiana'}>{(aux?.countries || [{id: 0, code: 'CV', name: 'Cabo Verde', nationality: 'Cabo-verdiana', active: true}]).map(c => <option key={c.code} value={c.nationality || c.name}>{c.nationality || c.name}</option>)}</select></label>
              </div>
              <div className="hr-grid-4" style={{marginTop: '10px'}}>
                <GeoCascade prefix="birth_" aux={aux} country={birthCountry} island={birthIsland} municipality={birthMun} parish={birthParish} onCountry={setBirthCountry} onIsland={setBirthIsland} onMunicipality={setBirthMun} onParish={setBirthParish}/>
              </div>
              <input type="hidden" name="birthplace" value={[birthParish, birthMun, birthIsland, birthCountry].filter(Boolean).join(', ')}/>
            </fieldset>

            <fieldset className="hr-section">
              <legend><Briefcase size={15}/> B. Informação profissional</legend>
              <div className="hr-grid-3">
                <label>Tipo de pessoal<select name="staff_type" defaultValue={p.staff_type || ''}><option value="">Selecionar…</option>{lookupsOf('staff_types').map(i => <option key={i.id} value={i.label}>{i.label}</option>)}</select></label>
                <label>Profissão<select name="profession" defaultValue={p.profession || ''}><option value="">Selecionar…</option>{lookupsOf('professions').map(i => <option key={i.id} value={i.label}>{i.label}</option>)}</select></label>
                <label>Cargo principal<select name="job_title" defaultValue={p.job_title || ''}><option value="">Selecionar…</option>{lookupsOf('job_titles').map(i => <option key={i.id} value={i.label}>{i.label}</option>)}</select></label>
                <label>Categoria profissional<select name="category" defaultValue={p.category || ''}><option value="">Selecionar…</option>{lookupsOf('categories').map(i => <option key={i.id} value={i.label}>{i.label}</option>)}</select></label>
                <label>Departamento<input value={empDetail.user.department || '—'} readOnly style={{background: '#F4F8FB'}}/></label>
                <label>Estabelecimento<select name="establishment" defaultValue={p.establishment || 'Sede — Praia'}>{lookupsOf('establishments').map(i => <option key={i.id} value={i.label}>{i.label}</option>)}</select></label>
                <label>Regime de trabalho<select name="work_regime" defaultValue={p.work_regime || ''}><option value="">Selecionar…</option>{lookupsOf('work_regimes').map(i => <option key={i.id} value={i.label}>{i.label}</option>)}</select></label>
                <DateField label="Início de funções" name="professional_start_date" defaultValue={p.professional_start_date ? String(p.professional_start_date).slice(0, 10) : ''}/>
                <label>Situação do colaborador *<select name="employment_status" defaultValue={p.employment_status || 'active'} required><option value="active">Ativo</option><option value="suspended">Suspenso</option><option value="leave">Licença</option><option value="inactive">Inativo</option><option value="retired">Reformado</option><option value="terminated">Cessado</option></select></label>
              </div>
            </fieldset>

            <fieldset className="hr-section">
              <legend><Home size={15}/> C. Morada e residência</legend>
              <div className="hr-grid-4">
                <GeoCascade prefix="" aux={aux} country={country} island={island} municipality={mun} parish={parish} onCountry={setCountry} onIsland={setIsland} onMunicipality={setMun} onParish={setParish}/>
              </div>
              <div className="hr-grid-3" style={{marginTop: '10px'}}>
                <label>Localidade<input name="locality" defaultValue={p.locality || ''}/></label>
                <label>Morada / Zona<input name="address" defaultValue={p.address || ''}/></label>
                <label>Código postal<input name="postal_code" defaultValue={p.postal_code || ''}/></label>
              </div>
            </fieldset>

            <fieldset className="hr-section">
              <legend><Phone size={15}/> D. Contactos e emergência</legend>
              <div className="hr-grid-3">
                <label>Telefone principal<input name="mobile" defaultValue={p.mobile || ''} placeholder="+238 ..."/></label>
                <label>Telefone alternativo<input name="phone" defaultValue={p.phone || ''}/></label>
                <label>Extensão interna<input name="extension" defaultValue={p.extension || ''}/></label>
                <label>Email pessoal<input type="email" name="personal_email" defaultValue={p.personal_email || ''}/></label>
                <label>Email institucional<input value={empDetail.user.email} readOnly style={{background: '#F4F8FB'}}/></label>
                <div/>
                <label>Nome contacto emergência<input name="emergency_contact_name" defaultValue={p.emergency_contact_name || ''}/></label>
                <label>Telefone emergência<input name="emergency_contact_phone" defaultValue={p.emergency_contact_phone || ''}/></label>
                <label>Grau de parentesco<input name="emergency_contact_relation" defaultValue={p.emergency_contact_relation || ''} placeholder="Ex.: Cônjuge, Mãe, Irmão"/></label>
              </div>
              <label style={{marginTop: '10px'}}>Observações<textarea name="notes" rows={2} defaultValue={p.notes || ''}/></label>
            </fieldset>

            <div className="hr-dossier-footer">
              <button type="button" className="button secondary" onClick={onClose} disabled={busy}>Cancelar</button>
              <button type="submit" className="button primary" disabled={busy}><Save size={15}/> Guardar identificação</button>
            </div>
          </form>
        )}

        {/* ── 2) DOCUMENTOS ── */}
        {tab === 'documents' && (
          <div className="stack">
            <div className="hr-doc-filter-bar">
              <button type="button" className={`hr-chip${docCategory === 'all' ? ' active' : ''}`} onClick={() => setDocCategory('all')}>Todas ({empDetail.documents.length})</button>
              {(Object.entries(documentCategories) as [DocumentCategory, string][]).map(([k, label]) => (
                <button key={k} type="button" className={`hr-chip${docCategory === k ? ' active' : ''}`} onClick={() => setDocCategory(k)}>
                  {label.replace(/^[A-F]\.\s/, '')} ({empDetail.documents.filter((d: any) => (d.category || 'personal_id') === k).length})
                </button>
              ))}
            </div>

            {filteredDocs.length > 0 && (
              <div className="table-scroll-responsive">
                <table className="data-table data-table-compact">
                  <thead>
                    <tr>
                      <th>Documento</th>
                      <th>N.º / Emissor</th>
                      <th>Validade</th>
                      <th>Estado</th>
                      <th>Ficheiro</th>
                      <th className="sticky-actions" style={{textAlign: 'right'}}>Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredDocs.map((d: any) => {
                      const st = docStatusInfo(d.expiry_date, Boolean(d.file_stored_name));
                      const dtLabel = aux?.document_types.find(x => x.code === d.doc_type || x.id === d.doc_type_id)?.name || d.doc_type;
                      return (
                        <tr key={d.id}>
                          <td style={{whiteSpace: 'normal', maxWidth: '220px'}}>
                            <strong>{dtLabel}</strong>
                            {d.is_sensitive && <span className="hr-sensitive-tag"><Lock size={10}/> Restrito</span>}
                            <div className="muted" style={{fontSize: '11px'}}>{documentCategories[d.category as DocumentCategory] || 'Identificação'} · v{d.version || 1}</div>
                          </td>
                          <td style={{whiteSpace: 'normal'}}><strong>{d.doc_number}</strong><div className="muted" style={{fontSize: '11px'}}>{d.issuer || '—'}</div></td>
                          <td style={{whiteSpace: 'nowrap'}}>{d.expiry_date ? day(d.expiry_date) : '—'}</td>
                          <td><span className={`hr-doc-badge is-${st.key}`}>{st.label}</span></td>
                          <td style={{whiteSpace: 'nowrap'}}>
                            {d.file_stored_name ? (
                              <button type="button" className="text-button" onClick={() => onPreview(`${dtLabel} · ${d.doc_number}`, `/api/hr/employees/${userId}/documents/${d.id}/file`)}><Eye size={14}/> Ver</button>
                            ) : <span className="muted">Sem anexo</span>}
                            <label className="text-button" style={{marginLeft: '8px', cursor: 'pointer'}} title="Carregar / substituir PDF, JPG ou PNG">
                              <Upload size={14}/>
                              <input type="file" hidden accept=".pdf,.png,.jpg,.jpeg" onChange={e => { const f = e.target.files?.[0]; if (f) void uploadFile(`/api/hr/employees/${userId}/documents/${d.id}/file`, f); e.target.value = ''; }}/>
                            </label>
                          </td>
                          <td className="sticky-actions" style={{textAlign: 'right', whiteSpace: 'nowrap'}}>
                            <button type="button" className="action-icon-btn is-view" title="Histórico de alterações" onClick={() => void openHistory(d)}><History size={14}/></button>
                            <button type="button" className="action-icon-btn is-delete" style={{marginLeft: '4px'}} title="Remover" onClick={() => void run(() => api(`/api/hr/employees/${userId}/documents/${d.id}`, {}, 'DELETE'))}><Trash2 size={14}/></button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {docHistory && (
              <div className="hr-section" style={{background: '#F4F8FB'}}>
                <div className="section-heading" style={{marginBottom: '8px'}}>
                  <strong><History size={14}/> Histórico · {docHistory.docName}</strong>
                  <button type="button" className="text-button" onClick={() => setDocHistory(null)}>Fechar</button>
                </div>
                {docHistory.items.map((h: any) => (
                  <div key={h.id} className="simple-row" style={{padding: '6px 0'}}>
                    <strong>v{h.version} · {h.note || h.action}</strong>
                    <small>{h.actor_name || 'Sistema'} · {day(h.created_at)}{h.file_original_name ? ` · ${h.file_original_name}` : ''}</small>
                  </div>
                ))}
              </div>
            )}

            <form className="hr-section" onSubmit={e => {
              e.preventDefault();
              const f = e.currentTarget;
              const dt = selectedDocType;
              void run(async () => {
                const res = await api<{id: number; message: string}>(`/api/hr/employees/${userId}/documents`, {
                  category: newDocCat,
                  doc_type: dt?.code || 'other',
                  doc_type_id: dt?.id || null,
                  contract_id: Number(field(f, 'contract_id')) || null,
                  doc_number: field(f, 'doc_number'),
                  issuer: field(f, 'issuer'),
                  issue_date: field(f, 'issue_date') || null,
                  expiry_date: field(f, 'expiry_date') || null,
                  is_sensitive: Boolean(dt?.is_sensitive || newDocCat === 'occupational_health'),
                  notes: field(f, 'notes'),
                });
                const fileInput = f.elements.namedItem('file') as HTMLInputElement | null;
                const file = fileInput?.files?.[0];
                if (file && res.id) {
                  const fd = new FormData();
                  fd.append('file', file);
                  const up = await fetch(`/api/hr/employees/${userId}/documents/${res.id}/file`, {method: 'POST', headers: {'x-csrf-token': csrf}, body: fd});
                  if (!up.ok) { const j = await up.json().catch(() => ({})); throw Error(j.message || 'Registo criado, mas falha ao anexar ficheiro.'); }
                }
                f.reset();
                return res;
              });
            }}>
              <legend><Plus size={15}/> Adicionar documento</legend>
              <div className="hr-grid-3">
                <label>Categoria *
                  <select value={newDocCat} onChange={e => { setNewDocCat(e.target.value as DocumentCategory); setNewDocTypeId(''); }}>
                    {(Object.entries(documentCategories) as [DocumentCategory, string][]).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                  </select>
                </label>
                <label>Tipo de documento *
                  <select value={selectedDocType?.id || ''} onChange={e => setNewDocTypeId(Number(e.target.value))}>
                    {filteredDocTypesForForm.map(dt => <option key={dt.id} value={dt.id}>{dt.name}{dt.is_sensitive ? ' (Restrito)' : ''}</option>)}
                  </select>
                </label>
                <label>Número / referência *<input name="doc_number" required/></label>
                <label>Entidade emissora<input name="issuer"/></label>
                <DateField label="Data de emissão" name="issue_date"/>
                <DateField label="Data de validade" name="expiry_date"/>
                {selectedDocType?.link_to_contract && (
                  <label>Associar a contrato
                    <select name="contract_id">
                      <option value="">Opcional…</option>
                      {(empDetail.contracts || []).map((c: any) => <option key={c.id} value={c.id}>{c.contract_type}{c.contract_number ? ` · ${c.contract_number}` : ''} ({day(c.admission_date)})</option>)}
                    </select>
                  </label>
                )}
                <label>Anexo (PDF, JPG ou PNG · até 8 MB)<input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg"/></label>
                <label>Observações<input name="notes"/></label>
              </div>
              <div className="hr-dossier-footer">
                <button type="submit" className="button primary" disabled={busy}><Plus size={15}/> Adicionar documento</button>
              </div>
            </form>
          </div>
        )}

        {/* ── 3) CONTRATOS ── */}
        {tab === 'contracts' && (
          <div className="stack">
            {expiringContracts.length > 0 && (
              <div className="leave-overlap-banner" role="status" style={{marginBottom: 0}}>
                <AlertTriangle size={16}/> <span><strong>Atenção:</strong> {expiringContracts.length} contrato(s) com término nos próximos 60 dias.</span>
              </div>
            )}
            {(empDetail.contracts || []).map((c: any) => (
              <div className="hr-record-card" key={c.id}>
                <div>
                  <strong>{c.contract_type}{c.contract_number ? ` · N.º ${c.contract_number}` : ''} {c.is_current && <span className="hr-doc-badge is-valid">Atual</span>}</strong>
                  <div className="muted" style={{fontSize: '12.5px'}}>
                    Início: {day(c.admission_date)}{c.end_date ? ` → Fim: ${day(c.end_date)}` : ' · Sem termo'}
                    {c.job_title ? ` · ${c.job_title}` : ''}
                    {c.department_name ? ` · ${c.department_name}` : ''}
                    {c.remuneration != null ? ` · ${Number(c.remuneration).toLocaleString('pt-PT')} CVE` : ''}
                  </div>
                </div>
                <div style={{display: 'flex', alignItems: 'center', gap: '8px'}}>
                  {c.file_stored_name && <button type="button" className="text-button" onClick={() => onPreview(`Contrato · ${c.contract_type}`, `/api/hr/employees/${userId}/contracts/${c.id}/file`)}><Eye size={14}/> Ver</button>}
                  <label className="text-button" style={{cursor: 'pointer'}} title="Anexar contrato">
                    <Upload size={14}/>
                    <input type="file" hidden accept=".pdf,.png,.jpg,.jpeg" onChange={e => { const f = e.target.files?.[0]; if (f) void uploadFile(`/api/hr/employees/${userId}/contracts/${c.id}/file`, f); e.target.value = ''; }}/>
                  </label>
                  <button type="button" className="action-icon-btn is-delete" onClick={() => void run(() => api(`/api/hr/employees/${userId}/contracts/${c.id}`, {}, 'DELETE'))}><Trash2 size={14}/></button>
                </div>
              </div>
            ))}

            <form className="hr-section" onSubmit={e => {
              e.preventDefault(); const f = e.currentTarget;
              void run(async () => {
                const res = await api<{id: number; message: string}>(`/api/hr/employees/${userId}/contracts`, {
                  contract_type: field(f, 'contract_type'),
                  contract_number: field(f, 'contract_number'),
                  signed_date: field(f, 'signed_date') || null,
                  admission_date: field(f, 'admission_date'),
                  end_date: field(f, 'end_date') || null,
                  job_title: field(f, 'job_title'),
                  department_id: Number(field(f, 'department_id')) || null,
                  remuneration: field(f, 'remuneration') ? Number(field(f, 'remuneration')) : null,
                  work_regime: field(f, 'work_regime'),
                  status: field(f, 'status') || 'active',
                  is_current: true,
                  notes: field(f, 'notes'),
                });
                const file = (f.elements.namedItem('file') as HTMLInputElement | null)?.files?.[0];
                if (file && res.id) {
                  const fd = new FormData(); fd.append('file', file);
                  await fetch(`/api/hr/employees/${userId}/contracts/${res.id}/file`, {method: 'POST', headers: {'x-csrf-token': csrf}, body: fd});
                }
                f.reset(); return res;
              });
            }}>
              <legend><Plus size={15}/> Registar contrato / adenda</legend>
              <div className="hr-grid-3">
                <label>Tipo de contrato *<input name="contract_type" placeholder="Ex.: Contrato a termo certo" required/></label>
                <label>Número do contrato<input name="contract_number"/></label>
                <label>Estado<select name="status" defaultValue="active"><option value="active">Ativo</option><option value="renewed">Renovado</option><option value="suspended">Suspenso</option><option value="ended">Terminado</option><option value="cancelled">Cancelado</option></select></label>
                <DateField label="Data celebração" name="signed_date"/>
                <DateField label="Data início *" name="admission_date" required/>
                <DateField label="Data término" name="end_date"/>
                <label>Cargo / função<select name="job_title"><option value="">Selecionar…</option>{lookupsOf('job_titles').map(i => <option key={i.id} value={i.label}>{i.label}</option>)}</select></label>
                <label>Departamento<select name="department_id"><option value="">Selecionar…</option>{(aux?.departments || []).map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
                <label>Regime de trabalho<select name="work_regime"><option value="">Selecionar…</option>{lookupsOf('work_regimes').map(i => <option key={i.id} value={i.label}>{i.label}</option>)}</select></label>
                <label>Remuneração (CVE)<input name="remuneration" type="number" step="0.01" min="0"/></label>
                <label>Anexo digital (PDF/JPG/PNG)<input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg"/></label>
                <label>Observações<input name="notes"/></label>
              </div>
              <div className="hr-dossier-footer">
                <button type="submit" className="button primary" disabled={busy}><Plus size={15}/> Registar contrato</button>
              </div>
            </form>
          </div>
        )}

        {/* ── 4) CARREIRA ── */}
        {tab === 'career' && (
          <div className="stack">
            {(empDetail.career || []).map((c: any) => (
              <div className="hr-record-card" key={c.id}>
                <div>
                  <strong>{careerEventTypes[c.event_type as keyof typeof careerEventTypes] || 'Evento'} · {c.category}{c.step_level ? ` (${c.step_level})` : ''}</strong>
                  <div className="muted" style={{fontSize: '12.5px'}}>
                    Desde {day(c.start_date)}{c.end_date ? ` até ${day(c.end_date)}` : ''}{c.job_title ? ` · ${c.job_title}` : ''}{c.department_name ? ` · ${c.department_name}` : ''}{c.reason ? ` · ${c.reason}` : ''}
                  </div>
                </div>
                <div style={{display: 'flex', alignItems: 'center', gap: '8px'}}>
                  {c.file_stored_name && <button type="button" className="text-button" onClick={() => onPreview(`Carreira · ${c.category}`, `/api/hr/employees/${userId}/career/${c.id}/file`)}><Eye size={14}/> Ver</button>}
                  <label className="text-button" style={{cursor: 'pointer'}} title="Anexar comprovativo">
                    <Upload size={14}/>
                    <input type="file" hidden accept=".pdf,.png,.jpg,.jpeg" onChange={e => { const f = e.target.files?.[0]; if (f) void uploadFile(`/api/hr/employees/${userId}/career/${c.id}/file`, f); e.target.value = ''; }}/>
                  </label>
                </div>
              </div>
            ))}

            <form className="hr-section" onSubmit={e => {
              e.preventDefault(); const f = e.currentTarget;
              void run(async () => {
                const res = await api<{id: number; message: string}>(`/api/hr/employees/${userId}/career`, {
                  event_type: field(f, 'event_type'),
                  category: field(f, 'category'),
                  job_title: field(f, 'job_title'),
                  department_id: Number(field(f, 'department_id')) || null,
                  step_level: field(f, 'step_level'),
                  reason: field(f, 'reason'),
                  start_date: field(f, 'start_date'),
                  end_date: field(f, 'end_date') || null,
                  notes: field(f, 'notes'),
                });
                const file = (f.elements.namedItem('file') as HTMLInputElement | null)?.files?.[0];
                if (file && res.id) {
                  const fd = new FormData(); fd.append('file', file);
                  await fetch(`/api/hr/employees/${userId}/career/${res.id}/file`, {method: 'POST', headers: {'x-csrf-token': csrf}, body: fd});
                }
                f.reset(); return res;
              });
            }}>
              <legend><Plus size={15}/> Registar evento de carreira</legend>
              <div className="hr-grid-3">
                <label>Tipo de evento *<select name="event_type" defaultValue="cargo">{Object.entries(careerEventTypes).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
                <label>Categoria / descrição *<input name="category" required placeholder="Ex.: Técnico Superior Nível II"/></label>
                <label>Cargo<select name="job_title"><option value="">Selecionar…</option>{lookupsOf('job_titles').map(i => <option key={i.id} value={i.label}>{i.label}</option>)}</select></label>
                <label>Departamento<select name="department_id"><option value="">Selecionar…</option>{(aux?.departments || []).map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
                <label>Escalão / nível<input name="step_level"/></label>
                <DateField label="Data da alteração *" name="start_date" required/>
                <label>Motivo / despacho<input name="reason"/></label>
                <label>Comprovativo (PDF/JPG/PNG)<input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg"/></label>
                <label>Observações<input name="notes"/></label>
              </div>
              <div className="hr-dossier-footer">
                <button type="submit" className="button primary" disabled={busy}><Plus size={15}/> Registar evento</button>
              </div>
            </form>
          </div>
        )}

        {/* ── 5) HABILITAÇÕES ── */}
        {tab === 'qualifications' && (
          <div className="stack">
            {(empDetail.qualifications || []).map((q: any) => (
              <div className="hr-record-card" key={q.id}>
                <div>
                  <strong>{q.education_level}{q.course ? ` · ${q.course}` : ''}{q.academic_degree ? ` (${q.academic_degree})` : ''}</strong>
                  <div className="muted" style={{fontSize: '12.5px'}}>
                    {q.institution || '—'}{q.country ? ` · ${q.country}` : ''}{q.completion_year ? ` · ${q.completion_year}` : ''}{q.classification ? ` · Classificação: ${q.classification}` : ''}
                  </div>
                </div>
                <div style={{display: 'flex', alignItems: 'center', gap: '8px'}}>
                  {q.file_stored_name && <button type="button" className="text-button" onClick={() => onPreview(`Certificado · ${q.education_level}`, `/api/hr/employees/${userId}/qualifications/${q.id}/file`)}><Eye size={14}/> Ver</button>}
                  <label className="text-button" style={{cursor: 'pointer'}} title="Anexar certificado">
                    <Upload size={14}/>
                    <input type="file" hidden accept=".pdf,.png,.jpg,.jpeg" onChange={e => { const f = e.target.files?.[0]; if (f) void uploadFile(`/api/hr/employees/${userId}/qualifications/${q.id}/file`, f); e.target.value = ''; }}/>
                  </label>
                  <button type="button" className="action-icon-btn is-delete" onClick={() => void run(() => api(`/api/hr/employees/${userId}/qualifications/${q.id}`, {}, 'DELETE'))}><Trash2 size={14}/></button>
                </div>
              </div>
            ))}

            <form className="hr-section" onSubmit={e => {
              e.preventDefault(); const f = e.currentTarget;
              void run(async () => {
                const res = await api<{id: number; message: string}>(`/api/hr/employees/${userId}/qualifications`, {
                  education_level: field(f, 'education_level'),
                  course: field(f, 'course'),
                  field_of_study: field(f, 'field_of_study'),
                  academic_degree: field(f, 'academic_degree'),
                  institution: field(f, 'institution'),
                  country: field(f, 'country') || 'Cabo Verde',
                  completion_year: field(f, 'completion_year') ? Number(field(f, 'completion_year')) : null,
                  classification: field(f, 'classification'),
                  notes: field(f, 'notes'),
                });
                const file = (f.elements.namedItem('file') as HTMLInputElement | null)?.files?.[0];
                if (file && res.id) {
                  const fd = new FormData(); fd.append('file', file);
                  await fetch(`/api/hr/employees/${userId}/qualifications/${res.id}/file`, {method: 'POST', headers: {'x-csrf-token': csrf}, body: fd});
                }
                f.reset(); return res;
              });
            }}>
              <legend><Plus size={15}/> Adicionar habilitação académica</legend>
              <div className="hr-grid-3">
                <label>Nível académico *<select name="education_level" required defaultValue=""><option value="">Selecionar…</option>{['Ensino Secundário','Bacharelato','Licenciatura','Pós-graduação','Mestrado','Doutoramento','Formação Profissional','Outro'].map(v => <option key={v} value={v}>{v}</option>)}</select></label>
                <label>Curso<input name="course"/></label>
                <label>Área de formação<input name="field_of_study"/></label>
                <label>Grau académico<input name="academic_degree"/></label>
                <label>Instituição de ensino<input name="institution"/></label>
                <label>País<select name="country" defaultValue="Cabo Verde">{(aux?.countries || [{id: 0, code: 'CV', name: 'Cabo Verde', nationality: 'Cabo-verdiana', active: true}]).map(c => <option key={c.code} value={c.name}>{c.name}</option>)}</select></label>
                <label>Ano de conclusão<input name="completion_year" type="number" min="1940" max="2100"/></label>
                <label>Classificação<input name="classification" placeholder="Ex.: 16 valores"/></label>
                <label>Certificado (PDF/JPG/PNG)<input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg"/></label>
              </div>
              <div className="hr-dossier-footer">
                <button type="submit" className="button primary" disabled={busy}><Plus size={15}/> Adicionar habilitação</button>
              </div>
            </form>
          </div>
        )}

        <div className="hr-dossier-bottom-bar">
          <span className="muted" style={{fontSize: '11.5px', display: 'inline-flex', alignItems: 'center', gap: '5px'}}>
            <CheckCircle2 size={13} color="#16a34a"/> Todas as alterações são auditadas automaticamente.
          </span>
          <button type="button" className="button secondary" onClick={onClose} disabled={busy}>Fechar ficha</button>
        </div>
      </div>
    </Dialog>
  );
}
