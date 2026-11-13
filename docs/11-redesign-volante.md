# 11 — Redesign Visual e Especificação do Volante Realista (Multi-Modalidades)

> **Responsável:** adm-design (Administrador de Design)  
> **Destinatários:** manager (Coordenador), adm-eng (Engenharia de Dados/Arquitetura), op-front (Operador de Front-end), op-logica (Regras/Domínio)  
> **Referência Obrigatória:** Protótipo aprovado pelo usuário em `docs/referencia/volante-prototipo.html`  
> **Parecer de Engenharia Integrado:** `docs/referencia/parecer-adm-eng-docs11.md` (Ajustes B1–B6 e A1–A7 incorporados)  
> **Status:** Documento de Especificação Técnica e Contrato de Design (Revisão 2 — Pós-Parecer)  
> **Data:** 12 de novembro de 2026  

---

## 1. Contexto, Decisão Executiva e Invariantes de Arquitetura

### 1.1 Decisão do Usuário e Ajuste de Escopo
O usuário reprovou o layout minimalista e puramente textual da Fase 02 e determinou uma **mudança estrutural de direção visual e ampliação de escopo**:
1. **Volante Realista:** A experiência de marcação de aposta deve reproduzir a sensação tátil e a disposição espacial de um volante de lotérica (cartão de papel com borda pontilhada, dezenas em grade geométrica, botões circulares de preenchimento e seletores de extras).
2. **Multi-Modalidades em Destaque:** O portal passa a contemplar as **8 principais loterias da CAIXA**:
   - **Mega-Sena**
   - **Lotofácil**
   - **Quina**
   - **Lotomania**
   - **Dupla Sena**
   - **Timemania**
   - **Dia de Sorte**
   - **+Milionária**
3. **Visibilidade Imediata de Resultados:** A Home expõe os cartões visuais das modalidades habilitadas e os resultados dos concursos mais recentes.

### 1.2 Limites de Escopo e Invariantes Inegociáveis (D21, D3, P1, P2)
* **B1 — Fronteira Rígida entre Home e Conferidor (D21):**
  - **A Home (`/`) pertence ao root layout `(informativo)`:** Local onde viverão conteúdos públicos e futuros anúncios AdSense/CMP (fora da Fase 02).
  - **O volante interativo e o painel "Seu Jogo" NÃO ficam na Home.** Qualquer manipulação ou digitação de apostas na Home violaria o isolamento de privacidade (D21, D3, P1).
  - **O que fica na Home:** Os cartões das 8 modalidades habilitadas (D34/D35), a vitrine de últimos resultados homologados (SSR, `DataState`, com aviso `stale` da D10) e botões de chamada à ação no formato `<a href="/<slug>/conferir">` (navegação de documento completa nativa, nunca `next/link`).
  - **O volante e a conferência vivem exclusivamente em `/[loteria]/conferir` dentro de `(ferramentas)`:** Ambiente isolado com CSP restrita por nonce, zero scripts de terceiros, sem anúncios e com cabeçalho `Cache-Control: no-store`.
  - **Sem "Simulação":** A interface não possui modalidade de "sorteio demonstrativo aleatório" como no protótipo. A conferência só ocorre contra concursos oficiais homologados (`rules.check`). Se o concurso estiver indisponível (`DataState: unavailable`), o volante permanece desabilitado com aviso explícito (docs/10 §5).
* **P1 (Privacidade Zero-Knowledge):** Todo o processamento de apostas (seleção de dezenas, surpresinha, cálculo de jogos e conferência) permanece **100% no cliente**. Nenhuma aposta, dezena, time ou mês selecionado é transmitido a qualquer servidor ou gravado em storage persistente.
* **P2 (Integridade de Dados):** Resultados reais obtidos do repositório/snapshot oficial. Na ausência de dados, a interface assume o estado `unavailable`, sem nunca inventar números ou premiações fictícias.

---

## 2. Direção de Arte e Identidade Visual

### 2.1 Metáfora do Volante de Papel
A interface adota a metáfora genérica de um "bilhete de papel impresso sobre balcão de lotérica":
* **Superfície do Cartão (`--color-paper`):** Fundo suave em tom pergaminho (`#fffdf7` no modo claro / `#20262c` no modo escuro) com borda decorativa tracejada (`--color-paper-line`).
  - *Nota de Acessibilidade:* A borda tracejada (`--color-paper-line`) sobre `--color-paper` possui contraste de 1.31:1 (claro) e 1.49:1 (escuro). Ela atua estritamente como elemento decorativo. O estado marcado/desmarcado das bolhas baseia-se em preenchimento contrastante ($\ge 3:1$ contra o papel) acompanhado de indicador não-cromático (WCAG 1.4.1 e 1.4.11).
