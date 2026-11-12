# 10 — Contratos de UI e Frontend da Fase 02 (MVP Mega-Sena)

> **Responsável:** adm-design (Administrador de Design)  
> **Destinatário / Executor:** op-front (Operador de Front-end)  
> **Interfaces e Alinhamento:** adm-eng (`docs/09-fase02-contratos-dados.md`), op-logica (`src/lotteries/core`)  
> **Status:** Contrato Técnico da Fase 02 — 100% alinhado com `docs/09` (§9)  
> **Data:** 12 de novembro de 2026  

---

## 1. Visão Geral e Escopo da Fase 02

A **Fase 02** consolida a primeira entrega funcional do produto: o **MVP da Mega-Sena**.  
Esta fase engloba a exibição do último concurso oficial, navegação histórica por concurso e a conferência interativa individual (6 a 20 dezenas) processada estritamente no navegador do usuário.

### 1.1 Limites Estritos de Escopo (Guardrails)
* **Dentro do Escopo da Fase 02:**
  - Ciclo C1: Consumo do serviço e repositório de dados reais da Mega-Sena (`DrawService`, `DataState<T>`).
  - Ciclo C2: Telas informativas renderizadas no servidor (`/`, `/mega-sena`, `/mega-sena/concurso/[numero]`, `/mega-sena/historico/pagina/[n]`), SEO técnico, JSON-LD, sitemap e robots.
  - Ciclo C3: Conferidor individual interativo (`/mega-sena/conferir`), grade de 60 dezenas touch-friendly, desdobramento analítico de apostas múltiplas (D14) e feedback em tempo real.
  - Auditoria contínua de segurança (A1/A2/D21) e acessibilidade (WCAG 2.2 AA, axe zero violações).
* **Fora de Escopo (Proibido nesta Fase):**
  - Outras modalidades além da Mega-Sena (as demais permanecem desabilitadas ou com badge neutro "Em breve").
  - Ação "Todos os concursos da história" / conferência de intervalos de concursos (reservada para o Ciclo C4).
  - Conferência múltipla (lote/texto colado/CSV) e apostas teimosinhas (reservadas para o Ciclo C4).
  - Anúncios Google AdSense e CMP externa (inativos até o gate C5, Decisão D4/M6).
  - Deploy em VPS Oracle / Coolify (execução e testes locais nesta fase).
* **Invariantes Inegociáveis:**
  - **P1:** Nenhuma aposta inserida pelo usuário é enviada para servidores ou gravada em armazenamento persistente (processamento 100% cliente).
  - **P2:** Nunca gerar ou exibir resultados fictícios. Na ausência de dados da CAIXA, a UI exibe o estado `unavailable` explícito, sem bolas nem números fabricados.
  - **D21:** A navegação entre páginas informativas e o conferidor ocorre sempre por recarga completa de documento (`<a href>` nativo, nunca `next/link`).

---

## 2. Telas e Rotas da Fase 02

A Fase 02 opera sobre a arquitetura de **dois root layouts independentes** (Decisão D21), sem `app/layout.tsx` compartilhado.

```
src/app/
├── (informativo)/layout.tsx                   [Root Layout 1 - Informações Públicas / ISR]
│   ├── page.tsx                               # Home: Destaque do último sorteio + atalhos
│   ├── sobre/page.tsx                         # Sobre o portal e isenção de apostas
│   ├── politica-de-privacidade/page.tsx       # Termos LGPD e garantia de processamento local
│   ├── termos-de-uso/page.tsx                 # Comprovante oficial é o bilhete físico
│   ├── contato/page.tsx                       # Canal de contato
│   └── mega-sena/
│       ├── page.tsx                           # Hub Mega-Sena: Último concurso + rateio + atalho conferir
│       ├── concurso/
│       │   └── [numero]/page.tsx              # Página canônica do concurso específico
│       └── historico/
│           ├── page.tsx                       # Redireciona para /historico/pagina/1 (308)
│           └── pagina/
│               └── [n]/page.tsx               # Histórico paginado (pageSize fixo em 20)
│
└── (ferramentas)/layout.tsx                   [Root Layout 2 - Ferramentas / Dinâmico / CSP Nonce]
    ├── conferir/page.tsx                      # Seleção global de modalidade (Mega-Sena ativa)
    └── mega-sena/
        └── conferir/page.tsx                  # Conferidor individual interativo (6 a 20 dezenas)
```

