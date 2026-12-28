# Piloto instalado no servidor INSP

## Endereço atual — 09/11/2026

O servidor passou novamente por DHCP, de `10.72.48.227` para **10.72.48.223**. Foram atualizados o `APP_URL` do Portal e do Snipe-IT, o endereço publicado do osTicket e o seu `helpdesk_url`; os três serviços foram reiniciados e verificados com HTTP 200. Endereços atuais: `http://10.72.48.223`, `http://10.72.48.223:8000` e `http://10.72.48.223:8080`. A configuração de rede do Linux permanece em DHCP; é necessária uma reserva DHCP ou nome DNS estável para evitar novas quebras. MAC de `eth0`: `00:15:5d:38:c3:02`.

Cópia privada da mudança atual: `/home/inspadmin/.insp-ip-backups/before-10.72.48.223-20261109T123520Z-fxzercjm`; a cópia da mudança anterior para `.227` permanece em `/home/inspadmin/.insp-ip-backups/before-10.72.48.227-20261102T104126Z-i_k7tkxm`. Os ficheiros de configuração estão protegidos no servidor e não devem ser copiados para o repositório. Procedimento: `scripts/atualizar-ip-plataformas-insp.py`, com nomes de projeto obtidos dos contentores existentes (`snipeit`, `insp-piloto`, `insp-osticket`). Apenas os serviços de aplicação foram recriados, usando as imagens existentes; não houve atualização de código do Portal, migrações nem importação de dados. Nginx do Portal foi recarregado após a recriação da aplicação.

Verificado no navegador: três entradas acessíveis, logótipos carregados, sem pedidos ao IP anterior nem erros JavaScript. Portal, Snipe-IT e osTicket saudáveis. A API autenticada do Snipe-IT confirmou 84 equipamentos; a leitura de tickets voltou a funcionar. Os scripts administrativos locais passaram a usar `.223`; a identidade SSH continua verificada contra a chave previamente conhecida do mesmo servidor, através de `HostKeyAlias=10.72.48.198`.

Na primeira tentativa, a ausência do nome explícito do projeto Portal fez o Compose tentar criar um projeto separado, sem conseguir iniciar aplicações. As configurações foram repostas, e os dois volumes vazios e a rede sem contentores dessa tentativa foram removidos após verificar os respetivos nomes, etiquetas e ausência de utilização. A aplicação correta reutiliza os volumes `insp-piloto_*`. Os endereços `.198` nos registos históricos abaixo referem-se ao estado anterior.

## Situação atual — desenvolvimento local, 29/10/2026

Por decisão do utilizador, o servidor só será atualizado quando a plataforma estiver concluída, validada e aprovada. As alterações recentes de Tarefas, Stocks, Requisições e Expediente estão a ser desenvolvidas e testadas localmente; os registos históricos abaixo descrevem o piloto publicado e não significam que os módulos administrativos já estejam no servidor.

Na base local foram aplicadas as migrações até `015_administrative_processes.sql`, com cópia privada da base e dos uploads. Os cinco módulos utilizam a sessão existente. Os módulos novos têm funções próprias: conceder o módulo ao utilizador não atribui competências de aprovação nem acesso clínico. O administrador técnico configura os acessos e os fluxos; os direitos de férias e os fluxos de processos exigem validação institucional antes da utilização.

A preparação e as regras pendentes estão em `PORTAL-INSP.md`. Para a atualização futura, preservar `.env`, uploads e volumes, criar cópias verificadas, aplicar as migrações por ordem e configurar os acessos aprovados. Não executar `seed`, limpezas de demonstração ou importações locais sobre a base do servidor. A importação do inventário e a migração dos dados administrativos deverão ser planeadas separadamente, para não duplicar materiais nem substituir dados reais.

## Histórico do piloto publicado

Verificado em 22/10/2026.

