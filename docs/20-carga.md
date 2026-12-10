# 20 — Teste de carga (etapa J): plano

> Responsável: **adm-eng** · 2026-11-23 · Fase 04, etapa J (docs/18 §2.7, §4).
> **Status: EXECUTADO em 2026-12-09 (resultados em §7).** Plano original abaixo. Roda **depois** da etapa H (redução de JS) e do gate, com `.gate.lock`. Os resultados reais entram neste arquivo (§7) quando executado.

## 1. Objetivo

Medir a capacidade da **origem sem CDN** (o pior caso: pico da Mega da Virada atrás de uma Cloudflare com cache frio ou contornada). O que se mede:

- latência (p50/p95/p99), vazão, erros, CPU e memória por classe de rota;
- se o ISR serve do cache sob carga e regenera uma vez por rota;
- o limite do conferidor, que é dinâmico por causa do nonce (D61) e é o gargalo esperado.

## 2. Ambiente (local, sem VPS)

- **Imagem de produção** buildada com o `Dockerfile` (`--build-arg SITE_URL=https://portal.example`), rodando com `docker run --cpus=2 --memory=6g` para emular a VPS Oracle de 2 OCPU.
  - Ressalva: a máquina local é amd64, e a VPS é arm64 (Ampere). Os números locais são **aproximação**.
  - A validação final na VPS fica pendente (§6).
- **Dados:** cópia **somente leitura** do snapshot real (`.data`, backfill N=50 das 4 modalidades) montada em `/app/data:ro`. O original nunca é tocado.
  - O `.next/cache` (ISR) fica num volume temporário gravável.
  - **Sem o daemon** de ingestão: zero requisições à CAIXA durante a carga (invariante docs/18 §3.5).
- **Ferramenta:** `npx autocannon@8.0.0`, versão exata, de 10/2024, sem instalar no projeto. O gerador roda **na mesma máquina, fora do container**, com afinidade de CPU separada quando possível.
  - Limitação registrada: o gerador compete por CPU com o servidor. Por isso o container fica limitado a 2 CPUs, e os resultados indicam a ordem de grandeza.
- **Coleta paralela:** `docker stats --no-stream` a cada 2 s (CPU%, memória) para um CSV em `test-results/carga/`; logs do container para contar regenerações de ISR (L4).

## 3. Rodadas

URLs geradas de `listEnabled()` e do snapshot (mesma técnica do `lighthouserc.cjs`), sem URL fixa:
- hub `/<slug>`
- concurso mais recente `/<slug>/concurso/<last>`
- histórico p.1 `/<slug>/historico`
- conferidor `/<slug>/conferir`
- home `/`

| Rodada | Cenário | Carga | Duração | Aceite (docs/18 §2.7) |
|---|---|---|---|---|
| L0 | aquecimento: 1 GET por URL (gera o ISR) | — | ~10 s | todas 200 |
| L1 | home, hub, concurso e histórico p.1 (ISR quente) | 50 → 200 → 500 conexões | 60 s por degrau | p95 < 200 ms, 0 erros, RSS estável |
| L2 | o mesmo mix, alvo de pico "Mega da Virada sem CDN" | **1.000 rps** fixos (`--overallRate`) | 5 min | p95 < 500 ms, erros < 0,1 % |
| L3 | conferidor (dinâmico, nonce) | 20 → 50 → 100 → 150 rps | 60 s por degrau | p95 < 400 ms até 100 rps; registrar o **rps máximo com p95 < 1 s** |
| L4 | tempestade de revalidação: L1 a 200 conexões atravessando a expiração do `revalidate` (60 s) | 200 conexões | 150 s | sem pico de erro; **1 regeneração por rota** no log |
| L5 | mistura realista: 70 % hub/concurso, 20 % conferidor, 10 % histórico | 1.000 rps | 5 min | p95 < 500 ms, erros < 0,1 %; memória < 2 GB |

Entre as rodadas há 30 s de repouso, e a coleta de `docker stats` é contínua. Duração total estimada: **~35–45 min**, mais ~5 min de build da imagem.

## 4. Critérios de decisão

**Se a L3 ficar abaixo de ~150 rps com p95 < 1 s**, há três opções, nesta ordem:
1. Enxugar o SSR do conferidor (payload mínimo do concurso).
2. Duas réplicas do container web (o ISR é por réplica e ambas leem o mesmo volume).
3. Rate limit de borda (docs/21 R1).

A escolha vai ao manager com os números.

**Memória:** se o RSS passar de ~1,5 GB na L2/L5, ajustar `NODE_OPTIONS=--max-old-space-size` e o limite do container (docs/18 §2.7).

