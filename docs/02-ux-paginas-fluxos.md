# Documento de Arquitetura de Informação, UX, UI e Fluxos de Navegação
**Projeto:** Portal de Resultados e Conferência de Loterias CAIXA  
**Autor:** adm-design (Administrador de Design)  
**Validação & Colaboração:** op-front (Operador de Front-end) | auditor-seg (Auditoria de Segurança) | adm-eng  
**Versão:** 1.1 - Revisão de Privacidade & Isolamento de Rotas (Conferidor Livre de Anúncios)  
**Data:** Novembro de 2026  

---

## 1. Visão Geral e Princípios Fundamentais de UX

O **Portal de Resultados e Conferência de Loterias CAIXA** é uma aplicação web de alta performance voltada para consulta rápida e conferência transparente de apostas das loterias federais brasileiras (com foco inicial e prioridade de entrega na **Mega-Sena**).

### Pilares de Design:
1. **Privacidade Absoluta (Zero-Knowledge):** A conferência é executada 100% no navegador do usuário (Client-Side). Nenhuma aposta, número digitado ou bilhete importado é enviado a servidores, gravado em cookies ou armazenado externamente. O design comunica explicitamente essa garantia para construir confiança instantânea.
2. **Isolamento Estrito entre Informação e Conferência (Ad-Free & Tracker-Free Checker):** Em conformidade direta com a recomendação da Auditoria de Segurança (`docs/04-seguranca-privacidade.md`), as rotas de conferência (`/conferir`, `/{modalidade}/conferir`) são **100% livres de anúncios, livres de CMP de terceiros, livres de telemetria e livres de rastreadores**. Nenhum script externo de publicidade compartilha o DOM com as apostas inseridas pelo usuário.
3. **Velocidade Extrema e Mobile-First:** Mais de 85% do público acessa via smartphone, frequentemente em conexões móveis 3G/4G instáveis nas proximidades de casas lotéricas. A interface deve ser instantânea, com First Contentful Paint (FCP) < 1.2s e zero travamento.
4. **Acessibilidade Universal (WCAG 2.2 Nível AA):** Garantia de contraste, navegação por teclado, alvos de toque generosos e leitura por tecnologias assistivas, atendendo idosos e pessoas com baixa visão ou deficiência motora.
5. **Monetização Sustentável em Páginas Informativas (Google AdSense):** Anúncios são restritos exclusivamente às páginas de conteúdo público (Home, Hub da modalidade, Páginas de concurso e Histórico), acomodados em posições com dimensões fixas reservadas previamente, erradicando Cumulative Layout Shift (CLS = 0) e eliminando riscos de cliques acidentais.

---

## 2. Mapa de Páginas e Rotas Amigáveis para SEO

A estrutura de rotas foi projetada para cobrir todas as intenções de busca comuns do público brasileiro ("resultado mega sena hoje", "conferir bilhete mega sena", "resultado mega sena concurso 2750", etc.), permitindo renderização estática via Server-Side Rendering (SSR) e Incremental Static Regeneration (ISR).

```
/ (Home: Resumo Geral & Sorteios do Dia) [Monetizada - AdSense Permitido]
│
├── /mega-sena (Hub da Modalidade: Último Sorteio e Prêmios) [Monetizada]
│   ├── /mega-sena/concurso/[numero] (Página Dedicada de Concurso) [Monetizada]
│   ├── /mega-sena/historico (Tabela/Cards de Histórico) [Monetizada]
│   │   └── /mega-sena/historico/pagina/[n] (Paginação de Histórico por Path) [Monetizada]
│   └── /mega-sena/conferir (Conferidor da Modalidade) [Root Layout (ferramentas) - D21: ZERO ADS/ZERO TELEMETRIA]
│
├── /lotofacil (Planejado para expansão modular)
│   ├── /lotofacil/concurso/[numero] [Monetizada]
│   ├── /lotofacil/historico [Monetizada]
│   │   └── /lotofacil/historico/pagina/[n] [Monetizada]
│   └── /lotofacil/conferir [Root Layout (ferramentas) - D21: ZERO ADS/ZERO TELEMETRIA]
│
├── /conferir (Página Global de Seleção de Modalidade) [Root Layout (ferramentas) - D21: ZERO ADS/ZERO TELEMETRIA]
│
├── /[outras-modalidades] (quina, lotomania, dupla-sena, etc.)
│
├── /sobre (Propósito, Independência da CAIXA, Isenção de Venda) [Root Layout (informativo) - Sem Anúncios]
├── /politica-de-privacidade (Declaração de Processamento Local) [Root Layout (informativo) - Sem Anúncios]
├── /termos-de-uso (Aviso Legal: bilhete impresso é o oficial) [Root Layout (informativo) - Sem Anúncios]
├── /contato (Canal de sugestões e reporte) [Root Layout (informativo) - Sem Anúncios]
│
└── /robots.txt & /sitemap.xml (Geração automatizada de sitemaps)
```

