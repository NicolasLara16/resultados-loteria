# 19 — Fase 04: Plano de UX/Acessibilidade, Estrutura Editorial e Preparação Publicitária

> **Responsável:** adm-design (Design, UX e Frontend)  
> **Destinatários:** manager (Coordenador), adm-eng (Alinhamento técnico com `docs/18`), op-front (Implementação UI), op-logica (Regras/Metadados), auditor-seg (Auditoria D21/CSP)  
> **Status:** **PLANO — sem implementação de código, sem anúncios ativos e sem build/servidor**  
> **Data:** 17 de novembro de 2026  
> **Alinhamento normativo:** `docs/00-arquitetura.md` (D1–D56), `docs/02-ux-paginas-fluxos.md`, `docs/07-regras-modalidades.md`, `docs/11-redesign-volante.md`, `docs/13-auditoria-breve.md`, `docs/15-fase03-ux.md`, `docs/17-atualizacao-resultados.md`, `docs/18-fase04-plano-tecnico.md` (D57–D62 e ressalvas do manager em §7) e `docs/referencia/volante-prototipo.html`.

---

## 0. Pré-condição (Gate Etapa 0) e Escopo

1. **Gate obrigatório (Etapa 0, do manager):** nenhuma tarefa de implementação deste documento inicia antes do fechamento da correção de atualização de resultados (`docs/17` etapas A3–A6 + componente `UpdateStatus`) e da validação oficial pelo manager.
2. **Escopo atual:** exclusivamente planejamento. **Proibido** nesta fase: ativar AdSense, inserir tags de terceiros, carregar scripts de rastreamento/analytics, alterar CSP em produção ou realizar deploy em VPS.
3. **Escopo de modalidades (`docs/18` §7 ressalva 2):** toda a arquitetura de navegação, SEO editorial e preparação de cotas deve ser parametrizada por `listEnabled()` (hoje 4 modalidades habilitadas: Mega-Sena, Lotofácil, Quina, Lotomania), mas desenhada em escala para **8 a 11+ modalidades** para absorver os ciclos 3.2–3.4 sem novo redesenho.
4. **Objetivo de negócio:** preparar o terreno visual, editorial, semântico e de layout para a meta comercial de longo prazo (~R$ 20.000/mês via publicidade) quando a monetização for autorizada em fase posterior, preservando o orçamento de performance (`docs/18` §2.3: informativo `<= 90 KB` gzip, conferidor `<= 160 KB` gzip) e o isolamento absoluto do conferidor (D21/P1).

---

## 1. Etapa 3 — Auditoria Mobile-First de UX e Acessibilidade

### 1.1 Identidade Visual Preservada (Baseline Aprovada)

Fica **preservada integralmente** a identidade visual aprovada em `docs/referencia/volante-prototipo.html` e `docs/11-redesign-volante.md`:
- Volante tátil em cartão de papel (`--semantic-paper: #fffdf7` no claro / `#20262c` no escuro, com `--semantic-paper-line`), grade geométrica circular com rótulos reais e painel lateral `"Seu jogo"`.
- Paleta semântica e cores exclusivas por modalidade com contraste AA comprovado em `src/styles/tokens.css` (incluindo correção Lotomania `#c2410c` no claro e variantes pastéis sobre `#0f172a` no escuro).
- Fonte `Inter` self-hosted via `next/font` e zero marcas/logotipos oficiais da CAIXA (B3).

Toda alteração proposta abaixo corrige defeitos concretos observados no código em 17/11/2026 ou prepara a escala para 8+ modalidades, com justificativa explícita.

### 1.2 Achados da Auditoria no Código Atual e Correções Especificadas

| # | Área / Arquivo | Achado atual (evidência) | Severidade | Correção especificada e justificativa |
|---|---|---|---|---|
| **UX-1** | **Header multi-modalidades** (`src/components/layout/Header.tsx`) | Lista de links usa `flex-wrap` com `min-h-11` (`44px`) por item. Com 4 modalidades já quebra linha em `360px`; com 8–11 modalidades ocupará 3–4 linhas (`~180px`, ~28% de uma tela `360×640`), empurrando o `<h1>` e o resultado principal para baixo da dobra. | **Alta** | Em `< 768px`, manter na linha principal apenas: marca (`Portal de Loterias`), CTA `Conferir apostas` e botão disclosure nativo `<details><summary>` `"Modalidades (N)"` (ou faixa horizontal com `overflow-x-auto snap-x` + gradiente indicador de scroll e `min-h-11`). **Decisão recomendada:** faixa horizontal `flex-nowrap overflow-x-auto` com `snap-x` no mobile para os 4–5 itens principais + link/menu `"Todas"` via `<details>` nativo HTML (0 KB de JS, compatível com D21 `<a href>` e sem JavaScript obrigatório). |
| **UX-2** | **Seletor `GameSelector` com 8+ modalidades** (`src/components/volante/GameSelector.tsx`) | `grid-cols-2 sm:grid-cols-4 lg:grid-cols-8` funciona até 8 cards. Com 9–11 modalidades (Super Sete, Loteca, Federal), `lg:grid-cols-8` deixa linha órfã desbalanceada; no mobile `360px`, 8–11 cards com `min-h-24` somam `450–600px` acima do volante. Além disso, os 6 círculos decorativos usam `bg-white/90` fixo mesmo no modo escuro onde `--accent-ink` é `#0f172a`. | **Média** | (a) No `< 640px`, converter o grid de cartões em faixa horizontal `flex overflow-x-auto snap-x snap-mandatory gap-2.5 pb-2` com cards de largura fixa `w-[152px] shrink-0` (2,1 cartões visíveis como pista de scroll) ou manter acordeão `"Trocar modalidade"` mostrando a ativa no topo e mantendo o volante acima da dobra; (b) em `lg:`, usar `lg:grid-cols-4 xl:grid-cols-5` (ou `auto-fit` com `minmax(150px, 1fr)`) para evitar órfãos; (c) trocar `bg-white/90` dos círculos decorativos por `bg-accent-ink/80` para consistência visual no modo escuro. |
| **UX-3** | **Volantes em telas pequenas (360px)** (`VolanteCell.tsx`, `SeuJogoPanel.tsx`, `BetBoard.tsx`) | Grade 10-colunas da Mega/Quina/Lotomania já usa `aspect-square min-h-6 sm:min-h-9` (`>= 24px` em `360px`, conforme WCAG 2.5.8). Porém: (1) `SeuJogoPanel.tsx` (scaffold usado pelos ciclos 3.2/3.3) ainda usa `grid-cols-2` nos cards de contagem/preço sem `grid-cols-1 sm:grid-cols-2 min-w-0`, reintroduzindo vazamento de valores como `R$ 54.264,00` em `360px` (já corrigido em `BetBoard.tsx` L223); (2) novos volantes 3.3/3.4 (Super Sete 7 colunas × 10 linhas, Loteca 14 jogos `1/X/2`, Federal bilhete 5 dígitos) precisam de garantia explícita de alvos. | **Alta** | (a) Atualizar `SeuJogoPanel.tsx` L74 para `grid-cols-1 gap-2 sm:grid-cols-2` e `min-w-0` nos filhos (paridade com `BetBoard.tsx`); (b) validar limites físicos em `360px`: Super Sete 7 colunas com `gap-1` resulta em células `~38px` (`>= 24px` WCAG 2.5.8); Loteca empilha 1 partida por linha com 3 botões `min-h-11` (`44px`); Federal usa `inputMode="numeric"` com fonte `tabular-nums` `min-h-11`. |
| **UX-4** | **`ExtrasSelector` com `disabled` nativo** (`src/components/volante/ExtrasSelector.tsx` L66) | Diferente de `VolanteCell.tsx` (que segue B6 usando `aria-disabled="true"` para não expulsar o foco do teclado ao atingir o limite), `ExtrasSelector.tsx` aplica `disabled={disabled || (!marcado && limite)}`, removendo da ordem de Tab os botões de trevos/mês ao atingir o máximo. | **Média** | Substituir `disabled` por `aria-disabled` (impedindo seleção no handler `onToggle` quando bloqueado), mantendo o botão focalizável por teclado e leitores de tela, alinhado à diretriz B6 já aprovada em `docs/11`. |
| **UX-5** | **Foco e feedback ao conferir aposta** (`src/components/confere/BetBoard.tsx` L247) | Ao clicar em `"Conferir com o resultado"`, o código chama `scrollIntoView()` para `#resultado-conferencia`, mas não move o foco do teclado. Usuários de teclado e leitores de tela permanecem no botão inferior e não ouvem imediatamente o resumo de acertos/faixas. | **Média** | Adicionar `tabIndex={-1}` ao heading de `#resultado-conferencia` (sem anel de foco visual forçado via `focus:outline-none`, ou anel sutil `:focus-visible`) e chamar `el.focus({ preventScroll: true })` após `scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' })`. |
| **UX-6** | **Rótulo de dezena `00` em bolas estáticas** (`src/components/lottery/Ball.tsx` L59) | `aria-label` usa `Dezena ${number}`, fazendo com que a dezena `0` da Lotomania seja anunciada como `"Dezena 0"` em vez de `"Dezena 00"` (inconsistente com `VolanteCell.tsx` L49 que já anuncia `"Dezena 00"`). | **Baixa** | Formatar `number === 0 ? '00' : String(number)` no `aria-label` de `Ball.tsx` (mantendo números `1..9` como `"Dezena 6"`, sem `"zero seis"`, conforme `docs/02` §5). |
| **UX-7** | **Consistência criptográfica em `Completar jogo`** (`src/components/confere/selecao.ts` L28) | `BetBoard.tsx` usa `crypto.getRandomValues` para `Surpresinha` (B5), mas o botão `"Completar jogo"` chama `completarSelecao` de `selecao.ts`, que ainda usa `Math.random()`. | **Baixa (Segurança/Higiene)** | Unificar `selecao.ts` para receber `randomIntInclusive` baseado em `crypto.getRandomValues` (mesmo utilitário da `Surpresinha`). |
| **UX-8** | **Estados de erro, loading e cobertura de banners** (`[loteria]/loading.tsx`, `historico/`, `concurso/[numero]/`) | (1) `loading.tsx` reserva apenas 1 retângulo genérico `h-64`, provocando salto de altura quando tabelas de rateio + banners carregam (`CLS`); (2) `StaleBanner` existe em `/[loteria]`, `/conferir` e `/[loteria]/conferir`, mas falta na barra superior de `/[loteria]/historico` e precisa conviver sem redundância com o futuro `UpdateStatus` (`docs/17` A4); (3) ausência de `error.tsx` dedicado dentro de `(informativo)/[loteria]` e `(ferramentas)/[loteria]/conferir` faz erros inesperados caírem no fallback global sem recuperação contextual. | **Alta** | (a) Ajustar `[loteria]/loading.tsx` com skeleton proporcional ao card real (`h-8` título + `h-10` status + `h-20` dezenas + `h-56` rateio) e, se houver slots de anúncio ativos, manter os contêineres reservados fora do `<Suspense>` de dados para `CLS = 0`; (b) criar `error.tsx` em segmento sem `<main>` duplicado (pois o root layout já fornece `<main id="conteudo">`), com CTA `<a href>` D21; (c) aplicar a matriz de integração `UpdateStatus` × `StaleBanner` (§1.3 abaixo). |

