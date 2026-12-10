# 22 — Validação de prontidão (Fase 05, E0)

> Responsável: **op-logica** · 2026-12-10 · HEAD base `753df41` (Fase 04 fechada; Fase 05 onda 1).
> Matriz de validação COM EVIDÊNCIAS (comando/arquivo/commit/resultado). Regra da última coluna: **qualquer CRÍTICO bloqueia o lançamento**; PARCIAL exige o item do checklist de go-live (`docs/21 §9`) correspondente.
> Evidências "HOMOLOGAÇÃO" só podem ser provadas no ambiente de publicação (VPS + CDN): não são executáveis nesta máquina (docs/18 §2.7, docs/21 §9).

## 1. Modalidades (`listEnabled()`: Mega-Sena, Lotofácil, Quina, Lotomania)

| Verificação | Evidência (comando/arquivo/commit) | Resultado | Severidade |
|---|---|---|---|
| Regras e conferência (oráculo) | `npx vitest run src/lotteries` (check.ts analítico vs `expandBet`, docs/07 §14 T1–T28; `src/lotteries/**/__tests__/`) | OK — parte dos 1028 testes (§4) | — |
| Fixtures oficiais reais por modalidade | `tests/fixtures/<id>/*.caixa.json` + `.meta.json` versionadas (megasena 3084, quina 7164, lotofacil 3826, lotomania 2997/2990 — conferir com `git ls-files tests/fixtures`); as janelas de backfill operacional (2951–3000 da Lotomania) pertencem ao **volume de dados do manager** (`.data/`, fora do repo), citadas em §2 como relato | OK (somente as versionadas; backfill operacional = relato separado, docs/13 "Fase 05 - onda 1") | — |
| Varredura de consistência (adapt + assertConsistency em TODAS as fixtures habilitadas) | `src/lotteries/core/__tests__/fixtures-sweep.test.ts` (D71) | OK — 4/4 modalidades passam | — |
| Casos oficiais do docs/07 §14 | `npx vitest run src/lotteries` — T1–T28 (docs/07 §14, corrigidos na §12) | OK | — |
| Rateio e prêmios do payload real (D20: nunca calcular por percentual) | testes de adapter por modalidade (ex.: `lotomania/__tests__/adapter.test.ts` — 2997/2990/2999-3000) | OK | — |
| Escalada: **bloqueante se qualquer modalidade habilitada tiver regra inconsistente** | varredura acima | **nenhum CRITICO** | — |

## 2. Atualização automática (docs/17; tick/daemon; A1–A6)

| Verificação | Evidência | Resultado | Severidade |
|---|---|---|---|
| CLI compila e roda (A1) | `npx tsc -p tsconfig.cli.json --noEmit` = 0 erros; `tests/unit/cli-packaged.test.ts` + `tests/unit/cli-tick.test.ts` executam o JS compilado | OK | — |
| Planejador puro (A3, D53/D54) | `src/data/__tests__/schedule.test.ts` (31 testes, relógio/RNG injetados) | OK | — |
| Status por modalidade (A4, D55) | `src/data/__tests__/status.test.ts` + `DrawService.getStatus` + `/api/health` (memo 5 s) | OK | — |
| tick/daemon + fila global + D69 (parada anti-bot) + teto N=50 (D70) + persistência incremental (D71) | `tests/unit/tick.test.ts` (17), `src/data/__tests__/net.test.ts` (10) | OK | — |
| **Backfill real executado pelo manager** (D36 liberado; janelas de 49-50) | `docs/00 D71`; manager: "Lotomania 2951-3000, 50 completos, verify.ok nas 4 modalidades, 0 lacunas" (após a correção 2990) | OK (comprovado em 2026-12-09) | — |
| Limitação conhecida | docs/17 §6.1: janela do backfill deve ser adjacente/contida (guarda `backfill.janela_nao_adjacente`, exit 64) | registrado (não bloqueia; solução proposta em backlog) | BAIXA |
| Agendador ativo em produção (daemon ou Scheduled Task) | docs/17 §6; `deploy/docker-compose.reference.yml` (E1) | **HOMOLOGAÇÃO** (provar o 2º serviço rodando e `status.json` atualizando) | MÉDIA se ausente |
| Dados reais frescos em produção (`/api/health` ≠ `unknown`) | `GET /api/health` no alvo | **HOMOLOGAÇÃO** | MÉDIA |

## 3. Fidelidade vs. fontes oficiais (V1/V2)