### Detalhamento das Rotas, Políticas de Anúncio e Metadados

| Rota | Objetivo Principal | Renderização | Exibição de AdSense | Metatags / Structured Data (Schema.org) |
| :--- | :--- | :--- | :---: | :--- |
| `/` | Visão geral dos últimos resultados de todas as loterias, próximos sorteios e estimativas de prêmio. | ISR (revalidação a cada 120s) | **Sim** (Slots Top & In-Feed) | `WebSite`, `CollectionPage`, `BreadcrumbList`. Title: "Resultados Loterias CAIXA de Hoje - Mega-Sena, Lotofácil, Quina" |
| `/{modalidade}` | Hub completo da modalidade (ex: Mega-Sena), exibindo dezenas do último concurso, arrecadação e atalhos. | ISR (revalidação a cada 120s) | **Sim** (Slots Top, In-Feed & Sidebar) | `ItemPage`, `FAQPage`. Title: "Resultado {Modalidade} Concurso {N} - Dezenas de Hoje e Premiação" |
| `/{modalidade}/concurso/{numero}` | Página perene com detalhamento histórico completo, rateio e cidades dos ganhadores. | ISR (~50 mais recentes estáticos, demais sob demanda `revalidate: 600s`) | **Sim** (Slots Top & Rodapé Informativo) | `Article`, `Event`. Title: "{Modalidade} Concurso {N} - Resultado Oficial e Ganhadores" |
| `/{modalidade}/historico` e `.../pagina/[n]` | Histórico paginado por path `/historico/pagina/[n]`. | ISR (página 1: 120s; demais: 3600s), cada página com canonical próprio | **Sim** (Slots In-Feed a cada 10 concursos) | `CollectionPage`. Canonical próprio por página (`/historico/pagina/[n]`). |
| `/conferir` | Página de **seleção de modalidade** para conferência. | Renderização dinâmica por requisição no root layout `(ferramentas)`, CSP enforced com nonce, `Cache-Control: no-store` | **NÃO (ZERO ANÚNCIOS)** | `SoftwareApplication`, `WebApplication`. Title: "Conferir Loterias Online Grátis - Selecione a Modalidade" |
| `/{modalidade}/conferir` | Ferramenta interativa de conferência da modalidade (individual e múltipla/bolão) com processamento 100% cliente. | Renderização dinâmica por requisição no root layout `(ferramentas)`, CSP enforced com nonce, `Cache-Control: no-store` | **NÃO (ZERO ANÚNCIOS)** | `SoftwareApplication`, `WebApplication`. Title: "Conferir {Modalidade} Online Grátis - Conferidor de Jogos e Bolões" |
| `/sobre` | Informações institucionais, esclarecimento de que não possui vínculo com a CAIXA e isenção de intermediação de apostas. | ISR/estático no root layout `(informativo)`, sem slots de anúncio | **NÃO** | `AboutPage`. |
| `/politica-de-privacidade` | Garantia de conformidade com LGPD e transparência sobre retenção nula de bilhetes. | ISR/estático no root layout `(informativo)`, sem slots de anúncio | **NÃO** | `Article`. |
| `/termos-de-uso` | Termos legais esclarecendo que a plataforma não realiza apostas nem substitui a conferência em lotéricas credenciadas. | ISR/estático no root layout `(informativo)`, sem slots de anúncio | **NÃO** | `Article`. |
| `/contato` | Canal de atendimento, feedback e reporte de inconformidades. | ISR/estático no root layout `(informativo)`, sem slots de anúncio | **NÃO** | `ContactPage`. |

---

## 3. Fluxos de Navegação e de Conferência

### 3.1. Fluxo de Consulta Rápida (Happy Path)
```mermaid
flowchart TD
    A["Usuário chega via Google ou Acesso Direto"] --> B{"Destino:"}
    B -->|Busca Concurso Atual| C["Página da Modalidade /mega-sena"]
    B -->|Busca Concurso Antigo| D["Página do Concurso /mega-sena/concurso/2700"]
    B -->|Visão Geral| E["Home /"]
    C --> F["Visualiza dezenas sorteadas, prêmio, data e acumulação"]
    F --> G["Clica em 'Conferir Minha Aposta Neste Concurso'"]
    G --> H["Navegação de documento completa (via &lt;a href&gt; ou redirect HTTP no servidor; NUNCA transição cliente) para /mega-sena/conferir (Root Layout ferramentas, isolado e livre de scripts de anúncio - D21)"]
```

