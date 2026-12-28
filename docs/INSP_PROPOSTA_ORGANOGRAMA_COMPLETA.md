# SIGI-INSP — Análise Completa do Organograma, Tarefas de Aprovação Institucional e Proposta para Recolha de Inputs

Documento de apoio à apresentação institucional da Plataforma Integrada de Gestão Institucional do INSP (**SIGI-INSP**), alinhado com o organograma institucional, o **Decreto-Regulamentar n.º 12/2024** (Estatutos do INSP) e as melhores práticas internacionais de Institutos Nacionais de Saúde Pública (**IANPHI / OMS**).

> **Objetivo desta fase:** disponibilizar em ambiente de teste/piloto **todas as áreas do organograma** (órgãos, gabinetes, serviços, departamentos e os 6 laboratórios) e **todas as funcionalidades que dependiam de aprovação institucional**, com parâmetros editáveis na própria interface para demonstrar, recolher feedback de cada equipa e adaptar antes da entrada em produção.

---

## 1. Mapeamento Integral: Organograma vs Plataforma vs Specs

### 1.1 Módulos Partilhados do Portal (01–07) vs Departamentos

Os 7 cartões do **Portal de Gestão** não representam um departamento isolado — são **serviços partilhados de uso transversal**, com uma unidade orgânica responsável pela sua administração/tutela:

| Módulo no Portal | Departamento / Unidade Gestora (Tutela) | Articulação Técnica / Subâmbito | Utilização Transversal |
|---|---|---|---|
| **01 · Gestão de Transportes** | **SAF → DGAFP** *(Dep. Gestão Administrativa, Financeira e Patrimonial)* | Conselho Diretivo (autorização superior, se aplicável) | Todos os serviços, gabinetes, departamentos e os 6 laboratórios |
| **02 · Gestão de Tarefas** | **Conselho Diretivo** *(supervisão institucional e acompanhamento entre áreas)* | 5 Serviços, 2 Gabinetes, departamentos e 6 laboratórios | Cada chefia administra e acompanha as tarefas da sua unidade |
| **03 · Gestão de Stocks** *(Materiais)* | **SAF → DGAFP** *(armazém central e consumíveis gerais)* | **SLSP** e os **6 laboratórios** *(reagentes, lotes e validades por local)*; **SVS/COESP** *(kits)* | Controlo por armazém/local |
| **04 · Requisições de Bens e Serviços** | **SAF → DGAFP** *(análise, compras, receção)* | **Conselho Diretivo** *(alçada superior)* + parecer da área requisitante | Todos os serviços e laboratórios |
| **05 · Expediente e Processos** | **Secretariado e Assessoria** *(expediente da Presidência)* + **SAF → DGAFP** *(expediente geral e arquivo)* | **SAF → DGRH** *(férias e ausências)*; GCDI, Conselho Científico e áreas técnicas | Tramitação documental comum |
| **06 · Património** *(Equipamentos)* | **SAF → DGAFP** *(inventário patrimonial, afetação e abate)* | **SLSP (6 laboratórios)** *(equipamentos científicos e calibrações)* | Equipamentos afetos por utilizador/unidade |
| **07 · Suporte Técnico** | **SAF → DGAFP** *(TIC / Suporte Técnico)* | Integração osTicket | Assistência transversal a todo o INSP |

### 1.2 Órgãos, Gabinetes, Serviços, Departamentos e Laboratórios

