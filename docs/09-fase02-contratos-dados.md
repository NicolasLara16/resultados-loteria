# 09 — Fase 02: contratos da camada de dados e lógica (Mega-Sena)

> Responsável: **adm-eng** · Status: **contrato v1 (2026-11-12), sem código.** A implementação só começa quando o manager liberar (o C0 etapa 2 ainda está em fechamento).
> Escopo da Fase 02: ciclos **C1** (dados), **C2** (páginas/SEO) e **C3** (conferidor individual, 6–20 dezenas) do [docs/05](05-roadmap-mvp.md), só para a Mega-Sena, mais auditoria.
> **Fora de escopo:** outras modalidades, conferidor múltiplo e teimosinha (C4), AdSense, deploy e VPS.
> Base: [00](00-arquitetura.md) (D1–D25 seguem valendo; as decisões novas D26–D29 estão no §11 de lá e detalhadas aqui), [01](01-fontes-de-dados.md), [05](05-roadmap-mvp.md), [07](07-regras-modalidades.md) e [08](08-revisao-seguranca-ciclo0.md). Também o código atual em `src/lotteries/core/*` e `src/data/sources/hosts.ts`.
> Partes: **op-logica** implementa o §1–§5 e o §7. **op-front** consome o §2, o §3 e o §5, e implementa o §6 nas páginas. **adm-design** valida o §9 (o que a UI renderiza em cada estado).

**Regras que valem para o documento inteiro:**
- **Nunca inventar resultado.** Se não há dado válido, o estado é `unavailable` ou `not-found`, nunca um valor de exemplo.
- **A aposta nunca vai ao servidor.** A conferência é uma função pura que roda no cliente, e a única requisição do conferidor leva só a modalidade e o número do concurso.
- **Falha fechada.** Payload inválido não é gravado, e snapshot adulterado não é publicado.

---

## 0. Ajustes no contrato do C0 (`src/lotteries/core/types.ts`)

O C0 já tem `DrawResult`, `PrizeTier`, `Bet`, `CheckOutcome` e `LotteryModule`. A Fase 02 faz os ajustes abaixo, que o op-logica aplica **no primeiro PR do C1** (decisão D27):

| Item | Hoje (C0) | Fase 02 | Motivo |
|---|---|---|---|
| Valores em R$ | `prize: number` e `nextEstimate?: number` (reais, ponto flutuante) | `prizeCents: number` e `nextEstimateCents?: number`, **inteiros em centavos** | Evita erro de arredondamento ao somar ou multiplicar prêmios. O adapter converte com `Math.round(v * 100)`, e a UI formata com `Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })` sobre `cents / 100`. |
| `drawDate` / `nextDrawDate` | "ISO 8601" (ambíguo) | **Só a data, `YYYY-MM-DD`**, sem hora nem fuso | `new Date('2026-11-10')` em UTC vira 09/11 no Brasil. A UI formata a string direto, sem passar por `Date`. |
| Local do sorteio | não existe | `location?: { place?: string; city?: string }` | `localSorteio` e `nomeMunicipioUFSorteio`, exibidos na página do concurso (docs/02 §2). |
| Cidades ganhadoras | não existe | `winnerLocations?: { city: string; uf: string; winners: number }[]` | Vem de `listaMunicipioUFGanhadores`. Concursos antigos (XLSX) podem não ter esse dado, por isso o campo é opcional. |
| Próximo concurso | `nextDrawDate?`, `nextEstimate?` | `nextContest?: number` (de `numeroConcursoProximo`) | Usado no CTA "próximo concurso" e na regra de desatualização (§2.3). |
| Rastreabilidade | `source { kind, url, fetchedAt, verifiedOfficial }` | Acrescenta `sha256?: string` (hash do corpo HTTP bruto) | Permite auditar o registro contra a resposta original sem guardar o payload. |
| `CheckOutcome` | `wins: { tier, count, unitPrize? }[]` | Formato do §5.2 (`matchedNumbers`, `hits` por faixa, `unitPrizeCents`, `prizeStatus`, `estimatedTotalCents`) | A UI precisa destacar as dezenas acertadas e distinguir "rateio oficial" de "em apuração" (D9). |
| `LotteryModule` | `rules`/`schema`/`adapt` opcionais | **Obrigatórios para módulos `enabled`** (R4) e `rules.id === id`, verificado por teste do registry | Fecha a pendência do C0. |

As ressalvas R1–R3 da validação do C0 já estão corrigidas no código: `winCounts` usa `gameSize`, `getLottery` só aceita o slug exato e `listAll` devolve uma cópia. Fica a R4 (linha acima).

## 1. Tipos: payload oficial e `Draw` normalizado

### 1.1 Payload oficial da CAIXA (Zod, ingestão)

Arquivo: `src/lotteries/megasena/schema.ts`. Dependência nova: **`zod` 4.x com versão exata**. A instalação é do adm-eng, único que edita o `package.json` (§8, passo L0).

O schema foi derivado do payload real `GET https://servicebus2.caixa.gov.br/portaldeloterias/api/megasena/3084` (docs/01 §1, coletado em 12/11/2026). A regra é: **campos usados são estritos, e campos desconhecidos são ignorados** (`looseObject`), sem cair no `strict()`. Assim, um campo novo da CAIXA não derruba a ingestão, mas a mudança de um campo usado derruba.

```ts
import { z } from 'zod';

const Dezena = z.string().regex(/^\d{2}$/);                 // "06" → int no adapter (D13)
const DataBR = z.string().regex(/^\d{2}\/\d{2}\/\d{4}$/);   // dd/MM/aaaa
const Dinheiro = z.number().finite().min(0).max(1e12);      // R$ (vira centavos no adapter)

export const CaixaRateioSchema = z.looseObject({
  faixa: z.number().int().min(1).max(10),
  descricaoFaixa: z.string().max(100),
  numeroDeGanhadores: z.number().int().min(0),
  valorPremio: Dinheiro,
});

export const CaixaMegaSenaPayloadSchema = z.looseObject({
  tipoJogo: z.literal('MEGA_SENA'),
  numero: z.number().int().min(1).max(999_999),
  dataApuracao: DataBR,
  listaDezenas: z.array(Dezena).length(6),
  dezenasSorteadasOrdemSorteio: z.array(Dezena).length(6).nullish(),
  listaRateioPremio: z.array(CaixaRateioSchema).max(10),     // vazio/zerado enquanto parcial (P2)
  acumulado: z.boolean(),
  dataProximoConcurso: z.union([DataBR, z.literal('')]).nullish(),
  numeroConcursoProximo: z.number().int().min(1).nullish(),
  valorEstimadoProximoConcurso: Dinheiro.nullish(),
  indicadorConcursoEspecial: z.number().int().nullish(),     // A CONFIRMAR (P3)
  localSorteio: z.string().max(200).nullish(),
  nomeMunicipioUFSorteio: z.string().max(200).nullish(),
  listaMunicipioUFGanhadores: z
    .array(z.looseObject({
      municipio: z.string().max(100),
      uf: z.string().max(40),
      ganhadores: z.number().int().min(0),
    }))
    .max(1000)
    .nullish(),
});
export type CaixaMegaSenaPayload = z.infer<typeof CaixaMegaSenaPayloadSchema>;
```

