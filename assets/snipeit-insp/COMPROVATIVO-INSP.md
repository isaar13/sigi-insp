# Comprovativo de alocação INSP

Aplicado ao Snipe-IT v8.8.0 em 30/10/2026, após o pedido do utilizador e a referência visual enviada no chat.

## Apresentação

PDF A4 com logótipo INSP, títulos em azul institucional, linha azul no cabeçalho, dados em duas colunas e secções de equipamento, destinatário, observações, termos de aceitação e assinatura. Os campos personalizados que o Snipe-IT permite incluir em PDFs continuam a ser apresentados. O texto dos termos chega do gerador nativo já sanitizado e é passado ao TCPDF sem nova interpretação de Markdown.

A assinatura é apresentada proporcionalmente numa área máxima de **60 × 20 mm**. A imagem original assinada não é redimensionada nem substituída no armazenamento. Nome e datas de alocação e aceitação acompanham a assinatura. Não foi acrescentada uma assinatura fictícia de quem entrega, pois o fluxo atual não disponibiliza esse dado ao gerador.

O novo modelo é usado apenas quando um novo PDF é gerado. Os comprovativos anteriormente guardados continuam a ser entregues a partir dos respetivos ficheiros originais. Esta alteração não reabre nem volta a assinar aceitações.

## Implementação e persistência

Fonte do renderer: `InspAcceptancePdf.php`, namespace `App\Support`. A única alteração no modelo nativo é o corpo de `CheckoutAcceptance::generateAcceptancePdf`, que delega a apresentação no renderer. As operações de assinatura, aceitação, armazenamento e auditoria do controlador não foram alteradas.

Ficheiros persistentes no servidor:

- `/home/inspadmin/snipeit/insp-theme/InspAcceptancePdf.php`
- `/home/inspadmin/snipeit/insp-theme/CheckoutAcceptance.php`

O `docker-compose.yml` monta esses dois ficheiros em modo de leitura nos caminhos correspondentes em `/var/www/html/app/`. Foi recriado apenas o serviço `app`, usando a imagem local existente, sem descarregar uma nova imagem. A base de dados e o volume de armazenamento foram preservados. O logótipo do PDF usa o campo nativo `acceptance_pdf_logo` quando definido e, caso contrário, o logótipo institucional configurado.

Antes de atualizar a imagem do Snipe-IT, integrar a delegação no modelo da nova versão, para não ocultar futuras alterações ao restante modelo com a cópia da versão 8.8.0. O renderer deve ser verificado contra a versão atualizada do TCPDF.

## Cópia e reversão

Cópia privada no servidor:
`/home/inspadmin/.snipeit-template-backups/before-acceptance-20261030T170845Z-9_az2mi4`.

Contém `CheckoutAcceptance.php` original e `docker-compose.yml` anterior. Para reverter esta publicação, repor a configuração Compose dessa cópia, após comparar com eventuais alterações posteriores, e recriar apenas `app` com `docker compose up -d --no-deps --pull never --force-recreate app`. Ao retirar os dois mounts, o contentor volta a usar o modelo original da imagem. Os PDFs e assinaturas existentes permanecem no volume de dados. Não executar limpezas ou migrações para esta reversão.

## Validação e prévia

Script de publicação: `scripts/aplicar-comprovativo-snipeit-insp.py`.
Script de geração de PDFs sintéticos: `scripts/previa-comprovativo-snipeit-insp.py`, com `--published` para usar o método nativo já publicado. Os testes apenas instanciam o modelo e geram bytes de PDF; não criam alocações, aceites, assinaturas ou registos de auditoria. A assinatura de demonstração tem essa identificação explícita e não corresponde a uma pessoa real.

Prévia: `previa-comprovativo.pdf` e `previa-comprovativo.png`. Dados fictícios, identificados no próprio documento.

Foram verificados: geração em A4; prévia curta numa página; ausência de assinatura; termos extensos em cinco páginas com o último parágrafo preservado; nomes e descrições extensos; caracteres especiais em campos personalizados; rejeição de imagem de assinatura inválida; tamanho apresentado da assinatura de demonstração de 60 × 15 mm; sintaxe PHP e autoload do renderer; acesso à página de login e carregamento do logótipo após a publicação.
