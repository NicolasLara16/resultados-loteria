# 17 — Atualização automática de resultados (auditoria e arquitetura)

> Responsável: **adm-eng** · 2026-11-17 · Prioridade máxima (ordem do usuário; o ciclo 3.2-4 está pausado).
> Base: docs/00 (D17, D22–D28, D36, D44), docs/01 §5/§159, docs/09 §2–§4, código em `scripts/ingest.ts`, `src/data/**`, `src/app/**`, `Dockerfile`.
> **Status: proposta para aprovação do manager. Nada foi implementado.**

## 0. Resumo

O portal exibiu a Mega-Sena 3084 (10/11/2026) porque **nunca houve ingestão real**. O que apareceu foi o snapshot de fixtures `.data-e2e`.

A causa não é falha da fonte. São cinco defeitos encadeados (§1.2):

1. a CLI não compila;
2. a imagem Docker não builda;
3. não existe agendador;
4. o modo `auto` trava para sempre se perder a janela do sorteio;
5. o catch-up cria lacuna e o store recusa a gravação.

Recomendação (§2):

- um **worker de ingestão de longa duração** (`ingest daemon`), no mesmo código e na mesma imagem, rodando como **segundo serviço** do Coolify com o mesmo volume;
- calendário dinâmico por modalidade, guiado por `nextDrawDate` (D17);
- espaçamento global de 1 req/5 s, backoff exponencial com jitter e circuit-breaker por fonte;
- um arquivo de **status por modalidade** lido pela UI;
- cache do Next **por tempo** (ISR curto + leitura validada do snapshot), **sem endpoint** de revalidação (D22 preservado).

## 1. Auditoria do fluxo

Fluxo: fonte → requisição → parsing → validação → persistência → cache → API → UI.

| Etapa | Onde | Situação |
|---|---|---|
| Fonte | `src/data/sources/hosts.ts` (CAIXA primária/secundária → guidi → loteriascaixa, D26) | OK. Allowlist fixa. |
| Requisição | `src/data/sources/http.ts` | OK. Timeout de 10 s, corpo ≤ 1 MB, sem redirect, allowlist. **Não há retry/backoff**: uma falha passa para a próxima fonte e o comando termina. |
| Parsing/validação | `src/lotteries/<id>/{schema,adapter}.ts` via `getById` (D32) | OK. Falha fechada, testada nas 7 modalidades com bloco de dados. |
| Persistência | `src/data/repository/store.ts` | OK. Lock `O_EXCL`, tmp + fsync + rename, manifesto sha256, **recusa lacunas** (D23). |
| Orquestração | `src/data/ingest/run.ts` + `scripts/ingest.ts` | **QUEBRADO** (§1.2 C1, C4, C5). |
| Agendamento | — | **INEXISTENTE** (C3). |
| Leitura | `src/data/service.ts` `getDrawService()` (`DATA_DIR ?? './.data'`) | OK. Revalida sha256 + schema, cache em memória por `mtime`+sha, mantém o último bom em memória em caso de corrupção, calcula `stale` (D28). |
| Cache HTML | ISR `revalidate` 120/600/3600 s (D24); `generateStaticParams` pré-renderiza hubs no build | Funciona, mas o build da imagem roda sem `DATA_DIR`: as páginas nascem `unavailable` e só se corrigem após o 1º revalidate (C6). |
| API | `src/app/api/resultados/[loteria]/[numero]/route.ts` | OK. `Cache-Control` por estado (`no-store` em `stale`/`unavailable`). |
| UI | `StaleBanner` (hub, histórico, conferidor) | Parcial. Avisa `stale`, mas **não mostra "atualizado em …"** nem o estado da última tentativa (C7). |
| Saúde | `src/app/api/health/route.ts` | Retorna `data: 'not-configured'` fixo (C8). |

### 1.2 Causas-raiz (evidências do manager validadas + novas)

- **C1 — CLI não compila nem roda (CONFIRMADO).**
  - `npx tsc -p tsconfig.cli.json --noEmit` → `scripts/ingest.ts(158,20): TS1309` (top-level `await` em CommonJS: `package.json` não tem `"type":"module"` e `module: nodenext` emite CJS).
  - O `tsc` emite o JS mesmo com erro: `dist/cli/scripts/ingest.js` (17/11 11:33) termina com `process.exitCode = await main(...)` e quebra em runtime.
  - O defeito existe desde `cdbbdaa` (12/11, Fase 02). Os testes importam `run.ts` direto e nunca exercitaram o binário empacotado.