- Endereço: http://10.72.48.198
- Acesso: rede interna do Instituto ou VPN, por HTTP.
- SSH: `inspadmin@10.72.48.198`.
- Servidor: `inspserver`, Ubuntu 26.04.1 LTS, x86_64.
- Pasta remota: `/home/inspadmin/insp-transporte-piloto`.
- Projeto Docker Compose: `insp-piloto`.
- Serviços: `app`, `db` (PostgreSQL 16), `worker` e `proxy` (Nginx).
- Porta pública do piloto: 80. A API fica em `127.0.0.1:8001`; PostgreSQL é acessível apenas na rede do projeto.
- Volumes persistentes: `insp-piloto_postgres_data` e `insp-piloto_uploads`.

O Snipe-IT existente continua no projeto `snipeit`, na porta 8000.

Em 30/10/2026 foi aplicado, com aprovação no chat, o branding **INSP · Gestão de Património** apenas ao Snipe-IT v8.8.0: logótipo INSP, cores institucionais e CSS personalizado. Cópia das definições anteriores no volume persistente do contentor: `/var/lib/snipeit/branding-backups/before-insp-20261030T151813Z-ff96ed.json`. Página de entrada verificada em computador, telemóvel e modo escuro; os fluxos autenticados não foram testados. Detalhes em `assets/snipeit-insp/README.md`. Esta alteração não publica as alterações locais do SIGI-INSP.

## Dados e contas

Inicialmente foi criada uma base própria com dados fictícios: seis viaturas de demonstração, quatro motoristas, dez utilizadores e oito pedidos iniciais. A verificação acrescentou o pedido fictício n.º 9, aprovado e depois cancelado, libertando os recursos.

Em 21/10/2026 foram removidos os dados operacionais de teste, incluindo sete viaturas (uma já eliminada das listas), quatro motoristas, nove pedidos, documentos fictícios, viagens, manutenções, abastecimentos, notificações, emails pendentes e auditoria anterior. As 11 contas existentes, os perfis, sessões, departamentos e configurações foram preservados. Uma comparação integral das contas e perfis dentro da transação confirmou a preservação. Foi registado um novo evento de auditoria `cleanup_demo`.

Backup anterior à limpeza: `/home/inspadmin/.insp-piloto-backups/pre-limpeza-20261021T170317Z`, contendo `database.dump`, o manifesto validado com `pg_restore -l` e `uploads.tar.gz`. O procedimento utilizado está em `scripts/limpar-demonstracao.sql`; recusa viaturas, pedidos, motoristas ou ficheiros diferentes do cenário conhecido. Não deve ser executado depois de começar o uso real. A frota real foi cadastrada após confirmação do utilizador, conforme a secção abaixo.

Contas principais: `admin@insp.test`, `gestor@insp.test` e `ana@insp.test`. A palavra-passe inicial foi entregue no chat e está no ficheiro privado `/home/inspadmin/.insp-piloto-acesso.json`, com permissões 600. Esse ficheiro fica fora do contexto de compilação Docker e do pacote de código. O `.env` remoto também tem permissões 600; a palavra-passe temporária do seed foi removida do ambiente dos serviços.

SMTP permanece por configurar; os emails aguardam na fila. As notificações internas funcionam.

## Gestão de utilizadores e viaturas

A migração `003_account_and_vehicle_lifecycle.sql` acrescenta eliminação com histórico preservado e palavras-passe temporárias. O administrador cria e redefine credenciais temporárias; a troca é obrigatória antes de aceder aos dados e às operações. As credenciais das contas anteriores à migração mantêm-se.

A eliminação exige resolver pedidos pendentes ou viagens atribuídas. Os registos saem das listas operacionais, preservando referências e histórico; a própria conta e o último administrador ficam protegidos.

## Operação

Depois de entrar por SSH:

```bash
cd /home/inspadmin/insp-transporte-piloto
sh deploy/piloto.sh ps
sh deploy/piloto.sh logs --tail 100 app worker
```

Para atualizar, guarde uma cópia dos dados, transfira o novo código para esta mesma pasta preservando o `.env` e os volumes, e execute:

```bash
sh deploy/piloto.sh up -d --build --wait
```

As cópias iniciais do PostgreSQL e dos uploads ficam em `/home/inspadmin/.insp-piloto-backups`, numa pasta privada, fora do contexto Docker. As instruções gerais e os exemplos de backup estão em `deploy/PILOTO.md` e `README.md`.

## Verificações realizadas no endereço publicado