### 2.1 Especificação Detalhada das Telas

#### Tela 1: Home (`/`)
* **Objetivo:** Ponto de entrada do usuário. Apresenta o resultado do concurso mais recente da Mega-Sena e fornece atalho rápido de conferência.
* **Consumo de Dados:** `DrawService.getLatest('megasena')` via Server Component com `revalidate = 120`.
* **Tratamento de Estados:**
  - `state: 'ok'`: Card de destaque com número do concurso, data por extenso formatada direto da string `YYYY-MM-DD`, as 6 dezenas (`numbers`), badge "ACUMULOU" ou "SAIU O PRÊMIO" e estimativa do próximo prêmio (`nextEstimateCents / 100`).
  - `state: 'stale'`: Card renderizado com banner de aviso datado: *"Atualização pendente — último resultado de dd/mm"* (D10).
  - `state: 'unavailable'`: Página 200 `noindex` com mensagem *"Resultados temporariamente indisponíveis. Tente novamente mais tarde."*, sem dezenas fictícias (P2).
* **Seções Visuais:**
  1. *Hero do Último Resultado:* Card da Mega-Sena com dezenas sorteadas e rateio principal.
  2. *Call-to-Action Principal:* Botão proeminente "Conferir aposta neste concurso" (redireciona para `/mega-sena/conferir` via `<a href>` nativo).
  3. *Grade Modular de Modalidades:* Grid com cards das loterias. Mega-Sena com status "Ativa"; demais modalidades (Lotofácil, Quina, etc.) com badge neutro "Em breve".
  4. *Pilares de Confiança:* 3 cards informativos destacando: 100% no navegador, sem cadastro, conferência transparente.

#### Tela 2: Hub da Mega-Sena (`/mega-sena`)
* **Objetivo:** Página completa da modalidade com o concurso mais atual, rateio oficial de prêmios e navegação entre concursos.
* **Consumo de Dados:** `DrawService.getLatest('megasena')`.
* **Seções Visuais:**
  1. *Cabeçalho do Concurso:* Número, data, cidade de realização do sorteio (`location`).
  2. *Dezenas Sorteadas:* Grid com as 6 dezenas sorteadas (ordem crescente) e botão opcional de alternância para ordem de sorteio (`drawOrder`).
  3. *Tabela de Premiação Oficial (`PrizeTable`):* Faixas Sena (6 acertos), Quina (5 acertos) e Quadra (4 acertos), com número de ganhadores e prêmio unitário em R$ (`prizeCents / 100`). Se `status === 'parcial'`, exibe badge *"Rateio em apuração pela CAIXA"* e omite valores monetários.
  4. *Barra de Navegação entre Concursos (`ContestNav`):* Derivada diretamente de `snapshot.firstContest` e `snapshot.lastContest` (sem I/O extra).
  5. *CTA para Conferência:* Botão destacado "Conferir neste concurso" (`<a href="/mega-sena/conferir">`).

#### Tela 3: Página do Concurso Específico (`/mega-sena/concurso/[numero]`)
* **Objetivo:** Página canônica e imutável para indexação no Google de concursos passados (ex: `/mega-sena/concurso/3084`).
* **Consumo de Dados:** `DrawService.getByNumber('megasena', numero)` com `revalidate = 600`.
* **Comportamento por Estado:**
  - `state: 'ok'`: Renderização completa do concurso.
  - `state: 'not-found'`: Concurso inexistente no snapshot local $\rightarrow$ aciona `notFound()` do Next.js (status HTTP 404 real).
  - `state: 'unavailable'`: Página HTTP 200 com tag `noindex` informando indisponibilidade temporária. **Nunca retornar 404 para indisponibilidade temporária** (evita desindexação no Google).
  - `state: 'parcial'`: Dezenas sorteadas visíveis, premiação com aviso "em apuração".
* **Navegação:** `prev` e `next` calculados diretamente a partir de `snapshot.firstContest` e `snapshot.lastContest`.

