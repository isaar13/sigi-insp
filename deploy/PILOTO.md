# Piloto da aplicação INSP num servidor Linux

Este pacote contém o código da aplicação React/Node.js e a configuração Docker Compose. Não contém palavras-passe, o ficheiro `.env`, a base de dados local nem os documentos enviados nesta máquina.

O destino precisa de Docker com o plugin Compose e acesso à rede para descarregar imagens e dependências. Antes de instalar, confirme o endereço, o utilizador SSH, o domínio ou IP de acesso dos participantes e se o servidor já aloja outros serviços. A configuração de Nginx e os certificados dependem desses dados.

## Instalação inicial

1. Copie e extraia o pacote numa pasta própria da aplicação no servidor. Use a mesma pasta nas atualizações para manter o projeto Compose e os volumes associados.
2. Copie `.env.example` para `.env` e limite o acesso ao ficheiro:

```bash
cp .env.example .env
chmod 600 .env
```

3. Edite o `.env` no servidor:

- `POSTGRES_PASSWORD`: palavra-passe aleatória com pelo menos 32 letras e números. Esta senha é usada na criação inicial do PostgreSQL; alterar apenas o ficheiro depois disso não muda a senha da base existente.
- `APP_URL`: endereço exato que os participantes abrirão, por exemplo `https://transportes.seu-dominio.cv`.
- `COOKIE_SECURE=1` quando o acesso usa HTTPS. Para um piloto HTTP apenas na rede interna, use `COOKIE_SECURE=0` e a origem HTTP correta em `APP_URL`.
- `SMTP_*`: parâmetros institucionais, se for testar recuperação de acesso e envio de emails. Sem SMTP, a aplicação continua a funcionar e os emails aguardam na fila.

O Compose define automaticamente `DATABASE_URL`, `HOST`, `PORT` e o diretório persistente dos uploads para os serviços. A configuração local de desenvolvimento não deve ser copiada para o servidor.

4. Valide, compile e inicie:

```bash
docker compose config --quiet
docker compose up -d --build
docker compose ps
curl --fail http://127.0.0.1:8001/health
```

O arranque aplica as migrações, inicia a aplicação e o worker. PostgreSQL e uploads ficam em volumes persistentes. A porta 8001 só está acessível no próprio servidor; publique o endereço dos participantes através do proxy Nginx. O modelo está em `deploy/nginx.conf`; o domínio e o HTTPS precisam de ser configurados para o servidor de destino.

### Proxy incluído para o piloto na rede interna

Quando a porta HTTP 80 estiver disponível, `deploy/compose.piloto.yaml` acrescenta um proxy Nginx ao projeto. Defina `APP_URL` como `http://IP_DO_SERVIDOR` e `COOKIE_SECURE=0` no `.env`, e use estes comandos em vez dos comandos Compose simples:

```bash
sh deploy/piloto.sh config --quiet
sh deploy/piloto.sh up -d --build
sh deploy/piloto.sh ps
```

O nome do projeto é `insp-piloto`. PostgreSQL e a API continuam sem publicação direta na rede; o proxy publica o site na porta 80. Use `sh deploy/piloto.sh` também para os comandos `run`, `logs`, `exec` e atualizações, mantendo os mesmos volumes. `PILOT_HTTP_PORT` permite escolher outra porta disponível; nesse caso inclua essa porta em `APP_URL`.

Para verificar a interface antes de configurar o proxy, pode abrir um túnel a partir do seu computador:

```bash
ssh -L 8001:127.0.0.1:8001 UTILIZADOR@SERVIDOR
```

Se a porta 8001 do seu computador estiver ocupada pela aplicação local, escolha outra porta de origem e configure `APP_URL` de acordo com a origem usada no teste. O túnel é uma verificação individual; os participantes acedem pelo endereço configurado no proxy.

## Contas para os testes

Escolha um dos modos abaixo numa base inicialmente vazia:

### Piloto com dados fictícios

Defina temporariamente `SEED_PASSWORD` no `.env`, com pelo menos 12 caracteres, e execute:

```bash
docker compose run --rm app node build/packages/database/cli.js seed
```

O seed cria seis viaturas, quatro motoristas e contas dos três perfis. As seis viaturas são exemplos; a frota real do INSP tem três. As contas incluem `admin@insp.test`, `gestor@insp.test` e `ana@insp.test`, usando a palavra-passe escolhida no servidor. O seed recusa uma base que já tenha utilizadores.

### Piloto com cadastros próprios

Defina temporariamente `ADMIN_EMAIL`, `ADMIN_NAME` e `ADMIN_PASSWORD` no `.env` e execute:

```bash
docker compose run --rm app node build/packages/database/cli.js admin
```

Entre como administrador, registe as três viaturas e crie as contas de teste. Não execute o seed neste modo.

Depois de criar as contas, retire `SEED_PASSWORD` e `ADMIN_PASSWORD` do `.env` e recrie os serviços para remover essas variáveis dos processos:

```bash
docker compose up -d --force-recreate app worker
```

## Aceitação e manutenção do piloto

Teste os três perfis, um pedido com antecedência, aprovação, cancelamento, calendário, upload de fotografia/documento e os relatórios. A lista de verificação da interface está em `VERIFICACAO-INTERFACE.md`.

Consulte o estado sem expor o `.env`:

```bash
docker compose ps
docker compose logs --tail 100 app worker
```

Para atualizar, guarde uma cópia do PostgreSQL e dos uploads, substitua o código na mesma pasta preservando o `.env` e os volumes, e execute `docker compose up -d --build`. O README inclui os comandos de cópia de segurança. Não elimine volumes para atualizar.

## Alojamento gratuito

O projeto utiliza uma API Node.js, PostgreSQL, um worker contínuo e armazenamento persistente para fotografias/documentos. O plano escolhido precisa de suportar estes quatro elementos para testar todas as funcionalidades.

- Uma máquina virtual gratuita elegível do Oracle Cloud permite, em princípio, instalar este mesmo Compose. A disponibilização depende da capacidade da região e dos limites da conta; máquinas consideradas inativas podem ser recuperadas pelo fornecedor. O registo geralmente exige cartão de crédito.
- O serviço web gratuito do Render pode alojar uma demonstração, mas suspende após inatividade, não tem disco persistente e não oferece worker gratuito. A base PostgreSQL gratuita do Render expira após 30 dias e as portas SMTP comuns estão bloqueadas no serviço web gratuito. Para conservar todas as funcionalidades seriam necessários serviços adicionais ou outro plano.

Condições consultadas na preparação deste pacote; confirme-as antes de criar uma conta:

- Render: https://render.com/docs/free
- Oracle Free Tier: https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier.htm
- Oracle Always Free: https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm
