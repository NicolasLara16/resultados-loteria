# 03 — Plano do Front-end (op-front)

> Autor: op-front · Responde ao adm-design · Fase: planejamento técnico (sem código)
> Stack alvo: Next.js (App Router, última estável ≥ 15 — D8) + TypeScript + Tailwind CSS v4 (D7) + npm (D5). Deploy em VPS Oracle (Docker + Coolify). Consolidado com docs/00-arquitetura.md (decisões D1–D20).

## 1. Princípios

- Server Components por padrão; `use client` apenas no conferidor e widgets interativos.
- Mobile-first, contraste AA, navegação 100% por teclado.
- Conferidor 100% no cliente: a aposta nunca sai do navegador (sem log, sem armazenamento). Único acesso à rede permitido no conferidor é o `GET` público de `/api/resultados` (dados públicos do concurso — docs/06 §"conferidor"); nenhum dado da aposta trafega.
- Isolamento do conferidor (D3/D4): `/{loteria}/conferir` é rota dinâmica com CSP estrita (nonce), **zero anúncios, zero telemetria, zero terceiros**. AdSense só nas páginas informativas.
- Sem dependências pagas; fontes/imagens self-hosted; dados de resultados vêm da camada de dados (op-logica/adm-eng), nunca gerados no front.
- Arquitetura por "registry" de modalidades: adicionar Lotofácil/Quina/… é criar `src/lotteries/<id>/` e registrá-la em `registry.ts` (D6), não reescrever UI.

## 2. Estrutura de pastas (proposta, alinhada ao docs/06)

```
src/
  app/                         # SEM app/layout.tsx comum — dois root layouts (D21)
    (informativo)/             # ROOT LAYOUT 1: conteúdo público (única classe com AdSense/CMP)
      layout.tsx               # <html>/<body> próprios, Header/Footer, SkipLink; ponto de inserção AdSlot
      page.tsx                 # home: últimos resultados de todas as modalidades (ISR 120 s)
      [loteria]/
        page.tsx               # hub da modalidade: último concurso (ex.: /mega-sena)
        concurso/[numero]/page.tsx   # página-canônica por concurso (SSG/ISR 600 s)
        historico/page.tsx     # histórico, página 1 (ISR 120 s)
        historico/pagina/[n]/page.tsx  # demais páginas (ISR 3600 s)
    (ferramentas)/             # ROOT LAYOUT 2: conferidor, zero terceiros, CSP com nonce, no-store (D21)
      layout.tsx               # <html>/<body> próprios; NUNCA importa components/ads, analytics ou next/script externo
      conferir/page.tsx        # global: página de SELEÇÃO de modalidade (não é alias)
      [loteria]/conferir/page.tsx  # conferidor da modalidade: dinâmico (CSP nonce) + <Conferidor/> client
    (institucional)/sobre|politica-de-privacidade|termos-de-uso|contato/page.tsx
    not-found.tsx              # um por root layout (ou global-not-found, conforme a versão — validar no spike, D21)
    sitemap.ts
    robots.ts
  components/
    ui/                        # Button, Card, Badge, Tabs, Pagination, Skeleton
    lottery/                   # Ball, ResultGrid, PrizeTable, ContestNav, LotteryBadge
    conferidor/                # Conferidor, BetBoard, BatchChecker (client) — proibido importar components/ads/** ou analytics (lint)
    ads/                       # AdSlot (placeholder reservado, script afterInteractive) — só importável em (informativo)
    layout/                    # Header, Footer, SkipLink, Container (compartilhados por import, sem script de terceiro)
  lotteries/                   # DOMÍNIO puro, sem React/Next (D6)
    core/registry.ts           # getLottery(slug), listEnabled(); metadados visuais em module.theme
  lib/
    seo/                       # helpers de metadata, JSON-LD, canonical
    format/                    # moeda (BRL), datas pt-BR, pluralização
  styles/tokens.css            # design tokens (CSS variables consumidos pelo Tailwind v4 @theme)
```

Rotas e URLs (arquitetura de informação do docs/02, D1): `/{loteria}`, `/{loteria}/concurso/{n}`, `/{loteria}/historico[/pagina/{n}]` e `/{loteria}/conferir` são as rotas canônicas; `/conferir` global é página de seleção dentro de `(ferramentas)`. Institucionais: `/sobre`, `/politica-de-privacidade`, `/termos-de-uso`, `/contato`. A página de concurso recebe CTA "Conferir este concurso" → `/{loteria}/conferir?concurso={n}` (o número do concurso é público; query permitida só nesse caso — D3).

**Isolamento entre root layouts (D21):** cruzar `(informativo)` ↔ `(ferramentas)` é sempre navegação de documento completa. Regras: (a) todo link entre classes (CTA do concurso, item "Conferir" dos menus, voltar/rodapé) é `<a href>` simples — nunca `next/link`, `router.push` ou prefetch, com regra de lint que proíbe `next/link`/`router` apontando para `/conferir`; (b) redirects para o conferidor são HTTP 307/308 no servidor (`next.config` redirects), nunca no cliente; (c) respostas de ferramentas com `Cache-Control: no-store` e estado da aposta limpo em `pagehide` (bfcache nunca restaura aposta).

## 3. Design tokens (Tailwind v4 — D7)

- **Tailwind v4** com tokens como CSS variables em `styles/tokens.css` via `@theme` (sem `tailwind.config.ts` v3), para que a UI e `module.theme` (registry do docs/02 §4.2) compartilhem os mesmos nomes.
- Conjunto mínimo:
  - **Cor:** `--color-bg`, `--color-surface`, `--color-text`, `--color-muted`, `--color-success/warn/danger`, + `--color-{loteria}` (paleta por modalidade do docs/02 §4.2, ex.: Emerald `#059669` Mega-Sena) — valores já definidos pelo adm-design.
  - **Tipografia:** escala fixa (`text-sm → text-4xl`), tabular-nums para dezenas/valores.
  - **Espaçamento/raio/sombra:** escala padrão do Tailwind; raio 8–16px; sombras discretas.
  - **Motion:** `prefers-reduced-motion` desativa transições.
- Tema escuro opcional via `@media (prefers-color-scheme)` (não bloqueia o lançamento).

## 4. SEO técnico

- **Metadata API:** `layout.tsx` define `metadataBase`, template de title (`"%s | Loterias CAIXA — Resultados e Conferência"`), description padrão; páginas de concurso usam `generateMetadata()` (título "Mega-Sena concurso 2950 — números sorteados", description com dezenas e data). Fonte: https://nextjs.org/docs/app/api-reference/functions/generate-metadata
- **Canônicas:** `alternates.canonical` em todas as rotas (ex.: `/mega-sena/concurso/2950`); redirect único de www/apex em nível de Coolify/Nginx.
- **Sitemap/robots:** `app/sitemap.ts` gerado da lista de concursos (com `lastModified` da data do sorteio) **incluindo `/{loteria}/conferir`**; `app/robots.ts` não bloqueia o conferidor — **indexar `/[loteria]/conferir` (D2)**, pois "conferir mega-sena" é intenção de busca forte e o conteúdo SSR (instruções + último resultado) não contém apostas. Fonte: https://nextjs.org/docs/app/api-reference/file-conventions/metadata/sitemap
- **JSON-LD (conservador):** `WebPage` + `BreadcrumbList` nas páginas de concurso; `WebSite` na home. Evitar `NewsArticle`/`Article` reivindicando autoria de resultados. *Nenhum tipo específico de "loteria" existe no schema.org — não aplicar rich snippets não suportados; validar no Rich Results Test antes de publicar.*
- **OG/Twitter:** `opengraph-image` estático por modalidade (evita geração dinâmica por concurso no MVP).
- **Dados:** os números sempre no HTML renderizado no servidor (SSG), nunca carregados via JS após hidratação.

## 5. Performance / Core Web Vitals

