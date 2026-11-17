# 12 — Contrato das modalidades além da Mega-Sena

> Responsável: **adm-eng** · 2026-11-12 · Base: docs/07 (regras, preços, casos T6–T25), docs/09 (contratos de dados da Fase 02), docs/01 (fontes), código atual em `src/lotteries/**` e `src/data/**`.
> **Escopo (decisão do usuário, acima do "só Mega-Sena"):** Lotofácil, Quina, Lotomania, Dupla Sena, Timemania, Dia de Sorte e +Milionária, além da Mega-Sena, com volante interativo realista. O visual do volante é do **docs/11** (adm-design); este documento define só o que a lógica, os dados e a UI consomem.
> **Continua fora de escopo:** Super Sete, Loteca, Federal, conferidor múltiplo/teimosinha, AdSense, deploy e VPS.
> **Regras que continuam valendo:** nenhuma captura de rede sem aval do manager (§6 só LISTA o que falta), o backfill L7 continua suspenso, nenhum dado fictício e nenhuma dependência nova.

---

## 0. Princípio: reaproveitar, não duplicar

A Mega-Sena já tem o pipeline completo. As outras sete modalidades entram pelos MESMOS pontos, sem um segundo pipeline:

| Peça | Hoje (Mega) | Para as 8 modalidades |
|---|---|---|
| `LotteryModule` / registry | um módulo | um módulo por pasta, registrado no `MODULES` (§3) |
| `winCounts(n, k, g, tiers)` | `[6,5,4]` | **sem mudança de código**: já cobre `g ≠ drawSize` (Lotomania 50/20, Timemania 10/7) e a faixa `h = 0` (Lotomania). As contagens das 7 modalidades foram verificadas por força bruta no §2.9 |
| `validateBet`/`checkBet` | específicos da Mega | viram um **motor genérico** `core/check.ts`, guiado pela configuração `LotteryRules`. O `rules.ts` de cada modalidade é só configuração. A Mega migra para o motor sem mudar a saída (os testes atuais são a regressão) |
| schema Zod / adapter | específicos da Mega | **fábricas** parametrizadas, com um ajuste por modalidade só onde o payload difere (§4) |
| `read.ts` / `store.ts` / `run.ts` / `fixture.ts` / CLI | importam `megasena/*` diretamente | despacham pelo registry (`getById(id)`), sem `if (lottery !== 'megasena')` (§5) |
| `DrawService`, `DataState`, API, ISR, sitemap | genéricos por `LotteryId` | sem mudança de contrato. Há dois ajustes pontuais: o filtro do sitemap e a regex do teste sentinela (§5.4) |

---

## 1. Ajustes nos tipos (`src/lotteries/core/types.ts`)

São mudanças pequenas e compatíveis. Hoje só a Mega usa esses tipos, e a migração dela é trivial.

```ts
/** Faixa premiável. `tier` = `listaRateioPremio[].faixa` do payload oficial (confirmado por fixture, §6). */
export type TierRule =
  | {
      kind: 'hits';
      tier: number;
      /** Acertos de dezenas que premiam (Lotomania tem a faixa 0). */
      hits: number;
      /** Dupla Sena: sorteio da faixa. */
      draw?: 1 | 2;
      /** +Milionária: acertos de trevo aceitos na faixa (ex.: [2], [1], [0, 1]). */
      trevos?: readonly (0 | 1 | 2)[];
      /** Rótulo pt-BR estático da UI ("15 acertos", "Quina", "5 + 2 trevos"). */
      label: string;
    }
  | { kind: 'extra'; tier: number; label: string }; // Time do Coração / Mês da Sorte

export interface TierWin {
  tier: number;
  kind: 'hits' | 'extra';
  hits: number | null;              // null na faixa de extra
  draw?: 1 | 2;
  trevos?: readonly number[];
  label: string;
  count: number;
  unitPrizeCents: number | null;
}

export interface CheckOutcome {
  games: number;                    // C(n, g) × C(t, 2) na +Milionária; 1 na Lotomania e na Timemania
  hits: number;                     // acertos no 1º (ou único) sorteio
  matchedNumbers: number[];         // idem
  wins: TierWin[];                  // TODAS as faixas, na ordem de `prizeTiers`
  prizeStatus: 'oficial' | 'em-apuracao';
  estimatedTotalCents: number | null;
  perDraw?: { draw: 1 | 2; hits: number; matchedNumbers: number[] }[]; // Dupla Sena: sempre os 2
  hitsTrevos?: number;              // +Milionária (0–2)
  matchedTrevos?: number[];
  hitExtra?: boolean;               // Timemania / Dia de Sorte
}

export interface LotteryRules {
  // ...campos atuais (universe, pick, drawSize, prizeTiers, price, validate, check)
  /** Extra da aposta. Para time e mês, min = max = 1 (obrigatório, como no bilhete real). */
  extra?: {
    kind: 'team' | 'month' | 'trevos';
    min: number;
    max: number;
    universe: { min: number; max: number };
  };
  /** +Milionária: pares (dezenas, trevos) permitidos (P17). Ausente = todas as combinações. */
  allowedCombos?: readonly { numbers: number; trevos: number }[];
}
```

