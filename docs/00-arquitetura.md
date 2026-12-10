# 00 — Arquitetura e Stack

> Portal de Resultados e Conferência de Loterias CAIXA
> Fase: **planejamento técnico** · Responsável: adm-eng · Status: rascunho v2 (2026-11-11), com a revisão de segurança do C0 ([docs/08](08-revisao-seguranca-ciclo0.md)) incorporada
> Documentos relacionados: [01 Fontes de dados](01-fontes-de-dados.md) e [07 Regras das modalidades](07-regras-modalidades.md) (op-logica), [02 UX/páginas/fluxos](02-ux-paginas-fluxos.md) (adm-design), [03 Plano do front-end](03-plano-frontend.md) (op-front), [04 Segurança e privacidade](04-seguranca-privacidade.md) (auditor-seg), [05 Roadmap/MVP](05-roadmap-mvp.md), [06 Estrutura do repositório](06-estrutura-repositorio.md).
> **Este documento é a fonte de verdade técnica. Em caso de divergência entre docs, valem as decisões da §11.**

## 1. Princípios que guiam as decisões

| # | Princípio | Consequência técnica |
|---|-----------|----------------------|
| P1 | **Privacidade por construção**: apostas nunca saem do navegador | Toda a conferência é uma função TypeScript pura executada no cliente. Nenhuma rota de API recebe apostas. Nada de apostas em `localStorage`, cookies, logs ou analytics no MVP. |
| P2 | **Só dados oficiais e rastreáveis** | Todo concurso gravado traz a origem (`source`, `fetchedAt`) e passa por validação de schema e de consistência. Fixtures de teste usam apenas concursos reais. A UI nunca mostra placeholders numéricos que pareçam resultado. |
| P3 | **Rápido e barato** | Páginas estáticas (SSG/ISR) servidas do cache. O servidor só fala com a CAIXA no job de ingestão, nunca a cada visita. Sem banco pago nem serviços pagos. |
| P4 | **Modular por modalidade** | Cada loteria é um módulo com o mesmo contrato (`LotteryModule`). Para adicionar uma modalidade basta criar a pasta e registrá-la, sem tocar nas páginas. |
| P5 | **SEO e acessibilidade como requisito** | HTML renderizado no servidor, metadata por página, sitemap, JSON-LD, WCAG 2.2 AA, Core Web Vitals no verde. |

## 2. Stack escolhida

