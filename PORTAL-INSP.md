# Portal de Gestão Institucional INSP

O acompanhamento das entregas está em [SPECS-INSP.md](SPECS-INSP.md): requisitos, tarefas concluídas/pendentes, dependências e critérios de aceitação. O detalhe/histórico e a paginação já constam como implementados nas specs. O acesso de Stocks por local e a migração explícita por conta estão implementados (SP-08.05). A próxima frente é a auditoria por mandato/âmbito (SP-11.05); a configuração real dos acessos continua sujeita a validação institucional.

## Estado atual — 19/11/2026

A aplicação ativa mantém React/TypeScript, API Fastify, PostgreSQL e worker, com uma sessão comum e módulos autorizados individualmente. As secções seguintes registam a evolução histórica; esta síntese descreve o estado atual.

| Componente | Implementado | Limites / próxima validação |
|---|---|---|
| Transportes | Pedidos, frota, motoristas, calendário, utilização, manutenção, relatórios e documentos | Manter cadastros e permissões operacionais validados |
| Tarefas | Unidades, participantes, chefias, prazos, histórico e relatórios | O perfil Conselho Diretivo deste módulo tem política própria; não concede outros acessos |
| Stocks | Catálogo, saldos, lotes, movimentos e locais hierárquicos | Verificação de stock em Requisições é declarativa; não há reserva automática |
| Requisições | Fluxos por tipo, referências por etapa, origem institucional explícita e histórico único | Alçadas e acumulação de funções precisam de validação institucional |
| Processos | Protocolo, férias, ausências, anexos protegidos e permissões por função/tipo/serviço | Não substituir avaliação institucional dos fluxos ou políticas de retenção |
| Património e Suporte TIC | Conetores existentes para Snipe-IT e osTicket, equipamentos e pedidos autorizados | As plataformas mantêm os seus registos e autenticação próprios |
| Estrutura institucional | Unidades com tipo/vigência; seis áreas configuráveis; vínculos múltiplos e revogáveis; painéis pessoais | O vínculo à área não atribui competências de tramitação; rever enquadramento das raízes antigas |
| Atribuições em Requisições | Fundamento, início/fim de vigência, alteração por versão e revogação com histórico | Delegações legais e limites financeiros não são deduzidos pelo sistema |

A navegação organiza **Início**, **O meu trabalho**, **Serviços institucionais**, **Áreas institucionais** e **Administração do sistema**. As áreas iniciais são Conselho Diretivo, SAF, Investigação, Laboratórios, Observatório e Cooperação. São espaços da interface associados ao cadastro orgânico; não criam departamentos nem conferem poderes de aprovação. Os módulos transversais mantêm registos únicos.

As migrações 024/025 introduziram a estrutura institucional e a origem explícita de Requisições. A 026 acrescenta vigência e revogação das funções desse módulo; a 027 regista motivo e autoria nas revogações de vínculos institucionais; a 028 adiciona o cadastro comum de registos específicos das áreas. A base local foi atualizada após backup, restauro de ensaio e comparação dos dados anteriores; estas migrações não atribuem competências. O arranque verifica migrações pendentes antes de abrir a API. Existe também uma configuração local em `predev`/`prestart` que associa `admin@insp.test` ao Conselho Diretivo; esse vínculo de desenvolvimento é distinto de uma função de aprovação e não constitui validação da composição real do Conselho.

A configuração orgânica e os vínculos devem ser revistos em **Administração do sistema → Estrutura e vínculos**. Em **Requisições → Permissões**, novas atribuições exigem fundamento; a vigência é opcional. A data final é inclusiva no horário de Cabo Verde. A função e o serviço de uma atribuição existente são preservados ao editar o prazo; mudanças de competência exigem revogar e registar nova atribuição autorizada. Revogação exige fundamento e mantém o registo. Atribuições antigas sem metadados mantêm o acesso e são identificadas para revisão, sem autores, datas ou fundamentos inventados.

Em **Estrutura e vínculos → Revisão do cadastro e vínculos → Gerar revisão**, a administração pode consultar áreas sem membros vigentes, unidades fora de vigência/âmbito, departamentos em falta, designações repetidas e estados dos vínculos. A revisão mostra hierarquia e contagens de permissões de Tarefas/tarefas abertas em que o administrador participa para apoiar a avaliação, sem simular todos os efeitos de uma alteração. Permite filtrar vínculos e exportar uma revisão atual em JSON. Não altera cadastros nem atribui competências. O [roteiro do piloto SAF/Laboratórios](docs/INSP_ROTEIRO_PILOTO.md) prepara os cenários e a recolha de evidências; a execução e a aceitação reais permanecem pendentes.

Os painéis das seis áreas incluem um cadastro próprio de registos por tipo: aprovações, projetos, equipamentos, indicadores, parceiros e outros tipos associados a cada espaço. Os utilizadores podem criar, editar, filtrar e arquivar registos apenas quando têm vínculo vigente na área. Este cadastro não substitui os módulos transversais e não define automaticamente fluxos de aprovação ou competências legais.

Prioridades seguintes: reconciliar a hierarquia e os vínculos reais, validar alçadas/delegações e segregação de funções, realizar o piloto SAF/Laboratórios e definir requisitos dos módulos específicos. Ciência, Cooperação, indicadores de saúde, contratos e RH completo não estão apresentados como operações concluídas. Não houve implantação no servidor remoto nesta continuação.

O [relatório de implementação](docs/INSP_RELATORIO_IMPLEMENTACAO.md), o [diagnóstico](docs/INSP_DIAGNOSTICO_TECNICO.md), a [matriz de permissões](docs/INSP_MATRIZ_PERMISSOES.md) e o [plano de migração](docs/INSP_PLANO_MIGRACAO.md) detalham as evidências e limitações.

## Histórico da primeira versão integrada


A aplicação React existente passa a ter uma entrada institucional em `/`, com os módulos **Gestão de Transportes** (`/transportes`), **Gestão de Tarefas** (`/tarefas`) e **Gestão de Stocks** (`/stocks`). O seletor do cabeçalho muda de módulo sem terminar a sessão. A conta, a palavra-passe, a recuperação de acesso, as notificações e a administração técnica são comuns.

As rotas anteriores de Transportes, como `/pedidos`, `/agenda`, `/viaturas` e `/operacoes`, continuam disponíveis. A base de dados, os registos reais e as credenciais existentes são preservados. A interface Flask antiga em `templates/` não é a aplicação ativa e não foi alterada.

## Tarefas disponíveis

- Painel, todas as tarefas acessíveis, minhas tarefas, em atraso e executadas.
- Código único, título, descrição, resultado esperado, unidade, responsável, supervisor opcional, acompanhamento CD opcional, prioridade e prazo.
- Estados **Por executar**, **Em andamento** e **Executada**.
- Nota obrigatória na conclusão; reabertura por chefia, com justificação obrigatória.
- A área de executadas é uma vista dos mesmos registos. O histórico não é apagado.
- Filtros por pesquisa, estado, unidade, prioridade, responsável e intervalo de prazo. Escolher um serviço inclui as suas subunidades; as designações apresentam a hierarquia para distinguir unidades com nomes semelhantes.
- Indicadores por estado e por unidade, execução percentual, tarefas executadas no prazo e em atraso. A seleção de responsável permite acompanhar a sua carga de trabalho.
- Exportação CSV em português, com os mesmos filtros e permissões. Campos que possam ser interpretados como fórmulas são neutralizados.
- Comentários, anexos PDF/PNG/JPEG até 8 MB, histórico com autor, data e alterações de planeamento.
- Avisos internos de atribuição; lembrete diário aos intervenientes quando faltam até sete dias ou quando o prazo foi ultrapassado. Não há duplicação no mesmo dia. A conclusão interrompe os lembretes.
- Os emails usam a fila e o SMTP existentes. Sem SMTP, a aplicação e as notificações internas funcionam; os emails aguardam configuração.
- Datas em `dd/mm/aaaa` e horas de Cabo Verde. O seletor de datas é o mesmo utilizado em Transportes.

## Acesso por módulo

Em **Administração → Editar utilizador → Módulos autorizados**, o administrador pode selecionar **Gestão de Transportes**, **Gestão de Tarefas**, **Gestão de Stocks**, ou uma combinação desses módulos. A mesma seleção existe ao criar uma conta. As novas contas começam com apenas Transportes selecionado; o administrador escolhe os acessos pretendidos antes de guardar.

As contas anteriores à migração 009 mantêm inicialmente os dois módulos. Nenhuma conta existente foi restringida automaticamente. Os perfis de funcionário, gestor de frota, chefia ou Conselho Diretivo só têm efeito no respetivo módulo autorizado. O perfil administrativo não contorna os limites de acesso aos módulos.

- O portal apresenta apenas os cartões permitidos; o seletor e os menus seguem a mesma seleção.
- Uma ligação direta a um módulo não autorizado apresenta uma mensagem e os módulos disponíveis.
- A API devolve 403 para operações e ficheiros do módulo não autorizado, incluindo para administradores.
- O estado comum não envia dados da frota nem configurações de Transportes a contas com apenas Tarefas.
- Notificações e auditoria são filtradas por módulo. Os avisos comuns de conta continuam disponíveis.
- O worker respeita os módulos atuais e verifica novamente a autorização antes de enviar emails de um módulo. Emails ainda não enviados de um módulo retirado são cancelados, preservando o registo na fila.
- Alterar uma conta termina as suas sessões; no próximo início de sessão aplicam-se os novos acessos.
- Antes de retirar Transportes, é necessário resolver pedidos pendentes e viagens por concluir da conta. Antes de retirar Tarefas, é necessário reatribuir as tarefas abertas em que participa. Os históricos são preservados.
- Uma conta deve ter pelo menos um módulo. Para suspender todo o acesso, desative a conta. A própria conta e o último administrador continuam protegidos.

A gestão de contas e departamentos é comum e continua disponível para administradores, mesmo com apenas um módulo. A configuração da frota exige acesso a Transportes; a configuração das unidades e permissões de Tarefas exige acesso a Tarefas. As permissões de chefia guardadas não concedem acesso a uma conta que deixou de ter esse módulo.

## Permissões

As permissões são verificadas na API, incluindo consulta, escrita, exportação e descarga de anexos. Esconder menus não é o mecanismo de autorização.

| Acesso em Tarefas | Consulta | Operações |
| --- | --- | --- |
| Colaborador | Tarefas em que é criador ou interveniente | O executor, supervisor ou membro CD designado pode atualizar o estado, concluir com nota, comentar e anexar |
| Diretor de serviço | Serviço atribuído ao utilizador e subunidades | Registar, atribuir, editar planeamento, atualizar, concluir e reabrir com motivo |
| Coordenador de serviço | Serviço ou unidade atribuída ao utilizador e subunidades | As mesmas operações de chefia, dentro desse âmbito |
| Conselho Diretivo | Gestão institucional de Tarefas | Consulta, criação, atribuição, edição, atualização de estados, conclusão e reabertura de tarefas em todos os serviços ativos; acesso a comentários, anexos, histórico, relatórios e exportação |
| Administração técnica | Unidades, contas e permissões | Configuração e auditoria técnica; sem consulta automática de todas as tarefas |

Um gestor de frota não recebe automaticamente permissões de chefia em Tarefas. Uma conta pode acumular funções diferentes nos dois módulos. O administrador pode atribuir uma permissão explícita à sua própria conta; essa atribuição fica auditada.

O Conselho Diretivo pode atribuir tarefas a qualquer conta ativa com acesso a Tarefas. Diretores atribuem a coordenadores e colaboradores do seu serviço e subunidades; coordenadores atribuem a colaboradores da sua área. As chefias também podem assumir a execução de tarefas próprias. Uma subunidade pode utilizar colaboradores do serviço superior quando estes estão dentro do âmbito da chefia que atribui. O supervisor deve ter permissão de chefia na unidade; o acompanhamento CD exige esse perfil. O formulário e a API aplicam as mesmas regras.

A edição concorrente usa uma versão do registo e devolve conflito em vez de sobrescrever alterações de outra pessoa. A eliminação ou desativação de uma conta exige reatribuir primeiro as tarefas abertas em que participa. Contas eliminadas e participantes anteriores continuam identificados no histórico.

### Perfis gerais e afetação dos utilizadores

Os quatro perfis de Tarefas são **Conselho Diretivo**, **Diretor de serviço**, **Coordenador de serviço** e **Colaborador**. São definições gerais, de acordo com o organograma disponibilizado. Nenhum perfil pertence a um serviço ou unidade específico. Por exemplo, dois utilizadores podem ter o mesmo perfil Diretor de serviço e trabalhar em serviços diferentes.