- **C2 — A imagem Docker não builda (NOVO, decorre de C1).** O `Dockerfile` roda `RUN npm run build:cli`. O `tsc` sai com código ≠ 0 e o build da imagem aborta. Nenhuma imagem de produção válida foi gerada desde a Fase 02.
- **C3 — Não há agendador (CONFIRMADO).** O D22 prevê uma Scheduled Task do Coolify, mas nada no repositório a define e não há deploy. O `DATA_DIR` padrão `./.data` não existe localmente: nunca houve ingestão real.
- **C4 — `auto` trava para sempre ao perder a janela (NOVO, `run.ts:784–803`).**
  - `auto` só consulta a fonte se `localDate === last.nextDrawDate` e a hora estiver em 20–23h (ou 11–13h aos domingos).
  - Se o worker não rodar naquele dia (VPS fora, fonte fora a noite toda, resultado publicado após 23:59, sorteio adiado), `nextDrawDate` fica no passado e **nunca mais** abre janela.
  - O mesmo vale para payload sem `nextDrawDate` (`auto.no_next_draw_date` → sai sem fazer nada).
  - E para snapshot vazio (`auto.no_snapshot` → "use backfill", que está suspenso pela D36). **Não há bootstrap.**
- **C5 — Catch-up gera lacuna e o store recusa (NOVO, `run.ts:372` + `store.ts:292`).** `from = max(lastSaved + 1, newest − 19)`: com mais de 20 concursos de atraso, o snapshot ficaria com lacuna e a gravação é recusada (D23). A modalidade fica presa até intervenção manual.
- **C6 — Pré-render no build sem dados (NOVO, risco).** Os hubs são gerados no `docker build` sem volume. Ficam `unavailable` até a primeira regeneração ISR. Com stale-while-revalidate, o 1º visitante após 120 s ainda recebe a versão velha.
- **C7 — A UI não mostra quando nem como foi a última atualização (NOVO).** O `StaleBanner` só aparece quando o dado já está vencido. Não há "atualizado em …" nem distinção entre "aguardando sorteio" e "fonte falhando".
- **C8 — Health não reflete a ingestão (NOVO, baixo).**
- **C9 — Não há retry/backoff nem circuit-breaker (NOVO).** Uma falha transitória da CAIXA às 20:05 só seria refeita no próximo disparo externo. 403/captcha (anti-bot) não abre circuito; a regra 7 da equipe manda parar e reportar.
- **C10 — Ambiente.** A imagem define `DATA_DIR=/app/data` e `TZ=America/Sao_Paulo`. O código usa `Intl` com fuso explícito (correto). O standalone só traça o que o servidor importa; o `zod` é copiado explicitamente para a CLI. Um worker no mesmo container/imagem resolve o caminho do volume sem ambiguidade.

**Não é causa:** fonte fora do ar, adapter, validação, `DrawService` ou cache da API. Não há resultado fixo em código de produção: os números de concurso em `src/**` aparecem só em comentários; fixtures só existem em `tests/`.

## 2. Arquitetura recomendada

### 2.1 Processo

**Escolha: `ingest daemon`.** É um comando novo da mesma CLI (`node dist/cli/scripts/ingest.js daemon`), executado como **segundo serviço do Coolify** com a mesma imagem e o mesmo volume `DATA_DIR`, sem porta exposta. A ingestão continua fora do caminho de request (D22) e não existe nenhum endpoint HTTP.

- Toda a lógica fica em `tick(now)` (puro, testável com relógio e fetch injetados). O daemon apenas chama `tick` em laço (a cada 60 s) e dorme até o próximo `nextAttemptAt`.
- **Modo alternativo, equivalente:** `ingest tick --all` disparado por cron ou Scheduled Task do Coolify a cada 5 min. Ele lê e grava o mesmo estado persistido (§2.4), então backoff e circuito sobrevivem entre execuções. Assim a escolha de deploy não muda o código.
- **Por que não rodar dentro do `server.js` do Next** (setInterval/instrumentation): acopla a ingestão ao processo que atende requisições, não funciona com várias réplicas e viola D22.
- Encerramento limpo em SIGTERM: termina a requisição em curso, libera os locks e sai.

### 2.2 Calendário por modalidade (dinâmico, D17)

