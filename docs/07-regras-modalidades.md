# 07 — Regras das modalidades e interface de conferência

> Responsável: **op-logica** · Regras verificadas nas páginas oficiais da CAIXA em **11–12/11/2026** (URLs citadas no fim).
> Preços confirmados no site oficial nessa data. Payloads reais dos concursos citados nos testes foram observados via API (ver `docs/01-fontes-de-dados.md`).
> **Consolidação:** o contrato de tipos/conferência definitivo é o do `docs/00-arquitetura.md` §4 (decisões D13–D20 da §11). Esta doc mantém as regras, preços e casos de teste por modalidade. Casos de teste recalculados e verificados por script contra os concursos reais em **2026-11-12**.

---

## 1. Sumário das modalidades

| # | Modalidade | Universo | Marcados (min–máx) | Sorteio | Faixas premiadas | Preço aposta base |
|---|---|---|---|---|---|---|
| 1 | Mega-Sena | 1–60 | 6–20 | 6 dezenas | 6, 5, 4 acertos | R$ 6,00 |
| 2 | Lotofácil | 1–25 | 15–20 | 15 dezenas | 11, 12, 13, 14, 15 acertos | R$ 3,50 |
| 3 | Quina | 1–80 | 5–15 | 5 dezenas | 2, 3, 4, 5 acertos | R$ 3,00 |
| 4 | Lotomania | 00–99 | 50 (fixo) | 20 dezenas | 20, 19, 18, 17, 16, 15 e **0** acertos | R$ 3,00 |
| 5 | Dupla Sena | 1–50 | 6–15 | 6 dezenas × **2 sorteios** | 3–6 acertos em cada sorteio | R$ 3,00 |
| 6 | Timemania | 1–80 | 10 (fixo) + 1 Time | 7 dezenas + 1 time | 3–7 acertos + Time do Coração | R$ 3,50 |
| 7 | Dia de Sorte | 1–31 | 7–15 + 1 Mês | 7 dezenas + 1 mês | 4–7 acertos + Mês da Sorte | R$ 2,50 |
| 8 | Super Sete | 7 colunas × 0–9 | 7–21 (1–3 por coluna) | 1 nº por coluna (7) | 3–7 acertos | R$ 3,00 |
| 9 | +Milionária | 1–50 (dezenas) + 1–6 (trevos) | 6–12 dezenas + 2–6 trevos | 6 dezenas + 2 trevos | 10 faixas (matriz dezenas×trevos) | R$ 6,00 |
| 10 | Loteca | 14 jogos (1/X/2) | 14 (com duplos/triplos) | resultado das partidas | 14, 13, 12 acertos | R$ 4,00 (com 1 duplo) |
| 11 | Loteria Federal | bilhetes (6 dígitos) | 1 bilhete/série | 5 bilhetes | bilhete, aproximação, milhar, centena, dezena, unidade | por bilhete/série (não verificado) |

---

## 2. Mega-Sena (prioridade — detalhamento máximo)

### Como apostar
- Marque **6 a 20 dezenas** dentre **1 a 60**.
- Aposta mínima (6 dezenas): **R$ 6,00** (verificado na página oficial em 12/11/2026 — anteriormente R$ 5,00).
- Apostas múltiplas: quantidade de jogos = **C(n, 6)**; preço total = C(n,6) × R$ 6,00. Tabela oficial (verificada na página de Bolão; "Quantidade de números / Apostas / Valor mínimo"):

| Dezenas | Jogos | Preço (C(n,6)×6) | | Dezenas | Jogos | Preço |
|---:|---:|---:|---|---:|---:|---:|
| 6 | 1 | R$ 6,00 | | 14 | 3.003 | R$ 18.018,00 |
| 7 | 7 | R$ 42,00 | | 15 | 5.005 | R$ 30.030,00 |
| 8 | 28 | R$ 168,00 | | 16 | 8.008 | R$ 48.048,00 |
| 9 | 84 | R$ 504,00 | | 17 | 12.376 | R$ 74.256,00 |
| 10 | 210 | R$ 1.260,00 | | 18 | 18.564 | R$ 111.384,00 |
| 11 | 462 | R$ 2.772,00 | | 19 | 27.132 | R$ 162.792,00 |
| 12 | 924 | R$ 5.544,00 | | 20 | 38.760 | R$ 232.560,00 |
| 13 | 1.716 | R$ 10.296,00 | | | | |