* **Ausência de Marcas Registradas da CAIXA (B3):** O design utiliza identidade visual própria do portal. **É terminantemente proibido o uso de logomarcas, trevo-marca, tipografia institucional ou trade dress exclusivo da CAIXA.** A identificação das loterias dá-se exclusivamente pelos nomes canônicos e pela atribuição textual: *"Fonte: Loterias CAIXA"* acompanhada de link público (docs/01 §6).
* **Tipografia:**
  - *Títulos e Destaques:* **Bricolage Grotesque** (ou fonte sans display equivalente), estritamente **self-hosted** via `next/font` (baixada durante o build, garantindo zero chamadas de rede externas em runtime e mantendo íntegra a CSP de ferramentas).
  - *Corpo, Dezenas e Controles:* **Inter** (self-hosted), com propriedade obrigatória `font-variant-numeric: tabular-nums` para alinhamento estável de números, moedas e datas.

### 2.2 Paleta Própria por Modalidade e Contraste Auditado (B3, B4)
As cores representam uma paleta própria do portal, calibrada por script segundo o algoritmo matemático da **WCAG 2.x**. Todas as cores atendem ao critério **AA (mínimo de 4.5:1 para texto normal e 3.0:1 para componentes visuais)**:

| Modalidade | Slug | `--color-lottery-<slug>` (Claro) | Contraste: Branco sobre Accent | `--color-lottery-<slug>` (Escuro) | Contraste: Accent sobre Fundo Escuro (`#1b2026`) | Contraste: Texto Escuro (`#0f172a`) sobre Accent |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Mega-Sena** | `mega-sena` | `#14804a` | **4,98:1** (AA) | `#10b981` | **6,46:1** (AA) | **7,04:1** (AA) |
| **Lotofácil** | `lotofacil` | `#8e2fa0` | **6,85:1** (AA) | `#c084fc` | **6,20:1** (AA) | **6,76:1** (AA) |
| **Quina** | `quina` | `#2b4fb8` | **7,21:1** (AA) | `#60a5fa` | **6,45:1** (AA) | **7,02:1** (AA) |
| **Lotomania** | `lotomania` | **`#c2410c`** *(Orange 700)* | **4,93:1** (AA) | `#fb923c` | **7,24:1** (AA) | **7,89:1** (AA) |
| **Dupla Sena** | `dupla-sena` | `#b3202f` | **6,64:1** (AA) | `#f87171` | **5,93:1** (AA) | **6,45:1** (AA) |
| **Timemania** | `timemania` | `#4d7c0f` | **4,99:1** (AA) | `#a3e635` | **10,87:1** (AA) | **11,84:1** (AA) |
| **Dia de Sorte** | `dia-de-sorte` | `#854d0e` | **6,85:1** (AA) | `#facc15` | **10,70:1** (AA) | **11,66:1** (AA) |
| **+Milionária** | `mais-milionaria` | `#1e3a6e` | **11,14:1** (AA) | `#38bdf8` | **7,65:1** (AA) | **8,33:1** (AA) |

> [!IMPORTANT]
> **Correção da Lotomania (B4):** No protótipo original foi utilizado `#d9660b`, que atingia apenas 3,59:1 com dígitos brancos (reprovado no axe/WCAG AA). Foi adotado o tom `#c2410c` (Orange 700), que alcança **4,93:1**, garantindo conformidade plena.
> **Fonte Única no CSS:** As cores residem exclusivamente em `src/styles/tokens.css` sob as variáveis semânticas existentes `--semantic-lottery-<slug>` e `--color-lottery-<slug>`. É proibido manter tabelas de cores hexadecimais hardcoded em arquivos TypeScript (`config.ts`).

---

## 3. Anatomia do Volante e Experiência em `/[loteria]/conferir`

Em cada rota de ferramentas (`/[loteria]/conferir`), a interface organiza-se em dois blocos harmoniosos:

```
┌───────────────────────────────────────────────────────────────────────────────────┐
│ SELETOR DE MODALIDADES (GameSelector - links <a href="/<slug>/conferir"> nativos) │
│ [ Mega-Sena ] [ Lotofácil ] [ Quina ] [ Lotomania ] [ Dupla Sena ] [ +Milionária ]│
├─────────────────────────────────────────────────┬─────────────────────────────────┤
│ CARTÃO DO VOLANTE DE PAPEL (VolanteCard)        │ PAINEL "SEU JOGO" (Sticky)      │
│ ┌─────────────────────────────────────────────┐ │ ┌─────────────────────────────┐ │
│ │ Título da Loteria + Resumo da Regra         │ │ │ Dezenas Marcadas (Balls)    │ │
│ │                                             │ │ │ [06] [14] [22] [30] [31] …  │ │
│ │ GRADE DE DEZENAS (VolanteGrid)              │ │ ├─────────────────────────────┤ │
│ │ Bolhas táteis (.cell) com role="checkbox"   │ │ │ Estatísticas:               │ │
│ │ e aria-checked="true|false"                 │ │ │ Dezenas marcadas: 6         │ │
│ │                                             │ │ │ Valor da aposta: R$ 6,00*   │ │
│ │ EXTRAS (Trevos / Mês / Time do Coração)     │ │ ├─────────────────────────────┤ │
│ │ (Pílulas acessíveis de seleção obrigatória) │ │ │ Status: Jogo válido         │ │
│ └─────────────────────────────────────────────┘ │ ├─────────────────────────────┤ │
│                                                 │ │ [ Surpresinha ] [ Limpar ]  │ │
│                                                 │ │ [ Conferir com o Resultado ]│ │
│                                                 │ │ *Conforme tabela CAIXA.     │ │
│                                                 │ └─────────────────────────────┘ │
└─────────────────────────────────────────────────┴─────────────────────────────────┘
```

### 3.1 Especificação das Grades e Seletores Extras

| Modalidade | Universo | Início | Grade (L × C) | Marcados (Min–Máx) | Seletor Extra Obrigatório |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Mega-Sena** | 1 a 60 | 01 | 6 linhas × 10 colunas | 6 a 20 dezenas | — |
| **Lotofácil** | 1 a 25 | 01 | 5 linhas × 5 colunas | 15 a 20 dezenas | — |
| **Quina** | 1 a 80 | 01 | 8 linhas × 10 colunas | 5 a 15 dezenas | — |
| **Lotomania** | 0 a 99 | **00** | 10 linhas × 10 colunas | **Exatamente 50 (fixo)** | Suporte a aposta-espelho via `mirrorBet` (docs/12 §2.5) |
| **Dupla Sena** | 1 a 50 | 01 | 5 linhas × 10 colunas | 6 a 15 dezenas | — (Concorre ao 1º e 2º sorteios no mesmo bilhete) |
| **Timemania** | 1 a 80 | 01 | 8 linhas × 10 colunas | **Exatamente 10 (fixo)** | **1 Time do Coração** (80 times oficiais via `teams.ts`, F7/P15) |
| **Dia de Sorte** | 1 a 31 | 01 | 5 linhas × 7 colunas (dias) | 7 a 15 dezenas | **1 Mês de Sorte** (12 pílulas Jan–Dez via `months.ts`) |
| **+Milionária** | 1 a 50 | 01 | 5 linhas × 10 colunas | 6 a 12 dezenas | **2 a 6 Trevos da Sorte** (grade de 6 trevos ☘) |

> [!NOTE]
> **Bloqueio da Timemania até P15 (B5):** A lista de 80 times oficiais da CAIXA (`teams.ts`) é obrigatória. É proibido utilizar a lista de placeholder com 13 times do protótipo. Até a homologação da fixture oficial de times, a modalidade permanece desabilitada (`blocked` / "Em breve").

---

## 4. Tabela de Preços e Motor de Cálculo de Jogos (B2)

O valor financeiro de uma aposta **NUNCA vem de payloads da API**, não é fixo e nunca é inferido:

1. **Tabela Versionada em Código:** Os preços base residem na definição do módulo de domínio em `src/lotteries/<id>/rules.ts`:
   ```ts
   rules.price = {
     value: 600, // Valor em centavos inteiros (D27)
     validFrom: '2026-11-12',
     sourceUrl: 'https://loterias.caixa.gov.br/...',
   };
   ```