O administrador faz as escolhas separadamente em **Administração → Criar/Editar utilizador**:

1. Autoriza os módulos da conta.
2. Escolhe o **Serviço / departamento** e, quando aplicável, a **Unidade** onde a pessoa trabalha.
3. Escolhe o **Perfil em Gestão de Tarefas**.
4. Clica em **Guardar utilizador**.

O Conselho Diretivo tem âmbito institucional e pode ficar sem serviço. O diretor gere o serviço superior da sua afetação e as subunidades. O coordenador gere o serviço ou unidade que lhe foi atribuído e as respetivas subunidades. O colaborador consulta e atualiza as tarefas em que participa. Diretor e coordenador exigem uma afetação ativa para aplicar o acesso; a escolha de um serviço ou unidade, por si só, não transforma um colaborador em chefia.

Alterar explicitamente o perfil ou a afetação na ficha aplica o novo âmbito numa única transação, com auditoria e revogação das sessões anteriores. Escolher Colaborador retira as permissões de direção, coordenação ou Conselho Diretivo anteriormente atribuídas. Editar apenas nome ou contacto, sem mudar o perfil nem a afetação, conserva as permissões existentes, incluindo configurações anteriores com vários âmbitos. Os clientes antigos que omitem `task_profile` continuam a preservar os acessos existentes. O campo anterior `task_board` permanece compatível.

Em **Tarefas → Unidades e permissões**, o catálogo apresenta os quatro perfis e as suas capacidades, com o botão **Gerir utilizadores e perfis**. A estrutura institucional e as atribuições atuais podem ser consultadas nessa página; a atribuição de perfil e serviço/unidade é feita na ficha do utilizador. Os nomes indicados no organograma e na proposta são referências e não atribuem funções automaticamente.

Verificação manual desta configuração:

- [ ] Abrir a ficha de um utilizador e confirmar as quatro opções no campo Perfil em Gestão de Tarefas.
- [ ] Escolher Colaborador e um serviço/unidade, guardar e confirmar que essa afetação não concede direção ou coordenação.
- [ ] Escolher Diretor de serviço e uma afetação nesse serviço; confirmar o acesso ao serviço e às suas subunidades.
- [ ] Escolher Coordenador de serviço e uma unidade; confirmar o acesso à unidade e a ausência de acesso às unidades irmãs.
- [ ] Transferir o coordenador para outra unidade na ficha do utilizador, guardar, voltar a entrar e confirmar o novo âmbito.
- [ ] Selecionar Conselho Diretivo sem serviço e confirmar a gestão institucional das tarefas.
- [ ] Abrir o catálogo de perfis e confirmar que as atribuições são feitas pelo botão Gerir utilizadores e perfis, na Administração.
- [ ] Editar apenas o nome de uma conta com permissões anteriores e confirmar que essas permissões se mantêm.

### Perfil Conselho Diretivo

Por indicação do INSP, este perfil tem **gestão completa do módulo de Tarefas**, em todos os serviços e unidades ativos. Pode criar e atribuir tarefas, alterar o planeamento, atualizar estados, concluir, reabrir com justificação, comentar, juntar evidências e consultar o histórico, os indicadores, os relatórios e as exportações. A consulta inclui o histórico de unidades inativas. Continuam aplicáveis as validações de unidade ativa, intervenientes, nota de conclusão, justificação de reabertura e versão do registo.

Para atribuir o perfil: **Administração → Editar utilizador → Perfil em Gestão de Tarefas → Conselho Diretivo → Guardar utilizador**. Também está disponível ao criar uma conta. Selecionar o perfil seleciona também o módulo de Tarefas; guardar a conta aplica a permissão institucional numa única transação. Abrir o formulário ou escolher um perfil sem guardar não altera acessos. A página **Tarefas → Unidades e permissões** encaminha para a Administração para configurar os utilizadores. Uma conta com este perfil pode estar sem departamento. O acesso acompanha os serviços ativos, incluindo os que forem criados posteriormente.

A conta administrativa que atribui ou remove este perfil deve ter acesso ao módulo de Tarefas. A edição da conta termina as sessões do utilizador, e os acessos são verificados na API em cada pedido. Atribuições e remoções ficam auditadas. Clientes anteriores que não enviam o campo `task_board` preservam o perfil existente. O Conselho Diretivo utiliza a permissão `board` já guardada em `task_grants`; não há nova migração.

O acesso a **Transportes** depende dos módulos e perfis atribuídos separadamente. O Conselho Diretivo não recebe por este perfil a administração técnica de contas, unidades, permissões ou configurações.

Verificação manual do perfil:

- [ ] Selecionar Conselho Diretivo ao criar ou editar a conta e confirmar que Gestão de Tarefas fica selecionada.
- [ ] Guardar, voltar a editar e confirmar que o perfil se mantém e aparece na identificação da conta.
- [ ] Entrar com essa conta e consultar tarefas de dois serviços em que não é interveniente.
- [ ] Criar e atribuir uma tarefa noutro serviço e editar o planeamento de uma tarefa existente.
- [ ] Adicionar comentário e PDF, concluir com nota e reabrir com justificação; confirmar o histórico.
- [ ] Consultar os relatórios e exportar tarefas de serviços diferentes.
- [ ] Confirmar que a gestão de Transportes depende dos respetivos perfis e que a administração técnica mantém o seu acesso próprio.
- [ ] Remover o perfil e voltar a entrar; confirmar que as tarefas sem participação ou outra permissão deixam de estar acessíveis.

## Criar tarefas e consultar os estados

O botão **Nova tarefa** fica visível no painel e nas listas. Uma chefia com permissão ou uma conta com perfil Conselho Diretivo abre diretamente o formulário. Um colaborador sem permissão vê o botão desativado e uma indicação para contactar a administração.

Para uma conta de administração técnica sem serviço configurado, o botão abre **Configurar a criação de tarefas**. Escolha o serviço de trabalho e confirme **Atribuir permissão e criar tarefa**. Esta ação atribui explicitamente uma permissão de chefia à própria conta, apenas no serviço escolhido e subunidades, utilizando a gestão de permissões existente e com registo de auditoria. Abrir ou fechar o diálogo não altera permissões. Nenhuma chefia é atribuída automaticamente ao entrar na aplicação.

Os estados têm identificação por texto e cor nos indicadores, nas etiquetas e nas listas: **Por executar** em âmbar, **Em andamento** em azul e **Executada** em verde. Os atrasos são assinalados a vermelho, sem substituir o estado real da tarefa.

A pesquisa e os botões de estado estão imediatamente disponíveis. **Filtros** abre um painel com serviço/unidade, responsável, membro do Conselho Diretivo, prioridade e intervalo de prazo. A seleção **Sem acompanhamento CD** permite consultar tarefas sem membro designado. A exportação CSV respeita também esse filtro. O painel utiliza a largura disponível e reorganiza os campos em computador, tablet e telemóvel.

## Configuração inicial

1. Entrar com a conta administrativa existente. Em **Administração**, atribuir os módulos adequados a cada conta. Para configurar Tarefas, a conta administrativa também deve ter esse módulo autorizado. Abrir **Tarefas → Unidades e permissões**.
2. Rever as unidades criadas a partir dos departamentos existentes. Carregar a estrutura do documento para preparar também as ligações aos departamentos; escolher o serviço e a unidade dos colaboradores em Administração → Editar utilizador.
3. Escolher o perfil e a afetação dos responsáveis confirmados nas respetivas fichas de utilizador. Não foram importadas automaticamente as pessoas mencionadas na proposta PDF.
4. Atribuir o perfil Conselho Diretivo às contas autorizadas, em Administração → Editar utilizador → Perfil em Gestão de Tarefas. Esse perfil permite a gestão institucional de Tarefas, sem exigir chefias adicionais por serviço.
5. A chefia entra com a sua conta, cria uma tarefa e escolhe um executor do serviço.
6. O colaborador entra com a sua conta habitual e acompanha **Minhas tarefas**.

As unidades não são eliminadas: podem ser editadas ou desativadas. Uma unidade com tarefas abertas ou subunidades ativas não pode ser desativada. A hierarquia rejeita ciclos.

## Migração e publicação

A migração `009_module_access.sql` acrescenta a seleção de módulos em cada utilizador e identifica o módulo de origem das notificações, emails e eventos de auditoria existentes. Mantém as contas atuais com os dois acessos e preserva os registos. A interface e a API devem ser atualizadas em conjunto depois de aplicar a migração.

A migração `008_insp_tasks.sql` acrescenta `task_units`, `task_grants`, `tasks`, `task_events`, `task_comments` e `task_attachments`. Não altera nem elimina os registos de Transportes. Inicializa unidades com os departamentos existentes, sem atribuir chefias. Os novos departamentos criados na administração também recebem uma unidade correspondente.

Antes de publicar, guardar uma cópia da base de dados e do volume de ficheiros e preservar a imagem anterior da aplicação. Compilar a aplicação, aplicar `npm run db:migrate` e atualizar a aplicação e o worker em conjunto. Os novos anexos ficam na pasta `tasks` do volume de uploads existente. **Não executar seed nem scripts de limpeza no servidor com dados reais.**

Se for necessário recuar a interface, a migração aditiva pode permanecer na base de dados; não apagar as tabelas se já contiverem tarefas. Restaurar uma base antiga depois de receber novos dados exige uma decisão operacional e não deve ser automático.

## Lista de verificação manual

- [ ] Entrar com uma conta existente com ambos os módulos e confirmar os dois cartões no portal.
- [ ] Criar ou editar uma conta só com Transportes e confirmar que Tarefas não aparece nem pode ser aberto por ligação direta.
- [ ] Criar ou editar uma conta só com Tarefas e confirmar que Transportes, dados da frota e respetivos ficheiros não estão acessíveis.
- [ ] Atribuir ambos os módulos, voltar a entrar e confirmar os dois cartões e os menus.
- [ ] Confirmar que retirar todos os módulos é rejeitado e que a conta é informada de que deve selecionar pelo menos um.
- [ ] Alterar os módulos de uma conta com sessão aberta e confirmar que é exigido novo início de sessão.
- [ ] Confirmar que uma conta sem acesso ao módulo não recebe os respetivos alertas e não os consulta na auditoria, mesmo sendo administradora.
- [ ] Abrir Transportes e consultar pedidos, calendário, viaturas, motoristas, utilização e relatórios habituais.
- [ ] Mudar para Tarefas pelo seletor sem voltar a introduzir a palavra-passe.
- [ ] Abrir diretamente `/tarefas/minhas`, atualizar a página e usar Voltar/Avançar no navegador.
- [ ] Configurar um serviço e uma subunidade, associar o departamento e atribuir uma chefia.
- [ ] Confirmar que o gestor de frota sem permissão de Tarefas não pode criar ou atribuir tarefas.
- [ ] Confirmar que Nova tarefa está visível; para uma conta administrativa sem chefia, escolher o serviço e confirmar explicitamente a permissão antes de criar.
- [ ] Criar uma tarefa com prazo e resultado esperado e atribuir um colaborador do serviço.
- [ ] Verificar as cores dos três estados e o aviso vermelho de atraso, mantendo os respetivos textos.
- [ ] Abrir Filtros em 375, 768 e 1280 píxeis; confirmar que os campos têm largura legível e não se sobrepõem.
- [ ] Filtrar por membro do Conselho Diretivo e por Sem acompanhamento CD; confirmar que a exportação contém apenas a seleção.
- [ ] Entrar como colaborador e confirmar que vê a tarefa e não pode alterar o planeamento.
- [ ] Adicionar um comentário e um PDF de teste; confirmar a descarga por um interveniente.
- [ ] Confirmar que uma conta sem acesso não consegue abrir o detalhe nem descarregar o anexo, mesmo usando a ligação direta.
- [ ] Atualizar o estado, concluir com nota e verificar a presença em Executadas.
- [ ] Reabrir como chefia com justificação e confirmar que a conclusão anterior continua no histórico.
- [ ] Alterar responsável e prazo como chefia e verificar nomes, datas e alterações no histórico.
- [ ] Aplicar filtros e exportar CSV; confirmar que a seleção e os acessos são respeitados.
- [ ] Abrir a mesma tarefa em duas sessões e confirmar que uma edição antiga não substitui a mais recente.
- [ ] Confirmar os avisos de prazo com o worker ativo e a ausência de duplicados no mesmo dia.
- [ ] Testar em 375, 768 e 1280 píxeis, abrir o menu móvel e o calendário do prazo e navegar por teclado.
- [ ] Confirmar que nenhuma conta, viatura, pedido ou ficheiro existente foi removido pela migração.

