# Relatório de implementação — 18/11/2026

## Resultado entregue

Diagnóstico, fundamentos da Fase 1 e primeira integração da Fase 2 implementados localmente. A aplicação existente evolui com cadastro orgânico comum, áreas de trabalho, vínculos múltiplos com vigência, autorização dos painéis no backend e navegação institucional. Não foram substituídos a stack, os módulos ou a base operacional.

### Alterações efetivas

- Migração 024 aditiva: tipo/vigência das unidades, espaços de trabalho e vínculos com fundamento, autoria, vigência e revogação.
- APIs de configuração, preparação idempotente das seis áreas, criação/edição de unidades, atribuição e revogação de vínculos.
- Reutilização de `task_units`, preservando IDs e pais existentes; Observatório como unidade sob Vigilância, Cooperação como gabinete e SAF com as duas subunidades descritas. Novos registos seguem o organograma; raízes antigas exigem reconciliação explícita.
- Acesso a áreas condicionado por vínculo e vigência, sem exceção universal para administrador ou Conselho. O Conselho exige vínculo direto e não herda os serviços subordinados; as restantes áreas abrangem subunidades até à fronteira de outra área.
- Navegação Início / O meu trabalho / Serviços institucionais / Áreas institucionais / Administração do sistema. Todas as rotas anteriores permanecem.
- Painéis pessoais das seis áreas, com serviços autorizados, contagens reais limitadas à área e lista explícita de capacidades específicas pendentes.
- Nenhuma atribuição automática de grants de aprovação, funções de gestão ou acesso clínico. Módulos transversais continuam únicos e aplicam as políticas existentes.

### Ficheiros desta entrega

| Grupo | Ficheiros |
|---|---|
| API nova | `apps/api/src/institutional-routes.ts` |
| Integração API | `apps/api/src/server.ts`, `apps/api/src/state.ts` |
| Modelo partilhado | `packages/shared/institutional.ts`, extensão de `packages/shared/index.ts` |
| Dados | `packages/database/migrations/024_institutional_workspaces.sql` |
| Interface | `apps/web/src/institutional.tsx`, `main.tsx`, `portal.tsx`, `portal.css` |
| Testes | seis novos casos em `tests/node/platform.test.ts`; `tests/browser/institutional.spec.ts` com duas resoluções |
| Documentação | seis documentos `docs/INSP_*.md` e secção institucional do `README.md` |

O repositório já tinha alterações locais, ficheiros preparados e ficheiros não rastreados. Foram preservados; o relatório identifica apenas o âmbito desta entrega. Não houve commit, limpeza do índice ou eliminação de trabalho anterior.

## Verificação da primeira entrega

Validação inicial: 149 testes de servidor aprovados e typecheck aprovado. A sandbox bloqueou inicialmente o socket local do tsx; os testes foram executados com a autorização nativa necessária, usando exclusivamente TEST_DATABASE_URL com sufixo `_test`.

Resultados finais:

| Verificação | Resultado |
|---|---|
| `npm test` | **155 aprovados, zero falhas** (149 anteriores + seis novos) |
| Seis casos institucionais, repetidos com filtro após o último ajuste de idempotência | **6 aprovados**, 112 casos do ficheiro omitidos pelo filtro |
| `npm run build` (inclui typecheck e compilação frontend/API/worker) | **Aprovado** |
| `portal-tasks.spec.ts` | **5 aprovados**: navegação em 375/768/1280 px e tarefa completa com histórico/anexos em 375/1280 px |
| `institutional.spec.ts`, execução final isolada | **2 aprovados**: preparação, vínculo, menu, painel, recarregamento e O meu trabalho em 375/1280 px |
| Verificação visual das duas capturas institucionais | Sem transbordo horizontal; identidade azul/branca e navegação móvel preservadas |
| `git diff --check` nos ficheiros alterados desta entrega | Aprovado |

Os primeiros ensaios do novo teste de navegador falharam por seletores de teste: título sem nível explícito e seleção de campos por label. Foram corrigidos para heading de nível 1 e combobox com nome acessível. Os dois percursos passaram na repetição final. Os sete cenários de navegador foram validados em execuções direcionadas; não foi executada toda a suíte de navegador.

Capturas locais: `artifacts/insp-area-laboratorios-375.png` e `artifacts/insp-area-laboratorios-1280.png`. Não houve erros JavaScript nos percursos aprovados nem alteração da base operacional.

## Limitações e trabalho pendente

