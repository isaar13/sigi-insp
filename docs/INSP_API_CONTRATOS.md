# Contratos da API e compatibilidade

Atualizado em 19/11/2026. Este documento descreve a API implementada no repositório, não uma autorização para uso externo nem um contrato de produção. As rotas e schemas no código são a fonte efetiva; confirmar a implementação antes de integrar um consumidor.

## Estado atual

- API HTTP implementada em Fastify, sob `/api/*`, sem prefixo de versão.
- A aplicação web e a API são entregues no mesmo serviço/origem. Não existe garantia de compatibilidade para clientes externos.
- Os pedidos e formulários são validados com Zod. Os schemas partilhados estão em `packages/shared`; vários contratos continuam definidos dentro dos handlers.
- `GET /api/state` é um retrato agregado para a interface web. Não deve ser tratado como API de integração estável.
- A maioria das operações devolve JSON. Downloads podem devolver CSV, PDF, ficheiros privados ou JSON de exportação, conforme a rota.
- Não existe documento OpenAPI gerado ou rota de documentação da API.

## Autenticação, validação e respostas

1. As rotas `/api/*` passam pelo hook de autenticação. Uma sessão válida usa o cookie `insp_session`, `HttpOnly` e `SameSite=Strict`.
2. `GET /api/state` devolve o token CSRF da sessão. Pedidos diferentes de `GET`, `HEAD` e `OPTIONS` têm de enviar esse valor em `x-csrf-token`; quando existe, a origem do pedido também é validada.
3. Autenticação, módulo e autorização operacional são verificadas no servidor. A presença de um item no menu não concede acesso.
4. Dados de entrada são validados pelo schema da rota. Em caso de erro Zod, a resposta é HTTP 400 com `{ "message": "…" }`. Os restantes erros seguem o mesmo envelope `{ "message": "…" }`; os estados usados incluem 401, 403, 404, 409, 413, 429 e 500.
5. Uploads aceitam um ficheiro por pedido, até 8 MB, e apenas os formatos permitidos pelo módulo. Os documentos são servidos por rotas protegidas, não por caminhos públicos de ficheiro.
6. Datas civis usam `YYYY-MM-DD`; instantes usam timestamps ISO 8601. A lógica de negócio e apresentação usa o fuso `Atlantic/Cape_Verde`.

## Mapa das famílias de rotas

O mapa indica as famílias principais; não substitui os schemas nem as verificações de acesso no handler. Os prefixos de módulo são registados com uma verificação de módulo no backend e algumas operações exigem ainda perfil, âmbito, estado ou vínculo próprios.