#### Tela 4: Histórico Paginado (`/mega-sena/historico/pagina/[n]`)
* **Objetivo:** Exploração cronológica dos sorteios da história da Mega-Sena.
* **Consumo de Dados:** `DrawService.listRange('megasena', page)` com `pageSize` fixo em 20.
* **Comportamento:**
  - Rota `/mega-sena/historico`: redirecionamento permanente (308) para `/mega-sena/historico/pagina/1`.
  - Cada item é um `DrawSummary` contendo `contest`, `drawDate`, `numbers`, `accumulated`, `status` e `verifiedOfficial`.
  - Página fora da faixa (`p < 1` ou `p > totalPages`): status HTTP 404 real via `notFound()`.
  - Componente de paginação com links acessíveis para página anterior, números de página e próxima página.

#### Tela 5: Conferidor Individual (`/mega-sena/conferir`)
* **Objetivo:** Interface tátil e limpa para seleção de 6 a 20 dezenas e conferência instantânea contra o concurso selecionado.
* **Renderização:** Dinâmica (`no-store`, Decisão D21), com o `Draw` inicial embutido via SSR (`getLatest('megasena')` ou `getByNumber('megasena', queryConcurso)`).
* **Seções Visuais:**
  1. *Selo de Privacidade Zero-Knowledge:* Banner fixo no topo com o selo de garantia local (apoiado pelo contrato §3.1 e auditado no gate C5).
  2. *Seletor de Concurso Base:* Campo ou dropdown para alternar o concurso ativo (troca via `GET /api/resultados/megasena/[numero]`).
  3. *Volante Interativo (`NumberGrid`):* Grade de 01 a 60 botões táteis ($\ge 44\times 44\text{px}$).
  4. *Barra de Ações Rápidas & Contador:* Componente `BetCounter` ("X de 6 a 20 dezenas"), botões "Surpresinha", "Limpar" e "Completar".
  5. *Painel de Resultado da Conferência (`CheckerResult`):* Exibição dos acertos destacados (`matchedNumbers`), detalhamento das 3 faixas (`wins`: Sena, Quina, Quadra) e estimativa total em centavos convertida para R$.
* **Tratamento de Estado Indisponível:** Se `unavailable`, o conferidor desabilita o volante e exibe *"Sem resultado oficial disponível para conferir"*, sem permitir conferir contra dados vazios ou fictícios (P2).

---

## 3. Catálogo de Componentes e Contratos de Props

Todos os componentes devem ser tipados estritamente em TypeScript, server-safe por padrão (salvo os marcados explicitamente com `'use client'`) e utilizar exclusivamente os tokens semânticos definidos em `src/styles/tokens.css`.

### 3.1 Componente `Ball` (Exibição de Dezena)
Exibe uma dezena estática sorteada ou selecionada.
```tsx
export interface BallProps {
  /** Número da dezena (inteiro de 1 a 60, D13). A UI faz o padStart(2, '0'). */
  number: number;
  /** Variação de tamanho da bola */
  size?: 'sm' | 'md' | 'lg';
  /** Identificador canônico da loteria para estilização (default: 'megasena') */
  lottery?: 'megasena';
  /** Se true, destaca visualmente a bola como acerto da aposta */
  hit?: boolean;
  /** Ordem física em que a bola foi extraída do globo (opcional) */
  orderIndex?: number;
  className?: string;
}
```
* **Renderização e Acessibilidade:**
  - `sm`: 28x28px, texto 12px font-bold tabular-nums (tabelas e resumos).
  - `md`: 36x36px, texto 14px font-bold tabular-nums (cards mobile).
  - `lg`: 44x44px a 48x48px, texto 16px font-bold tabular-nums (hero principal desktop).
  - Cor normal: `bg-lottery-mega-sena text-on-lottery`.
  - Cor de acerto (`hit === true`): `bg-success text-white ring-2 ring-success ring-offset-2 animate-pulse-once`.
  - **A11y:** O leitor de tela deve ler o número cardinal natural ("seis"), e não "zero seis" (docs/02 §5).