Não existe tabela fixa: os dias reais da Mega já divergiram do docs/01 §5. Para cada modalidade com bloco de dados (`listWithData()`, D44), o estado é calculado a partir do último `Draw` e do status:

| Estado | Condição | Ação |
|---|---|---|
| `bootstrap` | sem snapshot | 1 GET de `latest`, grava **só o concurso mais novo** (snapshot de 1 concurso, `firstContest > 1`, contíguo; não é backfill, D36) |
| `idle` | antes do horário do dia `nextDrawDate` | nada; verificação diária às 09:00 BRT (1 GET) para detectar adiamento ou concurso extra |
| `window` | dia `nextDrawDate`, a partir de 20:00 BRT (11:00 aos domingos para a Federal, docs/01) | polling a cada 10 min até 23:59 |
| `catch-up` | `now` > fim da janela e nenhum concurso novo, **ou** `nextDrawDate` ausente | polling com backoff de 30 min até 2 h (com jitter), **sem limite de dias**, até chegar um concurso novo; corrige C4 |
| `partial` | último concurso `parcial` | `refresh-partial` a cada 30 min por até 48 h; depois `stale` (D28) |

- **Concurso novo:** busca os faltantes **em ordem, a partir de `lastSaved + 1`**, até 20 por tick. O restante fica para os ticks seguintes. Nunca pula para `newest − 19`, o que corrige C5.
- Atrasos maiores que o limite configurável (padrão 50) param e reportam `errorClass: 'gap-too-large'`; aí cabe ao manager liberar backfill (D36).

### 2.3 Rede, retries e isolamento

- **Espaçamento global:** 1 req/5 s compartilhado por todas as modalidades (fila única no processo; regra 7, D30). Com 7 modalidades na mesma noite são cerca de 7 GETs a cada 10 min, bem abaixo do limite.
- **Por tentativa:** a cadeia de fontes D26 com timeout de 10 s por GET (já existe).
- **Retry após falha de toda a cadeia:** backoff exponencial com *full jitter*: `delay = random(0, min(cap, 2 min × 2^n))`. O cap é 30 min dentro da janela e 2 h fora dela. No máximo 6 tentativas consecutivas por janela antes de cair no ritmo de `catch-up`.
- **Circuit-breaker por host:**
  - 5 falhas de rede ou 5xx seguidas abrem o circuito por 15 min; depois, *half-open* com 1 GET.
  - **403, captcha ou ShieldSquare** abrem o circuito por 6 h, registram `errorClass: 'blocked'` e geram um alerta no log. Nunca se tenta contornar (regra 7).
  - 429 respeita `Retry-After` (com espera conservadora enquanto o cabeçalho não é legível).
- **PARADA GLOBAL EM ANTI-BOT (D69; decisão do manager, 2026-11-18; correção do auditor-seg):** ao primeiro sinal de anti-bot (403/captcha/ShieldSquare) em **qualquer fonte**, a **execução inteira para** — nenhuma outra fonte nem concurso é tentado naquela execução, nada é persistido a partir daquela resposta (concursos válidos buscados ANTES do sinal persistem), e o comando sai com **código 2** e o log `ingest.anti_bot_stop` (`lottery`, `contest` pedido, `resumeContest` de retomada e `host`). No `tick`/`daemon`, o **tick inteiro para** (nenhuma outra modalidade é tentada na passada); os hosts afetados ficam `blocked` por 6 h no `status.json` (circuit-breaker) e a modalidade afetada **só retoma após esse prazo** (`nextAttemptAt` empurrado pelo `retryAfterAt`). Falhas NÃO anti-bot (5xx, timeout, rede, 429) continuam com o fallback/backoff atuais. Implementação única em `src/data/ingest/net.ts` (usada por comandos diretos e worker).
- **Isolamento:** cada modalidade tem seu próprio lock (D23), seu próprio `try/catch` e seu próprio status. Exceção, payload rejeitado ou lock ocupado numa modalidade não afeta as demais — **exceto a parada D69, que vale para todo o processo** (regra 7).
- **Fonte comunitária:** dado do fallback continua `verifiedOfficial: false` e passa por `reconcile` só com fontes oficiais (docs/09 §4.2).

### 2.4 Estado e health

O worker grava `DATA_DIR/<lottery>/status.json` atomicamente (tmp + rename, sob o lock da modalidade; escritor único):

