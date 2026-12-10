# Portal de Loterias CAIXA

Portal de resultados e conferência das Loterias CAIXA. Os **conferidores de aposta rodam 100% no navegador** — nenhuma aposta é enviada ao servidor, armazenada em localStorage ou transmitida por rede. Os resultados são coletados automaticamente das fontes oficiais e servidos como páginas estáticas (ISR) para leitura rápida e indexação.

**Modalidades habilitadas:** Mega-Sena, Quina, Lotofácil, Lotomania.

**Sem vínculo oficial com a CAIXA.** Os resultados provêm de fontes oficiais documentadas em `docs/01` (hosts `loterias.caixa.gov.br`, `servicebus2.caixa.gov.br`, `servicebus3.caixa.gov.br` e espelhos comunitários). Atribuição discreta "Fonte: Loterias CAIXA"; disclaimer "resultados oficiais prevalecem sobre este site"; jogo responsável (link `caixa.gov.br/jogo-responsavel`); proibido ao <18 anos (docs/01 §6). **Sem anúncios ativos** (D66: cotas preparadas mas desligadas; ativação futura depende de decisão do dono, P-CSP e auditor-seg).

**Status:** o projeto **AINDA NÃO foi publicado**. A homologação e o go-live dependem de decisão do dono e do checklist `docs/21 §9` / `docs/32` (CDN obrigatória — D72).

## Índice

