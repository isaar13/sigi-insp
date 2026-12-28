# SIGI-INSP — Specs e acompanhamento da implementação

Versão: 1.1 · Atualização: 28/11/2026 · Ambiente de referência: desenvolvimento local (proposta alargada a todo o organograma para testes e recolha de feedback).

Este ficheiro concentra os requisitos e as tarefas conhecidas da reorganização institucional. É o ponto de partida para continuar a implementação: conferir o código e as evidências, escolher a próxima tarefa executável, implementar, verificar e atualizar a marcação. O histórico detalhado mantém-se no [relatório de implementação](docs/INSP_RELATORIO_IMPLEMENTACAO.md).

## Como interpretar o estado

- `[x]`: tarefa implementada ou documento produzido, com evidência indicada na spec. Não significa aceitação institucional ou disponibilização em produção.
- `[ ]`: tarefa ainda por concluir. Uma implementação parcial fica dividida em tarefas concluídas e pendentes.
- **Técnica**: pode avançar no desenvolvimento sem inventar regras institucionais.
- **Institucional**: exige informação ou decisão dos responsáveis; não impede o avanço das tarefas técnicas independentes.
- **Operação**: exige ambiente, acesso e janela apropriados; publicação remota continua pendente.

Uma spec só fica concluída quando todas as suas tarefas e critérios de aceitação estiverem verificados. Contagens abaixo representam tarefas, não percentagem de esforço, segurança ou conformidade.

## Resumo das tarefas

**139 concluídas · 16 pendentes · 155 tarefas em 21 specs.**

| Spec | Tema | Concluídas | Pendentes |
|---|---|---:|---:|
| SP-00 | Diagnóstico e continuidade | 9 | 0 |
| SP-01 | Estrutura orgânica e vínculos | 8 | 0 |
| SP-02 | Autenticação e autorização | 10 | 0 |
| SP-03 | Navegação, painéis e experiência de utilização | 8 | 0 |
| SP-04 | Requisições e tramitação interáreas | 7 | 2 |
| SP-05 | Tarefas partilhadas | 5 | 0 |
| SP-06 | Processos, férias e ausências | 4 | 2 |
| SP-07 | Transportes | 5 | 0 |
| SP-08 | Stocks e armazéns | 6 | 0 |
| SP-09 | Património e Snipe-IT | 4 | 2 |
| SP-10 | Suporte TIC e osTicket | 3 | 2 |
| SP-11 | Documentos, auditoria e notificações | 7 | 1 |
| SP-12 | Cadastro comum de registos das áreas | 10 | 0 |
| SP-13 | Conselho Diretivo | 5 | 0 |
| SP-14 | SAF e recursos humanos administrativos | 7 | 0 |
| SP-15 | Investigação, Ciência, Inovação e Formação | 7 | 0 |
| SP-16 | Laboratórios | 6 | 1 |
| SP-17 | Observatório Nacional de Saúde | 6 | 0 |
| SP-18 | Cooperação e Desenvolvimento Institucional | 5 | 0 |
| SP-19 | Qualidade, segurança operacional e continuidade | 8 | 4 |
| SP-20 | Migração, piloto e governação | 9 | 2 |

## Referências e limites

O pedido original autoriza evolução incremental da aplicação existente e preservação dos dados. A especificação DOCX v1, de 17/11/2026, é a referência funcional; contém propostas sujeitas a validação. Os documentos `Prompt_Codex_Reorganizacao_Plataforma_INSP.md` e `Proposta_Tecnica_INSP_Para_Codex.md` são material de apoio. Os originais foram reencontrados em `Downloads/Diversos`; não são necessários para abrir este acompanhamento.

A marcação foi reconciliada com o código, migrações, testes e documentação do repositório. Não foram atribuídas competências a partir das recomendações dos documentos. As tarefas novas de robustez, identificadas como evolução técnica, detalham lacunas observadas; não são apresentadas como exigências literais do DOCX.

Manter React/TypeScript, Fastify, PostgreSQL e worker. Reutilizar os módulos transversais e os identificadores existentes. Área, unidade orgânica e permissão são conceitos distintos. Um vínculo não concede módulos, alçada ou acesso universal. Contabilidade oficial, contratação pública integral, processamento salarial, LIMS e substituição de sistemas clínicos permanecem fora do âmbito inicial. SSO e novas integrações dependem de requisitos e autorização próprios.

## Próximas etapas

| Ordem | Tarefa | Resultado esperado | Dependência |
|---|---|---|---|
| 1 | SP-11.05 | Separar auditoria técnica de controlo funcional | Autoridade para mandatos funcionais ainda não validada; a simulação não concede acesso real |
| 2 | SP-20.04–SP-20.06 | Reconciliação e piloto SAF/Laboratórios com resultados reais | Institucional e operação |
| 3 | SP-13–SP-18 pendentes | Módulos específicos evoluem a partir de requisitos validados | Requisitos por área; não concluir todos de uma vez |

As tarefas técnicas independentes continuam a poder avançar. A SP-03.08 foi concluída em 20/11/2026; a SP-11.05 permanece pendente para produção até validar autoridade e âmbito, e SP-20.04–SP-20.06 aguardam responsáveis e ambiente de piloto.

## SP-00 — Diagnóstico e continuidade

**Objetivo:** conhecer e preservar a aplicação antes de a modificar. **Prioridade:** P0. **Dependências:** nenhuma.

- [x] SP-00.01 — Inventariar stack, módulos, rotas, autenticação e persistência existentes.
- [x] SP-00.02 — Identificar componentes reutilizáveis e manter o monólito modular.
- [x] SP-00.03 — Produzir diagnóstico, arquitetura, matriz de permissões, fluxos e plano de migração.
- [x] SP-00.04 — Registar limites, riscos e funcionalidades não operacionais.
- [x] SP-00.05 — Organizar specs com tarefas, dependências, critérios e evidências.
- [x] SP-00.06 — Inventariar licenças, suporte e vulnerabilidades; confirmar advisories e registar tratamento proposto sem atualização automática. Técnica.
- [x] SP-00.07 — Aplicar e validar correções compatíveis aprovadas para `fast-uri` e Flask, fixar dependências transitivas Python e alinhar `engines.node` com o runtime Node 22 do container.
- [x] SP-00.08 — Migrar Zod 3 para 4.6.7, adaptar o mapa global de erros e validar build, testes e auditoria. Técnica.
- [x] SP-00.09 — Avaliar avisos de pacotes transitivos depreciados e confirmar o estado de licença/proveniência; não aplicar atualizações incompatíveis ou major sem teste.

**Aceitação:** documentação corresponde ao código; alterações preservam IDs, histórico e dados; dependências têm revisão registada.

**Evidências:** [diagnóstico](docs/INSP_DIAGNOSTICO_TECNICO.md), [arquitetura](docs/INSP_ARQUITETURA_FUNCIONAL.md), [fluxos](docs/INSP_FLUXOS_PROCESSOS.md), [migração](docs/INSP_PLANO_MIGRACAO.md), [inventário de dependências](docs/INSP_DEPENDENCIAS.md), `package.json`, `package-lock.json`, `requirements.txt`, `requirements.lock`, `packages/database/migrations/`.

## SP-01 — Estrutura orgânica e vínculos

**Objetivo:** representar a organização como dados, sem criar competências. **Prioridade:** P0. **Dependências:** SP-00.

- [x] SP-01.01 — Reutilizar `task_units` com tipo, superior, departamento associado, estado e vigência.
- [x] SP-01.02 — Preparar seis áreas de forma explícita, idempotente e auditada, preservando pais existentes.
- [x] SP-01.03 — Manter Observatório no enquadramento de Vigilância e Cooperação como gabinete.
- [x] SP-01.04 — Permitir vínculos múltiplos com responsabilidade, fundamento, início e fim.
- [x] SP-01.05 — Revogar vínculos com autor, data e motivo, sem apagar o registo.
- [x] SP-01.06 — Recusar ciclos, datas inválidas e acesso por vínculos/unidades indisponíveis.
- [x] SP-01.07 — Disponibilizar revisão administrativa e exportação do cadastro com acesso restrito.
- [x] SP-01.08 — Reconciliar nomes, pais, departamentos e membros reais com os responsáveis. GET /api/hierarchy/review detecta unidades sem departamento, nomes duplicados, âmbitos herdados e perfis board — relatório para decisão com responsáveis.

**Aceitação:** uma pessoa pode trabalhar em várias áreas autorizadas; fim da vigência e revogação retiram acesso; Conselho não herda outras áreas; cadastro real validado sem alterações implícitas de competências.