### 3.2 Componente `BallButton` & `NumberGrid` (Volante de 60 Dezenas)
Elemento interativo touch-friendly para marcação de apostas no cliente (`'use client'`).
```tsx
export interface BallButtonProps {
  number: number;
  selected: boolean;
  disabled?: boolean;
  hit?: boolean;
  onClick: (number: number) => void;
}

export interface NumberGridProps {
  /** Total de dezenas do volante (60 para Mega-Sena) */
  totalNumbers?: number;
  /** Lista de dezenas atualmente selecionadas pelo usuário */
  selectedNumbers: number[];
  /** Dezenas sorteadas do concurso ativo (para marcação de acertos) */
  drawnNumbers?: number[];
  /** Callback acionado ao alternar uma dezena */
  onToggleNumber: (number: number) => void;
  disabled?: boolean;
}
```
* **Regras de Ergonomia:**
  - Botão com área útil mínima de toque de **44x44px** (`min-h-11 min-w-11`), atendendo ao critério WCAG 2.5.8.
  - Grid responsivo: 6 colunas x 10 linhas no mobile estreito (320px) ou 10 colunas x 6 linhas em telas >= 480px.
  - Estado selecionado: `bg-action text-on-lottery shadow-sm`.
  - Foco visível: `focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2`.

### 3.3 Componente `BetCounter` (Contador de Dezenas)
Exibe o feedback quantitativo da aposta e mensagens de status.
```tsx
export interface BetCounterProps {
  currentCount: number;
  minAllowed?: number; // 6 para Mega-Sena
  maxAllowed?: number; // 20 para Mega-Sena
}
```
* **Estados Visuais:**
  - Menos de 6: Aviso neutro *"Selecione mais {6 - N} dezenas para completar um jogo simples"*.
  - Entre 6 e 20: Badge de sucesso indicando aposta válida e o número de jogos equivalentes (ex: *7 dezenas = 7 jogos simples*; *10 dezenas = 210 jogos simples*).
  - Limite atingido (20): Aviso informativo *"Limite máximo de 20 dezenas atingido para a Mega-Sena"*.

### 3.4 Componente `PrizeTable` (Tabela Oficial de Premiação)
Renderiza as faixas de premiação oficial do rateio da CAIXA a partir de valores inteiros em centavos.
```tsx
export interface PrizeTableProps {
  prizes: PrizeTier[];
  accumulated: boolean;
  status: 'parcial' | 'completo';
}

export interface PrizeTier {
  tier: 1 | 2 | 3;
  description: string;
  winners: number;
  prizeCents: number; // Centavos inteiros (D27)
}
```
* **Comportamento e Formatação:**
  - Valores formatados na UI dividindo centavos por 100: `Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(prizeCents / 100)`.
  - Se `status === 'parcial'`: Exibe badge/alerta *"Rateio em apuração pela CAIXA"* e omite valores monetários não homologados.
  - Se `accumulated === true`: Exibe badge destacado "ACUMULOU" na faixa principal (Sena).
  - Quando uma faixa tem `winners === 0` (Sena acumulada), `prizeCents` vale 0; a UI exibe *"Acumulou: sem rateio nesta faixa"*, e nunca uma estimativa percentual inventada (D20).

### 3.5 Componente `ContestNav` (Navegador entre Concursos)
Permite ao usuário retroceder, avançar ou buscar um concurso. Os limites de navegação são derivados diretamente do `SnapshotInfo` recebido no `DataState` (`snapshot.firstContest` e `snapshot.lastContest`), sem nenhuma chamada de I/O adicional.
```tsx
export interface ContestNavProps {
  currentContest: number;
  firstContest: number;
  lastContest: number;
  baseUrl: string; // Ex: "/mega-sena/concurso"
}
```
* **Cálculo de Ponteiros na UI:**
  - `prevContest = currentContest > firstContest ? currentContest - 1 : null`
  - `nextContest = currentContest < lastContest ? currentContest + 1 : null`
  - `latestContest = lastContest`
* **Controles:**
  - Botão "Anterior" (`href={`${baseUrl}/${prevContest}`}`): desabilitado se `prevContest === null`.
  - Botão "Próximo" (`href={`${baseUrl}/${nextContest}`}`): desabilitado se `nextContest === null`.
  - Botão "Último": atalho direto para `/mega-sena`.
  - Campo numérico acessível "Ir para concurso": valida se o valor está entre `firstContest` e `lastContest` antes do redirecionamento.

