# Manual de Utilização e Roteiro de Testes — Módulo de Recursos Humanos (DGRH)
**SIGI – Sistema de Gestão Institucional do INSP (Cabo Verde)**
**Versão:** 1.0 · **Data:** Dezembro de 2026 · **Público-alvo:** Equipa de RH (DGRH), Diretores de Serviço, Conselho Diretivo, Administradores e Colaboradores em teste.

---

## 1. Visão Geral e Perfis de Acesso

O módulo de **Recursos Humanos (DGRH)** centraliza a gestão de assiduidade, férias, ausências, estágios, candidaturas espontâneas, fichas individuais de colaboradores e tabelas auxiliares.

| Perfil | O que pode ver e fazer |
| --- | --- |
| **Colaborador comum** | Acede a **O meu espaço** no Início → *As minhas férias*, *As minhas ausências* e *O meu trabalho*. Não acede à área reservada de gestão do DGRH (`/processos/rh`). |
| **Técnico de RH (`hr`)** | Acede a `/processos/rh` (*Efetividade*, *Férias*, *Ausências*, *Estagiários*, *Candidaturas*, *Colaboradores*). Regista ocorrências, valida etapas de RH, gere fichas e consulta documentos não sensíveis. |
| **Direção de RH (`hr_director`)** | Tudo o que o Técnico de RH faz + aprova/rejeita ocorrências de efetividade, reabre meses fechados e acede a documentos sensíveis (*Saúde Ocupacional* e *Registo Criminal*). |
| **Diretor de Serviço (`service_director`)** | Faz o despacho na etapa 2 dos pedidos de férias dos colaboradores/coordenadores e consulta o mapa de férias do âmbito autorizado. |
| **Conselho Diretivo (`authority`)** | Decide (aprova ou rejeita) pedidos de férias na etapa 4 e consulta o mapa de férias autorizado. |
| **Administrador (`admin`)** | Acesso global + gestão do separador **Tabelas Auxiliares** e atribuição de papéis/acessos. |

> **Nota de segurança:** Quem não tiver perfil de RH e tentar abrir `/processos/rh` vê o aviso institucional de **Acesso restrito** com botão **Voltar**.

---

## 2. Como Aceder ao Módulo

1. Inicie sessão na plataforma **SIGI – Gestão Institucional INSP**.
2. **Colaboradores:** no **Início**, na faixa superior **O meu espaço**, escolha:
   - **As minhas férias** (`/processos/ferias`)
   - **As minhas ausências** (`/processos/ausencias`)
   - **O meu trabalho** (`/meu-trabalho`)
3. **Equipa de RH / Administrador:** abra o menu de aplicações (canto superior esquerdo) → **Recursos Humanos (DGRH)** (`/processos/rh`) ou aceda via **SAF · Adm. e Finanças → Dep. Gestão dos Recursos Humanos**.

---

## 3. Guia Passo-a-Passo por Separador

### 3.1. Efetividade (Mapa de Efetividade Mensal)
1. No topo, verifique os **8 indicadores reais**: *Colaboradores*, *Dias previstos*, *Dias efetivos*, *Justificadas / Disp.*, *Injustificadas*, *Férias*, *Licenças / Saúde* e *Assiduidade (%)*.
2. Use as setas **‹** / **›** (ou os seletores de **Mês** e **Ano**) para navegar entre períodos.
3. A faixa de resumo mostra **dias úteis**, **feriados oficiais de Cabo Verde (Praia)** e a etiqueta de estado (**Em aberto** / **Fechado**).
4. **Registar nova ocorrência:**
   - Clique em **`+ Nova ocorrência`** (ou no ícone **`+`** na linha de um colaborador).
   - Selecione o **Colaborador** — o sistema mostra automaticamente *N.º funcionário*, *Departamento*, *Cargo* e *Estabelecimento*.
   - Escolha **Categoria** (*Faltas, Licenças, Saúde, Férias, Dispensas, Serviço ou Horário*) e **Tipo de ocorrência**.
   - Selecione **Período** (*Dia inteiro*, *Meio-dia manhã*, *Meio-dia tarde* ou *Por horas*).
   - Indique **Data de início** e **Data de fim** — os dias úteis são calculados automaticamente.
   - Adicione **Observação / Justificação** e, se aplicável, anexe comprovativo (**PDF, JPG ou PNG**, até 8 MB).
   - Escolha o estado inicial (*Pendente* ou *Aprovado*, conforme permissão) e clique em **Registar ocorrência**.