---

### 1.3 Integração Obrigatória com `UpdateStatus` (`docs/17` §3.2 A4 + `docs/18` §7.4)

O componente de servidor `UpdateStatus` (implementado pelo `op-front` após a etapa A4 de `docs/17`) exibe em todas as páginas de dados (`/`, `/[loteria]`, `/[loteria]/historico`, `/[loteria]/concurso/[numero]`, `/conferir` e `/[loteria]/conferir`) a linha objetiva de frescor e um dos 4 selos de estado:
- **Texto-base:** `"Atualizado em DD/MM/AAAA às HH:MM (horário de Brasília)"` (derivado estritamente do timestamp do `status.json` no momento do render SSR/ISR — **nunca** do relógio da requisição e **nunca** com tempo relativo calculado no servidor como *"há 5 min"*, respeitando `docs/18` §7.4).
- **4 selos oficiais:**
  1. `Em dia` (`tone: 'success'`)
  2. `Aguardando o resultado do concurso N` (`tone: 'accent'` ou `'warning'` suave)
  3. `Fonte indisponível — exibindo o último resultado válido` (`tone: 'warning'`)
  4. `Sem dados ainda` (`tone: 'neutral'`)

**Especificação visual, semântica e regra de não-duplicação com `StaleBanner`:**

1. **Posição e anatomia padrão (`UpdateStatus`):**
   - **No Hub (`/[loteria]`), Histórico e Concurso:** barra compacta logo abaixo do `<h1>` e breadcrumb, em `flex flex-wrap items-center gap-2 text-xs sm:text-sm text-text-muted`, com `role="status"` e altura mínima reservada (`min-h-7`) para evitar reflow. Exibe `<Badge>` do estado + `<time dateTime={iso}>{formatDateTimeBRT(iso)}</time>`.
   - **Nos cards da Home (`/`):** versão compacta (`compact={true}`) dentro do cabeçalho/rodapé do card de cada modalidade: selo de estado + `"Atualizado em dd/mm às HH:MM"`, evitando repetição pesada de `"horário de Brasília"` 4 a 11 vezes na mesma dobra (mantendo `"horário de Brasília"` no subtítulo da seção da Home).
   - **No Conferidor (`/(ferramentas)/conferir` e `/[loteria]/conferir`):** posicionado no topo, abaixo da descrição e **acima** do `VolanteCard`, 100% SSR sem JavaScript nem telemetria (D21).

2. **Matriz de convivência `UpdateStatus` × `StaleBanner` × `FallbackWarning` (zero duplicação):**

| Situação (`DataState` + `status.json`) | O que `UpdateStatus` mostra | O que `StaleBanner` / `UnavailableNotice` mostra |
|---|---|---|
| `ok` + `health: 'ok'` | Carimbo + selo **`Em dia`** | `StaleBanner` não renderiza. `FallbackWarning` só aparece se `source.verifiedOfficial === false`. |
| `ok` + `phase: 'awaiting-draw'` / janela pós-sorteio | Carimbo + selo **`Aguardando o resultado do concurso N`** | `StaleBanner` **não duplica** a frase de espera; só aparece se o último concurso salvo estiver atrasado além da tolerância (`reason === 'stale-date'`). |
| `stale` + `health: 'failing' \| 'blocked'` | Carimbo (último sucesso real) + selo **`Fonte indisponível — exibindo o último resultado válido`** | `StaleBanner` exibe **apenas o contexto complementar do concurso exibido**: *"Último concurso salvo: N (dd/mm/aaaa). Confirme sempre no canal oficial da CAIXA antes de descartar bilhetes."* (sem repetir `"Fonte indisponível"`). |
| `unavailable` | Carimbo (se houver `lastAttemptAt`) ou ausência de data + selo **`Sem dados ainda`** | `UnavailableNotice` exibe o bloco explicativo principal (`reason`) com link para o canal oficial e desabilita o volante (`aria-disabled`). |

3. **Contraste AA do `UpdateStatus`:** textos sobre `bg-bg` / `bg-surface` usam `--semantic-text-muted` (`5,9:1` claro / `6,5:1` escuro); selo de aviso usa `--semantic-warning` (`#92400e` ~5,8:1 sobre `bg-warning/10` no claro; `#fbbf24` ~9,7:1 no escuro).

---

## 2. Etapa 4 — Estrutura Editorial por Modalidade

### 2.1 Regra Inegociável de Fidedignidade Factual

- **Zero invenção de regras, valores, probabilidades, horários ou datas:** todo número, preço, faixa de premiação e regra especial exibidos nas páginas editoriais devem ter origem verificável em `src/lotteries/<id>/rules.ts` (preço, universo, `pick`, `drawSize`, faixas) ou em documento oficial da CAIXA já auditado e registrado com **URL oficial + data de verificação**.
- **Base oficial já verificada no repositório:** `docs/07-regras-modalidades.md` (verificação nas páginas oficiais `loterias.caixa.gov.br` em **11–12/11/2026**) e `docs/14-fase03-plano.md` (verificações Super Sete/Loteca/Federal em **13/11/2026**).
- **Itens não verificados ficam explicitamente bloqueados:** não podem ser publicados até verificação oficial e atualização de `docs/07` / `rules.ts` (§2.5).

### 2.2 Topologia Canônica das 7 Páginas por Modalidade

Todas as páginas editoriais vivem exclusivamente no root layout **`(informativo)`**, geradas via SSR/ISR e parametrizadas por `modulo.slug` a partir de `listEnabled()` (D34/D35):

| # | Página solicitada | Rota canônica proposta | Estado atual | Render / `revalidate` (`docs/17`/`18`) | JSON-LD (`docs/18` D59) |
|---|---|---|---|---|---|
| 1 | **Últimos resultados** | `/[slug]` *(hub)* e `/[slug]/concurso/[numero]` | **Já existe** (enriquecer com resumo editorial + navegação dos 7 pilares) | ISR `60s` (hub) / `600s` (concurso) | `CollectionPage` + `BreadcrumbList` (hub); `WebPage` + `BreadcrumbList` (concurso — remove `Event`) |
| 2 | **Histórico** | `/[slug]/historico` *(p.1)* e `/[slug]/historico/pagina/[n]` *(p.≥2)* | **Já existe** | ISR `60s` (p.1) / `3600s` (p.≥2, `noindex,follow`) | `ItemList` + `BreadcrumbList` (apenas p.1) |
| 3 | **Como jogar** | `/[slug]/como-jogar` | **Nova (Etapa 4)** | ISR `3600s` (ou estático dinâmico por `listEnabled()`) | `WebPage` + `BreadcrumbList` |
| 4 | **Como conferir apostas** | `/[slug]/como-conferir` | **Nova (Etapa 4)** — *não casa com regex `FERRAMENTAS_RE`* (`/^\/(?:[a-z0-9-]+\/)?conferir\/?$/`), mantém-se em `(informativo)` | ISR `3600s` | `WebPage` + `BreadcrumbList` *(sem `HowTo`, descontinuado pelo Google)* |
| 5 | **Regras e faixas de premiação** | `/[slug]/regras-e-premiacao` | **Nova (Etapa 4)** | ISR `3600s` | `WebPage` + `BreadcrumbList` |
| 6 | **Calendário de sorteios** | `/[slug]/calendario-de-sorteios` | **Nova (Etapa 4)** — híbrida: regras de cadência + **próximo concurso real do snapshot** (`nextContest`, `nextDrawDate`) | ISR `600s` (acompanha `nextDrawDate` do último `Draw`) | `WebPage` + `BreadcrumbList` |
| 7 | **Perguntas frequentes** | `/[slug]/perguntas-frequentes` | **Nova (Etapa 4)** | ISR `3600s` | `FAQPage` + `BreadcrumbList` (somente com Q&As visíveis 1:1 na página, D59) |

> **Nota de segurança D21/headers:** `src/lib/security/__tests__` deverá incluir teste garantindo que `/[slug]/como-conferir` é classificado como `informativo` (não `ferramentas`), enquanto `/[slug]/conferir` e `/conferir` continuam `ferramentas` com nonce CSP e zero anúncios.

### 2.3 Gabarito de Conteúdo e Volume Mínimo Útil (Anti-Thin e Anti-Duplicação)

Para evitar **conteúdo fino (*thin content*)** ou **páginas duplicadas entre modalidades** (onde só muda o nome da loteria), nenhuma subpágina pode ser um template genérico de 2 parágrafos. Cada rota obedece a um gabarito estrutural mínimo e traz **blocos exclusivos da mecânica real da modalidade**:

1. **`/[slug]` (Últimos resultados — Hub + bloqueio anti-thin):**
   - Além do card do último concurso, `DrawNumbers`, `PrizeTable`, `UpdateStatus` e links para histórico/conferir, incluir **bloco resumo editorial fixo** (~150–250 palavras): universo, aposta mínima e preço oficial datado (`rules.price`), resumo das faixas e barra de links para as 6 subpáginas da modalidade.
2. **`/[slug]/concurso/[numero]` (Concurso — alinhado ao `docs/18` §1.8):**
   - Dezenas/extras oficiais, rateio completo com ganhadores e prêmios, local do sorteio quando disponível, estimativa/data do próximo concurso, `ContestNav` (anterior/próximo/ir para) e **bloco contextual fixo da modalidade** (~120–180 palavras parametrizado por `rules` + 1 nota factual específica da loteria) para que concursos antigos ou acumulados mantenham volume útil. Concursos `parcial` sem rateio e estados `unavailable` seguem `noindex, follow` (D28).
3. **`/[slug]/como-jogar` (Mínimo útil: 450–650 palavras + tabela dinâmica de `rules`):**
   - **Bloco 1:** Resumo rápido (universo, quantidade mínima/máxima, preço da aposta simples com data de verificação `validFrom`, como o sorteio ocorre).
   - **Bloco 2:** Passo a passo no volante físico/digital daquela modalidade (destacando particularidades reais: ex. `"00"` e aposta-espelho na Lotomania; 2 sorteios na Dupla Sena; seleção obrigatória de Time/Mês em Timemania/Dia de Sorte; matriz de trevos na +Milionária).
   - **Bloco 3:** **Tabela de apostas múltiplas calculada em build/SSR a partir de `rules`** (ex.: Mega 6–20 dezenas com quantidade de jogos `C(n,g)` e valor oficial; na Lotomania/Timemania onde aposta é fixa, explicar por que não há múltipla de dezenas e detalhar a mecânica substituta como Aposta-espelho ou Teimosinha verificada).
   - **Bloco 4:** Recursos oficiais verificados (Surpresinha, Teimosinha com lista exata de concursos de `docs/07`, Bolão quando verificado), nota oficial da fonte + CTA nativo D21 `<a href="/[slug]/conferir">`.