## Decisões institucionais para expansão

### Organograma e responsáveis

Em **Tarefas → Configuração**, a secção **Organograma e responsáveis do INSP** apresenta os serviços e as subunidades da secção 6 e do Anexo I da proposta de 26/10/2026. O botão **Carregar estrutura do documento** regista sete serviços/gabinetes e dezasseis subunidades e prepara os departamentos associados, para que todos possam ser escolhidos ao criar ou editar utilizadores. A operação é transacional, auditada e pode ser repetida sem duplicar as mesmas designações. Um conflito de hierarquia ou uma unidade duplicada interrompe toda a importação, sem alterações parciais. Preserva os departamentos existentes, as afetações atuais dos utilizadores, as contas, as permissões e os registos de Transportes. Acrescenta os departamentos necessários às unidades que ainda não têm ligação, sem exigir migração.

| Serviço / gabinete | Responsável indicado na proposta |
| --- | --- |
| SICIF | Wilson Silvestre de Carvalho Correia |
| SPSCR | Catarina Varela Monteiro da Veiga |
| SVS | Ngibo Mubeta Fernandes |
| SLSP | Silvânia da Veiga Leal |
| GCDI | Regina Marise Fernandes Rodrigues |
| SAF | Sandra Brito — responsabilidade provisória, até designação de diretor |

O Gabinete de Secretariado e Assessoria também consta na estrutura; o documento não identifica o seu titular. A designação do Departamento de Vigilância continua assinalada para confirmação, como no Anexo I.

A **Deliberação n.º 18/CD-INSP/2026, de 23/10/2026**, confirma os cinco diretores indicados acima e a responsabilidade provisória de Sandra Brito pelo SAF. As assinaturas identificam **Sandra Brito, Presidente; Elisabete Lima e Jailson Lopes, Vogais**. Nos e-mails confirmados pelo utilizador, os vogais estão identificados como Elisabete Lopes Lima e Jailson Valdique Semedo Lopes. A presidência de Sandra Brito e a responsabilidade provisória pelo SAF são apresentadas separadamente.

Os nomes de referência não criam contas nem concedem acessos. **Gerir utilizadores** ou **Gerir conta de…** abre a Administração. O administrador escolhe a conta institucional, o seu perfil e a sua afetação, sem preenchimento automático a partir dos nomes de referência. Se a pessoa ainda não tiver conta, deve criá-la em Administração com o e-mail correto e acesso a Tarefas. Uma conta com perfil Conselho Diretivo já pode gerir as tarefas de todos os serviços, incluindo a área onde está afetada. Os titulares efetivos e os acessos são alterados na configuração, sem alterar o código. O perfil Conselho Diretivo também pode ser selecionado ao criar ou editar a conta, na secção Perfil em Gestão de Tarefas. A seleção ativa o módulo de Tarefas e é guardada juntamente com a conta, com registo de auditoria. Desmarcar o módulo de Tarefas nesse formulário repõe o perfil Colaborador; as validações de trabalho aberto continuam aplicáveis.

Depois de importar, abrir **Administração → Editar utilizador**: escolher **Serviço / departamento** e, quando aplicável, **Unidade**, e clicar em **Guardar utilizador**. A lista de unidades é limitada ao serviço escolhido e a seleção é recuperada ao voltar a editar. Escolher **Sem subunidade — afeto ao serviço** para associar diretamente ao serviço. O mesmo formulário existe ao criar uma conta. A seleção continua guardada na afetação de departamento existente, ligada à unidade, sem criar novas colunas ou tabelas. A pertença à área permite a atribuição de tarefas; as permissões de chefia continuam explícitas. As unidades e afetações anteriores são preservadas.

Verificação manual:

- [ ] Abrir Configuração em Tarefas com uma conta administrativa e conferir serviços, titulares e membros do Conselho.
- [ ] Carregar a estrutura e confirmar as dezasseis subunidades sob os serviços correspondentes.
- [ ] Atualizar a página e confirmar que o botão indica Estrutura carregada e que não existem novas cópias.
- [ ] Em Administração → Editar utilizador, escolher um serviço e uma unidade, guardar e voltar a editar para confirmar a seleção.
- [ ] Mudar de serviço e confirmar que a unidade anterior é limpa e só aparecem as unidades do novo serviço.
- [ ] Escolher o perfil Diretor de serviço e a afetação da conta correspondente na Administração.
- [ ] Associar Sandra Brito, Elisabete Lima e Jailson Lopes ao perfil Conselho Diretivo; verificar o acesso institucional nas respetivas sessões.
- [ ] Confirmar que apenas abrir uma associação não atribui nenhuma permissão.
- [ ] Verificar a leitura e os botões em 375, 768 e 1280 píxeis.

Esta versão permite conclusão pelo executor ou interveniente autorizado, sem uma aprovação formal adicional. Se o INSP exigir homologação antes de Executada, deverá ser definido esse fluxo antes de o implementar. A estrutura orgânica e os titulares de chefia devem ser confirmados; o PDF é uma proposta preparatória, não uma atribuição automática de poderes.

Permanecem para definição institucional a retenção dos anexos, a política de informação admitida, a periodicidade configurável dos avisos e eventuais relatórios adicionais de adoção. A primeira versão não se destina a registar informação clínica identificável.

## Verificação do desenvolvimento

Compilação de produção com TypeScript estrito e verificações automáticas da API e do navegador. Os testes usam exclusivamente `insp_test` e dados fictícios. O ambiente local `insp_dev` recebeu uma cópia de segurança antes da migração; foram comparadas as contagens de utilizadores, departamentos, viaturas, motoristas, pedidos, ficheiros, manutenções e abastecimentos antes e depois, sem diferenças. O servidor operacional não foi alterado nesta fase.

### Validação do acesso por módulo

Compilação de produção concluída. Passaram 71 testes automáticos e 27 percursos no navegador, incluindo a seleção de módulos, acessos por ligação direta, revogação de sessões e apresentação em telemóvel. A migração 009 foi aplicada apenas à base local, depois de uma cópia de segurança. As contagens de contas, registos de Transportes, tarefas, anexos, notificações, emails e auditoria foram preservadas. Os dois testes novos do navegador foram repetidos com sucesso depois de ajustar o seletor do campo da palavra-passe temporária no guião.

### Validação da interface de Tarefas

Compilação concluída e 72 testes da API aprovados. Foram verificados 31 percursos distintos no navegador; depois do ajuste dos campos no tablet, foram repetidos com sucesso os nove percursos de Tarefas e do portal. Incluem o botão de criação, a configuração explícita do serviço sem atribuição automática ao abrir o diálogo, as cores dos estados, os filtros por responsável e Conselho Diretivo, a exportação filtrada e as larguras 375, 768 e 1280 píxeis. Estas melhorias não exigem nova migração da base de dados.

### Validação do organograma

Compilação de produção concluída, 75 testes automáticos aprovados e 12 percursos no navegador aprovados, incluindo a apresentação da estrutura e a preparação da associação de contas em 375, 768 e 1280 píxeis. A importação foi verificada quanto a permissões administrativas, acesso ao módulo, repetição sem duplicados, equivalência de nomes, conflitos de hierarquia, serviços inativos e reversão integral em caso de erro.

Em 26/10/2026, foram carregadas as 23 unidades do documento apenas em `insp_dev`, mantendo as quatro unidades locais anteriores. Antes da operação foi criada a cópia de segurança `instance/backups/antes-portal-2026-10-26T18-13-27-178Z.dump`. Foram preservados os dez utilizadores, quatro departamentos, seis viaturas, quatro motoristas, nove pedidos e todos os ficheiros e registos operacionais existentes, incluindo a permissão de chefia que já estava configurada. Nenhuma conta ou permissão foi criada automaticamente. A composição do Conselho Diretivo e os titulares dos serviços estão apresentados como referência para associação às contas institucionais. O servidor operacional não foi atualizado nesta alteração.

### Correção da afetação dos utilizadores

O formulário de utilizadores passou a apresentar **Serviço / departamento** e **Unidade**, com as opções do organograma. A importação também prepara as ligações aos departamentos que o formulário e a atribuição de tarefas utilizam. A lista de unidades acompanha o serviço escolhido; mudar de serviço limpa a unidade anterior. A afetação é guardada ao criar e editar contas e recuperada ao reabrir o formulário. Não foi alterado o esquema da base de dados nem foram atribuídas chefias por esta seleção.

Passaram a compilação de produção, 77 testes automáticos e os 37 percursos do navegador, incluindo criação, alteração e recuperação da afetação institucional em 375, 768 e 1280 píxeis. Na base local foram preparadas as 23 ligações em falta, sem criar novas cópias das unidades. Existem agora 27 departamentos e 27 unidades, contando os quatro registos anteriores. Foram comparadas e preservadas as afetações atuais dos utilizadores, as permissões e os registos operacionais. Cópia de segurança anterior à preparação: `instance/backups/antes-portal-2026-10-26T18-26-51-032Z.dump`. Esta correção foi aplicada ao ambiente local.

### Validação da gestão institucional pelo Conselho Diretivo

Passaram a compilação de produção, 80 testes automáticos e os 40 percursos do navegador. Depois do ajuste de compatibilidade com contas que conservavam uma permissão mas já não tinham o módulo de Tarefas, foram repetidos com sucesso os três percursos do Conselho Diretivo em 375, 768 e 1280 píxeis. Foram verificados a atribuição pela ficha do utilizador, a gestão de tarefas em serviços diferentes, a edição, os comentários, os anexos, a conclusão, a reabertura, o histórico, os relatórios, a exportação e a remoção do perfil com revogação das sessões. Os testes também confirmam os limites de acesso a Transportes e à administração técnica.

Foi atualizada apenas a aplicação local, utilizando o esquema e as permissões existentes. Não foram criadas contas, alteradas afetações nem atribuídos novos perfis aos utilizadores locais durante esta atualização. As atribuições reais devem ser feitas explicitamente nas contas institucionais correspondentes.

### Validação dos quatro perfis gerais

Compilação de produção concluída e 85 testes automáticos aprovados. Foram verificados 40 percursos distintos no navegador, incluindo a escolha dos quatro perfis, a criação e edição de utilizadores com perfil e afetação separados e as larguras 375, 768 e 1280 píxeis. Depois de corrigir uma dependência na preparação da conta usada nos filtros, foram repetidos com sucesso os sete percursos de Conselho Diretivo e experiência de Tarefas.

As verificações incluem diretores de serviços diferentes com o mesmo perfil, coordenação limitada à afetação escolhida pelo administrador, transferência de coordenadores, retirada das permissões ao escolher Colaborador, preservação de permissões anteriores em edições sem mudança de perfil/afetação, rejeição de atribuições sem serviço ativo e limites dos módulos e da administração técnica. A configuração utiliza as tabelas existentes, sem migração ou atribuição automática de novos perfis aos utilizadores locais. A aplicação atualizada foi iniciada localmente na porta 8001.


## Atualização de 27/10/2026 — responsáveis designados e hierarquia

A Deliberação n.º 18/CD-INSP/2026, de 23/10/2026, é a referência para os titulares. O organograma e o Anexo I da proposta mantêm-se como referência para as subunidades. Silvânia da Veiga Leal é diretora do SLSP e tem âmbito sobre os seis laboratórios. Os coordenadores de cada laboratório serão associados pelo administrador quando os seus nomes e contas forem confirmados.

- Conselho Diretivo: vê todas as tarefas e pode atribuir a qualquer utilizador ativo de Tarefas.
- Diretores: veem todas as tarefas do seu serviço e subunidades; atribuem a coordenadores e colaboradores desse âmbito.
- Coordenadores: veem todas as tarefas da área que lhes foi atribuída; atribuem aos seus colaboradores.
- Colaboradores: consultam as tarefas em que participam e atualizam as que executam.

Uma chefia que recebe uma tarefa registada no serviço superior pode abrir **Editar planeamento**, confirmar a sua própria unidade e delegar a execução a um colaborador. A unidade e o responsável anteriores ficam no histórico; não se criam cópias nem se perde o acompanhamento superior. A alteração continua sujeita à versão do registo e ao âmbito atual da chefia. A reabertura de tarefas executadas continua reservada à chefia da unidade onde a tarefa está registada.

Foram criadas **oito contas apenas em insp_dev**, com os e-mails confirmados pelo utilizador:

| Utilizador | Perfil de Tarefas | Afetação |
| --- | --- | --- |
| Wilson Silvestre de Carvalho Correia | Diretor de serviço | SICIF |
| Catarina Varela Monteiro da Veiga | Diretor de serviço | SPSCR |
| Ngibo Mubeta Fernandes | Diretor de serviço | SVS |
| Silvânia da Veiga Leal | Diretor de serviço | SLSP |
| Regina Marise Fernandes Rodrigues | Diretor de serviço | GCDI |
| Sandra Brito | Conselho Diretivo | SAF, responsabilidade provisória |
| Elisabete Lopes Lima | Conselho Diretivo | Âmbito institucional |
| Jailson Valdique Semedo Lopes | Conselho Diretivo | Âmbito institucional |

Estas contas novas têm apenas o módulo de Tarefas autorizado e palavras-passe temporárias distintas, com alteração obrigatória no primeiro acesso. O administrador pode autorizar Transportes separadamente. As dez contas anteriores e os dados operacionais foram preservados. Não foi alterado o esquema da base de dados nem foi atualizado o servidor remoto.

O script `scripts/provisionar-responsaveis-local.mjs` recebe um manifesto privado com os nomes de referência e os e-mails confirmados. Sem `--apply` apresenta o plano; com `--apply`, valida o administrador, cria uma cópia de segurança e utiliza a API de contas existente. Só aceita a base local `insp_dev`, recusa conflitos de nomes/e-mails, preserva credenciais existentes e pode ser repetido sem duplicar contas. Não envia e-mails. Os ficheiros de acesso e o manifesto ficam em `instance/access/`, excluído do controlo de versões, com permissões 0600.

Cópia de segurança desta operação: `instance/backups/antes-responsaveis-2026-10-27T14-09-52.797Z.dump`. Credenciais: `instance/access/responsaveis-2026-10-27T14-09-52.797Z.json`.

Verificação manual:

- [ ] Entrar com uma das contas novas e confirmar que exige mudar a palavra-passe.
- [ ] Como Conselho Diretivo, consultar tarefas de vários serviços e atribuir uma ao diretor.
- [ ] Como diretor do SLSP, consultar os seis laboratórios e atribuir a um coordenador ou colaborador desse serviço.
- [ ] Como coordenador de Virologia, confirmar que as tarefas de Parasitologia não aparecem, salvo participação explícita.
- [ ] Delegar uma tarefa recebida para um colaborador da própria unidade e confirmar o histórico da mudança de unidade/responsável.
- [ ] Confirmar que diretores não atribuem ao Conselho ou a outros diretores e coordenadores não atribuem a chefias nem a colaboradores de outra área.
- [ ] Confirmar que as novas contas não recebem acesso a Transportes sem autorização do administrador.

Validação desta atualização: compilação de produção, **86 testes de Node** e **21 percursos de navegador** aprovados. A delegação entre diretor, coordenador e colaborador foi verificada em 375, 768 e 1280 píxeis, incluindo os responsáveis permitidos no formulário e a conservação da unidade anterior no histórico. A repetição da criação das contas preservou as oito contas sem duplicações.


## Sincronização local de Transportes — 27/10/2026

Os cadastros reais estavam no servidor `10.72.48.198`, enquanto a versão local ainda utilizava a demonstração. Foi feita uma cópia por SSH, em transação de leitura no servidor, dos cadastros e do histórico de Transportes para `insp_dev`. O servidor e os respetivos ficheiros não foram alterados.

O portal local passa a apresentar a Toyota Hiace **ST-22-UT**, a Toyota Hilux **ST-68-RF** e a Toyota Hilux **ST-22-MA**, com os dados e imagens que estavam no servidor. Os condutores são **Helder Tavares**, **Wilson Vaz** e **Edmilson Lima**, com os contactos e os dados da carta copiados da origem. O cadastro local de Wilson Vaz foi reconciliado pelo nome para preservar a referência do pedido local existente.

Foram copiados três pedidos, três atribuições, uma viagem, nove eventos de pedido, três manutenções, três períodos de manutenção e seis ficheiros. Não existiam documentos de viatura nem abastecimentos na origem; não foram inventados registos para preencher essas áreas. As referências entre ficheiros, viaturas, condutores, pedidos e intervenientes foram remapeadas para os identificadores locais.

Foram retiradas das listas e impedidas de iniciar sessão as nove contas fictícias do seed: gestor, gestor2, ana, joao, lucia, pedro, sofia, rui e dina, todas em `@insp.test`. O administrador `admin@insp.test` foi preservado, assim como as oito contas institucionais e as respetivas palavras-passe, módulos e perfis. As sessões e os tokens das contas fictícias foram revogados. Os seus nomes continuam disponíveis nas referências históricas copiadas do servidor.

Os oito pedidos da demonstração foram identificados pela finalidade exata e pelo evento «Dados fictícios de demonstração», e retirados juntamente com os respetivos eventos, atribuições e viagens de simulação. Ficaram guardados na cópia de segurança e na auditoria da operação. As seis viaturas fictícias foram retiradas das listas, conservando as referências históricas. Os custos e o bloqueio conhecidos da demonstração foram retirados, e os condutores fictícios sem referências reais foram eliminados. O pedido local **n.º 9 — «Realizção de entrevistas»** foi preservado sem alterar os seus dados.

Os dados de Tarefas, as unidades e as permissões dos utilizadores reais foram comparados antes e depois da transação. Apenas a permissão da conta fictícia Ana foi revogada por fazer parte da conta eliminada. Não houve alterações ao esquema da base de dados, à lógica de negócio ou às credenciais das contas reais.

O procedimento está em `scripts/sincronizar-transportes-local.mjs`. Sem argumentos guarda um instantâneo privado e apresenta o plano; `--apply` cria cópias da base e dos uploads antes de aplicar. Só aceita `insp_dev` em localhost, usa uma transação com verificações de preservação e recusa substituir matrículas reais já existentes. Uma marca auditada identifica o instantâneo importado, impedindo duplicações do mesmo conjunto de dados. Este procedimento é uma importação inicial; alterações posteriores e divergências exigem reconciliação explícita.

Cópia anterior à operação: `instance/backups/antes-sincronizacao-transportes-2026-10-27T15-21-42.209Z/`, com `database.dump` e `uploads.tar.gz`. Instantâneo da origem: `instance/imports/transportes-servidor-2026-10-27T15-21-42.209Z.json`. Ambos ficam fora do controlo de versões, com acesso privado.

Verificação da sincronização: os **34 registos importados** foram comparados campo a campo com o instantâneo da origem; os **seis ficheiros** foram comparados por SHA-256. O navegador confirmou três viaturas com imagens carregadas, três condutores e nove contas visíveis em 375 e 1280 píxeis. O pedido local n.º 9 mantém-se e o início de sessão de uma conta fictícia eliminada devolve 401. Relatório local: `artifacts/verificacao-sincronizacao-local.json`.


## Gestão de Stocks — terceiro módulo, 27/10/2026

O portal integra o módulo **Gestão de Stocks** em `/stocks`, com a mesma conta e sessão, navegação própria e autorização independente. As entradas diretas são `/stocks/materiais`, `/stocks/inventario`, `/stocks/movimentos` e `/stocks/locais`. O módulo destina-se aos materiais de escritório, laboratório, equipamento de proteção, limpeza e outras categorias que a gestão acrescentar.

### Utilização

1. Entrar com o administrador e abrir **Gestão de Stocks** no portal ou no seletor do cabeçalho.
2. Em **Materiais**, criar o código, nome, categoria, unidade, stock mínimo e observações. Escolher se o material exige lote e/ou validade antes do primeiro movimento.
3. Em **Locais de armazenamento**, criar os armazéns, serviços ou laboratórios. A associação a um departamento/unidade existente é opcional.
4. Usar **Registar entrada** para indicar material, local, quantidade, lote, validade, referência/guia e motivo. O saldo inicial também é uma entrada, mantendo a origem no histórico.
5. Em **Inventário**, usar **Saída** para entregar material, **Transferir** para deslocá-lo entre locais ou **Acertar contagem** para registar a quantidade efetivamente contada. Uma saída exige o nome de quem recebe e permite indicar o serviço/unidade, a referência e o motivo.
6. Depois de guardar uma saída, usar **Pré-visualizar comprovativo** para rever o documento numerado com o logótipo INSP, dados do material e espaços para as assinaturas de quem entrega e recebe. Selecionar **Imprimir comprovativo** abre a mesma composição da pré-visualização na janela de impressão; aí pode imprimir ou escolher guardar como PDF. O mesmo comprovativo pode ser pré-visualizado novamente em **Movimentos**; os dados são os do movimento histórico, que não pode ser editado nem eliminado.
7. Consultar **Movimentos** para identificar data, utilizador, destinatário, motivo, referência, quantidade, locais e lote. A exportação CSV abrange o histórico completo, para além dos 300 movimentos recentes apresentados na interface.

O código do material é único. As quantidades admitem até três casas decimais e são registadas na unidade do material; não existe soma de quantidades de materiais com unidades diferentes. O stock mínimo é definido por material e comparado com o saldo global utilizável dos vários locais.

O painel apresenta materiais ativos, materiais abaixo do mínimo ou esgotados, lotes expirados ou que expiram nos próximos 30 dias e locais ativos. Os alertas são apresentados no próprio módulo. A quantidade expirada aparece no total físico, mas não no disponível para consumo. Uma saída de lote expirado é recusada; a retirada de material inutilizado é registada através de um acerto justificado. A transferência preserva o lote e a validade e pode deslocar material para um local de armazenamento separado.

A API impede stock negativo e serializa os movimentos do mesmo material. Uma transferência debita e credita os locais na mesma transação. O acerto exige a quantidade anterior esperada e recusa guardar se o saldo tiver mudado desde a seleção para contagem. O histórico conserva o saldo anterior e o contado. Materiais e locais com saldo não podem ser inativados; a unidade de medida e as regras de lote/validade não podem ser alteradas depois de existirem movimentos.

Os movimentos não têm edição nem eliminação pela API. Corrige-se o inventário com um movimento adicional justificado, conservando o histórico e a auditoria.

### Acessos

Em **Administração → Criar/Editar utilizador**, selecionar **Gestão de Stocks** nos módulos e escolher o **Perfil em Gestão de Stocks**:

- **Consulta de stocks:** consulta materiais, inventário, locais, alertas e movimentos, e exporta CSV.
- **Gestor de stocks:** acrescenta as operações de cadastro e movimentação. Não recebe administração técnica de contas.
- Um **Administrador** com o módulo autorizado pode gerir Stocks e atribuir os acessos. O perfil Gestor de frota e as chefias de Tarefas não concedem esta permissão.

O acesso de Consulta ou Gestão abrange o inventário do Instituto dentro deste módulo. A associação do local ao serviço organiza os registos; não cria, por si só, um limite de consulta por departamento. A autorização do módulo e a capacidade de escrita são verificadas no servidor, incluindo exportações. Alterar os acessos de uma conta termina as suas sessões. Contas sem Stocks não recebem os dados do módulo no estado comum do portal.

### Base de dados e aplicação local

A migração `010_stocks.sql` acrescenta categorias, locais, materiais, lotes/saldos e movimentos, alarga as identificações de módulo e acrescenta a permissão de Stocks por conta. A migração `013_stock_recipient_department.sql` guarda o serviço/unidade destinatário de cada saída. Só os administradores ativos recebem o acesso inicial; as restantes contas mantêm os seus módulos. O inventário começa vazio: foram configuradas apenas cinco categorias de referência, sem materiais, saldos ou utilizadores fictícios.

A migração foi aplicada apenas em `insp_dev`, com `scripts/aplicar-stocks-local.mjs`, após a cópia `instance/backups/antes-stocks-2026-10-27T15-55-05.506Z/` da base e dos uploads. Foram comparadas 20 tabelas operacionais antes e depois, incluindo a frota real, os condutores, pedidos, ficheiros, departamentos e todas as tabelas de Tarefas. As contas, palavras-passe e permissões anteriores foram preservadas; apenas o novo acesso de Stocks foi acrescentado à administração ativa. O servidor `10.72.48.198` não foi atualizado.

### Verificação manual