| Prioridade | Trabalho necessário |
|---|---|
| P0 | Ensaio de backup/restauro numa cópia operacional; validar contagens e anexos; só depois aplicar migrações na instalação autorizada |
| P0 | Rever superior das unidades antigas e associações a departamentos, avaliar efeitos nos âmbitos de Tarefas e obter confirmação dos seis responsáveis |
| P0 | Matriz de competências efetivas, alçadas, segregação de funções, delegações temporárias e revisão de poderes históricos de admin/board |
| P0 | Piloto com utilizadores reais Laboratórios → chefia → SAF → decisor → execução/receção; o ensaio técnico automatizado está agora implementado |
| P1 | Política de acesso por unidade/local nos Stocks e conetores, com migração dos acessos atuais e testes negativos próprios |
| P1 | Documentos transversais classificados, pesquisa/exportação protegida e notificações interáreas unificadas |
| P1 | Projetos científicos, investigadores, protocolos, publicações, parceiros, acordos e compromissos: validar formulários, responsáveis e regras antes de implementar |
| P1 | Manutenção/calibração, contratos e RH completo, sem substituir sistemas oficiais ou duplicar património |
| P2 | Indicadores executivos auditáveis, fontes agregadas autorizadas, metas de desempenho/disponibilidade e monitorização |

As fases 2 e 3 receberam reutilização dos módulos existentes e os painéis iniciais; não estão integralmente concluídas. Não se declara conformidade integral com T01–T15. T11 depende da revisão de permissões antigas, T12 exige restauro comprovado e T15 exige aceitação institucional. Não foi criada integração clínica, sistema contabilístico oficial, contratação pública integral, LIMS, processamento salarial ou SSO.

## Próxima etapa

Ensaiar a migração numa cópia restaurada, reconciliar o cadastro e executar o piloto com responsáveis SAF/Laboratórios, contas com funções validadas e evidências do percurso completo. A autorização de entrada em produção é uma decisão posterior à validação operacional.

## Continuação — origem institucional das Requisições

A requisição pode agora ser criada em nome de uma unidade com vínculo próprio vigente, em vez de depender exclusivamente do departamento principal da conta. O servidor valida o vínculo e toda a ascendência, captura o departamento de encaminhamento e guarda o nome de origem. A origem pode ser corrigida no rascunho, mas fica preservada após a primeira submissão, incluindo nas devoluções. O fluxo e os grants existentes continuam a determinar consulta, validação, decisão, execução e receção.

Os indicadores pessoais das áreas usam a origem explícita quando existe; nos pedidos anteriores mantêm a associação pelo departamento registado. A pesquisa, a ficha de detalhe e o PDF mostram a origem. Uma renomeação posterior do cadastro não reescreve a designação registada no pedido. O histórico regista criação, correção de origem e submissões. A revogação do vínculo impede novas gravações ou reenvios nessa origem, preservando a consulta do histórico próprio.

Ficheiros novos: `packages/database/migrations/025_procurement_origin_unit.sql`, `apps/api/src/institutional-access.ts`, `tests/browser/institutional-procurement.spec.ts`. Ficheiros estendidos: `tests/browser/zz-administrative.spec.ts` (atualização do teste antigo), rotas institucionais e de Requisições; modelos partilhados institucionais e de Requisições; formulários de Requisições; rótulo do painel institucional; testes de servidor; README e documentação INSP.

A migração 025 acrescenta duas colunas, um CHECK e um índice na tabela existente. Não infere origens antigas, não duplica pedidos, não muda grants e não foi aplicada na base operacional. Nenhum serviço, licença ou dependência foi adicionado.

O ensaio interáreas usa requisitante do Laboratório, chefia, SAF, autoridade, executor e rececionista distintos. Verifica o mesmo código e registo em todas as etapas, referências obrigatórias, histórico por ator, negações a administrador sem grant e chefia de outro departamento, e notificações sem o título do pedido. Não significa que as alçadas reais tenham sido aprovadas nem que exista uma política geral que proíba acumular papéis; essa configuração institucional permanece pendente.

Validação desta continuação:

| Comando / âmbito | Resultado |
|---|---|
| `npm test` | **159 aprovados, zero falhas** (155 anteriores + quatro novos casos de origem/fluxo) |
| Cinco casos focados de origem e indicadores | **5 aprovados** |
| Caso focado adicional após proteger o departamento dos pedidos antigos | **1 aprovado**; verifica também edição/devolução com campo omitido |
| `npm run build` | **Aprovado**, incluindo typecheck e compilação |
| Novos percursos `institutional-procurement.spec.ts` | **2 aprovados**, 375/1280 px: seleção de origem, gravação, submissão, devolução, origem bloqueada, correção e reenvio no mesmo código |
| Regressão `institutional.spec.ts` | **2 aprovados**, 375/1280 px |
| Administração integrada de `zz-administrative.spec.ts`, repetida após atualizar o teste | **3 aprovados**, 375/768/1280 px: protocolo, férias, privacidade e requisição sem origem explícita |
| `git diff --check` nos ficheiros alterados | Aprovado |

Foram validados sete percursos de navegador em execuções direcionadas, sem erros JavaScript nem transbordo horizontal nos cenários verificados. A execução inicial dos três casos antigos de administração integrada falhou porque o teste ainda procurava o formulário antigo de férias (título, tipo selecionável e campos antigos). Atualizou-se apenas esse passo em `tests/browser/zz-administrative.spec.ts` para o formulário já existente, mantendo verificações do tipo guardado, dos três dias calculados e da submissão. Os três casos passaram na repetição; a implementação de férias não foi alterada.

