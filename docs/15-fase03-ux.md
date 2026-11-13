# 15 — Especificação de UX/UI da Fase 03: Expansão de Modalidades e Novos Volantes

> **Responsável:** adm-design (Design, UX e Frontend)  
> **Destinatários:** manager (Coordenador), op-front (Implementação UI), adm-eng (Engenharia de Dados e Regras), auditor-seg (Auditoria Independente de Segurança)  
> **Status:** Especificação Técnica e Contrato Visual da Fase 03  
> **Data:** 13 de novembro de 2026  
> **Bases e Diretrizes Normativas:**  
> - `docs/00-arquitetura.md` (Decisões D1–D36, com destaque para D21: dois root layouts isolados, D27: centavos inteiros, D28: `DataState`, D31: motor genérico, D33: apostas múltiplas somam cotas, D34: habilitação por modalidade em PR único, D36: backfill por janela recente).  
> - `docs/10-fase02-contratos-ui.md` (Contratos de UI e semântica de estados).  
> - `docs/11-redesign-volante.md` (Direção de arte do volante de papel, tokens, alvos de toque e acessibilidade).  
> - `docs/12-contrato-modalidades.md` (Contrato de dados, regras e oráculos das 8 primeiras modalidades).  
> - `docs/referencia/volante-prototipo.html` (Protótipo aprovado pelo usuário: cartões sólidos coloridos, volante de papel, painel "Seu Jogo").  
> - `docs/referencia/parecer-adm-eng-docs11.md` (Parecer técnico: ajustes B1–B6).  

---

## 1. Contexto, Escopo e Organização da Fase 03

### 1.1 Objetivo e Deliberação do Usuário
A **Fase 03** expande o Portal de Resultados e Conferência para **todas as modalidades ativas de loterias da CAIXA Econômica Federal**, preservando a identidade visual aprovada pelo usuário: **cartões sólidos coloridos, metáfora tátil do volante de papel e painel lateral/inferior "Seu Jogo"**.

Todas as entregas da Fase 03 mantêm estritos os guardrails do projeto:
1. **P1 — Privacidade por Construção:** Toda a conferência é 100% executada no navegador do usuário. Nenhuma aposta, número de bilhete, palpite ou filtro sai do cliente.
2. **P2 — Integridade Estrita de Dados:** Sem resultados simulados, sem preenchimentos aleatórios apresentados como oficiais e sem dados fictícios. Na ausência de snapshot oficial homologado, a UI assume o estado `unavailable`.
3. **D21 — Fronteira Rígida de Dois Root Layouts:** Telas informativas e hubs vivem em `(informativo)`. O volante interativo e a conferência vivem exclusivamente em `(ferramentas)` sob `/[loteria]/conferir`. Transições entre ambientes ocorrem estritamente por navegação de documento completa (`<a href>` nativo, nunca `next/link`).
4. **Sem Marcas da CAIXA (B3):** Paleta própria do portal com contraste comprovado por teste ($\ge 4.5:1$ AA), sem logos, símbolos institucionais ou tipografia da CAIXA. Atribuição textual padronizada: *"Fonte: Loterias CAIXA"* com link público.
5. **Preço Versionado em Código (B2):** Preços sempre em centavos (`rules.price.value`), com rótulo *"Valor da aposta"* e aviso legal da data de verificação. Preço nunca vem de payload e nunca entra no cálculo de premiação (D20).
6. **Sem AdSense, sem deploy externo e sem Fase 04 nesta fase.**

---

### 1.2 Organização Sequencial em Ciclos (3.1 a 3.4)

A expansão obedece rigorosamente a quatro ciclos sequenciais. **Nenhum ciclo avança sem o fechamento completo do ciclo anterior** (implementação + testes + validação visual do adm-design + auditoria do auditor-seg + aceite formal do manager):

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│ CICLO 3.1: Loterias de Dezenas Puras e Grandes Grades                                  │
│ Modalidades: Lotofácil, Quina, Lotomania                                               │
│ Foco: Grades regulares (5x5, 8x10, 10x10), início em 00, espelho e faixa de 0 acertos │
└───────────────────────────────────────────┬────────────────────────────────────────────┘
                                            │
                                            ▼
┌────────────────────────────────────────────────────────────────────────────────────────┐
│ CICLO 3.2: Loterias de Sorteio Múltiplo e Seletores Extras Obrigatórios                │
│ Modalidades: Dupla Sena, Timemania, Dia de Sorte                                       │
│ Foco: 2 sorteios independentes (Dupla), Time do Coração (80 times) e Mês de Sorte      │
└───────────────────────────────────────────┬────────────────────────────────────────────┘
                                            │
                                            ▼
┌────────────────────────────────────────────────────────────────────────────────────────┐
│ CICLO 3.3: Loterias de Geometria Posicional e Matrizes Mistas                          │
│ Modalidades: Super Sete, +Milionária                                                   │
│ Foco: 7 colunas posicionais verticais (Super Sete) e Matriz 6 dezenas + 6 trevos       │
└───────────────────────────────────────────┬────────────────────────────────────────────┘
                                            │
                                            ▼
┌────────────────────────────────────────────────────────────────────────────────────────┐
│ CICLO 3.4: Loterias de Prognósticos Esportivos, Bilhetes e Avaliação de Inativas       │
│ Modalidades: Loteca (14 jogos 1/X/2), Federal (bilhete de 5 dígitos)                   │
│ Pesquisa: Status de modalidades extintas (Lotogol/outras) via docs/14                  │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Páginas Dedicadas por Modalidade e Reuso de Componentes

### 2.1 Estrutura de Rotas por Modalidade (D1, D21)

