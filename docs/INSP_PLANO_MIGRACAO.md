# Plano de migração e reversão

## Estado da entrega inicial

A migração `024_institutional_workspaces.sql` foi exercitada apenas na base de testes separada, pelo runner existente. Não se executou `db:migrate`, seed, truncagem ou alteração de dados na base operacional. O build não aplica migrações. Os dados e alterações locais anteriores do utilizador foram preservados; não foi criado commit nem alterado o índice Git.

## Antes da ativação

1. Rever o diagnóstico e as competências com os responsáveis das seis áreas. Identificar o ambiente e a base correta sem divulgar credenciais.
2. Efetuar backup PostgreSQL em formato custom (`pg_dump -Fc`) e copiar o volume de uploads e a configuração protegida, conforme README. Guardar cópia fora do servidor. Não executar seed em bases com dados reais.
3. Restaurar a cópia numa instância isolada, confirmar contagens, códigos, anexos e acessos antigos. Esta prova operacional ainda está pendente.
4. Ensaiar `npm run db:migrate` e `npm run build` nessa cópia. O migrador serializa e aplica os SQLs ainda não registados numa transação. Inventariar primeiro migrações antigas pendentes, pois o comando não aplica apenas 024.
5. Confirmar requisições, tarefas, stocks, processos, calendário e anexos antes/depois. Nenhuma FK ou identificador histórico é substituído pela 024.
6. Só depois aplicar o mesmo procedimento no ambiente autorizado, numa janela acompanhada. Não ativar o piloto antes da confirmação de backup restaurável.

## Conteúdo da 024

Adiciona `kind`, `valid_from`, `valid_until` e validações a `task_units`, preservando todos os IDs e relações. Novas unidades antigas recebem tipo `other` até classificação explícita. Cria `institutional_workspaces`, `institutional_memberships` e índice de acesso. Não atualiza contas, passwords, módulos, permissões ou processos; não cria vínculos ou dados de demonstração.

## Configuração funcional após migração

Em Administração do sistema → Estrutura e vínculos:

1. Usar **Preparar as seis áreas**. A operação é transacional, auditada e repetível. Reutiliza designações equivalentes normalizadas; designações duplicadas ou pais divergentes já preenchidos interrompem a operação. A preparação preserva os pais das unidades existentes, para não alterar implicitamente o âmbito de chefias. O enquadramento superior das raízes antigas exige revisão explícita.
2. Rever unidades, tipo, superior, estado, vigência e departamento de compatibilidade. A hierarquia é configurável; não inventar departamentos para encaixar espaços de trabalho. Alterações de superior podem afetar permissões antigas de Tarefas e exigem rever os respetivos grants.
3. Associar explicitamente departamentos existentes às unidades corretas, sem fusões automáticas. Esta associação permite atribuir requisições históricas à área nos indicadores pessoais; requisições sem correspondência ficam fora dessas contagens.
4. Atribuir vínculos por utilizador com responsabilidade, fundamento e vigência. Nenhum perfil ou membro é inferido automaticamente.
5. Verificar as permissões dos módulos pelos mecanismos atuais. Vínculo não concede alçada nem substitui grants de tramitação.
6. Validar com contas de Laboratórios, SAF, CD e pessoa com duas funções; ensaiar expiração, revogação e URLs diretas. Recolher aceitação dos responsáveis antes do piloto.

## Reversão

Se a 024 falhar, a transação do migrador faz rollback. Se for necessário reverter a aplicação depois de uma migração bem-sucedida, repor a versão anterior dos artefactos executáveis e manter as tabelas/colunas aditivas e a linha em `schema_migrations`. A versão antiga ignora esses campos. Guardar os novos vínculos e auditoria para investigação e retoma. Não executar DROP/TRUNCATE ou apagar a linha da migração.

Se houve configuração orgânica posterior, comparar o backup com a auditoria: a inicialização não reparenta unidades existentes, mas alterações manuais de hierarquia/associações podem alterar escopos antigos. Reverter apenas metadados identificados e autorizados, numa transação e com auditoria; nunca apagar unidades com histórico. Para interromper acesso de uma pessoa à área, revogar o vínculo e preservar o registo. Uma reposição integral de backup é último recurso e depende da reconciliação de operações posteriores.

## Provas e limites

Testes automatizados verificam migração, preparação idempotente, IDs/estrutura reutilizados, múltiplos vínculos, negações de acesso, vigência, revogação e ciclos. O restauro completo de backup, ensaio em cópia operacional e aceitação formal não foram executados nesta entrega. Não há alegação de entrada em produção nem de cumprimento integral de T01–T15.

## Migração 025 — origem institucional de Requisições

Adiciona `origin_unit_id` (FK para o cadastro existente), `origin_unit_name` (nome registado) e índice por origem/estado à tabela única `procurement_requisitions`. Um CHECK exige ID e nome conjuntamente preenchidos ou conjuntamente nulos. As linhas antigas ficam nulas; não há atualização retroativa, movimentação de processos, mudança de grants ou eliminação de dados.

