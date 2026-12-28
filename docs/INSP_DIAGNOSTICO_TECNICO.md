# Diagnóstico técnico — 18/11/2026

## Fontes e método

Lidos os 17 capítulos, tabelas, critérios T01–T15 e anexos A–C da especificação DOCX v1 de 17/11/2026, os dois Markdown de referência e o pedido colado. O pedido autoriza evolução local incremental; as recomendações e propostas de competências dos documentos não são autorizações legais nem instruções para executar integrações. Foi inspecionada também a imagem do organograma incorporada no DOCX. Nenhuma fonte jurídica externa foi usada para atribuir competências.

## Arquitetura e dados existentes

Monólito modular Node.js/Fastify 5, React 19, TypeScript, Tailwind, PostgreSQL via `pg`, worker persistente. Sem ORM; SQL parametrizado. `packages/database/cli.ts` aplica migrações ordenadas numa transação, com advisory lock e `schema_migrations`. Existem 23 migrações anteriores. Há ainda Flask/SQLite em `app.py`, templates e frontend legado: não alterados.

| Domínio | Rotas / implementação | Persistência e estado observado |
|---|---|---|
| Autenticação | `/api/auth/*`, `security.ts` | users, user_roles, sessions, password_reset_tokens; scrypt, tokens hash, CSRF, origem, troca inicial obrigatória |
| Transportes | `/api/requests`, vehicles, drivers, maintenance, reports | requests, assignments, trip_logs, vehicle_blocks, documentos privados; exclusão de sobreposições PostgreSQL |
| Tarefas | `/api/tasks/*`, `/api/task-units*` | tasks, task_units, task_grants, comentários/eventos/anexos; hierarquia configurável e participantes |
| Stocks | `/api/stocks/*` | stock_items/categories/locations/movements, lotes, saldos; viewer/manager |
| Requisições | `/api/procurement/*` | procurement_requisitions/items/events/attachments/workflows/grants; rascunho, aprovação, execução, receção |
| Processos | `/api/processes/*` | processos, tipos, documentos, eventos, grants; férias/ausências e documentação médica com proteção própria |
| Património / TIC | `/api/integrations/*` | conetores Snipe-IT/osTicket já existentes; acesso por módulo e perfil, sem SSO comum |
| Administração | `/api/users*`, departments, settings; `/api/state` | gestão de contas, auditoria e notificações; permissões antigas preservadas |

As páginas `/transportes`, `/tarefas`, `/stocks`, `/requisicoes`, `/processos`, `/patrimonio`, `/suporte` e suas subrotas são servidas pela API como SPA. Reutilizáveis: autenticação, API cliente, formulários, componentes, cadastro `task_units`, notificações, audit, transações, migrações e fluxos existentes. Não se criam tabelas paralelas de requisições ou património.

## Validação inicial

`npm test`: **149 testes passaram, zero falhas**. A primeira tentativa foi bloqueada pelo socket local do tsx na sandbox; a repetição autorizada fora da sandbox passou. `npm run typecheck`: aprovado antes das alterações. Os testes de integração recusam TEST_DATABASE_URL cujo nome não termine em `_test`, mas truncam essa base: devem ser executados sequencialmente com o navegador. Não foi feito seed, restauro ou migração na base operacional. Existem `instance/` e configuração local: tratar como dados a preservar; não se leem segredos para este diagnóstico.

## Lacunas e riscos

1. Unidades já existem em Tarefas, mas faltam tipo, vigência e vínculos institucionais múltiplos. O departamento principal do utilizador não representa todas as suas funções.
2. A navegação era centrada no seletor de módulos, sem espaços por área.
3. Perfis de Tarefas, Stocks, Processos e Requisições têm políticas próprias. Não é seguro substituí-las por uma regra global sem migração e validação funcional.
4. Administradores antigos mantêm poderes amplos em partes da aplicação, nomeadamente Stocks, gestão e consulta de auditoria. Não está cumprido globalmente T11; não se retiram permissões silenciosamente nesta entrega.
5. O perfil board de Tarefas possui consulta global nesse módulo. Não será inferido do vínculo ao Conselho Diretivo.
6. Métricas de saúde, RH completo, ciência, cooperação, contratos e deliberações não têm requisitos suficientes para implementação operacional. Devem aparecer como capacidades por validar, sem dados fictícios.
7. Conetores existentes dependem da infraestrutura local e mantêm autenticação própria. Integrações clínicas e procedimentos legais não são implementados.
8. Há instruções de backup no README, mas não há evidência de restauro ensaiado nem aceitação institucional T12/T15.
9. Reorganizar pais das unidades pode ampliar escopos de chefias em Tarefas. A inicialização reutiliza unidades existentes sem as reparentear; divergências precisam de revisão explícita.

## Estratégia