Cada modalidade ativa ganha seu conjunto completo de páginas dedicadas, distribuídas entre os dois root layouts:

```
src/app/
├── (informativo)/
│   └── [loteria]/
│       ├── page.tsx                           # Hub da modalidade: Último resultado, rateio, regras e CTA conferir
│       ├── concurso/
│       │   └── [numero]/page.tsx              # Página canônica do concurso (SSR/ISR, SEO, JSON-LD, breadcrumb)
│       └── historico/
│           ├── page.tsx                       # Redirecionamento permanente 308 -> /historico/pagina/1
│           └── pagina/
│               └── [n]/page.tsx               # Histórico paginado (pageSize = 20), janela recente (D36)
│
└── (ferramentas)/
    ├── conferir/page.tsx                      # Seletor global de ferramentas
    └── [loteria]/
        └── conferir/page.tsx                  # Conferidor interativo isolado (CSP com nonce, no-store)
```

---

### 2.2 Anatomia das Páginas Dedicadas

#### 1. Hub da Modalidade (`/[loteria]`)
* **Propósito:** Ponto central de informação da loteria, indexável, com carregamento rápido via ISR (`revalidate = 120`).
* **Elementos da Interface:**
  1. **Cabeçalho da Modalidade:** Nome canônico, badge da modalidade com token `--color-lottery-<slug>`, resumo da regra e data/horário padrão dos sorteios.
  2. **Card do Último Concurso Homologado:** Número do concurso, data de realização por extenso, dezenas/elementos sorteados, situação de rateio ("Acumulou" ou "X ganhadores no prêmio principal") e valor estimado para o próximo concurso.
  3. **Call-to-Action Principal (CTA):** Botão proeminente:
     ```html
     <a href="/[slug]/conferir" class="btn-action">
       Preencher volante e conferir aposta
     </a>
     ```
     *(Navegação de documento completa nativa, D21).*
  4. **Tabela de Premiação Oficial (`PrizeTable`):** Discriminação de todas as faixas oficiais, número de ganhadores e prêmio unitário em R$ (`prizeCents / 100`).
  5. **Barra de Navegação entre Concursos (`ContestNav`):** Links para concursos anteriores e atalho para o histórico completo.
  6. **Resumo das Regras Oficiais:** Como jogar, quantidade mínima e máxima de marcações, faixas de premiação e probabilidade resumida.

#### 2. Página Canônica do Concurso (`/[loteria]/concurso/[numero]`)
* **Propósito:** URL estável para indexação no Google (`revalidate = 600`).
* **Elementos:**
  1. Breadcrumbs acessíveis: `Início > [Nome da Loteria] > Concurso [N]`.
  2. Apresentação fiel do sorteio daquele concurso específico.
  3. CTA secundário: `<a href="/[slug]/conferir?concurso=[numero]">Conferir aposta neste concurso</a>`.
  4. Detalhes de apuração: cidades com ganhadores (quando disponíveis no snapshot), arrecadação total e valor acumulado para concurso especial.

#### 3. Histórico Paginado (`/[loteria]/historico/pagina/[n]`)
* **Propósito:** Navegação cronológica pelos concursos arquivados.
* **Elementos:**
  1. Grade de `ContestCard` exibindo número, data, dezenas sorteadas e situação de rateio.
  2. Paginação acessível com botões "Anterior", números de página e "Próxima".
  3. Alerta contextual de janela recente (D36), explicitando a extensão do histórico carregado.

#### 4. Conferidor Interativo (`/[loteria]/conferir`)
* **Propósito:** Ferramenta interativa de seleção e conferência instantânea, isolada em `(ferramentas)`.
* **Elementos:**
  1. `GameSelector`: Pílulas de troca entre modalidades com links nativos `<a href="/[slug]/conferir">`.
  2. Seletor de concurso base: Concurso ativo para conferência com badge de status (`ok`, `stale`, `parcial`, `unavailable`).
  3. `VolanteCard`: Cartão de papel estilizado com a grade própria da modalidade.
  4. Painel `SeuJogoPanel`: Painel sticky com dezenas/itens marcados, estatísticas, Surpresinha criptográfica, Limpar e botão Conferir.
  5. Painel de Resultado (`CheckerResult`): Demonstrativo de acertos, cotas por faixa e prêmio total estimado oficial.

---

### 2.3 Matriz de Componentes Compartilhados e Diferenciação por Modalidade

| Componente | Função Principal | Diretório | Reuso na Fase 03 | Variação por Modalidade |
| :--- | :--- | :--- | :--- | :--- |
| `VolanteCard` | Cartão de papel (`--color-paper`) com picote (`--color-paper-line`) | `src/components/volante/` | Compartilhado em todas | Ajuste de largura (Federal usa card compacto; Loteca usa lista expandida) |
| `VolanteGrid` | Grade tátil com roving tabindex 2D | `src/components/volante/` | Mega, Lotofácil, Quina, Lotomania, Dupla, Timemania, Dia de Sorte, +Milionária | Configuração de colunas: 5 (Lotofácil, Dupla, +Milionária), 7 (Dia de Sorte), 10 (Mega, Quina, Lotomania, Timemania) |
| `VolanteCell` | Célula tátil (`role="checkbox"`) | `src/components/volante/` | Loterias de dezenas | Formatação de 2 dígitos ("01", "00" na Lotomania) |
| `SeuJogoPanel` | Painel de controle, resumo, Surpresinha e botão Conferir | `src/components/volante/` | Compartilhado em todas | Adaptação para exibir colunas (Super Sete), secos/duplos/triplos (Loteca) ou bilhete (Federal) |
| `GameSelector` | Navegação nativa `<a href>` entre conferidores | `src/components/volante/` | Compartilhado em todas | Exibe somente modalidades `enabled: true` (D34), com badge "Em breve" nas demais |
| `PrizeTable` | Tabela de rateio acessível | `src/components/lottery/` | Compartilhado em todas | Ajuste de cabeçalhos e rótulos (`label` do `prizeTiers`, D31) |
| `ContestNav` | Navegação entre concursos | `src/components/lottery/` | Compartilhado em todas | Baseado no `firstContest` e `lastContest` do snapshot |
| `FallbackWarning` | Alerta de fonte não oficial | `src/components/lottery/` | Compartilhado em todas | Exibido quando `verifiedOfficial === false` (D11) |

