# Comprovativos uniformes de entrega

Em 04/11/2026, o PDF individual e o conjunto passaram a usar o mesmo renderizador `App\Support\InspAcceptancePdf`. `InspDeliveryReceipt` adapta o manifesto conjunto, sem alterar a alocação, a aceitação ou o armazenamento nativos.

Ambos incluem título «Comprovativo de entrega», destinatário, email e número de funcionário quando disponíveis, quantidade, identificação dos equipamentos, modelo, instituição, série, IMEI, estado, campos adicionais permitidos, acessórios e respetivas etiquetas, declaração, notas, termos e assinatura pequena com datas. Campos desconhecidos aparecem como travessão; acessórios ausentes são indicados explicitamente. As datas novas seguem dia/mês/ano e hora de 24 horas.

Os novos manifestos conjuntos guardam os dados do destinatário e os detalhes dos equipamentos no momento da alocação. O individual obtém os dados do equipamento durante a geração nativa. Campos encriptados são excluídos e as permissões de empresa são respeitadas nos acessórios. Os termos HTML já sanitizados pelo Snipe-IT mantêm a formatação original.

Os PDFs anteriormente assinados não são reemitidos. A publicação confirmou que os oito ficheiros assinados existentes mantinham os mesmos hashes SHA-256. Backup: `/home/inspadmin/.snipeit-template-backups/uniform-receipts-37sx2h8s`.

Publicação restrita aos três ficheiros já montados: `python3 scripts/uniformizar-comprovativos-snipeit.py`. O instalador completo também inclui o renderizador comum para futuras instalações. Nenhuma alteração de volume ou recriação do serviço foi necessária.

Verificação: `python3 scripts/verificar-comprovativos-uniformes-snipeit.py`, sem gravações no inventário. Prévia individual de uma página e conjunto extenso de cinco páginas (24 equipamentos, 48 acessórios e campos adicionais), assinaturas exclusivamente fictícias, textos especiais escapados e rejeição de assinatura inválida. Os PDFs `previa-uniforme-*.pdf` são demonstrações sem validade documental.