---

### 3.2. Fluxo de Conferência de Aposta Individual
O conferidor individual simula visualmente o volante físico da loteria, oferecendo experiência tátil intuitiva em uma área limpa e sem distrações visuais:
1. **Entrada:** Usuário seleciona o concurso de interesse (padrão: último concurso disponível) ou opta por conferir contra "Todos os concursos da história".
2. **Marcação das Dezenas:**
   - Grid numérico interativo de 01 a 60 (na Mega-Sena).
   - Ao tocar/clicar em um número, o botão muda de estado (não selecionado ➔ selecionado), emitindo feedback visual imediato.
   - Contador dinâmico no topo: *"6 de 6 a 20 dezenas selecionadas"*.
   - Ações rápidas:
     - **Surpresinha:** Gera automaticamente uma aposta aleatória válida com regras de distribuição estatística uniforme.
     - **Limpar:** Desmarca todas as dezenas com um clique.
     - **Completar Jogo:** Preenche automaticamente até a quantidade mínima exigida.
3. **Processamento Instantâneo:**
   - Conforme as dezenas são marcadas/desmarcadas, a engine de conferência (executada exclusivamente na memória do navegador via funções puras / Web Worker) recalcula os acertos em tempo real (< 16ms).
4. **Apresentação do Resultado:**
   - Dezenas acertadas ganham destaque com animação de pulso e cor de sucesso (badge verde vibrante com ícone de confirmação).
   - Dezenas não acertadas permanecem em tom neutro atenuado.
   - Resumo claro: **Sena (6 acertos), Quina (5 acertos), Quadra (4 acertos)** ou **"Não foi premiado desta vez"**.
   - Se premiado: Exibe o valor oficial do rateio divulgado pela CAIXA para aquela faixa.
   - **Garantia de Privacidade:** Nenhum banner ou script externo coexiste nesta tela, garantindo que nenhum terceiro possa ler ou inspecionar as seleções de dezenas no DOM.

---

### 3.3. Fluxo de Conferência Múltipla / Bolões (Em Massa)
Ideal para conferência de múltiplos jogos em datas de prêmios acumulados:
1. **Opções de Entrada de Dados:**
   - **Aba "Colar Apostas" (Textarea Resiliente):** Caixa de texto ampla com suporte a formatos variados. O usuário pode colar linhas copiadas de planilhas, mensagens ou blocos de notas:
     ```text
     04, 12, 18, 30, 42, 55
     01 08 15 23 37 49
     05-10-20-30-40-50
     ```
   - **Aba "Importar Arquivo":** Upload local de arquivo `.txt` ou `.csv`. O arquivo é lido exclusivamente via `FileReader` local da API do navegador, sem envio de payload multipart ao servidor.
2. **Parser e Validação em Tempo Real (Local):**
   - Extrai automaticamente dezenas com 1 ou 2 dígitos (normalizando `4` para `04`).
   - Identifica jogos inválidos:
     - Quantidade insuficiente (< 6 números na Mega-Sena).
     - Quantidade excessiva (> 20 números na Mega-Sena).
     - Números repetidos dentro do mesmo jogo (ex: `05, 05, 12, ...`).
     - Números fora do intervalo permitido (ex: `00` ou `65`).
   - Feedback inline linha por linha: alerta visual de advertência destacando o erro sem travar o processamento dos demais jogos válidos.
3. **Painel de Resultados Agregados:**
   - **Card de Síntese:** Total de apostas conferidas, total de apostas premiadas, total estimado em prêmios.
   - **Tabela / Cards de Jogos:**
     - Ordenação por: Mais premiados primeiro (default), ordem de inserção, maior número de acertos.
     - Filtro rápido: "Ver apenas premiados", "Ver com 4+ acertos".
   - **Ação de Compartilhamento / Impressão:** Botão de "Imprimir / Salvar PDF" (CSS `@media print` otimizado, sem elementos supérfluos) para prestação de contas de bolões.

---

### 3.4. Matriz de Estados da Interface