| Unidade do Organograma | Enquadramento na Plataforma (`workspace_code`) | Estado Anterior (`SPECS-INSP.md`) | Implementado agora para Testes e Feedback |
|---|---|---|---|
| **Conselho Diretivo** | `conselho` (Órgão de direção) | SP-13 (registos + `/api/executive/summary` sem UI) | Painel executivo transversal ligado à UI, indicadores próprios, decisões/despachos/deliberações, mandatos funcionais e escalonamento de requisições acima da alçada |
| **Conselho Consultivo** | `consultivo` (Órgão consultivo) | **Ausente** | Nova área + tipos (`sessão consultiva`, `parecer estratégico`, `recomendação multissetorial`), abordagem *One Health*, setores participantes e indicadores |
| **Conselho Científico** | `cientifico` (Órgão científico) | **Ausente** | Nova área + tipos (`reunião científica`, `parecer científico`, `agenda de investigação`, `avaliação científica`), ligação a referência ética/CNECV e decisões |
| **Fiscal Único** | `fiscal` (Órgão de controlo) | **Ausente** (só `auditor` técnico restrito) | Nova área + tipos (`parecer sobre contas`, `relatório de fiscalização`, `recomendação de auditoria`, `verificação patrimonial`), mais mandato `fiscal_unico` para leitura auditada em `/auditoria` |
| **Gabinete de Secretariado e Assessoria** | `secretariado` (Gabinete) | Apenas nome em `organization.ts` | Nova área + tipos (`parecer jurídico`, `nota técnica`, `expediente da presidência`, `circular interna`, `agenda institucional`) com classificação documental e urgência |
| **Gabinete de Cooperação e Desenvolvimento Institucional** | `cooperacao` (Gabinete) | SP-18 implementado | Mantido + analytics próprios integrados na vista da área |
| **Serviço de Investigação, Ciência, Inovação e Formação (SICIF)** + 2 Departamentos | `investigacao` + 2 departamentos criados no cadastro | SP-15 (só serviço; departamentos não eram criados no `initialize`) | Os 2 departamentos criados automaticamente; novos tipos para **Formação e Capacitação** (`formação / curso`, `estágio / orientação`, FETP, certificados) e **Inovação** (`inovação / transferência`), mais analytics |
| **Serviço de Promoção da Saúde e Comunicação de Risco (SPSCR)** + 2 Departamentos | `promocao` + 2 departamentos (`Governação, Literacia...` e `Prevenção e Comunicação de Risco`) | **Completamente ausente** | Nova área + 2 departamentos + 7 tipos (`campanha de promoção`, `material educativo IEC`, `ação de literacia`, `plano de comunicação de risco`, `comunicado / alerta público`, `monitorização de rumores`, `rede / município saudável`) + analytics |
| **Serviços de Vigilância em Saúde (SVS)** + 4 Subunidades | `vigilancia` + 3 subunidades + `observatorio` | Apenas `Observatório` (`observatorio`, SP-17); `SVS`, `COESP`, `Determinantes` e `Resíduos Hospitalares` sem área nem registos | Nova área `vigilancia` + criação de todas as subunidades (`Departamento Vigilância e Saúde dos Determinantes e Riscos da Saúde`, `COESP`, `Gestão dos Resíduos Hospitalares e Segurança Ambiental`) + tipos próprios (alertas, surtos, SitReps COESP, ERR, inspeções GRH) + analytics |
| **Observatório Nacional de Saúde (ONS)** | `observatorio` (sob SVS) | SP-17 (registos sem analytics na UI) | Analytics de indicadores, fontes ativas/inativas, painéis estatísticos e acesso aberto ligados à UI |
| **Serviço Laboratório de Saúde Pública (SLSP)** + 6 Laboratórios | `laboratorios` + os **6 laboratórios** criados como unidades filhas | SP-16 (6 laboratórios não eram criados no `initialize`; só tipos genéricos) | Criação dos **6 laboratórios** + tipos para EQA/proficiência (`controlo de qualidade externo (EQA)`), `vigilância entomológica`, `análise água e alimentos`, `sequenciação genómica`, `biossegurança / incidente` (sem dados clínicos nominais — RN-10 preservada) + analytics |
| **Serviço de Administração e Finanças (SAF)** + 2 Departamentos | `saf` + `RH` + `Gestão Administrativa, Financeira e Patrimonial` | SP-14 + módulos transversais (alguns fluxos parciais sem UI) | Analytics orçamental/contratos na UI, alçadas e segregação em Requisições, reservas de stock, política de retenção documental e check-in/out Snipe-IT + resposta osTicket |

---

## 2. O que um Instituto Nacional de Saúde Pública faz em cada Unidade (Referência IANPHI / OMS / INSP) e Funcionalidades Propostas

### 2.1 Órgãos de Direção, Consulta e Controlo

