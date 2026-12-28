# Roteiro de piloto SAF/Laboratórios

Estado: **preparado para execução institucional; não executado nem aceite**. Os testes automatizados existentes são evidência técnica separada. Não preencher resultados de aceitação com esses testes.

## Preparação do cadastro

1. Em **Administração do sistema → Estrutura e vínculos**, gerar a revisão. Confirmar com os responsáveis o enquadramento das unidades, departamentos de compatibilidade e vínculos. Designações repetidas podem ser legítimas em ramos distintos; investigar antes de corrigir.
2. Rever os pontos identificados e exportar a revisão atual. O ficheiro contém nomes e responsabilidades; guardar no local institucional autorizado para a evidência do piloto. A exportação consulta novamente o cadastro e pode refletir alterações posteriores ao painel.
3. Confirmar unidades superiores e vigências. Antes de mudar uma hierarquia, avaliar permissões de Tarefas nas unidades, tarefas abertas em que participa e acessos herdados. As contagens da revisão não substituem essa avaliação nem autorizam a mudança.
4. Confirmar pessoas e módulos. Vínculos institucionais permitem entrar nas áreas; as funções de tramitação são atribuídas separadamente. O vínculo de desenvolvimento do administrador ao Conselho não valida a composição real do órgão.
5. Registar a referência institucional que autoriza cada função de Requisições, o serviço e a vigência. Alçadas, delegações e incompatibilidades devem ser validadas antes de utilizar operações reais.
6. Escolher um ambiente de piloto autorizado, com backup restaurável e responsáveis definidos. Não usar a base operacional para dados fictícios. Na base de testes, os registos são descartáveis e os comandos de testes repõem os dados.

## Responsáveis a confirmar

| Participação | Pessoa autorizada | Unidade/serviço | Referência da autorização | Vigência |
|---|---|---|---|---|
| Coordenação do piloto | Por indicar | Por confirmar | Por indicar | Por indicar |
| Requisitante dos Laboratórios | Por indicar | Por confirmar | Por indicar | Por indicar |
| Chefia do serviço de origem | Por indicar | Por confirmar | Por indicar | Por indicar |
| Intervenientes SAF/financeiros | Por indicar | Por confirmar | Por indicar | Por indicar |
| Autoridade da etapa aplicável | Por indicar | Por confirmar | Por indicar | Por indicar |
| Execução e receção | Por indicar | Por confirmar | Por indicar | Por indicar |
| Administração técnica e observação | Por indicar | Por confirmar | Por indicar | Por indicar |

A mesma pessoa só acumula funções se isso for autorizado institucionalmente. O sistema não deduz uma política geral de incompatibilidades a partir deste roteiro.

## Cenários e evidências

| Cenário | Execução e resultado esperado | Evidência a registar |
|---|---|---|
| P01 — Revisão inicial | Gerar revisão; confirmar áreas, hierarquia e vínculos vigentes. Unidades sem departamento não são selecionáveis como origem válida de Requisições. | Data, exportação, divergências e decisão do responsável |
| P02 — Entrada nas áreas | Conta com vínculo vigente abre a área correspondente. Sem vínculo, área e URL direta não concedem acesso. Vínculo ao Conselho não abre Laboratórios/SAF automaticamente. | Conta de ensaio autorizada, URLs e resultados |
| P03 — Módulos e competências | O vínculo não acrescenta módulos nem funções. Administração técnica sem função não decide a requisição. | Módulos/funções confirmados e respostas de acesso |
| P04 — Registo da necessidade | Criar uma requisição de origem Laboratórios com dados autorizados; escolher unidade válida. Confirmar departamento e origem no detalhe. | Código único e origem registada |
| P05 — Tramitação | Seguir o fluxo aplicável ao tipo escolhido, com intervenientes e referências obrigatórias de cada etapa. Manter o mesmo registo entre origem, SAF, autoridade, execução e receção. | Código único, etapas, intervenientes e referências |
| P06 — Devolução e correção | Devolver para correção; confirmar origem preservada, corrigir conteúdo e reenviar no mesmo código. | Eventos de devolução/reenvio e versões |
| P07 — Vigência e revogação | Em dados de ensaio, verificar função programada, vigente, terminada e revogada. Revogar com motivo e confirmar retirada imediata do acesso funcional. | Histórico, fundamento e acesso antes/depois |
| P08 — Limites de consulta | Chefia de outro serviço não consulta nem decide o pedido por esse papel. Confirmar também documentos/exportação e novas notificações. | Resultado por conta e recurso, sem anexar documentos reservados desnecessários |
| P09 — Documentos e histórico | Confirmar origem e histórico do pedido em detalhe/PDF, autores e datas, sem duplicação por área. Revogação não elimina o histórico. | Código e referências dos documentos autorizados |
| P10 — Stocks | Confirmar que a consulta de existência segue o procedimento atual. A verificação na requisição é declarativa e não reserva nem movimenta stock automaticamente. | Resultado observado e procedimento de execução |
| P11 — Interface | Percorrer os mesmos cenários num computador e num telemóvel; verificar formulários, erros e acesso direto. | Dispositivo, navegador e problemas observados |
| P12 — Recuperação | Em ambiente de ensaio autorizado, restaurar backup e verificar esquema, registo e documentos abrangidos. Não repor código que ignore vigências/revogações da 026. | Referência do backup, restauro, verificações e responsável |

## Registo de execução e decisão

Preencher uma linha por cenário executado. Se houver divergência, descrever o observado e manter o cenário pendente até nova verificação.

| Cenário | Data / ambiente / versão | Executor | Código ou referência da evidência | Resultado observado | Divergência / ação / responsável |
|---|---|---|---|---|---|
| Por preencher | | | | Não executado | |

Decisão institucional: **por emitir**. Registar responsáveis pela validação, cenários aprovados e pendentes, limites de utilização autorizada e data de nova avaliação. Não declarar aceite global enquanto faltarem competências, configuração, recuperação ou cenários exigidos pelos responsáveis.
