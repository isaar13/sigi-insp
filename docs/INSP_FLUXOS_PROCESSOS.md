# Fluxos e estados

## Requisições: implementação existente preservada

Uma requisição mantém `procurement_requisitions.id`, código e um só conjunto de itens, eventos e anexos. As áreas encaminham para `/requisicoes`; não há cópias por unidade.

Fluxo padrão já parametrizado: `draft → validation → administrative_review → financial_review → awaiting_authorization → authorized → in_acquisition → in_reception → completed`. As etapas dependem do tipo e de `procurement_workflows`. Papéis respetivos: solicitante, chefia do departamento, administrativo, financeiro, autorizador, aquisição e receção. Estados alternativos `returned`, `rejected` e `cancelled` preservam o histórico. Usar as transições e validações existentes da API; a navegação institucional não as contorna.

A especificação propõe validar necessidade → análise SAF → decisão competente → execução/entrega → encerramento. A correspondência está preparada pelo fluxo existente, mas não é prova de que as alçadas, segregação de funções e intervenientes estejam institucionalmente validados. Não se atribuem grants automaticamente. Falta testar um piloto real Laboratório → chefia → SAF → decisor com as competências aprovadas. Aprovação interna não substitui contratação pública, cabimento, fiscalização ou assinatura legal.

## Suporte TIC

Existe integração com osTicket e histórico de pedidos. O circuito proposto é Aberto → Triagem → Em atendimento → A aguardar utilizador/terceiro → Resolvido → Encerrado, com reabertura controlada. Não foi criado um motor paralelo nem alterado o estado dos pedidos externos. Mapear categorias, prioridades, técnicos e permissões do serviço antes de implementar novas transições.

## Património

Existe integração com Snipe-IT, equipamentos e histórico. O fluxo proposto é Pedido de atribuição/transferência → Validação patrimonial → Entrega com termo → Atualização de responsável/localização → Histórico. Não foram executadas transferências ou abates nem duplicados os ativos. O circuito de abate e competências permanecem por definir.

## Vínculos e cadastro

Vínculo criado com fundamento e vigência → vigente na data local de Cabo Verde → expirado ou revogado. A revogação guarda o registo e um evento de auditoria. Vínculos futuros não autorizam acesso. A data final é inclusiva. Unidades também têm estado e vigência. Alterar a hierarquia exige ausência de ciclos e superior ativo; desativação exige resolver subunidades ativas e tarefas pendentes. A configuração do cadastro altera metadados, sem mover processos históricos.

## Futuro

Projetos: Proposto → Em avaliação → Aprovado → Em execução → Suspenso → Concluído → Arquivado. Este circuito é uma proposta, sem implementação operacional nesta entrega. Documentos transversais classificados, delegações, aprovações com alçada e notificações interáreas unificadas exigem desenho funcional e testes adicionais.

## Continuação — origem institucional em Requisições (025)

O formulário permite escolher uma unidade com vínculo próprio vigente, incluindo quando o utilizador tem várias atribuições. O servidor consulta esse vínculo e a atividade/vigência de toda a ascendência; o perfil de administrador não dispensa esta verificação. A unidade precisa de encaminhamento configurado por associação explícita ao departamento usado nas permissões antigas. Unidades sem essa associação aparecem indisponíveis no seletor.

A criação guarda `origin_unit_id`, o nome da unidade nesse momento e o departamento de encaminhamento. O evento de criação e as submissões guardam essa origem no histórico. Antes da primeira submissão, o requerente pode corrigir a origem; a mudança fica num evento e recalcula o departamento de encaminhamento. Se a associação mudar entretanto, a primeira submissão exige voltar a guardar o rascunho. Depois de submetido, o pedido mantém unidade, nome registado e departamento, inclusive nas devoluções: não pode ser deslocado para outra chefia alterando a origem.

Correções e reenvios de pedidos com origem explícita exigem vínculo atual na mesma unidade. A revogação preserva o acesso ao histórico próprio e não apaga o pedido. A consulta e a tramitação pela chefia/SAF/aprovador continuam dependentes dos grants existentes, nunca do simples vínculo à área. Novas atribuições de competência não são inferidas.

Pedidos sem origem explícita mantêm a compatibilidade com o departamento capturado na criação. Alterar o departamento principal do utilizador não move esses pedidos ao editar. Não se preenchem origens antigas por suposição.

O ensaio automatizado usa requisitante, chefia do Laboratório, SAF, autoridade, executor e rececionista distintos. Verifica também que a autoridade não executa a etapa seguinte sem a função própria, que o SAF não decide a etapa da autoridade, que um chefe de outro departamento não consulta o pedido e que o administrador técnico sem grant não lê o conteúdo. Este ensaio técnico não substitui a validação institucional das alçadas ou o piloto com utilizadores reais.

## Ciclo das atribuições funcionais de Requisições

Concessão fundamentada → programada (se o início for futuro) → vigente → expirada ou revogada. A expiração é avaliada pelo servidor em cada consulta/ação; não exige encerrar a sessão. A data final inclui todo o dia de Cabo Verde. Alterar datas ou fundamento exige a versão corrente e gera auditoria com valores anteriores/novos. Utilizador, função e serviço não mudam por essa operação.

Revogação exige motivo e versão; conserva a identidade e o registo. Nova concessão depois da revogação cria outra identidade. A titularidade dos pedidos não muda: o requerente continua a consultar os seus processos. Uma função futura, expirada ou revogada não concede acesso a pedidos alheios, PDF, anexos, decisões ou registos de etapa. Novas notificações respeitam a mesma vigência. Mensagens já emitidas anteriormente mantêm o seu histórico; não são apagadas retroativamente.

Os vínculos institucionais também têm revogação fundamentada com motivo, ator e data; não devem ser confundidos com atribuições de tramitação. A perda do vínculo bloqueia novas gravações na origem institucional explícita, preservando o histórico próprio.