4. **`/[slug]/como-conferir` (Mínimo útil: 400–550 palavras + 2 exemplos reais de fixtures/casos verificados):**
   - **Bloco 1:** Como funciona a leitura do comprovante oficial vs. dezenas sorteadas (incluindo destaque para regras que causam dúvida real: **0 acertos na Lotomania**, **1º e 2º sorteios somados na Dupla Sena**, **desdobramento de apostas múltiplas sem duplicidade** e **acertos de trevos/extras**).
   - **Bloco 2:** **Exemplos numéricos reais verificados** (usando os casos T1–T25 de `docs/07` §14 com o concurso real de referência, nunca exemplos fictícios sem aviso ou números inventados).
   - **Bloco 3:** Privacidade na conferência online (100% no navegador, sem cadastro/armazenamento — P1) + aviso legal de que o único comprovante válido para recebimento é o bilhete impresso + CTA D21 proeminente `<a href="/[slug]/conferir">Abrir conferidor da {Modalidade}</a>`.
5. **`/[slug]/regras-e-premiacao` (Mínimo útil: 450–700 palavras + tabela completa de faixas):**
   - **Bloco 1:** Tabela completa de todas as faixas premiáveis (ex.: 3 da Mega; 5 da Lotofácil; 4 da Quina; 7 da Lotomania incluindo `0 acertos`; 8 faixas em 2 sorteios na Dupla; 10 faixas na matriz da +Milionária).
   - **Bloco 2:** Regras oficiais de **rateio e acumulação** **somente quando verificadas em fonte oficial** (ex.: Mega-Sena 43,79% bruto e distribuição 40/10/10/25/15; Lotofácil 62/13/10/15; Quina 35/15/10/10/15/15; +Milionária mínimo garantido R$ 10 mi na 1ª faixa sem acumular a 1ª faixa). Onde o percentual ainda não foi auditado (§2.5), **omitir percentuais numéricos** e descrever apenas a ordem oficial das faixas + critério de empate/acumulação do regulamento já confirmado.
   - **Bloco 3:** Prescrição/resgate e fonte oficial com data de verificação (se publicado, confirmar antes o prazo legal na página oficial da CAIXA — não citar 90 dias de memória sem registrar URL e data em `docs/07`).
6. **`/[slug]/calendario-de-sorteios` (Mínimo útil: 350–500 palavras + bloco dinâmico do snapshot):**
   - **Regra D17 anti-informação quebrada:** como feriados e concursos especiais alteram dias de sorteio, **não** hardcodar calendário fixo como verdade absoluta se os dias semanais oficiais não estiverem auditados no arquivo de regras.
   - **Bloco 1 (dinâmico real):** card com próximo concurso previsto (`nextContest`, `nextDrawDate`, `nextEstimateCents` se houver) + últimos 5 sorteios reais da modalidade com datas efetivas observadas no snapshot (prova verificável!).
   - **Bloco 2 (editorial verificado):** diferenciação entre concursos regulares, concursos de **final 0 ou 5** (quando aplicável, ex.: Mega final 0/5, Lotofácil final 0, Quina final 5) e **concursos especiais anuais verificados em `docs/07`** (Mega da Virada em 31/dez, Lotofácil da Independência em setembro, Quina de São João em junho), com fonte + data.
   - **Pendência para Etapa 4:** antes de listar *"dias fixos da semana (ex.: terças/quintas/sábados)"* na página, auditar a página oficial atual de cada modalidade em `loterias.caixa.gov.br` e registrar os dias + horário de encerramento de apostas em `docs/07` com data.
7. **`/[slug]/perguntas-frequentes` (Mínimo útil: 6 a 8 Q&As específicas da modalidade, 450–700 palavras):**
   - **Proibido** repetir o mesmo bloco genérico de FAQ em todas as loterias: no máximo 2 perguntas comuns de funcionamento/privacidade do portal (ex.: *"O site armazena minhas apostas?"*) e **pelo menos 5 perguntas exclusivas da modalidade** (ex.: Mega: *"Acertar 5 em aposta de 7 dezenas ganha mais de uma Quina?"*; Lotomania: *"Como funciona o prêmio para 0 acertos e a Aposta-espelho?"*; Quina: *"Duque ganha prêmio na Quina?"*; Lotofácil: *"Marcar 20 dezenas garante pelo menos 11 acertos?"*).
   - Emite JSON-LD `FAQPage` espelhando exatamente as perguntas e respostas visíveis (`docs/18` D59).

### 2.4 Inventário de Fatos Verificados vs. Itens Bloqueados

| Modalidade | Fatos já verificados (`docs/07` / `docs/12` / `docs/14`, **11–13/11/2026**) | Pendências bloqueadas (**NÃO publicar sem confirmação oficial**) |
|---|---|---|
| **Mega-Sena** | 1–60, 6–20 dez., R$ 6,00 (12/11/26), múltiplas `C(n,6)`, Teimosinha `2,3,4,6,8,9,12`, Bolão `2–100` cotas (mín. R$ 7,00 p/6 dez., tarifa até 35%), prêmio bruto `43,79%`, rateio `40%/10%/10%/25% final 0-5 / 15% Virada`, Virada `31/dez` (`90%/5%/5%`, não acumula), casos T1–T5/T26–T28. | Dias semanais fixos de sorteio e horário-limite exato de aposta (confirmar em `Mega-Sena.aspx`); prazo legal de prescrição para FAQ. |
| **Lotofácil** | 1–25, 15–20 dez., R$ 3,50 (12/11/26), faixas 11–15, rateio `62%` (15) / `13%` (14) / `10%` final 0 / `15%` Independência (set), Teimosinha `2,3,4,6,8,9,12,18,24`, casos T6–T8. | Percentuais/valores fixos exatos das faixas de 11, 12 e 13 acertos na página oficial vigente; dias semanais de sorteio. |
| **Quina** | 1–80, 5–15 dez., R$ 3,00 (12/11/26), faixas 5/4/3/2, rateio `35%/15%/10%/10%/15% final 5 e São João (jun)/15% reserva`, Teimosinha `3,6,12,18,24`, casos T9–T11. | Dias semanais de sorteio e horário de encerramento. |
| **Lotomania** | 00–99, 50 fixas, sorteio 20, R$ 3,00 (12/11/26), 7 faixas (`20..15` e `0 acertos/zerado` confirmado na fixture `2997`), Aposta-espelho, Teimosinha `2,3,4,6,8,9,12`, casos T12–T13. | Percentuais de rateio por faixa (`20..15` e `0` acertos) e dias semanais. |
| **Dupla Sena** *(futuro 3.2)* | 1–50, 6–15 dez., 2 sorteios, R$ 3,00, faixas 3–6 por sorteio, Teimosinha `2,3,4,6,8,9,12`, T14–T15. | Percentuais oficiais de rateio (1º e 2º sorteio) e Dupla de Páscoa; dias semanais. |
| **Timemania** *(futuro 3.2)* | 1–80, 10 fixas + 1 time, sorteio 7 + time, R$ 3,50 (12/11/26), faixas 3–7 + Time, Teimosinha `3,6,9,12`, T16–T17. | Lista oficial de 80 times (P15); rateio em %; dias semanais. |
| **Dia de Sorte** *(futuro 3.2)* | 1–31, 7–15 dez. + 1 mês (`1–12`), R$ 2,50 (12/11/26), faixas 4–7 + Mês, Teimosinha `3,6,9,12,18,24`, T18–T19. | Rateio em % e regras de prêmio fixo de mês/4 acertos; dias semanais. |
| **+Milionária** *(futuro 3.3)* | 1–50 (6–12) + trevos 1–6 (2–6), R$ 6,00 (12/11/26), 10 faixas confirmadas, mínimo R$ 10 mi na 1ª faixa, Teimosinha até 5, T23–T25. | Tabela `allowedCombos` (P17); rateio % completo; dias semanais. |
| **Super Sete / Loteca / Federal** *(3.3–3.4)* | Ver `docs/07` §9, §11, §12 e `docs/14` (Loteca R$ 4,00 c/ 1 duplo, encerra sáb. 14h; Federal 5 bilhetes/prêmios principais). | Preço unitário Super Sete (R$ 3,00 inferido de bolão, P?), P30/P33 Loteca, P31/P34 Federal (5 vs 6 dígitos + preço por fração/série). |

### 2.5 Arquitetura de Links Internos e Fluxo de Produção

1. **Grafo de links internos por modalidade (sem becos sem saída):**
   - **Subnavegação contextual da modalidade (`ModalitySubnav`):** presente no topo/rodapé de todas as páginas de `(informativo)/[loteria]/*` com links relativos via `next/link` para: `Últimos resultados` (`/[slug]`), `Histórico` (`/[slug]/historico`), `Como jogar`, `Como conferir`, `Regras e premiação`, `Calendário`, `Perguntas frequentes` **+ link D21 separado `<a href="/[slug]/conferir">`** (destaque `Conferir apostas`).
   - **Regra estrita D21:** todo link para `/[slug]/conferir` ou `/conferir` é obrigatoriamente `<a href>` nativo (recarga completa de documento, nunca `next/link` ou `router.push`).
   - **Links no sitemap (`docs/18` §1.3):** ao criar cada rota editorial, o `op-logica` / `op-front` inclui as 5 novas URLs editoriais no sitemap da partição `{id}.xml` somente quando a modalidade cumpre D35 (`allContests(id) ≠ []`) e possui conteúdo editorial verificado publicado (flag `editorialPublished: true` no contrato do módulo).
2. **Responsabilidade de produção (quem produz o quê):**
   - **Dados numéricos, preços e tabelas combinatórias:** gerados 100% em tempo de execução/SSR a partir de `src/lotteries/<id>/rules.ts` (fonte única, zero número hardcoded em texto).
   - **Copy editorial factual (`src/lotteries/<id>/editorial.ts` ou MD estruturado validado por Zod):** redigido pelo **`adm-design`** a partir exclusivamente de `docs/07` e das URLs oficiais da CAIXA com campos obrigatórios `sourceUrl` e `verifiedAt` (ISO `YYYY-MM-DD`) por bloco. O **`adm-eng`/`op-logica`** valida a consistência dos números/regras contra `rules.ts`, e o **`op-front`** implementa os templates SSR (`0 KB` de JS extra no cliente). **Proibido** gerar texto artificial ou de preenchimento SEO genérico.

---

## 3. Etapa 5 — Arquitetura de Preparação Publicitária (Inativa nesta Fase)

> **Regra Absoluta:** nesta Fase 04, **não** são carregados scripts de AdSense, GPT, CMP ou rastreadores de terceiros. Esta seção especifica o contrato estrutural, responsivo, de acessibilidade e de interface de dados para preparar o layout `(informativo)` sem retrabalho futuro.