1. **Conselho Diretivo (`conselho`)**
   - *Função institucional:* Direção estratégica e executiva, aprovação de planos de atividades, orçamentos, regulamentos internos, deliberações colegiais, contratos e representação institucional.
   - *Na plataforma (testável):* Painel executivo transversal (`/areas/conselho`), cadastro de aprovações/despachos/deliberações (com n.º BO), reuniões e projetos estratégicos, gestão de mandatos funcionais e escalonamento de requisições acima da alçada.
   - *Ideia adicional para recolha de input:* Vincular automaticamente cada `deliberação` aprovada a uma lista de tarefas de seguimento no módulo **Tarefas** com prazo e responsável, medindo % de deliberações executadas.

2. **Conselho Consultivo (`consultivo`)**
   - *Função institucional:* Órgão pluridisciplinar e multissetorial (Ministérios da Saúde, Ambiente, Agricultura, Municípios, Ordens Profissionais, Academia, OMS) para aconselhamento estratégico, antecipação de crises e coordenação *One Health* (Uma Só Saúde).
   - *Na plataforma (testável):* Registo de sessões consultivas (ordinárias/extraordinárias/emergência), marcação *One Health*, pareceres estratégicos e estado de acolhimento das recomendações multissetoriais.
   - *Ideia adicional:* Portal de acesso externo limitado (leitura apenas de convocatórias e documentos públicos/institucionais da sessão) para conselheiros externos convidados.

3. **Conselho Científico (`cientifico`)**
   - *Função institucional:* Orientação e avaliação das estratégias científicas e tecnológicas, aprovação de agendas de investigação, avaliação de mérito científico de protocolos e articulação com o Comité Nacional de Ética em Pesquisa para a Saúde (CNECV).
   - *Na plataforma (testável):* Registo de reuniões científicas, pareceres científicos sobre protocolos (com referência ética CNECV e lista de avaliadores), linhas da Agenda Nacional de Investigação e fluxo de processo dedicado (`Parecer Científico / Ética em Investigação`).
   - *Ideia adicional:* Fluxo de revisão por pares (*peer review*) anónimo ou cego entre investigadores internos/externos antes da submissão a revistas ou financiadores.

4. **Fiscal Único (`fiscal`)**
   - *Função institucional:* Controlo independente da legalidade, regularidade e boa gestão financeira e patrimonial; emissão de pareceres sobre relatórios e contas, verificação de contratação e inventário patrimonial.
   - *Na plataforma (testável):* Área dedicada com registo de pareceres sobre contas, relatórios de fiscalização, recomendações de auditoria (nível de risco e prazo de regularização) e verificações patrimoniais; mandato `fiscal_unico` que habilita leitura auditada do log em `/auditoria`.
   - *Ideia adicional:* Relatório trimestral automático de desvios orçamentais (previsto vs executado em SAF) e requisições acima de determinado valor para conferência do Fiscal Único.

### 2.2 Gabinetes de Apoio Direto

5. **Gabinete de Secretariado e Assessoria (`secretariado`)**
   - *Função institucional:* Secretariado executivo ao Conselho Diretivo, assessoria jurídica e institucional, gestão de expediente oficial da Presidência, emissão de circulares/despachos, preparação de agendas e apoio protocolar a eventos.
   - *Na plataforma (testável):* Registo de pareceres jurídicos, notas técnicas, expediente da presidência, circulares internas e agenda institucional com nível de urgência e classificação documental.
   - *Ideia adicional:* Numeração automática sequencial oficial de despachos, circulares e ofícios (`CIRC-001/INSP/2026`, `DESP-001/CD/2026`) e assinatura/carimbo digital institucional.

6. **Gabinete de Cooperação e Desenvolvimento Institucional (`cooperacao`)**
   - *Função institucional:* Mobilização de recursos, gestão de parceiros internacionais (OMS, Africa CDC, OOAS/WAHO, CPLP/RIDES, IANPHI, universidades), acordos/MoUs, projetos de cooperação e missões institucionais.
   - *Na plataforma (testável):* Catálogo de parceiros, acordos com alertas de expiração (60 dias), projetos de cooperação, compromissos/missões e analytics específicos.
   - *Ideia adicional:* Matriz de alinhamento com o Regulamento Sanitário Internacional (RSI/IHR) e calendário único de missões internacionais integrado ao módulo de **Transportes** e **Processos (Missão)**.

