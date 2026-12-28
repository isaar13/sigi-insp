# Stocks — acesso por local e migração de contas

Estado: implementação local da SP-08.05, 19/11/2026. A atribuição técnica não substitui autorização funcional. A composição real dos acessos deve ser validada no piloto.

## Política implementada

Cada conta possui um modo de acesso a Stocks, independente do perfil histórico e dos vínculos institucionais.

| Modo | Consulta | Operações |
|---|---|---|
| Histórico global (`legacy`) | Comportamento anterior: todos os locais, saldos e movimentos do módulo | Gestor de Stocks ou administrador conserva gestão global; perfil de consulta não movimenta |
| Por locais (`scoped`) | Só locais atribuídos e respetivos sublocais ativos | Gestão apenas onde existe uma atribuição vigente de gestão; catálogo global não pode ser alterado |

Ter o módulo Stocks é obrigatório em ambos os modos. O acesso por locais aplica-se também aos administradores. Ser membro de uma área ou ter um departamento principal não atribui locais automaticamente.

A unidade/serviço é associada ao local principal pelo cadastro existente; sublocais herdam essa associação. Os indicadores institucionais cruzam a área, o serviço herdado e os locais autorizados. Não conferem acesso aos saldos de outros locais da mesma unidade.

As atribuições somam-se. Gestão num local inclui os seus sublocais ativos. Consulta num sublocal não revoga uma gestão já recebida através do local superior. Ramos distintos podem ter gestão e consulta diferentes; uma transferência exige gestão em todos os locais envolvidos. Alterar a hierarquia pode alterar o âmbito e exige revisão das atribuições afetadas.

## Vigência e revogação

Uma atribuição exige conta ativa com Stocks, local e cadeia superior ativos, papel de consulta/gestão, fundamento, data inicial e eventual data final. As datas são inclusivas no calendário de Cabo Verde. Início omitido corresponde ao dia atual.

Registar uma atribuição ativa imediatamente o modo por locais, mesmo que a sua vigência só comece no futuro. Até ao início, essa atribuição não permite consulta ou movimentos. A interface avisa deste efeito antes da gravação.

A revogação exige versão atual e motivo, guarda autor/data e conserva a linha. Expiração, revogação, desativação do local ou ausência de atribuições vigentes deixam o âmbito vazio; **nunca repõem acesso global**. Uma atribuição revogada não pode ser reativada: uma nova concessão cria outro registo. Antes de renovar a mesma combinação de conta/local/papel com um registo expirado ainda não revogado, revogar esse registo e criar outro.

A migração 031 guarda o modo na conta. Contas sem histórico de atribuições mantêm o modo anterior. Contas com qualquer atribuição da 030, mesmo futura, expirada ou revogada, ficam no modo por locais. Não são criadas atribuições, pessoas ou fundamentos históricos.

## O que é protegido

| Recurso | Comportamento no modo por locais |
|---|---|
| Locais e lotes | Apenas os locais do âmbito efetivo |
| Materiais e categorias | Materiais com lote/saldo registado nos locais visíveis, incluindo saldos zero; categorias correspondentes |
| Quantidade física, utilizável e expirada | Somadas apenas nos locais autorizados |
| Histórico na interface | Até 300 movimentos autorizados, filtrados antes do limite |
| CSV de inventário/histórico | Mesmo âmbito; o histórico exportado inclui também os movimentos autorizados anteriores aos 300 da interface |
| Transferência entre âmbitos | O evento é visível se uma ponta estiver autorizada; caminho e identificadores da ponta externa são ocultados, incluindo os nomes guardados no histórico |
| Comprovativo PDF de saída | Só se o local de origem estiver autorizado; chamada direta fora do âmbito é recusada |
| Movimentos | Gestão em origem e destino, quando aplicáveis; consulta num dos locais não permite escrita |
| Materiais, categorias e organização de locais | Alterações de catálogo reservadas à gestão global histórica; uma gestão local não altera o catálogo comum |
| Indicadores das áreas | Apenas lotes autorizados que pertençam ao serviço associado à área, incluindo sublocais com serviço herdado |

O evento autorizado mantém os seus dados de negócio, como quantidade e fundamento; texto livre não é reclassificado automaticamente. O mínimo continua a ser o parâmetro do material, aplicado ao saldo visível; não foi criado um mínimo diferente por local.

A preparação inicial do material e do stock fica com a gestão global. Sem materiais elegíveis no âmbito, a interface não permite registar a primeira entrada local. Solicitar preparação legítima à gestão; não criar movimentos fictícios para preencher o seletor.

## Configuração na interface

Em **Stocks → Locais → Acessos por local**, um administrador com o módulo pode:

1. Consultar contas com Stocks, modo atual, perfil histórico e atribuições.
2. Migrar uma conta para **Por locais**, com fundamento e controlo de versão. Sem atribuições vigentes, a consulta fica vazia imediatamente.
3. Registar acessos de consulta/gestão, com fundamento e vigência. Esta ação também migra a conta para o modo por locais.
4. Revogar uma atribuição, preservando histórico e o modo por locais.
5. Repor **Histórico global** apenas por uma alteração explícita, fundamentada e auditada. É uma ampliação de âmbito; deve ter autorização funcional.

Uma conta administrativa migrada continua a poder gerir metadados de acesso, mas não ganha por isso saldos, comprovativos ou movimentos globais. O inventário técnico de privilégios históricos não substitui esta configuração efetiva dos locais.

Não são modificados módulos, perfil histórico, vínculos orgânicos ou palavras-passe ao mudar o modo. As novas verificações são imediatas no backend, sem depender de terminar sessões.

## Contrato de API

Todas as rotas estão sob autenticação e autorização do módulo Stocks. Mutações exigem CSRF/origem conforme a aplicação existente.

| Método / rota | Acesso / contrato |
|---|---|
| GET `/api/stocks/location-grants` | Administrador com Stocks; `{grants,accounts,locations}` para configurar acessos, sem saldos |
| POST `/api/stocks/location-grants` | Administrador; `user_id`, `location_id`, `role`, `justification`, `valid_from`, `valid_until`; grava atribuição e modo por locais na mesma transação |
| DELETE `/api/stocks/location-grants/:id` | Administrador; `reason` e `expected_version` da atribuição; não apaga a linha |
| PATCH `/api/stocks/location-access/:id` | Administrador; `mode`, `reason` e `expected_version` da configuração da conta |
| GET `/api/stocks/workspace` | Módulo; `scope.restricted`, `can_manage`, `can_manage_catalog` e `locations[].can_manage` refletem o acesso efetivo |
| POST `/api/stocks/movements` | Verifica gestão em cada local, além das regras de material, saldo, data e validade existentes |
| GET `/api/stocks/export` | Aplica âmbito a inventário e histórico; local solicitado fora do âmbito recebe 404 |
| GET `/api/stocks/movements/:id/receipt.pdf` | Módulo e local de origem autorizado; comprovativo inexistente/fora do âmbito recebe 404 |

A alteração/revogação usa bloqueio da conta; movimentos mantêm bloqueio partilhado da conta até ao fim da transação. Uma operação já autorizada pode terminar antes de uma revogação concorrente; depois da revogação, novas operações são recusadas. A alteração da hierarquia é serializada com os movimentos e a validação das novas atribuições. Não há chamadas externas nem geração de PDF dentro de uma transação de escrita.

Modo ou atribuição alterados entretanto recebem 409; dados inválidos recebem 400; falta de módulo/perfil recebe 403. As versões da conta são incrementadas também quando se alteram atribuições, para recusar uma mudança de modo baseada numa configuração antiga. Recarregar a configuração antes de repetir o pedido.

## Migração e ativação

A 030 cria as atribuições; a 031 acrescenta `users.stock_access_mode` e `users.stock_access_version`. A 031 não reescreve as colunas anteriores. O procedimento local restrito admite as duas migrações, cria backup, restaura uma cópia de ensaio e confere as colunas anteriores antes de aplicar.

Noutra instalação: rever migrações pendentes, fazer backup de base/uploads/configuração, ensaiar o restauro e a atualização, depois atualizar backend e clientes de forma coordenada. O build não migra a base automaticamente.

Antes de migrar uma conta real, validar os locais, a herança, os papéis e as datas; identificar substituição da gestão global e testar consulta, movimento, CSV e PDF. Os acessos históricos de contas sem atribuições não foram retirados em lote. A validação institucional da distribuição real permanece no piloto.

Para recuperação, manter backend compatível com o modo persistente ou suspender Stocks até à correção. Não repor uma versão que ignore o modo ou use ausência de grants como acesso global. Preservar tabelas, colunas, revogações, auditoria e registos das migrações.

## Evidências

Implementação: `apps/api/src/stock-access.ts`, `stock-routes.ts`, `institutional-routes.ts`; `apps/web/src/stock-access-panel.tsx`, `stocks.tsx`; tipos partilhados e migrações 030/031.

Testes: casos de âmbito, totais, CSV, PDF, movimentos, vigência, revogação concorrente, migração e volume em `tests/node/platform.test.ts`; regressão do acesso revogado em `tests/node/stock-location-grants.test.ts`; percursos em `tests/browser/stock-access.spec.ts` e ficheiros existentes de Stocks. Os resultados desta entrega e a referência do backup local estão no [relatório de implementação](INSP_RELATORIO_IMPLEMENTACAO.md).

Este controlo não implementa ligação automática entre Requisições e movimentos (SP-08.06), nem resolve universalmente o T11: contas mantidas no modo histórico e poderes noutros módulos ainda exigem revisão institucional.