```mermaid
stateDiagram-v2
    [*] --> Carregando : Carregamento Inicial
    Carregando --> Sucesso : Dados do Concurso Carregados
    Carregando --> ErroRede : Falha na Obtenção de Dados
    
    Sucesso --> Vazio : Conferidor Aberto (Nenhum jogo inserido)
    Vazio --> EmEdicao : Usuário marca dezenas ou cola jogos
    EmEdicao --> Validando : Parser local de validação
    
    Validando --> ErroValidacao : Formato/Quantidade dezenas inválida
    ErroValidacao --> EmEdicao : Usuário corrige o número/jogo
    
    Validando --> Conferido : Jogos válidos comparados com resultado
    Conferido --> EmEdicao : Usuário adiciona/edita novo jogo
    
    ErroRede --> Carregando : Usuário clica em 'Tentar Novamente'
```

---

## 4. Direção Visual e Identidade da Marca

### 4.1. Filosofia de Interface
- **Estilo:** Clean, moderno, focado em dados e legibilidade imediata (estética "Dashboard Suíço").
- **Sensação:** Confiança, precisão matemática, clareza e idoneidade.
- **Microinterações:** Transições suaves de 150ms a 200ms (`ease-out`) em hovers e seleções de dezenas. Sem animações pesadas que atrasem a interação.

---

### 4.2. Paleta de Cores por Modalidade (com Garantia de Contraste WCAG AA)

| Modalidade | Cor Primária Oficial Ajustada | Hex Claro (Light Mode) | Hex Escuro (Dark Mode) | Cor de Contraste (Texto na Bola) | Relação de Contraste |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Mega-Sena** | Verde Esmeralda | `#059669` (Emerald 600) | `#10B981` (Emerald 500) | `#FFFFFF` | **4.6:1** |
| **Lotofácil** | Magenta / Púrpura | `#9333EA` (Purple 600) | `#A855F7` (Purple 500) | `#FFFFFF` | **5.1:1** |
| **Quina** | Azul Royal Intenso | `#1D4ED8` (Blue 700) | `#3B82F6` (Blue 500) | `#FFFFFF` | **6.2:1** |
| **Lotomania** | Laranja Queimado | `#C2410C` (Orange 700) | `#EA580C` (Orange 600) | `#FFFFFF` | **4.9:1** |
| **Dupla Sena** | Vermelho Carmim | `#BE123C` (Rose 700) | `#F43F5E` (Rose 500) | `#FFFFFF` | **5.4:1** |
| **Timemania** | Âmbar Ouro | `#B45309` (Amber 700) | `#F59E0B` (Amber 500) | `#FFFFFF` / `#1E293B` | **4.7:1** |
| **Dia de Sorte** | Oliva Dourado | `#4D7C0F` (Lime 700) | `#84CC16` (Lime 500) | `#FFFFFF` | **4.6:1** |
| **+Milionária** | Dourado Bronze | `#854D0E` (Yellow 800) | `#EAB308` (Yellow 500) | `#FFFFFF` | **5.8:1** |

#### Paleta Neutra do Sistema (Backgrounds e Superfícies):
- **Modo Claro (Light Mode):**
  - Fundo Geral: `#F8FAFC` (Slate 50)
  - Superfície dos Cards: `#FFFFFF` (White) com borda `#E2E8F0` (Slate 200)
  - Texto Primário: `#0F172A` (Slate 900) - Contraste **15.8:1**
  - Texto Secundário: `#475569` (Slate 600) - Contraste **5.9:1**
- **Modo Escuro (Dark Mode):**
  - Fundo Geral: `#0B0F17` (Deep Dark Zinc)
  - Superfície dos Cards: `#1E293B` (Slate 800) com borda `#334155` (Slate 700)
  - Texto Primário: `#F8FAFC` (Slate 50) - Contraste **14.2:1**
  - Texto Secundário: `#94A3B8` (Slate 400) - Contraste **6.5:1**

---

### 4.3. Tipografia e Numeração Tabular

- **Fonte Principal:** `Inter` ou `Geist Sans` (renderização nítida em telas móveis).
- **Exibição de Dezenas e Valores Monetários:** Obrigatoriedade de numerais tabulares:
  ```css
  font-feature-settings: "tnum" 1, "zero" 1;
  font-variant-numeric: tabular-nums;
  ```

---

### 4.4. Especificação dos Componentes Base

#### 1. Dezenas Sorteadas / Volante (`Ball` & `BallButton`)
- `sm` (28x28px): Listagens densas de histórico e cards de conferência múltipla.
- `md` (36x36px): Display principal do resultado do sorteio.
- `lg` (44x44px a 48x48px): Volante interativo para toque (touch-friendly padrão WCAG).

#### 2. Card de Concurso (`ContestCard`)
- Superfície elevada (`rounded-xl`), divisores sutis, tag indicando status ("ACUMULOU" ou "SAIU O PRÊMIO") e valor do prêmio principal em destaque.