2. **Cálculo da Quantidade de Jogos:** A UI consome diretamente a função pura `countGames(bet, rules)` do módulo central `src/lotteries/core/check.ts` (Decisão D31):
   - Mega-Sena: $C(n, 6)$
   - Lotofácil: $C(n, 15)$
   - Quina: $C(n, 5)$
   - Lotomania: 1 jogo fixo
   - Dupla Sena: $C(n, 6)$
   - Timemania: 1 jogo fixo
   - Dia de Sorte: $C(n, 7)$
   - +Milionária: $C(n, 6) \times C(t, 2)$, restrito aos pares permitidos por `allowedCombos` (P17).
3. **Apresentação na Interface:**
   - **Rótulo Obrigatório:** **"Valor da aposta"** (e nunca *"Valor Oficial"*).
   - **Formatação:** `Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format((games * price.value) / 100)`.
   - **Aviso Legal:** Exibido imediatamente abaixo do valor:  
     > *"Conforme a tabela da CAIXA verificada em {validFrom}. Os valores podem mudar; vale o preço cobrado pela CAIXA no momento da aposta."*
   - **Condição de Exibição:** O valor da aposta só é renderizado quando a aposta estiver estritamente válida (`betProgress(bet, rules).valid === true`). Em apostas incompletas, nenhum valor estimado é exibido.
   - O preço da aposta **nunca entra no cálculo de premiação** (D20).

---

## 5. Regras de Conferência Analítica Multi-Modalidade (B5)

A conferência analítica é realizada no navegador sem requisições adicionais de rede:

### 5.1 Dupla Sena: Dois Sorteios por Concurso (D33)
* Cada concurso da Dupla Sena realiza dois sorteios independentes: `draw.numbers` (1º sorteio) e **`draw.secondNumbers`** (2º sorteio).
* O objeto `CheckOutcome` entrega:
  ```ts
  perDraw: [
    { draw: 1, hits: k1, matchedNumbers: [...] },
    { draw: 2, hits: k2, matchedNumbers: [...] }
  ]
  ```
* O painel exibe o demonstrativo dos dois sorteios lado a lado ou em abas. A mesma aposta concorre e pode ser premiada em ambos os sorteios (D33).

### 5.2 Lotomania: Faixa Especial de 0 Acertos e P14
* Apuração: $k = |\text{aposta} \cap \text{sorteio}|$.
* **Faixas de Premiação:** A UI consome dinamicamente a lista `prizeTiers` a partir de `tier.label`. A questão de quais faixas intermediárias compõem o rateio (16 a 20 ou 15 a 20) é uma **pendência técnica aberta (P14)** que será resolvida pela primeira fixture oficial capturada.
* Se $k = 0$, a aposta é premiada na faixa especial "0 acertos" (caso o concurso contemple essa faixa).

### 5.3 Timemania e Dia de Sorte: Extras Independentes
* O resultado traz `hitExtra: boolean`. As faixas de time e mês possuem `kind: 'extra'` e `hits: null`.
* **Sem Valores Fixos Inventados:** O valor unitário do prêmio do Time do Coração ou Mês de Sorte é obtido do rateio oficial homologado do concurso (`unitPrizeCents`, D20).
* No Dia de Sorte, em caso de aposta múltipla com $n > 7$, o acerto do Mês da Sorte rende $C(n, 7)$ cotas da respectiva faixa (D33).

### 5.4 +Milionária: Matriz de Premiação e P16
* O demonstrativo apresenta `hitsTrevos` (0 a 2) e `matchedTrevos: number[]`.
* A identificação das 10 faixas baseia-se exclusivamente no campo `tier.label` (ex: *"6 dezenas + 2 trevos"*, *"5 dezenas + 1 ou nenhum trevo"*), pois a numeração sequencial de faixas permanece em homologação (P16).

### 5.5 Geração de Surpresinha Criptográfica
* O botão "Surpresinha" invoca a função pura `surpresinha(rules, randomInt)`, utilizando o gerador seguro do navegador:
  ```ts
  const randomInt = (max: number) => {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] % max;
  };
  ```
* É expressamente vedado o uso de `Math.random()` para composição de apostas.

---

## 6. Arquitetura da Home (`/`) e Hubs de Modalidade (B1)

### 6.1 Home (`/`) — Área Informativa Pública
A Home opera como uma vitrine de resultados e portal de entrada:
1. **Header do Portal:** Identidade visual, links institucionais e garantia de processamento local.
2. **Vitrine das Modalidades Habilitadas (GameSelector):** Cartões coloridos das modalidades que possuem módulo ativo (`enabled === true`, D34). Modalidades não ativas são omitidas ou identificadas com o badge "Em breve".
3. **Resumo do Último Sorteio:** Apresenta número do concurso, data, dezenas sorteadas e situação de rateio (Acumulou / Prêmio principal).
4. **Chamada à Ação:** Cada cartão possui o link principal:
   ```html
   <a href="/mega-sena/conferir" class="btn-action">
     Preencher volante e conferir
   </a>
   ```
   A transição ocorre por navegação de documento completa (D21), carregando a ferramenta em seu root layout específico.