- `TierRule.trevos: number | 'any<2'` (nunca usado) passa a ser um conjunto explícito. Assim, "1 ou nenhum trevo" é `[0, 1]` e "3 + 1 trevo" é `[1]`.
- A Mega ganha `kind: 'hits'` e `label` nas 3 faixas. O hack `tier = 7 − h` do `rules.ts` sai: o motor usa a tabela `prizeTiers`.
- `DrawResult` **não muda**: `secondNumbers`, `trevos` e `extra` já existem.
- `DrawSummary` (docs/09 §2.2) ganha `secondNumbers?`, `trevos?` e `extraLabel?`, para o histórico e o `ContestCard`.

## 2. Regras por modalidade (pure, `src/lotteries/<id>/rules.ts`)

### 2.1 Motor genérico (`src/lotteries/core/check.ts`, puro, importável pelo cliente)

```ts
export function validateNumericBet(bet: Bet, rules: LotteryRules): ValidationResult;
export function checkNumericBet(bet: Bet, draw: DrawResult, rules: LotteryRules): CheckOutcome;
export function countGames(bet: Bet, rules: LotteryRules): number; // a UI usa no contador e no preço
```

**`validate`** devolve TODOS os erros, com mensagens em pt-BR prontas para `aria-live` (mesmo padrão da Mega, docs/09 §5.1):
- dezenas: inteiras, dentro de `universe`, sem repetição, quantidade entre `pick.min` e `pick.max`. Se `min = max`, a mensagem é "marque exatamente 50";
- extra: `team`/`month` obrigatório, inteiro dentro de `extra.universe`; trevos: 2–6, distintos, de 1 a 6;
- `allowedCombos`, quando existir;
- campo que a modalidade não tem (ex.: `trevos` numa aposta da Quina) é **erro**, nunca ignorado;
- números exibidos com 2 dígitos via `String(n).padStart(2, '0')`, para a Lotomania mostrar "00".

**`check`:**
- pressupõe aposta válida e lança `RangeError` se não for (falha fechada), como hoje;
- `g = rules.pick.min` é o tamanho do jogo simples (R1);
- para cada sorteio `d` (1 ou 2): `k_d = |bet ∩ d|` e `N_d = winCounts(n, k_d, g, hitsDasFaixas(d))`;
- +Milionária: `T = winCounts(t, kt, 2, [0, 1, 2])`, com `t` trevos marcados e `kt` acertados;
- `games = C(n, g) × (trevos ? C(t, 2) : 1)`;
- contagem por faixa:
  - faixa `hits`: `count = N_draw(h) × (tier.trevos ? Σ_{j ∈ tier.trevos} T(j) : 1)`;
  - faixa `extra`: `count = hitExtra ? games : 0`. Pela **D33**, aposta múltipla = soma das simples, e cada jogo simples leva o mesmo mês ou time;
- `estimatedTotalCents = Σ count × prizeCents(tier)`. Um concurso `completo` sem a faixa é inconsistência e lança erro; `parcial` vira `em-apuracao` com valor `null` (D9/D20).

### 2.2 Tabela de configuração

Preços verificados em 12/11/2026, em centavos (D27), com `validFrom = '2026-11-12'` e `sourceUrl` = landing oficial da modalidade, igual à Mega.

| id | universe | pick (g = min) | sorteio | faixas `hits` (label) | extra | preço |
|---|---|---|---|---|---|---|
| megasena | 1–60 | 6–20 | 6 | 6 Sena · 5 Quina · 4 Quadra | — | 600 |
| lotofacil | 1–25 | 15–20 | 15 | 15 · 14 · 13 · 12 · 11 | — | 350 |
| quina | 1–80 | 5–15 | 5 | 5 Quina · 4 Quadra · 3 Terno · 2 Duque | — | 300 |
| lotomania | **0–99** | **50–50** | 20 | 20 · 19 · 18 · 17 · 16 · 15 · **0** (7 faixas) | — | 300 |
| duplasena | 1–50 | 6–15 | 6 + 6 | 6 · 5 · 4 · 3 **em cada sorteio** (`draw: 1` e `draw: 2`) | — | 300 |
| timemania | 1–80 | **10–10** | 7 | 7 · 6 · 5 · 4 · 3 | `team` 1–80, obrigatório; faixa `extra` | 350 |
| diadesorte | 1–31 | 7–15 | 7 | 7 · 6 · 5 · 4 | `month` 1–12, obrigatório; faixa `extra` | 250 |
| maismilionaria | 1–50 | 6–12 | 6 + 2 trevos | 10 faixas da matriz (§2.8) | `trevos` 2–6 de 1–6 | 600 |

O **número `tier`** de cada faixa é o `faixa` do `listaRateioPremio` oficial. Ele só é fixado no código **depois** da fixture real (P16); até lá, os testes de regras usam concursos `parcial`, nos quais o tier não importa.

### 2.3 Lotofácil
- O jogo simples tem 15 dezenas e o sorteio tem 15, então `g = drawSize`, como na Mega.
- Com 20 dezenas marcadas, `k ≥ 10` sempre.
- Casos de teste: T6–T8 (docs/07 §14).

### 2.4 Quina
- Mesmo caso da Mega: `g = drawSize = 5`, aposta múltipla de 5 a 15 dezenas.
- Casos de teste: T9–T11.

