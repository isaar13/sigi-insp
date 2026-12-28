# Carga de referência e latência

Data: 20/11/2026. Ambiente: desenvolvimento local, Node 22.23.5, Fastify, PostgreSQL separado com nome `insp_test`, dados fictícios do seed e integrações externas desativadas.

## Método

O comando `npm run test:load` executa `scripts/carga-referencia.mjs`.

- Exige `TEST_DATABASE_URL` e recusa URLs cuja base não termine em `_test`.
- Aplica migrações pendentes e repõe apenas os dados da base de teste.
- Usa sessões sintéticas em memória/ligação real à base de testes.
- Desativa integrações externas para medir apenas a aplicação e PostgreSQL.
- Executa `/health`, `/api/state` anónimo e `/api/state` autenticado.
- Repete o estado autenticado com concorrência 1, 5 e 10.
- Calcula p50, p95 e p99 por perfil de operação.
- Marca a meta proposta como cumprida apenas quando o p95 máximo não excede 3000 ms e não existem falhas.

O script usa `app.inject` para medir a execução da aplicação sem proxy HTTP externo. Por isso, os números não representam latência de rede, DNS, TLS, proxy/Nginx ou servidor de destino.

## Resultado local

| Cenário | Iterações | Concorrência | p50 | p95 | p99 | Falhas |
|---|---:|---:|---:|---:|---:|---:|
| `/health` | 200 | 5 | 0,81 ms | 2,69 ms | 5,17 ms | 0 |
| `/api/state` anónimo | 200 | 5 | 0,42 ms | 1,00 ms | 4,24 ms | 0 |
| `/api/state` autenticado | 200 | 5 | 15,24 ms | 29,26 ms | 46,01 ms | 0 |
| `/api/state` autenticado | 300 | 1 | 6,52 ms | 8,66 ms | 9,80 ms | 0 |
| `/api/state` autenticado | 300 | 5 | 12,45 ms | 16,59 ms | 19,44 ms | 0 |
| `/api/state` autenticado | 300 | 10 | 23,07 ms | 30,75 ms | 32,72 ms | 0 |

Resultado: p95 máximo de 30,75 ms; meta proposta de 3000 ms cumprida neste ambiente isolado; zero falhas.

## Limites

- Não substitui ensaio no servidor de destino.
- Não mede carga concorrente real de todos os módulos, uploads, exportações ou integração externa.
- Não valida simultaneamente CPU, memória, disco, rede, proxy, TLS, pool de ligações e base de dados de produção.
- Não estabelece uma garantia ou SLA institucional.
- Os percentis dependem da máquina local, da carga atual e do volume reduzido do seed.
- A meta de até 3000 ms continua proposta até ser aprovada por responsáveis institucionais e medida no ambiente de destino.

## Repetição

Use uma base `_test` explícita e não aponte a variável para desenvolvimento ou produção:

```bash
TEST_DATABASE_URL=postgres://utilizador@127.0.0.1:55432/insp_test npm run test:load
```

Guarde no registo de engenharia a data, hardware/servidor, versão do código, número de utilizadores concorrentemente ativos, volume da base e saída completa antes de declarar uma carga aprovada.
