# 14 — Fase 03: plano de expansão para todas as modalidades CAIXA

> Responsável: **adm-eng** · 2026-11-13 · Status: **aprovado pelo manager em 2026-11-13** (D37–D42 registradas no docs/00 §11; capturas S1–S4, L1–L4, FD1–FD4 e até 4 GETs de regulamento autorizadas, executadas só no início do respectivo ciclo). Ciclo 3.1 iniciado em 2026-11-13.
> Base: docs/00 (D1–D36), 01, 05, 07, 08, 09, 10, 11, 12, 13 e `docs/referencia/`. Este documento **não revoga** nenhuma decisão aprovada; propõe as decisões D37–D42 (§7) para o que o docs/12 não cobre (Super Sete, Loteca, Federal, Lotogol e outras).
> Escopo autorizado pelo usuário: resultados, histórico e conferência para Lotofácil, Quina, Lotomania (3.1), Dupla Sena, Timemania, Dia de Sorte (3.2), Super Sete, +Milionária (3.3), Loteca, Federal e outras ativas (3.4).
> Continua **fora**: AdSense/CMP, deploy, VPS Oracle, Fase 04, conferidor múltiplo/teimosinha (C4) e qualquer funcionalidade não listada aqui sem aprovação.

---

## 1. Estado real do repositório (verificado em 2026-11-13, 09:35–09:40 BRT)

### 1.1 Checks executados por mim

| Check | Resultado | Observação |
|---|---|---|
| `npm run format:check` | ✅ verde | — |
| `npm run typecheck` | ✅ verde | — |
| `npm run lint` | ✅ verde (`--max-warnings=0`) | — |
| `npx vitest run` | ❌ **377/379** às 09:35 → ✅ **379/379** às 09:44 | As 2 falhas dependiam do relógio (F2). Outro agente corrigiu às 09:43 (`fixture.ts`, `service.test.ts`, `e2e-snapshot.test.ts`); reexecutei depois disso |
| `format:check` depois de F1 | ❌ 9 arquivos de `src/data/` → ✅ | Com `src/data/` fora do `.gitignore`, o Prettier passou a checá-lo. Apliquei **só** `prettier --write src/data` (mecânico, sem mudança semântica) e reexecutei format, typecheck, lint e vitest: todos verdes |
| `npm run build` (com `.gate.lock`, liberado ao fim) | ✅ verde | 17 rotas, só `/api/health` e `/api/resultados` como API (D22 ok) |
| Playwright / Lighthouse | **não executados** nesta rodada | Não afirmo nada sobre E2E |

### 1.2 Falhas da Fase 02 encontradas

| # | Severidade | Achado | Evidência | Tratamento |
|---|---|---|---|---|
| **F1** | **CRÍTICO** (repositório) | O `.gitignore` tinha `data/` sem âncora, que ignorava também **`src/data/`**: os 12 arquivos da camada de dados (`store.ts`, `read.ts`, `run.ts`, `http.ts`, `service.ts`, `types.ts`, `hosts.ts`, `fixture.ts` e 4 testes) **não estão no commit `cdbbdaa`** nem aparecem no `git status`. Um clone limpo (ou o CI) quebra no typecheck e no build. As correções do docs/13 (lease, CIDR, fsync) também só existem no disco local. | `git check-ignore -v src/data/repository/store.ts` → `.gitignore:20:data/` | **Corrigido por mim** (config, adm-eng): `data/` → `/data/`. Agora `src/data/` aparece como `??` e precisa entrar no **próximo commit do manager**. Conferi: são só código e testes, sem dados nem segredos. |
| **F2** | ALTO (testes) | 2 testes são "bombas-relógio": `service.test.ts` (fixtureService) e `tests/unit/e2e-snapshot.test.ts` esperam `ok`, mas a fixture real 3084 traz `nextDrawDate = 2026-11-12`. Depois das 23:59 de 12/11 o `DataState` vira `stale` (D28, comportamento **correto**). O snapshot de E2E (3080–3084) também fica `stale`, e os E2E que esperam o estado `ok` provavelmente falham pelo mesmo motivo (não executado). | saída do vitest: `expected 'stale' to be 'ok'` | **Unitários corrigidos às 09:43** (379/379 verificado por mim às 09:44). **Ainda falta** conferir se os E2E que leem o snapshot 3080–3084 aceitam `stale` (o comentário do `build-e2e-snapshot.ts` diz que sim; não executei Playwright). É **pré-condição do 3.1**. |
| F3 | MÉDIO | D35 **não implementada**: `src/app/sitemap.ts` lista hub, conferidor e histórico de toda modalidade habilitada, mesmo sem concursos. | `sitemap.ts` linhas 28–36 | **op-front**, no PR de infraestrutura do 3.1 (§4.1), antes de habilitar qualquer modalidade. |
| F4 | MÉDIO | docs/13 **MEDIO-2 aberto**: não há teste E2E com aposta sentinela em `/conferir` **e** `/[loteria]/conferir`, nem após navegação de documento. | `tests/e2e/*.spec.ts` não têm sentinela nas duas rotas | **op-front** (pendente da Fase 02). Vira **gate** de cada habilitação da Fase 03 (§4). |
| F5 | MÉDIO | P23 aberta: `brDateToIso` ainda tem piso fixo `year < 1996`, que rejeitaria a Quina (1994). | `megasena/adapter.ts:37` | **op-logica**, no N4 do 3.1 (piso por módulo). |
| F6 | BAIXO (dívida) | `src/components/volante/config.ts` duplica `universe`, `pick`, `gameSize` e `price` das 8 modalidades. O próprio arquivo diz que isso sai quando os `rules.ts` existirem. | cabeçalho do `config.ts` | Cada PR de habilitação **remove** a duplicata da sua modalidade (o volante lê `rules`). Critério de aceite. |
| F7 | info | docs/13 ALTO-1, ALTO-2, MEDIO-1 e MEDIO-3 **têm código** no working tree (`readExisting` fail-closed, lease com token, classificação CIDR com IPv6 hex, `tryFsync` só best-effort no Windows), mas estão sem versionar (F1) e **sem a reavaliação do auditor-seg**. | `store.ts:38–64, 306–430`; `http.ts:64–200` | auditor-seg reavalia **depois** do commit que inclui `src/data/`. |
| F8 | info | Do docs/12 só o **N1** existe (tipos + motor `core/check.ts` + Mega migrada). Não há pasta de nenhuma das outras 7 modalidades, e as fixtures F1–F8 **não foram capturadas** (só existe `tests/fixtures/megasena/`). | `find src/lotteries` | Os ciclos 3.1–3.3 executam N2–N7 do docs/12 por modalidade. |