### 3.1 Regras de Isolamento e Segurança (D21 + `docs/13` BAIXO-2)

1. **Onde anúncios PODEM existir (quando ativados no futuro):** exclusivamente em páginas do root layout `(informativo)`: Home (`/`), Hub (`/[slug]`), Concurso (`/[slug]/concurso/[n]`), Histórico (`/[slug]/historico*`) e páginas editoriais (`/como-jogar`, `/como-conferir`, `/regras-e-premiacao`, `/calendario-de-sorteios`, `/perguntas-frequentes`).
2. **Onde anúncios são TERMINANTEMENTE PROIBIDOS:**
   - Todo o root layout `(ferramentas)`: `/conferir` e `/[loteria]/conferir` (enforced via regra ESLint que bloqueia `@/components/ads` em `(ferramentas)`, `src/components/confere/**` e `src/components/volante/**`).
   - Dentro ou adjacente de forma confusa a qualquer componente de volante (`VolanteCard`, `BetBoard`, `SeuJogoPanel`).
   - Páginas institucionais (`/sobre`, `/politica-de-privacidade`, `/termos-de-uso`, `/contato`), mantendo o portal transparente e livre de poluição em termos legais (`docs/02` §2).
3. **Pendência obrigatória registrada antes da futura ativação (não editar agora):**
   - **`docs/13` BAIXO-2 + `docs/18` `P-CSP`:** endurecer `informativoCsp` em `src/lib/security/headers.ts` (substituir `'unsafe-inline'` em script por hashes/`strict-dynamic` compatível com cache ISR e declarar allowlist explícita de domínios publicitários) e escapar `<`, `>`, `&`, `U+2028`, `U+2029` no `JsonLd.tsx` antes de liberar qualquer script de anúncio ou CMP.
   - **Consentimento LGPD / CMP (`P-legal`):** bloqueador formal fora do escopo atual (ver §5).

### 3.2 Mapa das 7 Cotas Comercializáveis e Geometria Responsiva (CLS = 0)

A grade comercializável da classe `(informativo)` contempla **exatamente 7 cotas**:
- **1 Carrossel Principal (`main-carousel`) = 3 cotas** (`top-carousel-1`, `top-carousel-2`, `top-carousel-3`).
- **1 Lateral Esquerda (`left-rail`) = 2 cotas** (`left-rail-1`, `left-rail-2`).
- **1 Lateral Direita (`right-rail`) = 2 cotas** (`right-rail-1`, `right-rail-2`).

#### Geometria Desktop (`>= 1280px` / `xl`)

Hoje `Container.tsx` usa `max-w-6xl` (`1152px`). Quando o shell publicitário de 3 colunas estiver ativo no `(informativo)`, o wrapper da página informativa amplia para `max-w-[1320px]`:

```text
+----------------------------------------------------------------------------------+
| Header (D21, sem anúncios dentro da nav)                                         |
+----------------------------------------------------------------------------------+
| [Breadcrumbs / H1 / UpdateStatus]                                                |
| [AD-CAROUSEL PRINCIPAL — 3 cotas rotativas: 728x90 / 970x90 (h: 90px fixo)]     |
+---------------------+------------------------------------+-----------------------+
| LATERAL ESQUERDA    | CONTEÚDO PRINCIPAL                 | LATERAL DIREITA       |
| 160px fixo          | minmax(0, 1fr) (~720px–780px)      | 300px fixo            |
| (sticky opcional    |                                    | (sticky opcional      |
|  top-6)             | - Último concurso / Volante info   |  top-6)               |
|                     | - Dezenas + Rateio                 |                       |
| [Cota L1: 160x300]  | - Conteúdo editorial               | [Cota R1: 300x250]    |
| (gap-6 = 24px)      | - Histórico / FAQ                  | (gap-6 = 24px)        |
| [Cota L2: 160x300]  |                                    | [Cota R2: 300x250]    |
+---------------------+------------------------------------+-----------------------+
```

- **Matemática de largura em `1280px`:** `160px` (esquerda) + `24px` (gap) + `720px` (miolo) + `24px` (gap) + `300px` (direita) + `48px` (padding lateral `px-6`) = `1276px <= 1280px` (sem overflow horizontal).
- **Por que `160px` à esquerda e `300px` à direita:** combina **Wide Skyscraper / Half-Skyscraper (`160×300` ou `160×600` com container `160×300` por cota)** na esquerda com o formato IAB de maior demanda e RPM do mercado brasileiro na direita (**`300×250` Medium Rectangle × 2**).
- **Por que o carrossel principal tem `90px` de altura no desktop (`728×90` / `970×90`):** mantém a dobra inicial desobstruída para o `<h1>`, `UpdateStatus` e dezenas do concurso (LCP protegido).

#### Comportamento Tablet (`768px–1279px`) e Mobile (`360px–767px`)

Em telas menores que `1280px`, laterais não podem comprimir o texto nem causar overflow horizontal. As cotas se reposicionam **em fluxo vertical entre seções secundárias** (nunca empilhadas todas juntas no topo nem coladas a botões):

| Breakpoint | Carrossel Principal (3 cotas) | Lateral Esquerda (2 cotas: L1, L2) | Lateral Direita (2 cotas: R1, R2) |
|---|---|---|---|
| **Desktop (`>= 1280px`)** | Topo abaixo do header/título (`max-w-[970px]`, `h-[90px]`, aceita `728×90` ou `970×90`) | Coluna esquerda `w-[160px]`: L1 e L2 (`160×300` ou `160×280` cada) | Coluna direita `w-[300px]`: R1 e R2 (`300×250` cada — Medium Rectangle) |
| **Tablet (`768px–1279px`)** | Topo abaixo do título (`w-full max-w-[728px]`, `h-[90px]`) | **Move-se para abaixo do bloco principal** (após `PrizeTable`), em faixa horizontal `grid-cols-2` (`300×250` / `320×100`) | Em `lg` (`1024–1279px`) mantém coluna direita `300px` (`720+24+300 <= 1024` com `px-4` só se `652px` miolo, ou desce em `md` abaixo do conteúdo em par `2 × 300×250`) |
| **Mobile (`360px–767px`)** | **Abaixo do primeiro card de resultado** (ou em faixa discreta `320×100`, `h-[100px]`, nunca antes do `<h1>` e das dezenas sorteadas para não atrasar o LCP!) | **In-feed #1 (L1)** após `PrizeTable` (`320×100` ou `300×250`); **In-feed #2 (L2)** após bloco editorial (`300×250`) | **In-feed #3 (R1)** entre histórico/calendário e links (`300×250`); **In-feed #4 (R2)** acima do `Footer` (`320×100` ou `300×250`) |

> **Regras de espaçamento e toque (política anti-clique acidental & WCAG):**
> - Todo contêiner de anúncio tem margem vertical mínima `my-6` (`24px`) separando-o de qualquer link, botão, paginação ou seletor de concurso.
> - No mobile `360px`, o formato `320×100` (Large Mobile Banner) ou `300×250` (Medium Rectangle) centraliza confortavelmente dentro dos `328px` úteis (`360px - 2×16px`), respeitando `CLS = 0` e zero corte lateral.

### 3.3 Rótulo, Modos de Exibição (`sem campanha`) e Garantia Matemática de `CLS = 0`

Cada `AdSlot` / `AdCarousel` recebe um estado explícito de operação para equilibrar **zero deslocamento de layout (`CLS = 0`)** e **experiência limpa sem caixas vazias**:

1. **Rótulo obrigatório quando ativo:** quando houver anúncio renderizado (campanha ativa ou rede programática habilitada), o contêiner exibe no topo o rótulo textual visível (não apenas em imagem) `"Publicidade"`, em `text-[11px] font-medium uppercase tracking-wider text-text-muted`, já incluído na **altura total reservada** do slot (ex.: altura do criativo `250px` + `20px` do rótulo = `270px` fixos com `box-sizing: border-box`).
2. **Comportamento nos 3 cenários de `"sem campanha"` / inativo:**

| Cenário | Comportamento visual e DOM | Como garante `CLS = 0` |
|---|---|---|
| **A. Modo Desligado (Estado atual da Fase 04: `adsEnabled = false`)** | `AdSlot` / `AdCarousel` **não é renderizado** no HTML (`return null`) e o layout `(informativo)` opera em coluna padrão sem áreas mortas ou molduras falsas de "Anuncie aqui". *(Um modo `debugSlots` restrito a ambiente de teste/Storybook permite visualizar as caixas pontilhadas com as dimensões reservadas para auditoria do `adm-design`.)* | Como nada aparece nem carrega tardiamente após o primeiro paint, `CLS = 0`. |
| **B. Ativo em venda direta, sem campanha configurada no SSR (`campaign === null`)** | Se o servidor já sabe no build/ISR que aquela cota não possui campanha nem fallback programático (`renderWhenEmpty: 'omit'`), a cota **não é renderizada no HTML inicial** (`return null`) ou exibe banner institucional neutro de largura/altura compatível. | Decisão tomada 100% no servidor antes do primeiro byte: o DOM nunca muda de tamanho no cliente → `CLS = 0`. |
| **C. Ativo aguardando preenchimento assíncrono / programático (`mode: 'programmatic'` ou `renderWhenEmpty: 'placeholder'`)** | O contêiner **reserva desde o SSR a largura/altura exata** (`w-[300px] h-[270px]` ou `min-h-[120px]`), com `contain: layout size` e `overflow-hidden`. Se a rede falhar ou retornar *no-fill*, o slot **nunca colapsa para 0px** após o paint; exibe placeholder neutro acessível (`bg-surface-muted border border-border rounded-xl`, `aria-hidden="true"` quando decorativo ou aviso institucional próprio *"Conferência 100% no navegador e gratuita"* sem links externos). | A caixa nasce no tamanho final no SSR e jamais encolhe ou cresce depois que o usuário começa a ler → `CLS = 0`. |

### 3.4 Interface de Dados e Props para Futura Gestão de Campanhas (Sem Backend)

Criar em `src/components/ads/types.ts` (apenas contratos puros de apresentação, bloqueados fora de `(informativo)` pelo ESLint):

