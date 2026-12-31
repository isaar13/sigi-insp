import React, {useEffect, useMemo, useState} from 'react';
import {Crown, Layers, Pencil, Plus, ShieldCheck, Trash2} from 'lucide-react';
import {
  moduleNames, modules as allModules, roleNames, roles as allRoles,
  type CurrentUser, type Module, type Role, type State,
} from '../../../packages/shared/index.js';
import {processRoles, type ProcessRole} from '../../../packages/shared/processes.js';
import {stockRoleNames, type StockRole} from '../../../packages/shared/stocks.js';
import {taskProfileNames, type TaskProfile} from '../../../packages/shared/tasks.js';
import {api, field} from './api.js';
import {BaseFormModal} from './ui.js';
import {EmptyState, UnderlineTabs} from './page-layout.js';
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

const shortModuleNames: Record<Module, string> = {
  transport: 'Transportes',
  tasks: 'Tarefas',
  stocks: 'Stocks',
  procurement: 'Requisições',
  processes: 'Expediente',
  patrimonio: 'Património',
  suporte: 'Suporte',
};

const integrationRoleNames: Record<string, string> = {
  user: 'Utilizador',
  viewer: 'Consulta',
  it_admin: 'Admin TI',
};

export function InstitutionalPermissionsPanel({
  data,
  onRefresh,
  onCountChange,
}: {
  data: State;
  onRefresh: () => Promise<unknown>;
  onCountChange?: (count: number) => void;
}) {
  const [subTab, setSubTab] = useState<'modules' | 'processes'>('modules');
  const [meta, setMeta] = useState<WorkspaceMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  // Filters for process grants
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [removing, setRemoving] = useState<GrantRow | null>(null);

  // Filters & editor for user modules/roles
  const [userSearch, setUserSearch] = useState('');
  const [editingUser, setEditingUser] = useState<CurrentUser | null>(null);
  const [editModules, setEditModules] = useState<Module[]>([]);
  const [editRoles, setEditRoles] = useState<Role[]>([]);
  const [editStockRole, setEditStockRole] = useState<StockRole>('viewer');
  const [editTaskProfile, setEditTaskProfile] = useState<TaskProfile>('collaborator');
  const [editIntegrationRole, setEditIntegrationRole] = useState<'user' | 'viewer' | 'it_admin'>('user');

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
      setError((e as Error).message || 'Não foi possível carregar as permissões.');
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

  const filteredGrants = useMemo(() => {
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

  const activeUsers = useMemo(() => {
    const q = userSearch.trim().toLocaleLowerCase('pt');
    return (data.users || [])
      .filter(u => u.active !== false)
      .filter(u => {
        if (!q) return true;
        const hay = `${u.name} ${u.email} ${u.department || ''}`.toLocaleLowerCase('pt');
        return hay.includes(q);
      });
  }, [data.users, userSearch]);

  const openEditUser = (u: CurrentUser) => {
    setError('');
    setMessage('');
    setEditingUser(u);
    setEditModules([...(u.modules || [])]);
    setEditRoles([...(u.roles || ['employee'])]);
    setEditStockRole((u.stock_role || 'viewer') as StockRole);
    setEditTaskProfile((u.task_profile || (u.task_board ? 'board' : 'collaborator')) as TaskProfile);
    setEditIntegrationRole((u.integration_role || 'user') as 'user' | 'viewer' | 'it_admin');
  };

  const toggleModule = (m: Module) => {
    setEditModules(prev => prev.includes(m) ? prev.filter(x => x !== m) : [...prev, m]);
  };

  const toggleRole = (r: Role) => {
    setEditRoles(prev => prev.includes(r) ? prev.filter(x => x !== r) : [...prev, r]);
  };

  const applyCouncilPreset = () => {
    setEditModules([...allModules]);
    if (editTaskProfile === 'collaborator') setEditTaskProfile('board');
  };

  async function saveUserAccess(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUser) return;
    if (editModules.length === 0) {
      setError('Selecione pelo menos um módulo para a conta.');
      return;
    }
    if (editRoles.length === 0) {
      setError('Selecione pelo menos um perfil de conta.');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api(`/api/users/${editingUser.id}`, {
        name: editingUser.name,
        email: editingUser.email,
        department_id: editingUser.department_id,
        active: editingUser.active !== false,
        modules: editModules,
        roles: editRoles,
        stock_role: editStockRole,
        task_profile: editTaskProfile,
        integration_role: editIntegrationRole,
      }, 'PATCH');
      setEditingUser(null);
      setMessage('Módulos e perfis atualizados com sucesso. Aplicados no próximo início de sessão do utilizador.');
      await onRefresh();
      await load();
    } catch (err) {
      setError((err as Error).message || 'Não foi possível guardar os acessos.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveGrant() {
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

  const councilUserIds = useMemo(() => {
    const s = new Set<number>();
    for (const g of meta?.grants || []) if (g.role === 'authority') s.add(g.user_id);
    return s;
  }, [meta]);

  return (
    <section className="panel pl-compact-panel">
      <div style={{marginBottom: 12}}>
        <h2 style={{display: 'flex', alignItems: 'center', gap: 8, margin: 0}}>
          <ShieldCheck size={18}/> Central de Permissões
        </h2>
        <p className="muted" style={{margin: '3px 0 0', fontSize: '12.5px'}}>
          Gira num único local o acesso aos <strong>7 módulos</strong> (Transportes, Tarefas, Stocks, Requisições, Expediente, Património e Suporte), os <strong>perfis de conta</strong> (ex.: Gestor de frota, Gestor de Stocks) e as <strong>competências de RH e aprovações</strong>.
        </p>
      </div>

      {error && <div style={{marginBottom: 12}}><InlineAlert tone="error" message={error}/></div>}
      {message && <div style={{marginBottom: 12}}><InlineAlert tone="success" message={message}/></div>}

      <div style={{marginBottom: 14}}>
        <UnderlineTabs<'modules' | 'processes'>
          ariaLabel="Categorias de permissões"
          activeKey={subTab}
          onChange={setSubTab}
          items={[
            {key: 'modules', label: 'Módulos e Perfis da Conta', icon: <Layers size={15}/>, count: activeUsers.length},
            {key: 'processes', label: 'Competências de RH e Aprovações', icon: <ShieldCheck size={15}/>, count: meta?.grants.length ?? 0},
          ]}
        />
      </div>

      {/* ── SUB-SEPARADOR A: Módulos e Perfis da Conta ── */}
      {subTab === 'modules' && (
        <div>
          <div style={{display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginBottom: 14}}>
            <input
              type="search"
              value={userSearch}
              onChange={e => setUserSearch(e.target.value)}
              placeholder="Pesquisar utilizador, e-mail ou departamento…"
              style={{height: '38px', padding: '0 12px', flex: '1 1 280px', maxWidth: '400px', boxSizing: 'border-box'}}
            />
          </div>

          {activeUsers.length > 0 ? (
            <div className="table-scroll-responsive">
              <table className="data-table data-table-compact">
                <thead>
                  <tr>
                    <th>Utilizador</th>
                    <th>Perfis da conta</th>
                    <th>Módulos autorizados</th>
                    <th>Stocks / Tarefas</th>
                    <th className="action-col sticky-actions">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {activeUsers.map(u => {
                    const isCouncil = councilUserIds.has(u.id);
                    return (
                      <tr key={u.id}>
                        <td>
                          <div style={{display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap'}}>
                            <strong>{u.name}</strong>
                            {isCouncil && (
                              <span
                                className="hr-doc-badge"
                                style={{background: '#E6F2FA', color: '#123E55', fontSize: 10.5}}
                                title="Membro do Conselho Diretivo"
                              >
                                <Crown size={11}/> Conselho
                              </span>
                            )}
                          </div>
                          <small className="muted" style={{display: 'block'}}>{u.department || u.email}</small>
                        </td>
                        <td style={{whiteSpace: 'normal', maxWidth: 200}}>
                          <div style={{display: 'flex', flexWrap: 'wrap', gap: 4}}>
                            {(u.roles || []).map(r => (
                              <span key={r} className={`hr-doc-badge ${r === 'admin' ? 'is-expired' : r === 'manager' ? 'is-expiring' : 'is-missing'}`} style={{fontSize: 11}}>
                                {roleNames[r] || r}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td style={{whiteSpace: 'normal', maxWidth: 320}}>
                          <div style={{display: 'flex', flexWrap: 'wrap', gap: 4}}>
                            {(u.modules || []).length === allModules.length ? (
                              <span className="hr-doc-badge is-valid" style={{fontSize: 11}}>Todos os 7 módulos</span>
                            ) : (
                              (u.modules || []).map(m => (
                                <span key={m} className="hr-doc-badge" style={{background: '#EEF2F6', color: '#123E55', fontSize: 11}}>
                                  {shortModuleNames[m] || m}
                                </span>
                              ))
                            )}
                          </div>
                        </td>
                        <td style={{whiteSpace: 'normal', fontSize: 12, color: '#334155'}}>
                          {u.modules?.includes('stocks') && <div>Stocks: <strong>{stockRoleNames[u.roles?.includes('admin') ? 'manager' : (u.stock_role || 'viewer')]}</strong></div>}
                          {u.modules?.includes('tasks') && <div>Tarefas: <strong>{taskProfileNames[u.task_profile || (u.task_board ? 'board' : 'collaborator')]}</strong></div>}
                          {!u.modules?.includes('stocks') && !u.modules?.includes('tasks') && <span className="muted">—</span>}
                        </td>
                        <td className="action-col sticky-actions">
                          <button type="button" className="text-button" onClick={() => openEditUser(u)}>
                            <Pencil size={14}/> Editar acessos
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title="Sem utilizadores encontrados" text="Ajuste a pesquisa para encontrar o colaborador."/>
          )}
        </div>
      )}

      {/* ── SUB-SEPARADOR B: Competências de RH e Aprovações (process_grants) ── */}
      {subTab === 'processes' && (
        <div>
          <div style={{display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 14}}>
            <div style={{display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, flex: '1 1 420px'}}>
              <input
                type="search"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Pesquisar utilizador ou perfil…"
                style={{height: '38px', padding: '0 12px', flex: '1 1 240px', maxWidth: '340px', boxSizing: 'border-box'}}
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
            <button
              type="button"
              className="button primary"
              style={{padding: '9px 14px', fontSize: '12.5px', whiteSpace: 'nowrap', flexShrink: 0}}
              onClick={() => { setError(''); setMessage(''); setCreateOpen(true); }}
            >
              <Plus size={15}/> Atribuir competência
            </button>
          </div>

          {loading && !meta ? (
            <p role="status" className="muted">A carregar competências…</p>
          ) : filteredGrants.length > 0 ? (
            <div className="table-scroll-responsive">
              <table className="data-table data-table-compact">
                <thead>
                  <tr>
                    <th>Utilizador</th>
                    <th>Competência</th>
                    <th>Âmbito (Departamento)</th>
                    <th>Tipo de processo</th>
                    <th>Justificação</th>
                    <th className="action-col sticky-actions">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredGrants.map(g => (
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
                        <button type="button" className="text-button danger" disabled={busy} onClick={() => setRemoving(g)}>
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
              title="Sem competências atribuídas"
              text="Clique em «Atribuir competência» para conceder acesso a RH (DGRH), aprovações, protocolo ou Conselho Diretivo."
            />
          )}
        </div>
      )}

      {/* Modal: Editar Módulos e Perfis da Conta */}
      {editingUser && (
        <BaseFormModal
          formId="edit-user-access-form"
          size="lg"
          title={`Acessos de ${editingUser.name}`}
          subtitle={`${editingUser.email} · ${editingUser.department || 'Sem departamento'}`}
          module="Central de Permissões"
          busy={busy}
          error={error || undefined}
          submitLabel="Guardar acessos"
          onClose={() => setEditingUser(null)}
          onSubmit={saveUserAccess}
        >
          <div className="full" style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, padding: '10px 12px', background: '#E6F2FA', border: '1px solid #C5DDF0', borderRadius: 8}}>
            <div style={{fontSize: 12.5, color: '#123E55'}}>
              <strong>Atalho Conselho Diretivo:</strong> ativa automaticamente todos os 7 módulos (sem atribuir <em>Administrador</em> nem acesso clínico).
            </div>
            <button type="button" className="button secondary" style={{padding: '6px 12px', fontSize: 12}} onClick={applyCouncilPreset}>
              <Crown size={14}/> Ativar todos os 7 módulos
            </button>
          </div>

          <fieldset className="full" style={{border: '1px solid #D5DFE8', borderRadius: 8, padding: '12px 14px', margin: 0}}>
            <legend style={{fontWeight: 700, fontSize: 13, color: '#123E55', padding: '0 6px'}}>Módulos autorizados</legend>
            <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '8px 14px'}}>
              {allModules.map(m => (
                <label key={m} style={{display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 8, fontWeight: 500, cursor: 'pointer', margin: 0}}>
                  <input
                    type="checkbox"
                    checked={editModules.includes(m)}
                    onChange={() => toggleModule(m)}
                    style={{width: 16, height: 16}}
                  />
                  <span>{moduleNames[m]}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="full" style={{border: '1px solid #D5DFE8', borderRadius: 8, padding: '12px 14px', margin: 0}}>
            <legend style={{fontWeight: 700, fontSize: 13, color: '#123E55', padding: '0 6px'}}>Perfis globais da conta</legend>
            <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '8px 14px'}}>
              {allRoles.map(r => (
                <label key={r} style={{display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 8, fontWeight: 500, cursor: 'pointer', margin: 0}}>
                  <input
                    type="checkbox"
                    checked={editRoles.includes(r)}
                    onChange={() => toggleRole(r)}
                    style={{width: 16, height: 16}}
                  />
                  <span>{roleNames[r]}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <label>
            Perfil em Gestão de Stocks
            <select value={editStockRole} onChange={e => setEditStockRole(e.target.value as StockRole)}>
              {Object.entries(stockRoleNames).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
          </label>
          <label>
            Perfil em Gestão de Tarefas
            <select value={editTaskProfile} onChange={e => setEditTaskProfile(e.target.value as TaskProfile)}>
              {Object.entries(taskProfileNames).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
          </label>
          <label className="full">
            Perfil em Integrações externas
            <select value={editIntegrationRole} onChange={e => setEditIntegrationRole(e.target.value as 'user' | 'viewer' | 'it_admin')}>
              {Object.entries(integrationRoleNames).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
          </label>
        </BaseFormModal>
      )}

      {/* Modal: Atribuir competência de RH / Processo */}
      {createOpen && meta && (
        <BaseFormModal
          formId="new-permission-grant-form"
          size="md"
          title="Atribuir competência de processo"
          subtitle="Ao atribuir Conselho Diretivo, todos os 7 módulos são ativados automaticamente"
          module="Central de Permissões"
          busy={busy}
          error={error || undefined}
          submitLabel="Guardar competência"
          onClose={() => setCreateOpen(false)}
          onSubmit={async e => {
            e.preventDefault();
            const f = e.currentTarget;
            setBusy(true);
            setError('');
            setMessage('');
            try {
              const res = await api<{message?: string}>('/api/processes/grants', {
                user_id: Number(field(f, 'user_id')),
                role: field(f, 'role'),
                department_id: Number(field(f, 'department_id')) || null,
                type_id: Number(field(f, 'type_id')) || null,
                justification: field(f, 'justification'),
                expires_at: null,
              }, 'POST');
              setCreateOpen(false);
              setMessage(res.message || 'Competência atribuída com sucesso.');
              await onRefresh();
              await load();
            } catch (err) {
              setError((err as Error).message || 'Não foi possível atribuir a competência.');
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
            Competência / Função *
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
              placeholder="Ex.: Atribuição de gestão de RH, Gestor de serviço ou membro do Conselho Diretivo."
            />
          </label>
        </BaseFormModal>
      )}

      {removing && (
        <ConfirmDialog
          title="Remover competência"
          description={`Tem a certeza de que pretende remover a competência «${processRoles[removing.role] || removing.role}» de ${removing.user}?`}
          consequence="O utilizador deixará imediatamente de poder executar as ações associadas a esta competência."
          confirmLabel="Remover competência"
          danger
          busy={busy}
          onConfirm={handleRemoveGrant}
          onCancel={() => setRemoving(null)}
        />
      )}
    </section>
  );
}