- **Surpresinha:** sistema escolhe as dezenas.
- **Teimosinha:** mesma aposta por **2, 3, 4, 6, 8, 9 ou 12** concursos.
- **Bolão:** 2–100 cotas; cota mínima depende do nº de dezenas (R$ 7,00 p/ 6 dezenas conforme tabela oficial; tarifas de até 35% em bolões de lotérica); até 10 jogos por recibo.

### Faixas e rateio
- Prêmio bruto = **43,79%** da arrecadação (página oficial, 12/11/2026). Distribuição:
  - **40%** → Sena (6 acertos); **10%** → Quina (5); **10%** → Quadra (4);
  - **25%** acumulado para concursos de **final 0 ou 5** (primeira faixa);
  - **15%** acumulado para a sena do **último concurso especial da modalidade** (Mega da Virada).
- **Mega da Virada** (31/dez): captação própria em nov/dez; rateio do acervo: **90%** sena, **5%** quina, **5%** quadra; **não acumula**.
- Empate: prêmio rateado por igual entre apostas vencedoras da faixa.

### Particularidades para conferência
- A API da CAIXA entrega as dezenas como **strings de 2 dígitos** ("01".."60"), mas o domínio usa **inteiros** (D13) — a conversão fica no adapter; a formatação com 2 dígitos é só da UI.
- `concursoEspecial=true` em Mega da Virada (no payload bruto: `indicadorConcursoEspecial`).
- Acertos: interseção aposta × `listaDezenas`. Aposta múltipla é conferida **analiticamente** (D14): de `n` dezenas com `k` acertos, `count(faixa h) = C(k,h) × C(n−k, 6−h)` para h ∈ {6,5,4} — sem expandir jogos.

---

## 3. Lotofácil

- **15 a 20 dezenas** dentre **1 a 25**. Sorteio: 15 dezenas.
- Aposta mínima (15): **R$ 3,50** (verificado 12/11/2026; antes R$ 3,00). Múltipla: C(n,15) × R$ 3,50 → 16: R$ 56,00; 17: R$ 476,00; 18: R$ 2.856,00; 19: R$ 13.566,00; 20: R$ 54.264,00.
- Faixas: **11, 12, 13, 14, 15 acertos**.
- Rateio (página oficial): da quantia destinada à premiação, **62%** → 15 acertos; **13%** → 14 acertos; **10%** acumulado p/ concursos de final 0 (15 acertos); **15%** acumulado p/ a 1ª faixa do concurso especial de **setembro** (independência). Sem ganhadores de 15: prêmio distribui 72% p/ 15 e 13% p/ 14 + 15% acumula p/ especial (variação oficial).
- Teimosinha: **2, 3, 4, 6, 8, 9, 12, 18 ou 24** concursos.
- Conferência: interseção simples; aposta múltipla analítica: `count(faixa h) = C(k,h) × C(n−k, 15−h)` para h ∈ {11..15}.

## 4. Quina

- **5 a 15 dezenas** dentre **1 a 80**. Sorteio: 5 dezenas.
- Aposta com 5: **R$ 3,00** (verificado 12/11/2026; antes R$ 2,50). Múltipla: C(n,5) × R$ 3,00 (tabela oficial confirma 7→R$63, 8→R$168, 9→R$378).
- Faixas: **2 (duque), 3 (terno), 4 (quadra), 5 (quina)**.
- Rateio (página oficial): **35%** → 5 acertos; **15%** → 4; **10%** → 3; **10%** → 2; **15%** acumulado p/ a 1ª faixa dos concursos de final 5 e do especial de **junho (Quina de São João)**; 15% ficam acumulados (reserva) conforme regra vigente.
- Teimosinha: **3, 6, 12, 18 ou 24**.