- **Espelho `api.guidi.dev.br`:** o formato é idêntico ao bruto da CAIXA (docs/01 §3.2), então usa o mesmo schema.
- **Espelho `loteriascaixa-api`:** o formato é próprio (`concurso`, `data`, `dezenas`, `premiacoes[]`, `acumulou`…). Usa um schema separado, `CommunityMegaSenaPayloadSchema`, e um adapter próprio que gera o **mesmo** `Draw`. O schema sai do excerto real do docs/01 §3.1, e o op-logica captura o payload completo antes de fechá-lo.
- **XLSX oficial:** **fora da Fase 02** (D30). O backfill usa a API, com o mesmo schema. O XLSX fica como otimização futura.

### 1.2 `Draw` normalizado (domínio, snapshot e UI)

Este é o `DrawResult` de `types.ts` com os ajustes do §0. Para a Mega-Sena, `lottery` é `'megasena'`, e os campos de Dupla Sena, Super Sete, +Milionária e extras ficam ausentes (com `extra` sempre `null`).

```ts
export interface Draw {                    // alias de DrawResult
  lottery: 'megasena';
  contest: number;                         // "número" na UI
  drawDate: string;                        // 'YYYY-MM-DD'  ("data")
  special: boolean;                        // Mega da Virada etc.
  numbers: number[];                       // 6 inteiros 1–60, crescente ("dezenas")
  drawOrder?: number[];                    // permutação de `numbers`, ordem física
  extra: null;
  prizes: PrizeTier[];                     // ("premiação por faixa"), vazio se parcial
  accumulated: boolean;                    // ("acumulado")
  nextContest?: number;                    // ("próximo concurso")
  nextDrawDate?: string;                   // 'YYYY-MM-DD'
  nextEstimateCents?: number;
  location?: { place?: string; city?: string };
  winnerLocations?: { city: string; uf: string; winners: number }[];
  status: 'parcial' | 'completo';
  source: {                                 // ("fonte")
    kind: 'caixa-oficial' | 'fallback-comunitario' | 'xlsx-oficial';
    url: string;                            // URL exata consultada (host da allowlist)
    fetchedAt: string;                      // ISO 8601 com fuso, ex. 2026-11-12T22:41:07-03:00
    verifiedOfficial: boolean;              // false para fallback até a reconciliação
    sha256?: string;                        // hex do corpo bruto da resposta
  };
}
export interface PrizeTier {
  tier: 1 | 2 | 3;                         // 1 = Sena (6), 2 = Quina (5), 3 = Quadra (4)
  description: string;                      // texto oficial ("6 acertos")
  winners: number;
  prizeCents: number;                       // valorPremio oficial × 100 (D20)
}
```

**Regras do adapter e de consistência (rejeitam o payload inteiro, sem gravar nada):**
1. `numbers`: 6 inteiros distintos em 1..60, ordenados. `drawOrder`, quando presente, é uma permutação exata de `numbers`.
2. `drawDate`:
   - é uma data válida (31/02 é rejeitado);
   - não é anterior a 1996-03-11, a data do concurso 1 (a confirmar com o payload real do concurso 1 no backfill);
   - não fica mais de 1 dia no futuro do relógio da ingestão.
3. `contest` cresce junto com a data: um concurso N maior que outro não pode ter data anterior.
4. `prizes`:
   - **`completo`** exige as faixas 1, 2 e 3 presentes uma única vez, com `winners` e `prizeCents` inteiros ≥ 0, e faixas 2 e 3 com `winners > 0` e `prizeCents > 0`;
   - **`parcial`** vale quando a lista vem vazia ou com todas as faixas zeradas. Nesse caso grava `prizes: []`. Qualquer outro formato é rejeitado (heurística, P2);
   - faixa 1 com `winners = 0` implica `accumulated = true`. A exceção é `special = true`, porque a Mega da Virada não acumula. Divergência com o `acumulado` do payload rejeita o payload.
5. `dataProximoConcurso` igual a `""` ou `null` grava `nextDrawDate` ausente.
6. Os textos (`description`, `municipio`, `uf`, `local`) passam por `trim`, perdem os caracteres de controle (`\u0000`) e têm tamanho limitado. O React escapa a saída, mas o snapshot não guarda lixo.

### 1.3 Snapshot validado na leitura (`DrawSnapshotSchema`)

O mesmo `Draw` tem um schema Zod (`DrawSchema`) que valida o **snapshot na leitura** (D23), não só na ingestão. O formato de `draws.json` é este:

```ts
{ schemaVersion: 1, lottery: 'megasena', draws: Draw[] }   // ordem crescente de contest, sem lacunas*
```
\* Lacunas só podem existir durante o backfill. O manifesto registra `firstContest`/`lastContest`/`count`, e a leitura confere que `count === lastContest − firstContest + 1`.

## 2. `DrawRepository` e `DrawService` (servidor)

### 2.1 Camadas e fronteiras

| Módulo | Onde | Quem importa | Pode importar |
|---|---|---|---|
| `DrawStore` (escrita: lock, atomic write, manifesto) | `src/data/repository/store.ts` | **só** a CLI | `node:fs`, `node:crypto`, `lotteries/**` |
| `DrawRepository` (leitura e verificação) | `src/data/repository/read.ts` | `DrawService` e CLI (`verify`) | `node:fs`, `node:crypto`, `lotteries/**` |
| `DrawService` (estados para as páginas e a API) | `src/data/service.ts` com `import 'server-only'` | Server Components, `route.ts`, `sitemap.ts` | repository |
| Domínio (`rules`, `schema`, `adapt`) | `src/lotteries/**` | todos, inclusive o cliente | nada de `src/data/**`, Next ou React |

- **Proibido (lint/boundaries):** importar `src/data/**` em Client Components ou em `components/conferidor/**`. Esse código só roda no servidor e na CLI.
- **`server-only` só no `service.ts`.** O pacote lança erro fora do Next, então os módulos usados pela CLI não podem importá-lo.
- **Código alcançável pela CLI** (`src/lotteries/**`, `src/data/repository/**`, `src/data/sources/**`, `src/data/ingest/**`) usa **só imports relativos, sem `@/`**, por causa do build da CLI (§4.1). Uma regra de lint verifica.