```ts
export type AdQuotaId =
  | 'top-carousel-1'
  | 'top-carousel-2'
  | 'top-carousel-3'
  | 'left-rail-1'
  | 'left-rail-2'
  | 'right-rail-1'
  | 'right-rail-2';

export type AdPlacement = 'main-carousel' | 'left-rail' | 'right-rail';

export type AdFormat =
  | '970x90'
  | '728x90'
  | '320x100'
  | '300x250'
  | '160x300'
  | '160x600';

export interface AdCreative {
  /** URL interna ou CDN autorizada na CSP futura; imagem com dimensões explícitas. */
  imageUrl: string;
  alt: string;
  width: number;
  height: number;
  destinationUrl: string;
  /** Atributos seguros obrigatórios em links patrocinados. */
  rel: 'sponsored noopener noreferrer';
  advertiserName: string;
}

export interface AdCampaign {
  id: string;
  quotaId: AdQuotaId;
  /** Janela de veiculação em ISO-8601 (avaliada no servidor/snapshot, nunca relógio instável). */
  startsAt: string;
  endsAt: string;
  status: 'active' | 'paused' | 'ended';
  /** Restrição opcional por slug de modalidade (ausente = todas as informativas). */
  targetLotteries?: readonly string[];
  /** Reserva responsiva por breakpoint. */
  desktopFormat: AdFormat;
  mobileFormat: AdFormat;
  creative: AdCreative;
}

export interface AdSlotProps {
  quotaId: AdQuotaId;
  placement: AdPlacement;
  campaign: AdCampaign | null;
  /** Feature flag global: false durante toda a Fase 04. */
  adsEnabled: boolean;
  /** Comportamento quando `adsEnabled === true` e `campaign === null`. */
  emptyBehavior?: 'omit' | 'placeholder';
  /** Modo somente-teste para inspeção visual de reservas sem campanha. */
  debugLayoutPreview?: boolean;
}

export interface AdCarouselProps {
  campaigns: readonly AdCampaign[]; // até 3 cotas: top-carousel-1..3
  adsEnabled: boolean;
  emptyBehavior?: 'omit' | 'placeholder';
  /** Intervalo mínimo >= 6000 ms quando autoplay estiver ligado; ignorado se reduced-motion. */
  autoRotateMs?: number;
  debugLayoutPreview?: boolean;
}
```

### 3.5 Carrossel Acessível (`AdCarousel`) e Carga Tardia sem Prejudicar LCP

1. **Requisitos obrigatórios de acessibilidade (`AdCarousel`, quando existir campanha > 1):**
   - **Semântica:** `<section role="region" aria-roledescription="carrossel" aria-label="Destaques comerciais">` contendo o rótulo visível `"Publicidade"`.
   - **Controle do usuário:** botão explícito **Pausar / Retomar rotação** (`min-h-11 min-w-11` = `44×44px`, `aria-pressed={paused}`), botões **Slide anterior** e **Próximo slide** (`min-h-11 min-w-11`), e indicadores de cota (`1 de 3`, `2 de 3`, `3 de 3` com `aria-current="true"`).
   - **Sem autoplay agressivo:** intervalo mínimo de `>= 7000 ms`; pausa automaticamente em `mouseenter`, `focusin`, perda de visibilidade da aba (`document.hidden`) e permanentemente ao clicar em Pausar.
   - **Respeito a `prefers-reduced-motion: reduce`:** autoplay **completamente desativado** por padrão e transições instantâneas sem animação lateral.
   - **Gestão de foco e leitores de tela:** slides não ativos recebem `aria-hidden="true"` e `inert` (ou `tabIndex={-1}` nos links internos) para impedir foco fantasma via `Tab`; `aria-live="off"` durante rotação automática (para não interromper a leitura do resultado) e `aria-live="polite"` somente quando o usuário aciona manualmente Anterior/Próximo.
2. **Orçamento de JS e Estratégia de Carga Tardia (LCP intacto):**
   - Quando `adsEnabled === false` ou houver `0` ou `1` campanha ativa, o componente não hidrata código cliente (`0 KB` de JS).
   - Quando o carrossel interativo estiver ativo com 2–3 cotas, o client component (`'use client'`) deve pesar **`<= 4 KB` gzip** (usando CSS nativo / scroll-snap, sem bibliotecas externas de slider), mantendo o teto de `90 KB` gzip do `(informativo)` (`docs/18` §2.3).
   - **Proteção de LCP:**
     - Imagens do `AdCarousel` usam `fetchPriority="low"` e carregamento diferido pós-hidratação quando fora da viewport crítica (`IntersectionObserver` com `rootMargin: '200px'` para `left-rail-2`, `right-rail-2` e in-feeds mobile).
     - O `<h1>`, o bloco de dezenas sorteadas (`DrawNumbers`) e o `UpdateStatus` têm prioridade absoluta de pintura antes de qualquer criativo comercial.
     - Futuros scripts de rede (AdSense/GPT) só poderão ser carregados após consentimento CMP e evento pós-interação / `requestIdleCallback`, nunca bloqueando `<head>` nem o primeiro render.

---

## 4. Divisão de Trabalho (`adm-design` × `op-front`), Integração com `docs/18` e Critérios de Aceite

### 4.1 Sequência e Divisão por Etapa (Pós-Gate Etapa 0)

As entregas abaixo alinham-se diretamente às etapas **D, E, F, H, L, M, N** do `docs/18-fase04-plano-tecnico.md` (§4):

| Etapa (`docs/19` / `docs/18`) | Responsável | Entregável concreto | Pré-requisito |
|---|---|---|---|
| **3A — Correções de UX/A11y baseline** *(alimenta `docs/18` L)* | `op-front` (impl.) + `adm-design` (validação visual) | Corrigir UX-1 (`Header` 8+ modalidades mobile), UX-2 (`GameSelector` mobile + `bg-accent-ink/80`), UX-3 (`SeuJogoPanel` `grid-cols-1 sm:grid-cols-2`), UX-4 (`ExtrasSelector` `aria-disabled`), UX-5 (foco no `#resultado-conferencia`), UX-6 (`Ball.tsx` `"Dezena 00"`), UX-7 (`selecao.ts` `crypto.getRandomValues`), UX-8 (`loading.tsx` proporcional, `error.tsx` sem `<main>` duplicado, `StaleBanner` + `UpdateStatus` sem duplicação). | Gate Etapa 0 (`UpdateStatus` + A3–A6 fechados) |
| **4A — Validação factual de pendências editoriais** | `adm-design` + `op-logica` (via manager) | Auditar nas páginas oficiais da CAIXA os itens bloqueados do §2.4 (dias semanais, rateios pendentes, prazo de prescrição) e registrar URL + data em `docs/07`. | — |
| **4B — Copy e contrato editorial** *(alimenta `docs/18` D, E)* | `adm-design` (redação factual + gabarito) + `adm-eng` (contrato Zod/metadata) | Produzir copy factual para as modalidades habilitadas (`listEnabled()`) nos 7 pilares, com `sourceUrl` + `verifiedAt`, respeitando volume mínimo útil (§2.3) e bloco anti-thin em `/[slug]/concurso/[n]`. | 4A |
| **4C — Rotas editoriais + OG + Breadcrumbs** *(alimenta `docs/18` D, E, F)* | `op-front` (impl.) + `adm-design` (review) | Implementar as 5 novas rotas (`como-jogar`, `como-conferir`, `regras-e-premiacao`, `calendario-de-sorteios`, `perguntas-frequentes`), `ModalitySubnav` com CTA D21 `<a href="/[slug]/conferir">`, `FAQPage` JSON-LD (D59), `opengraph-image` sem marca da CAIXA (`docs/18` §1.7), filtro `FERRAMENTAS_RE` testado e `sitemap` D35 atualizado. | 4B + `docs/18` B/C |
| **5A — Esqueleto de slots `AdSlot`/`AdCarousel` (INATIVO)** | `op-front` (impl.) + `adm-design` (review) + `auditor-seg` (D21) | Criar `src/components/ads/{types,AdSlot,AdCarousel}.tsx`, shell responsivo de 3 colunas em `(informativo)` preparado para as 7 cotas com `adsEnabled = false` global, regra ESLint bloqueando `@/components/ads` em `(ferramentas)` e `src/components/{confere,volante}` e suite E2E em modo `debugLayoutPreview` validando `CLS = 0` e acessibilidade do carrossel. | 3A + 4C |

### 4.2 Critérios de Aceite Mensuráveis (Obrigatórios para Homologação)

| Categoria | Critério mensurável | Ferramenta / Evidência |
|---|---|---|
| **Estabilidade visual (`CLS`)** | `CLS = 0` (`<= 0,001`) nos slots `AdSlot`/`AdCarousel` (tanto em `adsEnabled=false`, `emptyBehavior='omit'` quanto em `emptyBehavior='placeholder'` / `debugLayoutPreview`) e `CLS <= 0,05` global em todas as rotas (mobile `360px` e desktop `1280px`). | Playwright LayoutShift observer + Lighthouse CI |
| **Contraste cromático** | Razão `>= 4,5:1` em texto normal (`>= 3:1` em texto grande e ícones/bordas de foco) nos modos claro e escuro, incluindo `UpdateStatus`, rótulo `"Publicidade"`, badges e botões do `AdCarousel`. | Teste unitário `contraste-tokens.test.ts` + `@axe-core/playwright` |
| **Acessibilidade automatizada** | `0` violações no `@axe-core/playwright` (severidade `critical`, `serious` e `moderate`) em todas as páginas informativas, novas rotas editoriais, conferidor e estados do `AdCarousel` preview. | `tests/e2e/acessibilidade.spec.ts` |
| **Lighthouse** | **Accessibility `>= 0,95`** (meta do portal: `1,00` alinhado ao `docs/18`), **SEO `= 1,00` (`100`)** nas rotas informativas/editoriais indexáveis, **Performance `>= 0,90`** mobile e `>= 0,95` desktop (`LCP <= 2,5 s`, `TBT` proxy de `INP <= 200 ms`). | `@lhci/cli` mobile + desktop (com `.gate.lock`) |
| **Alvos de toque e responsividade** | Controles de carrossel, links do `Header`, `ModalitySubnav` e `ExtrasSelector` com `>= 44×44px` (`min-h-11`); células de volante em `360px` com `>= 24×24px` + espaçamento (WCAG 2.5.8); zero overflow horizontal (`scrollWidth <= innerWidth`) em `360px`, `768px`, `1280px` e `1440px`. | E2E responsivo + inspeção visual (claro/escuro) |
| **SSR e D21 / Privacidade** | Conteúdo completo das 7 páginas visível com **JavaScript desabilitado** (`docs/18` §3.1); **zero** imports de `@/components/ads` ou scripts externos em `(ferramentas)`; links para `/conferir` exclusivamente `<a href>`; teste sentinela verde; `0` requisições a terceiros. | ESLint + `sentinela-aposta.spec.ts` + E2E headers/CSP |
| **Orçamento de bundle** | JS gzip first-load `<= 90 KB` no `(informativo)` e `<= 160 KB` no `(ferramentas)` (`docs/18` §2.3), com `AdCarousel` inativo pesando `0 KB` e ativo `<= 4 KB`. | `bundle-report.ts` (`docs/18` Etapa G) |

---

## 5. Riscos, Dependências e Pontos de Alinhamento com `docs/18`

### 5.1 Riscos e Dependências (Incluindo Itens Fora de Escopo)

