# Plataforma Integrada de Gestão Institucional do INSP

Plataforma em português para o Instituto Nacional de Saúde Pública de Cabo Verde. React, TypeScript e Tailwind no frontend; API Fastify/Node.js; PostgreSQL; worker de notificações e emails. Identidade visual azul e logótipo oficial do INSP.

## Portal integrado

Consulte [SPECS-INSP.md](SPECS-INSP.md) para acompanhar a implementação por requisito: tarefas concluídas e pendentes, prioridades, dependências, critérios de aceitação e evidências.

Uma sessão comum dá acesso aos módulos autorizados de **Transportes**, **Tarefas**, **Stocks** e **Requisições de Bens e Serviços**. A entrada `/` apresenta as áreas disponíveis; `/transportes`, `/tarefas`, `/stocks` e `/requisicoes` abrem os respetivos módulos. O administrador escolhe os módulos por conta. As permissões de tramitação de Requisições são atribuídas separadamente por função e, para responsáveis de serviço, por departamento. A API, a navegação, os ficheiros e as notificações respeitam os acessos atribuídos.

Consulte [PORTAL-INSP.md](PORTAL-INSP.md) para configuração inicial, funcionalidades, regras de acesso, migrações e listas de verificação manuais. As migrações de Tarefas, Stocks e Requisições são aditivas; a migração 014 prepara o acesso e os dados de Requisições sem criar pedidos fictícios nem atribuir funções de tramitação automaticamente.

A integração local com **Património (Snipe-IT)** e **Suporte Técnico (osTicket)** está descrita em [INTEGRACAO-PLATAFORMAS-INSP.md](INTEGRACAO-PLATAFORMAS-INSP.md). Inclui acessos por módulo, consulta dos equipamentos diretamente pela API, histórico de pedidos e abertura de pedidos de assistência. Os administradores veem o inventário e os pedidos completos; os restantes utilizadores veem apenas os dados associados ao seu e-mail. Os logins continuam separados.

## Funcionalidades de Transportes

- Funcionário: disponibilidade, pedidos próprios, calendário, notificações e cancelamento. O pedido contém datas, destino, finalidade e ocupantes; a viatura e o motorista são sempre atribuídos pela gestão na aprovação. Não existe escolha de viatura, preferência por tipo nem dispensa de motorista no formulário.
- Gestor: decisão com motivo de rejeição, atribuição de viatura e motorista, gestão da frota e motoristas, documentos, saídas/regressos, manutenção, abastecimentos e relatórios.
- Cadastros incompletos podem ser guardados como inativos: viaturas com combustível/quilometragem por confirmar e motoristas sem número/validade da carta. Os campos desconhecidos não recebem valores fictícios; complete os dados antes de ativar os recursos. O contacto do motorista é opcional.
- Administrador: acumula gestão da frota; gere utilizadores, perfis, departamentos, configurações e auditoria. Uma conta pode acumular perfis.
- Recuperação de palavra-passe por email, token de 30 minutos e uso único; alteração pela própria conta. Recuperação invalida as sessões existentes.
- Eliminação de viaturas e utilizadores das listas com histórico preservado. Pedidos pendentes e viagens atribuídas devem ser resolvidos primeiro; a própria conta e o último administrador ficam protegidos.
- O administrador cria e redefine palavras-passe temporárias. O utilizador escolhe uma nova no primeiro acesso, antes de consultar dados ou realizar operações. As contas anteriores à migração mantêm o acesso atual.
- Antecedência de 24 horas por defeito; o administrador pode aumentar o prazo e escolher entre bloquear pedidos fora do prazo ou apresentar apenas um aviso. O bloqueio começa ativo. Datas em `dd/mm/aaaa`, fuso `Atlantic/Cape_Verde`, instantes guardados em UTC.
- Pendentes não bloqueiam recursos. Na aprovação, uma transação atribui viatura/motorista. Constraints de exclusão PostgreSQL impedem sobreposições, inclusive entre aprovações simultâneas. Reservas consecutivas podem partilhar o instante de regresso/saída.
- Os cartões apresentam um aviso destacado de indisponibilidade por viagem ou manutenção, com início e fim previstos em data completa e hora de Cabo Verde. Viagens atrasadas continuam indicadas como indisponíveis até registar o regresso. Períodos desconhecidos são identificados como por definir.
- Viagens aprovadas e manutenções agendadas aparecem imediatamente nos cartões como períodos reservados, mesmo antes de começar. A disponibilidade atual mantém-se distinta da reserva para uma data futura; cancelamentos e conclusões retiram os respetivos avisos.
- Bloqueios de manutenção por período; estados de manutenção/inativa bloqueiam a viatura até serem alterados pelo gestor.
- Manutenções sem recolha de custos nem campo de próxima revisão. Registe a intervenção e, se necessário, o período de bloqueio. O fim previsto não impede a conclusão antecipada; os relatórios apresentam a contagem de intervenções.
- Na lista de manutenção, o gestor pode usar **Concluir manutenção** e indicar a data real e observações. O bloqueio dessa intervenção é encerrado imediatamente, mesmo antes do fim previsto; outros bloqueios e inatividade explícita são preservados. O fim previsto, a data real e a auditoria permanecem no histórico. Registos sem bloqueio são intervenções já realizadas.
- Registo de saída exige horário iniciado e período ainda válido. Uma viagem em curso impede outra saída com os mesmos recursos, mesmo em caso de atraso. O dashboard alerta para regressos em atraso.
- Calendário mensal, semanal e diário com reservas atribuídas e bloqueios. Disponibilidade consultada durante o preenchimento. Atualização de dados a cada 30 segundos, ao regressar à janela e pelo botão Atualizar.
- Documentos privados PDF/PNG/JPEG e fotografias até 8 MB; validades de seguro, inspeção, cartas e revisões geram alertas.
- Notificações internas, fila persistente de emails, lembretes e repetição de entregas falhadas. Sem SMTP, os emails ficam em fila e a aplicação continua funcional.
- Relatórios por período, viatura, departamento e motorista; exportação PDF e Excel. Valores de combustível em CVE; intervenções e litros pertencem à viatura, sem imputação artificial a departamentos ou motoristas. O indicador L/100 km é uma estimativa; não substitui uma medição de consumo por tanque cheio.
- Animações discretas, menu móvel, mensagens de erro, estados de carregamento e suporte a `prefers-reduced-motion`.