### 2.2 Interfaces

```ts
// src/data/types.ts
export type UnavailableReason =
  | 'snapshot-missing'     // volume vazio (ex.: antes do backfill, build do Docker sem dados)
  | 'integrity'            // sha256/schema/consistência falhou e não há último snapshot bom em memória
  | 'io';                  // erro de leitura

export interface SnapshotInfo {
  firstContest: number;     // navegação: prev = contest > firstContest ? contest − 1 : null
  lastContest: number;      //            next = contest < lastContest  ? contest + 1 : null (sem lacunas, §1.3)
  count: number;
  fetchedAt: string;        // do concurso mais recente
  checkedAt: string;        // última execução bem-sucedida da ingestão (meta.json)
}

/** Os 4 estados do contrato. Nenhum carrega dado fabricado. */
export type DataState<T> =
  | { state: 'ok'; data: T; snapshot: SnapshotInfo }                                  // Resultado
  | { state: 'stale'; data: T; snapshot: SnapshotInfo;                                 // Desatualizado
      reason: 'ingest-overdue' | 'integrity-last-good'; expectedContest: number | null }
  | { state: 'not-found'; requested: number; lastContest: number }                    // NaoEncontrado
  | { state: 'unavailable'; reason: UnavailableReason };                              // Indisponivel

export interface DrawSummary {           // item de lista (histórico)
  contest: number; drawDate: string; numbers: number[];
  accumulated: boolean; status: 'parcial' | 'completo'; verifiedOfficial: boolean;
}
export interface DrawPage {
  page: number;              // 1 = mais recentes
  pageSize: 20;
  totalPages: number;
  totalDraws: number;
  items: DrawSummary[];      // ordem decrescente de contest
}

export interface DrawRepository {
  /** Lê e VERIFICA (sha256 do manifesto + DrawSnapshotSchema + consistência). */
  read(lottery: LotteryId): Promise<
    | { ok: true; draws: readonly Draw[]; meta: SnapshotManifest }
    | { ok: false; reason: UnavailableReason }
  >;
}

export interface DrawService {
  getLatest(lottery: LotteryId): Promise<DataState<Draw>>;
  getByNumber(lottery: LotteryId, contest: number): Promise<DataState<Draw>>;
  listRange(lottery: LotteryId, page: number): Promise<DataState<DrawPage>>;
  /** Para generateStaticParams: os N mais recentes ([] se indisponível; nunca lança). */
  recentContests(lottery: LotteryId, limit: number): Promise<number[]>;
  /** Para sitemap.ts: todos os concursos existentes ([] se indisponível). */
  allContests(lottery: LotteryId): Promise<{ contest: number; drawDate: string }[]>;
}
```

### 2.3 Semântica dos estados

| Situação | `getLatest` | `getByNumber(n)` | `listRange(p)` |
|---|---|---|---|
| Snapshot íntegro e em dia | `ok` | `ok` se 1 ≤ n ≤ último; senão `not-found` | `ok` se 1 ≤ p ≤ totalPages; senão `not-found` (`requested = p`) |
| Íntegro, mas a ingestão está atrasada | `stale` (`ingest-overdue`) | `ok` (concurso passado não fica desatualizado) | p = 1: `stale`; p > 1: `ok` |
| Snapshot novo falhou na verificação, mas existe um último bom em memória | `stale` (`integrity-last-good`) | `stale` | `stale` |
| Sem snapshot, ou falha sem último bom | `unavailable` | `unavailable` | `unavailable` |

- **Regra de desatualização (`ingest-overdue`):**
  - com `nextDrawDate`: o último concurso é `stale` quando, no fuso `America/Sao_Paulo`, já passou das **23:59 do dia de `nextDrawDate`** e não existe o concurso `nextContest` (cobre os sorteios das 21h e dos domingos às 11h);
  - sem `nextDrawDate`: `stale` se `checkedAt` tiver mais de 4 dias;
  - concurso `parcial` há mais de 24 h também é `stale`;
  - `expectedContest` vale `nextContest`, ou `null` se não houver.
- **Leitura e cache em memória:**
  - a cada chamada o service faz `stat` do `meta.json`, que é barato. Só relê e reverifica quando `mtime` ou `sha256` mudam;
  - **corrida com o escritor:** se o sha256 de `draws.json` não bater com o manifesto, espera 50 ms e tenta de novo uma vez. Se falhar de novo, aplica a falha fechada (D23): mantém o último bom em memória (`stale`, `integrity-last-good`), marca o `/api/health` como `degraded` e registra o log `snapshot.integrity_failed`.
- **Validação de entrada:**
  - `contest` e `page` chegam ao service já como inteiros, e o parsing de string é feito nas rotas (§3.2 e §6);
  - o service rejeita não inteiros com `RangeError`, o que é bug de quem chamou e não estado de dados.
- **Nunca:**
  - devolver `data` em `not-found` ou `unavailable`;
  - "completar" campo ausente com valor padrão que pareça resultado;
  - fazer fetch para a CAIXA a partir do service. O request-path só lê o volume (P3 do docs/00).

## 3. `GET /api/resultados/[loteria]/[numero]`

Arquivo: `src/app/api/resultados/[loteria]/[numero]/route.ts`. É uma rota fina sobre o `DrawService` e é uma das duas únicas rotas de API (a outra é `/api/health`; D22).

### 3.1 Entrada

| Parâmetro | Regra | Erro |
|---|---|---|
| `loteria` | **Id canônico exato** (`megasena`), via `getById` com `enabled === true`. Não aceita slug, maiúsculas nem espaços. | 404 `lottery-not-found` |
| `numero` | `^[1-9][0-9]{0,5}$` (1–999999, sem zero à esquerda, sinal, ponto ou espaço) **ou** o literal `ultimo` | 400 `invalid-contest` |
| `numero` acima do último concurso | concurso que ainda não existe | 404 `contest-not-found` (com `lastContest`) |
| Query string | ignorada (não muda a resposta nem o cache) | — |
| Método | só `GET`/`HEAD` (o Next responde 405 aos demais) | 405 |

**Privacidade (P1):** a URL e a resposta não contêm aposta. O teste sentinela (C3) verifica que toda requisição do conferidor casa com `^/api/resultados/megasena/([1-9][0-9]{0,5}|ultimo)$`, sem query string e sem corpo.

### 3.2 Resposta

