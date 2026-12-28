# Procedimentos de segurança operacional do SIGI-INSP

**Estado:** proposta técnica para validação; não aprovada como política institucional.  
**Âmbito:** gestão de segredos, atualizações, TLS e resposta a incidentes.

Este procedimento descreve práticas compatíveis com a aplicação atual. Não designa responsáveis, não estabelece prazos legais ou níveis de serviço e não autoriza operações sobre produção. A instituição deve aprovar esses elementos antes de considerar SP-19.11 concluída.

## 1. Segredos e credenciais

- Manter credenciais fora do Git, de exemplos, tickets, chats, capturas de ecrã e relatórios. `.env` está excluído pelo `.gitignore`; `.env.example` deve conter apenas valores fictícios.
- No host, limitar o acesso ao `.env` e aos ficheiros de ambiente a contas administrativas autorizadas, usando permissões restritas (por exemplo, modo `0600`). Restringir também o acesso ao Docker: um utilizador com acesso ao socket Docker pode, na prática, obter privilégios administrativos no host.
- Guardar credenciais externas em mecanismos protegidos do host, não no código nem na configuração versionada. O backup Restic tem requisitos próprios em [INSP_COPIAS_SEGURANCA.md](INSP_COPIAS_SEGURANCA.md).
- Usar credenciais distintas por ambiente e serviço, limitar os respetivos privilégios e não reutilizar a palavra-passe de administração em integrações.
- Após criar a conta administrativa inicial, retirar `ADMIN_*` do ambiente e recriar `app` e `worker`, conforme o procedimento do [README](../README.md). Alterar apenas `POSTGRES_PASSWORD` no `.env` não altera a palavra-passe já guardada no PostgreSQL; uma rotação exige atualizar ambos de forma coordenada e verificar a ligação antes de encerrar a janela.
- Perante exposição suspeita ou confirmada, restringir primeiro o acesso ao segredo comprometido, substituí-lo nos sistemas dependentes e verificar a operação. Preservar registos e coordenar a mudança para evitar perda de acesso ou indisponibilidade.

## 2. Atualizações de segurança

1. Manter um inventário das versões de Node.js, PostgreSQL, imagens Docker, dependências npm e dependências da implementação Python legada.
2. Rever advisories dos fornecedores e executar `npm audit` e `pip-audit` contra os lockfiles. As auditorias anteriores estão descritas em [INSP_DEPENDENCIAS.md](INSP_DEPENDENCIAS.md); não certificam versões ou execuções futuras.
3. Atualizar dependências e imagens numa alteração revista, preservando lockfiles. Não aplicar atualizações diretamente em produção nem forçar atualizações transitivas sem verificar compatibilidade.
4. Antes da publicação, executar os testes aplicáveis numa base de testes terminada em `_test`, compilar, verificar migrações e avaliar o procedimento de reversão. Aplicar alterações à base operacional apenas com backup restaurável, janela e autorização aprovados.
5. Priorizar a correção de vulnerabilidades de acordo com exposição, gravidade e orientação dos responsáveis institucionais. A frequência de revisão, prazos de correção e processo de exceção ainda precisam de aprovação.

## 3. HTTPS e proxy

- O ficheiro [nginx.conf](../deploy/nginx.conf) é apenas um exemplo HTTP e **não** deve ser tratado como configuração TLS pronta para produção.
- O acesso externo de produção deve usar um certificado válido e HTTPS. O domínio público em `APP_URL`, a origem permitida pela API e o certificado devem coincidir.
- Configurar `COOKIE_SECURE=1` apenas quando os utilizadores acedem por HTTPS; o valor ativa cookies `Secure`, não configura TLS por si só.
- A API é publicada em `127.0.0.1:8001`; manter a porta inacessível pela rede externa e limitar o proxy à origem autorizada. A aplicação está configurada com `trustProxy: false`; não alterar essa política sem definir e restringir explicitamente a cadeia de proxies confiáveis.
- Configurar renovação do certificado e alertas de expiração com a ferramenta aprovada pela operação. Testar a configuração (`nginx -t`) antes de recarregar Nginx. Ativar HSTS apenas depois de validar HTTPS, renovação e todos os subdomínios abrangidos.
- TLS termina no proxy; proteger também as ligações e credenciais entre serviços segundo a arquitetura aprovada, sem expor PostgreSQL diretamente.

## 4. Resposta a incidentes

Os exemplos abaixo são sinais para escalonamento, não uma classificação institucional aprovada.

1. **Registar e comunicar:** guardar hora e fuso, sistema afetado, comportamento observado e ações já tomadas. Usar o canal institucional de incidentes assim que for designado. Não incluir palavras-passe, tokens, cookies, conteúdo clínico ou dados pessoais desnecessários na comunicação.
2. **Preservar evidência:** restringir o acesso aos registos relevantes de aplicação, proxy, autenticação e infraestrutura. Não apagar logs, volumes, snapshots ou contas para “limpar” o incidente antes de preservar a evidência.
3. **Conter com autorização:** o responsável operacional pode limitar acessos, desligar uma integração ou isolar um serviço quando necessário, documentando impacto e decisão. Evitar reinícios, migrações, restauros ou alterações destrutivas sem avaliar a evidência e a autorização aplicável.
4. **Investigar e recuperar:** determinar sistemas, contas e dados possivelmente afetados; remover a causa identificada; rodar segredos se indicado; e validar código, base, documentos e integrações num ambiente isolado antes de reabrir o serviço. Um restauro de backup deve seguir o procedimento e as aprovações de SP-19.09/SP-19.10.
5. **Encerrar e aprender:** registar cronologia, impacto conhecido, decisões, evidências preservadas, recuperação e ações de seguimento. Comunicações a utilizadores, autoridades ou terceiros devem seguir a orientação institucional e os requisitos legais aplicáveis.

## 5. Decisões necessárias antes da aprovação

- Nomear responsáveis de operação, segurança, privacidade e comunicação, com substitutos e canais de contacto.
- Aprovar gravidade, escalonamento, disponibilidade de resposta e prazos de comunicação/correção.
- Confirmar domínio, autoridade certificadora, renovação TLS, gestão de DNS/proxy e limites de exposição.
- Aprovar onde ficam os segredos, quem pode aceder e como são rotacionados.
- Aprovar política de atualização, janela de manutenção, exceções e reversão.
- Aprovar a relação entre resposta a incidentes, retenção de logs, backups, RPO/RTO e obrigações legais.

**Critério de estado:** o procedimento técnico está documentado, mas SP-19.11 permanece pendente até haver responsáveis, decisões institucionais e validação no ambiente autorizado.
