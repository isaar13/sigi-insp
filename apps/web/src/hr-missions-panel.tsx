import React, {useEffect, useMemo, useState} from 'react';
import {AlertTriangle, CalendarDays, Compass, Search} from 'lucide-react';
import type {AvailabilityCalendarRow, HrMissionRecord} from '../../../packages/shared/hr.js';
import {api, day} from './api.js';
import {Empty, PaginationBar, paginateItems} from './ui.js';
import {InlineAlert} from './notice.js';

const months = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

function statusBadgeClass(status: string): string {
  if (status === 'sent_to_cabinet') return 'is-valid';
  if (status === 'returned') return 'is-expiring';
  if (status === 'cancelled') return 'is-expired';
  return 'is-info';
}

export function HrMissionsReadonlyPanel({
  year,
  month,
}: {
  year: number;
  month: number;
}) {
  const [items, setItems] = useState<HrMissionRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [scope, setScope] = useState<'month' | 'year' | 'all'>('month');
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(12);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    const params = new URLSearchParams();
    if (scope === 'month') {
      params.set('year', String(year));
      params.set('month', String(month));
    } else if (scope === 'year') {
      params.set('year', String(year));
    }
    if (statusFilter) params.set('status', statusFilter);
    api<{items: HrMissionRecord[]}>(`/api/hr/missions?${params.toString()}`)
      .then(res => { if (active) setItems(res.items || []); })
      .catch(err => { if (active) setError((err as Error).message || 'Não foi possível carregar as missões autorizadas.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [year, month, scope, statusFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(m =>
      m.employee_name.toLowerCase().includes(q)
      || (m.employee_number || '').toLowerCase().includes(q)
      || (m.department || '').toLowerCase().includes(q)
      || m.destination.toLowerCase().includes(q)
      || m.reference.toLowerCase().includes(q),
    );
  }, [items, search]);

  useEffect(() => { setPage(1); }, [search, statusFilter, scope, year, month]);

  const paged = paginateItems(filtered, page, size);
  const overlapsCount = items.filter(m => m.has_overlap).length;

  return (
    <div className="stack">
      <InlineAlert
        tone="info"
        message="Vista integrada só de leitura alimentada pelo módulo de Missões de Serviço (Secretariado). As missões autorizadas contam como serviço efetivo e não descontam dias na efetividade."
      />

      {overlapsCount > 0 && (
        <InlineAlert
          tone="warning"
          message={`Atenção: ${overlapsCount} registo(s) de missão apresentam sobreposição com férias ou ausências aprovadas.`}
        />
      )}

      {error && <InlineAlert tone="error" message={error}/>}

      <div className="hr-filters-bar">
        <div className="hr-search-box" style={{minWidth: 220, flex: '1 1 240px'}}>
          <Search size={15}/>
          <input
            type="search"
            placeholder="Pesquisar colaborador, n.º, referência ou destino..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <select value={scope} onChange={e => setScope(e.target.value as 'month' | 'year' | 'all')} aria-label="Âmbito temporal">
          <option value="month">{months[month - 1]} de {year}</option>
          <option value="year">Todo o ano {year}</option>
          <option value="all">Todas as missões</option>
        </select>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} aria-label="Estado da autorização">
          <option value="">Todos os estados</option>
          <option value="authorized">Autorizada</option>
          <option value="completed_mission">Realizada</option>
          <option value="report_submitted">Relatório submetido</option>
          <option value="returned">Devolvida para correção</option>
          <option value="supervisor_acknowledged">Conhecimento do superior</option>
          <option value="sent_to_cabinet">Concluída (enviada ao Gabinete)</option>
        </select>
      </div>

      {loading ? (
        <p className="muted" style={{padding: 16}}>A carregar missões autorizadas...</p>
      ) : filtered.length === 0 ? (
        <Empty
          title="Sem missões autorizadas"
          text="Não existem missões autorizadas pelo Secretariado/Direção para os filtros selecionados."
        />
      ) : (
        <>
          <div className="table-scroll">
            <table className="data-table data-table-compact">
              <thead>
                <tr>
                  <th>Referência</th>
                  <th>Colaborador</th>
                  <th>Departamento</th>
                  <th>Destino</th>
                  <th>Período</th>
                  <th>Estado</th>
                  <th>Efetividade</th>
                </tr>
              </thead>
              <tbody>
                {paged.items.map(m => (
                  <tr key={`${m.process_id}-${m.user_id}`}>
                    <td><strong>{m.reference}</strong></td>
                    <td>
                      <div style={{fontWeight: 600, color: '#123E55'}}>{m.employee_name}</div>
                      <small className="muted">
                        {m.employee_number ? `N.º ${m.employee_number}` : 'Sem n.º'} · {m.role_in_mission === 'lead' ? 'Responsável' : 'Participante'}
                      </small>
                    </td>
                    <td>{m.department || '—'}</td>
                    <td>{m.destination || '—'}</td>
                    <td style={{whiteSpace: 'nowrap'}}>{day(m.start_date)} – {day(m.end_date)}</td>
                    <td>
                      <span className={`hr-badge ${statusBadgeClass(m.mission_status)}`}>{m.mission_status_label}</span>
                    </td>
                    <td>
                      <span className="hr-badge" style={{background: '#CCFBF1', color: '#0F766E'}}>Em missão</span>
                      {m.has_overlap && (
                        <div title={m.overlap_detail || ''} style={{display: 'inline-flex', alignItems: 'center', gap: 4, marginLeft: 6, color: '#B45309', fontSize: 11.5, fontWeight: 600}}>
                          <AlertTriangle size={13}/> Conflito
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <PaginationBar
            {...paged}
            label="missões"
            singularLabel="missão"
            sizes={[10, 12, 20, 50]}
            onPageChange={setPage}
            onPageSizeChange={n => { setSize(n); setPage(1); }}
          />
        </>
      )}
    </div>
  );
}

export function HrAvailabilityCalendarPanel({
  year,
  month,
}: {
  year: number;
  month: number;
}) {
  const [rows, setRows] = useState<AvailabilityCalendarRow[]>([]);
  const [daysInMonth, setDaysInMonth] = useState(31);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api<{days_in_month: number; rows: AvailabilityCalendarRow[]}>(`/api/hr/availability-calendar?year=${year}&month=${month}`)
      .then(res => {
        if (!active) return;
        setDaysInMonth(res.days_in_month || 31);
        setRows(res.rows || []);
      })
      .catch(err => { if (active) setError((err as Error).message || 'Não foi possível carregar o calendário integrado.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [year, month]);

  const departments = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of rows) if (r.department) map.set(r.department, r.department);
    return [...map.values()].sort((a, b) => a.localeCompare(b));
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter(r => {
      if (deptFilter && r.department !== deptFilter) return false;
      if (q && !r.name.toLowerCase().includes(q) && !(r.employee_number || '').toLowerCase().includes(q)) return false;
      return true;
    });
  }, [rows, search, deptFilter]);

  const days = Array.from({length: daysInMonth}, (_, i) => i + 1);
  const cellColor = (kind: string) => {
    if (kind === 'mission') return {bg: '#0F766E', color: '#fff', short: 'M'};
    if (kind === 'leave') return {bg: '#1D4ED8', color: '#fff', short: 'F'};
    if (kind === 'sick_leave') return {bg: '#7E22CE', color: '#fff', short: 'B'};
    return {bg: '#D97706', color: '#fff', short: 'A'};
  };

  return (
    <div className="stack">
      <div className="hr-filters-bar">
        <div className="hr-search-box" style={{minWidth: 200, flex: '1 1 220px'}}>
          <Search size={15}/>
          <input
            type="search"
            placeholder="Pesquisar colaborador..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <select value={deptFilter} onChange={e => setDeptFilter(e.target.value)} aria-label="Departamento">
          <option value="">Todos os departamentos</option>
          {departments.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
      </div>

      <div style={{display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: 12, color: '#334155', alignItems: 'center'}}>
        <span style={{display: 'inline-flex', alignItems: 'center', gap: 5}}><span style={{width: 12, height: 12, borderRadius: 3, background: '#1D4ED8', display: 'inline-block'}}/> Férias (F)</span>
        <span style={{display: 'inline-flex', alignItems: 'center', gap: 5}}><span style={{width: 12, height: 12, borderRadius: 3, background: '#D97706', display: 'inline-block'}}/> Ausência (A)</span>
        <span style={{display: 'inline-flex', alignItems: 'center', gap: 5}}><span style={{width: 12, height: 12, borderRadius: 3, background: '#7E22CE', display: 'inline-block'}}/> Baixa médica (B)</span>
        <span style={{display: 'inline-flex', alignItems: 'center', gap: 5}}><span style={{width: 12, height: 12, borderRadius: 3, background: '#0F766E', display: 'inline-block'}}/> Em missão (M)</span>
        <span style={{display: 'inline-flex', alignItems: 'center', gap: 5}}><span style={{width: 12, height: 12, borderRadius: 3, background: '#FEF2F2', border: '2px solid #DC2626', display: 'inline-block'}}/> Sobreposição (!)</span>
      </div>

      {error && <InlineAlert tone="error" message={error}/>}

      {loading ? (
        <p className="muted" style={{padding: 16}}>A carregar calendário de {months[month - 1]} de {year}...</p>
      ) : filtered.length === 0 ? (
        <Empty title="Sem colaboradores" text="Nenhum colaborador encontrado para os filtros aplicados."/>
      ) : (
        <div className="table-scroll" style={{border: '1px solid #D5DFE8', borderRadius: 8}}>
          <table className="data-table data-table-compact" style={{fontSize: 11.5, minWidth: 920}}>
            <thead>
              <tr>
                <th style={{position: 'sticky', left: 0, background: '#E6F2FA', zIndex: 2, minWidth: 185}}>Colaborador</th>
                {days.map(d => {
                  const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                  const wd = new Date(`${dateStr}T12:00:00Z`).getUTCDay();
                  const isWknd = wd === 0 || wd === 6;
                  return (
                    <th key={d} style={{padding: '6px 2px', textAlign: 'center', minWidth: 24, color: isWknd ? '#94A3B8' : '#123E55', background: isWknd ? '#F1F5F9' : '#E6F2FA'}}>
                      {d}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {filtered.map(row => (
                <tr key={row.user_id}>
                  <td style={{position: 'sticky', left: 0, background: '#fff', zIndex: 1, borderRight: '1px solid #E2E8F0'}}>
                    <div style={{fontWeight: 600, color: '#123E55', whiteSpace: 'nowrap'}}>{row.name}</div>
                    <small className="muted" style={{fontSize: 10.5}}>{row.department || '—'}</small>
                  </td>
                  {days.map(d => {
                    const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                    const wd = new Date(`${dateStr}T12:00:00Z`).getUTCDay();
                    const isWknd = wd === 0 || wd === 6;
                    const hits = row.events.filter(ev => ev.start_date <= dateStr && ev.end_date >= dateStr);
                    const isOverlap = row.overlap_dates.includes(dateStr);
                    if (hits.length === 0) {
                      return <td key={d} style={{padding: 2, textAlign: 'center', background: isWknd ? '#F8FAFC' : undefined}}/>;
                    }
                    const top = hits[0];
                    const style = cellColor(top.kind);
                    const title = hits.map(h => `${h.label} (${h.reference}): ${h.detail}`).join('\n');
                    return (
                      <td
                        key={d}
                        title={title}
                        style={{
                          padding: 2,
                          textAlign: 'center',
                          background: isOverlap ? '#FEF2F2' : undefined,
                        }}
                      >
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            width: 20,
                            height: 20,
                            borderRadius: 4,
                            fontSize: 10,
                            fontWeight: 700,
                            background: isOverlap ? '#DC2626' : style.bg,
                            color: '#fff',
                          }}
                        >
                          {isOverlap ? '!' : style.short}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