```jsonc
// 200 (state ok | stale)
{
  "apiVersion": 1,
  "state": "ok",                       // ou "stale"
  "stale": null,                       // ou { "reason": "ingest-overdue", "expectedContest": 3086 }
  "draw": { /* Draw do §1.2, exatamente */ },
  "snapshot": { "lastContest": 3085, "checkedAt": "2026-11-12T22:41:07-03:00" }
}
// erro (400 | 404 | 503)
{ "apiVersion": 1, "error": { "code": "invalid-contest" | "lottery-not-found" | "contest-not-found" | "unavailable",
                              "message": "texto curto em pt-BR", "lastContest": 3085 /* só em contest-not-found */ } }
```

### 3.3 Status e headers

| Caso | Status | `Cache-Control` |
|---|---|---|
| Concurso `completo` **e** `verifiedOfficial` | 200 | `public, max-age=3600, s-maxage=86400` (sem `immutable`, porque a reconciliação ainda pode corrigir) |
| Concurso `parcial` ou não verificado | 200 | `public, max-age=60, s-maxage=60` |
| `ultimo` | 200 | `public, max-age=60, s-maxage=120` |
| `invalid-contest` | 400 | `no-store` |
| `lottery-not-found` / `contest-not-found` | 404 | `public, max-age=60` |
| `unavailable` | 503 + `Retry-After: 300` | `no-store` |
| Rate limit (Traefik) | 429 | gerado pelo proxy, com corpo que não é JSON. O cliente trata 429 como erro genérico com "tentar novamente". |

- **Headers fixos:**
  - `Content-Type: application/json; charset=utf-8` e `X-Content-Type-Options: nosniff`;
  - `Cross-Origin-Resource-Policy: same-origin` e **nenhum** `Access-Control-Allow-*`, então não há CORS;
  - a CSP da classe API (`default-src 'none'; frame-ancestors 'none'`) já vem do `proxy.ts`.
- **Renderização:** a rota é dinâmica e lê o snapshot em memória a cada requisição. Não usa ISR, e o cache de borda fica a cargo do `Cache-Control`.
- **Rate limit:** é responsabilidade do **middleware Traefik** em `/api/*` (D11, critério M5). Sugestão de partida: 60 req/min por IP real, burst 20, excluindo `/api/health`. Não há limitador na aplicação no MVP, porque instância única atrás do proxy não confia em `X-Forwarded-For` próprio.
- **Logs:** registram método, rota normalizada, status e duração. Nunca registram query string nem IP completo no log da aplicação.

## 4. CLI de ingestão (`scripts/ingest.ts`)

### 4.1 Forma e execução (D26, atualiza a forma da D22)

- **Código:**
  - fonte em `scripts/ingest.ts`, que só faz o parsing de argumentos e chama `src/data/ingest/*`;
  - compilação por `tsc -p tsconfig.cli.json` (`module`/`moduleResolution: nodenext`, saída CommonJS em `dist/cli/`) no stage `build` do Dockerfile, pelo script `npm run build:cli`;
  - a imagem final copia `dist/cli/` e o `zod`, que o standalone já traça porque o service o usa.
- **Execução** na tarefa agendada do Coolify, dentro do mesmo container: `node dist/cli/scripts/ingest.js <comando> --lottery=megasena`. Continua sem endpoint HTTP (D22).
- **Ambiente local:** `npm run ingest -- <comando> …` compila e executa, com `DATA_DIR=./.data` (gitignored, dentro do repositório).
- **Dockerfile e `package.json`** são do adm-eng (§8, passo L0).

### 4.2 Comandos

| Comando | O que faz | Rede |
|---|---|---|
| `auto` | O que a tarefa agendada roda a cada 10 min: executa `latest` só dentro da janela (dia de `nextDrawDate`, entre 20:00 e 23:59, ou 11:00–14:00 aos domingos) e roda `refresh-partial` e `reconcile` se houver pendências. Fora da janela não faz nada e sai com código 0. | 0 a ~25 req |
| `latest` | Busca o último concurso. Se for maior que o salvo, busca os que faltam em ordem crescente, no máximo 20 por execução e com ≥ 1 s entre requisições. | ≤ 21 req |
| `contest --number=N` | Busca um concurso específico, para correção pontual. | 1 req |
| `backfill --from-api --start=A --end=B` | **Carga inicial do histórico (D30)**: cerca de 1 req a cada 5 s, só da CAIXA oficial (sem fallback comunitário no backfill), retomável porque grava em lotes de 50. O primeiro carregamento completo leva ~3,1 mil req (≈ 4,3 h). | B−A+1 req |
| `refresh-partial` | Rebusca concursos com `status: 'parcial'`. | ≤ 3 req |
| `reconcile` | Confere na CAIXA os concursos com `verifiedOfficial=false`, no máximo 10 por execução. Se baterem, marca `true`. Se divergirem, prevalece o oficial e sai o log `reconcile.divergence`, que é um alerta. | ≤ 10 req |
| `verify` | Somente leitura: confere sha256, schema e consistência do snapshot. Sai com 0 ou 4. | 0 |
| `unlock --force --expect-token=<token>` | **Comando EXPLÍCITO de operador para lock órfão (reauditoria N1 + veredito final — a recuperação automática foi eliminada)**. Sem lock: código 0. Com lock: mostra pid/host/idade/token de quem detém; **sem `--force` RECUSA (código 64) sem tocar no arquivo**. Com `--force`: **dono com pid VIVO no MESMO host RECUSA SEMPRE (código 64, sem exceção)** — finalize o processo; o token conferido no ARQUIVO MOVIDO (`rename` para `lock.unlocking-<uuid>` + releitura) só apaga se bater com `--expect-token`; token divergente → devolve sem sobrescrever e sai com **código 5**, de modo que dois unlocks concorrentes têm no máximo um remoção e nenhum apaga lease novo. **Procedimento operacional: PARAR o timer/cron de ingestão (quiescência) antes de qualquer unlock** (docs/06 §3.4). Nunca automático. | 0 |

- **Flags comuns:** `--lottery=megasena` (allowlist de ids, obrigatória), `--dry-run` (busca e valida sem gravar), `--data-dir` (padrão `$DATA_DIR`, caminho absoluto) e `--now=<ISO>` (só em teste, para simular a janela).
- **Nada vem de variável de ambiente além de `DATA_DIR`.** Hosts, caminhos e limites ficam fixos em código (D11/B5).

### 4.3 Rede (D11, M1)