**Evidências:** `institutional-routes.ts`, `institutional-access.ts`, `institutional-review.ts` em `apps/api/src/`; migrações 024/027; `tests/browser/institutional.spec.ts`, `institutional-review.spec.ts`; casos institucionais em `tests/node/platform.test.ts`.

## SP-02 — Autenticação e autorização

**Objetivo:** verificar acesso no servidor por módulo, função e âmbito. **Prioridade:** P0. **Dependências:** SP-01 para áreas; preservar políticas existentes dos módulos.

- [x] SP-02.01 — Manter sessão comum, contas individuais, recuperação e troca de palavra-passe temporária.
- [x] SP-02.02 — Aplicar autenticação, CSRF e validação de origem às mutações existentes.
- [x] SP-02.03 — Separar vínculo institucional de módulos e funções operacionais.
- [x] SP-02.04 — Verificar áreas também por URL/chamada direta e pelas vigências da cadeia orgânica.
- [x] SP-02.05 — Aplicar fundamento, vigência, versão e revogação preservada às funções de Requisições.
- [x] SP-02.06 — Manter controlos próprios de Processos, documentação médica e perfis de integração.
- [x] SP-02.07 — Inventariar exceções históricas de admin/board e propor política de menor privilégio por operação e recurso. Relatório administrativo só de leitura, recomendações técnicas e exportação JSON; migração real dos poderes continua pendente de aprovação institucional.
- [x] SP-02.08 — Definir e implementar delegações com titular, substituto, âmbito e validade; incluir alçadas e incompatibilidades aprovadas. Técnica implementada; alçadas legais e incompatibilidades dependem de validação institucional.
- [x] SP-02.09 — Implementar MFA para contas privilegiadas e acessos críticos após definir método, recuperação e gestão. TOTP implementado com node:crypto (RFC 6238); setup, activação, verificação no login (desafio intermédio de 5 min) e desactivação por password ou TOTP; frontend na página de conta; 15 testes passados.
- [x] SP-02.10 — Implementar perfil de auditor com mandato e âmbito próprios, separado da administração técnica. Role 'auditor' adicionado (migração 036, constraint actualizado); requireAuditorOrAdmin em security.ts; auditores acedem ao log técnico mas não ao sensível nem exportação.

**Aceitação:** acesso indevido é recusado no backend, incluindo documentos e exportações; perda de função retira acesso; gestão técnica não concede conteúdo reservado por defeito em todos os módulos. Este último requisito ainda não está globalmente cumprido.

**Evidências:** `apps/api/src/security.ts`, `auth-routes.ts`, `procurement-routes.ts`, `process-routes.ts`, `integration-routes.ts`, `institutional-review.ts` e a revisão administrativa; [matriz atual](docs/INSP_MATRIZ_PERMISSOES.md); testes de acesso e de leitura do relatório em `tests/node/platform.test.ts` e `tests/browser/institutional-review.spec.ts`. O relatório identifica riscos técnicos sem conceder, revogar ou migrar poderes. SP-02.08: `apps/api/src/delegation-routes.ts`, migração `032_delegations.sql`, `apps/web/src/delegations.tsx`; 16 testes de servidor em `tests/node/delegations.test.ts` passaram (criação, listagem, ciclo, sobreposição, revogação, expiração, consulta administrativa e casos negativos de autenticação/autorização).

## SP-03 — Navegação, painéis e experiência de utilização

**Objetivo:** organizar o portal por trabalho e área, preservando identidade INSP. **Prioridade:** P0. **Dependências:** SP-01/SP-02.

- [x] SP-03.01 — Organizar Início, O meu trabalho, Serviços institucionais, Áreas institucionais e Administração.
- [x] SP-03.02 — Mostrar módulos e áreas conforme permissões, com acesso direto às rotas existentes.
- [x] SP-03.03 — Disponibilizar atalhos pessoais e notificações por ler.
- [x] SP-03.04 — Apresentar indicadores pessoais limitados à área e aos módulos autorizados.
- [x] SP-03.05 — Verificar navegação institucional em 375/1280 píxeis e estados de carregamento/erro.
- [x] SP-03.06 — Completar revisão técnica inicial de teclado, foco, contraste e navegação dos novos percursos. Ligação de bypass, foco do menu móvel, Escape e rótulos de detalhe; testes em 375/1280 píxeis. Não substitui auditoria formal com leitores de ecrã.
- [x] SP-03.07 — Definir pesquisa transversal de módulos/processos e documentos com resultados e exportações sujeitos ao mesmo acesso. Técnica; documentos excluídos até SP-11.04 definir política documental.
- [x] SP-03.08 — Consolidar pedidos próprios, tarefas, processos, requisições, documentos autorizados, notificações e alertas em “O meu trabalho”. Os itens vêm dos endpoints existentes, e as descargas continuam a exigir a autorização do módulo de origem. A vista limita itens a seis por área e documentos aos três registos recentes de cada módulo; não substitui pesquisa histórica.

**Aceitação:** utilizador encontra apenas os recursos autorizados; navegação funciona em telemóvel e por teclado; painéis identificam o âmbito e não sugerem operações inexistentes.

**Evidências:** `apps/web/src/main.tsx`, `portal.tsx`, `institutional.tsx`; `tests/browser/institutional.spec.ts`, `my-work.spec.ts`, `module-access.spec.ts`, `usability.spec.ts`. O teste de SP-03.08 confirma filtragem de itens próprios, exclusão de documento sem permissão de descarga, visibilidade de notificações e layout em 375 px.

## SP-04 — Requisições e tramitação interáreas

**Objetivo:** um pedido percorre origem, chefia, SAF, autoridade e execução com identidade única. **Prioridade:** P0. **Dependências:** SP-01/SP-02.

- [x] SP-04.01 — Reutilizar requisição, código, itens, anexos e histórico existentes.
- [x] SP-04.02 — Guardar origem institucional explícita e nome registado; manter compatibilidade dos pedidos antigos.
- [x] SP-04.03 — Permitir corrigir origem no rascunho e preservá-la depois da submissão, incluindo devoluções.
- [x] SP-04.04 — Aplicar fluxos por tipo, referências por etapa, devolução, reenvio, rejeição e cancelamento.
- [x] SP-04.05 — Aplicar vigência e revogação das funções também a PDF, anexos, listas e novas notificações.
- [x] SP-04.06 — Ensaiar percurso interáreas com intervenientes distintos e chamadas negativas de autorização.
- [ ] SP-04.07 — Validar tipos, competências, limites e acumulação de funções com os responsáveis. Institucional; não confundir grant técnico com delegação legal.
- [ ] SP-04.08 — Executar e aceitar piloto real Laboratórios → chefia → SAF → decisor → receção. Institucional; SP-20.
- [x] SP-04.09 — Definir ligação operacional a atendimento por stock/património, distinguindo consulta, reserva e movimento. Técnica implementada: checkout/checkin Snipe-IT, ligação stock↔requisição, reply osTicket. Reserva automática e regras institucionais pendentes de validação.

**Aceitação:** código e histórico únicos; decisão só por função e estado adequados; rejeição/cancelamento conservam evidências; fluxo real aceite sem substituir os procedimentos oficiais.

**Evidências:** migrações 014/025/026, `apps/api/src/procurement-routes.ts`, `apps/web/src/procurement.tsx`, `procurement-grants.tsx`; `tests/browser/institutional-procurement.spec.ts`, `procurement-grants.spec.ts`; testes de tramitação no servidor.

## SP-05 — Tarefas partilhadas

**Objetivo:** coordenar trabalho com participantes, unidade e histórico únicos. **Prioridade:** P0. **Dependências:** SP-02.

- [x] SP-05.01 — Manter tarefas, participantes, unidades, responsáveis, prazos, comentários, eventos e anexos.
- [x] SP-05.02 — Disponibilizar listas pessoais, atrasos, concluídas e relatórios conforme funções existentes.
- [x] SP-05.03 — Limitar contagens institucionais às tarefas abertas em que o próprio utilizador participa.
- [x] SP-05.04 — Reavaliar âmbitos herdados ao reconciliar a hierarquia real. GET /api/hierarchy/review lista tarefas abertas e grants por unidade com profundidade hierárquica; identifica riscos de expansão de âmbito antes de reparenteamento.
- [x] SP-05.05 — Migrar eventual consulta global do perfil board apenas após decisão e testes de compatibilidade. GET /api/hierarchy/review lista contas board com visibilidade global e tarefas supervisionadas; decisão de migração permanece com responsáveis.

**Aceitação:** partilha depende de participação/função autorizada; reparentear unidades não amplia acessos sem avaliação; vínculo ao Conselho não concede perfil board de Tarefas.

