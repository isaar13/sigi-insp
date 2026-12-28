# Arquitetura funcional e técnica

## Continuidade

A stack, as URLs e os fluxos existentes são preservados. A API continua a servir o frontend React no mesmo domínio. Não se introduzem serviços externos, microserviços nem dependências. Alterações locais, sem publicação nem migração operacional automática.

`task_units` passa a ser o cadastro comum de unidades, com nome, superior, departamento de compatibilidade, tipo, estado e vigência. A designação histórica da tabela é preservada para manter FKs, tarefas e permissões. `departments` continua a suportar os módulos antigos; a associação é explícita, sem fusões por semelhança de nomes.

`institutional_workspaces` associa cada espaço à unidade orgânica. `institutional_memberships` regista utilizador, unidade, responsabilidade, fundamento, vigência, autor e eventual revogação. Nenhum vínculo é inferido do email, departamento, perfil técnico ou cargo nominal.

| Área | Unidade / enquadramento | Núcleo partilhado | Capacidades específicas ainda por validar |
|---|---|---|---|
| Conselho Diretivo | Órgão de direção | Serviços previamente autorizados | Deliberações, reuniões, despachos, projetos estratégicos |
| SAF | Serviço; RH e Gestão Administrativa, Financeira e Patrimonial como subunidades | Requisições, Stocks, Património, Transportes, Processos | RH completo, contratos, acompanhamento financeiro |
| Investigação | Serviço de Investigação, Ciência, Inovação e Formação | Serviços previamente autorizados | Projetos científicos, equipas, protocolos, publicações, financiamentos |
| Laboratórios | Serviço de Laboratórios de Saúde Pública (designação existente no cadastro) | Requisições, Stocks, Património, TIC, Tarefas conforme acesso | Recursos laboratoriais, manutenção/calibração, atividade |
| Observatório | Unidade operacional sob Vigilância em Saúde; não é criado um departamento | Serviços previamente autorizados | Indicadores, fontes, relatórios, publicações e estatística autorizada |
| Cooperação | Gabinete; agrupamento visual Gabinetes não é transformado em órgão | Serviços previamente autorizados | Parceiros, acordos, protocolos, compromissos e projetos |

A preparação cria as unidades necessárias às seis áreas, Vigilância e as duas subunidades SAF. Novas unidades recebem as ligações do organograma fornecido. Unidades existentes mantêm o superior, incluindo raízes antigas; deve reconciliar-se esse cadastro explicitamente antes do piloto, avaliando o efeito nos escopos de Tarefas. Hierarquias divergentes já preenchidas ou designações duplicadas interrompem a preparação integralmente. Não são cadastrados titulares nem atribuídas competências legais.

## Navegação e páginas

- Início: áreas atribuídas e catálogo de serviços autorizado.
- O meu trabalho (`/meu-trabalho`): atalhos pessoais e notificações por ler.
- Serviços institucionais: módulos únicos existentes, com navegação detalhada no serviço atual.
- Áreas institucionais (`/areas/{codigo}`): conselho, saf, investigacao, laboratorios, observatorio, cooperacao, visíveis conforme vínculo.
- Administração do sistema: estrutura e vínculos (`/administracao/estrutura`), contas/configuração e auditoria existentes.

Os painéis apresentam contagens reais de tarefas abertas em que o utilizador participa, limitadas à área, e requisições próprias abertas cujo departamento esteja associado a essa área. Não são métricas globais da unidade. Sem associações validadas, mostram zero com a qualificação explícita. Não leem processos de RH ou documentação médica para gerar estatísticas. Capacidades específicas são estados de planeamento explícitos, sem botões que simulem operações inexistentes.

## API adicionada

| Método / rota | Regra |
|---|---|
| GET `/api/institutional/workspaces` | Apenas áreas com vínculo atual, unidade e ascendentes ativos e vigentes |
| GET `/api/institutional/workspaces/:code` | Mesma regra, inclusive chamadas diretas; contagens pessoais e capacidades pendentes |
| GET `/api/institutional/configuration` | Administrador técnico; metadados de unidades, áreas e vínculos |
| POST `/api/institutional/initialize` | Administrador; preparação explícita, transacional e idempotente |
| POST / PATCH `/api/institutional/units[/:id]` | Administrador; validação de hierarquia, ciclos, vigência e dependências |
| POST `/api/institutional/memberships` | Administrador; utilizador ativo, unidade ativa, responsabilidade, fundamento e vigência |
| POST `/api/institutional/memberships/:id/revoke` | Administrador; preserva vínculo e audita revogação |