- **Fontes, em ordem:** `ALLOWED_SOURCES` (`src/data/sources/hosts.ts`): `caixaPrimary` → `caixaSecondary` → `communityGuidi` → `communityLoteriasApi`, com URL montada só a partir de constantes e de `numero` inteiro.
  - A ordem do docs/00 §3.1 punha o Heroku antes do guidi. Aqui o **guidi vem antes** porque o formato bruto dele é idêntico ao da CAIXA e reaproveita o schema. A troca é registrada na D26.
- **Cliente HTTP:**
  - usa `node:https`, sem dependência nova. O `lookup` customizado **recusa IPs privados, de loopback, link-local, CGNAT e de metadata** depois da resolução DNS, o que evita TOCTOU;
  - exige porta 443 e não segue redirect (3xx vira erro);
  - timeout de 10 s e corpo limitado a 1 MB para JSON (XLSX fora da Fase 02, D30), abortando ao passar do limite;
  - envia `Accept: application/json` e `User-Agent: portal-loterias-ingest/1` (genérico, sem contato) e nenhum header customizado (docs/01: o preflight falha);
  - concorrência 1 por modalidade, garantida pelo lock.
- **Tratamento de respostas:**
  - **HTTP 500** da CAIXA para um concurso significa "indisponível". Passa para a próxima fonte, e se todas falharem não é erro fatal;
  - **4xx/5xx de todas as fontes** encerram com código 2, sem gravar, e o site continua com o último dado (D10).
  - O retry é só para o próximo host, sem loop, e a próxima tentativa fica para a próxima execução agendada, o que faz papel de backoff natural.

### 4.4 Onde e como grava (D23)

```
$DATA_DIR/megasena/draws.json   # { schemaVersion: 1, lottery, draws: Draw[] }  (0640)
$DATA_DIR/megasena/meta.json    # manifesto (0640)
$DATA_DIR/megasena/.lock        # O_EXCL; { token, pid, hostname, startedAt, renewedAt, command };
                                # NUNCA é tomado automaticamente (reauditoria N1: fail-closed);
                                # lock órfão → operador: `ingest unlock --force` (docs/09 §4.2)
```
O diretório `$DATA_DIR/megasena/` tem permissão `0750` e dono `node`.

Manifesto (`meta.json`):
```ts
{
  schemaVersion: 1, lottery: 'megasena',
  sha256: string,                 // hex de draws.json (bytes exatos gravados)
  count: number, firstContest: number, lastContest: number,
  lastFetchedAt: string,          // fetchedAt do concurso mais novo
  checkedAt: string,              // última execução de ingestão SEM erro (base do 'stale')
  partialContests: number[], unverifiedContests: number[],
  generator: { cli: '1', schema: 1 }
}
```

**Sequência de escrita:**
1. Adquire o lock por **criação exclusiva (`wx`, O_EXCL)** com lease de posse (token + pid + hostname + startedAt/renewedAt). Se já existe, **sai com código 5 indicando quem detém (pid/host/idade) e NUNCA toma o lock** — nem lease vencido, nem dono morto, nem de outro host (reauditoria N1: todo mecanismo de tomada automática abre corrida; desenho fail-closed). O heartbeat é **`utimes` no próprio arquivo** — atualiza só o mtime (frescura real), **nunca reescreve conteúdo** (veredito final: escrita de conteúdo, por caminho ou por descritor, pode sobrescrever um lease alheio trocado na janela); o release faz **rename atômico para nome único e confere o token no arquivo movido** antes de apagar (token alheio é devolvido sem sobrescrever); o `persist` reconfere a posse imediatamente antes de gravar. Lock órfão é resolvido pelo operador com `unlock --force --expect-token=<token>` (§4.2), **com quiescência do cron antes (docs/06 §3.4)**.
2. Lê e verifica o snapshot atual. Se a verificação falhar, **aborta com código 4**, porque gravar por cima de um snapshot corrompido não é permitido. A recuperação é por `backfill` ou backup.
3. Faz merge em memória. Para o mesmo `contest`, aplica as regras de idempotência:
   - concurso idêntico: nada muda;
   - `parcial → completo` ou `fallback → oficial`: substitui;
   - `completo`/oficial já gravado que **difere** de um oficial novo: não substitui, registra o log `ingest.official_changed` e sai com código 3.
4. Grava `draws.json.tmp-<pid>`, faz `fsync` e depois `rename`.
5. Grava `meta.json.tmp-<pid>`, faz `fsync` e depois `rename`.
6. Faz `fsync` do diretório e libera o lock no `finally`.

### 4.5 Saída e códigos

- **stdout:** **uma linha JSON por evento**. Alguns exemplos: `{"ts":…,"level":"info","event":"ingest.fetched","lottery":"megasena","contest":3085,"source":"caixa-oficial","bytes":1834}`.
  - A última linha é sempre `ingest.summary`, com `{ added, updated, partial, unverified, durationMs, exitCode }`.
  - O log nunca inclui o payload inteiro.
- **Códigos de saída:**

| Código | Significado | Ação do Coolify |
|---|---|---|
| 0 | ok (inclusive "nada novo" e "fora da janela") | — |
| 2 | todas as fontes falharam (nada gravado) | notificação se repetir 3× seguidas |
| 3 | payload rejeitado (schema/consistência) ou dado oficial alterado | notificação imediata |
| 4 | snapshot existente falhou na verificação (falha fechada) | notificação imediata; health `degraded` |
| 5 | lock ocupado | — (próxima execução) |
| 64 | uso inválido (argumento/flag) | notificação |

## 5. Conferência pura no cliente

### 5.1 Assinaturas

```ts
// src/lotteries/megasena/rules.ts  (domínio puro; importável pelo Client Component)
export const megaSenaRules: LotteryRules;   // id 'megasena', universe 1–60, pick 6–20, drawSize 6

megaSenaRules.validate(bet: Bet): { valid: true } | { valid: false; errors: ValidationError[] };
megaSenaRules.check(bet: Bet, draw: Draw): CheckOutcome;
```

- **`validate`** devolve **todos** os erros encontrados, cada um com `field: 'numbers'` e uma mensagem em pt-BR pronta para `aria-live`. Os casos de erro:
  - não inteiro;
  - fora de 1–60;
  - repetido (a mensagem cita a dezena);
  - menos de 6 ou mais de 20 dezenas.
- **`check`** pressupõe uma aposta válida. Se receber uma inválida, lança `RangeError` (falha fechada); a UI só chama `check` depois de `validate` dar `valid: true`. Além disso, `check`:
  - **não muta** a entrada, não faz I/O, não usa `Date`, aleatoriedade nem log, e é determinística;
  - não guarda nada e não tem efeito colateral. O estado da aposta fica só no componente React e é limpo no `pagehide` (D21).