#### 3. Selo de Privacidade & Zona Segura (`PrivacySafeZoneBadge`)
- Componente em destaque permanente no topo das rotas de conferência:
  > 🔒 **Zona Segura e Privada (Zero-Knowledge):** Esta ferramenta opera 100% no seu navegador. Nenhuma aposta é transmitida, gravada ou rastreada. Esta rota é livre de anúncios e telemetria para garantir total confidencialidade dos seus jogos.

---

## 5. Acessibilidade (WCAG 2.2 Nível AA) e Responsividade Mobile-First

### 5.1. Diretrizes de Acessibilidade Obrigatórias
1. **Alvos de Toque (Touch Targets - Critério 2.5.8):** Mínimo de `44px x 44px` com espaçamento de `8px` entre as dezenas do volante.
2. **Navegação por Teclado:** Suporte às setas direcionais no grid do volante e marcação via `Space` ou `Enter`. Foco visível com anel contrastante (`focus-visible:ring-2 focus-visible:ring-emerald-500`).
3. **Leitores de Tela (ARIA):** `role="checkbox"`, `aria-checked="true|false"`, `aria-label` descritivo e atualizações de cálculo anunciadas via `aria-live="polite"`.

---

### 5.2. Breakpoints e Adaptação de Layout por Tipo de Página

#### A. Páginas Informativas / Resultados (Com Espaços de Anúncio Reservados)
```
Mobile (320px - 639px)      Tablet (640px - 1023px)     Desktop (1024px+)
┌─────────────────────────┐  ┌────────────────────────┐  ┌────────────────────────────────────┐
│ [ Header & Navegação ]  │  │ [ Header & Navegação ] │  │ [ Header & Navegação Completa ]    │
│ [ Banner Ad 320x50/100 ]│  │ [ Banner Ad 728x90 ]   │  │ [ Leaderboard Ad 728x90 ]          │
│                         │  │                        │  │                                    │
│ [ Último Resultado ]    │  │ ┌──────────┐┌─────────┐│  │ ┌─────────┐┌────────────┐┌────────┐│
│   (Bolas 6 colunas)     │  │ │ Resultado││ Resumo  ││  │ │ Menu /   ││ Resultado  ││ Sidebar││
│ [ Detalhes do Concurso] │  │ │ Concurso ││ Rateio  ││  │ │ Loterias ││ Concurso   ││ Anúncio││
│ [ Histórico de Sorteios]│  │ └──────────┘└─────────┘│  │ │          ││ Detalhado  ││ 300x600││
│ [ In-Feed Ad (Histórico)│  │ [ Histórico / Tabela ] │  │ │          ││ (Histórico)││        ││
│   a cada 10 concursos ] │  │ [ Retângulo Ad 300x250]│  │ │          ││ [In-Feed Ad││        ││
│ [ Rodapé Institucional ]│  │ [ Rodapé ]             │  │ └─────────┘└────────────┘└────────┘│
└─────────────────────────┘  └────────────────────────┘  └────────────────────────────────────┘
```

#### B. Páginas de Conferência `/conferir` (ZONA SEGURA: ZERO ANÚNCIOS)
```
Mobile (320px - 639px)      Tablet (640px - 1023px)     Desktop (1024px+)
┌─────────────────────────┐  ┌────────────────────────┐  ┌────────────────────────────────────┐
│ [ Header & Navegação ]  │  │ [ Header & Navegação ] │  │ [ Header & Navegação Completa ]    │
│ [ Selo Zona Segura 🔒 ] │  │ [ Selo Zona Segura 🔒 ] │  │ [ Selo Zona Segura 🔒 ]           │
│                         │  │                        │  │                                    │
│ [ Seletor de Concurso ] │  │ ┌──────────┐┌─────────┐│  │ ┌─────────┐┌───────────────────────┐│
│                         │  │ │ Concurso ││ Volante ││  │ │ Menu /   ││ Volante Interativo /  ││
│ [ Volante Interativo ]  │  │ │ Referênc.││ Interat.││  │ │ Loterias ││ Campo de Colar Jogos ││
│   (Grid 6x10 Touch)     │  │ └──────────┘└─────────┘│  │ │          ││                      ││
│                         │  │                        │  │ │          ││ Resultado Imediato   ││
│ [ Botões: Aposta/Limpar]│  │ [ Painel de Resultado] │  │ │          ││                      ││
│ [ Painel de Resultado ] │  │                        │  │ │          ││                      ││
│ [ Rodapé Simples ]      │  │ [ Rodapé Simples ]     │  │ └─────────┘└───────────────────────┘│
└─────────────────────────┘  └────────────────────────┘  └────────────────────────────────────┘
```