- Saúde dos serviços, escrita na pasta de uploads e persistência em volumes.
- Entrada e permissões de administrador, gestor e funcionário.
- Pedido com antecedência, aprovação e cancelamento através da API publicada.
- Exportação PDF e Excel.
- Interface a 375 px e calendário de edição do motorista em português.
- Base de dados, aplicação e proxy saudáveis; worker ativo; serviços do Snipe-IT ativos.
- Migração 003 aplicada após cópias do PostgreSQL e dos uploads; 33 testes de integração e 18 testes de navegador passaram antes da atualização.
- Percurso de acesso temporário, troca obrigatória, redefinição e revogação de sessões confirmado no endereço publicado, com uma conta de verificação criada e eliminada das listas no final.
- Eliminação de uma viatura de verificação e geração/cópia de palavras-passe no HTTP interno confirmadas. As contas e palavras-passe dos três perfis existentes mantiveram-se.

Capturas locais: `artifacts/piloto-servidor-desktop.png` e `artifacts/piloto-servidor-mobile.png`. O script `artifacts/verificar-piloto.mjs` serve para a verificação inicial e cria um pedido fictício cancelado; não é uma monitorização sem efeitos sobre os dados.

O script local `artifacts/verificar-gestao.mjs` verifica as funcionalidades de gestão, criando e retirando das listas uma conta e uma viatura próprias para esse teste. Esses registos de verificação permanecem no histórico e na auditoria.

## Frota real cadastrada em 21/10/2026

As imagens dos três cartões foram substituídas, a pedido do utilizador, por ilustrações de catálogo criadas com imagegen. Têm fundo claro, matrícula correspondente e legenda «Imagem ilustrativa». Os PNG finais e os prompts estão em `assets/frota/`. As duas fotografias originais permanecem no volume de uploads e na tabela `files`; a auditoria guarda as referências anteriores. Backup anterior à substituição: `/home/inspadmin/.insp-piloto-backups/pre-ilustracoes-20261021T171311Z`. As imagens foram verificadas visualmente e a sua integridade no servidor confirmada com SHA-256.

A ilustração atual da Hiace é `assets/frota/ST-22-UT-branca-ilustracao.png`: branca, longa e com teto alto, conforme referência posterior do utilizador. A versão anterior também foi preservada.

## Motoristas reais cadastrados em 21/10/2026

Helder Tavares, Wilson Vaz e Edmilson Lima foram cadastrados. Contacto, número e validade da carta permanecem `NULL`, apresentados como «Por confirmar». Ficam inativos até confirmar o número e a validade da carta; o contacto é opcional. A migração 005 e a API impedem ativar um cadastro sem os dados da carta. A consulta do painel não produz alertas de validade para datas desconhecidas.

As 11 contas, respetivos perfis e três viaturas foram preservados. Backup anterior à atualização: `/home/inspadmin/.insp-piloto-backups/pre-motoristas-reais-20261021T171853Z` (base de dados, manifesto e código alterado). Compilação concluída localmente e no servidor; 35 testes passaram, incluindo cadastro incompleto, bloqueio de ativação, ausência de alertas falsos, exclusão da disponibilidade e conclusão do cadastro. Saúde do sistema confirmada após o cadastro.

## Atribuição pela gestão

O funcionário indica datas, destino, finalidade, ocupantes e observações. O formulário não permite escolher viatura, tipo preferido ou dispensar motorista. Os cartões da frota mantêm a consulta dos estados, com indicação de que a atribuição pertence ao gestor. A API rejeita pedidos novos com viatura preferida, tipo preferido ou dispensa de motorista; campos de atribuição enviados no pedido não criam reservas.

Na aprovação, a gestão tem obrigatoriamente de selecionar viatura e motorista, incluindo pedidos antigos que indicavam não precisar de motorista. O administrador mantém as funções de gestão já existentes. Os registos e pedidos existentes são preservados.

Backup anterior à alteração: `/home/inspadmin/.insp-piloto-backups/pre-atribuicao-gestor-20261021T173953Z`. Validação: compilação, 36 testes da API e 18 cenários de navegador (os cenários antigos foram ajustados à ausência da escolha de viatura e ao cadastro incompleto inativo; os casos afetados foram repetidos com sucesso).