### 2.5 Lotomania (0 acertos)
- Aposta fixa de 50 dezenas, sorteio de 20: `g = 50 ≠ 20`.
- `winCounts(50, k, 50, tiers)` dá 1 na faixa `h = k`. Com `k = 0`, a faixa **0 acertos** vale 1 (`C(0,0) × C(50,50)`).
- Com `k` entre 1 e 14, nenhuma faixa premia (15 acertos EXISTE e premia — P14 resolvido).
- **Domínio:** `"00"` → `0` (D13). O volante real põe o 00 no fim (depois do 99); isso é apresentação (docs/11), o domínio usa 0..99.
- **P14 RESOLVIDO (3.1-A):** o `listaRateioPremio` real (fixture `lotomania/2997`) tem **7 faixas**: 1 = 20, 2 = 19, 3 = 18, 4 = 17, 5 = 16, 6 = **15** e 7 = **0 acertos (zerado)**. O docs/07 (20–15 + 0) estava certo; a variante "16–20 e 0" não procede. NOTA para o adapter (3.1-B): concursos antigos tinham 6 faixas, SEM 15 acertos, e o zerado era a **faixa 6** (`lotomania/1`, 02/10/1999) — a numeração do zerado varia por época.
- **Aposta-espelho** (opcional, para a UI): função pura `mirrorBet(bet)`, o complemento em 0..99. É só mais uma aposta, conferida igual.
- Casos de teste: T12 e T13.

### 2.6 Dupla Sena (2 sorteios)
- A mesma aposta é conferida contra `numbers` (1º sorteio) e `secondNumbers` (2º sorteio).
- `perDraw` traz sempre os dois sorteios, e `wins` traz 4 faixas por sorteio, com `draw`.
- `hits`/`matchedNumbers` do topo referem-se ao 1º sorteio. A UI da Dupla **deve** renderizar `perDraw`.
- Prêmios dos dois sorteios **somam** no total estimado.
- Casos de teste: T14 e T15.

### 2.7 Timemania (time do coração) e Dia de Sorte (mês)
- **Timemania:** 10 dezenas fixas, sorteio de 7, então `g = 10`. Só a faixa `h = k` premia (k ≥ 3). A faixa extra vale 1 se `bet.extra === draw.extra.id`.
- **Dia de Sorte:** 7 a 15 dezenas, `g = 7`. O mês acertado rende `games = C(n, 7)` prêmios de mês (D33; P17 confirma no regulamento).
- Os dois comparam **ids**, nunca strings (D15).
- **Mês:** o adapter mapeia o rótulo do payload (`"Março"`) para 1–12. Normaliza com NFD, sem acento e sem diferença de caixa, contra a tabela fixa do calendário. Rótulo desconhecido gera `ConsistencyError`.
- **Time:** o id é a posição na **lista oficial de 80 times** (P15). Essa lista **não existe no repositório e não pode ser inventada**, e bloqueia o volante e o adapter da Timemania (§6).
- Casos de teste: T16–T19.

### 2.8 +Milionária (trevos)
- `games = C(n, 6) × C(t, 2)`.
- As 10 faixas são, em ordem (docs/07 §10):

| ordem | dezenas | trevos aceitos |
|---|---|---|
| 1 | 6 | `[2]` |
| 2 | 6 | `[0, 1]` |
| 3 | 5 | `[2]` |
| 4 | 5 | `[0, 1]` |
| 5 | 4 | `[2]` |
| 6 | 4 | `[0, 1]` |
| 7 | 3 | `[2]` |
| 8 | 3 | `[1]` |
| 9 | 2 | `[2]` |
| 10 | 2 | `[1]` |

- As faixas de dezenas são `winCounts(n, k, 6, [6, 5, 4, 3, 2])`.
- **P17:** confirmar na tabela oficial se toda combinação de 6–12 dezenas com 2–6 trevos é permitida. Se não for, preencher `allowedCombos`.
- Casos de teste: T23–T25.

### 2.9 Oráculo (verificado por força bruta em 2026-11-12)

O adm-eng enumerou **todos** os jogos de **todo** `n` da faixa permitida × todo `k` possível (e, na +Milionária, todo `t` de 2 a 6 × `kt` de 0 a 2) e comparou com a fórmula analítica. Não houve divergência nas 7 modalidades. Valores de referência para os testes (`expandBet` também tem de bater):

| modalidade | n (t) | k (kt) | games | contagem por faixa |
|---|---|---|---:|---|
| lotofacil | 16 | 15 | 16 | 15:1 · 14:15 · 13–11:0 |
| lotofacil | 20 | 15 | 15.504 | 15:1 · 14:75 · 13:1.050 · 12:4.550 · 11:6.825 |
| lotofacil | 20 | 11 | 15.504 | 11:126, demais 0 |
| quina | 7 | 5 | 21 | 5:1 · 4:10 · 3:10 · 2:0 |
| quina | 15 | 5 | 3.003 | 5:1 · 4:50 · 3:450 · 2:1.200 |
| lotomania | 50 | 0 / 17 / 14 | 1 | 0:1 / 17:1 / nenhuma |
| duplasena | 8 | 6 (1º) e 3 (2º) | 28 | 1º: 6:1 · 5:12 · 4:15 · 3:0 — 2º: 3:10 |
| duplasena | 15 | 6 | 5.005 | 6:1 · 5:54 · 4:540 · 3:1.680 |
| timemania | 10 | 7 / 3 + time | 1 | 7:1 / 3:1; time: 1 |
| diadesorte | 9 | 7 + mês | 36 | 7:1 · 6:14 · 5:21 · 4:0; mês: 36 |
| diadesorte | 15 | 7 | 6.435 | 7:1 · 6:56 · 5:588 · 4:1.960 |
| maismilionaria | 8 (3) | 6 (2) | 84 | faixas 1–10: 1 · 2 · 12 · 24 · 15 · 30 · 0 · 0 · 0 · 0 |
| maismilionaria | 6 (2) | 6 (0) | 1 | só a faixa 2 (6 + nenhum trevo): 1 |
| maismilionaria | 12 (6) | 6 (2) | 13.860 | 1 · 14 · 36 · 504 · 225 · 3.150 · 400 · 3.200 · 225 · 1.800 |

