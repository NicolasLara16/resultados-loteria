# Parecer do adm-eng sobre o docs/11 (redesign do volante)

> 2026-11-12 · Revisado contra: docs/12 (D31–D36), docs/10, docs/00 (D2/D3/D9/D10/D20/D21), o protótipo aprovado (`docs/referencia/volante-prototipo.html`) e o código atual (`src/styles/tokens.css`, `src/components/confere/`, `src/components/volante/`).
> **Veredito: APROVADO COM AJUSTES.** O op-front pode iniciar o N6 já, pelas partes sem dependência (tokens, `Ball`, `NumberGrid`/`VolanteGrid`/`VolanteCell`, `BetBoard`/`VolanteCard`), aplicando os ajustes B1–B6 abaixo. Os ajustes **A** são correções do texto do docs/11, a cargo do adm-design.

---

## B — Ajustes obrigatórios (valem para o código do N6 desde já)

### B1. O volante e a conferência NÃO ficam na Home (D21/D3/P1)

- O §1.1 item 3 e o §6.1 (itens 4–5: "Palco Interativo do Volante" e "conferência direta" na Home) **violam a D21**.
  - A Home pertence ao root layout `(informativo)`, o único onde AdSense/CMP e terceiros podem existir.
  - A aposta só pode ser digitada em `(ferramentas)` (`/conferir` e `/[loteria]/conferir`), com zero terceiros e CSP com nonce.
- **O que fica na Home:**
  - os cartões das modalidades e a vitrine de resultados (SSR, `DataState` por modalidade, aviso `stale` da D10);
  - os cartões só listam modalidades **habilitadas e com dados** (D34/D35);
  - CTAs `<a href="/<slug>/conferir">` (documento completo, nunca `next/link`).
- **O volante e o painel "Seu Jogo" vivem só em `/[loteria]/conferir`.**
  - Nesse caso, o `GameSelector` dentro de `(ferramentas)` é feito de links `<a href="/<slug>/conferir">`, um por modalidade habilitada.
  - Cada página de conferir recebe o último concurso **da própria modalidade** via SSR.
  - Não há troca de modalidade no cliente sem recarregar: isso exigiria buscar outro concurso pela API e misturaria estados.
- **"Simulação" não existe no produto.** O protótipo sorteia dezenas aleatórias só para demonstração. No produto, a conferência é sempre contra o concurso real (`rules.check`). Sem dado, o volante fica desabilitado (docs/10 §5).

### B2. Preço: tabela versionada em código, nunca "oficial", nunca inferido

O §3 ("Valor Oficial"), o §3.1 ("Base Oficial") e o §4 ("fórmula oficial", "nunca fixo") devem ser lidos assim:
- **O preço NÃO vem do payload.** É uma tabela versionada em código: `rules.price = { value (centavos, D27), validFrom (data da verificação), sourceUrl }`, um registro por modalidade (docs/12 §2.2).
- **Rótulo:** "Valor da aposta", **nunca** "valor oficial". Logo abaixo vai o aviso: "Conforme a tabela da CAIXA verificada em {validFrom}. Os valores podem mudar; vale o preço cobrado pela CAIXA."
- **Cálculo:** `countGames(bet, rules) × rules.price.value`, com a função pura do `core/check.ts` (D31).
  - A UI **não reimplementa** a combinatória (o §4 do docs/11 é só explicativo).
  - A +Milionária ainda depende de P17 (`allowedCombos`).
- **Só aparece com aposta válida** (`betProgress.valid`). Com aposta incompleta, nada é exibido, e nunca há preço estimado por inferência. O protótipo usa `extraSel.size || 2`, e isso **não** vai para o produto.
- O preço nunca entra em cálculo de prêmio (D20).

### B3. Cores: identidade própria do portal, sem marca da CAIXA

- Trocar "identidade cromática oficial" e "cores oficiais" (§2.2 e §6.1) por **"paleta própria do portal por modalidade"**.
- **Sem logos, trevo-marca, nomes estilizados, fontes ou trade dress da CAIXA.**
- A metáfora do "volante de papel" é genérica (pontilhado, grade, bolinhas), e não uma cópia do volante impresso da CAIXA.
- A atribuição continua sendo o texto "Fonte: Loterias CAIXA" com link (docs/01 §6).

### B4. Contraste: os valores declarados no §2.2 estão errados, e um falha AA

Recalculei por script (fórmula WCAG 2.x) os pares texto/fundo:

| Modalidade | Claro: branco sobre accent | (declarado) | Escuro: accent sobre `#1b2026` | (declarado) | Escuro: `#0f172a` sobre accent |
|---|---:|---:|---:|---:|---:|
| Mega-Sena `#14804a` / `#10b981` | 4,98 | 4,8 | 6,46 | 6,7 | 7,04 |
| Lotofácil `#8e2fa0` / `#c084fc` | 6,85 | 5,2 | 6,20 | 7,1 | 6,76 |
| Quina `#2b4fb8` / `#60a5fa` | 7,21 | 6,5 | 6,45 | 6,9 | 7,02 |
| **Lotomania `#d9660b`** / `#fb923c` | **3,59 ✗** | 4,6 | 7,24 | 6,8 | 7,89 |
| Dupla Sena `#b3202f` / `#f87171` | 6,64 | 5,8 | 5,93 | 6,4 | 6,45 |
| Timemania `#4d7c0f` / `#a3e635` | 4,99 | 4,7 | 10,87 | 8,2 | 11,84 |
| Dia de Sorte `#854d0e` / `#facc15` | 6,85 | 5,8 | 10,70 | 9,1 | 11,66 |
| +Milionária `#1e3a6e` / `#38bdf8` | 11,14 | 8,9 | 7,65 | 7,5 | 8,33 |

- **A Lotomania clara (`#d9660b`) falha AA para os dígitos brancos na bola marcada:** 3,59:1, abaixo de 4,5:1. Ela precisa de um tom mais escuro (o token atual `#c2410c` ou mais escuro), com ≥ 4,5:1 medido.
- Os demais passam, mas os números do §2.2 devem ser substituídos pelos medidos.
- **Exigência:** um teste unitário do op-front calcula o contraste de cada token (claro e escuro, texto sobre accent e accent sobre fundo) e falha abaixo de 4,5:1. Assim nenhuma cor muda sem prova.
- **Cores em `tokens.css`, não em TS.** Já existem `--semantic-lottery-<slug>` (claro/escuro) e `--color-lottery-<slug>` (D6, `module.theme.token`). O docs/11 **atualiza esses tokens**, em vez de criar um sistema paralelo `--accent`/`--accent-rgb`. O `src/components/volante/config.ts` atual guarda `accent: {light, dark}` em hex: isso deve sair para o CSS.
- `--paper-line` sobre `--paper` dá 1,31:1 (claro) e 1,49:1 (escuro). Serve como borda decorativa do cartão, mas **o estado marcado/desmarcado não pode depender só dela nem só da cor** (WCAG 1.4.1/1.4.11). A bola marcada leva preenchimento com ≥ 3:1 contra o papel **e** um indicador não cromático (peso ou anel), como o "hit" do docs/10.

### B5. Alinhamento com o docs/12

**Dados e conferência:**
- **Fonte única das regras.** Limites, extras, preço, faixas e rótulos vêm de `getRulesForClient(id)`, que traz `rules.universe`, `pick`, `extra`, `price`, `prizeTiers[].label` e `allowedCombos`. Os helpers são `countGames`, `betProgress`, `surpresinha` e `mirrorBet`.
  - O `src/components/volante/config.ts` e o `precificar.ts` atuais duplicam `universe`/`pick`/`gameSize`/`price` e a combinatória.
  - Até o N1/N2 chegarem, isso é aceitável como **andaime**, desde que seja removido no PR de habilitação de cada modalidade, sem duplicar regra no produto.
  - O que fica legitimamente na UI é só a apresentação: `grid {rows, cols}`, `resumo` e a posição do 00.
- **Resultado (`CheckOutcome`, docs/12 §1):**
  - renderizar `wins[]` na ordem, usando `label`;
  - `kind: 'extra'` tem `hits: null` (time/mês); `draw` vem na Dupla, e `trevos` na +Milionária;
  - `perDraw` (Dupla: 2 blocos, com as dezenas acertadas de cada sorteio), `matchedTrevos`/`hitsTrevos` e `hitExtra`;
  - `prizeStatus` `em-apuracao` mostra a faixa sem valor (D9);
  - o total é "estimativa", com aviso.
- **Faixas:** nunca hardcoded na UI.
  - O §5.2 afirma Lotomania "20–15". Isso é a **P14, ainda aberta**: a fixture real decide (16–20 + 0 ou 15–20 + 0).
  - O §5.4 numera "Faixa 1…10". A numeração `tier` é **provisória até a P16**, então a UI mostra `label` e não o número da faixa.
- **§5.3 — "valor fixo" / "premiação fixa imediata" do time e do mês:** remover. O valor vem do rateio oficial do concurso (D20). Em aposta múltipla da Dia de Sorte, o mês acertado rende `games` prêmios (D33).
- **§5.1:** o campo é `draw.secondNumbers`, não `secondDrawNumbers`. A soma dos dois sorteios é a D33/docs/12 §2.6, não a "D14".
- **§3.1:** a Aposta-Espelho é `mirrorBet` (docs/12 §2.5), não a "D14".