| ID | Risco / Dependência | Status / Escopo | Mitigação / Tratamento |
|---|---|---|---|
| **DEP-0** | **Gate Etapa 0 (`docs/17` A3–A6 + `UpdateStatus`)** | Bloqueador de início | Nenhuma implementação das etapas 3–5 começa antes da aprovação do manager na correção de atualização. |
| **DEP-LEGAL** | **LGPD, CMP (Consent Management Platform), atualização de Política de Privacidade e aprovação em política do Google AdSense** | **Fora de escopo desta fase (pendência formal)** | Bloqueio explícito: nenhum script de anúncio ou cookie publicitário pode entrar em produção sem CMP auditada pelo `auditor-seg` e revisão jurídica dos textos de privacidade. |
| **DEP-CSP** | **`docs/13` BAIXO-2 + `docs/18` `P-CSP`** (`informativoCsp` usa `'unsafe-inline'` e `JsonLd.tsx` não escapa `<>&`) | **Pendência de segurança antes de anúncios** | Não alterar CSP agora; `adm-eng` e `auditor-seg` definem hashes/`strict-dynamic` sem quebrar cache ISR (`docs/18` §2.1) e o escape de `JsonLd.tsx` antes da futura ativação de tags. |
| **RISK-THIN** | **Risco de conteúdo fino / repetitivo entre modalidades** | Alto (SEO) | Exigir tabelas combinatórias reais, exemplos T-casos verificados de `docs/07` e FAQs únicas por loteria (§2.3); barrar publicação de modalidade sem dados oficiais completos (`D35` + `editorialPublished`). |
| **RISK-FACT** | **Fatos ainda não confirmados oficialmente** (dias semanais exatos, rateios de Dupla/Timemania/Dia de Sorte/+Milionária, preço Super Sete/Federal, 80 times) | Alto (Integridade P2) | Proibir valores inferidos no texto publicado; publicar somente o que tem fonte + data em `docs/07`/`rules.ts` (§2.4). |
| **RISK-REV** | **Meta comercial ~R$ 20k/mês vs. clutter publicitário** | Comercial / UX | A receita depende de tráfego orgânico, RPM do nicho, taxa de ad-blockers e fill-rate das 7 cotas. Jamais sacrificar LCP/CLS ou poluir o conferidor (ferramenta de retenção/retorno orgânico) para forçar cliques; manter `AdCarousel` discreto (`90px`/`100px`) e cotas laterais bem espaçadas (`>= 24px`). |

### 5.2 Pontos de Alinhamento com o Plano Técnico (`docs/18-fase04-plano-tecnico.md`)

1. **`UpdateStatus` em HTML cacheado (`docs/18` §7.4):** totalmente adotado na §1.3 — exibição apenas do timestamp absoluto do `status.json` no servidor, sem cálculo de tempo relativo em SSR.
2. **JSON-LD (`docs/18` §1.6 / D59):** remoção do `Event`, uso de `WebPage` + `BreadcrumbList` nas novas rotas editoriais, `ItemList` na p.1 do histórico e `FAQPage` exclusivamente na rota `/[slug]/perguntas-frequentes` com espelhamento 1:1 do texto visível.
3. **Orçamento de bundle e `next/og` (`docs/18` §1.7 / §2.3):** rotas editoriais 100% Server Components (`0 KB` cliente); `AdCarousel` com `0 KB` quando `adsEnabled = false` e `<= 4 KB` quando ativo; `opengraph-image` estática por modalidade sem logo da CAIXA.
4. **Classificação de rota em `headers.ts`:** confirmar na revisão técnica com `adm-eng` que `/[slug]/como-conferir` permanece na classe `informativo` (regex `FERRAMENTAS_RE` atual já exige `/conferir` no fim sem prefixo `como-`, devendo ganhar teste explícito).
5. **Largura do `Container` para as 3 colunas futuras:** alinhar com `adm-eng` que a expansão para `max-w-[1320px]` fica restrita ao wrapper das páginas monetizáveis de `(informativo)` **somente quando `adsEnabled === true`**, preservando `max-w-6xl` (`1152px`) intacto em `(ferramentas)` e enquanto os anúncios estiverem inativos.

---

## 6. Revisão Mobile v2 — Ergonomia de Uma Mão (Pós-Evidência Real)

> **Base empírica:** inspeção visual das 148 capturas e dos relatórios `medidas-360.{md,json}` e `medidas-390.{md,json}` em `test-results/capturas-mobile/` (`360×640` e `390×844`, modos claro e escuro, dados reais dos concursos Mega-Sena 3086 e Lotomania 3000), comparada com `docs/referencia/volante-prototipo.html` e os achados `UX-1..8` (§1.2).  
> **Invariantes preservadas:** identidade visual em papel (`--semantic-paper`, picote e paleta AA por modalidade), conferidor 100% no navegador (sem armazenamento nem rede), isolamento D21 (`(informativo)` separado de `(ferramentas)`, navegação por `<a href>` nativo ao cruzar layouts) e zero anúncios/telemetria no conferidor.

### 6.1 Diagnóstico Quantitativo e Visual do Fluxo Real (`abrir → ver último resultado → conferir`)

| Tela / Etapa do fluxo | Medida real (`360×640` / `390×844`) | Atrito real observado nas capturas |
|---|---|---|
| **Home (`/`)** | `1º conteúdo útil`: **381px**; `9` alvos `< 44px` (`5` `< 24px`: links `<h3>` `Mega-Sena` `90×20`, `Lotofácil` `67×20`, `Quina` `45×20`, `Lotomania` `81×20` + skip link `1×1`; header `"Portal de Loterias"` `136×36`, `"Quina"` `39×44`); `105` nós `< 14px`; `0` fixos. | Na dobra `360×640` (`mob-home-dobra-360-claro.png`), o header em 2 linhas + introdução empurram `"Últimos resultados"` para `381px` e cortam o botão `"Conferir apostas da Mega-Sena"` abaixo dos `640px`. Os links de título dos cards têm apenas `20px` de altura. |
| **Hubs (`/[loteria]`)** | `1º conteúdo útil`: **364px**; `6` alvos `< 44px` (`2` `< 24px`: CTA **`"Conferir apostas da Mega-Sena"` `241×20px`** e **`"Conferir apostas da Lotomania"` `232×20px`**); `12–26` nós `< 14px`; `0` fixos. | O link principal que leva o usuário do resultado direto para o conferidor (`mob-hub-lotomania-360-claro.png`) é um `<a href>` textual de apenas **20px de altura** (abaixo até do mínimo WCAG 2.5.8 de `24px`), e `PrizeTable` espreme `"Acumulou: sem rateio nesta faixa"` em 3–4 linhas na 3ª coluna (`mob-concurso-lotomania-360-escuro.png`). |
| **Escolha (`/conferir`)** | `1º conteúdo útil`: **305px**; `63` alvos `< 44px`; `85` nós `< 14px`; `0` fixos. | Todos os 8 cards do `GameSelector` vêm abertos em `grid-cols-2` (~450px); em `360×640` o usuário ainda não vê as dezenas do volante na 1ª dobra. |
| **Conferidor (`/[loteria]/conferir`)** | `1º conteúdo útil` (volante): **1073px** (`360px`) / **1056px** (`390px`); `63` alvos `< 44px` na Mega/Quina e `103` na Lotomania (dezenas **`26×26px` a `360px`** e **`29×29px` a `390px`**); `85–125` nós `< 14px`; **`0` elementos fixos/sticky**. | O usuário precisa rolar **quase 2 telas inteiras** (`~1073px`) por `Header` + `<h1>` + `GameSelector` (8 cards) + `Zona segura` + `UpdateStatus` + `StaleBanner` antes de tocar na dezena `01`. Durante a marcação, `"Seu jogo"` fica fora da tela; na Lotomania após marcar 50 dezenas (`mob-volante-lotomania-conferido-premiado-360-claro.png`), `"Seu jogo"` repete **50 bolinhas laranja** acima do botão `"Conferir com o resultado"` e do `"Resultado da conferência"`, obrigando nova rolagem longa (`mob-polegar-fim-conferir-lotomania-360-claro.png`). |
| **Fluxo completo (`Home → Conferir`)** | Playwright marcou `8 toques, 0 rolagens manuais` (resultado em `y=258px@360` / `y=478px@390`). | **Falsa comodidade no script:** o Playwright faz auto-scroll silencioso antes de cada `.click()`. Com o polegar humano em `360×640`, exige `~1.073px` de rolagem para iniciar a marcação e `+400–700px` para verificar preço, atingir `"Conferir"` e ler o resultado. |
| **Limitação de medição** | Teclado virtual do SO não emulável no Playwright headless. | Riscos de auto-zoom (`<input>` `< 16px` em `ContestNavGoto.tsx`) e sobreposição de teclado cobrindo barra sticky inferior exigem prevenção por CSS/HTML e checagem manual em aparelho físico. |

### 6.2 Decisão Estratégica da Grade `10×10` a `360px` (Trade-off e Justificativa)

Em `360px` de largura útil, `10 colunas × 44px = 440px > 360px`: **é matematicamente impossível** manter 10 colunas sem rolagem horizontal dando `44×44px` a cada bolinha. Avaliamos as 4 estratégias possíveis:

| Estratégia avaliada | Matemática em `360px` | Impacto UX / Risco | Decisão |
|---|---|---|---|
| **A. Refatorar para `5×12` (Mega) / `5×20` (Lotomania)** | `5` cols cabem `~56px` por célula (`>= 44px`). | **Descartada:** quebra a leitura por década (`01–10`, `11–20`... `91–00`) herdada do volante físico (`docs/11` §7 e `volante-prototipo.html`) e dobra a altura da Lotomania para **20 linhas (~1.250px)** — o usuário passaria 2 telas rolando só para achar a dezena `95`. | Não adotar |
| **B. `Zoom / Pan` (pinça ou scroll horizontal 2D)** | Mantém `44px` em canvas `>= 480px`. | **Descartada:** cria overflow horizontal na tela principal, exige duas mãos ou arrasto lateral que disputa gesto com toque na dezena e destrói a conferência rápida com uma mão. | Não adotar |
| **C. Área expandida `36px` com overlap** | `10 × 36 = 360px` sem margens/gaps. | **Inviável puro em `360px`:** sem margem do container e sem gap entre vizinhos, o passo centro-a-centro continua `<= 33px` dentro de `336px` úteis — expandir hitbox além do passo sobrepõe botões vizinhos. | Não adotar |
| **D. 10 colunas otimizadas (`30–33px`) + `touch-manipulation` + Entrada Rápida opcional + ações `>= 44px`** | Reduzir chrome lateral no mobile (`Container` `px-2.5` + `VolanteCard` `p-2` sem `px-1` extra + `gap-[3px]`) recupera `~40px` perdidos → células passam de **`26×26px` para `~30×30px` (`360px`) e `~33×33px` (`390px`)**, `+33%` de área tocável, `>= 24px` WCAG 2.5.8 com folga. | Preserva 100% do mapa mental do papel e mantém toda a cartela da Mega (`6` linhas) visível de uma vez; elimina o cansaço de tocar 15–50 bolinhas pequenas oferecendo **Entrada Rápida opcional** (digitar/colar números) e mantém **todas** as ações primárias (`Surpresinha`, `Limpar`, `Completar`, `Conferir`, CTAs, barra sticky) em **`>= 44×44px`**. | **ADOTADA** |