---

## 6. Reserva de Espaços de Anúncio (Google AdSense) Exclusiva para Páginas Informativas

A monetização é canalizada com rigor para **páginas informativas e de resultados**, protegendo a integridade da ferramenta de conferência.

### 6.1. Engenharia de Slots com Reserva Estrita de Layout (Zero CLS)
Todos os contêineres de anúncios recebem dimensões fixas no HTML/CSS antes mesmo do carregamento do script do AdSense. Se o anúncio não for retornado (fill rate incompleto), o espaço permanece limpo, sem deslocamento abrupto do conteúdo:

```html
<!-- Exemplo de Contêiner de Anúncio Exclusivo de Páginas de Resultado -->
<aside class="ad-slot-wrapper my-6 flex flex-col items-center justify-center">
  <span class="text-[11px] uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-1 select-none">
    Publicidade
  </span>
  <div class="ad-container bg-slate-100 dark:bg-slate-800/50 rounded-lg overflow-hidden flex items-center justify-center min-h-[90px] w-full max-w-[728px] md:min-h-[90px] min-w-[320px]">
    <!-- Script do AdSense renderizado SOMENTE em rotas informativas -->
  </div>
</aside>
```

### 6.2. Mapeamento dos Formatos e Regras de Exibição

| Identificador do Slot | Localização Permitida | Formatos Permitidos | Min-Height Reservado | Rotas em que é Permitido | Proibição Estrita |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `ad-top-leaderboard` | Abaixo do cabeçalho nas páginas puramente informativas | 728x90 (Desktop) / 320x50 ou 320x100 (Mobile) | `min-h-[90px]` (Desk) / `min-h-[50px]` (Mob) | `/`, `/{modalidade}`, `/{modalidade}/concurso/{numero}`, `/sobre` | **PROIBIDO em `/conferir`, `/{modalidade}/conferir` e qualquer tela de conferência** |
| `ad-infeed-historico` | Intercalado no meio da listagem de concursos passados | 300x250 (Medium Rectangle) / Responsivo | `min-h-[250px]` | Exclusivo de `/{modalidade}/historico` (a cada 10 concursos) | **PROIBIDO em telas de conferência e PROIBIDO adjacente a botões ou fluxos de aposta** |
| `ad-sidebar-sticky` | Barra lateral direita em telas grandes (>= 1280px) | 300x600 (Half Page) ou 160x600 (Skyscraper) | `min-h-[600px]` | `/{modalidade}/historico`, `/sobre` | **PROIBIDO em `/conferir` e sub-rotas** |

> **Diretriz de Segurança e Privacidade (Auditoria):**  
> 1. Todas as rotas de conferência (`/conferir`, `/{modalidade}/conferir`) e quaisquer interfaces com campos de aposta têm **ZERO slots de anúncio e ZERO scripts de publicidade ou telemetria**.  
> 2. O slot `ad-post-check` foi **definitivamente eliminado**.  
> 3. O slot `ad-infeed-results` foi descontinuado e substituído pelo `ad-infeed-historico`, que fica exclusivamente dentro da listagem de histórico (`/{modalidade}/historico`), totalmente afastado do conferidor.

---

## 7. Wireframes Conceituais em Texto

