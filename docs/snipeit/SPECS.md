# SPECS — Snipe-IT INSP

Atualizado em 23/11/2026. Aplicação: Snipe-IT personalizado, Laravel + Blade + bootstrap-table, em `http://10.72.48.52:8000/hardware`. Este documento acompanha o inventário nativo; as permissões do Portal INSP são um âmbito separado.

## Regras e critérios de entrega

- Explorar os mecanismos existentes e apresentar um plano antes de alterar cada fase; aguardar aprovação do utilizador.
- Trabalhar por fases, com commits limitados ao âmbito aprovado e roteiro de teste no final.
- Preferir grupos, policies, campos personalizados, relatórios guardados e ações em massa nativos. Não duplicar os controlos de ações já fornecidos pelo transformer e pelas policies.
- Não apagar dados nem alterar o superadministrador existente. Migrações apenas aditivas e reversíveis, quando necessárias.
- Evitar alterações ao core quando existir possibilidade de override compatível com atualizações.
- Texto novo da interface em pt-PT, através dos ficheiros de tradução.
- Não classificar computadores como Desktop/Portátil sem levantamento. Os «14 por confirmar» são uma referência anterior; confirmar o total antes da triagem.

## Fase 1 revista — grupos e validação

A revisão aprovada limita a implementação a configuração nativa dos três grupos e validação com uma conta temporária de cada grupo. Não inclui reescrever políticas, botões ou exportadores para ultrapassar limitações nativas.

| ID | Requisito | Estado / evidência |
| --- | --- | --- |
| SIT-01.01 | Matriz exata, uma linha por permissão | Concluído: [101 permissões](fase1-matriz-permissoes.csv), valores ligados/desligados dos três grupos. |
| SIT-01.02 | Criar os três grupos nativos | Concluído: IDs 1, 2 e 3; [verificação](fase1-verificacao.json) e [idempotência](fase1-idempotencia.json). |
| SIT-01.03 | Preservar superadministrador, contas operacionais, inventário e associações existentes | Verificado na configuração. Revalidado no ensaio com contas reais, sem movimentos de ativos. |
| SIT-01.04 | Testar sessões reais TI, Auditor e Consulta | Ver [resultado do ensaio](fase1-teste-contas-reais.json). Apenas leitura, abertura de formulários e download local de CSV. |
| SIT-01.05 | Roteiro manual por perfil | [Roteiro e limites](fase1-roteiro-testes.txt). |
| SIT-01.06 | Encerrar as contas temporárias | Desativação, negação explícita de permissões, rotação de palavras-passe e limpeza de remember tokens; confirmar no bloco `cleanup` da evidência. |

### Matriz resumida

A referência normativa é a matriz CSV completa, em conjunto com [a configuração](../../config/snipeit/fase1-perfis-nativos.json).

| Grupo | Permissões ligadas | Restantes |
| --- | --- | --- |
| Administrador TI | Todas as permissões nativas, incluindo `admin`, exceto `superuser` | `superuser=0` |
| Auditor | `assets.view`, `assets.audit`, `reports.view` | 0 |
| Consulta | `assets.view` | 0 |

O grupo Administrador TI é um administrador operacional; não substitui o superadministrador existente. Nas contas de teste, as permissões individuais são herdadas durante o ensaio. Um 0 num grupo não é uma negação: permissões individuais e outros grupos podem ampliar o acesso. As contas temporárias recebem negações individuais explícitas ao serem encerradas.

### Limitações nativas registadas

1. **Histórico:** a policy autoriza-o através de `assets.view`. Consulta também pode consultar o histórico; não existe `assets.history` independente no catálogo instalado.
2. **Exportação local:** `reports.view=0` bloqueia os relatórios do servidor, mas a tabela pode exportar os dados já apresentados no browser. Consulta consegue descarregar esse CSV. Não se afirma que esteja implementado um perfil sem qualquer exportação.
3. **Relatórios do Auditor:** `reports.view` abrange a área de relatórios e modelos guardados, não apenas o CSV de auditoria pretendido. Campos cifrados e chaves de licenças têm permissões próprias; a validação de todas as combinações de colunas de exportação continua a exigir um ensaio específico.
4. **Auditoria:** `assets.audit` permite executar auditorias nativas, incluindo auditoria em massa. Não significa exclusivamente «marcar para auditoria».
5. **Botões:** o formatter nativo mantém ícones de apagar desativados em algumas linhas sem permissão. O critério do teste é não haver ações de alteração ativas e os acessos diretos serem recusados. Não foi reimplementado o controlo da UI.
6. **Apagar/arquivar:** não foi substituído o mecanismo nativo nem acrescentada eliminação definitiva nesta fase revista. A revisão original de arquivo/menu «⋯» fica pendente de desenho e aprovação.

Não considerar concluída uma separação estrita «Consulta sem histórico/CSV» ou «Auditor apenas marcação». Esses objetivos excedem a configuração disponível e exigem decisão sobre eventuais adaptações.

### Ensaio e encerramento

Contas existentes reservadas a este ensaio: 95 (TI), 96 (Auditor), 97 (Consulta), execução `1995449c`. Não são contas operacionais. O superadministrador e a conta técnica de integração não foram reutilizados. Os grupos passam a ter uma conta temporária desativada associada a cada um; os relatórios iniciais com zero membros são históricos.

Os testes não submetem alocações, devoluções, auditorias, edições, clonagens ou eliminações reais. Pedidos de escrita do browser são bloqueados, exceto o login; pedidos de fundo do Livewire também são bloqueados e contabilizados. O ensaio confirma permissões de leitura e abertura de formulários, não a execução completa de movimentos. Não se guardam palavras-passe, screenshots do inventário nem CSV com dados pessoais no repositório.

Execução reproduzível, a partir da raiz do repositório, com SSH e Playwright disponíveis:

```sh
python3 scripts/testar-contas-snipeit-insp.py --reuse-run 1995449c --result /tmp/fase1-teste-contas-reais.json
```

O script reutiliza exclusivamente as três identidades de teste registadas no servidor, revoga-as em `finally` e compara impressões dos ativos, restantes utilizadores, superadministrador, grupos e associações antes/depois. Se o processo for terminado abruptamente ou perder ligação, verificar o encerramento antes de repetir. Nunca criar uma segunda conta TI permanente para executar o roteiro.

## Fases seguintes — ainda não iniciadas neste trabalho

### Fase 2 — regras de estado

- [ ] Bloquear Alocar em «Obsoleto / A aguardar abate», na UI e no backend, reutilizando a disponibilidade nativa.
- [ ] Exigir motivo e data de abate; avaliar primeiro campos personalizados e validações existentes.
- [ ] Testar tentativa direta de alocação e reversibilidade das alterações.

### Fase 3 — tabela

- [ ] Ocultar por defeito Imagem e N.º de Série quando vazios, mantendo a escolha em Colunas.
- [ ] Fundir etiqueta e nome quando iguais, sem perder a identificação quando diferem.
- [ ] Evitar Modelo/Categoria redundantes; apresentar Fabricante, Data de compra e Local conforme a vista.
- [ ] Evitar scroll horizontal por defeito e garantir leitura de Alocado a; cabeçalho e ações fixos ao fazer scroll.
- [ ] Mostrar Alocar/Devolver e Editar; colocar Clonar, Histórico e Apagar no menu «⋯», sempre pelas policies existentes.
- [ ] Pesquisa única por etiqueta, nome, utilizador alocado, nome de máquina e série; confirmar primeiro o alcance nativo.
- [ ] Definir com o utilizador como arquivar e como reservar eliminação definitiva ao administrador com confirmação.

### Fase 4 — auditoria

- [ ] Última auditoria e filtros nunca auditado / há mais de X meses.
- [ ] Completude por tipo, série, local e responsável, com filtro de incompletos.
- [ ] Relatório guardado / CSV: etiqueta, série, responsável, local, última auditoria e estado.
- [ ] Histórico de alterações de estado/responsável, com autor e data, acessível ao Auditor.
- [ ] Ligação direta ao histórico na linha. Reutilizar logs e relatórios nativos.

### Fase 5 — triagem em massa

- [ ] Definir tipo (Desktop/Portátil), definir local e marcar auditoria, reutilizando edição em massa.
- [ ] Restringir as alterações de tipo/local ao Administrador TI, com confirmação e resumo.
- [ ] Resolver os computadores por confirmar apenas após levantamento.
- [ ] Conciliar a restrição da ação «marcar auditoria» com o acesso nativo de auditoria em massa concedido ao Auditor; não declarar essa restrição implementada por configuração.

### Fase 6 — interface

- [ ] Agrupar barra lateral em Estados e Operações.
- [ ] Filtros rápidos guardados: Prontos para implementar, Avariados, Por confirmar.
- [ ] Melhorar contraste de Alocar e badges de contagem.
- [ ] Reduzir azul nas colunas; manter Etiqueta como ligação principal, conforme a clarificação aprovada.

Antes de cada fase: confirmar mecanismo nativo, apresentar plano curto e obter aprovação. Os critérios acima são requisitos por implementar, não uma descrição do comportamento já entregue.