| Verificação | Evidência | Resultado | Severidade |
|---|---|---|---|
| Fatos verificados com registro por fato (V1) | `docs/07 §15` (factId, sourceUrl, data, trecho) — copy cita `factId` (D64); validador Zod rejeita fato inexistente | OK | — |
| Amostragem V2 (auditor-seg) | `docs/13` (seções V2): 5 GETs oficiais na época retornaram 200; V2-M1/V2-M2 **FECHADOS**; fidelidade editorial "OK na amostra V2 e no código" (auditoria M) | OK (sem GET novo nesta rodada) | — |
| Recapture confirmatória das fontes | **NÃO executada nesta rodada** (nenhum GET autorizado na Fase 05). Se o manager julgar necessário, os URLs são os do docs/01 §7 (mesmos das V1: páginas oficiais das modalidades) — **pedir autorização antes** | BLOQUEADO por autorização (não é bloqueante: V2 fechou sem divergência) | — |
| Lista dos 80 times do coração (F7) | **BLOQUEADO**: página de downloads da CAIXA responde **302 → ela mesma** (parede de sessão/anti-bot; 2 GETs, docs da F7). Sem lista, Timemania com `extra.id = 0` (D50) e conferência por time bloqueada — por isso a Timemania segue `enabled: false` (D34) e NÃO está em `listEnabled()` | BLOQUEADO (não bloqueia o lançamento: modalidade fora do escopo habilitado) | BAIXA |
| Payload parcial em noite de sorteio (F8) | **BLOQUEADO**: requer captura ao vivo entre 20h-21h30 BRT (nunca autorizada/executada) | BLOQUEADO (não bloqueia: heurística `parcial` é fail-closed e rejeita formato desconhecido) | BAIXA |
| Preço Super Sete / Federal, rateios em % não conferidos, dias/horários de sorteio (X2) | docs/18 §8.3: **fora das páginas** até V1 confirmar | BLOQUEADO (não publicável; não bloqueia) | — |
| Escalada: **CRITICO se resultado exibido divergir da fonte oficial** | validação resultados × oficial feita pelo manager no fechamento da Fase 04 (gate Etapa 0) | **nenhum CRITICO conhecido** | — |

## 4. Conferidores

| Verificação | Evidência | Resultado | Severidade |
|---|---|---|---|
| Conferência individual e múltipla (analítica, D14) | `npx vitest run src/lotteries` (check/combinatorics/oráculo) | OK | — |
| Casos limite de aposta (T5, T8, T26-T28, Mega 6-20 dezenas etc.) | docs/07 §14 corrigidos; testes de regras por modalidade | OK | — |
| Privacidade da aposta (nunca sai do navegador) | sentinela E2E `tests/e2e/sentinela-aposta.spec.ts` (`/conferir` e `/[loteria]/conferir` para as 4 habilitadas; rede/URL/console/storage) — rodar com Playwright (`.gate.lock`, DATA_DIR=.data-e2e) | OK na última execução da fase (reexecutar no gate final) | — |
| Aposta-espelho Lotomania (D48) | `getMirrorForClient` + regras (testes em `lotomania/__tests__/rules.test.ts`) | OK | — |
| Timemania bloqueada sem lista (D50: `extra.id === 0` → RangeError) | testes de rules da Timemania | OK (modalidade desabilitada) | — |

## 5. SEO / responsivo / a11y

| Verificação | Evidência | Resultado | Severidade |
|---|---|---|---|
| Metadata/JSON-LD por rota (B) | `src/lib/seo/**` (31 testes; tabelas por `listEnabled()`; escape `<>&`/U+2028/2029; D59/D63) | OK | — |
| Sitemap particionado, robots, canonical (C/A) | `src/app/__tests__/sitemap.test.ts`, `robots.test.ts` (D58/D35/D62) | OK | — |
| a11y (axe; alvos ≥ 44px, MV2-01..04) | specs E2E de acessibilidade + `docs/19` §MV2 (correções commitadas); rodar no gate final | OK (última execução) | — |
| Lighthouse (perf/a11y/SEO) | docs/20 §7.1: perf mobile **0,94** ≥ 0,90 (hub Lotomania = maior TBT ~280 ms, backlog item 4 do checklist docs/21 §9); SEO = 1 / a11y = 1 nas indexáveis (X3) — **rodar LHCI no alvo** | PARCIAL: provado local; **HOMOLOGAÇÃO** atrás da CDN | MÉDIA |
| Responsivo (mobile 360/375/768, paisagem) | docs/19 MV2-01..04 implementadas (commits M1-M3, 370e73a/8530b3f/4fca163); E2E visual | OK | — |