Capturas: `artifacts/requisicao-origem-375.png` e `artifacts/requisicao-origem-1280.png`. A suíte inteira de navegador não foi executada. A base operacional permanece inalterada; backup/restauro e piloto com competências validadas continuam pendentes.

## Correção local do erro 500 em `/api/state` — 18/11/2026

O código novo estava ativo em `127.0.0.1:8001`, mas a base local `insp_dev` em `127.0.0.1:55432` mantinha apenas as migrações até 023. Faltavam os campos institucionais de `task_units` e as colunas de origem das Requisições. A consulta autenticada dos espaços institucionais falhava por esquema desatualizado. A resposta sem sessão e `/health` podiam continuar a devolver 200, pelo que não eram suficientes para validar a recuperação.

Nesta correção, em resposta ao pedido de reparar o funcionamento local, foram aplicadas **024 e 025 na base local**. Antes da aplicação, criou-se backup PostgreSQL em formato custom e restaurou-se esse backup numa base temporária exclusiva. As migrações passaram no ensaio. Depois foram aplicadas à base local numa transação, comparando contagens e checksums das colunas anteriores antes/depois: **48 tabelas e 3492 linhas preservadas**. A base temporária criada pelo procedimento foi removida; o backup foi conservado.

Backup: `instance/backups/estrutura-institucional-2026-11-18T11-35-45-566Z/insp_dev.dump`. Evidência de verificação: `verification.json` na mesma pasta protegida e ignorada pelo Git. O procedimento `scripts/atualizar-estrutura-institucional-local.mjs` recusa outros destinos e outras migrações; não executa seed, não repõe dados nem muda palavras-passe.

Acrescentou-se `scripts/check-database-migrations.mjs` a `predev` e `prestart`: o arranque verifica migrações pendentes e mostra instrução concreta antes de iniciar a API. Não aplica migrações automaticamente. O controlo de migrações foi verificado com a base atualizada e uma migração pendente simulada apenas em ficheiros temporários.

Verificação real após correção: **`GET /api/state` autenticado respondeu 200**, o portal autenticado abriu no Chromium sem erros JavaScript e as duas migrações ficaram registadas. A sessão técnica temporária usada na verificação foi removida no final; contas, palavras-passe e sessões anteriores foram preservadas. Não houve implantação nem acesso a uma base remota de produção.

## Continuação — consolidação da migração 026 — 18/11/2026

A migração 026 já estava criada no repositório e passou a constar no cadastro aplicado da base local. Foram confirmadas na base `insp_dev` as três migrações institucionais 024–026 e os campos de vigência, autoria e revogação de `procurement_grants`.

As atribuições existentes foram preservadas sem preenchimento retroativo de fundamento ou autor. A função ativa passou a ser calculada por ausência de revogação e por vigência inclusiva. Alterações dependem da versão da atribuição e revogações exigem motivo, preservando o registo anterior e o posterior na auditoria.

Foram acrescentados dois testes unitários dos contratos de atribuição, vigência e revogação. Validação de linha de base: `npm run build` aprovado e `npm test` com **165 testes aprovados, zero falhas**. Esta continuação não altera dados reais, não cria competências ou alçadas, não executa restauração em produção e não declara aceite institucional.

## Continuação — indicadores transversais das áreas — 18/11/2026

Os painéis das seis áreas passaram a mostrar contagens reais de Stocks e Processos quando o utilizador tem os respetivos módulos. As consultas mantêm o vínculo institucional vigente e limitam os indicadores ao âmbito da área: lotes com saldo associados a locais por departamento e processos abertos próprios ou autorizados por grants vigentes.

Os testes institucionais focados confirmaram os novos campos sem ampliar acessos: utilizadores sem vínculo continuam fora da área e utilizadores sem módulos não recebem contagens. Esta extensão não cria funções, alçadas, delegações ou competências institucionais novas.

## Continuação — acesso pessoal de Stocks — 18/11/2026

A página «O meu trabalho» passou a incluir Stocks quando o utilizador possui o módulo autorizado. A alteração é apenas de navegação pessoal e não concede perfil gestor, não amplia a consulta de locais nem altera os movimentos existentes.

## Continuação — indicador de Transportes nas áreas — 18/11/2026

Os painéis institucionais passaram a contar pedidos de transporte próprios ainda abertos, associados ao departamento da área. O indicador respeita o módulo Transportes e o vínculo à área; não concede acesso aos pedidos de outros utilizadores nem altera aprovação, atribuição ou gestão da frota.

## Vinculação local do administrador ao Conselho — 18/11/2026

Na base local `insp_dev`, a conta `admin@insp.test` foi vinculada ao Conselho Diretivo sem fim de vigência. O vínculo ficou registado em `institutional_memberships` e acompanhado por auditoria.

