# Tema INSP para Snipe-IT

Endereço atual desde 09/11/2026: `http://10.72.48.223:8000`. A URL da aplicação foi atualizada após a mudança DHCP; dados, tema e templates foram preservados. A API autenticada foi verificada e confirmou 84 equipamentos. As referências a `.198` e `.227` nas secções históricas referem-se aos endereços anteriores. Detalhes e cópias das mudanças de IP em `deploy/PILOTO-INSP.md`.

Desde 02/11/2026, a lista de artigos tem filtros visíveis para Tablets, Computadores e Portáteis. Os 46 computadores classificados como UPS foram separados numa categoria de computadores cujo tipo ainda precisa de levantamento. Detalhes, contagens, verificações e reversão em `GRUPOS-DE-ARTIGOS.md`.

Preparado para a instalação v8.8.0, build 25378-g8d10063af9, consultada em 30/10/2026 em `http://10.72.48.198:8000`.

## Aplicação

1. Entrar com uma conta administrativa e abrir **Administração → Branding**.
2. Antes de guardar, copiar o CSS atual e registar os valores atuais de nome, logótipo, estilo e cores para poder reverter.
3. Nome: **INSP · Gestão de Património**.
4. Carregar `../../static/logo-insp.png` no campo de logótipo. Escolher o estilo **Logótipo e texto** (brand 3). Se o nome de upload diferir de `insp-branding-logo.png`, ajustar também o URL na regra `.main-sidebar .sidebar::before` do CSS.
5. Cor principal: **#153f60**. Texto de navegação: **#ffffff**. Cor de links claros: **#086b9b**; escuros: **#80ccf1**, se esses campos estiverem disponíveis.
6. Colar o conteúdo de `tema-insp.css` no campo **Custom CSS**, sem etiquetas `<style>`, e guardar.
7. Verificar login, equipamentos, filtros, edição, menu recolhido, telemóvel e os modos claro/escuro. Confirmar tabelas com deslocamento horizontal e impressão.

O CSS mantém os estados de disponibilidade, os avisos e os controlos de navegação do Snipe-IT. Usa o logótipo existente e apresenta a sua silhueta a branco no cabeçalho azul. Não modifica os templates PHP nem requer recompilar a imagem Docker. As definições de branding ficam guardadas pela própria aplicação.

### Impressão do relatório pelo navegador

A impressão da lista de equipamentos recebe cabeçalho institucional, tabela com contraste e espaçamento consistentes, cabeçalhos repetidos e linhas que evitam ser divididas entre páginas. Os controlos da aplicação e as caixas de seleção não aparecem na impressão. As regras estão limitadas ao relatório de ativos; a exportação CSV e os restantes comprovativos não são alterados.

### Exportação PDF da lista de equipamentos

A opção PDF do menu Exportar usa um perfil próprio no template da lista de equipamentos: A3 horizontal, logótipo e cabeçalho INSP, página numerada, cabeçalhos repetidos, linhas alternadas e colunas ajustadas à largura disponível. Os valores completos e todas as colunas continuam incluídos. O perfil aplica-se apenas à lista principal; CSV, Excel e os restantes formatos mantêm as opções nativas.

## Prévia

`previa.html` é uma maquete estática de equipamentos, com dados fictícios explicitamente assinalados. Usa a folha de estilos distribuída pela instalação consultada e o novo tema. Não é uma captura da sessão autenticada e os controlos são apenas ilustrativos.

As capturas desktop e móvel são guardadas na mesma pasta. A folha original `snipe-base.css` é uma cópia para prévia; não a colar no campo de CSS personalizado.

## Reverter

Repor os valores e o CSS guardados no passo 2. Se não havia CSS personalizado, limpar esse campo e repor o logótipo e as cores anteriores.

## Estado

Aplicado em 30/10/2026, após aprovação da proposta no chat, usando `scripts/aplicar-tema-snipeit-insp.py`. A alteração ficou limitada aos oito campos de branding e a um novo logótipo no disco público. O CSS anterior foi preservado antes do novo bloco. O SIGI-INSP e os restantes serviços não foram atualizados.

Cópia verificada dos valores anteriores, privada e persistente no contentor:
`/var/lib/snipeit/branding-backups/before-insp-20261030T151813Z-ff96ed.json`.

