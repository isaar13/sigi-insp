# Plataforma Integrada de Gestão Institucional do INSP

Aplicação web em português para a frota de três veículos do Instituto Nacional de Saúde Pública. Interface React com ícones Lucide, backend Flask e SQLite persistente. Instalação num servidor Linux, sem serviços externos de dados.

A interface inclui navegação sem recarregar a página, pesquisa e filtros de reservas, agenda partilhada e formulário de reserva em janela acessível. As animações são feitas em CSS e respeitam `prefers-reduced-motion`. React e os ícones são compilados e servidos localmente, sem CDN.

## Funcionalidades

- Contas criadas pelo gestor; palavras-passe com hash e sessões com duração de oito horas.
- Colaborador solicita e acompanha as suas reservas; gestor consulta todas, aprova, recusa e cancela.
- Antecedência mínima de 24 horas, validada no servidor. Horas apresentadas em `Atlantic/Cape_Verde` e guardadas em UTC.
- Pedidos pendentes e aprovados bloqueiam períodos sobrepostos no mesmo veículo. Transação de escrita serializa pedidos concorrentes. Regresso e partida de reservas consecutivas podem coincidir.
- Validação de lotação total incluindo o condutor, destino e motivo. Cancelamento antes da partida liberta o horário.
- Agenda partilhada mostra apenas veículo, datas e estado; destinos e motivos ficam visíveis ao autor e aos gestores.
- Três veículos iniciais com nomes genéricos e matrículas por configurar. Altere os dados reais na Administração.
- Proteção CSRF, consultas parametrizadas e limite de tentativas de entrada por e-mail.

## Executar localmente

Requer Python 3.12 ou superior e Node.js 22 ou superior para compilar a interface.

```bash
python3 -m venv .venv
.venv/bin/pip install --require-hashes -r requirements.lock
npm ci
npm run build
.venv/bin/flask --app app init-db
.venv/bin/flask --app app create-admin
.venv/bin/flask --app app run --reload --host 127.0.0.1 --port 8000
```

Abra http://127.0.0.1:8000 e entre com a conta criada. Não existem credenciais predefinidas. As contas de colaboradores são criadas em Administração. Use o servidor Flask apenas para desenvolvimento.

Para alterar a interface, edite `frontend/main.jsx` e `frontend/style.css`. Execute `npm run build` depois de cada alteração ou `npm run watch` num segundo terminal durante o desenvolvimento. Os ficheiros compilados ficam em `static/dist/`; não edite esses ficheiros manualmente. Os antigos templates Jinja e `static/style.css` ficam como referência da versão anterior e já não são utilizados na interface.

## Instalar em Linux com Docker Compose

Instale Docker, o plugin Compose e Nginx no servidor, copie este projeto e execute:

```bash
docker compose build
docker compose run --rm app flask --app app init-db
docker compose run --rm app flask --app app create-admin
docker compose up -d
```

O comando interativo solicita nome, e-mail e palavra-passe do gestor (mínimo de 12 caracteres). O serviço usa Gunicorn e publica a porta 8000 apenas em localhost. Os dados e a chave de sessão ficam no volume `transportes_data`, preservado entre reconstruções.

Configure o domínio em `deploy/nginx.conf`, instale o ficheiro em `/etc/nginx/sites-available/transportes`, ative-o em `sites-enabled`, valide com `sudo nginx -t` e recarregue Nginx. Configure HTTPS com o certificado do Instituto ou Certbot **antes de entrar na plataforma**: os cookies no Compose exigem HTTPS. O exemplo Nginx cobre apenas HTTP e precisa dessa configuração TLS. Para experimentar apenas em localhost por HTTP, use o arranque local acima.

## Cópias de segurança e manutenção

```bash
# Cópia consistente da base SQLite enquanto a aplicação funciona:
docker compose exec -T app python -c "import sqlite3; s=sqlite3.connect('/app/instance/transportes.sqlite3'); d=sqlite3.connect('/app/instance/backup.sqlite3'); s.backup(d); d.close(); s.close()"
docker compose cp app:/app/instance/backup.sqlite3 ./backup.sqlite3
docker compose logs --tail 100 app
```

Guarde backups fora do servidor, com acesso restrito, e teste o restauro. Para restaurar, pare a aplicação e substitua a base de dados no volume pela cópia, preservando a propriedade do utilizador 10001. Preserve também `secret.key` para manter sessões existentes ou gere uma nova chave para as invalidar. Não use `docker compose down -v` se precisar de preservar os dados.

## Verificação

```bash
.venv/bin/python -m unittest discover -s tests -v
npm run build
```

## Âmbito desta primeira versão

Reservas exigem aprovação; não há exceção à regra das 24 horas. Não inclui atribuição de motoristas, correio eletrónico, recuperação/troca de palavra-passe pela interface, edição de reservas, manutenção mecânica nem integração institucional de autenticação. Uma reserva em curso ou passada não pode ser cancelada. A aplicação não foi instalada no servidor do Instituto; os ficheiros de implantação estão preparados para essa etapa.
