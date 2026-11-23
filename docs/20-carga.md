# 20 — Teste de carga (etapa J): plano

> Responsável: **adm-eng** · 2026-11-23 · Fase 04, etapa J (docs/18 §2.7, §4).
> **Status: PLANEJADO, NÃO EXECUTADO.** Roda **depois** da etapa H (redução de JS) e do gate, com `.gate.lock`. Os resultados reais entram neste arquivo (§7) quando executado.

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

## 7. Resultados

_(preencher na execução: data, commit, tabela por rodada com rps, p50/p95/p99, erros, CPU e RSS máximos, regenerações na L4, e decisão do §4)_
