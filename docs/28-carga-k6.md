# 28 - Teste de carga com k6 (Fase 05, item E7a)

Fontes de verdade: metas e rodadas em **docs/18 §2.7** e **docs/20** (resultados da etapa J em docs/20 §7). Este doc NÃO inventa números: os alvos citados vêm dos docs; os resultados da primeira execução k6 ficam na tabela de §6.

## 1. O que há em `tests/load/k6/`

Scripts **JS puro** executados PELO k6 (binário externo ou imagem `grafana/k6`). Nenhuma dependência npm no projeto.

| Arquivo | Cenário (docs/18 §2.7) | Carga | Aceite |
|---|---|---|---|
| `cenario-cache.js` | L1 — home, hub, concurso e histórico p.1 **quentes** (warm-up L0 embutido no `setup()`) | degraus 50 → 100 → 250 → 500 VUs, 60 s cada (`K6_CENARIO`) | p95 < 200 ms, ~0 erros |
| `cenario-origem.js` | L4 — tempestade de revalidação | warm-up + 61 s de espera + 200 VUs por 150 s | sem pico de erro; **1 regeneração por rota** (log do container) |
| `cenario-recentes-vs-historico.js` | comparação por grupo | mesmo executor de VUs; tags `hub`, `concurso-recente`, `concurso-antigo`, `historico` | p95 por grupo no resumo (hub/antigo < 200 ms; recente/histórico < 300 ms) |
| `cenario-conferidor.js` | L3 — rota cara (SSR + nonce) | 20 → 50 → 100 → 150 rps, 60 s por degrau (`ramping-arrival-rate`) | p95 < 400 ms; **registrar o rps máximo com p95 < 1 s** |
| `cenario-pico-pos-sorteio.js` | pico típico pós-publicação | rampa 30 s até 830 rps + sustentação 120 s; mistura 70/20/10 (L5) | p95 < 500 ms, erros < 0,1 % |
| `cenario-mega-da-virada.js` | L2 — pico de fim de ano (50 mil req/min ≈ **830 rps**, sem CDN) | rampa 60 s até 830 rps + **sustentação 300 s**; mistura 70/20/10 | p95 < 500 ms, erros < 0,1 %, memória < 2 GB |

Helpers:

- `lib/base.js` — guarda de `BASE_URL`, thresholds com **STOP automático** (`abortOnFail`), resumo JSON.
- `lib/cenarios.js` — perfis de VUs/rps. **1.000 rps/VUs só com flag explícita** (`K6_PERMITIR_1000=1`).

## 2. Como rodar

### Pré-requisitos

- **Alvo via `BASE_URL` (obrigatória).** O script **recusa**: valor ausente, URL com caminho/query, e qualquer host contendo `caixa.gov.br` ou `loterias.caixa` — a carga NUNCA é dirigida à CAIXA ou a terceiros.
- Servidor de teste: build standalone com `DATA_DIR` apontando a um snapshot **somente leitura** e **sem daemon de ingestão** (zero GET à CAIXA durante a carga — docs/20 §2). Nunca carregar a VPS de produção.
- **Conferidor (L3):** rode o servidor de teste com o teto de rate limit alto (padrão do runner de teste do projeto): `RATE_LIMIT_API_PER_MINUTE=100000 RATE_LIMIT_CONFERIR_PER_MINUTE=100000`. O script NÃO burla R1 (60 req/min na borda, docs/21 §5) — mede-se a capacidade do SSR num ambiente de teste; o comportamento do 429 já é provado em E2E (docs/20 §7.3).

### Com binário k6 (se instalado no gerador)

```sh
BASE_URL=http://127.0.0.1:3000 \
  K6_CENARIO=500 \
  K6_CONCURSOS="mega-sena:3084,lotofacil:3826,quina:7164,lotomania:2997" \
  K6_SAIDA=test-results/k6/cache.json \
  k6 run tests/load/k6/cenario-cache.js
```

### Com Docker (Docker Desktop/Windows; o container alcança o host por `host.docker.internal`)

```sh
docker pull grafana/k6
docker run --rm -i --add-host=host.docker.internal:host-gateway \
  -v "%CD%:/scripts" -w /scripts \
  -e BASE_URL=http://host.docker.internal:3000 \
  -e K6_CENARIO=500 \
  -e K6_CONCURSOS="mega-sena:3084,lotofacil:3826,quina:7164,lotomania:2997" \
  -e K6_SAIDA=/scripts/test-results/k6/cache.json \
  grafana/k6 run tests/load/k6/cenario-cache.js
```

(Linux: troque `host.docker.internal` por `127.0.0.1` com `--network host`. Fixe a TAG da imagem pela versão conferida em `docker run --rm grafana/k6 version` — o hash/resultados de cada execução registra a versão usada.)

