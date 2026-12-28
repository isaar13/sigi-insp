# Manual Operacional — Plataforma Integrada de Gestão Institucional do INSP

**Versão:** 1.0 · **Data:** 21/11/2026 · **SP-20.08**

Este manual descreve os procedimentos de operação diária, administração e resolução de problemas da plataforma. Não substitui validação institucional dos fluxos nem formação presencial.

---

## 1. Arranque e paragem

### Arranque normal
```bash
cd /opt/sigi-insp
docker compose up -d
```
Verificar estado: `curl http://127.0.0.1:8001/health` → `{"status":"ok"}`

Verificar detalhe: `curl http://127.0.0.1:8001/health/detail`

### Paragem controlada
```bash
docker compose down
```
Os dados persistem no volume PostgreSQL. Nenhum dado é perdido numa paragem normal.

### Reinício após actualização
```bash
git pull
npm run build
docker compose build app
docker compose up -d
```
As migrações são aplicadas automaticamente no arranque (`check-database-migrations.mjs`).

---

## 2. Gestão de contas

### Criar conta de administrador inicial
```bash
ADMIN_EMAIL=admin@insp.cv ADMIN_NAME="Administrador INSP" ADMIN_PASSWORD="Palavra-passe-segura-2026!" \
  node --import=tsx/esm packages/database/cli.ts admin
```

### Repor palavra-passe de utilizador
Na interface: **Administração → Contas → Editar → Enviar ligação de recuperação**

Ou via API (admin autenticado):
```
POST /api/auth/forgot  {"email": "utilizador@insp.cv"}
```

### MFA — Autenticação de dois fatores
Cada utilizador activa o MFA em **A minha conta → Autenticação de dois fatores**.
- Compatível com Google Authenticator, Aegis, Authy.
- Desactivação por palavra-passe ou código TOTP.
- Se um utilizador perder acesso: admin pode desactivar directamente na base `UPDATE users SET totp_enabled=false, totp_secret=NULL WHERE email='utilizador@insp.cv'`.

---

## 3. Backups

### Backup manual
```bash
node scripts/insp-backup.mjs check-config   # validar configuração S3
node scripts/insp-backup.mjs backup          # executar backup cifrado
node scripts/insp-backup.mjs verify          # verificar snapshot mais recente
```

### Backup automático (systemd)
Ver `deploy/insp-backup.service` e `deploy/insp-backup.timer`.
Activar: `systemctl enable --now insp-backup.timer`

### Ensaio de recuperação local
```bash
node scripts/insp-restore-verify.mjs --dump=backup.dump [--uploads=./uploads] [--env=./.env]
```
Cria base `_restore`, restaura, verifica `/health`, limpa. Não afecta dados de produção.

---

## 4. Módulos e permissões

### Atribuir módulos a um utilizador
**Administração → Contas → Editar → Módulos autorizados**

Módulos disponíveis: `transport`, `tasks`, `stocks`, `procurement`, `processes`, `patrimonio`, `suporte`

### Vínculos institucionais (áreas)
**Administração → Estrutura e vínculos → Registar vínculo**
- Um vínculo não atribui módulos — são independentes.
- Vigência: data de início obrigatória, data de fim opcional.
- Revogação preserva o registo histórico.

### Delegações
Cada utilizador gere as suas delegações em **A minha conta → Gerir delegações**.
- Delega um módulo a outro utilizador por um período.
- O substituto acede ao módulo durante a vigência da delegação.
- Revogação imediata remove o acesso.

---

## 5. Módulos operacionais

### Transportes
- Pedido → Aprovação (gestor) → Atribuição de viatura/motorista → Saída → Regresso
- Gestores recebem alertas de documentos expirados e revisões pendentes.
- Sobreposição de reservas é impedida automaticamente.

### Tarefas
- Criar tarefa: título, responsável, supervisor, prazo, unidade.
- Alertas automáticos 7 dias antes do prazo e no dia da expiração.
- Perfil board tem visibilidade alargada (configurado por admin).

### Stocks
- Movimentos: entrada, saída, transferência, acerto.
- Saída pode incluir referência à requisição de origem (`origin_requisition_id`).
- Alertas automáticos de mínimos e validades no módulo.
- Acesso por local: cada conta tem locais autorizados (consulta ou gestão).

### Requisições
- Fluxo: Rascunho → Validação → Revisão administrativa → Revisão financeira → Autorização → Aquisição → Receção
- Cada etapa exige função (`procurement grant`) activa e vigente.
- Devolução motivada notifica o requisitante.

### Processos e expediente
- Tipos configuráveis com circuito de aprovação por etapas.
- Documentação médica separada de consultas administrativas.
- Férias e ausências com controlo de saldo e concorrência.