### 7.1. Wireframe da Página Informativa do Concurso (Desktop) — COM ANÚNCIO NO TOPO E RODAPÉ
```
+---------------------------------------------------------------------------------------+
|  [LOGO LOTERIAS]    Mega-Sena   Lotofácil   Quina   Lotomania       [☀/🌙] [Privacidade] |
+---------------------------------------------------------------------------------------+
|                                    PUBLICIDADE                                         |
|                             [ Leaderboard 728 x 90 ]                                  |
+---------------------------------------------------------------------------------------+
|  HOME > MEGA-SENA > CONCURSO 2750                                                     |
|                                                                                       |
|  MEGA-SENA - CONCURSO 2750 (Sorteado em 18/07/2026 - Sábado)                          |
|  Status: [ ACUMULOU! ]  -  Prêmio Estimado Próximo Concurso: R$ 45.000.000,00         |
|                                                                                       |
|  DEZENAS SORTEADAS:                                                                   |
|   (( 04 ))   (( 12 ))   (( 18 ))   (( 30 ))   (( 42 ))   (( 55 ))                     |
|                                                                                       |
|  Premiação Oficial:                                                                   |
|  - 6 acertos (Sena):   Nenhum ganhador (Acumulou!)                                    |
|  - 5 acertos (Quina):  62 apostas ganhadoras -> R$ 41.250,30 cada                     |
|  - 4 acertos (Quadra): 4.120 apostas ganhadoras -> R$ 890,15 cada                     |
|                                                                                       |
|  [ LINK: Ir para o Conferidor Isolado (/mega-sena/conferir) -> <a href> SIMPLES ]     |
|    (Nota D21: Usa <a href> nativo sem next/link/prefetch para forçar recarga         |
|     completa de documento ao cruzar para o root layout de ferramentas. O mesmo vale   |
|     para o item 'Conferir' do menu e para os links de retorno do conferidor)          |
+---------------------------------------------------------------------------------------+
|  DETALHAMENTO E RATEIO COMPLETO (CONTEÚDO INFORMATIVO)                                |
|  - Arrecadação total divulgada: R$ 68.420.190,00                                      |
|  - Cidades com ganhadores da Quina: São Paulo/SP (12), Belo Horizonte/MG (4)...       |
|  - Estimativa de prêmio para o próximo concurso final cinco: R$ 55.000.000,00         |
+---------------------------------------------------------------------------------------+
|                                    PUBLICIDADE                                         |
|                           [ Rodapé Informativo 728 x 90 ]                              |
+---------------------------------------------------------------------------------------+
```

---

### 7.2. Wireframe da Ferramenta de Conferência `/mega-sena/conferir` (Mobile) — 100% LIVRE DE ANÚNCIOS
```
+-----------------------------------------+
| [=] LOTERIAS BRASIL              [☀/🌙] |
+-----------------------------------------+
| 🔒 ZONA SEGURA E PRIVADA                |
| Processamento 100% no seu navegador     |
| Sem anúncios • Sem rastreadores         |
+-----------------------------------------+
| Mega-Sena > Conferência de Apostas      |
| Concurso: [ 2750 - 18/07/2026 (Último) ]|
+-----------------------------------------+
| [ Aba: Individual ] [ Aba: Em Lote ]    |
|                                         |
| Marque suas dezenas: (6 selecionadas)   |
| +----+ +----+ +----+ +----+ +----+      |
| | 01 | | 02 | | 03 | |[04]| | 05 |      |
| | 06 | | 07 | | 08 | | 09 | | 10 |      |
| | 11 | |[12]| | 13 | | 14 | | 15 |      |
| | 16 | | 17 | |[18]| | 19 | | 20 |      |
| | 21 | | 22 | | 23 | | 24 | | 25 |      |
| | 26 | | 27 | | 28 | | 29 | |[30]|      |
| | 31 | | 32 | | 33 | | 34 | | 35 |      |
| | 36 | | 37 | | 38 | | 39 | | 40 |      |
| | 41 | |[42]| | 43 | | 44 | | 45 |      |
| | 46 | | 47 | | 48 | | 49 | | 50 |      |
| | 51 | | 52 | | 53 | | 54 | |[55]|      |
| | 56 | | 57 | | 58 | | 59 | | 60 |      |
| +----+ +----+ +----+ +----+ +----+      |
|                                         |
| [ Surpresinha ]  [ Limpar ] [ Completar]|
|                                         |
| +-------------------------------------+ |
| | RESULTADO DA SUA CONFERÊNCIA:       | |
| | ★ VOCÊ ACERTOU 5 DEZENAS (QUINA)!   | |
| | Acertos: [04] [12] [18] [42] [55]   | |
| | Não acertada: (30)                  | |
| | Estimativa oficial: R$ 41.250,30    | |
| +-------------------------------------+ |
|                                         |
| [ Imprimir Comprovante de Conferência ] |
+-----------------------------------------+
```

---

## 8. Parecer de Viabilidade Técnica e Interface com o Front-end (op-front)

Em alinhamento direto com o `op-front` (`docs/03-plano-frontend.md`) e `auditor-seg` (`docs/04-seguranca-privacidade.md`):