| Família | Rotas representativas | Fonte dos contratos | Limite de acesso |
|---|---|---|---|
| Sessão e estado | `GET /api/state`; `POST /api/auth/{login,logout,forgot,reset,password}`; `POST /api/notifications/read` | `../apps/api/src/auth-routes.ts`, `../apps/api/src/state.ts`, `../apps/api/src/security.ts` | Sessão e CSRF; estado de conta e módulos |
| Contas e configuração técnica | `POST /api/users`; `PATCH, DELETE /api/users/:id`; `POST /api/users/:id/temporary-password`; `POST /api/departments`; `PATCH /api/settings` | `../apps/api/src/auth-routes.ts`, `../apps/api/src/management-routes.ts` | Perfil administrativo; módulos adicionais quando aplicável |
| Estrutura institucional | `GET /api/institutional/{workspaces,my-units,configuration,review,privilege-review}`; `GET /api/institutional/workspaces/:code`, `/:code/records`, `/:code/records/:id`, `/:code/records/export`; `POST /api/institutional/{initialize,memberships}`; `PATCH, DELETE /api/institutional/workspaces/:code/records/:id`; `POST /api/institutional/memberships/:id/revoke` | `../apps/api/src/institutional-routes.ts`, `../apps/api/src/institutional-access.ts`, `../packages/shared/institutional.ts` | Vínculo vigente à área para dados da área; administração técnica para configuração/revisões; acesso não é herdado entre áreas |
| Integrações | `GET /api/integrations`, `/equipment`, `/equipment/:id/history`, `/tickets`, `/tickets/:id/history`; `POST /api/integrations/tickets`; `GET /api/admin/smtp/check`, `/api/admin/connectors`; `POST /api/admin/smtp/test` | `../apps/api/src/integration-routes.ts`, `../apps/api/src/integrations.ts`, `../apps/api/src/smtp-check-routes.ts`, `../packages/shared/integrations.ts` | Módulo/perfil e âmbito próprio nas integrações; rotas admin exigem papel admin |
| Transportes | `GET /api/availability`, `/api/requests/:id/history`, `/api/files/:id`, `/api/reports`; `POST /api/requests`, `/api/requests/:id/{approve,reject,cancel,depart,return}`, `/api/{vehicles,drivers,files,documents,maintenance,fuel}`; `PATCH /api/{vehicles,drivers}/:id`; `POST /api/vehicles/:id/photo`, `/api/maintenance/:id/complete`; `DELETE /api/{vehicles,users}/:id` | `../apps/api/src/request-routes.ts`, `../apps/api/src/fleet-routes.ts`, `../apps/api/src/management-routes.ts`, `../apps/api/src/report-routes.ts`, `../packages/shared/index.ts` | Módulo Transportes; pedidos próprios ou perfil de gestão, consoante a operação |
| Tarefas | `GET /api/tasks/{workspace,export,:id}`, `GET /api/task-attachments/:id`; `POST /api/tasks`, `/api/tasks/:id/{status,comments,attachments}`, `/api/task-units[/insp-structure]`, `/api/task-grants`; `PATCH /api/tasks/:id`; `DELETE /api/task-grants/:id` | `../apps/api/src/task-routes.ts`, `../apps/api/src/task-profile.ts`, `../packages/shared/tasks.ts` | Módulo Tarefas e participação/grant aplicável; configuração de permissões reservada |
| Stocks | `GET /api/stocks/{workspace,export,location-grants}`, `GET /api/stocks/movements/:id/receipt.pdf`; `POST /api/stocks/{categories,items,locations,movements,location-grants}`; `PATCH /api/stocks/{items,locations}/:id`, `/api/stocks/location-access/:id`; `DELETE /api/stocks/location-grants/:id` | `../apps/api/src/stock-routes.ts`, `../apps/api/src/stock-access.ts`, `../packages/shared/stocks.ts` | Módulo Stocks e, no modo por locais, local/subárvore, vigência e papel; gestão de grants separada |
| Requisições de bens e serviços | `GET /api/procurement/{workspace,workflows}`, `/api/procurement/requisitions/:id`, `/api/procurement/attachments/:id`, `/api/procurement/requisitions/:id/pdf`; `POST /api/procurement/{grants,requisitions}`, `/api/procurement/requisitions/:id/{submit,transition,stock-check,record,attachments}`; `PUT /api/procurement/workflows/:type`; `PATCH, DELETE /api/procurement/grants/:id`; `PATCH /api/procurement/requisitions/:id` | `../apps/api/src/procurement-routes.ts`, `../packages/shared/procurement.ts` | Módulo, titularidade, grant vigente, origem e estado do processo |
| Processos | `GET /api/processes/{workspace,leave-map,:id}`, `/api/processes/documents/:id`, `/api/processes/:id/pdf`, `/api/processes/export/leave`; `POST /api/processes/{grants,types}`, `/api/processes/:id/{submit,action,documents}`; `PUT /api/processes/{types,leave-accounts,holidays}`; `PATCH /api/processes/:id`, `/api/processes/grants/:id`; `DELETE /api/processes/grants/:id` | `../apps/api/src/process-routes.ts`, `../packages/shared/processes.ts` | Módulo, titularidade ou grant por tipo/departamento, confidencialidade e estado |