### Validação sem executar carga

```sh
docker run --rm -i -v "%CD%:/scripts" -w /scripts grafana/k6 inspect tests/load/k6/cenario-cache.js
```

Status desta entrega: **sintaxe validada com `node --check` (ESM) nos 8 arquivos**; o daemon Docker estava desligado na sessão, então o `inspect`/ensaio de carga local não pôde rodar — nenhuma carga foi disparada contra nada.

### Variáveis de ambiente dos scripts

| Variável | Obrigatória | Função |
|---|---|---|
| `BASE_URL` | **sim** | origem do alvo (recusa CAIXA/terceiros; docs/21 §2-W2) |
| `K6_CENARIO` | não (default `500`) | teto de VUs: `50` \| `100` \| `250` \| `500` \| `1000` |
| `K6_PERMITIR_1000` | p/ 1000 | flag explícita para 1000 VUs/rps |
| `K6_CONCURSOS` | sim (cache, pico, Virada) | `slug:numero,slug:numero` — números do snapshot em uso |
| `K6_LOTERIA` / `K6_CONCURSO_RECENTE` / `K6_CONCURSO_ANTIGO` | sim (recentes-vs-histórico) | ex.: `mega-sena`, `3084`, `3080` |
| `K6_CONFERIR` | não | rotas do conferidor (`/conferir,/mega-sena/conferir`) |
| `K6_MODALIDADES` | não | slugs separados por vírgula (default: as 4 habilitadas) |
| `K6_SAIDA` | não | caminho do JSON resumido (default por cenário em `test-results/k6/`) |

## 3. Thresholds e STOP automático

Todo cenário usa `thresholdsDe(p95, taxaErro)` com **`abortOnFail`**:

- `http_req_duration p(95)` acima do aceite do cenário → **aborta o cenário inteiro** (L1: 200 ms; conferidor: 400 ms; L2/pico: 500 ms; L4: p95 solto — o aceite da L4 é "sem pico de erro" + regenerações contadas);
- `http_req_failed rate` acima de `0.001` → idem.

O resumo (`handleSummary`) grava JSON com `avg/p50/p90/p95/p99/max` e contadores de erro por tag.

## 4. STOP por CPU/RAM observado (manual)

O k6 não monitora o servidor. Durante QUALQUER cenário:

1. Abra `docker stats --no-stream` a cada 2 s (csv em `test-results/k6/`) — só o container do portal; **nada toca em n8n/PostgreSQL** (mesma máquina: observe os containers deles APENAS leitura de stats, sem tocar portas/volumes);
2. **Pare a carga (`Ctrl+C` no k6) imediatamente se:** CPU do container > 80 % sustentado por > 30 s com p95 subindo; RSS > **1,5 GB** (docs/18 §2.7: ajustar `--max-old-space-size` e limite do container); ou qualquer container do portal reiniciar (OOM);
3. Registre o ponto de parada na tabela de §6 — dado de decisão, não de aceitação.

## 5. Nota de desenho do cenário ORIGEM (cache-bypass)

A política de chave de cache (docs/21 §3, C4/C5) **ignora a query** — `?x=<aleatório>` é inofensivo para a CDN, mas no **origin** (Next ISR, self-hosted) a query também não entra na chave e **não força regeneração**. O único gatilho inofensivo de regeneração é a **expiração natural do `revalidate`**: o cenário aquece, espera **61 s** (janela de 60 s, docs/17 §2.5) e então sustenta a carga — o primeiro request de cada rota regenera sincronamente na origem, e essa latência é a medição. Nenhum script usa token, header especial ou rota administrativa.

## 6. Tabela de resultados (a preencher por execução)

Cenário/versão executada, data, HEAD do git, versão do k6 e da imagem:

| Cenário | Data/HEAD | Alvo e duração | rps efetivo | p50 | p95 | p99 | erros % | CPU/RAM do portal | hit rate | Observações (n8n/PostGres coexistentes; interferências) |
|---|---|---|---|---|---|---|---|---|---|---|
| cache (L1) | | | | | | | | | | |
| origem (L4) | | | | | | | | | regenerações: | |
| recentes vs histórico | | | | | | | | | | |
| conferidor (L3) | | | | | | | | | rps máx. com p95 < 1 s: | |
| pico pós-sorteio | | | | | | | | | | |
| Mega da Virada (L2) | | | | | | | | | | |

**Critérios de parada/decisão** (docs/20 §4, docs/18 §2.7): conferidor abaixo de ~150 rps com p95 < 1 s → otimizar SSR / 2 réplicas / rate limit na borda (nesta ordem); RSS > 1,5 GB na L2 → ajustar heap/limite do container; p95/erros acima do aceite → `abortOnFail` já parou o cenário — investigue antes de repetir.