### 6.2 Páginas de Ferramentas (`/[loteria]/conferir`)
* Carregam o volante interativo e o painel "Seu Jogo" preenchidos com o último concurso da modalidade correspondente via SSR.
* O `GameSelector` superior nessas páginas é composto por links nativos `<a href="/<slug>/conferir">`, permitindo ao usuário navegar entre os conferidores de cada modalidade com limpeza garantida de estado pelo evento `pagehide`.

---

## 7. Responsividade Mobile (360px) e Alvos de Toque (B6)

Em telas estreitas de smartphones (viewport base de 360px com ~328px de largura útil):
* **Geometria de 10 Colunas:**
  - O passo entre centros de colunas é de aproximadamente **$32,8\text{px}$**.
  - **Critério WCAG 2.2 AA Aplicável:** Aplica-se estritamente o critério **2.5.8 (Target Size Minimum $\ge 24\times 24\text{px}$ com espaçamento)**.
  - As bolhas do volante possuem diâmetro de **$28\text{px}$ a $30\text{px}$** com espaçamento (`gap`) de $4\text{px}$, atendendo com folga ao requisito AA.
  - *Ajuste Crítico:* **Não utilizar expansão de alvo para 44px via `::after` nas grades de 10 colunas**, pois alvos de 44px em passos de 32px se sobreporiam, ocasionando toques errados. O alvo de 44px (critério 2.5.5, Nível AAA) fica reservado para botões de controle, cabeçalhos e pílulas de seleção.
* **Disposição em Coluna Única:** Em telas $< 860\text{px}$, o painel "Seu Jogo" posiciona-se naturalmente abaixo do cartão do volante, eliminando qualquer transbordamento horizontal (`overflow-x: hidden`).

---

## 8. Acessibilidade Estrita e Navegação por Teclado (WCAG 2.2 AA)

### 8.1 Padrão Roving Tabindex na Matriz de Números
* Apenas a célula ativa recebe `tabIndex={0}`; as demais recebem `tabIndex={-1}`.
* Navegação direcional na matriz:
  - `ArrowRight` / `ArrowLeft`: Move para a dezena adjacente.
  - `ArrowDown` / `ArrowUp`: Move verticalmente para a dezena da linha seguinte/anterior.
  - `Home` / `End`: Move para o primeiro ou último número da cartela.
* Marcação: Teclas `Space` ou `Enter` alternam a seleção.

### 8.2 Semântica ARIA e Rótulos Naturais (B6)
* **Padrão Único:** As células do volante utilizam estritamente o padrão **`role="checkbox"`** acompanhado de **`aria-checked="true|false"`**. O atributo `aria-pressed` foi eliminado para evitar ambiguidades semânticas.
* **Rótulos sem Redundância de Estado:**
  - A célula possui `aria-label="Dezena 6"` (com número cardinal natural, e nunca *"Dezena 06, marcada"*). O leitor de tela anuncia nativamente o estado ("marcado" ou "não marcado") a partir de `aria-checked`.
  - Na Lotomania, o rótulo é padronizado como `"Dezena 00"` para evitar confusão auditiva com o número 100.
* **Limite Máximo de Dezenas sem Quebra de Foco:**
  - Ao atingir a quantidade máxima de dezenas selecionadas, as demais dezenas recebem **`aria-disabled="true"`** (e **NUNCA** o atributo HTML `disabled`).
  - O uso de `aria-disabled="true"` preserva as células navegáveis no roving tabindex com as setas do teclado. Cliques ou toques em células com `aria-disabled` são ignorados, disparando um aviso informativo na região viva: *"Limite de {max} dezenas atingido"*.

---

## 9. Plano de Componentes e Diretórios (A7)

Os componentes da ferramenta residem nos diretórios auditados pelas regras de lint de segurança D21 (`CONFERIDOR_DIRS`):