**Mega-Sena funcional?** Sim no código: build verde, as rotas existem e 377 testes passam, incluindo regras, motor, API, store e CLI. Ao fim desta rodada: format, typecheck e lint verdes, 379/379 no vitest e build verde. A ressalva é F1: o repositório **versionado** não builda sozinho até o próximo commit incluir `src/data/`. Não reexecutei E2E nem Lighthouse.

**Arquivos tocados nesta tarefa:**
- `.gitignore`: linha 20 → `/data/`, com comentário (config);
- `src/data/**`: só formatação Prettier;
- `docs/14-fase03-plano.md`: novo.

Nenhum `package.json`, CI, eslint, tsconfig, `next.config` ou `proxy.ts` foi alterado.

### 1.3 Pendências da Fase 02 que precisam fechar antes ou junto do 3.1

1. O commit do manager incluir `src/data/` (F1).
2. F2: unitários já corrigidos (379/379). Falta a prova do E2E com o snapshot `stale` (op-front, com `.gate.lock`).
3. MEDIO-2 (op-front) e a reavaliação do auditor-seg dos ALTOS/MÉDIOS do docs/13 (F7). Depois, a auditoria final da Fase 02.
4. O backfill N8 continua **suspenso** (D36), até liberação do manager.

---

## 2. Pesquisa das modalidades que o docs/12 não cobre

Fontes lidas em 2026-11-13 (só leitura de páginas oficiais, sem nenhum GET na API da CAIXA para as modalidades novas):
- `loterias.caixa.gov.br/Paginas/Super-Sete.aspx`, `Loteca.aspx` e `Federal.aspx`: HTTP 200;
- `Lotogol.aspx`: **HTTP 401**;
- `Paginas/default.aspx`.

O que **não** veio de página oficial está marcado como *secundário* ou *hipótese*.

### 2.1 Super Sete

| Item | Regra vigente (página oficial) | Diferença do docs/07 |
|---|---|---|
| Volante | 7 colunas × dígitos 0–9. O sorteio dá 1 dígito por coluna (repetição entre colunas é possível) | — |
| Marcação | Total de 7–21. **8–14 marcados ⇒ 1–2 por coluna; 15–21 ⇒ 2–3 por coluna** | confere |
| Jogos | Produto das marcações por coluna (máx. 3⁷ = 2.187) | confere |
| Preço | **R$ 3,00** por jogo. A tabela oficial vai de 8 → R$ 6 até 21 → R$ 6.561 (= 3 × produto) | o "inferido" do docs/07 agora está **confirmado pela tabela**. A própria página tem uma frase contraditória ("R$ 2,00 – um duplo", na seção de probabilidade). Vale a tabela, com `sourceUrl` e `validFrom` |
| Faixas | 7, 6, 5, 4 colunas e **3 colunas = prêmio fixo R$ 6,00** | confere |
| Rateio | 43,79% bruto; depois do fixo, 55% / 15% / 15% / 15% | só informativo (D20) |
| Sorteios | seg, qua e sex, 21h | confere |
| Extras | Surpresinha; **Teimosinha 3/6/9/12** | o docs/07 dizia "sem Teimosinha", o que está **errado** (corrigir o docs/07). Teimosinha está fora do escopo de qualquer jeito |

**Payload (hipótese a confirmar por captura):** `tipoJogo = SUPER_SETE` e `listaDezenas` com 7 strings de 1 dígito **na ordem das colunas** (o docs/07 cita `"5","8","1","3","8","2","0"` do concurso 920, via espelho comunitário). Ainda não está confirmado se a CAIXA ordena `listaDezenas` (o que destruiria a posição) ou se a ordem posicional vem em `dezenasSorteadasOrdemSorteio`. **Isso decide o adapter, e nenhum código sai antes da fixture.** O docs/01 registra um `500` de contingência no `supersete` sem número.

**Seguro fazer:** regras + conferência posicional (§3.2) + resultados + histórico. **Limitação documentada:** nenhuma.

### 2.2 +Milionária

Já está coberta pelo docs/12 §2.8 (trevos, D33). Continuam abertas P17 (combinações dezenas × trevos permitidas e contagem em aposta múltipla) e P19 (formato de `trevosSorteados`). Entra no 3.3 com o pacote do docs/12, sem contrato novo.

### 2.3 Loteca

