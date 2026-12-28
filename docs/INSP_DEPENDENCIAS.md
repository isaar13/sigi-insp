# Inventário e revisão de dependências

Revisão e remediação compatível em 19/11/2026. A análise consultou os manifestos e lockfiles do repositório, advisories npm/OSV e políticas oficiais de suporte. Após autorização do utilizador, foram aplicadas correções compatíveis a `fast-uri` e Flask e criado um lockfile Python. A migração major de Zod foi deliberadamente adiada.

## Âmbito e execução

- JavaScript/TypeScript: `package.json` e `package-lock.json` (lockfile v3, 407 entradas, incluindo versões múltiplas; 294 entradas de produção). A auditoria inicial encontrou `fast-uri` e Zod; depois da atualização específica de `fast-uri`, `npm audit` deixou apenas o advisory de Zod.
- Python legado: `requirements.txt` fixa as dependências diretas e `requirements.lock` bloqueia nove pacotes, incluindo transitivos, com hashes. `pip-audit` 2.10.1 foi executado num ambiente virtual temporário antes e depois da correção; depois da atualização Flask 3.1.3, não encontrou vulnerabilidades no lockfile.
- A aplicação ativa é Node/Fastify/PostgreSQL. Flask/SQLite é a implementação legada preservada. `Dockerfile.legacy` instala agora `requirements.lock` com verificação de hashes.
- O registo abaixo é uma revisão datada, não uma certificação de conformidade jurídica, de suporte do fornecedor nem de ausência de vulnerabilidades.

## Runtime e suporte

| Componente | Referência no repositório/ambiente | Situação observada |
|---|---|---|
| Node.js no container ativo | `Dockerfile`: `node:22-bookworm-slim` | Node 22 está em manutenção e tem fim de suporte previsto para 30/04/2027. |
| Node.js local | 20.20.2; `package.json` agora exige `>=22.0.0` | A linha 20 terminou suporte em 30/04/2026. Build e testes desta alteração foram executados com Node 22.23.5. |
| PostgreSQL | `compose.yaml`: `postgres:16-alpine` | A linha 16 tem suporte oficial previsto até 09/11/2028. A tag não fixa digest e acompanha revisões da imagem. |
| Python legado | `Dockerfile.legacy`: Python 3.12; `requirements.txt` | Flask requer Python >=3.9 e Gunicorn >=3.7; ambos aceitam Python 3.12. O ficheiro de requisitos não declara nem fixa a versão de Python. |

O Node 22 do container ainda é suportado na data desta revisão, mas aproxima-se do fim de suporte. `engines.node` foi alinhado com o container e testado com Node 22.23.5. Recomenda-se escolher e validar a próxima linha LTS antes do fim do suporte de Node 22.

`npm outdated` encontrou versões mais recentes de vários pacotes. Isso não prova que as versões bloqueadas estejam sem suporte; algumas atualizações atravessam versões major e outras são compatíveis. Não foram feitas atualizações em massa.

Uma instalação limpa (`npm ci`) também reportou pacotes transitivos depreciados ou sem suporte ativo: `inflight@1.0.6`, `lodash.isequal@4.5.0`, `glob@7.2.3`, `crypto-js@4.2.0`, `rimraf@2.7.1`, `fstream@1.0.12` e `jpeg-exif@1.1.4`. Os caminhos principais apontam para ExcelJS/archiver/unzipper e PDFKit. São avisos de manutenção do npm; não foram encontrados como advisories adicionais pelo `npm audit`. A atualização deve ser avaliada nos pacotes de topo com testes de importação/exportação, não por substituições forçadas indiscriminadas.

### Resultado da avaliação de manutenção

- `exceljs@4.4.0` e `pdfkit@0.17.2` continuam a ser as versões diretas fixadas e têm licença MIT. Ambas são responsáveis pelas cadeias de pacotes depreciados; não têm atualmente uma atualização minor compatível identificada que elimine essas cadeias.
- ExcelJS continua limitado pelas dependências `archiver@^5.0.0`, `fast-csv@^4.3.1` e `unzipper@^0.10.11`. Atualizar para versões atuais destas famílias exigiria uma atualização controlada de ExcelJS ou substituição da implementação, além de testes de XLSX.
- PDFKit tem uma versão major mais recente, mas a migração pode alterar APIs, imagens, fontes e PDFs gerados. Permanece fora desta tarefa; a conformidade funcional deve ser testada antes de atualizar o pacote direto.
- `glob@7.2.3`, `rimraf@2.7.1` e `fstream@1.0.12` são herdados pelas cadeias `archiver/unzipper`, não são instalados diretamente pelo projeto. `crypto-js@4.2.0` e `jpeg-exif@1.1.4` continuam dependências diretas transitivas de PDFKit.
- `lodash.isequal@4.5.0` tem uma alternativa disponível no Node (`require("node:util").isDeepStrictEqual`) apenas se o código puder ser substituído ou atualizado por ExcelJS; não deve ser remediado com uma chamada local no projeto.
- `inflight@1.0.6` não constitui por si um advisory encontrado; a substituição envolve atualizar `glob` e os pacotes que a usam.
- Os avisos não demonstram vulnerabilidade explorável ou incompatibilidade atual. Não se recomendou alteração automática neste ponto.

