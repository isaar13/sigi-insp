# Comprovativos integrados nos fluxos nativos do Snipe-IT

Atualização de 04/11/2026. O Snipe-IT instalado já possuía alocação e devolução em massa. A integração passa a partir desses formulários, mantendo os botões da lista, as rotas e as operações nativas. Os documentos e registos anteriores são preservados.

## Utilização

- Um equipamento: usar **Alocar** ou **Devolver** na própria linha.
- Vários equipamentos: marcar as caixas da lista, escolher **Alocar** ou **Devolver** no menu de ações e clicar **Ir**. Também é possível usar as páginas nativas `/hardware/bulkcheckout` e `/hardware/bulkcheckin`.
- Alocação em massa a uma pessoa: o formulário nativo tem a opção de comprovativo conjunto. A operação continua a ser feita pelo `BulkAssetsController`. Depois abre-se a aceitação/assinatura nativa, com um PDF para todos os equipamentos e acessórios já associados.
- Devolução: o formulário original inclui conferência dos acessórios e assinatura. Estado, localização, data, nome, notas, campos personalizados e opções nativas continuam a passar pelos controladores originais. Acessórios não recebidos conservam a custódia da pessoa responsável; não são disponibilizados em stock.
- Acessórios, componentes e licenças: a assinatura também está incorporada nos seus formulários nativos de devolução. Componentes mantêm as quantidades parciais e licenças respeitam a possibilidade de reatribuição.
- Os consumíveis não possuem devolução nativa nesta instalação. O serviço de devolução de consumíveis não utilizados continua disponível pela rota anterior, sem substituir uma operação nativa inexistente.
- **Comprovativos** é o único atalho no menu para consulta: reúne documentos conjuntos, documentos individuais nativos assinados e comprovativos de devolução. Os atalhos operacionais separados Entregas INSP/Devoluções INSP foram retirados. As rotas antigas permanecem válidas para preservar ligações existentes.

A adaptação não cria uma alocação nova para artigos já alocados. Os 24 conjuntos de Sarah Mendes não foram realocados nem devolvidos por este trabalho.

## Implementação

Os ficheiros nativos revistos e adaptados estão nesta pasta; `manifest.json` identifica o destino de cada ficheiro e o hash da versão instalada que serviu de base. `scripts/preparar-integracao-nativa-snipeit.py` prepara as adaptações a partir da cópia revista em `/tmp/insp-native-integration`. Não reconstruir a partir de fontes de outra versão sem revisão.

`InspNativeWorkflow` é um adaptador para os controladores existentes. Na alocação conjunta, chama o controlador nativo sob transação e captura os registos de aceitação recém-criados; não utiliza a importação específica dos tablets. O comprovativo usa a designação genérica equipamentos, números de série/IMEI, modelos, notas, devolução prevista, termos sanitizados de cada modelo e acessórios associados. Uma assinatura e um PDF ficam ligados a todas as aceitações do conjunto. A alocação é protegida contra repetição pelo identificador da operação e por bloqueio do cache; uma falha não guarda parte de um conjunto.

Na devolução assinada, `InspReturn` chama os controladores nativos do tipo de artigo, com proteção contra recursão. Para devolução em massa, delega no `BulkAssetsController`, preservando as suas opções de localização, licenças e artigos associados. Os parâmetros assinados de conferência são validados contra o estado atual; uma alteração de alocação obriga a reconferir. A data de devolução escolhida no formulário consta do comprovativo, separada da data em que a assinatura e receção foram registadas. Uma tentativa inválida não conserva a imagem da assinatura nos dados antigos do formulário.

Os PDFs assinados existentes não são regenerados nem substituídos. Uma devolução parcial/total altera o estado da entrega, mantendo disponível o PDF original assinado. O comprovativo de devolução é um documento próprio. Os ficheiros privados continuam a ser escritos/lidos pelo utilizador web `docker`.

Aplicação: `scripts/aplicar-integracao-nativa-snipeit.py`. O script verifica as versões nativas revistas, valida PHP/Blade e preserva os mounts existentes. Usa apenas o projeto Docker **snipeit**, sem remover volumes. Não voltar a aplicar os scripts anteriores de menus/entregas por cima desta adaptação, pois voltariam a introduzir os atalhos separados.

Backups principais:

- Antes da integração: `/home/inspadmin/.snipeit-template-backups/before-native-workflow-i7o3jlpc`.
- Antes dos últimos ajustes: `/home/inspadmin/.snipeit-template-backups/before-native-workflow-cjf3o3ea`.
- Reposição das mensagens de sessão: `/home/inspadmin/.snipeit-template-backups/native-workflow-session-restore-99ufp0fz`.
- Navegação dos comprovativos de devolução: `/home/inspadmin/.snipeit-template-backups/native-return-navigation-hkifng3r`.
- Ajuste de seleção vazia: `/home/inspadmin/.snipeit-template-backups/native-return-empty-selection-o39cd7rj`.

## Verificação

`scripts/verificar-integracao-nativa-snipeit.py` executa os controladores reais com utilizador, equipamentos, acessório e localização sintéticos numa transação revertida, como o utilizador web. Verifica alocação de modelos diferentes, campos nativos, ausência de alocação duplicada ou parcial, aceitação pelo controlador nativo com uma assinatura/PDF, devolução individual e em massa, custódia de acessórios em falta, conclusão posterior da devolução, preservação do PDF assinado e bloqueio da conta técnica de consulta. Confirma por hash que o inventário real e os comprovativos de devolução permanecem inalterados.

`scripts/verificar-layout-integracao-nativa-snipeit.mjs` verifica no navegador os formulários nativos, carregamento da conferência, seleção de acessórios, assinatura e compatibilidade móvel. Usa cópias renderizadas e bloqueia todas as submissões ao servidor. A imagem usada nos testes identifica explicitamente DEMONSTRAÇÃO; nunca foi usada uma assinatura real da Sarah ou de outra pessoa.