---

### 2.4 Matriz Diferencial de Todas as Modalidades da Fase 03

```
┌─────────────────┬──────────┬───────────┬──────────────┬───────────────┬─────────────────┬──────────────┐
│ Modalidade      │ Slug     │ Universo  │ Seleção      │ Sorteio       │ Extras / Tipo   │ Preço Base*  │
├─────────────────┼──────────┼───────────┼──────────────┼───────────────┼─────────────────┼──────────────┤
│ Mega-Sena       │mega-sena │ 1 a 60    │ 6 a 20       │ 6             │ —               │ R$ 6,00      │
│ Lotofácil       │lotofacil │ 1 a 25    │ 15 a 20      │ 15            │ —               │ R$ 3,50      │
│ Quina           │quina     │ 1 a 80    │ 5 a 15       │ 5             │ —               │ R$ 3,00      │
│ Lotomania       │lotomania │ 00 a 99   │ 50 fixo      │ 20            │ Aposta Espelho  │ R$ 3,00      │
│ Dupla Sena      │dupla-sena│ 1 a 50    │ 6 a 15       │ 6 + 6         │ 2 Sorteios      │ R$ 3,00      │
│ Timemania       │timemania │ 1 a 80    │ 10 fixo      │ 7             │ 1 Time (80)     │ R$ 3,50      │
│ Dia de Sorte    │dia-de-   │ 1 a 31    │ 7 a 15       │ 7             │ 1 Mês (Jan-Dez) │ R$ 2,50      │
│                 │ sorte    │           │              │               │                 │              │
│ +Milionária     │mais-     │ 1 a 50    │ 6 a 12       │ 6 + 2 trevos  │ 2 a 6 Trevos ☘  │ R$ 6,00      │
│                 │milio...  │           │              │               │                 │              │
│ Super Sete      │super-sete│ 7 colunas │ 1 a 3 p/ col │ 1 p/ coluna   │ Posicional      │ R$ 3,00      │
│                 │          │ (0 a 9)   │ (7 a 21 tot) │ (7 dígitos)   │                 │              │
│ Loteca          │loteca    │ 14 jogos  │ 1, X ou 2    │ 14 resultados │ 1 Duplo obrig.  │ R$ 4,00      │
│ Federal         │federal   │ Bilhetes  │ 1 bilhete    │ 5 prêmios     │ Bilhete 5 díg.  │ Variável/    │
│                 │          │ 5 dígitos │              │ principais    │                 │ conforme ed. │
└─────────────────┴──────────┴───────────┴──────────────┴───────────────┴─────────────────┴──────────────┘
*Preços em centavos inteiros (D27), versionados em código com data de verificação e fonte oficial (B2).
```

---

## 3. Especificação Detalhada dos Novos Volantes e Estruturas

O documento `docs/11` especificou com excelência as matrizes geométricas clássicas. Esta seção estabelece o **contrato definitivo de UX, acessibilidade, geometria mobile e paleta cromática para as três modalidades com estruturas inéditas**: **Super Sete**, **Loteca** e **Loteria Federal**.

---

### 3.1 Super Sete (Loterias Posicionais por Coluna)

#### 3.1.1 Mecânica Oficial e Regras de Marcação
* O volante contém **7 colunas independentes**, numeradas ordenadamente da **Coluna 1** à **Coluna 7**.
* Cada coluna dispõe de 10 números, dispostos verticalmente de **0 a 9**.
* **Aposta Simples:** Marcação de exatamente **1 número por coluna** (total de 7 números marcados).
* **Aposta Múltipla (Regra de Equilíbrio Obrigatória da CAIXA):**
  - Permite marcar de 8 a 21 números no total.
  - Para marcar 2 números em uma coluna, **todas as 7 colunas devem ter ao menos 1 número marcado**.
  - Para marcar 3 números em uma coluna, **todas as 7 colunas devem ter ao menos 2 números marcados**.
  - Nenhuma coluna pode conter mais de 3 números.
* **Cálculo de Jogos:** Produto da quantidade de números marcados em cada coluna:
  $$\text{Jogos} = \prod_{c=1}^{7} n_c$$
* **Conferência Posicional:** O sorteio extrai 1 dígito por coluna. Um acerto ocorre **única e exclusivamente se o número marcado na Coluna $C$ for idêntico ao sorteado na Coluna $C$**.

#### 3.1.2 Geometria Visual e Adaptação Mobile Estrita (360px)
* **Desktop ($\ge 860\text{px}$):**
  - Grade horizontal de 7 colunas verticais lado a lado (`grid-template-columns: repeat(7, minmax(0, 1fr))`).
  - Cada coluna possui um cabeçalho estético ("COLUNA 1" a "COLUNA 7"), seguido da pilha vertical de 10 células circulares de 0 a 9.