### 5.2 Saída (`CheckOutcome` da Fase 02)

```ts
export interface CheckOutcome {
  games: number;                    // C(n, 6): 1, 7, 28, …, 38.760
  hits: number;                     // k = |aposta ∩ sorteio|, 0..6
  matchedNumbers: number[];         // dezenas acertadas, crescente (destaque na UI)
  wins: TierWin[];                  // SEMPRE as 3 faixas, em ordem 1,2,3 (count pode ser 0)
  prizeStatus: 'oficial' | 'em-apuracao';   // 'em-apuracao' quando draw.status = 'parcial'
  estimatedTotalCents: number | null;       // Σ count × unitPrizeCents; null se em apuração
}
export interface TierWin {
  tier: 1 | 2 | 3;
  hits: 6 | 5 | 4;                  // rótulo da UI: Sena / Quina / Quadra
  count: number;                    // C(k,h) · C(n−k, 6−h)  (D14, g = pick.min = 6)
  unitPrizeCents: number | null;    // prizeCents oficial da faixa; null se em apuração (D9/D20)
}
```

- **Contagem analítica:** com `n` dezenas e `k` acertos, `count(h) = C(k,h)·C(n−k, 6−h)` para h ∈ {6, 5, 4}. O cálculo usa `winCounts(n, k, rules.pick.min, [6,5,4])`, que já existe em `core/combinatorics.ts`.
- **O prêmio nunca sai de percentual (D20).** Quando `count > 0` e a faixa oficial tem `winners = 0`, o que só acontece na sena acumulada, `unitPrizeCents` é o `prizeCents` oficial, que vale 0. A UI mostra "acumulou: sem rateio nesta faixa", nunca uma estimativa.
- **`estimatedTotalCents`** é só uma estimativa e sai com aviso: "o comprovante oficial é o bilhete/CAIXA" (D9).

### 5.3 Valores esperados (oráculo manual do adm-eng, conferido contra C(n,k))

| n | k | games | Sena | Quina | Quadra |
|---:|---:|---:|---:|---:|---:|
| 6 | 6 / 5 / 4 / 3 | 1 | 1 / 0 / 0 / 0 | 0 / 1 / 0 / 0 | 0 / 0 / 1 / 0 |
| 7 | 6 / 5 / 4 | 7 | 1 / 0 / 0 | 6 / 2 / 0 | 0 / 5 / 3 |
| 8 | 6 / 5 / 4 | 28 | 1 / 0 / 0 | 12 / 3 / 0 | 15 / 15 / 6 |
| 15 | 6 / 5 / 4 | 5.005 | 1 / 0 / 0 | 54 / 10 / 0 | 540 / 225 / 55 |
| 20 | 6 / 5 / 4 / 3 | 38.760 | 1 / 0 / 0 / 0 | 84 / 15 / 0 / 0 | 1.365 / 525 / 120 / 0 |

## 6. Cache (D24) e SEO dos dados

| Rota | Fonte | `revalidate` | Pré-render | Estado → resposta |
|---|---|---|---|---|
| `/` e `/mega-sena` | `getLatest` | 120 s | nenhum no build (ver abaixo) | `ok`: resultado. `stale`: resultado **com aviso datado** "atualização pendente" (D10). `unavailable`: página 200 "resultados temporariamente indisponíveis", `noindex`, sem números. |
| `/mega-sena/concurso/[numero]` | `getByNumber` | 600 s | `generateStaticParams` = `recentContests(50)` | `numero` fora de `^[1-9][0-9]{0,5}$` → `notFound()`. `not-found` → `notFound()` (404 real). `unavailable` → página 200 `noindex` "indisponível" (**nunca** 404, que o Google gravaria como inexistente). |
| `/mega-sena/historico` (p. 1) | `listRange(1)` | 120 s | — | o mesmo critério da linha acima |
| `/mega-sena/historico/pagina/[n]` | `listRange(n)` | 3600 s | nenhum | n = 1 → 308 para `/mega-sena/historico`. Fora da faixa → 404. |
| `/mega-sena/conferir` | `getLatest`, ou `getByNumber(?concurso=N)` | dinâmico, `no-store` (D21) | — | O `Draw` vem embutido no SSR. Com `unavailable`, o conferidor mostra o volante desabilitado e a mensagem "sem resultado oficial disponível para conferir", **sem conferir contra nada**. |
| `sitemap.ts` | `allContests` | 3600 s | — | Lista todos os concursos que **existem no snapshot**, com `lastmod = drawDate`. Com `unavailable`, lista só as páginas estáticas e não falha. |

**Política de pré-render** (D28):
- O volume `/app/data` **não existe no `docker build`**, então ali `recentContests` devolve `[]` e nada é pré-renderizado com dados. O ISR gera cada página na primeira visita e a guarda no cache. Em build local ou de CI com `DATA_DIR` populado por fixture real, os 50 mais recentes são pré-renderizados.
- **Nenhuma página é gerada para concurso que não existe no snapshot.** O número de URLs indexáveis é igual ao número de concursos reais (cerca de 3,1 mil), e `dynamicParams = true` só atende números que existem. O restante dá 404 real.
- **Canonical** é o path sem query. Estados `stale` continuam indexáveis, porque o dado é real e está datado. Estado `unavailable` usa `noindex`.
- **JSON-LD** na página do concurso: `BreadcrumbList` e um `Event` com nome e data do sorteio, sem inventar campos.
- **Atribuição:** "Fonte: Loterias CAIXA" quando `verifiedOfficial`. Fora disso, o rótulo é "espelho comunitário, confirmação oficial pendente" (M1).

## 7. Plano de testes

**Fixtures:**
- Só com **concursos reais**. Cada arquivo fica em `tests/fixtures/megasena/<numero>.<fonte>.json`, com a resposta bruta byte a byte, acompanhado de um `<numero>.<fonte>.meta.json` com `{ url, fetchedAt, sha256, httpStatus }`.
- Fixture mínima obrigatória: `3084.caixa.json` (docs/01 §1).
- O op-logica também captura:
  - um concurso **acumulado**;
  - um **especial** (Mega da Virada);
  - o **mesmo 3084 dos dois espelhos**;
  - um concurso **parcial**, capturado numa noite de sorteio (P2).
- **Proibido:** fixture "parecida" ou editada à mão, salvo nos testes de rejeição. Nesse caso o arquivo se chama `*.adulterado.json` e o teste afirma que **nada foi gravado**.

