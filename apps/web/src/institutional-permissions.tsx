import React, {useEffect, useMemo, useState} from 'react';
import {Plus, ShieldCheck, Trash2} from 'lucide-react';
import {processRoles, type ProcessRole} from '../../../packages/shared/processes.js';
import {api, field} from './api.js';
import {BaseFormModal} from './ui.js';
import {EmptyState} from './page-layout.js';
import {ConfirmDialog, InlineAlert} from './notice.js';

interface GrantRow {
  id: number;
  user_id: number;
  user: string;
  role: ProcessRole;
  type_id: number | null;
  department_id: number | null;
  justification: string;
  expires_at: string | null;
}

interface WorkspaceMeta {
  grants: GrantRow[];
  types: {id: number; name: string}[];
  departments: {id: number; name: string}[];
  people: {id: number; name: string; department_id: number | null}[];
}

export function InstitutionalPermissionsPanel({
  onCountChange,
}: {
  onCountChange?: (count: number) => void;
}) {
  const [meta, setMeta] = useState<WorkspaceMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [removing, setRemoving] = useState<GrantRow | null>(null);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const res = await api<WorkspaceMeta>('/api/processes/workspace');
      const grants = res.grants || [];
      setMeta({
        grants,
        types: res.types || [],
        departments: res.departments || [],
        people: res.people || [],
      });
      onCountChange?.(grants.length);
    } catch (e) {
      setError((e as Error).message || 'Não foi possível carregar as permissões de processo.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  const deptName = (id: number | null) => {
    if (id === null) return 'Todos os departamentos (global)';
    return meta?.departments.find(d => d.id === id)?.name || `Departamento #${id}`;
  };

  const typeName = (id: number | null) => {
    if (id === null) return 'Todos os tipos';
    return meta?.types.find(t => t.id === id)?.name || `Tipo #${id}`;
  };

  const filtered = useMemo(() => {
    if (!meta) return [];
    const q = search.trim().toLocaleLowerCase('pt');
    return meta.grants.filter(g => {
      if (roleFilter && g.role !== roleFilter) return false;
      if (q) {
        const hay = `${g.user} ${processRoles[g.role] || g.role} ${deptName(g.department_id)} ${typeName(g.type_id)} ${g.justification}`.toLocaleLowerCase('pt');
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [meta, search, roleFilter]);

  async function handleRemove() {
    if (!removing) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api(`/api/processes/grants/${removing.id}`, {}, 'DELETE');
      setRemoving(null);
      setMessage('Permissão removida com sucesso.');
      await load();
    } catch (e) {
      setError((e as Error).message || 'Não foi possível remover a permissão.');
    } finally {
      setBusy(false);
    }
  }

  if (loading && !meta) {
    return (
      <section className="panel pl-compact-panel">
        <p role="status" className="muted">A carregar permissões operacionais…</p>
      </section>
    );
  }

  return (
    <section className="panel pl-compact-panel">
      <div style={{display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px', marginBottom: '12px'}}>
        <div style={{minWidth: '240px', flex: '1 1 320px'}}>
          <h2 style={{display: 'flex', alignItems: 'center', gap: 8, margin: 0}}>
            <ShieldCheck size={18}/> Permissões de processo ({filtered.length})
          </h2>
          <p className="muted" style={{margin: '3px 0 0', fontSize: '12.5px'}}>
            Controla quem pode aceder a <strong>RH (DGRH)</strong>, aprovar férias/ausências, tratar pedidos e consultar documentação reservada.
          </p>
        </div>
        <button
          type="button"
          className="button primary"
          style={{padding: '9px 14px', fontSize: '12.5px', whiteSpace: 'nowrap', flexShrink: 0}}
          onClick={() => { setError(''); setMessage(''); setCreateOpen(true); }}
        >
          <Plus size={15}/> Atribuir permissão
        </button>
      </div>

      <div style={{display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px', marginBottom: '14px'}}>
        <input
          type="search"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Pesquisar utilizador ou perfil…"
          style={{height: '38px', padding: '0 12px', flex: '1 1 260px', maxWidth: '380px', boxSizing: 'border-box'}}
        />
        <select
          value={roleFilter}
          onChange={e => setRoleFilter(e.target.value)}
          aria-label="Filtrar por permissão"
          style={{height: '38px', padding: '0 12px', lineHeight: '38px', flex: '0 1 260px', minWidth: '210px', boxSizing: 'border-box'}}
        >
          <option value="">Todas as permissões</option>
          {Object.entries(processRoles).map(([k, label]) => (
            <option key={k} value={k}>{label}</option>
          ))}
        </select>
      </div>

      {error && <div style={{marginBottom: 12}}><InlineAlert tone="error" message={error}/></div>}
      {message && <div style={{marginBottom: 12}}><InlineAlert tone="success" message={message}/></div>}

      {filtered.length > 0 ? (
        <div className="table-scroll-responsive">
          <table className="data-table data-table-compact">
            <thead>
              <tr>
                <th>Utilizador</th>
                <th>Permissão</th>
                <th>Âmbito (Departamento)</th>
                <th>Tipo de processo</th>
                <th>Justificação</th>
                <th className="action-col sticky-actions">Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(g => (
                <tr key={g.id}>
                  <td><strong>{g.user}</strong></td>
                  <td>
                    <span className="hr-doc-badge is-valid" style={{whiteSpace: 'nowrap'}}>
                      {processRoles[g.role] || g.role}
                    </span>
                  </td>
                  <td style={{whiteSpace: 'normal', maxWidth: '220px'}}>{deptName(g.department_id)}</td>
                  <td style={{whiteSpace: 'normal', maxWidth: '190px'}}>{typeName(g.type_id)}</td>
                  <td style={{whiteSpace: 'normal', maxWidth: '220px', fontSize: '12px', color: '#475569'}}>{g.justification}</td>
                  <td className="action-col sticky-actions">
                    <button
                      type="button"
                      className="text-button danger"
                      disabled={busy}
                      onClick={() => setRemoving(g)}
                    >
                      <Trash2 size={14}/> Remover
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState
          title="Sem permissões atribuídas"
          text="Clique em «Atribuir permissão» para conceder acesso a RH (DGRH), aprovações, protocolo ou direção."
        />
      )}

      {createOpen && meta && (
        <BaseFormModal
          formId="new-permission-grant-form"
          size="md"
          title="Atribuir permissão de processo"
          subtitle="Acesso a RH (DGRH), aprovações, protocolo e documentação reservada"
          module="Vínculos e permissões"
          busy={busy}
          error={error || undefined}
          submitLabel="Guardar permissão"
          onClose={() => setCreateOpen(false)}
          onSubmit={async e => {
            e.preventDefault();
            const f = e.currentTarget;
            setBusy(true);
            setError('');
            setMessage('');
            try {
              await api('/api/processes/grants', {
                user_id: Number(field(f, 'user_id')),
                role: field(f, 'role'),
                department_id: Number(field(f, 'department_id')) || null,
                type_id: Number(field(f, 'type_id')) || null,
                justification: field(f, 'justification'),
                expires_at: null,
              }, 'POST');
              setCreateOpen(false);
              setMessage('Permissão atribuída com sucesso.');
              await load();
            } catch (err) {
              setError((err as Error).message || 'Não foi possível atribuir a permissão.');
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="full">
            Utilizador *
            <select name="user_id" required>
              <option value="">Selecione um utilizador ativo (com módulo Expediente e Processos)</option>
              {meta.people.map(u => (
                <option key={u.id} value={u.id}>{u.name}</option>
              ))}
            </select>
          </label>
          <label className="full">
            Permissão / Competência *
            <select name="role" required defaultValue="hr">
              {Object.entries(processRoles).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
          </label>
          <label>
            Âmbito (Departamento)
            <select name="department_id" defaultValue="">
              <option value="">Todos os departamentos (global)</option>
              {meta.departments.map(d => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </label>
          <label>
            Tipo de processo
            <select name="type_id" defaultValue="">
              <option value="">Todos os tipos</option>
              {meta.types.map(t => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </label>
          <label className="full">
            Justificação / Fundamento *
            <textarea
              name="justification"
              required
              minLength={10}
              maxLength={1000}
              rows={2}
              placeholder="Ex.: Atribuição de gestão de Recursos Humanos (DGRH) ou aprovação de serviço."
            />
          </label>
        </BaseFormModal>
      )}

      {removing && (
        <ConfirmDialog
          title="Remover permissão"
          description={`Tem a certeza de que pretende remover a permissão «${processRoles[removing.role] || removing.role}» de ${removing.user}?`}
          consequence="O utilizador deixará imediatamente de poder executar as ações associadas a esta competência."
          confirmLabel="Remover permissão"
          danger
          busy={busy}
          onConfirm={handleRemove}
          onCancel={() => setRemoving(null)}
        />
      )}
    </section>
  );
}
