import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  Activity,
  ArrowLeftRight,
  Bell,
  Building2,
  CircleUserRound,
  ClipboardCheck,
  FileText,
  FlaskConical,
  Globe2,
  Home,
  Inbox,
  Landmark,
  Megaphone,
  Microscope,
  Search,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {State} from '../../../packages/shared/index.js';
import {type WorkspaceCode} from '../../../packages/shared/institutional.js';

interface TileTone {
  bg: string;
  fg: string;
  border: string;
}

const sectionTones: Record<'work' | 'organs' | 'services' | 'admin' | 'alert', TileTone> = {
  work: {bg: '#ebf3fa', fg: '#0e5a8a', border: '#d8e6f3'},
  organs: {bg: '#eef3f7', fg: '#2b4f6e', border: '#dae4ed'},
  services: {bg: '#eaf4f4', fg: '#0f5c63', border: '#d2e7e7'},
  admin: {bg: '#f1f4f8', fg: '#334155', border: '#dde4ec'},
  alert: {bg: '#fef5e7', fg: '#a16207', border: '#f5dfb8'},
};

interface LauncherTile {
  key: string;
  page: string;
  label: string;
  icon: React.ReactNode;
  tone: TileTone;
  keywords?: string;
}

interface LauncherGroup {
  id: string;
  title: string;
  items: LauncherTile[];
}

const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const iconProps = {size: 24, strokeWidth: 1.5};

const organCodes: WorkspaceCode[] = ['conselho', 'secretariado', 'cooperacao'];
const serviceCodes: WorkspaceCode[] = ['investigacao', 'promocao', 'vigilancia', 'laboratorios', 'saf'];

const areaMeta: Partial<Record<WorkspaceCode, {label: string; icon: React.ReactNode; keywords: string}>> = {
  conselho: {
    label: 'Conselho Diretivo',
    icon: <Landmark {...iconProps}/>,
    keywords: 'direcao executivo deliberacoes conselho consultivo conselho cientifico fiscal unico indicadores',
  },
  secretariado: {
    label: 'GSA · Secretariado',
    icon: <FileText {...iconProps}/>,
    keywords: 'gabinete secretariado assessoria juridica presidencia despachos expediente oficios correspondencia protocolo',
  },
  cooperacao: {
    label: 'GCDI · Cooperação',
    icon: <Globe2 {...iconProps}/>,
    keywords: 'gabinete cooperacao desenvolvimento institucional parceiros acordos projetos',
  },
  investigacao: {
    label: 'SICIF · Investigação',
    icon: <Microscope {...iconProps}/>,
    keywords: 'ciencia inovacao formacao capacitacao fetp projetos insp monitor',
  },
  promocao: {
    label: 'SPSCR · Promoção',
    icon: <Megaphone {...iconProps}/>,
    keywords: 'governanca literacia promocao saude prevencao comunicacao risco materiais iec',
  },
  vigilancia: {
    label: 'SVS · Vigilância',
    icon: <Activity {...iconProps}/>,
    keywords: 'vigilancia determinantes coesp emergencias residuos hospitalares seguranca ambiental observatorio ons',
  },
  laboratorios: {
    label: 'SLSP · Laboratórios',
    icon: <FlaskConical {...iconProps}/>,
    keywords: 'entomologia agua alimentos virologia parasitologia microbiologia sequenciacao genomica bioinformatica',
  },
  saf: {
    label: 'SAF · Adm. e Finanças',
    icon: <Building2 {...iconProps}/>,
    keywords: 'dgrh recursos humanos ferias ausencias estrutura vinculos safgp dgafp transportes stocks requisicoes patrimonio tarefas suporte tic',
  },
};