### 2.3 Serviços Técnicos e Operacionais

7. **Serviço de Investigação, Ciência, Inovação e Formação — SICIF (`investigacao`)**
   - *Departamento de Desenvolvimento da Investigação, Ciência e Inovação:* Coordena a investigação operacional em doenças transmissíveis e não transmissíveis, captação de financiamento competitivo, protocolos de partilha de dados, propriedade intelectual e transferência tecnológica.
   - *Departamento de Desenvolvimento e Formação e Capacitação em Saúde Pública:* Coordena programas de epidemiologia de campo (**FETP**), formação contínua do SNS, workshops, estágios curriculares/académicos e emissão de certificados.
   - *Na plataforma (testável):* Subunidades criadas no cadastro, projetos científicos (com código ética CNECV), investigadores (ORCID), publicações (DOI/acesso aberto), financiamentos, mais novos tipos de **formação / curso** (programa FETP, carga horária, vagas, certificados emitidos), **estágio / orientação** e **inovação / transferência**, além de processo proposto `Pedido de Formação, Capacitação ou Estágio`.
   - *Ideia adicional:* Repositório institucional de publicações científicas e matriz de competências/formações por colaborador (ligada ao RH).

8. **Serviço de Promoção da Saúde e Comunicação de Risco — SPSCR (`promocao`)**
   - *Departamento de Governação, Literacia em Saúde e Promoção da Saúde:* Coordenação multissetorial (*Saúde em Todas as Políticas*), redes de **Municípios Saudáveis** e escolas promotoras de saúde, produção e validação de materiais IEC (Informação, Educação e Comunicação), literacia em saúde e prevenção de DCNT e fatores ambientais/climáticos.
   - *Departamento de Prevenção e Comunicação de Risco:* Planos de Comunicação de Risco e Envolvimento Comunitário (**RCCE**) em surtos (dengue, malária, vírus respiratórios), monitorização de rumores/desinformação (infodemia), comunicados e alertas públicos.
   - *Na plataforma (testável):* Nova área `promocao`, criação dos 2 departamentos, registo de campanhas, materiais IEC, ações de literacia, planos RCCE, comunicados, monitorização de rumores e municípios saudáveis, com analytics de alcance estimado e ações *One Health*, mais processo proposto `Aprovação de Comunicado / Campanha de Saúde Pública`.
   - *Ideia adicional:* Biblioteca versionada de materiais IEC aprovados (cartazes, spots rádio/vídeo, folhetos) pronta a descarregar pelas Delegacias de Saúde dos concelhos.

9. **Serviços de Vigilância em Saúde — SVS (`vigilancia` + `observatorio`)**
   - *Departamento de Vigilância e Saúde dos Determinantes e Riscos da Saúde:* Vigilância epidemiológica de doenças de declaração obrigatória (IDSR), investigação de surtos, vigilância de determinantes ambientais/ocupacionais, resistência antimicrobiana (RAM) e pontos de entrada (RSI/IHR).
   - *Centro de Operações de Emergências em Saúde Pública (COESP):* Sala de situação, níveis de ativação (Prontidão → Alerta → Parcial → Plena), Sistema de Comando de Incidentes (SCI), mobilização de Equipas de Resposta Rápida (ERR), SitReps, exercícios de simulação e Revisões Pós-Ação (AAR).
   - *Gestão dos Resíduos Hospitalares e Segurança Ambiental:* Normas, inspeções sanitárias/ambientais a estabelecimentos de saúde, acompanhamento da cadeia de resíduos perigosos (infecciosos, cortoperfurantes, químicos), não conformidades e planos de ação corretiva (WASH).
   - *Observatório Nacional de Saúde (ONS):* Recolha e curadoria de indicadores, fontes de dados interinstitucionais, painéis estatísticos e publicações de evidência.
   - *Na plataforma (testável):* Nova área `vigilancia` + criação de todas as subunidades + tipos específicos (alertas epidemiológicos com flag RSI/IHR, investigação de surtos, boletins, ativações COESP, ERR, simulações/AAR, inspeções de resíduos hospitalares e ocorrências ambientais) + analytics específicos + processo `Inspeção Ambiental / Gestão de Resíduos Hospitalares`. *(Nota: sem dados clínicos nominais de utentes — RN-10 mantida).*
   - *Ideia adicional:* Painel de **Sala de Situação COESP** em tempo real ligando stock de emergência (EPP/reagentes em `Stocks`), viaturas disponíveis (`Transportes`) e ativação de equipas (`Tarefas`).

