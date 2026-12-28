# Matriz de perfis e permissões

## Regras desta entrega

Acesso a uma área = vínculo em vigor numa unidade do seu âmbito + unidade e ascendentes ativos/vigentes + área ativa. O espaço Conselho exige vínculo na própria unidade. Nas demais áreas, o âmbito termina ao encontrar outra área: um membro do Conselho não ganha os espaços SAF, Laboratórios, Investigação ou Cooperação. Vínculos em subunidades SAF abrem o espaço SAF; vínculo no Observatório abre somente esse espaço.

Um utilizador pode acumular vínculos, com responsabilidades e períodos diferentes. A troca de contexto não altera `users.modules`, `task_grants`, `process_grants`, `procurement_grants`, perfis de Stocks ou de integrações. O campo responsabilidade é descritivo; não executa aprovações. Não são inferidas competências legais.

| Operação | Sem vínculo | Membro vigente | Administrador sem vínculo |
|---|---|---|---|
| Listar / abrir painel de área | Não | Só respetivas áreas | Não |
| Consultar contagens de área | Não | Só pessoais e nos módulos autorizados | Não |
| Usar módulo comum | Permissão antiga do módulo | Permissão antiga do módulo | Permissão antiga do módulo |
| Aprovar / executar requisição | Grant antigo e estado adequado | Grant antigo e estado adequado | Sem novos poderes |
| Alterar cadastro e vínculos | Não | Não | Sim, com auditoria |
| Consultar conteúdo reservado por ser membro do CD | Não | Não | Sem novos poderes |

## Perfis existentes preservados

| Domínio | Política atual |
|---|---|
| Transportes | Funcionário consulta pedidos próprios; manager/admin gere frota e decisões |
| Tarefas | Participantes, chefias por unidade/subárvore, board explícito; admin técnico não ganha participação automaticamente |
| Stocks | Modo histórico conserva viewer/manager e gestão administrativa; modo por locais exige atribuições vigentes, incluindo administradores, com consulta/gestão separadas |
| Requisições | solicitante, department_manager, administrative, finance, authorizer, procurement, receiver e estados parametrizados |
| Processos | funções com âmbito por tipo/departamento e vigência/fundamento; documentação reservada com regras próprias |
| Integrações | módulo e integration_role; visibilidade própria/funcional segundo o conetor |

## Auditoria técnica e controlo funcional

O painel técnico requer perfil `admin` e apresenta apenas eventos de contas, departamentos e configurações autorizadas pelo módulo ativo na conta. Não inclui eventos de tarefas, processos, stocks, requisições ou registos das áreas, mesmo quando o administrador técnico tem acesso ao respetivo módulo. Não existe exportação de auditoria funcional. A concessão de mandatos funcionais foi adiada até a autoridade institucional ser validada; por isso, os respetivos eventos permanecem fechados e SP-11.05 continua pendente.

A demonstração de mandatos é apenas uma simulação de interface em memória, sem persistência, endpoint de concessão, consulta de auditoria real ou alteração de permissões. Só é exposta com `INSP_MANDATE_DEMO=1`, fora de produção e com uma `DATABASE_URL` PostgreSQL cujo nome termina em `_test`. O cenário pedido para avaliação mostra todos os membros fictícios do Conselho a consultar todos os módulos, incluindo exemplos confidenciais e de auditoria funcional, e a gerir mandatos. Isto não determina nem altera a política institucional: o acesso real continua restrito até validação do Conselho. A simulação também não concede poderes para aprovar ou alterar registos dos módulos.

## Casos negativos automatizados

Membro Laboratórios não abre SAF; duas atribuições não concedem módulos; funcionário não configura estrutura nem revoga vínculos; administrador sem vínculo não abre painel de direção; membro CD não herda espaços subordinados; vínculo futuro, expirado ou revogado falha; unidade expirada/inativa falha; ciclos e datas invertidas falham. As novas rotas herdam testes existentes de autenticação, CSRF e troca inicial.

## Limites a resolver

A revisão do cadastro em `/api/institutional/review`, incluindo `?download=1`, exige perfil administrativo. Uma conta sem sessão recebe 401 e uma conta autenticada sem esse perfil recebe 403. O relatório é apenas de consulta; não concede acesso a áreas, módulos ou funções. A exportação contém nomes e responsabilidades e deve acompanhar as regras institucionais de guarda da evidência.