Metas: LCP < 2,5 s · INP < 200 ms · CLS < 0,1 (https://web.dev/articles/vitals).

- **Renderização (D24):** revalidação **por tempo** — a ingestão é CLI dentro do container (D22) e não invalida o cache do servidor Next, portanto não há `revalidateTag` nem endpoint de revalidação. Valores: `revalidate = 120` s (home, `/[loteria]` e histórico p. 1), `600` s (páginas de concurso, cobre `parcial → completo`) e `3600` s (restante). `generateStaticParams` para os ~50 concursos mais recentes, demais sob demanda (`dynamicParams = true`). Regenerar só lê JSON local, custo desprezível; concurso novo aparece em ~2 min.
- **JS:** bundle mínimo — páginas de resultado são estáticas; apenas `/{loteria}/conferir` e widgets carregam JS de interação (rota dinâmica com CSP nonce, D4).
- **Anúncios e terceiros por rota (D3/D4):** AdSense apenas nas páginas informativas (home, hub, concurso, histórico); em `/{loteria}/conferir` nenhum script de terceiro. AdSense começa desativado e entra em ciclo próprio (C5+), com CSP em `Report-Only` antes de liberar.
- **Fontes:** `next/font` com fonte self-hosted (ex.: Inter ou Source Sans 3), fallback `font-display: swap` automático, zero requisições a terceiros. Fonte: https://nextjs.org/docs/app/api-reference/components/font
- **Imagens:** quase nenhuma no MVP; se houver, `next/image` com width/height. Dezenas são texto (ótimo para LCP/SEO).
- **CLS dos anúncios (AdSense):**
  - Componente `AdSlot` reserva **espaço fixo via CSS** (min-height por breakpoint, ex. 90–280 px) antes do script carregar; o conteúdo nunca é empurrado. Prática oficial: https://developers.google.com/publisher-tag/guides/minimize-layout-shift
  - Script AdSense via `next/script` `afterInteractive` (ou `lazyOnload` para slots below-the-fold), carregado apenas quando `NEXT_PUBLIC_ADSENSE_CLIENT` existir.
  - Sem "Auto Ads" na área de conteúdo no MVP; slots manuais discretos e **nomeados conforme docs/02**: topo da home, rodapé das páginas de concurso, lateral no desktop e `ad-infeed-historico` intercalado na listagem do histórico (a cada 10 concursos; o antigo `ad-infeed-results` foi eliminado pelo adm-design). Nenhum slot no conferidor.
  - Placeholder neutro ("espaço do anúncio") enquanto não houver preenchimento — evita salto no no-fill.

## 6. Acessibilidade (WCAG 2.1/2.2 AA)

- **Teclado:** skip-link "pular para o conteúdo"; ordem de tabulação lógica; todos os controles nativos (`button`, `a`, `select`); foco visível (outline com 2px + offset, token dedicado).
- **ARIA onde interativo:**
  - Dezenas selecionáveis no conferidor: botões com `aria-pressed`.
  - Resultado da conferência: região `aria-live="polite"` anuncia "Você acertou X dezenas…".
  - Tabela de premiação: `<table>` com `<th scope>`; ganhadores/munícipios em lista.
  - "Resultado do concurso": `aria-live` não necessário (conteúdo estático no HTML).
- **Contraste:** tokens auditados ≥ 4,5:1 texto / 3:1 grande (verificação com WebAIM Contrast Checker no momento do design; fase de testes repete com axe).
- **Touch:** alvos ≥ 44×44 px (WCAG 2.5.8/AAA e BoE; adotar 44px como piso pragmático) — relevante na grade de dezenas.
- **Conteúdo:** datas e valores em pt-BR (`Intl`), dezenas sempre duas casas; mensagens de erro associadas via `aria-describedby`.
- Referência geral: https://www.w3.org/WAI/WCAG22/quickref/

## 7. Testes de UI

- **Playwright (E2E):** fluxos "ver último concurso da Mega-Sena", "abrir concurso antigo via histórico", "CTA do concurso → conferidor via navegação de documento completa (asserta que não houve transição cliente)", "conferir aposta (com/sem prêmio)"; roda em CI (GitHub Actions do repo) e local. Fonte: https://playwright.dev/
- **axe:** `@axe-core/playwright` nas rotas-chave (home, `/{loteria}`, `/{loteria}/concurso/{n}`, `/{loteria}/conferir`) — zero violações "critical/serious" no gate. Fonte: https://playwright.dev/docs/accessibility-testing
- **Teste de privacidade de rede (conferidor):** Playwright intercepta rede em `/{loteria}/conferir` e falha o build se existir requisição a host externo (ou `POST`/`beacon`) durante o fluxo de conferência; único permitido: `GET /api/resultados/...`.
- **Teclado/leitor de tela:** roteiro manual (navegação por teclado no conferidor, NVDA no resultado) documentado em checklist de release.
- **Lint A11y:** `eslint-plugin-jsx-a11y` + `eslint-plugin-tailwindcss` no projeto; regra de lint adicional (D21) proibindo `next/link`/`router` apontando para `/conferir` e proibindo `(ferramentas)/**` e `components/conferidor/**` de importar `components/ads/**`, analytics ou `next/script` externo.
- Front testa só UI/integração de rotas; regras de conferência são da camada de lógica (op-logica) — os E2E validam o comportamento observável, não reimplementam as regras.

## 8. Conferidor 100% no cliente

- Rota `/{loteria}/conferir` (D1/D21): renderização **dinâmica** com CSP estrita e nonce (D4/D21), root layout `(ferramentas)`, shell SSR + `<Conferidor/>` client, `Cache-Control: no-store`. O último concurso vem no payload SSR; para outro concurso o client faz `GET /api/resultados/{loteria}/{numero}` (dados públicos, rota somente-leitura com rate limit — D11). A `/conferir` global é página de seleção de modalidade dentro de `(ferramentas)`.
- Zero anúncios, CMP, telemetria ou script de terceiro na rota do conferidor (D3): o AdSlot/middleware não injeta nada em `/*/conferir`.
- A aposta fica **apenas em memória (estado React)**. Nenhuma aposta é enviada ao servidor: a única chamada de rede é o `GET` público de resultados; nenhum `POST`, `beacon`, analytics ou log de erro contendo dezenas. Sem `localStorage`/`sessionStorage` — a aposta desaparece ao recarregar (privacidade declarada na home).
- Validação e conferência usam as funções puras de `src/lotteries/{id}/rules.ts` (fonte de verdade: op-logica, D13–D15/D20); o conferidor **nunca calcula prêmio** a partir de percentuais: exibe faixas/quantidades e, para concurso completo, o `valorPremio` oficial do payload com aviso "o comprovante oficial é o bilhete/CAIXA"; concurso `parcial` sem valores (D9/D20).
- Estados: instrução inicial, erro de validação (mensagens acessíveis), resultado por jogo/agregado (faixas premiadas), estados da matriz do docs/02 §3.4.
- Depois do resultado: CTA "conferir outra aposta" (limpa estado) — nunca persiste.

## 9. Pontos pendentes de alinhamento

1. adm-design: composição final da home/cards e microinterações (paleta/tipografia já recebidas em docs/02 §4).
2. adm-eng: contrato final de `/api/resultados` (payload, rate limit). Revalidação é por tempo (D24) — não há disparo da ingestão.
3. Confirmação da versão estável do Next.js no scaffold (C0, D8) e da CSP com nonce das ferramentas (D21, validada com auditor-seg); escolha `not-found` por root layout vs. `global-not-found` no spike (D21).
4. Domínio final + `metadataBase`; JSON-LD do conferidor (`SoftwareApplication`/`WebApplication` do docs/02) a validar no Rich Results Test.

## 10. Fontes consultadas

- Next.js Metadata API: https://nextjs.org/docs/app/api-reference/functions/generate-metadata
- Sitemap/robots: https://nextjs.org/docs/app/api-reference/file-conventions/metadata/sitemap
- next/font: https://nextjs.org/docs/app/api-reference/components/font
- Tailwind v4 (@theme / tokens em CSS): https://tailwindcss.com/docs/theme
- Route Groups (múltiplos root layouts, D21): https://nextjs.org/docs/app/api-reference/file-conventions/route-groups
- CLS e anúncios (reservar espaço via CSS): https://developers.google.com/publisher-tag/guides/minimize-layout-shift e https://web.dev/articles/optimize-cls
- Core Web Vitals: https://web.dev/articles/vitals
- WCAG 2.2 quickref: https://www.w3.org/WAI/WCAG22/quickref/
- Playwright + axe: https://playwright.dev/docs/accessibility-testing
- Nota: pesquisa por web search foi dispensada pela coordenação; URLs acima são documentações oficiais conhecidas, não relidas nesta sessão — deltas de versão do Next.js (novo release em 2026) devem ser conferidos no momento da implementação.