O código desta continuação exige a 025 além da 024. Ensaiar as migrações pendentes na cópia restaurada antes de ativar esse build. A ativação funcional continua a exigir cadastro revisto, associação explícita unidade/departamento, vínculos atuais e grants de tramitação validados pelos responsáveis. A preparação das seis áreas não cria essas competências.

Para reverter o código desta continuação, manter as colunas, o índice, os eventos e a linha da migração. A versão anterior ignora as colunas e continua a encaminhar pelo departamento já capturado; não apagar nem reclassificar as origens para regressar à interface anterior. O ensaio de restauro operacional e a migração na base operacional continuam pendentes.

## Atualização local posterior ao erro 500

Em 18/11/2026, após o pedido de reparar a aplicação local, o backup da base `insp_dev` foi restaurado numa base temporária e as migrações 024/025 foram ensaiadas e aplicadas localmente com verificação dos dados anteriores. O relatório de implementação regista a cópia de segurança e os resultados. As menções anteriores a migrações apenas em testes descrevem o estado das entregas iniciais. A validação institucional e a implantação em produção remota continuam pendentes.

## Migração 026 — vigência das funções de Requisições

A migração 026 adiciona vigência, autoria, fundamentação, revogação e controlo de versão às atribuições de Requisições já existentes em `procurement_grants`. Os grants anteriores são preservados integralmente; os novos campos ficam nulos, sem inventar fundamento, autor ou data histórica. O índice único ativo impede duas atribuições vigentes no mesmo utilizador, função e departamento, enquanto mantém revogadas no histórico.

As atribuições só são consideradas ativas quando não revogadas e quando a data atual está dentro da vigência. A concessão exige fundamento e, para funções de chefia de serviço, departamento explícito. A edição é protegida pela versão esperada e a revogação exige motivo fundamentado. Todas as operações recebem autor e registo de auditoria.

Esta migração foi aplicada localmente e confirmada na base `insp_dev` em 18/11/2026, juntamente com os campos das migrações 024 e 025. A reversão mantém as novas colunas, o histórico e a linha em `schema_migrations`; não elimina grants nem reclassifica vigências antigas.

## Migração 026 — vigência e revogação das funções de Requisições

Acrescenta fundamento, início/fim, autoria, data de concessão, metadados de revogação e versão a `procurement_grants`. Registos anteriores recebem versão 1 e os restantes metadados históricos permanecem nulos, mantendo função/âmbito e acesso. A data automática de criação é um default apenas para novos registos. O índice único passa a ignorar linhas revogadas, permitindo nova concessão sem apagar a anterior. Nenhuma função ou conta é criada automaticamente.

A migração foi aplicada localmente após backup/restauro de ensaio pelo procedimento restrito `scripts/atualizar-estrutura-institucional-local.mjs`, agora limitado às migrações conhecidas 024–026. Backup: `instance/backups/estrutura-institucional-2026-11-18T11-42-54-401Z/insp_dev.dump`, com relatório `verification.json` na mesma pasta. Comparação das colunas anteriores: 50 tabelas, 3492 linhas preservadas. O servidor remoto não foi atualizado.

### Reversão e compatibilidade

Após usar prazos ou revogações da 026, **não repor um backend anterior que ignore esses campos**, pois voltaria a considerar essas linhas como permissões vigentes. Para corrigir um problema, manter as verificações da 026 num backend compatível ou suspender o módulo durante a recuperação. Guardar o backup e toda a auditoria; não apagar linhas revogadas nem limpar os metadados para permitir o arranque antigo. Os procedimentos de reversão meramente aditiva das secções anteriores aplicam-se a 024/025, não autorizam ignorar a semântica de acesso da 026.

As rotas administrativas de atribuições mantêm os caminhos. Novas concessões passam a exigir `justification`; PATCH aceita apenas fundamento/datas e `expected_version`; DELETE passa a exigir `reason` e `expected_version` e conserva a linha. Clientes administrativos antigos devem ser atualizados para estes requisitos antes de gerir funções. Os pedidos, códigos, históricos de negócio e funções existentes são preservados.

## Migração 027 — motivo e autoria na revogação de vínculos

Foi integrada a migração `027_institutional_membership_lifecycle.sql` já presente no projeto, com conclusão do formulário de motivo na interface. O procedimento local restrito admite agora as migrações conhecidas 024–027. Backup/restauro de ensaio e aplicação local: `instance/backups/estrutura-institucional-2026-11-18T14-22-01-097Z/`, preservando os dados anteriores de 50 tabelas e 3523 linhas, com evidência em `verification.json`. Não se criaram vínculos ou competências nesta operação.

Antes de aplicar a 027 noutra instalação, verificar se existem vínculos já revogados sem autoria/motivo: esses registos exigem uma estratégia de compatibilidade histórica antes de validar a nova constraint. Não inventar autores ou motivos para satisfazer uma migração. O ensaio e a transação interrompem a aplicação se os dados não cumprirem os requisitos. Na instalação local ensaiada, a migração passou sem reescrever os dados anteriores.