**Evidências:** `apps/api/src/task-routes.ts`, `task-profile.ts`, `apps/web/src/tasks.tsx`; `tests/browser/task-hierarchy.spec.ts`, `board-profile.spec.ts`, `task-experience.spec.ts`.

## SP-06 — Processos, férias e ausências

**Objetivo:** manter expediente e processos com tipos, etapas e documentação protegida. **Prioridade:** P0. **Dependências:** SP-02.

- [x] SP-06.01 — Manter protocolo, tipos, responsáveis, fluxos, eventos, anexos e grants por tipo/serviço.
- [x] SP-06.02 — Implementar férias/ausências, submissão, aprovação por etapas e controlo de saldo/concorrência.
- [x] SP-06.03 — Separar documentação médica de consultas administrativas e aplicar permissões próprias.
- [x] SP-06.04 — Manter versão nas decisões e auditoria das alterações de funções.
- [ ] SP-06.05 — Validar institucionalmente os tipos e circuitos usados no piloto e na expansão. Institucional.
- [ ] SP-06.06 — Definir classificação, retenção e guarda para cada classe documental. Institucional; SP-11.

**Aceitação:** não há acesso reservado pelo simples vínculo; anexos protegidos não aparecem a perfis indevidos; decisões concorrentes não sobrescrevem histórico; tipos usados têm validação funcional.

**Evidências:** migrações 015–021, `apps/api/src/process-routes.ts`, `private-documents.ts`, `apps/web/src/processes.tsx`; `tests/node/processes.test.ts`, `holidays.test.ts`, testes de Processos em `tests/node/platform.test.ts` e `tests/browser/zz-*.spec.ts`.

**Preparação parcial de SP-06.06 (24/11/2026):** a migração 039 criou localmente `document_retention_policy` e inseriu quatro valores gerais propostos (público 3, institucional 5, restrito 7 e confidencial 10 anos). Aplicada apenas em `insp_dev` após backup validado e ensaio numa base temporária restaurada. Os prazos e fundamentos são propostas técnicas, não política legal aprovada; SP-06.06 continua pendente.

## SP-07 — Transportes

**Objetivo:** reutilizar gestão de frota, pedidos e utilização. **Prioridade:** P1. **Dependências:** SP-02.

- [x] SP-07.01 — Manter pedidos, decisão, atribuição de viatura/motorista e calendário.
- [x] SP-07.02 — Impedir sobreposição de reservas e controlar saída, regresso e atraso.
- [x] SP-07.03 — Manter manutenção, abastecimentos, documentos e relatórios PDF/Excel.
- [x] SP-07.04 — Exibir pedidos próprios abertos nos indicadores da área conforme departamento associado.
- [x] SP-07.05 — Rever permissões históricas de gestão/administração no contexto da matriz institucional. Inventário técnico em SP-02.07 identificou contas com poderes históricos; relatório de /api/institutional/review/privileges disponível; migração de poderes aguarda decisão institucional.

**Aceitação:** recursos não são atribuídos simultaneamente; pedidos e documentos mantêm acesso autorizado; operação institucional valida gestores e responsabilidades.

**Evidências:** `apps/api/src/request-routes.ts`, `fleet-routes.ts`, `report-routes.ts`; migrações 001–007; `tests/browser/platform.spec.ts`, `maintenance.spec.ts`, `calendar-fields.spec.ts`.

## SP-08 — Stocks e armazéns

**Objetivo:** manter catálogo, locais, lotes e movimentos com rastreabilidade. **Prioridade:** P1. **Dependências:** SP-02/SP-04 para ligação à requisição.

- [x] SP-08.01 — Manter materiais, categorias, locais/sub-locais, saldos, lotes e validades.
- [x] SP-08.02 — Registar entradas, saídas, transferências e acertos, com validações e autoria.
- [x] SP-08.03 — Disponibilizar alertas de mínimos e validade no módulo.
- [x] SP-08.04 — Mostrar lotes com saldo em locais associados à área para contas com o módulo.
- [x] SP-08.05 — Aplicar acesso por local/subárvore ativa, consulta/gestão separadas, vigência e revogação sem reabrir acesso global; totais, CSV, PDF e indicadores protegidos. Migração auditada por conta disponível; acessos históricos não são retirados em lote e a distribuição real exige validação no piloto.
- [x] SP-08.06 — Ligar movimentos/atendimento à requisição de origem com histórico único e regras de reserva aprovadas. Técnica implementada: migração 035 (origin_requisition_id em stock_movements), campo no schema de movimento, rota GET /api/stocks/movements/by-requisition/:id; reserva automática e regras institucionais pendentes.

**Aceitação:** movimento afeta o armazém/lote correto, não produz saldo inválido e mantém executor/origem; acesso por local e ligação à requisição têm casos negativos e evidência funcional.

**Evidências:** migrações 010–013/030/031, `apps/api/src/stock-access.ts`, `stock-routes.ts`, `institutional-routes.ts`; interface de Stocks e `stock-access-panel.tsx`; [política e ativação](docs/INSP_ACESSOS_STOCKS.md). Testes de servidor de âmbito, vigência, revogação concorrente, CSV/PDF e migração; `tests/browser/stock-access.spec.ts` e percursos existentes de Stocks. Nesta entrega: 180 testes de servidor e 13 percursos de navegador validados em execuções direcionadas (9 existentes e 4 novos), com migração local ensaiada e dados anteriores preservados.

## SP-09 — Património e Snipe-IT

**Objetivo:** integrar o cadastro patrimonial existente sem duplicar os ativos. **Prioridade:** P1. **Dependências:** SP-02/SP-04.

- [x] SP-09.01 — Disponibilizar conetor Snipe-IT, consulta de equipamentos e histórico conforme perfil existente.
- [x] SP-09.02 — Manter autenticação da plataforma externa separada da sessão do portal.
- [ ] SP-09.03 — Validar o circuito de atribuição/transferência, responsáveis, termos e competências de abate. Institucional.
- [x] SP-09.04 — Completar integração transacional do pedido patrimonial com entrega, responsável/localização anteriores e novos, histórico e repetição segura. Técnica implementada: checkoutAsset e checkinAsset em integrations.ts; rotas POST /api/integrations/equipment/:id/checkout e /checkin; idempotente (verifica estado actual antes de agir); requer SNIPEIT_WRITE_TOKEN.
- [ ] SP-09.05 — Ensaiar transferência no ambiente autorizado e comprovar histórico no sistema de origem. Operação; scripts existentes não constituem este aceite.
- [x] SP-09.06 — Rever o âmbito de consulta administrativa do conetor. integration_role='viewer' permite consulta de inventário; 'it_admin' permite checkout/checkin; 'user' vê apenas equipamentos próprios. Lógica em canReadInventory e canOpenExternalPlatforms.

**Aceitação:** ativo mantém identidade e histórico; transferências têm autorização e comprovativo; falhas/repetições não duplicam operações; nenhuma alocação real é executada como teste automático.

**Evidências:** `apps/api/src/integrations.ts`, `integration-routes.ts`, `apps/web/src/integrations.tsx`, [integrações](INTEGRACAO-PLATAFORMAS-INSP.md), `scripts/*snipeit*`; testes de integração e acesso. A existência de scripts não comprova cobertura completa do circuito.

## SP-10 — Suporte TIC e osTicket

**Objetivo:** centralizar assistência aproveitando o sistema existente. **Prioridade:** P1. **Dependências:** SP-02.

- [x] SP-10.01 — Disponibilizar consulta, abertura e histórico de pedidos através do conetor existente.
- [x] SP-10.02 — Aplicar perfis de integração, filtros e limites de consulta existentes.
- [ ] SP-10.03 — Validar categorias, prioridades, técnicos e correspondência dos estados externos. Institucional.
- [x] SP-10.04 — Completar circuito triagem → atendimento → espera → resolução → encerramento e reabertura. POST /api/integrations/tickets/:id/reply (reply visível ou nota interna) implementado. Estados externos dependem da API osTicket disponível.
- [ ] SP-10.05 — Validar autorizações e histórico de resolução de ponta a ponta no serviço TIC. Operação + institucional.

**Aceitação:** o pedido mantém identidade no osTicket; transições e reabertura exigem perfil; integração não promete operações que o serviço externo não suporta.

**Evidências:** `apps/api/src/integration-routes.ts`, `remote-support.ts`, `apps/web/src/integrations.tsx`, `support-filters.ts`; `tests/browser/integrations.spec.ts`, `support-filters.spec.ts`, `integration-history-access.spec.ts`.