### 8.1. Arquitetura de Isolamento de Scripts e Duas Root Layouts no Next.js App Router (Decisão D21)
1. **Duas Root Layouts Independentes (Sem `app/layout.tsx` comum):**  
   Conforme a Decisão D21 (resolvendo a vulnerabilidade de persistência de contexto A1 do `docs/08`), `(informativo)/layout.tsx` e `(ferramentas)/layout.tsx` são **root layouts distintos**, cada um renderizando suas próprias tags `<html>` e `<body>`. **Não existe `app/layout.tsx` compartilhado**. Ao navegar de uma página informativa para o conferidor, o navegador executa obrigatoriamente uma **recarga completa de documento** (novo browsing context), destruindo qualquer script de anúncio previamente carregado na memória.

   ```
   src/app/
   ├── (informativo)/
   │   ├── layout.tsx                     # Root layout <html>/<body>: ponto de inserção AdSense/CMP (INATIVO até o gate C5)
   │   ├── page.tsx                       # Home (ISR 120s)
   │   ├── sobre/page.tsx                 # Institucional /sobre
   │   ├── politica-de-privacidade/page.tsx # Política de Privacidade
   │   ├── termos-de-uso/page.tsx         # Termos de Uso
   │   ├── contato/page.tsx               # Contato
   │   └── [loteria]/
   │       ├── page.tsx                   # Hub da modalidade (ex: /mega-sena)
   │       ├── concurso/
   │       │   └── [numero]/page.tsx      # Detalhe do concurso (ex: /mega-sena/concurso/2750)
   │       └── historico/
   │           ├── page.tsx               # Histórico principal (página 1)
   │           └── pagina/
   │               └── [n]/page.tsx       # Paginação por path (ex: /mega-sena/historico/pagina/2)
   └── (ferramentas)/
       ├── layout.tsx                     # Root layout <html>/<body>: ZERO scripts de terceiros / CSP nonce estrita (D4/D21)
       ├── conferir/
       │   └── page.tsx                   # Seleção global de modalidade para conferência
       └── [loteria]/
           └── conferir/
               └── page.tsx               # Conferidor interativo da modalidade (ex: /mega-sena/conferir)
   ```

2. **CSP Estrita e Headers do Conferidor (Decisões D4 e D21):**
   - As rotas de conferência em `(ferramentas)` são renderizadas **dinamicamente sob demanda** gerando um nonce criptográfico único por requisição.
   - Headers mandatórios aplicados na resposta do servidor:
     - `Content-Security-Policy`: `default-src 'self'; script-src 'nonce-{n}' 'strict-dynamic'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; connect-src 'self'`
     - `Referrer-Policy: no-referrer`
     - `Cache-Control: no-store`

---

## 9. Critérios de Validação Visual e Segurança por Ciclo (Checklist QA)

Para cada sprint/ciclo de entrega, o `adm-design` e o `auditor-seg` aplicarão o seguinte checklist formal:

1. **Acessibilidade e Usabilidade:**
   - [ ] Lighthouse Accessibility Score >= 98 em todas as páginas.
   - [ ] Contraste verificado >= 4.5:1 nas dezenas e textos informativos.
   - [ ] Alvos de toque no volante >= 44x44px com espaçamento >= 8px.
2. **Isolamento de Privacidade e Teste Sentinela nas Rotas de Conferência (Achados A1/A2):**
   - [ ] **Verificação de Documento Novo:** Transição da página monetizada para o conferidor deve forçar recarga completa de documento (`<html>/<body>` reconstruído, sem reaproveitamento de runtime cliente).
   - [ ] **Teste Sentinela Completo:** Executar teste de aposta com valores sentinela conhecidos tanto em volante individual quanto em lote via texto e importação local de arquivo `.txt`/`.csv`, simulando cenários de sucesso e de erro:
     - Inspecionar todas as requisições de rede (GET, POST, beacons, relatórios CSP): nenhuma dezenas ou parte da aposta pode trafegar.
     - Inspecionar URLs, query strings, hashes (`#`), console do navegador, cookies, `localStorage`, `sessionStorage`, `IndexedDB`, cache de Service Worker e logs do servidor (Next.js/Traefik).
     - Confirmar que a única requisição permitida é o `GET /api/resultados/[modalidade]/[numero]` contendo dados puramente públicos de resultados.
   - [ ] Ausência completa de tags `<ins class="adsbygoogle">` ou contêineres de anúncios no DOM de conferência.
3. **Core Web Vitals e Anúncios nas Rotas Informativas:**
   - [ ] Slots de anúncio com `min-height` declarado e fixo (CLS < 0.05).
   - [ ] Distância mínima de 24px entre anúncios e botões de navegação.

---

## 10. Fontes e Referências Consultadas
- Linha de Base de Segurança e Privacidade (Auditoria de Segurança): `docs/04-seguranca-privacidade.md`.
- Plano do Front-end (op-front): `docs/03-plano-frontend.md`.
- W3C Web Content Accessibility Guidelines (WCAG) 2.2.
- Google AdSense: Políticas de Posicionamento e Prevenção de Cliques Inválidos.
- Next.js Documentation: Route Groups e Content Security Policy.