- [ ] Confirmar o terceiro cartão no portal do administrador e a troca de módulo sem novo início de sessão.
- [ ] Criar um local, um material de escritório e outro de laboratório com lote/validade obrigatórios.
- [ ] Registar uma entrada e confirmar os saldos, a unidade, o lote e a validade.
- [ ] Registar uma saída parcial, confirmar o nome do destinatário e a redução do saldo, imprimir o comprovativo e reimprimi-lo no histórico.
- [ ] Tentar uma saída superior ao saldo e confirmar que é recusada sem alterar o inventário.
- [ ] Transferir para outro local e confirmar que a quantidade global, o lote e a validade se mantêm.
- [ ] Registar um acerto com motivo e confirmar os valores anterior e contado no histórico.
- [ ] Confirmar que um lote expirado aparece no alerta e não permite consumo.
- [ ] Filtrar materiais e inventário por categoria/local e exportar os registos.
- [ ] Atribuir Consulta de stocks a uma conta e confirmar que consulta/exporta, mas não regista movimentos.
- [ ] Confirmar que os perfis e dados de Transportes e Tarefas permanecem disponíveis conforme os acessos anteriores.


Validação do terceiro módulo: compilação de produção e verificação TypeScript aprovadas; **94 testes de Node** e **46 percursos de navegador** aprovados. O percurso de Stocks foi testado integralmente em 375, 768 e 1280 píxeis: cadastro, entrada, saída, transferência, contagem, histórico, exportação, conta de consulta e bloqueio de acesso aos módulos não autorizados. A regressão inclui os percursos anteriores de Transportes e Tarefas.

A verificação do portal local foi apenas de leitura sobre Stocks. Entretanto já tinham sido registados **ISP001 — Reagentes** e **ISP002 — Testes Rapidos**, um local e dois movimentos; foram preservados. Não foram introduzidos materiais de demonstração na base local. Foram confirmados três módulos no portal, três viaturas reais com imagens, três condutores e nove contas visíveis, sem erros de navegador em 375 e 1280 píxeis. As capturas ficam em `artifacts/portal-tres-modulos-local-*.png` e `artifacts/stocks-local-*.png`.

## Sublocalizações de Stocks — 27/10/2026

Os locais de armazenamento passam a ter uma hierarquia livre: **Laboratório de Virologia → Armário 1 → Prateleira A**. Também podem identificar salas, armazéns, frigoríficos/congeladores e caixas/compartimentos. Não é obrigatório preencher todos os níveis; um material pode estar diretamente no armazém ou numa prateleira. O tipo é uma classificação, sem impor uma estrutura rígida.

Em **Stocks → Locais de armazenamento**, criar o local principal com **Novo local**. Na linha desse local, escolher **Adicionar sublocal**, indicar o tipo e o nome e guardar. Repetir a operação no armário para acrescentar uma prateleira. A árvore permite recolher ramos e pesquisar pelo caminho ou serviço. A edição também permite reorganizar um local escolhendo outro **Local superior**, excluindo o próprio local e os seus descendentes. Cada sublocal herda o serviço/unidade do local superior; a associação é definida no local principal. A permissão de consulta/gestão do inventário mantém-se independente desta organização.

Os formulários, o inventário e os CSV apresentam o caminho completo. Assim, podem existir dois «Armário 1» em laboratórios diferentes; dentro do mesmo local superior o nome não pode repetir-se, mesmo com diferenças de maiúsculas ou espaços nos extremos. Filtrar por um local inclui o stock de todos os seus sublocais. Os lotes de uma linha da árvore incluem os seus descendentes e não são uma soma de quantidades de materiais distintos.

**Criar um sublocal não desloca o stock existente.** Para guardar material de um armazém numa prateleira, abrir o Inventário e usar **Transferir**, escolhendo o caminho completo do destino. A transferência mantém lote, validade e quantidade global. A renomeação/reorganização altera a identificação atual da localização; os movimentos já registados conservam o caminho da origem e do destino no momento do movimento. Os filtros do histórico por local seguem a organização atual das localizações e dos seus lotes.

A inativação verifica os saldos de todo o ramo. Um local com stock próprio ou nos descendentes não pode ser inativado. Um sublocal de um superior inativo fica indisponível para movimentos; reativar o superior recupera os descendentes que continuem individualmente ativos. O servidor impede ciclos, inclusive em alterações concorrentes, e serializa a reorganização com os movimentos para manter os caminhos históricos consistentes.

A migração aditiva `011_stock_sublocations.sql` acrescenta `parent_id` e `kind` aos locais, e os caminhos históricos aos movimentos. Os locais anteriores mantêm os mesmos identificadores, nomes e saldos, como locais principais. Foi aplicada apenas na base local com `scripts/aplicar-sublocais-local.mjs`, após cópia privada da base e dos uploads em `instance/backups/antes-sublocais-2026-10-27T16-38-39.396Z/`. A verificação confirmou a preservação de 17 tabelas operacionais, do local existente e dos dois movimentos existentes. Não foram criados sublocais ou materiais de demonstração na base local. O servidor não foi atualizado.

Verificação manual:

- [ ] Criar um laboratório, adicionar um armário e depois uma prateleira; confirmar o caminho completo e o serviço herdado.
- [ ] Criar outro laboratório com um «Armário 1» e confirmar que os caminhos os distinguem.
- [ ] Transferir parte do stock para a prateleira e confirmar lote, validade e quantidade global.
- [ ] Filtrar o inventário pelo laboratório e confirmar que inclui a prateleira; exportar CSV.
- [ ] Renomear a prateleira e confirmar o novo caminho no inventário e o caminho original nos movimentos anteriores.
- [ ] Recolher/expandir a árvore e pesquisar pelo nome de uma prateleira.
- [ ] Confirmar a recusa de nomes repetidos no mesmo local, ciclos e inativação de um ramo com stock.
- [ ] Confirmar a leitura e os botões em telemóvel e que uma conta de consulta continua sem poder editar.

Validação dos sublocais: compilação e TypeScript aprovados, **99 testes de Node** e **seis percursos de navegador** de Stocks aprovados. Os três percursos novos cobrem a árvore, pesquisa, recolha/expansão, restrições de superiores, entrada numa prateleira, filtro pelo laboratório, CSV e caminhos históricos após renomear; os outros três confirmam as operações anteriores e as permissões de consulta. Foram testados 375, 768 e 1280 píxeis, sem transbordo horizontal nem erros de JavaScript. As capturas ficam em `artifacts/stocks-sublocais-*.png` e `artifacts/stocks-prateleira-*.png`.

A verificação de leitura no portal local confirmou três viaturas, três condutores, nove contas visíveis, dois materiais, dois locais e dois movimentos, sem escrita de dados de negócio. Os registos acrescentados pelo utilizador durante o desenvolvimento foram preservados. Capturas locais: `artifacts/sublocais-local-*.png`.

## Datas de movimentos e reposição de stock — 27/10/2026

Os formulários de Stocks passam a apresentar **Data de entrada**, **Data de saída** ou **Data do movimento** (transferência/acerto), com o calendário comum da plataforma e formato `dd/mm/aaaa`. A data começa no dia atual de Cabo Verde e pode ser alterada para uma data anterior. Datas inválidas ou futuras são recusadas no servidor; o formulário também explica o erro de data futura. O saldo é atualizado quando o movimento é guardado: indicar uma data anterior identifica a ocorrência, sem recalcular saldos históricos.

Em **Inventário**, o botão **Adicionar quantidade** abre uma Entrada com material, local/sublocal, lote e validade preenchidos. Indicar apenas a quantidade recebida: se existem 10 caixas e chegaram mais 5, introduzir **5**. O formulário mostra o saldo atual desse lote/local e o saldo previsto após a entrada. Mantendo material, local, lote e validade, a quantidade soma ao saldo existente. Alterar o lote ou a validade cria um saldo separado, mantendo a rastreabilidade. A quantidade não se altera através da edição do material nem de um acerto usado como reposição.

O botão também existe em cada material do **Catálogo**, incluindo materiais sem stock: o material fica selecionado e escolhe-se o local e os restantes dados da entrada. O botão geral **Registar entrada** continua disponível. **Saída** continua a registar a quantidade consumida/entregue e o destinatário opcional; **Acertar contagem** destina-se a corrigir diferenças de contagem, com motivo obrigatório.

O histórico apresenta a data efetiva em destaque e, separadamente, **Registado por … em …**, com a data/hora real de gravação. A ordenação e o CSV usam a data efetiva, com desempate pelo instante de registo e identificador. O CSV inclui as duas datas e a indicação da origem da data. Nos movimentos anteriores a esta alteração, só se conhece o instante de registo: a interface mostra **Data do registo original**, convertida para Cabo Verde, sem inventar uma data efetiva de entrega ou consumo.

A migração `012_stock_movement_dates.sql` acrescenta uma coluna opcional `movement_date` e um índice, sem atualizar movimentos anteriores. Os novos movimentos guardam a data; clientes antigos que a omitirem recebem a data atual de Cabo Verde. O instante `created_at` mantém-se automático e o histórico continua sem edição/eliminação pela API. A migração foi aplicada na base local por `scripts/aplicar-datas-stocks-local.mjs`, com cópia privada em `instance/backups/antes-datas-stocks-2026-10-27T16-55-21.791Z/`. Foram comparadas 18 tabelas operacionais e os dois movimentos anteriores, confirmando que os seus dados foram preservados. O servidor não foi atualizado.

Verificação manual:

- [ ] No Inventário, escolher **Adicionar quantidade** e confirmar material, caminho do local, lote e validade preenchidos.
- [ ] Introduzir a quantidade adicional e conferir o saldo previsto antes de guardar.
- [ ] Selecionar uma data anterior e confirmar a data de entrada no histórico, separada da data/hora de gravação.
- [ ] Registar uma saída e confirmar a respetiva data e redução da quantidade.
- [ ] Repor um lote diferente e confirmar que fica separado do lote anterior.
- [ ] Num material esgotado, usar **Adicionar quantidade** no Catálogo.
- [ ] Tentar uma data futura/inválida e confirmar que não altera saldos.
- [ ] Exportar Movimentos e confirmar as duas datas no CSV.
- [ ] Confirmar que os movimentos antigos são identificados como data do registo original.

Validação concluída: TypeScript e compilação de produção aprovados; **103 testes de servidor** e **nove percursos de navegador de Stocks** aprovados (três de datas/reposição, três de operações anteriores e três de sublocalizações). Os novos percursos confirmam a soma de 10 + 5 = 15, a saída de três unidades, a separação de um lote diferente, a recusa de datas futuras, as datas efetivas no histórico/CSV e o atalho no Catálogo, em 375, 768 e 1280 píxeis. Foi corrigida a identificação acessível do campo Quantidade a adicionar. Capturas: `artifacts/stocks-reposicao-*.png` e `artifacts/stocks-datas-*.png`.

A verificação final de leitura no portal local confirmou dois materiais, dois locais, dois movimentos antigos com a origem da data identificada, três viaturas, três condutores e nove contas visíveis, sem escrita de dados de negócio nem erros de navegador. Capturas locais: `artifacts/reposicao-local-*.png` e `artifacts/datas-stocks-local-*.png`. A base PostgreSQL local, que estava parada ao retomar a verificação, foi iniciada sem reposição de dados.

## Requisições de Bens e Serviços — quarto módulo

O módulo **Requisições** integra-se no portal existente em `/requisicoes`, partilha a sessão institucional e tem permissões próprias. O requerente pode guardar um rascunho com vários itens e anexos, editar ou cancelar conforme o estado e submeter para tramitação. Os detalhes guardam a cronologia, decisões, referências e documentos; a listagem oferece cartões, lista e paginação. A ficha PDF pode ser descarregada para arquivo ou impressão.

O fluxo inicial é configurável separadamente para bens e serviços: responsável do serviço, Serviços Administrativos, Serviços Financeiros, entidade autorizadora, Aquisições e receção. A autorização indicada no módulo é **interna** e não constitui adjudicação, contrato, autorização de pagamento ou substituição dos procedimentos oficiais. Quem recebe uma etapa pode validar e encaminhar, devolver para correção ou indeferir, com fundamento registado. A requisição conserva a versão do fluxo que tinha quando foi submetida; alterações administrativas afetam apenas novas submissões.

### Acessos e utilização

1. Em **Administração → Criar/Editar utilizador**, conceder o módulo **Requisições de Bens e Serviços**. Isso, por si só, não concede competência para analisar pedidos.
2. No módulo, um administrador técnico com acesso a Requisições pode configurar os perfis por etapa e atribuir funções de tramitação. O responsável de serviço recebe uma função associada ao departamento; as restantes funções são institucionais.
3. O requerente cria um rascunho, adiciona itens com quantidade, unidade, especificações e valores estimados, anexa documentos PDF/DOCX/XLSX/PNG/JPEG (limite de 8 MB) se necessário e submete.
4. Os titulares da função atribuída recebem notificação e consultam a etapa que lhes compete. A edição concorrente é protegida por versão; alterações desatualizadas são recusadas.
5. Os Serviços Administrativos podem registar a verificação de stock; os Serviços Financeiros, a referência financeira; a entidade autorizadora, a referência da autorização; Aquisições, a referência do procedimento; e a receção, a respetiva informação. Cada alteração fica na cronologia.