### 3.6 Componente `CheckerResult` (Resumo da Conferência)
Apresenta o veredito analítico da aposta avaliada contra o concurso, consumindo rigorosamente a estrutura `CheckOutcome` definida pelo `adm-eng` em `docs/09` §5.2.
```tsx
export interface CheckerResultProps {
  outcome: CheckOutcome;
  draw: Draw;
  selectedNumbers: number[];
}

export interface CheckOutcome {
  games: number;                    // Total de jogos simples equivalentes: C(n, 6)
  hits: number;                     // k = |aposta ∩ sorteio|, 0..6
  matchedNumbers: number[];         // Dezenas sorteadas acertadas (ordem crescente)
  wins: TierWin[];                  // Sempre as 3 faixas ordenadas (tier 1, 2, 3)
  prizeStatus: 'oficial' | 'em-apuracao';
  estimatedTotalCents: number | null; // null se em apuração
}

export interface TierWin {
  tier: 1 | 2 | 3;
  hits: 6 | 5 | 4;                  // Rótulo UI: Sena / Quina / Quadra
  count: number;                    // Quantidade de cotas conquistadas (D14)
  unitPrizeCents: number | null;    // Valor unitário oficial em centavos; null se em apuração
}
```
* **Apresentação e Regras de Negócio:**
  - **Destaque Visual:** As dezenas em `matchedNumbers` recebem estilo `hit` no volante e na listagem.
  - **Desdobramento Combinatório Analítico (D14):** Discrimina a quantidade exata de prêmios em cada faixa. Exemplo para 7 dezenas com 5 acertos:
    - *Quina:* 1 cota premiada.
    - *Quadra:* 5 cotas premiadas.
  - **Premiação Estimada:** Se `estimatedTotalCents !== null`, exibe o valor formatado (`estimatedTotalCents / 100`) acompanhado obrigatoriamente do aviso legal: *"Estimativa baseada no rateio oficial. O comprovante oficial para resgate é o bilhete impresso da CAIXA."* (Decisão D9/D20).
  - **Concurso Parcial:** Se `prizeStatus === 'em-apuracao'`, informa que as dezenas foram conferidas com sucesso, mas o valor monetário aguarda homologação do rateio pela CAIXA.
  - **Sem Premiação:** Se todas as faixas tiverem `count === 0`, exibe mensagem amigável: *"Não foi premiado neste concurso. Você acertou {outcome.hits} dezena(s)."*

### 3.7 Componente `FallbackWarning` (Rastreabilidade e Procedência)
Alerta de procedência do dado exibido conforme Decisão D11 e requisitos de auditoria.
```tsx
export interface FallbackWarningProps {
  source: {
    kind: 'caixa-oficial' | 'fallback-comunitario' | 'xlsx-oficial';
    url: string;
    fetchedAt: string;
    verifiedOfficial: boolean;
    sha256?: string;
  };
}
```
* **Critério de Exibição:**
  - Se `source.verifiedOfficial === false`: Exibe banner em tom de alerta (`bg-warning/10 text-warning border-warning`):  
    > ⚠️ **Espelho comunitário:** Confirmação oficial pendente pela CAIXA. Coletado em: {source.fetchedAt}.

---

## 4. Matriz de Estados de UI e Resiliência

A interface é estritamente orientada aos tipos união discriminada de `DataState<T>` gerados pelo `DrawService`, garantindo integridade visual e previsibilidade técnica.

| Estado em `DataState<T>` | Gatilho / Condição | Comportamento Visual e Componente | Prevenção de CLS / A11y / SEO |
| :--- | :--- | :--- | :--- |
| **`ok`** | Concurso homologado, íntegro e em dia. | Renderização completa dos componentes de resultado, dezenas e rateio oficial. | Elementos semânticos completos (`h1`, `table`, `ul`). |
| **`stale`** | Ingestão atrasada (`ingest-overdue`) ou snapshot novo corrompido servindo último bom (`integrity-last-good`). | Exibe resultado com banner destacado no topo: *"Atualização pendente — último resultado de {drawDate}"* (D10). | Continua indexável (dados reais datados). Informa leitor de tela via `role="status"`. |
| **`parcial`** (campo `draw.status`) | Sorteio recém-realizado com dezenas divulgadas, mas rateio financeiro em processamento. | Dezenas exibidas normalmente; tabela de premiação com badge *"Rateio em apuração pela CAIXA"* e valores monetários omitidos. | Anúncio textual claro para tecnologias assistivas. |
| **`not-found`** | Concurso solicitado na URL não existe no snapshot (`getByNumber`) ou página fora da faixa (`listRange`). | Dispara `notFound()` do Next.js $\rightarrow$ renderiza `not-found.tsx` com busca rápida e link para o concurso mais recente. | Retorna código HTTP 404 real para o motor de busca. |
| **`unavailable`** | Ausência de snapshot local ou falha irrecuperável de integridade/IO (`UnavailableReason`). | Página HTTP 200 com tag `noindex` informando indisponibilidade temporária. Conferidor desabilita o volante com aviso explícito. | **Nunca inventar números fictícios (P2)**. Nunca retornar 404 (evita desindexação no Google). |

