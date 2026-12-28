# osTicket INSP: tema e português

Endereço atual desde 09/11/2026: `http://10.72.48.223:8080`. Após nova alteração DHCP, foram atualizados o endereço de escuta no Compose e o `helpdesk_url`; o contentor web foi iniciado e a página de administração confirmou HTTP 200. Tema, idioma, ícones e dados foram preservados. As referências a `.198` e `.227` nas secções históricas referem-se aos endereços anteriores. Detalhes das mudanças e cópias privadas em `deploy/PILOTO-INSP.md`.

Aplicado em 30/10/2026 a pedido do utilizador, em `http://10.72.48.198:8080`, osTicket 1.18.4, contentor `insp-osticket-web-1`.

## Alterações

- Idioma principal `pt_PT`, português europeu. A conta administrativa Isaac tinha preferência de idioma vazia e acompanha o idioma principal. Não foram alteradas preferências individuais de outras contas.
- Logótipo INSP guardado pela API nativa `AttachmentFile`, com tipo `L`, e selecionado nos campos `staff_logo_id` e `client_logo_id` (ficheiro n.º 4).
- CSS próprio em `css/insp-theme.css`, com azul `#153f60`, botões azuis, painéis claros, logótipo branco e apresentação adaptada a telemóvel.
- Ligação à folha de estilos nos cabeçalhos `include/staff/header.inc.php`, `include/staff/login.header.php` e `include/client/header.inc.php`. Sintaxe PHP dos três ficheiros verificada antes de concluir.
- Traduções `pt_PT` dos textos de boas-vindas do portal e do título de entrada dos técnicos, mantendo os originais em inglês. Registos de tradução n.º 4 e 5.

Não foram alterados tickets, credenciais, SMTP, cron ou integrações de correio. Os ficheiros da aplicação estão no volume persistente `insp-osticket_web-data`. Uma atualização do código do osTicket poderá substituir os cabeçalhos; reaplicar a ligação ao CSS nesse caso.

## Pacote de idioma

Origem de distribuição: `https://s3.amazonaws.com/downloads.osticket.com/lang/1.14.x/pt_PT.phar`. O nome do diretório é o do pacote de tradução distribuído, não a versão da aplicação instalada. O arquivo PHAR foi validado e a tradução foi confirmada com a versão 1.18.4 em execução.

SHA-256: `1bb5239f1e93ee6027a4138fdd60472af7c2b01230356ed84442ef80ba852f55`.

Procedimento oficial: <https://osticket.com/download/> e <https://docs.osticket.com/en/latest/Admin/Settings/System.html>.

## Cópias para reversão

No servidor, fora da pasta pública:

- Estado original, cabeçalhos e definições: `/home/inspadmin/.osticket-branding-backups/before-insp-20261030T153003Z-by6ipqia`.
- Estado antes do ajuste final de apresentação móvel: `/home/inspadmin/.osticket-branding-backups/before-insp-20261030T153212Z-gh8t06q7`.
- Textos originais e traduções existentes antes da criação dos registos portugueses: `/home/inspadmin/.osticket-branding-backups/content-before-pt-20261030T153250Z.json`.

Para reverter o tema e idioma, restaurar os cabeçalhos da primeira cópia e os quatro campos de `settings.json` pela API de configuração. Repor ou retirar os novos ficheiros segundo o manifesto `files` da mesma cópia. Para reverter apenas os textos de boas-vindas, retirar as traduções de artigo n.º 4 e 5 depois de confirmar que ainda correspondem aos dois artigos registados na cópia. Preservar os textos base e os restantes ficheiros e registos.

## Verificação

Páginas públicas e de entrada de técnicos verificadas em navegador Chromium a 1440 e 390 px: logótipos carregados, CSS presente, traduções portuguesas visíveis, nenhum transbordo horizontal e nenhum erro JavaScript detetado na verificação inicial. Capturas na presente pasta. O painel autenticado não foi percorrido nesta sessão; foi validada a integração do seu cabeçalho e a tradução nativa de `Settings`, `Log In` e `Tickets`.