### Património (Snipe-IT)
- Consulta de equipamentos atribuídos: `GET /api/integrations/equipment`
- Atribuição (checkout): `POST /api/integrations/equipment/:id/checkout`
- Devolução (checkin): `POST /api/integrations/equipment/:id/checkin`
- Requer `SNIPEIT_WRITE_TOKEN` no `.env` para escrita.

### Suporte TIC (osTicket)
- Consulta e abertura de pedidos via portal.
- Histórico por pedido disponível.
- Requer `OSTICKET_API_KEY` no `.env`.

---

## 6. Áreas institucionais (SP-13 a SP-18)

Cada área tem registos com campos específicos por tipo:

| Área | Tipos de registo |
|---|---|
| Conselho Diretivo | aprovação, despacho, deliberação, reunião, projeto estratégico |
| SAF | recurso humano, contrato, fornecedor, acompanhamento |
| Investigação | projeto científico, investigador, protocolo, publicação, financiamento |
| Laboratórios | unidade laboratorial, equipamento, manutenção, calibração, procedimento |
| Observatório | indicador, fonte de dados, relatório, publicação, painel estatístico |
| Cooperação | parceiro, acordo, protocolo, projeto de cooperação, compromisso |

Alertas automáticos de prazo: registos ativos com `end_date` nos próximos 7 dias notificam o responsável.

---

## 7. Monitorização

### Health check
```
GET /health           → {"status":"ok"}
GET /health/detail    → estado DB, latência, fila email, última execução worker
```

### Worker
O worker corre a cada 60 segundos e executa:
- Alertas de prazo (transportes, tarefas, processos, registos de área)
- Entrega de emails (fila `email_outbox`)
- Limpeza de sessões expiradas, tokens, desafios MFA

Registo em `health_checks` (componente `worker`). Retenção: 7 dias.

### Logs
```bash
docker compose logs -f app     # servidor web
docker compose logs -f worker  # worker
```

---

## 8. Variáveis de ambiente (.env)

| Variável | Obrigatória | Descrição |
|---|---|---|
| `DATABASE_URL` | Sim | URL PostgreSQL de produção |
| `APP_URL` | Sim | URL pública da aplicação |
| `COOKIE_SECURE` | Sim | `1` em produção (HTTPS) |
| `UPLOAD_DIR` | Não | Directório de uploads (default: `instance/uploads`) |
| `SMTP_HOST` | Não | Servidor SMTP para notificações por email |
| `SMTP_PORT` | Não | Porto SMTP (default: 587) |
| `SMTP_USER` / `SMTP_PASSWORD` | Não | Credenciais SMTP |
| `SMTP_FROM` | Não | Endereço de remetente |
| `SNIPEIT_URL` | Não | URL do Snipe-IT |
| `SNIPEIT_READ_TOKEN` | Não | Token de leitura Snipe-IT |
| `SNIPEIT_WRITE_TOKEN` | Não | Token de escrita Snipe-IT (checkout/checkin) |
| `OSTICKET_URL` | Não | URL do osTicket |
| `OSTICKET_API_KEY` | Não | Chave API osTicket |
| `INSP_INTEGRATIONS_ENABLED` | Não | `1` para activar integrações externas |
| `RESTIC_REPOSITORY` | Não | Repositório S3 para backups |
| `RESTIC_PASSWORD_FILE` | Não | Ficheiro com chave de cifra Restic |

---

## 9. Procedimentos de incidente

### Aplicação não responde
1. `curl http://127.0.0.1:8001/health` — se falhar, reiniciar: `docker compose restart app`
2. Verificar logs: `docker compose logs --tail=50 app`
3. Verificar base: `docker compose exec db psql -U insp -c "SELECT 1"`

### Base de dados inacessível
1. `docker compose ps` — verificar se o contentor `db` está a correr
2. `docker compose restart db` — reiniciar se necessário
3. Se persistir: restaurar do último backup com `insp-restore-verify.mjs`

### Fila de email acumulada
1. `GET /health/detail` → verificar `email_queue.pending`
2. Se `pending > 50`: verificar configuração SMTP no `.env`
3. Mensagens falhadas (>4 tentativas) ficam em `failed_at IS NOT NULL` — corrigir SMTP e limpar: `UPDATE email_outbox SET failed_at=NULL, next_attempt_at=now() WHERE failed_at IS NOT NULL`

### Conta bloqueada (demasiadas tentativas)
Aguardar 15 minutos ou limpar: `DELETE FROM login_attempts WHERE key_hash=(SELECT encode(sha256(('ip:email')::bytea),'hex'))`

---

## 10. Auditoria

Todas as acções críticas são registadas em `audit_logs`:
- Criação, edição, arquivo de registos
- Login, MFA, delegações
- Vínculos institucionais e revogações
- Configurações e contas

Consulta: **Administração → Auditoria** (interface) ou directamente na base.

---

*Este documento deve ser actualizado após cada iteração de piloto. As informações de contacto e os responsáveis por área serão adicionados após SP-20.04.*