### Proveniência e licença

- `png-js@1.1.0` tem licença MIT declarada no pacote publicado e no ficheiro `LICENSE` do pacote instalado.
- `buffers@0.1.1` indica o repositório `substack/node-buffers`, mas o repositório público não está disponível nesta revisão e o tarball publicado não contém ficheiro de licença nem campo `license` no `package.json`.
- Por isso, a licença de `buffers@0.1.1` permanece **não confirmada**. A ausência de licença não significa automaticamente ausência de direitos ou de proteção, mas impede declarar conformidade. Foi recomendado confirmar a autoria/proveniência e obter autorização antes de redistribuição institucional ou uso além do dependente já instalado.

## Dependências diretas JavaScript/TypeScript

As versões abaixo são as resolvidas no lockfile, não necessariamente as últimas disponíveis. Os identificadores de licença vêm do campo `license` do lockfile; dependências transitivas e obrigações de redistribuição continuam sujeitas a revisão.

| Dependência | Versão bloqueada | Licença declarada |
|---|---:|---|
| `@fastify/cookie` | 11.0.2 | MIT |
| `@fastify/multipart` | 9.4.0 | MIT |
| `dotenv` | 17.4.2 | BSD-2-Clause |
| `exceljs` | 4.4.0 | MIT |
| `fastify` | 5.12.7 | MIT |
| `lucide-react` | 0.468.0 | ISC |
| `nodemailer` | 10.1.7 | MIT-0 |
| `pdfkit` | 0.17.2 | MIT |
| `pg` | 8.23.1 | MIT |
| `react` | 19.2.0 | MIT |
| `react-dom` | 19.2.0 | MIT |
| `zod` | 4.6.7 | MIT |
| `@playwright/test` | 1.56.1 | Apache-2.0 |
| `@tailwindcss/node` | 4.3.3 | MIT |
| `@tailwindcss/oxide` | 4.3.3 | MIT |
| `@types/node` | 22.20.5 | MIT |
| `@types/nodemailer` | 7.0.12 | MIT |
| `@types/pdfkit` | 0.17.6 | MIT |
| `@types/pg` | 8.23.1 | MIT |
| `@types/react` | 19.3.0 | MIT |
| `@types/react-dom` | 19.3.0 | MIT |
| `esbuild` | 0.25.12 | MIT |
| `tailwindcss` | 4.3.3 | MIT |
| `tsx` | 4.23.15 | MIT |
| `typescript` | 5.9.3 | Apache-2.0 |

Entre as 407 entradas do lockfile, 405 declaram licença. A contagem por expressão declarada é: MIT 348, ISC 22, MPL-2.0 12, Apache-2.0 8, BSD-3-Clause 7, BSD-2-Clause 1, Unlicense 1, MIT/X11 1, MIT-0 1, 0BSD 2, `(MIT OR GPL-3.0-or-later)` 1 e `(MIT AND Zlib)` 1. Duas entradas não declaram licença no lockfile:

- `buffers@0.1.1`: sem campo de licença e sem ficheiro de licença no pacote instalado. Confirmar a licença e a proveniência antes de distribuir.
- `png-js@1.1.0`: sem campo de licença no lockfile, mas o pacote contém um ficheiro `LICENSE` MIT.

O inventário não removeu nem substituiu pacotes. A presença de identificadores SPDX não substitui a validação institucional das obrigações de distribuição, em especial para MPL-2.0 e dependências com expressões de licença múltipla.

## Dependências Python legadas

| Dependência | Versão fixada | Licença declarada/confirmada | Função |
|---|---:|---|---|
| Flask | 3.1.3 | BSD-3-Clause | Direta |
| Gunicorn | 23.0.0 | MIT | Direta |
| blinker | 1.9.0 | MIT (classificador OSI) | Transitiva |
| click | 8.5.1 | BSD-3-Clause | Transitiva |
| itsdangerous | 2.2.0 | BSD (classificador OSI) | Transitiva |
| Jinja2 | 3.1.6 | BSD (classificador OSI) | Transitiva |
| MarkupSafe | 3.0.4 | BSD-3-Clause | Transitiva |
| packaging | 26.3 | Apache-2.0 OR BSD-2-Clause | Transitiva |
| Werkzeug | 3.1.9 | BSD-3-Clause | Transitiva |

Os metadados consultados no PyPI não preenchem o campo de licença de Flask/Gunicorn; essas licenças foram confirmadas nos ficheiros oficiais do projeto. Algumas transitivas declaram apenas o classificador genérico BSD. As nove versões Python estão fixadas em `requirements.lock`.

## Vulnerabilidades confirmadas

| Pacote e versão | Severidade publicada | Evidência e alcance | Tratamento recomendado |
|---|---|---|---|
| `fast-uri@3.1.8` e `fast-uri@4.2.2` | Moderada | Encontrados na auditoria inicial nos ramos do Fastify/AJV e do serializador. | Corrigidos sem alteração dos requisitos diretos: lockfile atualizado para `3.1.9` e `4.2.3`; a auditoria npm posterior já não os reporta. |
| `zod@3.25.76` → `4.6.7` | Alta | `npm audit` identificava a versão 3 como afetada pelo [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5), relativo a consumo de memória na validação de coleções limitadas excessivamente grandes. | Corrigido pela migração para Zod 4.6.7. O mapa global de erros foi adaptado ao formato 4; build, 180 testes Node e auditoria npm passaram. |
| `Flask==3.1.2` (implementação legada) | Baixa | OSV/PYSEC confirmou [CVE-2026-27205 / GHSA-68rp-wp8r-4726](https://github.com/advisories/GHSA-68rp-wp8r-4726), corrigido em 3.1.3. `app.py` define `Cache-Control: no-store` e lê valores da sessão, reduzindo as condições descritas pelo advisory. | Corrigido para Flask 3.1.3 em `requirements.txt` e `requirements.lock`; a auditoria Python posterior não encontrou findings. |
| `Gunicorn==23.0.0` (implementação legada) | Sem advisory OSV encontrado | A consulta OSV para a versão fixada não devolveu advisories. A versão mais recente consultada é 27.0.1; não foi estabelecida uma política pública de suporte de versões antigas que permita declarar 23.0.0 sem suporte. | Sem atualização nesta etapa; manter sob revisão de suporte e compatibilidade. |

Os advisories identificam versões afetadas; não demonstram exploração da aplicação. Para Flask, as condições de cache descritas são especialmente relevantes para a configuração do proxy do ambiente legado.

## Validação e estado remanescente

- Build e verificação TypeScript passaram com Node 22.23.5; passaram também 180/180 testes Node e 12/12 testes da aplicação Flask.
- A suite Node revelou uma asserção antiga que esperava expor eventos funcionais no estado do administrador. O teste foi alinhado à política existente: confirma que o evento de regresso fica persistido na auditoria da base, mas não é exposto em `/api/state`.
- `pip-audit` contra `requirements.lock` terminou sem vulnerabilidades.
- `npm audit` final, incluindo dependências de produção e desenvolvimento, terminou sem vulnerabilidades.
- O pacote transitivo `buffers@0.1.1` tem licença não confirmada; o repositório público indicado não está disponível e o tarball não contém texto de licença. Confirmar antes de redistribuição.
- Os avisos de depreciação transitiva foram avaliados e nenhuma atualização foi aplicada sem aprovação, testes de XLSX/PDF ou substituição compatível.

**Decisão desta revisão:** aplicar correções compatíveis e a migração Zod 4 validada. Permanecem pendentes a avaliação de dependências depreciadas e a confirmação de licença de `buffers`.

## Fontes

- Repositório: `package.json`, `package-lock.json`, `requirements.txt`, `requirements.lock`, `Dockerfile`, `Dockerfile.legacy`, `compose.yaml`, `compose.legacy.yaml` e `app.py`.
- [Calendário oficial de releases Node.js](https://raw.githubusercontent.com/nodejs/Release/main/schedule.json).
- [Política oficial de versões PostgreSQL](https://www.postgresql.org/support/versioning/).
- [Metadados Flask no PyPI](https://pypi.org/project/Flask/3.1.2/), [licença Flask](https://github.com/pallets/flask/blob/3.1.2/LICENSE.txt) e [metadados Gunicorn no PyPI](https://pypi.org/project/gunicorn/23.0.0/).
- [Advisories npm](https://github.com/advisories) e [OSV](https://osv.dev/); consultas realizadas em 19/11/2026.