| Item | Regra vigente (página oficial) | Diferença do docs/07 |
|---|---|---|
| Aposta | 14 jogos. Em cada um, 1 coluna (simples), 2 (duplo) ou 3 (triplo): **1** (mandante), **X** (empate) e **2** (visitante) | — |
| Preço | **R$ 2,00 por combinação**, aposta mínima **R$ 4,00 (dá direito a 1 duplo)**. Logo, uma aposta só com simples (1 combinação) **não é válida**: o mínimo é 2 combinações | confere |
| Máximo | Exemplo oficial: "3 triplos e 5 duplos = 864 apostas" (R$ 1.728). A tabela oficial tem linhas como "6 duplos = R$ 128", então o limite **não** é "≤ 5 duplos". O conjunto exato de pares (duplos, triplos) aceitos **precisa sair da tabela oficial** (P30) | o docs/07 não tinha limite |
| Faixas | **14 e 13 acertos** (a página oficial não traz faixa de 12) | o docs/07 lista "14, 13, 12", o que está **errado** (corrigir o docs/07) |
| Rateio | 55% bruto: 70% para 14, 10% para 13, 10% para final 0/5 e 10% para o especial. Loteca Especial: 90/10 | só informativo |
| Resultado | Vale o tempo regulamentar. Partida não realizada no período tem o resultado **definido por sorteio**. Competição suspensa: vale o placar da suspensão | — |
| Sorteio | Concurso semanal. Apostas até sábado 14h; resultado "no início de cada semana" | — |

**Fonte de dados: é o maior risco da Fase 03.** O docs/01 **não** lista `loteca` entre os ids da API oficial nem entre os da `loteriascaixa-api`: a lista dela tem 10 ids, sem Loteca. A hipótese, a confirmar por captura, é que `servicebus2…/api/loteca/{n}` exista, com uma lista de partidas (nome dos times, gols, sequência e campeonato) em vez de `listaDezenas`. Pode não existir fallback comunitário; a guidi espelha o formato bruto, mas não foi testada para a Loteca.

**Seguro fazer:**
- regras e conferência por palpite (§3.2);
- resultados e histórico **só se** a captura L1 confirmar a fonte oficial. Sem fallback, vale D10 (último dado oficial datado + "atualização pendente").

**Limitação documentada:**
- a partida decidida por sorteio é exibida com o resultado oficial e a nota "resultado definido por sorteio" **só se** o payload trouxer esse indicador. Caso contrário, mostra só o resultado, sem inferir;
- nomes de times vêm do payload (`sanitizeText`) e nunca de lista própria.

### 2.4 Loteria Federal

| Item | Regra vigente (página oficial) | Diferença do docs/07 |
|---|---|---|
| Bilhete | Número de **5 dígitos**, 10 frações. Prêmio proporcional às frações | o docs/07 dizia "6 dígitos", o que está **errado** ou é ambíguo; a fixture decide |
| Extrações e preço | Quartou (quarta) e Extração de Domingo: inteiro R$ 40 (fração R$ 4). ENRICOU (mensal, domingo) e Especial de Natal: R$ 100 (fração R$ 10) | o docs/07 tinha "não verificado"; agora está verificado |
| Prêmios | 1º–5º prêmios. Derivados: milhar, centena e dezena dos prêmios principais; aproximações anterior e posterior ao 1º; dezenas finais (3 anteriores e 3 posteriores à do 1º, exceto as aproximações); unidade do 1º | — |
| Rateio por faixa | **Não publicado na página** (só "60% bruto"). Valores por faixa não visíveis | — |
| Séries | Natal sorteia "nas duas séries". O critério de série nas demais extrações não está explicado | — |
| Venda | Bilhete físico em lotérica | — |

**Payload (hipótese):** `tipoJogo = FEDERAL`, os 5 bilhetes premiados em `listaDezenas` ou numa lista própria, e `listaRateioPremio` só com os 5 prêmios principais. É **desconhecido** se os valores dos prêmios derivados (milhar, centena, aproximação etc.) vêm no payload.

**Seguro fazer (proposta D40):**
- **3.4a:** resultados + histórico (5 bilhetes, valores oficiais por bilhete/série, extração);
- **3.4b:** conferência do **número do bilhete**, digitado e mantido só em memória como qualquer aposta (P1). Na v1 cobre o **prêmio exato (1º–5º)** e as categorias derivadas **cuja regra exata estiver no regulamento oficial**: a página resume, e o texto normativo precisa ser lido antes (P31);
- valor exibido só se vier no payload (D9/D20). Caso contrário: "seu bilhete se enquadra na categoria X; valor conforme a CAIXA", **sem valor inventado**.

**Limitações documentadas:**
- a fração não entra no cálculo: o valor é exibido por bilhete inteiro, com o aviso "proporcional às frações";
- série só se o payload a distinguir.

### 2.5 Lotogol

- A página oficial `Lotogol.aspx` responde **HTTP 401** (sem conteúdo público).
- Fontes secundárias (Wikipedia, notícias de 2019–2024) indicam que a CAIXA pôs a Lotogol em **"dormência"** em junho de 2019. Seriam concursos esporádicos, sem nenhum desde 2019, e o último regular seria por volta do 1054 (03/06/2019). **Esse número não foi confirmado em fonte oficial.**
- A API oficial não lista `lotogol` (docs/01).
- **Decisão proposta (D41):** **não implementar**. Registrar como "descontinuada/dormente desde 2019 (fonte secundária; página oficial 401)". Nenhuma rota, nenhum módulo e nenhum `LotteryId` novo. Reavaliar só se a CAIXA reativar, o que exige aprovação nova.

### 2.6 Outras modalidades ativas

- **Instantânea (raspadinha, física e digital em `instantanea.caixa.gov.br`):** está ativa e aparece na home oficial. **Não tem concurso, sorteio nem resultado público** (o prêmio está no bilhete). Não há o que exibir ou conferir: fica **fora** do escopo (D41), só como nota.
- **Concursos especiais** (Mega da Virada, Lotofácil da Independência, Quina de São João, Dupla de Páscoa, Loteca Especial, Federal de Natal/ENRICOU) **não são modalidades**: entram pelo `special`/extração do próprio módulo (P18 e F5 do docs/12).
- Não encontrei outra modalidade de sorteio ativa além das 11 do `LotteryId`. Ou seja, o `LotteryId` atual está completo, e Lotogol e Instantânea ficam de fora.

### 2.7 Correções que o op-logica deve fazer no docs/07