| Nível | Casos |
|---|---|
| Schema e adapter | `3084` → `Draw` campo a campo (inclui `prizeCents` 328794991, 2834440 e 51866, e `drawDate` `2026-11-10`). Campo usado removido ou com tipo trocado → rejeitado. Campo desconhecido extra → aceito. `\u0000` → normalizado. Rateio vazio → `parcial`. Acumulado incoerente com `winners` → rejeitado. |
| Conferência (aposta sintética × sorteio real 3084: `06 14 22 30 31 37`) | **6:** `[6,14,22,30,31,37]` → 1/0/0. **7:** `+40` → 1/6/0 (T5). **8:** `[6,14,22,30,31,40,41,42]` → 0/3/15 (T27). **15, k=6:** sorteadas `+[1,2,3,4,5,7,8,9,10]` → 1/54/540. **15, k=4:** `[6,14,22,30,1,2,3,4,5,7,8,9,10,11,12]` → 0/0/55. **20, k=6:** T26 → 1/84/1.365. **20, k=5:** `[6,14,22,30,31,1,2,3,4,5,7,8,9,10,11,12,13,15,16,17]` → 0/15/525. **20, k=3** → 0/0/0. `prizeStatus`/`unitPrizeCents` com o rateio oficial; com o mesmo `Draw` marcado `parcial` → `em-apuracao` e `null`. |
| Validação (T28) | 61, 0, repetida, 5 e 21 dezenas, não inteiro → mensagens específicas. `check` com aposta inválida → `RangeError`. |
| Propriedade (fast-check, D14) | Analítico = `expandBet` (oráculo só de teste) para n ≤ 12. `Σ games por nº de acertos = C(n,6)`. `hits ≤ min(n,6)`. Determinismo e não mutação da entrada. |
| Repository/service | Estados da §2.3: snapshot ausente, adulterado (1 byte trocado), truncado, sha divergente durante rename (retry) e último bom em memória. `stale` com `--now` simulado antes e depois de `nextDrawDate 23:59 BRT`. `not-found` acima do último. Página fora da faixa. |
| CLI | Lock (2 execuções simultâneas → uma sai com código 5). Gravação atômica (kill entre tmp e rename → snapshot antigo íntegro). Permissões 0750/0640. Idempotência (2× `latest` = mesmo sha). `parcial → completo`. Fallback com a CAIXA simulada fora do ar → `verifiedOfficial=false`. `reconcile` igual e divergente. Oficial alterado → código 3, nada gravado. Janela do `auto` guiada por `nextDrawDate` (D17). |
| Rede/SSRF (M1) | Redirect recusado, timeout, corpo > 1 MB abortado, host resolvendo para 10.x/127.x/169.254.169.254/::1 recusado, URL fora da allowlist impossível de montar (teste de tipo e de runtime). Servidor HTTP local de teste, sem rede externa no CI. |
| API (§3) | Tabela de entrada (`0`, `01`, `-1`, `1.5`, `1e3`, `%20`, `MEGASENA`, `mega-sena`, `9999999`, `ultimo`) → status e corpo exatos. Headers de cache por caso. Sem `Access-Control-Allow-Origin`. HEAD. |
| E2E (Playwright, com `DATA_DIR` de fixture real) | `/mega-sena` mostra 3084 com os valores do repositório. `/mega-sena/concurso/3084` e um número inexistente (404). Histórico p. 1 e p. 2. Conferidor marcando 7 dezenas → 1 sena e 6 quinas. Estados `stale` e `unavailable` renderizados sem números. **Teste sentinela** (C3, docs/05). |

**Cobertura:** ≥ 95% em `src/lotteries/**`, a meta do C3. Em `src/data/**` a meta é ≥ 90%.

## 8. Divisão de trabalho e ordem

**Passo L0 (adm-eng, quando o manager liberar):**
- adicionar `zod` (versão exata, revisando os scripts de install) e os scripts `build:cli`/`ingest`;
- criar o `tsconfig.cli.json`;
- ajustar o Dockerfile para copiar `dist/cli/`;
- adicionar a regra de lint "sem `@/` no código da CLI" e o boundary `src/data/**` ↛ cliente;
- registrar D26–D29 no docs/00.

| Ordem | op-logica | Bloqueia | Pode andar em paralelo com |
|---|---|---|---|
| **L1** | Ajustes do §0 em `types.ts` e `src/data/types.ts` (interfaces da §2.2), **só tipos**, num PR pequeno e revisado primeiro | **Tudo do front** (é o contrato que ele compila) | — |
| L2 | `megasena/rules.ts` (`validate`/`check`) + testes do §7 (conferência, validação, propriedade) | C3 (o conferidor real) | L3, L4 e todo o front |
| L3 | `megasena/schema.ts` + adapter + consistência + fixtures reais | L4 e L5 | L2, front |
| L4 | `repository/read.ts` + `service.ts` (estados) + `createFixtureRepository` para testes/E2E | Páginas C2 com dados reais | L5, front (que usa o fixture repo) |
| L5 | `sources/http.ts` (SSRF) + `repository/store.ts` (lock, atomic, manifesto) + CLI (`latest`, `contest`, `refresh-partial`, `reconcile`, `verify`, `auto`) | Aceite do C1 | L2, front |
| L6 | `route.ts` da API (§3) + testes | Troca de concurso no conferidor sem recarregar | front |
| L7 | Backfill pela API a ~1 req/5 s (D30) + validação cruzada de 30 + 5 concursos (C1) | Histórico completo e sitemap | L6 |

**op-front:**
- depois do L1 pode construir C2 e C3 inteiros contra o `createFixtureRepository`, que serve **só fixtures reais**, e contra a assinatura de `check`;
- só depende do L2 para o teste final do conferidor e do L4 para trocar o fixture repo pelo service real, o que é uma linha.

**Revisão:**
- o adm-eng revisa cada PR de L1–L5 e confere à mão o desdobramento n = 7, 10, 15 e 20 (C3);
- o auditor-seg revisa L5 (rede e escrita) e L6 (API).

## 9. O que a UI consome (alinhamento com o adm-design, dispatch ctx_abc6354c68a6)