| Camada | Escolha | Justificativa |
|--------|---------|---------------|
| Framework | **Next.js (App Router)**, última versão estável no momento do scaffold (≥ 15) | Atende ao pedido do projeto. SSG/ISR nativos, Server Components (menos JS no cliente), Metadata API, `sitemap.ts`, saída `standalone` para Docker. |
| Linguagem | **TypeScript `strict`** (+ `noUncheckedIndexedAccess`) | As regras de conferência são o núcleo de risco: tipagem forte reduz erros de índice e de faixa. |
| Estilo | **Tailwind CSS v4** | Pedido do projeto. CSS mínimo em produção e tokens de design compartilháveis com o adm-design (docs/02). |
| Runtime | **Node.js 22 LTS** (ou o LTS ativo no scaffold) | Versão LTS suportada pela imagem oficial `node:*-alpine`, multi-arch (arm64 no Oracle Ampere). |
| Validação de dados | **Zod** | Valida o payload da CAIXA na ingestão e as entradas do conferidor, e os tipos são inferidos do schema. |
| Persistência de resultados | **Arquivos JSON versionados por modalidade num volume Docker**, atrás de uma interface `DrawRepository` | O volume é pequeno (Mega-Sena tem cerca de 3,1 mil concursos, menos de 2 MB). Não precisa de servidor de banco, o backup é copiar uma pasta e o deploy fica simples. A interface permite migrar para SQLite (`node:sqlite`/`better-sqlite3`) se surgirem consultas pesadas, como estatísticas. |
| Testes unitários | **Vitest** (+ `fast-check` para testes de propriedade) | Rápido, nativo em TS/ESM. As regras de conferência exigem cobertura alta, com casos reais e propriedades combinatórias. |
| Testes E2E/a11y | **Playwright** + `@axe-core/playwright` | Fluxos críticos (ver resultado, conferir) e varredura de acessibilidade automatizada. |
| Performance | **Lighthouse CI** com orçamento | Garante os Core Web Vitals por ciclo (ver docs/05). |
| Lint/format | **ESLint** (config Next + `typescript-eslint`) e **Prettier**, com `tsc --noEmit` no CI | Padrão do ecossistema, sem custo. |
| CI | **GitHub Actions** (gratuito) se o repositório estiver no GitHub; senão, o mesmo pipeline como script `npm run ci` | Lint, typecheck, testes e build a cada PR. |
| Gerenciador de pacotes | **npm** (`package-lock.json` + `npm ci`) | Alinhado ao docs/04: ferramenta padrão, sem dependência extra, auditoria com `npm audit`. |
| Deploy | **Docker multi-stage + Coolify** na VPS Oracle (Always Free, Ampere A1 arm64) | Pedido do projeto. O Coolify cuida de build via Git, TLS (Let's Encrypt via proxy), volumes, variáveis e tarefas agendadas sem custo. |

Alternativas descartadas:
- **Banco gerenciado (Supabase/Neon/Postgres)**: desnecessário para dados append-only tão pequenos, e acrescenta dependência externa ou custo.
- **`output: 'export'` (site 100% estático)**: perde ISR e revalidação sob demanda. Cada novo concurso exigiria rebuild e redeploy.
- **Buscar a API da CAIXA direto no navegador**: a API responde `Access-Control-Allow-Origin: *`, mas fica atrás de proteção anti-bot (ShieldSquare/Azion, vista nos headers em 2026-11-11). Isso deixaria o site frágil, lento e dependente da CAIXA a cada visita, e acabaria com o SEO.

## 3. Visão geral

```
                ┌──────────────── VPS Oracle (Coolify) ────────────────┐
  CAIXA API ◄───┤ Ingestão (job agendado)                              │
 (servicebus2)  │   fetch → Zod → validação de consistência → adapter │
  + fallback    │   → DrawRepository (JSON em volume /app/data)        │
  (docs/01)     │   (CLI agendada no container; sem endpoint, D22)     │
                │                                      ▼ (ISR por tempo, D24)
                │ Next.js (standalone)  ── páginas ISR (cache) ────────┼──► Navegador
                │   root layout (informativo) │ root layout (ferramentas)│     │
                │   /mega-sena, /concurso/[n] │ /…/conferir  (D21)       │     │
                │   /api/resultados/[mod]/[n].json (somente leitura)   │     │ conferência
                └──────────────────────────────────────────────────────┘     │ 100% local
                                                                             ▼
                                                          lotteries/<mod>/rules.ts (puro)
```

### 3.1 Fluxo de dados (resultados)
1. **Ingestão**: **somente** por CLI local. Uma tarefa agendada do Coolify executa `node scripts/ingest.mjs --mod=megasena` dentro do container. **Não existe endpoint HTTP de ingestão nem de revalidação** (D22). O job:
   - lê `nextDrawDate` do último concurso salvo e só consulta a CAIXA na janela daquele dia (≥ 20h, ou ≥ 11h aos domingos), ou se houver concurso `parcial`. **Não há calendário fixo hardcoded**: os sorteios recentes da Mega-Sena caíram em qua 04/11, sex 06/11, dom 08/11 e ter 10/11/2026, com o próximo em qui 12/11 (verificado via API). Isso diverge da tabela fixa do docs/01 §5;
   - só acessa os hosts fixos em código (D11, M1 do docs/08): HTTPS, sem seguir redirect, com timeout, limite de bytes e concorrência 1 por modalidade. Busca o último concurso (`GET https://servicebus2.caixa.gov.br/portaldeloterias/api/megasena`). Se `numero` for maior que o último salvo, busca os concursos que faltam (`.../megasena/{n}`) com espaçamento educado (≥ 1 s entre requisições). HTTP 500 é tratado como "concurso indisponível", não como erro fatal (docs/01 §1);
   - valida com Zod e aplica as regras de consistência: número de dezenas correto, faixa 1–60, sem repetição, `numero` sequencial, data plausível, faixas de rateio coerentes;
   - converte o payload CAIXA para o modelo de domínio (`Draw`) pelo `adapter` da modalidade;
   - adquire o **lock da modalidade** (um escritor por vez), grava de forma atômica (arquivo temporário + `rename` no mesmo filesystem), registra `source`, `fetchedAt` e o **checksum SHA-256** do snapshot no `meta.json` (manifesto), e libera o lock (D23);
   - não chama `revalidateTag`, porque um processo CLI fora do servidor Next não consegue invalidar o cache dele. As páginas pegam o dado novo pela revalidação por tempo (D24).
2. **Concurso com rateio pendente**: logo após o sorteio, a CAIXA pode publicar as dezenas antes do rateio. O concurso é salvo com `status: 'parcial'` e reprocessado até ficar `completo`. A UI indica "rateio em apuração".
3. **Fallback** (ordem do docs/01 §4): `servicebus2` → `servicebus3` (mesma API oficial) → `loteriascaixa-api.herokuapp.com` (MIT) → `api.guidi.dev.br`. Dado de fallback passa pelo mesmo schema e pelas mesmas regras de consistência e é gravado com `source.kind='fallback-comunitario'` e `verifiedOfficial=false`. A UI mostra "Fonte: espelho comunitário, confirmação oficial pendente". Uma **reconciliação** posterior consulta a CAIXA: se bater, marca `verifiedOfficial=true`. Se divergir, prevalece o oficial e um alerta é emitido. Se todas as fontes falharem, o site serve o último dado válido explicitamente datado (D10). Nunca grava dado não validado.
4. **Carga inicial do histórico**: **na Fase 02, pela API oficial a ~1 req/5 s (D30)**. O texto a seguir descreve a otimização futura via **XLSX oficial**, com limites de parsing (M4 do docs/08): resposta ≤ 5 MB, descompactado ≤ 50 MB, ≤ 10 mil linhas, parsing ≤ 30 s, parser mantido e sem recursos externos/macros. O SHA-256 do download é guardado, e um arquivo inválido é rejeitado **antes** de substituir o snapshot. Origem: (`servicebus3…/resultados/download?modalidade=Mega-Sena`, ~230 KB, uma requisição só, em vez de cerca de 3 mil chamadas). Campos de detalhe que o XLSX não tiver (cidades ganhadoras, local) são completados aos poucos pela API (≤ 1 req/5 s), priorizando os concursos recentes. O backfill é validado por amostragem contra a API (critério de aceite do C1).

### 3.2 Renderização e cache

| Rota | Estratégia | Revalidação |
|------|------------|-------------|
| `/` (últimos resultados de todas as modalidades) | ISR, root layout **informativo** | `revalidate = 120` s (D24) |
| `/mega-sena` (último concurso) | ISR, informativo | `revalidate = 120` s |
| `/mega-sena/concurso/[numero]` | ISR, informativo; `generateStaticParams` para os ~50 mais recentes, demais sob demanda (`dynamicParams = true`) | `revalidate = 600` s (cobre `parcial → completo` e o 404 de concurso que ainda não existia) |
| `/mega-sena/historico` e `/mega-sena/historico/pagina/[n]` | ISR por página, informativo (paginação por path, canonical próprio) | página 1: 120 s; demais: 3600 s |
| `/mega-sena/conferir` e `/conferir` (seleção de modalidade) | Root layout **ferramentas** (D21). Renderização **dinâmica** com CSP estrita e nonce (D4/D21) + Client Component do conferidor; o último concurso já vem no payload SSR | — (`Cache-Control: no-store`) |
| `/api/resultados/megasena/[numero]` e `/latest` | Route Handler `GET` de leitura que serve o `Draw` em JSON ao conferidor | `Cache-Control: public, s-maxage`, imutável para `completo` |
| `/sitemap.xml`, `/robots.txt` | `sitemap.ts`/`robots.ts` | 3600 s |

- Cache de ISR no filesystem do container (instância única), suficiente para o volume esperado. Se escalar horizontalmente, avaliar `cacheHandler` compartilhado (ver guia de self-hosting do Next).
- **Cabeçalhos HTTP**: estáticos com hash recebem `immutable`. CSP e demais headers por **classe de rota** (informativo, ferramentas, API), ver D21 e docs/06 §1.1. HSTS e afins conforme docs/04.

### 3.3 Conferência (cliente)
- O conferidor vive em um **root layout próprio** (`(ferramentas)`) e só é alcançado por **navegação de documento completa** (D21). Assim nenhum script carregado em página informativa sobrevive dentro dele.
- O Client Component do conferidor importa **somente** `lotteries/<mod>/rules.ts`. O `Draw` do último concurso vem embutido no HTML (SSR). Se o usuário escolher outro concurso ou um intervalo, o cliente faz `GET /api/resultados/<mod>/<n>`. Essa requisição contém só modalidade e número de concurso, nunca dezenas apostadas. A aposta fica em estado React e é descartada ao sair da página. Nada vai para storage, URL, logs ou telemetria (contrato do docs/04 §2).
- **Individual**: 1 aposta com N dezenas (mínimo e máximo por modalidade em docs/07).
- **Múltipla**: várias apostas coladas como texto (uma por linha) ou importadas de `.txt/.csv` lido via `FileReader` local, sem upload. Limites: arquivo ≤ 1 MB e ≤ 5.000 linhas. O conteúdo é descartado da memória ao concluir ou sair (A2 do docs/08). O estado é limpo no `pagehide`, para não restaurar a aposta via bfcache. Pode ser conferida contra um concurso ou um intervalo de concursos (teimosinha).
- **Aposta com mais dezenas que o mínimo**: o prêmio é calculado combinatoriamente. Para a Mega-Sena, aposta com `n` dezenas e `k` acertos rende `C(k,6)·C(n−k,0)` senas, `C(k,5)·C(n−k,1)` quinas e `C(k,4)·C(n−k,2)` quadras. Isso vira função genérica em `lotteries/core/combinatorics.ts`.
- Valores de prêmio exibidos são os oficiais do rateio. Para apostas múltiplas a UI mostra "estimativa = nº de prêmios × valor da faixa" com aviso de que vale o comprovante oficial da CAIXA.
- Processamento em Web Worker só se a medição mostrar necessidade (por exemplo, milhares de apostas × intervalo grande).
- Compartilhar aposta via URL **não** será feito e **não está no backlog** (M7 do docs/08): o docs/04 §2 proíbe apostas em URL, inclusive no hash. Qualquer mecanismo de compartilhamento exige nova decisão de privacidade e revisão formal do auditor-seg.

## 4. Contrato comum das modalidades

Contrato **consolidado** pelo adm-eng a partir da proposta do op-logica (docs/07 §13) e do rascunho inicial. As diferenças estão justificadas na §11 (D13–D20), e a revisão do docs/07 está na §12. Cobre os casos especiais: Dupla Sena (2 sorteios), Timemania (time), Dia de Sorte (mês), Super Sete (colunas posicionais), +Milionária (trevos), Lotomania (0 acertos premia). Loteca e Federal usam variantes próprias (`kind`).

```ts
// src/lotteries/core/types.ts  (ilustrativo — não é código do projeto ainda)
export type LotteryId = 'megasena' | 'lotofacil' | 'quina' | 'lotomania' | 'duplasena'
  | 'timemania' | 'diadesorte' | 'supersete' | 'maismilionaria' | 'loteca' | 'federal';
// = slugs da API CAIXA (docs/01). Slug de URL separado: 'mega-sena', 'dupla-sena', 'mais-milionaria'…

export interface DrawResult {
  lottery: LotteryId;
  contest: number;
  drawDate: string;                 // ISO 8601 (dd/MM/aaaa convertido na ingestão)
  special: boolean;                 // indicadorConcursoEspecial / concursoEspecial
  numbers: number[];                // INTEIROS, ordem crescente (Lotomania "00" → 0)
  drawOrder?: number[];             // dezenasSorteadasOrdemSorteio
  secondNumbers?: number[];         // Dupla Sena
  columns?: number[];               // Super Sete: 7 dígitos, posição importa
  trevos?: number[];                // +Milionária
  extra?: { kind: 'team' | 'month'; id: number; label: string } | null; // id normalizado
  prizes: PrizeTier[];              // rateio oficial (vazio enquanto parcial)
  accumulated: boolean;
  nextEstimate?: number;
  nextDrawDate?: string;            // dataProximoConcurso → agenda de polling (§3.1)
  status: 'parcial' | 'completo';
  source: { kind: 'caixa-oficial' | 'fallback-comunitario' | 'xlsx-oficial';
            url: string; fetchedAt: string; verifiedOfficial: boolean };
}
export interface PrizeTier { tier: number; description: string; winners: number; prize: number; }

export interface Bet {                // vive só em memória no cliente
  numbers: number[];                  // Super Sete: usar `columns`
  columns?: number[][];               // Super Sete: 1–3 dígitos por coluna
  trevos?: number[];
  extra?: number;                     // id do time / mês (1–12)
}

export interface LotteryRules {
  id: LotteryId;
  universe: { min: number; max: number };
  pick: { min: number; max: number };            // Mega 6–20, Lotomania 50–50
  drawSize: number;                              // Mega 6
  extra?: { kind: 'team' | 'month' | 'trevos'; min: number; max: number; universe: { min: number; max: number } };
  prizeTiers: TierRule[];                        // ex.: {tier:1, hits:6} … Lotomania {hits:0}
  price: { value: number; validFrom: string; sourceUrl: string }; // preços mudam (Mega R$5→R$6)
  validate(bet: Bet): { valid: true } | { valid: false; errors: ValidationError[] };
  /** Analítico (combinatória fechada), sem expandir jogos. */
  check(bet: Bet, draw: DrawResult): CheckOutcome;
}
export interface TierRule { tier: number; hits: number; trevos?: number | 'any<2'; draw?: 1 | 2; extraOnly?: boolean; }
export interface CheckOutcome {
  games: number;                                  // C(n,k)·… jogos simples equivalentes
  hits: number;                                   // por sorteio; Dupla Sena: ver perDraw
  perDraw?: { draw: 1 | 2; hits: number }[];
  hitsTrevos?: number; hitExtra?: boolean;
  wins: { tier: number; count: number; unitPrize?: number }[]; // nº de prêmios por faixa
}
// utilitários: combinations(n,k); expandBet(bet, rules) → Bet[] (usado só como ORÁCULO de teste)

export interface LotteryModule {
  rules: LotteryRules;
  slug: string; name: string; enabled: boolean;
  schema: import('zod').ZodType;                  // payload oficial
  adapt(raw: unknown, source: DrawResult['source']): DrawResult;
  seo: { title: string; description: string };
  theme: { token: string };                       // token de cor do docs/02 §4.2
}
```

Mega-Sena, `check` analítico: com aposta de `n` dezenas e `k` acertos, `count(faixa h) = C(k,h)·C(n−k, 6−h)` para h ∈ {6,5,4}. Exemplo (T5 do docs/07): n=7, k=6 → 1 sena + 6 quinas.

As páginas usam `getLottery(slug)` do `registry.ts` e são genéricas (`app/[loteria]/...`). Para habilitar uma modalidade nova basta registrar o módulo e adicionar a flag `enabled`.

## 5. Qualidade e testes

| Nível | O quê | Ferramenta | Meta |
|-------|-------|------------|------|
| Unitário (regras) | `validate`, `check`, combinatória, adapters | Vitest + fast-check | ≥ 95% linhas/branches em `src/lotteries/**`; casos reais oficiais do docs/07 §14 (corrigidos na §12) |
| Contrato de dados | Payload CAIXA real salvo como fixture (com data/URL de coleta) → `adapt` → `Draw` | Vitest | Falha se o schema da CAIXA mudar |
| Integração | Ingestão com fetch mockado: novo concurso, parcial → completo, payload inválido rejeitado, fallback | Vitest | — |
| E2E | Home → resultado → concurso → conferir individual/múltipla | Playwright (mobile e desktop) | Fluxos críticos verdes |
| Acessibilidade | Axe em todas as rotas | `@axe-core/playwright` | 0 violações *serious/critical* |
| Performance/SEO | Lighthouse CI | `lhci` | Perf ≥ 90 mobile, SEO = 100, A11y ≥ 95; LCP < 2,5 s, CLS < 0,1, INP < 200 ms |
| Privacidade | **Teste sentinela** (docs/08 A2): acesso direto **e** vindo de página informativa; aposta individual, lote, CSV e erro; observa rede (todos os destinos, incluindo beacon e relatórios CSP), navegações/URL, console, storage, cookies, IndexedDB, cache/SW e logs de app/proxy | Playwright + inspeção de logs | Obrigatório (gate C3, C4, C5 e antes de ativar anúncios) |
| Isolamento | Entrar em `/*/conferir` por CTA, menu, `/conferir` e voltar/avançar sempre gera **documento novo** (marcador `window` definido na página informativa ausente no conferidor), sem request a terceiros, com CSP com nonce na resposta final | Playwright | Gate C0 (spike) e C3/C5 |

## 6. SEO e monetização (diretrizes)
- Metadata por rota (`generateMetadata`), canonical, Open Graph, `sitemap.ts` com todos os concursos, `robots.ts`, JSON-LD (`WebSite`, `BreadcrumbList`; avaliar `Dataset`/`Event`). URLs em português e estáveis: `/mega-sena/concurso/3084`.
- AdSense (fase final): slots com altura reservada para não gerar CLS e carregamento `afterInteractive`/lazy. **Somente em páginas informativas**: nenhuma tag de terceiro (anúncio, CMP, analytics) nas rotas `/*/conferir` (docs/04 §1–2). Consentimento (LGPD/CMP) e CSP de anúncios conforme docs/04 §3–4.

## 7. Observabilidade (gratuita)
- `GET /api/health` mostra o status do app, a idade do último concurso por modalidade e a **integridade do snapshot** (checksum ok). Fica degradado se a ingestão estiver atrasada além do esperado e é usado no healthcheck do Docker/Coolify.
- Logs estruturados (JSON) da ingestão. Notificações do Coolify (e-mail/Discord/Telegram) para falha de deploy e de tarefa agendada.
- Analytics: só depois, e cookieless/agregado (por exemplo, Plausible/Umami self-hosted), conforme docs/04. Nunca eventos com conteúdo de apostas.

## 8. Riscos técnicos

| Risco | Prob. | Impacto | Mitigação |
|-------|-------|---------|-----------|
| Bloqueio anti-bot da CAIXA ao IP da VPS (não verificado da VPS; testar no C0) | Média | Alto | Fallback (docs/01), backoff, User-Agent genérico, baixa frequência, alerta; o site continua com o último dado válido |
| Mudança no formato do JSON da CAIXA | Média | Alto | Schema Zod estrito, teste de contrato, rejeita sem gravar e alerta |
| Fallback comunitário sumir (Heroku de 1 mantenedor) ou bloquear IP não-BR (guidi) | Média | Médio | Duas fontes alternativas, XLSX oficial como terceira via, e o site continua servindo o último dado válido |
| Erro na regra de conferência (ex.: aposta com 15 dezenas) | Baixa | Muito alto (credibilidade) | Testes com casos oficiais e de propriedade; revisão do adm-eng; aviso legal "confira no canal oficial" |
| Script de terceiro lendo apostas no DOM | Média se houver anúncios | Muito alto (promessa de privacidade) | Zero terceiros em `/*/conferir` + CSP estrita (§11 D3/D4) |
| ARM64 (Ampere) e dependências nativas | Baixa | Médio | Evitar deps nativas no MVP (JSON em vez de `better-sqlite3`); imagem `node:alpine` multi-arch |
| Perda do volume de dados | Baixa | Médio | Backup periódico da pasta `data/` (tarefa Coolify), além de rebackfill possível a partir da CAIXA |

## 9. Fontes consultadas (2026-11-11)
- API CAIXA (verificada via `curl`): `https://servicebus2.caixa.gov.br/portaldeloterias/api/megasena`. Retornou 200, JSON, `Access-Control-Allow-Origin: *` e headers `ShieldSquare-Response`/`X-Azion-*` (anti-bot/CDN). Concurso 3084 de 10/11/2026 com campos `numero`, `dataApuracao`, `listaDezenas`, `dezenasSorteadasOrdemSorteio`, `listaRateioPremio`, `acumulado`, `valorEstimadoProximoConcurso`, `listaDezenasSegundoSorteio`, `nomeTimeCoracaoMesSorte` etc. Detalhamento em docs/01.
- Next.js ISR: https://nextjs.org/docs/app/guides/incremental-static-regeneration
- Next.js Route Groups (múltiplos root layouts e recarga completa ao cruzá-los): https://nextjs.org/docs/app/api-reference/file-conventions/route-groups
- Next.js Linking and Navigating (`<Link>` faz transição cliente): https://nextjs.org/docs/app/getting-started/linking-and-navigating
- Next.js CSP com nonce: https://nextjs.org/docs/app/guides/content-security-policy
- OWASP SSRF: https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html
- Next.js self-hosting: https://nextjs.org/docs/app/guides/self-hosting
- Next.js `output: 'standalone'`: https://nextjs.org/docs/app/api-reference/config/next-config-js/output
- Next.js sitemap: https://nextjs.org/docs/app/api-reference/file-conventions/metadata/sitemap
- Coolify Dockerfile build pack: https://coolify.io/docs/applications/build-packs/dockerfile
- Coolify volumes persistentes: https://coolify.io/docs/knowledge-base/persistent-storage
- Coolify agendamentos (cron): https://coolify.io/docs/knowledge-base/cron-syntax
- Oracle Cloud Free Tier: https://www.oracle.com/cloud/free/
- Node.js releases/LTS: https://nodejs.org/en/about/previous-releases
- Core Web Vitals: https://web.dev/articles/vitals
- Vitest: https://vitest.dev/ · Playwright a11y: https://playwright.dev/docs/accessibility-testing
- Políticas AdSense (posicionamento de anúncios): https://support.google.com/adsense/answer/9183549

## 10. Pendências de integração
- [x] docs/01 e docs/07 (op-logica): revisados pelo adm-eng em 2026-11-11, aprovados com ressalvas (ver §12).
- [x] docs/02 (adm-design): integrado (rotas, componentes, tokens), ver §11.
- [x] docs/03 (op-front): integrado (estrutura de UI, SEO, testes), ver §11.
- [x] docs/04 (auditor-seg): integrado (contrato de privacidade, CSP por rota, SSRF, hardening), ver §11.
- [x] docs/08 (auditor-seg, revisão formal do C0, GO condicionado): A1 → D21, M3 → D22, M2 → D23, M1 → D11, A2/M4/M5/M6/B5/B6 → critérios no docs/05 e requisitos no docs/06, M7 → removido do backlog. Os bloqueios de scaffold (A1) e de API (M3) estão **resolvidos no plano**.
- [ ] docs/02 (adm-design): ajustes da B2 listados na §13.
- [ ] docs/01, 03 e 07: correções pendentes (B1, B3, B4 do docs/08; §12 deste doc).
- [ ] docs/13 (auditor-seg, auditoria breve de 2026-11-12, 0 crítico / 2 altos / 3 médios / 2 baixos): ALTO-1 (`readExisting` fail-closed: vazio só se ambos os arquivos dão ENOENT), ALTO-2 (lock por lease com token de posse e renovação; não tomar por idade sem dono comprovadamente morto), MEDIO-1 (`http.ts`: classificação por CIDR, inclusive IPv6 mapeado em hex) e MEDIO-3 (`tryFsync` best-effort só no Windows) com o op-logica; MEDIO-2 (E2E de privacidade com aposta sentinela em `/conferir` e `/[loteria]/conferir`, inclusive após navegação) com o op-front. Depois das correções, o auditor-seg reavalia os altos e médios.
- [x] docs/13 BAIXO-1: actions do CI fixadas por SHA verificado (`checkout` e `setup-node` v4.4.0), em 2026-11-12.
- [ ] docs/13 BAIXO-2, **bloqueante para ligar AdSense/CMP**: antes de qualquer script de anúncio ou consentimento, revisar a CSP aplicada na classe informativa (`src/lib/security/headers.ts`, hoje com `unsafe-inline` em script e style) e a serialização de JSON-LD (escapar `<`, `>`, `&`, U+2028 e U+2029; nunca interpolar dado externo em script inline sem isso). Nenhuma exceção da classe informativa passa para a classe ferramentas (D21). Responsáveis: adm-eng e auditor-seg.

## 11. Decisões de consolidação (resolvem divergências entre docs)

| # | Tema | Divergência | Decisão do adm-eng |
|---|------|-------------|--------------------|
| D1 | Rotas | 02: `/mega-sena/historico`, `/mega-sena/conferir`; 03: `/{loteria}/{concurso}` e `/conferir` global | Vale o **docs/02**: `/[loteria]`, `/[loteria]/concurso/[numero]`, `/[loteria]/historico[/pagina/n]`, `/[loteria]/conferir`. `/conferir` global apenas redireciona ou seleciona a modalidade. Institucionais: `/sobre`, `/politica-de-privacidade`, `/termos-de-uso`, `/contato`. |
| D2 | Indexar conferidor | 03 propõe bloquear `/conferir` no robots | **Indexar** `/[loteria]/conferir`: "conferir mega-sena" é intenção de busca forte. O conteúdo SSR (instruções + último resultado) não contém apostas. |
| D3 | Anúncios e terceiros no conferidor | 02 tem wireframe concurso + conferidor na mesma página | Vale o **docs/04**: zero scripts de terceiros em `/*/conferir`. A página de concurso mostra um CTA "Conferir este concurso" → `/[loteria]/conferir?concurso=N` (o número do concurso é público, não é aposta). |
| D4 | CSP × ISR | Nonce exige render dinâmico (04 §4) | **Detalhada em D21.** Ferramentas: dinâmico, CSP **enforced** com nonce desde o C0. Informativo: ISR com CSP base enforced sem nonce; hosts de AdSense/CMP só em `Report-Only` até o gate de anúncios. |
| D5 | Pacotes | 00 usava pnpm; 04 exige `npm ci` | **npm**. |
| D6 | Pasta do registry | 03: `lib/loterias/registry.ts`; 00/06: `lotteries/core/registry.ts` | **`src/lotteries/`** (domínio puro, testável, sem React). Metadados visuais (cor/token) ficam em `module.theme` referenciando os tokens do docs/02. |
| D7 | Tailwind | 02 exemplifica `tailwind.config.ts` (v3) | **Tailwind v4** com tokens em CSS variables (`@theme`), como o 03. As cores do docs/02 §4.2 são mantidas. |
| D8 | Versão do Next | 02 cita 14/15 | Última estável no scaffold (≥ 15), confirmada no C0. |
| D9 | Valores no conferidor | 03 evita prometer valores | Mostra faixas e quantidade de prêmios. O valor só aparece como "rateio oficial da faixa" do concurso já completo, com aviso "o comprovante oficial é o bilhete/CAIXA". Concurso `parcial`: sem valores. |
| D10 | Dado desatualizado | 04 §5 | Se a ingestão falhar, mostrar o último concurso **explicitamente datado** e um aviso "atualização pendente". Nunca exibir como atual além do horário esperado. |
| D11 | SSRF/proxy | 04 §5, 08 M1 | Não há proxy público para a CAIXA. Só o job de ingestão acessa hosts **fixos em código** (constantes, não variáveis de ambiente). Regras: HTTPS, porta 443, caminhos fixos, `redirect: 'error'`, timeout de 10 s, ≤ 1 MB por JSON e ≤ 5 MB por XLSX, concorrência 1, recusa de IP resolvido privado/loopback/link-local/metadata. Mantém backoff e baixa frequência, sem contornar o anti-bot. `/api/resultados` lê do repositório local, aceita apenas `loteria` da allowlist e `numero` inteiro em faixa, e tem rate limit no proxy (middleware Traefik do Coolify). |
| D12 | Container | 04 §6 | Usuário não-root, rootfs somente leitura com volume em `/app/data` e tmpfs/volume em `/app/.next/cache` (necessário para ISR), sem socket Docker, limites de CPU/memória. |
| D13 | Representação de dezenas | 07 usa `string[]` ("06") | Domínio usa **inteiros**. O adapter converte e a formatação com 2 dígitos fica só na UI. Evita bugs "6" ≠ "06" e Lotomania "00". |
| D14 | Conferência de aposta múltipla | 07: `expandBet` + `CheckOutcome[]` por jogo | **Cálculo analítico** (`C(k,h)·C(n−k,g−h)`, com **g = tamanho do jogo simples = `rules.pick.min`**, não o tamanho do sorteio; para Mega, Quina, Lotofácil, Dupla Sena, Dia de Sorte e +Milionária g = drawSize, mas na Lotomania (50 vs 20) e na Timemania (10 vs 7) g ≠ drawSize; +Milionária multiplica ainda o fator dos trevos `C(kt,ht)·C(t−kt,2−ht)`; Super Sete usa produto por coluna): uma aposta de 20 dezenas vira 38.760 jogos, e expandir × lote × intervalo seria caro. `expandBet` fica como **oráculo** nos testes de propriedade (os dois métodos precisam dar o mesmo resultado). |
| D15 | Extras (time/mês) | 07 compara strings normalizadas | Normalizar para **id numérico** na ingestão (mês 1–12; time = id da lista oficial, pendente para o ciclo da Timemania). |
| D16 | Armazenamento do snapshot | 01 §4 sugere arquivo por concurso + commit no repo/bucket | Um `draws.json` + `meta.json` por modalidade **no volume**. O servidor **não** faz commit em git, porque isso exigiria credencial de escrita na VPS (risco, docs/04 §6). O backup do volume cobre a durabilidade e o XLSX oficial permite refazer tudo. |
| D17 | Agenda de polling | 01 §5 traz calendário fixo | Usar `dataProximoConcurso` da própria API (ver §3.1). A tabela do docs/01 fica como referência. |
| D18 | Revalidação da página do último concurso | 01 §4: `revalidate` 10–15 min | **Substituída por D24** (revalidação por tempo, 120 s). |
| D19 | Loteria Federal | 07 inclui; 00 não incluía | Incluída em `LotteryId`, com `kind` próprio. **Backlog pós-C6**: só exibição de resultados primeiro; conferência por proximidade depois. |
| D20 | Valores de prêmio e percentuais de rateio | 07 lista percentuais, alguns pendentes | O conferidor **nunca calcula** prêmio a partir de percentuais. Usa apenas `valorPremio` oficial do payload (D9). Os percentuais servem só como texto informativo, com fonte e data. |
| D21 | **Isolamento do conferidor (A1 do docs/08, bloqueava o scaffold)** | 02 propunha route groups; 03/06 tinham `app/layout.tsx` único | **Dois root layouts distintos e nenhum `app/layout.tsx` comum**: `app/(informativo)/layout.tsx` (home, modalidade, concurso, histórico, institucionais; único lugar onde AdSlot/AdSense/CMP podem existir) e `app/(ferramentas)/layout.tsx` (`/conferir` e `/[loteria]/conferir`; zero terceiros). Cada um renderiza seu próprio `<html>/<body>`. Cruzar entre eles é **sempre navegação de documento completa**: (a) Next faz recarga completa ao trocar de root layout; (b) por redundância, todo link entre classes (CTA "Conferir este concurso", item "Conferir" dos menus, links de volta e rodapé) é `<a href>` simples, nunca `next/link`, `router.push` ou prefetch, com regra de lint que proíbe `next/link`/`router` apontando para `/conferir`; (c) `/conferir` global é página de seleção dentro de `(ferramentas)`. Qualquer redirect para o conferidor é HTTP 307/308 no servidor (`next.config` redirects), nunca no cliente; (d) voltar/avançar: respostas de ferramentas com `Cache-Control: no-store` e estado da aposta limpo em `pagehide`, de modo que entrar ou voltar ao conferidor carrega documento novo e vazio. Componentes visuais (Header/Footer) podem ser compartilhados por import, desde que **não** contenham script de terceiro. Regra de lint impede `(ferramentas)/**` e `components/conferidor/**` de importar `components/ads/**`, analytics ou `next/script` com `src` externo. `not-found`: um por root layout (ou `global-not-found`, conforme a versão do Next), validado no spike. **CSP por classe de rota** (via `middleware.ts`): **ferramentas**, enforced desde o C0: `default-src 'self'; script-src 'self' 'nonce-{n}' 'strict-dynamic'; style-src 'self' 'nonce-{n}'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'; frame-ancestors 'none'; worker-src 'self'`, sem `report-uri` externo e sem `'report-sample'`, mais `Referrer-Policy: no-referrer`, `Cache-Control: no-store` e `Permissions-Policy` restrita. **Informativo**: ISR, CSP base enforced sem nonce (`script-src 'self' 'unsafe-inline'` para os scripts inline de hidratação do Next; é risco aceito porque não há apostas nessas páginas, os dados são validados e o React escapa a saída), mais política estendida com hosts AdSense/CMP **somente em `Report-Only`** até o gate de anúncios (M6). **API**: `default-src 'none'; frame-ancestors 'none'`. Um **spike no C0** prova que os dois root layouts com `[loteria]` em ambos os grupos compilam e que o teste de isolamento da §5 passa. Se falhar, o fallback é mover o conferidor para um prefixo próprio (`/ferramentas/[loteria]/conferir`) com redirect 308, e a decisão volta ao manager. |
| D22 | **Ingestão só por CLI (M3 do docs/08, bloqueava API)** | 00/06 previam `POST /api/internal/ingest` opcional | Ingestão **exclusivamente** por `node scripts/ingest.mjs` executado pela Scheduled Task do Coolify dentro do container. **Não existe** `/api/internal/*` no C0/C1, nem endpoint de revalidação. Somem também as variáveis `INGEST_TOKEN` e `REVALIDATE_SECRET`. Reintroduzir endpoint exige nova decisão registrada aqui e revisão do auditor-seg (segredo só no servidor, comparação em tempo constante, rate limit, origem restrita, logs redigidos, sem modalidade/URL arbitrária). |
| D23 | **Integridade do snapshot (M2 do docs/08)** | Só havia gravação atômica | Um escritor por modalidade (lockfile exclusivo `O_EXCL` com expiração por PID/tempo). Escrita em arquivo temporário + `rename` no mesmo filesystem. Volume com dono `node` e permissões `0750` (diretórios) e `0640` (arquivos). `meta.json` como manifesto com `sha256`, `count`, `lastNumber`, `source`, `fetchedAt` e versão do schema. **Validação também na leitura** (checksum, schema e consistência). Se houver divergência, **falha fechada**: não publica dado suspeito, mantém o último snapshot íntegro em memória se houver, healthcheck fica degradado, alerta, e a recuperação é por backup ou novo backfill do XLSX oficial. Backup externo **criptografado** com retenção de 14 dias e restore testado no C1 e no C5. |
| D24 | **Revalidação por tempo (consequência de D22)** | D18 previa `revalidateTag` disparado pela ingestão | Sem endpoint, a CLI não consegue invalidar o cache do servidor Next. Fica: `revalidate` de 120 s para home, `/[loteria]` e histórico p.1; 600 s para concursos; 3600 s para o resto. Regenerar só lê JSON local, então o custo é desprezível. Efeito: um concurso novo aparece em até ~2 min após a ingestão. O critério do C2 foi ajustado. |
| D25 | **Auditoria de dependências: override do `basic-ftp` (B6 do docs/08)** | O `npm audit --audit-level=high` falhava com 9 altas, todas de uma única causa: `@lhci/cli` 0.16.1 → `proxy-agent` → `pac-proxy-agent` → `get-uri` 8.0.1 → `basic-ftp` 5.3.1 (GHSA-c475-qrg2-pj4r, DoS quadrático no parser de listagem FTP; corrigido no 6.2.1, sem correção na linha 5.x). A cadeia `lighthouse`/`puppeteer-core` aparecia só por herdar o mesmo `proxy-agent`. | **`overrides: { "basic-ftp": "6.2.6" }` no package.json.** Descartados: `npm audit fix --force`, que rebaixaria o lhci para 0.13; trocar o `@lhci/cli`, porque o gate de Lighthouse do aceite do C0 depende dele; e deixar o audit de dev só como relatório, porque enfraquece o B6 quando existe correção. Compatibilidade verificada: o `get-uri` usa só `Client.access/lastMod/list/downloadTo/close`, todos presentes no 6.2.6 (`Client.d.ts`). O módulo carrega, e o `lhci autorun` local rodou nas 3 URLs com as asserções aprovadas. Política de CI mantida e **bloqueante**: `npm audit --audit-level=high` (tudo) e `npm audit --omit=dev --audit-level=moderate` (produção). Exceção documentada: 8 moderadas de `minimatch` via `typescript-eslint`/`eslint-config-next`, só no lint (dev, fora da imagem), sem correção compatível. Revisar o override a cada atualização do `@lhci/cli`/`get-uri` e **removê-lo** quando a cadeia aceitar `basic-ftp` ≥ 6.2.1 nativamente. **Atualização de 2026-11-17 (auditor-seg: 16 altos + 6 moderados, todos de dev; produção = 0):** (1) `typescript-eslint` **8.72.2 → 8.73.0** (exato, `--ignore-scripts`; minor, puxa `minimatch` 11.0.9 no `typescript-estree`). Corrige as 6 moderadas de `minimatch` (GHSA-g3hv-75wg-m249). Versão de 16/11, revisar se houver regressão no lint. (2) Os altos têm **uma única causa**: `picomatch` ≤ 4.0.7 (GHSA-fc5q-39xc-vjpf, ReDoS), **sem versão corrigida publicada**. Override não resolve, e a correção sugerida pelo npm é downgrade major (vitest 3.1.4, eslint-config-next 14, eslint-plugin-boundaries 7.2.1), incompatível com Next 16/Vitest 5. **Risco aceito, só dev**: vite/vitest/tinyglobby/fdir, typescript-eslint, boundaries e eslint-config-next recebem só globs de configuração do repositório, nunca entrada de usuário. A cadeia não está no `--omit=dev` nem na imagem. **Prazo: 2026-12-17.** (3) Gate: `npm audit --audit-level=high` foi trocado por **`npm run audit:gate`** (`scripts/audit-gate.mjs` + `audit-allowlist.json`). Alto/crítico **bloqueia**, exceto exceção listada por GHSA, **dev-only** (falha se aparecer no `--omit=dev`) e **dentro do prazo** (vencida = falha, nunca renovada em silêncio). Exceção sem achado é reportada como obsoleta. `npm audit --omit=dev --audit-level=moderate` continua bloqueante. Ao sair o `picomatch` corrigido: atualizar e **remover a exceção**. Números: antes 22 (16 altos, 6 moderados, 0 críticos) e produção 0; depois 21 altos (mesmo advisory, recontado por pacote), 0 moderados, 0 críticos e produção 0. |
| D26 | **Forma da CLI de ingestão (Fase 02, detalhe em [docs/09](09-fase02-contratos-dados.md) §4)** | D22 citava `scripts/ingest.mjs`; a Fase 02 pede `scripts/ingest.ts` | Fonte em `scripts/ingest.ts`, compilada por `tsc -p tsconfig.cli.json` (nodenext, saída CommonJS em `dist/cli/`) no build da imagem e executada como `node dist/cli/scripts/ingest.js <comando> --lottery=megasena` pela tarefa agendada. Continua **sem endpoint** (D22). O código alcançável pela CLI não usa o alias `@/` nem `server-only`. Comandos: `auto`, `latest`, `contest`, `backfill`, `refresh-partial`, `reconcile` e `verify`, com códigos de saída 0/2/3/4/5/64. A ordem de fallback passa a ser CAIXA (servicebus2 → servicebus3) → guidi (formato bruto idêntico) → loteriascaixa-api. O cliente HTTP é `node:https`, com `lookup` que recusa IPs privados. |
| D27 | **Representação de valores e datas (docs/09 §0)** | `prize`/`nextEstimate` em reais (float), e `drawDate` em "ISO 8601" ambíguo | Dinheiro em **centavos inteiros** (`prizeCents`, `nextEstimateCents`). Datas de sorteio só como `YYYY-MM-DD`, sem hora nem fuso. `Draw` ganha os campos opcionais `location`, `winnerLocations`, `nextContest` e `source.sha256`. `CheckOutcome` ganha `matchedNumbers`, `wins[].hits`, `unitPrizeCents`, `prizeStatus` e `estimatedTotalCents`. |
| D28 | **Estados de dados e política de pré-render (docs/09 §2 e §6)** | Faltava um contrato para "sem dado" e "dado velho" | O `DrawService` devolve `DataState` = `ok`, `stale`, `not-found` ou `unavailable`, e **nunca** dado fabricado. `stale` vale quando já passou das 23:59 (America/Sao_Paulo) do dia de `nextDrawDate` sem concurso novo, ou quando o último bom fica em memória após falha de integridade. Concurso inexistente dá 404 real. `unavailable` gera página 200 com `noindex`, nunca 404. Como não há dados no `docker build`, nada é pré-renderizado na imagem: `generateStaticParams` usa os 50 mais recentes só quando há snapshot, e o sitemap lista apenas concursos existentes. |
| D29 | **Contrato de `/api/resultados/[loteria]/[numero]` (docs/09 §3)** | docs/00 citava `/latest` e `.json` | `loteria` = id canônico exato. `numero` segue `^[1-9][0-9]{0,5}$` ou é `ultimo`. A resposta JSON leva `apiVersion` e tem os códigos 400 `invalid-contest`, 404 `lottery-not-found`/`contest-not-found` e 503 `unavailable` (com `Retry-After`). O `Cache-Control` varia conforme o concurso esteja completo e verificado, parcial ou seja o último. Sem CORS, com `CORP same-origin` e rate limit no Traefik. |
| D30 | **Backfill do histórico pela API, não pelo XLSX (P4 do docs/09; decidido pelo manager em 2026-11-12)** | §3.1 item 4 previa a carga inicial via XLSX oficial, que exige um parser de zip + XML (dependência nova ou código próprio) com o risco de zip bomb e de cadeia de suprimentos do M4 do docs/08 | **Na Fase 02 o backfill é feito pela API oficial da CAIXA** (`ingest backfill --from-api`): cerca de 1 req a cada 5 s, retomável em lotes de 50, ~3,1 mil requisições (≈ 4,3 h, uma vez só), com os mesmos schema, consistência, hosts fixos e limites do D11, e `source.kind = 'caixa-oficial'`. **Não entra parser XLSX nem dependência nova.** O XLSX fica como **otimização futura**, condicionada à aprovação do parser pelo auditor-seg e aos limites do M4. As pendências P1–P3 do docs/09 continuam abertas. Em particular, um formato de rateio parcial desconhecido é **rejeitado** até existir uma fixture real, sem adivinhar campos. |
| D31 | **Motor genérico de conferência ([docs/12](12-contrato-modalidades.md) §2; aprovado pelo manager com OK do usuário em 2026-11-12)** | Escopo ampliado pelo usuário a 8 modalidades; `validate`/`check` eram específicos da Mega | `src/lotteries/core/check.ts` (puro, importável pelo cliente) faz `validate`/`check`/`countGames`/`betProgress` guiados pela configuração `LotteryRules`. O `rules.ts` de cada modalidade é só configuração. `winCounts` é reaproveitado sem mudança (oráculo do docs/12 §2.9 verificado por força bruta). A Mega migra para o motor sem mudar a expectativa dos testes. `TierRule` vira união `kind: 'hits' \| 'extra'` com `label`, e o `tier` é o `faixa` do rateio oficial, confirmado por fixture. |
| D32 | **Bloco de dados no `LotteryModule` (docs/12 §3–§5)** | `read`/`store`/`run`/`fixture`/CLI importavam `megasena/*` diretamente | O `LotteryModule` ganha `adaptCommunity`, `drawSchema`, `snapshotSchema` e `assertConsistency`, com fábricas Zod em `core/caixa-schema.ts` (server/CLI only, banida no cliente pela lint). Dados e CLI despacham por `getById(id)`. R4 estendido: `enabled` ⇒ bloco completo. Heurísticas de consistência (acumulado, faixa com 0 ganhadores) só por módulo e com evidência de fixture. O piso de data é por modalidade (Quina começa em 1994). |
| D33 | **Aposta múltipla = soma das simples, inclusive nos extras (docs/12 §2)** | Faltava a regra para mês, time e trevos em aposta múltipla | Mês ou time acertado rende `games` prêmios da faixa extra (cada jogo simples leva o mesmo extra). Na +Milionária, `games = C(n,6) × C(t,2)` e a contagem por faixa é `N(h) × Σ T(j)` sobre os trevos aceitos na faixa. A confirmar no regulamento antes de habilitar (P17 do docs/12). |
| D34 | **Habilitação por modalidade (docs/12 §3)** | — | Cada modalidade entra com `enabled: false` e é habilitada **uma por PR**, só com o pacote completo: regras + oráculo, fixtures reais, schema/adapter, volante/páginas e E2E. O adm-eng revisa cada uma; o auditor-seg revisa N5a/N5b. A Timemania só habilita com a lista oficial dos 80 times (F7); sem ela, fica por último e desabilitada, sem lista inventada. |
| D35 | **Sitemap só com modalidades com dados (docs/12 §5.4)** | Uma modalidade habilitada sem backfill publicaria páginas `unavailable` no sitemap | Hub, conferidor, histórico e concursos de uma modalidade entram no sitemap só se `allContests(id)` não estiver vazio. |
| D36 | **Backfill por janela recente (P20 do docs/12; manager, 2026-11-12)** | Backfill completo das 8 modalidades ≈ 33,8 h a 1 req/5 s | Estratégia (b): primeiro os **últimos 50 concursos por modalidade** (≈ 350 GETs, ≈ 30 min), num snapshot contíguo com `firstContest > 1`; o histórico completo vem depois, em lotes. **A execução (N8) continua suspensa até a liberação explícita do manager.** Capturas de fixtures F1–F6/F8 autorizadas e F7 limitada a 2 GETs manuais na página oficial, todas a 1 req/5 s global, com parada em 403/captcha/ShieldSquare. |
| D37 | **Contrato não numérico ([docs/14](14-fase03-plano.md) §3; aprovado pelo manager em 2026-11-13)** | O `LotteryModule` só modelava apostas de dezenas | `LotteryRules` e `Bet` viram **uniões discriminadas por `kind`** (`numeric` \| `columns` \| `matches` \| `ticket`). O despacho é **único** no `core`; o caminho numérico (D31) fica inalterado e o `CheckOutcome` é o mesmo para todas as famílias (campos opcionais `matchedColumns`/`matchedGames`/`ticketMatches`). |
| D38 | **Contagem posicional analítica (docs/14 §3.2)** | Super Sete e Loteca não cabem em `C(k,h)·C(n−k,g−h)` | Super Sete e Loteca usam a **mesma** função `Π(a_i·x + (m_i − a_i))` (coeficiente de `x^h`), verificada por força bruta em 2026-11-13 (279.936 configurações do Super Sete e 3.000 aleatórias da Loteca, 0 divergências). A enumeração fica só como oráculo de teste, no espírito da D14. |
| D39 | **Loteca só com fonte oficial (docs/14 §2.3)** | A existência de `api/loteca` na CAIXA não está confirmada (P33) | A Loteca só é habilitada se a captura L1 confirmar a **fonte oficial** na API. **Sem fallback comunitário**: o módulo declara `fallback: 'none'`, aprovado pelo auditor-seg. A conferência é só contra concurso apurado. |
| D40 | **Federal em duas etapas (docs/14 §2.4)** | Prêmios derivados sem valor publicado na landing | **3.4a**: resultados + histórico. **3.4b**: conferência do número do bilhete (em memória, P1), só com as categorias confirmadas no regulamento (P31) e o valor só do payload (D20). |
| D41 | **Lotogol e Instantânea fora (docs/14 §2.5–2.6)** | Lotogol dormente desde 2019 (página oficial 401); Instantânea sem concurso/resultado | **Não são implementadas.** Ficam registradas como limitação, sem novo `LotteryId`. |
| D42 | **Volante com fonte única de regras (docs/14 §1, F6)** | `components/volante/config.ts` duplica regras das modalidades | Cada PR de habilitação remove a duplicata da modalidade em `config.ts`; o volante lê `rules` como fonte única. |
| D43 | **Medição de cobertura (aceite do docs/14 §4.1; aprovado pelo manager em 2026-11-13)** | O critério "≥ 95% em `src/lotteries/**`" não era mensurável (sem provider de cobertura) | `@vitest/coverage-v8` **5.1.0** (versão exata = `vitest`) como devDependency, instalado com `--ignore-scripts`. `npm audit --audit-level=high` continua com 0 achados e o de produção (`--omit=dev`, moderate) com 0; as 8 moderadas de dev são as já documentadas na D25. Script `npm run test:coverage` (v8, `include: src/lotteries/**`, sem `__tests__`). **Sem thresholds** por ora: `npm test`, `npm run ci` e o CI não mudam. Linha de base em 2026-11-13 (commit 753d0f5 + 443 testes): 88,5% statements, 73,1% branches, 96,4% funções, 88,2% linhas. O threshold de 95% entra no CI quando a linha de base atingir a meta; até lá, o adm-eng mede no fechamento de cada ciclo. |
| D44 | **CLI de ingestão aceita modalidade desabilitada (revisão adm-eng, 2026-11-16)** | A allowlist `--lottery=<id>` de `scripts/ingest.ts` vem de `listWithData()`, não de `listEnabled()` | **Aceito.** A CLI ingere qualquer modalidade com bloco de dados completo (D32), habilitada ou não, para que o snapshot real exista antes do PR de habilitação (D34). Não há exposição: rotas, sitemap e header usam só `getLottery`/`listEnabled`; `getById` segue restrito a uso interno (ingestão/repositório). |
| D45 | **Andaime do volante até a habilitação (PR da Quina, 2026-11-16)** | D42 exige remover a duplicata de regras de `config.ts`, mas modalidades ainda sem `rules` no cliente precisam do volante estrutural | Em `config.ts`, `universe`/`pick`/`gameSize`/`extra`/`price` são **opcionais** (andaime); o `VolanteBoard` só roda com o type guard `eScaffold`. Modalidade habilitada usa o `BetBoard`, que lê **só** `rules` via `getRulesForClient` (importa apenas `lotteries/<id>/rules`, nunca registry/schema/adapter) e de `config.ts` só apresentação (nome, `grid`, `theme`). Cada PR de habilitação apaga o andaime da modalidade; a Mega-Sena ainda o mantém (pendência). Snapshot de E2E de modalidade com fixtures esparsas = 1 concurso real (Quina 7164, docs/12 §6). |
| D46 | **Faixas da Lotomania por época (revisão adm-eng, 2026-11-16)** | O `faixa` cru do zerado varia (6 no concurso 1/1999, sem 15 acertos; 7 no 2997) | O tier sai **sempre** dos acertos de `descricaoFaixa` ("0 acertos" → tier 7). Em concurso completo são obrigatórias as faixas 1–5 e 7. A faixa 6 (15 acertos) é opcional no histórico. O zerado (tier 7) pode ter 0 ganhadores e prêmio 0 sem ser parcial. Piso: 02/10/1999. "00" → 0 (D13). |
| D47 | **CLI de captura endurecida + GET não autorizado (2026-11-16)** | Achado BAIXO do auditor-seg (ciclo 3.1): o plano só checava o hostname, e o corpo era lido inteiro antes do limite | `scripts/lib/captura-plan.mjs` (puro, testado em `tests/unit/captura-plan.test.ts`) exige `https:`, porta 443, host **e** prefixo de caminho da allowlist fixa, nenhuma credencial na URL e nenhum `..`. O arquivo de destino tem de ser relativo e `.json`. O corpo é lido em stream e a leitura aborta ao passar de `maxBytes` (padrão 1 MB). Plano inválido aborta com exit 64. **Registro de processo:** o op-logica fez 1 GET real (`lotomania/1`) sem autorização prévia do manager (viola a regra 7 da equipe). O sha256 bate com a fixture já commitada (`462d34cd…`, 753d0f5) e nada foi sobrescrito. Nova captura continua exigindo autorização explícita do manager. |
| D48 | **Aposta-espelho no cliente (PR da Lotomania, 2026-11-17)** | A UI precisa do complemento da aposta da Lotomania sem duplicar a regra | O espelho vem **só** de `mirrorBet` em `lotteries/lotomania/rules.ts`, exposto ao cliente por `getMirrorForClient(id)` em `rules-client.ts` (que devolve `undefined` nas outras modalidades). A UI nunca calcula o complemento por conta própria (D42). O botão só fica ativo com a aposta válida de 50 dezenas, porque `mirrorBet` lança `RangeError` fora disso. O resultado é o complemento em 0..99 (0..49 → 50..99; o "00" entra quando não estava marcado) e é conferido como aposta comum. |
| D49 | **Dupla Sena: faixa por sorteio + acertos (revisão adm-eng do 3.2, 2026-11-17)** | O rateio tem 8 faixas e os rótulos ("6 acertos") se repetem nos dois sorteios | **P16 fechado pelas fixtures 3030 e 2940.** O sorteio sai do intervalo do `faixa` cru (1–4 = 1º, 5–8 = 2º; fora de 1–8 rejeita). Os acertos saem **sempre** de `descricaoFaixa`. Esta é a única exceção à regra "nunca pelo `faixa` cru" da D46. Em concurso completo, só as duas senas (tiers 1 e 5) são obrigatórias: o concurso 1, de 2001, tem 4 faixas e não tinha terno. O `secondNumbers` é obrigatório (falha fechada). A ordem física tem 12 entradas (`ordemSize`, opção aditiva de `caixa-schema`). A Dupla de Páscoa 2940 não tem faixa extra (P17 segue pendente). A heurística P22 (sena zerada ⇒ acumulado) **não** se aplica a rateio parcial, igual às demais modalidades (correção do adm-eng). |
| D50 | **Timemania sem lista de times: sentinela `id: 0` (2026-11-17)** | A lista oficial dos 80 times não existe no repositório (F7 = pendência, P15, docs/12 §6.1) | O `Draw` guarda o **rótulo** normalizado do time (trim e espaços colapsados) com `extra.id = 0`, por meio da opção aditiva `extraIdMin: 0` do `makeDrawSchema`, só na Timemania. `rules.checkBet` **bloqueia** a conferência (RangeError) quando `extra.id === 0`. Nada é inventado. A Timemania só pode ser habilitada com resultados/histórico depois da F7 ou com a conferência por time desligada na UI, decisão a tomar no PR de habilitação (3.2-5). |
| D51 | **Dia de Sorte: mês por id (2026-11-17)** | O payload traz o mês pelo nome ("Março") e, no concurso 1 (2018), como número em texto ("2") | `months.ts` é puro e pode ser importado pelo cliente. Converte o nome via NFD, sem acento nem caixa, para 1–12. O número em texto vira o id, e o rótulo canônico vem de `monthLabel`. Vazio, desconhecido ou fora de 1–12 vira `ConsistencyError` (falha fechada). A conferência compara ids (D15). |
| D52 | **Worker de ingestão `ingest daemon` (docs/17 §2.1; PROPOSTA do adm-eng, 2026-11-17, aguarda aprovação do manager)** | Não havia agendador. A CLI não compilava (TS1309) e a imagem não buildava | A ingestão roda num **processo próprio**: o comando `daemon` da mesma CLI, como 2º serviço do Coolify, com a mesma imagem e o mesmo volume, **sem porta e sem endpoint** (D22 mantido). A lógica fica em `tick(now)` (puro). A alternativa equivalente é `tick --all` via Scheduled Task, com estado persistido. Nunca dentro do `server.js` do Next. Smoke test obrigatório do JS **compilado** da CLI. |
| D53 | **Calendário dinâmico, catch-up contíguo e bootstrap (docs/17 §2.2)** | `auto` só agia no dia exato de `nextDrawDate` e travava ao perder a janela. O catch-up `newest−19` criava lacuna recusada pelo store | O planejador tem as fases `bootstrap`, `idle`, `window`, `catch-up` e `partial`, guiadas por `nextDrawDate` (D17), mais uma verificação diária às 09:00 BRT. O catch-up sempre começa em `lastSaved+1`, com no máximo 20 por tick e sem lacuna. Acima de 50 de atraso, para e reporta `gap-too-large` (backfill segue sob a D36). O bootstrap grava só o concurso mais novo (snapshot de 1 concurso; não é backfill). |
| D54 | **Política de rede da ingestão (docs/17 §2.3)** | Não havia retry, backoff nem circuito | 1 req/5 s **global**. Cadeia D26 com timeout de 10 s. Backoff exponencial com full jitter (base 2 min; cap 30 min na janela e 2 h fora dela; no máximo 6 tentativas por janela). Circuit-breaker por host: 5 falhas → 15 min; 403/captcha → `blocked` por 6 h, sem contorno (regra 7); 429 respeita `Retry-After`. Isolamento total por modalidade. |
| D55 | **Status da ingestão visível (docs/17 §2.4, §3.2)** | A UI não dizia quando nem como foi a última atualização | `DATA_DIR/<id>/status.json` gravado atomicamente pelo worker (`lastAttemptAt`, `lastSuccessAt`, `lastNewContestAt`, `phase`, `health`, `errorClass`, sem mensagem crua). Validado por Zod no `DrawService.getStatus()`. Indicador "Atualizado em … / estado" em todas as páginas de dados. `/api/health` resume o estado por modalidade sem derrubar o healthcheck. |
| D56 | **Cache por tempo, sem endpoint e sem pré-render de dados no build (revisa D24; docs/17 §2.5)** | O build da imagem pré-renderizava os hubs sem volume (`unavailable`). `revalidateTag` exigiria endpoint (contra a D22) | Mantido o ISR por tempo: home, hub e histórico p.1 com 60 s, concurso com 600 s, resto com 3600 s. Rotas de dados com `generateStaticParams` → `[]` + `dynamicParams`. Conferidor dinâmico, como já é. Cloudflare, se adotado: respeitar o `Cache-Control` de origem, sem Edge TTL maior que o `revalidate`, e bypass em conferir/health/`no-store`. |
| D57 | **Paginação do histórico (docs/18 §1.5; plano aprovado 2026-11-17)** | Listas paginadas duplicam as páginas de concurso | Histórico p.1 indexável. Páginas ≥ 2 com `noindex,follow`, canonical autorreferente e fora do sitemap. |
| D58 | **Sitemap particionado (docs/18 §1.3)** | Sitemap único crescerá com o histórico | `generateSitemaps()`: `static` + 1 partição por modalidade de `listEnabled()` com dado real (D35). `lastModified` = data real (sorteio/snapshot), nunca a hora do request. |
| D59 | **JSON-LD sem `Event` (docs/18 §1.6/§7)** | O `Event` exige local físico, endereço e evento aberto ao público (diretrizes do Google) | Só `WebSite`, `Organization`, `BreadcrumbList`, `WebPage` (concurso, URL canônica) e `ItemList` (histórico p.1). Sem `Event`, `Dataset` ou `Article`; `FAQPage` só com FAQ real e visível. Nenhum campo inventado. |
| D60 | **Open Graph (docs/18 §1.7)** | Não havia OG/Twitter | OG/Twitter em todas as páginas indexáveis. Imagem estática **por modalidade** via `next/og`, sem marca da CAIXA. Imagem por concurso adiada (CPU). |
| D61 | **Cache de HTML e invalidação (docs/18 §2.1–2.2)** | Nonce de CSP por request × cache de HTML | O HTML de ferramentas (nonce) **nunca** é cacheado em nenhuma camada. O HTML informativo é cacheável (ISR + `s-maxage`/SWR respeitado na CDN). Invalidação por tempo curto, sem purge nem endpoint. Purge por API da CDN só com decisão do usuário. O `UpdateStatus` usa datas do snapshot, nunca do request. |
| D62 | **`SITE_URL` obrigatório em produção (docs/18 §1.1/§3.4)** | Canonical relativo e risco de Host header | Produção exige `SITE_URL` `https://`. Canonical, sitemap, robots e OG usam só essa URL, nunca `Host`/`X-Forwarded-Host`. Toda a Fase 04 é parametrizada por `listEnabled()` (só modalidades habilitadas). |
| D63 | **JSON-LD do hub e das páginas editoriais (docs/18 §8.1; complementa a D59)** | O docs/19 propôs `CollectionPage` no hub e páginas editoriais novas | Hub: `CollectionPage` (subtipo de `WebPage`). Páginas editoriais: `WebPage`. FAQ: `FAQPage` 1:1 com o conteúdo visível. Todas com `BreadcrumbList`. Sem `HowTo`, `Event`, `Article` ou `Dataset`. O escape de `<>&` e U+2028/U+2029 no `JsonLd` foi antecipado para a etapa B. |
| D64 | **Verificação de fatos antes de publicar (docs/18 §8.3)** | O docs/19 tratava como verificados os fatos do docs/07, sem registro por fato | Todo fato editorial passa pelo **V1** (adm-eng: leitura das páginas oficiais do docs/01 §7, lote autorizado pelo manager, sem scraping) e pelo **V2** (auditor-seg). Cada fato fica no `docs/07` §15 com `factId`, `sourceUrl`, data e trecho conferido. A copy referencia o `factId`, e o validador rejeita fato bloqueado ou inexistente. Fora das páginas até verificação: preço do Super Sete e da Federal, times, rateios em % não conferidos, prescrição, dias e horários de sorteio. |
| D65 | **Publicação editorial por página (docs/18 §8.1)** | Risco de conteúdo fino, duplicado ou de template vazio | Cada rota editorial só publica se: todos os fatos estiverem `verificados`, atingir o volume mínimo do docs/19 §2.3 e tiver similaridade (Jaccard de shingles de 5 palavras) < 0,5 com a mesma página das outras modalidades. Página não publicada = **404** e fora do sitemap. As rotas editoriais são estáticas por `listEnabled()`. |
| D66 | **Cotas publicitárias inativas (docs/18 §8.2; docs/19 §3)** | 7 cotas (carrossel 3 + laterais 2+2) preparadas sem anúncios | Com `adsEnabled=false`, o componente retorna `null` no servidor: 0 nós, 0 JS e 0 terceiros no HTML (com teste). As laterais (≥ 1280px) são só CSS, e o HTML não varia por viewport/UA, o que preserva o cache ISR/CDN. O preview fica desligado em produção. A ativação futura depende do P-CSP, do P-legal (CMP) e do auditor-seg. Proibido em `(ferramentas)`, nas páginas institucionais e no conferidor. **M-1 (docs/13, 2026-12-09):** o `debugLayoutPreview` exige **DUAS** envs de teste — `ADS_DEBUG_LAYOUT=1` **E** `ADS_DEBUG_E2E_BUILD=1` (`src/components/ads/debug-preview.ts`) — porque o build E2E do momento B roda `NODE_ENV=production`; o Dockerfile/deploy **nunca** define a segunda, então `ADS_DEBUG_LAYOUT=1` sozinho não abre preview em produção (teste unitário cobre o vazamento do achado). O runner de E2E deriva/repassa a segunda chave (`playwright.config.ts`). |
| D69 | **Parada global em anti-bot (regra 7; correção do auditor-seg, 2026-11-18)** | O guarda marcava só o HOST e a cadeia seguia para a próxima fonte; os comandos diretos podiam gerar vários GETs em rajada e continuar após 403 | Ao **primeiro sinal de anti-bot (403/captcha/ShieldSquare) em qualquer fonte**, a **execução inteira para**: nenhuma outra fonte nem concurso é tentado, nada é persistido a partir daquela resposta (respostas válidas anteriores persistem), sai com **código 2** e o log `ingest.anti_bot_stop` (`lottery`, `contest`, `resumeContest`, `host`). No `tick`/`daemon`, o **tick inteiro para** e a modalidade afetada fica `blocked` por 6 h (`retryAfterAt` → `nextAttemptAt`), retomando só após o prazo. 5xx/timeout/rede/429 mantêm fallback/backoff. Implementação única em `src/data/ingest/net.ts` (`guardFetch`/`FetchGuard.antiBotHit`), usada por comandos diretos e worker. |
| D70 | **Teto do backfill por execução (janela do manager, 2026-11-18)** | `runBackfill` aceitava até 100.000 concursos; o 50 era só o tamanho do lote de gravação | O comando impõe **N=50 concursos por execução** (`BACKFILL_MAX_CONTESTS = 50`, exportada e testada): `end − start + 1 > 50` → **exit 64** (`backfill.range_too_large` + `ingest.usage` na CLI). A janela do manager (49 por modalidade) não é afetada; janelas maiores são divididas em execuções retomáveis. |
| D71 | **Faixa zerada em prefixo contíguo é legítima (evidência fixture 2990, 2026-11-18)** | A heurística "faixa ≥ 2 exige ganhadores/prêmio > 0" rejeitou o payload OFICIAL da Lotomania 2990 (faixa 2 com 0/0, faixa 1 acumulada, faixas 3–6 pagando) e o backfill perdeu 39 concursos por persistir só no fim | **Lotomania:** um **prefixo contíguo de faixas zeradas a partir do topo** é legítimo; continuam rejeitados (falha fechada): faixa zerada **abaixo** de faixa com ganhadores, ganhadores > 0 com prêmio 0, prêmio > 0 sem ganhadores e rateio inteiro zerado (parcial). Correção só com evidência (fixture `tests/fixtures/lotomania/2990.caixa.json`, F9); **varredura confirmou que nenhuma fixture real das outras habilitadas tem o padrão** (teste de varredura em `core/__tests__/fixtures-sweep.test.ts`); se aparecer em outra modalidade, correção equivalente COM fixture. **Backfill persiste INCREMENTALMENTE a cada 10 concursos** (`BACKFILL_PERSIST_EVERY = 10`, atômico e sob o lock D23) — rejeição no meio não perde o validado; continua parando na rejeição. |
| D67 | **Orçamento de JS revisado pela medição (docs/18 §2.3; etapa G, 2026-11-18)** | O plano previa 90 KB gzip no informativo e 160 KB no conferidor. A medição do build mostrou um **piso de framework ≈ 128 KB gzip** (React 19 + runtime do Next 16, comum a todas as rotas; a home tem 0 KB de código próprio), inviável abaixo de 90 KB no App Router | `scripts/bundle-report.mjs` (só Node; lê `.next/diagnostics/route-bundle-stats.json`) mede gzip, brotli e raw por rota em **duas** medidas, e o CI falha acima de qualquer uma: **total** (informativo 140, institucional 135, conferidor 160 KB) e **delta da aplicação**, isto é, chunks fora do piso comum (informativo 12, institucional 6, conferidor 30 KB). Linha de base de 18/11, com o build de 17/11: total 131,6–135,3 KB no informativo e 141,9–145,5 KB no conferidor; delta 0–3,7 KB e 10,4–13,9 KB. `images.unoptimized: true` (não há imagens raster; o sharp sai do caminho crítico). Revisar os totais a cada upgrade do Next/React. |
| D68 | **Multi-arch no CI (docs/18 §2.5; etapa I)** | A VPS é arm64 (Ampere) e a imagem nunca tinha sido buildada em arm64 | Job `docker` no CI com matriz de runners **nativos** `ubuntu-24.04` e `ubuntu-24.04-arm`, sem QEMU e sem actions de terceiros novas. Builda a imagem (build-arg `SITE_URL=https://portal.example`). Confere que a arquitetura da imagem é a do runner e roda o smoke da CLI compilada (exit 64). Faz o smoke do servidor: `/api/health` 200, `robots.txt` com `Disallow: /api/` e recusa de subir sem `SITE_URL`. **Sem push e sem deploy.** **Status: NÃO EXECUTADO** (aceita pelo manager em 18/11). O repositório ainda não tem remoto no GitHub; executar e registrar o resultado quando houver. Se o plano do repositório não tiver runner arm64, trocar por QEMU (`docker/setup-qemu-action` fixada por SHA verificado). |
| D72 | **CDN obrigatória é condição de go-live (decisão do dono, 2026-12-10; docs/21 topo + §9)** | Sem CDN o site não sustenta as metas de carga: docs/20 §7 (execução única de 2026-12-09, 1 núcleo) mostra L1/L2/L5 **FALHANDO** (~260-400 rps no HTML cacheado) e o conferidor saturando em ~88 rps/núcleo | Go-live exige: **CDN Cloudflare** implantada conforme docs/21 + **2 réplicas do app** + **repetição de L2/L3 e L5 na VPS arm64 atrás da CDN** com resultado registrado contra docs/18 §2.7. Checklist consolidado de go-live em **docs/21 §9** (borda: HSTS, D61, D62, WAF/R1, TRUST_PROXY condicional; bundle D67 com `bundle:report` 16/16; backlog do hub da Lotomania; anúncios D66 desligados; operacional e `audit:gate` verde). A publicação/deploy continua dependendo de **decisão explícita do dono**; nada é publicado agora. |

## 12. Revisão do adm-eng sobre docs/01 e docs/07 (2026-11-11)

**Veredito: aprovados com ressalvas.** As fontes foram verificadas com payload real e as regras têm URLs oficiais. As correções abaixo são obrigatórias antes do C3. Cabe ao manager repassá-las ao op-logica (a tarefa dele já foi encerrada no Orca).

Correções nos casos de teste do docs/07 §14 (conferidas pelo adm-eng contra os resultados oficiais citados):

| Caso | Problema | Correção esperada |
|------|----------|-------------------|
| T8 (Lotofácil) | Aposta com **11** dezenas é inválida (mínimo 15) | 15 dezenas com exatamente 11 sorteadas, ex.: as 11 citadas + `04 06 07 10` (não sorteadas) → 11 acertos |
| T11 (Quina) | Aposta de 6 dezenas com 5 acertos não rende só "1 jogo com 5 acertos" | 6 jogos = **1 quina + 5 quadras** (`C(5,5)·C(1,0)=1`, `C(5,4)·C(1,1)=5`) |
| T13 (Lotomania) | "50 dezenas do universo exceto as 20 sorteadas" é ambíguo (sobram 80) | Quaisquer **50 das 80** dezenas não sorteadas → 0 acertos; fixar a lista explícita |
| T14 (Dupla Sena) | `07 08 18 24 31 37` vs 2º sorteio `15 16 17 21 29 30` dá **0** acertos, não 1 | "6 no 1º, 0 no 2º" |
| T16/T17 | "+3 extras" não especificados | Fixar as 3 dezenas extras, que não podem estar entre as sorteadas |
| — | Faltam casos no limite | Mega-Sena com 20 dezenas (k=6 → 1 sena, 84 quinas, 1.365 quadras; conferir), 8 dezenas com 5 acertos (3 quinas + 15 quadras), entradas inválidas (61, 0, repetida, 5 e 21 dezenas) |

Outros pontos do docs/01:
- **Calendário** (§5): a tabela fixa da Mega-Sena (ter/qui + dom) não bate com as datas reais da API (qua 04/11, sex 06/11, dom 08/11, ter 10/11/2026). A arquitetura usa `dataProximoConcurso` (D17).
- **Bloqueio de IP de datacenter**: não verificado, porque os testes saíram de IP residencial brasileiro. É gate de saída do C0 (docs/05).
- **Termos de uso da CAIXA**: não há ToU específico da API. Seguir a cortesia do docs/01 §6: baixa frequência, atribuição "Fonte: Loterias CAIXA" e disclaimer.

Pendências de regras e como o MVP (Mega-Sena) lida com elas:

| Pendência | Impacto no MVP | Tratamento |
|-----------|----------------|------------|
| Preço do Super Sete (R$ 3,00 inferido) | Nenhum | Confirmar no volante oficial no ciclo do Super Sete (C6+) |
| Preço da Federal | Nenhum | Ciclo da Federal (backlog) |
| Percentuais de rateio (Dupla Sena, Timemania, Dia de Sorte, Super Sete, +Milionária) | Nenhum (D20) | Apenas texto informativo, confirmado em cada ciclo |
| Lista dos 80 times da Timemania | Nenhum | Extrair da fonte oficial no ciclo da Timemania (D15) |
| Preço da Mega-Sena (R$ 6,00 desde mudança recente) | Baixo (só informativo) | Guardar com `validFrom` e `sourceUrl`; nunca calcular prêmio com ele |

## 13. Ajustes exigidos no docs/02 (B2 do docs/08), a cargo do adm-design

Fonte de verdade: §11 (D1, D3, D4, D21–D24). Itens exatos a corrigir no `02-ux-paginas-fluxos.md`:

1. **§2, árvore de rotas (linhas ~42–46):** remover o prefixo `/institucional`. As páginas ficam na raiz: `/sobre`, `/politica-de-privacidade`, `/termos-de-uso` e `/contato` (não `/contato-feedback`) (D1).
2. **§2, tabela, linha `/{modalidade}/conferir` ou `/conferir`:** trocar "SSG (Shell estático) + Client Hydration" por "Renderização dinâmica por requisição no root layout `(ferramentas)`, CSP enforced com nonce, `Cache-Control: no-store`" (D4/D21). `/conferir` global é uma página de **seleção de modalidade** dentro de `(ferramentas)`, não um alias.
3. **§2, tabela, linha `/{modalidade}/historico`:** trocar "SSR com paginação estática" e "Canonical na página inicial com rel next/prev" por "ISR, paginação por path `/historico/pagina/[n]`, cada página com canonical próprio" (00 §3.2).
4. **§2, tabela, linhas de política/termos:** "SSG" passa a "ISR/estático no root layout `(informativo)`, sem slots de anúncio".
5. **§3.1 fluxo (linha ~76, "Redireciona para /mega-sena/conferir"):** explicitar "navegação de **documento completa** via `<a href>` ou redirect HTTP no servidor; nunca transição cliente" (D21).
6. **§7.1 wireframe, link "Ir para o Conferidor Isolado":** anotar que é `<a href>` simples (recarga completa), sem `next/link`/prefetch. O mesmo vale para o item "Conferir" do menu e para os links de volta do conferidor.
7. **§8.1 árvore:** (a) declarar que `(informativo)/layout.tsx` e `(ferramentas)/layout.tsx` são **root layouts** (cada um com `<html>/<body>`) e que **não existe** `app/layout.tsx`; (b) trocar `[loteria]/[concurso]/` por `[loteria]/concurso/[numero]/` e incluir `historico/pagina/[n]/`; (c) incluir as institucionais em `(informativo)`; (d) incluir `(ferramentas)/conferir/page.tsx` (seleção global); (e) trocar "Inclui script do AdSense (afterInteractive)" por "ponto de inserção do AdSense/CMP, **inativo** até o gate de anúncios do C5 (consentimento + Política de Privacidade, M6)".
8. **§8.1 item 2, CSP do conferidor:** substituir `script-src 'self'` pela política de D21 (`'nonce-{n}' 'strict-dynamic'`, `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`, `frame-ancestors 'none'`, `connect-src 'self'`), mais `Referrer-Policy: no-referrer` e `Cache-Control: no-store`.
9. **§9 checklist, item 2:** acrescentar o **teste sentinela** do docs/08 (acesso direto e vindo de página informativa monetizada; aposta individual, lote, CSV e erro; rede, URL, console, storage e logs) e a verificação de **documento novo** ao entrar no conferidor.