A verificação de stock é declarativa: não reserva materiais nem cria automaticamente movimentos no módulo Stocks. As referências financeiras e administrativas não estão ligadas a sistemas externos. A migração `014_procurement_module.sql` cria tabelas, funções e fluxos iniciais, sem dados de negócio fictícios ou atribuições automáticas de competências. A continuação abaixo aplica as migrações localmente e acrescenta Expediente, férias e ausências.

### Verificação manual

- [ ] Aplicar a migração 014 num ambiente preparado e confirmar que os módulos já existentes continuam autorizados.
- [ ] Conceder Requisições a uma conta e confirmar que o módulo aparece no portal e no seletor.
- [ ] Criar um rascunho de bens com vários itens, editar, anexar um documento e confirmar a ficha PDF.
- [ ] Submeter e confirmar a notificação da função da primeira etapa; testar avanço, devolução fundamentada, correção e reenvio.
- [ ] Confirmar que utilizadores sem grant não consultam nem decidem requisições alheias e que o administrador técnico não recebe acesso automático ao conteúdo.
- [ ] Registar as referências de stock, financeiras e de aquisição e a receção com os respetivos perfis.
- [ ] Configurar o fluxo de bens e confirmar que pedidos já submetidos mantêm o fluxo original.
- [ ] Confirmar paginação e vistas de cartões/lista em computador e telemóvel.

## Continuação administrativa — Expediente, férias e ausências

A continuação utiliza a aplicação existente: React 19 e TypeScript no navegador, Fastify/Node na API e PostgreSQL nas operações transacionais. Mantêm-se a sessão, os utilizadores, serviços, departamentos e os módulos de Transportes, Tarefas e Stocks. Requisições está em `/requisicoes`; **Expediente e Processos** está em `/processos`, com atalhos para `/processos/ferias` e `/processos/ausencias`. Os cinco módulos são concedidos individualmente em Administração.

### Requisições concluídas e verificadas

O requerente guarda rascunhos, adiciona múltiplos itens e documentos, submete e acompanha as decisões. A tramitação distingue verificação de stock, análise financeira/cabimento, autorização interna, procedimento de aquisição e receção. Estas referências são exigidas nas etapas correspondentes antes de avançar. A aprovação interna mantém-se distinta da adjudicação, contratação e pagamento. Os fluxos podem ser configurados e ficam copiados em cada requisição submetida.

A pessoa não decide a própria requisição. Uma devolução reinicia a validação e limpa os campos correntes de conferência/autorização; os valores anteriores continuam no histórico. Assim, um pedido corrigido não aproveita automaticamente uma autorização anterior. Requisições concluídas não admitem novas alterações de stock ou referências financeiras. A verificação de versão e os bloqueios transacionais protegem decisões e acessos concorrentes. A pesquisa oferece número, assunto, requerente, serviço, estado e filtros adicionais de tipo, prioridade e datas.

### Expediente e processos

O registo gera um protocolo `PRO-AAAA-NNNNNN`, identifica requerente, canal, origem, destinatário, serviço responsável, prioridade, prazo e observações. Protocolo/Recursos Humanos podem registar entradas presenciais, por e-mail ou correspondência expedida dentro do seu âmbito. Os utilizadores comuns submetem os seus pedidos pela plataforma. Os tipos iniciais abrangem férias, alterações de férias, doença, atestados, faltas, licenças, declarações, certidões, missões, autorizações, requerimentos, correspondência e comunicações internas; podem ser acrescentados tipos.

Cada tipo tem classificação de confidencialidade, etapas com função competente e, quando definido, serviço da etapa. Os fluxos iniciais são **propostas**, com referência de validação institucional em branco: é possível preparar rascunhos, mas a submissão só é aceite depois de o INSP validar o respetivo fluxo. Nenhum processo passa obrigatoriamente pela Presidência ou Conselho Diretivo. Os processos submetidos conservam a sua sequência; alterar a configuração não reescreve o histórico.

A tramitação inclui validação, encaminhamento, devolução, esclarecimento, parecer, despacho, indeferimento, cancelamento pelo requerente antes de decisão e arquivo. Todas as operações exigem fundamento e uma versão atual. A decisão final protege o processo contra edição. A ficha/comprovativo PDF inclui protocolo, estado e histórico; não representa assinatura eletrónica com valor jurídico presumido.

### Funções e confidencialidade

Em **Funções e acessos**, a administração técnica atribui funções de Protocolo, responsável de serviço, RH, documentação médica, entidade competente e auditoria. Cada atribuição tem justificação e pode ficar limitada a tipo, departamento e prazo. A auditoria exige um prazo futuro. As permissões são verificadas na API e não se deduzem dos perfis de Transportes ou Tarefas.

O administrador técnico recebe configuração, sem acesso automático a processos pessoais ou documentos clínicos. O requerente consulta o seu processo. RH e intervenientes autorizados recebem apenas o âmbito que lhes foi concedido. A classificação de confidencialidade, e não apenas a área «Ausência», determina se o conteúdo do processo é clínico: uma justificação de faltas sem comprovativo clínico segue as permissões administrativas normais, sem exigir a função de documentação médica. Nos processos médicos, os detalhes clínicos ficam reservados ao requerente e às pessoas com função de documentação médica; os documentos anexos podem ser consultados pelos intervenientes expressamente atribuídos ao fluxo, apenas no âmbito do processo. A função de RH, por si só, não dá acesso a comprovativos médicos nem autorização para os conferir ou eliminar.

As notificações e lembretes contêm código do processo e indicação de atualização/prazo, sem diagnósticos, nomes de ficheiros ou conteúdo clínico. As consultas, descarregamentos e alterações ficam auditados. Os registos comuns de auditoria não copiam o conteúdo dos processos nem os valores individuais dos direitos de férias.

### Documentos e arquivo

PDF, DOCX, XLSX, PNG e JPEG são aceites até 8 MB, com verificação do conteúdo/formato. Documentos Office com macros, objetos incorporados ou ligações externas são recusados. O armazenamento é privado, com nomes internos aleatórios e acesso através de rotas autorizadas. Os descarregamentos têm cabeçalhos de proteção; as versões novas conservam a associação à versão anterior. Marcar um documento como médico mantém a exigência de autorização clínica, mesmo num processo que não seja médico.

O prazo de retenção é opcional por tipo e conta a partir do arquivo. Sem prazo validado, não há eliminação disponível. Após o prazo, uma função competente pode ordenar a eliminação documental com fundamento e confirmação; processos médicos exigem também autorização clínica. O protocolo e o histórico mínimo da operação são preservados. O conteúdo, nomes dos documentos eliminados e notas livres anteriores são removidos da consulta; falhas de remoção física são registadas para limpeza técnica. Não existe eliminação automática de documentos clínicos.

### Férias e ausências

O funcionário pede férias diretamente na plataforma, com base automática de **22 dias úteis por ano** quando não há configuração específica. O fluxo inicial de aprovação é Coordenador de Serviço → Diretor de Serviço → Recursos Humanos → Presidente. As etapas e os responsáveis são configuráveis em **Tipos e fluxos**; a alteração da configuração não muda os pedidos já submetidos. RH pode ajustar, por pessoa e ano, o direito disponível, a referência opcional do regime aplicável, a contagem e os dias semanais de trabalho. Os feriados nacionais e municipais da Praia são automáticos; RH pode acrescentar datas institucionais aplicáveis. O saldo apresentado é o direito anual menos os dias já aprovados; a submissão não desconta dias.

O pedido identifica datas e dias por ano. A submissão não debita o saldo. A aprovação verifica novamente contagem, saldo e sobreposição com férias aprovadas, em transação, impedindo duas decisões de excederem o saldo. As alterações/interrupções referenciam férias aprovadas: a reserva original mantém-se até à nova decisão; aprovar a alteração substitui atomicamente o período e os débitos anteriores. Se a contagem validada mudar durante a tramitação, o pedido é devolvido para atualização em vez de aprovar silenciosamente outra contagem.

**Gestão de Férias** apresenta o mapa por ano e departamento, com uma tabela de funcionários e o calendário individual de cada pessoa. O colaborador vê os seus próprios pedidos e os períodos aprovados do seu departamento; outros departamentos não ficam visíveis. RH vê os direitos e dias disponíveis apenas no âmbito autorizado. Os pedidos pendentes de colegas não aparecem no calendário comum; os aprovadores acompanham-nos na fila de processos que lhes compete. O formulário de férias pede o período e observações, com **Submeter para aprovação** como ação principal e **Guardar rascunho** como alternativa. A submissão abre o acompanhamento do fluxo configurado. A exportação CSV continua reservada ao RH autorizado.

As baixas, atestados, justificações e outras ausências têm a mesma tramitação e nunca debitam férias automaticamente. O fluxo de referência é: receção/registo pela Secretaria, parecer do Coordenador do Serviço, tratamento técnico de RH/Finanças e junção de documentos, validação da Direção de RH e autorização do Presidente ou responsável autorizado do Conselho. Nos processos médicos, os departamentos envolvidos podem juntar documentos à pasta quando lhes cabe a etapa; os detalhes clínicos mantêm o acesso restrito. O registo no Primavera fica fora desta fase; a comunicação ao requerente é feita pelas notificações do sistema. A administração pode ajustar as etapas, os responsáveis e os serviços por tipo de processo.

Para o colaborador, o pedido de ausência usa um formulário simplificado: tipo, assunto, período e observações necessárias. Canal, prioridade, destinatário, serviço responsável e dados de registo ficam fora desse formulário; Secretaria e RH continuam a dispor dos campos necessários para registar pedidos recebidos por outros canais. O colaborador guarda o pedido, abre o respetivo registo para anexar um comprovativo quando aplicável e submete-o. O acompanhamento apresenta o estado e as etapas do mesmo fluxo institucional; documentos médicos continuam privados.

O tratamento técnico não substitui as validações e autorizações formais. A função **Técnico de tratamento (RH / Finanças)** permite atuar apenas na etapa que lhe foi atribuída e juntar documentos. Para exigir passagem por mais de um departamento, a administração acrescenta uma etapa de tratamento por serviço e atribui a função técnica com âmbito nesse departamento. O editor apresenta as etapas em cartões ordenados, permite movê-las, removê-las ou acrescentá-las e mostra o efeito das funções e serviços escolhidos. A ficha do processo apresenta visualmente as etapas concluídas, a etapa em curso e as seguintes. A função **Direção de Recursos Humanos** separa a validação formal da preparação técnica; **Presidente / responsável autorizado do Conselho** identifica a etapa de autorização e pode ser atribuída aos responsáveis designados pelo INSP.

Uma justificação de faltas registada por Protocolo ou RH em nome de outra pessoa não exige função médica quando não contém documentação clínica. Nos processos médicos, Secretaria, responsáveis designados no fluxo e intervenientes autorizados dos departamentos podem consultar e juntar os documentos da pasta conforme a etapa e o âmbito atribuídos. O assunto e as notas clínicas continuam reservados ao requerente e às pessoas com função de documentação médica. Baixas, atestados e documentos assinalados como médicos mantêm a proteção clínica; o avanço de uma etapa não confere autorização geral fora do processo e do âmbito concedidos.

### Preparação local

As migrações 013–015 foram aplicadas localmente, com `scripts/aplicar-processos-local.mjs`, após cópia da base e dos uploads em `instance/backups/antes-processos-2026-10-28T17-31-00.081Z/`. Foram comparadas **19 tabelas operacionais** e preservados **500 movimentos de stock**. A conta administrativa local recebeu acesso aos dois módulos novos para configuração; não foram atribuídas funções de aprovação, RH ou documentação médica nem criadas contas de demonstração na base local. As restantes contas mantiveram os acessos anteriores.

A verificação local de leitura confirmou três viaturas, três condutores, dez contas visíveis, 609 materiais e 500 movimentos existentes. O administrador vê os cinco módulos, os 16 tipos configuráveis e zero funções clínicas atribuídas. Não foram criados processos ou requisições reais para testes. **O servidor 10.72.48.198 permanece sem atualização**, conforme a decisão de concluir e aprovar a plataforma primeiro.

Para preparar a utilização:

1. Em Administração, autorizar Requisições e/ou Expediente para as pessoas designadas.
2. Em cada módulo, atribuir apenas funções efetivamente autorizadas, com o serviço e tipo adequados. Fundamentar e limitar acessos clínicos e de auditoria.
3. Em Tipos e fluxos, rever cada sequência — incluindo Coordenador → Diretor de Serviço → RH → Presidente para férias — e registar a referência da validação institucional; manter em branco o que ainda não foi aprovado.
4. RH valida os direitos e a contagem de férias por pessoa/ano e o calendário aplicável.
5. Validar políticas de retenção antes de configurar qualquer prazo de eliminação.
6. Testar rascunho, submissão, correção, decisão e consulta com contas autorizadas, usando apenas dados fictícios no ambiente isolado de testes.

### Regras pendentes de aprovação institucional

- Regimes e direitos individuais de férias, tratamento de transições de ano, acumulações, interrupções e demais casos especiais. O sistema usa o saldo que RH validar; não calcula direitos legais por iniciativa própria.
- Competências e delegações de cada função e tipo de processo; limites financeiros e referências administrativas obrigatórias do INSP.
- Prazos legais/internos de resposta e critérios de urgência. Os prazos de cada registo são os indicados pelos intervenientes.
- Pessoas autorizadas a consultar documentação clínica, justificação, âmbito e duração desses acessos.
- Retenção, eliminação, arquivo e eventuais restrições de acesso após conclusão.
- Integrações com sistemas oficiais, contratação, execução financeira e solução de assinatura eletrónica, se forem requeridas. Não estão substituídas por estes registos internos.

### Conferência manual

- [ ] Autorizar um módulo a uma conta e confirmar a navegação e o bloqueio dos restantes módulos.
- [ ] Criar e corrigir rascunhos de requisição, com itens e documentos, e completar cada etapa com as referências respetivas.
- [ ] Devolver uma requisição, alterar os itens e confirmar que o reenvio exige nova validação.
- [ ] Registar correspondência em papel/e-mail, encaminhar, emitir parecer/despacho e imprimir a ficha PDF.
- [ ] Confirmar que um tipo sem referência de validação não permite submissão.
- [ ] Confirmar que o administrador técnico e outro funcionário não consultam um processo pessoal alheio sem função concedida.
- [ ] Anexar um comprovativo médico e confirmar que RH sem autorização clínica não vê o conteúdo nem descarrega o ficheiro.
- [ ] Validar um saldo de férias, submeter um pedido e confirmar que só a aprovação debita dias.
- [ ] Testar saldo insuficiente, sobreposição e alteração de férias aprovadas.
- [ ] Conferir situação documental de uma ausência e confirmar que não altera férias.
- [ ] Rever notificações, histórico, versões de documentos, retenção e permissões de arquivo.
- [ ] Confirmar filtros, paginação e leitura em 375, 768 e 1280 píxeis.

### Validação técnica — 29/10/2026

TypeScript e compilação de produção aprovados. **116 testes automatizados** aprovados, incluindo submissão, competências e revogação de acessos, isolamento entre funcionários, confidencialidade clínica, versões documentais, devolução, estados finais, retenção e decisões concorrentes de férias. Os testes usam exclusivamente a base isolada de testes e contas fictícias.

Os **três percursos de navegador dos módulos administrativos** passaram em 375, 768 e 1280 píxeis: requerimento e decisão, validação de saldo e pedido de férias, atestado privado inacessível ao administrador/RH sem função clínica, criação/submissão de requisição e filtros avançados. Foram corrigidos os filtros que herdavam um limite de largura da auditoria.

A regressão geral percorreu 56 cenários e identificou quatro falhas de largura em Tarefas a 375 píxeis. A causa era a combinação de disposição vertical dos cartões com regras de quebra da vista de lista. Após a correção, **os 16 percursos de Tarefas e alternância entre cartões/lista foram repetidos e aprovados**, incluindo os quatro anteriormente afetados e as larguras de 768 e 1280 píxeis. Não houve alterações às permissões ou regras de Tarefas nesta correção.

A conferência final no portal local foi de leitura, sem erros de JavaScript ou excesso de largura nos novos módulos. Confirmou os cinco módulos, três viaturas, três condutores, dez contas visíveis, 609 materiais e 500 movimentos. A requisição já existente foi preservada. Capturas em `artifacts/portal-administrativo-local-*.png`, `artifacts/processos-local-*.png`, `artifacts/requisicoes-local-*.png` e `artifacts/processos-ferias-*.png`; relatórios em `artifacts/testes-processos-node-final.log`, `artifacts/testes-processos-browser-final.log`, `artifacts/testes-tarefas-responsividade-final.log` e `artifacts/verificacao-processos-local.json`.

Os filtros adicionais de Processos e Requisições usam agora um painel comum, com largura total, campos alinhados, contador de filtros ativos e botão **Limpar filtros**. Recolher o painel conserva as seleções; limpar repõe os filtros e a primeira página, mantendo a área de Férias/Ausências quando essa é a página aberta. A grelha adapta-se ao espaço disponível, incluindo uma coluna nos tablets mais estreitos. Não houve alterações à base de dados nem à tramitação.

Após esta revisão, os três percursos administrativos passaram em 375, 768 e 1280 píxeis, incluindo abertura, conservação de seleções e limpeza dos filtros. A conferência de leitura no portal local confirmou a compilação atual e os dois painéis em 375, 768, 1280 e 1920 píxeis, sem campos comprimidos ou excesso de largura. Evidência: `artifacts/testes-filtros-administrativos.log`, `artifacts/verificacao-filtros-local.json` e `artifacts/filtros-local-*.png`.

## Administração — pesquisa, paginação e vistas de contas

Em **Administração → Contas e perfis**, é possível pesquisar por nome ou e-mail, sem distinguir maiúsculas ou acentos, e combinar filtros por serviço/unidade, módulo autorizado, perfil e estado da conta. O estado inclui contas ativas, desativadas e com troca de palavra-passe pendente. O filtro de serviço inclui a opção **Sem serviço / unidade**. Os perfis correspondem aos apresentados em cada conta; as funções específicas de tramitação continuam configuradas nos respetivos módulos.

Os botões **Cartões** e **Lista** conservam a pesquisa, os filtros e a página selecionada. A paginação oferece 12, 24 ou 48 resultados por página, contagem de resultados e navegação anterior/seguinte. Alterar um filtro ou a quantidade por página regressa à primeira página. **Limpar filtros** repõe a listagem. Editar, definir palavra-passe temporária e eliminar continuam disponíveis nas duas vistas, com as mesmas restrições anteriores. Estas alterações são de interface, sem alteração de tabelas ou permissões.

Verificação manual:

- [ ] Pesquisar uma conta por parte do nome e pelo e-mail.
- [ ] Combinar serviço/unidade, módulo e perfil, e testar os estados da conta.
- [ ] Com mais de 12 resultados, avançar de página e alternar entre Cartões e Lista.
- [ ] Alterar a quantidade por página e confirmar a contagem dos resultados filtrados.
- [ ] Limpar filtros e confirmar o estado vazio quando a pesquisa não encontra resultados.
- [ ] Abrir a edição nas duas vistas e confirmar que não é possível eliminar a própria conta.

Capturas de leitura do portal local: `artifacts/utilizadores-local-*.png`; conferência em `artifacts/verificacao-utilizadores-local.json`. A verificação local cobriu as duas vistas em 375, 768, 1280 e 1920 píxeis, sem excesso de largura ou alterações às dez contas existentes. Os testes de paginação com mais contas usam dados fictícios apenas na base isolada de testes.

Compilação e TypeScript aprovados; **dez percursos de navegador aprovados**, incluindo os três novos de pesquisa/filtros/paginação/vistas e os sete de criação, troca de palavra-passe, eliminação, autorização de módulos e associação ao organograma. Os testes anteriores passaram a pesquisar a conta antes de a editar quando esta pode estar noutra página. Relatório: `artifacts/testes-utilizadores-filtros-final.log`.

## Editar funções de Expediente e Processos

Em **Expediente e Processos → Funções e acessos**, cada atribuição apresenta agora **Editar função** e **Remover função**. Editar carrega no formulário a função, o tipo de processo, o serviço, a validade e a justificação existentes. O utilizador fica identificado e não pode ser trocado nesta operação: para atribuir uma função a outra pessoa, cria-se uma nova atribuição.

Depois de alterar os campos, escolher **Guardar alterações**. A lista mantém-se aberta e apresenta os dados atualizados. **Cancelar edição** abandona as alterações sem as guardar e regressa ao formulário de nova atribuição. A operação conserva o identificador da atribuição, é reservada a administradores com acesso ao módulo e regista na auditoria os valores anteriores e novos. Não altera os fluxos configurados nem concede funções automaticamente a contas reais.

A API recusa âmbitos duplicados e edições sobre dados entretanto alterados por outro administrador. O acesso de auditoria continua a exigir validade futura. Ao editar outros campos, uma validade já existente conserva a data/hora exata; só muda quando a data é alterada expressamente no formulário. A revogação de acesso clínico através da edição é aplicada às consultas e descarregamentos seguintes. Não foi necessária uma migração.

Verificação manual:

- [ ] Clicar em **Editar função** e confirmar que os campos apresentam os valores guardados.
- [ ] Alterar função, tipo, serviço ou justificação e escolher **Guardar alterações**.
- [ ] Fechar e reabrir a janela para confirmar a persistência.
- [ ] Alterar um campo e escolher **Cancelar edição**, confirmando que o valor anterior se mantém.
- [ ] Confirmar o registo da alteração em Auditoria.

Validação desta alteração: TypeScript e compilação aprovados; **122 testes automáticos** e **três percursos de navegador** aprovados. Os novos testes confirmam cancelamento sem gravação, persistência após reabrir, conservação do identificador, alteração de função/âmbito/validade, proteção de edições simultâneas e retirada do acesso clínico. Os percursos de navegador usam 375, 768 e 1280 píxeis e contas fictícias na base isolada. Não foram guardadas alterações às permissões reais para testar esta funcionalidade. Evidência: `artifacts/testes-edicao-funcoes-node.log`, `artifacts/testes-edicao-funcoes-browser.log` e `artifacts/editar-funcao-*.png`.

## Contagem imediata no pedido de férias

O campo **Número de dias** atualiza ao selecionar o início e fim no calendário ou nos campos de data. Usa a configuração de cada ano do período e os dias não trabalhados registados. O texto junto do campo distingue os dias de férias a descontar da duração total em dias corridos. Um período de um único dia conta esse dia conforme a configuração; um período sem dias a descontar apresenta **0**, em vez de ficar vazio.

Sem configuração anual específica, aplica a base de **22 dias úteis**, de segunda a sexta, excluindo feriados. Os indicadores anuais apresentam essa base e o saldo correspondente, sem exigir uma validação prévia de RH. Configurações específicas e dias já aprovados são preservados.

Validação: sete testes de funções de cálculo/documentos e três percursos de navegador aprovados em 375, 768 e 1280 píxeis. Cobrem contagem por dias corridos e de trabalho, feriado configurado, início e fim no mesmo dia, zero dias, configuração em falta e mudança de ano. Os percursos também confirmam que o número apresentado coincide com os dias guardados pelo servidor. Todas as contas, direitos e feriados criados para estes testes pertencem à base isolada de testes. Capturas: `artifacts/contagem-ferias-*.png`; relatório: `artifacts/testes-contagem-ferias-browser.log`.


## Férias — configuração anual e feriados da Praia

A configuração anual prévia deixou de ser obrigatória: a plataforma usa **22 dias úteis por ano** como base para contas sem ajuste específico. Basta escolher as datas e **Submeter para aprovação**. A alternativa **Guardar rascunho** conserva o pedido sem iniciar a tramitação.

A criação e a submissão são uma única operação: se o fluxo ainda não estiver configurado ou a submissão falhar, não fica um pedido criado parcialmente. Depois de submeter, abre o acompanhamento das etapas. O fluxo configurado na instalação local é Coordenador → Diretor de Serviço → RH → Presidente. O saldo só é descontado na aprovação final. A pessoa que pediu férias não pode aprovar o próprio pedido.

**Férias → Validar direitos e feriados** continua disponível a RH para ajustes e situações específicas. Selecionar a pessoa e o ano, alterar os dias e/ou a contagem e guardar. A referência do regulamento ou despacho é opcional. Um ajuste guardado mantém-se e não é substituído pela base automática, incluindo na aprovação. Períodos entre anos usam a regra de cada ano e a base automática onde faltar um ajuste.

