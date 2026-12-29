import {workspaceCodes} from './institutional.js';

/**
 * Fonte única de verdade para todas as rotas SPA da plataforma SIGI-INSP.
 * Consumida por apps/api/src/server.ts (whitelist de fallback HTML) e apps/web/src/main.tsx.
 */
export const appPaths: Record<string, string> = {
  mywork: '/meu-trabalho',
  institutionaladmin: '/administracao/estrutura',
  pilot: '/piloto',
  ...Object.fromEntries(workspaceCodes.map(code => [`area_${code}`, `/areas/${code}`])),
  ...Object.fromEntries(workspaceCodes.map(code => [`activityplan_${code}`, `/areas/${code}/plano-atividades`])),
  sicifprojects: '/areas/investigacao/projetos',
  spscrmaterials: '/areas/promocao/materiais',
  incstrategic: '/areas/vigilancia/inc-estrategico',
  cminc: '/areas/vigilancia/cminc',
  patrimonio: '/patrimonio',
  suporte: '/suporte',
  portal: '/',
  stockdashboard: '/stocks',
  stockitems: '/stocks/materiais',
  stockinventory: '/stocks/inventario',
  stockmovements: '/stocks/movimentos',
  stocklocations: '/stocks/locais',
  procurementdashboard: '/requisicoes',
  processdashboard: '/processos',
  missions: '/processos/missoes',
  processleave: '/processos/ferias',
  processabsence: '/processos/ausencias',
  processhr: '/processos/rh',
  dashboard: '/transportes',
  taskdashboard: '/tarefas',
  taskall: '/tarefas/todas',
  taskmine: '/tarefas/minhas',
  taskoverdue: '/tarefas/atraso',
  taskdone: '/tarefas/executadas',
  taskreports: '/tarefas/relatorios',
  tasksettings: '/tarefas/configuracao',
  requests: '/pedidos',
  calendar: '/agenda',
  fleet: '/viaturas',
  drivers: '/motoristas',
  operations: '/operacoes',
  reports: '/relatorios',
  admin: '/administracao',
  audit: '/auditoria',
  mandatedemo: '/demo/mandatos',
  notifications: '/notificacoes',
  account: '/conta',
  delegations: '/delegacoes',
};

/**
 * Árvore de rotas hierárquica alinhada com o organograma oficial do INSP.
 * Todas as rotas abaixo resolvem diretamente para as respetivas páginas SPA
 * e coexistem com as rotas legadas em `appPaths` para compatibilidade total.
 */
export const hierarchicalPaths: Record<string, string> = {
  portal: '/',
  mywork: '/o-meu-trabalho',
  notifications: '/notificacoes',
  account: '/conta',
  delegations: '/delegacoes',

  // Órgãos e Gabinetes
  area_conselho: '/orgaos/conselho-diretivo',
  activityplan_consolidated: '/orgaos/conselho-diretivo/plano-atividades',
  area_consultivo: '/orgaos/conselho-consultivo',
  area_cientifico: '/orgaos/conselho-cientifico',
  area_fiscal: '/orgaos/fiscal-unico',
  area_secretariado: '/gabinetes/gsa',
  processdashboard: '/gabinetes/gsa/expediente',
  missions: '/gabinetes/gsa/missoes',
  area_cooperacao: '/gabinetes/gcdi',

  // Serviços Técnicos
  area_investigacao: '/sicif',
  sicifprojects: '/sicif/projetos',
  area_promocao: '/spscr',
  spscrmaterials: '/spscr/materiais',
  area_vigilancia: '/svs',
  area_observatorio: '/svs/ons',
  incstrategic: '/svs/inc-estrategico',
  cminc: '/svs/cminc',
  area_laboratorios: '/slsp',

  // SAF · Recursos Humanos (DGRH)
  area_saf: '/saf',
  processhr: '/saf/rh',
  processleave: '/saf/rh/ferias',
  processabsence: '/saf/rh/ausencias',
  institutionaladmin: '/saf/rh/estrutura',

  // SAF · Gestão Administrativa, Financeira e Patrimonial (SAFGP)
  dashboard: '/saf/safgp/transportes',
  requests: '/saf/safgp/transportes/pedidos',
  calendar: '/saf/safgp/transportes/agenda',
  fleet: '/saf/safgp/transportes/viaturas',
  drivers: '/saf/safgp/transportes/motoristas',
  operations: '/saf/safgp/transportes/operacoes',
  reports: '/saf/safgp/transportes/relatorios',
  stockdashboard: '/saf/safgp/stocks',
  stockitems: '/saf/safgp/stocks/materiais',
  stockinventory: '/saf/safgp/stocks/inventario',
  stockmovements: '/saf/safgp/stocks/movimentos',
  stocklocations: '/saf/safgp/stocks/locais',
  procurementdashboard: '/saf/safgp/requisicoes',
  patrimonio: '/saf/safgp/patrimonio',
  taskdashboard: '/saf/safgp/tarefas',
  taskall: '/saf/safgp/tarefas/todas',
  taskmine: '/saf/safgp/tarefas/minhas',
  taskoverdue: '/saf/safgp/tarefas/atraso',
  taskdone: '/saf/safgp/tarefas/executadas',
  taskreports: '/saf/safgp/tarefas/relatorios',
  tasksettings: '/saf/safgp/tarefas/configuracao',
  suporte: '/saf/safgp/suporte-tic',

  // Sistema e Governação (RBAC)
  admin: '/sistema/administracao',
  audit: '/sistema/auditoria',
  pilot: '/sistema/piloto',
};

export function resolvePageFromPath(pathname: string): string {
  return (
    Object.keys(hierarchicalPaths).find(p => hierarchicalPaths[p] === pathname) ||
    Object.keys(appPaths).find(p => appPaths[p] === pathname) ||
    'portal'
  );
}

export function allowedSpaRoutes(includeMandateDemo: boolean): Set<string> {
  const routes = new Set<string>([
    ...Object.values(appPaths),
    ...Object.values(hierarchicalPaths),
    '/entrar',
    '/recuperar',
  ]);
  if (!includeMandateDemo) routes.delete(appPaths.mandatedemo);
  return routes;
}