### 6.3 Comparação com `volante-prototipo.html` e Extensão de `UX-1..8`

- **Por que `docs/referencia/volante-prototipo.html` parecia mais ágil:** não tinha `Header` de 2 linhas nem os 3 banners empilhados (`Zona segura`, `UpdateStatus`, `StaleBanner`), usava padding mínimo (`body` `16px`, `.slip` `14px`) e colocava o título direto no topo. Contudo, o próprio protótipo tinha 3 dívidas no celular: (1) grade `.games` abria todos os cards empilhados antes do volante, (2) `.panel` `"Seu jogo"` descia inteiro para baixo do volante sem barra sticky de progresso/CTA e (3) repetia todas as bolinhas marcadas acima do botão `"Conferir"`.
- **Alinhamento com `UX-1..8` (§1.2):** `MV2-01..12` abaixo operacionalizam e aprofundam `UX-1` (Header mobile sem quebra), `UX-2` (`GameSelector` horizontal/colapsável + `bg-accent-ink/80`), `UX-3` (`SeuJogoPanel` responsivo), `UX-4` (`aria-disabled` em `ExtrasSelector`), `UX-5` (foco acessível no resultado) e `UX-8` (skeletons/banners), sem contradizer nenhum requisito da Fase 04.

### 6.4 Lista Priorizada de Mudanças (`Antes → Depois`, Risco e Critérios Mensuráveis)

#### Prioridade ALTA (Impacto direto na dobra, alcance do polegar e fluxo principal)

| ID | Área / Arquivo | Antes (evidência real) | Depois (especificação objetiva Mobile v2) | Risco & Mitigação | Critério de aceite mensurável |
|---|---|---|---|---|---|
| **MV2-01** | **Header mobile compacto** (`src/components/layout/Header.tsx`) | Lista `flex-wrap` ocupa `~108px` (2 linhas) com 4 modalidades e `~180px` com 8+; `"Portal de Loterias"` tem `36px` de altura e `"Quina"` `39px` de largura. | Em `< 768px`, barra em **linha única (`min-h-14`, `<= 60px`)**: marca à esquerda (`min-h-11 inline-flex items-center`), CTA `"Conferir"` (`min-h-11`) e `<details><summary>` nativo `"Loterias"` (`min-h-11 min-w-11`) listando todas de `listEnabled()` (D21 `<a href>`, 0 KB JS). No `>= 768px`, mantém barra horizontal completa. | **Baixo.** `<details>` nativo pode cobrir conteúdo se abrir inline; usar painel `absolute left-0 right-0 top-full z-30 border-b bg-surface shadow-lg` com `min-h-11` por item e sem JS (D21). | Altura do `<header>` `<= 60px` a `360px` e `390px`; **0** links no header `< 44px` de altura (e largura `>= 44px` nos itens principais/ícones); `0` violações `axe`. |
| **MV2-02** | **`GameSelector` fora da dobra no conferidor** (`src/components/volante/GameSelector.tsx`, `[loteria]/conferir/page.tsx`) | `grid-cols-2` com 8 cards `min-h-24` (`~450px`) + `Zona segura` (`~112px`) + `UpdateStatus` + `StaleBanner` empurram o volante para **`1073px@360` / `1056px@390`**. | Em `< 640px`, o `GameSelector` vira **trilho horizontal compacto** (`flex overflow-x-auto snap-x gap-2 pb-1`, `min-h-12`, pílulas mostrando nome + regra curta opcional em `12px`, sem os 6 pontinhos no mobile) **com scroll automático CSS/âncora na ativa ou resumo ativo + botão `"Trocar"`**; card `"Zona segura"` vira faixa discreta de 1 linha (`text-xs py-2`) **abaixo** do volante no mobile (ou micro-rodapé interno do card). Em `/[loteria]/conferir`, o volante começa **logo após** `<h1>` + seletor compacto + `UpdateStatus`. Trocar `bg-white/90` por `bg-accent-ink/80` nos pontinhos (UX-2). | **Médio.** Trilho horizontal precisa sinalizar continuidade (borda lateral / próximo card parcialmente visível `w-[148px] shrink-0`). Manter `<nav aria-label="Modalidades do conferidor">` e `aria-current="page"` para leitores de tela e zero CLS. | `1º número do volante` visível em **`<= 380px`** (`y <= 380px`) a `360px` e `390px` (quando não houver `StaleBanner`; `<= 460px` com `StaleBanner`); redução de `~700px` de rolagem inicial; `CLS = 0`. |
| **MV2-03** | **Barra fixa inferior sticky `"Seu jogo / Conferir"` + colapso da prévia redundante** (`src/components/confere/BetBoard.tsx`) | `0` elementos fixos/sticky. Usuário não vê contagem/valor enquanto marca; na Lotomania vê **50 bolinhas repetidas** acima de `"Conferir com o resultado"` e `#resultado-conferencia`. | Em `< 1024px` (`lg:hidden`), exibir **barra inferior sticky** (`sticky bottom-0 z-20`, `pb-[max(0.625rem,env(safe-area-inset-bottom))]`, altura total útil `<= 68px`, fundo `bg-surface/95 backdrop-blur border-t border-border`) contendo: (1) resumo esquerdo `"N/M dez."` + `valor` (ou `"Pronto · R$ X"` / `"K acertos"` após conferir); (2) **botão primário `min-h-11` no canto inferior direito (zona do polegar)**: `"Faltam X"` (desabilitado/informativo) quando incompleto, ou `"Ver resultado"` (scroll suave/instantâneo para `#resultado-conferencia` + foco `UX-5`) quando válido; (3) micro-ação `"Limpar"` `min-h-11` quando `selected.length > 0`. Dentro do `<aside>` `"Seu jogo"` no mobile, **ocultar as bolinhas duplicadas por padrão atrás de `<details><summary>` `"Ver N dezenas marcadas"`** (já estão destacadas na grade acima!), mantendo contadores + CTA desktop e aviso legal logo abaixo. | **Médio.** Risco de barra sticky sobrepor último botão do volante ou ficar alta demais em paisagem. **Mitigação:** `sticky bottom-0` dentro do fluxo + `scroll-padding-bottom: 84px` e desabilitar `sticky` em `@media (max-height: 480px)` (paisagem); testar sem sobreposição no E2E mobile. | Barra sticky visível durante toda a marcação (`height <= 72px`); **<= 8 toques** Home → Conferido (Mega-Sena) com **<= 1 rolagem curta** ou `0` rolagens para ver contagem/preço/CTA; `0` sobreposição de botões/links; `CLS = 0`. |
| **MV2-04** | **CTAs de conferência nos Hubs e títulos da Home `>= 44×44px`** (`src/app/(informativo)/[loteria]/page.tsx`, `src/app/(informativo)/page.tsx`) | Nos Hubs (`mob-hub-lotomania-360-claro.png`), `"Conferir apostas da Mega-Sena"` (`241×20px`) e `"Conferir apostas da Lotomania"` (`232×20px`) têm **20px de altura** (`< 24px`!). Na Home, os links `<h3>` das modalidades medem `45–90 × 20px` e `py-8` empurra resultados para `381px`. | Nos Hubs (`estado ok/stale/unavailable`), transformar `"Conferir apostas da {Modalidade}"` em botão/link `Button` (`inline-flex min-h-11 w-full sm:w-auto items-center justify-center rounded-xl bg-action px-4 text-sm font-semibold text-on-action`). Na Home: reduzir `py-8` para `py-4 sm:py-10` e condensar subtítulo; dar `inline-flex min-h-11 items-center py-1` aos links `<h3>` dos cards (ou exibir par explícito `"Conferir"` + `"Ver rateio"` com `min-h-11`). | **Baixo.** Links em `<a href>` nativo preservam D21 intacto; atenção apenas à ordem de contraste `bg-action / text-on-action` já validada em `contraste-tokens.test.ts`. | **0** alvos `< 24px` (exceto skip link `sr-only`); CTAs dos Hubs e links de card da Home com **`height >= 44px`**; `1º card de resultado` visível com botão CTA completo dentro da dobra de `640px` (`y <= 260px` início do 1º card). |
| **MV2-05** | **Recuperação de área na grade `10×10` (`30–33px`) + botões do volante em `grid-cols-2` + Entrada Rápida opcional** (`Container.tsx`, `VolanteCard.tsx`, `VolanteCell.tsx`, `BetBoard.tsx`) | Células 10-col em **`26×26px` (`360px`)** e **`29×29px` (`390px`)** porque `Container` (`px-4`), `VolanteCard` (`p-3 + border-2 + px-1`) e `gap-1` comem `~104px`. Botões `Surpresinha/Limpar/Completar/Espelho` empilham em `grid-cols-1` (`~200px` altura). Sem opção de digitar dezenas na Lotomania (50 toques). | (a) No mobile (`< 640px`), `Container` de `(ferramentas)` `px-2.5 sm:px-6`, `VolanteCard` `p-2 sm:p-4` sem `px-1` redundante, `NumberGrid`/`VolanteGrid` `gap-[3px] sm:gap-1.5` → células sobem para **`~30×30px` (`360px`) / `~33×33px` (`390px`)**; (b) `BetBoard.tsx` L147 usar `grid-cols-2 gap-2` também no mobile (2 botões lado a lado, todos `min-h-11`, reduzindo altura pela metade); (c) **Entrada rápida opcional** (`<details>` discreto `"Digitar ou colar dezenas"` no topo/rodapé do `VolanteCard`, `<input type="text" inputMode="numeric" className="text-base min-h-11">`, 100% cliente em memória, aceita `04 12 23...` ou `041223...` e aplica direto na seleção). | **Médio-Alto (entrada rápida) / Baixo (geometria).** A entrada rápida não pode enviar dados nem gravar em storage (D21/P1) e precisa respeitar `rules.universe` / `pick.max` com feedback claro em `aria-live`. **Mitigação:** parser puro validado por testes unitários + inclusão no escopo da sentinela `sentinela-aposta.spec.ts`. | Célula 10-col `>= 29×29px` a `360px` (`>= 32×32px` a `390px`), zero overflow horizontal; botões de ação do volante `>= 44px` em 2 colunas; usuário consegue conferir jogo completo via digitação/colagem em **<= 3 ações** (colar/digitar → aplicar → ver resultado). |

#### Prioridade MÉDIA (Legibilidade de tabelas, feedback tátil, teclado virtual e paisagem)

