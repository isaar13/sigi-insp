# Património e assistência no SIGI-INSP local

O SIGI-INSP consulta equipamentos, alocações e histórico do Snipe-IT, permite acompanhar pedidos e respostas de assistência e enviar tickets ao osTicket. A implementação está no portal **local**, em `http://127.0.0.1:8001`. Não foi publicada no portal do servidor.

## Acesso por pessoa

Em **Administração → Editar utilizador → Acesso ao Património e Suporte Técnico**, atribuir os módulos necessários e um dos perfis:

| Perfil | Património no portal | Assistência no portal | Atalhos diretos para as plataformas |
|---|---|---|---|
| Utilizador | Equipamentos atualmente atribuídos à própria conta e o seu histórico | Apenas os próprios pedidos, mensagens e respostas públicas; pode enviar tickets | Não |
| Consulta INSP | Todo o inventário, alocações e histórico | Apenas os próprios pedidos, mensagens e respostas públicas; pode enviar tickets | Não |
| Administração de TI | Todo o inventário e histórico | Todos os pedidos e históricos, incluindo notas internas; pode enviar tickets em nome próprio | Sim |

O perfil de administrador geral do portal não concede Administração de TI automaticamente. As permissões são verificadas no servidor, não apenas nos menus. Alterar o perfil ou os módulos termina as sessões da conta. Edições que omitem o novo campo preservam o perfil existente. Novas contas recebem Utilizador por omissão.

O acesso direto às plataformas **a partir do portal** fica reservado a TI; as URLs são omitidas nas respostas às outras contas. As plataformas externas mantêm a sua autenticação e as suas permissões próprias. Esta alteração local não revoga contas externas nem altera as regras de acesso por IP dos sistemas externos.

## Equipamentos

- Conta associada pelo e-mail institucional exato; associações ambíguas não devolvem equipamentos pessoais.
- Consulta da API autenticada com conta técnica de leitura. Não há operações de edição, alocação ou devolução no portal.
- Contadores e filtros por tipo: Todos, Tablets, Computadores e Portáteis; vistas Cartões e Lista; pesquisa e filtros adicionais.
- Grupos iguais aos do Snipe-IT: Tablets (categoria 3), Computadores (2 e 8), Portáteis (5). Não se infere um portátil pela etiqueta.
- Estado com cor e indicação independente **Alocado / Não alocado**, baseada na atribuição real. “Ready to Deploy” é apresentado como “Disponível”. A API não é alterada para modificar estados.
- “Ver histórico” apresenta datas, ações, intervenientes e destino. Não expõe IPs, assinaturas, notas livres ou campos privados dos logs. Paginação de 50 registos.
- O endpoint de histórico confirma que o equipamento está no âmbito autorizado antes de consultar os eventos.

Contagens confirmadas pela API: 84 equipamentos, 30 tablets, 47 computadores e 0 portáteis identificados. Outros sete equipamentos pertencem a outras categorias.

## Assistência

- Lista por e-mail do solicitante, incluindo os e-mails associados à conta externa. Só TI consulta todos os pedidos, conforme a decisão do utilizador.
- Pesquisa sem distinção de acentos/maiúsculas, estado, solicitante na vista de TI e datas inclusivas de criação; botões Cartões/Lista e cores dos estados.
- “Ver histórico do pedido” apresenta a conversa, respostas de TI e eventos públicos de criação/fecho/reabertura. Notas internas são consultadas apenas por TI; entradas ocultas são excluídas para todos.
- Históricos são consultados no servidor pelo leitor existente via SSH e SELECTs preparados no osTicket; a API nativa de criação não fornece a consulta. Nenhuma base de dados ou chave é exposta ao navegador. O leitor transfere os parâmetros em base64 e usa parâmetros SQL para todos os identificadores de utilizador/ticket.
- A criação usa a API do osTicket, com o nome e e-mail da sessão do portal. Campos de identidade enviados pelo navegador não substituem o solicitante autenticado. Formulário com validação, CSRF, confirmação e preservação da mensagem em caso de falha.
- Testes do envio usam respostas simuladas. Não foram criados tickets reais nem enviadas notificações durante a validação.

## Configuração e migrações locais