O teste de propriedade (fast-check) cobre as 8 modalidades: `check` analítico = soma de `expandBet`. O oráculo ganha a expansão de trevos (produto) e a conferência de cada jogo contra os 2 sorteios da Dupla.

## 3. `LotteryModule` e registry

Cada modalidade tem a pasta `src/lotteries/<id>/`, com `rules.ts`, `schema.ts`, `adapter.ts` e `index.ts`. A Timemania tem ainda `teams.ts` e a Dia de Sorte, `months.ts`, ambos puros e importáveis pelo cliente. O `LotteryModule` ganha o bloco de dados que hoje está espalhado em imports diretos da Mega (**D32**):

```ts
export interface LotteryModule {
  // ...atuais: id, slug, name, enabled, theme, seo, rules, schema, adapt
  /** Fallback loteriascaixa-api (formato próprio). */
  adaptCommunity?(raw: unknown, source: DrawSource, opts?: { nowIso?: string }): DrawResult;
  /** Snapshot: validação na leitura (D23). */
  drawSchema?: PayloadSchema;
  snapshotSchema?: PayloadSchema;
  assertConsistency?(draw: DrawResult, nowIso: string): void;
}
```

- **R4 estendido** (teste do registry): `enabled` ⇒ `rules`, `schema`, `adapt`, `adaptCommunity`, `drawSchema`, `snapshotSchema` e `assertConsistency` presentes, com `rules.id === id` e `DrawSchema.lottery === id`.
- **Gate de habilitação (D34):** cada módulo entra com `enabled: false` e só passa a `true`, num PR por modalidade, quando cumpre:
  - regras e oráculo verdes;
  - fixtures reais aprovadas;
  - schema e adapter verdes;
  - volante e páginas com E2E verde.

  `listEnabled()` continua sendo a única fonte de rotas, `generateStaticParams` e do sitemap.
- **Cliente:** o `src/components/confere/rules-client.ts` ganha uma entrada por modalidade, importando só `lotteries/<id>/rules`. A lint `CLIENT_LOTTERY_SERVER_RULE` já bloqueia registry, índice, schema e adapter de qualquer pasta. O adm-eng amplia a regra para a fábrica Zod do §4.

## 4. Schema e adapter do payload oficial

### 4.1 Fábricas

As fábricas ficam em `src/lotteries/core/caixa-schema.ts` (usa zod, é server/CLI only e a lint bloqueia no cliente):

```ts
makeCaixaPayloadSchema({ tipoJogo, drawSize, secondDraw?, trevos?, extraField? })
makeCommunityPayloadSchema({ loteria, drawSize, ... })
makeDrawSchema(rules)       // lottery literal, numbers (universe, length), secondNumbers?, trevos?, extra?, prizes.tier ≤ nº de faixas
makeSnapshotSchema(rules)
```

- O `adapter.ts` da Mega extrai para `core/adapt-common.ts` o que já é genérico: `brDateToIso`, `sanitizeText`, `reaisToCents`, `assertContestDateOrder`, `ConsistencyError`, `zodBrief`, a regra do parcial (P2) e o mapeamento de rateio.
- Cada `<id>/adapter.ts` só acrescenta o que difere: `secondNumbers`, `trevos`, `extra` e as regras de consistência própria.
- Os campos usados continuam estritos e os desconhecidos são ignorados (`looseObject`, P8). Concurso inválido é rejeitado inteiro.

### 4.2 Diferenças por modalidade

Todas são **hipóteses do docs/01** a confirmar pela fixture; nada vira código antes dela.

| id | `tipoJogo` | `listaDezenas` | campos próprios | consistência própria |
|---|---|---|---|---|
| lotofacil | `LOTOFACIL` | 15 | — | especial (Independência) não acumula? (P18) |
| quina | `QUINA` | 5 | — | especial (São João) (P18); **concurso 1 é de 1994**: o piso `year < 1996` do `brDateToIso` atual **rejeitaria** o histórico da Quina e vira parâmetro por módulo |
| lotomania | `LOTOMANIA` | 20, `"00".."99"` | — | números em 0..99 |
| duplasena | `DUPLA_SENA` | 6 | `listaDezenasSegundoSorteio` (6) | 2º sorteio: 6 distintos e ordenados; mapeamento faixa → (sorteio, acertos) (P16) |
| timemania | `TIMEMANIA` | 7 | `nomeTimeCoracaoMesSorte` = time (`"GUARANI /SP"`) | rótulo → id pela lista oficial (P15); desconhecido é rejeitado |
| diadesorte | `DIA_DE_SORTE` | 7 | `nomeTimeCoracaoMesSorte` = mês (`"Março"`) | rótulo → 1–12; desconhecido é rejeitado |
| maismilionaria | `MAISMILIONARIA` | 6 | `trevosSorteados` (2; formato bruto não verificado, P19) | 2 trevos distintos em 1..6 |

### 4.3 Regras comuns