O comando `npm run institutional:board-admin` repete a vinculação de forma idempotente. Os scripts `predev` e `prestart` aplicam a vinculação apenas à base local Linux `127.0.0.1:55432/insp_dev`; não afetam bases remotas, Docker ou ambientes de teste.

## Revisão do estado atual e conclusão dos acessos — 18/11/2026

Foi revista a aplicação existente, a documentação de requisitos e a evolução registada neste relatório. `PORTAL-INSP.md` passou a apresentar primeiro o estado atual dos módulos, integrações, estrutura institucional e limites; a descrição da primeira versão foi preservada como histórico. O diagnóstico, a arquitetura, a matriz de permissões, os fluxos e o plano de migração foram atualizados. As áreas institucionais partilham os módulos existentes; os indicadores não constituem módulos científicos ou competências legais novas.

Concluiu-se a interface de funções de Requisições com fundamento obrigatório, período opcional, estados de vigência e histórico de revogação. A edição mantém utilizador, função e serviço; mudanças de competência exigem nova atribuição. A versão protege contra gravações concorrentes. A API aplica vigência e revogação às listas, detalhes, decisões, documentos e destinatários de novas notificações. Os registos antigos sem autor, data ou fundamento mantêm esses campos vazios, sem reconstrução fictícia do passado.

A migração 027 e o contrato de revogação fundamentada dos vínculos já estavam presentes na revisão. A interface ainda enviava um corpo vazio; completou-se o formulário com motivo obrigatório e apresentação desse motivo no histórico. Os testes existentes foram adaptados ao contrato e passaram a verificar motivo e autoria.

Ficheiros principais desta continuação: `026_procurement_grant_lifecycle.sql`, `packages/shared/procurement.ts`, `apps/api/src/procurement-routes.ts`, `apps/web/src/procurement-grants.tsx`, `apps/web/src/procurement.tsx`, `apps/web/src/procurement.css`, `apps/web/src/institutional.tsx`, `tests/node/platform.test.ts`, `tests/browser/procurement-grants.spec.ts`, `tests/browser/institutional.spec.ts` e `tests/browser/institutional-procurement.spec.ts`. O procedimento local foi estendido a 026/027.

As migrações locais foram ensaiadas em restauros de backups antes da aplicação. A 026 preservou as 50 tabelas e 3492 linhas verificadas, com backup em `instance/backups/estrutura-institucional-2026-11-18T11-42-54-401Z/`. A 027 preservou as 50 tabelas e 3523 linhas verificadas no momento posterior, com backup em `instance/backups/estrutura-institucional-2026-11-18T14-22-01-097Z/`. As contagens pertencem a instantes diferentes de utilização local. Não se atribuíram funções operacionais reais para testar esta continuação. A associação local do administrador ao Conselho, documentada acima, permanece uma configuração distinta.

| Verificação final | Resultado |
|---|---|
| `npm test` | **165 aprovados, zero falhas** |
| `npm run build` | **Aprovado**, incluindo TypeScript e compilação |
| Navegador: origem da requisição, estrutura/vínculos e funções de Requisições | **6 aprovados**, 375 e 1280 px, sem erros JavaScript nem transbordo horizontal nos cenários verificados |
| Controlo do esquema local | **Atualizado até 027**, sem migrações pendentes |
| API local autenticada | `/api/state` e `/api/institutional/configuration`: **200** |
| Portal local em Chromium | **Carregado, zero erros JavaScript** |
| `git diff --check` | **Aprovado** |

A API local na porta 8001 estava parada e foi iniciada diretamente a partir da compilação atualizada. A sessão técnica temporária de verificação foi removida no final. Os percursos de atribuição/revogação foram executados na base de testes. A suíte inteira de navegador não foi executada nesta revisão. Capturas dos novos percursos: `artifacts/requisicoes-vigencia-375.png` e `artifacts/requisicoes-vigencia-1280.png`.

Antes de uma implantação, rever eventuais vínculos históricos revogados sem autoria/motivo para compatibilidade com a 027. Após usar vigência ou revogação da 026, não repor um backend que ignore esses campos, pois poderia reativar acessos. Permanecem pendentes a reconciliação da estrutura e vínculos reais, a validação institucional de alçadas/delegações e acumulação de funções, o piloto SAF/Laboratórios e requisitos dos módulos específicos. Não houve implantação remota nem declaração de aceite institucional.

## Próximos passos — revisão administrativa e preparação do piloto — 18/11/2026

Foi implementado o apoio técnico à primeira prioridade: **Estrutura e vínculos → Revisão do cadastro e vínculos**. O administrador pode gerar e atualizar um retrato de áreas, unidades, hierarquia, departamentos e estados dos vínculos; filtrar por pessoa/unidade/responsabilidade e estado; consultar pontos para reconciliação; exportar uma revisão atual em JSON. O relatório mostra também permissões de Tarefas diretamente associadas a cada unidade e tarefas abertas em que o administrador participa para apoiar a avaliação antes de alterar a hierarquia, sem apresentar essas contagens como uma simulação completa dos acessos.