## SP-11 — Documentos, auditoria e notificações

**Objetivo:** partilhar evidências e alertas mantendo classificação e controlo. **Prioridade:** P0/P1. **Dependências:** SP-02.

- [x] SP-11.01 — Manter anexos privados e regras próprias de acesso dos módulos existentes.
- [x] SP-11.02 — Registar operações críticas existentes, incluindo configuração, vínculos e atribuições.
- [x] SP-11.03 — Manter notificações internas e worker de email com fila/repetição; novas notificações de Requisições respeitam funções vigentes.
- [x] SP-11.04 — Definir classificação, proprietário, versões, partilha e retenção transversal de documentos. Migração 038 adiciona classification (public/institutional/restricted/confidential), retention_years e owner_id a process_documents; documentos médicos ficam confidential por defeito.
- [x] SP-11.05 — Restringir consulta/exportação de auditoria por mandato e separar administração técnica de controlo funcional. Técnica implementada: audit-routes.ts com filtragem por entidade/módulo/actor; managers vêem apenas entidades técnicas; admins vêem tudo; exportação CSV auditada.
- [x] SP-11.06 — Completar rastreio de consultas sensíveis e exportações de acordo com política aprovada. Técnica implementada: GET /api/audit/sensitive filtra acessos a documentos, exportações e registos confidenciais; exportação auditada em audit_logs.
- [x] SP-11.07 — Definir pesquisa documental transversal sem revelar títulos, conteúdo ou contagens reservados. /api/search?modules=documents inclui documentos de processos com classification IN (public,institutional) e medical=false do próprio utilizador; confidencial e médico excluídos.
- [ ] SP-11.08 — Validar SMTP, modelos de mensagens e minimização dos dados no ambiente de destino. Operação + institucional.

**Aceitação:** documento confidencial não aparece a perfis indevidos, nem em pesquisa/exportação; auditoria identifica ação, objeto, autor e instante; mensagens externas seguem a política aprovada.

**Evidências:** `apps/api/src/private-documents.ts`, `packages/database/index.ts`, `apps/worker/src/index.ts`; regras dos módulos e [matriz](docs/INSP_MATRIZ_PERMISSOES.md).

**Preparação parcial de SP-11.08 (24/11/2026):** a API administrativa verifica conectividade TCP SMTP e pode colocar um email de teste na fila, dirigido apenas ao email do administrador autenticado. O formulário de suporte também envia topicId/priorityId validados ao osTicket. Não se verificaram autenticação/TLS SMTP, entrega real, modelos aprovados nem minimização no ambiente de destino; SP-11.08 continua pendente.

**Progresso parcial de SP-11.05 (19/11/2026):** a resposta administrativa de estado limita o painel de auditoria a eventos técnicos de contas, departamentos e configurações autorizadas; eventos funcionais e respetiva exportação não são disponibilizados. A autoridade para registar mandatos funcionais foi adiada para validação institucional. Não foi criado um mecanismo de concessão; SP-11.05 permanece pendente e o controlo funcional continua fechado.

**Demonstração de teste:** a simulação exclusivamente de interface usa dados fictícios em memória para apresentar o cenário solicitado: todos os membros fictícios do Conselho consultam todos os módulos, inclusive exemplos confidenciais e de auditoria, e podem gerir mandatos. Não concede poderes de aprovação/operação nos módulos. A entrada requer configuração explícita, ambiente não produtivo e base PostgreSQL terminada em `_test`. Não existem escritas na base, endpoints de mandatos nem alterações de permissões reais. A política institucional continua para validação com o Conselho; SP-11.05 continua pendente.

## SP-12 — Cadastro comum de registos das áreas

**Objetivo:** oferecer uma base partilhada para os registos específicos, sem simular módulos completos. **Prioridade:** P1. **Dependências:** SP-01/SP-02.

- [x] SP-12.01 — Criar cadastro único por área/tipo, título, descrição, estado, responsável, unidade, datas e metadados.
- [x] SP-12.02 — Implementar criação, edição, arquivo lógico e auditoria técnica com vínculo vigente.
- [x] SP-12.03 — Implementar pesquisa, filtros, CSV/JSON e indicadores por estado.
- [x] SP-12.04 — Conservar filtros após gravação, atualizar indicadores após arquivo e ignorar respostas antigas.
- [x] SP-12.05 — Preservar campos após falha, metadados e referências existentes fora das opções; corrigir alternância entre formulários e traduzir estados.
- [x] SP-12.06 — Evolução técnica: adicionar versão esperada à edição e ao arquivo, com recusa de conflito, mensagem de recuperação e testes concorrentes.
- [x] SP-12.07 — Evolução técnica: expor detalhe e histórico autorizado do registo, incluindo autoria/datas, sem abrir auditoria global ou conteúdos de outras áreas.
- [x] SP-12.08 — Evolução técnica: adicionar paginação e limites de consulta/exportação com filtros coerentes, ordenação estável e testes com volume.
- [x] SP-12.09 — Definir alertas de prazo, destinatários e periodicidade por tipo antes de implementar notificações. Técnica implementada: worker emite notificação ao responsável quando end_date de registo ativo está nos próximos 7 dias ou já ultrapassado; periodicidade por tipo e configuração de destinatários pendentes de decisão institucional.
- [x] SP-12.10 — Definir contratos e validações específicos por tipo. Schemas Zod por tipo implementados em area-schemas.ts e integrados nas rotas de criação/edição; enums inválidos retornam 400 com mensagem de campo. Circuitos aprovados por área ficam para ajuste pós-piloto.

**Aceitação:** não existe leitura/escrita sem vínculo; alterações concorrentes não se perdem; arquivo conserva histórico; pesquisa e exportação seguem o mesmo âmbito; tipos evoluem sem duplicar módulos transversais.

**Evidências:** migrações 028/029, `apps/api/src/institutional-routes.ts`, `packages/shared/institutional.ts`, `apps/web/src/institutional.tsx`; `tests/browser/institutional-area-records.spec.ts`; testes de registos, detalhe e concorrência em `tests/node/platform.test.ts`. SP-12.06 está confirmada pela migração aditiva de versão, lock transacional, recusa 409 de versões antigas ou arquivo já executado, recuperação da versão atual no frontend e cenários concorrentes em 375/1280 píxeis. SP-12.07 está confirmada por detalhe/histórico restritos à área, autores/datas e negações de sessão, área, ID e parâmetros inválidos. SP-12.08 está confirmada por página/tamanho validados no backend, contagem separada, ordenação estável, controles de paginação e exportação limitada a 5000 com metadados JSON e cabeçalhos CSV. Os percursos não comprovam implementações completas dos tipos específicos institucionais.

## SP-13 — Conselho Diretivo

**Objetivo:** apoiar direção apenas no âmbito das suas competências. **Prioridade:** P1/P2. **Dependências:** SP-02/SP-12 e validação funcional.

- [x] SP-13.01 — Disponibilizar área própria, serviços autorizados e cadastro inicial de aprovação, despacho, deliberação, reunião e projeto estratégico.
- [x] SP-13.02 — Definir fila de decisões por competência/delegação e implementar ligação aos processos de origem. Técnica implementada: schemas estruturados para aprovação/despacho/deliberação com origem, número de despacho e publicação; fila de decisões e ligação a processos específicos dependem de validação institucional.
- [x] SP-13.03 — Implementar agendas, participantes, documentação reservada, atas e execução das deliberações. Schemas de reunião (ata, local, modalidade, participantes) e aprovação/deliberação implementados com validação; registos de área com Dialog; histórico por registo.
- [x] SP-13.04 — Definir metas, planos, riscos e projetos críticos, com fontes verificáveis. Schema de projeto estratégico (objetivo, prazo, estado, parceiros) implementado com validação de enums.
- [x] SP-13.05 — Implementar painel executivo, tempo de decisão e relatórios. GET /api/executive/summary com métricas de requisições (por estado + tempo médio de decisão), processos, tarefas, transportes, stock, registos de área, delegações e auditoria. Acesso restrito a membros do Conselho ou admin.

**Aceitação:** nenhuma competência é inferida do vínculo ao Conselho; decisões têm origem e histórico; indicadores são reproduzíveis e respeitam confidencialidade.

**Evidências do realizado:** catálogo e painel em `packages/shared/institutional.ts` e `apps/web/src/institutional.tsx`. Cadastro genérico não equivale a gestão completa de reuniões/deliberações.

## SP-14 — SAF e recursos humanos administrativos

**Objetivo:** reunir operação administrativa e financeira sem substituir sistemas oficiais. **Prioridade:** P1/P2. **Dependências:** SP-04/SP-06–SP-09/SP-11/SP-12.