5. **Aprovar, rejeitar ou anular ocorrências:**
   - Abra o sub-separador **Ocorrências e aprovações**.
   - Filtre por *Estado* ou *Categoria*.
   - Use **`✓`** para aprovar, **`×`** para rejeitar ou anular (ocorrências aprovadas **nunca são apagadas**, preservando o histórico).
   - Apenas ocorrências **aprovadas** entram nos cálculos oficiais do mapa mensal.
6. **Consulta individual:** clique no nome do colaborador no mapa mensal para abrir o resumo e as ocorrências do mês.
7. **Fechar / Reabrir mês:**
   - Clique em **Fechar mês** (apenas âmbito global). O sistema avisa se existirem **ocorrências pendentes** ou **sem comprovativo obrigatório**.
   - Após fecho, o mês fica bloqueado contra alterações. A reabertura é exclusiva da Direção de RH / Administrador e fica auditada.
8. **Exportar CSV:** clique em **CSV** para descarregar o mapa do mês atual.

---

### 3.2. Férias
#### Como pedir férias (qualquer colaborador)
1. Clique em **`+ Pedir férias`**.
2. Escolha as datas no calendário ou nos campos **Data início** e **Data fim** (com seletor de calendário).
3. Verifique o cálculo automático de dias úteis e o saldo disponível (`22 dias` base anual).
4. **Regra de antecedência:** se pedir com menos de **15 dias** de antecedência, o sistema mostra um **aviso âmbar** (*Fora do prazo*) — o RH pode indeferir ou devolver.
5. Clique em **Submeter para aprovação** (ou **Guardar rascunho**).

#### Fluxo oficial de aprovação
- **Colaboradores e Coordenadores (5 etapas):**
  1. **RH** — Receção e encaminhamento pelo RH
  2. **Diretor de Serviço** — Despacho do Diretor de Serviço
  3. **RH** — Verificação e envio ao Conselho Diretivo
  4. **Conselho Diretivo** — Decisão (aprovação ou rejeição)
  5. **RH** — Registo final e comunicação ao colaborador *(saldo descontado aqui)*
- **Diretores de Serviço (3 etapas):**
  1. **RH** — Receção e encaminhamento *(salta automaticamente o despacho do próprio `service_director`)*
  2. **Conselho Diretivo** — Decisão (aprovação ou rejeição)
  3. **RH** — Registo final e comunicação ao diretor

#### Indeferir / Devolver
- Em qualquer etapa, o responsável (incluindo o **RH**) pode escolher **Indeferir** ou **Devolver para correção**.
- Ao escolher **Indeferir**, surgem motivos rápidos (*Fora do prazo*, *Sem disponibilidade / sobreposição*, *Necessidade de serviço*, *Saldo insuficiente*).

#### Mapa de férias
- Alterne entre **Calendário** (Gantt mensal da equipa) e **Tabela** (resumo anual por colaborador).
- Se **2 ou mais colaboradores do mesmo departamento** tiverem férias aprovadas no mesmo dia útil, aparece um **alerta automático de sobreposição**.
- Use o filtro **Departamento** e o botão **Exportar CSV**.

---

### 3.3. Ausências
1. Clique em **`+ Comunicar ausência`** para submeter baixa médica, atestado, nojo, licença ou justificação de falta.
2. Anexe os comprovativos (PDF, JPG, PNG até 8 MB). Documentos marcados como **médicos** mantêm proteção clínica restrita.
3. **Pesquisa e filtros:** pesquise por *protocolo*, *assunto* ou *requerente*; clique em **Mais filtros** para combinar *Tipo*, *Serviço*, *Requerente*, *Prioridade*, *Submissão desde/até*, *Início ausência ≥* e *Fim ausência ≤*.
4. **Modos de visualização:** use os ícones no canto direito para alternar entre **Cartões** (compactos, 3 por linha em desktop) e **Lista** (tabela ordenável por *Protocolo*, *Requerente*, *Submissão* e *Estado*). A preferência fica guardada no navegador.
5. **Paginação:** escolha **10, 20, 50 ou 100** processos por página.
6. Clique num cartão (ou no ícone de olho na lista) para abrir o detalhe, tramitar, anexar/pré-visualizar documentos e ver o histórico.

---

### 3.4. Estagiários
1. Clique em **`+ Novo estágio`** para registar estágios curriculares, profissionais ou IEFP.
2. Use a opção **Filtrar por [Mês] [Ano]** para ver apenas estágios ativos no período.
3. Edite ou elimine usando os botões de ícone na coluna **Ações**.

---

### 3.5. Candidaturas Voluntárias
1. Selecione o **Ano** e clique em **`+ Nova candidatura`**.
2. Carregue o **CV** (PDF ou imagem) através do ícone de upload na linha da candidatura.
3. Clique em **`Ver CV`** para pré-visualizar o documento **sem descarregar diretamente** (dentro do modal pode imprimir ou descarregar).

---

### 3.6. Colaboradores — Ficha Individual
1. Pesquise pelo nome, email, departamento, n.º de funcionário ou cargo e clique no ícone de olho (**Abrir ficha**).
2. A ficha está organizada em **5 separadores**:
   - **Identificação:**
     - *A. Dados pessoais* (n.º funcionário automático `INSP-XXXX` ou único, nome completo/abreviado, NIF de 9 dígitos, BI/CNI, nascimento, género, estado civil, nacionalidade e naturalidade em cascata **País → Ilha → Concelho → Freguesia**).
     - *B. Informação profissional* (tipo de pessoal, profissão, cargo, categoria, departamento, estabelecimento, regime, início de funções e situação).
     - *C. Morada e residência* (cascata **País → Ilha → Concelho → Freguesia**, localidade, morada e código postal).
     - *D. Contactos e emergência* (telefones, extensão, email pessoal/institucional, contacto de emergência e parentesco).
   - **Documentos:** 6 categorias (**A–F**), referência/número do documento, entidade emissora, datas de emissão/validade, upload/substituição (PDF/JPG/PNG), pré-visualização, **histórico de alterações** e etiquetas automáticas (*Válido*, *A expirar*, *Expirado*, *Em falta*). Documentos de **Saúde Ocupacional** e **Registo Criminal** têm marcação **Restrito**.
   - **Contratos:** registo de contrato/adenda, remuneração, regime, estado, anexo digital e **alerta automático** para contratos a expirar nos próximos **60 dias**.
   - **Carreira:** histórico completo (admissão, cargo, departamento, promoção, progressão, mobilidade, nomeação, avaliação, formação) com comprovativo.
   - **Habilitações:** múltiplos graus académicos com curso, instituição, país, ano, classificação e certificado digitalizado.
3. Clique em **Declaração PDF** para pré-visualizar (e imprimir/descarregar) a declaração administrativa.

---

### 3.7. Tabelas Auxiliares *(apenas Administrador)*
1. **Listas institucionais:** adicionar, ativar e desativar *Profissões*, *Cargos*, *Categorias*, *Tipos de pessoal*, *Estabelecimentos*, *Regimes de trabalho* e *Estados do colaborador*.
2. **Tipos de documento:** criar ou ativar/desativar tipos nas 6 categorias, configurando validade, restrição de sensibilidade, ligação a contrato e obrigatoriedade.
3. **Países e geografia:** adicionar ou ativar/desativar países (Cabo Verde já inclui 9 ilhas, 22 concelhos e 32 freguesias interligadas).

---

## 4. Roteiro de Testes para a Equipa (Checklist)

Peça a cada testador que execute os cenários aplicáveis ao seu perfil e assinale **OK / Erro**:

| ID | Perfil | Teste a executar | Resultado esperado | Estado |
| --- | --- | --- | --- | --- |
| **T01** | Colaborador | Abrir `/processos/rh` | Mostra aviso institucional **Acesso restrito** com botão **Voltar**. | `[ ]` |
| **T02** | Colaborador | Início → *O meu espaço* → *As minhas férias* | Vê o saldo pessoal (`22 dias`) e botão **`+ Pedir férias`**. | `[ ]` |
| **T03** | Colaborador | Pedir férias com início < 15 dias | Surge aviso âmbar *Fora do prazo* no formulário e no detalhe. | `[ ]` |
| **T04** | RH | Efetividade → **`+ Nova ocorrência`** | Lista de colaboradores aparece preenchida; selecionar preenche N.º, departamento, cargo e estabelecimento. | `[ ]` |
| **T05** | RH | Criar ocorrência *Pendente* | Aparece em *Ocorrências e aprovações* e **não** altera dias efetivos até aprovação. | `[ ]` |
| **T06** | Dir. RH / Admin | Aprovar ocorrência pendente | Estado passa a *Aprovado* e o **Mapa mensal** + **KPIs** atualizam automaticamente. | `[ ]` |
| **T07** | Dir. RH / Admin | Anular ocorrência aprovada | Estado passa a *Anulado* (registo **não desaparece** do histórico). | `[ ]` |
| **T08** | RH | Efetividade → **Fechar mês** (com pendentes) | Modal alerta sobre pendentes/comprovativos em falta antes de confirmar. | `[ ]` |
| **T09** | RH / Dir. / Cons. | Férias: tramitar pedido colaborador (5 etapas) | RH → Diretor → RH → Conselho → RH. Saldo só desconta na conclusão final. | `[ ]` |
| **T10** | RH / Cons. | Férias: tramitar pedido de Diretor de Serviço | Salta automaticamente a etapa do próprio `service_director` (3 etapas). | `[ ]` |
| **T11** | RH / Cons. | Mapa de férias → filtrar por departamento | Mostra **apenas** colaboradores do departamento escolhido, com dias disponíveis visíveis. | `[ ]` |
| **T12** | RH | Ausências → alternar Cartões / Lista e ordenar | Cartões compactos (3 colunas), lista ordenável e preferência mantida após F5. | `[ ]` |
| **T13** | RH | Candidaturas → anexar CV e clicar **`Ver CV`** | Abre pré-visualização no modal **sem** descarregar diretamente. | `[ ]` |
| **T14** | RH | Colaboradores → Ficha → *Identificação* | Cascatas País→Ilha→Concelho→Freguesia funcionam; NIF inválido ou nascimento futuro são bloqueados. | `[ ]` |
| **T15** | RH | Colaboradores → Ficha → *Documentos* | Upload PDF/JPG/PNG, pré-visualização, substituição (incrementa versão `v2`) e histórico visível. | `[ ]` |
| **T16** | Admin | *Tabelas Auxiliares* → adicionar novo cargo | Novo item aparece imediatamente no seletor de *Cargo principal* da ficha. | `[ ]` |

---

## 5. Como Reportar Problemas Durante os Testes

Ao encontrar um erro ou sugestão, envie:
1. **ID do teste** (ex.: `T04`) ou **separador** (*Efetividade / Férias / Ausências / Colaboradores*).
2. **Perfil/utilizador** com que iniciou sessão.
3. **Passos feitos** (1, 2, 3…).
4. **O que esperava** vs **o que aconteceu**.
5. **Captura de ecrã** (se possível, com a consola `F12` aberta em caso de erro).