| ID | Área / Arquivo | Antes (evidência real) | Depois (especificação objetiva Mobile v2) | Risco & Mitigação | Critério de aceite mensurável |
|---|---|---|---|---|---|
| **MV2-06** | **Tabela de premiação responsiva em `360px`** (`src/components/lottery/PrizeTable.tsx`) | 3 colunas espremem `"6 acertos + ACUMULOU"` e quebram `"Acumulou: sem rateio nesta faixa"` em 3–4 linhas (`mob-concurso-lotomania-360-escuro.png`). | Em `< 640px`, manter `<table>` semântica porém com linhas em **layout card compacto** (`block sm:table` com cabeçalho `sr-only sm:not-sr-only` e cada `<tr>` em grid `2 colunas`: faixa + badge `"ACUMULOU"` à esquerda, ganhadores + prêmio unitário alinhados à direita/linha inferior) OU `overflow-x-auto` com cabeçalho curto `"Prêmio"`. **Recomendado:** layout empilhado por faixa no `< 640px` (elimina scroll horizontal e quebras estranhas). | **Baixo.** Risco apenas de perder associação coluna-dado em leitores de tela se usar `display: block` sem cuidado. **Mitigação:** manter `<th>`/`<td>` semânticos com rótulo inline `sr-only` (`"Ganhadores: "`, `"Prêmio: "`) ou testar com `@axe-core/playwright`. | Zero overflow horizontal a `360px`; nenhuma célula quebrando em > 2 linhas na Lotomania/Mega; `0` violações `axe`. |
| **MV2-07** | **Feedback imediato de toque e prevenção de zoom/seleção acidental** (`VolanteCell.tsx`, `ExtrasSelector.tsx`, `BetBoard.tsx`) | Sem `touch-action: manipulation`, sem `select-none`, sem estado `:active`; clicar rápido em `01, 02, 03` arrisca zoom de toque duplo; `#resultado-conferencia` aparece fora da viewport sem mover foco (UX-5). | Adicionar `touch-manipulation select-none active:scale-95` em `VolanteCell.tsx`, `ExtrasSelector.tsx` e botões de ação; substituir `disabled` nativo por `aria-disabled` no `ExtrasSelector.tsx` (UX-4); ao acionar `"Ver resultado"` / `"Conferir"`, executar `scrollIntoView` (respeitando `prefers-reduced-motion`) + `tabIndex={-1}` + `el.focus({ preventScroll: true })` no heading `#resultado-conferencia` (UX-5). | **Baixo.** Sem efeito colateral de layout (`scale-95` só no estado ativo); atenção para `@media (prefers-reduced-motion: reduce)` já zerar transições em `globals.css`. | Resposta imediata (`0 ms` delay de double-tap zoom); foco programático cai no título `"Resultado da conferência"` ao acionar o botão; `0` violações `axe`. |
| **MV2-08** | **Teclado virtual (iOS auto-zoom) & Paisagem mobile** (`ContestNavGoto.tsx`, `BetBoard.tsx`, `globals.css`) | `ContestNavGoto.tsx` L65 usa `text-sm` (`14px`) no `<input type="number">`, disparando **auto-zoom forçado no iOS Safari**; em paisagem (`640×360` / `844×390`), `sm:` ativa layout intermediário e barra sticky pode cobrir área útil. | Garantir `text-base` (`16px`) em todos os `<input>` e `<select>` (`ContestNavGoto`, entrada rápida de dezenas, futuro seletor da Timemania); adicionar `scroll-margin-bottom: 5.5rem` nos campos/botões abaixo do volante; desativar `sticky` da barra inferior em `@media (max-height: 480px)` (orientação paisagem no celular). | **Baixo (não emulável em headless).** Como o Playwright headless não abre teclado virtual nativo, a regra `font-size >= 16px` (`text-base`) e `max-height: 480px` é verificada por CSS computed style no E2E + inspeção manual em aparelho real antes de produção. | `getComputedStyle(input).fontSize >= 16px` em todos os inputs; em `640×360` e `844×390` paisagem, barra sticky não ocupa área fixa da dobra (`position: static`). |

#### Prioridade BAIXA (Tipografia mínima, modo escuro e consistência visual)

| ID | Área / Arquivo | Antes (evidência real) | Depois (especificação objetiva Mobile v2) | Risco & Mitigação | Critério de aceite mensurável |
|---|---|---|---|---|---|
| **MV2-09** | **Elevar textos sub-12px e melhorar legibilidade de rótulos** (`BetBoard.tsx`, `SeuJogoPanel.tsx`, `Ball.tsx`, `GameSelector.tsx`) | `85–125` nós `< 14px`: avisos legais em `text-[11px]`, `.resumo` `12.48px`, `orderIndex` `10px`. | Elevar avisos legais de `text-[11px]` para `text-xs` (`12px`); no `GameSelector.tsx`, trocar `text-[0.78rem]` por `text-xs` (`12px` no mobile, `13px` no desktop) e ajustar `SeuJogoPanel.tsx` L74 para `grid-cols-1 sm:grid-cols-2 min-w-0` (UX-3). Manter `orderIndex` `10px` apenas como marcador `aria-hidden` decorativo, reforçando borda `border-text-muted/30` no escuro. | **Muito baixo.** Leve aumento de `~6px` na altura do bloco legal no final da página; impacto nulo na dobra. | Nenhum texto informativo essencial `< 12px` (`getComputedStyle >= 12px`, exceto superíndice decorativo `orderIndex`); paridade `SeuJogoPanel` sem vazamento em `360px`. |
| **MV2-10** | **Refinamento do modo escuro no volante e nos banners** (`GameSelector.tsx`, `UpdateStatus.tsx`, `tokens.css`) | Pontinhos decorativos do `GameSelector` usam `bg-white/90` mesmo sobre cores pastéis com texto `#0f172a` no escuro (`mob-volante-lotofacil-conferido-premiado-360-escuro.png`); seleção ativa usa `ring-text` branco forte. | Trocar `bg-white/90` por `bg-accent-ink/85` (UX-2); manter contraste AA já comprovado dos badges e aumentar levemente `border-warning/40` / `bg-warning/15` no modo escuro apenas se necessário para distinguir borda em OLED (verificar nas capturas finais). | **Muito baixo.** Somente tokens já aprovados e testados por `contraste-tokens.test.ts`. | `contraste-tokens.test.ts` verde (`>= 4,5:1` texto normal, `>= 3:1` bordas/UI); zero regressão visual claro/escuro. |
| **MV2-11** | **Unificação de `completarSelecao` e polimento residual `StaleBanner`** (`selecao.ts`, `StaleBanner.tsx`) | `selecao.ts` usa `Math.random()` (`UX-7`); `StaleBanner.tsx` L46 abre com `(` se `ultimoContest === null` no modo `contexto` (nota residual da Etapa 0). | Passar `randomIntInclusive` (`crypto.getRandomValues`) para `completarSelecao` (`UX-7`); em `StaleBanner.tsx` modo `contexto`, renderizar `Último concurso salvo: ${ultimoContest} (${formatDateBR(drawDate)})` ou `Último resultado de ${formatDateBR(drawDate)}` quando `ultimoContest === null`. | **Muito baixo.** Funções puras com cobertura unitária existente. | `vitest` verde; zero `Math.random()` em `src/components/confere/**`; zero parêntese órfão com `ultimoContest = null`. |
| **MV2-12** | **Coerência de foco/skeleton em `loading.tsx` e `error.tsx`** (`[loteria]/loading.tsx`, `error.tsx`) | `loading.tsx` genérico `h-64` gera salto visual ao carregar `PrizeTable` + banners (`UX-8`). | Skeleton proporcional ao card real (`h-8` título + `h-7` status + `h-20` dezenas + `h-56` rateio) e páginas `error.tsx` contextuais sem `<main>` duplicado (`UX-8`). | **Baixo.** Sem risco para D21; `CLS <= 0,05` mantido em carregamentos. | `CLS <= 0,05` global (`CLS = 0` em transições do conferidor); zero `<main>` duplicado no DOM de erro. |

### 6.5 Divisão de Trabalho para o `op-front` (Frentes Incrementais Pós-Gate)

Sugere-se executar em **3 entregas sequenciais curtas**, com validação visual do `adm-design` ao final de cada entrega (usando o mesmo conjunto `capturas-mobile` + medições automáticas em `360×640`, `390×844` e paisagem `640×360`):

1. **Entrega M1 — Navegação e Alvos Críticos (`MV2-01`, `MV2-04`, `MV2-11`):**
   - `Header.tsx` com linha única + `<details>` `"Loterias"` no mobile (`<= 60px`);
   - `Button` / `min-h-11` nos CTAs de conferência dos Hubs (`[loteria]/page.tsx`) e nos links de card da Home (`(informativo)/page.tsx`) + `py-4 sm:py-10` na Home;
   - `selecao.ts` (`crypto`) e ajuste residual de `StaleBanner.tsx`.
2. **Entrega M2 — Ergonomia de Uma Mão no Conferidor (`MV2-02`, `MV2-03`, `MV2-05`, `MV2-07`):**
   - `GameSelector.tsx` compacto horizontal no `< 640px` + `bg-accent-ink/85` + reposicionamento discreto de `"Zona segura"` em `(ferramentas)/[loteria]/conferir/page.tsx` e `(ferramentas)/conferir/page.tsx`;
   - `BetBoard.tsx`: barra inferior `sticky bottom-0` no `< 1024px`, `<details>` para lista de bolinhas marcadas quando `selected.length > 0`, botões em `grid-cols-2 gap-2`, foco acessível no `#resultado-conferencia` (`UX-5`) e acordeão opcional `"Digitar ou colar dezenas"` (`100%` em memória, validado contra `rules`);
   - `Container.tsx` / `VolanteCard.tsx` / `VolanteCell.tsx` / `ExtrasSelector.tsx`: ganho de área `10-col` (`>= 29–30px@360`, `>= 32–33px@390`), `touch-manipulation select-none active:scale-95` e `aria-disabled` (`UX-4`).
3. **Entrega M3 — Tabelas, Teclado Virtual, Paisagem e Gate Final (`MV2-06`, `MV2-08`, `MV2-09`, `MV2-10`, `MV2-12`):**
   - `PrizeTable.tsx` com cards compactos no `< 640px`;
   - `ContestNavGoto.tsx` com `text-base` (`16px`) + regras `@media (max-height: 480px)` para paisagem;
   - `SeuJogoPanel.tsx` (`grid-cols-1 sm:grid-cols-2`), textos `text-xs` (`>= 12px`) e `[loteria]/loading.tsx` / `error.tsx` (`UX-8`);
   - **Gate obrigatório `op-front` + `adm-design`:** re-rodar `capturas-mobile` (`360×640`, `390×844` e `640×360` paisagem, claro e escuro), confirmar `1º volante <= 380px`, **0** alvos `< 24px` (e **0** ações principais `< 44px`), `CLS = 0`, `axe = 0` violações e sentinela de privacidade D21 verde.

