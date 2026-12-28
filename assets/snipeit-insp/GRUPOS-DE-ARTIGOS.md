# Listagens separadas por tipo de equipamento

Aplicado em 02/11/2026 no Snipe-IT em `http://10.72.48.227:8000`, a pedido do utilizador. O utilizador confirmou que a distinção completa entre secretária e portátil ainda precisa de levantamento.

## Filtros visíveis na lista

O topo de `/hardware` apresenta botões com contagens e indicação do grupo ativo:

- `?insp_group=all`: todos os artigos, 84.
- `?insp_group=tablets`: categoria Tablets, 30.
- `?insp_group=computers`: categorias PC DESKTOP e Computadores — tipo por confirmar, 47.
- `?insp_group=laptops`: categoria PC PORTÁTIL, 0.
- `?insp_group=desktops`: ligação adicional aos computadores de secretária já classificados, 1.

O filtro é enviado como `category_id` ao endpoint nativo `api.assets.index`. A seleção limita os dados consultados pelo servidor e mantém os mecanismos nativos da tabela e de exportação. Os parâmetros nativos de estado, empresa, encomenda e fim de vida são preservados ao mudar de grupo. Uma chave de grupo desconhecida regressa ao grupo geral, sem aceitar categorias arbitrárias através desse parâmetro.

## Correção do inventário

A tabela de origem `/home/isaacr/Documents/Chat/INSP_Snipe-IT_Ativos_Rascunho.csv` identifica os computadores como tal, mas não distingue secretária de portátil. Foram cruzadas as etiquetas com os ativos atuais, encontrando 46 computadores associados ao modelo DELL partilhado cuja categoria era UPS.

Foi criada a categoria **Computadores — tipo por confirmar**, id 8, e um modelo **Computador — tipo por confirmar**, id 25, que preserva os restantes atributos do modelo de origem. Só os 46 computadores identificados foram associados a esse modelo. A categoria e os parâmetros do modelo DELL partilhado não foram alterados. Fabricantes, números de série, sistemas operativos, alocações, localizações, notas e restantes campos dos ativos foram preservados. Os tablets e os seus IMEI permanecem intactos.

Um computador já estava registado na categoria PC DESKTOP e mantém essa classificação. Nenhum equipamento foi classificado como portátil por inferência do nome, hostname, RAM ou utilização de UPS. A categoria de portáteis fica pronta para o levantamento.

Cópia privada dos dados anteriores no volume persistente:
`/var/lib/snipeit/import-backups/computer-categories-20261102T105354Z-41e8e7.json`.

A correção usou transação e os modelos nativos, com histórico associado à conta institucional. Foram comparados todos os atributos dos ativos, incluindo os eliminados: apenas `model_id` e a data de atualização dos 46 computadores foram autorizados a mudar.

## Templates e persistência

Scripts locais: `scripts/separar-computadores-snipeit-insp.py`, `scripts/aplicar-filtros-snipeit-insp.py` e `scripts/verificar-grupos-snipeit-insp.py`.

Ficheiros no servidor, montados em leitura no contentor:

- `/home/inspadmin/snipeit/insp-theme/hardware-index.blade.php` → `resources/views/hardware/index.blade.php`.
- `/home/inspadmin/snipeit/insp-theme/insp-asset-groups.blade.php` → `resources/views/partials/insp-asset-groups.blade.php`.

Cópia do template e do Compose antes da publicação:
`/home/inspadmin/.snipeit-template-backups/before-asset-groups-20261102T105718Z-gu0yai4f`.

Foi recriada apenas a aplicação no projeto Docker existente `snipeit`, sem descarregar imagens nem alterar bases de dados ou volumes. A personalização deverá ser integrada no template da nova versão antes de atualizar a imagem do Snipe-IT.

## Verificação

Os templates foram compilados e o PHP resultante passou a verificação de sintaxe. Foram renderizados o controlador e os templates nativos em memória, com a conta institucional, e chamadas as ações da API com o `FilterRequest` e o middleware nativo de paginação. Não foram criadas sessões HTTP nem registos para os testes. Contagens verificadas: 84, 30, 47, 0 e 1; cada resposta filtrada contém apenas as categorias autorizadas para o respetivo grupo.

As renderizações de verificação e os resultados da API ficam apenas em `/tmp/insp-asset-group-review`, com acesso privado. Não devem ser publicados, pois contêm os dados correntes do inventário.

Para reverter os filtros, comparar e repor o Compose guardado, retirando apenas os dois mounts desta alteração, e recriar `app`. Para reverter a classificação, repor apenas o `model_id` dos 46 IDs registados na cópia pela API/modelo nativo, preservando alterações posteriores e o histórico. Não restaurar integralmente os ativos nem eliminar modelos/categorias enquanto tiverem referências.

Correção de visibilidade em 02/11/2026: o painel dos filtros passou para fora da grelha flutuante da tabela, que o encobria. Acrescentados atalhos Tablets, Computadores e Portáteis sob Artigos no menu lateral. Esses atalhos abrem o grupo completo, sem herdar um filtro de estado anterior; os botões superiores conservam os filtros de estado da vista atual.

Publicação persistente: `scripts/corrigir-visibilidade-filtros-snipeit-insp.py`; inclui também o bind mount de `insp-theme/default.blade.php`. Backup remoto: `/home/inspadmin/.snipeit-template-backups/filter-visibility-20261102T111102Z-hhnb77z4`.

Validação: renderização nativa e API confirmaram 84 artigos, 30 tablets, 47 computadores, 0 portáteis identificados e 2 não implementáveis. `scripts/verificar-layout-filtros-snipeit-insp.mjs` confirmou dimensões e ausência de sobreposição dos quatro botões em 1440 e 390 px, incluindo Não implementável. A verificação visual usa HTML nativo e recursos estáticos, com scripts bloqueados; os dados da tabela foram validados separadamente pela API nativa.