## Estrutura

```text
apps/api/src/                  API, autenticação e regras operacionais
apps/web/src/                  Interface React/TypeScript
apps/worker/src/               Alertas, lembretes e entrega de emails
packages/shared/              Tipos e validações comuns
packages/database/            Migrações SQL, seed e criação de administrador
tests/node/                   Integração com PostgreSQL real
tests/browser/                Percursos completos no Chromium
scripts/build.mjs             Compilação React, Tailwind e TypeScript
deploy/nginx.conf             Proxy para o servidor Linux
```

O Tailwind é compilado pela sua API, sem dependência de serviço externo. A API serve os ficheiros React no mesmo domínio. Fotografias e documentos ficam num volume privado; o acesso passa pela API. O utilizador comum não recebe dados de terceiros, documentos, lista de utilizadores nem auditoria. O calendário partilhado expõe apenas recursos, período e estado.

## Executar localmente

Requer Node.js 22 ou superior, npm e PostgreSQL 16 com a extensão `btree_gist` disponível.

1. Copie `.env.example` para `.env` e configure `DATABASE_URL` para uma base vazia. Crie-a com o utilizador PostgreSQL adequado. O utilizador das migrações precisa de permissão para criar a extensão `btree_gist`.
2. Instale, migre e compile:

```bash
npm ci
npm run db:migrate
npm run build
```

3. Para uma instalação real, defina temporariamente `ADMIN_EMAIL`, `ADMIN_NAME` e `ADMIN_PASSWORD` no `.env` e execute:

```bash
npm run admin:create
```

Retire `ADMIN_PASSWORD` do ficheiro depois de criar a conta. Não existem credenciais de produção predefinidas.

4. Inicie API e worker, em terminais separados:

```bash
npm start
```

```bash
npm run worker
```

Abra **http://127.0.0.1:8001**. Em desenvolvimento, `npm run dev` recarrega o backend. Depois de editar a interface em `apps/web/src`, execute `npm run build` e atualize o navegador.

Nesta máquina, a base de desenvolvimento foi preparada em `instance/postgres`, na porta local 55432, e o `.env` já aponta para ela. **`npm run dev` e `npm start` verificam a ligação e iniciam automaticamente esta instância existente se estiver parada.** O arranque não cria bases, não executa migrações, não repõe dados e não altera palavras-passe. A opção só se aplica a Linux e ao endereço `127.0.0.1:55432`; bases externas e Docker mantêm o arranque habitual.