O endpoint `GET /api/institutional/review[?download=1]` exige administrador e reutiliza os âmbitos de autorização institucional. A transação é apenas de leitura e usa um retrato consistente. Conta pessoas distintas por área, excluindo vínculos programados, terminados, revogados ou suspensos e contas inativas/eliminadas; considera a disponibilidade dos ascendentes. Os pontos identificados incluem áreas sem membros vigentes, unidades sem departamento/área, unidades ativas indisponíveis e designações repetidas. Não são decisões jurídicas nem correções automáticas.

O roteiro `docs/INSP_ROTEIRO_PILOTO.md` prepara responsáveis a confirmar, referências de autorização, doze cenários SAF/Laboratórios e registo de execução/decisão. O piloto institucional continua **não executado e não aceite**. Não foram inventadas pessoas, competências, resultados ou autorizações.

Ficheiros novos: `apps/api/src/institutional-review.ts`, `apps/web/src/institutional-review.tsx`, `tests/browser/institutional-review.spec.ts` e o roteiro do piloto. Foram estendidos os contratos institucionais, rotas, administração institucional, testes de integração, `PORTAL-INSP.md`, README e documentação técnica. Não há nova migração ou dependência. Não foram alterados pais, departamentos, vínculos, funções ou contas reais nesta continuação.

Validação de servidor: três novos testes focados aprovados; suíte completa com **168 aprovados, zero falhas**; compilação com TypeScript aprovada. Os casos verificam negações 401/403 inclusive na exportação, ausência de escrita/auditoria na revisão, contagem sem duplicação, limites equivalentes aos painéis, vigências inclusivas, suspensão por ascendente/conta e revogação. A API local foi reiniciada graciosamente para carregar a compilação atualizada: `/api/state`, revisão e exportação autenticadas responderam **200**. A revisão carregou no Chromium sem erros JavaScript, usando sessão técnica temporária removida no final. O retrato local tinha seis áreas, 28 unidades, dois vínculos e 18 pontos para análise. Estes números descrevem esse instante, sem constituir validação do cadastro.

## Validação final — 18/11/2026

A última execução completa de servidor passou com **169 testes aprovados e zero falhas**. A compilação passou com typecheck, frontend, API e worker. `git diff --check` passou.

Os percursos institucionais de revisão foram repetidos em 375 px e 1280 px e passaram sem transbordo. Uma execução completa de 93 testes de navegador terminou com **72 aprovados e 21 falhados**. Os grupos falhados partilham contas, módulos e cadastros mutáveis no mesmo estado de teste; a execução completa não aplica reset entre todos os testes. Os percursos afetados foram repetidos isoladamente e passaram:

| Percurso isolado | Resultado |
|---|---|
| Portal e mudança de módulo | 5 aprovados |
| Stocks | 3 aprovados |
| Organização e hierarquia de Tarefas | 6 aprovados |

Os testes institucionais de revisão já tinham sido validados separadamente em 375 px e 1280 px. A repetição completa não demonstrou falhas de aplicação persistentes nos grupos isolados; a resolução do isolamento da base de testes permanece pendente antes de declarar a suíte inteira estável.

## Continuação — registos específicos das seis áreas — 18/11/2026

Os painéis das seis áreas passaram a suportar registos específicos por tipo: Conselho, SAF, Investigação, Laboratórios, Observatório e Cooperação. O modelo é extensível e reutiliza um único cadastro de registos, sem criar cópias independentes dos módulos transversais.

Cada registo possui tipo, título, descrição, estado, responsável, unidade, vigência inicial/final e metadados JSON. A interface permite criar, editar, filtrar e arquivar. O backend exige uma área acessível por vínculo em vigor e valida os tipos disponíveis em cada área.

A migração `028_institutional_area_records.sql` foi aplicada localmente após backup/restauro de ensaio. Foram preservadas 50 tabelas e 3546 linhas no ensaio e na aplicação local; a tabela ficou disponível na base `insp_dev` e a linha da migração foi registada. Não houve implantação remota.

Validação desta continuação:

| Verificação | Resultado |
|---|---|
| `npm run build` | Aprovado |
| `npm test` | 170 testes aprovados |
| Painel Laboratórios em navegador | 2 aprovados em 375 px e 1280 px |
| Base local | Migração 028 confirmada |
| `git diff --check` | Aprovado |

Os painéis também podem exportar os registos visíveis em CSV ou JSON. A exportação usa os mesmos filtros de tipo, estado e pesquisa da consulta, exige vínculo vigente na área e não altera nem arquiva dados.

Ainda não representam competências administrativas validadas nem fluxos oficiais dos órgãos específicos. Os tipos e campos podem ser ajustados após validação funcional.

## Continuação — pesquisa e indicadores dos registos específicos — 18/11/2026

Os painéis das áreas passaram a mostrar contagens de registos totais, ativos, programados e concluídos. A lista de registos pode ser filtrada por tipo, estado e texto no título ou descrição. Os filtros são aplicados no backend e não ampliam o acesso do utilizador.