## 5. Precisa de `.gate.lock`?

**Sim, para tudo o que roda:**
- build da imagem Docker;
- container de pé;
- carga.

O lock é um só, do início ao fim (~50 min). Ninguém mais roda build, Playwright ou servidor nesse intervalo, porque CPU compartilhada distorce os números. Ao fim:
- o container sai (`docker rm -f`);
- o volume temporário de `.next/cache` é apagado;
- o lock é liberado.

**Não** precisa de rede externa: sem GET à CAIXA, sem CDN.

## 6. Precisa de VPS?

- **Para esta rodada: não.** Tudo roda local.
- **Para validar de verdade: sim, depois.** Repetir L2, L3 e L5 **na VPS arm64**, com o gerador **fora da VPS** e de preferência atrás da CDN, para medir também a camada de cache (docs/21). Isso depende de:
  - deploy e Coolify, fora de escopo hoje;
  - P1 (acesso da VPS à CAIXA), só para o daemon, não para a carga;
  - autorização do usuário para gerar carga contra a própria VPS. A carga **nunca** vai contra servidor de terceiros.

## 7. Resultados (execução única, 2026-12-09, HEAD 5e812e3)

**Status: EXECUTADO** (autorizado pelo dono; sem repetições).

**Desvio do plano.** O daemon do Docker estava parado. Em vez de subir o Docker Desktop, a carga rodou no **mesmo artefato de runtime da imagem**:

- `node .next/standalone/server.js`, do build padrão;
- `NODE_ENV=production`, `NODE_OPTIONS=--max-old-space-size=1536`;
- **afinidade de CPU nos núcleos 0–1** (2 núcleos, emulando 2 OCPU);
- gerador `autocannon@8.0.0` (instalado fora do repositório) nos núcleos 4–11.

**Dados e rede:**

- Dados: `DATA_DIR=.data-e2e` (somente leitura).
- `.data/` não foi tocado.
- Sem daemon de ingestão, então **zero GET à CAIXA**.
- O L0 aqueceu 17 URLs, todas com 200.

**Medidas:**

- O autocannon não emite p95. A coluna **p97,5** foi usada como teto conservador do p95.
- A CPU vem do processo do servidor, onde 100 % = 1 núcleo.
- As requisições não pedem compressão (sem `Accept-Encoding`).

| Rodada | Carga | rps obtido | p50 | p90 | p97,5 | erros | CPU (núcleos) | Meta (docs/18 §2.7) | Resultado |
|---|---|---|---|---|---|---|---|---|---|
| L1 | 50 conexões, ISR (home, hubs, concursos, histórico p.1) | 263 | 182 ms | 250 ms | 305 ms | 0 | 0,86 | p95 < 200 ms, 0 erros | **FALHA** (latência) |
| L1 | 200 conexões | 290 | 670 ms | 855 ms | 1.129 ms | 0 | 0,84 | idem | **FALHA** |
| L1 | 500 conexões | 253 | 2.159 ms | 22,7 s | 32,1 s | 5.645 timeouts | 0,79 | idem | **FALHA** (saturação) |
| L2 | alvo 1.000 rps, 5 min | **396** | 257 ms | 649 ms | 869 ms | 0 | 0,86 | 1.000 rps, p95 < 500 ms, erros < 0,1 % | **FALHA** (vazão 40 % do alvo) |
| L3 | conferidor 20 rps | 20 | 114 ms | 215 ms | 274 ms | 0 | 0,28 | p95 < 400 ms | OK |
| L3 | 50 rps | 50 | 261 ms | 484 ms | 586 ms | 0 | 0,59 | p95 < 400 ms | **FALHA** (p97,5 586 ms; p90 484 ms) |
| L3 | 100 rps | **88** (teto) | 562 ms | 1.018 ms | 1.196 ms | 0 | 0,99 | p95 < 400 ms | **FALHA** |
| L3 | 150 rps | 87 (teto) | 572 ms | 1.033 ms | 1.190 ms | 0 | 0,99 | registrar o rps máximo com p95 < 1 s | **teto ≈ 50–85 rps** com p95 < 1 s |
| L4 | 200 conexões, 15 fatias de 10 s atravessando a expiração de 60 s | 401–509 | 353–473 ms | — | 630–1.000 ms | 0 | 0,87–1,01 | sem pico de erro; 1 regeneração por rota | **OK** (nenhum pico de erro ou latência na expiração; a contagem de regenerações não é observável sem log do Next) |
| L5 | mistura 70/20/10 a 1.000 rps, 5 min | **286** | 497 ms | 1.960 ms | 2.479 ms | 0 | 0,98 | 1.000 rps, p95 < 500 ms, memória < 2 GB | **FALHA** (vazão e latência); memória OK |