### 4.1 Estados Específicos do Conferidor no Cliente
1. **Carregando:** Transição suave ao alternar concurso via `GET /api/resultados/megasena/[numero]`.
2. **Erro de Conexão:** Resposta 4xx/5xx/429 na API mantém o concurso anterior visível e exibe aviso com botão "Tentar novamente".
3. **Indisponível:** Com `DataState` `unavailable`, volante fica desabilitado com aviso explicativo.
4. **Validação:** Mensagens de erro de validação do volante emitidas pelo `megaSenaRules.validate` anunciadas em região `aria-live="polite"`.

---

## 5. Acessibilidade (WCAG 2.2 Nível AA)

A experiência de uso deve ser exemplar para tecnologias assistivas e navegação por teclado.

### 5.1 Navegação na Grade de Dezenas (`NumberGrid`)
* **Padrão de Teclado:**
  - `Tab` / `Shift+Tab`: Entra e sai do contêiner da grade de números.
  - Setas direcionais (`ArrowRight`, `ArrowLeft`, `ArrowDown`, `ArrowUp`): Move o foco sequencialmente entre as dezenas adjacentes na matriz.
  - `Space` ou `Enter`: Alterna a marcação da dezena em foco (adiciona/remove).
* **Semântica ARIA:**
  - Contêiner: `role="group"` e `aria-label="Volante de dezenas da Mega-Sena de 01 a 60"`.
  - Cada botão de dezena:
    ```html
    <button
      type="button"
      role="checkbox"
      aria-checked="true"
      aria-label="Dezena 05, marcada"
      class="..."
    >
      05
    </button>
    ```

### 5.2 Feedback Dinâmico e Regiões Vivas
* O painel de resultado da conferência (`CheckerResult`) possui os atributos `aria-live="polite"` e `aria-atomic="true"`.
* Ao calcular ou recalcular acertos, o leitor de tela anuncia suavemente sem interromper a fala em andamento:
  > *"Resultado da conferência: você acertou 5 dezenas da Mega-Sena. Uma quina premiada."*

---

## 6. SEO Técnico e Estruturação de Dados

As rotas da área informativa devem ser otimizadas para motores de busca com renderização estática / ISR.

### 6.1 Geração de Metadados Dinâmicos (`generateMetadata`)
Cada página de concurso da Mega-Sena gera títulos e descrições específicos:
```ts
export async function generateMetadata({ params }: { params: Promise<{ numero: string }> }): Promise<Metadata> {
  const { numero } = await params;
  return {
    title: `Resultado Mega-Sena ${numero}: Dezenas Sorteadas e Premiação`,
    description: `Confira o resultado oficial do concurso ${numero} da Mega-Sena sorteado pela CAIXA. Veja as dezenas sorteadas, ganhadores e valor dos prêmios.`,
    alternates: {
      canonical: `https://loterias.dominio/mega-sena/concurso/${numero}`,
    },
  };
}
```

### 6.2 Prevenção de Duplicidade de URLs
* Normalização estrita de slugs via `getLottery` (apenas `/mega-sena`, rejeitando `/MEGASENA` ou `/mega_sena` com 404).
* A URL canônica do último concurso no Hub aponta para `/mega-sena`. Quando acessado pela rota direta `/mega-sena/concurso/[numero]`, aponta para sua rota canônica própria.
* Paginação de histórico utiliza paths canônicos `/mega-sena/historico/pagina/[n]`.

### 6.3 Dados Estruturados Schema.org (JSON-LD)
Injetados como scripts `<script type="application/ld+json">` estáticos:
* `WebSite` e `Organization` na Home.
* `BreadcrumbList` em todas as páginas de concurso e histórico.
* `Event` na página de concurso detalhando o sorteio oficial (nome e `drawDate`), sem inventar campos.

---

## 7. Contrato de Integração UI x `DrawService`

Para alimentar os componentes e páginas Server-Side (RSC), a camada de interface consome o `DrawService` (documentado pelo `adm-eng` em `docs/09-fase02-contratos-dados.md` §2.2). Os métodos utilizam estritamente o identificador `LotteryId` (ex: `'megasena'`).

```ts
import 'server-only';
import { LotteryId } from '@/lotteries/types';

