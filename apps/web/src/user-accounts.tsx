import React, {useState} from 'react';
import {Plus, Search, X} from 'lucide-react';
import {accessProfileNames, moduleNames, modules, roleNames, type State} from '../../../packages/shared/index.js';
import {taskProfileNames} from '../../../packages/shared/tasks.js';
import {stockRoleNames} from '../../../packages/shared/stocks.js';
import {CollectionControls, Empty, paginateItems, type CollectionView} from './ui.js';
import type {Open} from './views.js';

const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt').trim();
const profileOptions = [...new Set([...Object.values(roleNames), ...Object.values(taskProfileNames), ...Object.values(stockRoleNames)])]
  .sort((a, b) => a.localeCompare(b, 'pt'));

export function UserAccounts({data, open}: {data: State; open: Open}) {
  const [search, setSearch] = useState('');
  const [department, setDepartment] = useState('');
  const [module, setModule] = useState('');
  const [profile, setProfile] = useState('');
  const [status, setStatus] = useState('');
  const [view, setView] = useState<CollectionView>('list');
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

  return <section className="panel users-panel" aria-label="Contas e perfis">
    <div className="section-heading">
      <div><h2>Contas e perfis</h2><p className="muted">Escolha os módulos de cada conta e as respetivas funções.</p></div>
      <button className="button primary" onClick={() => open({kind: 'user'})}><Plus size={16}/> Utilizador</button>
    </div>
    <div className="users-filters" role="search" aria-label="Filtrar utilizadores">
      <label className="users-search">Pesquisar utilizadores
        <span><Search size={18} aria-hidden="true"/><input type="search" placeholder="Nome ou e-mail" value={search} onChange={e => update(setSearch, e.target.value)}/></span>
      </label>
      <label>Serviço / unidade
        <select value={department} onChange={e => update(setDepartment, e.target.value)}>
          <option value="">Todos os serviços e unidades</option><option value="none">Sem serviço / unidade</option>
          {data.departments.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      <label>Módulo autorizado
        <select value={module} onChange={e => update(setModule, e.target.value)}>
          <option value="">Todos os módulos</option>{modules.map(item => <option key={item} value={item}>{moduleNames[item]}</option>)}
        </select>
      </label>
      <label>Perfil de acesso
        <select value={profile} onChange={e => update(setProfile, e.target.value)}>
          <option value="">Todos os perfis</option>{profileOptions.map(item => <option key={item} value={item}>{item}</option>)}
        </select>
      </label>
      <label>Estado da conta
        <select value={status} onChange={e => update(setStatus, e.target.value)}>
          <option value="">Todos os estados</option><option value="active">Ativa</option><option value="inactive">Desativada</option><option value="pending">Troca de palavra-passe pendente</option>
        </select>
      </label>
      <button type="button" className="button secondary users-clear" disabled={!hasFilters} onClick={clear}><X size={16}/> Limpar filtros</button>
    </div>
    <CollectionControls {...results} view={view} onViewChange={setView} showViewLabels
      onPageChange={setPage} onPageSizeChange={size => {setPageSize(size); setPage(1);}} label="utilizadores" singularLabel="utilizador"/>
    <div className="user-collection" data-view={view}>
      {results.items.map(user => <article className="user-row" key={user.id}>
        <div className="avatar" aria-hidden="true">{user.name[0]}</div>
        <div className="user-info">
          <strong>{user.name}</strong><small>{user.email}</small><small>{user.department || 'Sem serviço / unidade'}</small>
          <small className="user-modules">Módulos: {user.modules.map(item => moduleNames[item]).join(' · ')}</small>
          <small>{accessProfileNames(user).join(' · ')}</small>
          <div className="user-flags"><span className={`status ${user.active === false ? 'inactive' : 'active'}`}>{user.active === false ? 'Conta desativada' : 'Conta ativa'}</span>
            {user.must_change_password && <span className="status pending">Troca de palavra-passe pendente</span>}
          </div>
        </div>
        <div className="user-actions">
          <button className="text-button" onClick={() => open({kind: 'user', user})}>Editar</button>
          {user.id !== data.user?.id && <button className="text-button" disabled={user.active === false} title={user.active === false ? 'Ative a conta para definir uma palavra-passe temporária.' : undefined} onClick={() => open({kind: 'temporary-password', user})}>Palavra-passe temporária</button>}
          <button className="text-button danger" disabled={user.id === data.user?.id} title={user.id === data.user?.id ? 'Não pode eliminar a sua própria conta.' : undefined} onClick={() => open({kind: 'delete-user', user})}>Eliminar utilizador</button>
        </div>
      </article>)}
    </div>
    {!results.total && <Empty title={hasFilters ? 'Sem utilizadores para estes filtros' : 'Ainda sem utilizadores'} text={hasFilters ? 'Experimente outro nome, serviço, módulo ou perfil, ou limpe os filtros.' : 'Use Utilizador para criar uma conta.'}/>}
  </section>;
}