## Saída de teste autorizada — pedido 11

A pedido explícito do utilizador, o pedido 11 (Santa Cruz, Toyota Hilux ST-68-RF, Helder Tavares) foi antecipado de 22/10 para 21/10/2026 e a saída foi registada pela API às 16:51 de Cabo Verde. O período foi deslocado preservando a duração de 69 minutos. A finalidade recebeu o prefixo `[TESTE]` e as observações identificam a simulação. Quilometragem inicial: 10 000 km, conforme cadastro; combustível: 80% fictício, explicitamente identificado como não medido no registo da saída. Após a simulação, o pedido ficou `in_progress`; na verificação posterior à atualização da manutenção, já se encontrava `completed`.

O horário anterior ficou na auditoria `reschedule_test`. Foi usada uma sessão temporária de gestão, removida após a operação; não foram alteradas contas ou credenciais. Backup anterior: `/home/inspadmin/.insp-piloto-backups/pre-saida-teste-11-20261021T175113Z`. Procedimento local: `scripts/antecipar-saida-teste.mjs`, limitado ao pedido 11 aprovado e sem saída anterior. Não voltar a executar para simular outra viagem.

## Manutenção sem custos e datas indicativas

O formulário passou a distinguir «Data da manutenção realizada» de «Previsão da próxima revisão (opcional)». Pode registar intervenções realizadas antes ou depois da previsão, sem bloqueio automático pela data. Os bloqueios explícitos por período continuam disponíveis e sujeitos à compatibilidade com as viagens atribuídas.

O custo foi retirado do formulário e da lista de manutenção. A migração 006 permite `NULL` em `maintenance_records.cost`: novos registos não assumem custo zero, e os valores históricos ficam preservados na base. Os relatórios JSON, PDF, Excel e a interface usam a contagem de intervenções em vez dos custos de manutenção; os valores dos abastecimentos mantêm-se.

Os alertas do painel e o worker consultam a previsão do registo mais recente de cada viatura, por data realizada e id. Registar uma intervenção mais recente substitui a previsão anterior para os próximos alertas. Notificações já emitidas permanecem no histórico.

Backup anterior: `/home/inspadmin/.insp-piloto-backups/pre-manutencao-sem-custos-20261021T181414Z`. Validação: compilação, 37 testes da API e quatro testes de navegador (formulário e seletores a 375, 768 e 1280 px; relatórios). Os testes cobrem intervenções antecipadas/atrasadas, custos desconhecidos sem valores fictícios, substituição do aviso anterior e contagens nos relatórios/Excel.

## Conclusão antecipada de manutenção

A lista de manutenção apresenta os estados Agendada, Em manutenção e Concluída. Para intervenções com bloqueio ainda por concluir, o gestor pode usar «Concluir manutenção» e indicar a data real (não futura), observações e a previsão da próxima revisão. A API encerra apenas o bloqueio associado à intervenção. O fim previsto permanece em `vehicle_blocks.end`; `released_at` regista quando o bloqueio foi encerrado. A conclusão e o responsável ficam no histórico e na auditoria.

Outros bloqueios, inatividade explícita e dados da viatura por confirmar são preservados. Se a viatura estiver no estado de manutenção, só regressa a disponível quando os dados estiverem completos e não restarem outros bloqueios por terminar. O calendário conserva o intervalo efetivo já decorrido; um bloqueio futuro concluído antes de começar deixa de ocupar o calendário. Aprovação e disponibilidade ignoram bloqueios encerrados.

Registos sem bloqueio representam intervenções realizadas e recebem a data já registada como conclusão, sem inventar um responsável ou uma hora. Registos com bloqueio existentes permanecem por concluir. Relatórios usam a data real de conclusão quando disponível; lembretes seguem a intervenção concluída mais recente.

Backup anterior à migração 007: `/home/inspadmin/.insp-piloto-backups/pre-concluir-manutencao-20261022T100633Z`. Validação: compilação, 40 testes da API e quatro testes de navegador (conclusão antecipada pelo gestor e seletores em três tamanhos de ecrã). Os testes verificam nova atribuição depois da conclusão, conservação do fim previsto, duplicação recusada, datas futuras recusadas, permissões, bloqueios concorrentes, preservação da inatividade, conclusão antes do início previsto e relatório pela data real.