Os rótulos dos filtros foram diferenciados dos campos de formulário para manter formulários e filtros acessíveis no telemóvel e no computador.

Validação desta continuação:

| Verificação | Resultado |
|---|---|
| `npm run build` | Aprovado |
| Teste Node focado dos registos | Aprovado |
| Pesquisa, filtros, criação, edição e arquivo | 2 aprovados em 375 px e 1280 px |
| `git diff --check` | Aprovado |

## Continuação — isolamento dos cenários de navegador — 19/11/2026

Foi conferido o estado existente na pasta renomeada `SIGI-INSP`: mantêm-se a revisão administrativa, a migração 028, os registos das áreas e a pesquisa/exportação já implementados. A pendência técnica escolhida foi a interferência entre cenários da suíte de navegador, documentada na execução anterior de 93 casos. Não se repetiu a implementação desses módulos.

Todos os cenários passaram a usar a fixture comum `tests/browser/fixtures.ts`, que repõe a base separada antes de cada teste. As cinco preparações de permissões das integrações passaram de `beforeAll` para `beforeEach`, depois da reposição. O processo é sequencial, exige um worker e verifica URL, ligação carregada e nome efetivo da base antes de operações de preparação. Destinos sem sufixo `_test` são recusados.

`tests/browser/database.ts` reconstrói os catálogos de Processos/Requisições a partir das migrações num esquema auxiliar dentro de uma transação sempre revertida. Assim, fluxos modificados por execuções anteriores não passam a ser o ponto inicial dos testes seguintes. A reposição restaura esses catálogos, sequências e dados fictícios; não aplica alterações à base operacional. O esquema e as migrações de negócio não foram alterados.

Os dois casos novos de regressão modificam o administrador e um fluxo através da API e verificam que cada cenário começa de novo com a conta e o catálogo originais. A sequência direcionada passou com **12 aprovados, zero falhas**, incluindo mudança de módulos, integrações, navegação e tarefas/anexos. A compilação do projeto e a verificação TypeScript dos novos auxiliares passaram. Seis destinos inválidos foram recusados e uma URL de testes com parâmetros foi aceite numa verificação sem ligação à base.

Não foi feita implantação remota, alteração de acessos reais ou execução dos scripts de alocação do Snipe-IT.

A primeira execução completa com isolamento terminou com **93 aprovados e quatro falhas em 97 cenários**. As quatro falhas correspondiam a duas referências de interface desatualizadas: a ligação `Visão geral` passou a `Transportes`, e o seletor `Tipo existente` passou a `Pedido existente` (três larguras). Confirmaram-se os nomes na interface e no código atual antes de atualizar os testes. Foram preservadas as verificações de antecedência/aprovação, reordenação e gravação das etapas. A repetição focada dos quatro casos passou. A execução final completa terminou com **97 aprovados, zero falhas**, em 7,6 minutos, com `status: passed` e lista de falhas vazia em `test-results/.last-run.json`.

Validação final desta continuação:

| Verificação | Resultado |
|---|---|
| Sequência inicial de isolamento, módulos, integrações e portal | 12 aprovados |
| Repetição dos quatro percursos com referências atualizadas | 4 aprovados |
| Suíte completa de navegador, sem repetições automáticas | **97 aprovados, zero falhas** |
| TypeScript dos auxiliares e novos cenários | Aprovado |
| Guardas de URL, sem ligação à base | Seis destinos inválidos recusados; URL de testes com parâmetros aceite |
| Esquemas auxiliares após a execução, consulta apenas de leitura | Zero esquemas persistentes |
| `git diff --check` | Aprovado |

A execução conjunta agora valida os mesmos percursos sem herdar modificações dos cenários anteriores. Continuam necessárias a validação institucional das competências, a reconciliação dos vínculos reais e a execução/aceitação do piloto; a aprovação técnica dos testes não substitui essas decisões.


## Continuação — atualização e preservação dos registos das áreas — 19/11/2026

A revisão da implementação existente identificou recarregamentos concorrentes dos registos: guardar executava uma consulta filtrada seguida de outra sem filtros, e arquivar não atualizava os indicadores. O carregamento dos indicadores e da lista foi separado; a lista depende dos filtros atuais e de uma revisão comum após alterações. Cada efeito ignora respostas após ser substituído. A instância do painel é reiniciada ao mudar de área, impedindo a reutilização do formulário e dos filtros da área anterior.

Os erros de gravação são apresentados junto ao painel sem desmontar o formulário. O formulário recebe a identidade do registo, para carregar corretamente os valores ao alternar a edição. A listagem distingue carregamento, falha e ausência de correspondências, e traduz os estados para português.

A gravação deixou de enviar metadados vazios quando o formulário não os edita. Responsável e unidade existentes continuam selecionados quando não aparecem no catálogo disponível; valores inalterados são omitidos do PATCH, preservando a referência sem tentar atribuí-la novamente. Novas atribuições continuam sujeitas às validações da API existente.

Verificações executadas nesta continuação:

- `npm run build`: aprovado, incluindo TypeScript e compilação da aplicação.
- TypeScript explícito do ficheiro de testes de registos: aprovado.
- `npm run test:e2e -- tests/browser/institutional-area-records.spec.ts tests/browser/institutional.spec.ts tests/browser/institutional-procurement.spec.ts tests/browser/institutional-review.spec.ts`: **11 aprovados, zero falhas**.
- `git diff --check`: aprovado.

Os testes de registos verificam criação/edição/arquivo em 375 e 1280 píxeis, conservação dos três filtros, atualização dos indicadores, respostas e falhas fora de ordem, mudança entre formulários, recuperação após erro e conservação de metadados/responsável/unidade fora das opções. A execução final inclui também navegação e revogação de vínculos, origem institucional das Requisições e revisão administrativa. A suíte completa de 97 testes registada na secção anterior corresponde à execução anterior; nesta continuação foram executados os 11 cenários relacionados com a alteração.

Ficheiros alterados: `apps/web/src/institutional.tsx`, `apps/web/src/main.tsx`, `tests/browser/institutional-area-records.spec.ts`, `PORTAL-INSP.md` e este relatório. Não há nova migração, alteração de permissões, operação sobre dados reais ou implantação remota.


## SP-12.06 — versão dos registos das áreas — 19/11/2026

Implementada a proteção contra sobrescrita entre edições e arquivos concorrentes. A migração 029 acrescenta uma versão inicial 1. PATCH e DELETE passam a exigir `expected_version`; uma transação curta com bloqueio da linha verifica a versão e se o registo já foi arquivado, antes de modificar dados ou gravar auditoria. Operações aceites incrementam a versão uma vez. O arquivo também conserva os valores posteriores na auditoria. Listagem/JSON e criação incluem a versão; clientes sem versão são recusados, sem compatibilidade que permita contornar a verificação.

A interface envia a versão lida, conserva o formulário num conflito e oferece recarregamento explícito. Substituir uma edição por guardar exige confirmação; cancelar essa confirmação conserva o texto. O recarregamento de um registo já arquivado encerra a edição sem reativar o registo. Os filtros continuam preservados.

A primeira suíte de servidor encontrou duas expectativas anteriores que omitiam os quatro indicadores de registos já existentes e uma asserção nova que esperava 401 para uma mutação anónima sem CSRF (o controlo existente devolve 403). As expectativas foram corrigidas sem retirar verificações de âmbito, dados ou auditoria. A repetição completa passou com **171 aprovados, zero falhas**. Os testes verificam versão inválida/ausente, duas edições simultâneas, edição/arquivo simultâneos, tentativas antigas sem alterações, âmbito e arquivo preservado.

Na primeira sequência de navegador, os 11 percursos existentes passaram e os dois novos ficaram bloqueados no seletor exato do rótulo de uma descrição já preenchida. O rastreio identificou o ponto; passou-se a localizar o campo pelo papel/nome acessível, sem remover verificações. A repetição focada dos dois casos passou. A sequência final de navegador passou com **13 aprovados, zero falhas**. Dois novos cenários em 375/1280 píxeis usam duas páginas para verificar conflito de edição, conservação do texto, confirmação recusada/aceite, gravação da versão atual, arquivo desatualizado e edição após arquivo concorrente. Foram incluídos os percursos existentes de registos, estrutura/vínculos, origem de Requisições e revisão. Build, TypeScript explícito dos testes de navegador e `git diff --check` aprovados. Não foi repetida a suíte completa de navegador.

Migração local: backup `instance/backups/estrutura-institucional-2026-11-19T12-03-09-904Z/insp_dev.dump`, restauro de ensaio e aplicação verificada; 51 tabelas e 3565 linhas anteriores preservadas, conforme `verification.json` no mesmo diretório. Nenhuma função, vínculo ou registo operacional foi criado para testar. Não houve implantação remota.

Ficheiros: migração 029; rotas e interface institucionais; tipo partilhado; procedimento de atualização local; testes de servidor/navegador; specs e documentação. SP-12.06 concluída nesta entrega. O detalhe/histórico e a paginação surgem implementados no estado posterior descrito a seguir; não devem ser reimplementados.


## Reconciliação do estado atual e conflito fora da primeira página — 19/11/2026

Ao fechar a SP-12.06, as specs e o código já continham trabalho adicional: detalhe/histórico autorizado, paginação/exportação limitada, acessibilidade técnica inicial e inventário administrativo de privilégios. As marcações existentes foram preservadas. O resumo mantém 78 tarefas concluídas e 74 pendentes; a sequência aponta para SP-08.05, dependente de política institucional antes de migrar poderes reais. Foram corrigidos a numeração da sequência e os apontadores antigos para SP-12.07.

A integração entre paginação e recuperação de conflitos tinha uma falha: `reloadConflict` lia apenas a página inicial da lista e podia tratar um registo não encontrado nessa página como arquivado. Passou a usar o detalhe autorizado por ID, distinguindo `deleted_at` da ausência na página. Não é uma nova implementação de detalhe nem alteração das permissões.

