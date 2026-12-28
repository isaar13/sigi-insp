import {workspaceCodes} from './institutional.js';

/**
 * Fonte única de verdade para todas as rotas SPA da plataforma SIGI-INSP.
 * Consumida tanto por apps/api/src/server.ts (whitelist de fallback HTML)
 * como por apps/web/src/main.tsx (navegação e histórico).
 */
export const appPaths: Record<string, string> = {
  mywork: '/meu-trabalho',
  institutionaladmin: '/administracao/estrutura',
  pilot: '/piloto',
  ...Object.fromEntries(workspaceCodes.map(code => [`area_${code}`, `/areas/${code}`])),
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

export function allowedSpaRoutes(includeMandateDemo: boolean): Set<string> {
  const routes = new Set<string>([
    ...Object.values(appPaths),
    '/entrar',
    '/recuperar',
  ]);
  if (!includeMandateDemo) routes.delete(appPaths.mandatedemo);
  return routes;
}
