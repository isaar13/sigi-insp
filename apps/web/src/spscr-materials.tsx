import React, {useEffect, useState} from 'react';
import {Download, FileText, Plus, Trash2, Upload, ArrowDownLeft, ArrowUpRight, Layers} from 'lucide-react';
import {
  spscrCategories,
  spscrSubtypes,
  spscrSuggestedThemes,
  type SpscrCategory,
  type SpscrMaterialRecord,
  type SpscrMovementRecord,
} from '../../../packages/shared/spscr.js';
import {api, day, field, localDate} from './api.js';
import {Dialog, Empty} from './ui.js';
import {DateField} from './date-time-field.js';

interface SummaryByType {
  subtype: string;
  total_in: number;
  total_out: number;
  remaining: number;
}

export function SpscrMaterialsPanel({csrf}: {csrf: string}) {
  const [items, setItems] = useState<SpscrMaterialRecord[]>([]);
  const [summary, setSummary] = useState<SummaryByType[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [themeFilter, setThemeFilter] = useState('');
  const [search, setSearch] = useState('');
  const [yearFilter, setYearFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [modal, setModal] = useState<null | {kind: 'material'; item?: SpscrMaterialRecord} | {kind: 'movements'; item: SpscrMaterialRecord}>(null);
  const [formCategory, setFormCategory] = useState<SpscrCategory>('graficos');
  const [movements, setMovements] = useState<SpscrMovementRecord[]>([]);
  const [mvKind, setMvKind] = useState<'entry' | 'exit'>('entry');

  const load = async () => {
    const params = new URLSearchParams();
    if (categoryFilter) params.set('category', categoryFilter);
    if (themeFilter.trim()) params.set('theme', themeFilter.trim());
    if (search.trim()) params.set('q', search.trim());
    if (yearFilter) params.set('year', yearFilter);
    const res = await api<{items: SpscrMaterialRecord[]; summary_by_type: SummaryByType[]}>(`/api/spscr/materials?${params}`);
    setItems(res.items);
    setSummary(res.summary_by_type);
  };

  useEffect(() => {
    setError('');
    void load().catch(e => setError(e instanceof Error ? e.message : 'Erro ao carregar materiais.'));
  }, [categoryFilter, themeFilter, search, yearFilter]);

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

  const openMovements = async (item: SpscrMaterialRecord) => {
    setBusy(true);
    setError('');
    try {
      const res = await api<{items: SpscrMovementRecord[]}>(`/api/spscr/materials/${item.id}/movements`);
      setMovements(res.items);
      setMvKind('entry');
      setModal({kind: 'movements', item});
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao abrir movimentos.');
    } finally {
      setBusy(false);
    }
  };

  const totalGraficos = summary.reduce(
    (acc, s) => ({in: acc.in + s.total_in, out: acc.out + s.total_out, rem: acc.rem + s.remaining}),
    {in: 0, out: 0, rem: 0},
  );

  return <section className="panel">
    <div className="section-heading" style={{flexWrap: 'wrap', gap: '12px'}}>
      <div>
        <span className="portal-tag">SPSCR · MATERIAIS IEC E STOCK</span>
        <h2 style={{marginTop: '6px'}}>Materiais de Promoção da Saúde e Comunicação de Risco</h2>
        <p className="muted">Catálogo por tipo (Gráficos, Sonoros, Vídeos e Digital), tema, edição, maquete e produtora. Gestão de stock para materiais Gráficos.</p>
      </div>
      <div className="process-toolbar" style={{flexWrap: 'wrap'}}>
        <a className="button secondary" href="/api/spscr/materials/export"><Download size={16}/> Exportar CSV</a>
        <button type="button" className="button primary" onClick={() => {setFormCategory('graficos'); setModal({kind: 'material'});}}><Plus size={16}/> Novo material</button>
      </div>
    </div>

    {error && <div className="inline-error" role="alert">{error}</div>}
    {notice && <div className="leave-day-preview" role="status">{notice}</div>}

    <div className="area-kpi-grid" style={{marginTop: '14px'}}>
      <article className={`area-kpi-card ${items.length ? 'has-value' : ''}`}><strong>{items.length}</strong><span>Materiais</span></article>
      <article className={`area-kpi-card ${totalGraficos.in ? 'has-value' : ''}`}><strong>{totalGraficos.in}</strong><span>Entradas (Gráficos)</span></article>
      <article className={`area-kpi-card ${totalGraficos.out ? 'has-value' : ''}`}><strong>{totalGraficos.out}</strong><span>Saídas (Gráficos)</span></article>
      <article className={`area-kpi-card ${totalGraficos.rem ? 'has-value' : ''}`}><strong>{totalGraficos.rem}</strong><span>Remanescente</span></article>
    </div>

    {summary.length > 0 && <div style={{marginBottom: '14px'}}>
      <small className="muted" style={{display: 'block', marginBottom: '6px'}}><Layers size={13} style={{verticalAlign: 'middle'}}/> Stock gráfico por tipo:</small>
      <div style={{display: 'flex', flexWrap: 'wrap', gap: '8px'}}>
        {summary.map(s => <span key={s.subtype} className="app-dept-chip readonly" style={{fontSize: '12px'}}>
          <strong>{s.subtype}:</strong> {s.remaining} disp. ({s.total_in} ent. / {s.total_out} saí.)
        </span>)}
      </div>
    </div>}

    <div className="process-filters" style={{marginBottom: '16px'}}>
      <label>Pesquisar<input type="search" placeholder="Título, tema, produtora ou tipo…" value={search} onChange={e => setSearch(e.target.value)}/></label>
      <label>Categoria<select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}>
        <option value="">Todas</option>
        {Object.entries(spscrCategories).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select></label>
      <label>Tema<input type="text" list="spscr-themes" placeholder="Ex.: Dengue, Diabetes…" value={themeFilter} onChange={e => setThemeFilter(e.target.value)}/></label>
      <label>Ano<input type="number" min={1990} max={2200} placeholder="Ex.: 2026" value={yearFilter} onChange={e => setYearFilter(e.target.value)}/></label>
    </div>
    <datalist id="spscr-themes">{spscrSuggestedThemes.map(t => <option key={t} value={t}/>)}</datalist>

    {items.length ? <div style={{overflowX: 'auto'}}>
      <table className="data-table">
        <thead>
          <tr>
            <th>Material</th>
            <th>Categoria / Tipo</th>
            <th>Tema</th>
            <th>Ano / Edição</th>
            <th>Produtora</th>
            <th>Maquete</th>
            <th>Stock (Gráficos)</th>
            <th/>
          </tr>
        </thead>
        <tbody>
          {items.map(item => <tr key={item.id}>
            <td><strong>{item.title}</strong></td>
            <td>{spscrCategories[item.category]}<div className="muted" style={{fontSize: '12px'}}>{item.subtype}</div></td>
            <td>{item.theme || '—'}</td>
            <td>{[item.production_year, item.edition].filter(Boolean).join(' · ') || '—'}</td>
            <td>{item.producer || '—'}</td>
            <td style={{whiteSpace: 'nowrap'}}>
              {item.mockup_original_name ? <a className="text-button" href={`/api/spscr/materials/${item.id}/mockup`}>{item.mockup_original_name}</a> : <span className="muted">—</span>}
              <label style={{display: 'inline-flex', alignItems: 'center', marginLeft: '8px', cursor: 'pointer'}} title="Anexar maquete">
                <Upload size={14}/>
                <input type="file" hidden accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={e => {
                  const file = e.target.files?.[0]; if (!file) return;
                  const form = new FormData(); form.append('file', file);
                  void runAction(async () => {
                    const res = await fetch(`/api/spscr/materials/${item.id}/mockup`, {method: 'POST', headers: {'x-csrf-token': csrf}, body: form});
                    const json = await res.json().catch(() => ({}));
                    if (!res.ok) throw Error(json.message || 'Falha ao enviar maquete.');
                    return json;
                  }, load);
                  e.target.value = '';
                }}/>
              </label>
            </td>
            <td style={{whiteSpace: 'nowrap'}}>
              {item.category === 'graficos'
                ? <><strong>{item.remaining}</strong> <span className="muted" style={{fontSize: '12px'}}>({item.total_in} ent. / {item.total_out} saí.)</span> <button type="button" className="text-button" style={{marginLeft: '6px'}} onClick={() => void openMovements(item)}>Stock</button></>
                : <span className="muted">Não aplicável</span>}
            </td>
            <td style={{whiteSpace: 'nowrap'}}>
              <button type="button" className="text-button" onClick={() => {setFormCategory(item.category); setModal({kind: 'material', item});}}>Editar</button>
              <button type="button" className="text-button" onClick={() => {if (confirm(`Remover «${item.title}»?`)) void runAction(() => api(`/api/spscr/materials/${item.id}`, {}, 'DELETE'), load);}}><Trash2 size={14}/></button>
            </td>
          </tr>)}
        </tbody>
      </table>
    </div> : <Empty title="Sem materiais registados" text="Adicione o primeiro material gráfico, sonoro, vídeo ou digital do SPSCR."/>}

    {modal?.kind === 'material' && <Dialog title={modal.item ? 'Editar material SPSCR' : 'Novo material SPSCR'} module="SPSCR · Promoção" busy={busy} error={error} onClose={() => setModal(null)}>
      <form className="form-grid" onSubmit={e => {
        e.preventDefault(); const f = e.currentTarget;
        const body = {
          title: field(f, 'title'),
          category: formCategory,
          subtype: field(f, 'subtype'),
          theme: field(f, 'theme'),
          production_year: field(f, 'production_year') ? Number(field(f, 'production_year')) : null,
          edition: field(f, 'edition'),
          producer: field(f, 'producer'),
          notes: field(f, 'notes'),
        };
        const url = modal.item ? `/api/spscr/materials/${modal.item.id}` : '/api/spscr/materials';
        void runAction(() => api(url, body, modal.item ? 'PATCH' : 'POST'), async () => {setModal(null); await load();});
      }}>
        <label className="full">Título / Designação<input name="title" defaultValue={modal.item?.title || ''} required minLength={2} maxLength={180} placeholder="Ex.: Cartaz Prevenção da Dengue"/></label>
        <label>Categoria<select name="category" value={formCategory} onChange={e => setFormCategory(e.target.value as SpscrCategory)}>
          {Object.entries(spscrCategories).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select></label>
        <label>Subtipo<select name="subtype" key={formCategory} defaultValue={modal.item?.category === formCategory ? modal.item.subtype : spscrSubtypes[formCategory][0]}>
          {spscrSubtypes[formCategory].map(sub => <option key={sub} value={sub}>{sub}</option>)}
        </select></label>
        <label>Tema<input name="theme" list="spscr-themes" defaultValue={modal.item?.theme || ''} placeholder="Diabetes, Cancro, Paludismo, Dengue…"/></label>
        <label>Ano de produção<input name="production_year" type="number" min={1990} max={2200} defaultValue={modal.item?.production_year ?? new Date().getUTCFullYear()}/></label>
        <label>Edição<input name="edition" defaultValue={modal.item?.edition || ''} placeholder="Ex.: 1.ª Edição"/></label>
        <label>Empresa produtora<input name="producer" defaultValue={modal.item?.producer || ''}/></label>
        <label className="full">Observações<textarea name="notes" rows={2} defaultValue={modal.item?.notes || ''}/></label>
        <div className="form-actions full"><button type="submit" className="button primary" disabled={busy}>Guardar material</button></div>
      </form>
    </Dialog>}

    {modal?.kind === 'movements' && <Dialog title={`Stock · ${modal.item.title}`} module="SPSCR · Materiais Gráficos" busy={busy} error={error} onClose={() => setModal(null)}>
      <div className="area-kpi-grid" style={{marginTop: 0}}>
        <article className="area-kpi-card has-value"><strong>{modal.item.total_in}</strong><span>Entradas</span></article>
        <article className="area-kpi-card has-value"><strong>{modal.item.total_out}</strong><span>Saídas</span></article>
        <article className="area-kpi-card has-value"><strong>{modal.item.remaining}</strong><span>Remanescente</span></article>
      </div>
      <form className="form-grid" style={{marginBottom: '16px'}} onSubmit={e => {
        e.preventDefault(); const f = e.currentTarget;
        void runAction(() => api(`/api/spscr/materials/${modal.item.id}/movements`, {
          kind: mvKind,
          quantity: Number(field(f, 'quantity')),
          movement_date: field(f, 'movement_date'),
          recipient: field(f, 'recipient'),
          note: field(f, 'note'),
        }), async () => {
          f.reset();
          await load();
          const refreshed = await api<{items: SpscrMovementRecord[]}>(`/api/spscr/materials/${modal.item.id}/movements`);
          setMovements(refreshed.items);
          const listRes = await api<{items: SpscrMaterialRecord[]}>('/api/spscr/materials');
          const updated = listRes.items.find(x => x.id === modal.item.id);
          if (updated) setModal({kind: 'movements', item: updated});
        });
      }}>
        <label>Tipo de movimento<select name="kind" value={mvKind} onChange={e => setMvKind(e.target.value as 'entry' | 'exit')}>
          <option value="entry">Entrada em stock</option>
          <option value="exit">Saída / Entrega</option>
        </select></label>
        <label>Quantidade<input name="quantity" type="number" min={1} required defaultValue="1"/></label>
        <DateField label="Data" name="movement_date" defaultValue={localDate()} required/>
        <label>{mvKind === 'entry' ? 'Origem / Gráfica' : 'Destinatário / Delegacia'}<input name="recipient" placeholder={mvKind === 'entry' ? 'Ex.: Tipografia' : 'Ex.: Delegacia de Saúde da Praia'}/></label>
        <label className="full">Observação<input name="note" maxLength={500}/></label>
        <div className="form-actions full"><button type="submit" className="button primary" disabled={busy}>{mvKind === 'entry' ? 'Registar entrada' : 'Registar saída'}</button></div>
      </form>
      <div className="stack">
        {movements.map(mv => <div className="simple-row" key={mv.id}>
          <strong>{mv.kind === 'entry' ? <ArrowDownLeft size={14} style={{verticalAlign: 'middle', color: '#0f766e'}}/> : <ArrowUpRight size={14} style={{verticalAlign: 'middle', color: '#b45309'}}/>} {mv.kind === 'entry' ? 'Entrada' : 'Saída'} · {mv.quantity} un.</strong>
          <small>{day(mv.movement_date)}{mv.recipient ? ` · ${mv.recipient}` : ''}{mv.note ? ` · ${mv.note}` : ''} · {mv.actor_name}</small>
          <a className="text-button" href={`/api/spscr/materials/movements/${mv.id}/pdf`}><FileText size={13}/> PDF timbrado</a>
        </div>)}
        {!movements.length && <p className="muted">Sem movimentos registados para este material.</p>}
      </div>
    </Dialog>}
  </section>;
}