Migração 024 aditiva; novo cadastro administrativo sobre `task_units`; seis áreas configuradas por ação explícita, sem atribuição automática de vínculos. APIs de áreas verificam vínculo, unidade ativa e vigência em cada leitura, inclusive via URL direta. Os serviços comuns mantêm as verificações existentes. Painéis começam com contagens pessoais limitadas à área. Expandir apenas depois de validar responsabilidades, classificação e alçadas com os donos funcionais.

## Evolução posterior ao diagnóstico

Na continuação foi identificado que as Requisições capturavam apenas o departamento principal da conta, insuficiente para pessoas com vários vínculos. A migração 025 e a validação de origem explícita resolvem essa ligação para novos pedidos, mantendo o modelo anterior para os antigos. Foi acrescentado ensaio de tramitação com intervenientes distintos. As lacunas de alçadas, delegações, política global de segregação, restauro operacional e aceitação formal mantêm-se.

## Revisão do estado atual — 18/11/2026

O `PORTAL-INSP.md` acumulava informação histórica, mas começava ainda pela primeira versão de três módulos. Foi acrescentada uma síntese atual que distingue módulos nativos, conetores, áreas institucionais e capacidades pendentes, mantendo o histórico anterior.

A instalação local já tinha seis áreas configuradas e dois vínculos institucionais; a análise não criou novos vínculos nem atribuições funcionais. A consulta administrativa mostrou zero funções de tramitação de Requisições atribuídas nesse momento. O cadastro não equivale a aprovação institucional de fluxos ou competências.

A principal lacuna técnica tratada nesta continuação era a ausência de vigência e preservação das atribuições revogadas em Requisições: a remoção eliminava a linha e as verificações só consideravam função/departamento. A migração 026 acrescenta metadados e versão, mantém atribuições anteriores e permite revogação fundamentada sem apagar o registo. Todas as consultas de autorização e novos destinatários de notificações passam a considerar a vigência.

Foi encontrada também uma incoerência no trabalho já presente de vínculos institucionais: a API passou a exigir motivo na revogação, mas a interface ainda enviava um pedido vazio. Completou-se o formulário e adaptaram-se os testes ao contrato atual, sem retirar a exigência de fundamento. A migração 027 foi ensaiada e aplicada localmente. As restantes alterações institucionais presentes no repositório, incluindo indicadores de Stocks/Processos/Transportes nos painéis, foram preservadas.

### Prioridades seguintes verificáveis

1. Rever o cadastro e os vínculos com responsáveis reais; validar a hierarquia sem ampliar silenciosamente escopos de chefias.
2. Validar as competências, alçadas e incompatibilidades antes de atribuir funções de tramitação. A validade técnica da atribuição não constitui delegação legal.
3. Executar o piloto SAF/Laboratórios com contas autorizadas e evidência do registo/histórico único; os ensaios automatizados não substituem aceitação real.
4. Estabelecer política de acesso a Stocks e conetores por local/unidade e migrar os poderes históricos com casos negativos próprios.
5. Definir requisitos operacionais e dados dos módulos específicos de Ciência, Cooperação, Observatório, contratos e RH completo antes de os apresentar como disponíveis.
6. Formalizar retenção de documentos, monitorização e recuperação; as cópias locais ensaiadas não comprovam continuidade num ambiente remoto de produção.

## Apoio à reconciliação e preparação do piloto

A primeira prioridade passa a contar com uma revisão administrativa em `Estrutura e vínculos`: retrato coerente de áreas, unidades e estados dos vínculos, usando os mesmos âmbitos da autorização. Apresenta pontos a verificar, hierarquia, departamentos, permissões de Tarefas diretamente atribuídas às unidades e tarefas abertas em que o administrador participa. Essas contagens não são uma análise completa do impacto de reparentear unidades. Não há correção automática nem novas atribuições. As pessoas são contadas uma vez por área e apenas com conta e vínculo vigentes, incluindo a disponibilidade da cadeia superior.

O roteiro `INSP_ROTEIRO_PILOTO.md` prepara cenários SAF/Laboratórios, referências de autorização e registo de resultados. Não representa execução ou aceite institucional. A validação da hierarquia, composição dos órgãos, alçadas e incompatibilidades continua dependente dos responsáveis reais.

## Verificação conjunta dos percursos — 19/11/2026

Foi resolvida a interferência entre cenários do navegador: a fixture comum repõe dados e catálogos antes de cada caso, e a preparação das integrações ocorre em `beforeEach`. Os catálogos são reconstruídos a partir das migrações num esquema auxiliar revertido. As duas referências antigas de interface encontradas na execução completa foram atualizadas após conferência do código e dos rastreios, mantendo as asserções funcionais. A execução final passou com **97 testes aprovados e zero falhas**. Não houve alteração dos módulos de negócio nem de dados operacionais nesta correção. Os limites e prioridades institucionais acima permanecem.