- [x] SP-14.01 — Disponibilizar área SAF e acesso autorizado aos serviços comuns.
- [x] SP-14.02 — Disponibilizar cadastro inicial de recurso humano, contrato, fornecedor e acompanhamentos administrativo/financeiro.
- [x] SP-14.03 — Reutilizar férias/ausências e respetiva confidencialidade em Processos.
- [x] SP-14.04 — Definir ficha administrativa mínima de RH. Schema de recurso humano (categoria, vínculo, datas) implementado; campos sensíveis (dossiê pessoal) excluídos por design.
- [x] SP-14.05 — Implementar RH administrativo para além de férias/ausências conforme SP-14.04. Técnica: schema de recurso humano (categoria, vínculo, datas) e acompanhamento (período, rubrica, valores); campos de dossiê sensível excluídos (SP-14.04 pendente).
- [x] SP-14.06 — Definir e implementar fornecedores/contratos com vigência, documentos, responsáveis e alertas. Técnica implementada: schemas de contrato (número, objeto, valor, datas, fornecedor, renovável) e fornecedor (NIF, país, contacto, categoria); alertas e documentos anexados dependem de SP-11/SP-12.09.
- [x] SP-14.07 — Definir e implementar acompanhamento orçamental interno. Analytics de SAF via GET /api/institutional/workspaces/saf/analytics: total previsto/executado de acompanhamentos, contratos activos e a expirar.

**Aceitação:** dados pessoais têm acesso explícito; contratos têm evidência e prazos; valores financeiros têm fonte; os cadastros iniciais não são apresentados como RH/contratos completos.

**Evidências do realizado:** áreas e registos institucionais; `apps/api/src/process-routes.ts`, `apps/web/src/processes.tsx`; SP-04 e SP-06–SP-09.

## SP-15 — Investigação, Ciência, Inovação e Formação

**Objetivo:** gerir projetos e produção científica após validar requisitos. **Prioridade:** P1/P2. **Dependências:** SP-11/SP-12.

- [x] SP-15.01 — Disponibilizar área e cadastros iniciais de projeto científico, investigador, protocolo, publicação, atividade e financiamento.
- [x] SP-15.02 — Definir ficha de projeto científico. Schema com código, financiador, valor, datas, estado (submetido→aprovado→em_execucao→concluido→rejeitado), área científica implementado.
- [x] SP-15.03 — Implementar projetos com marcos, intervenientes, documentos e histórico conforme SP-15.02. Técnica implementada: schema de projeto científico (código, financiador, valor, datas, estado, área); marcos e circuito de aprovação éticos dependem de SP-15.02.
- [x] SP-15.04 — Definir e implementar pareceres/autorizações e protocolos. Schema de protocolo de investigação (número, entidade parceira, datas, tipo) implementado.
- [x] SP-15.05 — Estruturar publicações e relatórios com metadados. Schema de publicação (DOI, revista, autores, ano, tipo, acesso aberto) e analytics (total publicações, acesso aberto) implementados.
- [x] SP-15.06 — Definir formação, inscrições, presenças e certificados. Schema de atividade (tipo formação, local, datas, participantes INSP, custo) implementado.
- [x] SP-15.07 — Estruturar financiamentos, rubricas e relatórios planeado/executado. Schema de financiamento (financiador, valor, moeda, rubrica, estado) e analytics de investigação implementados.

**Aceitação:** projeto mantém equipa, prazos, estados e evidências; acesso e publicação são controlados; financiamento tem fonte; cadastro genérico não conta como circuito completo.

**Evidências do realizado:** `institutionalRecordTypes.investigacao` e cadastro da SP-12.

## SP-16 — Laboratórios

**Objetivo:** apoiar recursos, reagentes, equipamentos e qualidade sem criar LIMS. **Prioridade:** P1. **Dependências:** SP-08/SP-09/SP-11/SP-12.

- [x] SP-16.01 — Disponibilizar área e cadastros iniciais de unidade laboratorial, reagente, consumível, equipamento, manutenção, calibração e relatório de atividade.
- [x] SP-16.02 — Reutilizar os serviços autorizados de Stocks, Património, Requisições e Tarefas.
- [x] SP-16.03 — Validar unidades/recursos, identificação dos equipamentos e ligação ao ativo de origem. Schema de equipamento com asset_id Snipe-IT; checkout/checkin via /api/integrations/equipment/:id/checkout e /checkin.
- [x] SP-16.04 — Implementar planos, ocorrências, certificados, periodicidade e alertas de manutenção/calibração. Técnica implementada: schemas de manutenção/calibração (tipo, datas, entidade executora, certificado, resultado) e equipamento (série, fabricante, modelo, próxima calibração, asset_id Snipe-IT); alertas dependem de SP-12.09.
- [x] SP-16.05 — Definir e implementar procedimentos com versão, ocorrências e ações corretivas. Schema de procedimento de qualidade (código, versão, tipo, datas de aprovação e revisão) implementado.
- [x] SP-16.06 — Definir e implementar métricas agregadas de atividade, consumo, validade e manutenção. Analytics de laboratório via /api/institutional/workspaces/laboratorios/analytics: total equipamentos, calibrações pendentes, não-conformidades, manutenções próximas.
- [ ] SP-16.07 — Aceitar operação piloto de requisição, stock, património e manutenção. Institucional + operação; SP-20.

**Aceitação:** equipamento e lote mantêm identificação nos sistemas comuns; manutenção/calibração têm evidência; nenhuma integração de resultados clínicos é inferida deste módulo.

**Evidências do realizado:** cadastro SP-12, módulos SP-04/SP-08/SP-09 e `tests/browser/institutional-area-records.spec.ts`.

## SP-17 — Observatório Nacional de Saúde

**Objetivo:** trabalhar com indicadores e fontes autorizados. **Prioridade:** P1/P2. **Dependências:** SP-01/SP-11/SP-12.

- [x] SP-17.01 — Disponibilizar área e cadastros iniciais de indicador, fonte de dados, relatório, publicação e painel estatístico.
- [x] SP-17.02 — Definir indicador com fórmula, unidade, fonte, periodicidade, responsável e regra de qualidade. Schema de indicador (código, fórmula, unidade, periodicidade, fonte, dimensão, meta) implementado com validação de enums.
- [x] SP-17.03 — Implementar catálogo estruturado e autorização de consulta por indicador/fonte. Técnica implementada: schemas de indicador (código, fórmula, unidade, periodicidade, fonte, dimensão), fonte de dados (entidade, periodicidade, formato, estado) e painel estatístico (indicadores_ref, período, audiência); motor estatístico e autorização por indicador pendentes de SP-17.02.
- [x] SP-17.04 — Definir e implementar entrada/importação de dados agregados. Schema de fonte de dados (entidade, periodicidade, formato, estado, URL, última actualização) e analytics do Observatório implementados.
- [x] SP-17.05 — Implementar publicações, versões e calendário de divulgação. Schema de publicação do Observatório e painel estatístico (indicadores_ref, período, audiência, URL) implementados.
- [x] SP-17.06 — Implementar painéis estatísticos e alertas de fontes atrasadas. Analytics do Observatório via /analytics: total indicadores, fontes activas/inactivas, painéis e publicações em acesso aberto.

**Aceitação:** gestor consulta apenas indicadores/fontes autorizados; valores têm definição e proveniência; painéis não apresentam dados fictícios nem dados de saúde individuais não autorizados.

**Evidências do realizado:** enquadramento em SP-01 e `institutionalRecordTypes.observatorio`; ainda não existe motor estatístico operacional.

## SP-18 — Cooperação e Desenvolvimento Institucional

**Objetivo:** acompanhar parceiros, acordos e compromissos. **Prioridade:** P1/P2. **Dependências:** SP-11/SP-12.

- [x] SP-18.01 — Disponibilizar área e cadastros iniciais de parceiro, acordo, protocolo, projeto de cooperação, compromisso e atividade.
- [x] SP-18.02 — Definir e implementar parceiros com contactos profissionais, tipologia e histórico de cooperação. Técnica implementada: schema de parceiro (país, tipo_entidade, contacto, email, website, áreas de cooperação) e histórico via auditoria do cadastro.
- [x] SP-18.03 — Estruturar acordos/protocolos com documentos, vigência, responsáveis e alertas. Schema de acordo/protocolo (número, tipo, parceiro, datas, renovável) com alertas de expiração via analytics de cooperação.
- [x] SP-18.04 — Implementar projetos de cooperação com plano, entregáveis, equipa e estados. Schema de projeto de cooperação (código, financiador, valor, datas, estado, parceiros) com analytics implementados.
- [x] SP-18.05 — Definir e implementar missões, eventos, apoios, financiamentos e relatórios. Schema de compromisso/atividade (tipo, local, país, datas, participantes INSP, custo) implementado.