export function AppLauncher({
  open,
  onClose,
  data,
  navigate,
  activePage,
}: {
  open: boolean;
  onClose: () => void;
  data: State;
  navigate: (page: string) => void;
  activePage: string;
}) {
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const frame = requestAnimationFrame(() => searchRef.current?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  const groups = useMemo<LauncherGroup[]>(() => {
    const user = data.user;
    if (!user) return [];
    const admin = user.roles.includes('admin');
    const manager = user.roles.includes('manager');
    const auditor = user.roles.includes('auditor');
    const allowedCodes = new Set((data.institutional_workspaces || []).map(w => w.code));

    const myWork: LauncherTile[] = [
      {key: 'portal', page: 'portal', label: 'Início', icon: <Home {...iconProps}/>, tone: sectionTones.work, keywords: 'home portal inicio'},
      {key: 'mywork', page: 'mywork', label: 'Os meus pedidos', icon: <Inbox {...iconProps}/>, tone: sectionTones.work, keywords: 'self-service ferias ausencias requisicoes transportes suporte tic tarefas'},
      {key: 'notifications', page: 'notifications', label: 'Notificações', icon: <Bell {...iconProps}/>, tone: sectionTones.alert, keywords: 'alertas avisos'},
      {key: 'account', page: 'account', label: 'A minha conta', icon: <CircleUserRound {...iconProps}/>, tone: sectionTones.work, keywords: 'perfil palavra-passe mfa'},
      {key: 'delegations', page: 'delegations', label: 'Delegações', icon: <ArrowLeftRight {...iconProps}/>, tone: sectionTones.work, keywords: 'delegar substituicao'},
    ];

    const buildAreaTiles = (codes: WorkspaceCode[], tone: TileTone): LauncherTile[] =>
      codes
        .filter(code => allowedCodes.has(code))
        .map(code => {
          const meta = areaMeta[code]!;
          return {
            key: `area_${code}`,
            page: `area_${code}`,
            label: meta.label,
            icon: meta.icon,
            tone,
            keywords: meta.keywords,
          };
        });

    const organs = buildAreaTiles(organCodes, sectionTones.organs);
    const services = buildAreaTiles(serviceCodes, sectionTones.services);

    const adminItems: LauncherTile[] = [
      ...(admin ? [
        {key: 'admin', page: 'admin', label: 'Administração', icon: <Settings {...iconProps}/>, tone: sectionTones.admin, keywords: 'utilizadores contas configuracoes rbac sistema'},
        {key: 'audit', page: 'audit', label: 'Auditoria', icon: <ShieldCheck {...iconProps}/>, tone: sectionTones.admin, keywords: 'logs seguranca historico rastreabilidade'},
        {key: 'pilot', page: 'pilot', label: 'Piloto e feedback', icon: <ClipboardCheck {...iconProps}/>, tone: sectionTones.admin, keywords: 'cenarios testes feedback'},
      ] : [
        ...(auditor ? [{key: 'audit', page: 'audit', label: 'Auditoria', icon: <ShieldCheck {...iconProps}/>, tone: sectionTones.admin, keywords: 'logs seguranca'}] : []),
        ...(manager ? [{key: 'pilot', page: 'pilot', label: 'Piloto e feedback', icon: <ClipboardCheck {...iconProps}/>, tone: sectionTones.admin, keywords: 'cenarios testes'}] : []),
      ]),
    ];

    return [
      {id: 'work', title: 'O meu trabalho', items: myWork},
      {id: 'organs', title: 'Órgãos e Gabinetes', items: organs},
      {id: 'services', title: 'Serviços e Departamentos', items: services},
      {id: 'admin', title: 'Administração', items: adminItems},
    ].filter(g => g.items.length > 0);
  }, [data]);

  const normalizedQuery = normalize(query);
  const filteredGroups = useMemo(() => {
    if (!normalizedQuery) return groups;
    return groups
      .map(group => ({
        ...group,
        items: group.items.filter(item =>
          normalize(`${item.label} ${group.title} ${item.keywords || ''}`).includes(normalizedQuery),
        ),
      }))
      .filter(group => group.items.length > 0);
  }, [groups, normalizedQuery]);

  if (!open || !data.user) return null;

  const handleTileKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const keys = ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'];
    if (!keys.includes(e.key) || !gridRef.current) return;
    const buttons = Array.from(gridRef.current.querySelectorAll<HTMLButtonElement>('.ephem-tile'));
    const idx = buttons.indexOf(e.currentTarget);
    if (idx < 0) return;
    e.preventDefault();
    const cols = window.innerWidth >= 1200 ? 8 : window.innerWidth >= 768 ? 5 : 3;
    let next = idx;
    if (e.key === 'ArrowRight') next = Math.min(buttons.length - 1, idx + 1);
    if (e.key === 'ArrowLeft') next = Math.max(0, idx - 1);
    if (e.key === 'ArrowDown') next = Math.min(buttons.length - 1, idx + cols);
    if (e.key === 'ArrowUp') next = Math.max(0, idx - cols);
    buttons[next]?.focus();
  };

  const go = (page: string) => {
    onClose();
    navigate(page);
  };

  return (
    <div
      id="app-launcher-dialog"
      className="ephem-launcher"
      role="dialog"
      aria-modal="true"
      aria-label="Lançador de aplicações do INSP"
    >
      <div className="ephem-launcher-top">
        <div className="ephem-search-wrap">
          <Search size={18} strokeWidth={1.6} className="ephem-search-icon" aria-hidden="true"/>
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Pesquisar serviços, órgãos ou pedidos…"
            aria-label="Pesquisar aplicações e menus"
            className="ephem-search-input"
            onKeyDown={e => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                gridRef.current?.querySelector<HTMLButtonElement>('.ephem-tile')?.focus();
              } else if (e.key === 'Enter' && filteredGroups[0]?.items[0]) {
                e.preventDefault();
                go(filteredGroups[0].items[0].page);
              }
            }}
          />
          {query && (
            <button
              type="button"
              className="ephem-search-clear"
              aria-label="Limpar pesquisa"
              onClick={() => {
                setQuery('');
                searchRef.current?.focus();
              }}
            >
              <X size={15} strokeWidth={1.75}/>
            </button>
          )}
        </div>
        <button
          type="button"
          className="ephem-close-btn"
          aria-label="Fechar lançador"
          onClick={onClose}
        >
          <X size={18} strokeWidth={1.6}/>
          <span>Fechar</span>
        </button>
      </div>

      <div className="ephem-launcher-body" ref={gridRef}>
        {filteredGroups.length === 0 ? (
          <div className="ephem-empty">
            <p>Nenhum serviço ou menu encontrado para «{query}».</p>
          </div>
        ) : (
          filteredGroups.map(group => (
            <section key={group.id} className="ephem-group" aria-labelledby={`ephem-group-${group.id}`}>
              <h2 id={`ephem-group-${group.id}`} className="ephem-group-title">{group.title}</h2>
              <div className="ephem-grid">
                {group.items.map(item => (
                  <button
                    key={item.key}
                    type="button"
                    className={`ephem-tile ${activePage === item.page ? 'is-active' : ''}`}
                    onClick={() => go(item.page)}
                    onKeyDown={handleTileKeyDown}
                    aria-current={activePage === item.page ? 'page' : undefined}
                  >
                    <span
                      className="ephem-tile-icon"
                      style={{
                        backgroundColor: item.tone.bg,
                        color: item.tone.fg,
                        borderColor: item.tone.border,
                      }}
                      aria-hidden="true"
                    >
                      {item.icon}
                    </span>
                    <span className="ephem-tile-label">{item.label}</span>
                  </button>
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    </div>
  );
}