export type UnavailableReason = 'snapshot-missing' | 'integrity' | 'io';

export interface SnapshotInfo {
  firstContest: number;     // Limite inferior: primeiro concurso do repositório
  lastContest: number;      // Limite superior: concurso mais recente homologado
  count: number;            // Quantidade total de concursos arquivados
  fetchedAt: string;        // Timestamp do concurso mais recente
  checkedAt: string;        // Última verificação bem-sucedida de ingestão
}

export type DataState<T> =
  | { state: 'ok'; data: T; snapshot: SnapshotInfo }
  | { state: 'stale'; data: T; snapshot: SnapshotInfo;
      reason: 'ingest-overdue' | 'integrity-last-good'; expectedContest: number | null }
  | { state: 'not-found'; requested: number; lastContest: number }
  | { state: 'unavailable'; reason: UnavailableReason };

export interface DrawSummary {
  contest: number;
  drawDate: string;         // 'YYYY-MM-DD'
  numbers: number[];        // 6 inteiros em ordem crescente
  accumulated: boolean;
  status: 'parcial' | 'completo';
  verifiedOfficial: boolean;
}

export interface DrawPage {
  page: number;              // 1 = mais recentes
  pageSize: 20;              // Tamanho de página FIXO em 20 itens
  totalPages: number;
  totalDraws: number;
  items: DrawSummary[];      // Ordenados por número de concurso decrescente
}

export interface DrawService {
  /** Obtém o concurso mais recente homologado da modalidade. */
  getLatest(lottery: LotteryId): Promise<DataState<Draw>>;

  /** Obtém um concurso específico pelo número. */
  getByNumber(lottery: LotteryId, contest: number): Promise<DataState<Draw>>;

  /** Lista concursos de forma paginada para o histórico (pageSize fixo em 20). */
  listRange(lottery: LotteryId, page: number): Promise<DataState<DrawPage>>;

  /** Para generateStaticParams: retorna os N números de concursos mais recentes. */
  recentContests(lottery: LotteryId, limit: number): Promise<number[]>;

  /** Para sitemap.ts: lista todos os concursos existentes com data. */
  allContests(lottery: LotteryId): Promise<{ contest: number; drawDate: string }[]>;
}
```

### 7.1 Regras de Conversão e Formatação para a UI
* **Dezenas (Decisão D13):** O backend fornece números como inteiros (`numbers: number[] = [6, 14, 22, 30, 31, 37]`). A UI é a responsável exclusiva por formatar com dois dígitos (`String(n).padStart(2, '0')`).
* **Valores Monetários em Centavos (Decisão D27):** Todos os valores financeiros no contrato (`prizeCents`, `nextEstimateCents`, `estimatedTotalCents`) são **inteiros em centavos**. A UI formata na apresentação dividindo por 100:
  ```ts
  const formatMoney = (cents: number) =>
    Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
  ```
* **Datas Estritas `YYYY-MM-DD`:** As datas de sorteio vêm formatadas em string ISO pura (`"2026-11-10"`). A UI **não** deve instanciar `new Date('2026-11-10')` para evitar distorções de fuso horário UTC $\rightarrow$ BRT (onde o dia se deslocaria para o anterior). A conversão para exibição textual brasileira é feita por parsing direto da string:
  ```ts
  const formatDateBR = (isoDate: string) => {
    const [year, month, day] = isoDate.split('-');
    return `${day}/${month}/${year}`;
  };
  ```

---

## 8. Divisão de Trabalho, Ordem de Implementação e Critérios de Aceite

Para garantir execução limpa, desacoplada e sem bloqueios entre os agentes, o trabalho do `op-front` deve seguir rigorosamente a sequência de fases abaixo. O `op-front` pode construir as Fases A, B e C utilizando o repositório de fixtures (`createFixtureRepository`) provido pelo `op-logica`.

### 8.1 Ordem de Implementação para o `op-front`

```mermaid
flowchart TD
    FaseA["Fase A: Componentes Atômicos Puros (Ball, PrizeTable, ContestNav, BetCounter, FallbackWarning)"] --> FaseB["Fase B: Páginas Informativas SSR/ISR (Home, /mega-sena, Concurso, Histórico)"]
    FaseB --> FaseC["Fase C: Conferidor Individual Cliente (NumberGrid, CheckerResult, Validação e Cálculo D14)"]
    FaseC --> FaseD["Fase D: Suíte de Testes E2E Playwright, axe A11y e Auditoria de Segurança"]