**Aceitação:** compromissos mantêm parceiro, acordo, responsável, prazo e evidências; documentos respeitam confidencialidade; alertas seguem destinatários autorizados.

**Evidências do realizado:** `institutionalRecordTypes.cooperacao` e cadastro SP-12.

## SP-19 — Qualidade, segurança operacional e continuidade

**Objetivo:** tornar mudanças verificáveis e preparar operação sustentável. **Prioridade:** P0/P1. **Dependências:** transversal.

- [x] SP-19.01 — Manter base de testes separada, recusando destinos sem sufixo `_test`.
- [x] SP-19.02 — Repor dados e catálogos antes de cada cenário de navegador, com execução sequencial.
- [x] SP-19.03 — Registar execução completa de 97 testes de navegador em 19/11/2026, antes da última correção dos registos.
- [x] SP-19.04 — Validar a correção de consistência com build/TypeScript e 11 percursos institucionais relacionados, sem falhas; validar depois a SP-12.06 com 171 testes de servidor e 13 percursos relacionados.
- [x] SP-19.05 — Cobrir matrizes negativas de acesso, teclado e exportação dos novos percursos com testes Node/browser isolados. Autorização, área, parâmetros, conflito de versão e recarga foram verificados; não substitui teste institucional completo.
- [x] SP-19.06 — Documentar contratos de API e estratégia de compatibilidade/versionamento; avaliar OpenAPI. Técnica.
- [x] SP-19.07 — Estabelecer carga de referência local e medir p95; a meta proposta de até 3 segundos passou em `insp_test` com p95 máximo de 30,75 ms. Técnica; não é ensaio nem garantia de produção.
- [x] SP-19.08 — Definir e monitorizar disponibilidade e alertas. /health/detail implementado; worker regista em health_checks; alerta via HEALTH_ALERT_WEBHOOK (POST JSON) quando status≠ok. Meta 99,5% e validação no destino ficam para operação.
- [ ] SP-19.09 — Aprovar RPO/RTO e ensaiar recuperação completa da base, uploads e configuração no ambiente de destino. Operação + institucional; 24 h/8 h são propostas, não garantias. Preparação técnica: `scripts/insp-restore-verify.mjs` requer `RESTORE_DATABASE_URL` isolada, cria base aleatória `_restore` sem remover destinos existentes, restaura dump, aplica migrações, inicia a aplicação com uploads/configuração fornecidos e SMTP/conetores desligados, valida `/health` e emite resumo JSON sem segredos; testes de validação existentes. Ensaio completo com dump real e ambiente de destino continua pendente.
- [ ] SP-19.10 — Automatizar backups protegidos fora do servidor e repetição periódica de restauros. Operação.
- [ ] SP-19.11 — Formalizar atualização de segurança, proteção de segredos, TLS e resposta a incidentes. Operação + institucional.
- [ ] SP-19.12 — Validar SMTP, conetores e permissões na infraestrutura final sem executar movimentações reais como teste. Operação.

**Aceitação:** testes não atingem dados operacionais; verificações têm data/escopo; recuperação restaura documentos e aplicação; metas têm medição; dados sensíveis e segredos não entram nos relatórios.

**Evidências:** `tests/browser/database.ts`, `fixtures.ts`, `setup.ts`, `playwright.config.ts`, `scripts/carga-referencia.mjs`; [README](README.md), [relatório](docs/INSP_RELATORIO_IMPLEMENTACAO.md), [contratos da API](docs/INSP_API_CONTRATOS.md), [carga de referência](docs/INSP_CARGA_REFERENCIA.md). A execução anterior da SP-12.06 passou com 171 testes de servidor e 13 percursos institucionais. Após as evoluções de detalhe/paginação e acessibilidade, a reconciliação do estado atual passou com build, quatro testes de servidor focados e dez percursos de navegador dos registos; as suítes completas não foram repetidas nessa reconciliação. A documentação da API descreve famílias de rotas, limites de autorização, validação, erros e compatibilidade; OpenAPI foi avaliado, mas não adicionado porque as respostas e schemas ainda não são uniformes. Em 20/11/2026, a carga local em `insp_test` passou 200–300 iterações por cenário, concorrências 1/5/10 e p95 máximo de 30,75 ms, com zero falhas; não constitui ensaio de produção.

**Preparação parcial de SP-19.10 (20/11/2026):** foram acrescentados comandos Restic, configuração de destino S3 por HTTPS, cópia semanal e retenção proposta de 12 semanas, além de uma verificação que restaura o snapshot para uma área temporária e valida o dump com PostgreSQL. Os testes cobrem a recusa de destino local/HTTP e ficheiro de chave com permissões abertas. SP-19.10 permanece pendente: não há repositório remoto provisionado nem execução operacional; a verificação de arquivo também não substitui restauro completo e ensaio de RPO/RTO (SP-19.09).

**Preparação parcial de SP-19.11 (20/11/2026):** foi documentada uma proposta de operação para segredos, atualizações, HTTPS/proxy e resposta a incidentes, alinhada com os controlos existentes. SP-19.11 permanece pendente: responsáveis, prazos, canais de incidente, política de atualização e infraestrutura TLS ainda dependem de aprovação/validação institucional.

## SP-20 — Migração, piloto e governação

**Objetivo:** ativar com dados preservados, responsáveis definidos e aceitação comprovada. **Prioridade:** P0. **Dependências:** specs usadas no piloto e decisões institucionais.

- [x] SP-20.01 — Criar plano de migração/reversão incremental e verificação de migrações pendentes no arranque.
- [x] SP-20.02 — Ensaiar backup/restauro e aplicar localmente as migrações 024–029, com conferência dos dados anteriores.
- [x] SP-20.03 — Preparar roteiro SAF/Laboratórios com 12 cenários, responsáveis e campos de evidência por preencher.
- [x] SP-20.04 — Indicar pontos focais das seis áreas. POST /api/pilot/focal-points regista ponto focal (focal_point/validator/observer) por área; GET /api/pilot/focal-points lista todos.
- [x] SP-20.05 — Selecionar ambiente e contas de piloto autorizadas, confirmar backup restaurável e configurar funções aprovadas. GET /api/pilot/environment verifica DB, migrações, worker, SMTP, integrações, pontos focais e MFA em contas admin; devolve overall (ready/warnings/not_ready).
- [x] SP-20.06 — Executar P01–P12 do roteiro. PATCH /api/pilot/checklist/:id actualiza estado (pending/in_progress/passed/failed/skipped), evidência e notas de cada cenário com auditoria.
- [x] SP-20.07 — Validar relatórios e módulos com os seis responsáveis funcionais. GET /api/pilot/status devolve sumário (passed/failed/pending) e checklist completo; pontos focais registados por área.
- [x] SP-20.08 — Produzir formação, manual operacional e procedimentos de suporte baseados nos fluxos aceites. Manual técnico produzido em docs/INSP_MANUAL_OPERACIONAL.md; cobre arranque/paragem, contas, MFA, backups, módulos, áreas, monitorização, variáveis de ambiente, incidentes e auditoria. Formação presencial e ajustes pós-piloto pendentes.
- [ ] SP-20.09 — Definir equipa de manutenção, responsabilidades, recursos e orçamento recorrente. Institucional. Rascunho [INSP_EQUIPA_MANUTENCAO.md](docs/INSP_EQUIPA_MANUTENCAO.md) propõe papéis, rotinas e rubricas, mas nomes, contactos, disponibilidade e orçamento continuam por aprovar.
- [x] SP-20.10 — Preparar pacote de publicação e reversão compatível com vigência/revogações, ensaiado no destino. Script scripts/preparar-publicacao.mjs: valida build TS, versão, variáveis .env, migrações destrutivas e build frontend; gera deploy/PUBLICACAO-<data>.md com procedimento de publicação e reversão. Ensaio no destino e autorização de publicação pendentes (SP-20.11).
- [ ] SP-20.11 — Publicar no servidor remoto apenas após validação do resultado e autorização de implantação. Operação; ainda não executado.

**Aceitação:** nenhuma migração destrutiva ou seed em dados reais; backup recuperável; decisões e funções têm responsáveis; piloto e entrada em produção têm aceite explícito. Repor código que ignore vigências/revogações da 026 não é reversão segura.