```json
{
  "lottery": "megasena",
  "lastAttemptAt": "2026-11-17T20:10:05-03:00",
  "lastSuccessAt": "2026-11-17T20:10:06-03:00",
  "lastNewContestAt": "2026-11-12T20:40:11-03:00",
  "lastContest": 3085,
  "phase": "window",
  "health": "ok",
  "errorClass": null,
  "consecutiveFailures": 0,
  "nextAttemptAt": "2026-11-17T20:20:00-03:00",
  "circuit": { "servicebus2.caixa.gov.br": "closed" }
}
```

- `health` assume `ok`, `retrying`, `failing` ou `blocked`.
- `errorClass` assume `network`, `timeout`, `http-5xx`, `http-4xx`, `blocked`, `payload-rejected`, `consistency`, `lock`, `gap-too-large`, `io` ou `null`.
- **Nunca** há mensagem crua, URL com dados ou stack trace no status.
- Um schema Zod do status vive em `src/data/`. O `DrawService` ganha `getStatus(lottery)`, que valida o arquivo e devolve `undefined` se ele estiver ausente ou inválido (nunca inventa).
- `/api/health` passa a reportar `data: { lottery: 'ok' | 'stale' | 'failing' | 'unknown' }`, sem detalhes. **Não** derruba o healthcheck do container por falha da fonte.

### 2.5 Cache do Next (escolha: por tempo, sem endpoint)

**Opções avaliadas:**

| Opção | Prós | Contras |
|---|---|---|
| `revalidateTag` disparado pelo worker | latência mínima | o worker é outro processo: exige endpoint interno com segredo, o que reabre a superfície que o D22 removeu |
| Páginas sempre dinâmicas | frescor total | perde ISR/SEO-perf; cada visita lê disco (barato, mas sem cache de CDN) |
| **ISR por tempo (D24) com tempos curtos** | sem nova superfície; custo desprezível (só lê JSON local validado com cache por `mtime`) | atraso máximo = intervalo de polling + `revalidate` |

**Decisão:**

- **ISR por tempo.**
  - Home, `/[loteria]` e histórico p.1 com `revalidate = 60` (era 120).
  - Concurso com `revalidate = 600`. O concurso mais recente pode mudar de `parcial` para `completo`, e 10 min é aceitável.
  - O restante continua com 3600.
- A UI exibe sempre o carimbo do status (§3.2), então o usuário vê exatamente de quando é o dado.
- **Pré-render do build (C6):** os hubs e o último concurso deixam de ser gerados no `docker build`. `generateStaticParams` passa a devolver `[]` para rotas de dados; a primeira requisição em runtime gera a página com o volume real (`dynamicParams = true`). Nenhuma página nasce `unavailable` por falta de volume no build.
- **Conferidor:** já é dinâmico (`connection()`, D21) e lê o snapshot a cada request. Nada muda.
- **API:** mantém o `Cache-Control` por estado.
- **Cloudflare (não usado hoje; se for adotado):**
  - respeitar o `Cache-Control` de origem (o ISR emite `s-maxage`);
  - **não** usar "Cache Everything" com Edge TTL maior que o `revalidate`;
  - bypass de cache para `/*/conferir`, `/conferir`, `/api/health` e respostas `no-store`;
  - purge manual só via painel ou API do Cloudflare, fora do app.
  - Fica registrado aqui. Nenhum código depende disso.

**Latência esperada de um concurso novo na tela:** publicação na CAIXA + até 10 min de polling + até 60 s de ISR.

## 3. Plano de implementação

Um PR por etapa, nesta ordem, cada um com gates (format, tsc, lint, vitest, coverage). Build e Playwright só com `.gate.lock`.

### 3.1 op-logica