## Revisão do cadastro antes do piloto

## Migração 028 — registos específicos das áreas

A migração `028_institutional_area_records.sql` cria um único cadastro de registos por área institucional. Os tipos funcionais continuam definidos no código partilhado e podem ser ampliados sem duplicar tabelas por unidade. A tabela não cria competências, aprovações ou fluxos legais.

A aplicação local recebeu o esquema em 18/11/2026 após backup em `instance/backups/estrutura-institucional-2026-11-18T17-01-59-595Z/`, restauro de ensaio e aplicação verificada. Foram conferidas 50 tabelas e 3546 linhas anteriores. Não se aplicou qualquer alteração remota.

Para reversão aditiva, manter tabela, linha da migração e dados criados pelos utilizadores. Antes de reverter o backend, exportar ou arquivar os registos necessários; não executar DROP/TRUNCATE sem backup aprovado. Os campos JSON não substituem regras estruturais que possam surgir numa validação funcional posterior.

A revisão administrativa em `/api/institutional/review` e respetiva interface não exigem nova migração, seed ou alteração de dados. Compilar e iniciar o backend atual permite usá-la sobre o esquema já atualizado. O retrato é obtido numa transação apenas de leitura. A exportação JSON gera uma nova leitura com data/hora próprias e contém nomes e responsabilidades.

Usar a revisão como apoio à reconciliação antes de alterar pais, departamentos ou vínculos. Não executar correções em lote a partir dos pontos identificados: unidades sem área e designações repetidas podem exigir decisões orgânicas específicas. O roteiro `INSP_ROTEIRO_PILOTO.md` distingue execução institucional, evidência técnica e aceite. Esta continuação foi disponibilizada apenas localmente; não atualizou o servidor remoto.


## Migração 029 — versão dos registos das áreas

Acrescenta `institutional_area_records.version integer NOT NULL DEFAULT 1 CHECK(version>0)`. Todos os registos anteriores começam na versão 1, incluindo os já arquivados. Não muda conteúdo, estado, identidade, responsável ou auditoria anterior. O procedimento local restrito admite agora 024–029.

Backup local e relatório de verificação: `instance/backups/estrutura-institucional-2026-11-19T12-03-09-904Z/`. O restauro de ensaio e a aplicação local verificaram 51 tabelas e 3565 linhas anteriores. A alteração não foi aplicada remotamente.

PATCH/DELETE exigem `expected_version` inteiro positivo. A transação bloqueia a linha, verifica a versão/arquivo, grava e incrementa a versão uma vez, com auditoria. Sem versão ou com valor inválido, a API devolve 400; conflito ou arquivo entretanto devolvem 409; ID inexistente/fora da área continua inacessível. GET/listagem e criação devolvem `version`. A criação não exige versão fornecida pelo cliente.

Atualizar frontend e clientes administrativos juntamente com o backend. Clientes antigos são recusados com segurança, sem assumir uma versão por omissão. Para recuperar de conflito, reler a lista autorizada e comparar os valores antes de repetir. Não apagar a coluna nem repor um backend que ignore a proteção: manter um backend compatível ou suspender a edição/arquivo durante a recuperação. Preservar tabela, dados, auditoria e linha em `schema_migrations`.


## Migrações 030/031 — acessos de Stocks

A 030 existente cria `stock_location_grants`. A 031 acrescenta `users.stock_access_mode` (`legacy`/`scoped`) e `stock_access_version`. As contas com qualquer histórico de grants ficam em modo por locais, mesmo se os grants estão futuros/expirados/revogados. Contas sem histórico mantêm o comportamento global anterior. Não se alteram os campos anteriores dos utilizadores nem se criam grants.

Aplicação local da 031: backup `instance/backups/estrutura-institucional-2026-11-19T16-27-52-030Z/insp_dev.dump`, restauro de ensaio e comparação de 52 tabelas e 3565 linhas anteriores. Evidência: `verification.json` no mesmo diretório protegido. A 030 já estava aplicada. A ativação local não migrou em lote contas sem atribuições nem criou permissões reais para ensaio.

Noutra instalação, atualizar backend e clientes com o esquema, rever a hierarquia e configurar acessos por conta com fundamento. A criação de um grant ativa o modo por locais imediatamente, inclusive com vigência futura; preparar a migração da conta antes de guardar. Alterações de modo usam versão otimista; grants/revogações incrementam essa versão. Repor modo histórico é uma ampliação explícita auditada, não uma consequência de remover grants.

Não reverter para código que ignore `stock_access_mode` ou use falta de grants como acesso global. Manter backend compatível ou suspender Stocks durante a recuperação. Preservar modo, versões, grants, revogações, auditoria e migrações. A validação e a distribuição real dos acessos continuam no piloto; [política de Stocks](INSP_ACESSOS_STOCKS.md).