| Seção | Correção |
|---|---|
| §9 Super Sete | Preço R$ 3,00 **confirmado** pela tabela (não mais "inferido"); **há Teimosinha (3/6/9/12)** |
| §11 Loteca | Faixas **14 e 13** (sem 12); R$ 2,00 por combinação, mínimo de 2 combinações; limite pela tabela oficial (P30) |
| §12 Federal | Bilhete de **5 dígitos**, 10 frações; preços por extração |
| §1/§13 | Tabela-resumo alinhada aos itens acima |

---

## 3. Extensão do contrato (`LotteryModule` não numérico)

**Princípio:** **um** ponto de despacho no core, com um módulo por modalidade. Nada de `if (id === 'loteca')` espalhado pela UI, pelos dados ou pela CLI. O caminho numérico atual (D31) **não muda**, e a Mega e as 7 do docs/12 continuam no `checkNumericBet`.

### 3.1 Tipos (`src/lotteries/core/types.ts`)

```ts
/** Família da regra. Ausente = 'numeric' (compatível com a Mega e o docs/12). */
type RulesKind = 'numeric' | 'columns' | 'matches' | 'ticket';

// Aposta: união discriminada (vive só em memória, P1)
type Bet =
  | NumericBet                                  // = Bet atual (numbers, trevos?, extra?)
  | { kind: 'columns'; columns: number[][] }    // Super Sete: 7 × (1–3 dígitos 0–9)
  | { kind: 'matches'; picks: MatchPick[][] }   // Loteca: 14 × (1–3 de '1' | 'X' | '2')
  | { kind: 'ticket'; ticket: string };         // Federal: 5 dígitos, string (zeros à esquerda)
type MatchPick = '1' | 'X' | '2';

// DrawResult: campos ADITIVOS (`columns` já existe)
matches?: { seq: number; home: string; away: string;
            homeGoals: number | null; awayGoals: number | null;
            result: MatchPick; decidedByDraw?: boolean }[];   // Loteca; `result` derivado no adapter
tickets?: { prize: 1|2|3|4|5; number: string; series?: string }[]; // Federal
extraction?: { kind: 'quartou'|'domingo'|'enricou'|'natal'|'outra'; label: string }; // Federal, rótulo oficial

// LotteryRules vira união discriminada por `kind`
type LotteryRules = NumericRules | ColumnsRules | MatchesRules | TicketRules;
interface ColumnsRules { kind: 'columns'; id; columns: 7; digit: {min:0,max:9};
  perColumnByTotal: readonly { total: [number, number]; perColumn: [number, number] }[]; // 7:[1,1], 8–14:[1,2], 15–21:[2,3]
  prizeTiers: TierRule[]; price; }
interface MatchesRules { kind: 'matches'; id; matches: 14; minCombos: 2;
  allowedDoublesTriples: readonly { doubles: number; triples: number }[]; // da tabela oficial (P30)
  prizeTiers: TierRule[]; price; }                                          // 14 e 13
interface TicketRules { kind: 'ticket'; id; digits: 5;
  categories: readonly TicketCategory[]; }  // só as confirmadas no regulamento (P31)
```

- `TierRule` ganha o caso `{ kind: 'ticket'; tier; category: 'premio' | 'milhar' | 'centena' | 'dezena' | 'aproximacao' | 'dezena-final' | 'unidade'; ref?: 1|2|3|4|5; label }`.
- `TierWin.hits` continua sendo "acertos": colunas no Super Sete, jogos na Loteca e `null` no bilhete.
- **`CheckOutcome` é o mesmo** para as quatro famílias: `games`, `wins[]`, `prizeStatus` e `estimatedTotalCents` alimentam o mesmo `CheckerResult`. Os campos novos são opcionais:
  - `matchedColumns?: boolean[]` (Super Sete);
  - `matchedGames?: boolean[]` (Loteca);
  - `ticketMatches?: { category; ref? }[]` (Federal).

**Migração:**
- `NumericRules` = `LotteryRules` atual com `kind?: 'numeric'`;
- quem consome só a Mega não muda. O `rules-client.ts` passa a mapear `LotteryId → LotteryRules` (união);
- o typecheck obriga cada consumidor que lê `universe`/`pick` a estreitar por `kind`. É exatamente aí que o volante escolhe o componente certo (§3.4).

### 3.2 Motor (`src/lotteries/core/check.ts` + novos arquivos puros)

| Família | Arquivo | Conferência analítica | Reaproveita |
|---|---|---|---|
| numeric | `check.ts` (atual) | `winCounts(n,k,g,tiers)` (D14/D31) | inalterado |
| columns | `check-positional.ts` | Para a posição i, com m_i marcas e a_i ∈ {0,1} (o resultado está entre as marcas), o nº de jogos com h acertos = coeficiente de xʰ em **Π (a_i·x + (m_i − a_i))**. `games` = Π m_i | `combinatorics.ts` (BigInt/`MAX_SAFE_INTEGER`), `TierWin`, `CheckOutcome`, `expandBet` como oráculo |
| matches | `check-positional.ts` (**mesma função**) | idem, com i = jogo e m_i = nº de palpites. `games` = 2^duplos × 3^triplos | idem |
| ticket | `check-ticket.ts` | Comparação de string por categoria confirmada (prêmio exato, sufixos de 4/3/2/1 dígitos, ±1 do 1º, dezenas finais ±3), sem combinatória | `TierWin`, `CheckOutcome` |

- **Verificação já feita (adm-eng, 2026-11-13):** o polinômio foi comparado por **força bruta** com a enumeração de todos os jogos:
  - **todas** as 279.936 configurações do Super Sete (m_i ∈ {1,2,3} × a_i ∈ {0,1} em 7 colunas), com 0 divergência;
  - 3.000 configurações aleatórias da Loteca, com 0 divergência.