As chaves ficam exclusivamente no `.env` local, fora do repositório. Não as copiar para o chat ou frontend:

```dotenv
INSP_INTEGRATIONS_ENABLED=1
SNIPEIT_URL=http://10.72.48.223:8000
SNIPEIT_READ_TOKEN=
OSTICKET_URL=http://10.72.48.223:8080
OSTICKET_API_KEY=
```

Os endereços atuais são `10.72.48.223:8000` (Snipe-IT) e `10.72.48.223:8080` (osTicket). Após a mudança DHCP de 09/11/2026, foram atualizados os endereços canónicos do Portal, Snipe-IT e osTicket e reiniciados os serviços necessários. A API autenticada confirmou 84 equipamentos e a leitura do osTicket confirmou três pedidos. A criação de um pedido real não foi usada como teste, para evitar registos ou notificações não solicitados. A rede continua em DHCP; solicitar uma reserva para `10.72.48.223` ou um nome DNS estável antes de considerar a alteração permanente.

As credenciais já configuradas são preservadas. A conta técnica `insp-portal-consulta` tem apenas `assets.view` e `users.view`; a chave emitida expira em 31/01/2027. A senha administrativa fornecida não foi guardada no código. Metadados da emissão: `/var/lib/snipeit/branding-backups/portal-api-20261102T114315Z-d3d181.json`.

Migração 023 acrescenta `users.integration_role`, sem promover administradores genericamente. Aplicação local protegida e com backup: `node scripts/aplicar-acesso-ti-local.mjs`; permite apenas `insp_dev` em localhost. A conta principal local `admin@insp.test` foi identificada como Administração de TI. Os outros perfis devem ser atribuídos em Administração. Backup anterior: `instance/backups/antes-acesso-ti-2026-11-02T14-59-47.399Z/database.dump`.

Compilar com `npm run build`. O servidor local usa `tsx watch`. Reentrar na conta após alterações de permissões.

## Validação

- Testes de permissões verificam separação entre administrador geral/TI, recusa de históricos de terceiros, módulos obrigatórios, identidade no envio e URLs reservadas.
- Testes de navegador usam contas e dados fictícios na base isolada: filtros, grupos, vistas, perfis, históricos, cores e envio simulado.
- Consultas reais de leitura confirmaram dez tickets, histórico de ticket acessível ao solicitante, exclusão de notas internas e recusa para um e-mail sem acesso. Histórico do tablet de teste da consulta real devolveu sete eventos, sem modificar o equipamento.
- Capturas locais em `artifacts/patrimonio-historico-*.png`, `artifacts/suporte-historico-*.png`, `artifacts/patrimonio-contagens-*.png` e `artifacts/suporte-lista-*.png`. As capturas de testes contêm dados fictícios.

Resultado final: 148 testes Node passaram; o teste adicional de persistência dos perfis e revogação de sessões passou separadamente; dez testes de navegador passaram em 390 e 1440 px. Compilação e tipos concluídos. As verificações reais foram apenas de leitura; envio de tickets validado com simulação, sem notificações reais.

## Paginação de Património e Suporte

As duas áreas usam os controlos de paginação comuns do portal, com 12 resultados por página por omissão e opções de 24 ou 48. A paginação aplica-se depois da filtragem, nas vistas Cartões e Lista. Os contadores globais continuam a mostrar o total autorizado; o controlo de página indica o intervalo visível do conjunto filtrado. Os filtros e a alteração da quantidade por página repõem a primeira página; mudar de vista mantém a página atual. Uma atualização conserva a página se ainda existir ou ajusta-a ao intervalo válido se o conjunto encolher. A filtragem/paginação não modifica equipamentos ou tickets externos e não altera o âmbito de permissões. Testes específicos em `tests/browser/integration-pagination.spec.ts`.

Validação da paginação: compilação concluída; oito testes de navegador passaram em 390 e 1440 px, incluindo avanço/recuo, última página parcial, filtros sem resultados, quantidade por página, atualização com menos registos e mudança de vista. Testes utilizaram apenas dados fictícios.

A vista **Lista** é o padrão ao abrir Património ou Suporte Técnico. O utilizador pode mudar para Cartões; essa mudança mantém a página e os filtros durante a utilização da área.