O calendário do INSP usa **Cabo Verde + município da Praia (Santiago)**, conforme a escolha do utilizador. Os feriados fixos e a Sexta-feira Santa/Páscoa são calculados em cada ano, sem importação anual nem dependência de uma API externa. Os feriados municipais de outros concelhos de Santiago não são aplicados à Praia. Fontes oficiais consultadas em 29/10/2026:

- [Feriados nacionais — Embaixada de Cabo Verde](https://www.embcv.it/info-embaixada/feriados.html).
- [Calendário de 2026 — Banco de Cabo Verde](https://www.bcv.cv/en/SistemadePagamentos/feriados_bancarios/Paginas/FeriadosBancarios.aspx), incluindo **29 de abril — Dia da Cidade da Praia** e **19 de maio — Dia do Município da Praia**.
- [Comunicado do Governo sobre o feriado de 29 de abril](https://www.governo.cv/documentos/comunicado-feriado-29-abril/), criado por deliberação de 2018 e aplicado no catálogo recorrente desde 2019.

Os dois calendários de férias assinalam os feriados e apresentam os seus nomes; a lista anual **Feriados automáticos · Praia** permite consultar as datas e fontes, incluindo anos futuros. A mesma função de calendário alimenta a prévia, a criação/edição do pedido e a conferência na aprovação. Na contagem por dias de trabalho, os feriados são excluídos; na contagem por dias de calendário, continuam incluídos. Não se transfere automaticamente um feriado de domingo para segunda-feira.

**Carnaval, Cinzas e tolerâncias de ponto não são presumidos como feriados permanentes.** Datas institucionais adicionais continuam a ser registadas por RH com âmbito institucional, apenas quando aplicáveis à contagem de férias. Os registos manuais existentes são preservados e uma coincidência com feriado oficial não desconta o dia duas vezes. As regras recorrentes ficam incluídas no código e precisam de revisão caso a legislação mude; não são uma consulta automática ao Boletim Oficial nem um arquivo histórico de leis.

Não houve migração nem alterações a saldos ou débitos reais. Pedidos aprovados conservam os débitos já registados. A conferência existente na aprovação continua a recusar um pedido pendente se a contagem tiver mudado desde a sua preparação, para permitir a atualização antes da decisão final. O servidor de piloto não foi atualizado.

Verificação manual:

- [ ] Numa conta sem ajuste anual, confirmar a base de 22 dias úteis e a ausência de aviso a exigir configuração.
- [ ] Escolher um período e **Submeter para aprovação**: confirmar o estado Submetido e as etapas, sem desconto imediato. Testar também **Guardar rascunho**.
- [ ] Confirmar que uma conta sem RH consegue pedir férias, mas não consegue alterar o saldo nem aprovar o próprio pedido.
- [ ] Consultar os feriados de 2026 e 2027; confirmar 29/04 e 19/05 como municipais da Praia e as datas móveis de Páscoa.
- [ ] Com contagem de segunda a sexta, selecionar **27/04/2026 a 01/05/2026**: devem contar **3 dias**. Em dias de calendário, devem contar **5**.
- [ ] Confirmar a marcação dos feriados no calendário individual e no calendário do novo pedido, em telemóvel e computador.
- [ ] Consultar uma data institucional já registada e confirmar que continua presente.


Validação desta alteração: compilação e TypeScript aprovados; **132 testes automáticos** e **seis percursos de navegador** aprovados. Os percursos cobrem 375, 768 e 1280 píxeis, as duas apresentações de calendário, a configuração anual pelo aviso com conservação dos campos, a ausência do botão sem RH, o âmbito limitado de RH, a mudança para 2027, feriados municipais/nacionais/móveis e a coincidência entre contagem apresentada e guardada. Os testes de API confirmam ainda o débito na aprovação e a conservação das datas institucionais e dos débitos anteriores. Evidência: `artifacts/testes-feriados-node.log`, `artifacts/testes-feriados-browser.log` e `artifacts/feriados-praia-*.png`. Testes executados exclusivamente com contas fictícias e base isolada; os dados reais locais e o servidor de piloto não foram alterados.


## Referência opcional na configuração anual de férias

O campo **Referência da validação / regime aplicável (opcional)** pode ficar vazio ao criar ou atualizar o saldo anual. A API também aceita o campo omitido e guarda uma cadeia vazia; referências preenchidas continuam a ser guardadas, até 500 caracteres. O nome da pessoa que configurou o saldo e a data/hora da operação continuam registados na auditoria, mesmo sem referência. A conta mantém o identificador de quem fez a última validação (`validated_by`). Esta alteração aplica-se apenas à configuração anual do saldo; a validação dos tipos e fluxos mantém as suas regras.

Para testar manualmente: abrir **Validar direitos e feriados**, selecionar pessoa e ano, preencher os dias e a regra de contagem, deixar a referência vazia e guardar. Reabrir para confirmar os valores e consultar **Auditoria** para confirmar o autor e a data da operação. Não foi necessária migração nem alteração das permissões.


Verificação desta alteração: compilação e TypeScript aprovados; um teste de integração aprovado para referência omitida, vazia, com espaços e preenchida, limite de tamanho, auditoria, autorização e proteção contra edição desatualizada. Três percursos de navegador aprovados em 375, 768 e 1280 píxeis, incluindo gravação com referência vazia e preenchida, persistência após consulta e regresso ao pedido. Relatórios: `artifacts/testes-referencia-opcional-node.log` e `artifacts/testes-referencia-opcional-browser.log`. Os testes usam apenas dados fictícios numa base isolada; o servidor de piloto não foi atualizado.


## Base automática de férias e submissão direta — 30/10/2026

A regra base de **22 dias úteis anuais** para contas sem configuração específica foi adotada conforme a indicação do utilizador. A [Direção Geral do Trabalho de Cabo Verde](https://dgtcv.gov.cv/index.php) apresenta 22 dias úteis por ano de serviço nas suas perguntas frequentes e distingue contratos de duração inferior a um ano, com proporcionalidade. Por isso, RH conserva a possibilidade de ajustar situações específicas; a plataforma não tenta deduzir vínculos ou tempo de serviço que não estão registados.

A base é calculada sem gravar saldos durante uma simples consulta. Na primeira aprovação final de férias de um ano sem saldo guardado, o servidor regista a base de 22 dias e o débito na mesma transação. A auditoria identifica a inicialização automática, o ano e o responsável pela aprovação. Aprovações concorrentes respeitam o saldo disponível. Não se alteram saldos existentes nem se atribuem funções automaticamente.

Para testar: atualizar a página, entrar em **Férias → Pedir férias**, selecionar datas e clicar em **Submeter para aprovação**. O pedido deve aparecer como **Submetido**, com a primeira etapa em curso. Antes da decisão final, o saldo mantém-se. Depois de todas as aprovações, descontam-se apenas os dias calculados, mantendo fins de semana e feriados fora da contagem por dias úteis.

O erro 500 de acesso observado em 30/10/2026 devia-se ao PostgreSQL local parado. A instância existente foi reiniciada na porta 55432; a verificação de saúde e a entrada com a credencial já configurada responderam com sucesso. Não se alterou a palavra-passe nem se repôs a base de dados. O servidor de piloto não foi atualizado.


Validação desta alteração: compilação e TypeScript aprovados; **137 testes automáticos** e **seis percursos de navegador** aprovados. Os testes verificam base automática de 22 dias úteis, feriados, submissão direta, rascunhos, passagem pelas quatro etapas, impedimento de autoaprovação, desconto apenas na decisão final, ajustes de RH, períodos entre anos, concorrência e reversão integral se a submissão falhar. Os percursos usam 375, 768 e 1280 píxeis e apenas contas fictícias na base isolada. Relatórios: `artifacts/testes-ferias-base22-node.log` e `artifacts/testes-ferias-base22-browser.log`; capturas: `artifacts/ferias-aprovacao-*.png`. Não foram criados pedidos nem alterados saldos reais para esta verificação.

## Verificação contínua — 19/11/2026

Foi implementada a reposição da base de testes antes de cada cenário de navegador, incluindo contas, módulos, vínculos e catálogos de fluxos. As cinco preparações de integrações passaram a ocorrer antes de cada teste. A validação inicial da sequência de isolamento, alterações de módulos, integrações e portal passou com 12 cenários; a execução final da suíte completa passou com **97 aprovados e zero falhas**. Esta alteração não modifica funcionalidades, dados operacionais ou migrações do sistema.


## Continuação — consistência dos registos das áreas — 19/11/2026

Os filtros de pesquisa, tipo e estado mantêm-se depois de guardar e atualizar indicadores. O arquivo atualiza também os totais do painel. Pesquisas em sequência ignoram resultados e falhas de pedidos anteriores, e a mudança de área reinicia o painel e o formulário. A lista apresenta carregamento, erro com nova tentativa e ausência de resultados filtrados; os estados aparecem em português.

A edição conserva os metadados existentes e as referências de responsável/unidade, mesmo quando estas não constam das opções disponíveis. Uma falha de gravação mantém os campos preenchidos; mudar o registo em edição carrega os valores corretos.

Validação desta continuação: compilação e TypeScript aprovados; **11 percursos de navegador aprovados, zero falhas**, abrangendo registos, estrutura/vínculos, origem de Requisições e revisão institucional. Os cenários de registos verificam 375/1280 píxeis, conservação de filtros, indicadores após arquivo, respostas fora de ordem, falhas antigas, recuperação da gravação e preservação dos dados. Os testes usam exclusivamente a base isolada. Não há nova migração nem implantação remota.


## SP-12.06 — proteção contra alterações concorrentes — 19/11/2026

Cada registo de área possui uma versão. Editar ou arquivar exige a versão que foi lida; uma tentativa desatualizada recebe conflito e não altera o registo nem cria auditoria de sucesso. A interface conserva o texto preenchido e permite **Recarregar versão atual**, confirmando antes de substituir uma edição por guardar. Se o registo tiver sido arquivado entretanto, não pode ser reativado por uma gravação antiga.

A migração 029 foi ensaiada num restauro e aplicada localmente com preservação dos dados anteriores. Clientes da API devem enviar `expected_version` no PATCH/DELETE e reler a lista antes de repetir um conflito. Pedidos antigos sem esse campo são recusados; criação mantém o contrato anterior. Build/TypeScript, **171 testes de servidor e 13 percursos de navegador relacionados** aprovados. A suíte completa de navegador não foi repetida nesta tarefa. Sem implantação remota.


## Reconciliação com detalhe e paginação — 19/11/2026

Foi preservado o trabalho adicional de detalhe/histórico, paginação, acessibilidade e inventário de privilégios já existente. A recuperação de um conflito passou a consultar o detalhe autorizado por ID; não procura o registo apenas na primeira página nem confunde a ausência nessa página com arquivo. O formulário continua a pedir confirmação antes de substituir texto por guardar.

Validação do estado atual: build aprovado, quatro testes Node focados aprovados e dez percursos de navegador dos registos aprovados. O novo cenário cria 25 registos e confirma que o alvo permanece fora da primeira página antes de recarregar e guardar a versão atual. Não há nova migração nesta correção. As suites completas anteriores referem-se às versões documentadas no histórico.


## SP-08.05 — acessos de Stocks por local — 19/11/2026

Stocks passa a guardar o modo de acesso da conta: histórico global ou por locais. No segundo, consulta e gestão têm âmbitos distintos, incluem sublocais ativos e respeitam vigência/revogação. Revogar ou deixar expirar a última atribuição não devolve acesso global. Administradores também respeitam o modo por locais quando migrados explicitamente.

Saldos totais/utilizáveis/expirados, histórico, CSV, comprovativos e indicadores institucionais aplicam o âmbito. Transferências exigem gestão nas duas pontas; uma ponta externa de um evento consultável não expõe nomes de caminhos ou identificadores de lotes fora do âmbito. O catálogo continua centralizado na gestão global. Em **Stocks → Locais → Acessos por local** é possível configurar atribuições e migrar/repor o modo com fundamento, versão e auditoria.

A migração 031 foi ensaiada e aplicada localmente com backup e preservação dos dados anteriores; não foram atribuídos locais reais para teste. Contas históricas sem atribuições mantêm o comportamento anterior até configuração explícita. A política e os limites estão em [Acessos de Stocks](docs/INSP_ACESSOS_STOCKS.md). Build/TypeScript, **180 testes de servidor aprovados; 9 percursos existentes e 4 novos percursos de navegador aprovados em execuções direcionadas**. A suíte completa de navegador não foi repetida. Sem implantação remota.