## 6. Testes (rodados AGORA, HEAD `753df41`, 2026-12-10)

| Verificação | Comando | Resultado real |
|---|---|---|
| Suíte completa | `npx vitest run --testTimeout=30000` | **1028/1028 passando em 80 arquivos** (exit 0) |
| Tipos | `npm run typecheck` (`tsc --noEmit`) | **0 erros** |
| Estilo | `npm run format:check` + `npm run lint` | OK / OK |
| CLI compilada | `npx tsc -p tsconfig.cli.json --noEmit` | 0 erros (e smoke embutido no Dockerfile) |

## 7. Vulnerabilidades (rodado AGORA)

| Verificação | Comando | Resultado real | Severidade |
|---|---|---|---|
| Gate D25 (alto/crítico bloqueante) | `npm run audit:gate` | **OK** ("nenhum alto/crítico fora das exceções dev-only vigentes"; overrides `cross-spawn` 7.1.2 / `ws` 8.23.2, allowlist VAZIA) | — |
| Produção | `npm audit --omit=dev --audit-level=moderate` | **0 vulnerabilidades** | — |
| Dev moderados restantes | `npm audit` | 4 moderados + 1 low (glob/rimraf/chrome-launcher via @lhci e minimatch via typescript-estree) — não bloqueiam o gate (D25: só high/critical); a "correção" sugerida seria downgrade major do @lhci | BAIXA |

## 8. Container / deploy (E1, desta onda)

| Verificação | Evidência | Resultado | Severidade |
|---|---|---|---|
| Configuração da imagem/compose validada por teste | `tests/ops/container-config.test.ts` (E1: usuário não-root, HEALTHCHECK, sem ARG de segredo, limites de recursos, read_only/tmpfs, cap_drop) | OK | — |
| Build multi-arch (D68) e LHCI/Playwright no alvo | adm-eng (revisão/build pós-E1); **HOMOLOGAÇÃO** | MÉDIA |

## 9. Itens SOMENTE HOMOLOGAÇÃO (resumo — docs/21 §9)