```

#### Fase A: Componentes Atômicos Puros (Independente da Camada de Dados)
* Desenvolver componentes visuais puros baseados nas props tipadas:
  - `src/components/lottery/Ball.tsx`
  - `src/components/lottery/PrizeTable.tsx`
  - `src/components/lottery/ContestNav.tsx`
  - `src/components/lottery/FallbackWarning.tsx`
  - `src/components/confere/BetCounter.tsx`
* Criar testes unitários Vitest com dados estáticos para cada componente.

#### Fase B: Telas Informativas SSR/ISR
* Integrar as páginas informativas consumindo `DrawService` e tratando os 4 estados de `DataState`:
  - `src/app/(informativo)/page.tsx` (Home)
  - `src/app/(informativo)/mega-sena/page.tsx` (Hub)
  - `src/app/(informativo)/mega-sena/concurso/[numero]/page.tsx`
  - `src/app/(informativo)/mega-sena/historico/pagina/[n]/page.tsx`
* Implementar `generateMetadata`, JSON-LD Schema.org e tratamento dos estados `loading.tsx` e `not-found.tsx`.

#### Fase C: Conferidor Individual Interativo (`(ferramentas)`)
* Implementar os componentes client-side no layout isolado:
  - `src/components/confere/NumberGrid.tsx`
  - `src/components/confere/CheckerResult.tsx`
  - `src/app/(ferramentas)/mega-sena/conferir/page.tsx`
* Integrar com as funções puras de domínio (`megaSenaRules.validate` e `megaSenaRules.check`), garantindo tempo de resposta instantâneo (< 16ms) sem qualquer requisição de rede para envio de apostas.

#### Fase D: Testes E2E, A11y e Aceite
* Expandir a suíte de testes Playwright para cobrir o fluxo completo do MVP com fixtures reais.
* Verificar e validar no Lighthouse CI e axe-core com zero violações.

---

### 8.2 Critérios de Aceite Formais (Checklist de Homologação)

1. **Integridade de Dados e P2:**
   - [ ] Nenhum dado fictício é exibido em produção ou testes. Na ausência de dados, a interface exibe o estado `unavailable` apropriado.
   - [ ] Concurso com status `parcial` omite premiação financeira e exibe badge *"Rateio em apuração pela CAIXA"*.
   - [ ] Fallback não oficial exibe o selo `FallbackWarning` com data da coleta.
2. **Acessibilidade e Usabilidade:**
   - [ ] Lighthouse Accessibility = 100 em todas as rotas informativas e ferramentas.
   - [ ] Varredura do `@axe-core/playwright` com zero violações WCAG 2.x AA.
   - [ ] Volante operável 100% via teclado com foco visível nítido e anúncios dinâmicos `aria-live`.
   - [ ] Alvos de toque $\ge 44\times 44\text{px}$ em todas as resoluções móveis.
   - [ ] Leitor de tela lê o número natural da dezena ("seis"), e não "zero seis".
3. **Privacidade e Isolamento D21:**
   - [ ] Transição entre páginas informativas e conferidor forçada via documento completo (`<a href>`), com CSP nonce ativado.
   - [ ] Inspecionado tráfego de rede na conferência: nenhuma aposta ou dezena digitada é transmitida ao servidor.
4. **Precisão da Conferência Analítica (D14/D27):**
   - [ ] Valores de premiação calculados em centavos inteiros e formatados dividindo por 100.
   - [ ] Testes cobrindo apostas de 6 a 20 dezenas com premiações simples e múltiplas em Sena, Quina e Quadra de acordo com a tabela analítica de `docs/09` §5.3.