* **Mobile Estreito (Viewport base de 360px — 328px úteis descontando padding de 16px de cada lado):**
  - Largura útil total: $328\text{px}$.
  - Distribuição em 7 colunas com espaçamento (`gap`) de $4\text{px}$:
    $$328\text{px} - (6 \times 4\text{px}) = 304\text{px} \implies \frac{304\text{px}}{7} \approx 43,4\text{px por coluna}$$
  - Diâmetro das células: **$34\text{px}$ de diâmetro**, centralizadas na coluna de $43,4\text{px}$.
  - Atendimento Pleno à WCAG 2.2: O diâmetro de $34\text{px}$ com espaçamento atende com margem de segurança ao critério **WCAG 2.5.8 (Target Size Minimum $\ge 24\times 24\text{px}$)**.
  - **Zero Rolagem Horizontal:** Todas as 7 colunas cabem com folga e nitidez na tela de 360px.

```
Layout Mobile Super Sete (360px):
┌────────────────────────────────────────────────────────┐
│  COL 1   COL 2   COL 3   COL 4   COL 5   COL 6   COL 7 │  <- Cabeçalho
├────────────────────────────────────────────────────────┤
│   (0)     (0)     (0)     (0)     (0)     (0)     (0)  │  <- Linha 0
│   (1)     (1)     (1)     (1)     (1)     (1)     (1)  │  <- Linha 1
│   (2)     (2)     (2)     (2)     (2)     (2)     (2)  │  <- Linha 2
│   ...     ...     ...     ...     ...     ...     ...  │
│   (9)     (9)     (9)     (9)     (9)     (9)     (9)  │  <- Linha 9
└────────────────────────────────────────────────────────┘
```

#### 3.1.3 Identidade Cromática Auditada (Contraste AA)
* Paleta do portal própria para o Super Sete (sem verde-limão da CAIXA):
  - **Modo Claro:** `--semantic-lottery-super-sete: #0f766e;` (Teal 700)
    - Contraste medido com texto branco (`#ffffff`): **5,58:1** (Aprovado WCAG AA).
  - **Modo Escuro:** `--semantic-lottery-super-sete: #2dd4bf;` (Teal 400)
    - Contraste medido com fundo escuro (`#1b2026`): **8,78:1** (Aprovado WCAG AA).
    - Contraste com texto escuro sobre a célula (`#0f172a`): **9,66:1** (Aprovado WCAG AA).

#### 3.1.4 Acessibilidade, Semântica ARIA e Roving Tabindex 2D
* **Agrupamento Semântico:**
  - Cada coluna é agrupada em um contêiner com `role="group"` e `aria-label="Coluna X"`.
* **Semântica das Células:**
  - Cada número possui `role="checkbox"`, `aria-checked="true|false"` e `aria-label="Coluna X, número Y"`.
  - Exemplo: `aria-label="Coluna 1, número 7"`. O leitor de tela anuncia nativamente o estado ("marcado" ou "não marcado").
* **Navegação por Teclado (Roving Tabindex 2D em 7×10):**
  - Apenas a célula atualmente em foco possui `tabIndex={0}`; as outras 69 possuem `tabIndex={-1}`.
  - `ArrowUp` / `ArrowDown`: Move o foco para o número anterior ou posterior dentro da mesma coluna (ex.: do 4 para o 5 na Coluna 1).
  - `ArrowLeft` / `ArrowRight`: Move o foco horizontalmente para o mesmo número na coluna adjacente (ex.: do número 5 da Coluna 1 para o número 5 da Coluna 2).
  - `Home` / `End`: Move para o número 0 ou número 9 da coluna atual.
  - `Space` / `Enter`: Alterna a marcação do número.
* **Bloqueio por Regra de Equilíbrio sem Quebra de Foco:**
  - Quando a coluna atinge o limite permitido (ou o teto de 3 números, ou por violação da regra de equilíbrio), as células não marcadas recebem `aria-disabled="true"` (e **nunca** o atributo HTML `disabled`).
  - Tentativas de clique anunciam no `aria-live="polite"`: *"Para marcar mais números nesta coluna, complete as demais colunas primeiro."*

#### 3.1.5 Painel "Seu Jogo" Adaptado para Super Sete
* Exibe os números selecionados agrupados por coluna:
  ```
  [Col 1: 5] [Col 2: 8] [Col 3: 1, 4] [Col 4: 3] [Col 5: 8] [Col 6: 2] [Col 7: 0]
  ```
* Contador: *"8 números marcados em 7 colunas (2 jogos simples)"*.
* Botão Surpresinha: Preenche 1 número aleatório criptográfico (`crypto.getRandomValues`) por coluna.

---

### 3.2 Loteca (Loterias de Prognósticos Esportivos 1/X/2)

#### 3.2.1 Mecânica Oficial e Regras de Marcação
* O concurso é composto por uma **grade fixa de 14 partidas de futebol** (Jogo 01 a Jogo 14), definidas previamente pela programação oficial.
* Para cada partida, o apostador assinala seu prognóstico:
  - **Coluna 1:** Vitória do time Mandante.
  - **Coluna X:** Empate entre as equipes.
  - **Coluna 2:** Vitória do time Visitante.
* **Aposta Mínima Obrigatória:** 14 jogos preenchidos, contendo **obrigatoriamente ao menos 1 Duplo** (13 jogos com 1 palpite e 1 jogo com 2 palpites, total de R$ 4,00).
* **Apostas Múltiplas:** Permite marcar duplos adicionais e triplos (marcar 1, X e 2 na mesma partida).
* **Cálculo de Jogos:**
  $$\text{Jogos} = 2^{D} \times 3^{T}$$
  *(Onde $D$ é a quantidade de palpites duplos e $T$ a quantidade de palpites triplos).*
* **Faixas de Premiação:** 14 pontos (acerto em todos os jogos), 13 pontos e 12 pontos.