- `nomeTimeCoracaoMesSorte` com `\u0000`×16 vira vazio, o que só é válido nas modalidades sem extra.
- A coerência "faixa 1 sem ganhadores ⇒ `acumulado`" e o "faixa ≥ 2 com ganhadores" da Mega são **heurísticas**. Ficam **ligadas por módulo só quando houver evidência de fixture**. Por padrão, a consistência exige apenas a estrutura: todas as faixas presentes em `completo`, inteiros ≥ 0 e sem duplicatas. Uma heurística estrita demais, sem evidência, bloquearia ingestão real (P22).
- Para fixar a data do concurso 1 de cada modalidade (`firstContestDate`), o valor tem de vir do payload real do concurso 1. Até lá vale só o piso por módulo. Datas de memória não entram no código.

## 5. Camada de dados, CLI, API e sitemap

O contrato não muda; mudam só os pontos de despacho.

### 5.1 `read.ts` / `store.ts` / `fixture.ts`
- Usam `getById(lottery)` com o bloco de dados do §3 no lugar de `megasena/schema` e `megasena/adapter`.
- O `if (lottery !== 'megasena')` vira "módulo sem bloco de dados ⇒ `snapshot-missing`".
- O fixture repository lê `tests/fixtures/<id>/`.
- Layout do volume: `.data/<id>/draws.json` + `meta.json`, igual ao atual (docs/09 §4.4).

### 5.2 `run.ts` / `scripts/ingest.ts`
- `adaptFor` despacha por `module.adapt` / `module.adaptCommunity`.
- `ALLOWED_LOTTERIES` passa a ser os ids com bloco de dados no registry (a CLI importa por caminho relativo, sem `@/`, D26).
- Hosts, taxa e códigos de saída **não mudam**:
  - ingestão serial, nunca paralela entre modalidades;
  - no máximo 1 req/5 s **global**;
  - 403, captcha ou ShieldSquare param a execução e são reportados.
- Os ids de cada modalidade nas URLs da guidi e da loteriascaixa (`/latest`, `/ultimo`) são confirmados pelas fixtures (§6).

### 5.3 API `/api/resultados/[loteria]/[numero]`
- Sem mudança: já usa `getById` + `enabled`.
- O `draw` passa a carregar `secondNumbers`, `trevos` e `extra`. São campos aditivos, então `apiVersion` continua 1.
- O teste sentinela de privacidade do C3 troca `megasena` por `(<ids habilitados>)`.

### 5.4 Sitemap (`src/app/sitemap.ts`, op-front) — D35
- Hub, conferidor e histórico de uma modalidade só entram se `allContests(id)` não estiver vazio.
- Hoje, uma modalidade habilitada sem backfill publicaria páginas `unavailable` (noindex) no sitemap.

## 6. O que falta capturar (NADA será capturado sem aval do manager)

**Taxa e regras da captura:**
- 1 req/5 s global; GET de leitura só nas URLs do docs/01 §1/§3;
- parada imediata em 403, captcha ou ShieldSquare;
- cada arquivo ganha `.meta.json` `{httpStatus, url, sha256, fetchedAt}`, como as fixtures da Mega;
- ferramenta reutilizável (fora do build e da imagem Docker): `node scripts/captura-fixtures.mjs <plano.json>`, onde `<plano.json>` lista `[{ "file", "url" }]`;
- o executor é o op-logica.

**Concursos-base** (os mesmos dos casos reais do docs/07 §14): Lotofácil 3826, Quina 7164, Lotomania 2997, Dupla Sena 3030, Timemania 2466, Dia de Sorte 1344 e +Milionária 405.

| # | O quê (por modalidade) | Para quê | GETs |
|---|---|---|---:|
| F1 | `<id>/<base>.caixa.json` (servicebus2) | schema, adapter, tier ↔ faixa (P16), formato dos trevos (P19), `tipoJogo`, rótulo do time/mês | 7 |
| F2 | `<id>/<base>.guidi.json` | fallback com formato bruto (D26) e id da modalidade na guidi | 7 |
| F3 | `<id>/<base>.loteriascaixa.json` | `adaptCommunity` (formato próprio: `trevos`, `timeCoracao`, `mesSorte`, 2º sorteio da Dupla) | 7 |
| F4 | um concurso **acumulado** por modalidade (se o base não for), escolhido pelo `acumulado` de F1 / `numeroConcursoAnterior` | o que vem em `valorPremio`/`numeroDeGanhadores` com 0 ganhadores (P22) | ≤ 7 |
| F5 | um concurso **especial**: Lotofácil da Independência, Quina de São João e Dupla de Páscoa de 2026 (número a localizar, ≤ 2 GETs cada) | `indicadorConcursoEspecial` por modalidade e "especial não acumula" (P18) | ≤ 9 |
| F6 | `<id>/1.caixa.json` (concurso 1) | data do concurso 1 (`firstContestDate`), piso de data (Quina em 1994) e formato antigo do payload | 7 |
| F7 | **Lista oficial dos 80 times da Timemania**, com a numeração do volante e a URL de origem. Candidatas: a landing ou o regulamento em `loterias.caixa.gov.br`, que **não está** na allowlist de ingestão (o manager decide se libera 1–2 GETs pontuais e manuais) | `teams.ts`, o volante e o adapter da Timemania (P15). **Sem isso a Timemania não habilita** | 1–2 |
| F8 | **(numa noite de sorteio)** payload **parcial** de uma modalidade diária (Lotofácil, Quina ou Dia de Sorte) | P2: formato real do rateio parcial (hoje é rejeitado, fail-closed) | 1–3 |

**Total:** cerca de 45–55 GETs, ou **≈ 5 min** a 1 req/5 s. F8 depende da janela do sorteio.