- **Valores de referência para os testes:**
  - Super Sete com 21 marcas e acerto nas 7 colunas: 7:1 · 6:14 · 5:84 · 4:280 · 3:560 (2.187 jogos);
  - Super Sete com 8 marcas (2 na coluna 1) e acerto nas 7: 7:1 · 6:1;
  - Loteca com 3 triplos e 5 duplos, todos acertados: 14:1 · 13:11. Isso confere com a lógica da tabela oficial "Quantidade de Prêmios a Receber"; o op-logica valida linha a linha contra a tabela (critério do 3.4).
- **Despacho único:** `validateBet(bet, rules)`, `checkBet(bet, draw, rules)`, `countGames`, `betProgress` e `surpresinha` fazem um `switch (rules.kind)` **só no core** e delegam ao arquivo da família. O `rules.ts` de cada modalidade continua sendo **só configuração** (D31). Uma aposta de família errada (ex.: `columns` contra rules `numeric`) gera **erro de validação**, nunca é ignorada.
- `surpresinha` (columns): 1 dígito por coluna com a mesma fonte injetada (`crypto.getRandomValues` com rejeição). Loteca e Federal **não têm** surpresinha no produto. O "Surpresinha" da Loteca da CAIXA é sorteio de palpites, e sugerir palpite de futebol está fora de escopo.

### 3.3 Dados (`LotteryModule`, bloco D32)

- As fábricas `makeCaixaPayloadSchema` e `makeDrawSchema` (docs/12 §4.1) ganham variantes **por família** em `core/caixa-schema.ts`: `columns` (7 dígitos posicionais), `matches` (lista de partidas) e `ticket` (5 bilhetes). O schema exato de cada uma só é escrito **depois** da fixture (mesma regra do docs/12 §4.2).
- `assertConsistency` por módulo:
  - Super Sete: 7 inteiros 0–9 e faixa fixa de 3 acertos = 600 centavos quando `completo`, se a fixture confirmar;
  - Loteca: 14 partidas, `seq` 1–14 sem repetição, `result` coerente com os gols, ou `decidedByDraw`;
  - Federal: 5 bilhetes de 5 dígitos, `prize` 1–5 sem repetição.
- `DrawSummary` ganha `columns?`, `matchesSummary?` (só a contagem de 1/X/2) e `tickets?`, para o histórico.
- **CLI, API e store:** sem mudança de contrato. `ALLOWED_LOTTERIES` continua sendo "ids com bloco de dados". Hosts, taxa e códigos de saída inalterados (D11/D26). Se a Loteca não tiver fallback comunitário, `adaptCommunity` fica **ausente** e o R4 estendido passa a aceitar a ausência só quando o módulo declara `fallback: 'none'`. Essa ausência é documentada e **revisada pelo auditor-seg**.

### 3.4 UI (consome o contrato, sem regra própria)

- O `VolanteBoard` escolhe o componente pelo `rules.kind`:
  - `numeric` → grade atual;
  - `columns` → `ColumnsVolante` (7 × 0–9);
  - `matches` → `MatchesVolante` (14 linhas 1/X/2, com os times do **próximo** concurso só se vierem de dado oficial; senão, "Jogo 1…14", sem nomes inventados);
  - `ticket` → `TicketInput` (campo de 5 dígitos, `inputmode="numeric"`).
- A Loteca precisa do concurso **em aberto** para mostrar os times do volante, e isso não é resultado. **Na v1 a conferência da Loteca é só contra concurso já apurado.** O volante usa os times do concurso escolhido (dado oficial do resultado) e não oferece "apostar".
- `CheckerResult` renderiza `wins[]` como hoje, mais os destaques opcionais (`matchedColumns`, `matchedGames`, `ticketMatches`).
- D21 continua igual: tudo em `(ferramentas)`, aposta e bilhete só em memória, limpos em `pagehide`.

---

## 4. Ciclos

### 4.0 Regras comuns a todos os ciclos

- **D34:** uma modalidade por PR de habilitação. Ordem do pacote: regras + oráculo → fixtures reais → schema/adapter → bloco de dados → volante/páginas → E2E → `enabled: true`.
- **Fechamento do ciclo:** implementação + testes + revisão do adm-eng (lógica, com o pipeline completo sob `.gate.lock`) + revisão do adm-design (UI) + auditoria do auditor-seg + aceite do manager.
- **Gate de privacidade por habilitação:** o teste sentinela (MEDIO-2) é parametrizado por `listEnabled()` e cobre `/conferir` e `/<slug>/conferir` em acesso direto e vindo de página informativa. A aposta/bilhete sentinela não pode aparecer em rede, URL, storage nem console.
- **SEO (D35):** o hub, o conferidor, o histórico e os concursos de uma modalidade só entram no sitemap com `allContests(id) ≠ []`. Isso vale para a home também: o cartão de uma modalidade habilitada sem dados mostra `unavailable` com `noindex` e **não** um placeholder numérico (P2).
- **Não há backfill neste plano.** Uma modalidade habilitada sem N8 terá só os concursos ingeridos pela CLI `latest` ou pelo snapshot de 1 concurso, que é contíguo e válido. O sitemap lista **só esses**. N8 continua suspenso (D36).
- **Capturas:** são executadas pelo op-logica, com GET de leitura só nas URLs do docs/01 §1/§3, a 1 req/5 s global, parando em 403/captcha/ShieldSquare, e com `.meta.json` `{httpStatus, url, sha256, fetchedAt}` em cada arquivo.

### 4.1 Ciclo 3.1 — Lotofácil, Quina e Lotomania

**Pré-condições:** §1.3 itens 1–2, e F3 com MEDIO-2 em andamento.