#### 3.2.2 Geometria Visual e Adaptação Mobile (360px)
* A Loteca **não possui grade geométrica de bolinhas**. A interface organiza-se como uma lista vertical de 14 cartões de partidas.
* **Layout Responsivo por Partida (Card de Jogo):**
  - Cada partida vive em um card compacto com borda sutil.
  - Linha Superior: Identificação do jogo, data e campeonato (ex.: `Jogo 01 · Brasileirão · Sáb 16:30`).
  - Linha Intermediária: Confronto com tipografia nítida: `Mandante` × `Visitante`.
  - Linha Inferior (Seletores de Palpite): Três botões táteis proeminentes em linha horizontal:
    - Botão `[ 1 ] Mandante`
    - Botão `[ X ] Empate`
    - Botão `[ 2 ] Visitante`
* **Alvos de Toque Mobile (360px):**
  - Cada seletor `[ 1 ]`, `[ X ]`, `[ 2 ]` possui largura de aproximadamente $90\text{px}$ e altura de $44\text{px}$ (atendendo com folga ao critério AAA WCAG 2.5.5 $\ge 44\times 44\text{px}$).
  - Indicador de status no card da partida: Badge sutil *"Seco"* (1 marcado), *"Duplo"* (2 marcados) ou *"Triplo"* (3 marcados).

```
Card de Partida da Loteca no Mobile (360px):
┌────────────────────────────────────────────────────────┐
│ JOGO 01 · SÉRIE A · SÁBADO 16:30                       │
│ Time Mandante                 x         Time Visitante │
├────────────────────────────────────────────────────────┤
│  ┌──────────────┐   ┌──────────────┐   ┌─────────────┐ │
│  │ [ 1 ] Mand.  │   │   [ X ] Emp. │   │ [ 2 ] Vis.  │ │ <- Alvos 44px
│  └──────────────┘   └──────────────┘   └─────────────┘ │
│  Status: Palpite duplo marcado (1 e X)                 │
└────────────────────────────────────────────────────────┘
```

#### 3.2.3 Identidade Cromática Auditada (Contraste AA)
* Paleta do portal própria para a Loteca (tom esportivo refinado):
  - **Modo Claro:** `--semantic-lottery-loteca: #9a3412;` (Rust/Orange 800)
    - Contraste medido com texto branco (`#ffffff`): **7,29:1** (Aprovado WCAG AA).
  - **Modo Escuro:** `--semantic-lottery-loteca: #fb923c;` (Orange 400)
    - Contraste medido com fundo escuro (`#1b2026`): **7,24:1** (Aprovado WCAG AA).
    - Contraste com texto escuro sobre o seletor ativo (`#0f172a`): **7,89:1** (Aprovado WCAG AA).

#### 3.2.4 Acessibilidade, Semântica ARIA e Teclado
* Cada partida é envolvida por um elemento `<fieldset>` acessível, com `<legend>` descritivo:
  ```html
  <fieldset class="loteca-match">
    <legend class="sr-only">Jogo 1: Mandante contra Visitante</legend>
    <!-- Botões de palpite -->
  </fieldset>
  ```
* Cada botão opera como checkbox (`role="checkbox"`) com `aria-checked="true|false"`:
  - `aria-label="Jogo 1, Vitória do Mandante (Coluna 1)"`
  - `aria-label="Jogo 1, Empate (Coluna X)"`
  - `aria-label="Jogo 1, Vitória do Visitante (Coluna 2)"`
* **Navegação por Teclado:**
  - O usuário navega entre os jogos via `Tab`.
  - Dentro do jogo, as setas `Left` e `Right` alternam o foco entre Coluna 1, X e 2.
  - `Space` ou `Enter` marca/desmarca a opção.
  - As setas `Up` e `Down` movem o foco para o mesmo palpite na partida anterior ou seguinte.

#### 3.2.5 Painel "Seu Jogo" Adaptado para Loteca
* Contador de Jogos: *"14 jogos selecionados (13 secos, 1 duplo, 0 triplos) — 2 jogos"*.
* Validação de Regras:
  - Se houver jogos sem marcação: *"Preencha os palpites dos jogos pendentes: Jogo 3, Jogo 8"*.
  - Se não houver ao menos 1 duplo: *"A aposta mínima exige ao menos 1 palpite duplo"*.
* Botão Surpresinha: Gera palpites aleatórios com 1 duplo obrigatório.

---

### 3.3 Loteria Federal (Bilhetes Numerados de Extração)

#### 3.3.1 Mecânica Oficial e Ausência de Volante de Dezenas
* A Loteria Federal opera sob **modelo radicalmente distinto de todas as outras loterias**:
  - Não existe marcação de dezenas, colunas nem prognósticos.
  - O apostador adquire um bilhete físico pré-impresso contendo um **número de 5 dígitos** (de `00000` a `99999`) e a indicação de fração/série.
  - O sorteio oficial extrai **5 bilhetes correspondentes aos 5 prêmios principais** (1º ao 5º prêmio).
* **Faixas de Premiação Derivadas:**
  1. Bilhete Exato: Coincidência total com qualquer um dos 5 prêmios principais.
  2. Aproximações: Números imediatamente anterior e posterior ao bilhete do 1º prêmio (ex.: se o 1º prêmio for `35214`, as aproximações são `35213` e `35215`).
  3. Milhar: Os 4 últimos dígitos iguais aos do 1º prêmio (`_5214`).
  4. Centena: Os 3 últimos dígitos iguais aos do 1º prêmio (`__214`).
  5. Dezena: Os 2 últimos dígitos iguais aos do 1º prêmio (`___14`).
  6. Unidade: O último dígito igual ao do 1º prêmio (`____4`).
  7. Dezenas Finais: As 3 dezenas anteriores e posteriores à dezena do 1º prêmio.