### 6.1 F7 — registro da tentativa (17/11/2026, ciclo 3.2-2; DECISÃO DO MANAGER: pendência)

Execução do op-logica (autorizada pelo manager, até 2 GETs manuais; 1 usado):

- **GET 1:** `https://loterias.caixa.gov.br/wps/portal/loterias/landing/timemania`
  → HTTP **200**, redirect para `https://loterias.caixa.gov.br/Paginas/Timemania.aspx`,
  83.330 bytes, `fetchedAt ≈ 2026-11-17T10:10:27-03:00`,
  `sha256 = 81f997fb717b31f80087c4511d215f4bba4969d266f4b64518f7647a75e56aba`
  (corpo mantido fora do repositório; nada foi gravado em `tests/fixtures/`).
- **Resultado:** a página **NÃO traz a lista dos 80 times**. A seção
  "Times do coração" apenas referencia fontes EXTERNAS no domínio
  `caixa.gov.br`, **fora da lista de URLs do docs/01 §7**:
  1. `https://www.caixa.gov.br/site/Paginas/downloads.aspx#categoria_606` — "Ranking do 'Time do Coração' - Timemania" (página de downloads);
  2. `http://www.caixa.gov.br/Downloads/loterias-timemania/ca-timemania-painel-052022.pdf` — PDF "Times do coração da Timemania" (painel datado **05/2022**, em `http`).
- **Decisão do manager (17/11/2026):** **NÃO autorizar** esses GETs — o PDF é
  um painel de 05/2022 (não é a lista vigente; nunca apresentar dado
  desatualizado como oficial), está em `http` (a CLI endurecida exige
  `https:`) e `www.caixa.gov.br/Downloads` fica fora da allowlist do docs/01
  (incluir host novo é decisão de segurança que vai ao usuário). **F7 fecha
  como PENDÊNCIA (P15 segue aberta):** a Timemania continua `enabled: false`
  (D34), sem `teams.ts` e sem lista de times; o F7 será reavaliado em outro
  ciclo. Os GETs autorizados de resultados da Timemania (F1–F6) foram
  executados normalmente (7 payloads + 7 `.meta.json` em `tests/fixtures/timemania/`; conferido pelo adm-eng em 17/11/2026).

Nenhuma fixture de E2E extra é necessária: um snapshot de 1 concurso, gerado pelo store a partir de F1, é contíguo e vale para o E2E de cada modalidade.

## 7. Backfill (L7 continua SUSPENSO)

| modalidade | concursos (base) | tempo a 1 req/5 s |
|---|---:|---:|
| Mega-Sena | 3.084 | 4,3 h |
| Lotofácil | 3.826 | 5,3 h |
| Quina | 7.164 | 9,9 h |
| Lotomania | 2.997 | 4,2 h |
| Dupla Sena | 3.030 | 4,2 h |
| Timemania | 2.466 | 3,4 h |
| Dia de Sorte | 1.344 | 1,9 h |
| +Milionária | 405 | 0,6 h |
| **Total** | **24.316** | **≈ 33,8 h** (29,5 h além da Mega) |

**Decisão do manager (P20).** Recomendo a **(b)**: entrega valor sem esperar 34 h e não exige dependência nova.
- **(a)** Backfill completo pela API (D30), serial e retomável, ao longo de ~1,5 dia.
- **(b) Janela recente primeiro:**
  - os últimos N concursos de cada modalidade (ex.: N = 50 dá 350 GETs, ≈ 30 min);
  - o snapshot aceita `firstContest > 1` sem lacunas (docs/09 §1.3), e o histórico completo vem depois, em lotes;
  - o sitemap e a navegação já usam `firstContest`.
- **(c)** Reabrir o XLSX oficial (8 GETs no total). Exige parser XLSX, o que é dependência nova (M4) e passa pelo auditor-seg.

## 8. Ordem de implementação e divisão

| Ordem | Quem | Entrega | Rede? | Bloqueia | Paralelo com |
|---|---|---|---|---|---|
| **N0** | adm-eng | este docs/12; D31–D35 no docs/00 após aprovação; lint (fábrica Zod banida no cliente) | não | — | — |
| **N1** | op-logica | §1 (tipos) + `core/check.ts` (motor) + migração da Mega para o motor. **Regressão: os testes atuais da Mega passam sem mudança de expectativa** | não | tudo | — |
| **N2** | op-logica | `rules.ts` das 7 modalidades (tiers com `tier` provisório) + testes T6–T25 (docs/07 §14, com concursos `parcial` montados com as dezenas reais) + oráculo do §2.9 + propriedade com `expandBet` | não | volantes | N3 |
| **N3** | op-logica | **capturas do §6, só com aval do manager** | **sim** | N4 | N2, N5a |
| **N4** | op-logica | fábricas de schema (§4.1) + adapter por modalidade + `tier` definitivo (P16) + consistência + `months.ts` / `teams.ts` (este só com F7) | não | N5b, habilitação | N6 |
| **N5a** | op-logica | §5: despacho por registry em read/store/run/fixture/CLI, com a Mega como único módulo com dados (regressão) | não | N5b | N2–N4 |
| **N5b** | op-logica | registrar os blocos de dados das 7 modalidades (ainda `enabled: false`) + testes com servidor local | não | habilitação | N6 |
| **N6** | op-front | volante realista por modalidade (docs/11) sobre `rules` + `countGames`; `CheckerResult` com `perDraw`, trevos e extra; páginas de concurso, hub e histórico com `secondNumbers`/`trevos`/`extra`; `Ball`/`Badge` por modalidade; filtro do sitemap (D35); `rules-client.ts` | não | habilitação | N2 em diante (volante só precisa de N2) |
| **N7** | op-logica + op-front | habilitar **uma modalidade por PR** (D34). Ordem sugerida: Quina e Lotofácil (iguais à Mega) → Dia de Sorte → Dupla Sena → +Milionária → Lotomania → Timemania (depende de F7) | não | — | — |
| **N8** | op-logica | backfill pela estratégia que o manager escolher (§7); **suspenso** | sim | sitemap completo | — |