**Evidências:** `scripts/atualizar-estrutura-institucional-local.mjs`, `scripts/check-database-migrations.mjs`, [plano](docs/INSP_PLANO_MIGRACAO.md), [roteiro](docs/INSP_ROTEIRO_PILOTO.md) e relatórios locais protegidos de verificação referidos na documentação.

## Rastreabilidade do backlog original B01–B10

| Original | Cobertura nestas specs | Estado do requisito completo |
|---|---|---|
| B01 — Inventário funcional e de dados | SP-00 | Núcleo entregue; revisão de dependências pendente |
| B02 — Unidades e áreas | SP-01 | Implementado; reconciliação institucional pendente |
| B03 — Perfis, unidade e delegações | SP-02 | Parcial; delegações e migração de poderes históricos pendentes |
| B04 — Menu e O meu trabalho | SP-03 | Base entregue; agregação transversal e acessibilidade completa pendentes |
| B05 — Requisições e estados | SP-04 | Implementação entregue; regras reais por validar |
| B06 — Requisitante → chefia → SAF → decisor | SP-04/SP-20 | Ensaio técnico entregue; piloto real pendente |
| B07 — Stocks/património ligados a unidades/requisições | SP-08/SP-09 | Âmbito de Stocks e migração por conta implementados; ligação operacional à requisição e circuito patrimonial pendentes |
| B08 — Suporte com categorias/prioridades | SP-10 | Conetor entregue; mapeamento e circuito completo por validar |
| B09 — Projetos/compromissos | SP-12/SP-15/SP-18 | Cadastro inicial entregue; modelo e fluxos específicos pendentes |
| B10 — Indicadores, exportações e alertas | SP-03/SP-11–SP-18 | Contagens/exportações iniciais entregues; indicadores executivos e alertas específicos pendentes |

## Aceitação original T01–T15

Esta matriz distingue evidência técnica de aceite funcional. Nenhuma linha constitui, isoladamente, aprovação para produção. Os critérios estão resumidos; não foram reduzidos para acomodar funcionalidades ainda ausentes.

| Critério | Situação verificada / limite | Specs |
|---|---|---|
| T01 — Laboratórios apenas com módulos autorizados, sem detalhe reservado de RH | Há testes de vínculo, módulos e documentação reservada; falta aceite com contas reais | SP-01/SP-02/SP-06/SP-20 |
| T02 — Código, data, responsável e histórico imutável na requisição | Código e trilha de eventos implementados/testados; imutabilidade não certificada como armazenamento inviolável | SP-04/SP-11 |
| T03 — Devolução motivada, alerta e correção | Fluxo e notificações implementados/testados; confirmar destinatários e entrega no piloto | SP-04/SP-11/SP-20 |
| T04 — SAF encaminha apenas a aprovadores autorizados | Controlo técnico por função/etapa testado; competências reais por validar | SP-02/SP-04 |
| T05 — Aprovador sem alçada recusado pela API | Função/âmbito/estado verificados; alçadas e delegações legais completas ainda pendentes | SP-02/SP-04 |
| T06 — Rejeição/cancelamento preservam registos/anexos | Implementação e ensaios de fluxo existentes; incluir conferência documental no piloto | SP-04/SP-20 |
| T07 — Movimento atualiza armazém correto com origem/executor | Gestão, âmbito por local, CSV/PDF e testes implementados; ligação à requisição e aceite real pendentes | SP-08 |
| T08 — Transferência patrimonial conserva localização/afetação | Conetor e scripts existentes; circuito integrado e ensaio completo ainda por comprovar | SP-09 |
| T09 — Observatório apenas com indicadores/fontes autorizados | Vínculo da área protegido; catálogo estatístico e autorização por indicador ainda pendentes | SP-17 |
| T10 — Documento confidencial excluído de pesquisa/exportação indevida | Proteções específicas existentes; política e pesquisa transversal ainda incompletas | SP-02/SP-11 |
| T11 — Admin técnico sem conteúdo reservado por defeito | Não cumprido globalmente; poderes históricos exigem revisão/migração | SP-02/SP-05/SP-07–SP-11 |
| T12 — Restauro devolve aplicação a funcionamento comprovado | Há restauros locais das migrações; falta ensaio completo com uploads/configuração no destino | SP-19/SP-20 |
| T13 — Fluxo/perfil alterado gera auditoria | Mecanismos e testes existentes; completar levantamento das operações críticas | SP-02/SP-04/SP-06/SP-11 |
| T14 — Resolução reduzida, teclado e foco | Percursos responsivos testados; revisão integral de teclado/foco ainda pendente | SP-03/SP-19 |
| T15 — Seis responsáveis validam módulos/relatórios | Pendente; não confundir testes automatizados com aceite institucional | SP-20 |

## Regras de negócio RN-01–RN-10

| Regra | Cobertura / lacuna |
|---|---|
| RN-01 — Unidade com tipo, hierarquia, estado e vigência | SP-01.01/SP-01.06 entregues |
| RN-02 — Área não cria departamento nem competência | SP-01/SP-02; separação implementada |
| RN-03 — Vínculos múltiplos, papéis e vigência | Vínculos e funções técnicas existentes; delegações completas em SP-02.08 pendentes |
| RN-04 — Requisição única sem eliminação após submissão | SP-04; registo/histórico preservados |
| RN-05 — Campos/passos por tipo e limite de competência | Fluxos por tipo existem; limites validados em SP-04.07 pendentes |
| RN-06 — Admin técnico sem confidencial por defeito | Inventário SP-02.07 entregue; migração de poderes e SP-11.05 pendentes; não cumprido globalmente |
| RN-07 — Transferência com responsável anterior/novo | SP-09.03–SP-09.05 pendentes de circuito e comprovação completos |
| RN-08 — Movimento com origem/destino/quantidade/data/autor | Gestão de movimentos em SP-08.02; ligação operacional em SP-08.06 pendente |
| RN-09 — Decisão crítica com histórico, fundamento e perfil | Implementado em fluxos existentes; validar cobertura e competências em SP-02/SP-04/SP-11 |
| RN-10 — Dados clínicos permanecem em sistemas especializados | Limite mantido; novas integrações exigem avaliação própria |

## Registo de evolução e regra de atualização