| Etapa | Entrega |
|---|---|
| **A1 — CLI funcional (bloqueante)** | Trocar o top-level `await` por `main(argv).then((c) => { process.exitCode = c; })` (CJS). Teste de fumaça novo: `tsc -p tsconfig.cli.json` + `node dist/cli/scripts/ingest.js verify --lottery=megasena --data-dir=<tmp>` em `tests/unit/cli-smoke.test.ts`, que roda o JS **compilado** com `execFile`, sem rede. **Só o adm-eng** toca `tsconfig*`/`package.json`, se for preciso. |
| **A2 — Correções de `run.ts`** | Catch-up contíguo a partir de `lastSaved + 1` (C5); `bootstrap` de 1 concurso; remover o "trava" do `auto` (C4) movendo a decisão para o planejador da A3. |
| **A3 — Planejador puro** | `src/data/ingest/schedule.ts`: `planNext(lastDraw, status, now)` → `{ phase, dueAt }` (§2.2), com backoff e jitter (RNG injetado) e circuit-breaker (§2.3). Sem I/O. |
| **A4 — Status** | `src/data/ingest/status.ts` (schema Zod, escrita atômica sob lock, leitura tolerante); `DrawService.getStatus()`; `/api/health` com o resumo. |
| **A5 — Daemon / tick** | Comandos `tick --all` e `daemon`: fila global de 1 req/5 s, isolamento por modalidade, SIGTERM limpo, logs JSON (`ingest.tick`, `ingest.attempt`, `ingest.backoff`, `ingest.circuit`, `ingest.summary`). |
| **A6 — Deploy (documentação, sem deploy)** | `docs/06`: serviço `ingest-worker` no Coolify (mesma imagem, `command: node dist/cli/scripts/ingest.js daemon`, mesmo volume, sem porta, `restart: unless-stopped`) e alternativa com Scheduled Task (`tick --all` a cada 5 min). `Dockerfile` (adm-eng) só se for preciso. |

### 3.2 op-front (depois de A4)

- **Indicador em todas as páginas de dados** (home, hub, histórico, concurso, conferidor; componente único `UpdateStatus`, servidor):
  - "Atualizado em 17/11/2026 às 20:10 (horário de Brasília)";
  - mais um selo de estado:
    - **Em dia**;
    - **Aguardando o resultado do concurso N** (janela aberta);
    - **Fonte indisponível — exibindo o último resultado válido** (`failing`/`blocked`);
    - **Sem dados ainda** (`unavailable`).
  - Texto sem detalhes técnicos; `role="status"`; sem script nem telemetria (D21).
- Junto com o `StaleBanner`, que já existe: não duplicar a mensagem.
- `generateStaticParams` → `[]` nas rotas de dados e `revalidate` 60 nos hubs (§2.5).
- Anúncios, telemetria e monetização não são tocados. O conferidor continua 100% no navegador.

### 3.3 Testes (todas as modalidades com bloco de dados; parametrizar por `listWithData()`)

Relógio, fetch e RNG injetados; fixtures reais; nenhuma rede.

| Caso | Esperado |
|---|---|
| Falha da fonte (as 4 fontes com erro/timeout) | snapshot intacto; status `retrying` → `failing` após N; `nextAttemptAt` com backoff dentro de [0, cap]; a UI mostra o último válido e o aviso |
| 403/captcha | circuito `blocked` por 6 h; nenhuma nova requisição àquele host; as outras fontes são tentadas |
| Resposta incompleta (rateio zerado/vazio) | grava `parcial`; `refresh-partial` agenda; vira `completo` quando o payload completa |
| Payload inválido (schema/consistência) | nada é gravado; `payload-rejected`; as outras modalidades seguem |
| Concurso novo | append contíguo; `lastNewContestAt` atualizado; `getLatest` devolve o novo |
| Atraso > 20 | catch-up em vários ticks, sem lacuna; > 50 → `gap-too-large` |
| Janela perdida / `nextDrawDate` ausente | entra em `catch-up` e encontra o concurso no dia seguinte (regressão C4) |
| Bootstrap | snapshot de 1 concurso válido |
| Isolamento | erro forçado em uma modalidade não impede as outras no mesmo tick |
| Lock ocupado | modalidade pulada com `errorClass: 'lock'`; sem corrupção |
| Cache | `DrawService` invalida pelo `mtime`/sha após nova gravação (já existe; estender para status); constantes `revalidate` testadas |
| CLI empacotada | smoke da A1 |
| UI | unitário do `UpdateStatus` nos 4 estados; E2E com status fixture em `.data-e2e` (gerado pelo helper, nunca dado inventado) |

## 4. Riscos