1. Headers finais na borda: HSTS, cache/bypass (D61), Host/SITE_URL (D62), CSP intacta (auditoria M "PARCIAL no deploy").
2. Carga: repetir L2/L3/L5 atrás da CDN com 2 réplicas (D72) vs metas docs/18 §2.7.
3. Rate limit efetivo na borda + origem (429 na 61ª por IP) — verificado localmente no estático (docs/20 §7.3), HTTP dinâmico no alvo.
4. Backup/restore real do volume (docs/25) e monitoramento (docs/24) ativos.
5. Certificado válido (Let's Encrypt/Certificado de origem) e origem fechada às faixas da CDN (docs/21 §1).

## 10. Veredito (revisado em 2026-12-10, pós-auditoria preliminar docs/13 "Fase 05 - onda 1")

**Nenhum item CRITICO aberto nesta matriz** (regra: CRITICO bloqueia lançamento). Bloqueios reais restantes são do checklist de go-live (docs/21 §9/D72): CDN + réplicas + carga repetida, borda provada e gate de dono. Itens BLOQUEADO desta matriz são de escopo não-habilitado (F7/F8/Timemania) ou dependem de autorização de GET — nenhum impede o lançamento das 4 modalidades habilitadas.

**Riscos novos dos scripts E6/E9 (commitados após a versão inicial desta matriz):** os ALTO/MÉDIO da auditoria preliminar (`restore.sh` fail-open, symlink no tar, webhook em argv, permissões/lock do backup, JSON inseguro do monitor) passaram por **duas rodadas de correção** nesta onda (commits `30660a1` e `30660a1`+ / `707b14a`+):

- **Rodada 1 (`30660a1`):** restore fail-closed (checksum obrigatório, tar só com entradas regulares, sha256 do manifesto obrigatório, verify obrigatório); backup com permissões 0700/0600 e pausa falha abortando; monitor com URL fora do argv e corpo serializado.
- **Rodada 2 (`30660a1`+/`707b14a`+):** monitor com PAYLOAD_FILE 0600, payload não-vazio antes do POST, URL escapada na config do curl; backup exigindo as 4 modalidades habilitadas (sincronizado com restore.sh) e fail-closed sem par/hash (nunca publica tar); chmod falho aborta.

Os testes dos scripts foram executados nesta onda (rodada 1: 10 casos; rodada 2: 7 casos, ambos em `.tmpdebug`) e **documentados nos commits** — mas a **revalidação independente do auditor-seg NÃO aconteceu** (reauditoria `ffe200d` apontou residuais; reauditoria `499525e` apontou os 4 itens corrigidos nesta rodada). **A liberação de E6/E9/E0 depende da CONFERÊNCIA do auditor-seg** — não está liberada ainda. Os riscos de **homologação** (borda, carga, rate limit dinâmico) continuam em docs/21 §9.

## 11. Validação Docker local (Fase 05 passo 2, adm-eng, 2026-12-10)

Docker Desktop 4.88.1 (engine 29.7.2), máquina de desenvolvimento (12 CPUs). Tudo com prefixo `p05-`, porta só em `127.0.0.1:38080`, volume novo `p05-data` com **cópia** de `.data-e2e` (nunca `.data/`). Containers, redes e volumes do dono (n8n, backend, PostgreSQL) não foram tocados: baseline de `docker ps -a`/`network ls`/`volume ls` igual antes e depois. Tudo o que foi criado foi removido no fim.

| # | Prova | Comando (resumo) | Resultado |
|---|---|---|---|
| 1 | Build multi-arch | `docker buildx build --builder p05-builder --platform linux/amd64,linux/arm64 --build-arg SITE_URL=https://homologacao.invalid --build-arg GIT_SHA=… --build-arg BUILD_DATE=…` | **OK** em 729 s (arm64 por QEMU; guarda da CLI exit 64 nas 2 arquiteturas). Imagem: **357 MB** em disco / **~89 MB** comprimida (amd64 e arm64). `node` arm64 roda (`process.arch=arm64`, v22.23.5). Labels OCI com revisão e data |
| 1a | Defeito achado | o 1º build falhou: `.dockerignore` excluía `tests/`, mas o typecheck do `next build` compila `src/**/__tests__` que importam `tests/support` | corrigido (`!tests/support`, `29b9119`) |
| 2 | Subida em loopback | compose de referência adaptado (read_only, tmpfs `/tmp` e `/app/.next/cache`, cap_drop ALL, no-new-privileges, 1 CPU/1 GB, nofile 8192, json-file 10m×3) | app **healthy**; worker sobe com `network_mode: none` |
| 3 | `/api/health` | `curl 127.0.0.1:38080/api/health` | 200; `release.gitSha`/`buildDate` = build-args (o `status: degraded` é do snapshot antigo) |
| 3 | Não-root e rootfs | `docker exec p05-app id`; `touch /app/x`, `/app/.next/server/x`, `/app/data/…`, `/tmp/x`, `/app/.next/cache/x` | uid 1000 (node); rootfs e `.next/server` = *Read-only file system*; `/app/data`, `/tmp` e `.next/cache` graváveis; `/app/data` node:node 0750 |
| 3 | ENV | `env` no container | sem segredo (só SITE_URL, DATA_DIR, TZ, NODE_*, PORT, HOSTNAME, RATE_LIMIT_*, TRUST_PROXY, SITE_ENV, GIT_SHA, BUILD_DATE) |
| 3 | `docker inspect` | CapDrop/SecurityOpt/ReadonlyRootfs/NanoCpus/Memory/LogConfig/PortBindings | `[ALL]`, `no-new-privileges:true`, `true`, 1e9, 1 GiB, json-file 10m/3, só `127.0.0.1:38080` |
| 3 | ISR com read_only | `/mega-sena` e `/historico`: MISS → HIT → (65 s) STALE → HIT | regenera; **0** linhas `EROFS`/`Failed to update prerender cache`/`error` no log (D: `isrFlushToDisk=false`, docs/23 §2) |
| 3 | `SITE_ENV` | sem a env / com `SITE_ENV=staging` | sem `X-Robots-Tag` / `noindex, nofollow, noarchive` em informativo, conferidor, API e robots (`Disallow: /`) |
| 3 | Rate limit (padrão 60) | GETs seguidos em `/mega-sena/conferir` | 429 com CSP nonce, `Retry-After`, `X-Frame-Options: DENY`, `no-store`; `/mega-sena` 70×200. O 429 veio na **60ª**: sem `TRUST_PROXY` todos os clientes e as classes API+conferidor dividem o balde `anon`, e o healthcheck do container (`/api/health`) consumiu 1 — reforça a condição de go-live `TRUST_PROXY=1` com borda (docs/21 §5) |
| 3 | Worker | `pgrep -f "…ingest.js daemon"` | comando do healthcheck OK. O daemon **tentou** o catch-up (snapshot antigo): DNS `EAI_AGAIN` para os hosts da CAIXA e comunitários, **nenhum pacote saiu** (`network_mode: none`); o worker foi parado em seguida |
| 4 | k6 (`grafana/k6:2.4.0`, digest `sha256:d41bb79c…`) | recusas com `--network none` | CAIXA (`servicebus2.caixa.gov.br`, `LOTERIAS.CAIXA…:443`), caminho, credenciais, `ftp://`, BASE_URL vazia e 1000 sem flag: **todas recusadas**, sem requisição. `k6 inspect` OK nos 6 cenários |
| 4a | Defeito achado | k6 2.4.0 **não tem `URL` global**: `baseUrlObrigatoria` recusava qualquer BASE_URL | parse por regex (`29b9119`/`cf9448b`) |
| 4b | Defeito achado | `cenario-origem.js`: `setup()` dorme 61 s e o `setupTimeout` padrão é 60 s → o cenário nunca rodava | `setupTimeout: '120s'` (commit desta seção) |
| 4 | abortOnFail | conferidor contra o app com limite 60 | 429 → `http_req_failed` cruzou → **abortado** (rc 99, 23 s), resumo JSON gravado |
| 4 | Ensaio reduzido (RATE_LIMIT_*=100000 só aqui) | cache 50 e 100 VUs; recentes 50; conferidor 50 VUs/60 s; pico 100 VUs/60 s; Virada 50 VUs/30 s; origem 100 VUs/60 s | todos executam e gravam o JSON. Sanidade (NÃO é capacidade; máquina ≠ VPS, container com 1 CPU): cache-100 p50 91 / p95 205 / p99 284 ms; recentes-50 p95 207; conferidor p95 1.608 ms; origem p50 341 / p95 545 / p99 713 ms, 0 erros. Cache/recentes/conferidor/pico/Virada **abortaram pelo threshold de p95** (comportamento esperado do STOP). 0 erros HTTP em todos; container sem restart/OOM; RSS máx. ~111 MiB |

**Não provado aqui:** execução nativa em arm64 (só emulada, e só o `node`); 2 réplicas; a borda (CDN/Traefik, `TRUST_PROXY=1`); capacidade da VPS (k6 na homologação, docs/28); o worker com rede de verdade.

### 11.1 Compose de build do Coolify (`deploy/docker-compose.coolify.yml`, HEAD `7af69f5`)

Projeto `p05-coolify`, builder buildx próprio, override **fora do repo** que só torna a rede `portal-internal` `internal: true` (sem rota de saída); sem porta publicada — provas por `docker exec`. Volume do projeto semeado com cópia de `.data-e2e`.

| Prova | Resultado |
|---|---|
| `config` sem `SITE_URL` / com `https://exemplo.invalid` | recusa (`required variable SITE_URL is missing`, rc 1) / OK; as 2 `image:` = `portal-loterias:<GIT_SHA>` |
| `compose build` linux/arm64 (QEMU) e linux/amd64 | OK em 337 s e 69 s; **1 build** por plataforma (só o `app`; o worker não constrói), 1 imagem `portal-loterias:7af69f5…` (~89 MB comprimida, `user=node`) |
| `up` (`--no-build`) | ordem do `depends_on` respeitada (app inicia antes do worker); **app healthy** e **worker healthy** (pgrep) |
| `/api/health` | 200, `release.gitSha`/`buildDate` corretos |
| uid / rootfs | uid 1000 nos 2; `touch /` e `/app` = *Read-only file system*; `/tmp` (2) e `/app/.next/cache` (app) graváveis |
| Volume `app-data` compartilhado | marcador escrito pelo app lido no worker e vice-versa |
| `SITE_ENV=staging` | `X-Robots-Tag: noindex, nofollow, noarchive`; `robots.txt` `Disallow: /` |
| `docker inspect` | app 1 CPU/1 GiB, worker 0,5 CPU/256 MiB; `ReadonlyRootfs`, `CapDrop [ALL]`, `no-new-privileges`; sem `PortBindings` |
| Worker sem saída | tentou o catch-up: `EAI_AGAIN` para os 4 hosts (CAIXA e comunitários), nenhuma resposta; nada alcançou a CAIXA |

Sem defeitos no compose. Removido no fim: projeto (containers, rede, volume), imagens construídas, builder e a imagem do buildkit; recursos do dono (n8n, backend, `portfolio_db_dev`) iguais ao baseline. **Não provado:** o parser/rede/volume do próprio Coolify (namespacing, aba Domains, ordem do `depends_on` no Coolify) — homologação (docs/29 §4c).