Para iniciar apenas a base, sem abrir outro processo da aplicação, pode usar:

```bash
/usr/lib/postgresql/16/bin/pg_ctl -D instance/postgres -l instance/postgres.log -o '-h 127.0.0.1 -p 55432 -k /tmp' start
```

Esta instância é apenas de desenvolvimento. A instalação Docker utiliza autenticação por palavra-passe e volumes próprios. Se a interface abrir, mas o login responder com erro 500, confirme a disponibilidade em `http://127.0.0.1:8001/health`; a base parada impede a autenticação. Depois de recuperar a ligação, atualize a página e volte a entrar.

### Dados fictícios

Numa base sem utilizadores, defina `SEED_PASSWORD` no `.env` (mínimo de 12 caracteres) e execute:

```bash
npm run db:seed
```

Cria **6 viaturas, 4 motoristas, 10 utilizadores, 4 departamentos e 8 pedidos**, com estados variados, documentos e registos operacionais de exemplo.

Contas: `admin@insp.test` (administrador), `gestor@insp.test` e `gestor2@insp.test` (gestores), `ana@insp.test`, `joao@insp.test`, `lucia@insp.test`, `pedro@insp.test`, `sofia@insp.test`, `rui@insp.test` e `dina@insp.test` (funcionários). Todas usam a palavra-passe escolhida em `SEED_PASSWORD`. O seed recusa uma base com utilizadores e nunca é executado automaticamente.

Para a frota real, cadastre apenas as três viaturas do Instituto. As seis viaturas pertencem exclusivamente ao cenário de demonstração.

## Instalação Linux com Docker

1. Instale Docker/Compose e Nginx. Copie o projeto e `.env.example` para `.env`.
2. Defina uma `POSTGRES_PASSWORD` aleatória, `APP_URL=https://transportes.seu-dominio.cv` e `COOKIE_SECURE=1`. Configure SMTP conforme abaixo. A base de dados fica na rede privada do Compose; não publica a porta PostgreSQL.
3. Compile e inicie:

```bash
docker compose build
docker compose up -d
```

As migrações são aplicadas antes de iniciar a API. O worker aguarda a API. Volumes persistentes guardam PostgreSQL e ficheiros.

4. Defina temporariamente as variáveis `ADMIN_*` no `.env` e crie o administrador:

```bash
docker compose run --rm app node build/packages/database/cli.js admin
```

Remova a palavra-passe inicial do `.env` e recrie os serviços para retirar a variável do ambiente dos processos:

```bash
docker compose up -d --force-recreate app worker
```

Para uma instalação de demonstração, execute o comando `seed` em vez de criar um administrador, com `SEED_PASSWORD` configurada. Não carregue dados fictícios numa instalação real.

5. Configure o domínio em `deploy/nginx.conf`, ative o ficheiro em Nginx e adicione o certificado HTTPS do Instituto ou Certbot. O exemplo contém apenas HTTP; precisa da configuração TLS antes do acesso com `COOKIE_SECURE=1`.

```bash
sudo nginx -t
sudo systemctl reload nginx
docker compose logs --tail 100 app worker
```

A API é publicada apenas em `127.0.0.1:8001`. `APP_URL` deve coincidir com a origem pública, pois a API valida a origem das alterações. Em testes locais por HTTP, use `COOKIE_SECURE=0`.

## Email e tarefas automáticas

Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` e `SMTP_FROM` no `.env`. A porta 587 costuma usar `SMTP_SECURE=0` com STARTTLS; a porta 465 usa `SMTP_SECURE=1`. Use os parâmetros do servidor de correio do Instituto.

O worker executa a cada minuto. Sem SMTP não envia mensagens; preserva a fila. Cada email tem até cinco tentativas. O envio tem semântica de pelo menos uma entrega: uma interrupção entre o envio SMTP e a confirmação na base pode causar duplicação. Os alertas e lembretes internos têm chaves de deduplicação.

A recuperação de palavra-passe só chega à caixa de correio depois de configurar SMTP e manter o worker ativo. A API nunca devolve o token de recuperação. Configure `APP_URL` corretamente para as ligações dos emails.

## Testes

Crie uma **base separada cujo nome termine em `_test`** e defina `TEST_DATABASE_URL`. Os testes apagam os registos dessa base para repor os cenários; recusam uma URL que não cumpra essa regra.

```bash
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

