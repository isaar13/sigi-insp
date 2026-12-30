import React, {useEffect, useState} from 'react';
import {Plus, Check, X, Globe, FileText, ListChecks} from 'lucide-react';
import {
  documentCategories,
  lookupCatalogLabels,
  type DocumentCategory,
  type LookupCatalogKey,
} from '../../../packages/shared/hr.js';
import {api, field} from './api.js';
import type {HrAuxData} from './hr-dossier.js';
import {UnderlineTabs} from './page-layout.js';
import {RestrictedAccess} from './notice.js';

export function HrAuxAdminPanel() {
  const [aux, setAux] = useState<HrAuxData | null>(null);
  const [subTab, setSubTab] = useState<'lookups' | 'docs' | 'geo'>('lookups');
  const [catalog, setCatalog] = useState<LookupCatalogKey>('job_titles');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const load = async () => {
    try {
      const data = await api<HrAuxData>('/api/hr/aux?all=1');
      setAux(data);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  useEffect(() => { void load(); }, []);

  const run = async (fn: () => Promise<{message?: string}>) => {
    setBusy(true); setError(''); setMsg('');
    try {
      const res = await fn();
      if (res?.message) setMsg(res.message);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!aux) return <section className="panel"><p className="muted">A carregar tabelas auxiliares…</p></section>;
  if (!aux.is_admin) return <RestrictedAccess
    title="Acesso restrito"
    description="A gestão de Tabelas Auxiliares é reservada a administradores."
    responsible="Administrador do sistema"
    guidance="Solicite ao Administrador caso precise de adicionar ou atualizar listas institucionais, tipos de documento ou divisões geográficas."
  />;

  const lookupRows = aux.lookups.filter(i => i.catalog === catalog);

  return (
    <section className="panel">
      <div className="section-heading">
        <div>
          <h2>Tabelas Auxiliares (RH)</h2>
          <p className="muted">Adicione, ative ou desative as listas administráveis usadas na ficha individual do colaborador.</p>
        </div>
      </div>

      {msg && <p className="task-success" role="status">{msg}</p>}
      {error && <p className="inline-error" role="alert">{error}</p>}

      <UnderlineTabs
        ariaLabel="Tabelas auxiliares de RH"
        activeKey={subTab}
        onChange={key => setSubTab(key as 'lookups' | 'docs' | 'geo')}
        items={[
          {key: 'lookups', label: 'Listas institucionais', icon: <ListChecks size={15}/>, count: aux.lookups.length},
          {key: 'docs', label: 'Tipos de documento', icon: <FileText size={15}/>, count: aux.document_types.length},
          {key: 'geo', label: 'Países e geografia', icon: <Globe size={15}/>, count: aux.countries.length},
        ]}
      />

      {subTab === 'lookups' && (
        <div className="stack" style={{marginTop: '14px'}}>
          <div className="hr-doc-filter-bar">
            {(Object.entries(lookupCatalogLabels) as [LookupCatalogKey, string][]).map(([k, label]) => (
              <button key={k} type="button" className={`hr-chip${catalog === k ? ' active' : ''}`} onClick={() => setCatalog(k)}>
                {label} ({aux.lookups.filter(i => i.catalog === k).length})
              </button>
            ))}
          </div>

          <form className="hr-inline-add" onSubmit={e => {
            e.preventDefault(); const f = e.currentTarget;
            void run(async () => {
              const res = await api<{message: string}>('/api/hr/aux/lookups', {catalog, label: field(f, 'label')});
              f.reset(); return res;
            });
          }}>
            <input name="label" placeholder={`Novo item em ${lookupCatalogLabels[catalog]}…`} required style={{flex: 1, minWidth: '220px'}}/>
            <button type="submit" className="button primary" disabled={busy}><Plus size={15}/> Adicionar</button>
          </form>

          <div className="table-scroll-responsive">
            <table className="data-table data-table-compact">
              <thead><tr><th>Designação</th><th>Estado</th><th className="sticky-actions" style={{textAlign: 'right'}}>Ação</th></tr></thead>
              <tbody>
                {lookupRows.map(item => (
                  <tr key={item.id}>
                    <td><strong>{item.label}</strong></td>
                    <td><span className={`hr-doc-badge ${item.active ? 'is-valid' : 'is-missing'}`}>{item.active ? 'Ativo' : 'Inativo'}</span></td>
                    <td className="sticky-actions" style={{textAlign: 'right'}}>
                      <button type="button" className="button secondary" style={{minHeight: '30px', padding: '4px 10px', fontSize: '12px'}} disabled={busy} onClick={() => void run(() => api(`/api/hr/aux/lookups/${item.id}`, {active: !item.active}, 'PATCH'))}>
                        {item.active ? <><X size={13}/> Desativar</> : <><Check size={13}/> Ativar</>}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'docs' && (
        <div className="stack" style={{marginTop: '14px'}}>
          <form className="hr-section" onSubmit={e => {
            e.preventDefault(); const f = e.currentTarget;
            void run(async () => {
              const fd = new FormData(f);
              const res = await api<{message: string}>('/api/hr/aux/document-types', {
                category: fd.get('category'),
                code: String(fd.get('code') || '').trim().toLowerCase(),
                name: String(fd.get('name') || '').trim(),
                requires_expiry: fd.has('requires_expiry'),
                is_sensitive: fd.has('is_sensitive'),
                link_to_contract: fd.has('link_to_contract'),
                is_required: fd.has('is_required'),
              });
              f.reset(); return res;
            });
          }}>
            <legend><Plus size={15}/> Novo tipo de documento</legend>
            <div className="hr-grid-3">
              <label>Categoria<select name="category" required>{(Object.entries(documentCategories) as [DocumentCategory, string][]).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
              <label>Código interno<input name="code" required placeholder="ex: seguro_saude" pattern="[a-z0-9_]+"/></label>
              <label>Designação<input name="name" required placeholder="Ex.: Apólice de seguro de saúde"/></label>
            </div>
            <div style={{display: 'flex', flexWrap: 'wrap', gap: '16px', marginTop: '10px', fontSize: '13px'}}>
              <label className="checkbox-label" style={{margin: 0}}><input type="checkbox" name="requires_expiry"/> Controla validade</label>
              <label className="checkbox-label" style={{margin: 0}}><input type="checkbox" name="is_sensitive"/> Sensível / restrito</label>
              <label className="checkbox-label" style={{margin: 0}}><input type="checkbox" name="link_to_contract"/> Associa a contrato</label>
              <label className="checkbox-label" style={{margin: 0}}><input type="checkbox" name="is_required"/> Obrigatório</label>
              <button type="submit" className="button primary" style={{marginLeft: 'auto'}} disabled={busy}><Plus size={15}/> Criar tipo</button>
            </div>
          </form>

          <div className="table-scroll-responsive">
            <table className="data-table data-table-compact">
              <thead><tr><th>Categoria</th><th>Documento</th><th>Regras</th><th>Estado</th><th className="sticky-actions" style={{textAlign: 'right'}}>Ação</th></tr></thead>
              <tbody>
                {aux.document_types.map(dt => (
                  <tr key={dt.id}>
                    <td>{documentCategories[dt.category]}</td>
                    <td><strong>{dt.name}</strong><div className="muted" style={{fontSize: '11px'}}>{dt.code}</div></td>
                    <td>
                      {[dt.requires_expiry && 'Validade', dt.is_sensitive && 'Restrito', dt.link_to_contract && 'Contrato', dt.is_required && 'Obrigatório'].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td><span className={`hr-doc-badge ${dt.active ? 'is-valid' : 'is-missing'}`}>{dt.active ? 'Ativo' : 'Inativo'}</span></td>
                    <td className="sticky-actions" style={{textAlign: 'right'}}>
                      <button type="button" className="button secondary" style={{minHeight: '30px', padding: '4px 10px', fontSize: '12px'}} disabled={busy} onClick={() => void run(() => api(`/api/hr/aux/document-types/${dt.id}`, {active: !dt.active}, 'PATCH'))}>
                        {dt.active ? 'Desativar' : 'Ativar'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'geo' && (
        <div className="stack" style={{marginTop: '14px'}}>
          <form className="hr-inline-add" onSubmit={e => {
            e.preventDefault(); const f = e.currentTarget;
            void run(async () => {
              const res = await api<{message: string}>('/api/hr/aux/countries', {
                code: field(f, 'code'),
                name: field(f, 'name'),
                nationality: field(f, 'nationality'),
              });
              f.reset(); return res;
            });
          }}>
            <input name="code" placeholder="Código (ex.: CV)" required style={{width: '120px'}}/>
            <input name="name" placeholder="País" required style={{flex: 1, minWidth: '160px'}}/>
            <input name="nationality" placeholder="Nacionalidade" style={{flex: 1, minWidth: '160px'}}/>
            <button type="submit" className="button primary" disabled={busy}><Plus size={15}/> Adicionar país</button>
          </form>

          <p className="hint">Cabo Verde inclui atualmente <strong>{aux.islands.length} ilhas</strong>, <strong>{aux.municipalities.length} concelhos</strong> e <strong>{aux.parishes.length} freguesias</strong> interligadas.</p>

          <div className="table-scroll-responsive">
            <table className="data-table data-table-compact">
              <thead><tr><th>Código</th><th>País</th><th>Nacionalidade</th><th>Estado</th><th className="sticky-actions" style={{textAlign: 'right'}}>Ação</th></tr></thead>
              <tbody>
                {aux.countries.map(c => (
                  <tr key={c.id}>
                    <td><strong>{c.code}</strong></td>
                    <td>{c.name}</td>
                    <td>{c.nationality || '—'}</td>
                    <td><span className={`hr-doc-badge ${c.active ? 'is-valid' : 'is-missing'}`}>{c.active ? 'Ativo' : 'Inativo'}</span></td>
                    <td className="sticky-actions" style={{textAlign: 'right'}}>
                      <button type="button" className="button secondary" style={{minHeight: '30px', padding: '4px 10px', fontSize: '12px'}} disabled={busy} onClick={() => void run(() => api(`/api/hr/aux/countries/${c.id}`, {active: !c.active}, 'PATCH'))}>
                        {c.active ? 'Desativar' : 'Ativar'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