#### 3.3.2 Design da Interface e Eliminação de Campos Irrelevantes
* **Princípio de Simplicidade Estrita:** É expressamente proibida a exibição de grades de bolhas, campos de surpresinha de números ou seletores vazios.
* A interface de conferência da Federal organiza-se em dois módulos funcionais limpos:

```
Conferidor da Loteria Federal (Visão Geral):
┌────────────────────────────────────────────────────────┐
│ 1. PAINEL DE CONSULTA DE BILHETE                       │
│                                                        │
│ Digite o número do seu bilhete (5 dígitos):            │
│ ┌────────────────────────────────────────────────────┐ │
│ │  3  5  2  1  4                                     │ │ <- Input Display Tabular
│ └────────────────────────────────────────────────────┘ │
│ [ Limpar ]              [ Conferir Bilhete no Concurso ]│
├────────────────────────────────────────────────────────┤
│ 2. RESULTADO OFICIAL HOMOLOGADO (Concurso 5918)        │
│                                                        │
│ 1º Prêmio:  Bilhete  3 5 2 1 4  ───  R$ 500.000,00     │
│ 2º Prêmio:  Bilhete  1 8 9 0 2  ───  R$  27.000,00     │
│ 3º Prêmio:  Bilhete  7 4 3 3 1  ───  R$  24.000,00     │
│ 4º Prêmio:  Bilhete  0 9 1 1 5  ───  R$  19.000,00     │
│ 5º Prêmio:  Bilhete  8 2 6 7 0  ───  R$  18.329,00     │
└────────────────────────────────────────────────────────┘
```

#### 3.3.3 Especificação do Input de Bilhete e Alvos de Toque
* **Campo Especializado de Bilhete (`TicketInput`):**
  - Atributos HTML: `type="text" inputmode="numeric" pattern="[0-9]*" maxlength="5" autocomplete="off" spellcheck="false"`.
  - Estilização: Fonte com dígitos tabulares destacados (`font-variant-numeric: tabular-nums; font-size: 1.75rem; letter-spacing: 0.35em; text-align: center;`).
  - Altura mínima: $56\text{px}$ (alvo de toque amplo e confortável em smartphones).
  - Máscara suave e auto-formatação sem quebra de cursor.
* **Validação Instantânea:**
  - Exibe aviso acessível caso o usuário insira menos de 5 dígitos: *"Digite os 5 dígitos do seu bilhete para conferir."*
  - O botão "Conferir Bilhete" permanece desabilitado (`opacity-50 cursor-not-allowed`) até a inserção do 5º dígito.

#### 3.3.4 Identidade Cromática Auditada (Contraste AA)
* Paleta do portal própria para a Loteria Federal (azul marinho clássico):
  - **Modo Claro:** `--semantic-lottery-federal: #1e3a8a;` (Blue 900)
    - Contraste medido com texto branco (`#ffffff`): **10,9:1** (Aprovado WCAG AA e AAA).
  - **Modo Escuro:** `--semantic-lottery-federal: #60a5fa;` (Blue 400)
    - Contraste medido com fundo escuro (`#1b2026`): **6,45:1** (Aprovado WCAG AA).
    - Contraste com texto escuro sobre cartões de destaque (`#0f172a`): **7,02:1** (Aprovado WCAG AA).

#### 3.3.5 Demonstrativo de Resultado da Conferência da Federal
* Quando o usuário clica em "Conferir Bilhete", a conferência analítica local examina todas as regras oficiais de premiação da Federal:
  - **Caso 1: Premiação Principal:** Se coincidir com um dos 5 bilhetes sorteados:
    - Card com borda verde de sucesso (`--color-success`).
    - Destaque: *"PARABÉNS! Seu bilhete foi sorteado no {X}º Prêmio principal!"* acompanhado do valor homologado daquele prêmio em R$.
  - **Caso 2: Premiação Secundária/Derivada:** Se coincidir com aproximação, milhar, centena, dezena ou unidade:
    - Discriminativo claro: *"Bilhete premiado por {tipo_derivacao} do 1º Prêmio ({digitos_coincidentes})"*.
  - **Caso 3: Sem Premiação:**
    - Feedback respeitoso e neutro: *"O bilhete informado não obteve premiação no concurso oficial selecionado."*

---

### 3.4 Tratamento de Modalidades Extintas ou Inativas (ex.: Lotogol)
* Loterias extintas pela CAIXA (como a **Lotogol**, encerrada oficialmente em 2019):
  - **Não possuem volante nem conferidor na Fase 03.**
  - Permanecem desabilitadas no registry (`enabled: false`).
  - O adm-eng documentará o status formal de cada modalidade histórica em `docs/14`.
  - Se no futuro for solicitado histórico de consultas arquivadas, a interface exibirá somente páginas estáticas somente-leitura com o badge explícito: *"Modalidade descontinuada pela CAIXA em [ano]"*, sem opção de conferir novas apostas.

---

## 4. Navegação entre Modalidades e Seleção de Concursos

### 4.1 Navegação entre Conferidores (`GameSelector` em Ferramentas)
* O componente `GameSelector` no topo de `/[loteria]/conferir` permite ao usuário alternar facilmente entre as loterias ativas:
  - Composto **estritamente por links `<a href="/[slug]/conferir">` nativos** (Decisão D21).
  - Cada clique dispara uma navegação completa de documento, garantindo o descarte absoluto de qualquer aposta em memória via evento `pagehide`.
  - **Acessibilidade do Seletor:**
    - Contêiner com `role="navigation"` e `aria-label="Escolha a loteria para conferir"`.
    - A modalidade atualmente ativa recebe a classe visual de destaque e o atributo obrigatório **`aria-current="page"`**.
    - No mobile, o seletor apresenta rolagem horizontal suave (`overflow-x: auto; scrollbar-width: none;`).