O novo cenário cria 25 registos na base isolada, edita um alvo fora da primeira página, provoca alteração concorrente e confirma a conservação do texto, o recarregamento da versão correta e a gravação posterior na versão 3. Os percursos existentes de conflito mantêm a cobertura de arquivo concorrente e confirmação antes de substituir texto.

Verificação sobre o estado atual: build/TypeScript aprovado; quatro testes Node focados de registos, detalhe, versões e inventário de privilégios aprovados (130 casos não selecionados); dez percursos de navegador do ficheiro de registos aprovados. TypeScript explícito dos testes e `git diff --check` aprovados. As execuções completas de 171 testes de servidor e 13 percursos relacionados da secção anterior correspondem à entrega anterior; não foram repetidas integralmente após estas evoluções.

Não há nova migração nesta correção e não foram alterados dados operacionais, vínculos, grants ou o servidor remoto. A migração 029 e a sua preservação local continuam comprovadas pelo backup/restauro já documentado.


## SP-08.05 — acesso por locais e migração explícita de Stocks — 19/11/2026

A implementação parcial da 030 e dos grants de local já existia. Foram corrigidas as lacunas: ausência de grants vigentes devolvia acesso global; admin ignorava restrições; totais de materiais somavam todos os locais; um grant de gestão podia permitir escrita num local apenas de consulta; CSV e comprovativos não aplicavam o mesmo âmbito. Reutilizou-se o cadastro e o histórico existentes.

A 031 guarda modo e versão na conta. Contas sem histórico de atribuições conservam compatibilidade; contas com grants ficam por locais, sem fallback na expiração/revogação. A configuração administrativa permite mudar modo com fundamento/versão, criar grants e revogar sem apagar. Atribuições somam-se por subárvore ativa e não são inferidas de vínculos institucionais. Operações de escrita e alterações de grants/modo serializam-se pelo bloqueio da conta; hierarquia e movimentos usam o bloqueio do cadastro. Repor modo global é ação explícita e auditada.

`stock-access.ts` centraliza o âmbito. Workspace, movimentos, CSV, PDF e indicadores passam a respeitá-lo. Os saldos são agregados apenas nos locais autorizados; o histórico é filtrado antes do limite de 300 e exportado integralmente dentro do âmbito. Eventos de transferência ocultam nomes/IDs da ponta externa, incluindo caminhos guardados. Indicadores usam o serviço herdado dos locais superiores. Consulta e gestão são separadas por local; catálogo global continua reservado à gestão global. O painel de configuração permanece disponível ao administrador com Stocks mesmo após migrar a própria conta.

Validação: build e TypeScript aprovados; **180 testes de servidor aprovados**, incluindo seis casos novos de âmbito, saldos, CSV/PDF, gestão/consulta, datas, revogação concorrente, migração e histórico volumoso. O teste antigo de grants passou a criar locais e habilitar Stocks explicitamente nas duas contas fictícias, em vez de depender de seed incompleto, e a exigir que a revogação preserve âmbito vazio. `npm test` passou a serializar ficheiros com `--test-concurrency=1`, pois dois ficheiros repunham a mesma base e colidiam no seed. A suíte final passou sem falhas.

Navegador: **9 percursos existentes e 4 novos aprovados em execuções direcionadas**. A execução inicial aprovou os nove existentes e bloqueou os quatro novos nos seletores dos campos de seleção. Após correção apenas desses seletores, a repetição focada dos quatro novos passou sem falhas; os nove existentes não foram repetidos. A cobertura inclui quatro novos casos de configuração, consulta/gestão, movimento, revogação e reposição explícita em 375/768/1280 píxeis e de migração da própria conta administrativa. Mantiveram-se os nove percursos existentes de Stocks, datas e sublocais. Os seletores dos novos campos de seleção foram ajustados ao papel/nome acessível após inspeção dos rastreios; as asserções funcionais foram preservadas. A suíte completa de navegador não foi repetida. `git diff --check` e TypeScript explícito do novo teste aprovados.

Migração local 031: `instance/backups/estrutura-institucional-2026-11-19T16-27-52-030Z/`, com restauro de ensaio e 52 tabelas/3565 linhas anteriores preservadas. Não foram criados grants reais nem alteradas credenciais para testar. Sem implantação remota. O mecanismo de migração não declara validação institucional dos acessos reais; o T11 ainda não está globalmente satisfeito.

Ficheiros principais: nova migração 031 e `stock-access.ts`; rotas de Stocks e indicadores institucionais; tipos partilhados; novo `stock-access-panel.tsx` e interface de Stocks; procedimento local; runner Node; testes de servidor/navegador e documentação. A [política de acesso](INSP_ACESSOS_STOCKS.md) regista contrato, limites, ativação e recuperação. SP-08.05 concluída tecnicamente; próxima frente: SP-11.05, auditoria por mandato e âmbito.