## Retirada do campo de próxima revisão

O campo «Próxima revisão» foi retirado dos formulários de registo e conclusão, assim como da tabela de manutenção. O fluxo mantém o botão existente «Concluir manutenção», que encerra o bloqueio associado e liberta a viatura quando não existem outros impedimentos. A API aceita registar ou concluir sem enviar `next_revision`; os dados históricos dessa coluna são preservados.

Backup anterior: `/home/inspadmin/.insp-piloto-backups/pre-retirar-proxima-revisao-20261022T103231Z`. Compilação e 41 testes da API passaram. Quatro testes de navegador confirmaram os campos de data em três tamanhos de ecrã, a ausência de próxima revisão e a conclusão antecipada pelo botão existente.

## Avisos de indisponibilidade nos cartões

Os cartões do painel e da frota apresentam um aviso destacado imediatamente abaixo da identificação da viatura: «Indisponível — Em viagem» ou «Indisponível — Manutenção», com início e fim previstos no formato `dd/mm/aaaa às hh:mm`, no fuso de Cabo Verde. Cada bloqueio de manutenção em vigor tem o seu período indicado. Uma viagem cujo regresso previsto passou mantém o aviso e informa que falta registar o regresso. Estados sem período conhecido não recebem datas inventadas.

Alteração apenas na apresentação, sem migrações ou alterações aos dados. Cópia do código anterior: `/home/inspadmin/.insp-piloto-backups/pre-avisos-indisponibilidade-20261022T105632Z/code.tar.gz`. Validação: compilação, testes de apresentação para datas/fuso/atrasos/bloqueios e quatro cenários de navegador, incluindo cartões a 375, 768 e 1280 px. As capturas `artifacts/usabilidade-1280.png` e `artifacts/usabilidade-375.png` foram inspecionadas visualmente.

## Avisos imediatos de reservas aprovadas

As reservas surgem no cartão logo após a aprovação: «Reservada — Viagem aprovada», com início e fim previstos, mesmo quando a viatura está disponível no momento da consulta. Durante o período aprovado, antes do registo de saída, o aviso indica «Indisponível — Viagem aprovada». Manutenções futuras apresentam «Reservada — Manutenção agendada». Os períodos são ordenados por início; viagens pendentes, canceladas, concluídas ou com período terminado não geram avisos de reserva futura. As viagens efetivamente em curso mantêm os avisos existentes, incluindo os regressos em atraso.

Backup do ficheiro anterior: `/home/inspadmin/.insp-piloto-backups/pre-aviso-reservas-aprovadas-20261022T111053Z/presentation.ts`. Alteração só na apresentação, preservando os pedidos e reservas reais. Validação: compilação, testes de datas/estados/períodos e cinco testes de navegador, incluindo o aparecimento após aprovação, desaparecimento após cancelamento, manutenção futura, conclusão antecipada e cartões a 375/768/1280 px.

- ST-22-UT: Toyota Hiace, carrinha, 18 lugares, fotografia original associada.
- ST-68-RF: Toyota Hilux, pickup, 5 lugares, fotografia original associada.
- ST-22-MA: Toyota Hilux, pickup, 5 lugares, sem fotografia fornecida.

Todas estão inativas: combustível `Por confirmar` e quilometragem `NULL`, sem assumir zero quilómetros. A migração 004, a validação da API e o formulário permitem guardar dados pendentes e impedem ativar a viatura enquanto faltarem combustível ou quilometragem. A edição também impede apagar uma quilometragem já conhecida. O gestor pode completar os dados e mudar o estado para Disponível.

As 11 contas e respetivos perfis foram preservados, com comparação integral dentro da transação de cadastro. Backup anterior à atualização: `/home/inspadmin/.insp-piloto-backups/pre-frota-real-20261021T170750Z` (base de dados, manifesto e código alterado). Compilação local e no servidor concluída; 34 testes passaram, incluindo cadastro pendente, bloqueio de ativação na API e no PostgreSQL, exclusão da disponibilidade e conclusão do cadastro.
