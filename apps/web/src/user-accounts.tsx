import React, {useState} from 'react';
import {KeyRound, Plus, Search, X} from 'lucide-react';
import {accessProfileNames, moduleNames, modules, roleNames, type State} from '../../../packages/shared/index.js';
import {taskProfileNames} from '../../../packages/shared/tasks.js';
import {stockRoleNames} from '../../../packages/shared/stocks.js';
import {ActionIconButton, ActionRow, PaginationBar, ViewSwitcher, paginateItems, usePersistentView} from './ui.js';
import {EmptyState, FilterBar} from './page-layout.js';
import type {Open} from './views.js';

const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt').trim();
const profileOptions = [...new Set([...Object.values(roleNames), ...Object.values(taskProfileNames), ...Object.values(stockRoleNames)])]
  .sort((a, b) => a.localeCompare(b, 'pt'));

const shortDept = (name: string | null) =>
  name ? name.replace(/^Departamento de /i, 'Dep. ').replace(/^Serviço de /i, '') : '—';

export function UserAccounts({data, open}: {data: State; open: Open}) {
  const [search, setSearch] = useState('');
  const [department, setDepartment] = useState('');
  const [module, setModule] = useState('');
  const [profile, setProfile] = useState('');
  const [status, setStatus] = useState('');
  const [view, setView] = usePersistentView('insp-users-view', 'table');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);
  const term = normalize(search);
  const filtered = data.users.filter(user =>
    (!term || normalize(`${user.name} ${user.email}`).includes(term)) &&
    (!department || (department === 'none' ? user.department_id === null : user.department_id === Number(department))) &&
    (!module || user.modules.some(value => value === module)) &&
    (!profile || accessProfileNames(user).includes(profile)) &&
    (!status || (status === 'inactive' ? user.active === false : status === 'pending' ? user.must_change_password : user.active !== false))
  );
  const results = paginateItems(filtered, page, pageSize);
  const hasFilters = Boolean(search || department || module || profile || status);
  const clear = () => {setSearch(''); setDepartment(''); setModule(''); setProfile(''); setStatus(''); setPage(1);};
  const update = (setValue: (value: string) => void, value: string) => {setValue(value); setPage(1);};

  return (
    <section className="panel pl-compact-panel" aria-label="Contas e perfis">
      <div className="section-heading" style={{flexWrap: 'wrap', gap: '10px', marginBottom: '12px'}}>
        <div>
          <h2>Contas e perfis</h2>
          <p className="muted" style={{margin: '2px 0 0', fontSize: '13px'}}>Escolha os módulos de cada conta e as respetivas funções.</p>
        </div>
        <button className="button primary" style={{padding: '8px 14px', fontSize: '12.5px'}} onClick={() => open({kind: 'user'})}>
          <Plus size={16}/> Novo utilizador
        </button>
      </div>

      <FilterBar ariaLabel="Filtrar utilizadores">
        <label>Pesquisar utilizadores
          <div style={{position: 'relative', display: 'flex', alignItems: 'center'}}>
            <Search size={15} aria-hidden="true" style={{position: 'absolute', left: '10px', color: '#94a3b8', pointerEvents: 'none'}}/>
            <input type="search" style={{paddingLeft: '32px'}} placeholder="Nome ou e-mail" value={search} onChange={e => update(setSearch, e.target.value)}/>
          </div>
        </label>
        <label>Serviço / unidade
          <select value={department} onChange={e => update(setDepartment, e.target.value)}>
            <option value="">Todos os serviços</option>
            <option value="none">Sem serviço / unidade</option>
            {data.departments.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label>Módulo autorizado
          <select value={module} onChange={e => update(setModule, e.target.value)}>
            <option value="">Todos os módulos</option>
            {modules.map(item => <option key={item} value={item}>{moduleNames[item]}</option>)}
          </select>
        </label>
        <label>Perfil de acesso
          <select value={profile} onChange={e => update(setProfile, e.target.value)}>
            <option value="">Todos os perfis</option>
            {profileOptions.map(item => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
      </FilterBar>

      <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', marginBottom: '12px'}}>
        <div style={{display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap'}}>
          <div style={{display: 'inline-flex', alignItems: 'center', gap: '8px'}}>
            <label htmlFor="users-status-filter" className="muted" style={{fontSize: '12px', fontWeight: 600, margin: 0, display: 'inline', whiteSpace: 'nowrap'}}>Estado</label>
            <select id="users-status-filter" value={status} onChange={e => update(setStatus, e.target.value)} style={{height: '36px', minWidth: '170px', padding: '0 10px', fontSize: '12.5px'}}>
              <option value="">Todos os estados</option>
              <option value="active">Ativa</option>
              <option value="inactive">Desativada</option>
              <option value="pending">Troca de palavra-passe pendente</option>
            </select>
          </div>
          {hasFilters && (
            <button type="button" className="text-button" onClick={clear} style={{display: 'inline-flex', alignItems: 'center', gap: '4px'}}>
              <X size={14}/> Limpar filtros
            </button>
          )}
        </div>
        <div style={{display: 'flex', alignItems: 'center', gap: '10px'}}>
          <span className="muted" style={{fontSize: '12.5px', margin: 0}}>
            {results.total} {results.total === 1 ? 'utilizador' : 'utilizadores'}
          </span>
          <ViewSwitcher view={view} onChange={setView}/>
        </div>
      </div>

      {results.items.length ? (
        <>
          {view === 'cards' ? (
            <div className="listing-cards-grid">
              {results.items.map(user => {
                const isSelf = user.id === data.user?.id;
                const profiles = accessProfileNames(user);
                return (
                  <article className="listing-card institutional-card" key={user.id}>
                    <div className="listing-card-head" style={{alignItems: 'center'}}>
                      <div style={{display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0}}>
                        <div className="avatar" aria-hidden="true" style={{width: '32px', height: '32px', fontSize: '12.5px', flexShrink: 0}}>{user.name[0]}</div>
                        <div style={{minWidth: 0}}>
                          <strong style={{display: 'block', fontSize: '13.5px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}} title={user.name}>{user.name}</strong>
                          <small className="muted" style={{display: 'block', margin: 0, fontSize: '11.5px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}} title={user.email}>{user.email}</small>
                        </div>
                      </div>
                    </div>
                    <small className="listing-card-meta" title={user.department || undefined}>{shortDept(user.department)}</small>
                    <small className="listing-card-meta" style={{color: '#334155'}}>{user.modules.map(m => moduleNames[m]).join(' · ')}</small>
                    <small className="listing-card-meta">{profiles.join(' · ')}</small>
                    <div style={{display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '2px'}}>
                      <span className={`mywork-status ${user.active === false ? 'is-draft' : 'is-approved'}`}>
                        {user.active === false ? 'Desativada' : 'Ativa'}
                      </span>
                      {user.must_change_password && (
                        <span className="mywork-status" style={{background: '#fef3c7', color: '#92400e'}}>Troca pendente</span>
                      )}
                    </div>
                    <div className="card-action-footer" style={{marginTop: 'auto'}}>
                      <ActionRow>
                        <ActionIconButton variant="edit" label="Editar utilizador" onClick={() => open({kind: 'user', user})}/>
                        {!isSelf && (
                          <button
                            type="button"
                            className="action-icon-btn is-archive"
                            title={user.active === false ? 'Ative a conta para definir palavra-passe temporária.' : 'Palavra-passe temporária'}
                            aria-label="Palavra-passe temporária"
                            disabled={user.active === false}
                            onClick={() => open({kind: 'temporary-password', user})}
                          >
                            <KeyRound size={15} strokeWidth={1.5}/>
                          </button>
                        )}
                        <ActionIconButton
                          variant="delete"
                          label={isSelf ? 'Não pode eliminar a sua própria conta.' : 'Eliminar utilizador'}
                          disabled={isSelf}
                          onClick={() => open({kind: 'delete-user', user})}
                        />
                      </ActionRow>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="table-scroll-responsive">
              <table className="data-table data-table-compact" style={{tableLayout: 'fixed', width: '100%'}}>
                <colgroup>
                  <col style={{width: '24%'}}/>
                  <col style={{width: '18%'}}/>
                  <col style={{width: '22%'}}/>
                  <col style={{width: '15%'}}/>
                  <col style={{width: '11%'}}/>
                  <col style={{width: '10%'}}/>
                </colgroup>
                <thead>
                  <tr>
                    <th>Utilizador</th>
                    <th>Serviço / unidade</th>
                    <th>Módulos</th>
                    <th>Perfis</th>
                    <th>Estado</th>
                    <th className="action-col sticky-actions">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {results.items.map(user => {
                    const isSelf = user.id === data.user?.id;
                    const modText = user.modules.map(m => moduleNames[m]).join(', ');
                    const profText = accessProfileNames(user).join(' · ');
                    return (
                      <tr key={user.id}>
                        <td style={{whiteSpace: 'normal', verticalAlign: 'middle', overflow: 'hidden'}}>
                          <div style={{display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0}}>
                            <div className="avatar" aria-hidden="true" style={{width: '30px', height: '30px', fontSize: '12px', flexShrink: 0}}>{user.name[0]}</div>
                            <div style={{minWidth: 0}}>
                              <strong style={{display: 'block', lineHeight: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}} title={user.name}>{user.name}</strong>
                              <small className="muted" style={{display: 'block', margin: 0, fontSize: '11.5px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}} title={user.email}>{user.email}</small>
                            </div>
                          </div>
                        </td>
                        <td style={{whiteSpace: 'normal', fontSize: '12.5px', verticalAlign: 'middle'}} title={user.department || undefined}>
                          {shortDept(user.department)}
                        </td>
                        <td style={{whiteSpace: 'normal', fontSize: '12px', verticalAlign: 'middle'}} title={modText}>
                          <div className="table-clamp-2" style={{lineHeight: 1.35}}>{modText}</div>
                        </td>
                        <td style={{whiteSpace: 'normal', fontSize: '12px', verticalAlign: 'middle'}} title={profText}>
                          <div className="table-clamp-2" style={{lineHeight: 1.35, color: '#475569'}}>{profText}</div>
                        </td>
                        <td style={{whiteSpace: 'nowrap', verticalAlign: 'middle'}}>
                          <div style={{display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-start'}}>
                            <span className={`mywork-status ${user.active === false ? 'is-draft' : 'is-approved'}`}>
                              {user.active === false ? 'Desativada' : 'Ativa'}
                            </span>
                            {user.must_change_password && (
                              <span className="mywork-status" style={{background: '#fef3c7', color: '#92400e', fontSize: '10.5px', padding: '1px 6px'}}>
                                Troca pendente
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="action-col sticky-actions" style={{verticalAlign: 'middle'}}>
                          <ActionRow>
                            <ActionIconButton variant="edit" label="Editar utilizador" onClick={() => open({kind: 'user', user})}/>
                            {!isSelf && (
                              <button
                                type="button"
                                className="action-icon-btn is-archive"
                                title={user.active === false ? 'Ative a conta para definir palavra-passe temporária.' : 'Palavra-passe temporária'}
                                aria-label="Palavra-passe temporária"
                                disabled={user.active === false}
                                onClick={() => open({kind: 'temporary-password', user})}
                              >
                                <KeyRound size={15} strokeWidth={1.5}/>
                              </button>
                            )}
                            <ActionIconButton
                              variant="delete"
                              label={isSelf ? 'Não pode eliminar a sua própria conta.' : 'Eliminar utilizador'}
                              disabled={isSelf}
                              onClick={() => open({kind: 'delete-user', user})}
                            />
                          </ActionRow>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <PaginationBar
            page={results.page}
            pageCount={results.pageCount}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={size => {setPageSize(size); setPage(1);}}
            start={results.start}
            end={results.end}
            total={results.total}
            label="utilizadores"
            singularLabel="utilizador"
          />
        </>
      ) : (
        <EmptyState
          title={hasFilters ? 'Sem utilizadores para estes filtros' : 'Ainda sem utilizadores'}
          text={hasFilters ? 'Experimente outro nome, serviço, módulo ou perfil, ou limpe os filtros.' : 'Clique em "Novo utilizador" para criar uma conta.'}
        />
      )}
    </section>
  );
}
