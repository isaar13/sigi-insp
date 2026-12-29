import React, {useEffect, useState} from 'react';
import {ArrowRight, BarChart3, FileSpreadsheet, ShieldCheck, Activity} from 'lucide-react';
import {
  activityPeriodLabels,
  activityPeriods,
  activityPlanStatusLabels,
  type ActivityPeriod,
  type ActivityPlanConsolidatedRow,
} from '../../../packages/shared/activity-plans.js';
import {api} from './api.js';
import {ActionIconButton, ActionRow, PdfPreviewModal} from './ui.js';
import {EmptyState, StatStrip} from './page-layout.js';

type ConsolidatedResponse = {
  year: number;
  years: number[];
  period: ActivityPeriod;
  totals: {
    plans_created: number;
    plans_approved: number;
    realizada: number;
    em_curso: number;
    nao_realizada: number;
    realizada_nao_programada: number;
    total_planned: number;
    pct_global: number;
    budget_oe: number;
    budget_to_mobilize: number;
    events_count: number;
  };
  rows: ActivityPlanConsolidatedRow[];
};

const fmtMoney = (v: number) => `${Math.round(Number(v || 0)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} CVE`;

export function ActivityPlanConsolidatedPage({navigate}: {navigate: (page: string) => void}) {
  const [year, setYear] = useState<number>(new Date().getFullYear());
  const [period, setPeriod] = useState<ActivityPeriod>('Anual');
  const [data, setData] = useState<ConsolidatedResponse | null>(null);
  const [incSummary, setIncSummary] = useState<{total_activities: number; completed: number; delayed: number; avg_pct: number; total_indicators: number; budget_planned: number; amount_executed: number} | null>(null);
  const [cmincSummary, setCmincSummary] = useState<{ordinary_held: number; ordinary_planned: number; avg_compliance_pct: number; avg_presence_pct: number; overdue_deliberations: number; avg_duty_pct: number} | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [previewPdf, setPreviewPdf] = useState<{title: string; url: string} | null>(null);

  async function load(targetYear = year, targetPeriod = period) {
    setLoading(true);
    setError('');
    try {
      const incYear = Math.min(2027, Math.max(2023, targetYear));
      const [res, incRes, cmincRes] = await Promise.all([
        api<ConsolidatedResponse>(`/api/activity-plans/consolidated?year=${targetYear}&period=${targetPeriod}`),
        api<{kpis: NonNullable<typeof incSummary>}>(`/api/inc/dashboard?ref_year=${incYear}`).catch(() => null),
        api<{kpis: NonNullable<typeof cmincSummary>}>(`/api/cminc/dashboard?year=${targetYear}`).catch(() => null),
      ]);
      setData(res);
      setIncSummary(incRes?.kpis ?? null);
      setCmincSummary(cmincRes?.kpis ?? null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load(year, period);
  }, [year, period]);

  if (loading && !data) return <p role="status">A carregar painel consolidado…</p>;
  if (error && !data) {
    return (
      <section className="panel" role="alert">
        <p>{error}</p>
        <button type="button" className="button secondary" onClick={() => void load(year, period)}>Tentar novamente</button>
      </section>
    );
  }
  if (!data) return null;

  const yearOptions = Array.from(new Set([new Date().getFullYear(), new Date().getFullYear() + 1, ...data.years])).sort((a, b) => b - a);
  const activeRows = data.rows.filter(r => r.plan_id !== null);

  return (
    <div className="stack">
      {error && <div className="inline-error" role="alert">{error}</div>}

      <section className="panel pl-compact-panel">
        <div className="section-heading" style={{flexWrap: 'wrap', gap: '12px', marginBottom: '10px'}}>
          <div style={{display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap'}}>
            <div style={{display: 'inline-flex', alignItems: 'center', gap: '8px'}}>
              <label htmlFor="consolidated-year" className="muted" style={{fontSize: '13px', fontWeight: 600, margin: 0, display: 'inline', whiteSpace: 'nowrap'}}>Ano</label>
              <select id="consolidated-year" value={year} onChange={e => setYear(Number(e.target.value))} style={{height: '40px', minWidth: '104px', padding: '0 12px', lineHeight: '1.2'}}>
                {yearOptions.map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
            <div style={{display: 'inline-flex', alignItems: 'center', gap: '8px'}}>
              <label htmlFor="consolidated-period" className="muted" style={{fontSize: '13px', fontWeight: 600, margin: 0, display: 'inline', whiteSpace: 'nowrap'}}>Período</label>
              <select id="consolidated-period" value={period} onChange={e => setPeriod(e.target.value as ActivityPeriod)} style={{height: '40px', padding: '0 12px', lineHeight: '1.2'}}>
                {activityPeriods.map(p => <option key={p} value={p}>{activityPeriodLabels[p]}</option>)}
              </select>
            </div>
          </div>
          <span className="muted" style={{fontSize: '13px'}}>
            {data.totals.plans_created} de {data.rows.length} áreas com plano · {data.totals.plans_approved} aprovado(s)
          </span>
        </div>

        <StatStrip
          ariaLabel="Resumo consolidado dos Planos de Atividades"
          items={[
            {label: `Realização global (${period})`, value: `${data.totals.pct_global}%`, accent: true},
            {label: 'Atividades realizadas / programadas', value: `${data.totals.realizada}/${data.totals.total_planned}`, accent: true},
            {label: 'Orçamento OE total', value: fmtMoney(data.totals.budget_oe)},
            {label: 'Total a mobilizar', value: fmtMoney(data.totals.budget_to_mobilize)},
          ]}
        />
      </section>

      <section className="panel">
        <div className="section-heading">
          <h2>Governação Transversal — INC &amp; CMINC</h2>
          <span className="muted" style={{fontSize: '12.5px'}}>Uma Só Saúde · Regulamento Interno</span>
        </div>
        <div className="dept-services-grid" style={{gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))'}}>
          <article className="institutional-card" style={{padding: '18px', display: 'flex', flexDirection: 'column', gap: '12px'}}>
            <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px'}}>
              <strong style={{display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '15px'}}>
                <Activity size={17}/> Plano Estratégico INC (Uma Só Saúde)
              </strong>
              <span className="mywork-status is-analysis">2023–2027</span>
            </div>
            {incSummary ? (
              <div style={{display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '8px', fontSize: '12.5px'}}>
                <div><strong>{incSummary.total_activities}</strong><div className="muted">Atividades</div></div>
                <div><strong style={{color: incSummary.delayed > 0 ? '#991b1b' : undefined}}>{incSummary.delayed}</strong><div className="muted">Atrasadas</div></div>
                <div><strong>{incSummary.avg_pct}%</strong><div className="muted">Exec. física</div></div>
              </div>
            ) : <p className="muted" style={{margin: 0, fontSize: '12.5px'}}>Sem dados disponíveis.</p>}
            <div className="actions" style={{marginTop: 'auto', flexWrap: 'wrap'}}>
              <button type="button" className="button primary" onClick={() => navigate('incstrategic')}>
                Abrir módulo <ArrowRight size={14}/>
              </button>
              <a className="button secondary" href={`/api/inc/export.xlsx?ref_year=${Math.min(2027, Math.max(2023, year))}`} download>
                <FileSpreadsheet size={14}/> Excel
              </a>
            </div>
          </article>

          <article className="institutional-card" style={{padding: '18px', display: 'flex', flexDirection: 'column', gap: '12px'}}>
            <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px'}}>
              <strong style={{display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '15px'}}>
                <ShieldCheck size={17}/> Governação CMINC
              </strong>
              <span className="mywork-status is-analysis">{year}</span>
            </div>
            {cmincSummary ? (
              <div style={{display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '8px', fontSize: '12.5px'}}>
                <div><strong>{cmincSummary.ordinary_held}/{cmincSummary.ordinary_planned}</strong><div className="muted">Reuniões</div></div>
                <div><strong>{cmincSummary.avg_compliance_pct}%</strong><div className="muted">Conformidade</div></div>
                <div><strong style={{color: cmincSummary.overdue_deliberations > 0 ? '#991b1b' : undefined}}>{cmincSummary.overdue_deliberations}</strong><div className="muted">Delib. atraso</div></div>
              </div>
            ) : <p className="muted" style={{margin: 0, fontSize: '12.5px'}}>Sem dados disponíveis.</p>}
            <div className="actions" style={{marginTop: 'auto', flexWrap: 'wrap'}}>
              <button type="button" className="button primary" onClick={() => navigate('cminc')}>
                Abrir módulo <ArrowRight size={14}/>
              </button>
              <a className="button secondary" href={`/api/cminc/export.xlsx?year=${year}`} download>
                <FileSpreadsheet size={14}/> Excel
              </a>
            </div>
          </article>
        </div>
      </section>

      <section className="panel">
        <div className="section-heading">
          <h2 style={{display: 'flex', alignItems: 'center', gap: '8px'}}>
            <BarChart3 size={18}/> Execução por Serviço e Gabinete ({period})
          </h2>
        </div>

        {activeRows.length ? (
          <div className="stack" style={{gap: '12px'}}>
            {activeRows.map(row => (
              <div key={row.workspace_code} style={{display: 'grid', gridTemplateColumns: 'minmax(180px, 260px) 1fr 72px', alignItems: 'center', gap: '12px'}}>
                <div style={{fontSize: '13px', fontWeight: 500, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}} title={row.workspace_name}>
                  {row.workspace_name}
                </div>
                <div style={{height: '12px', borderRadius: '999px', background: '#e2e8f0', overflow: 'hidden'}}>
                  <div
                    style={{
                      height: '100%',
                      width: `${Math.min(100, Math.max(0, row.pct_global))}%`,
                      background: row.pct_global >= 75 ? '#0F3A52' : row.pct_global >= 40 ? '#2b6cb0' : '#64748b',
                      borderRadius: '999px',
                      transition: 'width 200ms ease',
                    }}
                  />
                </div>
                <div style={{textAlign: 'right', fontSize: '13px', fontWeight: 600, color: '#0F3A52'}}>
                  {row.pct_global}%
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            title={`Sem planos iniciados para ${year}`}
            text="Quando os serviços e gabinetes iniciarem os seus Planos de Atividades, o progresso consolidado aparecerá aqui."
          />
        )}
      </section>

      <section className="panel">
        <div className="section-heading">
          <h2>Detalhe por Área ({data.rows.length})</h2>
        </div>
        <div className="table-scroll-responsive">
          <table className="data-table data-table-compact">
            <thead>
              <tr>
                <th>Serviço / Gabinete</th>
                <th>Estado</th>
                <th style={{textAlign: 'right'}}>Programadas</th>
                <th style={{textAlign: 'right'}}>Realizadas</th>
                <th style={{textAlign: 'right'}}>Em curso</th>
                <th style={{textAlign: 'right'}}>Não real.</th>
                <th style={{textAlign: 'right'}}>%</th>
                <th style={{textAlign: 'right'}}>Eventos</th>
                <th className="action-col sticky-actions">Ações</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map(row => (
                <tr key={row.workspace_code}>
                  <td style={{maxWidth: '260px'}}>
                    <strong>{row.workspace_name}</strong>
                    {row.realizada_nao_programada > 0 && (
                      <div className="muted" style={{fontSize: '11.5px'}}>+{row.realizada_nao_programada} não programada(s)</div>
                    )}
                  </td>
                  <td style={{whiteSpace: 'nowrap'}}>
                    {row.status ? (
                      <span className={`mywork-status is-${row.status}`}>{activityPlanStatusLabels[row.status]}</span>
                    ) : (
                      <span className="muted" style={{fontSize: '12px'}}>Não iniciado</span>
                    )}
                  </td>
                  <td style={{textAlign: 'right'}}>{row.total_planned}</td>
                  <td style={{textAlign: 'right'}}>{row.realizada}</td>
                  <td style={{textAlign: 'right'}}>{row.em_curso}</td>
                  <td style={{textAlign: 'right'}}>{row.nao_realizada}</td>
                  <td style={{textAlign: 'right'}}><strong>{row.plan_id ? `${row.pct_global}%` : '—'}</strong></td>
                  <td style={{textAlign: 'right'}}>{row.events_count}</td>
                  <td className="action-col sticky-actions">
                    <ActionRow>
                      {row.plan_id && (
                        <>
                          <ActionIconButton
                            variant="view"
                            label="Pré-visualizar Plano (PDF)"
                            onClick={() => setPreviewPdf({
                              title: `Plano de Atividades ${year} — ${row.workspace_name}`,
                              url: `/api/activity-plans/${row.plan_id}/plan.pdf`,
                            })}
                          />
                          <ActionIconButton
                            variant="download"
                            label="Pré-visualizar Relatório (PDF)"
                            onClick={() => setPreviewPdf({
                              title: `Relatório de Atividades ${year} (${period}) — ${row.workspace_name}`,
                              url: `/api/activity-plans/${row.plan_id}/report.pdf?period=${period}`,
                            })}
                          />
                        </>
                      )}
                      <ActionIconButton
                        variant="edit"
                        label="Abrir plano da área"
                        onClick={() => navigate(`activityplan_${row.workspace_code}`)}
                      />
                    </ActionRow>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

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