| Etapa | Quem | Entrega |
|---|---|---|
| 3.1-0 | op-logica + op-front | Fechar F2 (op-logica), F3 (sitemap D35, op-front) e MEDIO-2 (op-front). **PR próprio, sem modalidade nova** |
| 3.1-1 | op-logica | `rules.ts` das 3 modalidades (docs/12 §2.3–2.5); T6–T13 corrigidos (docs/00 §12) + oráculo do §2.9 + propriedade com `expandBet` |
| 3.1-2 | op-logica | **Capturas já autorizadas** (docs/12 §6) para as 3: F1, F2, F3, F4 (se o base não estiver acumulado), F5 (Independência e São João), F6 (concurso 1) e F8 (parcial, numa noite de sorteio da Lotofácil ou da Quina). ≈ 20 GETs |
| 3.1-3 | op-logica | Fábricas de schema (docs/12 §4.1), `core/adapt-common.ts`, adapters, `tier` definitivo (P16), **P14** (faixas da Lotomania pelo `listaRateioPremio`), P23 (piso por módulo), despacho por registry (N5a) e blocos de dados com `enabled: false` (N5b) |
| 3.1-4 | op-front | Volante por modalidade sobre `rules`, removendo a duplicata do `config.ts` (F6); "00" da Lotomania conforme o docs/11; `Ball`/tema; páginas genéricas sem `if` por modalidade |
| 3.1-5 | op-logica + op-front | 3 PRs de habilitação: **Quina → Lotofácil → Lotomania** |

- **Testes:** T6–T13; oráculo; propriedade; contrato de dados com F1/F2/F3 reais; parcial (F8) aceito **ou** rejeitado com teste documentando o formato; E2E por modalidade (hub, concurso, histórico, conferir) com snapshot de 1 concurso real; axe; sentinela.
- **Aceite:**
  - pipeline verde;
  - cobertura ≥ 95% em `src/lotteries/**`;
  - nenhuma alteração em página genérica além do registro (docs/05 C6+);
  - Lotomania com a faixa 0 testada com o concurso real 2997 (T13);
  - sitemap sem página vazia;
  - `config.ts` sem duplicatas das 3.
- **Capturas novas que peço ao manager:** **nenhuma**. Todas já estão autorizadas.

### 4.2 Ciclo 3.2 — Dupla Sena, Timemania e Dia de Sorte

| Etapa | Quem | Entrega |
|---|---|---|
| 3.2-1 | op-logica | `rules.ts` (docs/12 §2.6–2.7), `months.ts`, T14–T19, oráculo |
| 3.2-2 | op-logica | Capturas autorizadas F1–F6 para as 3 (Dupla de Páscoa em F5) + **F7** (lista oficial dos 80 times, até 2 GETs manuais) |
| 3.2-3 | op-logica | Adapters: `secondNumbers`, mês por NFD → 1–12, time pela lista F7 (`teams.ts`), P16 (faixa por sorteio e faixas de time/mês), P17 (contagem do mês em aposta múltipla, conferida no regulamento) |
| 3.2-4 | op-front | `perDraw` no `CheckerResult` (Dupla), seletor de mês e seletor de 80 times (só com `teams.ts`) |
| 3.2-5 | ambos | Habilitação: **Dia de Sorte → Dupla Sena → Timemania**. A Timemania **só** habilita com F7 (D34); sem F7, fica desabilitada e o ciclo fecha com as outras duas, com a pendência registrada |

- **Testes:**
  - Dupla premiando nos 2 sorteios e somando no total;
  - mês/time com aposta múltipla (D33);
  - rótulo desconhecido gera `ConsistencyError`;
  - T14–T19 reais.
- **Aceite:** igual ao 3.1, mais `teams.ts` com `sourceUrl` e data, sem nenhum nome de time escrito de memória.
- **Capturas novas:** nenhuma além das autorizadas. Se F7 falhar (401/403 na página oficial), **paro e reporto**; não há fonte alternativa sem novo aval.

### 4.3 Ciclo 3.3 — Super Sete e +Milionária

| Etapa | Quem | Entrega |
|---|---|---|
| 3.3-0 | op-logica (contrato: adm-eng revisa) | Tipos da §3.1 (união `kind`) e `check-positional.ts` com despacho único; regressão integral: as 8 modalidades numéricas sem mudar nenhuma expectativa |
| 3.3-1 | op-logica | `supersete/rules.ts` (`columns`, total 7–21, regra por coluna, faixas 7–3, preço 300) + T20–T22 + valores do §3.2 + propriedade (oráculo = enumeração, ≤ 2.187 jogos); `maismilionaria/rules.ts` (docs/12 §2.8) + T23–T25; P17 (combinações) e P19 |
| 3.3-2 | op-logica | **Capturas NOVAS (S1–S4, peço aval)** + F1–F6 já autorizadas da +Milionária |
| 3.3-3 | op-logica | Adapter do Super Sete (ordem posicional confirmada por S1), faixa fixa de R$ 6,00 conferida no rateio real |
| 3.3-4 | op-front | `ColumnsVolante` (7 × 0–9, roving tabindex por coluna, bloqueio pela regra por coluna via `betProgress`); trevos já previstos no docs/11 |
| 3.3-5 | ambos | Habilitação: **+Milionária → Super Sete** |

**Capturas novas que peço ao manager (Super Sete):**

| # | O quê | Para quê | GETs |
|---|---|---|---:|
| S1 | `supersete/920.caixa.json` (servicebus2) — concurso dos casos T20–T22 | schema, **ordem posicional** de `listaDezenas` × `dezenasSorteadasOrdemSorteio`, faixas, fixo de R$ 6 | 1 |
| S2 | `supersete/920.guidi.json` + `supersete/920.loteriascaixa.json` | fallbacks (formato e ordem das colunas) | 2 |
| S3 | um concurso acumulado do Super Sete (via `acumulado`/`numeroConcursoAnterior` de S1) | semântica de 0 ganhadores (P22) | ≤ 2 |
| S4 | `supersete/1.caixa.json` | data do concurso 1 (piso) e formato antigo | 1 |

**Total do 3.3:** ≤ 6 GETs novos (≈ 30 s a 1 req/5 s).