O comando `npm test` serializa os ficheiros com `--test-concurrency=1`, pois existem vários ficheiros que repõem a mesma base. Execute integração e navegador sequencialmente, pois partilham a base de testes. O navegador repõe dados e catálogos antes de cada cenário; exige um único worker. Os novos testes devem importar `test` e `expect` de `./fixtures`, e preparar contas/módulos em `beforeEach`. A preparação global verifica a ligação antes de migrar e reconstrói os catálogos das migrações num esquema auxiliar revertido por transação. Não utiliza fluxos alterados por execuções anteriores. O Playwright inicia uma API na porta 8002 e usa credenciais exclusivas de teste. As capturas ficam em `artifacts/`; traces de falhas em `test-results/`.

A lista de verificação das melhorias de contraste, alertas, cartões, antecedência e responsividade está em [VERIFICACAO-INTERFACE.md](VERIFICACAO-INTERFACE.md).

## Fases entregues e como testar

| Fase | Implementação | Teste manual |
|---|---|---|
| A · Acesso | Sessões, perfis, departamentos, recuperação e conta pessoal | Entrar com cada perfil; verificar menus/permissões; alterar palavra-passe; recuperar com SMTP |
| B · Frota | Viaturas, motoristas, fotografias e documentos | Criar/editar viatura e motorista; carregar documento e validade |
| C · Pedidos | Formulário, disponibilidade e calendário; atribuição transacional | Criar pedidos sobrepostos e aprová-los; apenas uma atribuição conflitante deve ser aceite |
| D · Operação | Saída/regresso, quilometragem, combustível, manutenção e abastecimento | Registar saída no horário previsto e regresso com km maiores; criar manutenção com bloqueio |
| E · Acompanhamento | Notificações, worker, dashboard, relatórios e auditoria | Consultar alertas; rejeitar com motivo; exportar PDF/Excel; verificar auditoria |

## Segurança e manutenção

As palavras-passe usam scrypt com salt aleatório; os tokens de sessão e recuperação são guardados como SHA-256. Cookies HttpOnly/SameSite, CSRF, validação Zod, SQL parametrizado, controlo de acesso no servidor, escape React e CSP protegem os pedidos. Credenciais e palavras-passe não são incluídas nas respostas nem na auditoria.

Faça backup regular do PostgreSQL e do volume de ficheiros. Exemplo de exportação:

```bash
docker compose exec -T db pg_dump -U insp -d insp -Fc > insp-backup.dump
docker compose exec -T app tar -C /app/instance -czf - uploads > insp-ficheiros.tar.gz
```

Guarde os backups fora do servidor, com acesso restrito, e ensaie o restauro numa base separada. Preserve também a configuração de implantação. Não execute `docker compose down -v` se precisar de manter os dados.

Para agendamento semanal cifrado com Restic, retenção de 12 semanas e verificação automatizada do arquivo restaurado, consulte o [procedimento de cópias de segurança](docs/INSP_COPIAS_SEGURANCA.md). A ativação requer configurar o destino e os segredos no host; nenhum destino remoto é configurado pelo repositório.

O [procedimento de segurança operacional](docs/INSP_OPERACAO_SEGURANCA.md) reúne práticas propostas para segredos, atualizações, HTTPS e resposta a incidentes. Ainda depende de aprovação institucional e validação na infraestrutura final.

## Versão anterior e limites de implantação

A versão Flask/SQLite foi preservada em `app.py`, `templates/`, `frontend/`, `static/`, `requirements.txt`, `Dockerfile.legacy`, `compose.legacy.yaml` e `README-legacy.md`. Os dados SQLite em `instance/` não são alterados pela nova plataforma. Não existe importação automática desse histórico para PostgreSQL. O código ativo da nova interface está em **`apps/web/src`**, não em `templates/admin.html`.

O perfil opcional de chefe de departamento e a sua etapa de aprovação não estão ativados. Os limites atuais de consulta são 500 pedidos, 300 manutenções/abastecimentos e 200 eventos recentes de auditoria; os relatórios consultam a base sem esses limites. A implantação no servidor do Instituto e o envio real de emails dependem do domínio, certificado e SMTP dessa instalação.

## Estrutura institucional (evolução incremental)