**Revisão:**
- o adm-eng revisa cada PR, confere o oráculo do §2.9 e roda o pipeline completo com `.gate.lock`;
- o auditor-seg revisa N5a/N5b (despacho na CLI) e qualquer mudança de host ou URL.

**Testes de componente do op-front para as modalidades novas:**
- usam as fixtures F1 depois do N3;
- antes disso, só regras, com concursos `parcial` montados a partir das dezenas reais do docs/07 §14 (não há prêmio inventado).

## 9. O que a UI consome (para o docs/11)

- **Volante:** `rules.universe`, `rules.pick`, `rules.extra` (time, mês ou trevos), `countGames(bet, rules)` e `rules.price.value`, com o preço exibido = `games × price` (centavos, D27). `teams.ts` e `months.ts` são as listas do seletor.
  - Grade, cores, a posição do "00" na Lotomania e o seletor de 80 times são do docs/11.
  - **A aposta continua só em memória no cliente:** nada vai para URL, storage, log ou servidor (P1/D4).
- **Resultado:**
  - `CheckOutcome.wins[]` traz `label`, `count` e `unitPrizeCents`, na ordem das faixas;
  - `perDraw` vem na Dupla, `matchedTrevos`/`hitsTrevos` na +Milionária e `hitExtra` na Timemania e na Dia de Sorte;
  - `prizeStatus` + `estimatedTotalCents` com o aviso de estimativa (D9).
- **Concurso e histórico:** `Draw.secondNumbers`, `Draw.trevos` e `Draw.extra.label`. A tabela de prêmios usa a `description` oficial do rateio.
- **Tema:** token `lottery-<slug>` (D6), definido pelo docs/11 em `tokens.css`.

### 9.1 Requisitos do protótipo aprovado (`docs/referencia/volante-prototipo.html`, aprovado pelo usuário)

O protótipo usa dados de demonstração. Na versão real, cada item abaixo sai do domínio, e nada do protótipo é copiado como dado.

| Requisito do protótipo | Contrato real |
|---|---|
| Limites por modalidade (`min`/`top`/`fixo`, ex.: Lotomania "50 / 50") | `rules.pick` e `rules.extra`. Os limites do protótipo **conferem** com a tabela do §2.2 nas 8 modalidades. A UI bloqueia marcar além de `pick.max` (ou de 6 trevos) e nunca duplica a regra em constantes próprias |
| Mensagens de estado ("Marque mais N dezenas…", "Complete a escolha extra…", "Limite de N dezenas atingido") | Função pura `betProgress(bet, rules)` → `{ missingNumbers, missingExtra: 'team' \| 'month' \| 'trevos' \| null, atMax, valid }`, no `core/check.ts`. A mensagem final de erro continua sendo do `validate` |
| "Valor da aposta" | `countGames(bet, rules) × rules.price.value`, em **centavos** (D27), vindo da tabela oficial (`price.validFrom` + `sourceUrl`; o rótulo cita a data). É exibido **só quando `betProgress.valid`**: o protótipo calcula preço com trevos incompletos (`extraSel.size \|\| 2`), e isso não vai para o produto. Os preços-base do protótipo (600/350/300/300/300/350/250/600) **conferem** com o §2.2 |
| Surpresinha | Função pura `surpresinha(rules, randomInt)` com a fonte de aleatoriedade **injetada**: a UI passa `crypto.getRandomValues` com rejeição para não enviesar, e os testes passam um gerador determinístico. Ela preenche `pick.min` dezenas e o extra mínimo (1 time, 1 mês ou 2 trevos), e o resultado passa no `validate`. As `rules` continuam sem aleatoriedade |
| Seletor de time (protótipo: 13 nomes de demonstração) | **Não reaproveitar a lista do protótipo.** O seletor usa `teams.ts`, a lista oficial de 80 times (F7/P15). Sem ela, a Timemania não habilita (D34) |
| Mês (pílulas Jan–Dez) | `months.ts` (1–12, rótulos pt-BR completos para leitor de tela) |
| Trevos ☘ 1–6, de 2 a 6 | `rules.extra` (`trevos`, 2–6, universo 1–6) + `allowedCombos` (P17) |
| Conferência (o protótipo sorteia dezenas aleatórias) | Sempre contra o **concurso real** (`DrawService` / API, D29) pelo `rules.check`. Nunca há sorteio simulado no produto (sem dado fictício) |
| Lotomania começando em 00 (`ini: 0`) | O domínio é 0..99 (D13). Onde o 00 aparece no volante (início, como no protótipo, ou fim, como no bilhete físico) é decisão do docs/11

## 10. Decisões (APROVADAS pelo manager com OK do usuário em 2026-11-12; registradas no docs/00 §11 como D31–D36)

