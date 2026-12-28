# Tablets Samsung Android e IMEI

Atualização aplicada em 30/10/2026 no Snipe-IT, a partir da tabela enviada pelo utilizador. A correção do cadastro dos tablets para Samsung Android foi confirmada no chat.

- 30 tablets ativos, etiquetas `TAB-INSP-01` a `TAB-INSP-30`, associados ao modelo genérico autorizado **Tablet Samsung Android**, id 24.
- Fabricante **SAMSUNG**, id 9, e categoria **Tablets**, id 3, reutilizados dos cadastros existentes. Não foi inventado um número de modelo comercial.
- Sistema operativo **Android**, no campo existente `_snipeit_sistema_operativo_2`.
- Campo personalizado **IMEI**, id 12, coluna `_snipeit_imei_12`, no conjunto **Tablets Samsung Android INSP**, id 5.
- 29 IMEI guardados exatamente como fornecidos, incluindo as barras. Nenhum número foi corrigido automaticamente. Os 29 valores são distintos e contêm 15 algarismos quando retiradas as barras.
- `TAB-INSP-05` permanece sem IMEI, conforme a célula em branco da tabela.
- `TAB-INSP-04`, `TAB-INSP-09` e `TAB-INSP-10` não passam a verificação Luhn e precisam de conferência no equipamento. Os valores originais foram preservados.

Os 52 ativos que continuam no modelo DELL não foram alterados. A transação comparou também todos os restantes ativos e registos eliminados, verificando a preservação de 264 registos fora do conjunto dos tablets. Números de série, atribuições, estado, localização, assinaturas e outros atributos dos tablets foram preservados. O campo IMEI não foi configurado para inclusão automática em emails/PDFs.

## Cópia, fonte e auditoria

Cópia privada persistente no contentor:
`/var/lib/snipeit/import-backups/tablets-imei-20261030T173046Z-6ae1cb.json`.

O ficheiro contém os atributos anteriores dos tablets, modelos e campos, bem como a tabela de origem. O resultado fica em `<cópia>.result.json`. Permissões 600, fora da pasta pública.

Fonte local privada, excluída do Git: `instance/imports/imei-tablets-20261030.json`. Resultado da conferência independente: `instance/imports/imei-tablets-20261030-result.json`.

Script: `scripts/importar-imei-snipeit-insp.py`. Sem `--apply`, verifica a tabela sem alterações remotas. A aplicação usa os modelos nativos do Snipe-IT, com uma transação para o novo conjunto de campos, o modelo e os dados dos tablets. A criação nativa do campo IMEI, que envolve DDL, é separada da transação de dados devido aos commits implícitos de MariaDB.

Foi confirmada a correspondência de todos os IMEI e a visibilidade do campo através do conjunto de campos do novo modelo. Os 30 ativos têm uma entrada nativa de atualização no histórico, atribuída à conta institucional id 1, sem iniciar sessão HTTP. As verificações usam os IDs dos ativos atuais: há etiquetas repetidas em registos antigos eliminados, que não foram modificados.

Para reverter, comparar os valores atuais com a cópia e repor apenas `model_id`, `_snipeit_sistema_operativo_2` e `_snipeit_imei_12` dos 30 IDs ativos, pela API/modelo nativo para manter a auditoria. Não restaurar integralmente os ativos nem apagar histórico, pois isso poderia substituir alterações posteriores. Só remover modelo/conjunto/campo após confirmar que não têm outras utilizações.