10. **Serviço Laboratório de Saúde Pública — SLSP (`laboratorios`)**
    - *6 Laboratórios no Organograma:*
      1. **Entomologia Médica e Ambiental:** Vigilância de vetores (*Aedes aegypti*, *Anopheles*), índices larvários, suscetibilidade a inseticidas e controlo vetorial.
      2. **Controlo de Qualidade de Água e de Alimentos:** Análises físico-químicas e microbiológicas de águas de consumo, balneares e géneros alimentícios.
      3. **Virologia:** Diagnóstico de referência e vigilância viral (respiratórios, arbovírus, exantemáticos, HIV/hepatites).
      4. **Parasitologia:** Referência para malária, parasitoses intestinais e doenças tropicais negligenciadas.
      5. **Microbiologia:** Bacteriologia e micologia de referência, vigilância de resistência antimicrobiana (AMR) e apoio a surtos alimentares/hídricos.
      6. **Sequenciação Genómica e Bioinformática:** Vigilância genómica de patógenos/variantes em território nacional e análise bioinformática.
    - *Na plataforma (testável):* Criação explícita dos **6 laboratórios** como unidades filhas de `SLSP`, integração com `Stocks` (reagentes/lotes/validades/reservas) e `Património` (Snipe-IT para equipamentos), além de novos registos de **Controlo de Qualidade Externo (EQA / ensaios de proficiência)**, **Vigilância Entomológica**, **Análise Água e Alimentos**, **Sequenciação Genómica** e **Biossegurança / Incidentes** (sem dados clínicos individuais — RN-10 preservada) + processo `Solicitação de Ensaio Laboratorial / Controlo Sanitário`.
    - *Ideia adicional:* Controlo de cadeia de frio (registo diário de temperatura de congeladores/incubadoras e alertas no worker) e matriz de calibrações/manutenções ligadas diretamente às requisições de serviço.

11. **Serviço de Administração e Finanças — SAF (`saf`)**
    - *Departamento de Gestão dos Recursos Humanos:* Carreiras, contratos, assiduidade, férias, licenças, avaliação de desempenho, planos de formação.
    - *Departamento de Gestão Administrativa, Financeira e Patrimonial:* Execução orçamental, aquisições/requisições, contratos e fornecedores, gestão de stocks/armazéns, frota, património (Snipe-IT) e suporte TIC (osTicket).
    - *Na plataforma (testável):* **Cockpit Integrado do SAF (`/areas/saf`)** com abas *Visão completa SAF*, *DGAFP (Requisições, Stocks/Validades, Transportes, Expediente, Património e Suporte)* e *DGRH (Férias, Ausências e Tarefas)*, além de painel orçamental e de contratos, regras configuráveis de **alçadas e segregação de funções** em Requisições, **reservas de stock**, **política de retenção documental**, **check-out/check-in Snipe-IT** e resposta osTicket.
    - *Ideia adicional:* Ficha de acompanhamento de execução financeira por centro de custo / departamento do organograma (permitindo cruzar orçamento SAF com projetos SICIF/GCDI).

---

## 3. Funcionalidades que Dependiam de Aprovação Institucional (Agora Testáveis na Plataforma)