A migração aditiva **024** prepara unidades com tipo/vigência e vínculos institucionais múltiplos. Após ensaio e backup restaurável, aplicar as migrações pendentes e compilar pelos comandos habituais. Em **Administração do sistema → Estrutura e vínculos**, preparar as seis áreas, rever a hierarquia/departamentos e atribuir vínculos explicitamente. A preparação não concede permissões de aprovação nem altera os pais de unidades existentes. Os módulos e registos atuais mantêm-se partilhados.

As páginas `/meu-trabalho`, `/areas/{codigo}` e `/administracao/estrutura` complementam as rotas anteriores. Os painéis das áreas mostram indicadores pessoais autorizados; capacidades específicas sem requisitos validados aparecem como pendentes. Consulte o [diagnóstico](docs/INSP_DIAGNOSTICO_TECNICO.md), a [arquitetura](docs/INSP_ARQUITETURA_FUNCIONAL.md), a [matriz de permissões](docs/INSP_MATRIZ_PERMISSOES.md), os [fluxos](docs/INSP_FLUXOS_PROCESSOS.md), o [plano de migração/reversão](docs/INSP_PLANO_MIGRACAO.md) e o [relatório de implementação](docs/INSP_RELATORIO_IMPLEMENTACAO.md).

A continuação da integração de Requisições usa a migração aditiva **025**. O requisitante pode escolher uma unidade com vínculo vigente; o servidor valida a origem e conserva-a no mesmo pedido e histórico após submissão, inclusive nas devoluções. Os pedidos antigos continuam com o departamento capturado na criação. Detalhes no [relatório](docs/INSP_RELATORIO_IMPLEMENTACAO.md) e no [plano de migração](docs/INSP_PLANO_MIGRACAO.md).

### Erro 500 após atualizar o código

`npm run dev` e `npm start` verificam agora as migrações pendentes antes de iniciar a API. Se faltar uma migração, o arranque apresenta a lista e interrompe, sem a aplicar automaticamente. Confirme a base correta, faça backup e ensaie o restauro antes de executar `npm run db:migrate`. `/health` e `/api/state` sem sessão podem responder 200 mesmo quando uma consulta autenticada usa campos ainda ausentes.

A atualização das migrações 024–027 na base local `insp_dev` (porta 55432) pode ser repetida com `node scripts/atualizar-estrutura-institucional-local.mjs`. O procedimento cria backup protegido, restaura numa base temporária, ensaia as migrações, verifica a preservação dos dados e só depois atualiza a base local. Recusa outros destinos ou migrações fora desse âmbito. Se já estiver atualizada, termina sem alterar dados.

### Vigência e revogação dos acessos

**Requisições → Permissões** permite atribuir funções com fundamento e período opcional, editar fundamento/vigência com proteção contra alterações concorrentes e revogar com motivo, preservando o histórico. A API aplica os prazos à consulta, documentos, decisões e novos destinatários de notificações. Funções anteriores mantêm os âmbitos existentes; não se inventam metadados históricos. As migrações 026/027 estão incluídas no procedimento local de backup/restauro e atualização. A 027 completa a revogação fundamentada dos vínculos em **Estrutura e vínculos**.

Consulte o resumo de [estado atual e prioridades](PORTAL-INSP.md) e o [plano de migração/reversão](docs/INSP_PLANO_MIGRACAO.md). Depois de usar prazos/revogações da 026, não repor um backend antigo que ignore esses campos: isso poderia voltar a considerar permissões suspensas como vigentes.

Em **Administração do sistema → Estrutura e vínculos → Gerar revisão**, o administrador pode consultar o enquadramento das unidades, vigência dos vínculos e pontos para reconciliação, filtrar pessoas e exportar uma revisão atual em JSON. A consulta não altera dados nem competências e não exige nova migração. O [roteiro do piloto SAF/Laboratórios](docs/INSP_ROTEIRO_PILOTO.md) prepara os cenários e o registo da aceitação pelos responsáveis.


### Acesso de Stocks por local

A [política de Stocks](docs/INSP_ACESSOS_STOCKS.md) descreve consulta/gestão por local, herança, vigência, CSV/PDF e migração explícita das contas históricas. A atualização exige as migrações 030/031, com backup/restauro de ensaio antes da ativação. Revogação/expiração não repõem acesso global. O modo histórico é preservado nas contas sem atribuições até alteração administrativa fundamentada; a entrada numa área institucional não concede locais de Stocks.