## 5. Lotomania

- Marque **50 dezenas** dentre **00–99** (universo de 100). Aposta única: **R$ 3,00** (verificado 12/11/2026).
- Sorteio: **20 dezenas**.
- Faixas: **20, 19, 18, 17, 16, 15 acertos** e a faixa especial **0 acertos (zerado)** — verificar as dezenas **não sorteadas**: acertou 0 quando os 50 marcados não contêm nenhuma das 20 sorteadas.
- **Aposta-Espelho:** nova aposta com os 50 números não registrados na anterior (o bilhete espelho também concorre normalmente; conferência é igual: 50 vs. 20 sorteadas).
- Teimosinha: **2, 3, 4, 6, 8, 9 ou 12**.
- Conferência: acertos = |aposta ∩ sorteadas|; a faixa "0 acertos" = complemento (aposta contida no universo menos as sorteadas).
- **Faixas sem ganhador (evidência F9, fixture 2990 de 21/10/2026, capturada 18/11):** um **prefixo contíguo de faixas zeradas a partir do topo é legítimo no payload oficial** — o 2990 trouxe a faixa 1 (20 acertos) zerada (acumulada) e a faixa 2 (19 acertos) com **0 ganhadores/0 prêmio**, com as faixas 3–6 pagando. É incoerente (rejeitar): faixa zerada **abaixo** de faixa com ganhadores, ganhadores > 0 com prêmio 0 e prêmio > 0 sem ganhadores. Ver D71.

## 6. Dupla Sena

- **6 a 15 dezenas** dentre **1 a 50**. **Dois sorteios por concurso** (1º e 2º).
- Aposta (6): **R$ 3,00** (verificado; tabela oficial 7→R$21,00 … 15→R$15.015,00 = C(n,6)×3).
- Faixas: **3, 4, 5, 6 acertos** — **em cada sorteio**; a mesma aposta concorre nos dois e pode ser premiada nos dois.
- Conferência: calcular acertos vs. `listaDezenas` (1º) **e** vs. `listaDezenasSegundoSorteio` (2º).
- Teimosinha: **2, 3, 4, 6, 8, 9 ou 12**.

## 7. Timemania

- Marque **10 dezenas** (fixo) dentre **1 a 80** **+ 1 Time do Coração** (lista oficial de 80 times). Sorteio: **7 dezenas + 1 time**.
- Aposta: **R$ 3,50** (verificado 12/11/2026).
- Faixas: **3, 4, 5, 6, 7 acertos** + faixa **Time do Coração** (prêmio extra p/ quem acertar o time, independentemente dos números).
- Teimosinha: **3, 6, 9 ou 12**. Bolão próprio.
- Conferência: interseção dezenas + comparação exata do time (normalizar acento/casing; payload oficial ex.: `"GUARANI /SP"`).

## 8. Dia de Sorte

- **7 a 15 dezenas** dentre **1 a 31** (dias do mês) **+ 1 "Mês da Sorte"** (janeiro–dezembro). Sorteio: **7 dezenas + 1 mês**.
- Aposta mínima (7): **R$ 2,50** (verificado 12/11/2026). Múltipla: C(n,7) × R$ 2,50 (8→R$20,00; 9→R$90,00; … 15→C(15,7)=6.435 → R$ 16.087,50).
- Faixas: **4, 5, 6, 7 acertos** + faixa **Mês da Sorte**.
- Teimosinha: **3, 6, 9, 12, 18 ou 24**.
- Conferência: interseção dezenas + comparação do mês (payload oficial ex.: `"Março"`).

## 9. Super Sete