Scripts locais: `scripts/aplicar-tema-osticket-insp.py` e `scripts/traduzir-conteudo-osticket-insp.py`. O primeiro espera o pacote de idioma em `/tmp/osticket-pt_PT.phar`. Ambos criam cópias privadas antes de alterar o estado.

## Correção de legibilidade em 30/10/2026

Após o utilizador reportar letras escuras no menu principal e valores cortados nas listas, foram corrigidas a prioridade dos seletores de cor, a altura dos itens do menu e a altura útil dos campos de seleção e botões. Os menus principais usam letras brancas e os submenus mantêm letras azuis em fundo claro. Em telemóvel os submenus ficam contidos na largura da navegação.

Publicado apenas o CSS e a versão da ligação nos três cabeçalhos, através de `scripts/atualizar-css-osticket-insp.py`. Versão de cache: `f2cb98506416`. Cópia anterior: `/home/inspadmin/.osticket-branding-backups/before-css-20261030T154030Z-9tq_6qt2`. Não houve alterações à base de dados nesta correção.

Validação com os templates reais de cabeçalho e definições, renderizados por PHP CLI em leitura com `NOOP_SESSION` e sem submeter formulários: cinco itens do menu com texto branco, 13 listas visíveis com espaço vertical suficiente para o valor selecionado, submenus com contraste adequado e página sem transbordo horizontal a 390 px. Foi confirmado que o CSS servido coincide com o ficheiro revisto. Na verificação visual, scripts e endpoints da aplicação são bloqueados; apenas os estilos e imagens de logótipo são carregados. O teste não substitui um percurso interativo autenticado.

Capturas: `definicoes-corrigidas-desktop.png` e `definicoes-corrigidas-mobile.png`. Verificação: `scripts/verificar-layout-osticket-insp.mjs --published`, após gerar a renderização de leitura em `/tmp/osticket-settings-render.html`.

## Ícone e nome do separador em 30/10/2026

A pedido do utilizador, os três cabeçalhos passaram a referenciar ícones INSP próprios, em PNG de 16 e 32 px e SVG. O SVG enquadra o logótipo existente, apresentado a branco num fundo azul institucional; os PNG foram renderizados a partir desse SVG. Os ícones originais do osTicket não foram substituídos.

O título do cabeçalho administrativo normaliza `osTicket` para `INSP`, tanto no carregamento completo como nos fragmentos PJAX; títulos específicos, como números de pedidos, conservam a informação e recebem o prefixo INSP. O título da entrada dos técnicos é `INSP · Iniciar sessão de agente`. O portal mantém `INSP - Suporte Técnico`.

Script: `scripts/atualizar-separador-osticket-insp.py`. Cópia dos três cabeçalhos e manifesto dos novos ficheiros: `/home/inspadmin/.osticket-branding-backups/before-tab-20261030T154345Z-on2l_gns`. Versão dos ícones: `c1b6e026e53f`. Não houve alterações à base de dados.

Verificado no navegador: títulos da entrada e portal, respostas HTTP 200 dos três ícones e descodificação do SVG. Verificada também, por renderização de leitura do template PHP, a identificação INSP nos títulos completos, PJAX e de um pedido ilustrativo, sem criação de sessão HTTP nem registos de teste.

## Logótipo da tela de login em 30/10/2026

O utilizador reportou que o navegador ainda mostrava o logótipo osTicket na entrada dos técnicos. Numa sessão nova, o endpoint `scp/logo.php?login` já devolvia o logótipo INSP; o endpoint admite cache de 86400 segundos e o template mantinha a mesma URL da instalação original. A URL no template `include/staff/login.tpl.php` passou a incluir o identificador e a data de alteração de `staff_logo_id`, invalidando essa cache quando o logótipo muda. O texto alternativo passou a `INSP · Suporte Técnico`.

Script: `scripts/corrigir-logo-login-osticket-insp.py`. Cópia anterior: `/home/inspadmin/.osticket-branding-backups/before-login-logo-20261030T154724Z-qea7mwqx/login.tpl.php`. Nenhuma definição ou registo foi alterado nesta correção.