| Risco | Mitigação |
|---|---|
| Anti-bot da CAIXA (ShieldSquare/403) na VPS (**P1**: acesso da Oracle Cloud nunca testado) | circuito `blocked` + fallback guidi/loteriascaixa (`verifiedOfficial: false`, reconcile depois); alerta no log; **teste de acesso da VPS antes do go-live** (1 GET manual autorizado) |
| Fontes comunitárias divergentes | `reconcile` só com oficial; divergência gera exit 3 e alerta |
| Relógio da VPS | `TZ` fixo + `Intl` com fuso explícito; NTP do host obrigatório (checklist de deploy); o planejador tolera ±5 min |
| Lock órfão (worker morto) | lock com PID/host/expiração (D23); o daemon limpa os locks próprios ao iniciar; `unlock` do operador |
| Duas instâncias do worker | lock por modalidade impede escrita dupla; documentar 1 réplica |
| Disco cheio / permissão | `errorClass: 'io'`, snapshot intacto (tmp + rename) |
| Carga na fonte | 1 req/5 s global; cerca de 50 GETs/dia em regime normal |
| Concurso adiado/extra (Páscoa, Independência) | verificação diária às 09:00 e `catch-up` cobrem os dois casos |
| Atraso de exibição | carimbo "atualizado em" sempre visível; ISR de 60 s |

## 5. Decisões a registrar (docs/00, D52–D56)

D52 a D56, resumidas no docs/00: worker `ingest daemon`/`tick`; calendário dinâmico + catch-up contíguo + bootstrap de 1 concurso; política de rede (backoff, jitter e circuito); `status.json` + indicador na UI; cache por tempo sem endpoint e sem pré-render de dados no build.

## 6. Decisões do manager (2026-11-17) e pendências

O docs/17 e as D52–D56 foram **aprovados**:

1. **Worker `ingest-worker`:** 2º serviço da mesma imagem e volume, sem endpoint, com a alternativa `tick --all` (cron) documentada. Só documentação, **sem deploy**.
2. **P1 — acesso da VPS à CAIXA: PENDÊNCIA, fora de escopo.** Nada é feito na VPS neste ciclo. Antes de qualquer go-live, 1 GET de teste autorizado a partir da VPS, conferindo o risco anti-bot de §4.
3. **Backfill (D36) continua SUSPENSO.** O escopo é o catch-up contíguo do próximo concurso, até o limite do store, e o bootstrap de 1 concurso.
4. **Cache:** ISR por tempo (60 s nos hubs) e nenhum pré-render de dados no build. **Não há Cloudflare.** As recomendações para quando existir estão em §6.1. Nenhuma CDN é implementada agora.

**Infra (adm-eng, 2026-11-17):** o `Dockerfile` ganhou uma guarda depois do `npm run build:cli`. O JS compilado da CLI é executado sem argumentos e precisa sair com 64 (uso inválido). Qualquer outro código aborta o build da imagem. Isso fecha a regressão C1/C2 no nível da imagem, como complemento ao smoke test da A1.

### 6.1 Limitação conhecida do backfill (2026-11-18; observação do manager no backfill real)

- **Sintoma:** com a Lotomania 2999/3000 já no disco (do catch-up), `backfill 2951..2999` falhou com `recusado gravar snapshot com lacunas` — o 1º lote persistido (2951–2960) deixava lacuna até 2999 (D23: snapshot sem lacunas). O manager contornou apagando o snapshot e rodando 2951..3000 num só intervalo.
- **Regra (implementada, mensagem clara no CLI):** o backfill só roda em **snapshot vazio** ou com a janela **ADJACENTE** à faixa existente (`start = lastContest + 1` ou `end = firstContest − 1`) ou **contida** nela (idempotente). A checagem acontece **dentro do lock e antes de qualquer GET**; janela não adjacente → log `backfill.janela_nao_adjacente` e **exit 64** (uso inválido), sem buscar nada.
- **Solução proposta (NÃO implementada nesta fase; baixa prioridade):** para snapshot não vazio, buscar **de `newest − 1` para baixo** e persistir apenas lotes adjacentes à faixa existente, ou montar a janela completa em memória antes de mesclar (o teto N=50 da D70 continua valendo). Decidir com o auditor-seg quando o histórico completo (D36) for liberado.

### 6.2 Cabeçalhos e TTLs recomendados para uma CDN futura (não implementar)