**Memória:** RSS do servidor de 116 MB no início, **319 MB no máximo** (na L5) e 311 MB no fim. Ficou muito abaixo do limite de ~1,5 GB, sem sinal de vazamento.

### 7.1 Gargalos

1. **Um núcleo só.** O servidor Node usa ~1 núcleo, mesmo com 2 disponíveis (CPU medida de 0,8 a 1,0 núcleo em todas as rodadas saturadas). O segundo OCPU da VPS fica ocioso com 1 processo.
2. **HTML do ISR é caro de servir na origem.**
   - Mesmo vindo do cache, cada página custa ~2–3 ms de CPU: 53–73 KB de HTML com o payload RSC embutido.
   - Teto de **~400–500 rps por núcleo** no HTML cacheado; a meta de 1.000 rps sem CDN não é atingível com 1 processo.
3. **Conferidor (SSR por request, nonce D61).** Satura em **~88 rps** por núcleo. Com p95 < 1 s, o teto prático fica entre 50 e 85 rps.
4. **Na mistura L5,** os 20 % de conferidor dominam a CPU e derrubam a vazão para 286 rps.
5. **Cliente (Lighthouse mobile, etapa L).**
   - O hub da Lotomania tem o maior TBT mobile: ~280 ms de mediana isolada, contra ~175 ms da Mega, e até 550 ms sob CPU concorrente.
   - Não é custo de servidor: vem de hidratação e layout de uma página maior (73 KB, 297 elementos contra 53 KB e 229 na Mega).
   - Fica dentro da meta (perf mobile 0,94 ≥ 0,90), mas é o primeiro candidato a enxugar.

### 7.2 Decisão recomendada (§4)

1. **CDN obrigatória para o pico (docs/21).** Com o HTML informativo cacheado na borda (s-maxage do ISR), a origem só vê as regenerações e o conferidor. É a única forma de servir o pico da Mega da Virada sem dimensionar a VPS para isso. **Elevada a DECISÃO DO DONO (2026-12-10): CDN obrigatória como condição de go-live, com 2 réplicas e repetição de L2/L3/L5 na VPS arm64 atrás da CDN — D72 em docs/00 e checklist de go-live em docs/21 §9.**
2. **Usar os 2 OCPU.** São 2 réplicas do container web, ou 2 processos atrás do proxy, lendo o mesmo volume; o ISR é por réplica. Espera-se cerca de 2× (~800–1.000 rps de HTML cacheado e ~170 rps no conferidor). Isso exige validar na VPS.
3. **Rate limit de borda no conferidor** (docs/21 R1: 60 req/min por IP) para proteger o teto de ~85 rps por núcleo.
4. **Enxugar o HTML/RSC** do hub e do concurso, começando pela Lotomania, para baixar o custo por request e o TBT mobile.
5. **Compressão na borda ou no proxy (Traefik/Cloudflare), não no Node.** Esta medição foi sem compressão; gzip no processo Node somaria CPU ao mesmo núcleo saturado.

**Pendente:** repetir L2, L3 e L5 **na VPS arm64**, com 2 réplicas e atrás da CDN (§6), quando houver deploy.

### 7.3 Verificação do rate limit (M-2, 2026-12-09, HEAD a6a4634)

Teste manual em loopback, com o build padrão e os limites **default** (sem `RATE_LIMIT_*` e sem `TRUST_PROXY`), sem carga paralela:

- **61 GETs seguidos em `/mega-sena/conferir`:** 60 × 200 e o **61º = 429**. O 429 traz:
  - a CSP da classe ferramentas **com nonce**;
  - `Retry-After: 60`;
  - `X-Frame-Options: DENY`;
  - `Cache-Control: no-store`.
- **100 GETs seguidos em `/mega-sena` (informativa):** 100 × 200, nunca 429.
- **Consequência para a carga:**
  - Com o default de produção, a L3 (conferidor a 20–150 rps a partir de um IP) agora recebe 429 a partir da 61ª requisição no minuto. É o comportamento desejado na borda e na origem (docs/21 R1).
  - Para medir capacidade, o runner de teste usa `RATE_LIMIT_*_PER_MINUTE=100000` (Playwright e LHCI, commit deedf39). O default de produção (60/min) não muda.
  - Os números de §7 foram medidos antes do limitador (HEAD 5e812e3).