---

### 4.2 Seleção de Concursos e Política da Janela Recente (Decisão D36)

#### 4.2.1 Política da Janela Recente (50 Concursos)
Pela Decisão **D36**, a carga inicial do repositório contempla os **últimos 50 concursos por modalidade** (snapshot contíguo com `firstContest > 1`). O histórico completo será incorporado gradativamente.

#### 4.2.2 Experiência Visual e Avisos Contextuais
* **No Conferidor e no Hub:**
  - O seletor de concursos (`ContestNav`) expõe um controle acessível com os botões:
    - `[ < Concurso Anterior ]`
    - Seletor Dropdown / Combobox: Lista os concursos disponíveis no snapshot (`firstContest` a `lastContest`).
    - `[ Próximo Concurso > ]`
  - Se o usuário estiver no concurso mais antigo da janela recente (`concurso === firstContest`), o botão "Anterior" recebe `aria-disabled="true"` e opacidade reduzida.
* **Banner Educativo da Janela Recente:**
  - Um aviso discreto e permanente é exibido na base do seletor de concursos:
    > *"Exibindo os 50 concursos mais recentes homologados ({firstContest} a {lastContest}). A sincronização do histórico integral está em andamento."*
* **Acesso Direto via URL a Concurso Fora da Janela Recente / Inexistente (D28):**
  - Conforme a **Decisão D28** (`docs/00` §11 e `docs/10` §2.1): concurso inexistente no snapshot local aciona `notFound()` do Next.js (status **HTTP 404 real**), preservando a integridade de SEO e indexação.
  - A página 404 personalizada do segmento informativo orienta o usuário com atalho para o último resultado homologado ou histórico recente.
  - O status HTTP 200 com tag `<meta name="robots" content="noindex">` é reservado **exclusivamente** para o estado `unavailable` (quando todo o repositório/snapshot de uma modalidade estiver indisponível no filesystem).
  - **NUNCA inventar dezenas ou valores simulados (P2).**

---

## 5. Matriz Completa de Estados de Interface

A interface deve comportar-se com previsibilidade matemática e sem ruídos visuais diante de qualquer condição operacional da rede ou da CAIXA:

```
┌─────────────────┬──────────────────────────────────┬─────────────────────────────────┬─────────────────────────────────┐
│ Estado          │ Condição Técnica / Gatilho       │ Comportamento Visual no Hub     │ Comportamento no Conferidor     │
├─────────────────┼──────────────────────────────────┼─────────────────────────────────┼─────────────────────────────────┤
│ 1. Carregando   │ Requisição SSR em trânsito ou    │ Skeletons com altura reservada  │ Skeleton com a geometria exata  │
│    (Loading)    │ streaming de dados               │ (CLS < 0.1), aria-busy="true"   │ do volante da modalidade        │
├─────────────────┼──────────────────────────────────┼─────────────────────────────────┼─────────────────────────────────┤
│ 2. Erro         │ Falha de I/O, arquivo corrompido │ Alerta com botão "Recarregar"   │ Notificação em aria-live; aposta│
│    (Error)      │ ou exceção de renderização       │ Mensagem amigável sem jargão    │ em memória é preservada         │
├─────────────────┼──────────────────────────────────┼─────────────────────────────────┼─────────────────────────────────┤
│ 3. Indisponível │ Ausência total de snapshot       │ Página 200 noindex (D28)        │ Volante desabilitado (aria-     │
│  (Unavailable)  │ homologado no repositório        │ "Resultados temporariamente     │ disabled="true"); mensagem clara│
│                 │                                  │ indisponíveis pela CAIXA"       │ "Sem resultado oficial para ler"│
├─────────────────┼──────────────────────────────────┼─────────────────────────────────┼─────────────────────────────────┤
│ 4. Desatualizado│ Snapshot bom em cache, mas data  │ Banner âmbar datado (D10):      │ Volante funciona normalmente    │
│    (Stale)      │ passou das 23:59 do nextDrawDate │ "Atualização pendente — último  │ contra o concurso datado;       │
│                 │ sem novo concurso homologado     │ resultado de dd/mm/aaaa"        │ banner de aviso visível         │
├─────────────────┼──────────────────────────────────┼─────────────────────────────────┼─────────────────────────────────┤
│ 5. Parcial      │ Concurso sorteado mas rateio de  │ Dezenas sorteadas visíveis;     │ Conferência apura acertos;      │
│    (Parcial)    │ prêmios pendente pela CAIXA      │ Tabela com badge "Em apuração"  │ premiação exibe "Em apuração"   │
│                 │ (status: 'parcial', D9/D27)      │ sem valores em reais            │ sem valores monetários (D9)     │
└─────────────────┴──────────────────────────────────┴─────────────────────────────────┴─────────────────────────────────┘
```

---

## 6. Critérios Visuais de Aceite por Ciclo e Protocolo de Validação

O `adm-design` é a autoridade responsável por auditar e aprovar visualmente cada Pull Request (PR) submetido pelo `op-front`. **Nenhum PR é aprovado sem atender integralmente a este protocolo.**

### 6.1 Critérios Visuais Específicos por Ciclo