- Volante com **7 colunas de 0 a 9**. Aposta simples: **1 número por coluna**. Sorteio: 1 número por coluna (7 dígitos, ordem importa).
- **Aposta simples: R$ 3,00** (inferido da tabela oficial de bolões — cota mínima R$ 3,00 e aposta de 8 números = R$ 6,00; a página atual não exibe o preço unitário isolado — **a confirmar no volante**).
- Apostas múltiplas: total 7–21 números marcados; com 8–14 marcados: **1–2 por coluna**; com 15–21: **2–3 por coluna**. Jogos = **produto dos números marcados em cada coluna** (ex.: 2 colunas com 2 números → 4 jogos).
- Faixas: **3, 4, 5, 6, 7 acertos** (acerto = igualdade na posição da coluna; 3 acertos tem prêmio fixo de R$ 6,00, confirmado no payload real).
- Sem Teimosinha/Surpresinha de dezenas? (Surpresinha existe; Teimosinha **não** — página oficial não a lista para Super Sete.)
- Conferência: comparação posicional por coluna (payload real: `"5","8","1","3","8","2","0"`).

## 10. +Milionária

- **Matriz de números:** 6 a 12 dezenas dentre **1 a 50**; **Matriz de trevos:** 2 a 6 trevos dentre **1 a 6**. Sorteio: **6 dezenas + 2 trevos**.
- Aposta mínima (6+2): **R$ 6,00** (verificado 12/11/2026). Múltipla: **C(d,6) × C(t,2) × R$ 6,00** (tabela oficial: 7+2=7 jogos R$42; 6+3=3 jogos R$18; 8+2=28 jogos R$168; 10+2=210 jogos R$1.260 …).
- **10 faixas** (matriz dezenas×trevos, confirmada no payload real do concurso 405):
  1. 6 dezenas + 2 trevos · 2. 6 dezenas + 1 ou nenhum trevo · 3. 5 + 2 trevos · 4. 5 + 1/nenhum · 5. 4 + 2 trevos · 6. 4 + 1/nenhum · 7. 3 + 2 trevos · 8. 3 + 1 trevo · 9. 2 + 2 trevos · 10. 2 + 1 trevo.
- **Prêmio mínimo garantido de R$ 10 milhões** na 1ª faixa em todo concurso; **não acumula a 1ª faixa** (contingência reserva).
- Teimosinha: **até 5** concursos.
- Conferência: acertos dezenas + acertos trevos (cada trevo marcado conta se estiver entre os 2 sorteados); trevo "nenhum" = 0 trevos acertados.

## 11. Loteca

- **14 jogos de futebol** por concurso; para cada um marque **coluna 1, X ou 2**. **1 duplo é obrigatório** na aposta mínima (duplos/triplos multiplicam jogos: 2^duplos × 3^triplos).
- Aposta mínima: **R$ 4,00** (com direito a 1 duplo) (verificado 12/11/2026). Cada duplo/triplo adicional multiplica o preço.
- Faixas: **14 (acerto pleno), 13, 12 pontos** (conforme regulamento vigente).
- Apostas encerram **sábado 14h**; partida adiada/cancelada → resultado definido por **sorteio** (só tempo regulamentar vale).
- Conferência: comparar palpite × resultado real de cada jogo; placar de pontos; empate = "X".

## 12. Loteria Federal

- **Bilhete de 6 dígitos por série**; são sorteados **5 bilhetes** (1º ao 5º prêmio principais).
- Premiação por proximidade: bilhete exato (5 prêmios), **aproximações** (anterior/posterior ao 1º prêmio), **milhar**, **centena**, **dezena**, **dezenas finais** (3 anteriores/posteriores à dezena do 1º prêmio, exceto aproximações) e **unidade** do 1º prêmio.
- Preço por bilhete/série: **não verificado** nesta sessão (exibido por série no volante) — a confirmar.
- **Conferência por dezenas NÃO se aplica** — modelo próprio (string de 6 dígitos + série). Para v1, exibir apenas os bilhetes sorteados (comparação exata de bilhete é possível; regras de proximidade exigem UI própria).

---

## 13. Interface comum de conferência

**O contrato definitivo é o do `docs/00-arquitetura.md` §4 (fonte de verdade, decisões D13–D20)**: `DrawResult`, `Bet`, `LotteryRules`, `CheckOutcome`, `LotteryModule`. Resumo das decisões que valem aqui:

- **D13 — Dezenas como inteiros:** `numbers: number[]` em `DrawResult` e `Bet` (Lotomania `"00"` → `0`). A API da CAIXA entrega strings; o adapter converte. Formatação com 2 dígitos só na UI.
- **D14 — Conferência analítica:** aposta múltipla de `n` dezenas com `k` acertos rende `count(faixa h) = C(k,h) × C(n−k, d−h)` (onde `d` = tamanho do sorteio). **Não expandir jogos** no runtime; `expandBet` existe como **oráculo de teste** (os dois métodos devem coincidir).
- **D15 — Extras normalizados:** Time do Coração e Mês da Sorte viram `{ kind: 'team'|'month'; id: number; label: string }` na ingestão (mês = 1–12; time = id da lista oficial). O `check` compara ids, não strings.
- **D20 — Prêmios:** o conferidor **nunca calcula** prêmio a partir de percentuais; usa apenas `valorPremio`/`prize` oficial do rateio do concurso. Os percentuais desta doc são texto informativo (com fonte e data).
- **D16/D17 — Dados:** snapshot vive em volume Docker (`/app/data`, um `draws.json` + `meta.json` por modalidade), sem commit em git; polling guiado por `dataProximoConcurso` (ver `docs/01` §4–§5).
- **Super Sete:** aposta usa `columns?: number[][]` (1–3 dígitos por coluna) e o `DrawResult` usa `columns?: number[]`; conferência posicional.
- **Dupla Sena:** `CheckOutcome.perDraw: { draw: 1|2; hits: number }[]` — a mesma aposta é conferida contra o 1º e o 2º sorteio e pode premiar nos dois.
- **Lotomania:** faixa `hits: 0` premiada (aposta sem nenhuma das 20 sorteadas).
- **+Milionária:** `hitsTrevos` (0–2) + faixa pela matriz de 10 faixas (§10); 1ª faixa = 6 dezenas + 2 trevos.
- **Loteca/Federal:** variantes próprias (`kind`), backlog pós-C6 (D19) — não usam dezenas.

Configuração estática por modalidade (alimenta `LotteryRules`):

| id | universe | pick | drawSize | prizeTiers (hits) | extra | price (12/11/2026) |
|---|---|---|---|---|---|---|
| megasena | 1–60 | 6–20 | 6 | 6, 5, 4 | — | R$ 6,00 |
| lotofacil | 1–25 | 15–20 | 15 | 15, 14, 13, 12, 11 | — | R$ 3,50 |
| quina | 1–80 | 5–15 | 5 | 5, 4, 3, 2 | — | R$ 3,00 |
| lotomania | 0–99 | 50–50 | 20 | 20, 19, 18, 17, 16, 15, **0** | — | R$ 3,00 |
| duplasena | 1–50 | 6–15 | 6 ×2 sorteios | 6, 5, 4, 3 (por sorteio) | — | R$ 3,00 |
| timemania | 1–80 | 10–10 | 7 | 7, 6, 5, 4, 3 + extra | team (id) | R$ 3,50 |
| diadesorte | 1–31 | 7–15 | 7 | 7, 6, 5, 4 + extra | month (1–12) | R$ 2,50 |
| supersete | 7 colunas 0–9 | 7–21 (1–3/coluna) | 7 | 7, 6, 5, 4, 3 | — | R$ 3,00* |
| maismilionaria | 1–50 | 6–12 + trevos 2–6 | 6 + 2 trevos | matriz de 10 faixas (§10) | trevos | R$ 6,00 |
| loteca | 14 jogos 1/X/2 | 14 (duplos/triplos) | 14 jogos | 14, 13, 12 | — | R$ 4,00 (1 duplo) |
| federal | bilhete 6 dígitos + série | 1 bilhete | 5 bilhetes | bilhete/aprox./milhar/centena/dezena/unidade | — | não verificado |

\* Super Sete: preço inferido da tabela de bolões (cota mínima R$ 3,00) — confirmar no volante. Preços levam `validFrom` e `sourceUrl` (D20).

## 14. Casos de teste de referência (dados oficiais reais, 08–10/11/2026)