| Rota | Origem envia | Regra na CDN |
|---|---|---|
| `/`, `/<loteria>`, `/<loteria>/historico` | ISR `s-maxage=60, stale-while-revalidate` | respeitar a origem (Edge TTL ≤ 60 s); sem "Cache Everything" com TTL maior |
| `/<loteria>/concurso/<n>` | `s-maxage=600` | respeitar a origem |
| `/<loteria>/historico/pagina/<n>`, `sitemap.xml` | `s-maxage=3600` | respeitar a origem |
| `/conferir`, `/<loteria>/conferir` | dinâmico (nonce de CSP, D21) | **bypass** (nunca cachear: o nonce é por resposta) |
| `/api/resultados/**` | `Cache-Control` por estado (§3.3 do docs/09; `no-store` em stale/unavailable) | respeitar a origem; nunca sobrescrever `no-store` |
| `/api/health` | `no-store` | **bypass** |

- Não cachear cookies nem `Set-Cookie`. Purge só manual, fora do app (sem endpoint, D22).
- Os cabeçalhos de segurança (`src/proxy.ts`) precisam passar intactos.

### 6.3 Escolhas registradas da A5 (op-logica, 2026-11-17)

Implementação em `src/data/ingest/tick.ts` (`tickOnce`/`runDaemon`/`runTick`) e comandos `tick`/`daemon` em `scripts/ingest.ts`:

1. **Escopo de modalidades do worker:** por padrão, `tick`/`daemon` ingerem **só as HABILITADAS** (`listEnabled()` — Mega-Sena, Quina, Lotofácil, Lotomania). Dupla Sena, Timemania e Dia de Sorte têm bloco de dados completo (D32/D44) mas `enabled: false` (D34) e **não são ingeridas pelo daemon por padrão** — entram no PR de habilitação de cada uma. `--all-data` amplia para `listWithData()` (as 7) e `--lottery=<id>` atinge uma modalidade só (allowlist = `listWithData`, D44). O `/api/health` segue a mesma regra (`listEnabled()`, revisão do adm-eng).
2. **Status sob o lock (D23):** o `writeStatus` (A4) não verifica lock; o tick grava `status.json` **sempre dentro do `withLock` da modalidade** (`command: 'status'`).
3. **Lock ocupado:** a modalidade é **pulada com `errorClass: 'lock'`** no log `ingest.attempt` e o status **não é regravado** (quem detém o lock publica o seu). Exit 5 quando só há locks ocupados.
4. **Espaçamento global 1 req/5 s:** morre no fetch embrulhado do tick (`GlobalRateLimiter`, único caminho até a rede); o `delayMs` interno do `runLatest` fica no-op no caminho do worker (sem duplo espaçamento). Nos testes, a espera falsa **avança o relógio falso**.
5. **Códigos de saída do `tick`:** 0 (algo ok ou nada vencido), 2 (todas as tentativas falharam), 5 (só lock ocupado), 64 (uso inválido). O `daemon` sai **0** no shutdown limpo (SIGTERM/SIGINT: a passada em curso termina, os locks são liberados pelo `finally` do `withLock`).
6. **Limitação registrada — 429/`Retry-After`:** o `FetchResult` (`src/data/sources/http.ts`) não expõe headers, então o tick não consegue ler `Retry-After`; o `retryAfterAt` do status fica preparado no planejador (A3) e passa a ser preenchido quando o cliente HTTP expuser headers. 429 hoje conta como `http-4xx` (não alimenta o circuito).
7. **Revisão do adm-eng (A5, 2026-11-17):**
   - **429:** enquanto o `FetchResult` não expõe `Retry-After`, um 429 grava `retryAfterAt = agora + 15 min` (espera conservadora; `RETRY_AFTER_FALLBACK_MS`), e o planejador respeita esse valor. Quando os headers forem expostos, ler `Retry-After` com teto de 2 h.
   - **`blocked` × `network`:** `errorClass: 'blocked'` só quando **todos** os hosts estão `blocked` (anti-bot). Todos `open` (falha de rede/5xx) seguem como `network`, para a UI não anunciar bloqueio quando a fonte só está fora do ar.
   - **Daemon:** a espera mínima entre passadas é de 5 s (sem laço apertado quando o lock está ocupado ou o status não é regravado, e com espaçamento entre passadas). O sono é **interrompível** pelo SIGTERM (timer limpo).
   - **CLI:** `--lottery` inválido em `tick`/`daemon` sai com exit 64, em vez de cair no conjunto padrão.
   - **Scripts:** `npm run ingest:tick` / `ingest:daemon`. Serviço documentado em docs/06 §3.2.
   - **Fuso:** o `brtInstant` usa UTC−3 fixo, e o Brasil não tem horário de verão desde 2019. Se ele voltar, trocar para cálculo por `Intl` (pendência baixa).