Não existe ainda uma política RBAC/ABAC única para todos os recursos. T11 não está universalmente satisfeito: poderes históricos de administradores e board de Tarefas precisam de revisão institucional e migração própria. Delegações de decisão com alçada, prazo e segregação de funções estão pendentes; não se deve representar um vínculo descritivo como delegação. A concessão técnica de um vínculo é auditada e não substitui autorização administrativa documentada.

## Origem institucional de uma requisição

| Operação | Exigência adicional |
|---|---|
| Escolher origem explícita ao criar | Vínculo próprio vigente na unidade, ascendência ativa/vigente e encaminhamento configurado |
| Alterar a origem antes da primeira submissão | Pedido próprio em rascunho, nova origem autorizada; histórico da alteração |
| Editar / reenviar pedido com origem explícita | Pedido próprio editável e vínculo atual na origem registada |
| Trocar origem de pedido já submetido ou devolvido | Proibido, mesmo com vínculo nas duas unidades |
| Consultar / decidir como chefia, SAF ou autoridade | Grants de Requisições existentes, departamento capturado e estado adequado |
| Ler histórico próprio após revogação do vínculo | Mantido; a revogação não elimina o pedido nem altera a titularidade |

O endpoint `GET /api/institutional/my-units` e `origin_units` no workspace de Requisições devolvem só unidades com vínculo próprio atual; não expandem o âmbito para outras unidades. A revogação e as gravações de origem usam o mesmo bloqueio transacional do cadastro. Pedidos antigos e pedidos sem origem explícita mantêm a regra anterior do departamento principal capturado na criação.

## Vigência das funções de Requisições — 026

As atribuições anteriores mantêm função e âmbito, sem preenchimento fictício de autor, data ou fundamento. Novas atribuições exigem fundamento (10–1000 caracteres), autor técnico registado e, quando aplicável, início/fim em datas de Cabo Verde. Sem início, o acesso é imediato; sem fim, mantém-se até revogação. O fim é inclusivo. Datas invertidas ou fim já passado são recusados na criação/edição.

O backend aplica `não revogada ∧ início atingido ∧ fim não ultrapassado` à leitura de pedidos alheios, decisões, registos de etapa, documentos, PDF, listagem, funções pessoais e destinatários de novas notificações. O requerente conserva a consulta dos próprios pedidos. Ter outra função vigente continua a conceder apenas o acesso correspondente; expirar uma função não revoga as restantes.

Só administrador com o módulo pode gerir atribuições. A edição muda apenas fundamento e vigência, exigindo `expected_version`; conta, função e departamento não são transferíveis por esse endpoint. Revogação exige motivo e versão atual, guarda autor/data/motivo e não elimina a linha. Atribuições revogadas não podem ser reativadas por edição; uma nova concessão cria outro registo e exige novo fundamento. Duplicações não revogadas continuam impedidas. A auditoria conserva os valores anteriores e novos.

O bloqueio da conta destinatária serializa a alteração/revogação com ações em curso. A mudança afeta as verificações seguintes; uma operação já autorizada pode terminar antes de uma revogação concorrente. A expiração é verificada em cada consulta e ação, sem depender de reiniciar sessões ou de um worker.

Isto implementa vigência técnica de atribuições, sem criar poderes legais de delegação, alçada financeira, substituição de titular ou uma política global de segregação. Esses requisitos continuam dependentes de validação institucional.


## Stocks — modo por locais e migração de privilégios

A migração 031 separa a compatibilidade histórica do acesso por atribuição. Ausência de grants vigentes no modo por locais produz âmbito vazio, sem fallback global. Criação de grant ativa esse modo; revogação/expiração conservam-no. Conta, módulo, vigência e locais/superiores ativos são verificados no servidor. Gestão exige papel de gestor em todos os locais de um movimento; um perfil histórico de gestor não ultrapassa um grant apenas de consulta no modo por locais.

O mesmo âmbito protege quantidades, CSV, PDF e indicadores. Atuar como administrador não ultrapassa o modo da conta. Gerir metadados de permissões exige administrador com Stocks, mas não dá saldos globais. Repor modo histórico exige fundamento e versão e é auditado. A matriz detalhada e as regras de herança estão em [Acessos de Stocks](INSP_ACESSOS_STOCKS.md).

A possibilidade de migrar contas não equivale à migração real e aceite de todas elas. O T11 permanece parcial: contas mantidas no modo histórico e poderes noutros módulos precisam de revisão institucional. Não há atribuição automática a partir de unidade, cargo, vínculo ao Conselho ou departamento principal.