> Todos os casos abaixo foram **recalculados e verificados por script** (contagem de interseção e combinatória `C(k,h)×C(n−k,d−h)`) contra os concursos reais coletados via API em 12/11/2026. Dezenas como **inteiros** (D13).

Resultado oficial **Mega-Sena 3084 (10/11/2026)**: `06 14 22 30 31 37` · 1 ganhador, prêmio R$ 3.287.949,91.

| # | Aposta | Esperado |
|---|---|---|
| T1 | `[6,14,22,30,31,37]` | 6 acertos → faixa Sena |
| T2 | `[6,14,22,30,31,40]` | 5 acertos → faixa Quina |
| T3 | `[6,14,22,30,33,40]` | 4 acertos → faixa Quadra |
| T4 | `[1,2,3,4,5,6]` | 1 acerto → sem prêmio |
| T5 | múltipla 7 dezenas `[6,14,22,30,31,37,40]` (k=6, n=7) | analítico: **1 sena** (`C(6,6)·C(1,0)`) **+ 6 quinas** (`C(6,5)·C(1,1)`) + 0 quadras |
| T26 | múltipla 20 dezenas: as 6 sorteadas `[6,14,22,30,31,37]` + extras `[1,2,3,4,5,7,8,9,10,11,12,13,15,16]` (k=6, n=20) | **1 sena + 84 quinas + 1.365 quadras** (`C(6,5)·C(14,1)=84`; `C(6,4)·C(14,2)=15·91=1.365` — confere com a tabela oficial de probabilidade) |
| T27 | múltipla 8 dezenas com 5 acertos: `[6,14,22,30,31,37]` substituindo `37` por `[40,41,42]` (k=5, n=8) | **0 senas + 3 quinas** (`C(5,5)·C(3,1)=3`) **+ 15 quadras** (`C(5,4)·C(3,2)=15`) |
| T28 | entradas inválidas → `validate` rejeita: `[1,2,3,4,5,61]` (fora do universo); `[1,2,3,4,5,5]` (duplicada); `[1,2,3,4,5]` (5 < pickMin); `[1..21]` (21 > pickMax); `[0,1,2,3,4,5]` (0 < min) | `{ valid: false }` com erro específico em cada caso |

**Lotofácil 3826 (10/11/2026)**: `1 2 3 5 8 9 12 13 15 18 19 21 22 24 25`.

| # | Aposta | Esperado |
|---|---|---|
| T6 | exatamente as 15 sorteadas | 15 acertos → 1ª faixa |
| T7 | as 15 sorteadas, trocando `1` por `7` | 14 acertos |
| T8 | 15 dezenas: as 11 sorteadas `[1,2,3,5,8,9,12,13,15,18,19]` + 4 **não sorteadas** `[4,6,7,10]` | **11 acertos → 5ª faixa** (11 é o mínimo possível para premiar) |

**Quina 7164 (10/11/2026)**: `26 30 50 62 65`.

| # | Aposta | Esperado |
|---|---|---|
| T9 | `[26,30,50,62,65]` | 5 acertos (Quina) |
| T10 | `[26,30,50,62]` (4 dezenas **inválida** — pickMin 5) | `validate` → erro |
| T11 | múltipla 6 dezenas `[4,26,30,50,62,65]` (k=5, n=6) | analítico: **1 quina** (`C(5,5)·C(1,0)=1`) **+ 5 quadras** (`C(5,4)·C(1,1)=5`) |

**Lotomania 2997 (09/11/2026)**: `3 9 10 11 13 17 21 30 34 35 39 45 70 73 76 78 79 81 82 98`.

| # | Aposta (50 dezenas) | Esperado |
|---|---|---|
| T12 | as 20 sorteadas + 30 dezenas **não sorteadas**, ex.: `[0,1,2,4,5,6,7,8,12,14,15,16,18,19,20,22,23,24,25,26,27,28,29,31,32,33,36,37,38,40]` | 20 acertos → 1ª faixa |
| T13 | **50 das 80 dezenas não sorteadas** (o universo tem 100; sobram 80 fora do sorteio), ex.: `[0,1,2,4,5,6,7,8,12,14,15,16,18,19,20,22,23,24,25,26,27,28,29,31,32,33,36,37,38,40,41,42,43,44,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61]` | **0 acertos → faixa especial do zerado** (qualquer 50 das 80 serve; a lista acima é fixada para o teste) |

