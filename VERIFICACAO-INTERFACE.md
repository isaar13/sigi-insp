# Verificação manual da interface INSP

A interface ativa está em `apps/web/src/`. A migração `002_lead_time_policy.sql` separa o prazo de antecedência do bloqueio. A migração `003_account_and_vehicle_lifecycle.sql` permite eliminar registos das listas preservando o histórico e exigir a troca das palavras-passe temporárias. As contas existentes mantêm o acesso atual.

Antes de testar, execute `npm run db:migrate` e `npm run build`, reinicie o servidor Node.js se ainda estiver a usar a versão anterior e atualize o navegador. No Docker, reconstrua e recrie o serviço; as migrações são aplicadas no arranque.

## 1. Contraste e legibilidade

- [ ] Verificar fundo claro `#F8FAFC`, cartões brancos e ausência de sobreposição quando não há menu ou formulário aberto.
- [ ] Ler os textos secundários dos indicadores, cartões, documentos e rodapé sem aumentar o zoom. A cor de referência é `#475569`, com tamanho de pelo menos 13 px.
- [ ] Confirmar que “ÁREA DE TRABALHO” e “PLANEIE COM TEMPO” são legíveis e que o logótipo continua integrado no azul do menu.
- [ ] Num telemóvel ao sol, confirmar contraste e conforto de leitura. Os testes automáticos medem o contraste no navegador; a avaliação física ao sol continua a ser manual.

## 2. Textos e plurais

- [ ] Confirmar o título “Gestão de viaturas do INSP” e o cumprimento com o primeiro nome.
- [ ] Filtrar os dados para obter uma quantidade de 1 e verificar “1 viatura”, “1 pedido”, “1 viagem” ou “1 alerta”. Com zero ou vários registos, verificar o plural.
- [ ] Confirmar datas em dia/mês/ano e horas de Cabo Verde. As previsões compactas nos cartões usam dia/mês, conforme pedido.

## 3. Alertas da frota

- [ ] Como gestor ou administrador, verificar tipo de documento, matrícula, dias restantes e ligação “Ver viatura”.
- [ ] Confirmar ordem: documentos expirados primeiro, seguidos dos que expiram mais cedo.
- [ ] Confirmar cores e texto: vermelho para expirados e até 7 dias; laranja de 8 a 15; amarelo de 16 a 30. Não apresentar nesta lista documentos com mais de 30 dias.
- [ ] Clicar em “Ver viatura” e verificar que a lista abre filtrada para essa viatura. Limpar o filtro para voltar à frota completa.
- [ ] Sem documentos próximos de expirar, verificar “Sem alertas” e a explicação de que a frota está em ordem. Os outros avisos existentes continuam numa secção própria.

## 4. Viaturas

- [ ] Consultar matrícula, marca/modelo, tipo, lugares, combustível e estado em cada cartão.
- [ ] Filtrar por estado e tipo; verificar que “Limpar filtros” repõe a lista.
- [ ] Em “Em curso”, verificar o regresso previsto; em manutenção com um bloqueio datado, verificar o fim previsto. Sem data registada, apresentar uma explicação, sem inventar uma data de disponibilidade.
- [ ] Verificar que “Pedir esta viatura” só está ativo nas viaturas disponíveis e que abre o formulário com a preferência selecionada.
- [ ] Em viaturas indisponíveis, confirmar botão desativado e explicação visível.
- [ ] Como gestor, usar “Carregar fotografia” na página Viaturas, enviar um PNG/JPEG e confirmar a imagem no cartão. Esta funcionalidade já existia e foi preservada.

## 5. Indicadores clicáveis

- [ ] “Disponíveis agora” abre Viaturas com o estado Disponível.
- [ ] Como gestor/administrador, “Pedidos pendentes” abre Pedidos com o filtro Pendente.
- [ ] “Viagens em curso” abre a lista filtrada; para funcionários, apresenta apenas as próprias deslocações.
- [ ] Como funcionário, confirmar “Meus pedidos”, sem referência a pedidos para análise.
- [ ] Usar Tab e Enter para abrir os cartões; verificar foco visível e hover com o rato.