| Spec | Tema | O que foi implementado para testes e recolha de feedback | Onde testar na interface |
|---|---|---|---|
| **SP-02.07 / SP-11.05** | Mandatos funcionais e Auditoria completa | Tabela `institutional_mandates` + concessão/revogação auditada; titulares de mandato `auditoria_funcional` ou `fiscal_unico` consultam eventos funcionais em `/auditoria` com filtros e vista de consultas sensíveis | `Administração → Estrutura e vínculos → Mandatos funcionais` e `Auditoria` |
| **SP-02.08** | Alçadas em Delegações | Campos `max_value_cve` (alçada máxima em CVE) e `allow_financial_approval` nas delegações temporárias | `/delegacoes` |
| **SP-03.07** | Pesquisa transversal | Botão de pesquisa no cabeçalho ligado a `GET /api/search` (requisições, processos, tarefas, registos de área e documentos não reservados) | Ícone de lupa no topo direito |
| **SP-04.07** | Alçadas e Segregação em Requisições | `procurement_governance_rules` com alertas automáticos e interruptor para ativar bloqueio estrito de dupla validação pelo mesmo utilizador e escalonamento ao Conselho Diretivo acima da alçada | `Requisições → Alçadas e segregação` e detalhe da requisição |
| **SP-04.09 / SP-08.06** | Ligação operacional Stocks ↔ Requisições | Reservas de stock por lote (`stock_reservations`), consumo direto gerando `stock_movements` com `origin_requisition_id` e libertação de reservas | Detalhe de qualquer requisição (secção *Stocks e reservas ligados*) |
| **SP-06.05 / SP-06.06** | Validação de circuitos e Retenção Documental | Botão `Validar circuitos de ensaio` para desbloquear submissão dos tipos de processo; gestão completa de `document_retention_policy` (anos e base legal por classe/tipo); 6 novos tipos de processo departamentais | `Processos → Retenção documental` e `Validar circuitos de ensaio` |
| **SP-09.03 / SP-09.04** | Atribuição/Devolução Snipe-IT | Botões de `Atribuir (Check-out)` e `Devolver (Check-in)` no inventário de Património + processo `Transferência ou Abate de Património` | `Património` |
| **SP-10.03 / SP-10.04** | Resposta osTicket | Formulário de resposta visível ao solicitante ou nota interna de TI no histórico de cada pedido | `Suporte Técnico → Ver histórico do pedido` |
| **SP-13.05 / SP-14–18** | Painel Executivo e Analytics por Área | Ligação completa de `/api/executive/summary` (em `Conselho Diretivo`) e `/api/institutional/workspaces/:code/analytics` em todas as 12 áreas | Qualquer página `/areas/{codigo}` |
| **SP-01.08 / SP-05.04** | Revisão de Hierarquia e Âmbitos | Painel `Análise de hierarquia e âmbitos herdados` (`/api/hierarchy/review`) | `Administração → Estrutura e vínculos` |
| **SP-20.04–20.07** | Gestão do Piloto e Feedback | Nova página `/piloto` com prontidão do ambiente, registo de pontos focais para todas as 12 áreas e atualização dos cenários P01–P12 | `Administração do sistema → Piloto e feedback` |

---

## 4. Guião de Questões para Recolha de Inputs na Apresentação

1. **Estrutura e Áreas:** As 12 áreas e as subunidades (incluindo os 6 laboratórios e as 4 unidades de SVS) refletem exatamente a operação atual ou alguma subunidade necessita de espaço autónomo próprio?
2. **Alçadas e Segregação (SAF / Conselho):** Quais os valores exatos em CVE para alçada de chefia de serviço, direção de SAF, presidência e deliberação do Conselho Diretivo? Que etapas não podem ser acumuladas pela mesma pessoa?
3. **Retenção Documental (Secretariado / RH / Fiscal Único):** Os prazos propostos (Público 3 anos, Institucional 5 anos, Restrito 7 anos, Confidencial/Médico 10 anos) estão conformes com a legislação cabo-verdiana de arquivo público e saúde?
4. **Mandatos e Fiscalização (Conselho / Fiscal Único):** Que perfil e limites devem ter os mandatos de `auditoria_funcional` e `fiscal_unico`?
5. **Laboratórios e Vigilância (SLSP / SVS / SPSCR):** Que campos adicionais são úteis nos registos de EQA, entomologia, águas/alimentos, sequenciação, COESP, resíduos hospitalares e campanhas IEC, mantendo a regra de não duplicar dados clínicos individuais (RN-10)?
6. **Prioridade de Piloto:** Além de `SAF ↔ Laboratórios`, quais os próximos departamentos a entrar em piloto assistido?