As áreas autorizadas também integram `/api/state`. Todas as mutações herdam sessão, proteção CSRF/origem e bloqueio de palavra-passe temporária. Inicialização e edição orgânica usam o mesmo advisory lock das unidades de Tarefas. As consultas SQL são parametrizadas. O frontend usa o catálogo partilhado e estados de carregamento/erro; os serviços continuam a aplicar as próprias regras no servidor.

## Continuação da Fase 2 — Requisições com origem institucional

A migração 025 estende a única tabela de requisições com origem explícita e nome registado. O vínculo é validado no servidor através de `institutional-access.ts`, que partilha com os painéis a definição de unidade ativa/vigente e respetiva ascendência. O catálogo de origens está disponível em `/api/institutional/my-units` e no workspace do módulo. Não é criado outro módulo de requisições por área.

O seletor distingue o serviço principal das unidades de vínculo. O formulário bloqueia a origem após submissão; o backend verifica a mesma restrição em edições diretas. Detalhes, pesquisa e PDF incluem o nome de origem registado. Os indicadores passam a usar a origem explícita; só nos pedidos sem essa informação recorrem à associação antiga do departamento. Renomear uma unidade ou mudar a associação administrativa não apaga a origem nem move pedidos já submetidos.

As consultas de tarefas, RH, Stocks e os conetores mantêm as suas políticas anteriores. Não foi implementada uma autorização global implícita através da origem ou do vínculo institucional.

## Atribuições funcionais com vigência e histórico — 026/027

`procurement_grants` passa a guardar fundamento, datas de vigência, autoria, metadados de revogação e versão. As rotas administrativas mantêm os caminhos, mas exigem fundamento em novas concessões, versão nas alterações e motivo/versionamento na revogação. O formulário reutiliza o componente de datas existente. A política de vigência é única nas verificações de consulta/ação e na seleção dos destinatários de novas notificações.

As linhas revogadas continuam no cadastro e na auditoria; nova concessão cria outra identidade. Editar vigência preserva utilizador, função e serviço. O início/fim são datas inclusivas no calendário de Cabo Verde. As atribuições anteriores sem datas/fundamento continuam identificadas como antigas, com âmbitos preservados.

A revogação de `institutional_memberships`, conforme a migração 027 já presente, passou a ter formulário de motivo na interface, com autor/data e fundamento mantidos na consulta administrativa. Esta correção integra o contrato da API e a interface e não atribui competências de tramitação ao vínculo institucional.

## Revisão administrativa do cadastro

`GET /api/institutional/review` acrescenta um retrato administrativo de áreas, unidades, vínculos e pontos para reconciliação. Reutiliza o CTE de unidades vigentes e âmbitos da autorização institucional; não cria uma política de acesso alternativa. As consultas decorrem numa transação curta `REPEATABLE READ, READ ONLY`, com limite de duração por consulta, para manter as contagens e estados no mesmo retrato. A referência temporal é `CURRENT_DATE` em Cabo Verde.

O parâmetro opcional `download=1` devolve o mesmo tipo de relatório como anexo JSON. A exportação consulta novamente o cadastro; não exporta uma cópia congelada do painel anterior. Consulta e exportação exigem administrador e não escrevem dados. O relatório não contém palavras-passe, sessões, emails ou documentos. Inclui nomes e responsabilidades já disponíveis à administração.

As contagens por área distinguem pessoas de atribuições: múltiplos vínculos vigentes contam uma pessoa uma vez. Vínculos programados, terminados, revogados ou suspensos não contam. A cadeia superior indisponível suspende o acesso, e o Conselho não transmite acesso a outras áreas. As contagens de permissões de Tarefas são apenas as atribuições diretamente ligadas à unidade; funções globais e todos os efeitos de alterações hierárquicas não estão simulados.


Os dois indicadores de Tarefas exigem esse módulo na conta administrativa; sem ele devolvem `null`. As tarefas abertas contadas limitam-se à participação do próprio utilizador como criador, executor, supervisor ou acompanhamento CD. Não há contagem global de tarefas por ser administrador. As permissões diretamente ligadas às unidades são metadados de configuração, disponíveis ao administrador com Tarefas.
