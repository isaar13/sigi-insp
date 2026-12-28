# Equipa de Manutenção e Responsabilidades — Plataforma INSP

**SP-20.09** · Versão: 1.1 · Data: 24/11/2026 · Rascunho para validação institucional

Este documento propõe uma distribuição técnica de tarefas para apoiar a definição das responsabilidades de manutenção. Não constitui nomeação, orçamento aprovado, acordo de nível de serviço nem autorização para operar produção. Os campos marcados com **[a preencher]** requerem decisão institucional.

---

## Estrutura de responsabilidades

### Responsável técnico da plataforma
- **Nome:** [a preencher]
- **Contacto:** [a preencher]
- **Função:** Manutenção do servidor, actualizações de segurança, backups, monitorização

### Administrador funcional
- **Nome:** [a preencher]
- **Contacto:** [a preencher]
- **Função:** Gestão de contas, vínculos institucionais, configuração de módulos

### Ponto de contacto para incidentes
- **Canal primário:** [a preencher — email/telefone]
- **Canal secundário:** [a preencher]
- **Horário de suporte:** [a preencher]

---

## Tarefas periódicas

### Diárias (automáticas — verificar logs)
- Worker: alertas de prazo, entrega de emails, limpeza de sessões
- Monitorização: `GET /health/detail` → verificar `worker.last_status`
- Verificar `email_queue.pending` — se > 50, investigar SMTP

### Semanais
- Verificar `GET /api/admin/connectors` — estado Snipe-IT e osTicket
- Rever log de auditoria: `GET /api/audit?limit=100`
- Confirmar backup Restic com `npm run backup:verify`, executado num contexto que injete os segredos através do mecanismo aprovado no host; o comando manual não lê automaticamente `/etc/sigi-insp/backup.env`.
- O teste SMTP (`POST /api/admin/smtp/test` com corpo vazio) envia apenas para o email do administrador autenticado; executar somente quando a validação de entrega estiver autorizada.

### Mensais
- Aplicar actualizações de segurança compatíveis (ver `docs/INSP_DEPENDENCIAS.md`)
- Executar ensaio de recuperação apenas com uma instância PostgreSQL isolada e autorizada. Definir `RESTORE_DATABASE_URL` para essa instância e fornecer dump, uploads e `.env` recuperados:

  ```bash
  node scripts/insp-restore-verify.mjs \
    --dump=<dump-recuperado> \
    --uploads=<uploads-recuperados> \
    --env=<env-recuperado>
  ```

  Disponibilizar `RESTORE_DATABASE_URL` pelo mecanismo de segredos do host, apontando para uma instância PostgreSQL isolada e autorizada (nunca para o serviço de produção). O script cria uma base aleatória terminada em `_restore`, não elimina bases pré-existentes, desativa SMTP/conetores no processo temporário e remove a base criada no fim. Rever o resumo JSON sem segredos emitido no log. O ensaio não mede o RTO completo do ambiente de destino.
- Rever contas com MFA desactivado: `GET /api/hierarchy/review` → contas admin sem MFA
- Rever delegações activas: `GET /api/delegations/admin`

### Anuais
- Rever matriz de permissões e contas privilegiadas
- Rever política de retenção documental
- Actualizar manual operacional

---

## Orçamento recorrente estimado (proposta)

| Item | Frequência | Notas |
|---|---|---|
| Servidor (VPS/bare metal) | Mensal | [a definir conforme infra] |
| Domínio e certificado TLS | Anual | Ou Let's Encrypt (gratuito) |
| Repositório de backup S3 | Mensal | ~12 semanas de retenção |
| Horas de manutenção técnica | Mensal | ~4–8h/mês estimado |

---

## Contactos de suporte externo

| Sistema | Contacto |
|---|---|
| Snipe-IT | http://10.72.48.52:8000 — administrador local |
| osTicket | http://10.72.48.52:8080 — administrador local |
| Servidor | [a preencher] |

---

*A equipa, os contactos, o horário, a política de atualização, o orçamento e o escalonamento de incidentes permanecem por aprovar. A aprovação deste documento não substitui o aceite do piloto nem a autorização de publicação (SP-20.11).*