1. [Stack](#stack)
2. [Arquitetura](#arquitetura)
3. [Estrutura do repositório](#estrutura-do-repositório)
4. [Como rodar local](#como-rodar-local)
5. [Variáveis de ambiente](#variáveis-de-ambiente)
6. [Docker e deploy](#docker-e-deploy)
7. [Segurança e privacidade](#segurança-e-privacidade)
8. [Desempenho e CDN](#desempenho-e-cdn)
9. [Status das fases](#status-das-fases)
10. [Documentação](#documentação)
11. [Decisões principais](#decisões-principais)
12. [Contribuição e convenções](#contribuição-e-convenções)

## Stack

| Tecnologia           | Versão         | Papel                                                 |
| -------------------- | -------------- | ----------------------------------------------------- |
| Next.js              | 16.4.6         | Framework (App Router, ISR, standalone)               |
| React                | 19.3.1         | UI                                                    |
| TypeScript           | 6.0.3          | Tipagem estrita                                       |
| Tailwind CSS         | 4.3.5          | Estilização                                           |
| Zod                  | 4.6.7          | Validação de dados (payload CAIXA, status, editorial) |
| Vitest               | 5.1.0          | Testes unitários (+ fast-check para propriedade)      |
| Playwright           | 1.65.0         | E2E (sentinela de aposta, a11y, SEO, homologação)     |
| Lighthouse CI        | 0.16.1         | Performance/SEO/a11y (desktop + mobile)               |
| @axe-core/playwright | 4.14.0         | Acessibilidade automatizada                           |
| ESLint               | 9.39.5         | Lint (boundaries, D21, D26)                           |
| Prettier             | 3.10.1         | Formatação                                            |
| Node.js              | ≥ 22.13.0 < 23 | Runtime (engines)                                     |

> **Atenção:** a versão do Next.js usada tem mudanças em relação a versões anteriores. Leia `node_modules/next/dist/docs/` antes de modificar código relacionado ao framework (ver `AGENTS.md`).

## Arquitetura

```
CAIXA (servicebus2/3 + espelhos)  ←  ingest-worker (CLI, sem endpoint HTTP)
        ↓ escreve
    DATA_DIR/<lottery>/draws.json + meta.json (volume D23)
        ↓ lê
    DrawService (server-only)  →  rotas informativas (ISR 60/600/3600)
        ↓                          →  API /api/resultados/[mod]/[n] (por estado)
    Conferidor (ferramentas)      →  CSP com nonce, no-store, SSR por request
```

- **Atualização automática (docs/17):** um worker (`ingest daemon` ou `tick --all`) consulta a CAIXA na janela do sorteio (calendário dinâmico via `nextDrawDate`), com retry/backoff exponencial e parada global em anti-bot (D69). Sem endpoint HTTP de ingestão (D22).
- **ISR:** páginas informativas com `revalidate` por tempo (60s home/hub/hist p.1, 600s concurso, 3600s resto). Sem invalidação por endpoint (D56).
- **Conferidor:** root layout `(ferramentas)` isolado — CSP com nonce por resposta, `strict-dynamic`, `no-store`, zero scripts de terceiros (D21).
- **Último resultado válido preservado:** em falha da fonte, o site serve o último snapshot válido explicitamente datado (D10); snapshot corrompido não é publicado (fail-closed, D23).

Ver `docs/00` (arquitetura), `docs/06` (repositório/Docker), `docs/09` (contratos de dados) e `docs/17` (atualização automática).

## Estrutura do repositório

```
src/
  app/                  Rotas (informativo + ferramentas + api)
    (informativo)/      Home, hub, concurso, histórico, editoriais, institucionais
    (ferramentas)/      /conferir e /<loteria>/conferir (isolamento D21)
    api/                /api/resultados, /api/health
  lotteries/            Regras, adapters, schemas, editorial por modalidade
  data/                 DrawService, repository (lock, snapshot), ingest (tick, run), sources
  components/           Componentes UI (lottery, confere, volante, ads inativos, layout)
  lib/                  SEO, segurança (headers, rate limit), UI helpers
scripts/                CLI de ingestão (ingest.ts), capturas, bundle-report, audit-gate, ops
tests/                  unit/, e2e/, ops/ (config de container), support/
deploy/                 docker-compose.reference.yml
docs/                   33 documentos técnicos (docs/00 a docs/32)
public/                 Assets estáticos
```

## Como rodar local

```bash
npm ci                    # instala dependências (lockfile versionado, --ignore-scripts)
npm run dev               # servidor de desenvolvimento (Next)
```

Comandos de qualidade:

```bash
npm run lint              # ESLint (0 warnings, boundaries D21/D26)
npm run typecheck         # tsc --noEmit (0 erros)
npm run format:check      # Prettier
npm test                  # Vitest (suíte completa)
npm run test:coverage     # Cobertura V8 (src/lotteries/**)
npm run audit:gate        # Gate de auditoria de dependências (D25)
```

Build e CLI:

```bash
npm run build             # next build (standalone)
npm run build:cli         # tsc -p tsconfig.cli.json (CLI de ingestão, CJS)
npm run ingest:tick       # CLI: tick --all (uma passada, todas as habilitadas)
npm run ingest:daemon     # CLI: daemon (laço de longa duração)
```

> **IMPORTANTE — nunca toque em `.data/`** (o volume de dados de produção). Para testes locais, use `DATA_DIR=.data-e2e` (gerado pelos testes E2E). A variável `SITE_URL` é **obrigatória em produção** (D62 — o servidor recusa subir sem ela).
>
> Em ambiente multiagente: `build`, `Playwright` e `LHCI` exigem o arquivo `.gate.lock` na raiz (protocolo docs/06 §3).

Playwright e LHCI:

```bash
npm run test:e2e          # Playwright (sentinela, a11y, SEO, anúncios)
npm run test:lighthouse   # LHCI desktop (requer build + .gate.lock)
npm run test:lighthouse:mobile  # LHCI mobile
```

## Variáveis de ambiente

Confira `.env.example` (chaves SEM valores). **Segredos só no cofre do deploy** — nunca em Git, na imagem ou em `NEXT_PUBLIC_*`.

| Variável                                   | O que faz                                                                                                            | Default                     |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| `SITE_URL`                                 | URL canônica https:// (D62: obrigatória em produção)                                                                 | — (vazio = relativo em dev) |
| `DATA_DIR`                                 | Volume de dados (snapshots + status)                                                                                 | `/app/data` na imagem       |
| `TZ`                                       | Fuso (America/Sao_Paulo)                                                                                             | da imagem                   |
| `TRUST_PROXY`                              | `1` = confia em `x-forwarded-for` (IP real) — só com borda que sobrescreve o header                                  | `0` (balde anônimo)         |
| `RATE_LIMIT_API_PER_MINUTE`                | Rate limit da API (60 = padrão conservador)                                                                          | 60                          |
| `RATE_LIMIT_CONFERIR_PER_MINUTE`           | Rate limit do conferidor                                                                                             | 60                          |
| `SITE_ENV`                                 | Vazio = produção; `staging` = noindex/robots Disallow/sitemap 404 (E2, homologação). **NUNCA em staging no go-live** | vazio                       |
| `GIT_SHA` / `BUILD_DATE`                   | Release visível no `/api/health` (não é segredo)                                                                     | da imagem                   |
| `ADS_DEBUG_LAYOUT` + `ADS_DEBUG_E2E_BUILD` | **SÓ teste E2E** (as duas juntas ativam o preview de layout; deploy nunca define)                                    | ausentes                    |
| `BACKUP_TARGET` / `BACKUP_ENCRYPTION_KEY`  | Backup externo (docs/25) — credenciais no cofre                                                                      | —                           |

## Docker e deploy

- **Dockerfile:** multi-stage (deps → build → runner), base alpine fixada por digest, usuário `node`, `HEALTHCHECK /api/health`, `output: standalone`. Multi-arch amd64+arm64 (D68).
- **Compose de referência:** `deploy/docker-compose.reference.yml` — 2 serviços (app + ingest-worker), MESMO volume `app-data`, sem porta publicada, rede dedicada `portal-internal`, `read_only` rootfs, `cap_drop: ALL`, `no-new-privileges`, limites de recursos, logging rotativo (executa uma imagem pronta via `APP_IMAGE`).
- **Compose de build (Coolify):** `deploy/docker-compose.coolify.yml` — para o build pack **Docker Compose** do Coolify: constrói a imagem a partir do Dockerfile (`build:` só no `app`; a mesma `image:` nomeada nos 2 serviços). Uso em `docs/29 §4c`.
- **Release:** `GIT_SHA` + `BUILD_DATE` via build-args → labels OCI → ENV → visível no `/api/health`.
- **Homologação:** `SITE_ENV=staging` (noindex, robots Disallow, sitemap 404 — docs/21 §10). **Nunca em staging no go-live.**

**Manuais para o dono (executar manualmente — nada automatizado):**

| Manual    | Conteúdo                                                                         |
| --------- | -------------------------------------------------------------------------------- |
| `docs/29` | Deploy no Coolify passo a passo (2 serviços, rollback, checklist de aceite)      |
| `docs/30` | Cloudflare/homologação/firewall (Quick Tunnel, NSG Oracle, iptables DOCKER-USER) |
| `docs/31` | P1 (alcance VPS→CAIXA) + Google Search Console                                   |
| `docs/32` | Checklist de lançamento (Fase 05, onda 2)                                        |
| `docs/25` | Backup e recuperação (backup.sh, restore.sh, RPO/RTO)                            |
| `docs/24` | Monitoramento leve (monitor.sh, crontab, UptimeRobot)                            |
| `docs/26` | Portabilidade (instalar/migrar sem depender da Oracle)                           |
| `docs/27` | Custos (limites free, faturáveis a evitar)                                       |

> **O projeto AINDA NÃO foi publicado** — homologação e go-live dependem de decisão do dono (D72: CDN obrigatória + 2 réplicas + carga repetida na VPS arm64 atrás da CDN).

## Segurança e privacidade

- **Apostas 100% no navegador** (P1): nenhum fetch com aposta, nenhum storage, nenhum log — testado por sentinela E2E (`tests/e2e/sentinela-aposta.spec.ts`).
- **CSP por classe de rota** (D21): informativa com `'unsafe-inline'` aceito (ISR), ferramentas com nonce por resposta + `strict-dynamic` + `no-store`.
- **Rate limit na origem** (M-2): janela fixa, 60 req/min por IP para `/api/` e conferidor, 429 com `Retry-After` e headers da classe; `TRUST_PROXY=1` só atrás de borda confiável; overflow com teto de memória real (`MAX_ENTRIES`).
- **Audit gate** (D25): `npm run audit:gate` bloqueante para high/critical; produção com 0 vulnerabilidades.
- **Auditorias:** docs/04 (linha de base), docs/08 (C0), docs/13 (contínuo: V2, M, reauditorias). Auditoria final E8 pendente de homologação.
- **Sem telemetria/analytics.** Sem AdSense ativo (D66).

## Desempenho e CDN

- **Metas** (docs/18 §2.7): LCP ≤ 2,5 s p75 mobile; INP ≤ 200 ms; CLS ≤ 0,1; TTFB ISR ≤ 200 ms p95; conferidor ≤ 400 ms.
- **Resultados** (docs/20 §7, execução única de 2026-12-09, 1 núcleo): HTML cacheado satura em ~260-400 rps (L1/L2/L5 **FALHAM**); conferidor ~88 rps/núcleo. **Sem CDN as metas não são atendidas.**
- **CDN obrigatória** (D72): go-live exige Cloudflare + 2 réplicas + L2/L3/L5 repetidos na VPS arm64 atrás da CDN. Checklist em docs/21 §9.
- **Cache:** docs/23 (matriz por tipo: ISR, no-store ferramentas, API por estado, `_next/static` immutable).
- **Orçamento de bundle** (D67): informativo 140 KB (código próprio 12), institucional 135/6, conferidor 160/30 — `npm run bundle:report` no CI barra regressões.
- **k6:** docs/28 (testes de carga com perfis reais, `BASE_URL` obrigatória).

## Status das fases

| Fase | Escopo                                                                                  | Status                                                                            |
| ---- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| 01   | Planejamento técnico (docs/00-05, docs/08)                                              | Concluída                                                                         |
| 02   | MVP Mega-Sena: dados, páginas, conferidor individual (docs/09, 10, 16)                  | Concluída                                                                         |
| 03   | Expansão de modalidades: Lotofácil, Quina, Lotomania (docs/14, 15)                      | Concluída                                                                         |
| 04   | SEO, performance, editorial, anúncios inativos, carga (docs/18-20)                      | Concluída (aceite N pendente de homologação)                                      |
| 05   | Prontidão: container, cache, monitoramento, backup, portabilidade, manuais (docs/22-32) | **Em andamento** (E0/E1/E4/E6/E9/E10-E11 entregues; E7b/E8/homologação pendentes) |

## Documentação

| Arquivo | Conteúdo                                                                    |
| ------- | --------------------------------------------------------------------------- |
| docs/00 | Arquitetura e stack; decisões D1–D72                                        |
| docs/01 | Fontes de dados (hosts oficiais, agenda, link-sharing)                      |
| docs/02 | Arquitetura de informação, UX, UI e fluxos                                  |
| docs/03 | Plano do front-end (op-front)                                               |
| docs/04 | Segurança e privacidade (linha de base)                                     |
| docs/05 | Roadmap e MVP                                                               |
| docs/06 | Estrutura do repositório, Docker e Coolify                                  |
| docs/07 | Regras das modalidades e interface de conferência (+ §15 registro V1)       |
| docs/08 | Primeira revisão formal de segurança (C0)                                   |
| docs/09 | Fase 02: contratos de dados e lógica (Mega-Sena)                            |
| docs/10 | Fase 02: contratos de UI (MVP Mega-Sena)                                    |
| docs/11 | Redesign do volante (multi-modalidades)                                     |
| docs/12 | Contrato das modalidades além da Mega-Sena                                  |
| docs/13 | Auditoria breve de segurança (delta docs/08; contínua: V2, M, reauditorias) |
| docs/14 | Fase 03: plano de expansão para todas as modalidades                        |
| docs/15 | Fase 03: UX/UI dos novos volantes                                           |
| docs/16 | Relatório consolidado da Fase 02                                            |
| docs/17 | Atualização automática de resultados (worker, calendário, retry)            |
| docs/18 | Fase 04: plano técnico (SEO, performance, qualidade)                        |
| docs/19 | Fase 04: UX/acessibilidade, editorial, preparação publicitária              |
| docs/20 | Teste de carga (etapa J) — resultados da execução                           |
| docs/21 | CDN/Cloudflare: cache, bypass, rate limit, WAF (+ §9 checklist D72)         |
| docs/22 | Validação de prontidão (E0)                                                 |
| docs/23 | Cache: matriz por tipo de resposta                                          |
| docs/24 | Monitoramento leve (E6)                                                     |
| docs/25 | Backup e recuperação (E9)                                                   |
| docs/26 | Portabilidade (E10/E11)                                                     |
| docs/27 | Custos da stack (E11)                                                       |
| docs/28 | Teste de carga com k6 (E7a)                                                 |
| docs/29 | Deploy no Coolify: manual do dono (M2)                                      |
| docs/30 | Cloudflare/homologação/firewall (M2)                                        |
| docs/31 | P1 + Google Search Console (M2)                                             |
| docs/32 | Checklist de lançamento (onda 2)                                            |

## Decisões principais (docs/00 §11)

| ID  | Tema (uma linha)                                                              |
| --- | ----------------------------------------------------------------------------- |
| D21 | Dois root layouts (informativo/ferramentas); conferidor isolado com CSP nonce |
| D22 | Ingestão exclusivamente por CLI — sem endpoint HTTP (D22/26)                  |
| D61 | HTML de ferramentas nunca cacheado; invalidação por tempo, sem purge          |
| D62 | `SITE_URL` https obrigatória em produção; URLs absolutas nunca do Host        |
| D64 | Todo fato editorial passa por V1/V2 antes de publicar                         |
| D66 | Cotas de anúncios preparadas mas desligadas (null no servidor)                |
| D67 | Orçamento de bundle revisado (140/135/160 KB gzip; código próprio 12/6/30)    |
| D69 | Parada global da execução ao primeiro anti-bot (403/captcha)                  |
| D72 | CDN Cloudflare obrigatória como condição de go-live                           |

## Contribuição e convenções

- **Commits em português**, estilo `tipo(escopo): descrição` (ver `git log`).
- **Um commit por caminho/tema** — nunca misture escopos.
- **Sem push sem autorização** do manager/dono.
- **Testes obrigatórios** antes de qualquer entrega: `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`.
- **Nada de dados fictícios**: fixtures reais, nunca inventar resultado, rateio, data ou fato sem fonte confirmada (docs/00 P2).
- **Nada de anúncios/telemetria/analytics** sem aprovação do dono (D66, docs/19).
- **Regras de docs:** toda decisão nova vai para `docs/00` §11 (numeração sequencial); toda correção de auditoria vai para `docs/13`.
- **Nunca tocar em `.data/`** (volume de produção); testes usam `DATA_DIR=.data-e2e`.
- **Codificação UTF-8 sem BOM** (nunca usar `Set-Content`/`Out-File`/`>` do PowerShell 5.1).
- **Validar executáveis:** antes de commitar, rode `npm run typecheck` e `npm run lint` (e os comandos seguros do README).