Para descobrir o contrato exato de uma rota, consultar o handler correspondente em `apps/api/src/*-routes.ts` e o schema usado por ele. Respostas de sucesso não têm um envelope global uniforme: algumas rotas devolvem o recurso, outras `{ message }`, listas tipadas ou um fluxo de ficheiro. Consumidores devem seguir o contrato da rota, não assumir um formato global.

`POST /api/integrations/tickets` aceita `subject`, `message` e `topicId`/`priorityId` positivos opcionais; campos desconhecidos são recusados e a identidade do requisitante vem da sessão. `GET /api/admin/smtp/check` verifica apenas conectividade TCP, não autenticação, TLS ou entrega. `POST /api/admin/smtp/test` aceita objeto vazio e coloca uma mensagem na fila para o email do administrador autenticado; não é um destinatário livre. Ambos requerem revisão e validação no ambiente aprovado.

## Paginação e exportação

- Os registos institucionais usam `page` e `pageSize` (12, 24 ou 48); a resposta informa `total`, `page`, `pageSize` e `pageCount`.
- A exportação dos registos institucionais aceita CSV ou JSON e limita cada resposta a 5.000 registos, com metadados de truncagem.
- Outros módulos têm filtros e limites próprios; não assumir que paginação ou limites são uniformes entre famílias.
- Uma exportação não amplia a autorização da consulta. Filtros, âmbito e confidencialidade devem ser aplicados no backend em cada rota.

## Estratégia de compatibilidade e versionamento

1. Preservar as rotas atuais sem prefixo enquanto forem consumidas pela aplicação web. Não renomear em massa para `/api/v1`, pois isso quebraria os clientes atuais sem oferecer compatibilidade real.
2. Tratar como alteração incompatível: remover/renomear rotas ou campos, tornar obrigatório um campo antes opcional, mudar enums/estados, semântica de autorização, códigos de erro ou formato de resposta.
3. Alterações aditivas também exigem revisão de consumidores: clientes que rejeitam campos desconhecidos ou enums novos podem ser afetados.
4. Uma quebra futura deverá ser publicada em paralelo sob `/api/v2`, mantendo a superfície anterior durante uma janela de migração acordada com os consumidores e a operação. Não fixar prazo de descontinuação antes dessa validação.
5. Cada rota deve documentar método, caminho, autenticação/CSRF, autorização, parâmetros, schema de pedido, respostas de sucesso, erros relevantes, limites e efeitos laterais. Mudanças de contrato devem incluir testes de regressão da rota e autorização.

## Avaliação de OpenAPI

OpenAPI 3.1 é adequado para descrever consumidores externos, mas ainda não deve ser introduzido como uma segunda definição manual. Atualmente os schemas estão distribuídos por Zod partilhado e schemas inline, as rotas são registadas em vários plugins e as respostas não estão tipadas/descritas de forma uniforme. Um ficheiro OpenAPI escrito à mão divergiría facilmente do backend.

**Decisão:** manter os schemas Zod como fonte de validação e documentar primeiro o contrato atual. Antes de publicar OpenAPI, fazer uma prova de conceito que gere JSON Schema/OpenAPI 3.1 a partir das definições Zod, cubra respostas e erros e mantenha as mesmas regras de autorização no servidor. Avaliar o encaixe com Fastify e a manutenção antes de adicionar dependências. A especificação gerada não deve ser pública por omissão; decidir autenticação e exposição com a operação.

## Lacunas conhecidas

- Esta referência é um mapa de contratos, não um OpenAPI completo nem uma lista exaustiva de todos os campos e códigos por rota.
- Não há consumidores externos versionados ou política de descontinuação validada.
- As rotas não têm schemas de resposta consistentes para gerar um contrato integral.
- A autorização continua específica por módulo; este documento não substitui testes negativos nem cria direitos de acesso.