- **Testes:** mesmo dígito em colunas diferentes (válido); cada limite da regra por total (7, 8, 14, 15 e 21 marcas) e suas violações (ex.: 14 marcas com uma coluna de 3 é inválido; 15 marcas com uma coluna de 1 é inválido); contagens do §3.2; E2E e sentinela com aposta por colunas.
- **Aceite:** regressão numérica 100%, oráculo exaustivo do Super Sete verde, `CheckerResult` com `matchedColumns` acessível (anúncio por coluna).

### 4.4 Ciclo 3.4 — Loteca, Federal e outras ativas

**Pré-condição:** decisão do manager sobre D40/D41 e as capturas L1–L4/FD1–FD4 abaixo.

| Etapa | Quem | Entrega |
|---|---|---|
| 3.4-0 | op-logica | **Capturas de viabilidade (peço aval)**: L1–L4 e FD1–FD4. Se L1 não tiver fonte oficial, a Loteca **para** e volta ao manager, sem scraping de HTML e sem fonte não listada |
| 3.4-1 | op-logica | `loteca/rules.ts` (`matches`: 14 jogos, mínimo de 2 combinações, `allowedDoublesTriples` transcrito da **tabela oficial** com `sourceUrl`, faixas 14/13) + testes contra a tabela oficial "Quantidade de Prêmios a Receber" (P30) |
| 3.4-2 | op-logica | Adapter da Loteca: partidas, `result` derivado dos gols, `decidedByDraw` só se houver campo oficial; consistência |
| 3.4-3 | op-logica | `federal/rules.ts` (`ticket`, 5 dígitos, categorias **só** as confirmadas no regulamento, P31) + adapter (5 bilhetes, extração, série se houver) |
| 3.4-4 | op-front | `MatchesVolante` (14 × 1/X/2, com os times do concurso consultado) e `TicketInput`; páginas de concurso com a tabela de partidas (Loteca) e a lista de bilhetes (Federal) |
| 3.4-5 | ambos | Habilitação: **Federal (resultados + histórico: 3.4a) → Loteca → Federal conferência (3.4b)** |
| 3.4-6 | adm-eng | Registro da Lotogol e da Instantânea como **não implementadas** (D41), na página `/sobre` (texto do adm-design) e no docs/07 |

**Capturas novas que peço ao manager (Loteca e Federal):**

| # | O quê | Para quê | GETs |
|---|---|---|---:|
| L1 | `servicebus2…/api/loteca` (último) | a fonte oficial **existe**? formato, `tipoJogo`, campos das partidas | 1 |
| L2 | o concurso do L1 por número + `servicebus3` | formato estável e host alternativo | 2 |
| L3 | guidi `loteca/ultimo` | há fallback? (a `loteriascaixa-api` **não** lista Loteca, então não é consultada) | 1 |
| L4 | um concurso com partida decidida por sorteio ou adiada (se L1/L2 indicarem algum campo; senão, nenhum GET) | `decidedByDraw` | ≤ 2 |
| FD1 | `servicebus2…/api/federal` (último) | formato dos bilhetes (5 ou 6 dígitos?), extração, série, rateio | 1 |
| FD2 | o mesmo por número + loteriascaixa `federal/<n>` + guidi `federal/<n>` | fallbacks | 3 |
| FD3 | um concurso ENRICOU ou Natal (série dupla), localizado pelo FD1 | extrações e séries | ≤ 2 |
| FD4 | `federal/1.caixa.json` | piso de data e formato antigo | 1 |

**Total do 3.4:** ≤ 13 GETs (≈ 1 min). Mais **até 2 GETs manuais** de leitura do **regulamento oficial** da Federal e da Loteca (página/PDF em `loterias.caixa.gov.br`, fora da allowlist de ingestão, como F7) para P30 e P31.

- **Testes:**
  - Loteca: cada linha da tabela oficial de prêmios (duplos × triplos) contra o polinômio; mínimo de 2 combinações; limites de duplos/triplos;
  - Federal: cada categoria confirmada, com bilhetes reais do FD1 (exato, ±1, sufixos) e zeros à esquerda ("00123");
  - E2E e sentinela com bilhete sentinela.
- **Aceite:**
  - nenhum valor de prêmio que não esteja no payload;
  - categoria da Federal sem regra normativa confirmada = **não exibida**;
  - Loteca sem fonte oficial = **não habilitada**.

---

## 5. Divisão de trabalho (resumo)

| Papel | 3.1 | 3.2 | 3.3 | 3.4 |
|---|---|---|---|---|
| **op-logica** (lógica, coordenado e revisado pelo adm-eng) | F2, P23, rules, capturas, adapters, despacho N5a/N5b | rules, F7, `teams`/`months`, adapters | contrato `kind` + `check-positional`, Super Sete, +Milionária, S1–S4 | Loteca, Federal, L/FD, regulamentos |
| **op-front** (UI, coordenado e revisado pelo adm-design) | F3 (sitemap), MEDIO-2, volantes, remoção do `config.ts` | `perDraw`, mês, times | `ColumnsVolante`, trevos | `MatchesVolante`, `TicketInput`, páginas |
| **adm-eng** | revisão de cada PR + pipeline sob lock; docs/00 D37–D42 | idem | revisão do contrato (§3) | revisão; D41 |
| **auditor-seg** | reavaliação do docs/13 + N5a/N5b | cada habilitação | contrato novo de aposta (bilhete/palpite como dado pessoal em memória) | fonte sem fallback (Loteca), Federal |
| **manager** | aval do plano; commits | idem | aval S1–S4 | aval L/FD + regulamentos; D40/D41 |

Configs (package, CI, eslint, tsconfig, next.config, proxy) **só** o adm-eng edita. A Fase 03 **não prevê** nenhuma dependência nova. A lint que bane a fábrica Zod no cliente é ampliada para `check-positional`/`check-ticket` **permitidos** e para `caixa-schema` **proibido** no cliente.