| Tela | Dado | Estados que a UI precisa desenhar |
|---|---|---|
| `ContestCard` / `/mega-sena` | `contest`, `drawDate`, `numbers` (formatadas com 2 dígitos na UI), `accumulated` ("ACUMULOU"/"SAIU O PRÊMIO"), `prizes[]` (descrição, ganhadores, valor), `nextContest`/`nextDrawDate`/`nextEstimateCents`, `source` (rótulo oficial ou espelho), `fetchedAt` | `ok`; `stale` (faixa de aviso datada "atualização pendente — último resultado de dd/mm"); `parcial` (badge "rateio em apuração", sem valores); `unavailable` (sem bolas nem números, com mensagem e "tentar mais tarde") |
| Página do concurso | idem + `location`, `winnerLocations` (opcionais; se ausentes, a seção some), links anterior/próximo (`contest ± 1`, se existirem) | `ok`, `parcial`, `unavailable`; 404 para inexistente |
| Histórico | `DrawSummary[]`, paginação (`page`, `totalPages`) | `ok`, `stale` (p. 1), `unavailable`, 404 fora da faixa |
| Conferidor | `CheckOutcome` (§5.2): `matchedNumbers` para o destaque, `wins` sempre com as 3 faixas, `games`, `prizeStatus`, `estimatedTotalCents` | **carregando** (só ao trocar de concurso via API), **erro** (API 4xx/5xx/429: mantém o concurso anterior, mostra o erro e "tentar novamente"), **indisponível** (volante desabilitado), **validação** (mensagens do `validate` em `aria-live`), **parcial** (acertos sim, valores "em apuração"), "não premiado" (todas as faixas com count 0) |

**Diferenças em relação à proposta do adm-design (msg_88fbc5c51d6e, docs/10). Vale este documento:**
1. **Retorno do service.** O service devolve `DataState<T>` (§2.2), **não** `T | null`. Com `null` não dá para distinguir `not-found` (404), `unavailable` (página `noindex`) e `stale` (aviso datado), e a UI precisa desenhar os três de formas diferentes.
2. **Identificador da loteria.** Os métodos recebem `LotteryId`. A página resolve o slug com `getLottery(slug)` (R2: só o slug exato) e passa `module.id` adiante.
3. **Nomes e paginação.**
   - O método é `getByNumber`, não `getByContest`.
   - `listRange(lottery, page)` usa `pageSize` **fixo em 20**, porque um tamanho variável multiplicaria as URLs canônicas.
   - Cada item é um `DrawSummary`, não um `DrawResult` completo.
4. **Navegação.** Não há `getContestNav`: `prev`, `next` e o último concurso saem de `snapshot.firstContest`/`lastContest` (§2.2), sem I/O extra.
5. **Valores e ordem.**
   - Os valores são em centavos: `nextEstimateCents` e `prizes[].prizeCents` (D27).
   - `prizes` vem ordenado por `tier` 1→3.
   - `source` traz também `url`.

**Componentes:**
- **`Ball`/`BallButton`:** a UI recebe inteiros e faz o `padStart(2,'0')` sozinha. O leitor de tela lê o número ("seis"), não "zero seis" (docs/02 §5).
- **`PrivacySafeZoneBadge`:** o texto "Nenhuma aposta é transmitida" é verdadeiro pelo contrato do §3.1 e só deve virar garantia publicada depois do teste sentinela (C5).
- **Ação "Todos os concursos da história"** (docs/02 §3.2): fica **fora** da Fase 02, porque é intervalo de concursos, que pertence ao C4.

## 10. Pendências críticas e riscos da Fase 02

| # | Pendência / risco | Impacto | Tratamento proposto | Dono |
|---|---|---|---|---|
| **P1** | **Acesso da VPS à CAIXA não verificado** (gate de saída do C0). A Fase 02 exclui VPS. | Alto: em produção a ingestão pode cair só em espelho (`verifiedOfficial=false` permanente) | Fase 02 roda e testa **localmente** com fixtures e com ingestão real a partir da máquina de dev. O go-live (C5) continua bloqueado por esse gate. | manager |
| **P2** | **Formato real do rateio em concurso parcial** nunca foi observado (só payloads completos) | Alto: a heurística do §1.2.4 pode classificar errado | Capturar o payload numa noite de sorteio (dezenas antes do rateio), salvar como fixture e ajustar a regra antes do aceite do C1. Até lá, formato desconhecido **rejeita** (falha fechada), sem adivinhar. | op-logica |
| **P3** | `indicadorConcursoEspecial` não aparece no excerto do 3084 | Médio: `special` errado na Mega da Virada (que não acumula) | Capturar o payload completo de uma Mega da Virada. Se o campo não existir, decidir a regra com o manager, sem inferir pela data. | op-logica |
| ~~P4~~ | **Decidido (D30, manager, 2026-11-12):** backfill pela API a ~1 req/5 s (≈ 4,3 h, uma vez, retomável). Não entra parser XLSX nem dependência nova (M4). O XLSX fica como otimização futura, sujeita à revisão do auditor-seg. | — | Resolvido | — |
| P5 | Sem dados no `docker build` → nada pré-renderizado na imagem | Baixo: a primeira visita de cada página paga o render (só leitura de JSON local) | Aceito (D28). Opcional: um aquecimento por GET local após o deploy, fora da Fase 02. | — |
| P6 | Ponto flutuante nos valores (R$) | Médio: soma errada no `estimatedTotalCents` | Centavos inteiros (D27). Teste com os valores do 3084. | op-logica |
| P7 | Fuso e datas: `drawDate` lido como UTC vira o dia anterior | Médio | Datas só `YYYY-MM-DD`, sem `new Date` na UI, e regra `stale` calculada em `America/Sao_Paulo`. | op-logica / op-front |
| P8 | Mudança de formato do JSON da CAIXA | Alto | Schema `looseObject` estrito nos campos usados → código 3 + alerta, e o site segue com o último dado (D10). | op-logica |
| P9 | Sorteio adiado gera `stale` falso | Baixo | O texto é neutro ("atualização pendente"), e o sorteio adiado traz `nextDrawDate` nova no concurso seguinte. | — |
| P10 | ISR guarda em cache uma página `unavailable` por até 120 s | Baixo | Aceito. `noindex` e 200 nesse estado, nunca 404. | op-front |
| P11 | Rate limit só existe atrás do Traefik (não no dev) | Baixo na Fase 02 | Testado no gate M5 (C0/C5). Fora do escopo local. | auditor-seg |
| P12 | Espelhos comunitários podem divergir em campos (`valorPremio` arredondado etc.) | Médio | O adapter normaliza para o mesmo `Draw`, o `reconcile` compara campo a campo, e o oficial prevalece. | op-logica |
| P13 | Dependência do C0 etapa 2 (E2E do op-front) ainda aberta | Bloqueante para iniciar | Nenhuma implementação antes da liberação do manager. L1 é o primeiro PR depois dela. | manager |

---
*Fontes: docs/00 §3–§4 e §11; docs/01 §1–§5 (payload real `megasena/3084`, coletado em 12/11/2026); docs/05 C1–C3; docs/07 §2 e §14; docs/08 M1–M4; código atual em `src/lotteries/core/*`, `src/data/sources/hosts.ts` e `Dockerfile`.*