#### Ciclo 3.1: Lotofácil, Quina, Lotomania
* [ ] **Lotofácil:** Grade 5×5 harmoniosa, números de 01 a 25. Púrpura vibrante com contraste $\ge 6.8:1$. Contador de 15 a 20 dezenas.
* [ ] **Quina:** Grade 8×10, números de 01 a 80. Azul real com contraste $\ge 7.2:1$. Contador de 5 a 15 dezenas.
* [ ] **Lotomania:**
  - Grade 10×10 com universo 00 a 99 (D13), com **disposição visual fiel ao volante de papel físico: 01 a 99 e a dezena "00" posicionada no final do bilhete** (conforme `docs/11` §3.1 e função `dezenasDoVolante`).
  - Cor Laranja recalibrada obrigatória: `--semantic-lottery-lotomania: #c2410c;` comprovada com $\ge 4.5:1$ de contraste contra branco.
  - Regra de seleção estrita: Exatamente 50 dezenas (botão Conferir bloqueado até atingir 50).
  - Botão funcional "Aposta-Espelho" (`mirrorBet`), selecionando as 50 dezenas complementares.
  - Tabela de resultados prevendo a faixa especial de "0 acertos".

#### Ciclo 3.2: Dupla Sena, Timemania, Dia de Sorte
* [ ] **Dupla Sena:**
  - Grade 5×10 (01 a 50).
  - Demonstrativo de conferência com abas ou blocos paralelos dos **dois sorteios independentes** (1º e 2º sorteios).
  - Acertos destacados separadamente em cada sorteio. Premiações somadas no total estimado (D33).
* [ ] **Timemania:**
  - Grade 8×10 (01 a 80) com exatamente 10 dezenas marcadas.
  - Seletor acessível de **1 Time do Coração obrigatório** alimentado exclusivamente pela lista oficial de 80 times (`teams.ts`, F7/P15).
  - Bloqueada de homologação se a lista de 80 times não estiver presente (B5).
* [ ] **Dia de Sorte:**
  - Grade 5×7 representando os 31 dias do mês.
  - Seletor acessível de **1 Mês de Sorte obrigatório** com 12 pílulas (Janeiro a Dezembro, `months.ts`).

#### Ciclo 3.3: Super Sete, +Milionária
* [ ] **Super Sete:**
  - 7 colunas verticais independentes de 0 a 9.
  - Encaixe responsivo perfeito em 360px sem qualquer rolagem horizontal.
  - Regra de equilíbrio da CAIXA validada (aviso acessível ao tentar desequilibrar as colunas).
  - Identidade Teal (`#0f766e` / `#2dd4bf`) com contraste auditado $\ge 4.5:1$.
* [ ] **+Milionária:**
  - Grade de 50 dezenas (6 a 12 dezenas marcadas) + Grade de 6 Trevos ☘ (2 a 6 trevos marcados).
  - Apuração das 10 faixas da matriz dezenas × trevos com rótulos semânticos (`tier.label`).

#### Ciclo 3.4: Loteca, Federal (+ Avaliação de Inativas)
* [ ] **Loteca:**
  - 14 cards de partidas com alvos de toque amplos para Coluna 1, X e 2.
  - Validação da aposta mínima com ao menos 1 duplo obrigatório.
  - Cálculo correto da quantidade de apostas ($2^D \times 3^T$).
* [ ] **Federal:**
  - Ausência total de volante de dezenas.
  - Input display de 5 dígitos para inserção do bilhete (`TicketInput`).
  - Painel oficial com os 5 prêmios homologados e cálculo instantâneo das aproximações e terminações.
* [ ] **Inativas (Lotogol):** Verificação do status formal via `docs/14`, mantendo fora de rota ou desabilitada.

---

### 6.2 Protocolo de Validação de PRs pelo adm-design

Para cada PR aberto pelo `op-front`, o `adm-design` executará a seguinte bateria de testes antes de conceder a aprovação:

```
PASSO 1: EVIDÊNCIAS VISUAIS DE SCREENSHOTS
├── Mobile Estreito (360px × 640px) ── Modo Claro e Modo Escuro
└── Desktop Amplo (1280px × 800px)   ── Modo Claro e Modo Escuro
    Estados obrigatórios capturados:
    1. Vazio / Inicial
    2. Em preenchimento parcial
    3. Jogo Válido com Valor da Aposta e aviso legal
    4. Limite Máximo Atingido (com aria-disabled nas demais)
    5. Conferido com acertos destacados

PASSO 2: AUDITORIA DE ACESSIBILIDADE AUTOMATIZADA (AXE CORE)
├── Execução de `@axe-core/playwright` em todas as rotas do PR
└── Critério de Aprovação: ZERO violações de severidade 'serious' ou 'critical'

PASSO 3: AUDITORIA DE ALVOS DE TOQUE E CONTRASTE
├── Verificação de conformidade WCAG 2.5.8 (Target Size Minimum >= 24x24px com espaçamento)
└── Teste unitário de contraste cromático aprovado em tokens.css (>= 4.5:1 AA)

PASSO 4: AUDITORIA DE TECLADO E ARIA
├── Roving Tabindex: Foco com setas 2D sem travamento
├── Semântica: role="checkbox" e aria-checked="true|false"
└── Ausência do atributo HTML 'disabled' que expulse o foco do usuário
```

---

## 7. Próximos Passos e Transição para Implementação

Com a homologação deste documento `docs/15-fase03-ux.md`:
1. O **adm-eng** conclui a documentação das regras e fixtures em `docs/14` (pesquisa de status de ativas/inativas e contratos de dados das novas modalidades).
2. O **op-front** inicia a execução do **Ciclo 3.1** (Lotofácil, Quina, Lotomania), consumindo os tokens e estruturas aqui especificadas.
3. O **auditor-seg** acompanha o isolamento estrito de D21 em todas as novas rotas.
4. O **adm-design** realiza o review visual e validação formal de cada PR conforme o protocolo da Seção 6.2.
