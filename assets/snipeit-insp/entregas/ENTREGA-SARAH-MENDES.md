# Entrega conjunta de 24 tablets e acessórios a Sarah Mendes

Correção de acesso em 03/11/2026: a página Entregas devolvia 500 porque o diretório privado e os manifests tinham sido criados pelo CLI como root e não eram legíveis pelo utilizador web `docker`. Corrigido apenas esse diretório e os seus 25 JSON para proprietário/grupo do processo web, mantendo diretório 0700 e ficheiros 0600. Scripts operacionais e testes passam a executar PHP como `docker`; backups futuros usam um diretório privado próprio desse utilizador. A verificação inclui agora a renderização da listagem, detalhe, assinatura e PDF como o utilizador web. Não houve alterações às alocações, aceitações ou assinaturas nesta correção.

Atualização em 03/11/2026: incluído o **TAB-INSP-25**. A entrega mantém o número **INSP-ENT-20261103-SM-01** e passa a abranger **24 tablets, 24 cabos e 24 carregadores**, com uma única assinatura pendente. Cada cabo e carregador foi cadastrado individualmente no Snipe-IT, quantidade 1, na categoria **Acessórios de tablets** (ID 10), e alocado nativamente ao respetivo tablet. O nome e o campo Número do modelo identificam a etiqueta comum, por exemplo **Cabo de tablet · TAB-INSP-25**, número **TAB-INSP-25**. Esta ligação aparece nos registos nativos de acessórios e no comprovativo.

[Consultar acessórios no Snipe-IT](http://10.72.48.223:8000/accessories). A assinatura única também confirma a receção dos 48 acessórios discriminados. Não foram inventados fabricante, especificações ou números de série. Tablets permanecem como equipamentos. O comprovativo bloqueia a aceitação se a ligação de qualquer acessório tiver mudado.

Backup privado anterior a esta atualização: `private_uploads/import-backups/kit-tablets-sarah-20261103-153528-1e345118.json`. Backups dos templates: `/home/inspadmin/.snipeit-template-backups/before-delivery-accessories-bdgt_q3l` e `/home/inspadmin/.snipeit-template-backups/before-delivery-accessories-1wwizqu1`. Cadastro e ligações testados previamente numa transação revertida, incluindo bloqueio por mudança de acessório. Verificada a página real com os 24 tablets, etiquetas de cabo/carregador e um único campo de assinatura.

O restante texto regista a entrega inicial de 23 tablets, posteriormente complementada conforme acima.

Pedido de 03/11/2026. O utilizador escolheu explicitamente um único comprovativo INSP com os 23 tablets e uma única assinatura.

Etiquetas: TAB-INSP-18, 16, 17, 14, 19, 22, 23, 24, 26, 06, 13, 09, 12, 07, 10, 27, 28, 08, 29, 21, 04, 03 e 11.

Verificação inicial: 23 encontrados, modelo Tablet Samsung Android, todos sem alocação. Destinatária Sarah Mendes, ID 75 no Snipe-IT; conta desativada, sem necessidade de ativação para assinatura presencial através de TI. Não foi recolhida nem simulada uma assinatura da destinatária.

Implementado e alocado em 03/11/2026: os 23 tablets estão atribuídos à Sarah, no estado Em uso / Atribuído. As 23 aceitações nativas permanecem pendentes, sem assinatura nem PDF assinado. Os restantes equipamentos foram verificados e permaneceram inalterados.

Referência: **INSP-ENT-20261103-SM-01**.

[Abrir entrega no Snipe-IT](http://10.72.48.223:8000/hardware/insp-entregas/77dd57e1-b069-45b0-9f34-87e6dc98fcd3). Também disponível em **Artigos → Entregas INSP**. Na entrega física, TI abre **Recolher assinatura na entrega**, Sarah confere os 23 tablets e assina no único campo nativo. Confirmar apenas depois da assinatura real. Após confirmação, o mesmo comprovativo e a mesma assinatura ficam associados às 23 aceitações e históricos nativos.

O PDF usa o logótipo e cores INSP, lista as 23 etiquetas e IMEI e limita a assinatura a 60 × 20 mm. A prévia `previa-entrega-sarah.pdf` tem uma página A4 e está explicitamente marcada como pendente de assinatura.

Preservados: validação nativa da assinatura, CSRF, permissões e auditoria. Testes com registos sintéticos, revertidos por transação, confirmaram assinatura obrigatória, bloqueio quando muda uma alocação, assinatura/PDF comuns, bloqueio de aceitação repetida e recusa de acesso à conta técnica de consulta. A página real foi renderizada pelo controlador nativo e confirmou os 23 tablets e um único campo de assinatura, sem submissão.

Backup privado anterior às alocações: `private_uploads/import-backups/entrega-sarah-20261103-150229-b59bee79.json` (permissões 0600). Backup anterior à implementação: `/home/inspadmin/.snipeit-template-backups/before-consolidated-delivery-20261103T145604Z-elrwllfb`. O identificador da entrega, etiquetas e ligações estão em `entrega-sarah.json`. Nenhuma assinatura anterior foi reutilizada.