| # | Decisão |
|---|---|
| D31 | Conferência por **motor genérico** (`core/check.ts`) guiado pela configuração `LotteryRules`. O `rules.ts` de cada modalidade é só configuração, e `winCounts` é reaproveitado sem mudança (verificado no §2.9) |
| D32 | `LotteryModule` ganha o bloco de dados (`adaptCommunity`, `drawSchema`, `snapshotSchema`, `assertConsistency`). Dados e CLI despacham pelo registry, sem import direto de modalidade |
| D33 | Aposta múltipla = soma das apostas simples, **inclusive nos extras**: o mês acertado rende `C(n, 7)` prêmios, e os trevos multiplicam por `C(t, 2)`, com a faixa dada pelo par (dezenas, trevos). P17 confirma no regulamento |
| D34 | Habilitação **por modalidade** e só com o pacote completo (regras, fixtures, schema, adapter, UI e E2E). Até lá, `enabled: false` |
| D35 | O sitemap só lista as páginas de uma modalidade que já tem dados (`allContests` ≠ []) |
| D36 | Backfill por janela recente (N = 50 por modalidade); N8 suspenso até o release do manager (§7) |

## 11. Pendências

| # | Pendência | Impacto | Tratamento | Dono |
|---|---|---|---|---|
| P2 (estendida) | Formato do rateio parcial nunca observado, agora em 8 modalidades | Alto | Continua fail-closed; F8 numa noite de sorteio de modalidade diária | op-logica / manager (aval) |
| P3 → P18 | `indicadorConcursoEspecial` só foi confirmado na Mega (1 = normal, 2 = especial) | Médio | F5. Até lá, `special = false` fora da Mega e o campo bruto fica preservado | op-logica |
| **P14** | ~~Faixas da Lotomania: o docs/07 diz 20–15 + 0, o pedido cita 16–20 + 0~~ | **RESOLVIDO (3.1-A):** o `listaRateioPremio` real (fixture `lotomania/2997.caixa.json`) tem **7 faixas — 20, 19, 18, 17, 16, 15 e 0 acertos** (tiers 1–7). O docs/07 estava certo. Concursos antigos: 6 faixas, zerado = faixa 6 (`lotomania/1`) — adapter na 3.1-B | Resolvido |
| **P15** | Lista oficial dos 80 times da Timemania (ids e rótulos) inexistente no repositório | **Bloqueia a Timemania** | F7 tentada em 17/11/2026 (ciclo 3.2-2, §6.1): 1 GET manual na página oficial (HTTP 200) — a página NÃO traz a lista e apenas linka fontes em `caixa.gov.br` (fora do docs/01; painel PDF datado 05/2022). **Manager optou por não autorizar esses GETs: F7 fechou como PENDÊNCIA**; reavaliar em outro ciclo. Nada de lista montada de memória | manager / op-logica |
| **P16** | Número `faixa` de cada tier por modalidade (sorteio da Dupla, faixas de time e mês, faixa 0 da Lotomania) | **RESOLVIDO para Lotofácil, Quina e Lotomania (3.1-A):** tiers = `faixa` do `listaRateioPremio` real — Lotofácil 1–5 (15/14/13/12/11), Quina 1–4 (5/4/3/2), Lotomania 1–7 (20/19/18/17/16/15/0). Fixtures: `lotofacil/3826`, `quina/7164`, `lotomania/2997`. Restam Dupla/Timemania/Dia de Sorte/+Milionária (3.2/3.3) | op-logica |
| **P17** | Regulamento: contagem de prêmios de mês em aposta múltipla (D33) e combinações dezenas × trevos permitidas na +Milionária | Médio | Conferir a página oficial (docs/07 já cita as fontes) antes de habilitar | op-logica |
| **P19** | Formato de `trevosSorteados` no payload bruto da CAIXA (strings ou números) | Médio | F1 da +Milionária | op-logica |
| ~~P20~~ | **Resolvido (D36):** estratégia (b), janela recente de N = 50 por modalidade. A execução (N8) segue **suspensa** até o release explícito do manager | — | Resolvido | — |
| **P22** | Semântica de faixa com 0 ganhadores e de "acumulado" em cada modalidade | Médio | F4. Heurísticas por módulo só com evidência | op-logica |
| P23 | ~~Piso de data `year < 1996` no `brDateToIso` quebra a Quina (1994)~~ | **RESOLVIDO na base (3.1-A):** `brDateToIso(brDate, minYear?)` não tem mais piso fixo; a Mega passa 1996 explicitamente (comportamento inalterado). **Pisos por módulo entram nos adapters na 3.1-B**, confirmados pelas fixtures F6: Lotofácil 1 = 29/09/2003, Quina 1 = **13/03/1994**, Lotomania 1 = 02/10/1999 | op-logica (N1/N4) |
| P1 | Acesso da VPS à CAIXA não verificado | Alto (go-live) | Inalterado: fora do escopo | manager |

---
*Fontes:*
- *docs/07 §2–§10, §13–§14 (regras, preços de 12/11/2026, casos T1–T28);*
- *docs/01 §1–§5 (endpoints, campos, fallback);*
- *docs/09 (contratos L1–L7);*
- *código atual: `src/lotteries/core/{types,combinatorics,registry}.ts`, `src/lotteries/megasena/*`, `src/data/{repository,ingest,sources}/*`, `scripts/ingest.ts`, `src/app/sitemap.ts`, `src/components/confere/rules-client.ts`;*
- *oráculo do §2.9 recalculado por enumeração exaustiva neste dia.*