**Dupla Sena 3030 (09/11/2026)**: 1º `7 8 18 24 31 37`; 2º `15 16 17 21 29 30`.

| # | Aposta | Esperado |
|---|---|---|
| T14 | `[7,8,18,24,31,37]` | **6 acertos no 1º; 0 acertos no 2º** → premiado só no 1º |
| T15 | `[7,15,16,17,21,29]` | 1 acerto no 1º; 5 acertos no 2º → premiado só no 2º |

**Timemania 2466 (10/11/2026)**: dezenas `16 17 48 49 53 56 64`; time sorteado: `GUARANI /SP` (id pendente — D15).

| # | Aposta (10 dezenas + 1 time) | Esperado |
|---|---|---|
| T16 | dezenas `[16,17,48,49,53,56,64,1,2,3]` (extras `1,2,3` **não sorteadas**), time `GUARANI /SP` | **7 acertos + Time do Coração** (2 prêmios na mesma aposta) |
| T17 | dezenas `[16,17,48,49,53,60,70,1,2,3]` (extras `1,2,3` e `60,70` **não sorteadas**), time `FLAMENGO /RJ` | **5 acertos; time errado** (só 1 prêmio) |

**Dia de Sorte 1344 (10/11/2026)**: dezenas `1 4 8 12 23 25 26`; mês: `Março` (id 3).

| # | Aposta | Esperado |
|---|---|---|
| T18 | `[1,4,8,12,23,25,26]` + mês `3` (Março) | 7 acertos + Mês da Sorte |
| T19 | `[1,4,8,12,23,25,27]` + mês `3` (Março) | 6 acertos + Mês da Sorte (2 prêmios) |

**Super Sete 920 (09/11/2026)**: colunas `5 8 1 3 8 2 0`.

| # | Aposta | Esperado |
|---|---|---|
| T20 | `[5,8,1,3,8,2,0]` | 7 acertos (1ª faixa) |
| T21 | `[5,8,1,3,8,2,5]` | 6 acertos (só a 7ª coluna errada) |
| T22 | `[0,0,0,0,0,0,0]` | 1 acerto (7ª coluna) → sem prêmio |

**+Milionária 405 (06/11/2026)**: dezenas `1 15 21 32 34 41`; trevos `3 4`.

| # | Aposta | Esperado |
|---|---|---|
| T23 | dezenas sorteadas `[1,15,21,32,34,41]` + trevos `[3,4]` | 6+2 → 1ª faixa |
| T24 | dezenas sorteadas + trevos `[1,2]` | 6+0 trevos → 2ª faixa |
| T25 | `[1,15,21,32,34,50]` (5 dezenas sorteadas + `50`) + trevos `[3,4]` | 5+2 → 3ª faixa |

**Loteca / Federal:** casos definidos em implementação futura (modelo próprio; seções 11–12; D19).

> Fontes das regras: páginas oficiais `loterias.caixa.gov.br/Paginas/{Mega-Sena,Lotofacil,Quina,Lotomania,Dupla-Sena,Timemania,Dia-de-Sorte,Super-Sete,Mais-Milionaria,Federal,Loteca}.aspx`, `Paginas/regras-sorteios.aspx`, landing pages `/wps/portal/loterias/landing/*` (preços, teimosinhas, bolões, rateios) — verificados 11–12/11/2026. Payloads reais: ver `docs/01-fontes-de-dados.md` §1/§3.1.
> Pendências a confirmar na implementação: preço unitário do Super Sete (R$ 3,00 inferido de bolão), preço do bilhete da Federal, lista oficial dos 80 times da Timemania (extrair do portal/API), rateios oficiais de Dupla Sena/Timemania/Dia de Sorte/Super Sete/+Milionária em % (extrair das respectivas páginas ao integrar).
