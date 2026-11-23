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

## 15. Registro de fatos editoriais (V1, D64; adm-eng, 2026-11-23)

Verificação de fatos da etapa V1 (docs/18 §4 #6, §8.3).

- **Origem:** só a leitura das URLs do docs/01 §7, num lote autorizado pelo manager.
- **Lote:** **9 GETs**, sequenciais, a 1 req/5 s, sem cookies, com timeout de 10 s e corpo de até 1 MB.
- **Bloqueios:** nenhum 403, captcha ou ShieldSquare.
- **Corpos:** ficaram fora do repositório. Aqui ficam só o sha256, a data e o trecho conferido.

**Regras do registro:**

- A copy editorial (4B) cita fatos **só** pelo `factId`. Fato `BLOQUEADO` não vai para página pública (D64/D65).
- Preços e regras numéricas continuam vindo de `src/lotteries/<id>/rules.ts`; este registro os **confirma**, não os substitui.
- Escopo: as modalidades de `listEnabled()` (Mega-Sena, Lotofácil, Quina, Lotomania). As demais entram depois da habilitação.
- Próximo passo: auditoria por amostragem do auditor-seg (V2).

### 15.1 Fontes lidas (2026-11-23, UTC)

| # | URL | Hora (UTC) | HTTP | Bytes | sha256 |
|---|---|---|---|---|---|
| F1 | https://loterias.caixa.gov.br/Paginas/Mega-Sena.aspx | 13:40:42 | 200 | 121215 | `ab9fa7d39ff1d9f8d0d534096e63d7c4d399734aba1869f28e22f91e074fe183` |
| F2 | https://loterias.caixa.gov.br/Paginas/Lotofacil.aspx | 13:40:47 | 200 | 99156 | `b6bc169bc79566d82ad7a3659873eae454e6b6d51e3635795799353b60829792` |
| F3 | https://loterias.caixa.gov.br/Paginas/Quina.aspx | 13:40:52 | 200 | 137312 | `5a27afa249b1d782ed62aef3b756cc8d8a5194fa41b78f9fb07a2babbd21eb6f` |
| F4 | https://loterias.caixa.gov.br/Paginas/Lotomania.aspx | 13:40:58 | 200 | 76752 | `2a450ee6392185ddfe2a6e233dc11f313574b4080996347e7d62068077a7382c` |
| F5 | https://loterias.caixa.gov.br/Paginas/regras-sorteios.aspx | 13:41:03 | 200 | 98024 | `8c24b9b07ae45f55e9ff5276abc615f4b0e1b8bd7bd02648a1c552a09e178914` |
| F6–F9 | https://loterias.caixa.gov.br/wps/portal/loterias/landing/{megasena,lotofacil,quina,lotomania} | 13:41:08–13:41:25 | **302** | ~210 | redirecionam para `.../landing/<id>/Paginas/default.aspx`. Por ser **outra URL**, o redirect **não foi seguido** (regra do lote), e nenhum fato foi tirado das landings |

### 15.2 Mega-Sena (11 verificados, 2 bloqueados)

| factId | Fato | Fonte | Trecho conferido | Status |
|---|---|---|---|---|
| MS-01 | Marque de 6 a 20 números dentre os 60 do volante | F1 | "marque de 6 a 20 números no volante" / "dentre os 60 disponíveis no volante de apostas" | VERIFICADO |
| MS-02 | Aposta mínima (6 números): R$ 6,00 | F1 | "A aposta mínima, de 6 números, custa R$ 6,00." | VERIFICADO |
| MS-03 | Faixas: 6 (sena), 5 (quina) e 4 (quadra) acertos | F1 | "acertar os 6 números sorteados (…) ao acertar 4 ou 5 números" | VERIFICADO |
| MS-04 | Teimosinha: 2, 3, 4, 6, 8, 9 ou 12 concursos | F1 | "por 2, 3, 4, 6, 8, 9 ou 12 concursos consecutivos" | VERIFICADO |
| MS-05 | Surpresinha (o sistema escolhe os números) | F1 | "Surpresinha : deixe que o sistema escolha os números para você" | VERIFICADO |
| MS-06 | Bolão: preço mínimo R$ 18,00, cota a partir de R$ 7,00, 2 a 100 cotas, até 10 apostas, tarifa de serviço de até 35% | F1 | "preço mínimo de apenas R$ 18,00, com cada cota a partir de R$ 7,00" / "no mínimo 2 e no máximo 100 cotas (…) até 10 apostas por bolão" / "Tarifa de Serviço adicional de até 35%" | VERIFICADO |
| MS-07 | Prêmio bruto de 43,79% da arrecadação: 40% sena, 10% quina, 10% quadra, 25% acumulam para os concursos de final 0 ou 5, 15% para a sena do último concurso especial | F1 | "O prêmio bruto corresponde a 43,79% da arrecadação" / "40% (…) Sena" / "10% (…) Quina" / "10% (…) Quadra" / "25% (…) concursos de final 0 ou 5" / "15% (…) último concurso especial da modalidade" | VERIFICADO |
| MS-08 | Sem acertador em uma faixa, o valor acumula para o concurso seguinte na mesma faixa | F1 | "o valor acumula para o concurso seguinte, na respectiva faixa de premiação" | VERIFICADO |
| MS-09 | Prêmios prescrevem 90 dias após o sorteio (valores vão ao FIES) | F1 | "os prêmios prescrevem 90 dias após a data do sorteio" | VERIFICADO |
| MS-10 | Mega da Virada: vendas em novembro e dezembro. Prêmios: 90% sena, 5% quina, 5% quadra. Sem sena, o prêmio é rateado entre os acertadores da faixa seguinte | F1 | "Durante os meses de novembro e dezembro" / "90% - primeira faixa (…) 5% - segunda faixa (…) 5% - terceira faixa" / "Não existindo apostas premiadas com seis números (sena), o prêmio será rateado entre os acertadores de cinco números" | VERIFICADO |
| MS-11 | Concurso especial Mega 30 Anos, com regras próprias (90/5/5) | F1 | "O concurso especial da Mega 30 Anos obedece às seguintes regras." | VERIFICADO |
| MS-12 | Data do sorteio da Mega da Virada (ex.: "31/dez") | F1 | não consta: "a CAIXA informará com antecedência (…) o número do concurso especial" | **BLOQUEADO** |
| MS-13 | Dias e horários fixos de sorteio | F1 | a página diz "terças e quintas-feiras, a partir das 21h, e aos domingos, a partir das 11h", mas as datas reais da API divergem (qua/sex/dom/ter, docs/01 §5) | **BLOQUEADO** (X2: sem tabela de dias; só o bloco dinâmico do snapshot) |

### 15.3 Lotofácil (10 verificados, 1 bloqueado)

| factId | Fato | Fonte | Trecho conferido | Status |
|---|---|---|---|---|
| LF-01 | Marque entre 15 e 20 números dentre os 25 | F2 | "marque entre 15 e 20 números dentre os 25 disponíveis no volante" | VERIFICADO |
| LF-02 | Aposta mínima (15 números): R$ 3,50 | F2 | "A aposta mínima, de 15 números, custa R$ 3,50." | VERIFICADO |
| LF-03 | Faixas: 15, 14, 13, 12 e 11 acertos (1ª a 5ª faixa) | F2 | tabela "1ª Faixa … 5ª Faixa" com "13 números / 12 números / 11 números" + rateio de 15 e 14 | VERIFICADO |
| LF-04 | Teimosinha: 2, 3, 4, 6, 8, 9, 12, 18 ou 24 concursos | F2 | "por 2, 3, 4, 6, 8, 9, 12, 18 ou 24 concursos" | VERIFICADO |
| LF-05 | Bolão: preço mínimo R$ 14,00, cota a partir de R$ 4,50, de 2–7 cotas (15 números) a 2–100 cotas (20 números), tarifa de até 35% | F2 | "preço mínimo de apenas R$ 14,00, com cada cota a partir de R$ 4,50" / "no mínimo 2 e no máximo 7 cotas (para apostas com 15 números) (…) 2 a 100 cotas (para 20 números)" / "até 35%" | VERIFICADO |
| LF-06 | Prêmios fixos: R$ 7,00 (11 acertos), R$ 14,00 (12) e R$ 35,00 (13), deduzidos dos 43,79% | F2 | "R$ 7,00 para as apostas com 11 (…) R$ 14,00 (…) 12 (…) R$ 35,00 (…) 13 prognósticos certos" | VERIFICADO |
| LF-07 | Rateio do restante: 62% (15), 13% (14), 10% acumulam para os concursos de final 0, 15% para o especial de setembro. Nos concursos de final 0: 72% (15), 13% (14), 15% para o especial | F2 | "62% entre os acertadores de 15 números; 13% (…) 14 números; 10% (…) concursos de final 0; 15% (…) concurso especial realizado em setembro" / "Nos concursos de final 0 (…) 72% (…) 13% (…) 15%" | VERIFICADO |
| LF-08 | Sem ganhador, o valor acumula na faixa de 15 acertos | F2 | "o valor acumula para o concurso seguinte, na faixa de prêmio com 15 acertos" | VERIFICADO |
| LF-09 | Prêmios prescrevem 90 dias após o sorteio | F2 | "Os prêmios prescrevem 90 dias após a data do sorteio." | VERIFICADO |
| LF-10 | Sorteio Especial da Independência = concurso especial de setembro de cada ano | F2 | "Acumulado para Sorteio Especial da Independência" / "concurso especial realizado em setembro de cada ano" | VERIFICADO |
| LF-11 | Dias e horários de sorteio | F2 | não consta na página (só o link "Saiba tudo sobre os sorteios") | **BLOQUEADO** (X2) |

### 15.4 Quina (9 verificados, 1 bloqueado)

| factId | Fato | Fonte | Trecho conferido | Status |
|---|---|---|---|---|
| QN-01 | Aposte de 5 a 15 números dentre os 80 | F3 | "você aposta de 5 a 15 números, dentre os 80 disponíveis" | VERIFICADO |
| QN-02 | Aposta de 5 números: R$ 3,00 | F3 | "O preço da aposta com 5 números é de R$ 3,00." | VERIFICADO |
| QN-03 | Faixas: 5 (quina), 4 (quadra), 3 (terno) e 2 (duque) acertos | F3 | "acertadores dos 5 números (…) de 4 (…) de 3 (…) de 2 números" | VERIFICADO |
| QN-04 | Teimosinha: 3, 6, 12, 18 ou 24 concursos | F3 | "por 3, 6, 12, 18 ou 24 concursos consecutivos" | VERIFICADO |
| QN-05 | Bolão: preço mínimo R$ 15,00, cota a partir de R$ 4,00, 2 a 50 cotas, até 10 apostas, tarifa de até 35% | F3 | "preço mínimo de apenas R$ 15,00, com cada cota a partir de R$ 4,00" / "no mínimo 2 e no máximo 50 cotas" / "até 35%" | VERIFICADO |
| QN-06 | Prêmio bruto de 43,79%: 35% (5), 15% (4), 10% (3), 10% (2), 15% para os concursos especiais, 15% para a 1ª faixa dos concursos de final 5 e do especial de junho | F3 | "35% (…) 5 números, 15% (…) 4 números, 10% (…) 3 números, 10% (…) 2 números e 15% acumulam (…) concursos especiais" / "15% acumulam para a 1ª faixa dos concursos da quina de final 5 e do concurso especial de junho" | VERIFICADO |
| QN-07 | Sem acertador, o valor acumula na respectiva faixa | F3 | "os valores acumulam para o concurso seguinte, nas respectivas faixas" | VERIFICADO |
| QN-08 | Prêmios prescrevem 90 dias após o sorteio | F3 | "Os prêmios prescrevem 90 dias após a data do sorteio." | VERIFICADO |
| QN-09 | Quina de São João: concurso especial anual em data próxima a 24 de junho, com 65% (5), 15% (4), 10% (3), 10% (2) | F3 | "sorteio realizado anualmente em data próxima ao dia 24 de junho" / "1.ª faixa - 65% (…) 2.ª faixa - 15% (…) 3.ª faixa - 10% (…) 4.ª faixa - 10%" | VERIFICADO |
| QN-10 | Dias e horários fixos de sorteio | F3 | a página diz "de segunda a sexta-feira, a partir das 21h, e aos domingos, a partir das 11h" | **BLOQUEADO** (X2: sem tabela de dias) |

### 15.5 Lotomania (8 verificados, 3 bloqueados)

| factId | Fato | Fonte | Trecho conferido | Status |
|---|---|---|---|---|
| LM-01 | Marque 50 números. O sorteio é de 20 números, com bolas de 00 a 99 | F4, F5 | "marque 50 números no volante" / "Para o sorteio dos 20 números da Lotomania é utilizado 1 globo, carregado com bolas numeradas de 00 a 99" | VERIFICADO |
| LM-02 | Preço único da aposta: R$ 3,00 | F4 | "O preço da aposta é único e custa apenas R$ 3,00." | VERIFICADO |
| LM-03 | Faixas: 20, 19, 18, 17, 16, 15 e 0 (nenhum) acertos | F4 | "concorra a prêmios para acertos de 20, 19, 18, 17, 16, 15 ou nenhum número" | VERIFICADO |
| LM-04 | Teimosinha: 2, 3, 4, 6, 8, 9 ou 12 concursos | F4 | "por 2, 3, 4, 6, 8, 9 ou 12 concursos consecutivos" | VERIFICADO |
| LM-05 | Aposta-espelho: nova aposta com os outros 50 números não marcados | F4 | "Aposta-Espelho : efetue uma nova aposta com o sistema selecionando os outros 50 números não registrados no jogo original" | VERIFICADO |
| LM-06 | Prêmio bruto de 43,79%: 45% (20), 16% (19), 10% (18), 7% (17), 7% (16), 7% (15), 8% (0 acertos) | F4 | "45% (…) 20 números (…) 16% (…) 19 (…) 10% (…) 18 (…) 7% (…) 17 (…) 7% (…) 16 (…) 7% (…) 15 (…) 8% entre os acertadores de nenhum dos 20 números" | VERIFICADO |
| LM-07 | Sem ganhador na faixa de 0 acertos, o prêmio acumula na 1ª faixa (20 acertos); nas demais, acumula na própria faixa | F4 | "Não existindo aposta premiada na 7ª faixa (0 acerto), o prêmio acumula (…) na 1ª faixa de premiação (20 acertos). Nas demais faixas, o prêmio acumula na respectiva faixa" | VERIFICADO |
| LM-08 | Probabilidades oficiais: 1/11.372.635 (20 e 0 acertos), 1/352.551 (19), 1/24.235 (18), 1/2.776 (17), 1/472 (16), 1/112 (15) | F4 | tabela "Probabilidade": "20 números 1/11.372.635 (…) 15 números 1/112 / 00 números 1/11.372.635" | VERIFICADO |
| LM-09 | Prazo de prescrição | F4 | não consta na página da Lotomania (os 90 dias estão só nas páginas das outras modalidades) | **BLOQUEADO** |
| LM-10 | Bolão da Lotomania (cotas, mínimos, tarifa) | F4 | não consta na página | **BLOQUEADO** |
| LM-11 | Dias e horários fixos de sorteio | F4 | a página diz "segundas, quartas e sextas-feiras, a partir das 21h" | **BLOQUEADO** (X2) |

### 15.6 Resumo e divergências encontradas

- **Totais:**
  - Mega-Sena: 11 verificados / 2 bloqueados;
  - Lotofácil: 10 / 1;
  - Quina: 9 / 1;
  - Lotomania: 8 / 3;
  - **total: 38 verificados / 7 bloqueados**.
- **Coerência com `rules.ts`:** preços (600/350/300/300 centavos), universos, quantidades e faixas das 4 modalidades **batem** com os textos oficiais.
- **Correções ao docs/19 §2.4:**
  - Mega da Virada: a data "31/dez" **não** consta (MS-12 bloqueado). O "não acumula" corresponde ao critério de rateio para a faixa seguinte (MS-10).
  - Lotofácil: os valores fixos das faixas de 11/12/13 acertos **foram verificados** (LF-06) e deixam de estar bloqueados. Os percentuais dos concursos de final 0 (72/13/15) não constavam no docs/19.
  - Lotomania: os percentuais de rateio, antes bloqueados, **foram verificados** (LM-06). Prescrição e Bolão da Lotomania **não constam** na página (LM-09, LM-10).
- **Dias de sorteio:** as páginas trazem dias fixos, mas a API real já mostrou outros dias na Mega. Pela X2, nenhuma tabela de dias é publicada, só o bloco dinâmico do snapshot.
- **Validade:** os fatos valem para a data de leitura. Reverificar antes de cada publicação editorial e sempre que `rules.ts` mudar.