```
src/components/
├── lottery/                   # Componentes atômicos e utilitários compartilhados
│   ├── Ball.tsx               # Exibição de dezenas com suporte a temas por modalidade
│   ├── PrizeTable.tsx         # Tabela acessível de rateio
│   ├── ContestNav.tsx         # Navegação entre concursos
│   ├── FallbackWarning.tsx    # Alerta de procedência D11
│   └── format.ts              # Funções puras de formatação (padDezena, formatBRLFromCents)
│
├── volante/                   # Componentes do volante realista (Layout Ferramentas)
│   ├── VolanteCard.tsx        # Cartão de papel (--color-paper) com borda picotada
│   ├── VolanteGrid.tsx        # Grade tátil adaptável com roving tabindex
│   ├── VolanteCell.tsx        # Célula (.cell) com role="checkbox" e aria-checked
│   ├── GameSelector.tsx       # Links superiores <a href="/<slug>/conferir">
│   ├── ExtrasSelector.tsx     # Seletores de Trevos (+Milionária), Mês e Time
│   ├── SeuJogoPanel.tsx       # Painel sticky com estatísticas, Surpresinha e Limpar
│   └── VolanteConferidor.tsx  # Orquestrador do volante e conferência
│
└── confere/                   # Componentes específicos de conferência analítica
    ├── BetCounter.tsx         # Contador de dezenas
    └── CheckerResult.tsx      # Resultado analítico com destaque visual e cotas
```

---

## 10. Matriz Completa de Estados de Interface (B6)

| Estado | Condição Técnica | Volante / Cartão | Painel "Seu Jogo" | Ação "Conferir" |
| :--- | :--- | :--- | :--- | :--- |
| **Inicial / Vazio** | Nenhuma dezena marcada | Grade desmarcada | *"Toque nas dezenas para montar seu jogo"* | Desabilitado (`opacity-50 cursor-not-allowed`) |
| **Incompleto** | Quantidade $<$ mínimo da modalidade | Dezenas marcadas | *"Marque mais {min - N} dezenas"* | Desabilitado |
| **Válido** | Quantidade entre mínimo e máximo + extras ok | Dezenas marcadas | *"Jogo válido: {jogos} aposta(s) — Valor: R$ X,XX"* | **Habilitado** |
| **Limite Atingido** | Quantidade $=$ máximo permitido | Dezenas não marcadas recebem `aria-disabled="true"` | *"Limite máximo de {max} dezenas atingido"* | **Habilitado** |
| **Erro de Validação** | Violação de regra (ex: extra não selecionado) | Foco retido no campo | Erro anunciado em `aria-live="polite"` | Desabilitado |
| **`stale` (D10)** | Ingestão atrasada servindo snapshot em cache | Banner datado: *"Atualização pendente — concurso de dd/mm"* | Funciona normalmente | Habilitado contra o concurso datado |
| **`parcial` (D9)** | Sorteio realizado mas rateio em apuração | Dezenas sorteadas visíveis | Conclui conferência exibindo acertos; faixas exibem *"Em apuração"* sem valor | Habilitado |
| **`unavailable` (P2)**| Falha de dados ou ausência de snapshot | Volante com `aria-disabled="true"` e opacidade reduzida | Aviso explícito: *"Sem resultado oficial disponível para conferir"* | **Desabilitado** (Sem dados fictícios) |
| **Conferido** | Usuário aciona o botão "Conferir" | Dezenas acertadas ganham estilo `hit` e anel não-cromático | Discriminativo de cotas por faixa (`label`) e estimativa total | Exibe resultado com botão "Limpar aposta" |

---

## 11. Checklist de Homologação para Implementação (Fase N6)

- [ ] **Zero Volante na Home:** Validar que a Home contém apenas os cartões das modalidades e resultados, sem campos de aposta.
- [ ] **Contraste AA Comprovado por Teste:** Executar teste automatizado em `tokens.css` garantindo que todas as 8 cores atingem $\ge 4.5:1$ no claro e escuro (com destaque para o tom corrigido da Lotomania `#c2410c`).
- [ ] **Alvos de Toque Mobile:** Confirmar que as células da grade em viewports de 360px atendem ao critério WCAG 2.5.8 ($\ge 24\times 24\text{px}$) sem sobreposição de alvos.
- [ ] **Acessibilidade de Teclado:** Confirmar roving tabindex 2D com teclas de setas, `role="checkbox"`, `aria-checked` e ausência do atributo `disabled` que quebre a navegação quando o limite for atingido.
- [ ] **Valor da Aposta:** Confirmar exibição do valor somente com aposta válida, utilizando a tabela versionada em código e o aviso legal obrigatório.