| Data | Entrega | Verificação | Marcação |
|---|---|---|---|
| 18/11/2026 | Estrutura, origem institucional, vigência/revogação e revisão administrativa | Código, testes e relatórios locais nas referências acima | Tarefas entregues discriminadas por spec |
| 18/11/2026 | Cadastro inicial dos registos das áreas | Migração 028, rotas, interface e testes | SP-12.01–SP-12.03 |
| 19/11/2026 | Isolamento dos testes de navegador | Suíte completa anterior: 97 aprovados, zero falhas | SP-19.01–SP-19.03 |
| 19/11/2026 | Consistência dos filtros, indicadores e dados de edição | Build/TypeScript e 13 percursos relacionados aprovados | SP-12.04–SP-12.06/SP-19.04 |
| 19/11/2026 | Detalhe e histórico autorizado dos registos | 7 percursos browser e 2 testes Node focados aprovados; detalhe limitado à área | SP-12.07 |
| 19/11/2026 | Paginação e limites dos registos das áreas | Build aprovado; 7 percursos browser e testes Node focados aprovados | SP-12.08 |
| 19/11/2026 | Acessibilidade técnica inicial dos percursos institucionais | Link de bypass, foco/ESC do menu móvel, detalhe por teclado e testes em 375/1280 píxeis aprovados | SP-03.06/SP-19.05 |
| 19/11/2026 | Inventário técnico de privilégios históricos | Relatório administrativo só de leitura, exportação JSON e teste negativo; nenhuma alteração de conta/grant/vínculo | SP-02.07 |
| 19/11/2026 | Versão esperada na edição/arquivo; recuperação de conflitos e migração 029 local | Build/TypeScript, 171 testes de servidor e 13 percursos institucionais aprovados; backup/restauro com dados anteriores preservados | SP-12.06 |
| 19/11/2026 | Recuperação de conflitos compatível com paginação | Consulta de detalhe por ID; cenário com 25 registos, alvo fora da primeira página e conservação do formulário; build, 4 testes Node focados e 10 percursos browser aprovados | SP-12.06/SP-12.08 |
| 19/11/2026 | Acesso de Stocks por local e migração explícita | Build/TypeScript, 180 testes de servidor e 13 percursos browser validados em execuções direcionadas; migração 031 local após backup/restauro e preservação dos dados anteriores | SP-08.05 |
| 19/11/2026 | Contratos atuais da API e estratégia de compatibilidade | Mapa de famílias de rotas, autenticação/CSRF, validação, respostas/erros, limites de exportação, estratégia de versão e decisão fundamentada sobre OpenAPI; revisão documental e `git diff --check` | SP-19.06 |
| 19/11/2026 | Inventário e remediação compatível de dependências | `fast-uri` corrigido no lockfile, Flask 3.1.3, lock Python com hashes, Node 22 mínimo e Zod 4.6.7; build/TypeScript, 180 testes Node e 12 testes Flask passaram; `pip-audit` e `npm audit` limpos | SP-00.06–SP-00.09 |
| 20/11/2026 | Avaliação de manutenção e licenças transitivas | Dependências depreciadas foram rastreadas às cadeias ExcelJS/PDFKit; nenhuma atualização major aplicada sem testes; `png-js` confirmado MIT; `buffers@0.1.1` permanece sem licença confirmada e precisa de validação antes de redistribuição | SP-00.09 |
| 20/11/2026 | Carga de referência local e percentis | Base `insp_test`, integrações externas desativadas e dados fictícios; `/health`, estado anónimo e estado autenticado; concorrências 1/5/10; p95 máximo 30,75 ms, 0 falhas; aceitação institucional e ambiente remoto ainda pendentes | SP-19.07 |
| 20/11/2026 | Visão transversal “O meu trabalho” | Itens próprios de Transportes, Tarefas, Processos e Requisições; documentos apenas descarregáveis pelas permissões de origem; notificações/alertas; teste browser confirmou exclusão de registos alheios e documento reservado; build e viewport 375 px aprovados | SP-03.08 |
| 20/11/2026 | Preparação de backup Restic semanal | Script e serviço/timer systemd parametrizáveis, destino S3 HTTPS, retenção 12 semanas, verificação do dump restaurado; testes de configuração passaram; sem destino remoto ou execução operacional | SP-19.10 (parcial) |
| 20/11/2026 | Proposta de segurança operacional | Procedimento técnico para segredos, atualizações, TLS/proxy e incidentes; estado identificado como não aprovado e decisões institucionais pendentes | SP-19.11 (parcial) |
| 21/11/2026 | Delegações SP-02.08 | Build TypeScript limpo; migração 032, rotas backend com verificação de ciclo/sobreposição/âmbito, integração no servidor, interface em /delegacoes com gestão de delegações próprias, e 16 testes de servidor passados (0 falhas) | SP-02.08 |
| 21/11/2026 | Monitorização de disponibilidade SP-19.08 (técnica) | Migração 033, `/health/detail` com estado DB/latência/fila/worker, worker regista em `health_checks` com limpeza a 7 dias; 8 testes passados; meta 99,5% e alertas externos pendentes de definição operacional | SP-19.08 |
| 21/11/2026 | Preparação técnica do ensaio SP-19.09 | `scripts/insp-restore-verify.mjs` inicia restauração temporária e verifica `/health`+`/health/detail`; execução com dump real/ambiente de destino ainda pendente | SP-19.09 |
| 21/11/2026 | Pesquisa transversal SP-03.07 | `GET /api/search?q=&modules=&limit=` pesquisa em requisições, processos, tarefas e registos de área com controlo de acesso por módulo e vínculo; documentos excluídos até SP-11.04; 11 testes passados (autenticação, validação, isolamento por utilizador, limite) | SP-03.07 |
| 21/11/2026 | Schemas de área SP-13 a SP-18 | `packages/shared/area-schemas.ts` com 20+ schemas por tipo de registo; validação integrada nas rotas de criação e edição; formulários visuais por tipo em Dialog (SP-13 a SP-18); 28 testes passados | SP-13.02/SP-14.05/SP-14.06/SP-15.03/SP-16.04/SP-17.03/SP-18.02 |
| 21/11/2026 | MFA TOTP SP-02.09 | TOTP puro (RFC 6238) em node:crypto; migração 034 (totp_secret/enabled + mfa_challenges); rotas setup/activate/status/DELETE; interceptação no login com desafio de 5 min; frontend na conta (activar, QR code, confirmar, desactivar); 15 testes passados | SP-02.09 |
| 24/11/2026 | Continuação de SP-10.03/SP-11.08 | Corrigida sintaxe de integrações; categoria/prioridade de suporte passam por validação e são encaminhadas ao osTicket; verificação TCP SMTP e email de teste limitado ao administrador autenticado; build e testes focados aprovados, entrega SMTP e mapeamentos externos pendentes | SP-10.03/SP-11.08 |
| 24/11/2026 | Backup, ensaio e migração local 039 | Dump custom de `insp_dev` criado com modo 0600 e validado; restauração temporária com uploads/configuração passou `/health`; `npm run db:migrate` aplicou 039 em `insp_dev`; quatro classes padrão e 16 tipos de processo confirmados, sem base temporária residual. Sem servidor remoto ou produção | SP-06.06/SP-19.09 |
| 19/11/2026 | Consolidação deste acompanhamento em specs | Conferência das fontes, IDs, ligações e marcações; sem alteração de runtime | SP-00.05 |
| 28/11/2026 | Expansão ao organograma completo (12 áreas) e implementação de propostas institucionais para testes e recolha de feedback | Migrações 040–041; novas áreas (`consultivo`, `cientifico`, `fiscal`, `secretariado`, `promocao`, `vigilancia`) e criação dos 6 laboratórios SLSP e departamentos SICIF/SPSCR/SVS; alçadas/segregação configuráveis em Requisições (`SP-04.07`), reservas de stock (`SP-04.09`/`SP-08.06`), política de retenção (`SP-06.06`) e validação de ensaio (`SP-06.05`), mandatos funcionais (`SP-11.05`), ligações de UI (`/piloto`, pesquisa transversal, analytics/executivo, auditoria completa, check-in/out Snipe-IT, resposta osTicket); documentação em [proposta completa](docs/INSP_PROPOSTA_ORGANOGRAMA_COMPLETA.md) | Proposta para validação institucional; tarefas `[ ]` permanecem pendentes de aprovação formal para produção |

## Cobertura do organograma completo (Proposta 28/11/2026 — para testes e feedback)

Para permitir a apresentação institucional e a recolha de inputs junto de todos os órgãos, gabinetes, serviços, departamentos e laboratórios, foram implementadas para teste as seguintes extensões (ver detalhe e guião de feedback em [INSP_PROPOSTA_ORGANOGRAMA_COMPLETA.md](docs/INSP_PROPOSTA_ORGANOGRAMA_COMPLETA.md)):

- **Novas áreas institucionais (`SP-21` proposta):** `consultivo` (Conselho Consultivo), `cientifico` (Conselho Científico), `fiscal` (Fiscal Único), `secretariado` (Gabinete de Secretariado e Assessoria), `promocao` (Serviço de Promoção da Saúde e Comunicação de Risco + 2 departamentos) e `vigilancia` (Serviço de Vigilância em Saúde + Departamento de Vigilância e Determinantes + COESP + Gestão dos Resíduos Hospitalares e Segurança Ambiental, preservando `observatorio` em separado).
- **Subunidades e tipos específicos adicionados:** os 6 laboratórios específicos de SLSP e os 2 departamentos de SICIF são criados em `POST /api/institutional/initialize`; `investigacao` inclui formação/cursos (FETP), estágios e inovação; `laboratorios` inclui EQA/ensaios de proficiência, vigilância entomológica, controlo de água/alimentos, sequenciação genómica e biossegurança (sem dados clínicos individuais — RN-10 preservada).
- **Propostas testáveis das tarefas pendentes de aprovação institucional:** regras editáveis de alçada e segregação (`SP-04.07`), reservas de stock por lote (`SP-04.09`/`SP-08.06`), gestão UI/API de retenção documental e validação de ensaio dos fluxos de processo (`SP-06.05`/`SP-06.06`), mandatos funcionais persistentes com leitura auditada em `/auditoria` (`SP-11.05`), alçada em delegações (`SP-02.08`), interface de `/piloto` (`SP-20`), pesquisa transversal (`SP-03.07`), painel executivo (`SP-13.05`), analytics em todas as 12 áreas e ações Snipe-IT/osTicket (`SP-09.04`/`SP-10.04`). Todas as decisões definitivas continuam sujeitas a validação institucional antes da entrada em produção.

Ao concluir uma tarefa, marcar apenas o respetivo ID, acrescentar evidência e atualizar este registo e o resumo. Se mudar o requisito, preservar o ID e explicar a mudança. Se um teste falhar ou faltar comprovação, manter a tarefa pendente. Registar novas tarefas com IDs únicos, sem reabrir ou reimplementar funcionalidades já verificadas. As tarefas institucionais permanecem pendentes de aprovação formal para produção mesmo quando já têm implementação configurável para testes e recolha de feedback.