## 6. Antecedência

- [ ] Em Administração, configurar o prazo e manter “Bloquear pedidos fora do prazo” ligado. Introduzir uma saída com menos horas e confirmar aviso e bloqueio.
- [ ] Desligar a opção, guardar e abrir um pedido com saída futura mas inferior ao prazo. Confirmar o aviso de que o pedido pode ser enviado.
- [ ] Enviar esse pedido e confirmar que fica Pendente, sujeito à mesma aprovação de sempre.
- [ ] Confirmar que datas passadas continuam inválidas e que o regresso tem de ser posterior à saída.
- [ ] Reativar a opção se essa for a política desejada para o Instituto.

## 7. Ecrãs de 375, 768 e 1280 px

- [ ] Em 375 px: menu hambúrguer, cartões empilhados e botões/áreas clicáveis com pelo menos 44 px de altura.
- [ ] Em 768 e 1280 px: navegação lateral disponível e cartões legíveis, sem aperto de texto.
- [ ] Não deve existir deslocamento horizontal da página. Tabelas e calendário podem deslocar-se dentro da sua própria área.
- [ ] Abrir o formulário e o seletor de datas; confirmar que cabem no ecrã, que o calendário está em português e que Escape fecha a janela adequada.

## 8. Vazio e carregamento

- [ ] Ativar uma ligação lenta nas ferramentas do navegador e recarregar: verificar skeletons, sem overlay sobre a página.
- [ ] Navegar entre secções e calcular um relatório: verificar indicação de carregamento.
- [ ] Aplicar filtros sem resultados e confirmar uma explicação útil e a possibilidade de limpar os filtros.
- [ ] Verificar mensagens específicas para listas sem motoristas, documentos, manutenções, abastecimentos e eventos de auditoria.
- [ ] Ativar “reduzir movimento” no sistema e confirmar que os skeletons deixam de animar.

## 9. Eliminação e palavras-passe temporárias

- [ ] Em Viaturas, clicar em “Eliminar viatura”, verificar a identificação na confirmação e usar “Voltar” para cancelar.
- [ ] Confirmar a eliminação de uma viatura sem pedidos pendentes nem viagens atribuídas: desaparece da frota e da disponibilidade, mantendo os registos históricos nos relatórios.
- [ ] Tentar eliminar uma viatura com viagem atribuída ou em curso: deve apresentar uma explicação e preservar a viatura.
- [ ] Como administrador, criar um utilizador com uma palavra-passe temporária de pelo menos 12 caracteres. Experimentar “Gerar”, “Mostrar/Ocultar” e “Copiar”. Em HTTP sem acesso à área de transferência, a palavra-passe fica selecionada para copiar manualmente.
- [ ] Entrar com essa conta: deve surgir “Escolha a sua palavra-passe”. Abrir diretamente `/viaturas` ou outra secção deve continuar a exigir a troca.
- [ ] Introduzir uma confirmação diferente: deve explicar que as palavras-passe não coincidem. Escolher uma nova diferente da temporária e confirmar: deve permitir o acesso.
- [ ] Em Administração, definir outra palavra-passe temporária para essa conta: as sessões anteriores terminam e o próximo acesso volta a exigir a troca.
- [ ] Eliminar esse utilizador: desaparece da lista e perde o acesso, mantendo o histórico e a auditoria. Pedidos pendentes e viagens por concluir devem ser resolvidos primeiro.
- [ ] Confirmar que um funcionário não tem ações de eliminação e que um gestor pode eliminar viaturas, mas apenas o administrador gere utilizadores e palavras-passe temporárias.
- [ ] Confirmar que a própria conta não pode ser eliminada e que permanece pelo menos um administrador ativo.