---

## 6. Riscos

| Risco | Prob. | Impacto | Mitigação |
|---|---|---|---|
| Repositório versionado sem `src/data` (F1) chegar ao CI/servidor | Alta, se não commitado | Muito alto | Corrigido o `.gitignore`; o manager inclui `src/data/` no próximo commit; o CI de clone limpo prova |
| Testes presos à data (F2) mascararem regressão | Alta | Médio | Relógio injetado; nenhuma asserção dependente de `Date.now()` sem controle |
| **Loteca sem fonte oficial na API** ou sem fallback | Média | Alto (modalidade não entra) | L1 decide; sem fonte, não habilita; nada de scraping de HTML |
| Super Sete com `listaDezenas` reordenada (perde a posição) | Média | Muito alto (conferência errada) | S1/S2 decidem; teste de contrato fixa a ordem; adapter rejeita se não houver campo posicional confiável |
| Federal: regra exata das categorias derivadas ou valores ausentes do payload | Alta | Alto (credibilidade) | P31: só categorias confirmadas no regulamento; valor só do payload; aviso "confira na CAIXA" |
| Federal: 5 × 6 dígitos (docs/07 divergente) | Média | Médio | FD1 decide; o tipo é `string` com tamanho do `rules` |
| Lista dos 80 times inacessível (F7) | Média | Médio | Timemania fica desabilitada; o ciclo 3.2 fecha sem ela |
| Regras/preços mudarem durante a Fase 03 (já houve R$5→6 na Mega e R$3→3,5 na Lotofácil) | Média | Médio | `price.validFrom` + `sourceUrl`; verificação do preço no PR de habilitação |
| Mudança do contrato (`kind`) quebrar o caminho numérico | Baixa | Alto | 3.3-0 isolado, com regressão das 8 numéricas sem mudar expectativa |
| Bloqueio anti-bot nas capturas | Baixa/Média | Médio | Parar em 403/captcha/ShieldSquare e reportar; 1 req/5 s global |
| Modalidade habilitada sem backfill (N8 suspenso) | Alta | Baixo | D35 (sitemap só com dados), histórico curto honesto; sem página vazia indexada |
| Volante da Loteca exigir concurso **aberto** (times da próxima rodada) | Alta | Médio | v1 confere só concurso apurado; "apostar" está fora de escopo |
| Escopo crescer (teimosinha, conferidor múltiplo, Instantânea) | Média | Médio | Fora do plano; exige aprovação |

---

## 7. Decisões (aprovadas pelo manager em 2026-11-13; registradas no docs/00 §11)

| # | Decisão |
|---|---|
| D37 | `LotteryRules` e `Bet` viram **uniões discriminadas por `kind`** (`numeric` \| `columns` \| `matches` \| `ticket`). O despacho é **único** no `core`, e o caminho numérico (D31) fica inalterado. O `CheckOutcome` é o mesmo para todas as famílias |
| D38 | Super Sete e Loteca usam a **mesma** função analítica posicional `Π(a_i·x + (m_i − a_i))`, verificada por força bruta (§3.2). A enumeração fica só como oráculo de teste (espírito da D14) |
| D39 | A Loteca só é habilitada se a captura L1 confirmar a **fonte oficial** na API. Sem fallback comunitário, o módulo declara `fallback: 'none'`, aprovado pelo auditor-seg. A conferência é só contra concurso apurado |
| D40 | A Federal entra em duas etapas: **3.4a** resultados + histórico e **3.4b** conferência do número do bilhete (em memória, P1), só com as categorias confirmadas no regulamento e o valor só do payload |
| D41 | **Lotogol** (dormente desde 2019; página oficial 401) e **Instantânea** (sem concurso/resultado) **não são implementadas**. Ficam registradas como limitação, sem novo `LotteryId` |
| D42 | Cada PR de habilitação remove a duplicata da modalidade em `components/volante/config.ts`: o volante lê `rules` como fonte única |

## 8. Pendências novas

| # | Pendência | Dono | Bloqueia |
|---|---|---|---|
| P30 | Combinações (duplos, triplos) permitidas na Loteca e tabela oficial de prêmios por combinação | op-logica (regulamento, ≤ 1 GET manual) | habilitar a Loteca |
| P31 | Texto normativo das categorias derivadas da Federal (milhar, centena e dezena de quais prêmios; dezenas finais; unidade) e séries | op-logica (regulamento, ≤ 1 GET manual) | 3.4b |
| P32 | Ordem posicional do Super Sete no payload oficial | op-logica (S1) | adapter do Super Sete |
| P33 | Existência e formato de `api/loteca` | op-logica (L1) | todo o trabalho de dados da Loteca |
| P34 | Formato dos bilhetes da Federal (5 × 6 dígitos), extração e série | op-logica (FD1/FD3) | adapter da Federal |

---

*Fontes (lidas em 2026-11-13):*
- *Páginas oficiais: `https://loterias.caixa.gov.br/Paginas/Super-Sete.aspx`, `/Loteca.aspx` e `/Federal.aspx` (HTTP 200), `/Lotogol.aspx` (HTTP 401) e `/default.aspx`.*
- *Secundárias, só para a Lotogol e a Instantânea:*
  - *https://pt.wikipedia.org/wiki/Lotogol*
  - *https://br.doctorlotto.com/noticias/lotogol-acabou/*
  - *http://www.resultadoantecipado.com.br/2019/07/lotogol-acabou-confira-o-comunicado.html*
  - *https://www.folhape.com.br/economia/raspadinha-caixa/366464/*
  - *https://bnldata.com.br/caixa-lanca-programa-de-afiliados-na-rede-loterica-para-raspadinha-digital/*
- *Código e checks deste repositório (§1).*
- *Força bruta do §3.2 executada em script local (fora do repositório).*