Logótipo publicado: `http://10.72.48.198:8000/uploads/insp-branding-logo.png`.

Verificado no navegador: página de entrada com título atualizado, imagem carregada, CSS institucional presente e nenhum erro JavaScript; viewport de 390 px sem transbordo horizontal; modo escuro com fundo correspondente. Capturas reais: `login-publicado-desktop.png` e `login-publicado-mobile.png`. Os percursos após autenticação ainda não foram testados nesta sessão.

### Correção da imagem da conta institucional

Em 30/10/2026, após o utilizador reportar a imagem quebrada no canto superior direito, foi confirmado que a conta institucional n.º 1 não tinha avatar e o presenter usava `/uploads/default.png`. Foi associado apenas a essa conta o logótipo em `/uploads/avatars/insp-branding-logo.png`, com CSS de 42 × 26 px e `object-fit: contain`. As outras contas mantêm as imagens existentes. Script: `scripts/corrigir-avatar-snipeit-insp.py`.

Cópia privada do avatar anterior: `/var/lib/snipeit/branding-backups/before-avatar-insp-20261030T152058Z-796c3c.json`. Cópia do branding antes do ajuste de tamanho: `/var/lib/snipeit/branding-backups/before-insp-20261030T152101Z-7d977a.json`.

Em 12/11/2026, a folha de estilos foi atualizada para a impressão do relatório e a lista de equipamentos recebeu um perfil PDF INSP. Cópia privada do branding anterior: `/var/lib/snipeit/branding-backups/before-insp-20261112T125510Z-0a2d79.json`.

O perfil de **Exportar → PDF** da lista principal gera A3 horizontal com cabeçalho, logótipo compacto, rodapé e paginação. A imagem de origem é `insp-pdf-logo.png` e é publicada no disco público apenas se ainda não existir; o script recusa substituir um ficheiro diferente. O script faz cópia privada do template anterior, recria o contentor para atualizar o mount e verifica compilação Blade, sintaxe PHP e disponibilidade do Snipe-IT. CSV, Excel e outros exportadores não são alterados. O perfil é aplicado à instância da tabela por `refreshOptions` (o `getOptions` do Bootstrap Table devolve uma cópia). O callback de cabeçalho/rodapé foi validado com a versão de AutoTable instalada (`beforePageContent`/`afterPageContent`). Depois da publicação, recarregar a página **Equipamentos** antes de exportar: o perfil PDF é carregado ao abrir a página.

Perfil corrigido publicado e validado em 12/11/2026. Cópia privada do template substituído: `/home/inspadmin/.snipeit-template-backups/before-insp-pdf-export-20261112T131513Z-87kwie8_/hardware-index.blade.php`. O teste do exportador com 160 linhas produziu 10 páginas A3, executando os callbacks de cabeçalho e rodapé em cada página; o PDF de teste ficou com 1.160.204 bytes.

Correção da integração publicada às 13:32Z: o teste com o próprio método `exportTable` confirmou que as opções são aplicadas após `refreshOptions`, que os 160 registos são preservados e que cabeçalho e rodapé aparecem nas 10 páginas. PDF de teste: 1.194.118 bytes. Cópia privada imediatamente anterior: `/home/inspadmin/.snipeit-template-backups/before-insp-pdf-export-20261112T133218Z-q42rqdkj/hardware-index.blade.php`.

## Comprovativo PDF de alocação

Foi aplicado um modelo próprio INSP para os novos comprovativos, seguindo a referência visual enviada pelo utilizador. Logótipo institucional, dados por secções, assinatura proporcional até 60 × 20 mm e paginação de termos extensos. Os PDFs e assinaturas já guardados permanecem intactos. Implementação, cópia de segurança, persistência Docker e verificações em `COMPROVATIVO-INSP.md`.

Ícone do separador atualizado em 02/11/2026 com o logótipo INSP (ICO de 16/32 px). Configuração nativa `settings.favicon`, ficheiro persistente nos uploads com nome versionado pelo hash, aplicado por `scripts/atualizar-favicon-snipeit-insp.py`. Backup da configuração anterior em `/var/lib/snipeit/branding-backups/before-favicon-20261102T111705Z-3ce66e.json`. Verificada a referência nos templates renderizados de login e artigos e o conteúdo servido por HTTP.