**Extras e modalidades:**
- **Timemania:** o seletor usa só `teams.ts`, a lista oficial de 80 times (F7/P15).
  - Ela **não existe ainda**. A Timemania fica por último e **desabilitada** (D34), sem lista de placeholder: a lista de 13 do protótipo é proibida.
  - O `config.ts` atual já marca `blocked`, o que está correto.
- **Mês:** `months.ts` traz os rótulos completos para o leitor de tela; a pílula mostra só a abreviação.
- **Surpresinha:** `surpresinha(rules, randomInt)` com `crypto.getRandomValues` sem viés. Nunca `Math.random` (o protótipo usa).
- **GameSelector e Home:** mostram só as modalidades `enabled` (D34). As demais não aparecem ou aparecem como "em breve", sem link.

### B6. Acessibilidade: contradições do texto que o código deve resolver

- **Papel do botão:** o §2.1 usa `aria-pressed` e o §8.2 usa `role="checkbox"` + `aria-checked`. Vale o docs/10: **`role="checkbox"` + `aria-checked`**.
- **`aria-label` sem o estado:** use `"Dezena 6"`, não `"Dezena 06, marcada"`. O estado é anunciado pelo `aria-checked`, e repeti-lo no rótulo duplica a fala.
  - O §8.2 também se contradiz: o exemplo tem "06" e o texto diz "nunca zero seis".
  - Na Lotomania o rótulo é "Dezena 0" / "Dezena 00" (o adm-design escolhe e mantém), sem ambiguidade com o 100.
- **Alvo de toque (§7):** com 10 colunas em ~328 px, o passo é de ~32,8 px. **Alvos de 44 px se sobrepõem aos vizinhos** e causam toque errado.
  - O critério AA da WCAG 2.2 é o **2.5.8 (≥ 24×24 px)**, atendido pelas células de 28–32 px. O 44 px é o 2.5.5 (AAA).
  - Retirar a expansão por `::after` além do passo da grade.
- **Limite atingido (§10):** usar `aria-disabled="true"` em vez de `disabled` nas dezenas não marcadas. `disabled` tira a célula do roving tabindex e quebra a navegação por setas. O clique é ignorado com uma mensagem `aria-live`.
- **Estados que faltam na matriz do §10:**
  - `unavailable` (volante desabilitado com aviso, docs/10 §5);
  - `stale` (banner datado, D10);
  - concurso `parcial` (faixas sem valor, "em apuração", D9);
  - erros de `validate` (anunciados por `aria-live`).
- "Acertos em verde" (§10): usar o token de acerto **e** um indicador não cromático (1.4.1).

---

## A — Correções de texto do docs/11 (adm-design, sem bloquear o N6)

1. O §1.1 e o §6 devem refletir B1 (sem volante e sem conferência na Home; seletor por links em `(ferramentas)`; sem "simulação").
2. O §2.2 deve refletir B3 e B4 (paleta própria, contrastes medidos, Lotomania corrigida, tokens existentes).
3. O §3/§3.1/§4 devem refletir B2 ("Valor da aposta", tabela versionada com data e fonte, aviso de que a CAIXA prevalece; a fórmula é explicativa, e o código usa `countGames`).
4. O §5 deve refletir B5 (P14/P16 abertas, `secondNumbers`, sem "valor fixo" de time/mês, referências D33/`mirrorBet`).
5. O §7/§8/§10 devem refletir B6.
6. **Fontes (§2.1):** Bricolage Grotesque só se for self-hosted via `next/font`, como a Inter atual. O download acontece no build: nenhuma requisição a terceiros em runtime, e a CSP de `(ferramentas)` não muda. Fonte nova passa pelo adm-eng (Dockerfile/CI fazem o build com rede?).
7. **§9:** os componentes da aposta ficam em `src/components/volante/` ou `src/components/confere/`. As duas pastas agora são cobertas pela lint D21 (sem `next/link`, ads, analytics e `src/data`); veja a nota abaixo.

## Nota de engenharia (corrigida pelo adm-eng nesta revisão)

A lint D21 e o boundary "conferidor ↛ src/data" cobriam só `src/components/conferidor/`, mas o código real do conferidor está em `src/components/confere/` e o docs/11 cria `src/components/volante/`. As **duas pastas estavam fora** das regras.
- O `eslint.config.mjs` agora aplica as regras às três pastas (`CONFERIDOR_DIRS`), com 6 testes novos em `tests/unit/lint-d21.test.ts`.
- `eslint .` passa sem erros, então o código atual já cumpre as regras.
